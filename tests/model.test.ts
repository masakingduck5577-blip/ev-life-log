/// <reference types="node" />
/**
 * 電費・燃費・料金のモデルと、EVの計算（費用・電池の残り）のテスト。動かし方：npm test
 * 期待値は 2026-12-12 の仕様（EV_Claude.txt「8 最低限の自動テスト」）。電力量は ±0.001kWh、金額は1円に丸めて比べる。
 * 隣に ev-life-simulator があれば、その model.js・app.js の結果とも比べる（アプリと Web が同じになるか）。
 */

import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';

import { ownChargeCost, seasonCompare, type Analysis } from '../src/analysis/analyze';
import { calcEv, splitByMonth, type EvInput } from '../src/analysis/ev';
import { A, E, F, factor, gasKmPerL, H, S, whPerKmAt } from '../src/analysis/model';
import type { Stop, Trip } from '../src/analysis/trips';
import { EVS, MODEL, PARAMS } from '../src/data/simulator';
import { roundYen } from '../src/lib/format';
import { DEFAULT_SETTINGS, homePriceOf, migrateSettings, toEvInput } from '../src/recording/settings';

const near = (a: number, b: number, eps: number, msg = '') => assert.ok(Math.abs(a - b) <= eps, `${msg} ${a} ≒ ${b}（±${eps}）`);
const jst = (s: string) => Date.parse(`${s}+09:00`);

const base: EvInput = { evKey: 'insight', homeEnv: 'have', gasKmPerL: null, gasFeKind: 'real', gasPrice: 170, homePrice: 36, publicPrice: 60 };

let seq = 0;
function trip(startIso: string, km: number, hours = 1): Trip {
  const start = jst(startIso);
  const p = { lat: 36.5, lng: 139.9 };
  return {
    id: `t${seq++}`, start, end: start + hours * 3600000, from: p, to: p, distanceKm: km, maxSpeedKmh: 80,
    guess: 'car', kind: 'car', reason: null, needsAnswer: false, waitMin: 0, waits: [], path: [],
  };
}
function homeStop(startIso: string, minutes: number): Stop {
  const start = jst(startIso);
  return { id: `s${seq++}`, start, end: start + minutes * 60000, durationMin: minutes, place: { lat: 36.5, lng: 139.9 }, atHome: true, byCar: true } as Stop;
}
const day = 86400000;
function run(input: EvInput, trips: Trip[], stops: Stop[], fromIso: string, days: number) {
  const from = jst(fromIso);
  return calcEv(input, trips, stops, from, days, from + days * day - 1);
}

/* ---------- Web 版（隣のフォルダ）を読み込む ---------- */
const SIM_DIR = resolve('..', 'ev-life-simulator');
const HAS_SIM = existsSync(resolve(SIM_DIR, 'model.js'));
function loadWeb() {
  const read = (f: string) => readFileSync(resolve(SIM_DIR, f), 'utf8').replace(/^﻿/, '');
  const el = () => ({ addEventListener() {}, dataset: {}, innerHTML: '', textContent: '', style: {}, querySelectorAll: () => [] });
  const ctx = vm.createContext({
    console, URLSearchParams, escape, unescape,
    window: { addEventListener() {}, matchMedia: null, scrollTo() {} },
    document: { getElementById: el, querySelectorAll: () => [], documentElement: {}, title: '' },
    location: { hash: '', href: 'http://localhost/' },
    history: { replaceState() {} },
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    btoa: (s: string) => Buffer.from(s, 'binary').toString('base64'),
    atob: (s: string) => Buffer.from(s, 'base64').toString('binary'),
  });
  for (const f of ['model.js', 'cars.js', 'subsidy.js', 'local-subsidy.js', 'app.js']) vm.runInContext(read(f), ctx, { filename: f });
  vm.runInContext('var ACT = {}; var esc = (s) => String(s ?? "");', ctx);
  vm.runInContext(read('memo.js'), ctx, { filename: 'memo.js' });
  return (code: string) => vm.runInContext(code, ctx);
}

test('モデル：A・H・月別係数（照合用の丸め値）', () => {
  near(A, 1 / 1.15, 1e-12);
  near(H, 7.763208888, 1e-8);
  const Fr = [72.8, 73.9, 86.2, 91.8, 95.2, 94.1, 89.6, 89.6, 93.0, 94.1, 90.7, 80.6];
  Fr.forEach((f, i) => near(F[i] * 100, f, 0.06, `${i + 1}月`));
  near(S[0], 0.8373, 0.00006);
  near(S[11], 0.9275, 0.00006);
});

