// The Plaza's roofs over Fifth Avenue and the park: the stone gables on the avenue, the copper ones on the streets, the
// steep slate roofs with their rows of dormers, the crested platforms with the flagpoles, and the glass terraces between.
import { AXIS, DORMERS, GABLE, PLANE, PLATFORMS, POLES, ROOF, SMALL_GABLES, STEP } from './plaza-facts.ts';
import { C, CELL, cell, noise } from './plaza-look.ts';
import { NO, type Mesher, type Tint } from './plaza-mesher.ts';
import { EAST, NORTH as FACE_NORTH, SOUTH as FACE_SOUTH, WEST, balusters, cartouche, console_, face, finial, pane, panel, type Hole, type Parts, arch, disc } from './plaza-parts.ts';
import { southRoof } from './plaza-south.ts';
import { flatRoof } from './plaza-top.ts';

/** What is left of a stretch from u0 to u1 between things that stand in it (middle, half width). */
export function between(u0: number, u1: number, things: [number, number][]): [number, number][] {
  const out: [number, number][] = []; let a = u0; for (const [c, h] of [...things].sort((p, q) => p[0] - q[0])) { if (c - h > a + 0.05) out.push([a, c - h]); a = Math.max(a, c + h); } if (u1 > a + 0.05) out.push([a, u1]); return out;
}
export const hole = (u: number, w: number, y0: number, y1: number, arched = false): Hole => ({ u, w, y0, y1, arch: arched });

/** A gable's wall, with its openings left out. */
function gableWall(m: Mesher, c: number, half: number, y0: number, tip: number, d: number, holes: Hole[], t: Tint) {
  const at = (y: number) => half * (tip - y) / (tip - y0), ys = [...new Set([y0, tip, ...holes.flatMap((h) => [h.y0, h.y1])])].sort((a, b) => a - b);
  for (let i = 0; i + 1 < ys.length; i++) {
    const a = ys[i], b = ys[i + 1], on = holes.filter((h) => h.y0 < b - 1e-6 && h.y1 > a + 1e-6).sort((p, q) => p.u - q.u);
    let la = c - at(a), lb = c - at(b);
    for (const h of on) { m.quad(la, a, d, h.u - h.w / 2, a, d, h.u - h.w / 2, b, d, lb, b, d, t); la = lb = h.u + h.w / 2; }
    if (b === tip && !on.length) m.tri3(la, a, d, c + at(a), a, d, c, b, d, t); else m.quad(la, a, d, c + at(a), a, d, c + at(b), b, d, lb, b, d, t);
  }
}
/** The bars of copper that lie on a gable's two slopes. */
function coping(m: Mesher, c: number, half: number, y0: number, tip: number, d0: number, d1: number, thick: number, t: Tint) {
  for (const s of [-1, 1]) {
    const l = Math.hypot(half, tip - y0), nx = s * (tip - y0) / l * thick, ny = half / l * thick, ax = c + s * half, bx = c, o = [[ax, y0], [bx, tip], [bx + nx, tip + ny], [ax + nx, y0 + ny]], q = s < 0 ? o : [o[1], o[0], o[3], o[2]];
    m.quad(q[0][0], q[0][1], d1, q[1][0], q[1][1], d1, q[2][0], q[2][1], d1, q[3][0], q[3][1], d1, t);
    if (s < 0) { m.quad(ax + nx, y0 + ny, d1, bx + nx, tip + ny, d1, bx + nx, tip + ny, d0, ax + nx, y0 + ny, d0, t); m.quad(ax, y0, d0, bx, tip, d0, bx, tip, d1, ax, y0, d1, t); }
    else { m.quad(bx + nx, tip + ny, d1, ax + nx, y0 + ny, d1, ax + nx, y0 + ny, d0, bx + nx, tip + ny, d0, t); m.quad(bx, tip, d0, ax, y0, d0, ax, y0, d1, bx, tip, d1, t); }
  }
}

