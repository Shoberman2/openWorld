// New York's railways above the ground: the elevated subway in Brooklyn, Queens and the Bronx, the viaducts of the railroads.
// The map has every track and whether it runs on a structure, the city the outlines of the stations.
import { clipLine, num, str, type Layers } from '../mvt.ts';
import { Buf, cumLen, densify, hash01, signedArea, reversed, triangulate } from './geo.ts';
import type { realDecks } from './nyc-bridges.ts';
import { face4 } from './trim.ts';

type RGB = [number, number, number];
/** The city's steel is painted (a gray green), its decks are ties and dirt, railroad viaducts are stone and concrete. */
const STEEL: RGB = [92, 104, 94], DARK: RGB = [66, 72, 68], TIES: RGB = [92, 82, 72], RAIL: RGB = [168, 160, 150], STONE: RGB = [146, 138, 124], PLATFORM: RGB = [176, 172, 164], ROOF: RGB = [120, 126, 122];
/** Where nobody has measured them (nyc-rails.ts) the tracks lie this far above the street (m); on a structure over another one, that much more. */
const HIGH = 7.6, MORE = 5.5;
/** Tracks climb no steeper than this. */
const CLIMB = 0.035;
/** No line of the city climbs steeper than this, the elevated ones subway or railroad. */
const STEEPEST = 0.06;
/** Half a track's deck (m), and how far apart the bents stand. */
const HALF = 1.75, BENT = 15;

export interface RailCtx {
  layers: Layers; E: number; S: number; size: number; lod: 0 | 1;
  hAt(x: number, z: number): number;
  wet(x: number, z: number): boolean;
  /** The mesh for what stands around this spot. */
  buf(x: number, z: number): Buf;
  stations: number[][][];
  /** The great bridges: the tracks on them lie on their decks. */
  decks?: ReturnType<typeof realDecks>;
  /** How high a track of the map's `layer` that runs toward dx, dz really is at a spot, where it was measured. */
  heights?: (x: number, z: number, layer: number, dx?: number, dz?: number) => number | null;
}

interface Track { pts: number[]; ys: number[]; cum: number[]; stone: boolean; carried: boolean[] }

/** A bar along a line from a to b (the middle of its top): half as wide, so deep. */
export function bar(b: Buf, a: number[], c: number[], half: number, deep: number, top: RGB, side: RGB, under = true) {
  const dx = c[0] - a[0], dz = c[2] - a[2], l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l;
  const at = (p: number[], o: number, d: number) => [p[0] + nx * o, p[1] - d, p[2] + nz * o], F = (p: number[][], n: RGB, col: RGB) => face4(b, p, n, col, 0, l, 0, 0.3, 10);
  F([at(a, half, 0), at(c, half, 0), at(c, -half, 0), at(a, -half, 0)], [0, 1, 0], top);
  F([at(a, half, deep), at(c, half, deep), at(c, half, 0), at(a, half, 0)], [nx, 0, nz], side);
  F([at(c, -half, deep), at(a, -half, deep), at(a, -half, 0), at(c, -half, 0)], [-nx, 0, -nz], side);
  if (under) F([at(a, -half, deep), at(c, -half, deep), at(c, half, deep), at(a, half, deep)], [0, -1, 0], [side[0] * 0.7, side[1] * 0.7, side[2] * 0.7]);
}
/** A post from y0 up to y1. */
export function post(b: Buf, x: number, z: number, tx: number, tz: number, half: number, y0: number, y1: number, col: RGB) {
  const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [x + (tx * u - tz * v) * half, z + (tz * u + tx * v) * half]);
  for (let i = 0; i < 4; i++) {
    const [p, q] = [c[i], c[(i + 1) % 4]], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    // (Its corners run the other way round than a house's.)
    face4(b, [[q[0], y0, q[1]], [p[0], y0, p[1]], [p[0], y1, p[1]], [q[0], y1, q[1]]], [(q[1] - p[1]) / l, 0, -(q[0] - p[0]) / l], col, 0, l, 0, 0.3, 10);
  }
}

