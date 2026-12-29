// What stands out from a wall or on a roof: cornices, ledges, awnings, signs, stoops, fire escapes, gables, water towers. Every face
// carries the attributes the facade shader reads (style.ts): `sd` is the building's seed, `h` its height, `gmin` its ground.
import { GROUND_KIND } from './facades.ts';
import { type Buf, hash01 } from './geo.ts';

export type RGB = [number, number, number];
/** Where the streets are, by a grid over the tile: 2 an avenue, 1 a side street, 0 none. */
interface Streets { get(x: number, z: number): number }

// Awning canvas (dark green, burgundy, navy, black, tan, red, slate, brown) and blade-sign colors.
const AWNINGS: RGB[] = [[34, 72, 48], [112, 30, 32], [30, 44, 76], [30, 30, 32], [150, 122, 84], [140, 34, 26], [82, 86, 90], [96, 60, 36]];
const STRIPES: RGB[] = [[30, 72, 50], [120, 28, 34], [32, 50, 96], [150, 40, 32]];
/** Facade codes for trim faces (see style.ts): plain, lit sign, awning canvas, striped canvas. */
const TRIM = -3, LIT = -4, CANVAS = -5, STRIPED = -6;

/** A map point of interest on a wall: how far along it (m) and its street-level kind. */
export interface WallPoi { u: number; g: number }

/** How a gabled roof lies on a footprint: its ridge along the long side. Null if the footprint isn't boxy enough. */
function gableOn(ring: number[], area: number) {
  const n = ring.length / 2;
  let best = 0, ux = 1, uz = 0;
  for (let q = 0; q < n; q++) {
    const p2 = (q + 1) % n;
    const dx = ring[p2 * 2] - ring[q * 2], dz = ring[p2 * 2 + 1] - ring[q * 2 + 1], l = Math.hypot(dx, dz);
    if (l > best) { best = l; ux = dx / l; uz = dz / l; }
  }
  let vx = -uz, vz = ux;
  let cx = 0, cz = 0;
  for (let q = 0; q < n; q++) { cx += ring[q * 2]; cz += ring[q * 2 + 1]; }
  cx /= n; cz /= n;
  let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
  for (let q = 0; q < n; q++) {
    const px = ring[q * 2] - cx, pz = ring[q * 2 + 1] - cz;
    const a = px * ux + pz * uz, bb = px * vx + pz * vz;
    a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, bb); b1 = Math.max(b1, bb);
  }
  let L = a1 - a0, W = b1 - b0;
  if (area / (L * W) < 0.8 || W < 3 || W > 24 || L > 70) return null;
  if (W > L) { // ridge along the longer extent
    [ux, uz, vx, vz] = [vx, vz, -ux, -uz];
    [a0, a1, b0, b1] = [b0, b1, -a1, -a0];
    [L, W] = [W, L];
  }
  return { ux, uz, vx, vz, cx, cz, a0, a1, b0, b1, W, rise: Math.min(Math.max(W * 0.42, 1.6), 5.5) };
}
/** How far the ridge of a gabled roof would stand above its eaves, or 0 where none fits. */
export const gableRise = (ring: number[], area: number) => gableOn(ring, area)?.rise ?? 0;

