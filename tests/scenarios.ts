/**
 * 判定を確かめるための架空の移動（OSM の線路・高速道路の上をたどる）。
 * tests/trips.test.ts と、前後の比べ（scripts/compare-trips.ts）で使う。
 */

import type { LocationPoint } from '../src/location/source';
import { motorwayLines, Path, railLines, route, Sim, station, stationsAlong, type P } from './track-builder';

const START = '2026-12-01T09:00:00+09:00';

/** 道の a〜b m を、右へ offset m ずらした点の列にする（線路の横の道） */
function slice(path: Path, a: number, b: number, offset = 0): P[] {
  const out: P[] = [];
  for (let s = a; s <= b; s += 20) out.push(path.pos(s, offset));
  return out;
}

/* ---------- 線と駅 ---------- */
const UTSUNOMIYA = station('宇都宮', [36.559, 139.898]);
const SUZUMENOMIYA = station('雀宮', [36.494, 139.877]);
const OYAMA = station('小山', [36.313, 139.806]);
const TOHOKU_LINE = new Path(
  route(railLines([36.29, 139.78, 36.58, 139.92], (l) => l.k === 'rail' && !l.hs && l.n.includes('東北本線')), UTSUNOMIYA, OYAMA),
);
const TOHOKU_SHINKANSEN_TOCHIGI = new Path(route(railLines([36.29, 139.75, 36.58, 139.92], (l) => l.hs), UTSUNOMIYA, OYAMA));
const GINZA = station('銀座', [35.671, 139.765]);
const UENO = station('上野', [35.713, 139.777]);
const GINZA_LINE = new Path(route(railLines([35.665, 139.76, 35.72, 139.785], (l) => l.n === '東京メトロ銀座線'), GINZA, UENO));

export type Scenario = {
  name: string;
  /** 正しい答え */
  expect: { car: number; train: number };
  points: LocationPoint[];
  /** 確かめに使う長さなど */
  info?: Record<string, number>;
};

export function rapidTrain(): Scenario {
  const p = TOHOKU_LINE;
  const ishibashi = p.at(station('石橋', [36.44, 139.86]));
  const jichi = p.at(station('自治医大', [36.4, 139.85]));
  const koganei = p.at(station('小金井', [36.37, 139.84]));
  const sim = new Sim(START, 11)
    .stay([UTSUNOMIYA[0] + 0.002, UTSUNOMIYA[1]], 20)
    .walk([UTSUNOMIYA[0] + 0.002, UTSUNOMIYA[1]], p.pos(0))
    .stay(p.pos(0), 4, 15)
    // 雀宮・自治医大・小金井は通過。石橋で止まり、自治医大と小金井の間で信号待ち
    .ride(p, { kmh: 100, accel: 0.7, brake: 0.8, acc: [8, 20], stops: [[ishibashi, 40], [(jichi + koganei) / 2, 45]] })
    .walk(p.pos(p.length), [OYAMA[0] - 0.002, OYAMA[1]])
    .stay([OYAMA[0] - 0.002, OYAMA[1]], 20);
  return { name: '快速・特急（駅を通過・信号待ち）', expect: { car: 0, train: 1 }, points: sim.points };
}

export function shinkansenTokyoOmiya(): Scenario {
  const tokyo = station('東京', [35.681, 139.767]);
  const omiya = station('大宮', [35.906, 139.624]);
  const p = new Path(route(railLines([35.67, 139.6, 35.92, 139.8], (l) => l.hs && l.n !== '東海道新幹線'), tokyo, omiya));
  const ueno = p.at(station('上野', [35.713, 139.777]));
  const sim = new Sim(START, 12)
    .stay([tokyo[0], tokyo[1] + 0.002], 20)
    .walk([tokyo[0], tokyo[1] + 0.002], p.pos(0))
    .stay(p.pos(0), 5, 15)
    .ride(p, {
      kmh: 110,
      zones: [[0, ueno + 2000, 75]],
      accel: 0.6,
      brake: 0.8,
      acc: [8, 20],
      stops: [[ueno, 60]],
      gaps: [[ueno - 1800, ueno + 1800]],
    })
    .walk(p.pos(p.length), [omiya[0], omiya[1] - 0.002])
    .stay([omiya[0], omiya[1] - 0.002], 20);
  return { name: '新幹線 東京→大宮（トンネルあり）', expect: { car: 0, train: 1 }, points: sim.points };
}

