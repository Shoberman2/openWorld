// The plan of Little Island (Heatherwick Studio and MNLA, 2021), for the model (monuments-famous.ts) and for the tile it lies in (build/chunk.ts),
// which plants its trees and lets people walk its paths. x and z in meters around its middle, heights over the sea.
// Outline, paths, bridges, trees and beds: OpenStreetMap (way 833335529 and what is mapped on it), some points left out where a line is nearly straight.

/** Its outline. */
export const ISLAND = [-19, -66, -25, -57, -33, -44, -41, -31, -49, -15, -56, 0, -61, 11, -64, 20, -55, 26, -42, 31, -31, 39, -19, 45, -10, 51, 4, 56, 15, 65, 24, 57, 33, 43, 38, 32, 44, 19, 52, 8, 57, -3, 65, -16, 54, -25, 46, -31, 34, -37, 27, -39, 21, -44, 9, -50, -5, -57, -14, -64];
export const onIsland = (x: number, z: number) => { let o = false; for (let i = 0, j = ISLAND.length - 2; i < ISLAND.length; j = i, i += 2) if (ISLAND[i + 1] > z !== ISLAND[j + 1] > z && x < ((ISLAND[j] - ISLAND[i]) * (z - ISLAND[i + 1])) / (ISLAND[j + 1] - ISLAND[i + 1]) + ISLAND[i]) o = !o; return o; };
/** A spot within a ring of corners. */
const inside = (r: number[], x: number, z: number) => { let o = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > z !== r[j + 1] > z && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) o = !o; return o; };
/** How high its ground lies: from 4.6 to 18.9 m (15 to 62 feet), the hills at the three lookouts, the theater a hollow. */
const HILLS = [[-62, 18, 18.9, 30], [-18, -63, 12.5, 26], [30, 42, 11.5, 26], [50, -18, 6.2, 34], [0, 0, 6.4, 40], [-24, -33, 4.8, 17]];
export function islandTop(x: number, z: number) { let s = 0, w = 0; for (const [a, b, h, r] of HILLS) { const k = Math.exp(-((x - a) ** 2 + (z - b) ** 2) / (r * r)) + 1e-6; s += h * k; w += k; } return s / w; }

/** Its paths, to where they turn. The first comes from the northern bridge and is the widest, the last ends at the theater. */
const WALKS = [[30, -38, 26, -30, 12, 14, 12, 24, 14, 27, 20, 31], [17, 1, 19, 3, 19, 13, 21, 16, 24, 15, 25, 8, 29, 6, 43, 6, 46, 9, 42, 13, 35, 10, 32, 14, 39, 17, 40, 21, 38, 22, 32, 19, 28, 21, 29, 24, 34, 25, 36, 27, 35, 31, 28, 41, 23, 43, 20, 41],
  [17, 1, 8, -4, 5, -15, 0, -14, -13, -3, -22, -11, -24, -14, -40, -16, -41, -11, -28, -8, -21, 7, -14, 17, -16, 31, -20, 36, -24, 36, -27, 34, -27, 17, -34, 4, -43, -3, -50, 0, -49, 8, -38, 13, -38, 19, -44, 25, -47, 23, -53, 14, -56, 12, -60, 18], [-1, 41, 1, 36, 15, 28],
  [-24, -14, -13, -18, -7, -24, -5, -31, -6, -37, -11, -48, -4, -46, 0, -39.5, 2, -37.5, 3.6, -39, 3, -42, -1, -51, -8, -53, -16, -61], [19, 3, 25, 0, 39, -2, 43, -7, 43, -14, 37, -21, 13, -30], [14, -38, -15, -54, -20, -54, -24, -50.5]];
/** The two bridges: half their width, how high they begin at the walk along the river, and their line from there. (8.4 and 8.9 m wide.) */
export const BRIDGES: { half: number; foot: number; line: number[] }[] = [{ half: 4.2, foot: 3, line: [111.5, -21, 42, -60, 30, -38] }, { half: 4.4, foot: 2.6, line: [93, 71.3, 36, 39, 20, 31] }];
/** The theater's hollow: middle and radius. */
export const THEATER = [-26, -35, 14];