/** Heights `ys` along a line, `cum` meters from its start: both ends stay, and between them nothing climbs more than `most`. (If the ends alone are too far apart it is one even ramp.) */
export function gentle(ys: number[], cum: number[], most: number) {
  const n = ys.length - 1, len = cum[n], a = ys[0], b = ys[n]; if (n < 2 || len < 0.01) return;
  const m = Math.max(most, Math.abs(b - a) / len);
  for (let i = 1; i < n; i++) { const s = cum[i], r = len - s; ys[i] = Math.min(a + m * s, b + m * r, Math.max(a - m * s, b - m * r, ys[i])); }
  // The middle between the highest line under them and the lowest over them that keep to it.
  const low = ys.slice(), top = ys.slice();
  for (let i = 1; i <= n; i++) { const d = m * (cum[i] - cum[i - 1]); low[i] = Math.min(low[i], low[i - 1] + d); top[i] = Math.max(top[i], top[i - 1] - d); }
  for (let i = n - 1; i >= 0; i--) { const d = m * (cum[i + 1] - cum[i]); low[i] = Math.min(low[i], low[i + 1] + d); top[i] = Math.max(top[i], top[i + 1] - d); }
  for (let i = 0; i <= n; i++) ys[i] = (low[i] + top[i]) / 2;
}

