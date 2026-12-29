// How high New York's elevated tracks run: measured along every one of them, in all five boroughs, by the laser survey of 2014
// (tools/nyc/rails.py makes nyc-rails.json; heights over the sea, NAVD 88). Every tile looks a
// spot up in the same table, so a track is as high on both sides of a tile's edge.
import table from './nyc-rails.json';
import { WORLD } from '../frame.ts';

/** A map tile (zoom 14) has 4096 units to a side; the table counts in twos of them, heights in steps of 5 cm. */
const UNIT = 2, UP = 0.05, CELL = 64;
/** One straight piece of a track: from, to (units of the whole map, meters over the sea), and the map's layer. */
type Piece = [number, number, number, number, number, number, number];
let cells: Map<number, Piece[]> | null = null;
const cell = (i: number, j: number) => i * 2 ** 21 + j;
function read() {
  const bytes = atob(table as unknown as string), out = new Map<number, Piece[]>();
  let i = 0;
  const next = () => { let v = 0, by = 1, c; do { c = bytes.charCodeAt(i++); v += (c & 127) * by; by *= 128; } while (c > 127); return v; };
  const step = () => { const v = next(); return v % 2 ? -(v + 1) / 2 : v / 2; };
  let first = [0, 0, 0];
  while (i < bytes.length) {
    const n = next(), layer = next();
    let p = first = [first[0] + step(), first[1] + step(), first[2] + step()];
    for (let q = 1; q < n; q++) {
      const t = [p[0] + step(), p[1] + step(), p[2] + step()], a = [p[0] * UNIT, p[1] * UNIT, p[2] * UP], b = [t[0] * UNIT, t[1] * UNIT, t[2] * UP], one: Piece = [a[0], a[1], a[2], b[0], b[1], b[2], layer];
      for (let x = Math.floor(Math.min(a[0], b[0]) / CELL); x <= Math.floor(Math.max(a[0], b[0]) / CELL); x++) for (let y = Math.floor(Math.min(a[1], b[1]) / CELL); y <= Math.floor(Math.max(a[1], b[1]) / CELL); y++) { const k = cell(x, y), l = out.get(k); if (l) l.push(one); else out.set(k, [one]); }
      p = t;
    }
  }
  return out;
}

/** Every piece of the table once. */
export const railPieces = () => new Set([...(cells ??= read()).values()].flat());

/** For a tile: the height of the track at a spot of it (over the app's zero, `e0`), or null where none was measured. A track is known by its place, its layer on the map and the way it runs (`dx`, `dz`, if given): where two cross, each keeps its own height. */
export function railHeights({ z, tx, ty, k, e0 }: { z: number; tx: number; ty: number; k: number; e0: number }) {
  cells ??= read();
  const per = 4096 * 2 ** (14 - z), unit = per / ((WORLD / 2 ** z) * k), all = cells, REACH = 12 * unit, OTHER = 5 * unit, ACROSS = 14 * unit;
  return (x: number, zz: number, layer: number, dx = 0, dz = 0): number | null => {
    const u = tx * per + x * unit, v = ty * per + zz * unit, i = Math.floor(u / CELL), j = Math.floor(v / CELL);
    let best = Infinity, y: number | null = null;
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const p of all.get(cell(a, b)) ?? []) {
      const ex = p[3] - p[0], ez = p[4] - p[1], cross = Math.abs(ex * dz - ez * dx) / (Math.hypot(ex, ez) || 1), t = Math.max(0, Math.min(1, ((u - p[0]) * ex + (v - p[1]) * ez) / (ex * ex + ez * ez || 1))), near = Math.hypot(u - p[0] - ex * t, v - p[1] - ez * t) + (p[6] === layer ? 0 : OTHER), d = near + (cross > 0.35 ? ACROSS * cross : 0);
      if (near < REACH && d < best) { best = d; y = p[2] + (p[5] - p[2]) * t - e0; }
    }
    return y;
  };
}
