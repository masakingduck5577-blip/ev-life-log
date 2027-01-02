/**
 * 位置の点の列から「運転」と「止まっていた場所」を見つける。
 * スマホとブラウザで同じコードを使う。計算はスマホの中だけで行う。
 *
 * 決まり（iPhone では移動の種類が取れないので、速さ・時間・線路との重なりで見分ける。値は下の定数）
 * 運転の1回
 * - 時速15km以上の点から始まる（直前の時速8km以上の点までさかのぼる）
 * - 15分間、半径150mの中から出なかったら終わる。遅くても動いていれば続ける（渋滞で切らない）。
 *   終わりは最後に動いた点（そのあと歩きの速さの点だけなら、最後に時速8km以上だった点）
 * - 運転の中で同じ場所に5分以上いたところを「止まって待っていた時間」として数える
 *
 * 車ではない移動（運転が終わったあと、記録した点の列で判断する）。順番は 電車・新幹線・LRT → 自転車など
 * - 線路の上：線路から30m以内（誤差の大きい点は誤差×1.5、最大60m）。高速道路のほうが5m以上近い点は数えない。
 *   線路から外れた所が500mまでなら続いているとみなし、800m以上続いた区間を電車の候補にする
 * - 候補が電車になるのは、次のどれか
 *   新幹線：時速150km以上が30秒以上。または新幹線の線路の上で時速90km以上が30秒以上（東京〜大宮など）
 *   各駅に止まる電車：2km以上で、駅（150m以内）に2回以上止まり、止まった所の75%以上が駅
 *   快速・特急：5km以上・8割以上が線路の上で、時速85km以上が60秒以上、または止まる間隔の平均が4km以上
 *   1駅だけ（2km未満）：運転全体も3km未満、8割以上が線路の上、乗った所・降りた所が駅、駅以外で止まらない
 *   地下鉄：止まり方や速さでは決めない。点の間が300m以上飛んだ所が長さの半分以上で、点の7割以上が駅の近く
 *   （地下では位置が取れない。位置が途切れずに取れていれば、上の道路を走る車）
 * - LRT：道路上で時速50km以上が30秒以上続けば車。専用軌道と停留場での乗降・停車を手がかりにする。
 *   並走する車と区別しにくいときは、短い1駅や途中の信号待ちを含めて「車／LRT」を本人に聞く
 * - 電車の前後の残りは、線路に沿っていれば電車に含める。線路から離れていても、3km未満で、
 *   電車との間で乗り換えていなければ（2分以上止まる・1分以上歩く）電車に含める（駅まで車で来た所は車のまま）
 * - 線路から60m以内が7割以上で、駅に3回以上止まり、止まった所の75%以上が駅の区間も電車（GPS がずれる都心）
 * - 速さが「続いた」とみなすのは、点のすき間が15秒以内のときだけ
 * - 点が飛び飛びでも新幹線と分かるように：誤差50m以内の点どうしで、間が5分以内・1km以上離れた2点の平均の速さが
 *   時速150km以上なら新幹線の証拠にする（新幹線の線路の上なら時速90km以上）
 * 駅での乗り換え：運転の区間の中に、駅から300m以内で1分以上歩いた（0.4〜2.5m/s）か、2分以上ほとんど動かなかった所があれば、
 *   そこで分けてそれぞれ判断する。分けてもどこにも電車がなければ、分けずに元の1つの区間に戻す（駅前の渋滞で運転を切らない）。
 *   分けた部分ごとに迷った移動として聞く（1つの質問に車と電車が混ざらない）
 * 自転車など：時速35km以上が30秒以上続かなかった区間は、車ではない
 *
 * 車ではないと判断した移動は計算に入れず、理由を出す。本人が「車だった」に直せる
 */

import type { LocationPoint } from '@/location/source';

import { center, distanceM, thin, type LatLng } from './geo';
import { motorwayDistanceM, nearestRail, nearestStation, type RailHit } from './rail';

/* ---------- 決まりの値（理由） ---------- */
/** 運転の始まりと続きを見る速さ：時速15km以上（歩きやゆっくりの自転車より速く、街中の運転は含む） */
export const DRIVE_SPEED = 15 / 3.6;
/** 始まりをさかのぼる速さ：時速8km以上（動き出しの加速中の距離を入れるため。歩きより速い） */
const MOVING_SPEED = 8 / 3.6;
/** 始まりをさかのぼるときに、点のすき間がこれ以上なら止める（前の移動とつなげないため） */
const BACKTRACK_GAP_MS = 5 * 60 * 1000;
/** この時間、同じ場所（STAY_RADIUS_M の中）から出なければ運転を区切る（信号・渋滞・短い用事では区切らないため） */
export const TRIP_GAP_MS = 15 * 60 * 1000;
/** 運転の中で、同じ場所にこの時間以上いたら「止まって待っていた」とする（信号待ちより長い） */
const WAIT_MIN_MS = 5 * 60 * 1000;
/** 「同じ場所」とみなす広さ（m）。位置のぶれ（数十m）を同じ場所とみなすため */
const WAIT_RADIUS_M = 100;
/** 誤差がこれより大きい点は使わない（m）。位置が大きくずれた点で距離が増えないように */
const MAX_ACCURACY_M = 50;
/** これより短い移動は数えない（m）。位置のぶれで生まれる見かけの移動を除くため */
const MIN_TRIP_M = 500;
/** 車とみなす速さ：時速35km以上（自転車ではまず続けて出ない速さ。街中の車は時速40km前後で走ることが多いため40kmより下げる） */
const CAR_PROOF_SPEED = 35 / 3.6;
/** その速さが続く時間：30秒以上（下り坂の自転車や、位置のぶれの一瞬を除くため） */
const SUSTAIN_MS = 30 * 1000;
/** 線路の上とみなす距離（m）。GPS のぶれ（10〜20m）と、複線の幅を含む */
const ON_RAIL_M = 30;
/** 各駅に止まる電車とみなす最短の長さ（m）。これより短いのは「1駅だけ」の決まりで見る */
const RAIL_RUN_M = 2000;
/** 線路から外れた点がこの距離までなら、線路の上が続いているとみなす（m）。トンネルや駅で位置がぶれるため */
const RAIL_GAP_M = 500;
/** 駅で乗り降りしたとみなす距離（m）。駅の建物とホームの広さ */
const STATION_M = 200;
/** 新幹線：時速150km以上（車では出ない速さ） */
const SHINKANSEN_SPEED = 150 / 3.6;
/** LRT の道路の上の区間で、車とみなす速さ：時速50km以上（道路の上の LRT は時速40kmまで） */
const LRT_CAR_SPEED = 50 / 3.6;
/** 異なる停留場を結ぶ1駅に限り、通常の500m未満も残す。停留場間の短い区間用 */
const LRT_MIN_TRIP_M = 250;
/** 道路外の軌道を連続してたどった目安。交差・短いカーブだけで断定しない */
const LRT_DEDICATED_M = 400;
/** 電車の区間どうしが、これより短い間で続いていれば1つにまとめる（トンネルなどで線路から外れた所） */
const MERGE_GAP_MS = 3 * 60 * 1000;

