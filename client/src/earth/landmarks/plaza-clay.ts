// Clay for the statues of Grand Army Plaza: bodies are put together from limbs and lumps that run into each other
// smoothly, and a skin is laid over them, finer or coarser as asked. The same figure so gives the close and the far copy.
import type { Mesher, Tint } from './plaza-mesher.ts';

type P = readonly [number, number, number];
export interface Limb {
  /** How softly it runs into what is there already (m). */
  soft?: number;
  /** Pressed flat: a direction, and how thick it stays that way (1 = round). */
  flat?: readonly [number, number, number, number];
  /** Folds of cloth along it, or strands of hair: how deep (m), how many around it, how far they turn from one end to the other, where they begin. */
  folds?: readonly [number, number, number?, number?];
  /** Takes away instead of adding. */
  cut?: boolean;
}
/** The skin of a figure. */
export interface Skin { pos: Float32Array; nrm: Float32Array; /** How open to the light each corner lies. */ open: Float32Array; idx: Uint32Array }
/** Where a skin is put, `s` times as large; `mirror`: left and right change places. */
export interface Place { x?: number; y?: number; z?: number; turn?: number; s?: number; mirror?: boolean; /** Bowed forward around its own zero (radians), before anything else. */ bow?: number }

const W = 24, NIL: number[] = [];
export class Clay {
  private p: number[] = [];
  get limbs() { return this.p.length / W; }

