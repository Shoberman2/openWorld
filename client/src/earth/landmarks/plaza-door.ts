// The Plaza's two great doors: the Fifth Avenue portico with its glass and gilt marquee and the flags on slanted poles, and
// the porch on the park side; and the long marquee before the shops on 58th Street. The rest of the ground floor: plaza-base.ts.
import { AXIS, LIFT, PLANE, PORCH, PORTICO } from './plaza-facts.ts';
import { candelabrum, flowers, paving, steps } from './plaza-base.ts';
import { C, CELL, cell } from './plaza-look.ts';
import { NO, shade, type Mesher } from './plaza-mesher.ts';
import { EAST, NORTH as FACE_NORTH, SOUTH as FACE_SOUTH, arch, balusters, balustersIn, cartouche, console_, courses, dentils, disc, face, level, pane, panel, swag, type Hole, type Parts } from './plaza-parts.ts';

const F = PLANE.foot, A = -AXIS;
const hole = (u: number, w: number, y0: number, y1: number): Hole => ({ u, w, y0, y1 });
/** A brass rail beside a flight of steps, from the platform at y down to `foot`. */
function rail(p: Parts, u: number, d0: number, d1: number, y: number, foot: number) { const g = p.gold; g.bar([u, y + 0.95, d0, u, y + 0.95, d0 + 0.35, u, foot + 0.98, d1, u, foot + 0.9, d1 + 0.12], 0.032, C.brass); g.bar([u, foot, d1, u, foot + 0.98, d1], 0.028, C.brass); g.bar([u, y, d0 + 0.3, u, y + 0.95, d0 + 0.3], 0.028, C.brass); }

