/**
 * 全国の線路・駅・高速道路を OpenStreetMap（Overpass API）から取り出し、
 * 地図の区画（緯度・経度0.5度ごと）に分けた軽い JSON にして assets/geo/tiles/ に入れる。
 * アプリは、記録した点がある区画だけを、使うときに読み込む（src/analysis/geo-tiles.ts）。
 *
 *   node scripts/fetch-osm-geo.mjs                 … 全国（まだ取り出していない都道府県だけ取りに行く）
 *   node scripts/fetch-osm-geo.mjs --refresh       … 取り出し直す（作業用のフォルダの元データを使わない）
 *   node scripts/fetch-osm-geo.mjs --only 栃木県    … その都道府県だけ取りに行く（作り直しは全国分）
 *   node scripts/fetch-osm-geo.mjs --build-only    … 取りに行かず、作業用のフォルダの元データから作り直す
 *   node scripts/fetch-osm-geo.mjs --from-extract  … 日本全体のファイルから取り出したもの（scripts/extract-osm-geo.py が作る
 *                                                    .cache/osm/japan-extract.ndjson）から作る。全国を作るときはこちら（おすすめ）
 *
 * 公開の Overpass サーバーは混んでいて、全国を取り出すと丸1日以上かかる。全国は Geofabrik の日本全体のファイルから作る：
 *   1. curl -L -o .cache/osm/japan.osm.pbf https://download.geofabrik.de/asia/japan-latest.osm.pbf
 *   2. .cache/venv/Scripts/python scripts/extract-osm-geo.py   （pyosmium を .cache/venv に入れておく）
 *   3. node --max-old-space-size=8192 scripts/fetch-osm-geo.mjs --from-extract
 *
 * 取り出した元のデータは .cache/osm/ に置く（Git には入れない。途中で止まっても、続きから取れる）。
 *
 * データ：© OpenStreetMap contributors（ODbL 1.0）。assets/geo/ の JSON も ODbL で配る。
 * 取り出すもの
 *   - 線路：railway=rail・light_rail・tram・subway・monorail・narrow_gauge（新幹線を含む。車両基地の中の線は除く）
 *   - 駅：railway=station・tram_stop・halt
 *   - 高速道路：highway=motorway
 *   - LRT・路面電車の線路のまわりの道路（道路の上を走る区間を見分けるためだけに使い、JSON には入れない）
 *
 * 道路の上を走る区間：OSM では宇都宮ライトレールなどが railway=tram・最高速度40kmで、印からは見分けられない。
 * そこで、線路が道路の中心線から15m以内を通る部分を「道路の上」とする。
 */

import { createReadStream, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE_DIR = join(ROOT, '.cache', 'osm');
const OUT_DIR = join(ROOT, 'assets', 'geo');
const TILE_DIR = join(OUT_DIR, 'tiles');

const PREFS = [
  '北海道', '青森県', '岩手県', '宮城県', '秋田県', '山形県', '福島県', '茨城県', '栃木県', '群馬県',
  '埼玉県', '千葉県', '東京都', '神奈川県', '新潟県', '富山県', '石川県', '福井県', '山梨県', '長野県',
  '岐阜県', '静岡県', '愛知県', '三重県', '滋賀県', '京都府', '大阪府', '兵庫県', '奈良県', '和歌山県',
  '鳥取県', '島根県', '岡山県', '広島県', '山口県', '徳島県', '香川県', '愛媛県', '高知県', '福岡県',
  '佐賀県', '長崎県', '熊本県', '大分県', '宮崎県', '鹿児島県', '沖縄県',
];

/** 公開の Overpass サーバー（混んでいたら次を試す） */
const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];
/** 1つの都道府県を取り出したあと、次までに待つ時間（公開サーバーに負担をかけないため） */
const PAUSE_MS = 15000;

