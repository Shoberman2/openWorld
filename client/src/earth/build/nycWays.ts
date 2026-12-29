// The ground of New York, from the city's own records (tools/nyc/ways.py): curbs, sidewalks, medians and squares as they were
// measured, the lanes of every street, every tree of the parks department, and what stands on the sidewalks.
import { Buf, reversed, signedArea, triangulate } from './geo.ts';
import { STEPS, streams } from './nycTile.ts';

export const ROAD = 1, SIDEWALK = 2, MEDIAN = 3, SQUARE = 4;
/** Outlines of the railways: an elevated station, a subway grate in the sidewalk, a stair down to the subway, a station on the ground. */
export const STATION = 5, GRATE = 6, ENTRANCE = 7, HALT = 8;
/** A median that is only paint on the asphalt. */
const PAINTED = 1;
/** What stands on a sidewalk (the same list as THINGS in ways.py). */
export const THINGS = ['hydrant', 'shelter', 'basket', 'newsstand', 'kiosk', 'bench', 'rack', 'subway', 'mailbox', 'signal', 'crossing', 'lamp'] as const;
export type Thing = (typeof THINGS)[number];

export interface CityTree { x: number; z: number; /** Its trunk, in inches across. */ trunk: number; habit: string; /** Its height and the width of its crown (m), where the laser scan saw them. */ tall?: number; wide?: number }
/** `sub`: see ways.py (a crossing: 0 no paint, 1 broad bars, 2 two lines, 3 bars between two lines). */
export interface CityThing { x: number; z: number; kind: Thing; sub: number }
/** The middle of a street: its width from curb to curb (m), lanes to drive in and to park in; `way`: 0 both ways, 1 with the line, 2 against it, 3 closed to cars. */
export interface CityStreet { pts: number[]; width: number; lanes: number; park: number; way: number; name: string }
export interface CityGround { kind: number; painted: boolean; rings: number[][] }
/** A crown seen from the air that belongs to no tree on record. `wide`: across, `tall`: its height where the laser scan saw it (m). */
export interface CityCrown { x: number; z: number; wide: number; tall?: number }
/** What covers the ground of a tile, in rows of COVER dots. */
export const COVER = 1024, PAVED = 0, GRASS = 1, SOIL = 2, WATER = 3, ELSEWHERE = 9;
export interface CityWays { trees: CityTree[]; crowns: CityCrown[]; cover: Uint8Array | null; things: CityThing[]; streets: CityStreet[]; ground: CityGround[] }

/** Places in meters from the tile's corner. `size`: the tile's side in meters. */
export function readWays(bytes: ArrayBuffer, size: number): CityWays {
  const { head, S, next } = streams<{ habits: string[]; strings: string[] }>(bytes), k = size / STEPS;
  const count = (s: string) => S[s]?.length ?? 0;
  let x = 0, y = 0;
  const step = (a: string, b: string) => { x += next(a); y += next(b); return { x: x * k, z: y * k }; };
  const trees = Array.from({ length: count('td') }, () => ({ ...step('tx', 'ty'), trunk: next('td'), habit: head.habits[next('tk')], tall: S.th ? next('th') / 2 : 0, wide: S.tw ? next('tw') / 2 : 0 }));
  x = y = 0;
  const things = Array.from({ length: count('pk') }, () => ({ ...step('px', 'py'), kind: THINGS[next('pk')], sub: next('ps') }));
  const line = (a: string, b: string, n: number) => { const out: number[] = []; for (let i = 0; i < n; i++) { const p = step(a, b); out.push(p.x, p.z); } return out; };
  const streets = Array.from({ length: count('cn') }, () => {
    x = y = 0;
    return { pts: line('cx', 'cy', next('cn')), width: next('cw') * 0.03048, lanes: next('cl'), park: next('cp'), way: next('cd'), name: head.strings[next('cs')] };
  });
  const ground = Array.from({ length: count('gk') }, () => {
    x = y = 0;
    const kind = next('gk') + 1, sub = next('gs');
    return { kind, painted: kind === MEDIAN && sub === PAINTED, rings: Array.from({ length: next('gr') }, () => line('gx', 'gy', next('gn'))) };
  });
  x = y = 0;
  const crowns = Array.from({ length: count('ur') }, () => { const p = step('ux', 'uy'); return { x: p.x * 4, z: p.z * 4, wide: next('ur') / 5, tall: S.uh ? next('uh') / 2 : 0 }; });
  let cover: Uint8Array | null = null;
  if (count('vk')) { cover = new Uint8Array(COVER * COVER); for (let i = 0, at = 0; i < S.vk.length; i++) { cover.fill(S.vk[i], at, at + S.vn[i]); at += S.vn[i]; } }
  return { trees, crowns, cover, things, streets, ground };
}

