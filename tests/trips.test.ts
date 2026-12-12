/// <reference types="node" />
/**
 * 運転の判定（src/analysis/trips.ts）のテスト。
 * OSM の線路・高速道路の上をたどる架空の移動（tests/scenarios.ts）で、車・電車・新幹線を正しく見分けるかを確かめる。
 * 動かし方：npm test
 */

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { detectTrips, type Trip } from '../src/analysis/trips';
import {
  carAboveSubway,
  carBesideLocalLine,
  carBesideShinkansen,
  carThroughStationJam,
  carToStationThenTrain,
  commuteFromTokyo,
  commuteToTokyo,
  ginzaSubway,
  rapidTrain,
  shinkansenTokyoOmiya,
  trafficJam,
  yamanoteOneStop,
} from './scenarios';

const summary = (trips: Trip[]) =>
  trips.map((t) => `${t.guess} ${t.distanceKm.toFixed(1)}km${t.reason ? ` ${t.reason}` : ''}`).join(' / ') || '（移動なし）';
const kinds = (trips: Trip[], kind: Trip['guess']) => trips.filter((t) => t.guess === kind);

describe('電車を電車と判断する', () => {
  test('快速・特急（駅を通過し、信号待ちで止まる）', () => {
    const trips = detectTrips(rapidTrain().points);
    assert.equal(kinds(trips, 'car').length, 0, summary(trips));
    assert.equal(kinds(trips, 'train').length, 1, summary(trips));
    assert.match(kinds(trips, 'train')[0].reason ?? '', /電車/, summary(trips));
  });

  test('新幹線 東京→大宮（時速150kmを出さない。上野の前後は地下で位置が取れない）', () => {
    const trips = detectTrips(shinkansenTokyoOmiya().points);
    assert.equal(kinds(trips, 'car').length, 0, summary(trips));
    assert.equal(kinds(trips, 'train').length, 1, summary(trips));
    assert.match(kinds(trips, 'train')[0].reason ?? '', /新幹線/, summary(trips));
  });

  test('山手線で1駅（渋谷→原宿、2km未満）', () => {
    const s = yamanoteOneStop();
    const trips = detectTrips(s.points);
    assert.ok(s.info!.pathM < 2000, `道の長さ ${s.info!.pathM}m`);
    assert.equal(kinds(trips, 'car').length, 0, summary(trips));
    assert.equal(kinds(trips, 'other').length, 0, summary(trips));
    assert.equal(kinds(trips, 'train').length, 1, summary(trips));
  });

  test('地下鉄（銀座線 銀座→上野。位置は駅の近くでしか取れない）', () => {
    const s = ginzaSubway();
    const trips = detectTrips(s.points);
    assert.ok(s.info!.stations >= 5, `駅の数 ${s.info!.stations}`);
    assert.equal(kinds(trips, 'car').length, 0, summary(trips));
    assert.equal(kinds(trips, 'train').length, 1, summary(trips));
  });

  test('駅まで車で行き、駐車して歩き、電車に乗る（車の部分は車のまま）', () => {
    const s = carToStationThenTrain();
    const trips = detectTrips(s.points);
    const car = kinds(trips, 'car');
    assert.equal(car.length, 1, summary(trips));
    assert.ok(Math.abs(car[0].distanceKm - s.info!.roadM / 1000) < 0.8, summary(trips));
    assert.equal(kinds(trips, 'train').length, 1, summary(trips));
  });
});

describe('車から電車にすぐ乗り換える（駅での乗り換えで分ける）', () => {
  for (const make of [commuteToTokyo, commuteFromTokyo]) {
    const s = make();
    test(s.name, () => {
      const trips = detectTrips(s.points);
      const car = kinds(trips, 'car');
      assert.equal(car.length, 1, summary(trips));
      assert.ok(Math.abs(car[0].distanceKm - s.info!.roadM / 1000) < 0.8, summary(trips));
      assert.ok(kinds(trips, 'train').some((t) => t.distanceKm > 80), summary(trips));
      // 新幹線の区間を「車だった？」と聞かない（1つの質問に車と電車が混ざらない）
      assert.equal(trips.filter((t) => t.needsAnswer && t.distanceKm > 10).length, 0, summary(trips));
    });
  }

  test('駅前の渋滞（時速5〜9kmが3分）を通る車は、運転を切らない', () => {
    const s = carThroughStationJam();
    const trips = detectTrips(s.points);
    assert.equal(trips.length, 1, summary(trips));
    assert.equal(kinds(trips, 'car').length, 1, summary(trips));
    assert.ok(Math.abs(trips[0].distanceKm - s.info!.pathM / 1000) < 0.5, summary(trips));
  });
});

describe('線路の近くを走る車を電車にしない', () => {
  for (const make of [carBesideShinkansen, carBesideLocalLine, carAboveSubway]) {
    const s = make();
    test(s.name, () => {
      const trips = detectTrips(s.points);
      assert.equal(kinds(trips, 'train').length, 0, summary(trips));
      assert.equal(kinds(trips, 'car').length, 1, summary(trips));
      // 線路の上を長く通ったので、迷った移動として本人に聞く
      assert.equal(trips.filter((t) => t.needsAnswer).length, 1, summary(trips));
    });
  }
});

describe('運転の区切り', () => {
  test('渋滞（時速15km未満が30分続いても、1回の運転のまま）', () => {
    const s = trafficJam();
    const trips = detectTrips(s.points);
    const car = kinds(trips, 'car');
    assert.equal(trips.length, 1, summary(trips));
    assert.equal(car.length, 1, summary(trips));
    assert.equal(car[0].needsAnswer, false, summary(trips));
    assert.ok(Math.abs(car[0].distanceKm - s.info!.pathM / 1000) < 0.5, `${summary(trips)}（道 ${(s.info!.pathM / 1000).toFixed(1)}km）`);
  });
});