/** Gabled roof over a near-rectangular footprint, ridge along the long side, eaves at `top`. Returns false if the footprint isn't boxy enough. */
export function gable(b: Buf, ring: number[], area: number, top: number, h: number, gmin: number, sd: number, wall: [number, number, number], roof: [number, number, number]) {
  const on = gableOn(ring, area);
  if (!on) return false;
  const { ux, uz, vx, vz, cx, cz, a0, a1, b0, b1, W, rise } = on;
  const o = 0.35;
  const P = (a: number, bb: number, y: number): [number, number, number] => [cx + ux * a + vx * bb, y, cz + uz * a + vz * bb];
  const mid = (b0 + b1) / 2;
  const ridgeA = P(a0 - o, mid, top + rise), ridgeB = P(a1 + o, mid, top + rise);
  const eave = top - o * (rise / (W / 2));
  const l0 = P(a0 - o, b0 - o, eave), l1 = P(a1 + o, b0 - o, eave), r0 = P(a0 - o, b1 + o, eave), r1 = P(a1 + o, b1 + o, eave);
  const face = (pts: [number, number, number][], col: [number, number, number], fac: (p: [number, number, number]) => [number, number, number, number], want: [number, number, number]) => {
    const [A, Bp, C] = pts;
    const e1 = [Bp[0] - A[0], Bp[1] - A[1], Bp[2] - A[2]], e2 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    let nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
    const flip = nx * want[0] + ny * want[1] + nz * want[2] < 0;
    if (flip) { nx = -nx; ny = -ny; nz = -nz; }
    const l = Math.hypot(nx, ny, nz) || 1;
    const base = b.count;
    for (const p of pts) { b.v(p[0], p[1], p[2]); b.nrm.push(nx / l, ny / l, nz / l); b.col.push(...col); b.fac.push(...fac(p)); b.seed.push(sd); }
    if (pts.length === 3) { if (flip) b.tri(base, base + 2, base + 1); else b.tri(base, base + 1, base + 2); }
    else if (flip) { b.tri(base, base + 2, base + 1); b.tri(base, base + 3, base + 2); } else b.quad(base, base + 1, base + 2, base + 3);
  };
  const roofFac = (): [number, number, number, number] => [0, h, -1, h];
  // Slopes (normals tilt up and out toward each eave side).
  face([l0, l1, ridgeB, ridgeA], roof, roofFac, [-vx, 1, -vz]);
  face([r0, r1, ridgeB, ridgeA], roof, roofFac, [vx, 1, vz]);
  // Gable ends (wall-colored triangles over the end walls).
  const g0 = P(a0, b0, top), g1 = P(a0, b1, top), gt = P(a0, mid, top + rise);
  const g2 = P(a1, b0, top), g3 = P(a1, b1, top), gt2 = P(a1, mid, top + rise);
  const gfac = (p: [number, number, number]): [number, number, number, number] => [0, p[1] - gmin, -2, h];
  face([g0, g1, gt], wall, gfac, [-ux, 0, -uz]);
  face([g2, g3, gt2], wall, gfac, [ux, 0, uz]);
  // Undersides of the overhang are skipped; from the street the eaves read fine.
  return true;
}

/** A small box on a roof (facade code 0 = plain roof material). */
export function roofBox(b: Buf, x: number, z: number, w: number, d: number, y0: number, y1: number, col: [number, number, number], sd: number, h: number) {
  const xs = [x - w / 2, x + w / 2], zs = [z - d / 2, z + d / 2];
  const faces: [number[], [number, number, number]][] = [
    [[xs[0], zs[1], xs[1], zs[1]], [0, 0, 1]], [[xs[1], zs[1], xs[1], zs[0]], [1, 0, 0]],
    [[xs[1], zs[0], xs[0], zs[0]], [0, 0, -1]], [[xs[0], zs[0], xs[0], zs[1]], [-1, 0, 0]],
  ];
  const shade = (k: number): [number, number, number] => [col[0] * k, col[1] * k, col[2] * k];
  for (const [[ax, az, bx, bz], n] of faces) {
    const base = b.count;
    for (const [px, py, pz] of [[ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az]]) { b.v(px, py, pz); b.nrm.push(...n); b.col.push(...shade(0.92)); b.fac.push(0, h, 0, h); b.seed.push(sd); }
    b.quad(base, base + 1, base + 2, base + 3);
  }
  const base = b.count;
  for (const [px, pz] of [[xs[0], zs[0]], [xs[1], zs[0]], [xs[1], zs[1]], [xs[0], zs[1]]]) { b.v(px, y1, pz); b.nrm.push(0, 1, 0); b.col.push(...col); b.fac.push(0, h, 0, h); b.seed.push(sd); }
  b.tri(base, base + 3, base + 2); b.tri(base, base + 2, base + 1);
}

