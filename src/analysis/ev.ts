/**
 * 「記録した日々がEVだったら」の計算。記録した日数は何日でもよい。式と値は Web 版シミュレーター（model.js）と同じ。
 *
 * - 電費：走った月ごとに、補正後の購入電力量（Wh/km）＝ WLTC の交流電力量消費率 ÷ F[月]（src/analysis/model.ts）
 *   月は運転を始めた日本時間の月。月をまたぐ1回の運転は、時間の割合で距離を分けて、それぞれの月で計算する
 *   （位置の点の時刻は運転の結果に残らないため。月が替わっても電池の残りや充電の記録は続ける）
 * - 電気代：コンセント側の購入電力量 × 単価。交流電力量消費率は充電のロスを含むので、ロスは足さない
 * - 電池の残り（暫定モデル。実測値ではない）：推定航続距離 ＝ 一充電走行距離 × F[月]、
 *   走って減る残り（ポイント）＝ 距離 ÷ 推定航続距離 × 100。始めは100%、安心ラインは20%
 * - 家での充電（実証用の仮定）：家に1時間以上止めたら、止めた時間 × 3kW（コンセント側）で100%まで。
 *   コンセント側の kWh → 電池の% は、0→100%に入る量（電費 × 一充電走行距離）で割って出す
 * - 外での充電は計算に入れない。家の充電だけで足りないときは0%で止め、0%になったあとに走った距離と、
 *   足りなかった電気（kWh、コンセント側）を日ごとに数える（その日の距離・運転の回数は今まで通り数える）
 * - 判定：一度も20%を下回らなければ「足りる」、20%を下回ったが0%にならなければ「ぎりぎり」、0%になった日があれば「足りない」。
 *   家で充電できない人は判定を出さない（家で充電できる環境があると、EVの結果を見られる）
 * - 燃料代：EVで走れた距離（0%になる前）だけで、ガソリン代と電気代（家の単価）を比べる
 * - ガソリン：ふだんの実燃費はそのまま、カタログ値（入力・比べる車の既定）は × 0.85 を1回だけ
 */

import { DAY_MS } from '@/lib/clock';
import { jstMidnight } from '@/lib/format';
import { EVS, fuelReference, PARAMS, type EvSpec } from '@/data/simulator';

import {
  acFullKwh,
  DEFAULT_CALC,
  factorWith,
  gasKmPerL as applyGasFe,
  jstMonth,
  jstYearMonth,
  nextMonthStart,
  type CalcParams,
  type GasFeKind,
  type GasFeSource,
} from './model';
import type { Stop, Trip } from './trips';

/** 家の充電の速さ（kW、コンセント側）。200Vの普通充電の目安（実証用の仮定。「計算のしかた」で試しに変えられる） */
export const HOME_CHARGE_KW = DEFAULT_CALC.homeKw;
export const FULL_SOC = 100;
/** 安心ライン（%）。判定の「ぎりぎり」とグラフの点線 */
export const SAFE_SOC = 20;
export const HOME_MIN_PARK_MIN = 60;
/** ガソリンスタンドに行く回数の計算に使うタンクの大きさ（L、目安） */
export const TANK_L = 30;

export type HomeEnv = 'have' | 'install' | 'none';

export type EvInput = {
  gasType?: 'gas' | 'hv';
  evKey: string;
  homeEnv: HomeEnv;
  /** 燃費の入力（km/L）。null は「分からない」（比べるガソリン車のカタログ値 × 0.85） */
  gasKmPerL: number | null;
  /** 入れた燃費の種類：ふだんの実燃費／カタログ値 */
  gasFeKind: GasFeKind;
  /** ガソリン（円/L） */
  gasPrice: number;
  /** 家の電気の単価（円/kWh） */
  homePrice: number;
  /** 外の充電の単価（円/kWh）。計算には使わない（シミュレーターへ渡すだけ） */
  publicPrice?: number;
  /** 比べるとき：全部の運転をこの月（1〜12）の係数で計算し直す。省くと走った月 */
  forceMonth?: number;
  /** 計算の前提の数値（燃費・電費の補正、季節の係数、家の充電の速さ）。省くと目安 */
  calc?: CalcParams;
};

