/**
 * テストデータのシナリオごとの判定（足りる／ぎりぎり／足りない）を表にする。
 * 使い方：npx tsx scripts/verdicts.ts
 */
import { analyze } from '../src/analysis/analyze';
import { DEFAULT_SETTINGS, toEvInput } from '../src/recording/settings';
import type { LocationPoint } from '../src/location/source';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const files: Record<string, { file: string; homeEnv: 'have' | 'none' }> = {
  A: { file: 'scenario-a', homeEnv: 'have' },
  B: { file: 'scenario-a', homeEnv: 'none' },
  C: { file: 'scenario-c', homeEnv: 'have' },
  D: { file: 'scenario-d', homeEnv: 'have' },
  E: { file: 'scenario-e', homeEnv: 'have' },
  F: { file: 'scenario-f', homeEnv: 'have' },
  G: { file: 'scenario-g', homeEnv: 'have' },
};
const start = Date.parse('2026-11-16T00:00:00+09:00');
for (const [id, f] of Object.entries(files)) {
  const pts = require(`../assets/test/${f.file}.json`) as LocationPoint[];
  for (const evKey of [process.argv[2] ?? DEFAULT_SETTINGS.evKey]) {
    const evInput = toEvInput({ ...DEFAULT_SETTINGS, homeEnv: f.homeEnv, evKey });
    const a = analyze(pts, { startedAt: start, days: 7, until: start + 7 * 86400000 - 1, evInput, answers: {} });
    const n = a.ev.normal;
    console.log(`${id} ${evKey} 距離${a.carKm.toFixed(0)}km 最小${Math.round(n.minSoc)}% → ${a.ev.verdict.level}：${a.ev.verdict.text}`);
  }
}
