/**
 * 電費・燃費のモデル。値はシミュレーターの model.js から取り込んだもの（src/data/simulator-data.json の model）。
 * 式は model.js と同じ（tests/model.test.ts で、隣にシミュレーターがあれば model.js と結果を比べる）。
 *
 * 萌芽チームが研究を参考に作った実証用の推定モデル。国や Honda が指定した係数・宇都宮での実測・車両の性能保証ではない。
 *   A ＝ 1/1.15、E ＝ 月別の車載電費の比（1〜12月）、H ＝ 12/Σ(1/E)
 *   S[m] ＝ E[m]/H（月別係数）、F[m] ＝ A × S[m]（総合電費係数）
 *   補正後の購入電力量（Wh/km）＝ WLTC の交流電力量消費率 / F[m]
 *   推定航続距離（km）＝ 一充電走行距離 × F[m]（電池の残りの暫定モデル。実測値ではない）
 */
import { MODEL } from '@/data/simulator';

export const MODEL_VERSION = MODEL.version;
export const A = MODEL.A;
export const E = MODEL.E;
export const H = 12 / E.reduce((s, e) => s + 1 / e, 0);
export const S = E.map((e) => e / H);
export const F = S.map((s) => A * s);
export const GAS_REAL = MODEL.gasRealFactor;
export const REP_MONTHS = MODEL.rep;

const mi = (month: number) => Math.min(12, Math.max(1, Math.round(month))) - 1;

/** 総合電費係数 F（month：1〜12） */
export const factor = (month: number) => F[mi(month)];
/** 月別係数 S */
export const monthFactor = (month: number) => S[mi(month)];
/** 補正後の購入電力量（Wh/km） */
export const whPerKmAt = (whCat: number, month: number) => whCat / factor(month);
/** 推定航続距離（km） */
export const rangeAt = (rangeCat: number, month: number) => rangeCat * factor(month);
/** 電池0→100%に入るコンセント側の電力量（kWh）＝ 電費 × 一充電走行距離（季節で変わらない） */
export const acFullKwh = (whCat: number, rangeCat: number) => (whCat * rangeCat) / 1000;

/** 日本時間の月（1〜12） */
export const jstMonth = (ms: number) => new Date(ms + 9 * 3600000).getUTCMonth() + 1;
/** 日本時間の年月（例 202612）。月ごとの内訳に使う */
export const jstYearMonth = (ms: number) => {
  const d = new Date(ms + 9 * 3600000);
  return d.getUTCFullYear() * 100 + d.getUTCMonth() + 1;
};
/** その年月の次の月の 1日 0:00（日本時間）のミリ秒 */
export function nextMonthStart(ms: number): number {
  const d = new Date(ms + 9 * 3600000);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) - 9 * 3600000;
}

export type GasFeKind = 'real' | 'catalog';
export type GasFeSource = 'real' | 'catalog' | 'default';

/**
 * 計算に使う燃費（km/L）。
 * 実燃費はそのまま、カタログ値（入力・比べる車の既定）には 0.85 を1回だけ掛ける。
 * 0・負・数でない値は割り算に使わない（比べる車の既定に戻す）。
 */
export function gasKmPerL(
  input: number | null,
  kind: GasFeKind,
  catalogFe: number,
  gasReal = GAS_REAL,
): { kmPerL: number; source: GasFeSource } {
  if (input != null && Number.isFinite(input) && input > 0) {
    return kind === 'real' ? { kmPerL: input, source: 'real' } : { kmPerL: input * gasReal, source: 'catalog' };
  }
  return { kmPerL: catalogFe * gasReal, source: 'default' };
}

/* ---------- 計算の前提の数値（「計算のしかた」の画面で試しに変えられる） ---------- */

/** 計算の前提の数値。料金（ガソリン・家・外の電気）は EvInput の単価で渡す */
export type CalcParams = {
  /** 燃費の補正（カタログ燃費 × この値） */
  gasReal: number;
  /** 電費の補正 A（1年の平均） */
  evA: number;
  /** 季節の係数 S（1〜12月） */
  season: number[];
  /** 家の充電の速さ（kW、コンセント側） */
  homeKw: number;
  /** 外で充電する電池の残り（%） */
  publicFrom: number;
  /** 外の充電で入れる電池の残り（%） */
  publicTo: number;
};

export const DEFAULT_CALC: CalcParams = { gasReal: GAS_REAL, evA: A, season: S, homeKw: 3, publicFrom: 20, publicTo: 80 };

/** 試しに変えた値（空のものは目安・あなたの入力を使う）。このスマホの中だけに保存する */
export type TrialValues = Partial<{
  gasPrice: number;
  homePrice: number;
  publicPrice: number;
  gasReal: number;
  evA: number;
  /** 1〜12月。null はその月を変えていない */
  season: (number | null)[];
  homeKw: number;
  publicFrom: number;
  publicTo: number;
}>;

/** 試しに変えられる範囲（この外の値は目安に戻す） */
export const TRIAL_RANGE = {
  gasReal: [0, 2],
  evA: [0, 2],
  season: [0, 3],
  homeKw: [0, 50],
  publicFrom: [0, 95],
  publicTo: [5, 100],
} as const;

const inRange = (v: unknown, [lo, hi]: readonly [number, number], loOpen = true): v is number =>
  typeof v === 'number' && Number.isFinite(v) && (loOpen ? v > lo : v >= lo) && v <= hi;

/** 試しに変えた値から計算の前提を作る。おかしな値（範囲の外・外の充電の % が逆）は目安に戻す */
export function resolveCalc(t: TrialValues | null | undefined): CalcParams {
  const d = DEFAULT_CALC;
  if (!t) return d;
  const r = TRIAL_RANGE;
  const publicFrom = inRange(t.publicFrom, r.publicFrom, false) ? t.publicFrom : d.publicFrom;
  const publicTo = inRange(t.publicTo, r.publicTo) ? t.publicTo : d.publicTo;
  const okSoc = publicTo > publicFrom;
  return {
    gasReal: inRange(t.gasReal, r.gasReal) ? t.gasReal : d.gasReal,
    evA: inRange(t.evA, r.evA) ? t.evA : d.evA,
    season: d.season.map((v, i) => {
      const x = t.season?.[i];
      return inRange(x, r.season) ? x : v;
    }),
    homeKw: inRange(t.homeKw, r.homeKw) ? t.homeKw : d.homeKw,
    publicFrom: okSoc ? publicFrom : d.publicFrom,
    publicTo: okSoc ? publicTo : d.publicTo,
  };
}

/** 試しに変えた値があるか */
export function hasTrial(t: TrialValues | null | undefined): boolean {
  if (!t) return false;
  return Object.entries(t).some(([k, v]) => (k === 'season' ? Array.isArray(v) && v.some((x) => x != null) : v != null));
}

/** 前提の数値で計算した総合電費係数 F ＝ A × S[月] */
export const factorWith = (p: CalcParams, month: number) => p.evA * p.season[mi(month)];
