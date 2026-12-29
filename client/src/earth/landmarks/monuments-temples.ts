// Fronts like Greek temples: the Brooklyn Museum's porch and the row of Sailors' Snug Harbor. Places and heights from the laser survey of 2014.
import * as THREE from 'three';
import { solidMat, type Built } from './kit.ts';
import { Parts, pattern } from './monument-parts.ts';

/** Columns in a row along x, and what they carry: a beam, a cornice and a gable toward the north. `z`: the front of the beam. */
function porch(p: Parts, stone: THREE.Material, x0: number, x1: number, z: number, deep: number, n: number, r: number, y0: number, y1: number, eave: number, peak: number) {
  for (let i = 0; i < n; i++) p.column(stone, x0 + r * 1.35 + (i * (x1 - x0 - r * 2.7)) / (n - 1), z + r * 1.35, y0, y1 - y0, r, 'ionic', 16);
  p.span(stone, x0, x1, y1, eave - 0.7, z, z + r * 2.6); for (const x of [x0, x1 - r * 2.6]) p.span(stone, x, x + r * 2.6, y1, eave - 0.7, z, z + deep); p.span(stone, x0 - 0.5, x1 + 0.5, eave - 0.7, eave, z - 0.5, z + deep);
  // The gable's field lies back between the cornices that climb over it.
  const m = (x0 + x1) / 2; p.faces(stone, [[[x1, eave, z + 0.5], [x0, eave, z + 0.5], [m, peak - 0.5, z + 0.5]]]); for (const x of [x0 - 0.5, x1 + 0.5]) p.bar(stone, [x, eave + 0.1, z + 0.2], [m, peak - 0.15, z + 0.2], 1.4, 0.6);
}

/**
 * The Brooklyn Museum (McKim, Mead & White, 1897 to 1927): its porch with six Ionic columns under a gable, and the entrance of glass before it (Polshek,
 * 2004), a half circle that comes down in rings. The survey has the porch as a solid block: nyc.ts moves that back to its rear wall. z: to the south.
 */
export function brooklynMuseum(): Built {
  const p = new Parts(), stone = solidMat('mon-museum', 0xd3cbb9, 0.85, 0), floor = solidMat('mon-museum-terrace', 0xa8a69f, 0.9, 0), steel = solidMat('mon-museum-steel', 0xc9cdce, 0.4, 0.4), roof = solidMat('mon-museum-roof', 0x8f9a92, 0.8, 0.1);
  const x0 = -14.6, x1 = 13.2, m = -0.7, F = -7.1, glass = pattern('mon-museum-glass', 1.6, 1.9, [32, 32], (x, y) => (x < 0.08 || y < 0.08 ? 0xdfe6e6 : 0x8fb3ae), 0.12, 0.3);
  porch(p, stone, x0, x1, F, 5, 6, 0.95, 8.4, 25.4, 29.4, 32.4); p.span(stone, x0, x1, -1, 8.4, F, -2);
  // Its roof back to the wall, and the ceiling.
  p.faces(roof, [[[x0 - 0.5, 29.4, F], [x0 - 0.5, 29.4, -1.9], [m, 32.4, -1.9], [m, 32.4, F]], [[x1 + 0.5, 29.4, -1.9], [x1 + 0.5, 29.4, F], [m, 32.4, F], [m, 32.4, -1.9]]]); p.span(stone, x0, x1, 26.6, 27, F + 1, -2);
  // The doors behind the columns.
  const dark = solidMat('mon-museum-door', 0x3a3a38, 0.5, 0.2); for (let i = 0; i < 5; i++) p.span(dark, m - 9.8 + i * 4.9 - 1.1, m - 9.8 + i * 4.9 + 1.1, 8.4, 13.4, -2.3, -2.08);
  // The entrance: a terrace over the hall, glass that slopes down from it, a walk around it, all in half circles.
  const c = -1; p.turned(floor, [15, 8, 15, 8.4, 0, 8.4], m, c, 28, 28, 1, 0, Math.PI); p.turned(glass, [22.6, 4.7, 20.2, 5.4, 20.2, 6, 17.8, 6.7, 17.8, 7.3, 15, 8.1], m, c, 36, 36, 1.6, 0, Math.PI); p.turned(glass, [22, 0, 22, 4.5], m, c, 36, 36, 1.6, 0, Math.PI);
  p.turned(steel, [22.4, 4.1, 27.3, 4.1, 27.3, 4.7, 22.4, 4.7], m, c, 36, 36, 1, 0, Math.PI);
  for (let k = 0; k <= 18; k++) { const a = (k / 18) * Math.PI, P = (r: number, y: number): [number, number, number] => [m + Math.cos(a) * r, y, c - Math.sin(a) * r]; if (k % 2 === 0) p.rod(steel, P(25.4, 0), P(25.4, 4.2), 0.22, 7); p.rod(steel, P(27.1, 4.7), P(27.1, 5.8), 0.05, 4, true); if (k < 18) { const b = ((k + 1) / 18) * Math.PI; p.rod(steel, P(27.1, 5.8), [m + Math.cos(b) * 27.1, 5.8, c - Math.sin(b) * 27.1], 0.06, 4, true); } p.bar(steel, P(15, 8.3), P(22.6, 4.9), 0.16, 0.3, true); }
  p.solidBox(x0, x1, F, -2, 0, 8.4); p.solidBox(x0, x1, F, -2, 25.4, 30); for (let i = 0; i < 6; i++) { const x = x0 + 1.28 + (i * (x1 - x0 - 2.56)) / 5; p.solidBox(x - 0.9, x + 0.9, F + 0.4, F + 2.2, 8.4, 25.4); }
  p.solid([...Array(13)].flatMap((_, i) => [m + Math.cos((i * Math.PI) / 12) * 22, c - Math.sin((i * Math.PI) / 12) * 22]), 0, 4.6); p.solid([...Array(13)].flatMap((_, i) => [m + Math.cos((i * Math.PI) / 12) * 15, c - Math.sin((i * Math.PI) / 12) * 15]), 4.6, 8.4);
  return p.done();
}