/** Every tree that is mapped (115). */
const TREES = [15.9, 43.6, 20.3, 36.2, 26.3, 36.3, 24.9, 31.6, 31.1, 21.6, 29.6, 17.1, 33.4, 7.8, 21.6, 13.3, 46.6, 13.4, 38.4, 25.4, 8, 43.8, 8.5, 57.9, 18.3, 56.8, 25.7, 47.2, 3, 27.5, -13.2, 32.7, -4.2, 34.6, -7.9, 40.3, -16.2, 45.2, -30.5, 35.5, -22.4, 32.8, -23.9, 28.8, -18.1, 26.8, -19.3, 16.7, -6.6, 23.4, -24.9, 13.2, -33.9, 15.4, -31.3, -5.8, -43.9, 5.4, -53.5, 8.4, -45.5, 20.5, -52.6, 20.9, -40.5, 26.6, -30.2, 29.4, -35, 23.9, -54.1, 2.6, -49, -5.8, -31, -2.2, -34.1, -5.6, -25, 8.1, -36.4, -18.4, -42, -17, -14.7, -11.5, -9.4, -15.3, -4.1, -20.9, -0.2, -27.1, -5.6, -43.6, 1.3, -39.2, 1.5, -52, -1.5, -53.8, 15.4, -44.3, 22.7, -35, 4.6, -49.5, 5.6, -46.9, 32.5, -28.4, 34.5, -32.6, 39.8, -29.3, 43.6, -28, 49.5, -21.4, 53.9, -21.1, 53.5, -17.4, 61.3, -18.4, 56.2, -12.1, 56.3, -15.5, 57.2, -8.9, 53.7, -4.5, 52.7, -0.3, 7.4, -44.7, 10.3, -44.9, 12.8, -44.6, 17.8, -42, 20.3, -39.6, 23.7, -38.8, -12.6, -51.9, -6.7, -55.8, -9.6, -58.8, -19.8, -56.5, -25.8, -52.4, -22.5, -53.9, 46.5, -27.6, 58.6, -17.7, 48.9, -24.3, 54.1, -8.6, 51.1, 1.4, 48.9, 6.3, 47.1, 3.9, -4.2, 29.9, -12.8, 38.6, -10, 37.7, -13.5, 43.8, -13.2, 47.2, -5.4, 38.8, -20.7, 40.1, 1.8, 39.5, 13.6, 59.8, 16.7, 62.9, -0.8, 53.4, 18.2, 17.6, 20.3, 18.6, 34.6, 13, 37.5, 19.6, 41.6, 9, 42.3, 16, 23.3, 23, 24.3, 26.5, -19.9, -1.6, -18.3, 1.8, -38.3, 2.5, -43, 0.8, -18.6, 31.8, -50.4, 11.9, -46.9, 13.3, -55, 16.8, -44.2, 28.1, -41.2, 29.2];
/** Beds of shrubs and grasses on the slopes. */
export const BEDS = [[-3, 51, 1, 43, 3, 43, 9, 38, 18, 39, 20, 41, 25, 42, 30, 47, 27, 49, 27, 53, 19, 66, 8, 61, 4, 56, -1, 56, -4, 53], [-45, 24, -40, 21, -39, 14, -51, 9, -52, 6, -55, 6, -56, 7, -56, 11, -53, 12], [-58, 22, -58, 15, -55, 13, -46, 26, -38, 22, -38, 29, -40, 30, -34, 29, -33, 34, -29, 33, -27, 35, -23, 38, -16, 35, -14, 30, -11, 31, -4, 28, -2, 30, 3, 25, 7, 29, -2, 35, -5, 41, -10, 42, -11, 47, -9, 50, -10, 51, -11, 48, -15, 48, -22, 44, -26, 40, -37, 36, -42, 31, -52, 28], [-32, 32, -28, 32, -28, 22, -34, 20, -33, 16, -31, 16, -31, 20, -28, 20, -32, 9, -39, -1, -49, -1, -50, 7, -41, 9, -36, 13, -37, 28, -33, 28], [-24, 4, -30, -8, -41, -10, -43, -14, -40, -17, -25, -16, -28, -17, -39, -23, -40, -26, -42, -27, -44, -24, -44, -19, -49, -15, -52, -4, -57, 0, -57, 4, -66, 20, -56, 23, -57, 17, -55, 14, -56, 13, -59, 14, -59, 21, -61, 21, -61, 19, -60, 14, -57, 12, -56, 6, -52, 4, -51, -2, -48, -4, -38, -3, -30, 8, -28, 5], [-4, -32, -4, -36, -7, -46, -4, -45, -3, -37, -1, -32], [-15, -59, -13, -55, -16, -52, -13, -49, -10, -50, -3, -47, -0, -38, 3, -38, -1, -50, -7, -52], [-21, -64, -16, -56, -21, -53, -10, -44, -7, -39, -7, -32, -8, -40, -12, -45, -20, -50, -20, -51, -21, -52, -24, -50, -29, -51], [-12, -62, -13, -61, -8, -55, 0, -52, 6, -39, 4, -36, -1, -35, -0, -32, 6, -30, 11, -32, 16, -30, 17, -33, 13, -37, 15, -39, 18, -37, 21, -31, 24, -32, 26, -40, 23, -43, 16, -48, 10, -48, 7, -53, 0, -56, -5, -57, -8, -61], [36, 9, 36, 6, 28, 7, 26, 9, 26, 15, 22, 17, 18, 15, 17, 9, 18, 19, 20, 21, 20, 31, 12, 36, 8, 35, -1, 40, 3, 41, 10, 37, 19, 38, 22, 41, 27, 41, 27, 38, 31, 36, 35, 28, 27, 24, 27, 18, 30, 17, 37, 20, 39, 20, 39, 18, 30, 14, 30, 10, 33, 8], [24, 9, 22, 6, 25, 4, 33, 2, 47, 2, 51, -4, 52, -13, 47, -24, 40, -28, 33, -25, 29, -27, 29, -30, 34, -37, 37, -36, 41, -32, 46, -31, 49, -28, 54, -26, 57, -23, 61, -23, 66, -19, 60, -11, 60, -7, 57, -3, 57, -1, 52, 4, 52, 8, 48, 12, 48, 14, 44, 19, 43, 24, 40, 27, 40, 30, 38, 32, 36, 38, 33, 43, 33, 38, 37, 30, 37, 25, 30, 23, 29, 21, 31, 20, 38, 23, 42, 21, 42, 18, 40, 15, 33, 13, 33, 11, 44, 14, 47, 11, 47, 6, 44, 4, 34, 4, 26, 6], [-12, 18, -13, 29, -11, 29, -4, 25, -2, 27, -0, 25, -3, 23, 1, 20, 7, 24, 5, 20, -1, 19, -4, 21], [-14, -2, -15, 3, -21, 5, -27, -9, -30, -11, -39, -11, -40, -14, -25, -12], [-17, -8, -22, -13, -13, -16, -9, -19, -5, -24, -4, -29, 1, -30, 6, -28, 10, -30, 15, -28, 15, -26, 10, -27, 3, -26, -11, -10], [-23, 7, -25, 7, -26, 10, -28, 10, -26, 21, -21, 23, -20, 19, -17, 17], [38, 6, 37, 9, 42, 11, 44, 10, 43, 7]];

