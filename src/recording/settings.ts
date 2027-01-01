/**
 * 設定（はじめの入力・設定画面）の型と既定値、前の版からの移し替え。画面や端末に関係しない（テストから読める）。
 */
import type { EvInput, HomeEnv } from '@/analysis/ev';
import { hasTrial, resolveCalc, type GasFeKind, type TrialValues } from '@/analysis/model';
import { DEFAULT_EV, MODEL, PARAMS, type ElecPlanKey } from '@/data/simulator';

/** どの車で記録するか（はじめに の画面で選ぶ） */
export type CarType = 'gas' | 'hv' | 'loanerEv' | 'ownEv';
export const CAR_TYPES: { value: CarType; title: string }[] = [
  { value: 'gas', title: 'ガソリン車' },
  { value: 'hv', title: 'ハイブリッド車' },
  { value: 'ownEv', title: 'EV' },
];
export const visibleCar = (v: CarType | null): CarType => v === 'ownEv' || v === 'hv' ? v : 'gas';

/** 新規入力では前回のお試しの車種を引き継がない。停止中の実測も再開時は同じ車を使う。 */
export function initialSetupCar(
  savedCar: CarType | null,
  { isEdit, isTrial, mode, startedAt }: {
    isEdit: boolean;
    isTrial: boolean;
    mode: 'device' | 'test';
    startedAt: number | null;
  },
): CarType {
  const resumeDevice = !isTrial && mode === 'device' && startedAt != null;
  return isEdit || resumeDevice ? visibleCar(savedCar) : 'gas';
}

/** 自宅の電気料金の区分（夜間 27円／標準 36円／使用量が多い 40円／自分で入力） */
export type ElecPlan = ElecPlanKey | 'custom';

/** 料金の区分を変えたときの記録（変える前と後の単価を案内する） */
export type SettingsMigration = {
  at: string;
  /** 変える前のモデル（電費の係数）と単価 */
  fromModel: string;
  fromHomePrice: number;
  toHomePrice: number;
  toModel: string;
};

/** 設定の版。2：料金3択＋自由入力・実燃費（2026-12-12） */
export const SETTINGS_VERSION = 2;

/** 初期設定（はじめての画面・E1） */
export type UserSettings = {
  /** 検討中のEV（EVに乗っている人は、乗っているEV） */
  evKey: string;
  /** 燃費の入力（km/L）。null は「分からない」（比べるガソリン車のカタログ値 × 0.85） */
  gasKmPerL: number | null;
  /** 手入力は実燃費。空欄のときだけ比較車のカタログ燃費を補正する。 */
  gasFeKind: GasFeKind;
  /** ガソリン（円/L）。固定の試算値 */
  gasPrice: number;
  homeEnv: HomeEnv;
  /** 自宅の電気料金の区分 */
  elecPlan: ElecPlan;
  /** 「自分で入力」の単価（円/kWh、調整額・賦課金を含む最終単価）。null は未入力（標準の試算で計算）。0 も使う */
  elecPrice: number | null;
  /** 外で使う充電サービス（2026-12-12 から選ばない。計算にも使わない。前の設定との互換のため残す） */
  publicService: 'hondaCharge' | 'emp' | 'dealerFree' | 'none';
  /** 住んでいる市区町村（栃木県の市町、または「栃木県の外」）。null はまだ選んでいない */
  city: string | null;
  settingsVersion?: number;
  /** 前の版から料金の区分を移したとき（案内に使う） */
  migration?: SettingsMigration | null;
  /** 「計算のしかた」で試しに変えた前提の数値（空のものは目安・あなたの入力）。null は元に戻した */
  trial?: TrialValues | null;
};

export const DEFAULT_SETTINGS: UserSettings = {
  evKey: DEFAULT_EV,
  gasKmPerL: null,
  gasFeKind: 'real',
  gasPrice: PARAMS.gasPrice,
  homeEnv: 'have',
  elecPlan: MODEL.elec.defaultPlan,
  elecPrice: null,
  publicService: 'none',
  city: null,
  settingsVersion: SETTINGS_VERSION,
};

/**
 * 前の版の設定を新しい版に直す（値は失わない）。
 * - 「今の車の燃費」の手入力 → ふだんの実燃費として引き継ぐ（あとで変えられる）
 * - 料金：ふつう（31円）→ 標準の試算（36円）、夜が安い（25円）→ 夜間に充電する（27円）。単価を入れていた人はそのまま
 */
