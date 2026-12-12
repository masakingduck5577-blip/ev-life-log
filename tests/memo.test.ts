/** 相談メモ：メモの文字の大きさ・切り方と、「計算に使った値」の表 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { PARAMS } from '../src/data/simulator';
import { estimateFits, fitMemo, usedValues } from '../src/lib/memo-data';
import { DEFAULT_SETTINGS } from '../src/recording/settings';

describe('メモがあふれるとき（A4）', () => {
  const fits = estimateFits(300, 150);
  test('短ければ 13px のまま', () => {
    assert.deepEqual(fitMemo('平日は通勤で往復40km。', fits), { size: 13, text: '平日は通勤で往復40km。' });
  });
  test('少し長ければ 0.5px ずつ小さくする（11px まで）', () => {
    const note = 'あ'.repeat(150);
    const r = fitMemo(note, fits);
    assert.ok(r.size < 13 && r.size >= 11, String(r.size));
    assert.equal(r.text, note);
  });
  test('11px でも入らなければ「…（続きはアプリで）」で切る', () => {
    const r = fitMemo('あ'.repeat(1000), fits);
    assert.equal(r.size, 11);
    assert.ok(r.text.endsWith('…（続きはアプリで）'));
    assert.ok(fits(11, r.text));
  });
});

describe('計算に使った値', () => {
  test('何も変えていなければ空（「すべて目安のままです」）', () => {
    const r = usedValues(DEFAULT_SETTINGS);
    assert.equal(r.used.length, 0);
    assert.ok(r.unchangedCoefs.length > 0);
  });
  test('変えた所だけを「使った値／目安」で出す', () => {
    const r = usedValues({ ...DEFAULT_SETTINGS, gasPrice: PARAMS.gasPrice + 5, gasKmPerL: 16, elecPlan: 'night' });
    assert.deepEqual(
      r.used.map((u) => u.label),
      ['家の電気料金', 'ガソリン代', '今の車の燃費'],
    );
    assert.match(r.used[0].used, /安めの料金プラン/);
  });
  test('係数を試しに変えたら表に入り、目安のままの係数から外れる', () => {
    const r = usedValues({ ...DEFAULT_SETTINGS, trial: { gasReal: 0.9 } });
    assert.equal(r.used[0].label, '燃費の補正');
    assert.ok(!r.unchangedCoefs.some((c) => c.startsWith('燃費の補正')));
  });
});