/** 速さが続いたとみなす点のすき間の上限（点が来ない間に速かったとはみなさない） */
const MAX_SUSTAIN_GAP_MS = 15 * 1000;
/** 誤差が大きい点を線路の上とみなす最大の距離（m） */
const LOOSE_RAIL_M = 60;
/** 高速道路のほうがこれ以上近いときだけ、線路の上と数えない（m） */
const MOTORWAY_MARGIN_M = 5;
/** 電車の前後の、これより短い残りは電車に含める（m） */
const LEFTOVER_M = 3000;
/** 線路の上の区間の候補にする最短の長さ（m）。2km未満は「止まった所がすべて駅」のときだけ電車 */
const CAND_RUN_M = 800;
/** 新幹線の線路の上で、新幹線とみなす速さ：時速90km以上（側道を走る車では出ない） */
const HS_LINE_SPEED = 90 / 3.6;
/** 駅を通過する電車：線路の上がこの長さ以上続く（m） */
const EXPRESS_RUN_M = 5000;
/** 駅を通過する電車：時速85km以上が60秒以上（線路沿いの一般道の車では出ない） */
const EXPRESS_SPEED = 85 / 3.6;
const EXPRESS_SUSTAIN_MS = 60 * 1000;
/** 駅を通過する電車：止まる間隔の平均がこれ以上（m）。一般道の車は信号で1km前後ごとに止まる */
const EXPRESS_STOP_SPACING_M = 4000;
/** 乗り換えとみなす：2分以上止まる、1分以上歩く */
const TRANSFER_STOP_MS = 2 * 60 * 1000;
const TRANSFER_WALK_MS = 60 * 1000;
/** 乗り換えを探すとき、電車の区間の端から何点ぶん見るか（数分ぶん） */
const TRANSFER_LOOK_POINTS = 40;
/** 2km未満の電車：乗った所・降りた所が駅から何m以内か */
const SHORT_STATION_M = 150;
/** 2km未満の電車とみなすのは、移動全体もこの長さ未満のとき（m）。長い車の移動の一部を電車にしないため */
const SHORT_RANGE_M = 3000;
/** 各駅に止まる電車：止まった所のうち駅の割合。都心は駅が多く、車がたまたま駅の近くで止まることもあるので高めにする */
const LOCAL_STATION_SHARE = 0.75;
/** 地下鉄：点の間がこれ以上飛んでいれば、地下で位置が取れなかった所とみなす（m）。車は5秒ごとに数十m */
const SUBWAY_JUMP_M = 300;
/** 飛び飛びの点で速さを見るとき：2点の間の時間の上限・距離の下限（短い間だと位置の誤差で速く見えるため） */
const SPARSE_MAX_GAP_MS = 5 * 60 * 1000;
const SPARSE_MIN_M = 1000;
/** 飛び飛びの点で速さを見るとき、使う点の誤差の上限（m） */
const SPARSE_MAX_ACC_M = 50;
/** 駅での乗り換えを探す、駅からの距離（m） */
const TRANSFER_STATION_M = 300;
/** 歩きの速さの上限（m/s）。これより遅い点の続きを、駅での乗り換えの候補にする */
const WALK_MAX_SPEED = 2.5;
/**
 * （あとで決める。今は使わない）電車に乗り換える直前の区間だけ、車と認める条件を時速25kmが30秒に緩める。
 * 駅前は道が混んでいて、時速35kmが30秒続かないことがあるため
 */
const PRE_TRAIN_RELAX = false;
const PRE_TRAIN_CAR_SPEED = 25 / 3.6;
const PRE_TRAIN_SUSTAIN_MS = 30 * 1000;

/** 同じ場所とみなす広さ（m）。この中に15分いたら運転を終える */
const STAY_RADIUS_M = 150;

/** 家の推定で「動いている点」を除くための速さ（m/s） */
export const CAR_MIN_SPEED = DRIVE_SPEED;

/** 迷った移動（本人に聞く）：車と判断したが、点のこの割合以上が線路の上 */
const UNSURE_RAIL_SHARE = 0.6;
/** 迷った移動として聞く長さ（m）。短い移動は聞かない */
const UNSURE_MIN_M = 1000;

/** car：車／train：電車（線路の上）／other：車ではない（自転車など） */
export type TripKind = 'car' | 'train' | 'other';

/** 運転の中で止まって待っていたところ */
export type TripWait = { start: number; end: number; place: LatLng; durationMin: number };

