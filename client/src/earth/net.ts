// The road network of every loaded chunk, joined across tile edges by shared node keys. Chunks add
// and remove their edges as they stream in and out; cars and people walk whatever is loaded.
import type { EdgeData, SignalData } from './build/types.ts';

export interface NNode {
  id: number; key: string;
  x: number; z: number; y: number;
  edges: NEdge[];
  signal: boolean; phase: number; ref: number;
  maxW: number;
}
export interface NEdge {
  id: number;
  a: NNode; b: NNode;
  pts: number[]; ys: number[]; cum: number[]; len: number;
  width: number; lanesF: number; lanesB: number;
  cls: string; name: string | null;
  bridge: boolean; drive: boolean; walk: boolean;
  owner: string;
  alive: boolean;
}

/** A car's way along the roads: each road and the direction along it, where on the first it starts and where on the last it stops (meters, the way it travels). */
export interface Way {
  steps: { e: NEdge; dir: 1 | -1 }[];
  from: number;
  to: number;
  /** It does not stop at the end: it drives on in its lane (a taxi leaving). */
  through?: boolean;
}

/** Node keys count half units of the map's grid, and a map tile is this many of them on a side (see `nodeKey` in build/chunk.ts). */
const TILE_SIDE = 8192;
/** A road cut at the edge of two tiles lands on each side to within this many half units (under a meter): the tiles round it on their own. */
const SEAM_SLACK = 3;
/**
 * ... and at the same height, give or take the slope of that meter. Two ends this far apart (meters) are two roads, one
 * over the other: no deck is that low over a street.
 */
const SEAM_RISE = 3;

export class RoadNet {
  nodes = new Map<string, NNode>();
  private byOwner = new Map<string, NEdge[]>();
  private nid = 1;
  private eid = 1;
  version = 0;
  private cache = { v: -1, drive: [] as NEdge[], walk: [] as NEdge[] };

