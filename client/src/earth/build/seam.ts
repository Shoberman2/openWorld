// Buildings on the edge between two map tiles. Every tile carries a little of its neighbors (the margin),
// so both see a building that stands across their edge, each with whatever lies past the margin cut off.
// These rules let the tiles agree, without talking to each other, on who draws what: nothing twice, nothing missing.

/** A box in tile units: [minX, minY, maxX, maxY]. */
export type Box = [number, number, number, number];

export function boxOf(ring: number[]): Box {
  const b: Box = [Infinity, Infinity, -Infinity, -Infinity];
  for (let q = 0; q < ring.length; q += 2) {
    b[0] = Math.min(b[0], ring[q]); b[1] = Math.min(b[1], ring[q + 1]);
    b[2] = Math.max(b[2], ring[q]); b[3] = Math.max(b[3], ring[q + 1]);
  }
  return b;
}

/**
 * How far this layer reaches past the tile: as measured (labels in other layers reach much further), and at least
 * the 4 pixels every OpenMapTiles building layer has, for a tile with little on its edges to measure by.
 */
export function marginOf(boxes: Iterable<Box>, E: number) {
  let m = E / 64;
  for (const b of boxes) m = Math.max(m, -b[0], -b[1], b[2] - E, b[3] - E);
  return Math.min(m, E / 32);
}

/**
 * A building's own number: the map's id and which outline of that feature it is (a feature can hold hundreds: the
 * map merges buildings that share a height and a color). It stays under 2^53, and hashes like the plain id does.
 */
export const buildingKey = (id: number, outline: number) => (id % 2 ** 40) * 16 + (outline % 16) + Math.min(511, Math.floor(outline / 16)) * 2 ** 44;

type Side = 'whole' | 'cut' | 'theirs';
const TOL = 2;

/** One axis: the building runs lo..hi, the tile 0..E, and each tile sees `m` past its own edge. */
function side(lo: number, hi: number, E: number, m: number): Side {
  if (lo >= 0 && hi < E) return 'whole';
  if (hi < 0 || lo >= E) return 'theirs';
  // Across an edge. Who sees all of it: this tile, and the neighbor on that side?
  const seeLo = lo > -m + TOL, seeHi = hi < E + m - TOL;
  const below = lo < 0, above = hi >= E;
  if (below && above) return seeLo && seeHi ? 'whole' : 'cut';
  const mine = below ? seeLo : seeHi, neighbor = below ? hi < m - TOL : lo > E - m + TOL;
  if (mine && neighbor) return (lo + hi) / 2 >= 0 && (lo + hi) / 2 < E ? 'whole' : 'theirs';
  return mine ? 'whole' : neighbor ? 'theirs' : 'cut';
}

/**
 * What this tile draws of a building: all of it, nothing, or only the part on its own ground (cut along x, y or
 * both). A building every tile sees in full belongs to the one that holds its middle; one that only one of them
 * sees in full belongs to that one; one that nobody sees in full is shared, each tile drawing its own part.
 */
export function share(b: Box, E: number, m: number): 'whole' | 'none' | { x: boolean; y: boolean } {
  const x = side(b[0], b[2], E, m), y = side(b[1], b[3], E, m);
  if (x === 'theirs' || y === 'theirs') return 'none';
  return x === 'whole' && y === 'whole' ? 'whole' : { x: x === 'cut', y: y === 'cut' };
}

/** The part of a ring on this tile's own ground, along the axes that are cut. */
export function ownPart(ring: number[], E: number, cut: { x: boolean; y: boolean }): number[] {
  let pts = ring;
  for (const axis of [0, 1] as const) {
    if (!(axis ? cut.y : cut.x)) continue;
    for (const [at, sign] of [[0, 1], [E, -1]] as const) {
      const out: number[] = [], n = pts.length;
      for (let i = 0; i < n; i += 2) {
        const j = (i - 2 + n) % n;
        const da = (pts[j + axis] - at) * sign, db = (pts[i + axis] - at) * sign;
        if (da >= 0 !== db >= 0) {
          const t = da / (da - db), p = [pts[j] + (pts[i] - pts[j]) * t, pts[j + 1] + (pts[i + 1] - pts[j + 1]) * t];
          p[axis] = at;
          out.push(p[0], p[1]);
        }
        if (db >= 0) out.push(pts[i], pts[i + 1]);
      }
      pts = out;
      if (pts.length < 6) return [];
    }
  }
  return pts;
}
