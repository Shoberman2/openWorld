// A small, fast geometry writer for the hand-built Plaza Hotel and its square: everything of one material goes into
// one indexed mesh. Shapes are given in a front's own frame: u to the right as you face the wall, y up, d out of the wall.
import * as THREE from 'three';

/** A linear color as three 16-bit numbers. */
export type Tint = readonly [number, number, number];
export function tint(hex: number, k = 1): Tint {
  const c = new THREE.Color(hex), q = (v: number) => Math.max(0, Math.min(65535, Math.round(v * k * 65535)));
  return [q(c.r), q(c.g), q(c.b)];
}
export const shade = (t: Tint, k: number): Tint => [Math.min(65535, t[0] * k), Math.min(65535, t[1] * k), Math.min(65535, t[2] * k)];

/** Which faces a box leaves out. */
export const NO = { back: 1, front: 2, left: 4, right: 8, top: 16, bottom: 32 };

export class Mesher {
  private pos: Float32Array; private nrm: Int8Array; private col: Uint16Array; private uvs: Float32Array | null; private idx: Uint32Array;
  verts = 0; private n = 0;
  /** Which way the wall being worked on looks, and how far out it stands. */
  turn = 0; depth = 0;
  // The frame: world = o + u·(ux, uz) + d·(nx, nz).
  private ox = 0; private oy = 0; private oz = 0; private ux = 1; private uz = 0; private nx = 0; private nz = 1;
  /** Meters one texture tile covers (across, up); none: no picture on this material. */
  constructor(private tile: [number, number] | null, room = 4096) {
    this.pos = new Float32Array(room * 3); this.nrm = new Int8Array(room * 4); this.col = new Uint16Array(room * 4);
    this.uvs = tile ? new Float32Array(room * 2) : null; this.idx = new Uint32Array(room * 2);
  }
  get triangles() { return this.n / 3; }

  /** Work on a wall that looks along `turn` (radians from +z towards +x), with its u = 0, d = 0 at (x, z) and y = 0 at `y`. */
  at(x: number, z: number, turn: number, y = 0) {
    this.ox = x; this.oy = y; this.oz = z; this.nx = Math.sin(turn); this.nz = Math.cos(turn);
    if (Math.abs(this.nx) < 1e-9) this.nx = 0; if (Math.abs(this.nz) < 1e-9) this.nz = 0;
    this.ux = this.nz; this.uz = -this.nx; this.turn = turn; this.depth = x * this.nx + z * this.nz;
    return this;
  }

  private grow(v: number, i: number) {
    if ((this.verts + v) * 3 > this.pos.length) {
      const room = Math.max(this.pos.length / 3 * 2, this.verts + v);
      const p = new Float32Array(room * 3); p.set(this.pos); this.pos = p;
      const m = new Int8Array(room * 4); m.set(this.nrm); this.nrm = m;
      const c = new Uint16Array(room * 4); c.set(this.col); this.col = c;
      if (this.uvs) { const t = new Float32Array(room * 2); t.set(this.uvs); this.uvs = t; }
    }
    if (this.n + i > this.idx.length) { const t = new Uint32Array(Math.max(this.idx.length * 2, this.n + i)); t.set(this.idx); this.idx = t; }
  }

  /** Everything written stands this much higher than given, and is then stretched by `tall`: see LIFT and RISE in plaza-facts.ts. */
  lift = 0; tall = 1;
  /** For the light copy seen from far away: faces smaller than this (m²) are left out, and round things get fewer sides. */
  least = 0;