/** Builds them. Gives back the lines of the tracks up there, for whoever wants to know what is overhead. */
export function buildRails(c: RailCtx): { pts: number[]; ys: number[] }[] {
  const { layers, E, S, size, lod } = c, raw: { pts: number[]; a: string; b: string; layer: number; stone: boolean }[] = [], ground = new Set<string>();
  const key = (x: number, z: number) => `${Math.round(x)},${Math.round(z)}`;
  for (const f of layers.lines.transportation ?? []) {
    const p = f.props, cls = str(p.class);
    if ((cls !== 'rail' && cls !== 'transit') || str(p.brunnel) === 'tunnel') continue;
    for (const line of f.lines) for (const piece of clipLine(line, E)) {
      const pts = piece.map((v) => v * S), n = pts.length, a = key(pts[0], pts[1]), b = key(pts[n - 2], pts[n - 1]);
      if (str(p.brunnel) !== 'bridge') { ground.add(a); ground.add(b); continue; }
      if (cumLen(pts).at(-1)! > 3) raw.push({ pts, a, b, layer: Math.max(1, num(p.layer)), stone: cls === 'rail' });
    }
  }
  // Where a track goes on along the ground it comes down to it; how far up it is farther on follows from that.
  const tracks: Track[] = raw.map((r) => {
    const pts = densify(r.pts, lod ? 30 : 10), cum = cumLen(pts), len = cum[cum.length - 1], down = ground.has(r.a), up = ground.has(r.b), top = HIGH + Math.max(0, r.layer - 2) * MORE;
    const ys = cum.map((s, i) => { let y = top; if (down) y = Math.min(y, 0.4 + s * CLIMB); if (up) y = Math.min(y, 0.4 + (len - s) * CLIMB); return c.hAt(pts[i * 2], pts[i * 2 + 1]) + y; });
    // The measured height, wherever there is one; a gap between two of them is bridged evenly.
    const way = (i: number) => { const a = Math.max(0, i - 1) * 2, b = Math.min(cum.length - 1, i + 1) * 2, x = pts[b] - pts[a], z = pts[b + 1] - pts[a + 1], l = Math.hypot(x, z) || 1; return [x / l, z / l] as const; };
    const real = cum.map((_s, i) => c.heights?.(pts[i * 2], pts[i * 2 + 1], r.layer, ...way(i)) ?? null), known = real.flatMap((y, i) => (y === null ? [] : [i]));
    if (known.length) for (let i = 0, q = 0; i < ys.length; i++) {
      while (q < known.length - 1 && known[q + 1] <= i) q++;
      const a = known[q], b = known[Math.min(q + 1, known.length - 1)], f = i <= a || a === b ? 0 : (cum[i] - cum[a]) / (cum[b] - cum[a]);
      ys[i] = real[a]! + (real[b]! - real[a]!) * f;
    }
    if (known.length) gentle(ys, cum, STEEPEST);
    const deck = c.decks?.any ? c.decks.of(r.pts, r.layer) : null, on = cum.map((_s, i) => deck?.(pts[i * 2], pts[i * 2 + 1])), carried = on.map((o) => !!o && !o.loose);
    on.forEach((o, i) => { if (o) ys[i] = Math.max(o.y - o.loose, Math.min(o.y + o.loose, ys[i])); });
    if (!known.length) for (let round = 0; round < 4; round++) for (let i = 1; i < ys.length - 1; i++) if (!carried[i]) ys[i] = (ys[i - 1] + ys[i] * 2 + ys[i + 1]) / 4;
    return { pts, ys, cum, stone: r.stone, carried };
  });
  const cells = new Map<number, [Track, number][]>(), G = 20;
  for (const t of tracks) for (let q = 0; q + 3 < t.pts.length; q += 2) {
    const x = [t.pts[q], t.pts[q + 2]], z = [t.pts[q + 1], t.pts[q + 3]];
    for (let i = Math.floor((Math.min(...x) - 2) / G); i <= Math.floor((Math.max(...x) + 2) / G); i++) for (let j = Math.floor((Math.min(...z) - 2) / G); j <= Math.floor((Math.max(...z) + 2) / G); j++) { const k = i * 65536 + j, l = cells.get(k); if (l) l.push([t, q]); else cells.set(k, [[t, q]]); }
  }
  /** Where the tracks beside this spot are, as steps to the right of it (its own not among them). */
  const beside = (own: Track, x: number, z: number, tx: number, tz: number, y: number) => {
    const out: number[] = [];
    for (let i = Math.floor((x - 16) / G); i <= Math.floor((x + 16) / G); i++) for (let j = Math.floor((z - 16) / G); j <= Math.floor((z + 16) / G); j++) for (const [t, q] of cells.get(i * 65536 + j) ?? []) {
      if (t === own) continue;
      const ax = t.pts[q] - x, az = t.pts[q + 1] - z, bx = t.pts[q + 2] - x, bz = t.pts[q + 3] - z, a = ax * tx + az * tz, b = bx * tx + bz * tz;
      if (a > 0 === b > 0 || Math.abs((bx - ax) * tx + (bz - az) * tz) < 0.9 * Math.hypot(bx - ax, bz - az) || Math.abs(t.ys[q / 2] - y) > 2.5) continue;
      const f = a / (a - b), o = -(ax + (bx - ax) * f) * tz + (az + (bz - az) * f) * tx;
      if (Math.abs(o) < 15 && Math.abs(o) > 0.4) out.push(o);
    }
    return out;
  };
  for (const t of tracks) {
    const steel = t.stone ? STONE : STEEL, dark = t.stone ? [118, 112, 100] as RGB : DARK;
    for (let q = 0; q + 3 < t.pts.length; q += 2) {
      const a = [t.pts[q], t.ys[q / 2], t.pts[q + 1]], b = [t.pts[q + 2], t.ys[q / 2 + 1], t.pts[q + 3]], x = (a[0] + b[0]) / 2, z = (a[2] + b[2]) / 2;
      if (x < 0 || z < 0 || x >= size || z >= size) continue;
      const w = c.buf(x, z), high = a[1] - c.hAt(a[0], a[2]);
      bar(w, a, b, HALF, high > 3 ? 1.15 : 0.5, TIES, steel, high > 3);
      if (lod === 0) for (const o of [-0.72, 0.72]) {
        const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, ox = (-(b[2] - a[2]) / l) * o, oz = ((b[0] - a[0]) / l) * o;
        bar(w, [a[0] + ox, a[1] + 0.16, a[2] + oz], [b[0] + ox, b[1] + 0.16, b[2] + oz], 0.05, 0.16, RAIL, [96, 78, 64], false);
      }
    }
    // The bents: a girder across the street under all tracks, on a post at either end. The track farthest left puts them up for all.
    const len = t.cum[t.cum.length - 1], every = lod ? BENT * 2 : BENT;
    for (let s = Math.min(6, len / 2), i = 0; s < len; s += every) {
      while (i < t.cum.length - 2 && t.cum[i + 1] < s) i++;
      const l = t.cum[i + 1] - t.cum[i] || 1, f = (s - t.cum[i]) / l, x = t.pts[i * 2] + (t.pts[i * 2 + 2] - t.pts[i * 2]) * f, z = t.pts[i * 2 + 1] + (t.pts[i * 2 + 3] - t.pts[i * 2 + 1]) * f, y = t.ys[i] + (t.ys[i + 1] - t.ys[i]) * f;
      const tx = (t.pts[i * 2 + 2] - t.pts[i * 2]) / l, tz = (t.pts[i * 2 + 3] - t.pts[i * 2 + 1]) / l;
      if (x < 0 || z < 0 || x >= size || z >= size || y - c.hAt(x, z) < 3.4 || t.carried[i]) continue;
      const others = beside(t, x, z, tx, tz, y);
      if (others.some((o) => o < 0)) continue;
      const right = Math.max(0, ...others) + HALF + 0.5, left = -HALF - 0.5, w = c.buf(x, z), at = (o: number, h: number) => [x - tz * o, h, z + tx * o];
      bar(w, at(left, y - 1.1), at(right, y - 1.1), t.stone ? 0.8 : 0.32, 1.1, steel, dark);
      for (const o of right - left > 17 ? [left + 0.4, (left + right) / 2, right - 0.4] : [left + 0.4, right - 0.4]) {
        const p = at(o, 0), g = c.hAt(p[0], p[2]);
        if (!c.wet(p[0], p[2])) post(w, p[0], p[2], tx, tz, t.stone ? 0.75 : 0.28, g - 0.5, y - 2.1, steel);
      }
    }
  }
  // Stations: a platform beside the tracks and its roof, on the outline the city has of them. Where tracks lie over each other there is a platform on each level.
  for (const [ring0, ...holes0] of c.stations) {
    const ring = signedArea(ring0) > 0 ? reversed(ring0) : ring0;
    let x = 0, z = 0;
    for (let i = 0; i < ring.length; i += 2) { x += ring[i]; z += ring[i + 1]; }
    x /= ring.length / 2; z /= ring.length / 2;
    if (x < 0 || z < 0 || x >= size || z >= size) continue;
    /** The tracks beside it, nearest first: how far from its middle, how high there. */
    const by = tracks.map((t) => { let near = Infinity, y = 0; for (let q = 0; q < t.pts.length; q += 2) { const d = Math.hypot(t.pts[q] - x, t.pts[q + 1] - z); if (d < near) { near = d; y = t.ys[q / 2]; } } return { t, near, y }; }).filter((b) => b.near < 45).sort((a, b) => a.near - b.near);
    if (!by.length) continue;
    const levels: (typeof by)[] = [];
    for (const b of by) { const l = levels.find((l) => Math.abs(l[0].y - b.y) < 3); if (l) l.push(b); else if (!levels.length || b.near < 13) levels.push([b]); }
    levels.sort((a, b) => b[0].y - a[0].y);
    const w = c.buf(x, z), holes = holes0.map((h) => (signedArea(h) < 0 ? reversed(h) : h)), all = ring.concat(...holes), tris = triangulate(ring, holes), luck = hash01(Math.round(x * 7 + z * 13));
    levels.forEach((level, n) => {
      /** How high the track beside a spot of the platform lies: the platform rises and falls with it. */
      const at = (px: number, pz: number) => { let near = Infinity, y = level[0].y; for (const { t } of level) for (let q = 0; q < t.pts.length; q += 2) { const d = Math.hypot(t.pts[q] - px, t.pts[q + 1] - pz); if (d < near && Math.abs(t.ys[q / 2] - level[0].y) < 3) { near = d; y = t.ys[q / 2]; } } return y; };
      const slab = (y0: number, y1: number, col: RGB) => {
        for (const [h, up] of [[y1, 1], [y0, -1]] as const) for (let q = 0; q < tris.length; q += 3) {
          const p = [tris[q], tris[q + 1], tris[q + 2]].map((i) => [all[i * 2], at(all[i * 2], all[i * 2 + 1]) + h, all[i * 2 + 1]]), turn = (p[1][2] - p[0][2]) * (p[2][0] - p[0][0]) - (p[1][0] - p[0][0]) * (p[2][2] - p[0][2]) > 0 ? 1 : -1, base = w.count;
          for (const v of turn === up ? p : [p[0], p[2], p[1]]) { w.v(v[0], v[1], v[2]); w.nrm.push(0, up, 0); w.col.push(...(up > 0 ? col : DARK)); w.fac.push(0, 0, -3, 10); w.seed.push(0.3); }
          w.tri(base, base + 1, base + 2);
        }
        for (const r of [ring, ...holes]) for (let i = 0, k = r.length - 2; i < r.length; k = i, i += 2) { const l = Math.hypot(r[i] - r[k], r[i + 1] - r[k + 1]), a = at(r[k], r[k + 1]), b = at(r[i], r[i + 1]); if (l > 0.2) face4(w, [[r[k], a + y0, r[k + 1]], [r[i], b + y0, r[i + 1]], [r[i], b + y1, r[i + 1]], [r[k], a + y1, r[k + 1]]], [-(r[i + 1] - r[k + 1]) / l, 0, (r[i] - r[k]) / l], [col[0] * 0.85, col[1] * 0.85, col[2] * 0.85], 0, l, 0, 0.3, 10); }
      };
      slab(0.5, 1.1, PLATFORM);
      // (Under another level that one is the roof.)
      if (n) return;
      slab(4.3, 4.6, luck < 0.5 ? ROOF : [128, 118, 104]);
      if (lod === 0) for (let i = 0, k = ring.length - 2; i < ring.length; k = i, i += 2) {
        const l = Math.hypot(ring[i] - ring[k], ring[i + 1] - ring[k + 1]), tx = (ring[i] - ring[k]) / l, tz = (ring[i + 1] - ring[k + 1]) / l;
        for (let s = 2.5; s < l - 1; s += 6) { const px = ring[k] + tx * s + tz * 0.4, pz = ring[k + 1] + tz * s - tx * 0.4, y = at(px, pz); post(w, px, pz, tx, tz, 0.09, y + 1.1, y + 4.3, STEEL); }
      }
    });
  }
  return tracks;
}