test('1. ガソリン代：実燃費15km/L → 1,133.33円、カタログ15km/L → 12.75km/L・1,333.33円', () => {
  const real = gasKmPerL(15, 'real', 23);
  near((100 / real.kmPerL) * 170, 1133.33, 0.005);
  const cat = gasKmPerL(15, 'catalog', 23);
  near(cat.kmPerL, 12.75, 1e-9);
  near((100 / cat.kmPerL) * 170, 1333.33, 0.005);
  // 分からない・0・負・NaN は既定（カタログ×0.85）。割り算しない
  for (const v of [null, 0, -1, NaN]) assert.equal(gasKmPerL(v, 'real', 23).kmPerL, 23 * 0.85);
  // calcEv でも同じ
  const r = run({ ...base, evKey: 'n-one-e', gasKmPerL: 15, gasFeKind: 'real' }, [trip('2026-05-10T09:00:00', 100)], [], '2026-05-10T00:00:00', 1);
  near(r.cost.gas, 1133.33, 0.005, 'calcEv');
});

test('1. Web と同じ（実燃費・カタログ）', { skip: !HAS_SIM && 'ev-life-simulator が隣にない' }, () => {
  const web = loadWeb();
  web('S.evKey="n-one-e"; S.gasKey="n-one"; S.annualKm=100; S.pGas=170; S.gFe="15"; S.gFeKind="real";');
  near(web('calc().gasEnergy') as number, 1133.33, 0.005);
  web('S.gFeKind="catalog";');
  near(web('calc().gasEnergy') as number, 1333.33, 0.005);
});

test('2. 自宅の電気：27・36・40円、自由入力 32.5円・0円・未入力', () => {
  const kwh100 = (s: Parameters<typeof homePriceOf>[0]) => Math.round(homePriceOf(s) * 100);
  assert.equal(kwh100({ elecPlan: 'night', elecPrice: null }), 2700);
  assert.equal(kwh100({ elecPlan: 'standard', elecPrice: null }), 3600);
  assert.equal(kwh100({ elecPlan: 'high', elecPrice: null }), 4000);
  assert.equal(kwh100({ elecPlan: 'custom', elecPrice: 32.5 }), 3250);
  assert.equal(kwh100({ elecPlan: 'custom', elecPrice: 0 }), 0, '0円を明示したら0円');
  assert.equal(kwh100({ elecPlan: 'custom', elecPrice: null }), 3600, '未入力は標準');
  assert.equal(DEFAULT_SETTINGS.elecPlan, 'standard', '新しい人の初期値');
  // 保存して開き直しても同じ（保存する形は JSON）
  const saved = JSON.parse(JSON.stringify({ ...DEFAULT_SETTINGS, elecPlan: 'custom', elecPrice: 0 }));
  assert.equal(toEvInput(migrateSettings(saved)).homePrice, 0);
});

test('移行：前の版の設定（ふつう31円・夜25円・手入力の燃費）', () => {
  const normal = migrateSettings({ evKey: 'n-one-e', gasKmPerL: 14, homeEnv: 'have', elecPlan: 'normal' as never, elecPrice: 31, publicService: 'none', city: null });
  assert.equal(normal.elecPlan, 'standard');
  assert.equal(normal.gasKmPerL, 14, '燃費は残す');
  assert.equal(normal.gasFeKind, 'real', '実燃費として引き継ぐ');
  assert.deepEqual([normal.migration?.fromHomePrice, normal.migration?.toHomePrice], [31, 36]);
  const night = migrateSettings({ evKey: 'n-one-e', gasKmPerL: null, homeEnv: 'have', elecPlan: 'night', elecPrice: 31, publicService: 'none', city: null });
  assert.equal(night.elecPlan, 'night');
  assert.deepEqual([night.migration?.fromHomePrice, night.migration?.toHomePrice], [25, 27]);
  const custom = migrateSettings({ evKey: 'n-one-e', gasKmPerL: null, homeEnv: 'have', elecPlan: 'custom', elecPrice: 28.5, publicService: 'none', city: null });
  assert.equal(custom.elecPrice, 28.5, '手入力の単価は残す');
  assert.equal(migrateSettings({}).migration, undefined, '新しい人には案内を出さない');
  assert.deepEqual(migrateSettings(custom), custom, '新しい版の設定は、そのまま（2回移さない）');
});