  /** Where a point of the front lies in the model. */
  spot(u: number, y: number, d: number): [number, number, number] { return [this.ox + u * this.ux + d * this.nx, this.oy + (y + this.lift) * this.tall, this.oz + u * this.uz + d * this.nz]; }
  /** One corner, with its normal in the front's frame. Returns its number. */
  vert(u: number, y: number, d: number, a: number, b: number, c: number, t: Tint, s?: number, v?: number) {
    this.grow(1, 0);
    const i = this.verts++, p = i * 3, q = i * 4;
    this.pos[p] = this.ox + u * this.ux + d * this.nx; this.pos[p + 1] = this.oy + (y + this.lift) * this.tall; this.pos[p + 2] = this.oz + u * this.uz + d * this.nz;
    this.nrm[q] = Math.round((a * this.ux + c * this.nx) * 127); this.nrm[q + 1] = Math.round(b * 127); this.nrm[q + 2] = Math.round((a * this.uz + c * this.nz) * 127);
    this.col[q] = t[0]; this.col[q + 1] = t[1]; this.col[q + 2] = t[2]; this.col[q + 3] = 65535;
    if (this.uvs) { this.uvs[i * 2] = s ?? (u + d) / this.tile![0]; this.uvs[i * 2 + 1] = v ?? y / this.tile![1]; }
    return i;
  }
  tri(a: number, b: number, c: number) { this.grow(0, 3); this.idx[this.n++] = a; this.idx[this.n++] = b; this.idx[this.n++] = c; }

