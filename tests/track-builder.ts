/**
 * 判定のテスト用に、OSM の線路・高速道路の上をたどる架空の移動（位置の点の列）を作る。
 * 線は assets/geo/tiles/ のデータ（© OpenStreetMap contributors, ODbL）を使う。
 * 乱数は決まった種から作るので、毎回同じ点の列になる。
 */

import { GEO_TILES, TILE_DEG } from '../src/analysis/geo-tiles';
import { decodePolyline } from '../src/analysis/rail';
import type { LocationPoint } from '../src/location/source';

export type P = [number, number];
type Line = { k: string; hs: boolean; n: string; c: P[] };
/** 範囲：[南, 西, 北, 東] */
export type Box = [number, number, number, number];

const M_PER_DEG = 111320;
const rad = (d: number) => (d * Math.PI) / 180;

export function distM(a: P, b: P): number {
  const k = Math.cos(rad((a[0] + b[0]) / 2));
  return Math.hypot((b[0] - a[0]) * M_PER_DEG, (b[1] - a[1]) * M_PER_DEG * k);
}

/* ---------- 区画のデータ ---------- */
function tiles(box: Box) {
  const out = [];
  for (let y = Math.floor(box[0] / TILE_DEG); y <= Math.floor(box[2] / TILE_DEG); y++) {
    for (let x = Math.floor(box[1] / TILE_DEG); x <= Math.floor(box[3] / TILE_DEG); x++) {
      const load = GEO_TILES[`${y}_${x}`];
      if (load) out.push(load());
    }
  }
  return out;
}

const inBox = (c: P[], box: Box) => c.some(([lat, lng]) => lat >= box[0] && lat <= box[2] && lng >= box[1] && lng <= box[3]);

/** 範囲の中の線路（条件に合うもの） */
export function railLines(box: Box, pred: (l: Line) => boolean): Line[] {
  const out: Line[] = [];
  for (const t of tiles(box)) {
    for (const r of t.r) {
      const l = { k: r.k, hs: r.hs === 1, n: r.n, c: decodePolyline(r.c) };
      if (inBox(l.c, box) && pred(l)) out.push(l);
    }
  }
  if (!out.length) throw new Error('条件に合う線路がありません');
  return out;
}

/** 範囲の中の高速道路（名前で選ぶ） */
export function motorwayLines(box: Box, name: string): Line[] {
  const out: Line[] = [];
  for (const t of tiles(box)) {
    for (const m of t.m) {
      const l = { k: 'motorway', hs: false, n: m.n, c: decodePolyline(m.c) };
      if (l.n === name && inBox(l.c, box)) out.push(l);
    }
  }
  if (!out.length) throw new Error(`高速道路がありません：${name}`);
  return out;
}

/** 駅の位置（同じ名前がいくつかあれば near にいちばん近いもの） */
export function station(name: string, near: P, type = 'station'): P {
  const box: Box = [near[0] - 0.1, near[1] - 0.1, near[0] + 0.1, near[1] + 0.1];
  let best: P | null = null;
  for (const t of tiles(box)) {
    for (const s of t.s) {
      if (s.n !== name || s.t !== type) continue;
      const p: P = [s.p[0], s.p[1]];
      if (!best || distM(p, near) < distM(best, near)) best = p;
    }
  }
  if (!best) throw new Error(`駅がありません：${name}`);
  return best;
}

/** 道のそば（maxM 以内）にある駅の、道の上の位置（m）。近い駅どうしは1つにまとめる */
export function stationsAlong(path: Path, maxM = 40, type = 'station'): number[] {
  const lats = path.pts.map((p) => p[0]), lngs = path.pts.map((p) => p[1]);
  const box: Box = [Math.min(...lats) - 0.01, Math.min(...lngs) - 0.01, Math.max(...lats) + 0.01, Math.max(...lngs) + 0.01];
  const out: number[] = [];
  for (const t of tiles(box)) {
    for (const st of t.s) {
      if (st.t !== type) continue;
      const q: P = [st.p[0], st.p[1]];
      if (!inBox([q], box)) continue;
      const s = path.at(q);
      if (distM(path.pos(s), q) <= maxM && out.every((x) => Math.abs(x - s) > 150)) out.push(s);
    }
  }
  return out.sort((a, b) => a - b);
}

