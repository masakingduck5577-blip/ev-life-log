/**
 * 電池を減らさないための、位置の取り方の切り替え（移動中 ⇄ 待機）。スマホの中だけで計算する。
 * 位置の取得（src/location/source.native.ts）から呼ぶ。ここは計算だけ（テストできるように、ネイティブの部品を使わない）。
 *
 * 決まり
 * - 移動中：精度を高く・20mごと（今までと同じ）
 * - 待機：半径150mの中に15分いたら、精度を下げる（約200mごと）。その場所の周り200mにジオフェンスを置く
 * - ジオフェンスから出た、または大まかな位置で200m以上動いたら、すぐに移動中に戻す
 * - 待機から戻ったときは、待機していた場所から最初の点までを直線でつなぐ点（つなぎの点）を足す。運転の距離に入る
 * - 電池が20%を切ったら待機にする（電池が20%以上に戻るまで、動いても待機のまま）
 */
import { distanceM, type LatLng } from '@/analysis/geo';
import type { LocationPoint } from '@/location/source';

/** この半径（m）の中に15分いたら待機にする（運転の区切りと同じ広さ） */
export const STANDBY_RADIUS_M = 150;
export const STANDBY_AFTER_MS = 15 * 60 * 1000;
/** 待機中に、大まかな位置でこれ以上動いたら移動中に戻す（m） */
export const WAKE_DISTANCE_M = 200;
/** 待機の場所の周りに置くジオフェンスの半径（m） */
export const GEOFENCE_RADIUS_M = 200;
/** 待機中の位置の取り方：この距離ごと（m） */
export const STANDBY_DISTANCE_INTERVAL_M = 200;
/** 電池がこれより少なければ待機にする（0〜1） */
export const LOW_BATTERY = 0.2;
/** つなぎの点の速さ（m/s、時速36km）。運転の始まりとしてさかのぼれるよう、時速8km より速くする */
const BRIDGE_SPEED = 10;
/** つなぎの点と最初の点の間の時間の上限（運転の始まりをさかのぼれる5分より短く） */
const BRIDGE_MAX_GAP_MS = 4 * 60 * 1000;

export type PowerMode = 'moving' | 'standby';

type Place = LatLng & { since: number };

export type PowerState = {
  mode: PowerMode;
  /** 移動中：最後の点の場所と、その周り150mの中に続けていた最初の時刻 */
  anchor: Place | null;
  /** 移動中：最後の点の周り150mの中に続けていた点（新しい点が来るたびに作り直す） */
  recent?: Place[];
  /** 待機：待機している場所と、待機にした時刻 */
  standby: Place | null;
  /** 待機から戻ったあと、次の点の前につなぎの点を足す（ジオフェンスから出たときは、まだ点がない） */
  bridgeFrom: Place | null;
  /** 電池が少ない（20%未満） */
  lowBattery: boolean;
};

export const INITIAL_POWER: PowerState = { mode: 'moving', anchor: null, recent: [], standby: null, bridgeFrom: null, lowBattery: false };

/** 残しておく点：30秒に1つまで、120個まで（60分ぶん。15分を見るのに足りる） */
const RECENT_STEP_MS = 30 * 1000;
const MAX_RECENT = 120;

export type PowerAction = 'standby' | 'moving' | null;

export type PowerStep = {
  state: PowerState;
  /** 位置の取り方を変える必要があるか */
  action: PowerAction;
  /** 保存する点（つなぎの点を足したもの） */
  points: LocationPoint[];
};

/** 待機から戻ったときのつなぎの点：待機していた場所に、最初の点の少し前の時刻で置く */
export function bridgePoint(from: Place, first: LocationPoint): LocationPoint | null {
  const d = distanceM(from, first);
  const firstMs = Date.parse(first.t);
  const gap = Math.min(BRIDGE_MAX_GAP_MS, Math.max(1000, (d / BRIDGE_SPEED) * 1000));
  const t = Math.max(from.since + 1000, firstMs - gap);
  if (t >= firstMs) return null;
  return {
    t: new Date(t).toISOString(),
    lat: from.lat,
    lng: from.lng,
    speed: d / ((firstMs - t) / 1000),
    accuracy: 30,
    activity: 'unknown',
  };
}