export function migrateSettings(saved: Partial<UserSettings> & { elecPlan?: string; elecPrice?: number | null }, now = new Date()): UserSettings {
  // 旧画面で「カタログ燃費」を選んだ端末にも、入力した数字をそのまま表示・適用する。
  if (saved.settingsVersion === SETTINGS_VERSION) return { ...DEFAULT_SETTINGS, ...saved, gasFeKind: 'real' } as UserSettings;
  const isNew = Object.keys(saved).length === 0;
  if (isNew) return { ...DEFAULT_SETTINGS };
  const legacy = MODEL.elec.legacy;
  const oldPlan = saved.elecPlan ?? 'normal';
  const plan: ElecPlan = oldPlan === 'night' ? 'night' : oldPlan === 'custom' ? 'custom' : 'standard';
  const fromHomePrice =
    oldPlan === 'night' ? legacy.night : oldPlan === 'custom' && saved.elecPrice != null && saved.elecPrice > 0 ? saved.elecPrice : legacy.normal;
  const out: UserSettings = {
    ...DEFAULT_SETTINGS,
    ...(saved as Partial<UserSettings>),
    gasFeKind: 'real',
    elecPlan: plan,
    elecPrice: oldPlan === 'custom' && saved.elecPrice != null && saved.elecPrice > 0 ? saved.elecPrice : null,
    settingsVersion: SETTINGS_VERSION,
  };
  const toHomePrice = plan === 'custom' ? fromHomePrice : MODEL.elec.plans[plan].price;
  out.migration = {
    at: now.toISOString().slice(0, 10),
    fromModel: '旧モデル（実電費 0.9・夏 0.9・冬 0.7、燃費は入力値にも 0.85）',
    fromHomePrice,
    toHomePrice,
    toModel: `月別の電費モデル ${MODEL.version}`,
  };
  return out;
}

/** 設定から、計算に使う単価などを決める（料金だけを変えても、電力量・残り・回数は変わらない） */
export function toEvInput(s: UserSettings, carType?: CarType | null): EvInput {
  const base = basePrices(s);
  const t = s.trial ?? {};
  const price = (v: number | undefined, fallback: number) => (v != null && Number.isFinite(v) && v >= 0 ? v : fallback);
  return {
    evKey: s.evKey,
    gasType: carType === 'hv' ? 'hv' : 'gas',
    // 実証は自宅充電を想定。以前の設備回答は変更せず、購入時の有無は別途確認。
    homeEnv: 'have',
    gasKmPerL: s.gasKmPerL,
    gasFeKind: s.gasFeKind ?? 'real',
    gasPrice: price(t.gasPrice, base.gasPrice),
    homePrice: price(t.homePrice, base.homePrice),
    publicPrice: base.publicPrice,
    calc: resolveCalc(s.trial),
  };
}

/** 試しに変える前の単価（あなたの入力、または目安） */
export function basePrices(s: UserSettings): { gasPrice: number; homePrice: number; publicPrice: number } {
  return {
    gasPrice: Number.isFinite(s.gasPrice) && s.gasPrice >= 0 ? s.gasPrice : PARAMS.gasPrice,
    homePrice: homePriceOf(s),
    // 外の充電は概算の単価（充電サービスの選択はやめた。前に選んだ値は残るが使わない）
    publicPrice: PARAMS.publicKwhPrice,
  };
}

/** 試しに変えた値を使っているか */
export const usingTrial = (s: Pick<UserSettings, 'trial'>) => hasTrial(s.trial);

/** 自宅の電気料金の選択肢の名前（高い順に並べる） */
export const ELEC_PLAN_ORDER = ['high', 'standard', 'night'] as const;
export const ELEC_PLAN_NAME: Record<(typeof ELEC_PLAN_ORDER)[number], string> = {
  high: '高めの料金プラン',
  standard: '標準の料金プラン',
  night: '安めの料金プラン',
};

/** 自宅の電気（円/kWh）。区分の単価、または入れた単価（0円も使う。未入力は標準の試算） */
export function homePriceOf(s: Pick<UserSettings, 'elecPlan' | 'elecPrice'>): number {
  if (s.elecPlan === 'custom') return s.elecPrice != null && Number.isFinite(s.elecPrice) && s.elecPrice >= 0 ? s.elecPrice : PARAMS.homeKwhPrice;
  return MODEL.elec.plans[s.elecPlan]?.price ?? PARAMS.homeKwhPrice;
}
