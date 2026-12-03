/**
 * 線路・駅・高速道路の区画の一覧（scripts/fetch-osm-geo.mjs が作る。手で直さない）。
 * ブラウザ用：テストデータの範囲（栃木県と周り）だけ。ブラウザ版の読み込みを軽くするため。
 * データ：© OpenStreetMap contributors（ODbL 1.0）。取り出した時点：2026-11-30T21:26:17Z
 */
import type { GeoTile } from './geo-tile-types';

export const TILE_DEG = 0.5;

/** 区画のキー（"緯度の番号_経度の番号"）→ 読み込む関数。使うときに読み込む */
export const GEO_TILES: Record<string, () => GeoTile> = {
  '71_277': () => require('../../assets/geo/tiles/71_277.json'),
  '71_278': () => require('../../assets/geo/tiles/71_278.json'),
  '71_279': () => require('../../assets/geo/tiles/71_279.json'),
  '71_280': () => require('../../assets/geo/tiles/71_280.json'),
  '71_281': () => require('../../assets/geo/tiles/71_281.json'),
  '72_277': () => require('../../assets/geo/tiles/72_277.json'),
  '72_278': () => require('../../assets/geo/tiles/72_278.json'),
  '72_279': () => require('../../assets/geo/tiles/72_279.json'),
  '72_280': () => require('../../assets/geo/tiles/72_280.json'),
  '72_281': () => require('../../assets/geo/tiles/72_281.json'),
  '73_277': () => require('../../assets/geo/tiles/73_277.json'),
  '73_278': () => require('../../assets/geo/tiles/73_278.json'),
  '73_279': () => require('../../assets/geo/tiles/73_279.json'),
  '73_280': () => require('../../assets/geo/tiles/73_280.json'),
  '73_281': () => require('../../assets/geo/tiles/73_281.json'),
  '74_277': () => require('../../assets/geo/tiles/74_277.json'),
  '74_278': () => require('../../assets/geo/tiles/74_278.json'),
  '74_279': () => require('../../assets/geo/tiles/74_279.json'),
  '74_280': () => require('../../assets/geo/tiles/74_280.json'),
  '74_281': () => require('../../assets/geo/tiles/74_281.json'),
};
