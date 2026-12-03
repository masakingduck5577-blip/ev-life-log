/**
 * 開発用の画面で書き出した記録（JSON）を、テストデータ（位置の点の列）にする。
 *
 *   node scripts/recording-to-test.mjs <書き出したファイル.json> <名前>
 *   → assets/test/real-<名前>.json
 *
 * 本物の位置が入るので、リポジトリに入れるかはチームで決める（入れないなら .gitignore に足す）。
 */
import { readFileSync, writeFileSync } from 'node:fs';

const [src, name] = process.argv.slice(2);
if (!src || !name) {
  console.error('使い方：node scripts/recording-to-test.mjs <書き出したファイル.json> <名前>');
  process.exit(1);
}
const data = JSON.parse(readFileSync(src, 'utf8'));
const points = Array.isArray(data) ? data : data.points;
if (!Array.isArray(points)) throw new Error('points が見つかりません');
const out = `assets/test/real-${name}.json`;
writeFileSync(out, `[\n${points.map((p) => JSON.stringify(p)).join(',\n')}\n]\n`);
const days = new Set(points.map((p) => p.t.slice(0, 10))).size;
console.log(`${out}：${points.length}点・${days}日分（記録が動いていた印 ${data.alive?.length ?? 0}件）`);