/** The classic Manhattan rooftop water tank: a wooden barrel with a cone hat, up on short legs. */
export function waterTower(b: Buf, x: number, z: number, roofY: number, sd: number, h: number) {
  const r = 2.1, legs = 2.4, body = 3.6, hat = 1.3, seg = 10;
  const wood: [number, number, number] = [128, 92, 62], dark: [number, number, number] = [70, 62, 56];
  const ring = (y: number, rad: number) => Array.from({ length: seg }, (_, i) => [x + Math.cos((i / seg) * Math.PI * 2) * rad, y, z + Math.sin((i / seg) * Math.PI * 2) * rad]);
  const lo = ring(roofY + legs, r), hi = ring(roofY + legs + body, r);
  for (let i = 0; i < seg; i++) {
    const j = (i + 1) % seg, a = (i + 0.5) / seg * Math.PI * 2;
    const base = b.count;
    for (const p of [lo[i], lo[j], hi[j], hi[i]]) { b.v(p[0], p[1], p[2]); b.nrm.push(Math.cos(a), 0, Math.sin(a)); b.col.push(...wood); b.fac.push(0, h, 0, h); b.seed.push(sd); }
    b.tri(base, base + 2, base + 1); b.tri(base, base + 3, base + 2);
    // Cone hat.
    const tip = [x, roofY + legs + body + hat, z];
    const hb = b.count;
    for (const p of [hi[i], hi[j], tip]) { b.v(p[0], p[1], p[2]); b.nrm.push(Math.cos(a) * 0.7, 0.7, Math.sin(a) * 0.7); b.col.push(...dark); b.fac.push(0, h, 0, h); b.seed.push(sd); }
    b.tri(hb, hb + 2, hb + 1);
  }
  // Legs.
  for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) roofBox(b, x + dx * r * 0.6, z + dz * r * 0.6, 0.25, 0.25, roofY, roofY + legs, dark, sd, h);
}

/** Stone trim for a wall color: brick gets pale limestone dressings, render a lighter shade of itself. */
export function trimColor(w: [number, number, number], key: number): [number, number, number] {
  const lum = 0.2126 * w[0] + 0.7152 * w[1] + 0.0722 * w[2];
  const k = 0.92 + hash01(key + 41) * 0.12;
  if (w[0] / Math.max(1, w[1]) > 1.25 && lum < 140) return [196 * k, 188 * k, 172 * k];
  return [(w[0] + (216 - w[0]) * 0.35) * k, (w[1] + (211 - w[1]) * 0.35) * k, (w[2] + (200 - w[2]) * 0.35) * k];
}

/** The ring pushed out (d > 0) or in (d < 0) along its outward normals, mitered at the corners. */
export function offsetRing(ring: number[], d: number) {
  const n = ring.length / 2, out: number[] = [];
  for (let q = 0; q < n; q++) {
    const p = (q + n - 1) % n, nx = (q + 1) % n;
    const ax = ring[p * 2], az = ring[p * 2 + 1], bx = ring[q * 2], bz = ring[q * 2 + 1], cx = ring[nx * 2], cz = ring[nx * 2 + 1];
    const l0 = Math.hypot(bx - ax, bz - az) || 1, l1 = Math.hypot(cx - bx, cz - bz) || 1;
    const n0x = -(bz - az) / l0, n0z = (bx - ax) / l0, n1x = -(cz - bz) / l1, n1z = (cx - bx) / l1;
    let mx = n0x + n1x, mz = n0z + n1z;
    const ml = Math.hypot(mx, mz) || 1;
    mx /= ml; mz /= ml;
    const k = Math.min(2.5, 1 / Math.max(0.4, mx * n1x + mz * n1z));
    out.push(bx + mx * d * k, bz + mz * d * k);
  }
  return out;
}

/** One flat face (4 corners, given normal) with trim attributes: facade code -3 (plain) or -4 (lit sign). */
export function face4(b: Buf, p: number[][], n: [number, number, number], col: RGB, u0: number, u1: number, gmin: number, sd: number, h: number, code = -3) {
  const base = b.count;
  p.forEach((v, i) => { b.v(v[0], v[1], v[2]); b.nrm.push(...n); b.col.push(...col); b.fac.push(i === 1 || i === 2 ? u1 : u0, v[1] - gmin, code, h); b.seed.push(sd); });
  b.quad(base, base + 1, base + 2, base + 3);
}