  /** A flat four-sided face, corners against the clock as seen from outside. */
  quad(u0: number, y0: number, d0: number, u1: number, y1: number, d1: number, u2: number, y2: number, d2: number, u3: number, y3: number, d3: number, t: Tint, cell?: ArrayLike<number>) {
    const ax = u2 - u0, ay = y2 - y0, az = d2 - d0, bx = u3 - u1, by = y3 - y1, bz = d3 - d1;
    let a = ay * bz - az * by, b = az * bx - ax * bz, c = ax * by - ay * bx;
    const l = Math.hypot(a, b, c) || 1; if (this.least && !cell && l < this.least * 2) return -1; a /= l; b /= l; c /= l;
    this.grow(4, 6);
    const i = this.vert(u0, y0, d0, a, b, c, t, cell?.[0], cell?.[1]);
    this.vert(u1, y1, d1, a, b, c, t, cell?.[2], cell?.[1]);
    this.vert(u2, y2, d2, a, b, c, t, cell?.[2], cell?.[3]);
    this.vert(u3, y3, d3, a, b, c, t, cell?.[0], cell?.[3]);
    const I = this.idx; let n = this.n;
    I[n++] = i; I[n++] = i + 1; I[n++] = i + 2; I[n++] = i; I[n++] = i + 2; I[n++] = i + 3; this.n = n;
    return i;
  }
  /** A flat triangle, corners against the clock as seen from outside. */
  tri3(u0: number, y0: number, d0: number, u1: number, y1: number, d1: number, u2: number, y2: number, d2: number, t: Tint) {
    const ax = u1 - u0, ay = y1 - y0, az = d1 - d0, bx = u2 - u0, by = y2 - y0, bz = d2 - d0;
    let a = ay * bz - az * by, b = az * bx - ax * bz, c = ax * by - ay * bx;
    const l = Math.hypot(a, b, c) || 1; if (this.least && l < this.least) return; a /= l; b /= l; c /= l;
    const i = this.vert(u0, y0, d0, a, b, c, t); this.vert(u1, y1, d1, a, b, c, t); this.vert(u2, y2, d2, a, b, c, t);
    this.tri(i, i + 1, i + 2);
  }
  /** A piece of wall in the plane d. */
  wall(u0: number, u1: number, y0: number, y1: number, d: number, t: Tint, cell?: ArrayLike<number>) { this.quad(u0, y0, d, u1, y0, d, u1, y1, d, u0, y1, d, t, cell); }
  /** A level surface looking up at height y. */
  floor(u0: number, u1: number, d0: number, d1: number, y: number, t: Tint) { this.quad(u0, y, d1, u1, y, d1, u1, y, d0, u0, y, d0, t); }
  /** A box from d0 (back) to d1 (front); without the faces in `no` (its back never shows, so it is left out unless asked for). */
  box(u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, t: Tint, no = NO.back) {
    if (!(no & NO.front)) this.quad(u0, y0, d1, u1, y0, d1, u1, y1, d1, u0, y1, d1, t);
    if (!(no & NO.back)) this.quad(u1, y0, d0, u0, y0, d0, u0, y1, d0, u1, y1, d0, t);
    if (!(no & NO.left)) this.quad(u0, y0, d0, u0, y0, d1, u0, y1, d1, u0, y1, d0, t);
    if (!(no & NO.right)) this.quad(u1, y0, d1, u1, y0, d0, u1, y1, d0, u1, y1, d1, t);
    if (!(no & NO.top)) this.quad(u0, y1, d1, u1, y1, d1, u1, y1, d0, u0, y1, d0, t);
    if (!(no & NO.bottom)) this.quad(u0, y0, d0, u1, y0, d0, u1, y0, d1, u0, y0, d1, t);
  }
  /** A molding along the wall from u0 to u1: its outline is (d, y) pairs from the bottom up. Its ends are closed, as deep as where it starts or stops. */
  molding(u0: number, u1: number, pr: number[], t: Tint, ends = true) {
    for (let i = 0; i + 3 < pr.length; i += 2) this.quad(u0, pr[i + 1], pr[i], u1, pr[i + 1], pr[i], u1, pr[i + 3], pr[i + 2], u0, pr[i + 3], pr[i + 2], t);
    if (!ends) return; const e = Math.min(pr[0], pr[pr.length - 2]);
    for (let i = 0; i + 3 < pr.length; i += 2) {
      this.quad(u0, pr[i + 1], e, u0, pr[i + 1], pr[i], u0, pr[i + 3], pr[i + 2], u0, pr[i + 3], e, t);
      this.quad(u1, pr[i + 1], pr[i], u1, pr[i + 1], e, u1, pr[i + 3], e, u1, pr[i + 3], pr[i + 2], t);
    }
  }
  /** Something turned on a lathe: (radius, y) pairs from the bottom up, around (u, d). `from`, `to`: only part of the round, 0 = out of the wall. */
  lathe(u: number, d: number, pr: number[], seg: number, t: Tint, from = -Math.PI, to = Math.PI, colors?: Tint[]) {
    if (this.least) { let r = 0; for (let i = 0; i < pr.length; i += 2) r = Math.max(r, pr[i]); if (r * (pr[pr.length - 1] - pr[1]) * (to - from) < this.least * 8) return; seg = Math.max(5, Math.ceil(seg * 0.55)); pr = plainer(pr, 0.13); }
    const rows = pr.length / 2, w = seg + 1;
    const first = this.verts; this.grow(rows * w, (rows - 1) * seg * 6);
    for (let r = 0; r < rows; r++) {
      // The normal between the pieces below and above; a hard edge is made by giving a point twice.
      const a = Math.max(0, r - 1), b = Math.min(rows - 1, r + 1);
      let dy = pr[b * 2 + 1] - pr[a * 2 + 1], dr = pr[b * 2] - pr[a * 2];
      if (r > 0 && pr[r * 2] === pr[r * 2 - 2] && pr[r * 2 + 1] === pr[r * 2 - 1]) { dy = pr[b * 2 + 1] - pr[r * 2 + 1]; dr = pr[b * 2] - pr[r * 2]; }
      else if (r + 1 < rows && pr[r * 2] === pr[r * 2 + 2] && pr[r * 2 + 1] === pr[r * 2 + 3]) { dy = pr[r * 2 + 1] - pr[a * 2 + 1]; dr = pr[r * 2] - pr[a * 2]; }
      const l = Math.hypot(dy, dr) || 1;
      for (let s = 0; s <= seg; s++) {
        const q = from + (to - from) * s / seg, sn = Math.sin(q), cs = Math.cos(q);
        this.vert(u + sn * pr[r * 2], pr[r * 2 + 1], d + cs * pr[r * 2], sn * dy / l, -dr / l, cs * dy / l, colors?.[r] ?? t, q * pr[0] / (this.tile?.[0] ?? 1));
      }
    }
    for (let r = 0; r + 1 < rows; r++) {
      if (pr[r * 2] === pr[r * 2 + 2] && pr[r * 2 + 1] === pr[r * 2 + 3]) continue;
      for (let s = 0; s < seg; s++) {
        const a = first + r * w + s, b = a + 1, c = a + w, e = c + 1;
        if (pr[r * 2] > 1e-6) this.tri(a, b, e);
        if (pr[r * 2 + 2] > 1e-6) this.tri(a, e, c);
      }
    }
  }
  /** A bar with four sides through points (u, y, d), `r` thick (half its width); `end`: its half width at the far end. */
  bar(p: number[], r: number, t: Tint, end = r, flat = 1) {
    const n = p.length / 3; let last = -1;
    if (this.least) { let l = 0; for (let i = 3; i < p.length; i += 3) l += Math.hypot(p[i] - p[i - 3], p[i + 1] - p[i - 2], p[i + 2] - p[i - 1]); if (l * r < this.least) return; }
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1) * 3, b = Math.min(n - 1, i + 1) * 3;
      let x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2]; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
      // Two directions across it.
      let ax = z, ay = 0, az = -x; let m = Math.hypot(ax, az); if (m < 0.05) { ax = 1; az = 0; m = 1; } ax /= m; az /= m;
      const bx = y * az - z * ay, by = z * ax - x * az, bz = x * ay - y * ax, R = r + (end - r) * i / Math.max(1, n - 1);
      const f = this.verts;
      for (const [s, c] of ROUND) this.vert(p[i * 3] + (ax * s + bx * c * flat) * R, p[i * 3 + 1] + (ay * s + by * c * flat) * R, p[i * 3 + 2] + (az * s + bz * c * flat) * R, ax * s * 0.7 + bx * c * 0.7, ay * s * 0.7 + by * c * 0.7, az * s * 0.7 + bz * c * 0.7, t);
      if (last >= 0) for (let k = 0; k < 4; k++) { const k2 = (k + 1) % 4; this.tri(last + k, f + k2, f + k); this.tri(last + k, last + k2, f + k2); }
      last = f;
    }
  }
  /** A ball, squashed by sy. */
  ball(u: number, y: number, d: number, r: number, t: Tint, seg = 8, rows = 5, sy = 1) {
    const pr: number[] = [];
    for (let i = 0; i <= rows; i++) { const a = Math.PI * i / rows; pr.push(Math.sin(a) * r, y - Math.cos(a) * r * sy); }
    this.lathe(u, d, pr, seg, t);
  }
  /** A flat shape lying in the wall, `d0` to `d1` thick: outline as (u, y) pairs against the clock, star-shaped around its middle. */
  plate(o: number[], d0: number, d1: number, t: Tint, sides = true, back = false) {
    let mu = 0, my = 0; const n = o.length / 2;
    if (this.least) { let a = 0; for (let i = 0, j = o.length - 2; i < o.length; j = i, i += 2) a += o[j] * o[i + 1] - o[i] * o[j + 1]; if (Math.abs(a) < this.least * 2) return; sides = false; }
    for (let i = 0; i < n; i++) { mu += o[i * 2] / n; my += o[i * 2 + 1] / n; }
    const m = this.vert(mu, my, d1, 0, 0, 1, t), f = this.verts;
    for (let i = 0; i < n; i++) this.vert(o[i * 2], o[i * 2 + 1], d1, 0, 0, 1, t);
    for (let i = 0; i < n; i++) this.tri(m, f + i, f + (i + 1) % n);
    if (back) { const mb = this.vert(mu, my, d0, 0, 0, -1, t), g = this.verts; for (let i = 0; i < n; i++) this.vert(o[i * 2], o[i * 2 + 1], d0, 0, 0, -1, t); for (let i = 0; i < n; i++) this.tri(mb, g + (i + 1) % n, g + i); }
    if (sides) for (let i = 0; i < n; i++) { const j = (i + 1) % n; this.quad(o[i * 2], o[i * 2 + 1], d1, o[i * 2], o[i * 2 + 1], d0, o[j * 2], o[j * 2 + 1], d0, o[j * 2], o[j * 2 + 1], d1, t); }
  }

  geometry() {
    const g = new THREE.BufferGeometry(), v = this.verts;
    g.setAttribute('position', new THREE.BufferAttribute(this.pos.slice(0, v * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nrm.slice(0, v * 4), 4, true));
    g.setAttribute('color', new THREE.BufferAttribute(this.col.slice(0, v * 4), 4, true));
    if (this.uvs) g.setAttribute('uv', new THREE.BufferAttribute(this.uvs.slice(0, v * 2), 2));
    g.setIndex(new THREE.BufferAttribute(v < 65536 ? new Uint16Array(this.idx.subarray(0, this.n)) : this.idx.slice(0, this.n), 1));
    return g;
  }
  mesh(mat: THREE.Material, name: string, shadow = true) {
    const m = new THREE.Mesh(this.geometry(), mat);
    m.name = name; m.castShadow = shadow; m.receiveShadow = true;
    return m;
  }
}
/** An outline of (radius, y) pairs without the points that lie closer than `e` to the line between its neighbors. */
function plainer(pr: number[], e: number): number[] {
  const n = pr.length / 2; let far = 0, at = -1;
  for (let i = 1; i + 1 < n; i++) { const f = (pr[i * 2 + 1] - pr[1]) / ((pr[n * 2 - 1] - pr[1]) || 1), d = Math.abs(pr[i * 2] - pr[0] - (pr[n * 2 - 2] - pr[0]) * f); if (d > far) { far = d; at = i; } }
  return far < e ? [pr[0], pr[1], pr[n * 2 - 2], pr[n * 2 - 1]] : [...plainer(pr.slice(0, at * 2 + 2), e).slice(0, -2), ...plainer(pr.slice(at * 2), e)];
}
const ROUND: [number, number][] = [[1, 1], [-1, 1], [-1, -1], [1, -1]];