/** One of the two great gables on Fifth Avenue. */
function eastGable(p: Parts, s: 1 | -1) {
  face(p, PLANE.east, 0, EAST);
  const m = p.stone, g = p.trim, c = -AXIS + s * GABLE.at, { half, foot, tip } = GABLE, d = -0.02, on = (y: number) => half * (tip - y) / (tip - foot);
  const three = [-1.88, 0, 1.88].map((v) => hole(c + v, 1.32, 69.87, 71.65)), slits = [-4.34, 4.34].map((v) => hole(c + v, 0.48, 69.87, 71.07)), top = [hole(c, 0.58, 75.25, 76.3), hole(c, 0.58, 76.54, 77.05)];
  gableWall(m, c, half, foot - 0.1, tip, d, [...three, ...slits, ...top], C.brick);
  for (const h of three) pane(p, h, d, 0.3); for (const h of [...slits, ...top]) pane(p, h, d, 0.22, 'pane');
  coping(g, c, half + 0.1, foot, tip + 0.1, -0.75, 0.42, 0.5, C.copper);
  // Blocks of verdigris set along the slopes, six below the kneelers and six above.
  for (const q of [-1, 1]) for (let i = 0; i < 13; i++) { const y = 70.05 + i * 0.86, u = c + q * (on(y) - 0.12); if (i === 6) continue; m.box(u - 0.2, u + 0.2, y - 0.16, y + 0.16, d, d + 0.05, C.stone); g.box(u - 0.16, u + 0.16, y - 0.12, y + 0.12, d, d + 0.2, C.verdigrisDeep, NO.back); }
  // The balcony before the three windows, on four brackets.
  g.box(c - 3.16, c + 3.16, 68.62, 69.22, 0, 0.8, C.verdigris); for (const v of [-2.85, -0.95, 0.95, 2.85]) { console_(g, c + v, 0.28, 68.2, 68.66, 0.7, 0, C.verdigris); m.box(c + v - 0.28, c + v + 0.28, 69.22, 69.83, 0.5, 0.74, C.stone, 0); }
  for (const v of [-1.88, 0, 1.88]) balusters(g, c + v - 0.68, c + v + 0.68, 69.22, 0.54, 0.62, C.verdigris, 0.2, 1); g.box(c - 3.12, c + 3.12, 69.72, 69.83, 0.48, 0.76, C.verdigris, 0);
  // A beam of stone over the windows, a copper cornice on it, two half rounds with shells, four small urns.
  m.box(c - 3.05, c + 3.05, 71.72, 72.36, d, 0.12, C.stone); for (const v of [-0.94, 0.94]) m.box(c + v - 0.2, c + v + 0.2, 69.83, 71.72, d, 0.14, C.stone); for (const v of [-1.88, 0, 1.88]) disc(m, c + v, 72.05, 0.15, 0.12, C.worn, 0.04, 7);
  for (const v of [-2.85, -0.95, 0.95, 2.85]) console_(g, c + v, 0.24, 71.42, 71.72, 0.34, 0.05, C.verdigris);
  g.molding(c - 3.16, c + 3.16, [0, 72.36, 0.3, 72.4, 0.42, 72.52, 0.42, 72.66, 0, 72.7], C.verdigris);
  for (const v of [-1.88, 1.88]) {
    arch(m, c + v, 72.7, 0.44, 0.2, 0, 0.12, C.stone, 8); for (let i = 0; i < 5; i++) { const a = Math.PI * (i + 0.5) / 5; g.bar([c + v, 72.72, 0.04, c + v + Math.cos(a) * 0.42, 72.72 + Math.sin(a) * 0.42, 0.04], 0.03, C.verdigris); }
    g.lathe(c + v, 0.08, [0.1, 73.3, 0.06, 73.45, 0.3, 73.68, 0.22, 73.9, 0, 74.0], 6, C.verdigris); for (const q of [-1, 1]) g.bar([c + v, 73.5, 0.08, c + v + q * 0.3, 73.52, 0.08, c + v + q * 0.44, 73.75, 0.08], 0.05, C.verdigris);
  }
  for (const v of [-2.85, -0.95, 0.95, 2.85]) { g.lathe(c + v, 0.2, [0.17, 72.68, 0.1, 72.8, 0.19, 73.0, 0.09, 73.16], 6, C.verdigris); g.ball(c + v, 73.28, 0.2, 0.15, C.verdigris, 6, 4); }
  // The copper pulpit under the small window: its corbel, its open rail. The band beside the window, and the crown over it.
  g.lathe(c, 0, [0, 72.72, 0.14, 72.9, 0.18, 73.1, 0.4, 73.35, 0.5, 73.6, 0.88, 73.95, 0.93, 74.1, 0.9, 74.2, 0.84, 74.22], 6, C.verdigris, -Math.PI / 2, Math.PI / 2); g.lathe(c, 0, [0.84, 75.06, 0.92, 75.08, 0.92, 75.2, 0.8, 75.21], 6, C.verdigris, -Math.PI / 2, Math.PI / 2);
  for (let i = 0; i <= 12; i++) { const a = -Math.PI / 2 + Math.PI * i / 12, u = c + Math.sin(a) * 0.86, k = Math.cos(a) * 0.86; g.bar([u, 74.2, k, u, 75.08, k], i % 2 ? 0.03 : 0.055, C.verdigris); if (i % 2) g.ball(u, 74.64, k, 0.09, C.verdigrisDeep, 4, 3); }
  for (const q of [-1, 1]) g.box(c + q * 0.42 - 0.1, c + q * 0.42 + 0.1, 75.2, 77.1, 0, 0.12, C.verdigris); g.box(c - 0.32, c + 0.32, 76.3, 76.54, 0, 0.1, C.verdigris); g.box(c - 0.62, c + 0.62, 77.05, 77.22, 0, 0.2, C.verdigris);
  finial(g, c, 77.2, 0.1, 1.45, C.verdigris, 6); for (const q of [-1, 1]) g.bar([c, 77.9, 0.08, c + q * 0.32, 77.85, 0.08, c + q * 0.52, 77.45, 0.08, c + q * 0.66, 77.3, 0.08], 0.1, C.verdigris, 0.05);
  const w = on(76.45) - 0.3; for (const q of [-1, 1]) g.box(q < 0 ? c - w : c + 0.6, q < 0 ? c - 0.6 : c + w, 76.28, 76.62, 0, 0.06, C.verdigris);
  // Kneelers half way up, each with a shield and a finial; at the foot stone blocks with urns; a block and a finial on the tip.
  for (const q of [-1, 1]) {
    const u = c + q * 3.2;
    g.box(u - 0.52, u + 0.52, 76.55, 76.92, -0.7, 0.55, C.copper); g.box(u - 0.62, u + 0.62, 76.92, 77.08, -0.8, 0.65, C.copper); g.box(u - 0.4, u + 0.4, 75.0, 76.55, -0.7, 0.32, C.copper); g.plate([u, 74.8, u + 0.24, 75.15, u + 0.36, 75.7, u + 0.36, 76.5, u - 0.36, 76.5, u - 0.36, 75.7, u - 0.24, 75.15], 0, 0.5, C.verdigris); cartouche(g, u, 75.85, 0.3, 0.5, C.verdigrisDeep); for (const e of [-1, 1]) disc(g, u + e * 0.42, 75.4, 0.18, 0.2, C.verdigris, 0.1, 7); finial(g, u, 77.08, -0.1, 1.8, C.verdigris, 6);
    const f = c + q * 7.65; m.box(f - 0.62, f + 0.62, 69.05, 69.8, -0.95, 0.12, C.terra); g.box(f - 0.72, f + 0.72, 69.8, 70.2, -1.0, 0.24, C.copper); finial(g, f, 70.2, -0.35, 1.95, C.verdigris, 6); console_(g, c + q * (half + 0.12), 0.4, 69.25, 69.75, 0.35, 0, C.verdigris);
  }
  g.box(c - 0.45, c + 0.45, tip - 0.35, tip + 0.95, -0.75, 0.5, C.copper, 0); g.box(c - 0.85, c + 0.85, tip + 0.25, tip + 0.5, -0.85, 0.6, C.copper, 0); g.box(c - 0.6, c + 0.6, tip + 0.95, tip + 1.12, -0.88, 0.58, C.copper, 0); g.lathe(c, -0.15, [0.42, tip + 1.1, 0.3, tip + 1.35, 0.2, tip + 1.4], 8, C.verdigris); finial(g, c, tip + 1.3, -0.15, 1.95, C.verdigris, 8);
  // Its roof runs back into the steep roof behind.
  const back = (y: number) => 41.1 - (y - 68.5) * 0.285 - PLANE.east - 0.4;
  for (const q of [-1, 1]) { const e = c + q * half; if (q > 0) p.tile.quad(e, foot, -0.7, e, foot, back(foot), c, tip, back(tip), c, tip, -0.7, C.tile); else p.tile.quad(e, foot, back(foot), e, foot, -0.7, c, tip, -0.7, c, tip, back(tip), C.tile); }
  g.bar([c, tip + 0.1, -0.7, c, tip + 0.1, back(tip)], 0.12, C.copper);
}

