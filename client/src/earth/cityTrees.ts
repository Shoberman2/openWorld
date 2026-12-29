import * as THREE from 'three';
import { FIRST_HABIT, HABITS } from './build/nycThings.ts';
import { ATLAS, atlasPart, crownCards, mergeParts, rng } from './style.ts';

/*
 * The trees of New York's streets and parks, by the way they grow. Each is drawn ten meters tall with a crown seven across, and is
 * stretched to the size the city's records give it. (The kinds that stand for a habit: see HABIT in tools/nyc/ways.py.)
 */

/** Lumps of a crown: x, y, z of the middle, half its width, half its height, how many leaf cards near and far. */
type Lump = [number, number, number, number, number, number, number];
interface Shape { fork: number; trunk: number; limbs: [number, number, number][]; lumps: Lump[]; card: number; needle?: boolean; droop?: number }
const ring = (n: number, r: number, y: number, rx: number, ry: number, near: number, far: number, turn = 0, wave = 0): Lump[] =>
  Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2 + turn; return [Math.cos(a) * r, y + (i % 2 ? wave : -wave), Math.sin(a) * r, rx, ry, near, far]; });

const SHAPES: Record<(typeof HABITS)[number], Shape> = {
  // Maples, oaks: a full dome.
  round: { fork: 3, trunk: 0.2, limbs: [[1.5, 5.6, 0.6], [-1.3, 5.8, -0.9], [0.1, 6.2, 1.4], [0.3, 6, -1.4]], lumps: [[0, 7, 0, 2.3, 2.5, 90, 7], ...ring(5, 1.75, 5.6, 1.7, 1.6, 34, 3, 0.3, 0.3), ...ring(4, 1.1, 8, 1.3, 1.2, 20, 2, 1)], card: 1.05 },
  // Planes, beeches: heavy limbs high up, a broad open crown.
  spreading: { fork: 3.6, trunk: 0.26, limbs: [[2.4, 6.6, 0.8], [-2.1, 6.9, -1.3], [0.4, 7.4, 2.3], [0.7, 7.1, -2.2], [-1.2, 7.6, 1.4]], lumps: [[0, 7.6, 0, 1.9, 1.7, 48, 4], ...ring(6, 2.3, 6.5, 1.45, 1.35, 34, 3, 0.2, 0.45), ...ring(4, 1.3, 8.6, 1.25, 1.1, 20, 2, 0.8, 0.2)], card: 1.05 },
  // Zelkovas, elms: up and out like a vase.
  vase: { fork: 2.4, trunk: 0.2, limbs: [[1.7, 6.8, 0.7], [-1.6, 7, -0.8], [0.3, 7.2, 1.8], [0.4, 7, -1.8]], lumps: [[0, 6.4, 0, 1.4, 1.8, 40, 3], ...ring(6, 2.15, 7.7, 1.4, 1.2, 32, 3, 0.1, 0.3), [0, 8.7, 0, 1.9, 1.1, 40, 3]], card: 1 },
  // Lindens, pears: an egg, dense down to a low skirt.
  oval: { fork: 2.2, trunk: 0.18, limbs: [[1, 4.6, 0.4], [-0.9, 5, -0.6]], lumps: [[0, 4.6, 0, 3, 1.9, 90, 6], [0, 6.6, 0, 2.5, 1.9, 80, 5], [0, 8.4, 0, 1.5, 1.5, 40, 4]], card: 0.95 },
  // Cherries, crab apples: low, wide, many stems.
  small: { fork: 1.9, trunk: 0.24, limbs: [[1.7, 5, 0.6], [-1.5, 5.2, -0.9], [0.2, 5.4, 1.7]], lumps: [[0, 6.6, 0, 2.6, 2.4, 70, 6], ...ring(5, 2, 5.4, 1.5, 1.6, 26, 2, 0.5, 0.35)], card: 1.15 },
  columnar: { fork: 1.2, trunk: 0.2, limbs: [], lumps: [[0, 3.4, 0, 2.7, 2.1, 70, 4], [0, 5.9, 0, 3, 2.2, 80, 5], [0, 8.3, 0, 2, 1.7, 44, 3]], card: 1.05 },
  conifer: { fork: 9.4, trunk: 0.2, limbs: [], lumps: [[0, 2, 0, 3.3, 0.8, 50, 5], [0, 3.6, 0, 2.8, 0.8, 42, 4], [0, 5.2, 0, 2.2, 0.75, 32, 4], [0, 6.7, 0, 1.6, 0.7, 24, 3], [0, 8, 0, 1, 0.6, 16, 3], [0, 9.2, 0, 0.5, 0.6, 9, 2]], card: 1.25, needle: true, droop: 0.25 },
  weeping: { fork: 3, trunk: 0.26, limbs: [[1.4, 6.6, 0.5], [-1.3, 6.8, -0.8]], lumps: [[0, 8, 0, 2.5, 1.5, 60, 5], ...ring(7, 2.55, 5.2, 0.95, 2.7, 34, 3, 0.2, 0.3)], card: 1, droop: 0.5 },
  // Honey locusts, ginkgos: light shows through.
  airy: { fork: 3.2, trunk: 0.17, limbs: [[1.9, 6.4, 0.7], [-1.7, 7, -1], [0.2, 7.6, 1.8], [0.8, 8, -1.4], [-0.6, 8.6, 0.4]], lumps: [...ring(5, 2, 6.2, 1.35, 1, 19, 2, 0.4, 0.5), ...ring(4, 1.4, 7.9, 1.25, 0.9, 17, 2, 0, 0.35), [0, 9.1, 0, 1.2, 0.8, 16, 2]], card: 0.95 },
};
/** Leaf colors by habit (they multiply the leaves' own green). */
const TINT: Record<(typeof HABITS)[number], [number, number, number]> = {
  round: [0.86, 0.9, 0.82], spreading: [0.98, 0.97, 0.84], vase: [0.88, 0.94, 0.86], oval: [0.8, 0.9, 0.82], small: [0.95, 0.9, 0.86], columnar: [0.84, 0.94, 0.86], conifer: [0.95, 1, 1.02], weeping: [1.08, 1.08, 0.8], airy: [1.12, 1.1, 0.78],
};

