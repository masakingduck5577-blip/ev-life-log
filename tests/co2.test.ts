/// <reference types="node" />
/**
 * CO2の計算（src/data/co2.ts）が、ev-data の co2.js と同じ結果になるかを確かめる。
 * 動かし方：npm test
 */

import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';

import { co2Analogies, co2Reduction } from '../src/data/co2';

const ORIGINAL = resolve('ev-data/ev-data/data/co2/co2.js');

test('README の例：月1,000km・166.7kWh → 約82kg', () => {
  const { reduction } = co2Reduction(1000, 166.7);
  assert.equal(reduction.toFixed(1), '82.2');
  assert.equal(co2Analogies(reduction)[0].text, '9.3本のスギが1年かけて吸収するのと同じだけ、CO2を減らせます');
  assert.deepEqual(co2Analogies(0), []);
  assert.deepEqual(co2Analogies(-3), []);
});

test('ev-data の co2.js と同じ結果（例えの文は除く）', { skip: !existsSync(ORIGINAL) && 'ev-data が無い' }, async () => {
  const js = await import(pathToFileURL(ORIGINAL).href);
  for (const [km, kwh, fe] of [
    [1000, 166.7, 15],
    [116, 15.2, 21],
    [30, 4, 10],
    [5, 1.8, 15],
    [0, 0, 15],
    [10, 40, 15],
  ]) {
    assert.deepEqual(co2Reduction(km, kwh, fe), js.co2Reduction(km, kwh, fe));
    const r = co2Reduction(km, kwh, fe).reduction;
    const strip = (list: { key: string; value: number }[]) => list.map(({ key, value }) => ({ key, value }));
    assert.deepEqual(strip(co2Analogies(r)), strip(js.co2Analogies(r)));
  }
});
