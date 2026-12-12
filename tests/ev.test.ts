/// <reference types="node" />
/** 電池の残りの計算（src/analysis/ev.ts）のテスト。動かし方：npm test */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { calcEv, FULL_SOC, judge, type EvInput } from '../src/analysis/ev';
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
  assert.equal(r.normal.shortKm, 0);
});

test('外では充電しない：0%で止め、0%になったあとの距離と電気を数える。距離・回数はそのまま', () => {
  // N-ONE e: 295km × F(10月 0.941) ≒ 278km で 0%。300km 走ると約22km 足りない
  const t = trip(0, 9, 300, 5);
  const r = calcEv({ ...input, homeEnv: 'have' }, [t], [], DAY0, 1, DAY0 + 86400000 - 1);
  const range = 295 * 0.941;
  assert.ok(Math.abs(r.normal.shortKm - (300 - range)) < 2, `short ${r.normal.shortKm}`);
  assert.ok(r.normal.shortKwh > 0);
  assert.equal(r.normal.shortDays, 1);
  assert.equal(r.normal.days[0].km, 300, 'その日の距離は全部数える');
  // 0%より下にはしない。0%になった所に印
  assert.ok(r.normal.trace.every((p) => p.soc >= 0));
  assert.equal(Math.round(r.normal.minSoc), 0);
  assert.equal(r.normal.empties.length, 1);
  const share = (r.normal.empties[0].t - t.start) / (t.end - t.start);
  assert.ok(share > 0.9 && share < 0.95, `share ${share}`);
  // 燃料代は EV で走れた距離だけ
  assert.ok(Math.abs(r.evKm - (300 - r.normal.shortKm)) < 1e-9);
  assert.equal(r.verdict.level, 'short');
  assert.match(r.verdict.text, /足りない日が1日ありました（あと約\d+km分）/);
});

test('判定：足りる／ぎりぎり（20%を下回った）／足りない（0%）／家で充電できない', () => {
  assert.equal(judge(true, { shortDays: 0, shortKm: 0, lowDays: 0 }).text, '家の充電だけで足ります');
  assert.equal(judge(true, { shortDays: 0, shortKm: 0, lowDays: 2 }).text, '2日、20%を下回りました');
  assert.equal(judge(true, { shortDays: 1, shortKm: 12.3, lowDays: 1 }).text, '家の充電だけでは足りない日が1日ありました（あと約12km分）');
  assert.equal(judge(false, { shortDays: 1, shortKm: 5, lowDays: 1 }).level, 'noHome');
  // 250km（約90%減る）→ 20%を下回るが0%にはならない
  const tight = calcEv({ ...input, homeEnv: 'have' }, [trip(0, 9, 250, 4)], [], DAY0, 1, DAY0 + 86400000 - 1);
  assert.equal(tight.verdict.level, 'tight');
  assert.equal(tight.normal.shortKm, 0);
});