function toStandby(state: PowerState, at: Place): PowerState {
  return { ...state, mode: 'standby', standby: at, anchor: null, recent: [], bridgeFrom: null };
}

function toMoving(state: PowerState): PowerState {
  return { ...state, mode: 'moving', anchor: null, recent: [], standby: null, bridgeFrom: state.standby };
}

/** 新しい点を受け取ったとき */
export function onPoints(state: PowerState, points: LocationPoint[]): PowerStep {
  let s = state;
  let action: PowerAction = null;
  const out: LocationPoint[] = [];
  for (const p of points) {
    const t = Date.parse(p.t);
    if (s.mode === 'standby' && s.standby) {
      // 大まかな位置で200m以上動いたら、移動中に戻す（電池が少ないときは待機のまま）
      if (!s.lowBattery && distanceM(s.standby, p) >= WAKE_DISTANCE_M) {
        s = toMoving(s);
        action = 'moving';
      } else {
        out.push(p);
        continue;
      }
    }
    if (s.bridgeFrom) {
      const from = s.bridgeFrom;
      s = { ...s, bridgeFrom: null };
      const b = bridgePoint(from, p);
      if (b) out.push(b);
    }
    out.push(p);
    // 移動中：この15分の点が、すべて今の点から150m以内なら待機にする（半径150mに15分いた）
    const recent = s.recent ?? [];
    let k = recent.length;
    while (k > 0 && distanceM(recent[k - 1], p) <= STANDBY_RADIUS_M) k--;
    const kept = recent.slice(k);
    const last = kept[kept.length - 1];
    // 30秒より短い間の点は、最後の1つを入れ替える（ただし、続けていた最初の点は残す）
    const tail = (last && kept.length > 1 && t - last.since < RECENT_STEP_MS ? kept.slice(0, -1) : kept)
      .concat({ lat: p.lat, lng: p.lng, since: t })
      .slice(-MAX_RECENT);
    s = { ...s, recent: tail, anchor: { lat: p.lat, lng: p.lng, since: tail[0].since } };
    if (t - tail[0].since >= STANDBY_AFTER_MS) {
      s = toStandby(s, { lat: p.lat, lng: p.lng, since: t });
      action = 'standby';
    }
  }
  return { state: s, action, points: out };
}

/** 点が来ないまま時間がたったとき（アプリが前に出た・電池の知らせなど）。同じ場所に15分いたら待機にする */
export function onIdle(state: PowerState, now: number): PowerStep {
  if (state.mode === 'moving' && state.anchor && now - state.anchor.since >= STANDBY_AFTER_MS) {
    return { state: toStandby(state, { lat: state.anchor.lat, lng: state.anchor.lng, since: now }), action: 'standby', points: [] };
  }
  return { state, action: null, points: [] };
}

/** ジオフェンスから出たとき：すぐに移動中に戻す（電池が少ないときは待機のまま） */
export function onGeofenceExit(state: PowerState): PowerStep {
  if (state.mode !== 'standby' || state.lowBattery) return { state, action: null, points: [] };
  return { state: toMoving(state), action: 'moving', points: [] };
}

/** 電池の残り（0〜1）を見たとき：20%未満なら待機にする。last：最後に受け取った点（待機の場所にする） */
export function onBattery(state: PowerState, level: number, now: number, last: LatLng | null): PowerStep {
  if (!(level >= 0)) return { state, action: null, points: [] };
  const low = level < LOW_BATTERY;
  if (low === state.lowBattery && !(low && state.mode === 'moving')) return { state, action: null, points: [] };
  let s: PowerState = { ...state, lowBattery: low };
  let action: PowerAction = null;
  if (low && s.mode === 'moving') {
    const at = s.anchor ?? last;
    if (at) {
      s = toStandby(s, { lat: at.lat, lng: at.lng, since: now });
      action = 'standby';
    }
  }
  return { state: s, action, points: [] };
}