/** Puts a short stretch of numbers in order, where it lies. */
function sorted(xs: Float64Array | number[], from: number, to: number) {
  for (let i = from + 1; i < to; i++) { const x = xs[i]; let k = i - 1; while (k >= from && xs[k] > x) { xs[k + 1] = xs[k]; k--; } xs[k + 1] = x; }
}

/** What is asked of the city's streets while a tile is built. */
export class Streetplan {
  /** What lies where: ROAD, SIDEWALK, MEDIAN or SQUARE, 0 for anything else, in steps of about 75 cm. */
  private cover: Uint8Array;
  readonly n: number;
  private grid = new Map<number, number[]>();
  /** Room for `fill`: where each row ends, and what is on it. */
  private ends = new Int32Array(0);
  private xs = new Float64Array(1024);
  private segs: number[] = [];

  constructor(readonly ways: CityWays, readonly size: number, fine = 0.75) {
    this.n = Math.round(size / fine);
    this.cover = new Uint8Array(this.n * this.n);
    // (The roads first: a median or a sidewalk lies on top of one that was drawn through.)
    for (const kind of [ROAD, SQUARE, SIDEWALK, MEDIAN]) for (const g of ways.ground) if (g.kind === kind) this.fill(g.rings, g.painted ? ROAD : kind);
    ways.streets.forEach((s, n) => {
      for (let q = 2; q < s.pts.length; q += 2) {
        const ax = s.pts[q - 2], az = s.pts[q - 1], bx = s.pts[q], bz = s.pts[q + 1], l = Math.hypot(bx - ax, bz - az), id = this.segs.length;
        if (l < 0.3) continue;
        this.segs.push(ax, az, (bx - ax) / l, (bz - az) / l, l, n);
        for (let i = Math.floor((Math.min(ax, bx) - NEAR) / GRID); i <= Math.floor((Math.max(ax, bx) + NEAR) / GRID); i++)
          for (let j = Math.floor((Math.min(az, bz) - NEAR) / GRID); j <= Math.floor((Math.max(az, bz) + NEAR) / GRID); j++) { const k = i * 65536 + j, c = this.grid.get(k); if (c) c.push(id); else this.grid.set(k, [id]); }
      }
    });
  }

  private fill(rings: number[][], v: number) {
    const n = this.n, step = this.size / n;
    let low = Infinity, high = -Infinity;
    for (let i = 1; i < rings[0].length; i += 2) { low = Math.min(low, rings[0][i]); high = Math.max(high, rings[0][i]); }
    const j0 = Math.max(0, Math.ceil(low / step - 0.5)), j1 = Math.min(n - 1, Math.floor(high / step - 0.5));
    if (j1 < j0) return;
    // (Each edge is put on the rows it crosses: a road can run through the whole tile. First how many cross each row, then where.)
    const rows = j1 - j0 + 1, ends = this.ends.length > rows ? this.ends.fill(0, 0, rows + 1) : (this.ends = new Int32Array(rows + 257));
    for (let round = 0; round < 2; round++) {
      if (round) { let sum = 0; for (let j = 0; j <= rows; j++) { const c = ends[j]; ends[j] = sum; sum += c; } if (this.xs.length < sum) this.xs = new Float64Array(sum * 2); }
      for (const r of rings) for (let i = 0, k = r.length - 2; i < r.length; k = i, i += 2) {
        const ax = r[k], az = r[k + 1], bx = r[i], bz = r[i + 1];
        if (az === bz) continue;
        const a = Math.max(j0, Math.ceil(Math.min(az, bz) / step - 0.5)), b = Math.min(j1, Math.ceil(Math.max(az, bz) / step - 0.5) - 1);
        for (let j = a; j <= b; j++) {
          if (!round) { ends[j - j0]++; continue; }
          this.xs[ends[j - j0]++] = ax + (((j + 0.5) * step - az) / (bz - az)) * (bx - ax);
        }
      }
    }
    const xs = this.xs;
    for (let j = 0, from = 0; j < rows; from = ends[j], j++) {
      sorted(xs, from, ends[j]);
      for (let q = from; q + 1 < ends[j]; q += 2) {
        const a = Math.max(0, Math.ceil(xs[q] / step - 0.5)), b = Math.min(n, Math.floor(xs[q + 1] / step - 0.5) + 1), row = (j + j0) * n;
        for (let i = a; i < b; i++) this.cover[row + i] = v;
      }
    }
  }