/** Fifth Avenue: six columns on a terrace, an entablature with a shield over each, a balustrade, and the marquee. Heights from the sidewalk. */
function portico(p: Parts) {
  face(p, 0, 0, EAST);
  const m = p.stone, P = PORTICO, u0 = A - P.half, u1 = A + P.half, at = Array.from({ length: P.columns }, (_, i) => A + (i - 2.5) * P.bay), wallD = PLANE.eastMid + F, back = PLANE.east + F, L = P.floor;
  // The terrace, open in the middle three bays where the steps are.
  const s0 = at[1] + 0.55, s1 = at[4] - 0.55;
  for (const [a, b] of [[u0, s0], [s1, u1]]) { m.box(a, b, -3, L - 0.17, wallD - 1, P.front, C.granite, NO.bottom | NO.back); m.box(a - 0.06, b + 0.06, L - 0.17, L, wallD - 1, P.front + 0.08, C.marble, NO.back); m.box(a - 0.04, b + 0.04, -3, 0.24, wallD, P.front + 0.05, C.granite, NO.back | NO.bottom); }
  m.box(s0, s1, -3, 0.02, wallD - 1, P.front, C.granite, NO.bottom | NO.back); m.box(s0, s1, 0, L, wallD - 1, wallD + 1.15, C.stone, NO.bottom | NO.back);
  for (const i of [2, 3]) m.box(at[i] - 0.53, at[i] + 0.53, 0, L, wallD + 1.15, P.front, C.granite, NO.back | NO.bottom);
  for (let i = 1; i < 4; i++) { const a = at[i] + 0.53, b = at[i + 1] - 0.53, n = 7, h = L / n, foot = P.front - 0.05;
    // (In the light copy one slope with its carpet, as in `steps`.)
    if (m.least) { m.quad(a, 0, foot, b, 0, foot, b, L, foot - 1.8, a, L, foot - 1.8, C.stone); p.trim.quad(a + 0.35, 0.03, foot + 0.02, b - 0.35, 0.03, foot + 0.02, b - 0.35, L + 0.03, foot - 1.8, a + 0.35, L + 0.03, foot - 1.8, C.red); continue; }
    for (let k = 0; k < n; k++) { const z = foot - k * 0.3; m.box(a, b, k * h, (k + 1) * h, wallD + 1.1, z, C.stone, NO.back | NO.bottom | NO.left | NO.right); p.trim.wall(a + 0.35, b - 0.35, k * h, (k + 1) * h, z + 0.012, C.red); p.trim.floor(a + 0.35, b - 0.35, z - 0.3, z + 0.012, (k + 1) * h + 0.012, C.red); } }
  // Columns with their capitals, and pilasters on the wall behind.
  for (const u of at) {
    m.box(u - 0.53, u + 0.53, L, L + 0.15, P.axis - 0.53, P.axis + 0.53, C.marble, NO.bottom);
    m.lathe(u, P.axis, [0.52, L + 0.15, 0.53, L + 0.24, 0.45, L + 0.31, 0.47, L + 0.38, 0.395, L + 0.44, 0.395, 3.1, 0.325, 7.08, 0.38, 7.11, 0.38, 7.17, 0.335, 7.2, 0.35, 7.3, 0.5, 7.42], 16, C.marble);
    for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2; m.ball(u + Math.sin(a) * 0.4, 7.33, P.axis + Math.cos(a) * 0.4, 0.075, C.stone, 4, 2); }
    m.box(u - 0.53, u + 0.53, 7.42, P.cap, P.axis - 0.53, P.axis + 0.53, C.marble, 0);
    courses(m, u - 0.62, u + 0.62, L, 7.05, wallD + 0.32, [], C.marble); m.box(u - 0.62, u + 0.62, L, 7.05, wallD, wallD + 0.27, C.marble); m.box(u - 0.7, u + 0.7, 7.05, P.cap, wallD, wallD + 0.42, C.stone); m.box(u - 0.7, u + 0.7, L, L + 0.6, wallD, wallD + 0.4, C.marble, NO.back | NO.bottom);
  }
  // In the wall behind, three doors of black iron and gilt, and a tall window at either end: a round light over a balcony of bronze, small panes below.
  const doors = at.slice(0, -1).map((u, i) => hole(u + P.bay / 2, i % 4 ? 2.4 : 2.5, i % 4 ? L : 2.35, 7.02)), end0 = -9.92, end1 = 10.42;
  courses(m, end0, end1, L, P.cap, wallD, doors, C.marble); for (const h of [doors[1], doors[2], doors[3]]) pane(p, h, wallD, 0.35, CELL.door, C.marble);
  for (const h of [doors[0], doors[4]]) {
    const k = wallD - 0.3, g = p.trim, o = p.gold, l = h.u - 1.25, r = h.u + 1.25; pane(p, h, wallD, 0.35, CELL.pane, C.marble); m.box(l - 0.14, r + 0.14, 2.2, 2.35, wallD, wallD + 0.12, C.stone);
    for (const [a, w] of [[1.17, 0.06], [0.8, 0.05], [0.36, 0.05]]) arch(o, h.u, 5.66, a, w, k, k + 0.05, C.brass, 14); for (let i = 1; i < 6; i++) { const a = Math.PI * i / 6; o.bar([h.u + Math.cos(a) * 0.4, 5.66 + Math.sin(a) * 0.4, k + 0.03, h.u + Math.cos(a) * 1.17, 5.66 + Math.sin(a) * 1.17, k + 0.03], 0.022, C.brass); } for (const s of [-1, 1]) disc(o, h.u + s * 1.05, 6.72, 0.17, k, C.brass, 0.05, 8);
    g.box(l, r, 5.56, 5.68, k - 0.03, k + 0.08, C.iron); g.box(l, r, 4.28, 4.46, k - 0.03, k + 0.16, C.iron); g.box(l, r, 3.5, 3.62, k - 0.03, k + 0.1, C.iron); g.wall(l, r, 3.62, 4.28, k, C.bronze); panel(o, l + 0.08, r - 0.08, 3.68, 4.22, k, C.brass, 0.04, 0.03); g.box(h.u - 0.52, h.u + 0.52, 4.46, 5.5, k - 0.03, k + 0.1, C.bronze); panel(o, h.u - 0.42, h.u + 0.42, 5.02, 5.38, k + 0.1, C.brass, 0.05, 0.03); for (const s of [-1, 1]) g.lathe(h.u + s * 0.72, k, [0.08, 4.46, 0.08, 4.56, 0.055, 4.62, 0.055, 5.36, 0.09, 5.44, 0.09, 5.56], 6, C.bronze, -1.6, 1.6);
    for (let i = 1; i < 5; i++) o.box(l + i * 0.5 - 0.02, l + i * 0.5 + 0.02, 2.35, 3.5, k - 0.03, k + 0.02, C.brass); o.box(l, r, 2.9, 2.94, k - 0.03, k + 0.02, C.brass);
  }
  // The ends of the recess, and the pavilions' first bays beside the portico.
  m.quad(end0, L, back, end0, L, wallD, end0, P.top, wallD, end0, P.top, back, C.marble); m.quad(end1, L, wallD, end1, L, back, end1, P.top, back, end1, P.top, wallD, C.marble);
  // Ceiling, beam, cornice.
  m.quad(u0, P.cap, wallD - 0.5, u1, P.cap, wallD - 0.5, u1, P.cap, P.front, u0, P.cap, P.front, C.stone); for (let i = 0; i < 5; i++) panelDown(m, at[i] + 0.7, at[i + 1] - 0.7, P.cap, wallD + 0.6, P.axis - 0.5);
  const e = P.front - 0.02, q0 = u0 + 0.12, q1 = u1 - 0.12; m.box(q0, q1, P.cap, 7.98, wallD - 0.5, e, C.marble, NO.back); m.box(q0 - 0.05, q1 + 0.05, 7.98, 8.08, wallD - 0.5, e + 0.06, C.stone, NO.back); m.box(q0, q1, 8.08, 8.7, wallD - 0.5, e - 0.02, C.marble, NO.back);
  const cornice = (a: number, b: number, d: number) => m.molding(a, b, [d, 8.7, d + 0.1, 8.74, d + 0.12, 8.9, d + 0.42, 9.0, d + 0.5, 9.18, d + 0.5, 9.28, d - 1.6, P.top], C.worn, false);
  cornice(q0 - 0.5, q1 + 0.5, e); dentils(m, q0, q1, 8.77, 8.91, e + 0.1, 0.12, C.stone, 0.3); for (const [u, s] of [[q0, -1], [q1, 1]]) { m.box(s < 0 ? u - 0.5 : u, s < 0 ? u : u + 0.5, 9.0, 9.28, back - 0.3, e, C.worn, NO.back); m.box(s < 0 ? u - 0.14 : u, s < 0 ? u : u + 0.14, 8.72, 9.0, back - 0.3, e, C.worn, NO.back); }
  m.floor(q0 - 0.5, q1 + 0.5, wallD - 0.6, e + 0.5, P.top, C.stone);
  for (const u of at) { panel(m, u - 0.36, u + 0.36, 8.1, 8.69, e - 0.02, C.stone, 0.05, 0.03); cartouche(m, u, 8.4, 0.25, e - 0.02, C.stone); }
  for (const [u, t] of [[q0, FACE_SOUTH], [q1, FACE_NORTH]] as const) { face(p, P.axis, -u, t); cartouche(m, 0, 8.4, 0.25, 0.0, C.stone); face(p, 0, 0, EAST); }
  // The balustrade: a pedestal over every column.
  const r0 = P.front - 0.36, r1 = P.front + 0.02, foot = P.top + 0.2, cap = P.rail - 0.15; m.box(q0, q1, P.top - 0.02, foot, r0, r1, C.stone, NO.bottom); m.box(q0, q1, cap, P.rail, r0 - 0.02, r1 + 0.03, C.stone, 0);
  for (const u of at) { const w = 0.42; m.box(u - w, u + w, P.top - 0.02, P.rail + 0.06, r0 - 0.05, r1 + 0.05, C.stone, NO.bottom); panel(m, u - 0.32, u + 0.32, foot, cap, r1 + 0.05, C.worn, 0.05, 0.03); const c = (foot + cap) / 2; m.plate([u, c - 0.19, u + 0.24, c, u, c + 0.19, u - 0.24, c], r1 + 0.05, r1 + 0.09, C.worn); }
  for (let i = 0; i < 5; i++) balusters(m, at[i] + 0.44, at[i + 1] - 0.44, foot, cap - foot, (r0 + r1) / 2, C.stone, 0.24, 1.3);
  for (const u of [q0 + 0.17, q1 - 0.17]) { m.box(u - 0.17, u + 0.17, P.top - 0.02, foot, back, r0, C.stone, NO.back); m.box(u - 0.19, u + 0.19, cap, P.rail, back, r0, C.stone, NO.back); balustersIn(m, back + 0.1, r0 - 0.1, foot, cap - foot, u, C.stone, 0.27); }
  // Lamps on the terrace, flower boxes between the end columns.
  for (const i of [1, 2, 3, 4]) candelabrum(p, at[i], wallD + 0.95, L, 1.1);
  for (const i of [0, 4]) flowers(p, at[i] + 0.7, at[i + 1] - 0.7, L, P.axis - 0.15, P.axis + 0.55, C.worn, 1.9);
  marquee(p, at); slantedFlags(p, at);
  paving(p, A - 6.6, A + 6.6, P.front + 0.02, 48.9, 0.03);
}
function panelDown(m: Mesher, u0: number, u1: number, y: number, d0: number, d1: number) { m.box(u0, u1, y - 0.1, y, d0, d0 + 0.14, C.marble, NO.top); m.box(u0, u1, y - 0.1, y, d1 - 0.14, d1, C.marble, NO.top); m.box(u0, u0 + 0.14, y - 0.1, y, d0 + 0.14, d1 - 0.14, C.marble, NO.top); m.box(u1 - 0.14, u1, y - 0.1, y, d0 + 0.14, d1 - 0.14, C.marble, NO.top); }

