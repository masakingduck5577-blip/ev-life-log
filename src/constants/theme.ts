/**
 * 色・文字・余白の決まり。
 * 配色は Web 版シミュレーター（ev-life-simulator の style.css）と同じ「配色C」。
 * 明るい表示だけ（ダークモードなし）。赤は使わない（Honda Charge の印だけ例外）。
 */

import '@/global.css';

import { Platform } from 'react-native';

const BASE = {
  bg: '#F2F5F9', // 背景
  panel: '#FFFFFF', // パネル
  panel2: '#F2F5FA',
  ink: '#0F1726', // 文字
  sub: '#5B6370', // 補足の文字
  line: '#DFE3E8', // 線
  navy: '#0A2540', // 紺
  navy2: '#123A66',
  // アクセント。シミュレーター（ev-life-simulator）のボタンと同じ紺（2026/12/3 青から変更）
  ev: '#0A2540',
  evTint: '#E8F0FC',
  evLight: '#B6C2D3',
  onEv: '#FFFFFF',
  gas: '#69707C', // ガソリン車
  gasTint: '#EEF0F3',
  warn: '#8A5A00', // 注意
  warnTint: '#FFF5DD',
  ok: '#13804B',
  okTint: '#E5F5EC',
  hondaCharge: '#CC0000', // Honda Charge の「H」の印だけ
  safeLine: '#D93A3A', // 相談メモのグラフの「安心ライン20%」の点線だけ
  stopped: '#B3261E', // 記録を止めているときの「記録停止中」だけ（白い背景とのコントラスト 6:1 以上）
  empty: '#B3261E', // 電池が0%になった日の印と「足りません」だけ
  emptyTint: '#FCEBEA',
};

/**
 * テストデータを表示しているときの色（紺の代わりに赤ピンク。mediumvioletred #C71585 をもとにした）。
 * テストデータだと一目で分かるようにする。白い背景とのコントラストは 4.5:1 以上。
 */
const TEST: Partial<typeof BASE> = {
  navy: '#8A0F5C',
  navy2: '#A3126D',
  ev: '#C71585',
  evTint: '#FCE8F3',
  evLight: '#E9B3D2',
};

/**
 * 今、テストデータの色（赤ピンク）にするか。
 * 「お試しで見る」から記録の画面に進んだあとだけ true（はじめの画面・本当の記録は紺）。
 * src/app/_layout.tsx が記録の状態から決める。画面は描くときにこの値で色を選ぶ。
 */
let testPalette = false;

export function setTestPalette(on: boolean) {
  testPalette = on;
}

export function isTestPalette() {
  return testPalette;
}

/** 色。アクセントの色（紺・赤ピンク）は、読むたびに今の表示に合わせて選ぶ */
export const Colors = { ...BASE } as typeof BASE;
for (const key of Object.keys(TEST) as (keyof typeof BASE)[]) {
  Object.defineProperty(Colors, key, {
    enumerable: true,
    get: () => (testPalette ? (TEST[key] ?? BASE[key]) : BASE[key]),
  });
}

/**
 * 色によって変わるもの（StyleSheet・地図の印など）を、紺と赤ピンクの2通り作っておき、今の表示に合うほうを返す。
 * StyleSheet は作ったときの色で固まるので、アクセントの色を使うものはこれで包む。
 */
export function themed<T extends object>(make: () => T): T {
  const cache: { base?: T; test?: T } = {};
  const current = (): T => {
    const k = testPalette ? 'test' : 'base';
    return (cache[k] ??= make());
  };
  return new Proxy({} as T, {
    get: (_, prop) => Reflect.get(current(), prop),
    has: (_, prop) => Reflect.has(current(), prop),
  });
}

export type ColorName = keyof typeof Colors;

export const Fonts = Platform.select({
  web: { sans: 'var(--font-sans)', heading: 'var(--font-heading)' },
  default: { sans: undefined, heading: undefined },
});

/** 文字の大きさ。本文16px以上、注記も14px以上（DADS）。 */
export const FontSize = {
  note: 14,
  body: 16,
  lead: 18,
  heading: 22,
  title: 26,
} as const;

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const Radius = {
  sm: 10,
  md: 14,
} as const;

/** 押せる部分の最小の大きさ（DADS） */
export const MinTouch = 44;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 560;

// 本人限定のWeb確認版のみ、右下のサイトツールバーを避ける。
export const PreviewToolbarInset = Platform.OS === 'web' && process.env.EXPO_PUBLIC_TRIAL_PREVIEW === '1' ? 56 : 0;
