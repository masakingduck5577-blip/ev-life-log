/**
 * 記録の分析（仮）。記録した日数は何日でもよい。位置の点の列 → 移動・止まった場所・1日ごとのまとめ・EVの計算。
 */

import { boxAround, chargersInBox } from '@/data/chargers';
import { EVS, MODEL, type Charger } from '@/data/simulator';
import { DAY_MS } from '@/lib/clock';
import { jstMidnight } from '@/lib/format';
import type { LocationPoint } from '@/location/source';

import { calcEv, type EvInput, type EvResult } from './ev';
import { acFullKwh } from './model';
import { distanceM, nearBox, type LatLng } from './geo';
import { applyRouteMemory } from './route-memory';
import { detectStops, detectTrips, addStopCandidates, estimateHomeCandidates, type HomeCandidate, type Stop, type Trip } from './trips';

/** 充電スポットに止まった：スポットから150m以内に15分以上 */
const CHARGER_STOP_M = 150;
const CHARGER_STOP_MIN = 15;
/** 通った道と行き先の近くの充電スポット */
const NEAR_ROUTE_M = 500;

export type ChargeAnswer = { charged: boolean; yen?: number | null };
export type Answers = {
  /** 家の推定を本人が確かめたか（true：はい／false：ちがう） */
  homeConfirmed?: boolean | null;
  /** 本人が決めた家の場所（候補から選んだ場所、または地図で選んだ場所）。一度決めたら固定 */
  homeAt?: LatLng | null;
  /** 移動の答え（電車・バスかも → 車だった など） */
  trips?: Record<string, 'car' | 'transit'>;
  /** 充電スポットで「ここで充電しましたか？」の答え */
  charges?: Record<string, ChargeAnswer>;
};

export type ChargerStop = { stop: Stop; charger: Charger; distanceM: number };
export type SpotNearRoute = { charger: Charger; passes: number; nearestM: number };

export type DayInfo = {
  dayStart: number;
  /** 数える日か（記録が動いていた日） */
  counted: boolean;
  trips: Trip[];
  carTrips: Trip[];
  carKm: number;
  stops: Stop[];
};

export type Analysis = {
  home: LatLng | null;
  /** 家の候補（夜にいた場所。多い順） */
  homeCandidates: HomeCandidate[];
  trips: Trip[];
  stops: Stop[];
  days: DayInfo[];
  carKm: number;
  carTripCount: number;
  needsAnswer: Trip[];
  chargerStops: ChargerStop[];
  spots: SpotNearRoute[];
  ev: EvResult;
  /** 計算した期間（季節を変えて計算し直すときに使う） */
  period: { start: number; days: number; until: number; countedDays: number };
};

export function analyze(
  points: LocationPoint[],
  options: {
    startedAt: number;
    /** 始めた日からの暦の日数 */
    days: number;
    until: number;
    evInput: EvInput;
    answers: Answers;
    /** 数える日の 0:00（記録が動いていた日）。省くと全部の日を数える */
    countedDays?: number[];
  },
): Analysis {
  const { startedAt, days, until, evInput, answers } = options;
  const periodStart = jstMidnight(startedAt);
  const homeCandidates = estimateHomeCandidates(points);
  const first = homeCandidates[0];
  const home =
    answers.homeConfirmed === false ? null : (answers.homeAt ?? (first ? { lat: first.lat, lng: first.lng } : null));
  // 同じ道で同じ答えが2回続いたら、まだ答えていない同じ道の移動にも当てはめる
  const trips = applyRouteMemory(detectTrips(points, answers.trips ?? {}), answers.trips ?? {});
  const stops = detectStops(points, trips, home, until);
  const carTrips = trips.filter((t) => t.kind === 'car');

  const chargerStops = findChargerStops(stops);

  const dayInfos: DayInfo[] = Array.from({ length: days }, (_, i) => {
    const from = periodStart + i * DAY_MS;
    const to = from + DAY_MS;
    const inDay = (t: number) => t >= from && t < to;
    const dTrips = trips.filter((t) => inDay(t.start));
    const dCar = dTrips.filter((t) => t.kind === 'car');
    const dStops = stops.filter((s) => inDay(s.start));
    return {
      dayStart: from,
      counted: options.countedDays ? options.countedDays.includes(from) : true,
      trips: dTrips,
      carTrips: dCar,
      carKm: dCar.reduce((s, t) => s + t.distanceKm, 0),
      stops: dStops,
    };
  });

  const countedDays = dayInfos.filter((d) => d.counted).length;
  return {
    home,
    homeCandidates: addStopCandidates(homeCandidates, stops),
    trips,
    stops,
    days: dayInfos,
    carKm: carTrips.reduce((s, t) => s + t.distanceKm, 0),
    carTripCount: carTrips.length,
    needsAnswer: trips.filter((t) => t.needsAnswer),
    chargerStops,
    spots: spotsNearRoute(carTrips),
    ev: calcEv(evInput, trips, stops, periodStart, days, until, countedDays),
    period: { start: periodStart, days, until, countedDays },
  };
}

/**
 * 同じ走り方で季節を変える：同じ運転の順・距離・駐車時間・充電環境・始めの残り・料金で、
 * 全部の運転を代表月（5月・8月・1月）の係数にして、時間の順の計算からやり直す。元の記録は変えない。
 * ガソリンの燃費は変えない（固定して比べる）。
 */