export type Trip = {
  /** 始まりの時刻（ミリ秒）を文字にしたもの。答え（車だった など）を覚えるのに使う */
  id: string;
  start: number;
  end: number;
  from: LatLng;
  to: LatLng;
  distanceKm: number;
  maxSpeedKmh: number;
  /** アプリが判断した種類 */
  guess: TripKind;
  /** 本人の直しを入れたあとの種類 */
  kind: TripKind;
  /** 車ではないと判断した理由（画面に出す）。車なら null */
  reason: string | null;
  /**
   * 本人に聞く必要があるか（迷った移動）。車と判断したが、線路の上を長く通った移動。
   * 答えは answers に入り、答えたあとも true のまま（答えたかは answers で見る）
   */
  needsAnswer: boolean;
  /** LRTの候補。違う名前の停留場が両端にあるときだけ、順に表示する */
  lrt?: { stations?: [string, string] };
  /** 同じ道の答えから自動で決めた種類（本人が答えた同じ道で、同じ答えが2回続いたとき）。src/analysis/route-memory.ts */
  autoAnswer?: 'car' | 'transit';
  /** 運転の中で止まって待っていた時間（分）と、その場所 */
  waitMin: number;
  waits: TripWait[];
  path: LatLng[];
};

export type Stop = {
  id: string;
  start: number;
  end: number;
  place: LatLng;
  durationMin: number;
  /** 止まっている間に歩いたか（お迎えの待ち時間と、買い物などを分ける） */
  walked: boolean;
  /** 車で来て、車で出たか */
  byCar: boolean;
  atHome: boolean;
};

const isWalking = (p: LocationPoint) =>
  p.activity === 'walking' || (p.activity === 'unknown' && p.speed >= 0.5 && p.speed < 2.5);

/** 使う点（誤差の大きい点を除く）と、その時刻・速さ */
export type Track = { points: LocationPoint[]; ms: number[]; sp: number[] };

export function toTrack(allPoints: LocationPoint[]): Track {
  // 誤差の大きい点は使わない（誤差が分からない点は使う）
  const points = allPoints.filter((p) => p.accuracy < 0 || p.accuracy <= MAX_ACCURACY_M);
  const ms = points.map((p) => Date.parse(p.t));
  return { points, ms, sp: speeds(points, ms) };
}

/** 運転の区間（点の番号 s〜e）を見つける */
export function findDriveRanges(track: Track): [number, number][] {
  const { ms, sp } = track;
  const ranges: [number, number][] = [];
  let i = 0;
  let prevEnd = -1;
  while (i < ms.length) {
    // 時速15km以上の点から始める
    if (sp[i] < DRIVE_SPEED) {
      i++;
      continue;
    }
    // 始まりは、その直前の動き出し（時速8km以上）までさかのぼる
    let s = i;
    while (s > prevEnd + 1 && sp[s - 1] >= MOVING_SPEED && ms[s] - ms[s - 1] < BACKTRACK_GAP_MS) s--;
    // 終わり：15分間、半径150m以内から出なかったところ（遅くても動いていれば続ける＝渋滞で切らない）。
    // 終わりの地点・時刻は、最後に動いた点
    let lastMove = i;
    let anchor = i;
    let j = i + 1;
    for (; j < ms.length; j++) {
      if (ms[j] - ms[lastMove] >= TRIP_GAP_MS) break;
      if (distanceM(track.points[anchor], track.points[j]) > STAY_RADIUS_M) {
        anchor = j;
        lastMove = j;
      }
    }
    // 最後に動いた点のあと、歩きの速さの点だけなら、運転の終わりを最後に速かった点まで戻す
    let end = lastMove;
    while (end > i && sp[end] < MOVING_SPEED) end--;
    ranges.push([s, end]);
    prevEnd = Math.max(end, lastMove);
    i = prevEnd + 1;
  }
  return ranges;
}

/** 点の番号 s〜e の区間を、1つの移動にまとめる（短すぎれば null） */
export function makeTrip(
  track: Track,
  s: number,
  e: number,
  guess: TripKind,
  reason: string | null,
  answers: Record<string, 'car' | 'transit'>,
  unsure = false,
  lrt?: Trip['lrt'],
): Trip | null {
  const { points, ms, sp } = track;
  const seg = points.slice(s, e + 1);
  const waits = findWaits(seg, ms.slice(s, e + 1));
  // 止まって待っていた間の位置のぶれは、距離に入れない
  const inWait = (t: number) => waits.some((w) => t >= w.start && t <= w.end);
  let dist = 0;
  for (let k = 1; k < seg.length; k++) {
    if (inWait(ms[s + k - 1]) && inWait(ms[s + k])) continue;
    dist += distanceM(seg[k - 1], seg[k]);
  }
  if (dist < (lrt?.stations ? LRT_MIN_TRIP_M : MIN_TRIP_M)) return null;
  let max = 0;
  for (let k = s; k <= e; k++) max = Math.max(max, sp[k]);
  const id = String(ms[s]);
  // 本人の答え：「車だった」は車、「車ではない」は電車にする
  const kind: TripKind = answers[id] === 'car' ? 'car' : answers[id] === 'transit' ? 'train' : guess;
  return {
    id,
    start: ms[s],
    end: ms[e],
    from: seg[0],
    to: seg[seg.length - 1],
    distanceKm: dist / 1000,
    maxSpeedKmh: max * 3.6,
    guess,
    kind,
    reason,
    needsAnswer: unsure,
    lrt,
    waitMin: waits.reduce((sum, w) => sum + w.durationMin, 0),
    waits,
    path: thin(seg),
  };
}

/** 同じ場所（100m以内）に5分以上いたところ。止まっていると点が来ないので、点のすき間も含めて数える */
function findWaits(seg: LocationPoint[], ms: number[]): TripWait[] {
  const out: TripWait[] = [];
  let a = 0;
  while (a < seg.length) {
    let b = a;
    while (b + 1 < seg.length && distanceM(seg[a], seg[b + 1]) <= WAIT_RADIUS_M) b++;
    if (ms[b] - ms[a] >= WAIT_MIN_MS) {
      out.push({ start: ms[a], end: ms[b], place: center(seg.slice(a, b + 1)), durationMin: (ms[b] - ms[a]) / 60000 });
      a = b + 1;
    } else {
      a++;
    }
  }
  return out;
}

export function detectTrips(
  allPoints: LocationPoint[],
  answers: Record<string, 'car' | 'transit'> = {},
): Trip[] {
  const track = toTrack(allPoints);
  const trips: Trip[] = [];
  for (const [s, e] of findDriveRanges(track)) {
    for (const piece of classifyWithTransfers(track, s, e)) {
      const trip = makeTrip(track, piece.s, piece.e, piece.kind, piece.reason, answers, piece.unsure, piece.lrt);
      if (trip) trips.push(trip);
    }
  }
  return trips;
}