/** A steep roof's side: from (u0..u1, y0) at d0 up to (v0..v1, y1) at d1, with copper along its slanting edges. */
export function slope(p: Parts, u0: number, u1: number, y0: number, d0: number, v0: number, v1: number, y1: number, d1: number, hips = true) {
  p.tile.quad(u0, y0, d0, u1, y0, d0, v1, y1, d1, v0, y1, d1, C.tile);
  if (hips) { p.trim.bar([u0, y0, d0 + 0.02, v0, y1, d1 + 0.02], 0.17, C.dome); p.trim.bar([u1, y0, d0 + 0.02, v1, y1, d1 + 0.02], 0.17, C.dome); }
}
export interface Slant { at: (y: number) => number }
/** A dormer on a slope: a window (glass from y0 to y1) in a brown copper box `w` wide, on a flared sill, its cheeks running back into the
 * roof. Three kinds of roof: a low hipped one, a plain slab, a curved cap with a ball and a spike. `apron`: a panel below the sill. */
export function dormer(p: Parts, r: Slant, u: number, w: number, y0: number, y1: number, cap: 'hip' | 'flat' | 'ogee', apron = false) {
  const g = p.trim, d = r.at(y0 - 0.3) + 0.1, a = u - w / 2, b = u + w / 2, f = w * 0.17, top = y1 + 0.14, e = r.at(top) - 0.1, look = cell(CELL.drapes + Math.floor(noise(Math.round(u * 5 + y0 * 3)) * CELL.draped)), t = C.dormer, o = 0.16, L = a - o, R = b + o, k = d + 0.2;
  const keep = g.least; g.least = 0;
  if (keep) g.wall(a, b, y0 - 0.3, top, d, t);
  else { g.box(a, a + f, y0, y1, d - 0.12, d, t, NO.back | NO.top); g.box(b - f, b, y0, y1, d - 0.12, d, t, NO.back | NO.top); g.box(a, b, y1, top, d - 0.12, d + 0.02, t, NO.back | NO.top); g.box(a - 0.08, b + 0.08, y0 - 0.3, y0, d - 0.3, d + 0.1, t, NO.back); }
  p.glass.wall(a + f, b - f, y0, y1, keep ? d + 0.06 : d - 0.07, C.white, look);
  g.quad(a, y0 - 0.1, r.at(y0) - 0.1, a, y0 - 0.1, d, a, top, d, a, top, e, t); g.quad(b, y0 - 0.1, d, b, y0 - 0.1, r.at(y0) - 0.1, b, top, e, b, top, d, t);
  if (apron && !keep) { const q = r.at(y0 - 1.05) + 0.06; g.box(a - 0.05, b + 0.05, y0 - 1.05, y0 - 0.3, r.at(y0 - 0.3) - 0.1, q, t, NO.back); disc(g, u, y0 - 0.68, 0.2, q, C.copperLight, 0.05, 8); }
  if (cap === 'hip') {
    const y = top + 0.08, h = y + 0.46, c = k - 0.5, z = Math.min(c, r.at(h)) - 0.15; if (!keep) { g.wall(L, R, top, y, k, C.copperLight); g.quad(L, top, e, R, top, e, R, top, k, L, top, k, t); }
    g.tri3(L, y, k, R, y, k, u, h, c, C.copperLight); g.quad(L, y, r.at(y) - 0.1, L, y, k, u, h, c, u, h, z, C.copperLight); g.quad(R, y, k, R, y, r.at(y) - 0.1, u, h, z, u, h, c, C.copperLight);
  } else if (cap === 'flat') {
    const h = top + 0.42, z = r.at(h) - 0.05; g.wall(L + 0.06, R - 0.06, top, top + 0.12, k, C.copperLight); g.quad(L + 0.06, top + 0.12, k, R - 0.06, top + 0.12, k, R - 0.06, h, z, L + 0.06, h, z, C.copperLight);
    if (!keep) for (const s of [L + 0.06, R - 0.06]) { if (s < u) g.quad(s, top, z, s, top, k, s, top + 0.12, k, s, h, z, t); else g.quad(s, top, k, s, top, z, s, h, z, s, top + 0.12, k, t); }
  } else {
    // Curved on all sides, drawn in to a point.
    const half = w / 2 + o, c = k - half, pr: [number, number][] = keep ? [[1, 0], [0.3, 0.5], [0.06, 1.3]] : [[1, 0], [1, 0.08], [0.74, 0.2], [0.47, 0.42], [0.27, 0.72], [0.16, 1.02]];
    for (let i = 0; i + 1 < pr.length; i++) { const [s0, z0] = pr[i], [s1, z1] = pr[i + 1], A = half * s0, B = half * s1, m0 = top + z0, m1 = top + z1; g.quad(u - A, m0, c + A, u + A, m0, c + A, u + B, m1, c + B, u - B, m1, c + B, C.copperLight); g.quad(u + A, m0, c + A, u + A, m0, c - A, u + B, m1, c - B, u + B, m1, c + B, C.copperLight); g.quad(u - A, m0, c - A, u - A, m0, c + A, u - B, m1, c + B, u - B, m1, c - B, C.copperLight); }
    if (!keep) { g.lathe(u, c, [0.1, top + 1.0, 0.2, top + 1.05, 0.21, top + 1.13, 0.08, top + 1.2, 0.13, top + 1.32, 0.05, top + 1.42, 0, top + 1.85], 6, t); g.quad(L, top, e, R, top, e, R, top, k, L, top, k, t); }
  }
  g.least = keep;
}
/** The verdigris dormer that rises out of the wall: a window from y0 to y1 between two broad pilasters, a dark copper cornice from `y2` to `y3`,
 * on it a round hood (or a three-cornered one), and a small finial at each side. */
