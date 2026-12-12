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
 * - 外での充電（実証用の仮定）：外出中に20%まで減ったら1回と数え、80%まで充電した想定で続ける。
 *   必要な回数の推定で、その場所に充電器がある保証ではない
 * - 費用の配分：走った分の購入電力量を、外で補った割合（外で足した% ÷ 走って減った%）で外と家に分ける。
 *   家で充電できない人は全部外。電池の%とコンセント側の kWh を直接引き算しない
 * - ガソリン：ふだんの実燃費はそのまま、カタログ値（入力・比べる車の既定）は × 0.85 を1回だけ
 */

import { DAY_MS } from '@/lib/clock';
import { jstMidnight } from '@/lib/format';
import { EVS, GASES, PARAMS, type EvSpec } from '@/data/simulator';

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
export const SAFE_SOC = DEFAULT_CALC.publicFrom;
export const PUBLIC_TARGET_SOC = DEFAULT_CALC.publicTo;
export const HOME_MIN_PARK_MIN = 60;
/** ガソリンスタンドに行く回数の計算に使うタンクの大きさ（L、目安） */
export const TANK_L = 30;

export type HomeEnv = 'have' | 'install' | 'none';

export type EvInput = {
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
  /** 外の充電の単価（円/kWh） */
  publicPrice: number;
  /** 比べるとき：全部の運転をこの月（1〜12）の係数で計算し直す。省くと走った月 */
  forceMonth?: number;
  /** 計算の前提の数値（燃費・電費の補正、季節の係数、家の充電の速さ、外の充電の%）。省くと目安 */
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
  publicCharges: number;
};

/** バッテリー残量の移り変わり（グラフ用）。時刻の順 */
export type SocPoint = { t: number; soc: number };

/** 月ごとの内訳（日本時間の年月） */
export type MonthUse = { ym: number; month: number; km: number; kwh: number; factor: number };

export type SimResult = {
  days: DayBattery[];
  trace: SocPoint[];
  minSoc: number;
  /** 走った分の購入電力量（kWh、コンセント側） */
  usedKwh: number;
  /** 走って減った電池（ポイントの合計） */
  usedSoc: number;
  /** 外で足した電池（ポイントの合計） */
  publicSoc: number;
  /** 家で充電した量（kWh、コンセント側） */
  homeChargedKwh: number;
  publicCharges: number;
  homeCharges: number;
  /** 外で充電した時刻と、そのときの残り（20%）。グラフに印を出す */
  charges: SocPoint[];
  months: MonthUse[];
};