/** Cornice + parapet: a band projecting `proj` out from yBot up to yTop, `thick` deep, its inner face down to the roof. */
export function trimBand(b: Buf, ring: number[], yBot: number, yTop: number, roofY: number, proj: number, thick: number, col: RGB, sd: number, h: number, gmin: number) {
  const O = offsetRing(ring, proj), I = offsetRing(ring, -thick), n = ring.length / 2;
  const under: RGB = [col[0] * 0.8, col[1] * 0.8, col[2] * 0.8];
  for (let q = 0; q < n; q++) {
    const r = (q + 1) % n;
    const ax = ring[q * 2], az = ring[q * 2 + 1], bx = ring[r * 2], bz = ring[r * 2 + 1];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.3) continue;
    const nx = -(bz - az) / len, nz = (bx - ax) / len;
    const Ao = [O[q * 2], O[q * 2 + 1]], Bo = [O[r * 2], O[r * 2 + 1]], Ai = [I[q * 2], I[q * 2 + 1]], Bi = [I[r * 2], I[r * 2 + 1]];
    face4(b, [[ax, yBot, az], [bx, yBot, bz], [Bo[0], yBot, Bo[1]], [Ao[0], yBot, Ao[1]]], [0, -1, 0], under, 0, len, gmin, sd, h);
    face4(b, [[Ao[0], yBot, Ao[1]], [Bo[0], yBot, Bo[1]], [Bo[0], yTop, Bo[1]], [Ao[0], yTop, Ao[1]]], [nx, 0, nz], col, 0, len, gmin, sd, h);
    face4(b, [[Ao[0], yTop, Ao[1]], [Bo[0], yTop, Bo[1]], [Bi[0], yTop, Bi[1]], [Ai[0], yTop, Ai[1]]], [0, 1, 0], col, 0, len, gmin, sd, h);
    if (yTop > roofY + 0.05) face4(b, [[Bi[0], roofY, Bi[1]], [Ai[0], roofY, Ai[1]], [Ai[0], yTop, Ai[1]], [Bi[0], yTop, Bi[1]]], [-nx, 0, -nz], under, len, 0, gmin, sd, h);
  }
}

/** A string course: a slim projecting ledge running round the building at height y. */
export function ledge(b: Buf, ring: number[], y: number, proj: number, thick: number, col: RGB, sd: number, h: number, gmin: number) {
  const O = offsetRing(ring, proj), n = ring.length / 2;
  const under: RGB = [col[0] * 0.75, col[1] * 0.75, col[2] * 0.75];
  for (let q = 0; q < n; q++) {
    const r = (q + 1) % n;
    const ax = ring[q * 2], az = ring[q * 2 + 1], bx = ring[r * 2], bz = ring[r * 2 + 1];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.5) continue;
    const nx = -(bz - az) / len, nz = (bx - ax) / len;
    const Ao = [O[q * 2], O[q * 2 + 1]], Bo = [O[r * 2], O[r * 2 + 1]];
    face4(b, [[ax, y, az], [bx, y, bz], [Bo[0], y, Bo[1]], [Ao[0], y, Ao[1]]], [0, -1, 0], under, 0, len, gmin, sd, h);
    face4(b, [[Ao[0], y, Ao[1]], [Bo[0], y, Bo[1]], [Bo[0], y + thick, Bo[1]], [Ao[0], y + thick, Ao[1]]], [nx, 0, nz], col, 0, len, gmin, sd, h);
    face4(b, [[Ao[0], y + thick, Ao[1]], [Bo[0], y + thick, Bo[1]], [bx, y + thick, bz], [ax, y + thick, az]], [0, 1, 0], col, 0, len, gmin, sd, h);
  }
}

/**
 * Street-front shops, one business per 7.5 m of frontage (as the facade shader lays them out): fabric
 * awnings over the windows (cafés and restaurants most, where the map has one most of all; striped or
 * plain). The signs come from shops.ts.
 */