const RAIL_KINDS = 'rail|light_rail|tram|subway|monorail|narrow_gauge';
const mainQuery = (pref) => `[out:json][timeout:900][maxsize:1073741824];
area["name"="${pref}"]["admin_level"="4"]->.a;
(
  way["railway"~"^(${RAIL_KINDS})$"](area.a);
  node["railway"~"^(station|tram_stop|halt)$"](area.a);
  way["highway"="motorway"](area.a);
);
out tags geom;`;
/** LRT・路面電車の線路から20m以内の道路 */
const roadQuery = (pref) => `[out:json][timeout:600];
area["name"="${pref}"]["admin_level"="4"]->.a;
way["railway"~"^(tram|light_rail)$"](area.a)->.t;
way(around.t:20)["highway"~"^(trunk|primary|secondary|tertiary|unclassified|residential|trunk_link|primary_link|secondary_link|tertiary_link)$"];
out tags geom;`;

/** 線を間引く許し（m）。線路から30m以内かを見るので、これより十分小さくする */
const SIMPLIFY_M = 8;
/** 区画の大きさ（度）。約50km四方。アプリはこの区画ごとに読み込む */
const TILE_DEG = 0.5;
/** 線を区画に入れるときののりしろ（度、約100m）。区画の端の点でも、となりの区画の線まで30m以内を調べられるように */
const LINE_MARGIN_DEG = 0.001;
/** 駅を区画に入れるときののりしろ（度、約3km）。駅から200m以内の判定と、近くの駅を探すのに足りる広さ */
const STATION_MARGIN_DEG = 0.03;
/** ブラウザ版に入れる範囲（テストデータの宇都宮周辺と栃木県全体） */
const WEB_BOX = { minLat: 35.9, maxLat: 37.3, minLng: 138.9, maxLng: 140.6 };

/** 線路が道路の中心線からこの距離以内なら「道路の上」（m）。片側2車線の道路の真ん中を走る線路を含む */
const ON_ROAD_M = 15;
/** 道路の上かどうかを見る間隔（m） */
const ROAD_STEP_M = 20;
/** これより短い「道路の上／外」の切りかわりは無視する（m）。交差点だけ道路と重なる、などを除く */
const MIN_PIECE_M = 150;

/* ---------- Overpass ---------- */
async function fetchOverpass(query) {
  let wait = 10000;
  for (let round = 0; round < 6; round++) {
    for (const url of ENDPOINTS) {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'ev-life-log-data-script' },
          body: new URLSearchParams({ data: query }),
        });
        const text = await res.text();
        if (res.ok && text.trimStart().startsWith('{')) {
          const json = JSON.parse(text);
          if (json.remark && /runtime error|timed out|out of memory/i.test(json.remark)) {
            console.log(`  途中で止まりました（${json.remark.slice(0, 80)}）：${url}`);
            continue;
          }
          return json;
        }
        console.log(`  混んでいます（${res.status}）：${url}`);
      } catch (e) {
        console.log(`  つながりません：${url}（${e.message}）`);
      }
    }
    console.log(`  ${wait / 1000}秒待って、やり直します`);
    await new Promise((r) => setTimeout(r, wait));
    wait = Math.min(wait * 2, 300000);
  }
  throw new Error('Overpass API から取り出せませんでした。時間をおいて、もう一度動かしてください（取り出せた分は残っています）。');
}

