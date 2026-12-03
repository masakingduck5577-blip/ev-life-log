/**
 * 線路・駅・高速道路のデータ（assets/geo/tiles/、scripts/fetch-osm-geo.mjs で作る）と、点からの距離。
 * データ：© OpenStreetMap contributors（ODbL）
 *
 * 全国のデータを、緯度・経度0.5度（約50km四方）の区画に分けて持つ。
 * 点がある区画だけを、使うときに読み込む（起動を重くしないため）。
 * 区画の中は、さらに約1km四方のマス目に分けて、点のまわりのマスにある線だけを調べる。
 * 計算はスマホの中だけで行う（位置を外に送らない）。
 */

import { GEO_TILES, TILE_DEG } from './geo-tiles';
import type { GeoTile } from './geo-tile-types';
import { distanceM, type LatLng } from './geo';

/** マス目の大きさ（度）。約1km四方。30m以内を調べるので、まわり1マスで足りる */
const CELL_DEG = 0.01;
const M_PER_DEG = 111320;

type Seg = { a: [number, number]; b: [number, number]; line: number };
type Line = { k: string; hs: boolean; st: boolean; n: string };
type Grid = { segs: Map<string, Seg[]>; lines: Line[] };
type LoadedTile = { rails: Grid; motorways: Grid; stations: GeoTile['s'] };

export type RailHit = {
  distanceM: number;
  /** rail：鉄道／light_rail・tram：LRT・路面電車／subway：地下鉄 など */
  kind: string;
  /** 道路の上を走る線路（LRT・路面電車の併用軌道） */
  onStreet: boolean;
  highspeed: boolean;
  name: string;
};

/** ポリライン形式（小数5桁）の文字列を、座標の並びにもどす */
export function decodePolyline(s: string): [number, number][] {
  const out: [number, number][] = [];
  let i = 0;
  let lat = 0;
  let lng = 0;
  const next = () => {
    let result = 0;
    let shift = 0;
    let b: number;
    do {
      b = s.charCodeAt(i++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (i < s.length) {
    lat += next();
    lng += next();
    out.push([lat / 1e5, lng / 1e5]);
  }
  return out;
}

function buildGrid(items: { c: string; k?: string; hs?: number; st?: number; n?: string }[]): Grid {
  const segs = new Map<string, Seg[]>();
  const lines: Line[] = [];
  items.forEach((it, line) => {
    lines.push({ k: it.k ?? '', hs: it.hs === 1, st: it.st === 1, n: it.n ?? '' });
    const c = decodePolyline(it.c);
    for (let i = 1; i < c.length; i++) {
      const a = c[i - 1];
      const b = c[i];
      const seg = { a, b, line };
      // 線分が通るマスすべてに入れる（線分は短いので、四角で十分）
      for (let y = Math.floor(Math.min(a[0], b[0]) / CELL_DEG); y <= Math.floor(Math.max(a[0], b[0]) / CELL_DEG); y++) {
        for (let x = Math.floor(Math.min(a[1], b[1]) / CELL_DEG); x <= Math.floor(Math.max(a[1], b[1]) / CELL_DEG); x++) {
          const k = `${y}:${x}`;
          const list = segs.get(k);
          if (list) list.push(seg);
          else segs.set(k, [seg]);
        }
      }
    }
  });
  return { segs, lines };
}

/** 点から線分までの距離（m）。狭い範囲なので平面とみなす */
function segDistM(p: LatLng, a: [number, number], b: [number, number]): number {
  const cos = Math.cos((p.lat * Math.PI) / 180);
  const ax = (a[1] - p.lng) * M_PER_DEG * cos;
  const ay = (a[0] - p.lat) * M_PER_DEG;
  const bx = (b[1] - p.lng) * M_PER_DEG * cos;
  const by = (b[0] - p.lat) * M_PER_DEG;
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len));
  return Math.hypot(ax + t * dx, ay + t * dy);
}

/** いちばん近い線（なければ null）。まわり1マス（約1km）の中だけを調べる */
function nearest(grid: Grid, p: LatLng): { d: number; line: Line } | null {
  const y0 = Math.floor(p.lat / CELL_DEG);
  const x0 = Math.floor(p.lng / CELL_DEG);
  let best: { d: number; line: Line } | null = null;
  for (let y = y0 - 1; y <= y0 + 1; y++) {
    for (let x = x0 - 1; x <= x0 + 1; x++) {
      for (const s of grid.segs.get(`${y}:${x}`) ?? []) {
        const d = segDistM(p, s.a, s.b);
        if (!best || d < best.d) best = { d, line: grid.lines[s.line] };
      }
    }
  }
  return best;
}

/* ---------- 区画を、使うときに読み込む ---------- */
const loaded = new Map<string, LoadedTile | null>();

/** 点がある区画（データがない所＝海の上や国外は null） */
function tileAt(p: LatLng): LoadedTile | null {
  const key = `${Math.floor(p.lat / TILE_DEG)}_${Math.floor(p.lng / TILE_DEG)}`;
  if (loaded.has(key)) return loaded.get(key)!;
  const load = GEO_TILES[key];
  let tile: LoadedTile | null = null;
  if (load) {
    const data = load();
    tile = { rails: buildGrid(data.r), motorways: buildGrid(data.m), stations: data.s };
  }
  loaded.set(key, tile);
  return tile;
}

/** いちばん近い線路 */
export function nearestRail(p: LatLng): RailHit | null {
  const tile = tileAt(p);
  const hit = tile ? nearest(tile.rails, p) : null;
  return hit ? { distanceM: hit.d, kind: hit.line.k, onStreet: hit.line.st && hit.line.k === 'tram', highspeed: hit.line.hs, name: hit.line.n } : null;
}

/** いちばん近い高速道路までの距離（m）。近くになければ Infinity */
export function motorwayDistanceM(p: LatLng): number {
  const tile = tileAt(p);
  return (tile ? nearest(tile.motorways, p)?.d : undefined) ?? Infinity;
}

/** いちばん近い駅。tram：LRT・路面電車の停留場／rail：鉄道の駅 */
export function nearestStation(p: LatLng, kind: 'rail' | 'tram'): { name: string; distanceM: number } | null {
  const tile = tileAt(p);
  if (!tile) return null;
  let best: { name: string; distanceM: number } | null = null;
  for (const s of tile.stations) {
    if ((s.t === 'tram_stop') !== (kind === 'tram')) continue;
    const [lat, lng] = s.p;
    if (Math.abs(lat - p.lat) > 0.02 || Math.abs(lng - p.lng) > 0.025) continue;
    const d = distanceM(p, { lat, lng });
    if (!best || d < best.distanceM) best = { name: s.n, distanceM: d };
  }
  return best;
}

/** 画面と README に出す出典 */
export const GEO_ATTRIBUTION = '線路・駅・高速道路：© OpenStreetMap contributors（ODbL）';