/* ---------- 線の上の最短の道 ---------- */
function project(p: P, a: P, b: P): P {
  const k = Math.cos(rad(p[0]));
  const ax = a[1] * k, ay = a[0], bx = b[1] * k, by = b[0], px = p[1] * k, py = p[0];
  const dx = bx - ax, dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len));
  return [ay + t * dy, (ax + t * dx) / k];
}

/** 線の集まりの上で、from に近い点から to に近い点までの最短の道（線の端どうしは20m以内でつなぐ） */
export function route(lines: Line[], from: P, to: P): P[] {
  const id = (p: P) => `${p[0]},${p[1]}`;
  const nodes = new Map<string, P>();
  const edges = new Map<string, [string, number][]>();
  const add = (a: P, b: P) => {
    const d = distM(a, b);
    for (const [x, y] of [[a, b], [b, a]] as [P, P][]) {
      nodes.set(id(x), x);
      const list = edges.get(id(x));
      if (list) list.push([id(y), d]);
      else edges.set(id(x), [[id(y), d]]);
    }
  };
  const segs: [P, P][] = [];
  for (const l of lines) {
    for (let i = 1; i < l.c.length; i++) {
      add(l.c[i - 1], l.c[i]);
      segs.push([l.c[i - 1], l.c[i]]);
    }
  }
  // 線分を約50mのマスに入れて、近くの線分だけを調べる
  const CELL = 0.0005;
  const grid = new Map<string, [P, P][]>();
  for (const s of segs) {
    for (let y = Math.floor(Math.min(s[0][0], s[1][0]) / CELL); y <= Math.floor(Math.max(s[0][0], s[1][0]) / CELL); y++) {
      for (let x = Math.floor(Math.min(s[0][1], s[1][1]) / CELL); x <= Math.floor(Math.max(s[0][1], s[1][1]) / CELL); x++) {
        const k = `${y}:${x}`;
        const list = grid.get(k);
        if (list) list.push(s);
        else grid.set(k, [s]);
      }
    }
  }
  for (const [key, p] of [...nodes]) {
    let best: { d: number; q: P; a: P; b: P } | null = null;
    const y0 = Math.floor(p[0] / CELL), x0 = Math.floor(p[1] / CELL);
    for (let y = y0 - 1; y <= y0 + 1; y++) {
      for (let x = x0 - 1; x <= x0 + 1; x++) {
        for (const [a, b] of grid.get(`${y}:${x}`) ?? []) {
          if (id(a) === key || id(b) === key) continue;
          const q = project(p, a, b);
          const d = distM(p, q);
          if (d < 20 && (!best || d < best.d)) best = { d, q, a, b };
        }
      }
    }
    if (best) {
      add(p, best.q);
      add(best.q, best.a);
      add(best.q, best.b);
    }
  }
  const closest = (p: P) => [...nodes.values()].reduce((b, q) => (distM(p, q) < distM(p, b) ? q : b));
  const start = id(closest(from));
  const goal = id(closest(to));
  const best = new Map([[start, 0]]);
  const prev = new Map<string, string>();
  const done = new Set<string>();
  // 小さな二分ヒープ
  const heap: [number, string][] = [[0, start]];
  const pushH = (x: [number, string]) => {
    heap.push(x);
    let i = heap.length - 1;
    while (i > 0) {
      const j = (i - 1) >> 1;
      if (heap[j][0] <= heap[i][0]) break;
      [heap[i], heap[j]] = [heap[j], heap[i]];
      i = j;
    }
  };
  const popH = () => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[i], heap[m]] = [heap[m], heap[i]];
        i = m;
      }
    }
    return top;
  };
  while (heap.length) {
    const [d, cur] = popH();
    if (done.has(cur)) continue;
    done.add(cur);
    if (cur === goal) break;
    for (const [next, w] of edges.get(cur) ?? []) {
      const nd = d + w;
      if (nd < (best.get(next) ?? Infinity)) {
        best.set(next, nd);
        prev.set(next, cur);
        pushH([nd, next]);
      }
    }
  }
  if (!best.has(goal)) throw new Error('道がつながっていません');
  const path: P[] = [];
  for (let n: string | undefined = goal; n; n = prev.get(n)) path.unshift(nodes.get(n)!);
  return path;
}

