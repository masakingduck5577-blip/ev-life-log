/**
 * 同じ道の答えを覚える。
 *
 * 本人が「車」「車ではない（電車など）」と答えた移動の道（出発地・到着地・距離）を手がかりに、
 * 同じ道で同じ答えが2回続いたら、まだ答えていない同じ道の移動を自動でその答えにする。
 * 新しく保存するものはない（答えはもう保存されていて、移動は毎回の計算で作り直されるため）。
 * 計算はスマホの中だけで行う。
 */

import { distanceM } from './geo';
import type { Trip, TripKind } from './trips';

/** 出発地・到着地が、どちらもこの距離（m）以内なら同じ道 */
export const SAME_ROUTE_M = 200;
/** 距離の差がこの割合以内なら同じ道（遠回りした日は別の道） */
export const SAME_ROUTE_LENGTH_SHARE = 0.3;
/** 同じ答えがこの回数続いたら自動にする */
export const AUTO_AFTER = 2;

export type RouteAnswer = 'car' | 'transit';

/** 2つの移動が同じ道か（行きと帰りの逆向きも同じ道とみなす） */
export function sameRoute(a: Trip, b: Trip): boolean {
  const longer = Math.max(a.distanceKm, b.distanceKm);
  if (longer <= 0 || Math.abs(a.distanceKm - b.distanceKm) / longer > SAME_ROUTE_LENGTH_SHARE) return false;
  const forward = distanceM(a.from, b.from) <= SAME_ROUTE_M && distanceM(a.to, b.to) <= SAME_ROUTE_M;
  const backward = distanceM(a.from, b.to) <= SAME_ROUTE_M && distanceM(a.to, b.from) <= SAME_ROUTE_M;
  return forward || backward;
}

const kindOf = (answer: RouteAnswer, guess: TripKind): TripKind => (answer === 'car' ? 'car' : guess === 'car' ? 'train' : guess);

/**
 * 答えていない移動に、同じ道の答えを当てはめる。
 * 同じ道で本人が答えた移動のうち、新しい2つの答えが同じなら、その答えにする（autoAnswer に印をつける）。
 */
export function applyRouteMemory(trips: Trip[], answers: Record<string, RouteAnswer>): Trip[] {
  // 併用軌道は車とLRTで出発・到着・距離まで同じになり得る。別の日の判断を流用しない。
  const answered = trips.filter((t) => !t.lrt && answers[t.id] != null);
  if (answered.length < AUTO_AFTER) return trips;
  return trips.map((t) => {
    if (t.lrt || answers[t.id] != null) return t;
    const same = answered.filter((a) => sameRoute(a, t)).sort((x, y) => y.start - x.start);
    if (same.length < AUTO_AFTER) return t;
    const recent = same.slice(0, AUTO_AFTER).map((a) => answers[a.id]);
    if (!recent.every((v) => v === recent[0])) return t;
    const answer = recent[0];
    const kind = kindOf(answer, t.guess);
    // 判断が変わらず、聞く必要もない移動には印をつけない
    if (kind === t.kind && !t.needsAnswer) return t;
    return { ...t, kind, autoAnswer: answer };
  });
}
