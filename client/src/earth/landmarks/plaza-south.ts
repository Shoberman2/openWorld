// The Plaza's long roof over 58th Street, west of the corner pavilion: tall stone dormers under scrolled gables with a shell on
// top, low ones between them, the great one of three floors, copper dormers in two rows behind, and the ornate chimney.
import { DORMERS, PLANE, ROOF, STEP } from './plaza-facts.ts';
import { C, CELL, cell } from './plaza-look.ts';
import { NO, type Mesher } from './plaza-mesher.ts';
import { SOUTH as FACE_SOUTH, WEST, cartouche, face, finial, pane, panel, type Hole, type Parts, arch, disc } from './plaza-parts.ts';
import { between, dormer, hole, slope, wallOf, type Slant } from './plaza-roof.ts';

const FOOT = 65.94, BELT = [71.18, 72.03];
/** A half round with ribs, like a shell. */
function shell(m: Mesher, u: number, y: number, r: number, d: number) {
  arch(m, u, y, r * 0.8, r * 0.2, d - 0.12, d + 0.12, C.stone, 9); disc(m, u, y, r * 0.8, d - 0.05, C.stone, 0.08, 10); if (m.least) return;
  for (let i = 0; i < 7; i++) { const a = Math.PI * (i + 0.5) / 7; m.bar([u, y, d + 0.06, u + Math.cos(a) * r * 0.78, y + Math.sin(a) * r * 0.78, d + 0.06], 0.045, C.worn); }
}
/** The sides and the lid of something built of stone that stands before the slates. */
function body(p: Parts, u: number, half: number, y0: number, y1: number, d: number, r: Slant) {
  const m = p.stone, b = r.at(y1) - 0.4; m.quad(u - half, y0, b, u - half, y0, d, u - half, y1, d, u - half, y1, b, C.stone); m.quad(u + half, y0, d, u + half, y0, b, u + half, y1, b, u + half, y1, d, C.stone); m.floor(u - half, u + half, b, d, y1, C.roof);
}
const column = (m: Mesher, u: number, w: number, y0: number, y1: number, d: number) => { m.box(u - w / 2, u + w / 2, y0, y1, d, d + 0.18, C.stone); m.box(u - w / 2 - 0.05, u + w / 2 + 0.05, y0, y0 + 0.5, d, d + 0.24, C.stone); m.box(u - w / 2 - 0.06, u + w / 2 + 0.06, y1 - 0.62, y1, d, d + 0.27, C.stone); };
/** Two floors of paired windows between columns, a belt, a scrolled gable with a shell. */
function tall(p: Parts, u: number, d: number, r: Slant) {
  const m = p.stone, half = 1.74, [b0, b1] = BELT, holes: Hole[] = [-0.68, 0.68].flatMap((v) => [hole(u + v, 1.08, 65.99, 68.16), hole(u + v, 0.98, 69.49, 71.07)]);
  wallOf(m, u - half, u + half, FOOT, b0, d, holes, C.stone); for (const h of holes) pane(p, h, d, 0.25, 'sash', C.stone); body(p, u, half, FOOT, b1, d, r);
  for (const s of [-1, 1]) column(m, u + s * 1.5, 0.4, FOOT, b0, d); m.box(u - 1.25, u + 1.25, 68.32, 68.62, d, d + 0.07, C.worn); m.box(u - 0.48, u + 0.48, 68.82, 69.28, d, d + 0.1, C.stone);
  m.molding(u - half - 0.06, u + half + 0.06, [d, b0, d + 0.12, b0 + 0.05, d + 0.12, b0 + 0.45, d + 0.34, b0 + 0.66, d + 0.38, b1 - 0.04, d - 0.2, b1], C.worn);
  m.plate([u - 1.3, b1, u + 1.3, b1, u + 1.28, b1 + 0.28, u + 0.92, b1 + 0.46, u + 0.68, b1 + 0.95, u + 0.56, b1 + 1.5, u + 0.42, b1 + 1.8, u - 0.42, b1 + 1.8, u - 0.56, b1 + 1.5, u - 0.68, b1 + 0.95, u - 0.92, b1 + 0.46, u - 1.28, b1 + 0.28], d - 0.35, d + 0.04, C.stone, true, true);
  if (!m.least) for (const s of [-1, 1]) m.bar([u + s * 1.24, b1 + 0.16, d + 0.05, u + s * 0.88, b1 + 0.4, d + 0.05, u + s * 0.62, b1 + 0.95, d + 0.05, u + s * 0.5, b1 + 1.5, d + 0.05, u + s * 0.36, b1 + 1.74, d + 0.05], 0.08, C.worn);
  cartouche(m, u, b1 + 0.85, 0.36, d + 0.04, C.stone); m.box(u - 0.62, u + 0.62, 73.78, 73.92, d - 0.3, d + 0.16, C.worn, 0); shell(m, u, 73.92, 0.52, d - 0.05); m.ball(u, 74.9, d - 0.05, 0.16, C.stone, 6, 4);
  for (const s of [-1, 1]) finial(m, u + s * 1.5, b1, d + 0.05, 1.05, C.stone, 5);
  const e = b1 + 1.6, k = r.at(e) - 0.4; for (const s of [-1, 1]) { const a = u + s * 1.3; if (s > 0) p.tile.quad(a, b1, d - 0.3, a, b1, k, u, e, k, u, e, d - 0.3, C.tile); else p.tile.quad(a, b1, k, a, b1, d - 0.3, u, e, d - 0.3, u, e, k, C.tile); }
  for (const s of [-1, 1]) dormer(p, r, u + s * 0.92, 1.0, 73.19, 74.62, 'ogee');
}
/** One floor between two piers, with a half round crest between two balls. */
function low(p: Parts, u: number, d: number, r: Slant, one: boolean) {
  const m = p.stone, half = 1.18, top = 68.6, holes = one ? [hole(u, 1.2, 66.05, 68.11)] : [-0.45, 0.45].map((v) => hole(u + v, 0.76, 66.1, 68.11));
  wallOf(m, u - half, u + half, FOOT, top, d, holes, C.stone); for (const h of holes) pane(p, h, d, 0.25, 'sash', C.stone); body(p, u, half, FOOT, 68.96, d, r);
  for (const s of [-1, 1]) column(m, u + s * 1.0, 0.34, FOOT, 68.2, d); m.molding(u - half - 0.2, u + half + 0.2, [d, top - 0.35, d + 0.1, top - 0.3, d + 0.1, top, d + 0.32, top + 0.2, d + 0.34, 68.92, d - 0.2, 68.96], C.worn);
  m.plate([u - 1.0, 68.96, u + 1.0, 68.96, u + 0.72, 69.2, u + 0.55, 69.5, u + 0.28, 69.74, u, 69.8, u - 0.28, 69.74, u - 0.55, 69.5, u - 0.72, 69.2], d - 0.3, d + 0.05, C.stone, true, true); cartouche(m, u, 69.32, 0.28, d + 0.05, C.stone); for (const s of [-1, 1]) { disc(m, u + s * 0.66, 69.14, 0.17, d + 0.05, C.worn, 0.06, 7); m.ball(u + s * 1.12, 69.16, d + 0.05, 0.19, C.stone, 6, 4); }
}
/** The great dormer: two floors like the others, a third under two arches between wings, a gable with a shell on the very top. */
function great(p: Parts, u: number, d: number, r: Slant, [a, b]: [number, number]) {
  const m = p.stone, [b0, b1] = BELT, holes: Hole[] = [-0.74, 0.74].flatMap((v) => [hole(u + v, 1.12, 65.99, 68.16), hole(u + v, 1.08, 69.3, 71.07)]), third = [-0.84, 0.84].map((v) => hole(u + v, 0.95, 73.03, 75.31, true));
  m.wall(a, u - 2.3, FOOT, b1, d - 0.12, C.stone); m.wall(u + 2.3, b, FOOT, b1, d - 0.12, C.stone); wallOf(m, u - 2.3, u + 2.3, FOOT, b0, d, holes, C.stone); for (const h of holes) pane(p, h, d, 0.25, 'sash', C.stone);
  for (const s of [-1, 1]) for (const v of [1.62, 2.1]) column(m, u + s * v, 0.34, FOOT, b0, d); m.box(u - 1.2, u + 1.2, 68.3, 68.75, d, d + 0.14, C.stone); cartouche(m, u, 68.55, 0.3, d + 0.12, C.stone); m.box(u - 0.6, u + 0.6, 68.85, 69.2, d, d + 0.1, C.stone);
  m.molding(a, b, [d - 0.15, b0, d + 0.1, b0 + 0.05, d + 0.1, b0 + 0.45, d + 0.3, b0 + 0.66, d + 0.34, b1 - 0.04, d - 0.4, b1], C.worn, false); m.floor(a, b, r.at(b1) - 0.3, d, b1, C.roof);
  // The third floor and its wings.
  wallOf(m, u - 1.55, u + 1.55, b1, 76.1, d, third, C.stone); for (const h of third) { pane(p, h, d, 0.25, 'sash', C.stone); arch(m, h.u, h.y1 - 0.475, 0.475, 0.2, d, d + 0.1, C.stone, 9); } body(p, u, 2.15, b1, 76.74, d, r); m.box(u - 1.5, u + 1.5, 72.35, 72.75, d, d + 0.1, C.worn);
  for (const s of [-1, 1]) {
    column(m, u + s * 1.85, 0.6, b1, 76.1, d); const e = u + s * 2.62, n = hole(e, 0.44, 72.4, 73.99, true); wallOf(m, e - 0.5, e + 0.5, b1, 74.3, d - 0.05, [n], C.stone); pane(p, n, d - 0.05, 0.2, 'pane', C.stone); const back = r.at(74.3) - 0.3, o = u + s * 3.12; if (s > 0) m.quad(o, b1, d - 0.05, o, b1, back, o, 74.3, back, o, 74.3, d - 0.05, C.stone); else m.quad(o, b1, back, o, b1, d - 0.05, o, 74.3, d - 0.05, o, 74.3, back, C.stone);
    m.box(e - 0.6, e + 0.6, 74.25, 74.5, d - 0.5, d + 0.12, C.worn, 0); const w = [2.15, 74.5, 3.1, 74.5, 3.2, 74.9, 2.95, 75.25, 2.5, 75.4, 2.15, 75.95], q: number[] = []; for (let i = 0; i < 6; i++) { const j = s > 0 ? i : 5 - i; q.push(u + s * w[j * 2], w[j * 2 + 1]); } m.plate(q, d - 0.35, d - 0.02, C.stone, true, true); disc(m, u + s * 2.9, 74.9, 0.24, d - 0.02, C.worn, 0.07, 8);
    finial(m, u + s * 1.85, 76.74, d, 1.1, C.stone, 6);
  }
  m.molding(u - 2.3, u + 2.3, [d, 76.05, d + 0.12, 76.1, d + 0.12, 76.4, d + 0.36, 76.55, d + 0.4, 76.7, d - 0.3, 76.76], C.worn);
  m.plate([u - 1.6, 76.76, u + 1.6, 76.76, u + 1.5, 77.1, u + 1.05, 77.35, u + 0.78, 77.8, u + 0.62, 78.5, u + 0.5, 79.05, u - 0.5, 79.05, u - 0.62, 78.5, u - 0.78, 77.8, u - 1.05, 77.35, u - 1.5, 77.1], d - 0.4, d + 0.05, C.stone, true, true); for (const s of [-1, 1]) disc(m, u + s * 1.3, 77.05, 0.24, d + 0.05, C.worn, 0.07, 8); cartouche(m, u, 77.85, 0.48, d + 0.05, C.stone);
  m.box(u - 0.72, u + 0.72, 79.02, 79.2, d - 0.35, d + 0.18, C.worn, 0); shell(m, u, 79.2, 0.62, d - 0.08); m.ball(u, 80.05, d - 0.08, 0.13, C.stone, 6, 4); m.bar([u, 80.1, d - 0.08, u, 80.4, d - 0.08], 0.05, C.stone, 0.01);
}
/** The one ornate chimney: a stone shaft between twisted columns, on a plain foot, under a heavy cap. */
function chimney(p: Parts, u: number, d0: number, d1: number) {
  const m = p.stone; m.box(u - 0.82, u + 0.82, 75.3, 77.2, d0, d1, C.stone, 0); m.box(u - 0.62, u + 0.62, 77.2, 81.8, d0 + 0.15, d1 - 0.2, C.brick, 0);
  for (const s of [-1, 1]) for (const d of [d0 + 0.2, d1 - 0.22]) { m.lathe(u + s * 0.6, d, [0.2, 77.2, 0.2, 77.5, 0.15, 77.6, 0.15, 81.2, 0.22, 81.6, 0.22, 81.8], 7, C.stone); if (!m.least) { const q: number[] = []; for (let i = 0; i <= 22; i++) { const a = i * 0.9; q.push(u + s * 0.6 + Math.sin(a) * 0.15, 77.7 + i * 0.155, d + Math.cos(a) * 0.15); } m.bar(q, 0.045, C.worn); } }
  m.box(u - 0.86, u + 0.86, 81.8, 82.0, d0 - 0.05, d1 + 0.05, C.worn, 0); m.box(u - 0.78, u + 0.78, 82.0, 82.75, d0, d1, C.stone, 0); m.box(u - 0.98, u + 0.98, 82.75, 83.15, d0 - 0.18, d1 + 0.18, C.worn, 0); m.box(u - 0.72, u + 0.72, 83.15, 84.7, d0 + 0.05, d1 - 0.05, C.stone, 0);
}