/** The crest over the middle door: two gilt lions holding a black oval shield with the hotel's two letters back to back. */
function crest(p: Parts, u: number, y: number, d: number) {
  const o = p.gold, g = p.trim, oval = (m: Mesher, k: number, d0: number, d1: number, t: typeof C.gilt) => { const q: number[] = []; for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2; q.push(u + Math.cos(a) * 0.42 * k, y + Math.sin(a) * 0.62 * k); } m.plate(q, d0, d1, t); };
  oval(o, 1.12, d, d + 0.05, C.gilt); oval(g, 1, d + 0.05, d + 0.08, C.iron); oval(o, 0.86, d + 0.08, d + 0.1, C.gilt); oval(g, 0.8, d + 0.1, d + 0.12, C.iron);
  for (const s of [-1, 1]) {
    o.bar([u + s * 0.05, y - 0.3, d + 0.14, u + s * 0.05, y + 0.32, d + 0.14, u + s * 0.2, y + 0.3, d + 0.14, u + s * 0.24, y + 0.16, d + 0.14, u + s * 0.18, y + 0.04, d + 0.14, u + s * 0.05, y + 0.02, d + 0.14], 0.03, C.gilt);
    // A lion on its hind legs, its paws on the shield.
    const f = (q: number[]) => q.map((v, i) => (i % 2 ? y + v : u + s * v)), put = (q: number[]) => { const l = f(q); if (s < 0) { const t: number[] = []; for (let i = l.length - 2; i >= 0; i -= 2) t.push(l[i], l[i + 1]); o.plate(t, d + 0.02, d + 0.1, C.gilt); } else o.plate(l, d + 0.02, d + 0.1, C.gilt); };
    put([0.62, -0.42, 0.86, -0.46, 0.98, -0.1, 0.86, 0.3, 0.62, 0.34, 0.6, 0.02]); put([0.5, 0.36, 0.62, 0.26, 0.86, 0.3, 0.9, 0.52, 0.74, 0.7, 0.54, 0.6]); for (const [a, b] of [[[0.7, 0.22], [0.46, 0.18]], [[0.68, -0.02], [0.46, -0.08]], [[0.72, -0.38], [0.6, -0.74]], [[0.86, -0.42], [0.94, -0.74]]]) o.bar([u + s * a[0], y + a[1], d + 0.07, u + s * b[0], y + b[1], d + 0.07], 0.06, C.gilt);
    o.bar([u + s * 0.94, y - 0.36, d + 0.06, u + s * 1.16, y - 0.2, d + 0.06, u + s * 1.1, y + 0.12, d + 0.06, u + s * 1.24, y + 0.34, d + 0.06], 0.035, C.gilt); o.bar([u + s * 0.1, y - 0.7, d + 0.05, u + s * 0.6, y - 0.78, d + 0.05, u + s * 1.0, y - 0.72, d + 0.05], 0.04, C.gilt);
  }
  o.plate([u - 0.3, y + 0.68, u + 0.3, y + 0.68, u + 0.36, y + 0.86, u + 0.14, y + 0.8, u, y + 0.92, u - 0.14, y + 0.8, u - 0.36, y + 0.86], d + 0.02, d + 0.1, C.gilt);
}
/** The marquee: a low glass roof hung on rods, edged with a row of round lights under gilt palmettes. */
function marquee(p: Parts, at: number[]) {
  const g = p.trim, o = p.gold, P = PORTICO, M = P.marquee, u0 = A - M.half, u1 = A + M.half, d0 = P.front - 0.75, d1 = M.front, y = M.y, hi = M.back, top = y + 0.5;
  // Leaded screens between the four middle columns, over an iron frame; the middle one is open and carries the crest.
  for (let i = 1; i < 4; i++) { const a = at[i] + 0.44, b = at[i + 1] - 0.44; if (i === 2) crest(p, (a + b) / 2, 6.46, P.axis - 0.04); else p.glass.wall(a, b, hi + 0.12, 7.44, P.axis, C.white, cell(CELL.lattice)); g.box(a, b, hi - 0.04, hi + 0.14, P.axis - 0.1, P.axis + 0.1, C.iron, 0); g.box(a, b, 7.4, P.cap, P.axis - 0.08, P.axis + 0.08, C.iron, 0); for (let k = 0; k < 9; k++) disc(o, a + (k + 0.5) * (b - a) / 9, hi + 0.24, 0.1, P.axis + 0.06, C.gilt, 0.05, 6); for (let k = 0; k < 9; k++) disc(o, a + (k + 0.5) * (b - a) / 9, 7.36, 0.06, P.axis + 0.06, C.gilt, 0.04, 5); p.glass.wall(a, b, 4.2, hi - 0.04, P.axis - 0.02, C.white, cell(CELL.grille)); }
  for (const i of [1, 2, 3, 4]) { for (const h of [4.0, 5.14]) { g.lathe(at[i], P.axis, [0.41, h, 0.45, h + 0.03, 0.45, h + 0.2, 0.41, h + 0.23], 14, C.iron); for (let k = -2; k <= 2; k++) { const a = k * 0.42; o.ball(at[i] + Math.sin(a) * 0.45, h + 0.11, P.axis + Math.cos(a) * 0.45, 0.06, C.gilt, 5, 3); } } }
  // The sloping roof in ribs of glass and copper, its dark underside with small lights.
  g.quad(u0, top, d1, u1, top, d1, u1, hi, d0 + 0.6, u0, hi, d0 + 0.6, g.least ? shade(C.leadGlass, 0.6) : C.leadGlass); for (let i = 0; i <= 28; i++) { const u = u0 + (u1 - u0) * i / 28; g.bar([u, top + 0.02, d1, u, hi + 0.03, d0 + 0.6], 0.03, C.copper); }
  g.quad(u0, y + 0.06, d0, u1, y + 0.06, d0, u1, y + 0.06, d1, u0, y + 0.06, d1, C.iron); for (const s of [-1, 1]) { const u = A + s * M.half; if (s < 0) g.quad(u, y, d0 + 0.6, u, y, d1, u, top, d1, u, hi, d0 + 0.6, C.iron); else g.quad(u, y, d1, u, y, d0 + 0.6, u, hi, d0 + 0.6, u, top, d1, C.iron); }
  for (let i = 0; i < 7; i++) for (let k = 0; k < 3; k++) p.globe.ball(A - 6 + i * 2, y + 0.03, d0 + 1.2 + k * 1.4, 0.08, C.white, 4, 2);
  const row = (n: number, l: number, put: (s: number) => void) => { for (let i = 0; i < n; i++) put((i + 0.5) * l / n); };
  g.box(u0 - 0.06, u1 + 0.06, y, top, d1 - 0.05, d1 + 0.05, C.iron, 0);
  const light = (u: number, d: number) => { const o: number[] = []; for (let i = 0; i < 10; i++) o.push(u + Math.cos(i * 0.628) * 0.19, y + 0.25 + Math.sin(i * 0.628) * 0.19); p.globe.plate(o, d, d + 0.03, C.skylight, false); };
  const leaf = (u: number, d: number) => { o.plate([u - 0.05, y + 0.32, u + 0.05, y + 0.32, u + 0.13, y + 0.45, u + 0.11, y + 0.58, u, y + 0.67, u - 0.11, y + 0.58, u - 0.13, y + 0.45], d + 0.02, d + 0.1, C.gilt, false); o.plate([u, y - 0.08, u + 0.09, y + 0.05, u + 0.03, y + 0.18, u - 0.03, y + 0.18, u - 0.09, y + 0.05], d + 0.02, d + 0.09, C.gilt, false); };
  const step = (u1 - u0) / M.lights; row(M.lights, u1 - u0, (s) => light(u0 + s, d1 + 0.05)); for (let i = 0; i <= M.lights; i++) leaf(u0 + i * step, d1 + 0.03);
  for (const s of [-1, 1]) {
    face(p, 0, -(A + s * M.half), s < 0 ? FACE_SOUTH : FACE_NORTH); const l = d1 - d0 - 0.6, sg = s < 0 ? 1 : -1; g.box(Math.min(sg * (d0 + 0.6), sg * d1), Math.max(sg * (d0 + 0.6), sg * d1), y, top, -0.05, 0.05, C.iron, 0);
    row(M.side, l, (q) => light(sg * (d1 - q), 0.05)); for (let i = 1; i <= M.side; i++) leaf(sg * (d1 - i * l / M.side), 0.03); face(p, 0, 0, EAST);
  }
  // Rods from the columns, with a gilt knot half way.
  for (const i of [1, 2, 3, 4]) { const u = at[i], a = P.axis + 0.38; g.bar([u, 6.75, a, u, top + 0.1, d1 - 0.15], 0.035, C.iron); g.ball(u, 6.73, a, 0.14, C.iron, 6, 4); o.ball(u, (6.73 + top + 0.1) / 2, (a + d1 - 0.15) / 2, 0.14, C.gilt, 6, 4, 1.4); }
  // Two iron legs with gilt leaves, from the sidewalk up.
  for (const u of [at[1], at[4]]) { g.bar([u, 0, P.front + 0.2, u, 2.6, P.front + 0.2, u, 3.3, P.front + 0.34, u, y + 0.02, P.front + 0.85], 0.085, C.iron); g.lathe(u, P.front + 0.2, [0.2, 0, 0.2, 0.3, 0.13, 0.4, 0.17, 0.62, 0.1, 0.8, 0.13, 1.5, 0.09, 1.66], 7, C.iron); for (const h of [1.6, 2.4, 3.1]) o.ball(u, h, P.front + 0.2, 0.09, C.gilt, 5, 4, 2); }
}
function slantedFlags(p: Parts, at: number[]) {
  // Five poles, one over the middle of each bay, held by the balustrade.
  for (let i = 0; i < 5; i++) {
    const u = (at[i] + at[i + 1]) / 2, d0 = PORTICO.front, y0 = 10.25, d1 = 52.3, y1 = 12.6, l = Math.hypot(d1 - d0, y1 - y0), ex = (d1 - d0) / l, ey = (y1 - y0) / l;
    p.stone.bar([u, y0, d0, u, y1, d1], 0.075, C.pole, 0.045); p.gold.ball(u, y1 + 0.06, d1 + 0.06, 0.13, C.gilt, 6, 4);
    // The cloth hangs from the pole's upper part, in folds.
    const m = p.flag, n = m.least ? 2 : 7, k = m.least ? 3 : 8, f = m.verts, hoist = 3.05, fly = 4.9;
    for (let a = 0; a <= n; a++) for (let b = 0; b <= k; b++) { const s = a / n, t = b / k, q = l - 0.25 - s * hoist, fold = Math.sin(s * 9 + t * 2.4 + i) * 0.2 * t, pull = 0.62 * t * (1 - s * 0.4), d = d0 + ex * q - pull * 1.1, y = y0 + ey * q - t * fly * (0.92 - s * 0.12); m.vert(u + fold + 0.05, y, d, Math.cos(s * 9 + i) > 0 ? 0.95 : 0.8, 0.1, Math.cos(s * 9 + t * 2.4 + i) * 0.5, C.white, t, 1 - s); }
    for (let a = 0; a < n; a++) for (let b = 0; b < k; b++) { const v = f + a * (k + 1) + b; m.tri(v, v + 1, v + k + 2); m.tri(v, v + k + 2, v + k + 1); }
  }
}

