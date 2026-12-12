import assert from 'node:assert/strict';
import test from 'node:test';

import { boxAround, chargerById, chargerPointsInBox, chargersInBox, CHARGER_INDEX, isCovered, prefsInBox } from '../src/data/chargers';

test('充電スポット：表示範囲の県だけ選ぶ', () => {
  // 宇都宮駅のまわり → 栃木を含み、東京は読まない（範囲の箱は隣の県と重なる）
  const utsunomiya = boxAround([{ lat: 36.5594, lng: 139.8985 }], 2000)!;
  assert.ok(prefsInBox(utsunomiya).includes('09'));
  assert.ok(!prefsInBox(utsunomiya).includes('13'));
  // 東京駅のまわりは東京を含む（範囲の箱が重なる県も入ることがある）
  assert.ok(prefsInBox(boxAround([{ lat: 35.6812, lng: 139.7671 }], 1000)!).includes('13'));
  // データのない場所（大阪）
  assert.equal(isCovered(34.7025, 135.4959), false);
});

test('充電スポット：点と詳細の件数が合い、id で詳細が引ける', () => {
  for (const p of CHARGER_INDEX.prefectures) {
    const [w, s, e, n] = p.bbox;
    const box = { south: s, west: w, north: n, east: e };
    const emp = chargerPointsInBox(box).filter((x) => x.id.startsWith(`emp-${p.code}-`));
    assert.equal(emp.length, p.count - p.osm, `${p.pref}: e-Mobility Power の点の数`);
  }
  const near = chargersInBox(boxAround([{ lat: 35.6812, lng: 139.7671 }], 1500)!);
  assert.ok(near.length > 5);
  const c = near.find((x) => x.detail)!;
  assert.equal(chargerById(c.id)?.name, c.name);
  assert.ok(c.detail?.address?.startsWith('東京都') || c.detail?.source === 'OpenStreetMap');
});