function grow(habit: (typeof HABITS)[number], far: boolean) {
  const s = SHAPES[habit], r = rng(31 + HABITS.indexOf(habit) * 17), parts: THREE.BufferGeometry[] = [], leaf = s.needle ? ATLAS.needle : ATLAS.leaf;
  const stem = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, a: number, b: number, sides: number) => {
    const d = new THREE.Vector3(x1 - x0, y1 - y0, z1 - z0), g = new THREE.CylinderGeometry(b, a, d.length(), sides, 1, true);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    parts.push(atlasPart(g, ATLAS.bark, habit === 'spreading' ? 0xe8e2cc : 0xffffff));
  };
  stem(0, 0, 0, 0, s.fork, 0, s.trunk, s.trunk * 0.72, far ? 4 : 7);
  if (!far) for (const [x, y, z] of s.limbs) stem(0, s.fork - 0.15, 0, x, y, z, s.trunk * 0.5, s.trunk * 0.18, 5);
  for (const [x, y, z, rx, ry, near, few] of s.lumps) parts.push(crownCards(r, new THREE.Vector3(x, y, z), rx, ry, far ? few : near, far ? Math.min(rx, ry) * 1.35 + 0.35 : s.card, leaf, (s.droop ?? 0) * (far ? 0.6 : 1)));
  return mergeParts(parts);
}

/** Their crowns as one box: the middle's height, width, height (for how they look from far away, parks.ts). */
const CROWNS: Record<(typeof HABITS)[number], [number, number, number]> = {
  round: [6.4, 6.9, 6.6], spreading: [6.9, 7.4, 5.7], vase: [7.2, 7, 5.4], oval: [6, 6, 8], small: [6, 7, 6.6], columnar: [5.6, 6, 9], conifer: [5.5, 6.4, 9.4], weeping: [6, 7, 7.6], airy: [7.1, 6.6, 5.8],
};
export interface CityTreeKind {
  kind: number; near: THREE.BufferGeometry; far: THREE.BufferGeometry; tint: [number, number, number];
  /** What it is drawn at before it is stretched (m). */
  tall: number; wide: number;
  crown: { y: number; w: number; h: number };
  /** From far away: 0 a round crown, 1 a spire. */
  look: 0 | 1;
}
/** Made when the first of them is needed. */
export const cityTreeKinds = (): CityTreeKind[] => HABITS.map((habit, i) => {
  const [y, w, h] = CROWNS[habit];
  return { kind: FIRST_HABIT + i, near: grow(habit, false), far: grow(habit, true), tint: TINT[habit], tall: 10, wide: 7, crown: { y, w, h }, look: habit === 'conifer' ? 1 : 0 };
});