  add(owner: string, list: EdgeData[], x0: number, z0: number, signals: SignalData[]) {
    this.remove(owner);
    const mine: NEdge[] = [], ends = new Map<string, number[]>();
    for (const d of list) for (const [key, y] of [[d.a, d.ys[0]], [d.b, d.ys[d.ys.length - 1]]] as const) {
      const ys = ends.get(key);
      if (ys) ys.push(y); else ends.set(key, [y]);
    }
    const met = this.meet(ends);
    const node = (key: string, x: number, z: number, y: number) => {
      let n = met.get(key);
      if (!n) {
        n = { id: this.nid++, key, x, z, y, edges: [], signal: false, phase: 0, ref: 0, maxW: 0 };
        this.nodes.set(key, n); met.set(key, n);
      }
      return n;
    };
    for (const d of list) {
      const pts = d.pts.map((v, i) => v + (i % 2 ? z0 : x0));
      const m = pts.length;
      const a = node(d.a, pts[0], pts[1], d.ys[0]), b = node(d.b, pts[m - 2], pts[m - 1], d.ys[d.ys.length - 1]);
      pts[0] = a.x; pts[1] = a.z; pts[m - 2] = b.x; pts[m - 1] = b.z;
      const cum = [0];
      for (let i = 2; i < m; i += 2) cum.push(cum[cum.length - 1] + Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]));
      const e: NEdge = { id: this.eid++, a, b, pts, ys: d.ys, cum, len: cum[cum.length - 1], width: d.width, lanesF: d.lanesF, lanesB: d.lanesB, cls: d.cls, name: d.name, bridge: d.bridge, drive: d.drive, walk: d.walk, owner, alive: true };
      a.edges.push(e); b.edges.push(e);
      if (e.drive) { a.maxW = Math.max(a.maxW, e.width); b.maxW = Math.max(b.maxW, e.width); }
      mine.push(e);
    }
    for (const sg of signals) {
      const n = met.get(sg.key) ?? this.nodes.get(sg.key);
      if (n) { n.signal = true; n.phase = sg.phase; n.ref = sg.ref; }
    }
    this.byOwner.set(owner, mine);
    this.version++;
  }

  /**
   * Which of a tile's road ends are points the network already has. The same key is the same point. Along the
   * edge two tiles share, the tile next door can have it a rounding away: of those the nearest pair up first,
   * where a road comes in at the height the other goes on at (a street does not go on along the bridge over it).
   * Each point is taken once, so two ends of one tile never become one, whatever order roads and tiles come in.
   * `ends`: how high the tile's roads are at each of its road ends.
   */
  private meet(ends: Map<string, number[]>) {
    const met = new Map<string, NNode>(), taken = new Set<NNode>();
    const take = (key: string, n: NNode) => { met.set(key, n); taken.add(n); };
    for (const key of ends.keys()) { const n = this.nodes.get(key); if (n) take(key, n); }
    const pairs: { key: string; n: NNode; off: number; sum: number }[] = [];
    // (By the roads that are there now: a point outlives the tile that made it.)
    const level = (n: NNode, ys: number[]) => n.edges.some((e) => ys.some((y) =>
      (e.a === n && Math.abs(e.ys[0] - y) < SEAM_RISE) || (e.b === n && Math.abs(e.ys[e.ys.length - 1] - y) < SEAM_RISE)));
    for (const [key, ys] of ends) {
      if (met.has(key)) continue;
      const [x, y] = key.split(',').map(Number);
      for (let s = -SEAM_SLACK; s <= SEAM_SLACK; s++) {
        const down = x % TILE_SIDE === 0 && this.nodes.get(`${x},${y + s}`), across = y % TILE_SIDE === 0 && this.nodes.get(`${x + s},${y}`);
        if (down && level(down, ys)) pairs.push({ key, n: down, off: Math.abs(s), sum: 2 * y + s });
        if (across && level(across, ys)) pairs.push({ key, n: across, off: Math.abs(s), sum: 2 * x + s });
      }
    }
    // Of two as near, the one farther along: the same choice from either side of the edge.
    pairs.sort((p, q) => p.off - q.off || q.sum - p.sum);
    for (const { key, n } of pairs) if (!met.has(key) && !taken.has(n)) take(key, n);
    return met;
  }

  remove(owner: string) {
    const list = this.byOwner.get(owner);
    if (!list) return;
    for (const e of list) {
      e.alive = false;
      for (const n of [e.a, e.b]) {
        n.edges = n.edges.filter((x) => x !== e);
        if (!n.edges.length) this.nodes.delete(n.key);
      }
    }
    this.byOwner.delete(owner);
    this.version++;
  }

  private refresh() {
    if (this.cache.v === this.version) return;
    const drive: NEdge[] = [], walk: NEdge[] = [];
    for (const list of this.byOwner.values()) for (const e of list) {
      if (e.drive && e.cls !== 'service') drive.push(e);
      if (e.walk || !e.drive) walk.push(e);
    }
    this.cache = { v: this.version, drive, walk };
  }
  /** Every street and every path there is, open or closed: what buildings have their doors on. Who may go where is on each edge, and in `near`. */
  get drive() { this.refresh(); return this.cache.drive; }
  get walk() { this.refresh(); return this.cache.walk; }

  private grid = { v: -1, cells: new Map<string, NEdge[]>() };
  /** Edges with a point within ~r of (x, z), from a 150 m grid rebuilt when the network changes. */
  near(x: number, z: number, r: number, kind: 'drive' | 'walk'): NEdge[] {
    const C = 150;
    if (this.grid.v !== this.version) {
      const cells = new Map<string, NEdge[]>();
      for (const list of this.byOwner.values()) for (const e of list) {
        const seen = new Set<string>();
        for (let i = 0; i < e.pts.length; i += 2) {
          const k = `${Math.floor(e.pts[i] / C)},${Math.floor(e.pts[i + 1] / C)}`;
          if (seen.has(k)) continue;
          seen.add(k);
          let l = cells.get(k);
          if (!l) cells.set(k, (l = []));
          l.push(e);
        }
      }
      this.grid = { v: this.version, cells };
    }
    const out = new Set<NEdge>();
    const R = Math.ceil(r / C);
    const ci = Math.floor(x / C), cj = Math.floor(z / C);
    for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) {
      const l = this.grid.cells.get(`${ci + i},${cj + j}`);
      if (l) for (const e of l) if (kind === 'drive' ? e.drive && e.lanesF + e.lanesB > 0 && e.cls !== 'service' : e.walk) out.add(e);
    }
    return [...out];
  }
}

/** Point, tangent and surface y at distance s along an edge (from a). */
export function along(e: NEdge, s: number, out: { x: number; z: number; y: number; tx: number; tz: number }) {
  s = Math.max(0, Math.min(e.len, s));
  let k = 1;
  const c = e.cum;
  // Binary search: edges can have dozens of points after draping.
  let lo = 1, hi = c.length - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (c[mid] < s) lo = mid + 1; else hi = mid; }
  k = lo;
  const s0 = c[k - 1], s1 = c[k];
  const f = s1 > s0 ? (s - s0) / (s1 - s0) : 0;
  const ax = e.pts[(k - 1) * 2], az = e.pts[(k - 1) * 2 + 1], bx = e.pts[k * 2], bz = e.pts[k * 2 + 1];
  const l = Math.hypot(bx - ax, bz - az) || 1;
  out.x = ax + (bx - ax) * f; out.z = az + (bz - az) * f;
  out.y = e.ys[k - 1] + (e.ys[k] - e.ys[k - 1]) * f;
  out.tx = (bx - ax) / l; out.tz = (bz - az) / l;
  return out;
}