export function shopfronts(b: Buf, ring: number[], streetR: Streets, gmin: number, gH: number, key: number, sd: number, h: number,
  kindOf: (front: number) => number, poisOn: (ax: number, az: number, tx: number, tz: number, len: number) => WallPoi[]) {
  const n = ring.length / 2;
  const bandBot = gH - 1.15;
  for (let q = 0; q < n; q++) {
    const r = (q + 1) % n;
    const ax = ring[q * 2], az = ring[q * 2 + 1], bx = ring[r * 2], bz = ring[r * 2 + 1];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 4.5) continue;
    const tx = (bx - ax) / len, tz = (bz - az) / len, nx = -tz, nz = tx;
    const front = streetR.get((ax + bx) / 2 + nx * 4, (az + bz) / 2 + nz * 4);
    if (!front) continue;
    const wk = kindOf(front);
    if (wk === GROUND_KIND.none || wk === GROUND_KIND.lobby || wk === GROUND_KIND.bank || wk === GROUND_KIND.hotel) continue;
    const P = (u: number, out: number, y: number) => [ax + tx * u + nx * out, y, az + tz * u + nz * out];
    const pois = poisOn(ax, az, tx, tz, len);
    const covered: [number, number][] = [];
    const groups = Math.floor(len / 7.5) + (len % 7.5 >= 3.5 ? 1 : 0);
    for (let g = 0; g < groups; g++) {
      const g0 = g * 7.5, g1 = Math.min(len, g0 + 7.5);
      const here = pois.filter((p) => p.u >= g0 - 0.5 && p.u < g1 + 0.5);
      const eats = here.some((p) => p.g === GROUND_KIND.restaurant);
      const p0 = eats ? 0.85 : here.length ? 0.45 : wk === GROUND_KIND.restaurant ? 0.5 : wk === GROUND_KIND.bodega ? 0.3 : wk === GROUND_KIND.boutique ? 0.15 : 0.2;
      if (hash01(key * 13 + q * 191 + g * 37) >= Math.min(0.92, p0)) {
        // No awning: in American cities, often the steel box of a roll-down security gate over the window.
        if (hash01(key + q * 23 + g * 41) < (wk === GROUND_KIND.bodega ? 0.8 : 0.45))
          wallBox(b, ax, az, tx, tz, nx, nz, g0 + 0.25, g1 - 0.25, 0.02, 0.3, gmin + bandBot - 0.34, gmin + bandBot - 0.02, [96, 98, 100], sd, h, gmin, true);
        continue;
      }
      // Cafés and restaurants put out deeper awnings, often striped.
      const cafe = eats || (wk === GROUND_KIND.restaurant && !here.length);
      const r2 = hash01(key + q * 19 + g * 7);
      const striped = cafe && r2 < 0.4;
      const col = striped ? STRIPES[Math.floor(r2 * 10) % 4] : AWNINGS[Math.floor(hash01(key + q * 7 + g * 3) * AWNINGS.length)];
      const out = cafe ? 1.6 + r2 * 0.7 : 1.05 + r2 * 0.4;
      const yT = gmin + bandBot + 0.05, val = 0.24;
      // Slope down and out, but leave headroom on the sidewalk.
      const yL = Math.max(yT - out * 0.48, gmin + 2.3 + val);
      if (yL > yT - 0.15) continue;
      awning(b, P, nx, nz, tx, tz, g0 + 0.3, g1 - 0.3, out, yT, yL, val, col, striped ? STRIPED : CANVAS, hash01(key + g * 5) < 0.5, gmin, sd, h);
      covered.push([g0, g1]);
    }
  }
}

/**
 * A fabric awning from u0 to u1 along a wall: canvas sloping out and down from yT (at the wall) to yL
 * (`out` m from it), a valance hanging from the front edge, shaded underneath, and (closed) side cheeks.
 */
export function awning(b: Buf, P: (u: number, o: number, y: number) => number[], nx: number, nz: number, tx: number, tz: number, u0: number, u1: number, out: number, yT: number, yL: number, val: number, col: RGB, code: number, closed: boolean, gmin: number, sd: number, h: number) {
  const drop = yT - yL, sl = Math.hypot(out, drop);
  const up: [number, number, number] = [nx * drop / sl, out / sl, nz * drop / sl];
  const under: RGB = [col[0] * 0.5, col[1] * 0.5, col[2] * 0.5];
  face4(b, [P(u0, out, yL), P(u1, out, yL), P(u1, 0.02, yT), P(u0, 0.02, yT)], up, col, u0, u1, gmin, sd, h, code);
  face4(b, [P(u0, 0.02, yT), P(u1, 0.02, yT), P(u1, out, yL), P(u0, out, yL)], [-up[0], -up[1], -up[2]], under, u0, u1, gmin, sd, h, code);
  face4(b, [P(u0, out, yL - val), P(u1, out, yL - val), P(u1, out, yL), P(u0, out, yL)], [nx, 0, nz], col, u0, u1, gmin, sd, h, code);
  face4(b, [P(u1, out, yL - val), P(u0, out, yL - val), P(u0, out, yL), P(u1, out, yL)], [-nx, 0, -nz], under, u1, u0, gmin, sd, h, code);
  if (closed) {
    // Triangular cheeks at both ends (a degenerate quad each, both faces).
    for (const [u, s] of [[u0, -1], [u1, 1]] as const) {
      const pts = [P(u, 0.02, yT), P(u, out, yL - val), P(u, out, yL), P(u, 0.02, yT)];
      const flip = [pts[1], pts[0], pts[3], pts[2]];
      face4(b, s > 0 ? pts : flip, [tx * s, 0, tz * s], col, 0, out, gmin, sd, h, code);
      face4(b, s > 0 ? flip : pts, [-tx * s, 0, -tz * s], under, 0, out, gmin, sd, h, code);
    }
  }
}

/**
 * A flat canopy over the entrance in the middle of a wall (where the facade shader puts the lobby
 * door): a hotel's deep marquee with a brass fascia, or an office lobby's slim steel one; lit
 * underneath, hung from the wall on tie rods.
 */
