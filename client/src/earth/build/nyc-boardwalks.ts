// New York's boardwalks along the ocean (Coney Island and Brighton Beach, South Beach, the Rockaways): their outlines as the city drew them,
// their decks as high as measured (tools/nyc/boardwalks.py makes nyc-boardwalks.json), on low posts over the sand. And what else stands on
// timber in the water: piers, the catwalks beside a ferry's berth, the gangways down to a landing.
import table from './nyc-boardwalks.json';
import { WORLD } from '../frame.ts';
import { clipRing } from '../mvt.ts';
import { type Buf, densify, inRing, reversed, ribbon, signedArea, triangulate } from './geo.ts';
import { bar, post } from './rails.ts';

type RGB = [number, number, number];
const E = 4096, POST: RGB = [104, 90, 74], BOARD: RGB = [128, 112, 92], IRON: RGB = [126, 132, 134], PILE: RGB = [168, 162, 150];
/** Pattern coordinates of the walking surface from here on: planks (style.ts; the city's sidewalks lie anywhere from 1,000 to 8,000); from 500 on: slabs. */
const PLANKS = 20000, SLABS = 500;
/** How thick a deck is with what carries it (m), how far apart its posts stand, how high its railing is. */
const DEEP = 0.45, APART = 4.5, RAILING = 1.05;

interface Walk { name: string; wood: boolean; turn: number; up: number[][]; rings: number[][] }
/** What the drawing needs of a tile. */
interface Ctx { size: number; hAt(x: number, z: number): number; walk: Buf; buf(x: number, z: number): Buf }

export function boardwalks({ z, tx, ty, k, e0 }: { z: number; tx: number; ty: number; k: number; e0: number }) {
  const size = (WORLD / 2 ** z) * k, S = size / E;
  const here = z !== 14 ? [] : (table as Walk[]).flatMap((w) => {
    const rings = w.rings.map((r) => { let [x, y] = [-tx * E, -ty * E]; const out: number[] = []; for (let i = 0; i < r.length; i += 2) out.push((x += r[i]), (y += r[i + 1])); return out; });
    const near = rings[0].some((_v, i, r) => i % 2 === 0 && r[i] > -900 && r[i] < E + 900 && r[i + 1] > -900 && r[i + 1] < E + 900) || clipRing(rings[0], E).length > 0;
    if (!near) return [];
    const x = w.up.map((p) => (p[0] - tx * E) * S), y = w.up.map((p) => p[1] - e0);
    const high = (px: number) => { let i = 0; while (i < x.length - 2 && px > x[i + 1]) i++; const f = Math.max(0, Math.min(1, (px - x[i]) / (x[i + 1] - x[i] || 1))); return y[i] + (y[i + 1] - y[i]) * f; };
    return [{ w, units: rings, all: rings.map((r) => r.map((v) => v * S)), high }];
  });
  const on = (x: number, zz: number) => here.find((h) => inRing(h.all[0], x, zz) && !h.all.slice(1).some((r) => inRing(r, x, zz))) ?? null;
  return {
    any: here.length > 0,
    /** Way pieces cut where they come onto a boardwalk or leave it: there they lie on its deck. */
    cut(pts: number[]): { pts: number[]; y: ((x: number, z: number) => { y: number; loose: number }) | null }[] {
      const out: { pts: number[]; y: ((x: number, z: number) => { y: number; loose: number }) | null }[] = [];
      let run: number[] = [pts[0], pts[1]], was: ReturnType<typeof on> | undefined;
      const end = () => { const h = was; if (run.length >= 4) out.push({ pts: run, y: h ? (x) => ({ y: h.high(x), loose: 0 }) : null }); };
      for (let q = 2; q < pts.length; q += 2) {
        const ax = pts[q - 2], az = pts[q - 1], bx = pts[q], bz = pts[q + 1], n = Math.ceil(Math.hypot(bx - ax, bz - az));
        for (let i = 0; i < n; i++) {
          const now = on(ax + ((bx - ax) * (i + 0.5)) / n, az + ((bz - az) * (i + 0.5)) / n);
          if (was === undefined) was = now;
          else if (now !== was) { const x = ax + ((bx - ax) * i) / n, zz = az + ((bz - az) * i) / n; run.push(x, zz); end(); run = [x, zz]; was = now; }
        }
        if (n) run.push(bx, bz);
      }
      end();
      return out;
    },
    /** How wide the deck is around a spot of it (m): twice the way to its nearest edge. */
    width(x: number, zz: number) {
      const h = on(x, zz);
      let d = Infinity;
      if (h) for (const r of h.all) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { const ex = r[i] - r[j], ez = r[i + 1] - r[j + 1], t = Math.max(0, Math.min(1, ((x - r[j]) * ex + (zz - r[j + 1]) * ez) / (ex * ex + ez * ez || 1))); d = Math.min(d, Math.hypot(x - r[j] - ex * t, zz - r[j + 1] - ez * t)); }
      return Math.max(2, Math.min(26, d * 2));
    },
    /** The decks of this tile. `open`: spots where a way crosses the edge, which has no railing there. */
    draw(c: Ctx, open: number[]) {
      for (const { w, units, high } of here) {
        const cut = clipRing(units[0], E);
        if (!cut.length) continue;
        const close = (r: number[]) => densify([...r, r[0], r[1]], 20).slice(0, -2), outer = close(cut.map((v) => v * S)), holes = units.slice(1).filter((r) => r.every((v) => v >= 0 && v <= E)).map((r) => close(r.map((v) => v * S)));
        const rings = [signedArea(outer) > 0 ? reversed(outer) : outer, ...holes.map((r) => (signedArea(r) < 0 ? reversed(r) : r))], all = rings.flat(), tris = triangulate(rings[0], rings.slice(1));
        const top = (x: number, zz: number) => Math.max(high(x), c.hAt(x, zz) + 0.12), cos = Math.cos(w.turn), sin = Math.sin(w.turn), base = c.walk.count;
        // (The planks lie by the whole map's meters, so that they go on in the next tile; less a whole number of their pattern, to keep the numbers small.)
        const X = (tx % 64) * size, Z = (ty % 64) * size, corner = [[0, 0], [size, 0], [0, size], [size, size]], aside = (x: number, zz: number) => (Z + zz) * cos - (X + x) * sin, along = (x: number, zz: number) => (X + x) * cos + (Z + zz) * sin;
        const less = (f: typeof aside, by: number) => Math.floor(Math.min(...corner.map(([x, zz]) => f(x, zz))) / by) * by, a0 = less(aside, 6.1), s0 = less(along, 0.198);
        for (let i = 0; i < all.length; i += 2) { const [x, zz] = [all[i], all[i + 1]]; c.walk.v(x, top(x, zz), zz); c.walk.uv.push(w.wood ? PLANKS + aside(x, zz) - a0 : SLABS, along(x, zz) - s0); }
        for (let t = 0; t < tris.length; t += 3) {
          const [i, j, l] = [tris[t], tris[t + 1], tris[t + 2]], up = (all[l * 2] - all[i * 2]) * (all[j * 2 + 1] - all[i * 2 + 1]) - (all[j * 2] - all[i * 2]) * (all[l * 2 + 1] - all[i * 2 + 1]) >= 0;
          c.walk.tri(base + i, base + (up ? j : l), base + (up ? l : j));
        }
        for (const r of rings) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
          const [ax, az, bx, bz] = [r[j], r[j + 1], r[i], r[i + 1]], l = Math.hypot(bx - ax, bz - az), edge = (a: number, b: number) => (a < 0.02 && b < 0.02) || (a > size - 0.02 && b > size - 0.02);
          if (l < 0.3 || edge(ax, bx) || edge(az, bz)) continue;
          const ya = top(ax, az), yb = top(bx, bz), b = c.buf(Math.max(0, Math.min(size - 0.01, (ax + bx) / 2)), Math.max(0, Math.min(size - 0.01, (az + bz) / 2))), tx1 = (bx - ax) / l, tz1 = (bz - az) / l, n = Math.max(1, Math.round(l / APART));
          // (The deck is inside the ring: its edge, its posts and its railing stand a little in.)
          const at = (s: number, o: number, y: number) => [ax + tx1 * s + tz1 * o, y, az + tz1 * s - tx1 * o], Y = (s: number) => ya + ((yb - ya) * s) / l;
          bar(b, at(0, 0.12, ya + 0.02), at(l, 0.12, yb + 0.02), 0.12, DEEP, w.wood ? BOARD : PILE, w.wood ? BOARD : PILE);
          for (let q = 0; q < n; q++) {
            const s = ((q + 0.5) * l) / n, [px, , pz] = at(s, 0.35, 0), g = c.hAt(px, pz), y = Y(s);
            if (y - DEEP > g + 0.1) post(b, px, pz, tx1, tz1, w.wood ? 0.15 : 0.22, g - 0.4, y - DEEP, w.wood ? POST : PILE);
            // A railing where one would fall more than a step.
            if (y - g < 0.7) continue;
            let gap = false; for (let o = 0; o < open.length && !gap; o += 2) gap = Math.hypot(open[o] - px, open[o + 1] - pz) < 3 + l / n / 2;
            if (gap) continue;
            const s0 = (q * l) / n, s1 = ((q + 1) * l) / n;
            for (const h of [RAILING, RAILING * 0.55]) bar(b, at(s0, 0.2, Y(s0) + h), at(s1, 0.2, Y(s1) + h), 0.03, 0.06, IRON, IRON, false);
            const p = at(s0, 0.2, 0); post(b, p[0], p[2], tx1, tz1, 0.035, Y(s0), Y(s0) + RAILING, IRON);
          }
        }
      }
    },
  };
}