/** unsure：迷った（車と判断したが、線路の上を長く通った） */
type Piece = { s: number; e: number; kind: TripKind; reason: string | null; unsure?: boolean; lrt?: Trip['lrt'] };

/**
 * 駅での乗り換えで分けてから判断する。分けた部分のどこにも電車がなければ、分けずに元の1つの区間で判断する
 * （駅前の渋滞や、駅の近くの信号待ちで運転を切らないため）
 */
export function classifyWithTransfers(track: Track, s: number, e: number): Piece[] {
  const cuts = findStationTransfers(track, s, e);
  if (!cuts.length) return classifyRange(track, s, e);
  const parts: [number, number][] = [];
  let cur = s;
  for (const [a, b] of cuts) {
    if (a - 1 > cur) parts.push([cur, a - 1]);
    cur = b + 1;
  }
  if (e > cur) parts.push([cur, e]);
  const pieces = parts.flatMap(([a, b]) => classifyRange(track, a, b));
  if (!pieces.some((p) => p.kind === 'train' || p.lrt?.stations)) return classifyRange(track, s, e);
  if (PRE_TRAIN_RELAX) {
    // 電車の直前の「車ではない」区間は、時速25kmが30秒続いていれば車にする（今は使わない）
    for (let i = 0; i + 1 < pieces.length; i++) {
      const p = pieces[i];
      if (p.kind === 'other' && pieces[i + 1].kind === 'train' && sustained(track, p.s, p.e, PRE_TRAIN_CAR_SPEED, PRE_TRAIN_SUSTAIN_MS)) {
        pieces[i] = { ...p, kind: 'car', reason: null };
      }
    }
  }
  return pieces;
}

/** 駅（300m以内）で乗り換えた所：歩きの速さより遅い点の続きで、1分以上歩いたか、2分以上ほとんど動かなかった所（点の番号の範囲） */
function findStationTransfers(track: Track, s: number, e: number): [number, number][] {
  const { points, sp } = track;
  const out: [number, number][] = [];
  const slowAtStation = (k: number) => sp[k] < WALK_MAX_SPEED && stationDistanceM(points[k]) <= TRANSFER_STATION_M;
  let k = s + 1;
  while (k < e) {
    if (!slowAtStation(k)) {
      k++;
      continue;
    }
    let j = k;
    while (j + 1 < e && slowAtStation(j + 1)) j++;
    if (hasTransfer(track, k - 1, j + 1)) out.push([k, j]);
    k = j + 1;
  }
  return out;
}

/** 1回の運転を、電車の区間と車（または車ではない）の区間に分ける。順番は 新幹線・電車・LRT → 自転車など */
export function classifyRange(track: Track, s: number, e: number): Piece[] {
  // 電車・新幹線・LRT：線路の上が800m以上続いた区間と、時速150km以上が続いた区間を候補にする。
  // 重なる区間や、すぐ続く区間は1つにまとめてから判断する（LRT の道路の上で速く走っていれば車）
  const hits = track.points.slice(s, e + 1).map((p) => railHit(p));
  const fast = shinkansenRange(track, s, e);
  if (!fast) {
    const lrt = classifyLrt(track, s, e, hits);
    if (lrt) return [lrt];
  }
  const candidates = findRailRanges(track, s, e, hits);
  if (fast) candidates.push(fast);
  const trains = mergeRanges(track, candidates)
    .map(([a, b]) => judgeRailRange(track, a, b, lengthM(track, s, e)))
    .filter((r): r is RailRun => r != null);

  const pieces: Piece[] = [];
  let cursor = s;
  for (const run of trains) {
    if (run.s > cursor) pieces.push(...carOrOther(track, cursor, run.s - 1));
    pieces.push({ s: run.s, e: run.e, kind: 'train', reason: run.reason });
    cursor = run.e + 1;
  }
  if (cursor <= e) pieces.push(...carOrOther(track, cursor, e));
  // 電車の前後の残り（駅に近づく・離れる所で線路から少し外れた点）は、電車に含める。
  // ただし、電車との間で乗り換えた（2分以上止まった・1分以上歩いた）残りは、別の移動（駅まで車で来た など）として残す
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (p.kind === 'train') continue;
    const prevTrain = pieces[i - 1]?.kind === 'train' ? pieces[i - 1] : null;
    const nextTrain = pieces[i + 1]?.kind === 'train' ? pieces[i + 1] : null;
    if (!prevTrain && !nextTrain) continue;
    const len = lengthM(track, p.s, p.e);
    const near = track.points.slice(p.s, p.e + 1).filter((q) => railHit(q, true)).length;
    // 線路に沿っている残りは電車（電車との間で1分以上歩いていれば、乗り換えなので別の移動）
    const walkedPrev = prevTrain != null && hasTransfer(track, Math.max(prevTrain.s, prevTrain.e - TRANSFER_LOOK_POINTS), p.s + 6, true);
    const walkedNext = nextTrain != null && hasTransfer(track, p.e - 6, Math.min(nextTrain.e, nextTrain.s + TRANSFER_LOOK_POINTS), true);
    if (near >= (p.e - p.s + 1) * 0.6 && !walkedPrev && !walkedNext) {
      p.kind = 'train';
      p.reason = (prevTrain ?? nextTrain)!.reason;
      continue;
    }
    // 線路から離れた残りは、短くて、電車との間で乗り換えていない（2分以上止まる・1分以上歩く）ときだけ電車に含める。
    // 電車の区間の始まり・終わりには、駅まで来た車の最後の数百mが入ることがあるので、電車の側も数分ぶん見る
    const transfer =
      (prevTrain != null && hasTransfer(track, Math.max(prevTrain.s, prevTrain.e - TRANSFER_LOOK_POINTS), p.s + 6)) ||
      (nextTrain != null && hasTransfer(track, p.e - 6, Math.min(nextTrain.e, nextTrain.s + TRANSFER_LOOK_POINTS)));
    if (!transfer && len < LEFTOVER_M) {
      p.kind = 'train';
      p.reason = (prevTrain ?? nextTrain)!.reason;
    }
  }
  // 続いた電車の区間をまとめる
  const merged: Piece[] = [];
  for (const p of pieces) {
    const last = merged[merged.length - 1];
    if (last && last.kind === 'train' && p.kind === 'train') last.e = p.e;
    else merged.push({ ...p });
  }
  // 線路から60m以内が多く、駅に3回以上止まった区間は電車（GPS が大きくずれる都心の電車）。
  // ただし地下鉄の線路が多い区間は除く（位置が途切れずに取れていれば、上の道路を走る車）
  return merged.map((p) => {
    if (p.kind === 'train') return p;
    const n = p.e - p.s + 1;
    const hits = track.points.slice(p.s, p.e + 1).map((q) => railHit(q, true)).filter((h) => h != null);
    const near = hits.length;
    const subway = hits.filter((h) => h.kind === 'subway').length > near / 2;
    const ev = stopEvidence(track, p.s, p.e);
    if (!subway && near >= n * 0.7 && ev.atStation >= 3 && ev.atStation >= ev.stops * LOCAL_STATION_SHARE) {
      return { ...p, kind: 'train' as TripKind, reason: '電車と判断しました（線路の近くを通り、駅で止まっていました）' };
    }
    // 迷った移動：車と判断したが、1km以上で、点の6割以上が線路の上（電車の条件には足りない）。本人に聞く
    if (p.kind === 'car') {
      const onRail = track.points.slice(p.s, p.e + 1).filter((q) => railHit(q) != null).length;
      if (onRail >= n * UNSURE_RAIL_SHARE && lengthM(track, p.s, p.e) >= UNSURE_MIN_M) return { ...p, unsure: true };
    }
    return p;
  });
}