export function yamanoteOneStop(): Scenario {
  const shibuya = station('渋谷', [35.658, 139.701]);
  const harajuku = station('原宿', [35.67, 139.702]);
  const p = new Path(route(railLines([35.65, 139.69, 35.68, 139.71], (l) => l.n === '山手線'), shibuya, harajuku));
  const sim = new Sim(START, 13)
    .stay([shibuya[0], shibuya[1] - 0.003], 20)
    .walk([shibuya[0], shibuya[1] - 0.003], p.pos(0))
    .stay(p.pos(0), 3, 15)
    .ride(p, { kmh: 60, accel: 0.8, brake: 0.9, acc: [10, 25] })
    .walk(p.pos(p.length), [harajuku[0], harajuku[1] - 0.003])
    .stay([harajuku[0], harajuku[1] - 0.003], 20);
  return { name: '山手線1駅（2km未満）', expect: { car: 0, train: 1 }, points: sim.points, info: { pathM: p.length } };
}

export function ginzaSubway(): Scenario {
  const p = GINZA_LINE;
  const stations = stationsAlong(p);
  // 駅の前後80mだけ位置が取れる
  const gaps: [number, number][] = [];
  let from = 80;
  for (const st of stations.filter((s) => s > 80)) {
    if (st - 80 > from) gaps.push([from, st - 80]);
    from = st + 80;
  }
  if (p.length - 80 > from) gaps.push([from, p.length - 80]);
  const sim = new Sim(START, 19)
    .stay([GINZA[0], GINZA[1] + 0.002], 20)
    .walk([GINZA[0], GINZA[1] + 0.002], p.pos(0))
    .stay(p.pos(0), 3, 15)
    .ride(p, {
      kmh: 50,
      accel: 0.8,
      brake: 0.9,
      acc: [15, 40],
      stops: stations.filter((s) => s > 80 && s < p.length - 80).map((s) => [s, 30]),
      gaps,
    })
    .walk(p.pos(p.length), [UENO[0], UENO[1] + 0.002])
    .stay([UENO[0], UENO[1] + 0.002], 20);
  return { name: '地下鉄 銀座線（駅の近くだけ位置）', expect: { car: 0, train: 1 }, points: sim.points, info: { stations: stations.length } };
}

export function carToStationThenTrain(): Scenario {
  const home: P = [36.566, 139.86];
  const parking: P = [36.5597, 139.895];
  const road: P[] = [home, [36.5625, 139.878], [36.56, 139.89], parking];
  const train = new Path(
    route(railLines([36.48, 139.86, 36.57, 139.91], (l) => l.k === 'rail' && !l.hs && l.n.includes('東北本線')), UTSUNOMIYA, SUZUMENOMIYA),
  );
  const sim = new Sim(START, 14).stay(home, 20);
  const roadPath = new Path(road);
  sim
    .ride(roadPath, { kmh: 45, stops: sim.signals(0, roadPath.length, 600, 0.5, [20, 60]) })
    .walk(parking, train.pos(0))
    .stay(train.pos(0), 4, 15)
    .ride(train, { kmh: 90, accel: 0.7, brake: 0.8, acc: [8, 20] })
    .walk(train.pos(train.length), [SUZUMENOMIYA[0], SUZUMENOMIYA[1] + 0.003])
    .stay([SUZUMENOMIYA[0], SUZUMENOMIYA[1] + 0.003], 20);
  return { name: '駅まで車→駐車・歩く→電車', expect: { car: 1, train: 1 }, points: sim.points, info: { roadM: roadPath.length } };
}

export function carBesideShinkansen(): Scenario {
  const road = new Path(slice(TOHOKU_SHINKANSEN_TOCHIGI, 8000, 15000, 20));
  const sim = new Sim(START, 15).stay(road.pos(0), 20);
  sim.ride(road, { kmh: 50, stops: sim.signals(0, road.length, 600, 0.6, [20, 60]) }).stay(road.pos(road.length), 20);
  return { name: '新幹線の側道を走る車', expect: { car: 1, train: 0 }, points: sim.points };
}