function wallDormer(p: Parts, u: number, [y0, y1, y2, y3, peak]: number[], d: number, back: number, w: number, pane1: number, kind: 'round' | 'pointed') {
  const g = p.trim, h = hole(u, pane1, y0 + 0.02, y1), a = u - w / 2, b = u + w / 2, r = kind === 'round' ? w * 0.32 : w * 0.42, keep = g.least; g.least = 0;
  if (keep) {
    g.box(a, b, y0, y2, back, d + 0.08, C.verdigris, NO.back | NO.bottom); g.box(a - 0.12, b + 0.12, y2, y3, back, d + 0.36, C.copper, NO.back | NO.bottom); g.tri3(u - r, y3, d + 0.1, u + r, y3, d + 0.1, u, peak, d + 0.1, C.copper);
    for (const s of [-1, 1]) g.tri3(u + s * w * 0.43 - 0.12, y3, d + 0.2, u + s * w * 0.43 + 0.12, y3, d + 0.2, u + s * w * 0.43, y3 + 1.05, d + 0.2, C.verdigris); g.least = keep; p.glass.wall(u - pane1 / 2, u + pane1 / 2, y0, y1, d + 0.14, C.white, cell(CELL.sash + (Math.abs(Math.round(u * 7)) % 16))); return;
  }
  pane(p, h, d, 0.2); for (const s of [-1, 1]) { const e = u + s * (pane1 / 2 + w / 2) / 2, q = (w - pane1) / 4; g.box(e - q, e + q, y0, y1 + 0.06, d - 0.3, d + 0.1, C.verdigris, NO.back | NO.top); g.box(e - q * 0.6, e + q * 0.6, y0 + 0.22, y1 - 0.2, d + 0.1, d + 0.15, C.verdigris); }
  g.box(a - 0.06, b + 0.06, y1 + 0.04, y2, d - 0.3, d + 0.2, C.verdigris);
  g.quad(a, y0, back, a, y0, d, a, y2, d, a, y2, back, C.verdigrisDeep); g.quad(b, y0, d, b, y0, back, b, y2, back, b, y2, d, C.verdigrisDeep);
  g.molding(a - 0.16, b + 0.16, [d, y2, d + 0.24, y2 + 0.03, d + 0.3, y2 + (y3 - y2) * 0.45, d + 0.4, y2 + (y3 - y2) * 0.6, d + 0.4, y3, back, y3 + 0.02], C.copper);
  if (kind === 'round') {
    const H = peak - y3, k = back - 0.3, f = d + 0.22; for (let i = 0; i < 8; i++) { const q = Math.PI * i / 8, z = Math.PI * (i + 1) / 8, a0 = u + Math.cos(q) * r, b0 = y3 + Math.sin(q) * H, a1 = u + Math.cos(z) * r, b1 = y3 + Math.sin(z) * H; g.quad(a0, b0, f, a0, b0, k, a1, b1, k, a1, b1, f, C.copper); g.tri3(u, y3, f - 0.12, a0, b0, f - 0.12, a1, b1, f - 0.12, C.dormer); }
    for (const [q, t] of [[0.86, C.copper], [0.52, C.dormer]] as [number, Tint][]) arch(g, u, y3, r * q - 0.09, 0.1, f - 0.12, f - 0.02, t, 8);
  } else {
    const f = d + 0.25, k = back - 0.2; g.tri3(u - r, y3, f - 0.12, u + r, y3, f - 0.12, u, peak, f - 0.12, C.dormer); g.quad(u + r, y3, f, u + r, y3, k, u, peak, k, u, peak, f, C.copper); g.quad(u - r, y3, k, u - r, y3, f, u, peak, f, u, peak, k, C.copper);
    for (const s of [-1, 1]) g.bar([u + s * r, y3 + 0.05, f, u, peak, f], 0.09, C.copper); g.bar([u, y3, f - 0.08, u, peak - 0.2, f - 0.08], 0.06, C.copper);
  }
  for (const s of [-1, 1]) finial(g, u + s * w * 0.43, y3, d + 0.24, 1.12, C.verdigris, 5); g.least = keep;
}

