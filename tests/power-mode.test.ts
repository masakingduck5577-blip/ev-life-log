/**
 * 電池を減らすための切り替え（移動中 ⇄ 待機）を、架空の1日で確かめる。
 * 家に20分 → 運転（約5km）→ 店に20分。待機中はスマホが点を知らせない（ジオフェンスから出たら知らせる）とみなす。
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { distanceM } from '../src/analysis/geo';
import { detectTrips } from '../src/analysis/trips';
import type { LocationPoint } from '../src/location/source';
import {
  GEOFENCE_RADIUS_M,
  INITIAL_POWER,
  onBattery,
  onGeofenceExit,
  onIdle,
  onPoints,
  STANDBY_AFTER_MS,
  type PowerState,
} from '../src/recording/power-mode';
import { Path, Sim, type P } from './track-builder';

const HOME: P = [36.5555, 139.8715];
const SHOP: P = [36.5850, 139.9050];
const ROAD = new Path([HOME, [36.5600, 139.8850], [36.5750, 139.8950], SHOP]);

function day() {
  const sim = new Sim('2026-12-01T09:00:00+09:00', 41).stay(HOME, 20, 60);
  sim.ride(ROAD, { kmh: 40, stops: sim.signals(0, ROAD.length, 500, 0.5, [20, 50]) }).stay(SHOP, 20, 60);
  return sim.points;
}

/**
 * スマホのまね：待機中は点を知らせない。待機の場所から200m出たらジオフェンスの知らせ → 移動中に戻り、
 * 精度の高い位置が取れるまでの delayMs の間の点は来ない
 */
function phone(points: LocationPoint[], delayMs = 60000) {
  let state: PowerState = INITIAL_POWER;
  const saved: LocationPoint[] = [];
  const actions: string[] = [];
  let resumeAt = 0;
  for (const p of points) {
    const t = Date.parse(p.t);
    if (state.mode === 'standby' && state.standby) {
      if (distanceM(state.standby, p) < GEOFENCE_RADIUS_M) continue;
      const step = onGeofenceExit(state);
      state = step.state;
      if (step.action) actions.push(step.action);
      resumeAt = t + delayMs;
    }
    if (t < resumeAt) continue;
    const step = onPoints(state, [p]);
    state = step.state;
    if (step.action) actions.push(step.action);
    saved.push(...step.points);
  }
  return { saved, actions, state };
}

const carKm = (pts: LocationPoint[]) =>
  detectTrips(pts)
    .filter((t) => t.guess === 'car')
    .reduce((s, t) => s + t.distanceKm, 0);

describe('移動中と待機の切り替え', () => {
  test('家で15分 → 待機、ジオフェンスから出て → 移動中、店で15分 → 待機', () => {
    const { actions, state } = phone(day());
    assert.deepEqual(actions, ['standby', 'moving', 'standby']);
    assert.equal(state.mode, 'standby');
    assert.ok(state.standby && distanceM(state.standby, { lat: SHOP[0], lng: SHOP[1] }) < 150);
  });

  test('待機から戻ったとき、待機の場所から最初の点までを直線でつなぎ、運転の距離に足す', () => {
    const all = day();
    const truth = carKm(all);
    const { saved } = phone(all, 90000);
    const withBridge = carKm(saved);
    // つなぎの点がないと、戻るまでに走った分が抜ける
    const noBridge = carKm(saved.filter((p) => p.accuracy !== 30 || p.speed === 0));
    assert.ok(Math.abs(withBridge - truth) < 0.3, `つなぎあり ${withBridge.toFixed(2)}km／本当 ${truth.toFixed(2)}km`);
    assert.ok(noBridge < withBridge - 0.3, `つなぎなし ${noBridge.toFixed(2)}km／つなぎあり ${withBridge.toFixed(2)}km`);
  });

  test('待機中に、大まかな位置で200m以上動いたら移動中に戻す', () => {
    const t0 = Date.parse('2026-12-01T09:00:00+09:00');
    const at = (min: number, lat: number, lng: number): LocationPoint => ({
      t: new Date(t0 + min * 60000).toISOString(),
      lat,
      lng,
      speed: 0,
      accuracy: 20,
      activity: 'unknown',
    });
    let s = onPoints(INITIAL_POWER, [at(0, HOME[0], HOME[1]), at(16, HOME[0] + 0.0003, HOME[1])]).state;
    assert.equal(s.mode, 'standby');
    const near = onPoints(s, [at(20, HOME[0] + 0.001, HOME[1])]);
    assert.equal(near.action, null, '150m くらいなら待機のまま');
    s = near.state;
    const far = onPoints(s, [at(25, HOME[0] + 0.003, HOME[1])]);
    assert.equal(far.action, 'moving');
    assert.equal(far.points.length, 2, 'つなぎの点＋受け取った点');
  });

  test('点が来なくても、同じ場所に15分いたら待機にする（アプリが前に出たときの見回り）', () => {
    const t0 = Date.parse('2026-12-01T09:00:00+09:00');
    const s = onPoints(INITIAL_POWER, [{ t: new Date(t0).toISOString(), lat: HOME[0], lng: HOME[1], speed: 0, accuracy: 10, activity: 'unknown' }]).state;
    assert.equal(onIdle(s, t0 + 5 * 60000).action, null);
    assert.equal(onIdle(s, t0 + STANDBY_AFTER_MS).action, 'standby');
  });

  test('電池が20%を切ったら待機にし、ジオフェンスから出ても待機のまま。20%以上に戻れば動いたら戻る', () => {
    const last = { lat: HOME[0], lng: HOME[1] };
    const low = onBattery(INITIAL_POWER, 0.19, Date.now(), last);
    assert.equal(low.action, 'standby');
    assert.equal(onGeofenceExit(low.state).action, null);
    const ok = onBattery(low.state, 0.5, Date.now(), last);
    assert.equal(ok.state.lowBattery, false);
    assert.equal(onGeofenceExit(ok.state).action, 'moving');
  });
});

describe('点が数秒ごとに来ても', () => {
  test('同じ場所に5秒ごとの点が15分続いたら待機にする', () => {
    const t0 = Date.parse('2026-12-01T09:00:00+09:00');
    const pts: LocationPoint[] = [];
    for (let s = 0; s <= 16 * 60; s += 5) {
      pts.push({ t: new Date(t0 + s * 1000).toISOString(), lat: HOME[0] + ((s % 20) - 10) * 0.00002, lng: HOME[1], speed: 0, accuracy: 10, activity: 'unknown' });
    }
    assert.equal(onPoints(INITIAL_POWER, pts).action, 'standby');
  });
});
