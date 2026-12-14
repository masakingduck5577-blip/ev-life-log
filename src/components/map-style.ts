import { Colors, themed } from '@/constants/theme';

import type { MapMarker } from './route-map.types';

/** 地図の見た目（ブラウザ版とスマホ版で同じにする） */

/** 地理院タイル（淡色地図）。出典の表示が必要 */
export const TILE_URL = 'https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png';
export const ATTRIBUTION =
  '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">地理院タイル</a>';
export const CENTER: [number, number] = [36.5658, 139.8836]; // 宇都宮市

/** 普通充電の印の色（灰色がかった紺） */
const SLATE = '#3E546C';

/**
 * 印（SVG）。種類は色だけでなく形でも示す（H・電池と稲妻・電池・家）。
 * 地図（Leaflet の HTML）と、地図の下の説明（react-native-svg の SvgXml）で同じものを使う。
 */
const SVG = themed<Record<MapMarker['kind'], string>>(() => ({
  // Honda Charge の印だけ赤
  honda:
    `<circle cx="20" cy="20" r="19.5" fill="#FFFFFF"/><circle cx="20" cy="20" r="16" fill="${Colors.hondaCharge}"/>` +
    '<rect x="13" y="11" width="4.6" height="18" fill="#FFFFFF"/><rect x="22.4" y="11" width="4.6" height="18" fill="#FFFFFF"/>' +
    '<rect x="13" y="17.8" width="14" height="4.4" fill="#FFFFFF"/>',
  quick:
    `<circle cx="20" cy="20" r="19.5" fill="#FFFFFF"/><circle cx="20" cy="20" r="16" fill="${Colors.navy}"/>` +
    '<rect x="10" y="14" width="18" height="12" rx="2.5" fill="none" stroke="#FFFFFF" stroke-width="2.4"/>' +
    '<rect x="28.6" y="17.5" width="2.6" height="5" rx="1" fill="#FFFFFF"/>' +
    '<polygon points="20.6,15.6 15.4,21 18.8,21 17.4,24.6 22.6,19 19.2,19" fill="#FFFFFF"/>',
  normal:
    `<circle cx="20" cy="20" r="19.5" fill="#FFFFFF"/><circle cx="20" cy="20" r="16.5" fill="#FFFFFF" stroke="${SLATE}" stroke-width="4"/>` +
    `<rect x="11" y="15" width="16" height="10" rx="2" fill="none" stroke="${SLATE}" stroke-width="2.2"/>` +
    `<rect x="27.6" y="18" width="2.4" height="4" rx="1" fill="${SLATE}"/>` +
    `<rect x="13.6" y="17.4" width="2.4" height="5.2" fill="${SLATE}"/><rect x="17.4" y="17.4" width="2.4" height="5.2" fill="${SLATE}"/>`,
  home:
    `<rect x="0.5" y="0.5" width="39" height="39" rx="9" fill="#FFFFFF"/><rect x="3.5" y="3.5" width="33" height="33" rx="7" fill="${Colors.ev}"/>` +
    '<text x="20" y="26.6" text-anchor="middle" font-size="18" font-weight="700" font-family="sans-serif" fill="#FFFFFF">家</text>',
  stop: `<circle cx="20" cy="20" r="18" fill="#FFFFFF" stroke="${Colors.navy}" stroke-width="4"/><circle cx="20" cy="20" r="7" fill="${Colors.navy}"/>`,
  // 今いる場所：二重の輪（ほかの印と形で見分ける）
  here:
    `<circle cx="20" cy="20" r="19" fill="${Colors.evTint}" stroke="${Colors.navy}" stroke-width="2"/>` +
    `<circle cx="20" cy="20" r="9" fill="${Colors.navy}" stroke="#FFFFFF" stroke-width="3"/>`,
}));

/** 印の大きさ（px） */
export const PIN: Record<MapMarker['kind'], { size: number }> = {
  honda: { size: 30 },
  quick: { size: 30 },
  normal: { size: 30 },
  home: { size: 32 },
  stop: { size: 18 },
  here: { size: 30 },
};

/** 印の SVG（大きさは size px） */
export const pinSvg = (kind: MapMarker['kind'], size = PIN[kind].size) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 40 40">${SVG[kind]}</svg>`;

export const LINE = themed(() => ({
  car: { color: Colors.ev, weight: 4, dashArray: undefined as string | undefined },
  transit: { color: Colors.gas, weight: 3, dashArray: '6 6' as string | undefined },
}));

/** 地図の印（影をつけて、地図の上で見やすくする） */
export const pinHtml = (kind: MapMarker['kind']) =>
  `<div style="width:${PIN[kind].size}px;height:${PIN[kind].size}px;filter:drop-shadow(0 1px 2px rgba(0,0,0,.35))">${pinSvg(kind)}</div>`;

/**
 * 近くの印をまとめた丸（数字はまとめた数）。押すと拡大して広がる。
 * 色は紺（テストデータでは赤ピンク）。押しやすいように 44px。
 */
export const CLUSTER_SIZE = 44;
export const clusterHtml = (count: number | string) =>
  `<div style="width:${CLUSTER_SIZE}px;height:${CLUSTER_SIZE}px;border-radius:50%;background:${Colors.navy};border:3px solid #FFFFFF;box-sizing:border-box;` +
  `display:flex;align-items:center;justify-content:center;color:#FFFFFF;font:700 16px/1 sans-serif;filter:drop-shadow(0 1px 2px rgba(0,0,0,.35))">${count}</div>`;

/** まとめ方（ブラウザ版とスマホ版で同じ） */
export const CLUSTER_OPTIONS = {
  maxClusterRadius: 48,
  disableClusteringAtZoom: 15,
  showCoverageOnHover: false,
  spiderfyOnMaxZoom: false,
};
