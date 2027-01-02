/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { tripsToCheck } from '../src/analysis/alive';
import { applyRouteMemory } from '../src/analysis/route-memory';
import { detectTrips } from '../src/analysis/trips';
import { lrtSample } from '../src/recording/lrt-sample';
import { Sim } from './track-builder';

test('1km未満で途中の信号に止まると、停留場名つきで車かLRTかを確認する', () => {
  const points = lrtSample();
  const [trip] = detectTrips(points);
  assert.ok(trip.distanceKm < 1);
  assert.deepEqual(trip.lrt?.stations, ['清原地区市民センター前', 'グリーンスタジアム前']);
  assert.equal(tripsToCheck([trip], {}).length, 1);
  for (const answer of ['transit', 'car'] as const) {
    const answers = { [trip.id]: answer };
    const result = detectTrips(points, answers);
    assert.equal(tripsToCheck(result, { trips: answers }).length, 0);
    assert.equal(result[0].kind, answer === 'car' ? 'car' : 'train');
    assert.equal(result.filter(t => t.kind === 'car').length, answer === 'car' ? 1 : 0);
  }
});

test('逆向きに乗り、運転の終点が停留場の手前になったときも、直後の位置で降りた停留場を確認する', () => {
  const points = new Sim('2026-11-16T10:00:00+09:00', 4).ride(
    [[36.55583, 139.98255], [36.54808, 139.98493]],
    { kmh: 36, stops: [[420, 20]], acc: [7, 18] },
  ).points;
  const [trip] = detectTrips(points);
  assert.equal(trip.needsAnswer, true);
  assert.deepEqual(trip.lrt?.stations, ['グリーンスタジアム前', '清原地区市民センター前']);
});

test('専用軌道に沿って停留場間を移動したときはLRTと判断できる', () => {
  const points = lrtSample().filter(p => p.speed > 0);
  const start = Date.parse(points[0].t);
  const [trip] = detectTrips(points.map((p, i) => ({ ...p, t: new Date(start + i * 3000).toISOString() })));
  assert.equal(trip.kind, 'train');
  assert.equal(trip.needsAnswer, false);
  assert.ok(trip.lrt);
});

/** 宇都宮の併用軌道。約520mの1駅分（運転判定では終端が停留場の少し手前）。 */
function street(speed: number) {
  const start = Date.parse('2026-11-16T10:00:00+09:00');
  return Array.from({ length: 27 }, (_, i) => ({
    lat: 36.56772 - 0.00011 * (i / 26),
    lng: 139.99297 + 0.00582 * (i / 26),
    t: new Date(start + i * (20000 / speed)).toISOString(),
    speed, accuracy: 8, activity: 'unknown' as const,
  }));
}

test('併用軌道は低速の短い1駅でも確認し、速い並走車は車のままにする', () => {
  const [slow] = detectTrips(street(8));
  assert.ok(slow.distanceKm < 0.5);
  assert.deepEqual(slow.lrt?.stations, ['ゆいの杜中央', 'ゆいの杜東']);
  assert.equal(slow.needsAnswer, true);
  const [fast] = detectTrips(street(15).concat(street(15).slice(1).map(p => ({
    ...p, lng: p.lng + 0.00582, t: new Date(Date.parse(p.t) + 35000).toISOString(),
  }))));
  assert.equal(fast.kind, 'car');
  assert.equal(fast.needsAnswer, false);
});

test('同じ発着点の車とLRTが混ざるため、併用軌道の質問は別の日の回答で自動確定しない', () => {
  const [trip] = detectTrips(lrtSample());
  const prior = ['a', 'b'].map(id => ({ ...trip, id, lrt: undefined }));
  const answers = { a: 'transit', b: 'transit' } as const;
  const result = applyRouteMemory([...prior, trip], answers);
  assert.equal(tripsToCheck(result, { trips: answers }).length, 1);
  assert.equal(result[2].kind, trip.guess);
});
