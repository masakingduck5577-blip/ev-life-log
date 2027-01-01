/**
 * Web 版シミュレーターから取り込んだデータ（scripts/import-simulator-data.mjs で作る）。
 * 計算の式と値はシミュレーターに合わせる。
 */
import raw from './simulator-data.json';

export type EvSpec = {
  name: string;
  category: string;
  kei: boolean;
  rival: string;
  photo: string;
  rangeKm: number;
  whPerKm: number;
  batteryKwh: number;
  acKw: number;
  quickKw: number;
  price: number;
  /** カタログ値（価格・補助金を含む）を公式で確かめたか（false は仮置き） */
  verified: boolean;
  /** 電費（whPerKm：WLTC の交流電力量消費率）と一充電走行距離（rangeKm）を Honda 公式で確かめた日 */
  effChecked: string | null;
  subsidy: number;
  subsidy2027: number;
};

export type GasSpec = {
  name: string;
  category: string;
  type: 'gas' | 'hv';
  photo: string;
  kmPerL: number;
  price: number;
};

export type Charger = {
  id: string;
  name: string;
  lat: number;
  lng: number;
  type: 'quick' | 'normal';
  kw: number | null;
  network: string | null;
  hours: string | null;
  category: string | null;
  source: string;
  sourceUrl: string | null;
  checkedAt: string;
};

export type LocalSubsidy = {
  id: string;
  name: string;
  amount: number;
  amountKei: number | null;
  /** open：受付中 / soon：残りわずか / closed：終了 / none：なし / check：確認中 */
  status: 'open' | 'soon' | 'closed' | 'none' | 'check';
  until: string;
  note: string;
  url: string | null;
  checkedAt: string;
};

export type NationalSubsidy = {
  name: string;
  amountAsOf: string;
  cutDate: string;
  endText: string;
  closed?: boolean;
  checkedAt: string | null;
  url: string;
  sources: { page?: string; notice?: string; table?: string };
};

export type ElecPlanKey = 'night' | 'standard' | 'high';
export type ModelSource = { kind: 'maker' | 'tariff' | 'estimate' | 'reference'; label: string; url: string };

/** 計算のモデル（シミュレーターの model.js から取り込む） */
export type ModelData = {
  version: string;
  A: number;
  /** 月別の車載電費（km/kWh、1〜12月）。比だけを使う */
  E: number[];
  gasRealFactor: number;
  rep: { spring: number; summer: number; winter: number };
  elec: {
    refMonth: string;
    refLabel: string;
    area: string;
    fuelAdj: number;
    renew: number;
    defaultPlan: ElecPlanKey;
    plans: Record<ElecPlanKey, { price: number; label: string; note: string }>;
    legacy: { normal: number; night: number };
  };
  sources: ModelSource[];
};

type Data = {
  source: { repo: string; commit: string | null };
  evs: Record<string, EvSpec>;
  gases: Record<string, GasSpec>;
  params: {
    gasPrice: number;
    homeKwhPrice: number;
    publicKwhPrice: number;
    chargerInstall: number;
    gasRealFactor: number;
    usablePercent: number;
    homeSharePercent: number;
  };
  model: ModelData;
  subsidy: { national: NationalSubsidy; local: LocalSubsidy[] };
  chargers: Charger[];
};

export const SIM = raw as unknown as Data;
export const EVS = SIM.evs;
export const GASES = SIM.gases;
export const PARAMS = SIM.params;
export const MODEL = SIM.model;
export const CHARGERS = SIM.chargers;
export const DEFAULT_EV = 'n-one-e';

// 比較車は燃費のみの参考。購入費用や税区分には使わない。
export const HV_REFERENCES = {
  fit: { name: 'フィット e:HEV CROSSTAR（FF）', kmPerL: GASES.fit.kmPerL, url: 'https://www.honda.co.jp/Fit/common/pdf/fit_spec_list.pdf' },
  zrv: { name: 'ZR-V e:HEV Z（FF）', kmPerL: GASES.zrv.kmPerL, url: 'https://www.honda.co.jp/ZR-V/common/pdf/zrv_spec_list.pdf' },
  freed: { name: 'フリード e:HEV CROSSTAR（5人乗り・FF）', kmPerL: 25.3, url: 'https://www.honda.co.jp/FREED/common/pdf/freed_spec_list.pdf' },
};
const HV_BY_EV: Record<string, keyof typeof HV_REFERENCES> = {
  'n-one-e': 'fit', 'super-one': 'fit', insight: 'zrv', 'n-van-e': 'freed',
};
export function fuelReference(evKey: string, gasType: 'gas' | 'hv' = 'gas'): { name: string; kmPerL: number } {
  if (gasType === 'hv') return HV_REFERENCES[HV_BY_EV[evKey] ?? 'fit'];
  return GASES[(EVS[evKey] ?? EVS[DEFAULT_EV]).rival] ?? GASES['n-one'];
}

export const isHondaCharge = (c: Charger) => c.network === 'Honda Charge';