/** A way on timber over the water: its planks, the beam along each side, posts into the water. */
export function jetty(c: Ctx, pts: number[], ys: number[], width: number) {
  ribbon(c.walk, pts, width, (_x, _z, i) => ys[i], 0, (o) => PLANKS + o);
  let next = 1;
  for (let i = 0, s = 0; i + 3 < pts.length; i += 2) {
    const [ax, az, bx, bz] = [pts[i], pts[i + 1], pts[i + 2], pts[i + 3]], l = Math.hypot(bx - ax, bz - az);
    if (l < 0.05) continue;
    const tx = (bx - ax) / l, tz = (bz - az) / l, ya = ys[i / 2], yb = ys[i / 2 + 1], clamp = (v: number) => Math.max(0, Math.min(c.size - 0.01, v)), b = c.buf(clamp((ax + bx) / 2), clamp((az + bz) / 2));
    for (const o of [-1, 1]) { const d = o * (width / 2 - 0.1); bar(b, [ax - tz * d, ya + 0.04, az + tx * d], [bx - tz * d, yb + 0.04, bz + tx * d], 0.1, 0.35, BOARD, BOARD); }
    for (; next < s + l; next += APART) { const f = (next - s) / l, x = ax + (bx - ax) * f, zz = az + (bz - az) * f, y = ya + (yb - ya) * f; for (const o of [-1, 1]) { const d = o * (width / 2 - 0.2), px = x - tz * d, pz = zz + tx * d; post(b, px, pz, tx, tz, 0.14, c.hAt(px, pz) - 0.5, y - 0.3, POST); } }
    s += l;
  }
}