/** 自転車など：時速35km以上が30秒以上続かなかった区間は、車ではない */
function carOrOther(track: Track, s: number, e: number): Piece[] {
  if (sustained(track, s, e, CAR_PROOF_SPEED, SUSTAIN_MS)) return [{ s, e, kind: 'car', reason: null }];
  return [{ s, e, kind: 'other', reason: `車ではないと判断しました（最高 時速${Math.round(maxSpeedKmh(track, s, e))}km）` }];
}

type RailRun = { s: number; e: number; reason: string };

/** 点が線路の上か。誤差の大きい点ほど広く見る（30〜60m）。高速道路のほうが近いときだけ外す */
function railHit(p: LocationPoint, loose = false) {
  const hit = nearestRail(p);
  if (!hit) return null;
  const acc = p.accuracy > 0 ? p.accuracy : 0;
  const limit = loose ? LOOSE_RAIL_M : Math.min(LOOSE_RAIL_M, Math.max(ON_RAIL_M, acc * 1.5));
  if (hit.distanceM > limit) return null;
  return motorwayDistanceM(p) + MOTORWAY_MARGIN_M < hit.distanceM ? null : hit;
}

/** 点の番号 a〜b の間で乗り換えたか：2分以上止まった（点が来ない・ほとんど動かない）、または1分以上歩いた */
function hasTransfer(track: Track, a: number, b: number, walkOnly = false): boolean {
  const { points, ms, sp } = track;
  a = Math.max(0, a);
  b = Math.min(points.length - 1, b);
  let walk = 0;
  for (let k = a + 1; k <= b; k++) {
    const dt = ms[k] - ms[k - 1];
    if (!walkOnly && dt >= TRANSFER_STOP_MS && distanceM(points[k - 1], points[k]) < 200) return true;
    if (sp[k] >= 0.4 && sp[k] < 2.5 && dt < 60000) {
      walk += dt;
      if (walk >= TRANSFER_WALK_MS) return true;
    } else if (sp[k] >= 2.5) {
      walk = 0;
    }
  }
  // ほとんど動かずに2分以上
  if (walkOnly) return false;
  for (let k = a; k <= b; k++) {
    let j = k;
    while (j + 1 <= b && distanceM(points[k], points[j + 1]) < 50) j++;
    if (ms[j] - ms[k] >= TRANSFER_STOP_MS) return true;
  }
  return false;
}

/** いちばん近い駅または停留場までの距離（m）。近くになければ Infinity */
function stationDistanceM(p: LocationPoint): number {
  return Math.min(nearestStation(p, 'rail')?.distanceM ?? Infinity, nearestStation(p, 'tram')?.distanceM ?? Infinity);
}

/** 止まった所の数と、そのうち駅（150m以内・線路の上）だった数。区間の前後1点も見る */
function stopEvidence(track: Track, s: number, e: number, tramStops?: Set<string>): { stops: number; atStation: number } {
  const { points, ms, sp } = track;
  const a = Math.max(0, s - 1);
  const b = Math.min(points.length - 1, e + 1);
  let stops = 0;
  let atStation = 0;
  let k = a;
  while (k <= b) {
    let j = k;
    while (j + 1 <= b && sp[j + 1] < 1.5 && distanceM(points[k], points[j + 1]) < 100) j++;
    let dur = ms[j] - ms[k];
    if (j + 1 <= b && distanceM(points[j], points[j + 1]) < 120) dur += ms[j + 1] - ms[j] > 8000 ? ms[j + 1] - ms[j] : 0;
    if (dur >= 12000 && dur <= 240000) {
      stops++;
      const st = stationDistanceM(points[j]);
      if (st <= 150) atStation++;
      if (tramStops) {
        const tram = nearestStation(points[j], 'tram');
        if (tram?.name && tram.distanceM <= SHORT_STATION_M) tramStops.add(tram.name);
      }
    }
    k = j + 1;
  }
  return { stops, atStation };
}

function lengthM(track: Track, s: number, e: number): number {
  let length = 0;
  for (let m = s + 1; m <= e; m++) length += distanceM(track.points[m - 1], track.points[m]);
  return length;
}

const isLrt = (h: RailHit | null): h is RailHit => h?.kind === 'tram' || h?.kind === 'light_rail';

