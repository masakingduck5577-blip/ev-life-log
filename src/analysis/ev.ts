/**
 * 「記録した日々がEVだったら」の計算（仮）。記録した日数は何日でもよい。式と値は Web 版シミュレーターに合わせる。
 *
 * - 電費：カタログ値 ÷ 実際の係数（0.9）÷ 季節の係数（夏0.9・冬0.7・春秋1）
 * - 電池は100%まで充電する想定。安心ラインは20%
 * - 家での充電：家に1時間以上止めたら、止めた時間 × 家の充電の速さ（仮：3kW）で100%まで
 * - 外での充電：外出中に安心ライン（20%）まで減ったら1回と数え、80%まで充電したことにしてその後を計算する
 * - 費用：家の電気代・外の充電の単価・ガソリン代はシミュレーターと同じ
 */

import { DAY_MS } from '@/lib/clock';
import { jstMidnight } from '@/lib/format';
import { EVS, GASES, PARAMS, type EvSpec } from '@/data/simulator';

import type { Stop, Trip } from './trips';

/** 家の充電の速さ（kW）。200Vの普通充電の目安（仮） */
export const HOME_CHARGE_KW = 3;
export const FULL_SOC = 100;
export const SAFE_SOC = 20;
const PUBLIC_TARGET_SOC = 80;
const HOME_MIN_PARK_MIN = 60;
/** ガソリンスタンドに行く回数の計算に使うタンクの大きさ（L、目安） */
export const TANK_L = 30;

export type HomeEnv = 'have' | 'install' | 'none';
export type Season = 'normal' | 'winter';

export type EvInput = {
  evKey: string;
  homeEnv: HomeEnv;
  /** 今の車の燃費（km/L）。null ならEVの比較相手のカタログ燃費 */
  gasKmPerL: number | null;
  /** 家の電気の単価（円/kWh） */
  homePrice: number;
  /** 外の充電の単価（円/kWh） */
  publicPrice: number;
};

export type DayBattery = {
  dayStart: number;
  startSoc: number;
  minSoc: number;
  endSoc: number;
  km: number;
  usedKwh: number;
  homeChargedKwh: number;
  /** 家に止めていた時間で、充電できた量（満タンかどうかに関係なく） */
  homeChargeableKwh: number;
  homeParkMin: number;
  publicCharges: number;
};

/** バッテリー残量の移り変わり（グラフ用）。時刻の順 */
export type SocPoint = { t: number; soc: number };

export type SeasonResult = {
  season: Season;
  factor: number;
  days: DayBattery[];
  trace: SocPoint[];
  minSoc: number;
  usedKwh: number;
  homeKwh: number;
  publicKwh: number;
  publicCharges: number;
  homeCharges: number;
  /** 外で充電した時刻と、そのときの残り（20%）。グラフに印を出す */
  charges: SocPoint[];
};

export type EvResult = {
  ev: EvSpec;
  evKey: string;
  gasName: string;
  gasKmPerL: number;
  /** 記録した日数 */
  days: number;
  /** 記録した日数で走った距離 */
  totalKm: number;
  /** 1日の平均 × 365 */
  yearKm: number;
  /** 記録した時期の電費での計算 */
  normal: SeasonResult;
  /** 記録した日数の費用（円） */
  cost: { gas: number; ev: number; evHome: number; evPublic: number; gasLiters: number };
  /** 記録した日数で、外で充電する回数（家で充電できない人は、ならした値） */
  publicCount: number;
  /** 判定の1行 */
  verdict: { level: 'ok' | 'public'; text: string };
};

/** 季節の係数（記録した月から）。冬：12〜2月、夏：6〜8月、ほか1 */
export function seasonFactorFor(ms: number): number {
  const month = new Date(ms + 9 * 3600000).getUTCMonth() + 1;
  if (month === 12 || month <= 2) return PARAMS.winterFactor;
  if (month >= 6 && month <= 8) return PARAMS.summerFactor;
  return 1;
}

export function whPerKm(ev: EvSpec, factor: number) {
  return ev.whPerKm / PARAMS.evRealFactor / factor;
}