/** The copper gable over the middle of a pavilion on the streets, on its attic of three windows, between two copper dormers. */
function streetGable(p: Parts, c: number, side: number[], u0: number, u1: number) {
  const m = p.stone, g = p.trim, G = SMALL_GABLES, d = -0.12, { base, floor } = G;
  // The low wall along the eaves with its shells.
  for (const [a, b] of between(u0, u1, [[c, G.attic - 0.1], ...side.map((q): [number, number] => [q, 1.1])])) { m.box(a, b, base, 67.22, d - 0.4, d, C.terra); g.box(a, b, 67.22, 67.36, d - 0.45, d + 0.1, C.verdigris); }
  for (let u = u0 + 0.75; u < u1 - 0.5; u += 1.28) if (Math.abs(u - c) > G.attic + 0.4 && side.every((q) => Math.abs(q - u) > 1.5)) { panel(m, u - 0.55, u + 0.55, 65.98, 67.05, d, C.stone, 0.06, 0.05); disc(m, u, 66.5, 0.32, d, C.stone, 0.09, 8); disc(m, u, 66.5, 0.15, d + 0.09, C.worn, 0.05, 6); }
  const three = [hole(c, 1.13, base + 0.02, 68.2), hole(c - 1.5, 0.8, base + 0.02, 68.2), hole(c + 1.5, 0.8, base + 0.02, 68.2)], niches = [-3.2, 3.2].map((v) => hole(c + v, 0.9, 67.34, 68.2, true));
  m.box(c - G.attic, c + G.attic, base, floor, -3.2, d - 0.7, C.terra); wallOf(m, c - G.attic, c + G.attic, base, floor, d, [...three, ...niches]); for (const h of three) pane(p, h, d, 0.28);
  for (const h of niches) { m.wall(h.u - 0.5, h.u + 0.5, h.y0, h.y1, d - 0.55, C.metalDark); arch(m, h.u, h.y1 - 0.45, 0.45, 0.16, d, d + 0.08, C.stone, 8); disc(m, h.u, 66.6, 0.36, d, C.stone, 0.1, 9); m.box(h.u - 0.12, h.u + 0.12, 68.15, 68.55, d, d + 0.16, C.stone); }
  for (const s of [-1, 1]) m.quad(c + s * G.attic, base, s < 0 ? -0.8 : d, c + s * G.attic, base, s < 0 ? d : -0.8, c + s * G.attic, floor, s < 0 ? d : -0.8, c + s * G.attic, floor, s < 0 ? -0.8 : d, C.terra);
  for (const v of [-4.0, -2.35, 2.35, 4.0]) { m.box(c + v - 0.22, c + v + 0.22, base, 68.55, d, d + 0.14, C.terra); m.box(c + v - 0.27, c + v + 0.27, 68.55, 68.8, d, d + 0.2, C.stone); } for (const v of [-0.83, 0.83]) { m.lathe(c + v, d + 0.05, [0.12, base, 0.12, 66.5, 0.09, 66.6, 0.09, 68.0, 0.14, 68.2], 6, C.stone, -1.7, 1.7); disc(m, c + v, 67.3, 0.15, d + 0.12, C.stone, 0.05, 6); }
  m.box(c - G.attic, c + G.attic, 68.8, 68.92, d, d + 0.1, C.stone); for (const v of [-3.2, -1.0, 1.0, 3.2]) m.plate([c + v - 0.3, 69.12, c + v, 69.28 - 0.32, c + v + 0.3, 69.12, c + v, 69.28], d, d + 0.05, C.stone);
  g.molding(c - 4.5, c + 4.5, [-0.2, 69.28, 0.0, 69.32, 0.24, 69.45, 0.28, 69.62, 0.28, floor, -0.8, floor + 0.04], C.verdigris);
  // The gable itself, all copper: two windows between pilasters, a peak with nested angles, scrolls and urns at its sides.
  const two = [-0.82, 0.82].map((v) => hole(c + v, 1.03, 69.75, 71.67)); wallOf(g, c - G.half, c + G.half, floor, G.spring, d, two, C.verdigris); for (const h of two) pane(p, h, d, 0.25);
  g.box(c - 0.24, c + 0.24, floor, 71.9, d, d + 0.12, C.verdigris); g.box(c - 1.5, c + 1.5, 71.72, 71.95, d, d + 0.14, C.verdigris);
  for (const s of [-1, 1]) { const u = c + s * 2.42; g.box(u - 0.36, u + 0.36, floor, 72.5, d - 0.2, d + 0.2, C.verdigris, NO.back); g.box(u - 0.22, u + 0.22, 70.0, 72.0, d + 0.2, d + 0.24, C.verdigrisDeep); g.box(u - 0.46, u + 0.46, 72.5, 72.76, d - 0.3, d + 0.32, C.verdigris, 0); finial(g, u, 72.76, d, 1.6, C.verdigris, 6); }
  g.box(c - 2.1, c + 2.1, 72.2, G.spring + 0.06, d, d + 0.16, C.verdigris);
  gableWall(g, c, 1.95, G.spring, G.tip - 0.15, d + 0.02, [], C.verdigris); coping(g, c, 2.05, G.spring, G.tip, -0.6, 0.24, 0.16, C.copper);
  if (!g.least) for (const q of [1.4, 0.8]) for (const s of [-1, 1]) g.bar([c + s * q, G.spring + 0.14, d + 0.08, c, G.spring + 0.14 + q * 1.66, d + 0.08], 0.055, C.verdigrisDeep);
  g.lathe(c, d, [0.2, G.tip - 0.15, 0.24, G.tip + 0.1, 0.1, G.tip + 0.2], 6, C.verdigris); finial(g, c, G.tip + 0.1, d, 1.3, C.verdigris, 6);
  for (const s of [-1, 1]) {
    g.bar([c + s * 2.78, 70.0, 0, c + s * 3.3, 69.85, 0, c + s * 3.62, 70.1, 0, c + s * 3.5, 70.45, 0, c + s * 3.1, 70.7, 0, c + s * 2.95, 71.1, 0, c + s * 3.2, 71.45, 0, c + s * 3.4, 71.3, 0], 0.11, C.verdigris, 0.07); disc(g, c + s * 3.28, 70.12, 0.17, -0.05, C.verdigris, 0.1, 7);
    finial(g, c + s * 4.02, floor, 0, 1.85, C.verdigris, 6);
  }
  const zb = (y: number) => -0.4 - (y - 67.5) * 0.326, tip = G.tip; for (const s of [-1, 1]) { const e = c + s * G.half; g.quad(e, floor, s > 0 ? d : zb(floor), e, floor, s > 0 ? zb(floor) : d, e, G.spring, s > 0 ? zb(G.spring) : d, e, G.spring, s > 0 ? d : zb(G.spring), C.verdigrisDeep); if (s > 0) p.tile.quad(e, G.spring, -0.4, e, G.spring, zb(G.spring) - 0.3, c, tip, zb(tip) - 0.3, c, tip, -0.4, C.tile); else p.tile.quad(e, G.spring, zb(G.spring) - 0.3, e, G.spring, -0.4, c, tip, -0.4, c, tip, zb(tip) - 0.3, C.tile); }
  for (const u of side) wallDormer(p, u, [base, 68.0, 68.3, 68.76, 69.84], d + 0.06, -2.2, 2.27, 1.1, 'round');
}
export function wallOf(m: Mesher, u0: number, u1: number, y0: number, y1: number, d: number, holes: Hole[], t: Tint = C.terra) {
  const ys = [...new Set([y0, y1, ...holes.flatMap((h) => [h.y0, h.y1])])].sort((a, b) => a - b);
  for (let i = 0; i + 1 < ys.length; i++) { let u = u0; for (const h of holes.filter((q) => q.y0 < ys[i + 1] - 1e-6 && q.y1 > ys[i] + 1e-6).sort((a, b) => a.u - b.u)) { m.wall(u, h.u - h.w / 2, ys[i], ys[i + 1], d, t); u = h.u + h.w / 2; } m.wall(u, u1, ys[i], ys[i + 1], d, t); }
}

