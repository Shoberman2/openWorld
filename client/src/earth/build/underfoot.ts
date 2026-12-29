// What one stands on in a street: its asphalt, the flat paving beside it and the raised sidewalks, with the very corners they
// are drawn with. They are written down while a tile is built and sorted by where they are, so that asking for a spot looks
// at a few of them and makes nothing.
import type { Buf } from './geo.ts';

/** The side of a cell (m). */
const CELL = 16;
/** So far beyond the edge of its tile a street can be drawn, where it runs along the edge or crosses it at a slant (m). */
export const OVER = 32;

export interface Underfoot {
  /** Nine numbers each: four corners (x, z), as the two triangles 0 1 2 and 0 2 3, and how far above the ground that lies. */
  shapes: Float32Array;
  /** Those in cell `n` are in `list` from `from[n]` to `from[n + 1]`, the highest first. */
  from: Uint32Array;
  list: Uint32Array;
  /** Cells in a row. */
  across: number;
}

export class Streets {
  private all: number[] = [];

  /**
   * Everything that was put into `b` since its index was `began` long lies `high` above the ground. (The side of a curb
   * carries nobody, and what a hairpin has turned over is not drawn.)
   */
  add(b: Buf, began: number, high: number) {
    const idx = b.idx.read(), pos = b.pos.read();
    const up = (a: number, b: number, c: number) => {
      const ux = pos[b * 3] - pos[a * 3], uz = pos[b * 3 + 2] - pos[a * 3 + 2], vx = pos[c * 3] - pos[a * 3], vz = pos[c * 3 + 2] - pos[a * 3 + 2];
      return uz * vx - ux * vz > 1e-4;
    };
    const put = (...corners: number[]) => { for (const c of corners) this.all.push(pos[c * 3], pos[c * 3 + 2]); this.all.push(high); };
    for (let t = began; t < idx.length; t += 3) {
      const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]];
      if (!up(a, b, c)) continue;
      // Mostly two that follow each other have a side in common: a b c and a c d, or a b c and a d b.
      const [e, f, g] = [idx[t + 3], idx[t + 4], idx[t + 5]], next = e === a && (f === c || g === b) && up(e, f, g);
      if (next) t += 3;
      if (next && f === c) put(a, b, c, g); else if (next) put(a, f, b, c); else put(a, b, c, c);
    }
  }

  /** A flat piece with these corners (x, z pairs, facing up) lies `high` above the ground. */
  stand(p: number[], high: number) {
    for (let i = 2; i + 3 < p.length; i += 4) {
      const last = i + 5 < p.length ? i + 4 : i + 2;
      this.all.push(p[0], p[1], p[i], p[i + 1], p[i + 2], p[i + 3], p[last], p[last + 1], high);
    }
  }

  /** All of them, and where they are in a tile of this size. */
  done(size: number): Underfoot {
    const shapes = new Float32Array(this.all), n = shapes.length / 9, across = Math.ceil((size + OVER * 2) / CELL), from = new Uint32Array(across * across + 1);
    const cellOf = (v: number) => Math.max(0, Math.min(across - 1, Math.floor((v + OVER) / CELL)));
    const each = (i: number, f: (cell: number) => void) => {
      const s = shapes.subarray(i * 9, i * 9 + 8), [ax, az, bx, bz, cx, cz, dx, dz] = s;
      const i1 = cellOf(Math.max(ax, bx, cx, dx)), j1 = cellOf(Math.max(az, bz, cz, dz));
      for (let j = cellOf(Math.min(az, bz, cz, dz)); j <= j1; j++) for (let k = cellOf(Math.min(ax, bx, cx, dx)); k <= i1; k++) f(j * across + k);
    };
    for (let i = 0; i < n; i++) each(i, (cell) => { from[cell + 1]++; });
    for (let cell = 0; cell < across * across; cell++) from[cell + 1] += from[cell];
    const list = new Uint32Array(from[across * across]), next = from.slice();
    const order = Uint32Array.from({ length: n }, (_, i) => i).sort((a, b) => shapes[b * 9 + 8] - shapes[a * 9 + 8]);
    for (const i of order) each(i, (cell) => { list[next[cell]++] = i; });
    return { shapes, from, list, across };
  }
}

/** How far above the ground the highest of them lies at (x, z), measured from the corner of its tile; 0 where there is none. */
export function highestAt({ shapes: s, from, list, across }: Underfoot, x: number, z: number): number {
  const i = Math.floor((x + OVER) / CELL), j = Math.floor((z + OVER) / CELL);
  if (i < 0 || j < 0 || i >= across || j >= across) return 0;
  const cell = j * across + i, NONE = -1e-6;
  for (let k = from[cell], end = from[cell + 1]; k < end; k++) {
    // Seen from here: is it on the inner side of all three edges, of the triangle on this side of the diagonal?
    const q = list[k] * 9, ax = s[q] - x, az = s[q + 1] - z, cx = s[q + 4] - x, cz = s[q + 5] - z, across_ = ax * cz - cx * az;
    if (across_ >= NONE) {
      const bx = s[q + 2] - x, bz = s[q + 3] - z;
      if (bx * az - ax * bz >= NONE && cx * bz - bx * cz >= NONE) return s[q + 8];
    }
    if (across_ <= -NONE) {
      const dx = s[q + 6] - x, dz = s[q + 7] - z;
      if (dx * cz - cx * dz >= NONE && ax * dz - dx * az >= NONE) return s[q + 8];
    }
  }
  return 0;
}
