/// <reference types="node" />
/** 電池の残りの計算（src/analysis/ev.ts）のテスト。動かし方：npm test */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { calcEv, FULL_SOC, SAFE_SOC, type EvInput } from '../src/analysis/ev';
import type { Stop, Trip } from '../src/analysis/trips';

const DAY0 = Date.parse('2026-10-05T00:00:00+09:00'); // 10月（F≒94.1%）
const input: EvInput = { evKey: 'n-one-e', homeEnv: 'none', gasKmPerL: null, gasFeKind: 'real', gasPrice: 170, homePrice: 36, publicPrice: 60 };

function trip(day: number, startH: number, km: number, hours: number): Trip {
  const start = DAY0 + day * 86400000 + startH * 3600000;
  const p = { lat: 36.5, lng: 139.9 };
  return {
    id: String(start), start, end: start + hours * 3600000, from: p, to: p, distanceKm: km, maxSpeedKmh: 80,
    guess: 'car', kind: 'car', reason: null, needsAnswer: false, waitMin: 0, waits: [], path: [],
  };
}

test('運転しなかった日は満充電のまま平ら', () => {
  const r = calcEv(input, [], [] as Stop[], DAY0, 3, DAY0 + 3 * 86400000 - 1);
  assert.ok(r.normal.trace.every((p) => p.soc === FULL_SOC));
  assert.equal(r.normal.publicCharges, 0);
});

test('外出中に20%まで減ったら1回と数え、80%まで充電した想定で続ける', () => {
  // N-ONE e: 295km × F(10月 0.941) ≒ 278km → 100%→20% は約222km。300km 走ると途中で1回
  const r = calcEv(input, [trip(0, 9, 300, 5)], [], DAY0, 1, DAY0 + 86400000 - 1);
  assert.equal(r.normal.publicCharges, 1);
  assert.equal(r.normal.charges.length, 1);
  const c = r.normal.charges[0];
  assert.equal(c.soc, SAFE_SOC);
  // 充電した時刻は運転の途中（約203km ÷ 300km の所）
  const t = trip(0, 9, 300, 5);
  const share = (c.t - t.start) / (t.end - t.start);
  assert.ok(share > 0.7 && share < 0.78, `share ${share}`);
  // いちばん減ったときは20%（それより下がらない）
  assert.equal(Math.round(r.normal.minSoc), SAFE_SOC);
  const end = r.normal.trace[r.normal.trace.length - 1].soc;
  assert.ok(end > SAFE_SOC && end < 80, `end ${end}`);
});
