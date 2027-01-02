import assert from 'node:assert/strict';
import { test } from 'node:test';

import { analyze, analyzeBase, withEv } from '../src/analysis/analyze';
import { rangeAt, whPerKmAt } from '../src/analysis/model';
import type { Trip } from '../src/analysis/trips';
import { EVS } from '../src/data/simulator';
import { formatChargeGap, formatChargeTime } from '../src/lib/charge-gap';
import { DAY_MS } from '../src/lib/clock';
import { buildMemoData, fuelComparison } from '../src/lib/memo-data';
import { DEFAULT_SETTINGS, toEvInput } from '../src/recording/settings';

test('足りなかった距離が同じでも、車種・季節・設定出力で普通充電の時間が変わる', () => {
  const gap = { shortKm: 70, shortKwh: (70 * whPerKmAt(105, 12)) / 1000 };
  assert.equal(formatChargeGap(gap), 'あと約70km分の充電が必要でした（自宅の普通充電3kWで約3時間）');
  assert.match(formatChargeGap(gap, 6), /6kWで約1時間30分/);
  assert.equal(formatChargeTime((70 * whPerKmAt(134, 12)) / 1000, 3), '約3時間55分');
  assert.equal(formatChargeTime((70 * whPerKmAt(134, 5)) / 1000, 3), '約3時間15分');
});

test('不足なし・小さな不足・出力0kWを区別する', () => {
  assert.equal(formatChargeGap({ shortKm: 0, shortKwh: 0 }), '');
  assert.equal(formatChargeTime(0.001), '1分未満');
  assert.equal(formatChargeTime(0.1, 3), '約2分');
  assert.equal(formatChargeGap({ shortKm: 8, shortKwh: 1 }, 0), 'あと約8.0km分の充電が必要でした');
});

const startedAt = Date.parse('2026-12-07T00:00:00+09:00');
const settings = { ...DEFAULT_SETTINGS, evKey: 'n-one-e', trial: { homeKw: 6 } };
const evInput = toEvInput(settings, 'hv');

test('記録した日数を使い、金額は10円単位に丸めてから差を年換算する', () => {
  const countedDays = Array.from({ length: 11 }, (_, i) => startedAt + i * DAY_MS);
  const { ev } = analyze([], { startedAt, days: 17, countedDays, until: startedAt + 17 * DAY_MS, evInput, answers: {} });
  const compare = (gas: number, electricity: number) =>
    fuelComparison({ ...ev, cost: { ...ev.cost, gas, ev: electricity } });
  const saving = compare(1261, 658);
  assert.equal(saving.diff, 600);
  assert.equal(saving.yearDiff, (600 * 365) / 11);
  assert.equal(saving.annual, '年間で約2万円おトク');
  assert.match(saving.annualNote, /記録した11日間/);
  assert.equal(compare(658, 1261).annual, '年間で約2万円高くなります');
  assert.equal(compare(661, 658).direction, '差なし');
});

test('HVの相談メモに充電条件と不足分の時間を反映する', () => {
  const base = analyzeBase([], { startedAt, days: 1, until: startedAt + DAY_MS, answers: {} });
  const distanceKm = rangeAt(EVS[settings.evKey].rangeKm, 12) + 70;
  const start = startedAt + 8 * 3600000;
  const place = { lat: 36, lng: 139 };
  const trip: Trip = {
    id: 'roundTrip', start, end: start + 5 * 3600000, from: place, to: place, distanceKm, maxSpeedKmh: 90,
    guess: 'car', kind: 'car', reason: null, needsAnswer: false, waitMin: 0, waits: [], path: [],
  };
  const day = { ...base.days[0], trips: [trip], carTrips: [trip], carKm: distanceKm };
  const analysis = withEv({ ...base, trips: [trip], days: [day], carKm: distanceKm, carTripCount: 1 }, evInput);
  const m = buildMemoData({ analysis, settings, ownEv: false, own: null });
  assert.equal(m.cost.hybrid, true);
  assert.equal(Math.round(m.cost.shortKm), 70);
  assert.equal(Math.round(m.daily[0].shortKm), 70);
  assert.equal(m.home.level, 'short');
  assert.equal(m.home.equipment, '自宅充電を想定（6kW）');
  assert.equal(m.home.gapTime, '約1時間30分');
});
