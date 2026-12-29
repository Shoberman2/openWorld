// What stands out from the walls and roofs of the city's best-known buildings: columns, gables, arched windows, clocks, letters, domes and
// spires. Everything is fitted to the walls of the survey, so it sits where the building really is. It becomes part of the tile's own mesh.
import { hash01, type Buf } from './geo.ts';
import type { NycBuilding } from './nycTile.ts';
import { face4, type RGB } from './trim.ts';

/** A wall as nyc.ts draws it: from where, which way it runs and looks, its length and heights. */
export interface Wall { ax: number; az: number; nx: number; nz: number; tx: number; tz: number; len: number; lo: number; hi: number }
export const hex = (c: number): RGB => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
const dim = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
/** Glass seen by day, and the shade between columns. */
export const PANE = 0x525e66, SHADE = 0x858075;
type P3 = [number, number, number];

/** Letters of five by seven dots, a row a number (sixteen is the dot on the left). */
const LETTERS: Record<string, number[]> = {
  A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14], D: [30, 17, 17, 17, 17, 17, 30], E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16],
  G: [14, 17, 16, 23, 17, 17, 14], H: [17, 17, 17, 31, 17, 17, 17], I: [14, 4, 4, 4, 4, 4, 14], K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31], M: [17, 27, 21, 21, 17, 17, 17], N: [17, 25, 21, 19, 17, 17, 17],
  O: [14, 17, 17, 17, 17, 17, 14], P: [30, 17, 17, 30, 16, 16, 16], R: [30, 17, 17, 30, 20, 18, 17], S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4], U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4],
  W: [17, 17, 17, 21, 21, 27, 17], X: [17, 17, 10, 4, 10, 17, 17], Y: [17, 17, 10, 4, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31], '-': [0, 0, 0, 14, 0, 0, 0], ' ': [0, 0, 0, 0, 0, 0, 0],
};

class Stage {
  constructor(readonly b: Buf, readonly sd: number, readonly h: number, readonly g: number) {}
  /** A flat face through these corners, the way `n` looks. */
  face(p: P3[], n: P3, c: RGB, code = -3) {
    const [a, q, r] = p, e = [q[0] - a[0], q[1] - a[1], q[2] - a[2]], f = [r[0] - a[0], r[1] - a[1], r[2] - a[2]];
    const l = Math.hypot(...n) || 1, m: P3 = [n[0] / l, n[1] / l, n[2] / l];
    if ((e[1] * f[2] - e[2] * f[1]) * m[0] + (e[2] * f[0] - e[0] * f[2]) * m[1] + (e[0] * f[1] - e[1] * f[0]) * m[2] < 0) p = [...p].reverse();
    if (p.length === 4) { face4(this.b, p, m, c, 0, 1, this.g, this.sd, this.h, code); return; }
    const base = this.b.count, wide = code < -6 ? Math.max(...p.map((v) => Math.hypot(v[0] - a[0], v[2] - a[2]))) || 1 : 0;
    for (const v of p) { this.b.v(...v); this.b.nrm.push(...m); this.b.col.push(...c); this.b.fac.push(wide && Math.hypot(v[0] - a[0], v[2] - a[2]) / wide, v[1] - this.g, code, this.h); this.b.seed.push(this.sd); }
    for (let i = 1; i < p.length - 1; i++) this.b.tri(base, base + i, base + i + 1);
  }
  /** A body turned about an upright axis: radius and height, bottom to top. */
  turned(x: number, z: number, line: [number, number][], c: RGB, seg = 12, code = -3) {
    const { b } = this;
    for (let k = 0; k < line.length - 1; k++) {
      const [r0, y0] = line[k], [r1, y1] = line[k + 1], ny = r0 - r1, nr = y1 - y0, l = Math.hypot(ny, nr);
      if (l < 1e-4) continue;
      const base = b.count;
      for (let i = 0; i <= seg; i++) for (const [r, y] of [[r0, y0], [r1, y1]]) {
        const a = (i / seg) * Math.PI * 2, s = Math.sin(a), o = Math.cos(a);
        b.v(x + s * r, y, z + o * r); b.nrm.push((s * nr) / l, ny / l, (o * nr) / l); b.col.push(...c); b.fac.push(0, y - this.g, code, this.h); b.seed.push(this.sd);
      }
      for (let i = 0; i < seg; i++) { const q = base + i * 2; if (r0 > 1e-3) b.tri(q, q + 2, q + 1); if (r1 > 1e-3) b.tri(q + 1, q + 2, q + 3); }
    }
  }
}