/* ---------- 計算 ---------- */
const M_PER_DEG_LAT = 111320;
function toXY([lat, lng], lat0) {
  return [lng * M_PER_DEG_LAT * Math.cos((lat0 * Math.PI) / 180), lat * M_PER_DEG_LAT];
}
function segDist(p, a, b) {
  const [px, py] = p;
  const [ax, ay] = a;
  const [bx, by] = b;
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
/** 線を間引く（ダグラス・ポイカー法） */
function simplify(coords, tol) {
  if (coords.length <= 2) return coords;
  const lat0 = coords[0][0];
  const xy = coords.map((c) => toXY(c, lat0));
  const keep = new Uint8Array(coords.length);
  keep[0] = keep[coords.length - 1] = 1;
  const stack = [[0, coords.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop();
    let max = 0;
    let idx = -1;
    for (let i = s + 1; i < e; i++) {
      const d = segDist(xy[i], xy[s], xy[e]);
      if (d > max) {
        max = d;
        idx = i;
      }
    }
    if (max > tol && idx > 0) {
      keep[idx] = 1;
      stack.push([s, idx], [idx, e]);
    }
  }
  return coords.filter((_, i) => keep[i]);
}
function lengthM(coords) {
  let s = 0;
  for (let i = 1; i < coords.length; i++) {
    const a = toXY(coords[i - 1], coords[0][0]);
    const b = toXY(coords[i], coords[0][0]);
    s += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return s;
}

/**
 * 座標の並びを、短い文字列にする（Google のポリライン形式、小数5桁 ＝ 約1m）。
 * アプリ側の読み方は src/analysis/geo-tiles.ts の decodePolyline。
 */
function encodePolyline(coords) {
  let out = '';
  let pLat = 0;
  let pLng = 0;
  const enc = (v) => {
    v = v < 0 ? ~(v << 1) : v << 1;
    let s = '';
    while (v >= 0x20) {
      s += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
      v >>= 5;
    }
    return s + String.fromCharCode(v + 63);
  };
  for (const [lat, lng] of coords) {
    const iLat = Math.round(lat * 1e5);
    const iLng = Math.round(lng * 1e5);
    out += enc(iLat - pLat) + enc(iLng - pLng);
    pLat = iLat;
    pLng = iLng;
  }
  return out;
}

/* ---------- 道路の上を走る区間 ---------- */
function distToLine(p, line, lat0) {
  const pp = toXY(p, lat0);
  let min = Infinity;
  for (let i = 1; i < line.length; i++) min = Math.min(min, segDist(pp, toXY(line[i - 1], lat0), toXY(line[i], lat0)));
  return min;
}
/** 線を ROAD_STEP_M ごとの点に細かくする */
function densify(coords) {
  const out = [coords[0]];
  for (let i = 1; i < coords.length; i++) {
    const [la, lo] = coords[i - 1];
    const [lb, lob] = coords[i];
    const n = Math.max(1, Math.ceil(lengthM([coords[i - 1], coords[i]]) / ROAD_STEP_M));
    for (let k = 1; k <= n; k++) out.push([la + ((lb - la) * k) / n, lo + ((lob - lo) * k) / n]);
  }
  return out;
}
/** 路面電車の線を「道路の上」と「専用の線路」の切れ目で分ける。戻り値：[座標の並び, 道路の上か] の並び */
function splitByRoad(coords, roads) {
  if (!roads.length) return [[simplify(coords, SIMPLIFY_M), false]];
  const lat0 = coords[0][0];
  const pts = densify(coords);
  const near = (p) =>
    roads.some((r) => {
      const [minLat, minLng, maxLat, maxLng] = r.box;
      if (p[0] < minLat - 0.0003 || p[0] > maxLat + 0.0003 || p[1] < minLng - 0.0004 || p[1] > maxLng + 0.0004) return false;
      return distToLine(p, r.coords, lat0) <= ON_ROAD_M;
    });
  const flags = pts.map(near);
  const pieces = [];
  let start = 0;
  for (let i = 1; i <= pts.length; i++) {
    if (i === pts.length || flags[i] !== flags[start]) {
      pieces.push({ from: start, to: i - 1, on: flags[start] });
      start = i;
    }
  }
  // 短い切りかわりは、前の区間に合わせる
  for (let k = 0; k < pieces.length; k++) {
    const pc = pieces[k];
    if (pieces.length > 1 && lengthM(pts.slice(pc.from, pc.to + 1)) < MIN_PIECE_M) pc.on = (pieces[k - 1] ?? pieces[k + 1]).on;
  }
  const merged = [];
  for (const pc of pieces) {
    const last = merged[merged.length - 1];
    if (last && last.on === pc.on) last.to = pc.to;
    else merged.push({ ...pc });
  }
  return merged.map((pc) => [simplify(pts.slice(pc.from, pc.to + 1 + (pc.to + 1 < pts.length ? 1 : 0)), SIMPLIFY_M), pc.on]);
}

/* ---------- 区画に分ける ---------- */
const tileKey = (y, x) => `${y}_${x}`;
const tiles = new Map();
function tile(key) {
  let t = tiles.get(key);
  if (!t) {
    t = { r: [], m: [], s: [] };
    tiles.set(key, t);
  }
  return t;
}
/** 線を区画ごとの切れ端に分けて入れる（区画の端は LINE_MARGIN_DEG だけ重ねる） */
function addLine(coords, kind, props) {
  const open = new Map(); // 区画 → { piece, lastSeg }
  for (let i = 1; i < coords.length; i++) {
    const a = coords[i - 1];
    const b = coords[i];
    const y0 = Math.floor((Math.min(a[0], b[0]) - LINE_MARGIN_DEG) / TILE_DEG);
    const y1 = Math.floor((Math.max(a[0], b[0]) + LINE_MARGIN_DEG) / TILE_DEG);
    const x0 = Math.floor((Math.min(a[1], b[1]) - LINE_MARGIN_DEG) / TILE_DEG);
    const x1 = Math.floor((Math.max(a[1], b[1]) + LINE_MARGIN_DEG) / TILE_DEG);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const key = tileKey(y, x);
        const cur = open.get(key);
        if (cur && cur.lastSeg === i - 1) {
          cur.piece.push(b);
          cur.lastSeg = i;
        } else {
          const piece = [a, b];
          tile(key)[kind].push({ ...props, piece });
          open.set(key, { piece, lastSeg: i });
        }
      }
    }
  }
}
function addStation(st) {
  const [lat, lng] = st.p;
  for (let y = Math.floor((lat - STATION_MARGIN_DEG) / TILE_DEG); y <= Math.floor((lat + STATION_MARGIN_DEG) / TILE_DEG); y++) {
    for (let x = Math.floor((lng - STATION_MARGIN_DEG) / TILE_DEG); x <= Math.floor((lng + STATION_MARGIN_DEG) / TILE_DEG); x++) {
      tile(tileKey(y, x)).s.push(st);
    }
  }
}

/* ---------- 取り出し ---------- */
const cachePath = (pref, kind) => join(CACHE_DIR, `${pref}-${kind}.json`);
const hasTram = (raw) => raw.elements.some((e) => e.type === 'way' && /^(tram|light_rail)$/.test(e.tags?.railway ?? ''));

async function fetchPref(pref, refresh) {
  if (!refresh && existsSync(cachePath(pref, 'main'))) return;
  console.log(`${pref}：取り出しています`);
  const main = await fetchOverpass(mainQuery(pref));
  writeFileSync(cachePath(pref, 'main'), JSON.stringify(main));
  if (hasTram(main)) {
    await new Promise((r) => setTimeout(r, PAUSE_MS));
    console.log(`${pref}：LRT・路面電車のまわりの道路を取り出しています`);
    writeFileSync(cachePath(pref, 'roads'), JSON.stringify(await fetchOverpass(roadQuery(pref))));
  }
  console.log(`${pref}：${main.elements.length}件`);
  await new Promise((r) => setTimeout(r, PAUSE_MS));
}

/* ---------- 元データを集める ---------- */
function newData() {
  return { rails: new Map(), motorways: new Map(), stations: new Map(), roads: new Map(), fetchedAt: '' };
}
function addRoad(data, e) {
  const coords = e.geometry.map((g) => [g.lat, g.lon]);
  const lats = coords.map((c) => c[0]);
  const lngs = coords.map((c) => c[1]);
  data.roads.set(e.id, { coords, box: [Math.min(...lats), Math.min(...lngs), Math.max(...lats), Math.max(...lngs)] });
}
function addElement(data, e) {
  const t = e.tags ?? {};
  if (e.type === 'node' && t.railway) data.stations.set(e.id, { n: t.name ?? '', t: t.railway, p: [round(e.lat), round(e.lon)] });
  else if (e.type === 'way' && e.geometry && e.road) addRoad(data, e);
  else if (e.type === 'way' && e.geometry && t.railway) data.rails.set(e.id, e);
  else if (e.type === 'way' && e.geometry && t.highway === 'motorway') data.motorways.set(e.id, e);
}
/** 都道府県ごとに取り出した元データ（Overpass）を集める */
function loadPrefCaches(data) {
  for (const pref of PREFS) {
    if (!existsSync(cachePath(pref, 'main'))) continue;
    const raw = JSON.parse(readFileSync(cachePath(pref, 'main'), 'utf8'));
    const ts = raw.osm3s?.timestamp_osm_base ?? '';
    if (ts > data.fetchedAt) data.fetchedAt = ts;
    for (const e of raw.elements) addElement(data, e);
    if (existsSync(cachePath(pref, 'roads'))) {
      for (const e of JSON.parse(readFileSync(cachePath(pref, 'roads'), 'utf8')).elements) {
        if (e.type === 'way' && e.geometry) addRoad(data, e);
      }
    }
  }
}
/** 日本全体のファイルから取り出したもの（1行に1つ）を集める */
async function loadExtract(data, file) {
  const lines = createInterface({ input: createReadStream(file, 'utf8'), crlfDelay: Infinity });
  for await (const line of lines) {
    if (!line) continue;
    const e = JSON.parse(line);
    if (e.type === 'meta') data.fetchedAt = e.timestamp || e.source;
    else addElement(data, e);
  }
}

/* ---------- 作る ---------- */
function build(data) {
  const { rails, motorways, stations, fetchedAt } = data;
  const roadList = [...data.roads.values()];

  let onStreetM = 0;
  for (const e of rails.values()) {
    const t = e.tags;
    // 車両基地の中の線などは、電車に乗ることはないので外す
    if (t.service === 'yard' || t.service === 'siding' || t.service === 'spur') continue;
    const full = e.geometry.map((g) => [g.lat, g.lon]);
    const props = { k: t.railway, hs: t.highspeed === 'yes' ? 1 : 0, n: t.name ?? '' };
    if (t.railway === 'tram') {
      // 道路の上を走る区間と、専用の線路の区間に分ける（tram だけ。light_rail は道路の上を走らないので分けない）
      const near = roadList.filter((r) => r.box[0] < Math.max(...full.map((c) => c[0])) + 0.01 && r.box[2] > Math.min(...full.map((c) => c[0])) - 0.01);
      for (const [piece, on] of splitByRoad(full, near)) {
        if (on) onStreetM += lengthM(piece);
        addLine(piece, 'r', { ...props, st: on ? 1 : 0 });
      }
    } else {
      addLine(simplify(full, SIMPLIFY_M), 'r', { ...props, st: 0 });
    }
  }
  for (const e of motorways.values()) {
    addLine(simplify(e.geometry.map((g) => [g.lat, g.lon]), SIMPLIFY_M), 'm', { n: e.tags.name ?? e.tags.ref ?? '' });
  }
  for (const st of stations.values()) addStation(st);

  // 書き出す
  rmSync(TILE_DIR, { recursive: true, force: true });
  mkdirSync(TILE_DIR, { recursive: true });
  let bytes = 0;
  const keys = [...tiles.keys()].sort();
  for (const key of keys) {
    const t = tiles.get(key);
    const out = {
      r: t.r.map(({ piece, ...p }) => ({ ...p, c: encodePolyline(piece.map(([a, b]) => [round(a), round(b)])) })),
      m: t.m.map(({ piece, ...p }) => ({ ...p, c: encodePolyline(piece.map(([a, b]) => [round(a), round(b)])) })),
      s: t.s,
    };
    const text = JSON.stringify(out);
    bytes += text.length;
    writeFileSync(join(TILE_DIR, `${key}.json`), text);
  }
  const meta = {
    source: data.area?.includes('Geofabrik') ? 'OpenStreetMap（Geofabrik の日本全体のファイル）' : 'OpenStreetMap（Overpass API）',
    attribution: '© OpenStreetMap contributors',
    license: 'ODbL 1.0（https://opendatacommons.org/licenses/odbl/1-0/）',
    copyright: 'https://www.openstreetmap.org/copyright',
    area: data.area ?? '日本全国（47都道府県）',
    fetchedAt,
    tileDeg: TILE_DEG,
    simplifyM: SIMPLIFY_M,
    tiles: keys.length,
  };
  writeFileSync(join(OUT_DIR, 'meta.json'), JSON.stringify(meta, null, 2) + '\n');
  writeIndex(keys, fetchedAt);

  console.log(
    `線路 ${rails.size}本・高速道路 ${motorways.size}本・駅 ${stations.size}、道路の上の LRT・路面電車 ${(onStreetM / 1000).toFixed(1)}km`,
  );
  console.log(`区画 ${keys.length}個、合わせて ${(bytes / 1024 / 1024).toFixed(1)}MB`);
}

const round = (v) => Number(v.toFixed(5));

/** アプリが区画を読み込むための一覧（スマホ用は全国、ブラウザ用は宇都宮周辺だけ） */
function writeIndex(keys, fetchedAt) {
  const inWeb = (key) => {
    const [y, x] = key.split('_').map(Number);
    const lat0 = y * TILE_DEG;
    const lng0 = x * TILE_DEG;
    return lat0 + TILE_DEG > WEB_BOX.minLat && lat0 < WEB_BOX.maxLat && lng0 + TILE_DEG > WEB_BOX.minLng && lng0 < WEB_BOX.maxLng;
  };
  const body = (list, note) => `/**
 * 線路・駅・高速道路の区画の一覧（scripts/fetch-osm-geo.mjs が作る。手で直さない）。
 * ${note}
 * データ：© OpenStreetMap contributors（ODbL 1.0）。取り出した時点：${fetchedAt}
 */
import type { GeoTile } from './geo-tile-types';

export const TILE_DEG = ${TILE_DEG};

/** 区画のキー（"緯度の番号_経度の番号"）→ 読み込む関数。使うときに読み込む */
export const GEO_TILES: Record<string, () => GeoTile> = {
${list.map((k) => `  '${k}': () => require('../../assets/geo/tiles/${k}.json'),`).join('\n')}
};
`;
  writeFileSync(join(ROOT, 'src', 'analysis', 'geo-tiles.ts'), body(keys, 'スマホ用：全国。'));
  writeFileSync(
    join(ROOT, 'src', 'analysis', 'geo-tiles.web.ts'),
    body(keys.filter(inWeb), 'ブラウザ用：テストデータの範囲（栃木県と周り）だけ。ブラウザ版の読み込みを軽くするため。'),
  );
}

async function main() {
  const args = process.argv.slice(2);
  mkdirSync(CACHE_DIR, { recursive: true });
  const data = newData();
  if (args.includes('--from-extract')) {
    const file = join(CACHE_DIR, 'japan-extract.ndjson');
    if (!existsSync(file)) throw new Error(`取り出したファイルがありません：${file}（先に scripts/extract-osm-geo.py を動かす）`);
    await loadExtract(data, file);
    data.area = '日本全国（Geofabrik の日本全体のファイルから）';
  } else {
    if (!args.includes('--build-only')) {
      const only = args.includes('--only') ? [args[args.indexOf('--only') + 1]] : PREFS;
      for (const pref of only) await fetchPref(pref, args.includes('--refresh'));
    }
    loadPrefCaches(data);
    const left = PREFS.filter((p) => !existsSync(cachePath(p, 'main')));
    if (left.length) {
      console.log(`まだ取り出していない都道府県：${left.join('・')}`);
      data.area = `${PREFS.length - left.length}都道府県（Overpass から）`;
    }
  }
  build(data);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