  at(x: number, z: number) {
    const i = Math.floor((x / this.size) * this.n), j = Math.floor((z / this.size) * this.n);
    return i < 0 || j < 0 || i >= this.n || j >= this.n ? 0 : this.cover[j * this.n + i];
  }

  /** The street whose middle runs past here in this direction, if one is near. */
  street(x: number, z: number, tx: number, tz: number, reach = NEAR): CityStreet | null {
    let best = reach, found = -1;
    const s = this.segs;
    for (const i of this.grid.get(Math.floor(x / GRID) * 65536 + Math.floor(z / GRID)) ?? []) {
      if (Math.abs(s[i + 2] * tx + s[i + 3] * tz) < 0.92) continue;
      const along = Math.max(0, Math.min(s[i + 4], (x - s[i]) * s[i + 2] + (z - s[i + 1]) * s[i + 3]));
      const d = Math.hypot(x - s[i] - s[i + 2] * along, z - s[i + 1] - s[i + 3] * along);
      if (d < best) { best = d; found = s[i + 5]; }
    }
    return found < 0 ? null : this.ways.streets[found];
  }

  /** From a spot on the asphalt: how far it goes on in this direction (m), or `most` where no curb comes. */
  reach(x: number, z: number, dx: number, dz: number, most = 30) {
    for (let d = 0.4; d < most; d += 0.4) if (this.at(x + dx * d, z + dz * d) !== ROAD) return d - 0.2;
    return most;
  }

  /** From curb to curb across a road at this place (its direction: tx, tz), and how far its real middle lies to the right of it. Null: no such road here. */
  across(x: number, z: number, tx: number, tz: number): { width: number; off: number } | null {
    if (this.at(x, z) !== ROAD) return null;
    const r = this.reach(x, z, -tz, tx), l = this.reach(x, z, tz, -tx);
    return r >= 30 || l >= 30 ? null : { width: r + l, off: (r - l) / 2 };
  }
}
const GRID = 24, NEAR = 14;

interface Way { pts: number[]; keys: string[]; spec: { width: number } }
/**
 * Moves the points of `streets` to the middle between their curbs, and whatever of `all` shares a point with them goes along. Each
 * stretch says how far off it is to one side; where several streets meet, the point goes where that is right for all of them.
 */
export function intoTheMiddle(streets: Way[], all: Way[], plan: Streetplan, size: number, most = 5) {
  /** Per point: the sums of n n' (three numbers) and of n times the distance. */
  const at = new Map<string, number[]>();
  for (const r of streets) for (let v = 1; v < r.keys.length; v++) {
    const ax = r.pts[v * 2 - 2], az = r.pts[v * 2 - 1], bx = r.pts[v * 2], bz = r.pts[v * 2 + 1], len = Math.hypot(bx - ax, bz - az);
    if (len < 4) continue;
    const tx = (bx - ax) / len, tz = (bz - az) / len, seen: number[] = [];
    for (const f of [0.3, 0.5, 0.7]) {
      const a = plan.across(ax + (bx - ax) * f, az + (bz - az) * f, tx, tz);
      // (Twice as wide as the street is: that was a junction, or both halves of a divided one.)
      if (a && a.width < r.spec.width * 1.6 + 2) seen.push(a.off);
    }
    if (!seen.length) continue;
    const off = seen.sort((a, b) => a - b)[seen.length >> 1], w = Math.min(len, 40), nx = -tz, nz = tx;
    for (const k of [r.keys[v - 1], r.keys[v]]) {
      const s = at.get(k) ?? [0, 0, 0, 0, 0]; at.set(k, s);
      s[0] += w * nx * nx; s[1] += w * nx * nz; s[2] += w * nz * nz; s[3] += w * nx * off; s[4] += w * nz * off;
    }
  }
  const move = new Map<string, [number, number]>();
  for (const [k, [a, b, d, p, q]] of at) {
    const e = 0.03 * (a + d), A = a + e, D = d + e, det = A * D - b * b;
    if (det < 1e-9) continue;
    const x = (p * D - q * b) / det, z = (q * A - p * b) / det, l = Math.hypot(x, z);
    move.set(k, l > most ? [(x / l) * most, (z / l) * most] : [x, z]);
  }
  for (const r of all) r.keys.forEach((k, v) => {
    const m = move.get(k);
    if (!m) return;
    // The next tile sees other stretches of it: on the edge between them everything stays.
    const x = r.pts[v * 2], z = r.pts[v * 2 + 1], ease = Math.max(0, Math.min(1, Math.min(x, z, size - x, size - z) / 25));
    r.pts[v * 2] = x + m[0] * ease; r.pts[v * 2 + 1] = z + m[1] * ease;
  });
}