  /** A limb from a to b, `ra` thick at one end and `rb` at the other. */
  limb(a: P, b: P, ra: number, rb: number, o: Limb = {}) {
    const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], l2 = x * x + y * y + z * z, l = Math.sqrt(l2) || 1;
    // Two directions across it, for the folds.
    let ux = z / l, uy = 0, uz = -x / l; const m = Math.hypot(ux, uz); if (m < 0.05) { ux = 1; uz = 0; } else { ux /= m; uz /= m; }
    const f = o.flat, k = f ? Math.hypot(f[0], f[1], f[2]) : 1, F = o.folds;
    this.p.push(a[0], a[1], a[2], x, y, z, l2 > 1e-9 ? 1 / l2 : 0, ra, rb, o.soft ?? 0.05, f ? f[0] / k : 0, f ? f[1] / k : 0, f ? f[2] / k : 0, f ? f[3] : 1,
      F ? F[0] : 0, F ? F[1] : 0, (F?.[2] ?? 0) * 6.2832, F?.[3] ?? 0, ux, uy, uz, l2 > 1e-9 ? l : 0, o.cut ? 1 : 0, 0);
    return this;
  }
  /** A limb through several points: x, y, z and how thick it is there. */
  line(q: readonly number[], o: Limb = {}) {
    for (let i = 4; i + 3 < q.length; i += 4) this.limb([q[i - 4], q[i - 3], q[i - 2]], [q[i], q[i + 1], q[i + 2]], q[i - 1], q[i + 3], o);
    return this;
  }
  lump(a: P, r: number, o: Limb = {}) { return this.limb(a, a, r, r, o); }

  private q = new Float64Array(0);
  /** How far this spot is from limb `i`. */
  private one(i: number, X: number, Y: number, Z: number) {
    const p = this.q, x = X - p[i], y = Y - p[i + 1], z = Z - p[i + 2], dx = p[i + 3], dy = p[i + 4], dz = p[i + 5];
    let t = (x * dx + y * dy + z * dz) * p[i + 6]; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const a = x - dx * t, b = y - dy * t, c = z - dz * t, f = p[i + 13]; let r = p[i + 7] + (p[i + 8] - p[i + 7]) * t;
    if (p[i + 14]) {
      const L = p[i + 21], ux = p[i + 18], uy = p[i + 19], uz = p[i + 20], vx = (dy * uz - dz * uy) / L, vy = (dz * ux - dx * uz) / L, vz = (dx * uy - dy * ux) / L;
      const turn = Math.atan2(a * vx + b * vy + c * vz, a * ux + b * uy + c * uz);
      r += p[i + 14] * Math.sin(turn * p[i + 15] + t * p[i + 16] + p[i + 17] + 0.6 * Math.sin(turn * 2 + 1));
    }
    if (f === 1) return Math.sqrt(a * a + b * b + c * c) - r;
    const fx = p[i + 10], fy = p[i + 11], fz = p[i + 12], n = a * fx + b * fy + c * fz, g = n * (1 / f - 1), h = n * (1 / (f * f) - 1);
    const a0 = a + fx * g, b0 = b + fy * g, c0 = c + fz * g, a1 = a + fx * h, b1 = b + fy * h, c1 = c + fz * h, k1 = Math.sqrt(a1 * a1 + b1 * b1 + c1 * c1) / (r * r);
    if (k1 < 1e-9) return -r * f;
    const k0 = Math.sqrt(a0 * a0 + b0 * b0 + c0 * c0) / r;
    return k0 * (k0 - 1) / k1;
  }
  private field(list: number[], x: number, y: number, z: number) {
    const p = this.q; let d = 9;
    for (let q = 0; q < list.length; q++) {
      const i = list[q], k = p[i + 9]; let e = this.one(i, x, y, z);
      if (p[i + 22]) { e = -e; const w = d - e, h = k - (w < 0 ? -w : w); d = w > 0 ? d : e; if (h > 0) d += h * h / k * 0.25; }
      else { const w = d - e, h = k - (w < 0 ? -w : w); d = w < 0 ? d : e; if (h > 0) d -= h * h / k * 0.25; }
    }
    return d;
  }

  /** The skin, in steps of `cell`; `fat`: this much thicker, so that thin legs are not lost in a coarse one. */
  skin(cell: number, fat = 0): Skin { const g = this.skinning(cell, fat); for (;;) { const n = g.next(); if (n.done) return n.value; } }
  /** The same in short steps. */
  *skinning(cell: number, fat = 0): Generator<void, Skin> {
    this.q = new Float64Array(this.p); let work = 0;
    const p = this.q, all: number[] = []; let x0 = 9e9, y0 = 9e9, z0 = 9e9, x1 = -9e9, y1 = -9e9, z1 = -9e9;
    for (let i = 0; i < p.length; i += W) {
      all.push(i); if (p[i + 22]) continue;
      const r = Math.max(p[i + 7], p[i + 8]) + p[i + 14] + fat;
      x0 = Math.min(x0, p[i] - r, p[i] + p[i + 3] - r); x1 = Math.max(x1, p[i] + r, p[i] + p[i + 3] + r);
      y0 = Math.min(y0, p[i + 1] - r, p[i + 1] + p[i + 4] - r); y1 = Math.max(y1, p[i + 1] + r, p[i + 1] + p[i + 4] + r);
      z0 = Math.min(z0, p[i + 2] - r, p[i + 2] + p[i + 5] - r); z1 = Math.max(z1, p[i + 2] + r, p[i + 2] + p[i + 5] + r);
    }
    const B = 4; x0 -= cell * 1.5; y0 -= cell * 1.5; z0 -= cell * 1.5;
    const bx = Math.ceil((x1 + cell * 1.5 - x0) / cell / B) + 1, by = Math.ceil((y1 + cell * 1.5 - y0) / cell / B) + 1, bz = Math.ceil((z1 + cell * 1.5 - z0) / cell / B) + 1;
    const nx = bx * B, ny = by * B, nz = bz * B, F = new Float32Array(nx * ny * nz).fill(1), R = B * cell * 0.87, blocks: { i: number; j: number; k: number; list: number[] }[] = [];
    // Only the limbs near a block count there, and a block without any is empty.
    for (let k = 0; k < bz; k++) for (let j = 0; j < by; j++) for (let i = 0; i < bx; i++) {
      const cx = x0 + (i * B + B / 2 - 0.5) * cell, cy = y0 + (j * B + B / 2 - 0.5) * cell, cz = z0 + (k * B + B / 2 - 0.5) * cell;
      let list = NIL, near = 9, deep = 9, cut = false;
      for (const q of all) { const d = this.one(q, cx, cy, cz) - fat; if (d < R + cell * 2 + p[q + 9] + p[q + 14]) { if (list === NIL) list = []; list.push(q); if (p[q + 22]) cut = true; else { near = Math.min(near, d - p[q + 9] * 0.5 - p[q + 14]); deep = Math.min(deep, d + p[q + 14]); } } }
      if (near > R + cell * 2) continue;
      if (!cut && deep < -R - cell * 2) { for (let c = 0; c < B; c++) for (let b = 0; b < B; b++) { const at = ((k * B + c) * ny + j * B + b) * nx + i * B; F.fill(-1, at, at + B); } continue; }
      blocks.push({ i, j, k, list }); if (blocks.length % 150 === 0) yield;
      for (let c = 0; c < B; c++) for (let b = 0; b < B; b++) { let at = ((k * B + c) * ny + j * B + b) * nx + i * B; for (let a = 0; a < B; a++, at++) F[at] = this.field(list, x0 + (i * B + a) * cell, y0 + (j * B + b) * cell, z0 + (k * B + c) * cell) - fat; }
    }
    // One corner in every cell the skin passes through, pulled to the middle of where it does.
    const num = new Int32Array(nx * ny * nz).fill(-1), pos: number[] = [], nrm: number[] = [], open: number[] = [], idx: number[] = [], sy = nx, sz = nx * ny, v = new Float64Array(8);
    yield;
    for (const { i, j, k, list } of blocks) { if (++work % 150 === 0) yield; for (let c = 0; c < B; c++) for (let b = 0; b < B; b++) for (let a = 0; a < B; a++) {
      const X = i * B + a, Y = j * B + b, Z = k * B + c; if (X + 1 >= nx || Y + 1 >= ny || Z + 1 >= nz) continue;
      const o = Z * sz + Y * sy + X; let inside = 0;
      for (let q = 0; q < 8; q++) { v[q] = F[o + (q & 1) + (q & 2 ? sy : 0) + (q & 4 ? sz : 0)]; if (v[q] < 0) inside++; }
      if (!inside || inside === 8) continue;
      let sx = 0, syy = 0, szz = 0, n = 0;
      for (let q = 0; q < 8; q++) for (let s = 1; s < 8; s <<= 1) if (!(q & s) && (v[q] < 0) !== (v[q | s] < 0)) { const t = v[q] / (v[q] - v[q | s]); sx += (q & 1) + (s === 1 ? t : 0); syy += ((q >> 1) & 1) + (s === 2 ? t : 0); szz += ((q >> 2) & 1) + (s === 4 ? t : 0); n++; }
      const px = x0 + (X + sx / n) * cell, py = y0 + (Y + syy / n) * cell, pz = z0 + (Z + szz / n) * cell, e = Math.min(cell * 0.4, 0.012 + fat);
      // Which way it looks, from the clay itself: folds finer than the skin still catch the light.
      const f1 = this.field(list, px + e, py - e, pz - e), f2 = this.field(list, px - e, py - e, pz + e), f3 = this.field(list, px - e, py + e, pz - e), f4 = this.field(list, px + e, py + e, pz + e);
      let ax = f1 - f2 - f3 + f4, ay = -f1 - f2 + f3 + f4, az = -f1 + f2 - f3 + f4; const l = Math.sqrt(ax * ax + ay * ay + az * az) || 1; ax /= l; ay /= l; az /= l;
      const g = Math.max(cell * 1.6, 0.09), w = (this.field(list, px + ax * g, py + ay * g, pz + az * g) - fat) / g;
      num[o] = pos.length / 3; pos.push(px, py, pz); nrm.push(ax, ay, az); open.push(0.5 + 0.5 * Math.max(0, Math.min(1, w)));
    } }
    for (const { i, j, k } of blocks) for (let c = 0; c < B; c++) for (let b = 0; b < B; b++) for (let a = 0; a < B; a++) {
      const X = i * B + a, Y = j * B + b, Z = k * B + c, o = Z * sz + Y * sy + X; if (num[o] < 0 && F[o] === 1) continue;
      const here = F[o] < 0;
      const quad = (d: number, u: number, w: number) => {
        if ((F[o + d] < 0) === here) return;
        const A = num[o - u - w], Bq = num[o - w], C = num[o], D = num[o - u]; if (A < 0 || Bq < 0 || C < 0 || D < 0) return;
        if (here) idx.push(A, Bq, C, A, C, D); else idx.push(A, C, Bq, A, D, C);
      };
      if (X && Y && Z) { if (X + 1 < nx) quad(1, sy, sz); if (Y + 1 < ny) quad(sy, sz, 1); if (Z + 1 < nz) quad(sz, 1, sy); }
    }
    return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), open: new Float32Array(open), idx: new Uint32Array(idx) };
  }
}

