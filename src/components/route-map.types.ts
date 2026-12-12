import type { LatLng } from '@/analysis/geo';

export type MapPath = { points: LatLng[]; kind: 'car' | 'transit' };
export type MapMarker = LatLng & {
  id: string;
  /** home：家／quick：急速／normal：普通／honda：Honda Charge／stop：止まった場所／here：今いる場所 */
  kind: 'home' | 'quick' | 'normal' | 'honda' | 'stop' | 'here';
  title: string;
  detail?: string;
};

/** 今見えている範囲と縮尺（Leaflet のズーム） */
export type MapView = { south: number; west: number; north: number; east: number; zoom: number };

export type RouteMapProps = {
  paths?: MapPath[];
  markers?: MapMarker[];
  height?: number;
  /** この値が変わったら、表示の範囲を合わせ直す */
  fitKey?: string;
  /** 地図の内容の説明（読み上げ用） */
  label: string;
  /** 地図を押して場所を選ぶ（家の場所など）。選んだ場所に家の印を出す */
  pick?: { initial: LatLng | null; onPick: (p: LatLng) => void };
  /** 見えている範囲が変わったとき（動かす・拡大するたび）。縮尺に合わせて出す印を変えるのに使う */
  onViewChange?: (v: MapView) => void;
  /** 見えている範囲に合わせて入れ替える印（充電スポット）。表示の範囲は合わせ直さない */
  layerMarkers?: MapMarker[];
  /** layerMarkers の印を押したとき */
  onSelectMarker?: (id: string) => void;
  /** 地図をこの場所に合わせ、「今いる場所」の印を出す。key が変わるたびに合わせ直す */
  focus?: (LatLng & { key: number }) | null;
  /** 地図の上に出す吹き出し（施設名と Googleマップのリンク）。見えていなければ、そこへ動かす */
  popup?: (LatLng & { id: string; title: string; url: string; linkLabel: string }) | null;
};