/** Cuts a convex shape (x, z pairs) along `a x + b z = c`: what lies below (side -1) or above it. */
function cut(p: number[], a: number, b: number, c: number, side: 1 | -1): number[] {
  const out: number[] = [], n = p.length;
  for (let i = 0, k = n - 2; i < n; k = i, i += 2) {
    const d0 = (a * p[k] + b * p[k + 1] - c) * side, d1 = (a * p[i] + b * p[i + 1] - c) * side;
    if ((d0 > 0 && d1 < 0) || (d0 < 0 && d1 > 0)) { const t = d0 / (d0 - d1); out.push(p[k] + (p[i] - p[k]) * t, p[k + 1] + (p[i + 1] - p[k + 1]) * t); }
    if (d1 >= 0) out.push(p[i], p[i + 1]);
  }
  return out;
}

/** The pieces of a triangle that each lie on one facet of the ground (squares of `cell`, halved from corner to corner as in chunk.ts). */
function facets(tri: number[], cell: number, each: (piece: number[]) => void) {
  const lo = (o: number) => Math.min(tri[o], tri[o + 2], tri[o + 4]), hi = (o: number) => Math.max(tri[o], tri[o + 2], tri[o + 4]), e = 1e-6;
  const i0 = Math.floor(lo(0) / cell + e), i1 = Math.ceil(hi(0) / cell - e) - 1, j0 = Math.floor(lo(1) / cell + e), j1 = Math.ceil(hi(1) / cell - e) - 1;
  for (let i = i0; i <= Math.max(i0, i1); i++) {
    let col = tri;
    if (i > i0) col = cut(col, 1, 0, i * cell, 1);
    if (i < i1) col = cut(col, 1, 0, (i + 1) * cell, -1);
    if (col.length < 6) continue;
    for (let j = j0; j <= Math.max(j0, j1); j++) {
      let sq = col;
      if (j > j0) sq = cut(sq, 0, 1, j * cell, 1);
      if (j < j1) sq = cut(sq, 0, 1, (j + 1) * cell, -1);
      if (sq.length < 6) continue;
      const d = (i + j + 1) * cell;
      let below = false, above = false;
      for (let q = 0; q < sq.length; q += 2) { const v = sq[q] + sq[q + 1] - d; if (v > e) above = true; else if (v < -e) below = true; }
      if (below && above) { for (const side of [1, -1] as const) { const h = cut(sq, 1, 1, d, side); if (h.length >= 6) each(h); } } else each(sq);
    }
  }
}

/** Where a line crosses from one facet of the ground to the next (0 to 1 along it, both ends included). */
function breaks(ax: number, az: number, bx: number, bz: number, cell: number) {
  let ts = WHOLE;
  for (let way = 0; way < 3; way++) {
    const a = way === 0 ? ax : way === 1 ? az : ax + az, b = way === 0 ? bx : way === 1 ? bz : bx + bz, most = Math.max(a, b) - 1e-6;
    if (Math.abs(b - a) < 1e-9) continue;
    for (let k = Math.ceil(Math.min(a, b) / cell + 1e-6); k * cell < most; k++) { if (ts === WHOLE) ts = [0, 1]; ts.push((k * cell - a) / (b - a)); }
  }
  if (ts !== WHOLE) sorted(ts, 0, ts.length);
  return ts;
}
/** (Most lines cross none. Nobody changes what `breaks` gives.) */
const WHOLE: number[] = [0, 1];

