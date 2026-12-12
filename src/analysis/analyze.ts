/**
 * 記録の分析（仮）。記録した日数は何日でもよい。位置の点の列 → 移動・止まった場所・1日ごとのまとめ・EVの計算。
 */

import { boxAround, chargersInBox } from '@/data/chargers';
import { MODEL, type Charger } from '@/data/simulator';
import { DAY_MS } from '@/lib/clock';
import { jstMidnight } from '@/lib/format';
import type { LocationPoint } from '@/location/source';

import { calcEv, type EvInput, type EvResult } from './ev';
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

export type AnalyzeOptions = {
  startedAt: number;
  /** 始めた日からの暦の日数 */
  days: number;
  until: number;
  evInput: EvInput;
  answers: Answers;
  /** 数える日の 0:00（記録が動いていた日）。省くと全部の日を数える */
  countedDays?: number[];
};

/** EVの計算より前の部分（運転・止まった場所・1日ごと）。車種や料金の設定には左右されない */
export type BaseAnalysis = Omit<Analysis, 'ev'>;

export function analyze(points: LocationPoint[], options: AnalyzeOptions): Analysis {
  return withEv(analyzeBase(points, options), options.evInput);
}

/**
 * EVの計算だけをする（軽い）。車種・料金などの設定を変えたときは、analyzeBase をやり直さずにこれだけ呼ぶ。
 */
export function withEv(base: BaseAnalysis, evInput: EvInput): Analysis {
  const { start, days, until, countedDays } = base.period;
  return { ...base, ev: calcEv(evInput, base.trips, base.stops, start, days, until, countedDays) };
}

/** 位置の点の列 → 運転・止まった場所・1日ごとのまとめ（重い。設定には左右されない） */
export function analyzeBase(points: LocationPoint[], options: Omit<AnalyzeOptions, 'evInput'>): BaseAnalysis {
  const { startedAt, days, until, answers } = options;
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
  /** 記録した日数の充電代（家の充電だけ。外での充電は計算に入れない） */
  totalYen: number;
  perKmYen: number;
  homeKwh: number;
  /** 同じ距離をガソリン車で走ったとき（EVで走れた距離） */
  gasYen: number;
  /** 夜が安いプランにしたら（目安） */
  nightPlanYen: number | null;
  /** EVで走れた距離 */
  evKm: number;
};

/** 夜間に充電するときの単価（円/kWh、目安。model.js の「夜間に充電する」） */
export const NIGHT_PLAN_PRICE = MODEL.elec.plans.night.price;

/**
 * EVに乗っている人の充電代：家の充電だけで計算する（外での充電は計算に入れない）。
 * EVで走れた分の購入電力量 × 家の電気の単価。0%になったあとの距離は入れない
 */
export function ownChargeCost(a: Analysis, input: EvInput): OwnChargeCost {
  const kwh = a.ev.normal.usedKwh;
  const totalYen = kwh * input.homePrice;
  return {
    totalYen,
    perKmYen: a.ev.evKm > 0 ? totalYen / a.ev.evKm : 0,
    homeKwh: kwh,
    gasYen: a.ev.cost.gas,
    nightPlanYen: input.homePrice > NIGHT_PLAN_PRICE ? kwh * NIGHT_PLAN_PRICE : null,
    evKm: a.ev.evKm,
  };
}