export function entranceCanopy(b: Buf, ax: number, az: number, tx: number, tz: number, nx: number, nz: number, len: number, gmin: number, hotel: boolean, sd: number, h: number) {
  const uc = len / 2, w = hotel ? 4.4 : Math.min(6, len * 0.4), out = hotel ? 3.1 : 2.0;
  const y0 = gmin + 3.3, y1 = y0 + (hotel ? 0.45 : 0.2);
  const u0 = uc - w / 2, u1 = uc + w / 2;
  const P = (u: number, o: number, y: number) => [ax + tx * u + nx * o, y, az + tz * u + nz * o];
  wallBox(b, ax, az, tx, tz, nx, nz, u0, u1, 0.02, out, y0, y1, hotel ? [40, 37, 34] : [96, 100, 104], sd, h, gmin);
  // The soffit: downlights (a lit panel at night).
  face4(b, [P(u0, 0.02, y0 - 0.005), P(u1, 0.02, y0 - 0.005), P(u1, out, y0 - 0.005), P(u0, out, y0 - 0.005)], [0, -1, 0], hotel ? [150, 128, 92] : [120, 122, 124], u0, u1, gmin, sd, h, LIT);
  if (hotel) face4(b, [P(u0, out + 0.01, y0 + 0.1), P(u1, out + 0.01, y0 + 0.1), P(u1, out + 0.01, y1 - 0.1), P(u0, out + 0.01, y1 - 0.1)], [nx, 0, nz], [170, 134, 74], u0, u1, gmin, sd, h, TRIM);
  // Tie rods from the front corners up to the wall (both faces of a thin strip).
  const rod: RGB = [30, 30, 32];
  for (const u of [u0 + 0.25, u1 - 0.25]) {
    const p = [P(u, out - 0.15, y1), P(u, 0.02, y1 + 1.8), P(u, 0.02, y1 + 1.86), P(u, out - 0.15, y1 + 0.06)];
    face4(b, p, [tx, 0, tz], rod, 0, 0.1, gmin, sd, h, TRIM);
    face4(b, [p[1], p[0], p[3], p[2]], [-tx, 0, -tz], rod, 0, 0.1, gmin, sd, h, TRIM);
  }
}

/** A gas station's canopy over the pumps: a white slab with a fascia in the brand's color on two columns, lit underneath, and the pump islands. */
export function fuelCanopy(b: Buf, x: number, z: number, dx: number, dz: number, gmin: number, sd: number, key: number) {
  const L = 16, D = 9, y0 = gmin + 4.6, h = 6;
  const px = -dz, pz = dx;
  const ax = x - dx * L / 2 - px * D / 2, az = z - dz * L / 2 - pz * D / 2;
  const brand: RGB = ([[200, 36, 30], [30, 120, 60], [26, 70, 160], [236, 186, 30]] as RGB[])[Math.floor(hash01(key) * 4)];
  const white: RGB = [234, 234, 230];
  wallBox(b, ax, az, dx, dz, px, pz, 0, L, 0, D, y0, y0 + 0.35, white, sd, h, gmin);
  wallBox(b, ax, az, dx, dz, px, pz, -0.04, L + 0.04, -0.04, D + 0.04, y0 + 0.35, y0 + 0.8, brand, sd, h, gmin);
  wallBox(b, ax, az, dx, dz, px, pz, 0, L, 0, D, y0 + 0.8, y0 + 0.9, white, sd, h, gmin);
  const P = (u: number, o: number, y: number) => [ax + dx * u + px * o, y, az + dz * u + pz * o];
  face4(b, [P(0, 0, y0 - 0.005), P(L, 0, y0 - 0.005), P(L, D, y0 - 0.005), P(0, D, y0 - 0.005)], [0, -1, 0], [196, 196, 190], 0, L, gmin, sd, h, LIT);
  for (const u of [3, L - 3.4]) wallBox(b, ax, az, dx, dz, px, pz, u, u + 0.4, D / 2 - 0.2, D / 2 + 0.2, gmin, y0, [210, 210, 206], sd, h, gmin);
  // Pump islands under it: a curb, and a pump at each end.
  for (const u of [1.6, L - 5.4]) {
    wallBox(b, ax, az, dx, dz, px, pz, u, u + 3.8, D / 2 - 0.6, D / 2 + 0.6, gmin, gmin + 0.18, [176, 174, 166], sd, h, gmin);
    for (const k of [0.4, 2.6]) wallBox(b, ax, az, dx, dz, px, pz, u + k, u + k + 0.8, D / 2 - 0.3, D / 2 + 0.3, gmin + 0.18, gmin + 1.75, k < 1 ? white : brand, sd, h, gmin);
  }
}