/** A molding carried around corners: `path` = (x, z) pairs with the outside on the left hand as you walk (west to east along 58th Street, north up Fifth Avenue, west along the park), outline (d, y) from the bottom up. */
export function sweep(m: Mesher, path: number[], pr: number[], t: Tint, closed = false, ends = false) {
  const n = path.length / 2, segs = closed ? n : n - 1;
  const dir = (i: number) => { const a = ((i % n) + n) % n, b = (a + 1) % n, x = path[b * 2] - path[a * 2], z = path[b * 2 + 1] - path[a * 2 + 1], l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
  const out = (i: number) => { const [x, z] = dir(i); return [-z, x]; };
  const mit = (i: number) => {
    const a = closed || i > 0 ? out(i - 1) : out(0), b = closed || i < n - 1 ? out(i) : out(n - 2);
    let x = a[0] + b[0], z = a[1] + b[1]; const l = Math.hypot(x, z) || 1; x /= l; z /= l;
    const k = 1 / Math.max(0.35, x * a[0] + z * a[1]); return [x * k, z * k];
  };
  m.at(0, 0, 0);
  for (let s = 0; s < segs; s++) {
    const e = (s + 1) % n, A = mit(s), B = mit(s + 1 === n && closed ? 0 : s + 1), ax = path[s * 2], az = path[s * 2 + 1], bx = path[e * 2], bz = path[e * 2 + 1];
    for (let i = 0; i + 3 < pr.length; i += 2) {
      const d0 = pr[i], y0 = pr[i + 1], d1 = pr[i + 2], y1 = pr[i + 3];
      m.quad(ax + A[0] * d0, y0, az + A[1] * d0, bx + B[0] * d0, y0, bz + B[1] * d0, bx + B[0] * d1, y1, bz + B[1] * d1, ax + A[0] * d1, y1, az + A[1] * d1, t);
      // Closed where it starts and where it stops.
      if (ends && s === 0) m.quad(ax, y0, az, ax + A[0] * d0, y0, az + A[1] * d0, ax + A[0] * d1, y1, az + A[1] * d1, ax, y1, az, t);
      if (ends && s === segs - 1) m.quad(bx + B[0] * d0, y0, bz + B[1] * d0, bx, y0, bz, bx, y1, bz, bx + B[0] * d1, y1, bz + B[1] * d1, t);
    }
  }
}