export function southRoof(p: Parts) {
  face(p, 0, 0, FACE_SOUTH); const g = p.trim, m = p.stone, S = DORMERS.south, west = PLANE.annexWest, r: Slant = { at: (y) => 29.15 - (y - 67.3) * 0.342 }, before = (x: number) => (x > STEP.annex ? 29.95 : 29.42), ys = ROOF.southSlates, yg = ROOF.southGutter, edge = r.at(ys);
  // The low wall along the eaves, with a boss between every two dormers.
  const all = ([...S.tall.map((x) => [x, 1.74]), ...[...S.low, ...S.single].map((x) => [x, 1.18]), [S.great, 3]] as [number, number][]).sort((a, b) => a[0] - b[0]);
  for (const [q0, q1, d] of [[west, STEP.annex, 29.3], [STEP.annex, STEP.southEast, 29.85]]) for (const [a, b] of between(q0, q1, all)) { m.box(a, b, FOOT, 67.3, 28.7, d, C.stone); m.box(a, b, 67.3, 67.47, 28.7, d + 0.08, C.worn); }
  let last = west; for (const [x, h] of [...all, [STEP.southEast, 0] as [number, number]]) { const c = (last + x - h) / 2; if (x - h - last > 0.8) { const d = before(c) - 0.12; disc(m, c, 66.55, 0.4, d, C.stone, 0.1, 9); disc(m, c, 66.55, 0.22, d + 0.1, C.worn, 0.1, 7); for (const s of [-1, 1]) m.box(c + s * 0.52 - 0.06, c + s * 0.52 + 0.06, FOOT, 67.3, d, d + 0.08, C.stone); } last = x + h; }
  slope(p, west, 25, 67.45, r.at(67.45), west, 25, ys, edge, false);
  // The gutter, the sheet of copper over it, and the rail of the terrace.
  g.molding(west, 24.5, [edge - 0.1, ys - 0.05, edge + 0.14, ys + 0.03, edge + 0.2, ys + 0.3, edge + 0.36, ys + 0.45, edge + 0.4, yg, edge - 0.3, yg + 0.04], C.copper, false); g.quad(west, yg, edge - 0.2, 24, yg, edge - 0.2, 24, ROOF.terrace, 21, west, ROOF.terrace, 21, C.sheet); m.floor(west, 24, 16.9, 21, 80.8, C.roof); g.quad(24, 80.8, 21, west, 80.8, 21, west, ROOF.terrace, 21, 24, ROOF.terrace, 21, C.sheet);
  g.box(-33.6, 24, 81.95, 82.0, 20.95, 21.0, C.metalDark, 0); if (!g.least) for (let u = -33.5; u < 24; u += 0.55) g.bar([u, 81.2, 20.98, u, 81.96, 20.98], 0.018, C.metalDark);
  for (const x of S.hatches) { const a = r.at(78.1) + 0.06, b = r.at(78.9) + 0.06; g.box(x - 0.66, x + 0.66, 77.98, 78.95, b - 0.1, r.at(78) + 0.1, C.dormer, NO.back); p.glass.quad(x - 0.55, 78.08, a + 0.1, x + 0.55, 78.08, a + 0.1, x + 0.55, 78.88, a + 0.1, x - 0.55, 78.88, a + 0.1, C.white, cell(CELL.pane + 1)); void b; }
  for (const x of S.tall) tall(p, x, before(x), r); for (const x of S.low) low(p, x, before(x), r, false); for (const x of S.single) low(p, x, before(x), r, true);
  great(p, S.great, 29.5, r, [S.tall[3] + 1.74, S.tall[2] - 1.74]);
  for (const x of S.low) { dormer(p, r, x, 1.4, 72.93, 74.46, 'hip'); dormer(p, r, x, 1.4, 69.75, 71.34, 'hip'); }
  for (const x of S.top) dormer(p, r, x, 1.05, 73.19, 74.62, 'ogee'); for (const x of S.big) dormer(p, r, x, 1.45, 69.75, 71.34, 'hip'); for (const x of S.small) dormer(p, r, x, 0.8, 70.44, 71.4, 'flat');
  chimney(p, 5.52, 22.75, 24.2);
  // The glass bay at the west end, and the brick wall that closes the roof there.
  const [b0, b1, d] = [west - 0.06, -33.64, 25.4]; g.box(b0, b1, 76.9, ROOF.terrace, 20, d, C.dormer, NO.back); g.box(b0 - 0.05, b1 + 0.05, 81.0, 81.25, 20, d + 0.12, C.copper, NO.back); g.box(b0, b1, 81.25, 82.3, 24.9, d - 0.05, C.sheet, 0); for (const [x, w, y0, y1] of [[-38.25, 1.1, 77.4, 80.7], [-34.5, 1.1, 77.4, 80.7], [-36.35, 2.4, 78.0, 79.7]]) { p.glass.wall(x - w / 2, x + w / 2, y0, y1, d + 0.03, C.white, cell(CELL.pane + (w > 2 ? 2 : 0))); panel(g, x - w / 2 - 0.08, x + w / 2 + 0.08, y0 - 0.08, y1 + 0.08, d, C.copper, 0.08, 0.06); }
  const b = p.brick; face(p, west, 0, WEST); b.tri3(16.9, 67.2, 0, r.at(67.2), 67.2, 0, edge, ys, 0, C.annex); b.quad(16.9, 67.2, 0, edge, ys, 0, 21, ROOF.terrace, 0, 16.9, ROOF.terrace, 0, C.annex); b.quad(9.3, 67.2, 0, 16.9, 67.2, 0, 16.9, ROOF.flat, 0, 9.3, ROOF.flat, 0, C.annex);
}
