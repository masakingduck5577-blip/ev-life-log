/**
 * テストデータ（栃木県宇都宮市周辺の架空の1週間）を作る。
 *
 *   node scripts/make-test-data.mjs
 *
 * 出力：assets/test/scenario-a.json（点の列）。c・d・e・f・g も同じ
 * 点の形は iPhone で取るものと同じ：{ t, lat, lng, speed(m/s), accuracy(m), activity }
 * 完成した運転の一覧は入れない（運転の判定はアプリ側のコードで行う）。
 *
 * 決まった乱数（シード）を使うので、何度作っても同じデータになる。
 *
 * 注意
 * - 場所の名前はすべて架空。車の道は手で決めた通過点を結んだだけで、実際の道路に正確には沿わない。
 * - 電車・LRT・新幹線・高速道路は、assets/geo/ の OSM のデータ（© OpenStreetMap contributors, ODbL）の
 *   線路と道路の上をたどって作る（線路との重なりの判定を試すため）。先に scripts/fetch-osm-geo.mjs を動かしておく。
 * - 家の点は、田畑の多いあたりに置いている。人の家に重なっていないか、地図で確かめてから使う。
 */

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/* ---------- 乱数（シードつき） ---------- */
function mulberry32(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
let rand = mulberry32(1);
const between = (a, b) => a + (b - a) * rand();
const gauss = () => {
  const u = 1 - rand();
  const v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
};

/* ---------- 時刻（日本時間） ---------- */
const JST = 9 * 60 * 60 * 1000;
const MIN = 60 * 1000;
/** 2026-11-16（月）0:00 日本時間 */
const WEEK_START = Date.UTC(2026, 10, 16) - JST;
const at = (day, hh, mm, ss = 0) => WEEK_START + (day - 1) * 24 * 60 * MIN + (hh * 60 + mm) * MIN + ss * 1000;
const iso = (ms) => {
  const d = new Date(Math.round(ms / 1000) * 1000 + JST);
  return d.toISOString().replace(/\.\d{3}Z$/, '+09:00');
};

/* ---------- 地理 ---------- */
const R = 6371000;
const rad = (d) => (d * Math.PI) / 180;
function dist(a, b) {
  const dLat = rad(b[0] - a[0]);
  const dLng = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
/** 道（通過点の列）の上で、始まりから s メートルの位置 */
function makePath(points) {
  const cum = [0];
  for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + dist(points[i - 1], points[i]));
  const length = cum[cum.length - 1];
  const pos = (s) => {
    s = Math.max(0, Math.min(length, s));
    let i = 1;
    while (i < cum.length - 1 && cum[i] < s) i++;
    const seg = cum[i] - cum[i - 1] || 1;
    const f = (s - cum[i - 1]) / seg;
    const a = points[i - 1];
    const b = points[i];
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  };
  /** 点 q にいちばん近い道の上の位置（m）と、そこまでの距離（m） */
  const at = (q) => {
    let best = { s: 0, d: Infinity };
    for (let s = 0; s <= length; s += 10) {
      const d = dist(pos(s), q);
      if (d < best.d) best = { s, d };
    }
    return best;
  };
  return { length, pos, at };
}
/** 誤差をのせる（accuracy の半分くらいの揺れ） */
function jitter(p, accuracy) {
  const m = (accuracy / 2) * gauss();
  const ang = rand() * 2 * Math.PI;
  const dLat = (m * Math.cos(ang)) / 111320;
  const dLng = (m * Math.sin(ang)) / (111320 * Math.cos(rad(p[0])));
  return [p[0] + dLat, p[1] + dLng];
}

/* ---------- OSM の線路・高速道路の上をたどる ---------- */
const GEO = join(ROOT, 'assets', 'geo');

/** ポリライン形式（小数5桁）の文字列を、座標の並びにもどす（src/analysis/rail.ts と同じ） */
function decodePolyline(str) {
  const out = [];
  let i = 0;
  let lat = 0;
  let lng = 0;
  const next = () => {
    let result = 0;
    let shift = 0;
    let b;
    do {
      b = str.charCodeAt(i++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (i < str.length) {
    lat += next();
    lng += next();
    out.push([lat / 1e5, lng / 1e5]);
  }
  return out;
}

/** テストデータの範囲（栃木県と周り）の区画を読み込む */
function loadGeo(box = { minLat: 36.0, maxLat: 37.2, minLng: 139.3, maxLng: 140.3 }) {
  const { tileDeg } = JSON.parse(readFileSync(join(GEO, 'meta.json'), 'utf8'));
  const rails = [];
  const motorways = [];
  const stations = new Map();
  for (const file of readdirSync(join(GEO, 'tiles'))) {
    const [y, x] = file.replace('.json', '').split('_').map(Number);
    if ((y + 1) * tileDeg < box.minLat || y * tileDeg > box.maxLat || (x + 1) * tileDeg < box.minLng || x * tileDeg > box.maxLng) continue;
    const t = JSON.parse(readFileSync(join(GEO, 'tiles', file), 'utf8'));
    for (const r of t.r) rails.push({ ...r, c: decodePolyline(r.c) });
    for (const m of t.m) motorways.push({ ...m, c: decodePolyline(m.c) });
    for (const st of t.s) stations.set(`${st.n}|${st.t}|${st.p}`, st);
  }
  return { rails, motorways, stations: [...stations.values()] };
}
const GEO_DATA = loadGeo();
const RAIL_DATA = { rails: GEO_DATA.rails, stations: GEO_DATA.stations };
const MOTORWAY_DATA = { motorways: GEO_DATA.motorways };

/** 駅・停留場の位置（同じ名前がいくつかあれば最初のもの） */
function station(name, type = 'station') {
  const s = RAIL_DATA.stations.find((x) => x.n === name && x.t === type);
  if (!s) throw new Error(`駅が見つかりません：${name}`);
  return s.p;
}

/** 線の集まりの上で、from に近い点から to に近い点までの最短の道（ダイクストラ法） */
function routeOn(lines, from, to) {
  const id = (p) => `${p[0]},${p[1]}`;
  const nodes = new Map();
  const edges = new Map();
  const add = (a, b) => {
    const d = dist(a, b);
    for (const [x, y] of [[a, b], [b, a]]) {
      nodes.set(id(x), x);
      if (!edges.has(id(x))) edges.set(id(x), []);
      edges.get(id(x)).push([id(y), d]);
    }
  };
  const segs = [];
  for (const line of lines) {
    const c = line.c;
    for (let i = 1; i < c.length; i++) {
      add(c[i - 1], c[i]);
      segs.push([c[i - 1], c[i]]);
    }
  }
  // 線を間引くと、分かれ道で線の端が別の線の途中に乗るだけになる。また、上りと下りの線路は離れてつながっていない。
  // そこで、どの点も20m以内の別の線につなぐ（テストデータの道を作るためだけ）
  for (const [key] of [...edges]) {
    const p = nodes.get(key);
    let best = null;
    for (const [a, b] of segs) {
      if (id(a) === key || id(b) === key) continue;
      const q = project(p, a, b);
      const d = dist(p, q);
      if (d < 20 && (!best || d < best.d)) best = { d, q, a, b };
    }
    if (best) {
      add(p, best.q);
      add(best.q, best.a);
      add(best.q, best.b);
    }
  }
  const closest = (p) => [...nodes.values()].reduce((best, q) => (dist(p, q) < dist(p, best) ? q : best));
  const start = id(closest(from));
  const goal = id(closest(to));
  const best = new Map([[start, 0]]);
  const prev = new Map();
  const open = new Set([start]);
  while (open.size) {
    let cur = null;
    for (const n of open) if (cur == null || best.get(n) < best.get(cur)) cur = n;
    open.delete(cur);
    if (cur === goal) break;
    for (const [next, d] of edges.get(cur) ?? []) {
      const nd = best.get(cur) + d;
      if (nd < (best.get(next) ?? Infinity)) {
        best.set(next, nd);
        prev.set(next, cur);
        open.add(next);
      }
    }
  }
  if (!best.has(goal)) throw new Error('道がつながっていません');
  const path = [];
  for (let n = goal; n; n = prev.get(n)) path.unshift(nodes.get(n));
  return path;
}
/** 点 p から線分 a-b にいちばん近い点 */
function project(p, a, b) {
  const k = Math.cos(rad(p[0]));
  const ax = a[1] * k, ay = a[0], bx = b[1] * k, by = b[0], px = p[1] * k, py = p[0];
  const dx = bx - ax, dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len));
  return [ay + t * dy, (ax + t * dx) / k];
}
const railRoute = (filter, from, to) => routeOn(RAIL_DATA.rails.filter(filter), from, to);
const motorwayRoute = (name, from, to) => routeOn(MOTORWAY_DATA.motorways.filter((m) => m.n === name), from, to);

/* ---------- 架空の場所（名前はすべて架空） ---------- */
const PLACES = {
  home: { name: 'みどり台の家', at: [36.5902, 139.9848] },
  office: { name: '駅東口のオフィス', at: [36.5586, 139.9046] },
  super: { name: 'ひばりスーパー', at: [36.5668, 139.9565] },
  mall: { name: '東部ショッピングモール', at: [36.553, 139.9302] },
  busHome: { name: 'みどり台バス停', at: [36.5868, 139.9822] },
  busStation: { name: '駅東口バス停', at: [36.5596, 139.9012] },
  // 駅は OSM の位置（宇都宮駅・雀宮駅）
  stationA: { name: '宇都宮駅（JR宇都宮線）', at: station('宇都宮') },
  stationB: { name: '雀宮駅（JR宇都宮線）', at: station('雀宮') },
  cafe: { name: '南のカフェ', at: [36.4925, 139.8785] },
  // LRT の停留場と新幹線の駅（OSM の位置）
  lrtHome: { name: 'ゆいの杜西（LRT）', at: station('ゆいの杜西', 'tram_stop') },
  lrtStation: { name: '宇都宮駅東口（LRT）', at: station('宇都宮駅東口', 'tram_stop') },
  oyama: { name: '小山駅（新幹線）', at: station('小山') },
  oyamaCafe: { name: '小山のカフェ', at: [36.3138, 139.8037] },
  nikko: { name: '日光の観光駐車場', at: [36.748, 139.602] },
  // シナリオE：実在の公開の充電スポット（Web版シミュレーターの公式一覧にあるもの）
  charger: { name: 'ENEOS アニマート柳田SS（急速）', at: [36.569679, 139.961594] },
};

// 道（通過点）。おおよその位置
const ROAD_HOME_TO_MAIN = [PLACES.home.at, [36.5868, 139.9822], [36.5795, 139.9785], [36.5702, 139.9702], [36.5662, 139.9602]];
const ROAD_MAIN_TO_OFFICE = [[36.5662, 139.9602], [36.5641, 139.9451], [36.5622, 139.9301], [36.5606, 139.9152], [36.5593, 139.9062], PLACES.office.at];
const ROAD_HOME_TO_OFFICE = [...ROAD_HOME_TO_MAIN, ...ROAD_MAIN_TO_OFFICE.slice(1)];
const ROAD_OFFICE_TO_SUPER = [...[...ROAD_MAIN_TO_OFFICE].reverse(), PLACES.super.at];
const ROAD_SUPER_TO_HOME = [PLACES.super.at, [36.5662, 139.9602], ...[...ROAD_HOME_TO_MAIN].reverse().slice(1)];
const ROAD_HOME_TO_MALL = [...ROAD_HOME_TO_MAIN, [36.5641, 139.9451], [36.5575, 139.9365], PLACES.mall.at];
const ROAD_HOME_TO_SUPER = [...ROAD_HOME_TO_MAIN, PLACES.super.at];
const BUS_ROUTE = [PLACES.busHome.at, [36.5795, 139.9785], [36.5702, 139.9702], [36.5662, 139.9602], [36.5641, 139.9451], [36.5622, 139.9301], [36.5606, 139.9152], [36.5598, 139.9062], PLACES.busStation.at];
// JR宇都宮線（宇都宮駅 → 雀宮駅）：OSM の線路の上
const RAIL = railRoute((r) => r.k === 'rail' && !r.hs && r.n.includes('東北本線'), PLACES.stationA.at, PLACES.stationB.at);
// LRT（ゆいの杜西 → 宇都宮駅東口）：鬼怒通りの道路の上の区間を含む
const LRT = railRoute((r) => r.k === 'tram', PLACES.lrtHome.at, PLACES.lrtStation.at);
// 東北新幹線（宇都宮駅 → 小山駅）
const SHINKANSEN = railRoute((r) => r.hs === 1, PLACES.stationA.at, PLACES.oyama.at);
const rev = (p) => [...p].reverse();
const ROAD_OFFICE_TO_CHARGER = [...rev(ROAD_MAIN_TO_OFFICE), [36.5675, 139.961], PLACES.charger.at];
const ROAD_CHARGER_TO_HOME = [PLACES.charger.at, [36.5702, 139.9702], [36.5795, 139.9785], [36.5868, 139.9822], PLACES.home.at];
const ROAD_HOME_TO_PICKUP = [...ROAD_HOME_TO_MAIN, ...ROAD_MAIN_TO_OFFICE.slice(1, -1), PLACES.busStation.at];
// 日光へ：市の中心を通って北西へ。宇都宮IC〜日光IC は日光宇都宮道路（OSM の高速道路の上）
const ROAD_HOME_TO_CITY = [...ROAD_HOME_TO_MAIN, [36.5641, 139.9451], [36.5622, 139.9301], [36.5606, 139.9152], [36.56, 139.9], [36.564, 139.88], [36.58, 139.865], [36.609, 139.835]];
const NIKKO_MOTORWAY = motorwayRoute('日光宇都宮道路', [36.609, 139.835], [36.735, 139.645]);
const ROAD_CITY_TO_NIKKO = [[36.609, 139.835], ...NIKKO_MOTORWAY, PLACES.nikko.at];

/* ---------- 点を作る ---------- */
const out = [];
const push = (ms, p, speed, accuracy, activity) => {
  const [lat, lng] = jitter(p, accuracy);
  out.push({
    t: iso(ms),
    lat: +lat.toFixed(6),
    lng: +lng.toFixed(6),
    speed: +Math.max(0, speed).toFixed(1),
    accuracy: Math.round(accuracy),
    activity,
  });
};

const MODES = {
  car: { cruise: [11, 16], accel: 1.5, brake: 2, stopEvery: 650, stopProb: 0.4, stopWait: [20, 70], every: 5, everyStopped: 15, acc: [5, 10], activity: 'automotive' },
  bus: { cruise: [9, 12], accel: 1, brake: 1.2, stopEvery: 450, stopProb: 0.85, stopWait: [15, 45], every: 5, everyStopped: 15, acc: [6, 12], activity: 'automotive' },
  carFast: { cruise: [20, 23], accel: 1.2, brake: 2, stopEvery: 4000, stopProb: 0.15, stopWait: [20, 60], every: 5, everyStopped: 15, acc: [5, 10], activity: 'automotive' },
  // 電車：道のそばの駅ごとに止まる（OSM の駅の位置）
  train: { cruise: [22, 27], accel: 0.7, brake: 0.8, stopEvery: Infinity, stopProb: 0, stopAt: 'station', stopWait: [20, 40], every: 5, everyStopped: 15, acc: [8, 20], activity: 'automotive' },
  // LRT：道路の上は時速40kmまで。停留場ごとに止まる（OSM の停留場の位置）
  lrt: { cruise: [10, 11], accel: 0.9, brake: 1, stopEvery: Infinity, stopProb: 0, stopAt: 'tram_stop', stopWait: [20, 40], every: 5, everyStopped: 15, acc: [6, 14], activity: 'automotive' },
  // 新幹線：時速230〜260km
  shinkansen: { cruise: [64, 72], accel: 0.6, brake: 0.8, stopEvery: Infinity, stopProb: 0, stopWait: [0, 0], every: 5, everyStopped: 15, acc: [8, 20], activity: 'automotive' },
};

/** 乗り物で道を進む。着いた時刻を返す */
function ride(mode, path, startMs) {
  const m = MODES[mode];
  const p = makePath(path);
  // 止まる場所（信号・バス停、または道のそばの駅・停留場）と終点
  const stops = [];
  if (m.stopAt) {
    for (const st of RAIL_DATA.stations) {
      if (st.t !== m.stopAt) continue;
      const { s, d } = p.at(st.p);
      if (d < 40 && s > 100 && s < p.length - 100 && stops.every((x) => Math.abs(x - s) > 150)) stops.push(s);
    }
    stops.sort((a, b) => a - b);
  }
  for (let s = m.stopEvery; s < p.length - 100; s += m.stopEvery * between(0.7, 1.3)) {
    if (rand() < m.stopProb) stops.push(s);
  }
  stops.push(p.length);
  const cruise = between(...m.cruise);
  let s = 0;
  let v = 0;
  let t = startMs;
  let lastOut = -Infinity;
  let stopIdx = 0;
  while (true) {
    const next = stops[stopIdx];
    const d = next - s;
    if (d <= 1 && v < 0.6) {
      // 止まった
      if (stopIdx === stops.length - 1) break;
      const wait = between(...m.stopWait);
      for (let w = 0; w < wait; w += m.everyStopped) push(t + w * 1000, p.pos(s), 0, between(...m.acc), m.activity);
      t += wait * 1000;
      lastOut = t;
      stopIdx++;
      v = 0;
      continue;
    }
    const target = Math.min(cruise * between(0.9, 1.05), Math.sqrt(2 * m.brake * Math.max(0, d - 1)));
    v = v < target ? Math.min(target, v + m.accel) : Math.max(target, v - m.brake);
    v = Math.max(v, 0.5);
    s = Math.min(next, s + v);
    t += 1000;
    if (t - lastOut >= m.every * 1000) {
      push(t, p.pos(s), v, between(...m.acc), m.activity);
      lastOut = t;
    }
  }
  return t;
}

/** 歩く。着いた時刻を返す */
function walk(path, startMs) {
  const p = makePath(path);
  const speed = between(1.1, 1.5);
  const dur = p.length / speed;
  for (let x = 0; x <= dur; x += 10) push(startMs + x * 1000, p.pos(x * speed), speed * between(0.85, 1.15), between(8, 16), 'walking');
  return startMs + dur * 1000;
}

/** 止まっている（建物の中など）。終わりの時刻を返す。夜（23時〜6時）は点を出さない */
function stay(place, fromMs, toMs, indoor = true) {
  for (let t = fromMs; t < toMs; t += 10 * MIN) {
    const hour = new Date(t + JST).getUTCHours();
    if (hour >= 23 || hour < 6) continue;
    push(t, place, 0, indoor ? between(20, 50) : between(8, 15), 'stationary');
  }
  return toMs;
}

/** 少し歩く（駐車場から建物まで など） */
const near = (p, dLat, dLng) => [p[0] + dLat, p[1] + dLng];
const shortWalk = (from, to, startMs) => walk([from, to], startMs);

/* ---------- シナリオの部品 ---------- */
const H = PLACES.home.at;
const O = PLACES.office.at;
const S = PLACES.super.at;
const DESK = near(O, 0.0006, -0.0004);
const SUPER_IN = near(S, 0.0004, 0.0003);

/** 朝：車で通勤 */
function morningByCar(day, t) {
  t = stay(H, t, at(day, 7, 40 + Math.round(between(0, 10))));
  t = ride('car', ROAD_HOME_TO_OFFICE, t);
  return shortWalk(O, DESK, t);
}
/** 昼：歩いて外へ */
function lunchWalk(day, t) {
  t = stay(DESK, t, at(day, 12, 5));
  t = walk([DESK, near(O, 0.0018, -0.0021), near(O, 0.0025, -0.0035)], t);
  t = stay(near(O, 0.0025, -0.0035), t, t + between(30, 40) * MIN);
  return walk([near(O, 0.0025, -0.0035), near(O, 0.0018, -0.0021), DESK], t);
}
/** 夕方：車で帰る。寄り道（スーパー・充電スポット）を選べる */
function eveningByCar(day, t, via = null) {
  t = stay(DESK, t, at(day, 17, 35 + Math.round(between(0, 20))));
  t = shortWalk(DESK, O, t);
  if (via === 'super') {
    t = ride('car', ROAD_OFFICE_TO_SUPER, t);
    t = shortWalk(S, SUPER_IN, t);
    t = stay(SUPER_IN, t, t + between(18, 28) * MIN);
    t = shortWalk(SUPER_IN, S, t);
    return ride('car', ROAD_SUPER_TO_HOME, t);
  }
  if (via === 'charger') {
    // 充電スポットで20〜25分（車の中で待つ）
    t = ride('car', ROAD_OFFICE_TO_CHARGER, t);
    t = stay(PLACES.charger.at, t, t + between(20, 25) * MIN, false);
    return ride('car', ROAD_CHARGER_TO_HOME, t);
  }
  return ride('car', rev(ROAD_HOME_TO_OFFICE), t);
}
/** 夕方：駅へお迎え（車の中で10〜20分待つ） */
function pickup(day, t) {
  t = stay(H, t, at(day, 18, 40 + Math.round(between(0, 15))));
  t = ride('car', ROAD_HOME_TO_PICKUP, t);
  t = stay(PLACES.busStation.at, t, t + between(10, 20) * MIN, false);
  return ride('car', rev(ROAD_HOME_TO_PICKUP), t);
}
/** バスで通勤（行き・帰り） */
function busCommute(day, t) {
  t = stay(H, t, at(day, 7, 25));
  t = walk([H, PLACES.busHome.at], t);
  t = stay(PLACES.busHome.at, t, t + between(3, 6) * MIN, false);
  t = ride('bus', BUS_ROUTE, t);
  t = walk([PLACES.busStation.at, O, DESK], t);
  t = stay(DESK, t, at(day, 17, 50));
  t = walk([DESK, O, PLACES.busStation.at], t);
  t = stay(PLACES.busStation.at, t, t + between(4, 9) * MIN, false);
  t = ride('bus', rev(BUS_ROUTE), t);
  return walk([PLACES.busHome.at, H], t);
}
/** バスと電車で南の駅のカフェへ */
function busAndTrain(day, t) {
  t = stay(H, t, at(day, 9, 50));
  t = walk([H, PLACES.busHome.at], t);
  t = stay(PLACES.busHome.at, t, t + between(3, 6) * MIN, false);
  t = ride('bus', BUS_ROUTE, t);
  t = walk([PLACES.busStation.at, [36.5594, 139.8998], PLACES.stationA.at], t);
  t = stay(PLACES.stationA.at, t, t + between(6, 9) * MIN);
  t = ride('train', RAIL, t);
  t = walk([PLACES.stationB.at, PLACES.cafe.at], t);
  t = stay(PLACES.cafe.at, t, at(day, 14, 30));
  t = walk([PLACES.cafe.at, PLACES.stationB.at], t);
  t = stay(PLACES.stationB.at, t, t + between(5, 10) * MIN);
  t = ride('train', rev(RAIL), t);
  t = walk([PLACES.stationA.at, [36.5594, 139.8998], PLACES.busStation.at], t);
  t = stay(PLACES.busStation.at, t, t + between(5, 12) * MIN, false);
  t = ride('bus', rev(BUS_ROUTE), t);
  return walk([PLACES.busHome.at, H], t);
}
/** LRT で宇都宮駅東口へ（家から停留場まで歩く。鬼怒通りの区間を通る） */
function lrtTrip(day, t) {
  t = stay(H, t, at(day, 10, 0));
  t = walk([H, [36.578, 139.9862], PLACES.lrtHome.at], t);
  t = stay(PLACES.lrtHome.at, t, t + between(4, 8) * MIN, false);
  t = ride('lrt', LRT, t);
  t = walk([PLACES.lrtStation.at, near(PLACES.lrtStation.at, 0.0012, 0.0015)], t);
  t = stay(near(PLACES.lrtStation.at, 0.0012, 0.0015), t, at(day, 14, 0));
  t = walk([near(PLACES.lrtStation.at, 0.0012, 0.0015), PLACES.lrtStation.at], t);
  t = stay(PLACES.lrtStation.at, t, t + between(4, 8) * MIN, false);
  t = ride('lrt', rev(LRT), t);
  return walk([PLACES.lrtHome.at, [36.578, 139.9862], H], t);
}
/** バスで宇都宮駅へ行き、新幹線で小山へ */
function shinkansenTrip(day, t) {
  t = stay(H, t, at(day, 9, 30));
  t = walk([H, PLACES.busHome.at], t);
  t = stay(PLACES.busHome.at, t, t + between(3, 6) * MIN, false);
  t = ride('bus', BUS_ROUTE, t);
  t = walk([PLACES.busStation.at, [36.5594, 139.8998], PLACES.stationA.at], t);
  t = stay(PLACES.stationA.at, t, t + between(8, 12) * MIN);
  t = ride('shinkansen', SHINKANSEN, t);
  t = walk([PLACES.oyama.at, PLACES.oyamaCafe.at], t);
  t = stay(PLACES.oyamaCafe.at, t, at(day, 14, 0));
  t = walk([PLACES.oyamaCafe.at, PLACES.oyama.at], t);
  t = stay(PLACES.oyama.at, t, t + between(8, 12) * MIN);
  t = ride('shinkansen', rev(SHINKANSEN), t);
  t = walk([PLACES.stationA.at, [36.5594, 139.8998], PLACES.busStation.at], t);
  t = stay(PLACES.busStation.at, t, t + between(5, 12) * MIN, false);
  t = ride('bus', rev(BUS_ROUTE), t);
  return walk([PLACES.busHome.at, H], t);
}
/** 日曜：車でショッピングモール、夕方にスーパー */
function sundayShopping(day, t) {
  const M = PLACES.mall.at;
  const MALL_IN = near(M, 0.0007, 0.0005);
  t = stay(H, t, at(day, 10, 30));
  t = ride('car', ROAD_HOME_TO_MALL, t);
  t = shortWalk(M, MALL_IN, t);
  t = stay(MALL_IN, t, t + between(80, 100) * MIN);
  t = shortWalk(MALL_IN, M, t);
  t = ride('car', rev(ROAD_HOME_TO_MALL), t);
  t = stay(H, t, at(day, 16, 0));
  t = ride('car', ROAD_HOME_TO_SUPER, t);
  t = shortWalk(S, SUPER_IN, t);
  t = stay(SUPER_IN, t, t + between(15, 25) * MIN);
  t = shortWalk(SUPER_IN, S, t);
  return ride('car', rev(ROAD_HOME_TO_SUPER), t);
}
/** 車で日光へ遠出（片道約50km。一部は自動車専用道路） */
function nikkoTrip(day, t) {
  const P = PLACES.nikko.at;
  const IN = near(P, 0.0012, 0.0009);
  t = stay(H, t, at(day, 8, 30));
  t = ride('car', ROAD_HOME_TO_CITY, t);
  t = ride('carFast', ROAD_CITY_TO_NIKKO, t);
  t = walk([P, IN], t);
  t = stay(IN, t, t + between(170, 200) * MIN, false);
  t = walk([IN, P], t);
  t = ride('carFast', rev(ROAD_CITY_TO_NIKKO), t);
  return ride('car', rev(ROAD_HOME_TO_CITY), t);
}
/** 家に少しだけ（充電しない60分未満）寄ってから、もう一度日光へ往復（現地は15〜25分） */
function nikkoAgain(t, waitMin) {
  const P = PLACES.nikko.at;
  t = stay(H, t, t + waitMin * MIN);
  t = ride('car', ROAD_HOME_TO_CITY, t);
  t = ride('carFast', ROAD_CITY_TO_NIKKO, t);
  t = stay(P, t, t + between(15, 25) * MIN, false);
  t = ride('carFast', rev(ROAD_CITY_TO_NIKKO), t);
  return ride('car', rev(ROAD_HOME_TO_CITY), t);
}
const begin = (seed) => {
  rand = mulberry32(seed);
  out.length = 0;
  return WEEK_START;
};
const finish = (t) => {
  stay(H, t, at(8, 0, 0));
  return [...out];
};

/* ---------- シナリオA：通勤＋買い物・家で充電できる（Bも同じ点を使う） ---------- */
function scenarioA() {
  let t = begin(20261116);
  for (let day = 1; day <= 5; day++) {
    t = morningByCar(day, t);
    if (day % 2 === 1) t = lunchWalk(day, t);
    t = eveningByCar(day, t, day === 2 || day === 4 ? 'super' : null);
  }
  t = busAndTrain(6, t);
  t = sundayShopping(7, t);
  return finish(t);
}

/* ---------- シナリオC：平日は通勤、土曜に日光へ遠出、日曜に電車 ---------- */
function scenarioC() {
  let t = begin(20261117);
  for (let day = 1; day <= 5; day++) {
    t = morningByCar(day, t);
    if (day % 2 === 1) t = lunchWalk(day, t);
    t = eveningByCar(day, t, day === 3 ? 'super' : null);
  }
  t = nikkoTrip(6, t);
  t = busAndTrain(7, t);
  return finish(t);
}

/* ---------- シナリオD：お迎えが多い（週4回、駅で10〜20分待つ）。水曜はバスで通勤、土曜の昼は LRT ---------- */
function scenarioD() {
  let t = begin(20261118);
  for (let day = 1; day <= 5; day++) {
    if (day === 3) {
      t = busCommute(day, t);
    } else {
      t = morningByCar(day, t);
      t = eveningByCar(day, t, day === 2 ? 'super' : null);
    }
    if (day !== 4) t = pickup(day, t);
  }
  t = lrtTrip(6, t);
  t = pickup(6, t);
  t = sundayShopping(7, t);
  return finish(t);
}

/* ---------- シナリオE：EVに乗っている人（金曜の帰りに充電スポットで急速充電）。土曜は新幹線 ---------- */
function scenarioE() {
  let t = begin(20261119);
  for (let day = 1; day <= 5; day++) {
    t = morningByCar(day, t);
    if (day % 2 === 1) t = lunchWalk(day, t);
    t = eveningByCar(day, t, day === 5 ? 'charger' : day === 2 || day === 4 ? 'super' : null);
  }
  t = shinkansenTrip(6, t);
  t = sundayShopping(7, t);
  return finish(t);
}

/* ---------- シナリオF：土曜に日光へ2往復と夜の食事（家の充電だけでは「ぎりぎり」：20%を下回るが0%にはならない） ---------- */
function scenarioF() {
  let t = begin(20261120);
  for (let day = 1; day <= 5; day++) {
    t = morningByCar(day, t);
    t = eveningByCar(day, t, day === 3 ? 'super' : null);
  }
  t = nikkoTrip(6, t);
  t = nikkoAgain(t, 30);
  // 夜に町の西まで食事（片道約17km）
  const CITY = ROAD_HOME_TO_CITY[ROAD_HOME_TO_CITY.length - 1];
  t = stay(H, t, t + 30 * MIN);
  t = ride('car', ROAD_HOME_TO_CITY, t);
  t = stay(CITY, t, t + between(50, 70) * MIN);
  t = ride('car', rev(ROAD_HOME_TO_CITY), t);
  t = sundayShopping(7, t);
  return finish(t);
}

/* ---------- シナリオG：土曜に日光へ3往復（家の充電だけでは「足りない」：途中で0%になる） ---------- */
function scenarioG() {
  let t = begin(20261121);
  for (let day = 1; day <= 5; day++) {
    t = morningByCar(day, t);
    t = eveningByCar(day, t, day === 3 ? 'super' : null);
  }
  t = nikkoTrip(6, t);
  t = nikkoAgain(t, 30);
  t = nikkoAgain(t, 30);
  t = sundayShopping(7, t);
  return finish(t);
}

/* ---------- 書き出し ---------- */
/**
 * 詰めた形にする（読むのは src/recording/test-data-pack.ts の unpackPoints）。
 * 項目ごとに並べ、時刻（秒）・緯度・経度（×1,000,000）は1つ前との差にする。中身は点の列と同じ。
 */
function pack(points) {
  const out = { v: 1, t: [], lat: [], lng: [], speed: [], accuracy: [], activity: '' };
  let t = 0;
  let lat = 0;
  let lng = 0;
  for (const p of points) {
    const pt = Date.parse(p.t) / 1000;
    const plat = Math.round(p.lat * 1e6);
    const plng = Math.round(p.lng * 1e6);
    out.t.push(pt - t);
    out.lat.push(plat - lat);
    out.lng.push(plng - lng);
    out.speed.push(Math.round(p.speed * 10));
    out.accuracy.push(p.accuracy);
    out.activity += p.activity[0];
    t = pt;
    lat = plat;
    lng = plng;
  }
  return out;
}

function write(file, points) {
  const path = join(ROOT, 'assets', 'test', file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(pack(points)) + '\n');
  const byAct = points.reduce((a, p) => ((a[p.activity] = (a[p.activity] || 0) + 1), a), {});
  console.log(`${file}: ${points.length} 点`, byAct, `${points[0].t} 〜 ${points[points.length - 1].t}`);
}

write('scenario-a.json', scenarioA());
write('scenario-c.json', scenarioC());
write('scenario-d.json', scenarioD());
write('scenario-e.json', scenarioE());
write('scenario-f.json', scenarioF());
write('scenario-g.json', scenarioG());