/** The crown of a flat top: a dark cornice with a scrolled block at each corner, on it lyres of verdigris with small urns between them, and on every corner a post with a tall finial. */
function cresting(p: Parts, [x0, x1, z0, z1]: [number, number, number, number]) {
  const g = p.trim, y = ROOF.flat, keep = g.least; g.least = 0;
  for (const [x, z, turn, l] of [[x0, z1, FACE_SOUTH, x1 - x0], [x1, z1, EAST, z1 - z0], [x1, z0, FACE_NORTH, x1 - x0], [x0, z0, WEST, z1 - z0]] as [number, number, number, number][]) {
    face(p, x, z, turn); g.molding(-0.34, l + 0.34, [0.3, 83.5, 0.36, 83.6, 0.36, 84.0, 0.2, 84.08, 0.22, 84.4, 0.34, 84.58, 0.34, y, -0.2, y + 0.02], C.copper, false); g.box(0, l, y, y + 0.14, -0.24, 0.02, C.copper, 0);
    const n = Math.max(2, Math.round(l / 2.13)), w = l / n;
    for (let i = 0; i < n; i++) {
      const c = (i + 0.5) * w, d = -0.1, b = y + 0.14;
      if (keep) { g.tri3(c - 0.8, b + 0.9, d, c, b, d, c + 0.8, b + 0.9, d, C.verdigris); g.tri3(c + 0.8, b + 0.9, d, c, b, d, c - 0.8, b + 0.9, d, C.verdigris); g.tri3(c - 0.8, b, d, c + 0.8, b, d, c, b + 1.6, d, C.verdigris); g.tri3(c + 0.8, b, d, c - 0.8, b, d, c, b + 1.6, d, C.verdigris); continue; }
      // A lyre: two strong scrolls that part and curl back, a bud on a stem between them.
      for (const s of [-1, 1]) g.bar([c + s * 0.3, b + 0.42, d, c + s * 0.45, b + 0.22, d, c + s * 0.72, b + 0.28, d, c + s * 0.78, b + 0.58, d, c + s * 0.5, b + 0.86, d, c + s * 0.38, b + 1.12, d, c + s * 0.55, b + 1.36, d, c + s * 0.76, b + 1.26, d, c + s * 0.68, b + 1.08, d], 0.125, C.verdigris, 0.08); for (const s of [-1, 1]) { g.ball(c + s * 0.42, b + 0.4, d, 0.17, C.verdigris, 5, 3); g.ball(c + s * 0.66, b + 1.16, d, 0.13, C.verdigris, 4, 3); g.bar([c + s * 0.5, b + 0.86, d, c + s * 0.2, b + 0.8, d], 0.08, C.verdigris, 0.05); }
      g.box(c - 0.2, c + 0.2, b, b + 0.45, d - 0.12, d + 0.12, C.verdigris, 0); g.bar([c, b + 0.4, d, c, b + 1.2, d], 0.07, C.verdigris); g.ball(c, b + 1.3, d, 0.17, C.verdigris, 5, 3); g.bar([c, b + 1.4, d, c, b + 1.68, d], 0.07, C.verdigris, 0.02);
      if (i) { const e = i * w; g.lathe(e, d, [0.14, b, 0.06, b + 0.2, 0.06, b + 0.55, 0.18, b + 0.8, 0.2, b + 0.95, 0.06, b + 1.05, 0.12, b + 1.2, 0, b + 1.35], 5, C.verdigris); }
    }
  }
  for (const x of [x0, x1]) for (const z of [z0, z1]) {
    face(p, x, z, 0); g.box(-0.34, 0.34, 84.0, 86.0, -0.34, 0.34, C.copper, 0); g.box(-0.42, 0.42, 86.0, 86.12, -0.42, 0.42, C.copper, 0); if (keep) { g.bar([0, 86.1, 0, 0, 87.9, 0], 0.16, C.verdigris, 0.02); continue; }
    g.lathe(0, 0, [0.2, 86.1, 0.2, 86.25, 0.12, 86.35, 0.24, 86.6, 0.12, 86.85, 0.22, 87.05, 0.08, 87.25, 0.1, 87.4, 0, 87.95], 6, C.verdigris);
    for (const [sx, sz] of [[x === x0 ? -1 : 1, z === z0 ? -1 : 1]]) { g.box(sx * 0.1 - 0.5, sx * 0.1 + 0.5, 83.5, 84.15, sz * 0.1 - 0.5, sz * 0.1 + 0.5, C.copper, 0); g.ball(sx * 0.36, 84.35, sz * 0.36, 0.26, C.copper, 6, 4); }
  }
  g.least = keep;
}