/** One side of a building: `u` runs from its middle to the right as one looks at it, `o` stands out from it, heights are above the ground. */
export class Face {
  readonly left: number; readonly right: number;
  constructor(private s: Stage, private x: number, private z: number, private nx: number, private nz: number, half: number, readonly lo: number, readonly hi: number, readonly wall: RGB) { this.left = -half; this.right = half; }
  at(u: number, o: number, y: number): P3 { return [this.x + this.nz * u + this.nx * o, this.s.g + y, this.z - this.nx * u + this.nz * o]; }
  box(u0: number, u1: number, y0: number, y1: number, o0: number, o1: number, c = this.wall) {
    const A = (u: number, o: number, y: number) => this.at(u, o, y), { nx, nz } = this, d = dim(c, 0.84);
    this.s.face([A(u0, o1, y0), A(u1, o1, y0), A(u1, o1, y1), A(u0, o1, y1)], [nx, 0, nz], c);
    this.s.face([A(u0, o0, y1), A(u1, o0, y1), A(u1, o1, y1), A(u0, o1, y1)], [0, 1, 0], c);
    if (y0 > 0.3) this.s.face([A(u0, o0, y0), A(u1, o0, y0), A(u1, o1, y0), A(u0, o1, y0)], [0, -1, 0], dim(c, 0.7));
    this.s.face([A(u1, o0, y0), A(u1, o1, y0), A(u1, o1, y1), A(u1, o0, y1)], [nz, 0, -nx], d);
    this.s.face([A(u0, o0, y0), A(u0, o1, y0), A(u0, o1, y1), A(u0, o0, y1)], [-nz, 0, nx], d);
    if (o0 > 0.3) this.s.face([A(u0, o0, y0), A(u1, o0, y0), A(u1, o0, y1), A(u0, o0, y1)], [-nx, 0, -nz], d);
  }
  /** A flat picture on the wall: a window, a door, the shade in a porch. With `arched` its head is round. */
  pane(u0: number, u1: number, y0: number, y1: number, c: RGB = hex(PANE), o = 0.08, arched = false, code = -3) {
    const p: P3[] = [this.at(u0, o, y0), this.at(u1, o, y0)], r = (u1 - u0) / 2;
    if (arched) for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI; p.push(this.at((u0 + u1) / 2 + Math.cos(a) * r, o, y1 - r + Math.sin(a) * r)); }
    else p.push(this.at(u1, o, y1), this.at(u0, o, y1));
    this.s.face(p, [this.nx, 0, this.nz], c, code);
  }
  /** The glass front of a lobby: like any glass by day, after dark the light inside, in a warm color or (`mural`) a blurred picture behind it. */
  lobby(u0: number, u1: number, y0: number, y1: number, c: RGB, o = 0.08, arched = false, mural: 'yellow' | 'red' | null = null) {
    this.pane(u0, u1, y0, y1, c, o, arched, mural === 'yellow' ? -8 : mural === 'red' ? -9 : -7);
  }
  /** `n` equal windows side by side, each `w` wide in a frame of stone. */
  bays(n: number, u0: number, u1: number, w: number, y0: number, y1: number, o: { arched?: boolean; frame?: RGB | null; glass?: RGB; out?: number } = {}) {
    const step = (u1 - u0) / n, out = o.out ?? 0;
    for (let i = 0; i < n; i++) {
      const u = u0 + (i + 0.5) * step;
      if (o.frame !== null) this.pane(u - w / 2 - 0.25, u + w / 2 + 0.25, y0 - 0.2, y1 + 0.25, o.frame ?? dim(this.wall, 0.82), out + 0.06, o.arched);
      this.pane(u - w / 2, u + w / 2, y0, y1, o.glass, out + 0.11, o.arched);
    }
  }
  /** Columns at these places, their middles `o` out from the wall. */
  columns(us: number[], y0: number, y1: number, r: number, o: number, c = this.wall) {
    const g = this.s.g, cap = Math.min(r * 1.6, (y1 - y0) * 0.12);
    for (const u of us) {
      const [x, , z] = this.at(u, o, 0);
      this.s.turned(x, z, [[r * 1.3, g + y0], [r * 1.25, g + y0 + r * 0.5], [r, g + y0 + r * 0.6], [r * 0.84, g + y1 - cap], [r * 1.35, g + y1]], c, 10);
    }
  }
  /** A turned body standing `o` out from the wall. */
  turned(u: number, o: number, line: [number, number][], c = this.wall, seg = 10) { const p = this.at(u, o, 0); this.s.turned(p[0], p[2], line.map(([r, y]) => [r, this.s.g + y]), c, seg); }
  /** A silhouette (u, y, from left to right along its top) standing on `y0`, as deep as from `o0` to `o1`. */
  profile(line: [number, number][], y0: number, o0: number, o1: number, c = this.wall, roof: RGB = c) {
    const { nx, nz } = this, A = (u: number, o: number, y: number) => this.at(u, o, y);
    for (let i = 0; i < line.length - 1; i++) {
      const [u, y] = line[i], [v, q] = line[i + 1];
      if (v - u > 1e-3) for (const [o, k] of [[o1, 1], [o0, -1]]) this.s.face([A(u, o, y0), A(v, o, y0), A(v, o, q), A(u, o, y)], [nx * k, 0, nz * k], c);
      this.s.face([A(u, o0, y), A(v, o0, q), A(v, o1, q), A(u, o1, y)], [-(q - y) * nz, v - u, (q - y) * nx], roof);
    }
  }
  /** A flat gable: its triangle in front, its roof back to the wall. */
  gable(u0: number, u1: number, y: number, rise: number, o0: number, o1: number, c = this.wall, roof: RGB = dim(c, 0.8)) {
    const A = (u: number, o: number, v: number) => this.at(u, o, v), m = (u0 + u1) / 2, h = (u1 - u0) / 2, { nx, nz } = this, t = Math.min(0.5, rise * 0.2), k = 0.35;
    this.s.face([A(u0, o1 - k, y), A(u1, o1 - k, y), A(m, o1 - k, y + rise)], [nx, 0, nz], dim(c, 0.92));
    // The raking moldings stand out from the field.
    for (const s of [-1, 1]) {
      const e = m + s * h;
      this.s.face([A(e, o1, y), A(m, o1, y + rise), A(m, o1, y + rise - t), A(e - (s * h * t) / rise, o1, y)], [nx, 0, nz], c);
      this.s.face([A(e - (s * h * t) / rise, o1, y), A(m, o1, y + rise - t), A(m, o1 - k, y + rise - t), A(e - (s * h * t) / rise, o1 - k, y)], [-s * nz * rise, -h, s * nx * rise], dim(c, 0.75));
      this.s.face([A(e, o0, y), A(e, o1, y), A(m, o1, y + rise), A(m, o0, y + rise)], [s * nz * rise, h, -s * nx * rise], roof);
    }
  }
  /** A temple front: steps, columns with shade behind them, the beam, the gable. */
  temple(o: { n: number; r: number; u0?: number; u1?: number; y0: number; y1: number; beam: number; rise?: number; deep: number; steps?: number; shade?: boolean; color?: RGB; roof?: RGB; pairs?: boolean }) {
    const u0 = o.u0 ?? this.left, u1 = o.u1 ?? this.right, c = o.color ?? this.wall, us: number[] = [];
    for (let i = 0; i < o.n; i++) { const u = u0 + o.r * 1.4 + ((u1 - u0 - o.r * 2.8) * i) / (o.n - 1); if (o.pairs) us.push(u - o.r * 1.4, u + o.r * 1.4); else us.push(u); }
    if (o.shade !== false) this.pane(u0 + o.r * 2.4, u1 - o.r * 2.4, o.y0, o.y1, hex(SHADE), 0.05);
    this.columns(us, o.y0, o.y1, o.r, o.deep - o.r * 1.4, c);
    this.box(u0 - 0.2, u1 + 0.2, o.y1, o.y1 + o.beam, 0, o.deep, c);
    this.box(u0 - 0.6, u1 + 0.6, o.y1 + o.beam - 0.35, o.y1 + o.beam, 0, o.deep + 0.45, c);
    if (o.rise) this.gable(u0 - 0.6, u1 + 0.6, o.y1 + o.beam, o.rise, -0.5, o.deep + 0.45, c, o.roof);
    if (o.y0 > 0.1) this.box(u0 - 0.4, u1 + 0.4, 0, o.y0, 0, o.deep + 0.2, c);
    if (o.steps) this.steps(u0, u1, o.y0, o.deep + 0.2, o.steps, c);
  }
  steps(u0: number, u1: number, rise: number, from: number, n: number, c = this.wall, run = 0.36) {
    for (let i = 0; i < n; i++) this.box(u0, u1, 0, (rise * (n - i)) / (n + 1), from + i * run, from + (i + 1) * run, c);
  }
  /** A round picture: a clock (with hands at ten past ten), a rose window. */
  disc(u: number, y: number, r: number, c: RGB, o = 0.12, hands?: RGB) {
    const p: P3[] = []; for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2; p.push(this.at(u + Math.cos(a) * r, o, y + Math.sin(a) * r)); }
    this.s.face(p, [this.nx, 0, this.nz], c);
    if (hands) for (const [a, l] of [[5.24, 0.55], [1.05, 0.8]]) {
      const x = Math.sin(a), v = Math.cos(a), k = r * 0.05;
      this.s.face([this.at(u - v * k, o + 0.05, y + x * k), this.at(u + v * k, o + 0.05, y - x * k), this.at(u + x * r * l + v * k, o + 0.05, y + v * r * l - x * k), this.at(u + x * r * l - v * k, o + 0.05, y + v * r * l + x * k)], [this.nx, 0, this.nz], hands);
    }
  }
  /** A sign that stands out from the wall at `u`, its letters one below the other on both sides. */
  blade(word: string, u: number, y0: number, y1: number, out: number, back: RGB, c: RGB) {
    this.box(u - 0.35, u + 0.35, y0, y1, 0.4, out, back);
    const h = (y1 - y0) / word.length, m = this.at(u, (0.4 + out) / 2, 0);
    for (const s of [1, -1]) { const f = new Face(this.s, m[0], m[2], this.nz * s, -this.nx * s, out / 2, y0, y1, this.wall); [...word].forEach((l, i) => f.text(l, 0, y1 - (i + 0.85) * h, h * 0.7, c, 0.4, ((out - 0.9) / 5) / (h * 0.1))); }
  }
  /** Letters `h` high with their middle at `u`, standing on `y`. They glow after dark. */
  text(word: string, u: number, y: number, h: number, c: RGB, o = 0.3, wide = 0.95) {
    const d = h / 7, k = d * wide, all = word.length * 6 * k - k;
    [...word].forEach((l, i) => (LETTERS[l] ?? LETTERS[' ']).forEach((row, j) => {
      for (let a = 0; a < 5; a++) {
        if (!(row & (16 >> a))) continue;
        let e = a; while (e < 4 && row & (16 >> (e + 1))) e++;
        const x = u - all / 2 + (i * 6 + a) * k, v = y + (6 - j) * d;
        this.s.face([this.at(x, o, v), this.at(x + (e - a + 1) * k, o, v), this.at(x + (e - a + 1) * k, o, v + d), this.at(x, o, v + d)], [this.nx, 0, this.nz], c, -4);
        a = e;
      }
    }));
  }
}