export function carBesideLocalLine(): Scenario {
  const p = TOHOKU_LINE;
  const suzu = p.at(SUZUMENOMIYA);
  const ishibashi = p.at(station('石橋', [36.44, 139.86]));
  const road = new Path(slice(p, suzu - 1000, ishibashi - 1000, 15));
  const sim = new Sim(START, 16).stay(road.pos(0), 20);
  sim.ride(road, { kmh: 50, stops: sim.signals(0, road.length, 600, 0.6, [20, 60]) }).stay(road.pos(road.length), 20);
  return { name: '在来線沿いの道を走る車', expect: { car: 1, train: 0 }, points: sim.points };
}

export function carAboveSubway(): Scenario {
  const road = new Path(slice(GINZA_LINE, 0, GINZA_LINE.length, 5));
  const sim = new Sim(START, 17).stay(road.pos(0), 20);
  sim
    .ride(road, { kmh: 40, acc: [10, 25], stops: sim.signals(0, road.length, 350, 0.7, [30, 80]) })
    .stay(road.pos(road.length), 20);
  return { name: '地下鉄の上の道路を走る車', expect: { car: 1, train: 0 }, points: sim.points };
}

export function trafficJam(): Scenario {
  const p = new Path(route(motorwayLines([36.5, 139.7, 36.65, 139.9], '東北自動車道'), [36.5995, 139.8286], [36.553, 139.763]));
  const sim = new Sim(START, 18).stay(p.pos(0), 20);
  // 3〜5km の間は時速4km（約30分）。その中で2回止まる
  sim.ride(p, { kmh: 90, zones: [[3000, 5000, 4]], stops: [[3500, 150], [4300, 150]] }).stay(p.pos(p.length), 20);
  return { name: '渋滞30分を含む運転', expect: { car: 1, train: 0 }, points: sim.points, info: { pathM: p.length } };
}

/* ---------- 東京への通勤（車で駅へ → 新幹線 → 地下鉄） ---------- */
const TOKYO = station('東京', [35.681, 139.767]);
const KASUMIGASEKI = station('霞ケ関', [35.674, 139.753]);
/** 虎ノ門の会社（霞ケ関駅から歩いて数分） */
const OFFICE: P = [35.6698, 139.7488];
/** 宇都宮の家（宇都宮駅から西へ約2.5km） */
const COMMUTE_HOME: P = [36.5555, 139.8715];
/** 宇都宮駅の西口の駐車場 */
const STATION_PARKING: P = [36.5592, 139.8955];
const COMMUTE_ROAD: P[] = [COMMUTE_HOME, [36.5565, 139.8800], [36.5585, 139.8890], STATION_PARKING];
const SHINKANSEN_UTSUNOMIYA_TOKYO = new Path(
  route(railLines([35.66, 139.6, 36.6, 139.95], (l) => l.hs && l.n !== '東海道新幹線'), UTSUNOMIYA, TOKYO),
);
const MARUNOUCHI = new Path(route(railLines([35.66, 139.73, 35.69, 139.78], (l) => l.n === '東京メトロ丸ノ内線'), TOKYO, KASUMIGASEKI));

/** 新幹線に乗る（点は30〜60秒おき・誤差80mの点が混じる。大宮で止まり、上野の前後は地下） */
function rideShinkansen(sim: Sim, p: Path, reverse = false) {
  const path = reverse ? new Path([...p.pts].reverse()) : p;
  const omiya = path.at(station('大宮', [35.906, 139.624]));
  const ueno = path.at(station('上野', [35.713, 139.777]));
  // 東京〜上野の先までは時速90km（逆向きでも東京側は道の始まり）
  const slow: [number, number, number] = [0, ueno + 2500, 90];
  sim.ride(path, {
    kmh: 240,
    zones: [slow],
    accel: 0.6,
    brake: 0.8,
    acc: [10, 40],
    every: [30, 60],
    badAcc: [0.3, 80],
    quietStops: true,
    drift: [0.35, 60],
    stops: [[omiya, 60], [ueno, 45]],
    gaps: [[ueno - 1800, ueno + 1800]],
  });
}