test('3. INSIGHT・全部自宅・36円・100km：1月18.405kWh・663円／5月14.074・507円／8月14.954・538円／12月16.615・598円', () => {
  const exp: Record<string, [number, number]> = { '01': [18.405, 663], '05': [14.074, 507], '08': [14.954, 538], '12': [16.615, 598] };
  for (const [m, [kwh, yen]] of Object.entries(exp)) {
    const r = run(base, [trip(`2026-${m}-10T09:00:00`, 100)], [homeStop(`2026-${m}-10T18:00:00`, 600)], `2026-${m}-10T00:00:00`, 1);
    near(r.normal.usedKwh, kwh, 0.001, `${m}月`);
    assert.equal(Math.round(r.cost.ev), yen, `${m}月 円`);
    assert.equal(r.cost.evPublic, 0);
  }
});

test('4. 11/30 に50km・12/1 に50km → 15.692kWh（始めた月で固定しない）。12月→1月の境も', () => {
  const r = run(base, [trip('2026-11-30T09:00:00', 50), trip('2026-12-01T09:00:00', 50)], [], '2026-11-30T00:00:00', 2);
  near(r.normal.usedKwh, 15.692, 0.001);
  assert.deepEqual(r.normal.months.map((m) => m.ym), [202611, 202612]);
  const y = run(base, [trip('2026-12-31T09:00:00', 50), trip('2027-01-01T09:00:00', 50)], [], '2026-12-31T00:00:00', 2);
  near(y.normal.usedKwh, (50 * 134) / F[11] / 1000 + (50 * 134) / F[0] / 1000, 1e-9);
  // 月をまたぐ1回の運転は、時間の割合で分ける（23:00〜翌1:00 の 100km → 50km ずつ）
  const parts = splitByMonth({ start: jst('2026-11-30T23:00:00'), end: jst('2026-12-01T01:00:00'), distanceKm: 100 });
  assert.deepEqual(parts.map((p) => [p.month, Math.round(p.km)]), [[11, 50], [12, 50]]);
});

test('5. 三浦さんの画面を参考にした合成：INSIGHT・11月145km＋12月231km・外の充電なし・36円 → 59.797kWh・約2,153円', () => {
  const trips = [trip('2026-11-28T09:00:00', 145, 3), trip('2026-12-02T09:00:00', 231, 4)];
  const stops = [homeStop('2026-11-28T18:00:00', 900), homeStop('2026-12-02T18:00:00', 900)];
  const r = run(base, trips, stops, '2026-11-28T00:00:00', 6);
  near(r.normal.usedKwh, 59.797, 0.001);
  assert.equal(r.normal.publicCharges, 0);
  assert.equal(Math.round(r.cost.ev), 2153);
});

test('6. INSIGHT・毎月100km（年1,200km）→ 184.92kWh。年間 km/kWh はカタログ比 1/1.15', () => {
  const total = Array.from({ length: 12 }, (_, i) => (100 * whPerKmAt(134, i + 1)) / 1000).reduce((a, b) => a + b, 0);
  near(total, 184.92, 0.001);
  near(1200 / total, (1000 / 134) * A, 1e-9);
  // 旧式（0.9 と 夏0.9・冬0.7）なら違う値になる＝重ねていない
  const old = [1, 0.9, 1, 0.7].reduce((s, c) => s + (300 * 134) / 0.9 / 1000 / c, 0);
  assert.ok(Math.abs(old - total) > 10);
});

test('6. Web の年間試算も 184.92kWh（旧係数をリンクで受け取っても重ねない）', { skip: !HAS_SIM && 'ev-life-simulator が隣にない' }, () => {
  const web = loadWeb();
  web('S.evKey="insight"; S.gasKey="zrv-gas"; S.annualKm=1200; S.monthKm=null;');
  near(web('calc().kWhYear') as number, 184.92, 0.001);
  web('restoreFromLink("d=" + b64e(JSON.stringify({cSum:0.8, cWin:0.6, rEv:0.8, evKey:"insight", gasKey:"zrv-gas", annualKm:1200})))');
  near(web('calc().kWhYear') as number, 184.92, 0.001);
});