/* ---------- 道の上の位置 ---------- */
export class Path {
  readonly cum: number[] = [0];
  constructor(readonly pts: P[]) {
    for (let i = 1; i < pts.length; i++) this.cum.push(this.cum[i - 1] + distM(pts[i - 1], pts[i]));
  }
  get length() {
    return this.cum[this.cum.length - 1];
  }
  /** 始まりから s m の位置。offset は進む向きの右側へずらす距離（m） */
  pos(s: number, offset = 0): P {
    s = Math.max(0, Math.min(this.length, s));
    let i = 1;
    while (i < this.cum.length - 1 && this.cum[i] < s) i++;
    const a = this.pts[i - 1], b = this.pts[i];
    const seg = this.cum[i] - this.cum[i - 1];
    const t = seg === 0 ? 0 : (s - this.cum[i - 1]) / seg;
    const p: P = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    if (!offset || seg === 0) return p;
    const k = Math.cos(rad(p[0]));
    const dy = (b[0] - a[0]) * M_PER_DEG, dx = (b[1] - a[1]) * M_PER_DEG * k;
    const len = Math.hypot(dx, dy);
    // 右側（進む向きを時計回りに90度）
    return [p[0] + ((-dx / len) * offset) / M_PER_DEG, p[1] + ((dy / len) * offset) / (M_PER_DEG * k)];
  }
  /** 点 q にいちばん近い道の上の位置（m） */
  at(q: P): number {
    let best = 0, bd = Infinity;
    for (let s = 0; s <= this.length; s += 5) {
      const d = distM(this.pos(s), q);
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  }
}

/* ---------- 位置の点の列 ---------- */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type RideOptions = {
  /** ふだんの速さ（km/h） */
  kmh: number;
  /** 区間ごとの速さ（km/h）。[始まり m, 終わり m, 速さ] */
  zones?: [number, number, number][];
  /** 止まる所：[位置 m, 止まる秒] */
  stops?: [number, number][];
  /** 点が取れない区間（トンネル・地下）：[始まり m, 終わり m] */
  gaps?: [number, number][];
  /** 道を右へずらす（m）。線路の横の道を走る車 */
  offset?: number;
  accel?: number;
  brake?: number;
  /** 位置の誤差（m）の範囲 */
  acc?: [number, number];
  /** 点の間隔（秒）の範囲。省くと5秒ごと（新幹線などで、点が30〜60秒おきにしか来ないとき） */
  every?: [number, number];
  /** 誤差の大きい点が混じる：[割合, 誤差 m] */
  badAcc?: [number, number];
  /** 止まっている間は点を出さない（iPhone は20m動かないと位置を知らせないため） */
  quietStops?: boolean;
  /** 位置が横にずれる点が混じる：[割合, ずれ m]（速い電車の中では、知らせる誤差より大きくずれることがある） */
  drift?: [number, number];
};

export class Sim {
  readonly points: LocationPoint[] = [];
  t: number;
  private rand: () => number;
  constructor(startIso: string, seed = 1) {
    this.t = Date.parse(startIso);
    this.rand = mulberry32(seed);
  }
  private between(a: number, b: number) {
    return a + (b - a) * this.rand();
  }
  private push(p: P, speed: number, acc: number) {
    // 誤差の3割くらい、位置をぶらす
    const j = (acc * 0.3) / M_PER_DEG;
    this.points.push({
      t: new Date(this.t).toISOString(),
      lat: +(p[0] + this.between(-j, j)).toFixed(6),
      lng: +(p[1] + this.between(-j, j)).toFixed(6),
      speed: +Math.max(0, speed).toFixed(1),
      accuracy: Math.round(acc),
      activity: 'unknown',
    });
  }
  /** その場にいる（建物の中・ホーム）。every 秒ごとに点 */
  stay(p: P, minutes: number, every = 60, acc = 20) {
    const end = this.t + minutes * 60000;
    for (; this.t < end; this.t += every * 1000) this.push(p, 0, acc);
    this.t = end;
    return this;
  }
  /** 歩く（まっすぐ、時速4〜5km）。10秒ごとに点 */
  walk(from: P, to: P) {
    const d = distM(from, to);
    const v = this.between(1.1, 1.4);
    const n = Math.max(1, Math.round(d / v / 10));
    for (let i = 1; i <= n; i++) {
      this.t += 10000;
      const r = i / n;
      this.push([from[0] + (to[0] - from[0]) * r, from[1] + (to[1] - from[1]) * r], v, this.between(6, 12));
    }
    return this;
  }
  /** 乗り物で道を進む（1秒ごとに動かし、5秒ごと・止まっている間は15秒ごとに点） */
  ride(pts: P[] | Path, o: RideOptions) {
    const path = pts instanceof Path ? pts : new Path(pts);
    const accel = o.accel ?? 1.2;
    const brake = o.brake ?? 1.5;
    const acc = o.acc ?? [5, 10];
    const stops = [...(o.stops ?? [])].sort((a, b) => a[0] - b[0]);
    stops.push([path.length, 0]);
    const inGap = (s: number) => (o.gaps ?? []).some(([a, b]) => s >= a && s <= b);
    const cruiseAt = (s: number) => (o.zones?.find(([a, b]) => s >= a && s < b)?.[2] ?? o.kmh) / 3.6;
    let s = 0, v = 0, last = -Infinity, si = 0;
    const nextEvery = () => (o.every ? this.between(...o.every) * 1000 : 5000);
    let every = nextEvery();
    const accAt = () => (o.badAcc && this.rand() < o.badAcc[0] ? o.badAcc[1] : this.between(...acc));
    for (;;) {
      const [next, wait] = stops[si];
      const d = next - s;
      if (d <= 1 && v < 0.6) {
        if (si === stops.length - 1) break;
        for (let w = 0; w < wait; w += 15) {
          if (!inGap(s) && !o.quietStops) this.push(path.pos(s, o.offset), 0, accAt());
          this.t += 15000;
        }
        last = this.t;
        si++;
        v = 0;
        continue;
      }
      const target = Math.min(cruiseAt(s) * this.between(0.93, 1.03), Math.sqrt(2 * brake * Math.max(0, d - 1)));
      v = v < target ? Math.min(target, v + accel) : Math.max(target, v - brake);
      v = Math.max(v, 0.5);
      s = Math.min(next, s + v);
      this.t += 1000;
      if (this.t - last >= every) {
        const side = o.drift && this.rand() < o.drift[0] ? (this.rand() < 0.5 ? -1 : 1) * o.drift[1] * this.between(0.7, 1.2) : 0;
        if (!inGap(s)) this.push(path.pos(s, (o.offset ?? 0) + side), v, accAt());
        last = this.t;
        every = nextEvery();
      }
    }
    return this;
  }
  /** 区間 [a, b] m の中に、間隔 every m くらい・確率 prob で、wait 秒の止まる所（信号）を作る */
  signals(a: number, b: number, every: number, prob: number, wait: [number, number]): [number, number][] {
    const out: [number, number][] = [];
    for (let s = a + every * this.between(0.5, 1); s < b - 50; s += every * this.between(0.7, 1.3)) {
      if (this.rand() < prob) out.push([s, Math.round(this.between(...wait))]);
    }
    return out;
  }
}