/** So little may a straight line leave the ground under it (m): then it is not cut at every facet. */
const SMOOTH = 0.03;
/** `breaks`, only where the ground really bends away from the straight line. */
function bends(ax: number, az: number, bx: number, bz: number, c: GroundCtx) {
  const ts = breaks(ax, az, bx, bz, c.cell);
  if (ts.length < 3) return ts;
  const a = c.floor(ax, az), b = c.floor(bx, bz);
  return ts.some((t) => Math.abs(c.floor(ax + (bx - ax) * t, az + (bz - az) * t) - a - (b - a) * t) > SMOOTH) ? ts : WHOLE;
}

/** How far above the ground everything lies (m). */
export interface Lifts { road: number; curb: number }
/** Across the top of a curb: New York's are seven inches of steel-faced concrete or granite. */
const CURB_TOP = 0.18;
/** Pattern coordinates of the sidewalk's shader: from here on its flags, square to the street. */
const FLAGS = 1000;

export interface GroundCtx {
  size: number;
  /** A square of the ground (m). */
  cell: number;
  lifts: Lifts;
  /** The height that is built on here. */
  floor(x: number, z: number): number;
  /** The ground as it is drawn. */
  ground(x: number, z: number): number;
  road: Buf; walk: Buf; paint: Buf;
  wet(x: number, z: number): boolean;
  /** One of the great bridges passes over this spot, and no street under it. */
  aloft?(x: number, z: number): boolean;
  /** A house stands here. */
  built(x: number, z: number): boolean;
  /** Is this a lawn? */
  green(x: number, z: number): boolean;
  /** Told of every flat piece, and how high above the ground (as drawn) it lies. */
  stand(piece: number[], high: number): void;
}