/** The middle of a path, its corners rounded, with a point at least every 1.5 m. */
export function smooth(l: number[]) {
  for (let turn = 0; turn < 3; turn++) { const o = l.slice(0, 2); for (let i = 0; i + 3 < l.length; i += 2) { const [a, b, c, d] = l.slice(i, i + 4); if (i) o.push(a * 0.75 + c * 0.25, b * 0.75 + d * 0.25); if (i + 4 < l.length) o.push(a * 0.25 + c * 0.75, b * 0.25 + d * 0.75); } o.push(...l.slice(-2)); l = o; }
  const o = l.slice(0, 2); for (let i = 0; i + 3 < l.length; i += 2) { const [a, b, c, d] = l.slice(i, i + 4), n = Math.max(1, Math.ceil(Math.hypot(c - a, d - b) / 1.5)); for (let q = 1; q <= n; q++) o.push(a + ((c - a) * q) / n, b + ((d - b) * q) / n); } return o;
}
/** Half the width of path `i`. */
export const halfOf = (i: number) => (i ? 1.3 : 2.4);
export const PATHS = WALKS.map(smooth);
/** Both edges of a path as wide as `w` to each side, mitred at every point: x and z of the left edge, then of the right one. */
export function edgesOf(l: number[], w: number) {
  const n = l.length / 2, left: number[] = [], right: number[] = [], dir = (i: number): [number, number] => { const a = l[i * 2 + 2] - l[i * 2], b = l[i * 2 + 3] - l[i * 2 + 1], d = Math.hypot(a, b) || 1; return [a / d, b / d]; };
  for (let i = 0; i < n; i++) { const [ax, az] = dir(Math.max(0, i - 1)), [bx, bz] = dir(Math.min(n - 2, i)), s = Math.hypot(ax + bx, az + bz) || 1, mx = (ax + bx) / s, mz = (az + bz) / s, k = Math.min(1.6, 1 / Math.max(0.3, mx * bx + mz * bz)) * w; left.push(l[i * 2] + mz * k, l[i * 2 + 1] - mx * k); right.push(l[i * 2] - mz * k, l[i * 2 + 1] + mx * k); }
  return { left, right };
}
/** How far a spot is from the edge of the nearest path (less than nothing: on it). */
export function offPaths(x: number, z: number) {
  let d = Infinity; PATHS.forEach((l, p) => { for (let i = 0; i + 3 < l.length; i += 2) { const dx = l[i + 2] - l[i], dz = l[i + 3] - l[i + 1], t = Math.max(0, Math.min(1, ((x - l[i]) * dx + (z - l[i + 1]) * dz) / (dx * dx + dz * dz || 1))); d = Math.min(d, Math.hypot(x - l[i] - dx * t, z - l[i + 1] - dz * t) - halfOf(p)); } }); return d;
}
/** Is there room for a plant: on the island, not on a path, not in the theater? */
export const free = (x: number, z: number, room: number) => onIsland(x, z) && offPaths(x, z) > room && Math.hypot(x - THEATER[0], z - THEATER[1]) > THEATER[2] + 2.6 + room;
const chance = (n: number) => { const v = Math.sin(n * 127.1) * 43758.5; return v - Math.floor(v); };