/** 道路外という印だけでは、並走する車も拾う。軌道のすぐそばで連続して動いた距離を見る。 */
function followsDedicatedTrack(track: Track, s: number, hits: (RailHit | null)[]): boolean {
  const close = (h: RailHit | null) => isLrt(h) && !h.onStreet && h.distanceM <= 15;
  let run = 0;
  for (let i = 1; i < hits.length; i++) {
    const k = s + i;
    const d = distanceM(track.points[k - 1], track.points[k]);
    if (close(hits[i - 1]) && close(hits[i]) && d <= 150 && track.ms[k] - track.ms[k - 1] <= MAX_SUSTAIN_GAP_MS) {
      run += d;
      if (run >= LRT_DEDICATED_M) return true;
    } else {
      run = 0;
    }
  }
  return false;
}

/** LRTは途中で信号にも止まる。線路・停留場に沿うが確証のない区間は、車かLRTかを本人に聞く。 */
function classifyLrt(track: Track, s: number, e: number, hits: (RailHit | null)[]): Piece | null {
  const tram = hits.filter(isLrt);
  if (tram.length < 5 || tram.length < hits.length * UNSURE_RAIL_SHARE) return null;
  const fallback = carOrOther(track, s, e)[0];
  const street = tram.filter((h) => h.onStreet).length > tram.length / 2;
  if (street && sustained(track, s, e, LRT_CAR_SPEED, SUSTAIN_MS)) return fallback;

  const from = nearestStation(track.points[s], 'tram');
  let to = nearestStation(track.points[e], 'tram');
  // 運転の終点は半径150mの中に入った最初の点。停留場の少し手前なら、
  // 直後に同じ停留場まで近づいた記録を使う（距離・時刻は変えない）。
  if (to?.name && to.distanceM > SHORT_STATION_M) {
    for (let i = e + 1; i < track.points.length && track.ms[i] - track.ms[e] <= MAX_SUSTAIN_GAP_MS; i++) {
      if (distanceM(track.points[e], track.points[i]) > STAY_RADIUS_M) break;
      const next = nearestStation(track.points[i], 'tram');
      if (next?.name === to.name && next.distanceM <= SHORT_STATION_M) {
        to = next;
        break;
      }
    }
  }
  const lrt: NonNullable<Trip['lrt']> = {};
  if (from?.name && to?.name && from.name !== to.name && from.distanceM <= SHORT_STATION_M && to.distanceM <= SHORT_STATION_M) {
    lrt.stations = [from.name, to.name];
  }
  // 同じ停留場で何度も信号待ちした場合を、複数の停留場に停車した証拠にしない。
  const tramStops = new Set<string>();
  const ev = stopEvidence(track, s, e, tramStops);
  const dedicated = followsDedicatedTrack(track, s, hits);
  const regularStops = tramStops.size >= 2 && tramStops.size >= ev.stops * LOCAL_STATION_SHARE;
  const oneStop = lrt.stations && dedicated && ev.stops === ev.atStation;
  if (tram.length >= hits.length * 0.8 && (regularStops || oneStop)) {
    const reason = oneStop ? 'LRTの専用軌道と停留場を通りました' : 'LRTの線路に沿って複数の停留場で止まりました';
    return { s, e, kind: 'train', reason, lrt };
  }
  // 短い1駅でも、自転車のように低速でも、停留場間の移動なら確認対象にする。
  if (lrt.stations || tramStops.size > 0 || dedicated || (fallback.kind === 'car' && lengthM(track, s, e) >= UNSURE_MIN_M)) {
    return { ...fallback, lrt, unsure: true };
  }
  return fallback;
}

/** 線路の上の点が800m以上続いた区間（点の番号の範囲）。線路から外れた所が500mまでなら続いているとみなす */
function findRailRanges(track: Track, s: number, e: number, onRail: (RailHit | null)[]): [number, number][] {
  const { points } = track;
  const ranges: [number, number][] = [];
  let k = s;
  while (k <= e) {
    if (!onRail[k - s]) {
      k++;
      continue;
    }
    // 線路の上が続く区間（外れた点が200mまでなら続いているとみなす）
    const start = k;
    let last = k;
    let off = 0;
    for (let j = k + 1; j <= e; j++) {
      if (onRail[j - s]) {
        last = j;
        off = 0;
      } else {
        off += distanceM(points[j - 1], points[j]);
        if (off > RAIL_GAP_M) break;
      }
    }
    if (lengthM(track, start, last) >= CAND_RUN_M) ranges.push([start, last]);
    k = last + 1;
  }
  return ranges;
}

/** 重なる区間や、3分以内に続く区間を1つにまとめる */
function mergeRanges(track: Track, ranges: [number, number][]): [number, number][] {
  const sorted = [...ranges].sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && (r[0] <= last[1] + 1 || track.ms[r[0]] - track.ms[last[1]] <= MERGE_GAP_MS)) {
      last[1] = Math.max(last[1], r[1]);
    } else {
      out.push([r[0], r[1]]);
    }
  }
  return out;
}

