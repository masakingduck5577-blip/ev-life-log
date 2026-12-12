/**
 * 充電スポットの一覧（charger-pipeline で作り、scripts/import-chargers.mjs で取り込む）。
 * 出典：株式会社e-Mobility Power ウェブサイト／© OpenStreetMap contributors（ODbL）／位置：国土地理院。料金は載せない。
 *
 * 全国を一度に読み込まない。index.json の県ごとの範囲を見て、必要な県のファイルだけ読む：
 *   地図に出す点 → <県>-points.json（軽い）／詳細・計算 → <県>-details.json
 */
import { distanceM } from '@/analysis/geo';

import { CHARGER_FILES } from './charger-files';
import indexRaw from '../../assets/chargers/index.json';
import type { Charger } from './simulator';

export type ChargerPointsFile = { pref_code: string; fields: string[]; rows: [string, number, number, number][] };
export type ChargerDetailRow = {
  id: string;
  name: string;
  lat: number;
  lng: number;
  quick?: boolean;
  kind?: string;
  kw?: number;
  ports?: number;
  quickUnits?: number;
  normalUnits?: number;
  standards?: string;
  network?: string;
  hours?: string;
  category?: string;
  address?: string;
  precision?: string;
  needsCheck?: boolean;
  memo?: string;
  source: string;
  sourceUrl?: string;
  checkedOn?: string;
  /** 地図アプリに渡す目的地（なければ「施設名 住所」） */
  nav?: string;
};
export type ChargerDetailsFile = { pref_code: string; pref: string; attribution: string; sourceUrl: string | null; rows: ChargerDetailRow[] };

type PrefIndex = { code: string; pref: string; count: number; quick: number; osm: number; checkedOn: string | null; bbox: number[] };
export const CHARGER_INDEX = indexRaw as unknown as { attribution: string; builtAt: string; prefectures: PrefIndex[] };

/** 地図の画面に出す出典 */
export const CHARGER_ATTRIBUTION = '充電スポット：出典 株式会社e-Mobility Power ウェブサイト／© OpenStreetMap contributors（ODbL）／位置：国土地理院';

export type Box = { south: number; west: number; north: number; east: number };

/** 箱と重なる県のコード */
export function prefsInBox(b: Box): string[] {
  return CHARGER_INDEX.prefectures
    .filter((p) => p.bbox[0] <= b.east && p.bbox[2] >= b.west && p.bbox[1] <= b.north && p.bbox[3] >= b.south)
    .map((p) => p.code);
}

/** データのある範囲に入っているか（どれかの県の範囲の中） */
export const isCovered = (lat: number, lng: number) => prefsInBox({ south: lat, north: lat, west: lng, east: lng }).length > 0;

export type ChargerPoint = { id: string; lat: number; lng: number; kind: 'quick' | 'normal' | 'honda' };

const pointsCache = new Map<string, ChargerPoint[]>();
function pointsOf(code: string): ChargerPoint[] {
  let v = pointsCache.get(code);
  if (!v) {
    const f = CHARGER_FILES[code]?.points();
    v = (f?.rows ?? []).map(([id, lng, lat, quick]) => ({ id, lat, lng, kind: quick ? 'quick' : 'normal' }));
    pointsCache.set(code, v);
  }
  return v;
}

/** 地図に出す点（箱の中だけ） */
export function chargerPointsInBox(b: Box): ChargerPoint[] {
  const inBox = (p: { lat: number; lng: number }) => p.lat >= b.south && p.lat <= b.north && p.lng >= b.west && p.lng <= b.east;
  const out: ChargerPoint[] = [];
  for (const code of prefsInBox(b)) for (const p of pointsOf(code)) if (inBox(p)) out.push(p);
  return out;
}

export type ChargerDetail = Charger & { detail: ChargerDetailRow | null; pref: string | null };

const detailsCache = new Map<string, ChargerDetail[]>();
function toCharger(r: ChargerDetailRow, f: ChargerDetailsFile): ChargerDetail {
  return {
    id: r.id,
    name: r.name,
    lat: r.lat,
    lng: r.lng,
    type: r.quick ? 'quick' : 'normal',
    kw: r.kw ?? null,
    network: r.network ?? null,
    hours: r.hours ?? null,
    category: r.category ?? null,
    source: r.source,
    sourceUrl: r.sourceUrl ?? f.sourceUrl,
    checkedAt: r.checkedOn ?? '',
    detail: r,
    pref: f.pref,
  };
}
function detailsOf(code: string): ChargerDetail[] {
  let v = detailsCache.get(code);
  if (!v) {
    const f = CHARGER_FILES[code]?.details();
    v = f ? f.rows.map((r) => toCharger(r, f)) : [];
    detailsCache.set(code, v);
  }
  return v;
}