/** The corner roofs: every side of the steep slates, from the eaves to the crowns. */
function cornerRoofs(p: Parts) {
  const f = 67.5, t = 83.6, g = 68.5, A = -AXIS;
  face(p, 0, 0, FACE_NORTH); slope(p, -38.03, -19.88, f, 30.1, -32.35, -25.2, t, 24.85); slope(p, 14.1, 31.85, f, 30.1, 19.3, 26.45, t, 25.45);
  face(p, 0, 0, FACE_SOUTH); slope(p, 19.88, 38.03, f, 29.9, 25.2, 32.35, t, 24.45);
  face(p, 0, 0, WEST); slope(p, -30.1, -17.95, f, -19.88, -24.85, -17.95, t, -25.2, false); slope(p, 19.1, 29.9, f, -19.88, 19.1, 24.45, t, -25.2, false); slope(p, -30.1, -21.1, f, 31.85, -25.45, -21.1, t, 26.45, false);
  face(p, 0, 0, EAST); slope(p, 20.65, 30.1, f, 38.03, 20.65, 24.85, t, 32.35, false); slope(p, -29.9, -20.2, f, 38.03, -24.45, -20.2, t, 32.35, false); slope(p, 17.95, 30.1, f, -14.1, 17.95, 25.45, t, -19.3, false);
  // Over Fifth Avenue, each the same on both sides of its gable.
  const [n, s] = [A + GABLE.at, A - GABLE.at], wide = 7.79, slim = 2.78; for (const c of [n, s]) slope(p, c - wide, c + wide, g, 41.1, c - slim, c + slim, t, 36.8);
  face(p, 0, 0, FACE_NORTH); slope(p, -41.1, -31.5, g, n + wide, -36.8, -31.5, t, n + slim, false); slope(p, -41.1, -29.5, g, s + wide, -36.8, -29.5, t, s + slim, false);
  face(p, 0, 0, FACE_SOUTH); slope(p, 29.5, 41.1, g, wide - n, 29.5, 36.8, t, slim - n, false); slope(p, 31.5, 41.1, g, wide - s, 31.5, 36.8, t, slim - s, false);
  // Behind the round corners: towards 58th Street a small terrace with a rail and plants, towards the park a room of glass.
  const q = p.trim; face(p, 0, 0, 0); q.box(35.4, 40.4, 69, 72.6, 24.3, 28.4, C.dormer, NO.bottom); q.box(35.4, 40.4, 69, 72.6, -28.6, -24.4, C.dormer, NO.bottom);
  q.bar([39.9, 73.6, 24.5, 39.9, 73.6, 28.0], 0.03, C.metalDark); for (let i = 0; i < 10; i++) q.bar([39.9, 72.6, 24.5 + i * 0.39, 39.9, 73.6, 24.5 + i * 0.39], 0.018, C.metalDark); for (const [z, r] of [[24.9, 0.42], [25.8, 0.55], [26.8, 0.4]]) p.stone.ball(39.3, 72.9 + r, z, r, C.leaf, 6, 4);
  q.box(36.3, 38.5, 72.6, 74.85, -24.85, -22, C.dormer, NO.bottom); p.glass.at(0, -24.86, FACE_NORTH); for (let i = 0; i < 3; i++) p.glass.wall(-38.4 + i * 0.7, -37.76 + i * 0.7, 72.75, 74.7, 0.02, C.white, cell(CELL.pane + i));
}

