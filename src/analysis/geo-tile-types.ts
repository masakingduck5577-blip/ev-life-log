/** 線路・駅・高速道路の区画のデータの形（assets/geo/tiles/*.json、scripts/fetch-osm-geo.mjs が作る） */
export type GeoTile = {
  /** 線路。k：種類（rail・light_rail・tram・subway・monorail・narrow_gauge）、hs：新幹線、st：道路の上、n：路線名、c：座標（ポリライン形式） */
  r: { k: string; hs: number; st: number; n: string; c: string }[];
  /** 高速道路。n：名前、c：座標（ポリライン形式） */
  m: { n: string; c: string }[];
  /** 駅。t：station・tram_stop・halt、p：[緯度, 経度] */
  s: { n: string; t: string; p: number[] }[];
};