/** Calls fn for each wall of the ring that faces a drivable street (outward normal nx, nz). */
export function streetWalls(ring: number[], streetR: Streets, fn: (ax: number, az: number, bx: number, bz: number, len: number, nx: number, nz: number) => void) {
  const n = ring.length / 2;
  for (let q = 0; q < n; q++) {
    const r = (q + 1) % n;
    const ax = ring[q * 2], az = ring[q * 2 + 1], bx = ring[r * 2], bz = ring[r * 2 + 1];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 3) continue;
    const nx = -(bz - az) / len, nz = (bx - ax) / len;
    if (!streetR.get((ax + bx) / 2 + nx * 4, (az + bz) / 2 + nz * 4)) continue;
    fn(ax, az, bx, bz, len, nx, nz);
  }
}

/**
 * A box in a wall's frame: along the wall u0..u1 (from a, direction t), out from it o0..o1 (normal n),
 * y0..y1. Plain trim faces (facade code -3); `bottom` adds an underside.
 */
export function wallBox(b: Buf, ax: number, az: number, tx: number, tz: number, nx: number, nz: number, u0: number, u1: number, o0: number, o1: number, y0: number, y1: number, col: RGB, sd: number, h: number, gmin: number, bottom = false) {
  const P = (u: number, o: number, y: number) => [ax + tx * u + nx * o, y, az + tz * u + nz * o];
  const dark: RGB = [col[0] * 0.78, col[1] * 0.78, col[2] * 0.78];
  face4(b, [P(u0, o1, y0), P(u1, o1, y0), P(u1, o1, y1), P(u0, o1, y1)], [nx, 0, nz], col, u0, u1, gmin, sd, h);
  face4(b, [P(u0, o1, y1), P(u1, o1, y1), P(u1, o0, y1), P(u0, o0, y1)], [0, 1, 0], col, u0, u1, gmin, sd, h);
  face4(b, [P(u1, o1, y0), P(u1, o0, y0), P(u1, o0, y1), P(u1, o1, y1)], [tx, 0, tz], dark, 0, o1 - o0, gmin, sd, h);
  face4(b, [P(u0, o0, y0), P(u0, o1, y0), P(u0, o1, y1), P(u0, o0, y1)], [-tx, 0, -tz], dark, 0, o1 - o0, gmin, sd, h);
  if (o0 > 0.01) face4(b, [P(u1, o0, y0), P(u0, o0, y0), P(u0, o0, y1), P(u1, o0, y1)], [-nx, 0, -nz], dark, u1, u0, gmin, sd, h);
  if (bottom) face4(b, [P(u0, o0, y0), P(u1, o0, y0), P(u1, o1, y0), P(u0, o1, y0)], [0, -1, 0], dark, u0, u1, gmin, sd, h);
}

/** A brownstone stoop: steps rising from the sidewalk to the parlor-floor door at `rise`, between stone cheek walls. */
export function stoop(b: Buf, x: number, z: number, tx: number, tz: number, nx: number, nz: number, gmin: number, rise: number, col: RGB, sd: number, h: number) {
  const steps = Math.max(4, Math.round(rise / 0.19)), run = 0.29, w = 1.7;
  const stone: RGB = [col[0] * 1.05, col[1] * 1.05, col[2] * 1.05];
  const ax = x - tx * (w / 2), az = z - tz * (w / 2);
  const landing = 1.25;
  // Top landing, then each step out toward the street.
  wallBox(b, ax, az, tx, tz, nx, nz, 0, w, 0, landing, gmin, gmin + rise, stone, sd, h, gmin);
  for (let s = 0; s < steps - 1; s++) {
    const o0 = landing + s * run, y1 = gmin + rise * (1 - (s + 1) / steps);
    wallBox(b, ax, az, tx, tz, nx, nz, 0, w, o0, o0 + run, gmin, y1, stone, sd, h, gmin);
  }
  // Cheek walls (sloping caps) with a newel post at the bottom.
  const out = landing + (steps - 1) * run;
  for (const u of [-0.22, w]) {
    wallBox(b, ax, az, tx, tz, nx, nz, u, u + 0.22, 0, out, gmin, gmin + rise + 0.75, col, sd, h, gmin);
    wallBox(b, ax, az, tx, tz, nx, nz, u - 0.03, u + 0.25, out - 0.35, out + 0.05, gmin, gmin + 1.1, col, sd, h, gmin);
  }
}

