/// <reference types="node" />
/** 金額の書き方（src/lib/format.ts）のテスト。動かし方：npm test */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { formatAboutYen } from '../src/lib/format';

test('目安の金額：少ないときも「0万円」にしない', () => {
  assert.equal(formatAboutYen(405), '410円');
  assert.equal(formatAboutYen(-3), '0円');
  assert.equal(formatAboutYen(4_321), '4,300円');
  assert.equal(formatAboutYen(9_960), '10,000円');
  assert.equal(formatAboutYen(24_800), '2.5万円');
  assert.equal(formatAboutYen(-120_000), '12万円');
});