export function roofs(p: Parts) {
  const g = p.trim, m = p.stone, A = -AXIS;
  eastGable(p, 1); eastGable(p, -1); cornerRoofs(p);

  // The long roof of Fifth Avenue's middle: eleven small dormers under caps, five and six below them, five of copper in the wall.
  face(p, 0, 0, EAST);
  const eastSlope: Slant = { at: (y) => 40.55 - (y - 67.7) * 0.303 }, E = DORMERS.east;
  for (const [a, b] of between(-10.5, 10.9, E.big.map((v): [number, number] => [A + v, 1.1]))) m.box(a, b, 65.9, 67.15, 39.9, 40.6, C.terra); g.molding(-13, 13, [40.6, 67.1, 40.78, 67.18, 40.86, 67.5, 40.86, 67.66, 40.3, 67.72], C.copper, false); slope(p, -14, 14, 67.68, 40.55, -14, 14, ROOF.slates, eastSlope.at(ROOF.slates), false);
  for (const v of E.big) { wallDormer(p, A + v, [65.97, 68.15, 68.45, 69.08, 70.04], 40.75, 38.6, 2.3, 1.07, 'round'); dormer(p, eastSlope, A + v, 1.45, 69.6, 71.1, 'hip'); }
  for (const v of E.small) dormer(p, eastSlope, A + v, 0.85, 70.36, 71.1, 'flat');
  for (let i = 0; i < E.top; i++) dormer(p, eastSlope, A + (i - 5) * E.topStep, 1.42, 73.1, 74.54, 'ogee');
  topOf(p, -13.6, 13.6, eastSlope.at(ROOF.slates), 36.1, 33.4, 30.9, 29.3);

  // The park side: big dormers in the low wall with three-cornered hoods, small stone ones between them, then three rows on the slates.
  face(p, 0, 0, FACE_NORTH); const northSlope: Slant = { at: (y) => 30.15 - (y - 65.1) * 0.3 }, D = DORMERS.north, u0 = -STEP.northEast, u1 = -STEP.northWest;
  for (const [a, b] of between(u0, u1, [...D.big.map((x): [number, number] => [-x, 0.98]), ...D.slits.map((x): [number, number] => [-x, 0.45])])) { m.wall(a, b, 61.88, 62.99, 30.25, C.terra); g.molding(a, b, [30.25, 62.97, 30.4, 63.02, 30.44, 63.3, 30.2, 63.36], C.copper, false); g.box(a, b, 63.36, 63.89, 30.0, 30.3, C.verdigris, NO.back); }
  slope(p, u0 - 6, u1 + 6, 63.8, northSlope.at(63.8), u0 - 6, u1 + 6, ROOF.slates, northSlope.at(ROOF.slates), false);
  for (const x of D.big) { wallDormer(p, -x, [61.92, 64.15, 64.5, 64.84, 66.1], 30.42, 28.6, 1.98, 0.95, 'pointed'); dormer(p, northSlope, -x, 1.55, 69.6, 71.02, 'hip'); dormer(p, northSlope, -x, 1.5, 66.13, 67.5, 'hip'); }
  for (const x of D.slits) {
    const h = hole(-x, 0.55, 62.4, 63.35); wallOf(m, -x - 0.45, -x + 0.45, 61.88, 63.65, 30.46, [h], C.terra); pane(p, h, 30.46, 0.18, 'pane'); for (const s of [-1, 1]) m.quad(-x + s * 0.45, 61.88, s < 0 ? 29.9 : 30.46, -x + s * 0.45, 61.88, s < 0 ? 30.46 : 29.9, -x + s * 0.45, 63.65, s < 0 ? 30.46 : 29.9, -x + s * 0.45, 63.65, s < 0 ? 29.9 : 30.46, C.terra);
    g.box(-x - 0.58, -x + 0.58, 63.63, 63.76, 29.7, 30.62, C.copper, NO.back); for (let i = 0; i < 6; i++) { const q = Math.PI * i / 6, z = Math.PI * (i + 1) / 6, a0 = -x + Math.cos(q) * 0.46, b0 = 63.76 + Math.sin(q) * 0.7, a1 = -x + Math.cos(z) * 0.46, b1 = 63.76 + Math.sin(z) * 0.7; g.quad(a0, b0, 30.55, a0, b0, 29.4, a1, b1, 29.4, a1, b1, 30.55, C.copper); g.tri3(-x, 63.76, 30.48, a0, b0, 30.48, a1, b1, 30.48, C.dormer); }
  }
  for (const x of D.small) dormer(p, northSlope, -x, 0.85, 70.07, 71.1, 'flat'); for (const x of D.low) dormer(p, northSlope, -x, 0.85, 66.72, 67.55, 'flat');
  for (const x of D.top) dormer(p, northSlope, -x, 1.45, 73.0, 74.45, 'ogee');
  topOf(p, -24.2, 20.6, northSlope.at(ROOF.slates), 24.6, 21.4, 19.4, 17.6);

  // The streets' gables, and the dormers high on the pavilions' roofs, alike on all three.
  const G = SMALL_GABLES;
  face(p, 0, PLANE.north, FACE_NORTH); streetGable(p, -G.northEast, [-35.46, -22.53], -STEP.corner, u0); streetGable(p, -G.northWest, [16.38, 29.27], u1, -PLANE.west);
  face(p, 0, PLANE.south, FACE_SOUTH); streetGable(p, G.southEast, [35.46, 22.53], STEP.southEast, STEP.corner);
  for (const [turn, c, d, k, out] of [[FACE_NORTH, -G.northEast, 30.1, 0.326, -1], [FACE_NORTH, -G.northWest, 30.1, 0.289, 1], [FACE_SOUTH, G.southEast, 29.9, 0.3385, 1]] as number[][]) {
    face(p, 0, 0, turn); const r: Slant = { at: (y) => d - (y - 67.5) * k };
    dormer(p, r, c, 0.84, 79.08, 80.55, 'hip', true); for (const v of [-2.74, 2.74]) dormer(p, r, c + v, 0.95, 74.75, 76.25, 'hip', true); for (const v of [-4.97, 4.97]) dormer(p, r, c + v, 1.15, 69.5, 71.15, 'ogee'); dormer(p, r, c + out * 6.45, 0.65, 70.0, 70.75, 'flat');
  }

  southRoof(p);
  for (const q of PLATFORMS) cresting(p, q);
  flatRoof(p); flags(p);
}
/** Above a long steep roof: the wide dark gutter, a band of low windows, a slope of bright glass, a terrace with a rail, more windows under a dark fascia. (Distances from the middle of the block.) */
function topOf(p: Parts, u0: number, u1: number, edge: number, wallAt: number, glassTop: number, flatTo: number, end: number) {
  const g = p.trim, y = ROOF.gutter, bright = 79.84, deck = 81.6, wallTop = 83.55; g.molding(u0, u1, [edge - 0.1, ROOF.slates - 0.05, edge + 0.16, ROOF.slates + 0.05, edge + 0.22, 77.75, edge + 0.4, 77.95, edge + 0.44, y, edge - 0.3, y + 0.05], C.copper, false); p.stone.floor(u0, u1, wallAt - 0.1, edge, y, C.roof);
  g.wall(u0, u1, y, bright, wallAt, C.verdigrisDeep); for (let i = 0, n = Math.round((u1 - u0) / 1.0); i < n; i++) { const u = u0 + (i + 0.5) * (u1 - u0) / n; p.glass.wall(u - 0.44, u + 0.44, y + 0.12, bright - 0.12, wallAt + 0.02, C.white, cell(CELL.drapes + (i * 7) % 4)); }
  p.glass.quad(u0, bright, wallAt, u1, bright, wallAt, u1, deck, glassTop, u0, deck, glassTop, C.white, [0.63, 0.005, 0.745, 0.245]); for (let u = u0; u < u1; u += 1.18) g.bar([u, bright, wallAt + 0.03, u, deck, glassTop + 0.03], 0.045, C.verdigris); g.box(u0, u1, bright - 0.08, bright + 0.06, wallAt - 0.05, wallAt + 0.1, C.verdigris);
  p.stone.floor(u0, u1, flatTo, glassTop, deck + 0.02, C.gravel); g.wall(u0, u1, deck, wallTop, flatTo, C.verdigrisDeep); for (let i = 0, n = Math.round((u1 - u0) / 1.5); i < n; i++) { const u = u0 + (i + 0.5) * (u1 - u0) / n; p.glass.wall(u - 0.62, u + 0.62, deck + 0.1, wallTop - 0.08, flatTo + 0.02, C.white, cell(CELL.pane + (i * 7) % 4)); }
  g.box(u0, u1, wallTop, ROOF.flat, flatTo - 0.3, flatTo + 0.22, C.metalDark, NO.back); g.quad(u0, ROOF.flat, flatTo + 0.22, u1, ROOF.flat, flatTo + 0.22, u1, ROOF.flat + 0.02, end, u0, ROOF.flat + 0.02, end, C.copperLight);
  g.box(u0, u1, deck + 0.95, deck + 1.0, glassTop - 0.1, glassTop - 0.06, C.metal, 0); for (let u = u0; u < u1; u += 1.9) g.bar([u, deck, glassTop - 0.08, u, deck + 0.97, glassTop - 0.08], 0.03, C.metal);
}

/** Three flagpoles on the corner platforms, each with its flag in the wind. */
function flags(p: Parts) {
  for (const [x, z] of POLES) { face(p, x, z, 2.5); const y = ROOF.flat; p.stone.lathe(0, 0, [0.13, y, 0.11, y + 7, 0.06, y + 13.4], 7, C.pole); p.gold.ball(0, y + 13.5, 0, 0.16, C.gilt, 6, 4); cloth(p.flag, 0.08, y + 13.1, 0, 3.6, 1.9); }
}
/** A flag flying from (u, y): `l` long, `h` high, with folds. */
export function cloth(m: Mesher, u: number, y: number, d: number, l: number, h: number) {
  const n = m.least ? 4 : 10, f = m.verts; for (let i = 0; i <= n; i++) for (const e of [0, 1]) { const s = i / n, a = Math.sin(s * 7) * 0.24 * s, k = Math.cos(s * 7) * 0.24 * 7 / l; m.vert(u + s * l * 0.94, y - e * h - s * s * 0.55, d + a, -k, 0, 1, C.white, s, 1 - e); } for (let i = 0; i < n; i++) { const a = f + i * 2; m.tri(a + 1, a + 3, a + 2); m.tri(a + 1, a + 2, a); }
}
