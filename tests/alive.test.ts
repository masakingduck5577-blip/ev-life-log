/// <reference types="node" />
/** 日数の数え方（src/analysis/alive.ts）のテスト。動かし方：npm test */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { countedDayStarts, dayKeyStart, dayNeedsCheck, type AliveMark } from '../src/analysis/alive';
import type { Trip } from '../src/analysis/trips';

const at = (day: string, hh = 12) => Date.parse(`${day}T${String(hh).padStart(2, '0')}:00:00+09:00`);
const mark = (day: string, session: string): AliveMark => ({ day, session, firstMs: at(day, 8), lastMs: at(day, 20), sources: ['location'] });
const days = (list: number[]) => list.map((d) => new Date(d + 9 * 3600000).toISOString().slice(5, 10));

test('テストデータ（印なし）は、始めた日から今日まで全部数える', () => {
  assert.deepEqual(days(countedDayStarts(at('2026-12-01', 9), at('2026-12-03', 9), null)), ['12-01', '12-02', '12-03']);
});

test('印のある日を数える。運転しなかった日も、印があれば数える', () => {
  const marks = [mark('2026-12-01', 'a'), mark('2026-12-02', 'a'), mark('2026-12-03', 'b')];
  assert.equal(countedDayStarts(at('2026-12-01', 9), at('2026-12-03'), marks).length, 3);
});

test('同じ起動の印にはさまれた日（家にいて位置が来なかった日）は数える', () => {
  const marks = [mark('2026-12-01', 'a'), mark('2026-12-04', 'a')];
  assert.deepEqual(days(countedDayStarts(at('2026-12-01', 9), at('2026-12-04'), marks)), ['12-01', '12-02', '12-03', '12-04']);
});

test('間でアプリが終わった（起動が違う）なら、間の日は数えない', () => {
  const marks = [mark('2026-12-01', 'a'), mark('2026-12-04', 'b')];
  assert.deepEqual(days(countedDayStarts(at('2026-12-01', 9), at('2026-12-04'), marks)), ['12-01', '12-04']);
});

test('7日を超えても数え続ける', () => {
  const marks = Array.from({ length: 10 }, (_, i) => mark(`2026-12-${String(i + 1).padStart(2, '0')}`, 'a'));
  assert.equal(countedDayStarts(at('2026-12-01', 9), at('2026-12-10'), marks).length, 10);
});

test('印がまだない今日は数えない', () => {
  const marks = [mark('2026-12-01', 'a')];
  assert.deepEqual(days(countedDayStarts(at('2026-12-01', 9), at('2026-12-02', 6), marks)), ['12-01']);
  assert.equal(dayKeyStart('2026-12-01'), Date.parse('2026-12-01T00:00:00+09:00'));
});

test('確認が必要な日：確かめてほしい移動に、まだ答えていない', () => {
  const trip = { id: 't1', needsAnswer: true } as Trip;
  assert.equal(dayNeedsCheck({ trips: [trip] }, {}), true);
  assert.equal(dayNeedsCheck({ trips: [trip] }, { trips: { t1: 'car' } }), false);
  assert.equal(dayNeedsCheck({ trips: [{ ...trip, needsAnswer: false }] }, {}), false);
});