/**
 * A New York fire escape on a street wall between u0 and u1, as a few see-through quads in the
 * ironwork mesh (its shader cuts the bars and slats): a slatted platform with railings at each floor
 * above the ground floor, a stair between platforms, a drop ladder over the sidewalk.
 * Iron uv = (meters along, meters up); color r = pattern (1 railing, 2 slats, 3 rungs).
 */
export function fireEscape(b: Buf, ax: number, az: number, tx: number, tz: number, nx: number, nz: number, u0: number, u1: number, gmin: number, first: number, floorH: number, h: number) {
  const depth = 1.15;
  const P = (u: number, o: number, y: number): [number, number, number] => [ax + tx * u + nx * o, y, az + tz * u + nz * o];
  const quad = (p: [number, number, number][], uv: number[], pat: number) => {
    const base = b.count;
    p.forEach((q, i) => { b.v(q[0], q[1], q[2]); b.uv.push(uv[i * 2], uv[i * 2 + 1]); b.col.push(pat * 60, 0, 0); });
    b.quad(base, base + 1, base + 2, base + 3);
  };
  const floors = Math.floor((h - first - 1.2) / floorH);
  for (let k = 1; k <= floors; k++) {
    const y = gmin + first + floorH * k - 0.05;
    if (y > gmin + h - 1.5) break;
    const L = u1 - u0;
    quad([P(u0, 0.05, y), P(u1, 0.05, y), P(u1, depth, y), P(u0, depth, y)], [0, 0, L, 0, L, depth, 0, depth], 2);
    quad([P(u0, depth, y), P(u1, depth, y), P(u1, depth, y + 1.0), P(u0, depth, y + 1.0)], [0, 0, L, 0, L, 1.0, 0, 1.0], 1);
    quad([P(u0, 0.05, y), P(u0, depth, y), P(u0, depth, y + 1.0), P(u0, 0.05, y + 1.0)], [0, 0, depth, 0, depth, 1.0, 0, 1.0], 1);
    quad([P(u1, depth, y), P(u1, 0.05, y), P(u1, 0.05, y + 1.0), P(u1, depth, y + 1.0)], [0, 0, depth, 0, depth, 1.0, 0, 1.0], 1);
    // The stair up to the next platform: a steep slatted ramp, alternating ends.
    if (k < floors) {
      const left = k % 2 === 1, ua = left ? u0 + 0.25 : u1 - 0.25, ub = left ? ua + 1.6 : ua - 1.6;
      const run = Math.hypot(1.6, floorH);
      quad([P(ua, 0.35, y), P(ua, 0.95, y), P(ub, 0.95, y + floorH), P(ub, 0.35, y + floorH)], [0, 0, 0.6, 0, 0.6, run, 0, run], 3);
    }
  }
  // Drop ladder hanging from the lowest platform.
  if (floors >= 1) {
    const y = gmin + first + floorH - 0.05, ul = u1 - 0.7;
    quad([P(ul, depth - 0.2, y - 2.1), P(ul + 0.5, depth - 0.2, y - 2.1), P(ul + 0.5, depth - 0.2, y), P(ul, depth - 0.2, y)], [0, 0, 0.5, 0, 0.5, 2.1, 0, 2.1], 3);
  }
}

/** A New York sidewalk shed (scaffolding): a green plywood deck on posts over the sidewalk. */
export function shed(b: Buf, ax: number, az: number, tx: number, tz: number, nx: number, nz: number, len: number, gmin: number, sd: number, h: number) {
  const green: RGB = [52, 84, 58], post: RGB = [70, 92, 74], depth = 2.0, y = gmin + 3.3;
  wallBox(b, ax, az, tx, tz, nx, nz, 0.3, len - 0.3, 0, depth, y, y + 0.35, green, sd, h, gmin, true);
  wallBox(b, ax, az, tx, tz, nx, nz, 0.3, len - 0.3, depth - 0.06, depth, y + 0.35, y + 1.25, green, sd, h, gmin);
  for (let u = 0.4; u < len - 0.4; u += 2.4) wallBox(b, ax, az, tx, tz, nx, nz, u, u + 0.12, depth - 0.2, depth - 0.08, gmin, y, post, sd, h, gmin);
}