/** On a roof: `a` runs along the building's axis, `c` across it, from the middle of that roof. Heights are above the ground. */
export class Roof {
  constructor(private s: Stage, private x: number, private z: number, private ux: number, private uz: number, readonly ha: number, readonly hc: number, readonly y: number, readonly wall: RGB) {}
  private at(a: number, c: number, y: number): P3 { return [this.x + this.ux * a - this.uz * c, this.s.g + y, this.z + this.uz * a + this.ux * c]; }
  /** A block that may narrow toward its top: half its size along and across, below and above. A point above makes a pyramid. */
  block(a: number, c: number, y0: number, y1: number, col = this.wall, a1 = a, c1 = c, da = 0, dc = 0) {
    const A = (i: number, j: number, up: boolean) => this.at(da + i * (up ? a1 : a), dc + j * (up ? c1 : c), up ? y1 : y0), t = y1 - y0;
    for (const [i, j] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
      const p = i ? [A(i, -1, false), A(i, 1, false), A(i, 1, true), A(i, -1, true)] : [A(-1, j, false), A(1, j, false), A(1, j, true), A(-1, j, true)];
      const s = i ? a - a1 : c - c1, n: P3 = [(this.ux * i - this.uz * j) * t, s, (this.uz * i + this.ux * j) * t];
      this.s.face(i ? (c1 < 0.01 ? p.slice(0, 3) : p) : a1 < 0.01 ? p.slice(0, 3) : p, n, i ? col : dim(col, 0.93));
    }
    if (a1 > 0.01 && c1 > 0.01) this.s.face([A(-1, -1, true), A(1, -1, true), A(1, 1, true), A(-1, 1, true)], [0, 1, 0], dim(col, 0.95));
  }
  /** A flat piece with these corners (along, across, height), lit the way it leans; `out`: a point it looks toward, for upright ones (else up). */
  plane(p: P3[], col = this.wall, out?: P3) {
    const q = p.map((v) => this.at(...v)), e = [0, 1, 2].map((i) => q[1][i] - q[0][i]), f = [0, 1, 2].map((i) => q[2][i] - q[0][i]), n: P3 = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], t = out && this.at(...out);
    if ((t ? n[0] * (t[0] - q[0][0]) + n[1] * (t[1] - q[0][1]) + n[2] * (t[2] - q[0][2]) : n[1]) < 0) { n[0] = -n[0]; n[1] = -n[1]; n[2] = -n[2]; }
    this.s.face(q, n, col);
  }
  /** A steep roof with a flat top: from the box `lo` (along from, to, across from, to) at y0 to the box `up` at y1. */
  hip(lo: number[], y0: number, up: number[], y1: number, col: RGB, top = col) {
    const K = [[0, 2], [1, 2], [1, 3], [0, 3]], at = (b: number[], i: number, y: number): P3 => [b[K[i % 4][0]], b[K[i % 4][1]], y];
    for (let i = 0; i < 4; i++) this.plane([at(lo, i, y0), at(lo, i + 1, y0), at(up, i + 1, y1), at(up, i, y1)], i % 2 ? col : dim(col, 0.93));
    this.plane([0, 1, 2, 3].map((i) => at(up, i, y1)), top);
  }
  /** A dormer whose window looks along (i, j), its front's middle at (a, c): width, foot and top, how far it goes back into the roof. */
  dormer(a: number, c: number, i: number, j: number, w: number, y0: number, y1: number, deep: number, col: RGB) {
    this.block(i ? deep / 2 : w / 2, i ? w / 2 : deep / 2, y0, y1, col, i ? deep / 2 : w / 2, i ? w / 2 : deep / 2, a - (i * deep) / 2, c - (j * deep) / 2);
    this.side(i, j, 0, w / 2, 0, 0, a, c).pane(-w * 0.32, w * 0.32, y0 + 0.25, y1 - 0.25, hex(PANE), 0.06);
  }
  /** Turned: radius and height from bottom to top. */
  turned(line: [number, number][], col = this.wall, seg = 14, da = 0, dc = 0) { const p = this.at(da, dc, 0); this.s.turned(p[0], p[2], line.map(([r, y]) => [r, this.s.g + y]), col, seg); }
  /** Half a ball, flattened or stretched to `rise`. */
  dome(r: number, y: number, rise: number, col: RGB, seg = 16, da = 0, dc = 0) { const l: [number, number][] = []; for (let i = 0; i <= 6; i++) { const a = (i / 6) * Math.PI / 2; l.push([Math.cos(a) * r, y + Math.sin(a) * rise]); } this.turned(l, col, seg, da, dc); }
  /** A straight bar from (a, c, y) to another point, `t` thick. */
  bar([a0, c0, y0]: P3, [a1, c1, y1]: P3, t: number, col = this.wall) {
    const p = this.at(a0, c0, y0), q = this.at(a1, c1, y1), d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l = Math.hypot(d[0], d[2]), k = Math.hypot(l, d[1]) || 1;
    const u: P3 = l > 1e-3 ? [-d[2] / l, 0, d[0] / l] : [this.ux, 0, this.uz], v: P3 = [(u[1] * d[2] - u[2] * d[1]) / k, (u[2] * d[0] - u[0] * d[2]) / k, (u[0] * d[1] - u[1] * d[0]) / k], h = t / 2;
    const e = (o: P3, i: number, j: number): P3 => [o[0] + (u[0] * i + v[0] * j) * h, o[1] + (u[1] * i + v[1] * j) * h, o[2] + (u[2] * i + v[2] * j) * h];
    for (const [i, j] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) this.s.face([e(p, i || -1, j || -1), e(q, i || -1, j || -1), e(q, i || 1, j || 1), e(p, i || 1, j || 1)], [u[0] * i + v[0] * j, u[1] * i + v[1] * j, u[2] * i + v[2] * j], col);
  }
  /** A square mast of bars: half its width below and above, in `n` bays, each braced crosswise. */
  mast(y0: number, y1: number, w0: number, w1: number, n: number, t: number, col: RGB, da = 0, dc = 0) {
    const K = [[1, 1], [-1, 1], [-1, -1], [1, -1]], P = (i: number, f: number): P3 => { const w = w0 + (w1 - w0) * f, [a, c] = K[i % 4]; return [da + a * w, dc + c * w, y0 + (y1 - y0) * f]; };
    for (let i = 0; i < 4; i++) { this.bar(P(i, 0), P(i, 1), t, col); for (let k = 0; k < n; k++) { this.bar(P(i, k / n), P(i + 1, k / n), t * 0.6, col); this.bar(P(i + (k % 2), k / n), P(i + 1 - (k % 2), (k + 1) / n), t * 0.6, col); } }
  }
  /** Columns in a ring. */
  ring(n: number, r: number, y0: number, y1: number, thick: number, col = this.wall, da = 0, dc = 0) { for (let i = 0; i < n; i++) { const t = ((i + 0.5) / n) * Math.PI * 2; this.turned([[thick, y0], [thick, y1]], col, 6, da + Math.cos(t) * r, dc + Math.sin(t) * r); } }
  /** The upright side that looks along (i, j), `o` from the middle: for clocks and windows on what stands up here. */
  side(i: number, j: number, o: number, half: number, lo: number, hi: number, da = 0, dc = 0) { const nx = this.ux * i - this.uz * j, nz = this.uz * i + this.ux * j, p = this.at(da + i * o, dc + j * o, 0); return new Face(this.s, p[0], p[2], nx, nz, half, lo, hi, this.wall); }
  sides(o: number, f: (s: Face) => void, da = 0, dc = 0) { for (const [i, j] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) f(this.side(i, j, o, o, 0, 0, da, dc)); }
}

