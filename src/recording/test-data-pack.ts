/**
 * テストデータ（assets/test）の詰めた形。中身は位置の点の列と同じで、書き方だけ小さくしたもの。
 * 項目ごとに並べ、時刻・緯度・経度は1つ前との差にする（数字が短くなる）。
 * 作るのは scripts/make-test-data.mjs。点の列のまま（配列）のファイルも、そのまま読める。
 */
import type { LocationPoint } from '@/location/source';

export type PackedPoints = {
  v: 1;
  /** 時刻の差（秒）。最初は 1970年からの秒 */
  t: number[];
  /** 緯度・経度 ×1,000,000 の差。最初はそのままの値 */
  lat: number[];
  lng: number[];
  /** 速さ（m/s）×10 */
  speed: number[];
  accuracy: number[];
  /** 移動の種類の頭文字を1点1文字で（a・w・s・u） */
  activity: string;
};

const ACTIVITY: Record<string, LocationPoint['activity']> = { a: 'automotive', w: 'walking', s: 'stationary', u: 'unknown' };
const JST = 9 * 60 * 60 * 1000;

/** 日本時間の ISO 8601（例：2026-11-16T06:00:00+09:00） */
const iso = (sec: number) => new Date(sec * 1000 + JST).toISOString().replace(/\.\d{3}Z$/, '+09:00');

export function unpackPoints(data: PackedPoints | LocationPoint[]): LocationPoint[] {
  if (Array.isArray(data)) return data;
  const out: LocationPoint[] = new Array(data.t.length);
  let t = 0;
  let lat = 0;
  let lng = 0;
  for (let i = 0; i < data.t.length; i++) {
    t += data.t[i];
    lat += data.lat[i];
    lng += data.lng[i];
    out[i] = {
      t: iso(t),
      lat: lat / 1e6,
      lng: lng / 1e6,
      speed: data.speed[i] / 10,
      accuracy: data.accuracy[i],
      activity: ACTIVITY[data.activity[i]] ?? 'unknown',
    };
  }
  return out;
}
