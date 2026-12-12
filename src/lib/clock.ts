/**
 * 時計。画面の「あと○日」などは、すべてこの時計から計算する。
 * - 本当の時計（スマホで実際に記録するとき）
 * - 早送りできる時計（Web とテストデータのとき）
 */

export type Clock = {
  /** 今の時刻（ミリ秒） */
  now(): number;
  /** 時刻が進んだら呼ばれる。戻り値を呼ぶと止める。 */
  subscribe(listener: () => void): () => void;
};

/** 再生の速さ。'instant' は「一気に」（終わりまで飛ぶ） */
export type PlaybackSpeed = 1 | 60 | 'instant';

export type SimClock = Clock & {
  readonly kind: 'sim';
  /** 速さ（倍）。0 は止まっている */
  getRate(): number;
  setRate(rate: number): void;
  /** その時刻へ飛ぶ */
  jumpTo(ms: number): void;
  /** 時計を止める（後片付け） */
  dispose(): void;
};

/** 早送りの時計が進む間隔（テストデータの再生を滑らかに見せるため細かく） */
const TICK_MS = 250;
/**
 * 本当の時計が画面に知らせる間隔。位置の記録には使わない（点の時刻はスマホの位置情報が付ける）。
 * 画面の「今」（電池のグラフの今の印・運転中の表示・今日の行）と、分析をし直すきっかけに使うので1分ごと。
 */
export const REAL_TICK_MS = 60_000;

function createTicker(listeners: Set<() => void>, tickMs = TICK_MS) {
  let timer: ReturnType<typeof setInterval> | null = null;
  let paused = false;
  return {
    ensure() {
      if (timer == null && !paused && listeners.size > 0) {
        timer = setInterval(() => listeners.forEach((l) => l()), tickMs);
      }
    },
    /** アプリが裏にある間は止める。前に戻ったらすぐ知らせて、また動かす */
    setPaused(next: boolean) {
      if (paused === next) return;
      paused = next;
      if (paused) {
        if (timer != null) clearInterval(timer);
        timer = null;
      } else {
        listeners.forEach((l) => l());
        this.ensure();
      }
    },
    stopIfIdle() {
      if (timer != null && listeners.size === 0) {
        clearInterval(timer);
        timer = null;
      }
    },
    dispose() {
      if (timer != null) clearInterval(timer);
      timer = null;
    },
  };
}

export type RealClock = Clock & {
  /** アプリが前にあるか。裏にある間は画面に知らせない */
  setActive(active: boolean): void;
};

export function createRealClock(): RealClock {
  const listeners = new Set<() => void>();
  const ticker = createTicker(listeners, REAL_TICK_MS);
  return {
    now: () => Date.now(),
    setActive: (active) => ticker.setPaused(!active),
    subscribe(listener) {
      listeners.add(listener);
      ticker.ensure();
      return () => {
        listeners.delete(listener);
        ticker.stopIfIdle();
      };
    },
  };
}

/**
 * 早送りできる時計。
 * 時刻 = 基準の時刻 + （本当の経過時間 × 速さ）。上限（end）より先へは進まない。
 */
export function createSimClock(options: { start: number; end: number; rate: number }): SimClock {
  const listeners = new Set<() => void>();
  const ticker = createTicker(listeners);
  let baseSim = options.start;
  let baseReal = Date.now();
  let rate = options.rate;
  // 止まっている（速さ 0）間は時刻が進まないので、刻まない（テストデータは結果だけを見せるので、いつも止まっている）
  ticker.setPaused(rate === 0);

  const now = () => Math.min(options.end, baseSim + (Date.now() - baseReal) * rate);
  const rebase = () => {
    baseSim = now();
    baseReal = Date.now();
  };
  const notify = () => listeners.forEach((l) => l());

  return {
    kind: 'sim',
    now,
    subscribe(listener) {
      listeners.add(listener);
      ticker.ensure();
      return () => {
        listeners.delete(listener);
        ticker.stopIfIdle();
      };
    },
    getRate: () => rate,
    setRate(next) {
      rebase();
      rate = next;
      notify();
      ticker.setPaused(rate === 0);
    },
    jumpTo(ms) {
      baseSim = Math.max(options.start, Math.min(options.end, ms));
      baseReal = Date.now();
      notify();
    },
    dispose: () => ticker.dispose(),
  };
}

export const DAY_MS = 24 * 60 * 60 * 1000;
