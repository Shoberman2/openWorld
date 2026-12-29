// Where the asphalt is. A city's roads come as center lines, and two of them can run closer together than their
// sidewalks, trees and lamps have room for: the halves of a divided avenue, a slip road leaving a street.
// Whatever is put beside a road asks here first, so nothing ends up standing in the next one.
const CELL = 24;
/** A finer grid for where the asphalt is: it is asked tens of thousands of times for a tile. */
const FINE = 8;

export class Roadway {
  private grid = new Map<number, number[]>();
  /** Each stretch: ax, az, bx, bz, half its width, whose it is. */
  private segs: number[] = [];

  /** `owner` tells roads apart, for asking about every road but one. */
  add(pts: number[], width: number, owner: number) {
    const h = width / 2;
    for (let q = 2; q < pts.length; q += 2) {
      const ax = pts[q - 2], az = pts[q - 1], bx = pts[q], bz = pts[q + 1], id = this.segs.length;
      this.segs.push(ax, az, bx, bz, h, owner);
      for (let i = Math.floor((Math.min(ax, bx) - h) / FINE); i <= Math.floor((Math.max(ax, bx) + h) / FINE); i++)
        for (let j = Math.floor((Math.min(az, bz) - h) / FINE); j <= Math.floor((Math.max(az, bz) + h) / FINE); j++) {
          const k = i * 65536 + j, l = this.grid.get(k);
          if (l) l.push(id); else this.grid.set(k, [id]);
        }
    }
  }

  /** How far inside a roadway a spot is, in meters from its edge (0: on none). `but`: a road that does not count. */
  depth(x: number, z: number, but = -1) {
    let best = 0;
    const s = this.segs, here = this.grid.get(Math.floor(x / FINE) * 65536 + Math.floor(z / FINE));
    if (!here) return 0;
    for (const i of here) {
      if (s[i + 5] === but) continue;
      const ex = s[i + 2] - s[i], ez = s[i + 3] - s[i + 1], l2 = ex * ex + ez * ez;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - s[i]) * ex + (z - s[i + 1]) * ez) / l2)) : 0;
      const dx = x - s[i] - ex * t, dz = z - s[i + 1] - ez * t, d2 = dx * dx + dz * dz, near = s[i + 4] - best;
      if (near > 0 && d2 < near * near) best = s[i + 4] - Math.sqrt(d2);
    }
    return best;
  }
}

interface Line { pts: number[]; width: number; lanes: number; oneway: boolean }

const STEP = 8, PARALLEL = 0.97;

/**
 * The map gives no widths, so each class of road has a usual one, and two that run side by side can come out lying
 * on each other. The distance between them is on the map: where a road runs like that for most of its length, it gets
 * its share of that distance (and no more lanes than fit), and never less than a car needs each way.
 */
export function fitSideBySide<T extends Line>(roads: T[]): Map<T, { width: number; lanes: number }> {
  const grid = new Map<number, number[]>(), segs: number[] = [];
  roads.forEach((r, n) => {
    for (let q = 2; q < r.pts.length; q += 2) {
      const ax = r.pts[q - 2], az = r.pts[q - 1], bx = r.pts[q], bz = r.pts[q + 1], id = segs.length, l = Math.hypot(bx - ax, bz - az);
      if (l < 0.5) continue;
      segs.push(ax, az, (bx - ax) / l, (bz - az) / l, l, n);
      const R = 12;
      for (let i = Math.floor((Math.min(ax, bx) - R) / CELL); i <= Math.floor((Math.max(ax, bx) + R) / CELL); i++)
        for (let j = Math.floor((Math.min(az, bz) - R) / CELL); j <= Math.floor((Math.max(az, bz) + R) / CELL); j++) {
          const k = i * 65536 + j, c = grid.get(k);
          if (c) c.push(id); else grid.set(k, [id]);
        }
    }
  });
  const out = new Map<T, { width: number; lanes: number }>();
  roads.forEach((r, n) => {
    const room: number[] = [];
    let total = 0;
    for (let q = 2; q < r.pts.length; q += 2) {
      const ax = r.pts[q - 2], az = r.pts[q - 1], dx = r.pts[q] - ax, dz = r.pts[q + 1] - az, len = Math.hypot(dx, dz);
      if (len < 0.5) continue;
      const m = Math.max(1, Math.round(len / STEP));
      for (let i = 0; i < m; i++) {
        const x = ax + (dx * (i + 0.5)) / m, z = az + (dz * (i + 0.5)) / m;
        total++;
        let mine = Infinity;
        for (const s of grid.get(Math.floor(x / CELL) * 65536 + Math.floor(z / CELL)) ?? []) {
          const o = roads[segs[s + 5]];
          if (segs[s + 5] === n || Math.abs((segs[s + 2] * dx + segs[s + 3] * dz) / len) < PARALLEL) continue;
          // Beside it, not before or behind it.
          const t = (x - segs[s]) * segs[s + 2] + (z - segs[s + 1]) * segs[s + 3];
          if (t < 0 || t > segs[s + 4]) continue;
          const d = Math.abs((x - segs[s]) * segs[s + 3] - (z - segs[s + 1]) * segs[s + 2]);
          if (d > 2 && d < (r.width + o.width) / 2) mine = Math.min(mine, (2 * d * r.width) / (r.width + o.width));
        }
        if (mine < Infinity) room.push(mine);
      }
    }
    if (room.length < 3 || room.length < total * 0.5) return;
    room.sort((a, b) => a - b);
    const width = Math.max(r.oneway ? 3.2 : 5.5, room[Math.floor(room.length * 0.25)]);
    if (width < r.width - 0.2) out.set(r, { width, lanes: Math.max(1, Math.min(r.lanes, Math.floor(width / 2.7))) });
  });
  return out;
}
