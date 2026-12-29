// The landmarks' shapes as the city measured them: measured.json, taken out of the survey by tools/nyc/landmarks.mts, in centimeters around
// each landmark's middle, turned to its own axes (x its east, z its south). Numbers only: the tests read it too.
import { inRing } from '../build/geo.ts';
import DATA from './measured.json';

export interface Body {
  up?: number; at: number[]; heights: number[]; walls: number[]; roofs: number[][]; under: number[][]; tilted: number[][]; outlines: number[][];
  kind: string; wall: number; floor: number; street: number; bay: number; ground: number; system: number; light: boolean; year: number; floors: number; h: number;
}
export interface Measured { bin: number; lat: number; lon: number; turn: number; bodies: Body[] }
export const MEASURED = DATA as unknown as Record<string, Measured>;

export type P3 = [number, number, number];
/** One face of the survey: its corners, which way it looks (outward), and how low and high it goes. */
export interface Face { what: 'wall' | 'roof' | 'under' | 'lean'; pts: P3[]; n: P3; lo: number; hi: number; x: number; z: number }

/** All faces of one body, in meters. Walls that reach the ground go a little into it. */
export function facesOf(b: Body): Face[] {
  const up = b.up ?? 0, H = (i: number) => b.heights[i] / 100 + up, X = (i: number) => b.at[i * 2] / 100, Z = (i: number) => b.at[i * 2 + 1] / 100, all: Face[] = [];
  const put = (what: Face['what'], pts: P3[], n: P3) => {
    let lo = Infinity, hi = -Infinity, x = 0, z = 0;
    for (const p of pts) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); x += p[0] / pts.length; z += p[2] / pts.length; }
    all.push({ what, pts, n, lo, hi, x, z });
  };
  for (let i = 0; i < b.walls.length; i += 5) {
    const [p, q, l, h] = [b.walls[i], b.walls[i + 1], b.walls[i + 2], b.walls[i + 3]], dx = X(q) - X(p), dz = Z(q) - Z(p), len = Math.hypot(dx, dz);
    const y0 = !up && H(l) <= 0.3 ? Math.min(H(l), -1.6) : H(l);
    if (len < 0.02 || H(h) - y0 < 0.05) continue;
    put('wall', [[X(p), y0, Z(p)], [X(q), y0, Z(q)], [X(q), H(h), Z(q)], [X(p), H(h), Z(p)]], [-dz / len, 0, dx / len]);
  }
  for (const [h, ...r] of b.roofs) put('roof', r.map((i) => [X(i), H(h), Z(i)]), [0, 1, 0]);
  for (const [h, ...r] of b.under) put('under', r.map((i) => [X(i), H(h), Z(i)]), [0, -1, 0]);
  const leaning = b.tilted.map((t) => { const pts: P3[] = []; for (let i = 0; i < t.length; i += 2) pts.push([X(t[i]), H(t[i + 1]), Z(t[i])]); return pts; });
  // (All slopes of a survey run the same way round, but which way differs: a roof looks up.)
  const sums = leaning.map(newell), out = sums.reduce((s, n) => s + n[1], 0) < 0 ? -1 : 1, upright: { pts: P3[]; n: P3 }[] = [];
  leaning.forEach((pts, i) => {
    const n = sums[i], l = Math.hypot(...n);
    if (l < 1e-4) return;
    const m: P3 = [(n[0] / l) * out, (n[1] / l) * out, (n[2] / l) * out];
    if (Math.abs(m[1]) < 0.05 && b.outlines.length && !up) upright.push({ pts, n: m }); else put('lean', pts, m);
  });
  // Walls whose top is slanted run any way round: outside is where the building is lower.
  const covers = all.filter((f) => f.what === 'roof' || f.what === 'lean').map((f) => ({ ring: f.pts.flatMap((p) => [p[0], p[2]]), hi: f.hi }));
  const over = (x: number, z: number) => covers.reduce((h, c) => (c.hi > h && inRing(c.ring, x, z) ? c.hi : h), -99);
  for (const { pts, n } of upright) {
    const x = pts.reduce((s, p) => s + p[0], 0) / pts.length, z = pts.reduce((s, p) => s + p[2], 0) / pts.length, d = 0.3;
    if (over(x + n[0] * d, z + n[2] * d) > over(x - n[0] * d, z - n[2] * d)) { n[0] = -n[0]; n[1] = -n[1]; n[2] = -n[2]; }
    // Two columns: an upright wall as far as both reach, and what is slanted above it.
    const cols = new Map<string, number[]>();
    for (const p of pts) { const k = `${p[0]},${p[2]}`, c = cols.get(k); if (c) c.push(p[1]); else cols.set(k, [p[1]]); }
    if (cols.size === 2 && pts.length === 4) {
      let [[p, a], [q, c]] = [...cols].map(([k, ys]) => [k.split(',').map(Number), ys.sort((s, t) => s - t)]) as [[number[], number[]], [number[], number[]]];
      if (a.length === 2 && c.length === 2 && Math.abs(a[0] - c[0]) < 0.1) {
        // From p to q the outside is on the right hand, as along every other wall.
        if (-(q[1] - p[1]) * n[0] + (q[0] - p[0]) * n[2] < 0) { [p, q] = [q, p]; [a, c] = [c, a]; }
        const top = Math.min(a[1], c[1]), lo = a[0] <= 0.3 ? Math.min(a[0], -1.6) : a[0];
        if (top - lo > 0.3) {
          put('wall', [[p[0], lo, p[1]], [q[0], lo, q[1]], [q[0], top, q[1]], [p[0], top, p[1]]], [n[0], 0, n[2]]);
          put('lean', a[1] > c[1] ? [[p[0], top, p[1]], [q[0], top, q[1]], [p[0], a[1], p[1]]] : [[p[0], top, p[1]], [q[0], top, q[1]], [q[0], c[1], q[1]]], n);
          continue;
        }
      }
    }
    put('lean', pts, n);
  }
  return all;
}
function newell(P: P3[]): P3 {
  const n: P3 = [0, 0, 0];
  for (let i = 0; i < P.length; i++) { const [x0, y0, z0] = P[i], [x1, y1, z1] = P[(i + 1) % P.length]; n[0] += (y0 - y1) * (z0 + z1); n[1] += (z0 - z1) * (x0 + x1); n[2] += (x0 - x1) * (y0 + y1); }
  return n;
}