/**
 * How far to the right of a road's middle line (seen the way it travels) one of its lanes runs: the one rule
 * every car on the road follows. Lane 0 is beside the middle on a two-way road, and the leftmost on a one-way.
 */
export function laneOffset(e: NEdge, dir: 1 | -1, lane: number) {
  const lanes = dir > 0 ? e.lanesF : e.lanesB;
  const laneW = Math.min(3.3, e.width / Math.max(1, e.lanesF + e.lanesB));
  if (e.lanesB === 0 || e.lanesF === 0) return (lane - (lanes - 1) / 2) * laneW;
  return laneW * (lane + 0.5);
}

/** The lane beside the curb a car pulls over to: the rightmost. */
export const curbLane = (e: NEdge, dir: 1 | -1) => Math.max(1, dir > 0 ? e.lanesF : e.lanesB) - 1;

/** Where a car `width` wide stands when it is pulled over to that curb (measured like `laneOffset`), `gap` from the road's edge. */
export function curbOffset(e: NEdge, dir: 1 | -1, width: number, gap: number) {
  return Math.max(laneOffset(e, dir, curbLane(e, dir)), e.width / 2 - width / 2 - gap);
}

/** How many roads a car can take meet here. */
export function roadsAt(n: NNode) {
  let count = 0;
  for (const e of n.edges) if (e.alive && e.drive && e.lanesF + e.lanesB > 0) count++;
  return count;
}

/** A junction's reach along each road into it: cars wait this far back from its middle. */
/** The farthest back a stop line is ever put. (At 16 m, cars on roads that split at a sharp angle still ran into each other.) */
const REACH_MAX = 30;
const reaches = new WeakMap<NEdge, number[]>();
const reachP = { x: 0, z: 0, y: 0, tx: 0, tz: 0 }, reachQ = { x: 0, z: 0, y: 0, tx: 0, tz: 0 };

/**
 * How far back from a junction's middle a car on road `e` stops (its nose at the line). Normally the
 * junction's half width and a little; further where another road leaves the junction so nearly
 * alongside this one that the two are still in each other's way there.
 */
export function junctionReach(n: NNode, e?: NEdge): number {
  const base = n.maxW / 2 + 3;
  if (!e || n.edges.length < 3) return base;
  let r = reaches.get(e);
  if (!r) reaches.set(e, (r = [0, -1, 0, -1]));
  const i = e.a === n ? 0 : 2;
  if (r[i + 1] !== n.edges.length) {
    r[i + 1] = n.edges.length;
    const far = Math.min(REACH_MAX, e.len / 2);
    let d = base;
    for (; d < far; d += 2) {
      along(e, i ? e.len - d : d, reachP);
      let clear = true;
      for (const o of n.edges) {
        if (o === e || !o.drive || !o.alive || o.lanesF + o.lanesB <= 0) continue;
        const need = Math.min((e.width + o.width) / 2 - 0.9, base - 0.5), top = Math.min(o.len, d + 4);
        for (let q = 0; q <= top && clear; q += 1.5) {
          along(o, o.a === n ? q : o.len - q, reachQ);
          if (Math.hypot(reachP.x - reachQ.x, reachP.z - reachQ.z) < need) clear = false;
        }
        if (!clear) break;
      }
      if (clear) break;
    }
    r[i] = Math.max(base, Math.min(d, far));
  }
  return r[i];
}

export function leaving(e: NEdge, n: NNode) {
  const p = e.pts;
  if (e.a === n) { const l = Math.hypot(p[2] - p[0], p[3] - p[1]) || 1; return { x: (p[2] - p[0]) / l, z: (p[3] - p[1]) / l }; }
  const m = p.length;
  const l = Math.hypot(p[m - 4] - p[m - 2], p[m - 3] - p[m - 1]) || 1;
  return { x: (p[m - 4] - p[m - 2]) / l, z: (p[m - 3] - p[m - 1]) / l };
}

export function approachGroup(n: NNode, e: NEdge) {
  const d = leaving(e, n);
  let a = Math.atan2(d.z, d.x) - n.ref;
  a = ((a % Math.PI) + Math.PI) % Math.PI;
  return a < Math.PI / 4 || a > (3 * Math.PI) / 4 ? 0 : 1;
}

export const SIGNAL_CYCLE = 30;
export function signalState(phase: number, group: number, t: number): 'g' | 'y' | 'r' {
  const c = (((t + phase) % SIGNAL_CYCLE) + SIGNAL_CYCLE) % SIGNAL_CYCLE;
  const g0 = c < 12 ? 'g' : c < 14.5 ? 'y' : 'r';
  const g1 = c >= 15 && c < 27 ? 'g' : c >= 27 && c < 29.5 ? 'y' : 'r';
  return group === 0 ? g0 : g1;
}
