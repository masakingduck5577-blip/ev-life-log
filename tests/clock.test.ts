/// <reference types="node" />
/**
 * 時計（src/lib/clock.ts）。早送りの時計は、止まっている（速さ 0）間は刻まない。
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';

import { createSimClock } from '../src/lib/clock';

test('止まっている早送りの時計は刻まない・動かすと刻む', async () => {
  const clock = createSimClock({ start: 0, end: 10 ** 12, rate: 0 });
  let ticks = 0;
  const off = clock.subscribe(() => ticks++);
  await wait(600);
  assert.equal(ticks, 0);

  clock.setRate(60);
  const afterStart = ticks;
  await wait(600);
  assert.ok(ticks - afterStart >= 2, `動いている間は刻む（${ticks - afterStart}回）`);

  clock.setRate(0);
  const afterStop = ticks;
  await wait(600);
  assert.equal(ticks, afterStop);
  off();
  clock.dispose();
});