/** Lays the asphalt, the sidewalks with their curbs, the medians and the squares. */
export function layGround(plan: Streetplan, c: GroundCtx) {
  const { size, cell, lifts } = c, raised = lifts.road + lifts.curb;
  for (const g of plan.ways.ground) {
    if (g.kind === GRATE) { grate(g.rings[0], c); continue; }
    if (g.kind > SQUARE) continue;
    // (Many a square lies inside a median or a sidewalk that is on record as well, and many a sidewalk inside a median: each is laid on top of the other, not into the same plane.)
    const flat = g.kind === ROAD || g.painted, b = flat ? c.road : c.walk, lift = flat ? lifts.road : g.kind === SQUARE ? raised + 0.03 : g.kind === MEDIAN ? raised - 0.02 : raised;
    // (A bridge's own roadway, with its median, is on record too. It is drawn where it is: up there.)
    const aloft = (g.kind === ROAD || g.kind === MEDIAN || g.painted) && c.aloft ? c.aloft : () => false;
    if (g.painted) { if (!aloft(...middle(g.rings[0]))) stripes(plan, g.rings, c); continue; }
    const outer = signedArea(g.rings[0]) > 0 ? reversed(g.rings[0]) : g.rings[0], holes = g.rings.slice(1).map((h) => (signedArea(h) < 0 ? reversed(h) : h));
    // Its flags lie square to its longest edges.
    let dx = 1, dz = 0;
    if (!flat) {
      const turns = new Float64Array(18), xs = new Float64Array(18), zs = new Float64Array(18);
      for (let i = 0, k = outer.length - 2; i < outer.length; k = i, i += 2) {
        const ex = outer[i] - outer[k], ez = outer[i + 1] - outer[k + 1], l = Math.hypot(ex, ez);
        if (l < 0.5) continue;
        const a = Math.atan2(ez, ex) * 4, bin = ((Math.round((Math.atan2(ez, ex) * 180) / Math.PI / 5) % 18) + 18) % 18;
        turns[bin] += l; xs[bin] += Math.cos(a) * l; zs[bin] += Math.sin(a) * l;
      }
      const most = turns.indexOf(Math.max(...turns)), a = Math.atan2(zs[most], xs[most]) / 4;
      dx = Math.cos(a); dz = Math.sin(a);
    }
    const lawn = g.kind === MEDIAN && c.green(...middle(outer));
    const all = outer.concat(...holes), tris = triangulate(outer, holes), seen = new Map<number, number>();
    const corner = (x: number, z: number) => {
      const key = Math.round(x * 128) * 2 ** 20 + Math.round(z * 128), old = seen.get(key);
      if (old !== undefined) return old;
      const v = b.v(x, c.floor(x, z) + lift, z);
      // The asphalt: no lanes of its own. (Those of the street are painted on.)
      if (flat) b.uv.push(-1, 0); else if (lawn) b.uv.push(-4, 0); else b.uv.push(FLAGS + 4000 + x * dx + z * dz, 4000 + z * dx - x * dz);
      seen.set(key, v);
      return v;
    };
    for (let q = 0; q < tris.length; q += 3) {
      const t: number[] = [];
      for (const i of [tris[q], tris[q + 1], tris[q + 2]]) t.push(all[i * 2], all[i * 2 + 1]);
      // Faces up.
      const up = (t[3] - t[1]) * (t[4] - t[0]) - (t[2] - t[0]) * (t[5] - t[1]);
      if (Math.abs(up) < 1e-6) continue;
      if (up < 0) { [t[2], t[4]] = [t[4], t[2]]; [t[3], t[5]] = [t[5], t[3]]; }
      const mx = (t[0] + t[2] + t[4]) / 3, mz = (t[1] + t[3] + t[5]) / 3;
      const even = [0, 2, 4].every((i) => bends(t[i], t[i + 1], t[(i + 2) % 6], t[(i + 3) % 6], c).length < 3)
        && Math.abs(c.floor(mx, mz) - (c.floor(t[0], t[1]) + c.floor(t[2], t[3]) + c.floor(t[4], t[5])) / 3) < SMOOTH
        // (Long ones are still cut: whether they lie in the water or on the land is asked piece by piece.)
        && Math.hypot(t[2] - t[0], t[3] - t[1]) < 60 && Math.hypot(t[4] - t[2], t[5] - t[3]) < 60 && Math.hypot(t[0] - t[4], t[1] - t[5]) < 60;
      (even ? (f: (p: number[]) => void) => f(t) : (f: (p: number[]) => void) => facets(t, cell, f))((p) => {
        const px = (p[0] + p[2] + p[4]) / 3, pz = (p[1] + p[3] + p[5]) / 3;
        if (c.wet(px, pz) || aloft(px, pz)) return;
        const v0 = corner(p[0], p[1]);
        let mx = p[0], mz = p[1], v1 = corner(p[2], p[3]);
        mx += p[2]; mz += p[3];
        for (let i = 4; i < p.length; i += 2) { const v2 = corner(p[i], p[i + 1]); if (v0 !== v1 && v1 !== v2 && v0 !== v2) b.tri(v0, v1, v2); v1 = v2; mx += p[i]; mz += p[i + 1]; }
        const m = p.length / 2; mx /= m; mz /= m;
        c.stand(p, lift + c.floor(mx, mz) - c.ground(mx, mz));
      });
    }
    for (const r of [outer, ...holes]) for (let i = 0, k = r.length - 2; i < r.length; k = i, i += 2) {
      const ax = r[k], az = r[k + 1], bx = r[i], bz = r[i + 1], l = Math.hypot(bx - ax, bz - az);
      if (l < 0.02) continue;
      // Cut by the tile's edge: it goes on in the next one.
      if ((ax < 0.03 && bx < 0.03) || (az < 0.03 && bz < 0.03) || (ax > size - 0.03 && bx > size - 0.03) || (az > size - 0.03 && bz > size - 0.03)) continue;
      const nx = -(bz - az) / l, nz = (bx - ax) / l, mx = (ax + bx) / 2, mz = (az + bz) / 2;
      if (c.wet(mx - nx * 0.5, mz - nz * 0.5) || aloft(mx, mz)) continue;
      const beside = plan.at(mx + nx * 0.9, mz + nz * 0.9), drop = c.floor(mx, mz) - c.ground(mx, mz);
      if (flat) {
        // Out over the water: the wall that carries it.
        if (!beside && drop > 0.1) side(c, b, ax, az, bx, bz, lift, true, -1, 0);
        continue;
      }
      if (beside === ROAD) {
        side(c, c.walk, ax, az, bx, bz, raised, false, -1, lifts.road - 0.03);
        // The top of the curb.
        const w = c.walk, ts = bends(ax, az, bx, bz, c);
        for (let q = 0; q + 1 < ts.length; q++) {
          const v = [ts[q], ts[q + 1]].flatMap((t) => [0, CURB_TOP].map((o) => { const x = ax + (bx - ax) * t - nx * o, z = az + (bz - az) * t - nz * o; w.uv.push(o, l * t); return w.v(x, c.floor(x, z) + raised + 0.012, z); }));
          w.quad(v[0], v[2], v[3], v[1]);
        }
      } else if (!beside && !c.built(mx + nx * 2, mz + nz * 2)) side(c, c.walk, ax, az, bx, bz, raised, drop > 0.1, -2, 0);
    }
  }
}