/** 線路の上の区間が電車か（LRT の道路の上の区間で速く走っていれば車）。電車なら理由をつけて返す */
function judgeRailRange(track: Track, s: number, e: number, rangeLen = Infinity): RailRun | null {
  const near = track.points.slice(s, e + 1).map((q) => railHit(q)).filter((h) => h != null);
  const majority = (f: (h: (typeof near)[number]) => boolean) => near.filter(f).length > near.length / 2;
  const onStreet = majority((h) => h.onStreet);
  const tram = majority((h) => h.kind === 'tram' || h.kind === 'light_rail');
  const shinkansen = sustained(track, s, e, SHINKANSEN_SPEED, SUSTAIN_MS) || sparseFast(track, s, e, SHINKANSEN_SPEED) != null;
  // LRT：道路の上の区間で、時速50km以上が30秒以上続いていれば車（道路の上の LRT は時速40kmまで）
  if (!shinkansen && onStreet && sustained(track, s, e, LRT_CAR_SPEED, SUSTAIN_MS)) return null;
  const len = lengthM(track, s, e);
  const pts = track.points.slice(s, e + 1);
  const strictRatio = pts.filter((q) => railHit(q)).length / pts.length;
  const highspeedLine = majority((h) => h.highspeed);
  // 新幹線の線路の上で、時速90km以上が30秒以上（東京〜大宮のように150kmを出さない区間。側道の車は90kmを出さない）
  const shinkansenLine =
    highspeedLine && (sustained(track, s, e, HS_LINE_SPEED, SUSTAIN_MS) || sparseFast(track, s, e, HS_LINE_SPEED, true) != null);
  let ok = shinkansen || shinkansenLine;
  if (!ok) {
    const ev = stopEvidence(track, s, e);
    const subway = majority((h) => h.kind === 'subway');
    const nearSt = pts.filter((q) => { const st = nearestStation(q, 'rail'); return st != null && st.distanceM <= 200; }).length;
    // 地下鉄：位置が駅の近くでしか取れていない（地下鉄の上の道路の車は、位置が途切れずに取れる）。
    // 点の間が300m以上飛んでいる所が長さの半分以上あり、取れた点の7割以上が駅から200m以内
    let jumpM = 0;
    for (let k = s + 1; k <= e; k++) {
      const d = distanceM(track.points[k - 1], track.points[k]);
      if (d >= SUBWAY_JUMP_M) jumpM += d;
    }
    const sparseAtStations = subway && jumpM >= len * 0.5 && nearSt >= pts.length * 0.7;
    // 各駅に止まる電車：止まった所の75%以上が駅で、駅に2回以上（電車は駅でしか止まらない。車は信号で止まる）
    const local = len >= RAIL_RUN_M && ev.atStation >= 2 && ev.atStation >= ev.stops * LOCAL_STATION_SHARE;
    // 駅を通過する電車（快速・特急）：線路の上がほぼ続き、道路の車では出ない速さ、または止まる間隔が長い
    const longOnRail = len >= EXPRESS_RUN_M && strictRatio >= 0.8;
    const expressFast = longOnRail && sustained(track, s, e, EXPRESS_SPEED, EXPRESS_SUSTAIN_MS);
    const expressSparse = longOnRail && ev.atStation >= 1 && len / Math.max(1, ev.stops) >= EXPRESS_STOP_SPACING_M;
    // 2km未満の電車：線路の上がほぼ続き、始まりと終わりがどちらも駅（150m以内）で、途中で駅以外に止まっていない
    const atSt = (q: LocationPoint) => stationDistanceM(q) <= SHORT_STATION_M;
    const short =
      len < RAIL_RUN_M && rangeLen < SHORT_RANGE_M && strictRatio >= 0.8 && atSt(pts[0]) && atSt(pts[pts.length - 1]) && ev.stops === ev.atStation;
    // 地下鉄の線路では、止まり方や速さでは決めない（都心は駅が多く、信号で止まった所も駅の近くになるため）。
    // 地下では位置が取れないので、位置が途切れずに取れていれば、上の道路を走る車とみなす
    ok = sparseAtStations || (!subway && (local || expressFast || expressSparse || short));
  }
  if (!ok) return null;
  const what = shinkansen || shinkansenLine ? '新幹線' : tram ? 'LRT' : '電車';
  const km = (len / 1000).toFixed(1);
  const from = nearestStation(track.points[s], tram ? 'tram' : 'rail');
  const to = nearestStation(track.points[e], tram ? 'tram' : 'rail');
  const sure = from != null && to != null && from.distanceM <= STATION_M && to.distanceM <= STATION_M;
  const where = near.length ? `線路の上を${km}km` : `${km}km`;
  const reason = sure
    ? `電車と判断しました（${what}・${where}、${from.name}〜${to.name}）`
    : `電車と判断しました（${what}・${where}。駅での乗り降りは確かめられません）`;
  return { s, e, reason };
}

/**
 * 飛び飛びの点での速さの証拠：誤差50m以内の点どうしで、間が5分以内・1km以上離れた2点の平均の速さが speed 以上。
 * onHs なら、2点とも新幹線の線路の上のときだけ数える。証拠になった最初と最後の点の番号を返す
 */
function sparseFast(track: Track, s: number, e: number, speed: number, onHs = false): [number, number] | null {
  const { points, ms } = track;
  const good = (p: LocationPoint) => p.accuracy <= SPARSE_MAX_ACC_M && (!onHs || railHit(p, true)?.highspeed === true);
  let first = -1;
  let last = -1;
  let prev = -1;
  for (let k = s; k <= e; k++) {
    if (!good(points[k])) continue;
    if (prev >= 0) {
      const dt = ms[k] - ms[prev];
      const d = distanceM(points[prev], points[k]);
      if (dt > 0 && dt <= SPARSE_MAX_GAP_MS && d >= SPARSE_MIN_M && d / (dt / 1000) >= speed) {
        if (first < 0) first = prev;
        last = k;
      }
    }
    prev = k;
  }
  return first >= 0 ? [first, last] : null;
}

/** 時速150km以上が30秒以上続いた区間（または飛び飛びの点で時速150km以上だった区間）を、前後の動いている間（時速15km以上）まで広げたもの */
function shinkansenRange(track: Track, s: number, e: number): [number, number] | null {
  const { sp, ms } = track;
  let a: number;
  let b: number;
  if (sustained(track, s, e, SHINKANSEN_SPEED, SUSTAIN_MS)) {
    a = s;
    while (a <= e && sp[a] < SHINKANSEN_SPEED) a++;
    b = e;
    while (b >= s && sp[b] < SHINKANSEN_SPEED) b--;
  } else {
    const sparse = sparseFast(track, s, e, SHINKANSEN_SPEED);
    if (!sparse) return null;
    [a, b] = sparse;
  }
  while (a > s && sp[a - 1] >= DRIVE_SPEED && ms[a] - ms[a - 1] < BACKTRACK_GAP_MS) a--;
  while (b < e && sp[b + 1] >= DRIVE_SPEED && ms[b + 1] - ms[b] < BACKTRACK_GAP_MS) b++;
  return [a, b];
}

