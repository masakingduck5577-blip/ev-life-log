#!/usr/bin/env node
/**
 * 充電施設のデータ（charger-pipeline の out/）を、アプリとシミュレーターに取り込む。
 *
 *   node scripts/import-chargers.mjs [--from ../charger-pipeline/out] [--sim ../ev-life-simulator/chargers]
 *
 * 都道府県ごとに2つのファイルを作る（全国を1ファイルにまとめない）：
 *   <コード>-points.json  地図に出す点（id・経度・緯度・急速か）。表示範囲の県だけ読む
 *   <コード>-details.json 施設の詳細（タップしたとき・計算に使う）。chargers.geojson から地図アプリのURLを除いたもの
 *   index.json            県ごとの件数と範囲（どの県を読むかをこれで決める）
 * アプリ：assets/chargers/ と src/data/charger-files.ts（読み込み口）／シミュレーター：chargers/
 *
 * データ源は e-Mobility Power・OpenStreetMap・国土地理院だけ（料金は空欄）。出典は index.json の attribution。
 */
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const arg = (name, def) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : def;
};
const from = path.resolve(root, arg('--from', '../charger-pipeline/out'));
const simDir = path.resolve(root, arg('--sim', '../ev-life-simulator/chargers'));
const appDir = path.join(root, 'assets', 'chargers');

const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const index = readJson(path.join(from, 'index.json'));
const BANNED = /evsmart|google\.com\/maps\/place|goo\.gl|maps\.googleapis/i;

const outIndex = { attribution: index.attribution, builtAt: new Date().toISOString().slice(0, 10), prefectures: [] };
const files = new Map();
for (const p of index.prefectures) {
  const dir = path.join(from, p.dir);
  const gj = readJson(path.join(dir, 'chargers.geojson'));
  const pts = readJson(path.join(dir, 'points.json'));
  const rows = gj.features.map(({ geometry, properties: q }) => ({
    id: q.id,
    name: q.name,
    lat: geometry.coordinates[1],
    lng: geometry.coordinates[0],
    quick: q.quick,
    kind: q.kind,
    kw: q.max_kw,
    ports: q.ports,
    quickUnits: q.quick_units,
    normalUnits: q.normal_units,
    standards: q.standards,
    network: q.network,
    hours: q.hours,
    category: q.category,
    address: q.address,
    precision: q.coord_precision,
    needsCheck: q.needs_check,
    memo: q.memo,
    source: q.source,
    sourceUrl: q.source_url,
    checkedOn: q.checked_on,
    nav: q.nav_query,
  }));
  // 同じ値のくり返しを省く：ナビの目的地は「施設名 住所」と同じなら省く／eMPの出典URLは県で1つ／空の項目は書かない
  const empUrl = rows.find((r) => r.source.startsWith('e-Mobility'))?.sourceUrl ?? null;
  for (const r of rows) {
    if (r.nav === `${r.name} ${r.address}`) delete r.nav;
    if (r.sourceUrl === empUrl) delete r.sourceUrl;
    for (const k of Object.keys(r)) if (r[k] == null || r[k] === false) delete r[k];
  }
  const details = { pref_code: p.pref_code, pref: p.pref, attribution: gj.attribution, sourceUrl: empUrl, rows };
  const text = JSON.stringify(details);
  if (BANNED.test(text)) throw new Error(`${p.pref_code}: 使ってはいけないデータ源の痕跡`);
  if (pts.rows.length !== rows.length) throw new Error(`${p.pref_code}: points と details の件数が違う`);
  files.set(`${p.pref_code}-points.json`, JSON.stringify(pts));
  files.set(`${p.pref_code}-details.json`, text);
  const checkedOn = rows.map((r) => r.checkedOn).filter(Boolean).sort().pop() ?? null;
  const osm = rows.filter((r) => r.source === 'OpenStreetMap').length;
  outIndex.prefectures.push({ code: p.pref_code, pref: p.pref, count: p.count, quick: p.quick, osm, checkedOn, bbox: p.bbox });
}
files.set('index.json', JSON.stringify(outIndex, null, 1));

for (const dir of [appDir, simDir]) {
  fs.mkdirSync(dir, { recursive: true });
  for (const f of fs.readdirSync(dir)) if (/^(\d\d-(points|details)|index)\.json$/.test(f)) fs.rmSync(path.join(dir, f));
  for (const [name, text] of files) fs.writeFileSync(path.join(dir, name), text);
}

// アプリの読み込み口（require は呼んだときに読み込まれる）
const codes = outIndex.prefectures.map((p) => p.code);
const reg = `/* 自動で作られるファイル（scripts/import-chargers.mjs）。手で書き換えない。 */
import type { ChargerDetailsFile, ChargerPointsFile } from './chargers';

export const CHARGER_FILES: Record<string, { points: () => ChargerPointsFile; details: () => ChargerDetailsFile }> = {
${codes
  .map(
    (c) =>
      `  '${c}': {\n    points: () => require('../../assets/chargers/${c}-points.json'),\n    details: () => require('../../assets/chargers/${c}-details.json'),\n  },`,
  )
  .join('\n')}
};
`;
fs.writeFileSync(path.join(root, 'src', 'data', 'charger-files.ts'), reg);

const total = outIndex.prefectures.reduce((s, p) => s + p.count, 0);
console.log(`取り込み：${codes.join(' ')}（${total}件）→ ${path.relative(root, appDir)} / ${simDir}`);