test('7. 電池の残り（暫定モデル）：100km で 100÷(535×F)×100 ポイント減る', () => {
  const r = run({ ...base, homeEnv: 'none' }, [trip('2026-05-10T09:00:00', 100)], [], '2026-05-10T00:00:00', 1);
  near(100 - r.normal.days[0].endSoc, (100 / (535 * F[4])) * 100, 1e-9);
});

test('7. 20%の境・外での充電で80%に戻る・何回も充電・二重に払わない', () => {
  const ev = EVS['n-one-e'];
  const to20 = 0.8 * ev.rangeKm * factor(5); // 100%→20% で走れる距離
  const input = { ...base, evKey: 'n-one-e', homeEnv: 'have' as const };
  // ちょうど20%まで：充電しない
  const a = run(input, [trip('2026-05-10T09:00:00', to20 - 0.01)], [], '2026-05-10T00:00:00', 1);
  assert.equal(a.normal.publicCharges, 0);
  // 少し超える：1回、20%→80%
  const b = run(input, [trip('2026-05-10T09:00:00', to20 + 1)], [], '2026-05-10T00:00:00', 1);
  assert.equal(b.normal.publicCharges, 1);
  assert.equal(Math.round(b.normal.minSoc), 20);
  // 長い運転で2回
  const c = run(input, [trip('2026-05-10T09:00:00', to20 + 0.6 * ev.rangeKm * factor(5) + 1, 6)], [], '2026-05-10T00:00:00', 1);
  assert.equal(c.normal.publicCharges, 2);
  // 費用は走った分の電力量だけ（充電した量を足し直さない）。家と外の合計＝走った分
  near(c.cost.homeKwh + c.cost.publicKwh, c.normal.usedKwh, 1e-9);
  near(c.cost.ev, c.cost.homeKwh * 36 + c.cost.publicKwh * 60, 1e-6);
});

test('7. 家に59分は充電しない・60分は充電する・100%を超えない', () => {
  const t = trip('2026-05-10T09:00:00', 100);
  const r59 = run(base, [t], [homeStop('2026-05-10T12:00:00', 59)], '2026-05-10T00:00:00', 1);
  assert.equal(r59.normal.homeCharges, 0);
  const r60 = run(base, [t], [homeStop('2026-05-10T12:00:00', 60)], '2026-05-10T00:00:00', 1);
  assert.equal(r60.normal.homeCharges, 1);
  near(r60.normal.homeChargedKwh, 3, 1e-9, '1時間 × 3kW');
  const long = run(base, [t], [homeStop('2026-05-10T12:00:00', 24 * 60)], '2026-05-10T00:00:00', 1);
  assert.equal(Math.round(long.normal.days[0].endSoc * 1e6) / 1e6, 100);
  assert.ok(long.normal.trace.every((p) => p.soc <= 100 + 1e-9));
});

test('7. 家で充電できない・お店の無料充電・実際に払った金額', () => {
  const t = [trip('2026-05-10T09:00:00', 100)];
  const none = run({ ...base, homeEnv: 'none' }, t, [homeStop('2026-05-10T12:00:00', 600)], '2026-05-10T00:00:00', 1);
  assert.equal(none.cost.evHome, 0, '家の分は0円');
  assert.equal(none.normal.homeCharges, 0);
  near(none.cost.publicKwh, none.normal.usedKwh, 1e-9);
  const free = run({ ...base, homeEnv: 'none', publicPrice: 0 }, t, [], '2026-05-10T00:00:00', 1);
  assert.equal(free.cost.ev, 0);
  // EVに乗っている人：払った金額があれば、その分はその金額を使う
  const a = { ev: free, carKm: 100, chargerStops: [{ stop: { id: 'c1', durationMin: 30 }, charger: { type: 'quick', kw: 50 }, distanceM: 0 }] } as unknown as Analysis;
  const own = ownChargeCost(a, { ...base, homeEnv: 'none', publicPrice: 60 }, { charges: { c1: { charged: true, yen: 500 } } });
  assert.equal(own.homeYen, 0);
  assert.equal(own.paidKnown, 1);
  near(own.publicYen, 500 + Math.max(0, free.normal.usedKwh - Math.min(25, free.normal.usedKwh)) * 60, 1e-6);
});