/** 点の番号 s〜e の中で、speed 以上が続けて ms 以上あったか */
export function sustained(track: Track, s: number, e: number, speed: number, ms: number): boolean {
  let runStart = -1;
  for (let k = s; k <= e; k++) {
    const contiguous = k > s && track.ms[k] - track.ms[k - 1] <= MAX_SUSTAIN_GAP_MS;
    if (track.sp[k] >= speed) {
      if (runStart < 0 || !contiguous) runStart = k;
      if (track.ms[k] - track.ms[runStart] >= ms) return true;
    } else {
      runStart = -1;
    }
  }
  return false;
}

function maxSpeedKmh(track: Track, s: number, e: number): number {
  let max = 0;
  for (let k = s; k <= e; k++) max = Math.max(max, track.sp[k]);
  return max * 3.6;
}

/** 点ごとの速さ（m/s）。スマホが速さを出さなかった点は、前の点との距離と時間から出す */
function speeds(points: LocationPoint[], ms: number[]): number[] {
  return points.map((p, i) => {
    if (p.speed >= 0) return p.speed;
    if (i === 0 || ms[i] <= ms[i - 1]) return 0;
    return distanceM(points[i - 1], p) / ((ms[i] - ms[i - 1]) / 1000);
  });
}

/** 移動と移動の間の「止まっていた場所」 */
export function detectStops(points: LocationPoint[], trips: Trip[], home: LatLng | null, until: number): Stop[] {
  const stops: Stop[] = [];
  const ms = points.map((p) => Date.parse(p.t));
  for (let i = 0; i < trips.length; i++) {
    const arrive = trips[i];
    const leave = trips[i + 1];
    const start = arrive.end;
    const end = leave ? leave.start : Math.max(until, start);
    let walked = false;
    for (let k = 0; k < points.length; k++) {
      if (ms[k] > start && ms[k] < end && isWalking(points[k])) {
        walked = true;
        break;
      }
    }
    stops.push({
      id: String(start),
      start,
      end,
      place: arrive.to,
      durationMin: (end - start) / 60000,
      walked,
      byCar: arrive.kind === 'car' && (!leave || leave.kind === 'car'),
      atHome: home != null && distanceM(arrive.to, home) < 300,
    });
  }
  return stops;
}

export type HomeCandidate = LatLng & {
  /** 夜にいた日数 */
  nights: number;
  /** 止まっていた時間の合計（分）。夜以外の候補で使う */
  minutes?: number;
};

/** 家の候補どうしは、これより離れている */
const HOME_APART_M = 300;

/**
 * 家の候補：夜（20時〜翌7時）に止まっていた場所を、夜にいた日数の多い順に、最大 max か所。
 * 約100m四方のます目で数え、いちばん多います目から300m以内の点をまとめて1か所にする。
 */
export function estimateHomeCandidates(points: LocationPoint[], max = 3): HomeCandidate[] {
  let rest: { p: LocationPoint; night: number }[] = [];
  for (const p of points) {
    if (p.activity === 'walking' || p.speed >= CAR_MIN_SPEED) continue;
    const jst = Date.parse(p.t) + 9 * 3600000;
    const hour = new Date(jst).getUTCHours();
    if (hour >= 7 && hour < 20) continue;
    // 0〜7時は前の日の夜として数える
    rest.push({ p, night: Math.floor((jst - 7 * 3600000) / 86400000) });
  }
  // まず夜にいた場所をまとめ（多めに作る）、そのあと「夜にいた日数」の多い順に並べる。
  // 点の数では決めない：iPhone は動かないと位置を知らせないので、家にいる夜は点が少なく、
  // 店の中などで一晩過ごすと、位置のぶれで点が増えて家を上回ってしまうため
  const found: (HomeCandidate & { points: number })[] = [];
  while (found.length < max * 2 && rest.length >= 3) {
    const cells = new Map<string, LocationPoint[]>();
    for (const { p } of rest) {
      const key = `${p.lat.toFixed(3)},${p.lng.toFixed(3)}`;
      const list = cells.get(key) ?? [];
      list.push(p);
      cells.set(key, list);
    }
    let best: LocationPoint[] = [];
    for (const list of cells.values()) if (list.length > best.length) best = list;
    if (best.length < 3) break;
    const c = center(best);
    const near = rest.filter((r) => distanceM(r.p, c) < HOME_APART_M);
    found.push({ ...center(near.map((r) => r.p)), nights: new Set(near.map((r) => r.night)).size, points: near.length });
    rest = rest.filter((r) => distanceM(r.p, c) >= HOME_APART_M);
  }
  return found
    .sort((x, y) => y.nights - x.nights || y.points - x.points)
    .slice(0, max)
    .map(({ points: _points, ...c }) => c);
}

/**
 * 夜以外に長く止まっていた場所を、家の候補に足す（夜の候補が少なく、家が違うときに選べるように）。
 * 止まっていた時間の合計が長い順。今の候補から300m以内の場所は足さない。
 */
export function addStopCandidates(candidates: HomeCandidate[], stops: Stop[], max = 4): HomeCandidate[] {
  const places: { at: LatLng; minutes: number }[] = [];
  for (const s of stops) {
    const near = places.find((p) => distanceM(p.at, s.place) < HOME_APART_M);
    if (near) near.minutes += s.durationMin;
    else places.push({ at: s.place, minutes: s.durationMin });
  }
  const out = [...candidates];
  for (const p of places.sort((a, b) => b.minutes - a.minutes)) {
    if (out.length >= max) break;
    if (p.minutes < 30 || out.some((c) => distanceM(c, p.at) < HOME_APART_M)) continue;
    out.push({ lat: p.at.lat, lng: p.at.lng, nights: 0, minutes: p.minutes });
  }
  return out;
}

/** 家の推定：候補のうち、夜に止まっていた点がいちばん多い場所 */
export function estimateHome(points: LocationPoint[]): LatLng | null {
  const [best] = estimateHomeCandidates(points, 1);
  return best ? { lat: best.lat, lng: best.lng } : null;
}