/** Central Park South: a porch of three openings between six pillars, an iron and glass roof on great brackets, four lamps. */
function porch(p: Parts) {
  face(p, 0, 0, FACE_NORTH);
  const m = p.stone, g = p.trim, o = p.gold, Q = PORCH, M = Q.marquee, wallD = -PLANE.northMid + F, front = -Q.front, u0 = -Q.x1, u1 = -Q.x0, mid = -Q.c, pl = Q.pillars.map((x) => -x), half = 0.47, foot = -0.5;
  // Three openings: a lobby with a door on either side, and a shop window of etched glass in the middle.
  const open = [0, 2, 4].map((i) => hole((pl[i] + pl[i + 1]) / 2, pl[i + 1] - pl[i] - 2 * half, foot, Q.open)), back = wallD - 2.5, L = Q.floor;
  courses(m, u0, u1, foot, 7.3, front - 0.3, open, C.marble);
  for (const h of open) {
    const a = h.u - h.w / 2, b = h.u + h.w / 2, k = h === open[1] ? wallD - 0.1 : back, z = front - 0.3;
    m.quad(a, foot, z, a, foot, k, a, Q.open, k, a, Q.open, z, C.marble); m.quad(b, foot, k, b, foot, z, b, Q.open, z, b, Q.open, k, C.marble); m.quad(a, Q.open, k, b, Q.open, k, b, Q.open, z, a, Q.open, z, C.stone);
    // Iron tracery hangs in the top of every opening, over the roof: rings between upright bars.
    g.box(a, b, 6.86, Q.open, front - 0.8, front - 0.7, C.iron, NO.back); g.box(a, b, 6.16, 6.26, front - 0.8, front - 0.7, C.iron, NO.back); g.wall(a, b, 6.26, 6.86, front - 0.78, C.metalDark);
    for (let i = 0; i < 6; i++) { const c = a + (i + 0.5) * h.w / 6; disc(g, c, 6.56, 0.21, front - 0.77, C.iron, 0.05, 9); g.box(c - h.w / 12 - 0.035, c - h.w / 12 + 0.035, 6.26, 6.86, front - 0.77, front - 0.7, C.iron, NO.back); disc(g, c, 6.56, 0.1, front - 0.72, C.metalDark, 0.02, 7); }
    if (k === back) {
      m.floor(a, b, back, front, L, C.stone); p.trim.floor(h.u - 1.62, h.u + 1.62, back, front, L + 0.012, C.red);
      // Its door: bronze leaves and a light over them, in a broad stone frame with rosettes.
      courses(m, a, b, L, Q.open, back, [hole(h.u, 2.68, L, 4.4)], C.marble); for (const s of [-1, 1]) { m.box(h.u + (s < 0 ? -1.34 : 0.98), h.u + (s < 0 ? -0.98 : 1.34), L, 4.4, back - 0.05, back + 0.06, C.stone); for (let i = 0; i < 5; i++) disc(m, h.u + s * 1.16, 1.5 + i * 0.62, 0.09, back + 0.06, C.worn, 0.03, 6); }
      m.box(h.u - 0.98, h.u + 0.98, 4.06, 4.4, back - 0.05, back + 0.06, C.stone); m.molding(h.u - 1.42, h.u + 1.42, [back, 4.38, back + 0.1, 4.42, back + 0.2, 4.54, back + 0.2, 4.6, back, 4.64], C.stone, true); m.box(h.u - 1.06, h.u + 1.06, 3.1, 3.38, back - 0.05, back + 0.12, C.stone);
      p.glass.wall(h.u - 0.95, h.u + 0.95, 3.38, 4.06, back, C.white, cell(CELL.pane)); p.glass.wall(h.u - 0.82, h.u + 0.82, L, 3.06, back, C.white, cell(CELL.bronzeDoor)); for (const s of [-1, 1]) p.gold.lathe(h.u + s * 0.9, back + 0.04, [0.09, L, 0.09, L + 0.14, 0.06, L + 0.2, 0.055, 2.92, 0.09, 3.0, 0.09, 3.1], 7, C.brass, -1.6, 1.6);
      cartouche(m, h.u, 5.02, 0.3, back, C.stone); swag(m, h.u - 1.1, h.u - 0.35, 5.1, 0.16, back, C.stone, 0.06); swag(m, h.u + 0.35, h.u + 1.1, 5.1, 0.16, back, C.stone, 0.06);
      steps(p, a, b, L, front - 0.35, front + 1.35, 7, [h.u - 1.62, h.u + 1.62], foot); for (const e of [a + 0.14, b - 0.14]) rail(p, e, front - 0.45, front + 1.25, L, foot);
    } else {
      m.wall(a, b, foot, Q.open, k, C.stone); for (const y of [4.25, 4.7]) m.box(a, b, y, y + 0.1, k, k + 0.08, C.marble);
      // Gilt frames around three panes; the hotel's mark is etched in the middle one, in an oval between two bows.
      g.wall(mid - 1.9, mid + 1.9, 1.29, 3.87, k + 0.05, C.cream); panel(o, mid - 1.9, mid + 1.9, 1.29, 3.87, k + 0.05, C.brass, 0.06, 0.06); for (const [c, w] of [[-1.24, 0.55], [0, 0.67], [1.24, 0.55]]) { panel(o, mid + c - w, mid + c + w, 1.38, 3.78, k + 0.05, C.brass, 0.04, 0.05); if (c) { panel(o, mid + c - w + 0.14, mid + c + w - 0.14, 1.56, 3.6, k + 0.05, C.gilt, 0.02, 0.02); continue; }
        g.wall(mid - 0.63, mid + 0.63, 1.42, 3.74, k + 0.06, C.skylight); const ring = (rx: number, ry: number, q: number) => { const l: number[] = []; for (let i = 0; i <= 20; i++) { const t = i / 20 * Math.PI * 2; l.push(mid + Math.cos(t) * rx, 2.58 + Math.sin(t) * ry, k + 0.08); } g.bar(l, q, C.cream); }; ring(0.38, 0.52, 0.02); ring(0.3, 0.43, 0.012); for (const s of [-1, 1]) { g.bar([mid + s * 0.55, 2.58 + 0.45, k + 0.08, mid + s * 0.42, 2.58 + 0.72, k + 0.08, mid, 2.58 + 0.84, k + 0.08], 0.018, C.cream); g.bar([mid + s * 0.55, 2.58 - 0.45, k + 0.08, mid + s * 0.42, 2.58 - 0.72, k + 0.08, mid, 2.58 - 0.84, k + 0.08], 0.018, C.cream); g.bar([mid + s * 0.03, 2.38, k + 0.08, mid + s * 0.03, 2.78, k + 0.08, mid + s * 0.14, 2.76, k + 0.08, mid + s * 0.15, 2.62, k + 0.08, mid + s * 0.03, 2.58, k + 0.08], 0.018, C.cream); } }
      steps(p, a, b, L - 0.18, k, front + 1.35, 6, undefined, foot);
    }
  }
  // The pillars: a paneled plinth, a shaft laid in courses, a molded capital under the beam.
  for (const u of pl) {
    courses(m, u - half, u + half, 1.48, 6.2, front, [], C.marble); const [a, b] = [front - 0.3, front]; m.quad(u - half, 1.48, a, u - half, 1.48, b, u - half, 6.2, b, u - half, 6.2, a, C.stone); m.quad(u + half, 1.48, b, u + half, 1.48, a, u + half, 6.2, a, u + half, 6.2, b, C.stone);
    m.box(u - 0.62, u + 0.62, foot - 0.5, 0.53, front - 0.3, front + 0.62, C.marble, NO.back | NO.bottom); m.box(u - 0.55, u + 0.55, 0.53, 0.83, front - 0.3, front + 0.54, C.stone); m.box(u - 0.5, u + 0.5, 0.83, 1.35, front - 0.3, front + 0.48, C.marble); m.box(u - 0.54, u + 0.54, 1.35, 1.48, front - 0.3, front + 0.54, C.stone); disc(m, u, 1.09, 0.17, front + 0.48, C.worn, 0.04, 9); for (const s of [-1, 1]) swag(m, u + (s < 0 ? -0.44 : 0.16), u + (s < 0 ? -0.16 : 0.44), 1.22, 0.1, front + 0.46, C.worn, 0.03);
    m.box(u - half - 0.04, u + half + 0.04, 6.2, 6.32, front - 0.3, front + 0.06, C.stone); m.box(u - half - 0.02, u + half + 0.02, 6.32, 6.82, front - 0.3, front + 0.04, C.marble); for (const s of [-1, 1]) console_(m, u + s * 0.4, 0.2, 6.34, 6.84, 0.22, front, C.stone); m.box(u - half - 0.14, u + half + 0.14, 6.82, Q.open, front - 0.3, front + 0.26, C.stone, 0);
  }
  // Beam, frieze with a wreath over every pillar, cornice.
  m.box(u0, u1, Q.open, 7.38, front - 0.6, front + 0.02, C.marble); m.box(u0, u1, 7.38, 7.52, front - 0.6, front + 0.1, C.stone); m.box(u0, u1, 7.52, 8.2, front - 0.6, front, C.marble);
  for (const u of pl) { const l: number[] = []; for (let i = 0; i <= 12; i++) { const a = i / 12 * Math.PI * 2; l.push(u + Math.cos(a) * 0.21, 7.84 + Math.sin(a) * 0.23, front + 0.04); } m.bar(l, 0.055, C.stone); m.plate([u - 0.08, 7.72, u + 0.08, 7.72, u + 0.1, 7.92, u, 7.98, u - 0.1, 7.92], front, front + 0.06, C.stone); }
  m.molding(u0 - 0.4, u1 + 0.4, [front - 1, 8.18, front + 0.1, 8.2, front + 0.14, 8.42, front + 0.5, 8.56, front + 0.62, 8.76, front + 0.62, 8.9, wallD - 0.3, 9.14], C.worn, true); dentils(m, u0, u1, 8.26, 8.42, front + 0.1, 0.12, C.stone, 0.3);
  // Its two ends.
  for (const [u, s] of [[u0, -1], [u1, 1]]) { if (s < 0) m.quad(u, foot, wallD - 0.1, u, foot, front - 0.3, u, 8.2, front - 0.3, u, 8.2, wallD - 0.1, C.marble); else m.quad(u, foot, front - 0.3, u, foot, wallD - 0.1, u, 8.2, wallD - 0.1, u, 8.2, front - 0.3, C.marble); }
  // The four gilt lamps stand on blocks between the flights of steps.
  for (const u of [pl[0] + 0.02, (pl[1] + pl[2]) / 2, (pl[3] + pl[4]) / 2, pl[5] - 0.02]) { m.box(u - 0.72, u + 0.72, foot - 0.6, 0.28, front, front + 0.75, C.granite, NO.bottom | NO.back); m.box(u - 0.5, u + 0.5, foot - 0.6, 0.36, front, front + 1.42, C.granite, NO.bottom | NO.back); m.box(u - 0.54, u + 0.54, 0.36, 0.44, front, front + 1.46, C.marble, NO.back); candelabrum(p, u, front + 0.98, 0.44, 0.84, C.brass); }
  // The roof slopes from the pillars down to its rim, and its two ends slope as well.
  const d1 = -M.front, y = M.edge, a0 = mid - M.half, a1 = mid + M.half, up = M.back, rim = y + 0.33, i0 = a0 + 1.0, i1 = a1 - 1.0;
  g.quad(a0, rim, d1, a1, rim, d1, i1, up, front, i0, up, front, C.metalDark); g.tri3(a1, rim, d1, a1, rim, front, i1, up, front, C.metalDark); g.tri3(a0, rim, front, a0, rim, d1, i0, up, front, C.metalDark); g.quad(a0, y, front, a1, y, front, a1, y, d1, a0, y, d1, C.iron);
  for (let i = 0; i <= 12; i++) { const f = i / 12; g.bar([a0 + (a1 - a0) * f, rim + 0.02, d1, i0 + (i1 - i0) * f, up + 0.02, front], 0.04, C.iron); }
  g.box(a0 - 0.06, a1 + 0.06, y - 0.06, rim, d1 - 0.06, d1 + 0.04, C.iron, 0); for (const s of [a0, a1]) g.box(s - 0.05, s + 0.05, y - 0.06, rim, front, d1, C.iron, 0);
  // Its rim: a row of small gilt scallops, six masks, and the three openwork crests.
  for (let i = 0; i < 52; i++) { const u = a0 + (i + 0.5) * (a1 - a0) / 52; o.ball(u, rim - 0.08, d1 + 0.07, 0.05, C.gilt, 4, 2); o.plate([u - 0.13, y + 0.13, u, y + 0.02, u + 0.13, y + 0.13, u, y + 0.08], d1 + 0.04, d1 + 0.07, C.gilt); }
  for (const u of [a0 + 0.4, mid - 3.85, mid - 2.35, mid + 2.35, mid + 3.85, a1 - 0.4]) o.lathe(u, d1 + 0.05, [0, y - 0.1, 0.1, y - 0.02, 0.15, y + 0.12, 0.13, y + 0.26, 0, y + 0.36], 6, C.gilt, -1.6, 1.6);
  for (const h of [open[0].u, mid, open[2].u]) {
    const d = d1 + 0.09, k = 0.8; for (const s of [-k, k]) { o.bar([h, y + 1.02, d, h + s * 0.2, y + 0.84, d, h + s * 0.42, y + 0.76, d, h + s * 0.5, y + 0.46, d, h + s * 0.72, y + 0.36, d], 0.05, C.gilt); o.bar([h, y + 0.82, d, h + s * 0.28, y + 0.62, d, h + s * 0.16, y + 0.42, d, h + s * 0.32, y + 0.24, d, h + s * 0.26, y - 0.02, d, h, y - 0.16, d], 0.045, C.gilt); o.bar([h + s * 0.72, y + 0.38, d, h + s * 1.1, y + 0.46, d, h + s * 1.5, y + 0.34, d], 0.035, C.gilt); o.ball(h + s * 1.12, y + 0.58, d, 0.06, C.gilt, 5, 3);
      o.bar([h + s * 0.06, y + 0.06, d + 0.02, h + s * 0.06, y + 0.5, d + 0.02, h + s * 0.24, y + 0.48, d + 0.02, h + s * 0.24, y + 0.3, d + 0.02, h + s * 0.06, y + 0.28, d + 0.02], 0.022, C.gilt); }
    o.ball(h, y + 1.08, d, 0.07, C.gilt, 5, 3);
  }
  // A great bracket under the roof before every pillar, and a seated beast of black iron on the roof over it.
  for (const u of pl) {
    g.box(u - 0.13, u + 0.13, 1.48, y, front, front + 0.14, C.iron, NO.back); g.box(u - 0.24, u + 0.24, 1.48, 1.7, front, front + 0.36, C.iron);
    face(p, -u, 0, EAST); // u runs out from the wall here, d along the front
    const N = 8, top: number[] = [], rimLine: number[] = [], b0 = 1.66; for (let i = 0; i <= N; i++) { const a = Math.PI / 2 * i / N, z = Math.sin(a), h = 1 - Math.cos(a); top.push(0.14 + (d1 - front - 0.3) * h, b0 + (y - b0) * z); }
    for (let i = 0; i < N; i++) for (const s of [-1, 1]) { const [e0, h0, e1, h1] = top.slice(i * 2, i * 2 + 4), solid = i < 6, w = 0.13 * s, q0 = front + e0, q1 = front + e1; if (solid) { if (s > 0) g.quad(front, h0, w, q0, h0, w, q1, h1, w, front, h1, w, C.iron); else g.quad(q0, h0, w, front, h0, w, front, h1, w, q1, h1, w, C.iron); } }
    for (let i = 0; i < top.length; i += 2) rimLine.push(front + top[i], top[i + 1], 0); g.bar(rimLine, 0.15, C.iron); for (const [a, b] of [[0.5, 0.35], [1.15, 0.25], [1.9, 0.14]]) g.bar([front + a, y - 0.05, 0, front + a - b, y - 0.45, 0, front + a, y - 0.85, 0, front + a + b * 0.6, y - 0.4, 0], 0.05, C.iron);
    face(p, 0, 0, FACE_NORTH); const q = up - 0.1;
    g.box(u - 0.2, u + 0.2, q, q + 0.14, front, front + 0.9, C.iron); g.ball(u, q + 0.28, front + 0.48, 0.21, C.iron, 6, 4, 0.8); g.lathe(u, front + 0.26, [0.17, q + 0.14, 0.2, q + 0.45, 0.13, q + 0.7, 0.17, q + 0.86, 0.15, q + 1.02, 0.06, q + 1.12, 0, q + 1.14], 6, C.iron); g.ball(u, q + 0.9, front + 0.42, 0.1, C.iron, 5, 3); g.bar([u, q + 0.45, front + 0.4, u, q + 0.16, front + 0.62, u, q + 0.14, front + 0.85], 0.09, C.iron);
  }
  paving(p, u0 - 0.6, u1 + 0.6, front + 1.4, 35.6, -0.33);
}
/** 58th Street: the long marquee before the shops in the annex. */
function southDoors(p: Parts) {
  face(p, 0, 0, FACE_SOUTH); const g = p.trim, u0 = -18.07, u1 = -2.98, w = PLANE.annex + 0.12, d1 = 33.4, y = 3.0;
  g.box(u0, u1, y, y + 0.62, w, d1, C.iron, 0); for (let i = 0; i <= 24; i++) { const u = u0 + 0.15 + (u1 - u0 - 0.3) * i / 24; g.bar([u, y + 0.62, d1 - 0.05, u, y + 0.92, d1 - 0.05], 0.05, C.iron, 0.02); if (i < 24) { const s = (u1 - u0 - 0.3) / 24; g.bar([u, y + 0.66, d1 - 0.05, u + s / 2, y + 0.82, d1 - 0.05, u + s, y + 0.66, d1 - 0.05], 0.03, C.iron); } }
  for (const u of [-16.94, -12.54, -8.16, -3.76]) { for (let i = 0; i < 7; i++) { const a = Math.PI * i / 7, b = Math.PI * (i + 1) / 7; g.tri3(u, y + 0.62, d1, u + Math.cos(a) * 0.62, y + 0.62 + Math.sin(a) * 0.62, d1, u + Math.cos(b) * 0.62, y + 0.62 + Math.sin(b) * 0.62, d1, C.copper); g.bar([u, y + 0.62, d1 + 0.02, u + Math.cos((a + b) / 2) * 0.6, y + 0.62 + Math.sin((a + b) / 2) * 0.6, d1 + 0.02], 0.03, C.iron); } g.bar([u, y + 0.7, d1 - 0.3, u, y + 3.4, w], 0.035, C.iron); p.gold.ball(u, y + 2.05, (d1 + w) / 2 - 0.15, 0.1, C.gilt, 5, 3); }
  for (let i = 0; i < 8; i++) for (const k of [0.3, 0.7]) p.globe.ball(u0 + (i + 0.5) * (u1 - u0) / 8, y - 0.02, w + (d1 - w) * k, 0.09, C.white, 5, 3); paving(p, u0, u1, w + 0.05, d1 - 0.1, -0.2);
}
/** Everything in front of the walls at street level. The portico's heights count from the sidewalk, all others as on the drawings of the walls. */
export function street(p: Parts) { level(p, 0); portico(p); level(p, LIFT); porch(p); southDoors(p); }