export type DayBattery = {
  dayStart: number;
  startSoc: number;
  minSoc: number;
  endSoc: number;
  km: number;
  /** 走った分の購入電力量（kWh、コンセント側） */
  usedKwh: number;
  /** 家で充電した量（kWh、コンセント側） */
  homeChargedKwh: number;
  /** 家に止めていた時間で、充電できた量（満タンかどうかに関係なく、kWh） */
  homeChargeableKwh: number;
  homeParkMin: number;
  /** 0%になったあとに走った距離（km）。EVでは走れなかった分 */
  shortKm: number;
  /** 足りなかった電気（kWh、コンセント側） */
  shortKwh: number;
};

/** バッテリー残量の移り変わり（グラフ用）。時刻の順 */
export type SocPoint = { t: number; soc: number };

/** 月ごとの内訳（日本時間の年月） */
export type MonthUse = { ym: number; month: number; km: number; kwh: number; factor: number };

export type SimResult = {
  days: DayBattery[];
  trace: SocPoint[];
  minSoc: number;
  /** EVで走れた分の購入電力量（kWh、コンセント側。0%になったあとの分は入れない） */
  usedKwh: number;
  /** 走って減った電池（ポイントの合計） */
  usedSoc: number;
  /** 家で充電した量（kWh、コンセント側） */
  homeChargedKwh: number;
  homeCharges: number;
  /** 0%になったあとに走った距離・足りなかった電気の合計 */
  shortKm: number;
  shortKwh: number;
  /** 0%になった日の数 */
  shortDays: number;
  /** 20%を下回った日の数（0%になった日も入れる） */
  lowDays: number;
  /** 0%になった時刻。グラフに印を出す */
  empties: SocPoint[];
  months: MonthUse[];
};

export type EvResult = {
  ev: EvSpec;
  evKey: string;
  gasType: 'gas' | 'hv';
  gasName: string;
  /** 計算に使った燃費（km/L） */
  gasKmPerL: number;
  gasFeSource: GasFeSource;
  /** 比べる車のカタログ燃費（km/L） */
  gasCatalogKmPerL: number;
  /** 記録した日数 */
  days: number;
  /** 記録した日数で走った距離 */
  totalKm: number;
  /** EVで走れた距離（0%になる前）。燃料代はこの距離で比べる */
  evKm: number;
  /** 1日の平均 × 365 */
  yearKm: number;
  /** 計算に使った月（forceMonth のときだけ） */
  forceMonth: number | null;
  normal: SimResult;
  /** 記録した日数の費用（円、丸める前） */
  /** 記録した日数の費用（円、丸める前）。EVで走れた距離だけで比べる */
  cost: {
    gas: number;
    ev: number;
    gasLiters: number;
    /** EVで走れた分の購入電力量（kWh、家の充電） */
    homeKwh: number;
  };
  /** 判定：足りる／ぎりぎり／足りない／家で充電できない（結果を出さない） */
  verdict: { level: VerdictLevel; text: string };
  input: EvInput;
};

export type VerdictLevel = 'ok' | 'tight' | 'short' | 'noHome';

/** 運転を、日本時間の月ごとの距離に分ける（月をまたぐときは時間の割合で） */
export function splitByMonth(trip: Pick<Trip, 'start' | 'end' | 'distanceKm'>): { month: number; ym: number; km: number }[] {
  const out: { month: number; ym: number; km: number }[] = [];
  const dur = trip.end - trip.start;
  let t = trip.start;
  while (true) {
    const next = nextMonthStart(t);
    if (dur <= 0 || next >= trip.end) {
      out.push({ month: jstMonth(t), ym: jstYearMonth(t), km: dur > 0 ? (trip.distanceKm * (trip.end - t)) / dur : trip.distanceKm });
      return out;
    }
    out.push({ month: jstMonth(t), ym: jstYearMonth(t), km: (trip.distanceKm * (next - t)) / dur });
    t = next;
  }
}