export function seasonCompare(a: Analysis, input: EvInput): { month: number; label: string; ev: EvResult }[] {
  const { start, days, until, countedDays } = a.period;
  const rep = MODEL.rep;
  return [
    { month: rep.spring, label: `春（${rep.spring}月）` },
    { month: rep.summer, label: `夏（${rep.summer}月）` },
    { month: rep.winter, label: `冬（${rep.winter}月）` },
  ].map((s) => ({ ...s, ev: calcEv({ ...input, forceMonth: s.month }, a.trips, a.stops, start, days, until, countedDays) }));
}

function findChargerStops(stops: Stop[]): ChargerStop[] {
  const out: ChargerStop[] = [];
  for (const s of stops) {
    if (!s.byCar || s.atHome || s.durationMin < CHARGER_STOP_MIN) continue;
    const box = nearBox(s.place, CHARGER_STOP_M);
    let best: ChargerStop | null = null;
    const near = chargersInBox(boxAround([s.place], CHARGER_STOP_M)!);
    for (const c of near) {
      if (!box(c)) continue;
      const d = distanceM(s.place, c);
      if (d <= CHARGER_STOP_M && (!best || d < best.distanceM)) best = { stop: s, charger: c, distanceM: d };
    }
    if (best) out.push(best);
  }
  return out;
}

/** 車で通った道と行き先から500m以内の充電スポット（通った回数の多い順） */
export function spotsNearRoute(carTrips: Trip[]): SpotNearRoute[] {
  const found = new Map<string, SpotNearRoute>();
  for (const trip of carTrips) {
    const seen = new Set<string>();
    const area = boxAround(trip.path, NEAR_ROUTE_M);
    const cands = area ? chargersInBox(area) : [];
    for (const p of trip.path) {
      const box = nearBox(p, NEAR_ROUTE_M);
      for (const c of cands) {
        if (!box(c)) continue;
        const d = distanceM(p, c);
        if (d > NEAR_ROUTE_M) continue;
        const cur = found.get(c.id) ?? { charger: c, passes: 0, nearestM: d };
        cur.nearestM = Math.min(cur.nearestM, d);
        if (!seen.has(c.id)) {
          cur.passes++;
          seen.add(c.id);
        }
        found.set(c.id, cur);
      }
    }
  }
  return [...found.values()].sort((a, b) => b.passes - a.passes || a.nearestM - b.nearestM);
}

/* ---------- EVに乗っている人：あなたの充電代（E3） ---------- */

export type OwnChargeCost = {
  /** 記録した日数の充電代 */
  totalYen: number;
  perKmYen: number;
  homeYen: number;
  publicYen: number;
  homeKwh: number;
  publicKwh: number;
  publicCount: number;
  /** 金額を入れた充電の回数 */
  paidKnown: number;
  gasYen: number;
  /** 夜が安いプランにしたら（目安） */
  nightPlanYen: number | null;
  usedKwh: number;
};

/** 夜間に充電するときの単価（円/kWh、目安。model.js の「夜間に充電する」） */
export const NIGHT_PLAN_PRICE = MODEL.elec.plans.night.price;

export function ownChargeCost(a: Analysis, input: EvInput, answers: Answers): OwnChargeCost {
  const ev = EVS[input.evKey] ?? EVS['n-one-e'];
  const used = a.ev.normal.usedKwh;
  let publicKwh = 0;
  let publicYen = 0;
  let paidKnown = 0;
  let publicCount = 0;
  for (const cs of a.chargerStops) {
    const ans = answers.charges?.[cs.stop.id];
    if (!ans?.charged) continue;
    publicCount++;
    const kw = cs.charger.type === 'quick' ? Math.min(cs.charger.kw ?? 50, ev.quickKw) : Math.min(cs.charger.kw ?? 6, ev.acKw);
    // 入れた量の推定（コンセント側の kWh）：止めていた時間 × 速さ。ただし、1回で入るのは電池の60%分まで
    // （0→100%に入るコンセント側の量 × 0.6）、記録した日数で入れた量は、走って使った量まで（仮）
    const kwh = Math.max(0, Math.min((cs.stop.durationMin / 60) * kw, acFullKwh(ev.whPerKm, ev.rangeKm) * 0.6, used - publicKwh));
    publicKwh += kwh;
    if (ans.yen != null && ans.yen >= 0) {
      publicYen += ans.yen;
      paidKnown++;
    } else {
      publicYen += kwh * input.publicPrice;
    }
  }
  // 残りは家で入れたと推定する（家で充電できない人は、外で入れたとして外の単価で。家の分は0円）
  const restKwh = Math.max(0, used - publicKwh);
  const homeYen = input.homeEnv === 'none' ? 0 : restKwh * input.homePrice;
  if (input.homeEnv === 'none') publicYen += restKwh * input.publicPrice;
  const totalYen = homeYen + publicYen;
  return {
    totalYen,
    perKmYen: a.carKm > 0 ? totalYen / a.carKm : 0,
    homeYen,
    publicYen,
    homeKwh: input.homeEnv === 'none' ? 0 : restKwh,
    publicKwh: publicKwh + (input.homeEnv === 'none' ? restKwh : 0),
    publicCount,
    paidKnown,
    gasYen: a.ev.cost.gas,
    nightPlanYen:
      input.homeEnv !== 'none' && input.homePrice > NIGHT_PLAN_PRICE
        ? restKwh * NIGHT_PLAN_PRICE + publicYen
        : null,
    usedKwh: used,
  };
}