/** Puts a skin into a mesh. */
export function put(m: Mesher, k: Skin, t: Tint, w: Place = {}) {
  const s = w.s ?? 1, f = w.mirror ? -1 : 1; m.at(w.x ?? 0, w.z ?? 0, w.turn ?? 0, w.y ?? 0);
  const first = m.verts, c = Math.cos(w.bow ?? 0), n = Math.sin(w.bow ?? 0), P = k.pos, N = k.nrm;
  for (let i = 0; i < P.length; i += 3) { const o = k.open[i / 3]; m.vert(P[i] * s * f, (P[i + 1] * c - P[i + 2] * n) * s, (P[i + 1] * n + P[i + 2] * c) * s, N[i] * f, N[i + 1] * c - N[i + 2] * n, N[i + 1] * n + N[i + 2] * c, [t[0] * o, t[1] * o, t[2] * o]); }
  for (let i = 0; i < k.idx.length; i += 3) if (w.mirror) m.tri(first + k.idx[i], first + k.idx[i + 2], first + k.idx[i + 1]); else m.tri(first + k.idx[i], first + k.idx[i + 1], first + k.idx[i + 2]);
}

/** A leaf or a feather: from its root to its tip, `wide` along `side`, bent and with a ridge on its upper face. Seen from both sides. */
export function leaf(m: Mesher, a: P, b: P, side: P, wide: number, t: Tint, bend = 0, blunt = 0.35) {
  const l = Math.hypot(...side) || 1, sx = side[0] / l, sy = side[1] / l, sz = side[2] / l, dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  let nx = dy * sz - dz * sy, ny = dz * sx - dx * sz, nz = dx * sy - dy * sx; const n = Math.hypot(nx, ny, nz) || 1; nx /= n; ny /= n; nz /= n;
  const rows = [[0, 0.45, 0], [0.4, 1, 1], [0.8, 0.85, 0.7], [1, blunt, 0]], len = Math.hypot(dx, dy, dz);
  for (const f of [1, -1]) {
    const first = m.verts;
    for (const [q, w, up] of rows) for (const e of [-1, 0, 1]) {
      const h = up * bend * len + (e ? 0 : wide * 0.16), k = e * wide * w / 2;
      const ax = nx * f + sx * e * 0.45 * f, ay = ny * f + sy * e * 0.45 * f, az = nz * f + sz * e * 0.45 * f, q1 = Math.hypot(ax, ay, az), c = q < 0.2 ? 0.7 : 1;
      m.vert(a[0] + dx * q + sx * k + nx * h, a[1] + dy * q + sy * k + ny * h, a[2] + dz * q + sz * k + nz * h, ax / q1, ay / q1, az / q1, [t[0] * c, t[1] * c, t[2] * c]);
    }
    for (let r = 0; r < 3; r++) for (let e = 0; e < 2; e++) { const i = first + r * 3 + e; if (f < 0) { m.tri(i, i + 1, i + 4); m.tri(i, i + 4, i + 3); } else { m.tri(i, i + 4, i + 1); m.tri(i, i + 3, i + 4); } }
  }
}