function simulate(
  ev: EvSpec,
  trips: Trip[],
  stops: Stop[],
  homeCharge: boolean,
  periodStart: number,
  days: number,
  until: number,
  forceMonth: number | undefined,
  p: CalcParams,
): SimResult {
  // 前提の数値（試しに変えた値があればそれ）
  const HOME_CHARGE_KW = p.homeKw;
  const acFull = acFullKwh(ev.whPerKm, ev.rangeKm); // 0→100% に入るコンセント側の量
  let soc = FULL_SOC;
  const daysOut: DayBattery[] = Array.from({ length: days }, (_, i) => ({
    dayStart: periodStart + i * DAY_MS,
    startSoc: NaN,
    minSoc: Infinity,
    endSoc: NaN,
    km: 0,
    usedKwh: 0,
    homeChargedKwh: 0,
    homeChargeableKwh: 0,
    homeParkMin: 0,
    shortKm: 0,
    shortKwh: 0,
  }));
  let usedSoc = 0;
  let homeChargedKwh = 0;
  let homeCharges = 0;
  const months = new Map<number, MonthUse>();
  const trace: SocPoint[] = [{ t: periodStart, soc }];
  const empties: SocPoint[] = [];
  const mark = (t: number) => trace.push({ t, soc });

  type Ev = { t: number; trip?: Trip; stop?: Stop };
  const events: Ev[] = [
    ...trips.filter((t) => t.kind === 'car').map((trip) => ({ t: trip.start, trip })),
    ...stops.filter((s) => s.atHome).map((stop) => ({ t: stop.start, stop })),
  ].sort((a, b) => a.t - b.t);

  // 1日ずつ、その日の出来事を時刻の順に計算する
  let k = 0;
  for (let di = 0; di < days; di++) {
    const d = daysOut[di];
    d.startSoc = soc;
    d.minSoc = soc;
    const dayEnd = periodStart + (di + 1) * DAY_MS;
    for (; k < events.length && (events[k].t < dayEnd || di === days - 1); k++) {
      step(events[k], d);
    }
    d.endSoc = soc;
  }

  function step(e: Ev, d: DayBattery) {
    if (e.trip) {
      const trip = e.trip;
      const parts = splitByMonth(trip);
      // 運転全体で減る電池（ポイント）と購入電力量（月ごとの係数で足し合わせる）
      const used = parts.map((part) => {
        const m = forceMonth ?? part.month;
        const f = factorWith(p, m);
        return { part, m, f, drop: (part.km / (ev.rangeKm * f)) * 100, kwh: (part.km * ev.whPerKm) / f / 1000 };
      });
      const needSoc = used.reduce((x, u) => x + u.drop, 0);
      const needKwh = used.reduce((x, u) => x + u.kwh, 0);
      // 電池で走れた割合。0%になったら止め、残りは「足りなかった分」
      const share = needSoc > soc ? (needSoc > 0 ? soc / needSoc : 1) : 1;
      for (const u of used) {
        const key = forceMonth ? u.m : u.part.ym;
        const cur = months.get(key) ?? { ym: forceMonth ? 0 : u.part.ym, month: u.m, km: 0, kwh: 0, factor: u.f };
        cur.km += u.part.km * share;
        cur.kwh += u.kwh * share;
        months.set(key, cur);
      }
      d.usedKwh += needKwh * share;
      usedSoc += needSoc * share;
      mark(trip.start);
      if (share < 1) {
        const t0 = trip.start + (trip.end - trip.start) * share;
        soc = 0;
        mark(t0);
        empties.push({ t: t0, soc: 0 });
        d.shortKm += trip.distanceKm * (1 - share);
        d.shortKwh += needKwh * (1 - share);
      } else {
        soc -= needSoc;
      }
      mark(trip.end);
      d.km += trip.distanceKm;
      d.minSoc = Math.min(d.minSoc, soc);
    } else if (e.stop) {
      // 家に止めていた時間は、その日（止め始めた日）に数える
      const hours = e.stop.durationMin / 60;
      d.homeParkMin += e.stop.durationMin;
      d.homeChargeableKwh += hours * HOME_CHARGE_KW;
      if (homeCharge && HOME_CHARGE_KW > 0 && e.stop.durationMin >= HOME_MIN_PARK_MIN && soc < FULL_SOC) {
        const addKwh = Math.min(hours * HOME_CHARGE_KW, ((FULL_SOC - soc) / 100) * acFull);
        mark(e.stop.start);
        soc = Math.min(FULL_SOC, soc + (addKwh / acFull) * 100);
        // 充電にかかった時間のあとに、増えた残りを置く
        mark(e.stop.start + (addKwh / HOME_CHARGE_KW) * 3600000);
        homeChargedKwh += addKwh;
        d.homeChargedKwh += addKwh;
        homeCharges++;
      }
    }
  }

  mark(Math.max(until, trace[trace.length - 1].t));
  return {
    days: daysOut,
    trace,
    minSoc: Math.min(...daysOut.map((d) => d.minSoc)),
    usedKwh: daysOut.reduce((s, d) => s + d.usedKwh, 0),
    usedSoc,
    homeChargedKwh,
    homeCharges,
    shortKm: daysOut.reduce((s, d) => s + d.shortKm, 0),
    shortKwh: daysOut.reduce((s, d) => s + d.shortKwh, 0),
    shortDays: daysOut.filter((d) => d.shortKm > 0).length,
    lowDays: daysOut.filter((d) => d.minSoc < SAFE_SOC).length,
    empties,
    months: [...months.values()].sort((a, b) => a.ym - b.ym || a.month - b.month),
  };
}