/** 箱の中の充電スポット（詳細つき）。計算に使う */
export function chargersInBox(b: Box): ChargerDetail[] {
  const inBox = (p: { lat: number; lng: number }) => p.lat >= b.south && p.lat <= b.north && p.lng >= b.west && p.lng <= b.east;
  const out: ChargerDetail[] = [];
  for (const code of prefsInBox(b)) for (const c of detailsOf(code)) if (inBox(c)) out.push(c);
  return out;
}

/** id から詳細を探す（id の「emp-13-…」「osm-…」から県を絞る） */
export function chargerById(id: string, near?: { lat: number; lng: number }): ChargerDetail | null {
  const m = /^emp-(\d\d)-/.exec(id);
  const codes = m
    ? [m[1]]
    : near
      ? prefsInBox({ south: near.lat, north: near.lat, west: near.lng, east: near.lng })
      : CHARGER_INDEX.prefectures.map((p) => p.code);
  for (const code of codes) {
    const c = detailsOf(code).find((x) => x.id === id);
    if (c) return c;
  }
  return null;
}

/** 点のまわり（m）の箱 */
export function boxAround(points: { lat: number; lng: number }[], marginM: number): Box | null {
  if (!points.length) return null;
  let south = 90, north = -90, west = 180, east = -180;
  for (const p of points) {
    south = Math.min(south, p.lat);
    north = Math.max(north, p.lat);
    west = Math.min(west, p.lng);
    east = Math.max(east, p.lng);
  }
  const dLat = marginM / 111_000;
  const dLng = marginM / (111_000 * Math.cos((((south + north) / 2) * Math.PI) / 180));
  return { south: south - dLat, north: north + dLat, west: west - dLng, east: east + dLng };
}

/** 載っている件数。Honda Charge は公式サイトのデータの転載に許可が要るため載せていない */
export const CHARGER_TOTAL = CHARGER_INDEX.prefectures.reduce((s, p) => s + p.count, 0);

/** 近い充電スポットを探すときの一番遠い距離（km）。これより遠いものは「近く」に出さない */
export const NEAREST_MAX_KM = 30;

/**
 * 場所から近い順に n か所（距離つき）。近くから少しずつ広げて探す（全国を一度に読まない）。
 * NEAREST_MAX_KM より遠いものと、データのない地域は空の一覧になる。
 */
export function nearestChargers(p: { lat: number; lng: number }, n = 5): { charger: ChargerDetail; distanceM: number }[] {
  for (const km of [2, 5, 10, NEAREST_MAX_KM]) {
    const box = boxAround([p], km * 1000)!;
    const found = chargersInBox(box)
      .map((c) => ({ charger: c, distanceM: distanceM(p, c) }))
      .filter((x) => x.distanceM <= km * 1000)
      .sort((a, b) => a.distanceM - b.distanceM);
    // 見つかった数が足りなければ、もっと広く探す（箱の角は円の外なので、半径の中だけで数える）
    if (found.length >= n || km === NEAREST_MAX_KM) return found.slice(0, n);
  }
  return [];
}

/* ---------- お店・施設ごとの絞り込み（充電マップ） ---------- */

/**
 * 施設のお店・施設（チェーンやディーラー、道の駅など）。データにその欄はないので、施設名から決める（例：「ホンダカーズ」→ Honda、「Dr.Drive」「EneJet」→ ENEOS）。
 * 名前から分からないものは「その他」。並びは充電マップの選択肢の順
 */
export const CHARGER_BRANDS = [
  { id: 'honda', label: 'Honda', re: /Honda|ホンダ|ＨＯＮＤＡ/i },
  { id: 'eneos', label: 'ENEOS', re: /ENEOS|ＥＮＥＯＳ|エネオス|Dr\.?\s?Drive|EneJet|エネジェット/i },
  { id: 'toyota', label: 'トヨタ', re: /トヨタ|トヨペット|TOYOTA|レクサス|LEXUS|ネッツ|カローラ/i },
  { id: 'nissan', label: '日産', re: /日産|NISSAN/i },
  { id: 'mitsubishi', label: '三菱', re: /三菱/ },
  { id: 'aeon', label: 'イオン', re: /イオン|AEON/i },
  { id: 'seven', label: 'セブン‐イレブン', re: /セブン/ },
  { id: 'famima', label: 'ファミリーマート', re: /ファミリーマート/ },
  { id: 'cosmo', label: 'コスモ石油', re: /コスモ/ },
  { id: 'michinoeki', label: '道の駅', re: /道の駅/ },
] as const;

export type ChargerBrand = (typeof CHARGER_BRANDS)[number]['id'] | 'other';

export function chargerBrand(c: { name: string; network?: string | null }): ChargerBrand {
  if (c.network === 'Honda Charge') return 'honda';
  return CHARGER_BRANDS.find((b) => b.re.test(c.name))?.id ?? 'other';
}
