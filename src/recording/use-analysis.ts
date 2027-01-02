import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import {
  analyzeBase,
  ownChargeCost,
  withEv,
  type Analysis,
  type Answers,
  type BaseAnalysis,
  type OwnChargeCost,
} from '@/analysis/analyze';
import type { EvInput } from '@/analysis/ev';
import type { LocationPoint } from '@/location/source';

import { getRecordingEngine, type RecordingMode } from './engine';
import { getProgress, useNow, useRecording } from './recording-context';
import { toEvInput, type CarType, type UserSettings } from './settings';

export { homePriceOf, toEvInput } from './settings';

export type AnalysisResult = {
  analysis: Analysis;
  evInput: EvInput;
  own: OwnChargeCost;
};

/**
 * 新しい位置の点が届いたときに、計算し直す間隔の下限。
 * 記録全体を最初から計算し直すので、点が届くたび（運転中は約1秒ごと）だと画面が重くなる。
 * テストデータは早送りを見せるので短くする。設定・答え・日数が変わったときは、すぐ計算し直す。
 */
const POINTS_INTERVAL_MS: Record<RecordingMode, number> = { device: 60_000, test: 1_000 };

// いくつもの画面で使うので、同じ条件なら計算をくり返さない。
// 重い部分（運転・止まった場所）と、設定で変わる軽い部分（EVの計算）を分けて覚える
let cache: { key: unknown[]; points: unknown[]; at: number; base: BaseAnalysis | null } | null = null;
let evCache: { base: BaseAnalysis | null; settings: UserSettings; carType: CarType | null; value: AnalysisResult | null } | null = null;
const same = (a: unknown[], b: unknown[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/* 間隔のせいで後回しにした計算を、時間がたってから画面に知らせてやり直させる */
let wakeTimer: ReturnType<typeof setTimeout> | null = null;
let wakeCount = 0;
const wakeListeners = new Set<() => void>();
const subscribeWake = (l: () => void) => {
  wakeListeners.add(l);
  return () => wakeListeners.delete(l);
};
const getWake = () => wakeCount;
function wakeLater(ms: number) {
  if (wakeTimer != null) return;
  wakeTimer = setTimeout(() => {
    wakeTimer = null;
    wakeCount += 1;
    wakeListeners.forEach((l) => l());
  }, ms);
}
// アプリが前に戻ったら、後回しの計算をすぐやり直す
AppState.addEventListener('change', (s) => {
  if (s === 'active' && cache) wakeLater(0);
});

/** 記録の分析（運転・止まった場所・EVの計算）。記録を始めていなければ null */
export function useAnalysis(): AnalysisResult | null {
  const s = useRecording();
  const now = useNow(s.clock);
  useSyncExternalStore(subscribeWake, getWake, getWake);
  // 記録した日数が変わったときだけ計算し直す（毎秒はしない）
  const { calendarDays, dayStarts } = getProgress(s, now);
  return computeAnalysis(s.mode, s.pointCount, s.settings, s.carType, s.answers, s.startedAt, s.lastPoint, s.ready, calendarDays, dayStarts.join(','));
}

function computeAnalysis(
  mode: RecordingMode,
  pointCount: number,
  settings: UserSettings,
  carType: CarType | null,
  answers: Answers,
  startedAt: number | null,
  lastPoint: LocationPoint | null,
  ready: boolean,
  days: number,
  /** 数えた日の 0:00 をつないだ文字列（変わったときだけ計算し直すため） */
  counted: string,
): AnalysisResult | null {
  const base = computeBase(mode, pointCount, answers, startedAt, lastPoint, ready, days, counted);
  // 車種・料金などの設定を変えたときは、EVの計算だけをやり直す（運転の判定はやり直さない）
  if (evCache && evCache.base === base && evCache.settings === settings && evCache.carType === carType) return evCache.value;
  let value: AnalysisResult | null = null;
  if (base) {
    const evInput = toEvInput(settings, carType);
    const analysis: Analysis = withEv(base, evInput);
    value = { analysis, evInput, own: ownChargeCost(analysis, evInput) };
  }
  evCache = { base, settings, carType, value };
  return value;
}

function computeBase(
  mode: RecordingMode,
  pointCount: number,
  answers: Answers,
  startedAt: number | null,
  lastPoint: LocationPoint | null,
  ready: boolean,
  days: number,
  counted: string,
): BaseAnalysis | null {
  const key = [mode, answers, startedAt, ready, days, counted];
  const points = [pointCount, lastPoint];
  if (cache && same(cache.key, key)) {
    if (same(cache.points, points)) return cache.base;
    // 点だけが増えたとき：アプリが裏にある間はしない。前にあっても、前の計算から間隔があくまで待つ
    if (AppState.currentState !== 'active' && AppState.currentState !== 'unknown') return cache.base;
    const wait = POINTS_INTERVAL_MS[mode] - (Date.now() - cache.at);
    if (wait > 0) {
      wakeLater(wait);
      return cache.base;
    }
  }

  let base: BaseAnalysis | null = null;
  if (ready && startedAt != null) {
    const pts = getRecordingEngine().getPoints();
    const until = lastPoint ? Date.parse(lastPoint.t) : startedAt;
    const countedDays = counted ? counted.split(',').map(Number) : [];
    base = analyzeBase(pts, { startedAt, days, until, answers, countedDays });
  }
  cache = { key, points, at: Date.now(), base };
  return base;
}