/** A place well inside a ring: halfway across it, at the middle of its height. */
function middle(r: number[]): [number, number] {
  let low = Infinity, high = -Infinity;
  for (let i = 1; i < r.length; i += 2) { low = Math.min(low, r[i]); high = Math.max(high, r[i]); }
  const z = (low + high) / 2 + 1e-4, xs: number[] = [];
  for (let i = 0, k = r.length - 2; i < r.length; k = i, i += 2) if ((r[i + 1] > z) !== (r[k + 1] > z)) xs.push(r[k] + ((z - r[k + 1]) / (r[i + 1] - r[k + 1])) * (r[i] - r[k]));
  xs.sort((a, b) => a - b);
  return [xs.length > 1 ? (xs[0] + xs[1]) / 2 : r[0], z];
}

/** The side of something raised, down to the ground, or (`deep`) to the bed of the water. */
function side(c: GroundCtx, b: Buf, ax: number, az: number, bx: number, bz: number, lift: number, deep: boolean, code: number, foot: number) {
  const l = Math.hypot(bx - ax, bz - az), ts = deep ? breaks(ax, az, bx, bz, c.cell) : bends(ax, az, bx, bz, c);
  for (let q = 0; q + 1 < ts.length; q++) {
    const at = (t: number, top: boolean) => {
      const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
      b.uv.push(code, l * t);
      return b.v(x, top ? c.floor(x, z) + lift : deep ? c.ground(x, z) - 0.4 : c.floor(x, z) + foot, z);
    };
    b.quad(at(ts[q], false), at(ts[q + 1], false), at(ts[q + 1], true), at(ts[q], true));
  }
}

/** A steel grate over the subway, flush with the sidewalk. */
function grate(ring: number[], c: GroundCtx) {
  const r = signedArea(ring) > 0 ? reversed(ring) : ring, tris = triangulate(r, []), base = c.walk.count, y = c.lifts.road + c.lifts.curb + 0.015;
  for (let i = 0; i < r.length; i += 2) { c.walk.v(r[i], c.floor(r[i], r[i + 1]) + y, r[i + 1]); c.walk.uv.push(-8, 0); }
  for (let q = 0; q < tris.length; q += 3) {
    const [a, b, d] = [tris[q], tris[q + 1], tris[q + 2]];
    if ((r[b * 2 + 1] - r[a * 2 + 1]) * (r[d * 2] - r[a * 2]) - (r[b * 2] - r[a * 2]) * (r[d * 2 + 1] - r[a * 2 + 1]) > 0) c.walk.tri(base + a, base + b, base + d); else c.walk.tri(base + a, base + d, base + b);
  }
}

/** A painted median: slanting white bars on the asphalt. */
function stripes(plan: Streetplan, rings: number[][], c: GroundCtx) {
  void plan;
  const outer = signedArea(rings[0]) > 0 ? reversed(rings[0]) : rings[0], tris = triangulate(outer, []), y = c.lifts.road + 0.04;
  for (let q = 0; q < tris.length; q += 3) {
    const t = [tris[q], tris[q + 1], tris[q + 2]].flatMap((i) => [outer[i * 2], outer[i * 2 + 1]]);
    if ((t[3] - t[1]) * (t[4] - t[0]) - (t[2] - t[0]) * (t[5] - t[1]) < 0) { [t[2], t[4]] = [t[4], t[2]]; [t[3], t[5]] = [t[5], t[3]]; }
    const d = [t[0] + t[1], t[2] + t[3], t[4] + t[5]], every = 4.2, wide = 0.85;
    for (let k = Math.floor(Math.min(...d) / every); k * every < Math.max(...d); k++) {
      let p = cut(t, 1, 1, k * every, 1);
      if (p.length >= 6) p = cut(p, 1, 1, k * every + wide, -1);
      if (p.length < 6) continue;
      const v = [];
      for (let i = 0; i < p.length; i += 2) v.push(c.paint.v(p[i], c.floor(p[i], p[i + 1]) + y, p[i + 1]));
      for (let i = 2; i < v.length; i++) c.paint.tri(v[0], v[i - 1], v[i]);
    }
  }
}
