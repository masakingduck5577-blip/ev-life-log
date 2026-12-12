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
export function gasKmPerL(input: number | null, kind: GasFeKind, catalogFe: number): { kmPerL: number; source: GasFeSource } {
  if (input != null && Number.isFinite(input) && input > 0) {
    return kind === 'real' ? { kmPerL: input, source: 'real' } : { kmPerL: input * GAS_REAL, source: 'catalog' };
  }
  return { kmPerL: catalogFe * GAS_REAL, source: 'default' };
}
