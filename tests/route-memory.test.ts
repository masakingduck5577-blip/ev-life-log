/// <reference types="node" />
/** 同じ道の答えを覚える（src/analysis/route-memory.ts）のテスト。動かし方：npm test */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { applyRouteMemory, sameRoute } from '../src/analysis/route-memory';
import type { Trip, TripKind } from '../src/analysis/trips';

const HOME = { lat: 36.59, lng: 139.98 };
const SCHOOL = { lat: 36.5945, lng: 139.9835 }; // 約600m
const SHOP = { lat: 36.56, lng: 139.9 };

let n = 0;
function trip(from: typeof HOME, to: typeof HOME, km: number, guess: TripKind, needsAnswer = false): Trip {
  const start = Date.parse('2026-12-01T08:00:00+09:00') + n++ * 86400000;
  return {
    id: String(start), start, end: start + 300000, from, to, distanceKm: km, maxSpeedKmh: 30,
    guess, kind: guess, reason: null, needsAnswer, waitMin: 0, waits: [], path: [],
  };
}

test('同じ道：出発地・到着地が200m以内で、距離の差が3割以内（逆向きも同じ道）', () => {
  const a = trip(HOME, SCHOOL, 0.6, 'other');
  assert.equal(sameRoute(a, trip({ lat: 36.5905, lng: 139.9801 }, SCHOOL, 0.65, 'other')), true);
  assert.equal(sameRoute(a, trip(SCHOOL, HOME, 0.6, 'other')), true);
  assert.equal(sameRoute(a, trip(HOME, SCHOOL, 1.2, 'other')), false); // 遠回り
  assert.equal(sameRoute(a, trip(HOME, SHOP, 0.6, 'other')), false);
});

test('「車」が2回続いたら、同じ道の次の移動を自動で車にする', () => {
  const t1 = trip(HOME, SCHOOL, 0.6, 'other');
  const t2 = trip(SCHOOL, HOME, 0.6, 'other');
  const t3 = trip(HOME, SCHOOL, 0.6, 'other');
  const out = applyRouteMemory([t1, t2, t3], { [t1.id]: 'car', [t2.id]: 'car' });
  assert.equal(out[2].kind, 'car');
  assert.equal(out[2].autoAnswer, 'car');
});

test('1回だけの答えでは自動にしない', () => {
  const t1 = trip(HOME, SCHOOL, 0.6, 'other');
  const t2 = trip(HOME, SCHOOL, 0.6, 'other');
  const out = applyRouteMemory([t1, t2], { [t1.id]: 'car' });
  assert.equal(out[1].kind, 'other');
  assert.equal(out[1].autoAnswer, undefined);
});

test('新しい2つの答えが違えば自動にしない', () => {
  const t1 = trip(HOME, SCHOOL, 0.6, 'other');
  const t2 = trip(HOME, SCHOOL, 0.6, 'other');
  const t3 = trip(HOME, SCHOOL, 0.6, 'other');
  const out = applyRouteMemory([t1, t2, t3], { [t1.id]: 'car', [t2.id]: 'transit' });
  assert.equal(out[2].autoAnswer, undefined);
});

test('電車も覚える：「車ではない」が2回続いたら、迷った移動を電車にして聞かない', () => {
  const t1 = trip(HOME, SHOP, 9, 'car', true);
  const t2 = trip(SHOP, HOME, 9, 'car', true);
  const t3 = trip(HOME, SHOP, 9.5, 'car', true);
  const out = applyRouteMemory([t1, t2, t3], { [t1.id]: 'transit', [t2.id]: 'transit' });
  assert.equal(out[2].kind, 'train');
  assert.equal(out[2].autoAnswer, 'transit');
});

test('本人が答えた移動はそのまま', () => {
  const t1 = trip(HOME, SCHOOL, 0.6, 'other');
  const t2 = trip(HOME, SCHOOL, 0.6, 'other');
  const t3 = trip(HOME, SCHOOL, 0.6, 'other');
  const answers = { [t1.id]: 'car', [t2.id]: 'car', [t3.id]: 'transit' } as const;
  const out = applyRouteMemory([t1, t2, t3], { ...answers });
  assert.equal(out[2].autoAnswer, undefined);
});