export function calcEv(
  input: EvInput,
  trips: Trip[],
  stops: Stop[],
  periodStart: number,
  days: number,
  until: number,
  /** 数えた日数（記録が動いていた日）。結果の「○日間」と1年への換算に使う。省くと days */
  countedDays = days,
): EvResult {
  const ev = EVS[input.evKey] ?? EVS['n-one-e'];
  const gas = fuelReference(input.evKey, input.gasType);
  const p = input.calc ?? DEFAULT_CALC;
  const fe = applyGasFe(input.gasKmPerL, input.gasFeKind, gas.kmPerL, p.gasReal);
  const homeCharge = input.homeEnv !== 'none';
  const start = jstMidnight(periodStart);

  const normal = simulate(ev, trips, stops, homeCharge, start, days, until, input.forceMonth, p);

  const totalKm = trips.filter((t) => t.kind === 'car').reduce((s, t) => s + t.distanceKm, 0);
  // 燃料代は、EVで走れた距離だけで比べる（0%になったあとの距離は、ガソリン代からも外す）
  const evKm = Math.max(0, totalKm - normal.shortKm);
  const homeKwh = normal.usedKwh;
  const evCost = homeKwh * input.homePrice;
  const gasPrice = Number.isFinite(input.gasPrice) && input.gasPrice >= 0 ? input.gasPrice : PARAMS.gasPrice;
  const gasLiters = fe.kmPerL > 0 ? evKm / fe.kmPerL : 0;
  const gasCost = gasLiters * gasPrice;

  // 結果の「○日間」は数えた日数（0日にはしない）
  const n = Math.max(1, countedDays);
  const verdict = judge(homeCharge, normal);

  return {
    ev,
    evKey: input.evKey,
    gasType: input.gasType ?? 'gas',
    gasName: gas.name,
    gasKmPerL: fe.kmPerL,
    gasFeSource: fe.source,
    gasCatalogKmPerL: gas.kmPerL,
    days: n,
    totalKm,
    evKm,
    yearKm: (totalKm / n) * 365,
    forceMonth: input.forceMonth ?? null,
    normal,
    cost: { gas: gasCost, ev: evCost, gasLiters, homeKwh },
    verdict,
    input,
  };
}

/** 判定の1行（記録タブの結果・相談メモ・A4の画像で同じ言葉を使う） */
export function judge(homeCharge: boolean, sim: Pick<SimResult, 'shortDays' | 'shortKm' | 'lowDays'>): EvResult['verdict'] {
  if (!homeCharge) return { level: 'noHome', text: '家で充電できる環境があると、EVの結果を見られます' };
  if (sim.shortDays > 0) {
    return { level: 'short', text: `家の充電だけでは足りない日が${sim.shortDays}日ありました（あと約${formatKm(sim.shortKm)}km分）` };
  }
  if (sim.lowDays > 0) return { level: 'tight', text: `${sim.lowDays}日、${SAFE_SOC}%を下回りました` };
  return { level: 'ok', text: '家の充電だけで足ります' };
}

/** 足りなかった距離の書き方（10km未満は小数1けた。0.1km未満も 0.1 と出す） */
export function formatKm(km: number): string {
  if (km >= 10) return String(Math.round(km));
  return Math.max(0.1, Math.round(km * 10) / 10).toFixed(1);
}

/** 0.7 → 「0.7回」、2 → 「2回」 */
export function formatTimes(n: number): string {
  return n >= 10 || Number.isInteger(n) ? `${Math.round(n)}回` : `${n.toFixed(1)}回`;
}

/** 平均の電費（km/kWh）＝ 総距離 ÷ 総購入電力量。距離0なら null（「記録なし」） */
export function averageKmPerKwh(km: number, kwh: number): number | null {
  return km > 0 && kwh > 0 ? km / kwh : null;
}
