/**
 * 「計算のしかた」で試しに変えた前提の数値・近い充電スポット・共有の文のテスト。動かし方：npm test
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Analysis } from '../src/analysis/analyze';
import { calcEv, type EvInput } from '../src/analysis/ev';
import { A, DEFAULT_CALC, hasTrial, resolveCalc, S } from '../src/analysis/model';
import type { Stop, Trip } from '../src/analysis/trips';
import { NEAREST_MAX_KM, nearestChargers } from '../src/data/chargers';
import { appleMapsPlaceUrl } from '../src/lib/map-urls';
import { buildShareText } from '../src/lib/share-summary';
import { DEFAULT_SETTINGS, toEvInput } from '../src/recording/settings';

const near = (a: number, b: number, eps: number, msg = '') => assert.ok(Math.abs(a - b) <= eps, `${msg} ${a} ≒ ${b}（±${eps}）`);
const jst = (s: string) => Date.parse(`${s}+09:00`);
const day = 86400000;
const p0 = { lat: 36.5, lng: 139.9 };
let seq = 0;
const trip = (iso: string, km: number): Trip => {
  const start = jst(iso);
  return {
    id: `t${seq++}`, start, end: start + 3600000, from: p0, to: p0, distanceKm: km, maxSpeedKmh: 80,
    guess: 'car', kind: 'car', reason: null, needsAnswer: false, waitMin: 0, waits: [], path: [],
  };
};
const homeStop = (iso: string, min: number): Stop => {
  const start = jst(iso);
  return { id: `s${seq++}`, start, end: start + min * 60000, durationMin: min, place: p0, atHome: true, byCar: true } as Stop;
};
const base: EvInput = { evKey: 'insight', homeEnv: 'have', gasKmPerL: null, gasFeKind: 'real', gasPrice: 170, homePrice: 36, publicPrice: 60 };
const run = (input: EvInput, trips: Trip[], stops: Stop[] = [], from = '2026-12-01T00:00:00', days = 2) =>
  calcEv(input, trips, stops, jst(from), days, jst(from) + days * day - 1);

test('試す値：空なら目安と同じ結果。おかしな値は目安に戻す', () => {
  assert.deepEqual(resolveCalc(null), DEFAULT_CALC);
  assert.equal(hasTrial(null), false);
  assert.equal(hasTrial({ season: Array(12).fill(null) }), false);
  assert.equal(hasTrial({ season: [null, 0.9] }), true);
  const bad = resolveCalc({ gasReal: 0, evA: -1, homeKw: 999, season: [5, 0.9], publicFrom: 80, publicTo: 50 });
  assert.equal(bad.gasReal, DEFAULT_CALC.gasReal);
  assert.equal(bad.evA, A);
  assert.equal(bad.homeKw, 3);
  assert.equal(bad.season[0], S[0]);
  assert.equal(bad.season[1], 0.9);
  // 外の充電の%が逆なら、2つとも目安
  assert.equal(bad.publicFrom, 20);
  assert.equal(bad.publicTo, 80);
  const same = run({ ...base, calc: resolveCalc({}) }, [trip('2026-12-01T08:00:00', 100)]);
  const plain = run(base, [trip('2026-12-01T08:00:00', 100)]);
  assert.equal(same.cost.ev, plain.cost.ev);
});

test('試す値：料金・燃費の補正・電費の補正・季節の係数が計算に使われる', () => {
  const s = { ...DEFAULT_SETTINGS, evKey: 'insight', gasKmPerL: null };
  const t = [trip('2026-12-01T08:00:00', 100)];
  const plain = run(toEvInput(s), t);
  // ガソリン単価 200円・燃費の補正 1（カタログのまま）
  const g = run(toEvInput({ ...s, trial: { gasPrice: 200, gasReal: 1 } }), t);
  near(g.gasKmPerL, plain.gasCatalogKmPerL, 1e-9);
  near(g.cost.gas, (100 / plain.gasCatalogKmPerL) * 200, 1e-6);
  // 電費の補正 0.5 → 電気の量は A/0.5 倍
  const e = run(toEvInput({ ...s, trial: { evA: 0.5 } }), t);
  near(e.normal.usedKwh, plain.normal.usedKwh * (A / 0.5), 1e-9);
  // 12月の季節の係数だけ 1 にする
  const season = Array(12).fill(null);
  season[11] = 1;
  const m = run(toEvInput({ ...s, trial: { season } }), t);
  near(m.normal.usedKwh, (100 * m.ev.whPerKm) / A / 1000, 1e-9);
  // 家の電気 0円（無料）も使う
  const free = run(toEvInput({ ...s, trial: { homePrice: 0 } }), t);
  assert.equal(free.cost.evHome, 0);
  // 外の電気 100円は、外の分にだけ効く
  assert.equal(toEvInput({ ...s, trial: { publicPrice: 100 } }).publicPrice, 100);
});

test('試す値：外の充電の % と家の充電の速さ', () => {
  // 家で充電できない人：回数 ＝ 走って減った% ÷（入れる% − 始める%）
  const none = { ...base, homeEnv: 'none' as const };
  const t = [trip('2026-12-01T08:00:00', 300)];
  const d = run(none, t);
  const w = run({ ...none, calc: resolveCalc({ publicFrom: 10, publicTo: 90 }) }, t);
  near(w.publicCount, d.normal.usedSoc / 80, 1e-9);
  near(d.publicCount, d.normal.usedSoc / 60, 1e-9);
  // 家の充電 1kW・1時間 → 1kWh だけ入る（3kW なら3kWh）
  const trips = [trip('2026-12-01T08:00:00', 100)];
  const stops = [homeStop('2026-12-01T18:00:00', 60)];
  near(run({ ...base, calc: resolveCalc({ homeKw: 1 }) }, trips, stops).normal.homeChargedKwh, 1, 1e-9);
  near(run(base, trips, stops).normal.homeChargedKwh, 3, 1e-9);
});

test('今いる場所：近い順に5か所（距離つき）。データのない所は空', () => {
  const list = nearestChargers({ lat: 36.5594, lng: 139.8985 }, 5); // 宇都宮駅
  assert.equal(list.length, 5);
  for (let i = 1; i < list.length; i++) assert.ok(list[i - 1].distanceM <= list[i].distanceM);
  assert.ok(list.every((x) => x.distanceM <= NEAREST_MAX_KM * 1000));
  assert.deepEqual(nearestChargers({ lat: 34.7025, lng: 135.4959 }), []); // 大阪（まだデータがない）
  assert.deepEqual(nearestChargers({ lat: 30, lng: 150 }), []); // 海の上
});

test('地図アプリで開く：Apple マップの URL に施設の名前と位置だけを入れる', () => {
  const u = appleMapsPlaceUrl({ name: 'テスト充電', lat: 36.5, lng: 139.9, address: '栃木県宇都宮市1-1' });
  assert.ok(u.startsWith('https://maps.apple.com/?q='));
  assert.ok(u.includes(encodeURIComponent('テスト充電 栃木県宇都宮市1-1')));
  assert.ok(u.includes('&ll=36.5,139.9'));
  // 位置が目安のときは座標を入れず、名前と住所で探す
  assert.ok(!appleMapsPlaceUrl({ name: 'x', lat: 1, lng: 2, address: 'y', precision: '目安（町・大字）' }).includes('ll='));
});

test('共有の文：集計だけ（位置・道は入れない）、最後に #EVLL v1 の1行', () => {
  const trips = [trip('2026-12-01T08:00:00', 40), trip('2026-12-02T08:00:00', 30.4)];
  const stops = [homeStop('2026-12-01T18:00:00', 600)];
  const start = jst('2026-12-01T00:00:00');
  const ev = calcEv(base, trips, stops, start, 2, start + 2 * day - 1);
  const analysis = {
    home: p0, homeCandidates: [], trips, stops, carKm: 70.4, carTripCount: 2, needsAnswer: [], chargerStops: [], spots: [], ev,
    days: [0, 1].map((i) => ({ dayStart: start + i * day, counted: true, trips: [trips[i]], carTrips: [trips[i]], carKm: trips[i].distanceKm, stops: [] })),
    period: { start, days: 2, until: start + 2 * day - 1, countedDays: 2 },
  } as unknown as Analysis;
  const text = buildShareText({ analysis, evInput: base, ownEv: false, asks: ['補助金の申請のしかた'], note: '冬が心配', trial: false, appVersion: '1.0.0' });
  for (const w of ['期間：', '2日間', '70km', '運転 2回', '判定：', '燃料代の差：', '給油：', '充電：家', '一番減った電池：', 'INSIGHT', '使った前提の数値', '補助金の申請のしかた', '冬が心配', '毎日の距離：', '12/1', 'アプリの版：1.0.0', '位置や通った道は含まれていません']) {
    assert.ok(text.includes(w), `「${w}」がない`);
  }
  // 座標は入れない
  assert.ok(!text.includes('36.5') && !text.includes('139.9'));
  const last = text.split('\n').at(-1)!;
  assert.match(last, /^#EVLL v1 日数=2 距離=70 回数=2 差=-?\d+ /);
  assert.ok(last.includes('毎日=40,30'));
  assert.ok(last.includes('版=1.0.0'));
  // 名前=値 が空白で区切れる（値に空白がない）
  for (const kv of last.split(' ').slice(2)) assert.match(kv, /^[^=\s]+=[^\s]+$/);
});
