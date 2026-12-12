/**
 * 判定の前後の比べ：tests/scenarios.ts の試算を、今の判定（src/analysis/trips.ts）で見て表にする。
 * 使い方：npx tsx scripts/compare-trips.ts [判定のファイル（省くと src/analysis/trips.ts）]
 */
import { SCENARIOS } from '../tests/scenarios';

async function main() {
const file = process.argv[2] ?? '../src/analysis/trips';
const { detectTrips } = (await import(file)) as typeof import('../src/analysis/trips');

console.log('| 試算 | 正しい答え（車・電車） | 判定 | 聞く | 合うか |');
console.log('|---|---|---|---|---|');
for (const make of SCENARIOS) {
  const s = make();
  const trips = detectTrips(s.points);
  const car = trips.filter((t) => t.guess === 'car');
  const train = trips.filter((t) => t.guess === 'train');
  const ask = trips.filter((t) => t.needsAnswer).length;
  const text = trips.map((t) => `${t.guess === 'car' ? '車' : t.guess === 'train' ? '電車' : 'ほか'}${t.distanceKm.toFixed(1)}km`).join('・') || 'なし';
  // 車の距離が道の長さと合うか（道の長さが分かる試算だけ）
  const roadM = s.info?.roadM ?? (s.expect.train === 0 ? s.info?.pathM : undefined);
  const carKmOk = roadM == null || car.length !== 1 || Math.abs(car[0].distanceKm - roadM / 1000) < 0.8;
  const ok = car.length === s.expect.car && (s.expect.train === 0 ? train.length === 0 : train.length >= 1) && carKmOk;
  console.log(`| ${s.name} | ${s.expect.car}・${s.expect.train} | ${text} | ${ask} | ${ok ? '○' : '×'} |`);
}
}

void main();