function simulate(
  ev: EvSpec,
  trips: Trip[],
  stops: Stop[],
  homeCharge: boolean,
  factor: number,
  periodStart: number,
  days: number,
  season: Season,
  until: number,
): SeasonResult {
  const cap = ev.batteryKwh;
  const perKm = whPerKm(ev, factor) / 1000; // kWh/km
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
  let publicKwh = 0;
  let homeKwh = 0;
  let homeCharges = 0;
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
      const need = e.trip.distanceKm * perKm;
      const dur = e.trip.end - e.trip.start;
      mark(e.trip.start);
      // 外出中に安心ライン（20%）まで減ったら、そこで外で充電（80%まで）したことにして続ける
      let left = need;
      let t = e.trip.start;
      while (soc - (left / cap) * 100 < SAFE_SOC) {
        const canUse = Math.max(0, ((soc - SAFE_SOC) / 100) * cap);
        t += need > 0 ? dur * (canUse / need) : 0;
        left -= canUse;
        soc = SAFE_SOC;
        mark(t);
        d.minSoc = Math.min(d.minSoc, soc);
        charges.push({ t, soc });
        const add = ((PUBLIC_TARGET_SOC - SAFE_SOC) / 100) * cap;
        soc = PUBLIC_TARGET_SOC;
        publicKwh += add;
        d.publicCharges++;
        mark(t);
      }
      soc -= (left / cap) * 100;
      mark(e.trip.end);
      d.km += e.trip.distanceKm;
      d.usedKwh += need;
      d.minSoc = Math.min(d.minSoc, soc);
    } else if (e.stop) {
      // 家に止めていた時間は、その日（止め始めた日）に数える
      const hours = e.stop.durationMin / 60;
      d.homeParkMin += e.stop.durationMin;
      d.homeChargeableKwh += hours * HOME_CHARGE_KW;
      if (homeCharge && e.stop.durationMin >= HOME_MIN_PARK_MIN && soc < FULL_SOC) {
        const add = Math.min(hours * HOME_CHARGE_KW, ((FULL_SOC - soc) / 100) * cap);
        mark(e.stop.start);
        soc += (add / cap) * 100;
        // 充電にかかった時間のあとに、増えた残りを置く
        mark(e.stop.start + (add / HOME_CHARGE_KW) * 3600000);
        homeKwh += add;
        d.homeChargedKwh += add;
        homeCharges++;
      }
    }
  }

  mark(Math.max(until, trace[trace.length - 1].t));
  const publicCharges = daysOut.reduce((s, d) => s + d.publicCharges, 0);
  return {
    season,
    factor,
    days: daysOut,
    trace,
    minSoc: Math.min(...daysOut.map((d) => d.minSoc)),
    usedKwh: daysOut.reduce((s, d) => s + d.usedKwh, 0),
    homeKwh,
    publicKwh,
    publicCharges,
    homeCharges,
    charges,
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
  const gasKmPerL = input.gasKmPerL && input.gasKmPerL > 0 ? input.gasKmPerL : gas.kmPerL;
  const homeCharge = input.homeEnv !== 'none';
  const start = jstMidnight(periodStart);
  const factor = seasonFactorFor(periodStart);

  const normal = simulate(ev, trips, stops, homeCharge, factor, start, days, 'normal', until);

  const totalKm = trips.filter((t) => t.kind === 'car').reduce((s, t) => s + t.distanceKm, 0);
  // 走った分の電気を、家と外のどちらで入れたか（家の充電が足りない分は外）
  const used = normal.usedKwh;
  const fromPublic = homeCharge ? Math.min(used, normal.publicKwh) : used;
  const fromHome = used - fromPublic;
  const evHome = fromHome * input.homePrice;
  const evPublic = fromPublic * input.publicPrice;
  const gasLiters = totalKm / (gasKmPerL * PARAMS.gasRealFactor);
  const gasCost = gasLiters * PARAMS.gasPrice;

  // 外で充電する回数。家で充電できない人は、使った電気をすべて外で入れる
  // （1回で 安心ライン20% → 80% まで入れるとして、ならした回数）
  const perCharge = (ev.batteryKwh * (PUBLIC_TARGET_SOC - SAFE_SOC)) / 100;
  const publicCount = homeCharge ? normal.publicCharges : normal.usedKwh / perCharge;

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
    gasKmPerL,
    days: n,
    totalKm,
    yearKm: (totalKm / n) * 365,
    normal,
    cost: { gas: gasCost, ev: evHome + evPublic, evHome, evPublic, gasLiters },
    publicCount,
    verdict,
  };
}

/** 0.7 → 「0.7回」、2 → 「2回」 */
export function formatTimes(n: number): string {
  return n >= 10 || Number.isInteger(n) ? `${Math.round(n)}回` : `${n.toFixed(1)}回`;
}