test('8. 料金だけ変えても、電力量・電池の残り・回数は変わらない', () => {
  const trips = [trip('2026-05-10T09:00:00', 250, 4), trip('2026-05-11T09:00:00', 80)];
  const stops = [homeStop('2026-05-10T20:00:00', 600)];
  const a = run({ ...base, evKey: 'n-one-e' }, trips, stops, '2026-05-10T00:00:00', 2);
  const b = run({ ...base, evKey: 'n-one-e', homePrice: 27, publicPrice: 0, gasPrice: 200 }, trips, stops, '2026-05-10T00:00:00', 2);
  assert.equal(a.normal.usedKwh, b.normal.usedKwh);
  assert.deepEqual(a.normal.trace, b.normal.trace);
  assert.equal(a.normal.publicCharges, b.normal.publicCharges);
  assert.equal(a.normal.homeCharges, b.normal.homeCharges);
  assert.notEqual(a.cost.ev, b.cost.ev);
  // 走りなし：NaN や無限大を出さない
  const empty = run(base, [], [], '2026-05-10T00:00:00', 1);
  assert.equal(empty.normal.usedKwh, 0);
  assert.ok(Number.isFinite(empty.cost.ev) && Number.isFinite(empty.cost.gas));
});

test('6（画面）. 季節を変える：代表月で時間の順からやり直す。元の記録は変えない', () => {
  const trips = [trip('2026-11-10T09:00:00', 100)];
  const r = run(base, trips, [], '2026-11-10T00:00:00', 1);
  const a = { ev: r, trips, stops: [], period: { start: jst('2026-11-10T00:00:00'), days: 1, until: jst('2026-11-10T23:59:59'), countedDays: 1 } } as unknown as Analysis;
  const s = seasonCompare(a, base);
  assert.deepEqual(s.map((x) => x.month), [5, 8, 1]);
  near(s[2].ev.normal.usedKwh, 18.405, 0.001, '1月');
  near(s[0].ev.normal.usedKwh, 14.074, 0.001, '5月');
  assert.equal(r.normal.months[0].month, 11, '元の計算は11月のまま');
  assert.equal(s[0].ev.cost.gas, r.cost.gas, 'ガソリンは固定');
});

test('画面の差額は、丸めた2つの金額から出す', () => {
  const gas = 1234.4;
  const evYen = 1228.6;
  assert.equal(roundYen(gas) - roundYen(evYen), 0); // 1230 − 1230（丸め前の差 5.8円を10円に丸めた「10円」は出さない）
});

test('9. 取り込んだデータ：4車種の電費・12か月・A・料金', () => {
  const exp: Record<string, [number, number]> = { 'n-one-e': [105, 295], 'super-one': [114, 274], insight: [134, 535], 'n-van-e': [127, 245] };
  for (const [k, [wh, range]] of Object.entries(exp)) {
    assert.equal(EVS[k].whPerKm, wh, k);
    assert.equal(EVS[k].rangeKm, range, k);
    assert.ok(EVS[k].effChecked, `${k} 電費の確認日`);
  }
  assert.equal(EVS['super-one'].verified, false, '電費を確かめただけで「確認済み」にしない');
  assert.equal(E.length, 12);
  near(MODEL.A, 1 / 1.15, 1e-12);
  assert.deepEqual([MODEL.elec.plans.night.price, MODEL.elec.plans.standard.price, MODEL.elec.plans.high.price], [27, 36, 40]);
  assert.equal(PARAMS.homeKwhPrice, 36);
  assert.equal(PARAMS.gasPrice, 170);
  assert.ok(!('evRealFactor' in PARAMS) && !('winterFactor' in PARAMS), '旧係数は取り込まない');
});

test('9. アプリのデータが Web の model.js・cars.js と同じ（取り込み直し忘れの検知）', { skip: !HAS_SIM && 'ev-life-simulator が隣にない' }, () => {
  const web = loadWeb();
  assert.equal(web('EV_MODEL.version'), MODEL.version);
  assert.deepEqual(JSON.parse(web('JSON.stringify(EV_MODEL.E)') as string), E);
  near(web('EV_MODEL.A') as number, A, 1e-15);
  for (const k of Object.keys(EVS)) assert.equal(web(`EVS[${JSON.stringify(k)}].wh`), EVS[k].whPerKm, k);
  for (let m = 1; m <= 12; m++) near(web(`EV_MODEL.whPerKmAt(134, ${m})`) as number, whPerKmAt(134, m), 1e-12, `${m}月`);
});
