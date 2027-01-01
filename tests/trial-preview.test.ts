import assert from 'node:assert/strict';
import { test } from 'node:test';

import { analyze, type Answers } from '../src/analysis/analyze';
import { calcEv } from '../src/analysis/ev';
import type { Stop, Trip } from '../src/analysis/trips';
import { EVS } from '../src/data/simulator';
import { DAY_MS } from '../src/lib/clock';
import { buildSimulatorUrl } from '../src/lib/simulator';
import { getScenario } from '../src/recording/scenarios';
import { DEFAULT_SETTINGS, initialSetupCar, migrateSettings, toEvInput } from '../src/recording/settings';

const start = Date.parse('2026-11-16T00:00:00+09:00');
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≒ ${b}`);

test('新規入力はガソリン車。Webの架空の開始時刻や前回のEV・HVを引き継がない', () => {
  const web = { isEdit: false, isTrial: false, mode: 'test', startedAt: start } as const;
  for (const saved of [null, 'ownEv', 'hv'] as const) {
    assert.equal(initialSetupCar(saved, web), 'gas');
    assert.equal(initialSetupCar(saved, { ...web, isTrial: true }), 'gas');
    assert.equal(initialSetupCar(saved, { ...web, mode: 'device', startedAt: null }), 'gas');
    assert.equal(initialSetupCar(saved, { ...web, mode: 'device', isTrial: true }), 'gas');
  }
});

test('実測の続きと設定の編集では保存した車種を表示する', () => {
  const device = { isEdit: false, isTrial: false, mode: 'device', startedAt: start } as const;
  for (const saved of ['gas', 'hv', 'ownEv'] as const) {
    assert.equal(initialSetupCar(saved, device), saved);
    assert.equal(initialSetupCar(saved, { ...device, mode: 'test', isEdit: true }), saved);
  }
});

test('比較するEVごとのホンダHVの参考燃費と従来のガソリン車の目安', () => {
  for (const [evKey, model, catalog, gasDefault] of [
    ['n-one-e', 'フィット e:HEV CROSSTAR（FF）', 27, 19.55],
    ['super-one', 'フィット e:HEV CROSSTAR（FF）', 27, 18.36],
    ['insight', 'ZR-V e:HEV Z（FF）', 22, 11.9],
    ['n-van-e', 'フリード e:HEV CROSSTAR（5人乗り・FF）', 25.3, 15.3],
  ] as const) {
    const settings = { ...DEFAULT_SETTINGS, evKey };
    const hv = calcEv(toEvInput(settings, 'hv'), [], [], start, 1, start + DAY_MS);
    assert.equal(hv.gasType, 'hv');
    assert.equal(hv.gasName, model);
    assert.equal(hv.gasCatalogKmPerL, catalog);
    assert.equal(hv.gasFeSource, 'default');
    close(hv.gasKmPerL, catalog * 0.85);
    const gas = calcEv(toEvInput(settings, 'gas'), [], [], start, 1, start + DAY_MS);
    assert.equal(gas.gasType, 'gas');
    close(gas.gasKmPerL, gasDefault);
  }
});

test('手入力の13km/Lはガソリン車・HVとも補正しない。空欄で車種別の目安に戻る', () => {
  for (const car of ['gas', 'hv'] as const) {
    for (const gasFeKind of ['real', 'catalog'] as const) {
      const saved = migrateSettings({ ...DEFAULT_SETTINGS, evKey: 'n-van-e', gasKmPerL: 13, gasFeKind });
      const input = toEvInput(saved, car);
      const ev = calcEv(input, [], [], start, 1, start + DAY_MS);
      assert.equal(input.gasFeKind, 'real');
      assert.equal(ev.gasFeSource, 'real');
      assert.equal(ev.gasKmPerL, 13);
      const cleared = toEvInput({ ...saved, gasKmPerL: null }, car);
      const estimate = calcEv(cleared, [], [], start, 1, start + DAY_MS);
      assert.equal(estimate.gasFeSource, 'default');
      close(estimate.gasKmPerL, (car === 'hv' ? 25.3 : 18) * 0.85);
    }
  }
});

test('INSIGHTの急速充電出力は80kW', () => {
  assert.equal(EVS.insight.quickKw, 80);
});

test('以前の自宅充電不可の回答を上書きせず、トライアルは自宅充電を想定する', () => {
  const settings = migrateSettings({ homeEnv: 'none' });
  const input = toEvInput(settings, 'hv');
  assert.equal(settings.homeEnv, 'none');
  assert.equal(input.homeEnv, 'have');
  assert.equal(calcEv(input, [], [], start, 1, start + DAY_MS).verdict.level, 'ok');
});

test('シミュレーターにトライアルとHV・実燃費を渡し、自宅の設備回答は渡さない', () => {
  for (const gasKmPerL of [18.6, null]) {
    const input = toEvInput({ ...DEFAULT_SETTINGS, evKey: 'n-van-e', gasKmPerL }, 'hv');
    const url = buildSimulatorUrl({
      lifeLogTrial: true, evKey: input.evKey, gasKey: EVS[input.evKey].rival, rivalType: input.gasType,
      gasReal: input.calc?.gasReal, gasKmPerL: input.gasKmPerL, gasFeKind: input.gasFeKind, homeEnv: input.homeEnv,
    });
    const encoded = new URLSearchParams(url.split('?')[1]).get('d');
    assert.ok(encoded);
    const data = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    assert.equal(data.lifeLogTrial, true);
    assert.equal(data.evKey, 'n-van-e');
    assert.equal(data.gasKey, EVS['n-van-e'].rival);
    assert.equal(data.rivalType, 'hv');
    assert.equal(data.rGas, 0.85);
    assert.equal(data.gFe, gasKmPerL == null ? undefined : '18.6');
    assert.equal(data.gFeKind, gasKmPerL == null ? undefined : 'real');
    for (const key of ['homeEnv', 'homeCharge', 'charger']) assert.ok(!(key in data));
  }
});

test('シナリオHの初日をLRTと回答すると車の走行距離とEV試算から外れる', () => {
  const scenario = getScenario('H');
  const points = scenario.load!();
  const startedAt = Date.parse(scenario.start);
  const run = (answers: Answers) => analyze(points, {
    startedAt, days: 7, until: startedAt + 7 * DAY_MS - 1, answers,
    evInput: toEvInput(DEFAULT_SETTINGS, scenario.carType),
  });
  const before = run({});
  const candidate = before.days[0].trips.find((t) => t.lrt);
  assert.ok(candidate && before.needsAnswer.some((t) => t.id === candidate.id));
  assert.ok(before.days[0].carKm > 0);
  const after = run({ trips: { [candidate.id]: 'transit' } });
  assert.equal(after.days[0].carKm, 0);
  assert.equal(after.ev.normal.days[0].usedKwh, 0);
  close(before.carKm - after.carKm, candidate.distanceKm);
  close(before.ev.totalKm - after.ev.totalKm, candidate.distanceKm);
  assert.equal(after.days[0].trips.find((t) => t.id === candidate.id)?.kind, 'train');
  const byCar = run({ trips: { [candidate.id]: 'car' } });
  close(byCar.days[0].carKm, before.days[0].carKm);
});

test('残量が尽きた翌朝は0%または帰宅後の充電分から始め、満充電に戻さない', () => {
  const input = toEvInput({ ...DEFAULT_SETTINGS, evKey: 'insight' });
  const hour = DAY_MS / 24;
  const place = { lat: 36, lng: 139 };
  const trip: Trip = {
    id: 'long', start: start + 8 * hour, end: start + 17 * hour, from: place, to: place,
    distanceKm: 550, maxSpeedKmh: 80, guess: 'car', kind: 'car', reason: null,
    needsAnswer: false, waitMin: 0, waits: [], path: [],
  };
  const home: Stop = {
    id: 'evening', start: start + 18 * hour, end: start + 22 * hour, durationMin: 240,
    place, atHome: true, byCar: true, walked: false,
  };
  const run = (stops: Stop[]) => calcEv(input, [trip], stops, start, 2, start + DAY_MS * 2 - 1);
  const empty = run([]);
  assert.ok(empty.normal.days[0].shortKm > 0);
  assert.equal(empty.normal.days[1].startSoc, 0);
  const charged = run([home]);
  const fullKwh = charged.ev.rangeKm * charged.ev.whPerKm / 1000;
  close(charged.normal.days[1].startSoc, (4 * 3 / fullKwh) * 100);
  close(charged.evKm, trip.distanceKm - charged.normal.shortKm);
  close(charged.cost.gasLiters, charged.evKm / charged.gasKmPerL);
});