/** 地下鉄に乗る（地下で点が途切れる。駅でたまに1点） */
function rideSubway(sim: Sim, p: Path, reverse = false) {
  const path = reverse ? new Path([...p.pts].reverse()) : p;
  const stations = stationsAlong(path, 60, 'station').filter((s) => s > 100 && s < path.length - 100);
  sim.ride(path, { kmh: 45, accel: 0.8, brake: 0.9, acc: [30, 60], quietStops: true, stops: stations.map((s) => [s, 30]), gaps: [[60, path.length - 60]] });
}

/** 行き：家 → 車2.5km → 宇都宮駅（駐車・歩く・ホームで待つ 約10分）→ 新幹線 → 東京駅で乗り換え → 丸ノ内線 → 虎ノ門 */
export function commuteToTokyo(): Scenario {
  const sim = new Sim('2026-12-01T06:30:00+09:00', 31).stay(COMMUTE_HOME, 20);
  const road = new Path(COMMUTE_ROAD);
  const sh = SHINKANSEN_UTSUNOMIYA_TOKYO;
  sim
    .ride(road, { kmh: 40, stops: sim.signals(0, road.length, 500, 0.5, [20, 50]) })
    .stay(STATION_PARKING, 1, 60)
    .walk(STATION_PARKING, sh.pos(0))
    // ホームで待つ間は、動かないので点が来ない
    .stay(sh.pos(0), 6, 360);
  rideShinkansen(sim, sh);
  sim.walk(sh.pos(sh.length), MARUNOUCHI.pos(0)).stay(MARUNOUCHI.pos(0), 3, 180);
  rideSubway(sim, MARUNOUCHI);
  sim.walk(MARUNOUCHI.pos(MARUNOUCHI.length), OFFICE).stay(OFFICE, 30);
  return { name: '東京への通勤（行き：車→新幹線→地下鉄）', expect: { car: 1, train: 1 }, points: sim.points, info: { roadM: road.length } };
}

/** 帰り：虎ノ門 → 丸ノ内線 → 東京駅 → 新幹線 → 宇都宮駅（歩いて駐車場へ）→ 車2.5km → 家 */
export function commuteFromTokyo(): Scenario {
  const sim = new Sim('2026-12-01T18:00:00+09:00', 32).stay(OFFICE, 20);
  const road = new Path([...COMMUTE_ROAD].reverse());
  const sh = SHINKANSEN_UTSUNOMIYA_TOKYO;
  const m = MARUNOUCHI;
  sim.walk(OFFICE, m.pos(m.length)).stay(m.pos(m.length), 3, 180);
  rideSubway(sim, m, true);
  sim.walk(m.pos(0), sh.pos(sh.length)).stay(sh.pos(sh.length), 8, 480);
  rideShinkansen(sim, sh, true);
  sim.walk(sh.pos(0), STATION_PARKING).stay(STATION_PARKING, 1, 60);
  sim.ride(road, { kmh: 40, stops: sim.signals(0, road.length, 500, 0.5, [20, 50]) }).stay(COMMUTE_HOME, 30);
  return { name: '東京への通勤（帰り：地下鉄→新幹線→車）', expect: { car: 1, train: 1 }, points: sim.points, info: { roadM: road.length } };
}

/** 駅前の渋滞（時速5〜9kmが3分）を通る車の運転。駅の前で運転を切らない */
export function carThroughStationJam(): Scenario {
  const from: P = [36.5555, 139.8715];
  const to: P = [36.5640, 139.9150];
  // 宇都宮駅の西口の前（駅から300m以内）を通る
  const road = new Path([from, [36.5585, 139.8890], [36.5590, 139.8960], [36.5600, 139.9010], to]);
  const jamAt = road.at([36.5590, 139.8960]);
  const sim = new Sim(START, 33).stay(from, 20);
  sim
    .ride(road, { kmh: 40, zones: [[jamAt - 200, jamAt + 150, 7]], stops: sim.signals(0, jamAt - 400, 500, 0.5, [20, 50]) })
    .stay(to, 20);
  return { name: '駅前の渋滞を通る車', expect: { car: 1, train: 0 }, points: sim.points, info: { pathM: road.length } };
}

export const SCENARIOS = [
  rapidTrain,
  shinkansenTokyoOmiya,
  yamanoteOneStop,
  ginzaSubway,
  carToStationThenTrain,
  carBesideShinkansen,
  carBesideLocalLine,
  carAboveSubway,
  trafficJam,
  commuteToTokyo,
  commuteFromTokyo,
  carThroughStationJam,
];