/** Its trees: x, height of the ground, z, turn, width and height of the crown (m), and how it grows (nycThings.ts). They were planted in 2020 and 2021 and are 4
 * to 8 m tall by now. The map does not say of what kind each is: shapes and heights are dealt out by chance, a guess. */
export function islandTrees(habits: readonly string[]) {
  const out: { x: number; y: number; z: number; turn: number; wide: number; tall: number; habit: number }[] = [];
  for (let i = 0; i < TREES.length; i += 2) { let x = TREES[i], z = TREES[i + 1]; if (!onIsland(x, z)) continue; const q = i / 2;
    // (The paths here are drawn a little wider than some are: a tree at the very edge steps back from it.)
    for (let s = 0; s < 40 && offPaths(x, z) < 0.35; s++) { const a = s * 2.4, r = 0.25 * Math.ceil(s / 4); x = TREES[i] + Math.cos(a) * r; z = TREES[i + 1] + Math.sin(a) * r; } if (offPaths(x, z) < 0.3 || Math.hypot(x - THEATER[0], z - THEATER[1]) < THEATER[2]) continue;
    const c = chance(q + 11), habit = c < 0.24 ? 'conifer' : c < 0.52 ? 'small' : c < 0.72 ? 'airy' : c < 0.94 ? 'round' : 'columnar', tall = 4 + chance(q + 300) * 4; out.push({ x, y: islandTop(x, z), z, turn: chance(q + 600) * 6.28, wide: tall * (habit === 'columnar' ? 0.38 : habit === 'small' ? 0.8 : 0.62), tall, habit: habits.indexOf(habit) }); }
  return out;
}
/** Shrubs in the beds, and grasses in between and along their edges: x, z, size, turn. */
export function islandPlants() {
  const shrubs: number[][] = [], grasses: number[][] = []; let n = 0;
  for (const bed of BEDS) { let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (let i = 0; i < bed.length; i += 2) { x0 = Math.min(x0, bed[i]); x1 = Math.max(x1, bed[i]); z0 = Math.min(z0, bed[i + 1]); z1 = Math.max(z1, bed[i + 1]); }
    for (let x = x0; x < x1; x += 1.9) for (let z = z0; z < z1; z += 1.9) { n++; const a = x + chance(n) * 1.9, b = z + chance(n + 7000) * 1.9, size = 0.7 + chance(n + 3000) * 0.8; if (!inside(bed, a, b)) continue; const p = [a, b, size, chance(n + 9000) * 6.28]; if (n % 3) { if (free(a, b, size * 0.8)) shrubs.push(p); } else if (free(a, b, 0.4)) grasses.push(p); } }
  return { shrubs, grasses };
}
export const inBed = (x: number, z: number) => BEDS.some((b) => inside(b, x, z));