export type EvResult = {
  ev: EvSpec;
  evKey: string;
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
  /** 1日の平均 × 365 */
  yearKm: number;
  /** 計算に使った月（forceMonth のときだけ） */
  forceMonth: number | null;
  normal: SimResult;
  /** 記録した日数の費用（円、丸める前） */
  cost: {
    gas: number;
    ev: number;
    evHome: number;
    evPublic: number;
    gasLiters: number;
    /** 走った分の購入電力量のうち、家と外の分（kWh） */
    homeKwh: number;
    publicKwh: number;
  };
  /** 記録した日数で、外で充電する回数（家で充電できない人は、ならした値） */
  publicCount: number;
  /** 判定の1行 */
  verdict: { level: 'ok' | 'public'; text: string };
  input: EvInput;
};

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
  const SAFE_SOC = p.publicFrom;
  const PUBLIC_TARGET_SOC = p.publicTo;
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
    publicCharges: 0,
  }));
  let usedSoc = 0;
  let publicSoc = 0;
  let homeChargedKwh = 0;
  let homeCharges = 0;
  const months = new Map<number, MonthUse>();
  const trace: SocPoint[] = [{ t: periodStart, soc }];
  const charges: SocPoint[] = [];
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
      // 運転全体で減る電池（ポイント）と購入電力量。月ごとの係数で足し合わせる
      let needSoc = 0;
      for (const part of parts) {
        const m = forceMonth ?? part.month;
        const f = factorWith(p, m);
        const drop = (part.km / (ev.rangeKm * f)) * 100;
        const kwh = (part.km * ev.whPerKm) / f / 1000;
        needSoc += drop;
        d.usedKwh += kwh;
        const key = forceMonth ? m : part.ym;
        const cur = months.get(key) ?? { ym: forceMonth ? 0 : part.ym, month: m, km: 0, kwh: 0, factor: f };
        cur.km += part.km;
        cur.kwh += kwh;
        months.set(key, cur);
      }
      usedSoc += needSoc;
      const dur = trip.end - trip.start;
      mark(trip.start);
      // 外出中に安心ライン（20%）まで減ったら、そこで外で充電（80%まで）したことにして続ける
      let left = needSoc;
      let t = trip.start;
      while (soc - left < SAFE_SOC) {
        const canUse = Math.max(0, soc - SAFE_SOC);
        t += needSoc > 0 ? dur * (canUse / needSoc) : 0;
        left -= canUse;
        soc = SAFE_SOC;
        mark(t);
        d.minSoc = Math.min(d.minSoc, soc);
        charges.push({ t, soc });
        publicSoc += PUBLIC_TARGET_SOC - SAFE_SOC;
        soc = PUBLIC_TARGET_SOC;
        d.publicCharges++;
        mark(t);
      }
      soc -= left;
      mark(trip.end);
      d.km += trip.distanceKm;
      d.minSoc = Math.min(d.minSoc, soc);
    } else if (e.stop) {
      // 家に止めていた時間は、その日（止め始めた日）に数える
      const hours = e.stop.durationMin / 60;
      d.homeParkMin += e.stop.durationMin;
      d.homeChargeableKwh += hours * HOME_CHARGE_KW;
      if (homeCharge && e.stop.durationMin >= HOME_MIN_PARK_MIN && soc < FULL_SOC) {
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
    publicSoc,
    homeChargedKwh,
    publicCharges: daysOut.reduce((s, d) => s + d.publicCharges, 0),
    homeCharges,
    charges,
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
  const gas = GASES[ev.rival] ?? Object.values(GASES)[0];
  const p = input.calc ?? DEFAULT_CALC;
  const fe = applyGasFe(input.gasKmPerL, input.gasFeKind, gas.kmPerL, p.gasReal);
  const homeCharge = input.homeEnv !== 'none';
  const start = jstMidnight(periodStart);

  const normal = simulate(ev, trips, stops, homeCharge, start, days, until, input.forceMonth, p);

  const totalKm = trips.filter((t) => t.kind === 'car').reduce((s, t) => s + t.distanceKm, 0);
  // 走った分の購入電力量を、外で補った割合で外と家に分ける（家で充電できない人は全部外）
  const used = normal.usedKwh;
  const publicShare = !homeCharge ? 1 : normal.usedSoc > 0 ? Math.min(1, normal.publicSoc / normal.usedSoc) : 0;
  const publicKwh = used * publicShare;
  const homeKwh = used - publicKwh;
  const evHome = homeCharge ? homeKwh * input.homePrice : 0;
  const evPublic = publicKwh * input.publicPrice;
  const gasPrice = Number.isFinite(input.gasPrice) && input.gasPrice >= 0 ? input.gasPrice : PARAMS.gasPrice;
  const gasLiters = fe.kmPerL > 0 ? totalKm / fe.kmPerL : 0;
  const gasCost = gasLiters * gasPrice;

  // 外で充電する回数。家で充電できない人は、走って減った分をすべて外で入れる
  // （1回で 安心ライン20% → 80% まで入れるとして、ならした回数）
  const publicCount = homeCharge ? normal.publicCharges : normal.usedSoc / (p.publicTo - p.publicFrom);

  // 結果の「○日間」は数えた日数（0日にはしない）
  const n = Math.max(1, countedDays);
  let verdict: EvResult['verdict'];
  if (!homeCharge) {
    verdict = {
      level: 'public',
      text: `家で充電できないので、${n}日間で外での充電が約${formatTimes(publicCount)}必要です`,
    };
  } else if (normal.publicCharges > 0) {
    verdict = {
      level: 'public',
      text: `${n}日間で、外での充電が${normal.publicCharges}回必要です`,
    };
  } else {
    verdict = { level: 'ok', text: '家の充電だけで足ります' };
  }

  return {
    ev,
    evKey: input.evKey,
    gasName: gas.name,
    gasKmPerL: fe.kmPerL,
    gasFeSource: fe.source,
    gasCatalogKmPerL: gas.kmPerL,
    days: n,
    totalKm,
    yearKm: (totalKm / n) * 365,
    forceMonth: input.forceMonth ?? null,
    normal,
    cost: { gas: gasCost, ev: evHome + evPublic, evHome, evPublic, gasLiters, homeKwh: homeCharge ? homeKwh : 0, publicKwh },
    publicCount,
    verdict,
    input,
  };
}

/** 0.7 → 「0.7回」、2 → 「2回」 */
export function formatTimes(n: number): string {
  return n >= 10 || Number.isInteger(n) ? `${Math.round(n)}回` : `${n.toFixed(1)}回`;
}

/** 平均の電費（km/kWh）＝ 総距離 ÷ 総購入電力量。距離0なら null（「記録なし」） */
export function averageKmPerKwh(km: number, kwh: number): number | null {
  return km > 0 && kwh > 0 ? km / kwh : null;
}