/** Where a building's parts go. */
export class Site {
  private s: Stage; readonly wall: RGB;
  /** Walls and roofs asked for that the building does not have (the tests want none). */
  readonly missing: string[] = [];
  constructor(readonly house: NycBuilding, private walls: Wall[], b: Buf, ground: number, high: number) { this.s = new Stage(b, hash01(house.bin) * 0.999, high, ground); this.wall = hex(house.wall); }
  /** The walls that look toward `turn` (degrees clockwise of north), plane by plane from the outermost in: how far back, how long, how high. */
  planes(turn: number, tol = 12, single = false) {
    const t = (turn * Math.PI) / 180, nx = Math.sin(t), nz = -Math.cos(t), list: { o: number; u0: number; u1: number; lo: number; hi: number; area: number; nx: number; nz: number }[] = [];
    for (const w of this.walls) {
      if (w.nx * nx + w.nz * nz < Math.cos((tol * Math.PI) / 180)) continue;
      const o = (w.ax + (w.tx * w.len) / 2) * nx + (w.az + (w.tz * w.len) / 2) * nz, us = [w.ax * nz - w.az * nx, (w.ax + w.tx * w.len) * nz - (w.az + w.tz * w.len) * nx], area = w.len * (w.hi - w.lo);
      const p = single ? undefined : list.find((q) => Math.abs(q.o - o) < 0.8);
      if (!p) { list.push({ o, u0: Math.min(...us), u1: Math.max(...us), lo: w.lo, hi: w.hi, area, nx: w.nx * area, nz: w.nz * area }); continue; }
      p.o = (p.o * p.area + o * area) / (p.area + area); p.u0 = Math.min(p.u0, ...us); p.u1 = Math.max(p.u1, ...us); p.lo = Math.min(p.lo, w.lo); p.hi = Math.max(p.hi, w.hi); p.area += area; p.nx += w.nx * area; p.nz += w.nz * area;
    }
    return list.sort((p, q) => q.o - p.o);
  }
  /** One of them: the largest that begins at the ground, or the largest that ends at `hi`; none wider than `wide`. With `one`, a single wall instead of all in its plane. */
  face(turn: number, o: { hi?: number; wide?: number; one?: boolean } = {}): Face | null {
    const all = this.planes(turn, 12, o.one).filter((p) => (o.hi === undefined ? p.lo < 2.5 : Math.abs(p.hi - o.hi) < (o.one ? 0.25 : 1.5)) && p.area > 25 && p.u1 - p.u0 < (o.wide ?? Infinity));
    const p = all.sort((a, b) => b.area - a.area)[0]; if (!p) { this.missing.push(`face ${turn} ${JSON.stringify(o)}`); return null; }
    const l = Math.hypot(p.nx, p.nz), t = (turn * Math.PI) / 180, ax = Math.sin(t), az = -Math.cos(t), m = (p.u0 + p.u1) / 2;
    return new Face(this.s, ax * p.o + az * m, az * p.o - ax * m, p.nx / l, p.nz / l, (p.u1 - p.u0) / 2, p.lo, p.hi, this.wall);
  }
  /** The outermost corners toward `turn` as one side, where the survey has a gable instead of an upright wall. */
  hull(turn: number): Face {
    const { at } = this.house, t = (turn * Math.PI) / 180, x = Math.sin(t), z = -Math.cos(t), p: [number, number][] = []; for (let i = 0; i < at.length; i += 2) p.push([at[i] * x + at[i + 1] * z, at[i] * z - at[i + 1] * x]);
    const o = Math.max(...p.map((q) => q[0])), us = p.filter((q) => q[0] > o - 0.5).map((q) => q[1]), u0 = Math.min(...us), u1 = Math.max(...us), m = (u0 + u1) / 2;
    return new Face(this.s, x * o + z * m, z * o - x * m, x, z, (u1 - u0) / 2, 0, 0, this.wall);
  }
  /** The roofs at that height (or the highest there are), largest first, measured along `turn`. Pieces that touch count as one. */
  roofs(turn: number, y?: number): Roof[] {
    const b = this.house, want = y ?? Math.max(...b.roofs.map((r) => b.heights[r.h])), t = (turn * Math.PI) / 180, ux = Math.sin(t), uz = -Math.cos(t), list: number[][] = [];
    for (const r of b.roofs) {
      if (Math.abs(b.heights[r.h] - want) > 0.6) continue;
      let q = [Infinity, -Infinity, Infinity, -Infinity];
      for (const i of r.ring) { const x = b.at[i * 2], z = b.at[i * 2 + 1], a = x * ux + z * uz, c = z * ux - x * uz; q = [Math.min(q[0], a), Math.max(q[1], a), Math.min(q[2], c), Math.max(q[3], c)]; }
      for (let i = list.length - 1; i >= 0; i--) { const o = list[i]; if (o[0] < q[1] + 0.3 && q[0] < o[1] + 0.3 && o[2] < q[3] + 0.3 && q[2] < o[3] + 0.3) { q = [Math.min(q[0], o[0]), Math.max(q[1], o[1]), Math.min(q[2], o[2]), Math.max(q[3], o[3])]; list.splice(i, 1); } }
      list.push(q);
    }
    const size = (q: number[]) => (q[1] - q[0]) * (q[3] - q[2]);
    return list.sort((p, q) => size(q) - size(p)).map(([a0, a1, c0, c1]) => { const a = (a0 + a1) / 2, c = (c0 + c1) / 2; return new Roof(this.s, ux * a - uz * c, uz * a + ux * c, ux, uz, (a1 - a0) / 2, (c1 - c0) / 2, want, this.wall); });
  }
  /** The whole outline as one roof: for those that the survey has only as a flat block. */
  whole(turn: number): Roof {
    const r = this.house.outlines[0], t = (turn * Math.PI) / 180, ux = Math.sin(t), uz = -Math.cos(t), q = [Infinity, -Infinity, Infinity, -Infinity];
    for (let i = 0; i < r.length; i += 2) { const a = r[i] * ux + r[i + 1] * uz, c = r[i + 1] * ux - r[i] * uz; q[0] = Math.min(q[0], a); q[1] = Math.max(q[1], a); q[2] = Math.min(q[2], c); q[3] = Math.max(q[3], c); }
    const a = (q[0] + q[1]) / 2, c = (q[2] + q[3]) / 2; return new Roof(this.s, ux * a - uz * c, uz * a + ux * c, ux, uz, (q[1] - q[0]) / 2, (q[3] - q[2]) / 2, 0, this.wall);
  }
  roof(turn: number, y?: number): Roof | null { const r = this.roofs(turn, y)[0]; if (!r) this.missing.push(`roof ${turn} ${y}`); return r ?? null; }
}
