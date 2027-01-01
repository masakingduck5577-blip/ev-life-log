/**
 * Web 版シミュレーター（ev-life-simulator）を開く URL を作る。
 *
 * シミュレーターは `#/<画面>?d=<JSON を base64url にしたもの>` を読んで、
 * 入力の値を復元する（memo.js の restoreFromLink）。使えるキーは memo.js の SHARE_KEYS。
 */

/**
 * シミュレーターと相談メモ（記録の結果）で、1年の金額が少し違う理由（短い説明）。
 * シミュレーター：1年の距離は100km単位・季節は1年の平均・充電は家80%と外20%（外は高い）。
 * 記録の結果：記録した日の距離 × 365日・記録した月の季節・家の充電だけ。
 */
export const SIMULATOR_DIFF_NOTE = '相談メモの1年の金額とは、季節（1年の平均）と外での充電（2割）の条件が違うため、少し違います。';

export const SIMULATOR_BASE_URL = process.env.EXPO_PUBLIC_SIMULATOR_BASE_URL ?? 'https://masakingduck5577-blip.github.io/ev-life-simulator/';

/** 記録の結果からシミュレーターへ渡す値 */
export type SimulatorInput = {
  /** 1年に走る距離（km） */
  annualKm?: number;
  /** EV（シミュレーターの EVS のキー） */
  evKey?: string;
  /** 比べるガソリン車（GASES のキー） */
  gasKey?: string;
  lifeLogTrial?: boolean;
  rivalType?: 'gas' | 'hv';
  gasReal?: number;
  /** 燃費の入力（km/L）と種類。分からなければ渡さない（Web 側で比べる車のカタログ値 × 0.85） */
  gasKmPerL?: number | null;
  gasFeKind?: 'real' | 'catalog';
  /** 自宅で充電できるか */
  homeEnv?: 'have' | 'install' | 'none';
  /** 自宅の電気の区分と単価（custom のときだけ単価を使う） */
  elecPlan?: 'night' | 'standard' | 'high' | 'custom';
  homePrice?: number;
  /** ガソリン（円/L）・外の充電（円/kWh） */
  gasPrice?: number;
  publicPrice?: number;
  /** アプリが使ったモデルの版（違えば Web 側で案内する） */
  modelVersion?: string;
};

/** シミュレーターの画面の名前（app.js の screens） */
export type SimulatorScreen = 'home' | 'gas' | 'cost' | 'memo';

/** シミュレーターの HOME_ENV と同じ（homeCharge・charger を合わせて渡す） */
const HOME_ENV = {
  have: { homeCharge: true, charger: 0 },
  install: { homeCharge: true, charger: 150000 },
  none: { homeCharge: false, charger: 0 },
} as const;

function toBase64Url(text: string): string {
  // 渡す値は英数字だけなので、そのまま btoa でよい
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function buildSimulatorUrl(input: SimulatorInput, screen: SimulatorScreen = 'gas'): string {
  const data: Record<string, unknown> = {};
  if (input.annualKm != null && Number.isFinite(input.annualKm) && input.annualKm > 0) {
    data.kmMode = 'direct';
    data.annualKm = Math.round(input.annualKm / 100) * 100;
  }
  if (input.evKey) data.evKey = input.evKey;
  if (input.gasKey) {
    data.gasKey = input.gasKey;
    data.rivalType = input.rivalType ?? 'gas';
  }
  if (input.gasKmPerL && input.gasKmPerL > 0) {
    data.gFe = String(input.gasKmPerL);
    data.gFeKind = input.gasFeKind ?? 'real';
  }
  if (input.elecPlan) {
    data.elecPlan = input.elecPlan;
    if (input.elecPlan === 'custom' && input.homePrice != null) data.pHome = String(input.homePrice);
  }
  if (input.gasPrice != null && Number.isFinite(input.gasPrice)) data.pGas = input.gasPrice;
  if (input.publicPrice != null && Number.isFinite(input.publicPrice)) data.pPub = input.publicPrice;
  if (input.modelVersion) data.modelVer = input.modelVersion;
  // 記録の「自宅充電を想定」を、実際に「設備あり」として送信しない。
  if (input.lifeLogTrial) {
    data.lifeLogTrial = true;
    if (input.gasReal != null) data.rGas = input.gasReal;
  } else if (input.homeEnv) Object.assign(data, { homeEnv: input.homeEnv, ...HOME_ENV[input.homeEnv] });
  if (Object.keys(data).length === 0) return SIMULATOR_BASE_URL;
  return `${SIMULATOR_BASE_URL}#/${screen}?d=${toBase64Url(JSON.stringify(data))}`;
}