/**
 * Sailors' Snug Harbor, Staten Island (Minard Lafever and others, 1833 to 1880): five temples in a row toward the Kill Van Kull, the middle one with eight
 * columns, the others with six, low passages between them. x: along the row, z: away from the water, from the middle of the middle one.
 */
export function snugHarbor(): Built {
  const p = new Parts(), pale = 0xd6cfbf, stone = solidMat('mon-snug', 0xdcd6c8, 0.85, 0), roof = solidMat('mon-snug-roof', 0x7b8480, 0.8, 0.1), door = solidMat('mon-snug-door', 0x44505a, 0.6, 0);
  // Two tall floors on a low one, windows with six panes over six.
  const wall = pattern('mon-snug-wall', 3.5, 13, [48, 160], (x, y) => { const u = Math.abs(x - 1.75); for (const [a, b] of [[0.6, 1.6], [3.2, 6], [7.8, 10.4]]) if (y > a - 0.18 && y < b + 0.18 && u < 0.76) return y < a || y > b || u > 0.6 ? 0xe9e5da : u % 0.4 < 0.04 || (y - a) % 0.68 < 0.05 ? 0xe6e3da : 0x39434a; return y < 2 && y > 1.85 ? 0xc3bba9 : pale; }, 0.85);
  // Middle, half its width, front and back, eaves, ridge, columns.
  const row: [number, number, number, number, number, number, number][] = [[-56.6, 8.2, -17.85, 20.65, 12.9, 14.9, 6], [-29.4, 8.2, -14.55, 17.55, 12.7, 14.4, 6], [0, 10.5, -17.5, 17.5, 12.9, 14.9, 8], [29.5, 8.35, -14.35, 17.55, 12.7, 14.5, 6], [56.8, 8.25, -17.1, 20.9, 12.6, 14.3, 6]];
  for (const [x, w, z0, z1, eave, peak, n] of row) {
    const back = z0 + 3.9, r = n > 6 ? 0.56 : 0.58; p.walls(wall, x - w + 0.2, x + w - 0.2, back, z1, 0, eave - 0.4); p.span(stone, x - w - 0.3, x + w + 0.3, eave - 0.8, eave, back, z1 + 0.3); p.gable(roof, stone, x - w, x + w, z0 + 0.6, z1, eave, peak - eave, 'z', 0.5);
    porch(p, stone, x - w, x + w, z0, 4, n, r, 2, 10.7, eave, peak); p.span(stone, x - w, x + w, -0.6, 2, z0, back); for (let i = 0; i < 6; i++) p.span(stone, x - w * 0.62, x + w * 0.62, -0.6, 1.7 - i * 0.33, z0 - 0.35 - i * 0.35, z0);
    p.span(door, x - 0.9, x + 0.9, 2, 5.4, back - 0.08, back); p.solidBox(x - w, x + w, back, z1, 0, eave); p.solidBox(x - w, x + w, z0, back, 0, 2); p.solidBox(x - w, x + w, z0, back, 10.7, eave);
    for (let i = 0; i < n; i++) { const u = x - w + r * 1.35 + (i * (w * 2 - r * 2.7)) / (n - 1); p.solidBox(u - r, u + r, z0 + 0.2, z0 + 1.4, 2, 10.7); }
  }
  // The middle house has an attic across it, with a flat roof (survey: 17 to 18.8 m).
  p.span(stone, -6.5, 6.5, 13, 17.4, -3.5, 6.5); p.span(stone, -6.9, 6.9, 17.4, 17.9, -3.9, 6.9); p.span(roof, -5.5, 5.5, 17.9, 18.7, -2.5, 5.5);
  for (let i = 0; i < 4; i++) { const a = row[i][0] + row[i][1] - 0.3, b = row[i + 1][0] - row[i + 1][1] + 0.3; p.walls(wall, a, b, -4.6, 4.4, 0, 6.7); p.span(stone, a, b, 6.5, 7.2, -4.9, 4.7); p.solidBox(a, b, -4.6, 4.4, 0, 7.2); }
  return p.done();
}

export const TEMPLE_BUILDERS: Record<string, () => Built> = { brooklynMuseum, snugHarbor };