/** Where people walk: every stretch between two points where paths meet, the bridges too. Heights over the sea; `ends` name the points, and a bridge begins at `shore0` or `shore1`. */
export function islandWays() {
  const lines = [...PATHS.map((l, i) => ({ l, half: halfOf(i), y: (x: number, z: number) => islandTop(x, z) + LIFT })), ...BRIDGES.map((b) => ({ l: smoothless(b.line), half: b.half, y: bridgeTop(b) }))];
  const same = new Map<string, string>(), root = (k: string): string => { const up = same.get(k); return up ? root(up) : k; }, cuts = lines.map(() => new Set<number>()), join = (i: number, q: number, j: number, r: number) => { cuts[i].add(q); cuts[j].add(r); const a = root(`${i}/${q}`), b = root(`${j}/${r}`); if (a !== b) same.set(b, a); };
  const cross = (a: number[], i: number, b: number[], j: number) => { const ux = a[i + 2] - a[i], uz = a[i + 3] - a[i + 1], vx = b[j + 2] - b[j], vz = b[j + 3] - b[j + 1], d = ux * vz - uz * vx, wx = b[j] - a[i], wz = b[j + 1] - a[i + 1], s = (wx * vz - wz * vx) / d, t = (wx * uz - wz * ux) / d; return d !== 0 && s >= 0 && s <= 1 && t >= 0 && t <= 1; };
  lines.forEach((o, i) => { const last = o.l.length / 2 - 1; cuts[i].add(0); cuts[i].add(last);
    lines.forEach((p, j) => { if (i === j) return;
      // An end that comes to another path meets it at that path's nearest point; two that cross meet there.
      for (const e of [0, last]) { if (i >= PATHS.length && !e) continue; let best = o.half + p.half, at = -1; for (let q = 0; q < p.l.length; q += 2) { const d = Math.hypot(p.l[q] - o.l[e * 2], p.l[q + 1] - o.l[e * 2 + 1]); if (d < best) { best = d; at = q / 2; } } if (at >= 0) join(j, at, i, e); }
      if (j > i && j < PATHS.length) for (let q = 0; q + 3 < o.l.length; q += 2) for (let r = 0; r + 3 < p.l.length; r += 2) if (cross(o.l, q, p.l, r)) join(i, q / 2, j, r / 2); }); });
  const spot = new Map<string, [number, number, number]>(), ways: { a: string; b: string; pts: number[]; ys: number[]; half: number }[] = [], named = (i: number, q: number) => (i >= PATHS.length && !q ? `shore${i - PATHS.length}` : `li${root(`${i}/${q}`)}`);
  lines.forEach((o, i) => { for (const q of cuts[i]) { const k = named(i, q), x = o.l[q * 2], z = o.l[q * 2 + 1]; if (!spot.has(k)) spot.set(k, [x, o.y(x, z), z]); } });
  lines.forEach((o, i) => { const at = [...cuts[i]].sort((a, b) => a - b); for (let c = 0; c + 1 < at.length; c++) { const pts = o.l.slice(at[c] * 2, at[c + 1] * 2 + 2), a = named(i, at[c]), b = named(i, at[c + 1]), ys: number[] = []; for (let q = 0; q < pts.length; q += 2) ys.push(o.y(pts[q], pts[q + 1])); for (const [k, q] of [[a, 0], [b, ys.length - 1]] as const) { const s = spot.get(k)!; pts[q * 2] = s[0]; ys[q] = s[1]; pts[q * 2 + 1] = s[2]; } if (a !== b) ways.push({ a, b, pts, ys, half: o.half }); } });
  return ways;
}
/** Paths lie this far over the hill. */
export const LIFT = 0.17;
const smoothless = (l: number[]) => { const o = l.slice(0, 2); for (let i = 0; i + 3 < l.length; i += 2) { const [a, b, c, d] = l.slice(i, i + 4), n = Math.ceil(Math.hypot(c - a, d - b) / 4); for (let q = 1; q <= n; q++) o.push(a + ((c - a) * q) / n, b + ((d - b) * q) / n); } return o; };
/** How high a bridge is at its corners (its deck's middle, 25 cm under its top). */
export function bridgeCorners({ foot, line: l }: (typeof BRIDGES)[number]): [number, number, number][] { const end = islandTop(l[4], l[5]) + 0.3; return [[l[0], foot, l[1]], [l[2], onIsland(l[2], l[3]) ? islandTop(l[2], l[3]) + 0.3 : end - 0.2, l[3]], [l[4], end, l[5]]]; }
/** The top of a bridge's deck at a spot, or of the path that goes on from it. */
export function bridgeTop(b: (typeof BRIDGES)[number]) { const [p, q, r] = bridgeCorners(b); return (x: number, z: number) => { const on = (s: number[], t: number[]) => { const dx = t[0] - s[0], dz = t[2] - s[2], f = Math.max(0, Math.min(1, ((x - s[0]) * dx + (z - s[2]) * dz) / (dx * dx + dz * dz))); return [Math.hypot(x - s[0] - dx * f, z - s[2] - dz * f), s[1] + (t[1] - s[1]) * f + 0.25]; }; const u = on(p, q), v = on(q, r); return Math.max((u[0] < v[0] ? u : v)[1], onIsland(x, z) ? islandTop(x, z) + LIFT : 0); }; }
