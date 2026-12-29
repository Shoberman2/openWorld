// The Plaza's ground floor, by the hotel's own drawings: piers on a rounded plinth, tall shop windows under flat arches,
// basement windows behind spiked railings, and the smaller doors with their iron canopies. (The two great doors: plaza-door.ts.)
import { AXIS, EAST_BAYS, EAST_CORNER, GROUND, NORTH, PLANE, PORCH, SOUTH, STEP, TALL, Y } from './plaza-facts.ts';
import { C, CELL, cell, lampAt } from './plaza-look.ts';
import { NO, shade, sweep, type Mesher, type Tint } from './plaza-mesher.ts';
import { EAST, NORTH as FACE_NORTH, SOUTH as FACE_SOUTH, arch, cartouche, console_, courses, disc, face, pane, panel, wall, type Hole, type Parts } from './plaza-parts.ts';

const F = PLANE.foot, G = GROUND, hole = (u: number, w: number, y0: number, y1: number, arch = false): Hole => ({ u, w, y0, y1, arch });
/** A pier's outline (d, y): block, rounded top, a smooth course, and then the wall itself. */
export const PLINTH = [0.34, -3, 0.34, 1.02, 0.41, 1.08, 0.43, 1.16, 0.4, 1.24, 0.3, G.sill, 0, G.sill + 0.02], PIER = [0.08, G.sill, 0.08, G.pier - 0.04, 0, G.pier];

/** Diamond-pattern paving, white and black. */
export function paving(p: Parts, u0: number, u1: number, d0: number, d1: number, y: number) {
  const s = 0.72, w = s * 1.6; p.stone.box(u0, u1, y - 0.5, y, d0, d1, C.checkA, NO.bottom | NO.back); const nu = Math.floor((u1 - u0) / w), nd = Math.floor((d1 - d0) / s);
  for (let i = 0; i < nu; i++) for (let j = 0; j < nd; j++) { const u = u0 + (u1 - u0 - nu * w) / 2 + (i + 0.5) * w, d = d0 + (d1 - d0 - nd * s) / 2 + (j + 0.5) * s; p.stone.quad(u - w / 2, y + 0.008, d, u, y + 0.008, d + s / 2, u + w / 2, y + 0.008, d, u, y + 0.008, d - s / 2, C.checkB); }
}
/** A flight of steps from `from` up to y, its foot at d1. */
export function steps(p: Parts, u0: number, u1: number, y: number, d0: number, d1: number, n: number, carpet?: [number, number], from = 0) {
  const h = (y - from) / n, s = (d1 - d0) / n;
  // (In the light copy a flight is one slope, with its carpet.)
  if (p.stone.least) { p.stone.quad(u0, from, d1, u1, from, d1, u1, y, d0 + s, u0, y, d0 + s, C.stone); if (carpet) p.trim.quad(carpet[0], from + 0.03, d1 + 0.02, carpet[1], from + 0.03, d1 + 0.02, carpet[1], y + 0.03, d0 + s, carpet[0], y + 0.03, d0 + s, C.red); return; }
  for (let i = 0; i < n; i++) { const a = from + i * h; p.stone.box(u0, u1, i ? a : a - 0.6, a + h, d0, d1 - i * s, C.stone, NO.back | NO.bottom); if (carpet) { p.trim.wall(carpet[0], carpet[1], a, a + h, d1 - i * s + 0.012, C.red); p.trim.floor(carpet[0], carpet[1], d1 - (i + 1) * s, d1 - i * s + 0.012, a + h + 0.012, C.red); } }
}
/** A bronze or gilt candelabrum with a ring of eight white globes and one above them. */
export function candelabrum(p: Parts, u: number, d: number, y: number, s = 1, t: Tint = C.bronze) {
  const g = p.gold; g.lathe(u, d, [0.34, 0, 0.36, 0.1, 0.22, 0.42, 0.15, 0.5, 0.17, 0.56, 0.1, 0.62, 0.17, 0.85, 0.16, 1.05, 0.08, 1.4, 0.12, 1.45, 0.09, 1.6, 0.12, 1.72, 0.08, 1.95, 0.18, 2.1, 0.07, 2.2, 0.12, 2.36, 0.06, 2.5].map((v, i) => (i % 2 ? y + v * s : v * s)), 7, t);
  for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2, low = k % 2, r = (low ? 0.52 : 0.4) * s, h = y + (low ? 2.28 : 2.42) * s, x = Math.sin(a), z = Math.cos(a); g.bar([u + x * 0.07 * s, y + 2.14 * s, d + z * 0.07 * s, u + x * r * 0.65, y + 2.08 * s, d + z * r * 0.65, u + x * r, h, d + z * r], 0.035 * s, t); p.globe.ball(u + x * r, h + 0.17 * s, d + z * r, 0.15 * s, C.white, 6, 4); }
  p.globe.ball(u, y + 2.78 * s, d, 0.16 * s, C.white, 6, 4); lampAt(p, u, y + 2.4 * s, d);
}
/** A gilt lantern on a scrolled arm, as they hang between the ground-floor windows. */
export function lantern(p: Parts, u: number, d: number, y: number) {
  const g = p.gold, c = d + 0.42; g.bar([u, y - 0.5, d, u, y - 0.62, d + 0.25, u, y - 0.45, c], 0.05, C.bronze); g.bar([u, y + 0.3, d, u, y + 0.34, c], 0.035, C.bronze);
  lampAt(p, u, y, c); g.lathe(u, c, [0, y - 0.62, 0.07, y - 0.52, 0.16, y - 0.42, 0.24, y - 0.4, 0.24, y - 0.33], 6, C.brass); g.lathe(u, c, [0.27, y + 0.32, 0.27, y + 0.4, 0.2, y + 0.48, 0.1, y + 0.56, 0.04, y + 0.6, 0.06, y + 0.64, 0, y + 0.68], 6, C.brass);
  p.globe.lathe(u, c, [0.2, y - 0.33, 0.22, y + 0.32], 6, C.white); for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; g.bar([u + Math.sin(a) * 0.23, y - 0.34, c + Math.cos(a) * 0.23, u + Math.sin(a) * 0.24, y + 0.34, c + Math.cos(a) * 0.24], 0.018, C.brass); }
}
/** Flowers in a box. */
export function flowers(p: Parts, u0: number, u1: number, y: number, d0: number, d1: number, box: Tint = C.dark, big = 1.25) {
  p.trim.box(u0, u1, y, y + 0.36, d0, d1, box, 0); const n = Math.max(2, Math.round((u1 - u0) / 0.42)); for (let i = 0; i < n; i++) { const u = u0 + (i + 0.5) * (u1 - u0) / n, q = Math.sin(i * 7.1 + u0); p.trim.ball(u, y + 0.3 + 0.2 * big, (d0 + d1) / 2 + q * 0.06, 0.25 * big, q > 0 ? C.leaf : C.green, 5, 3); if (i % 2) p.trim.ball(u + 0.14, y + 0.36 + 0.22 * big, d1 + 0.04, 0.1, C.flower, 4, 2); }
}

/** An iron canopy over a door: a flat curve with turned-up tips, scrolls around a medallion in its front, hung from the wall on two rods. `y`: its tips, `h`: how much higher its middle is. */
export function canopy(p: Parts, u: number, w: number, d: number, y: number, h: number, out: number, o: { board?: [number, number, number]; awning?: number; rods?: boolean } = {}) {
  const g = p.trim, ink = o.awning ? C.metalDark : C.iron, r = w / 2, R = (r * r + h * h) / (2 * h), n = 12, at = (x: number) => y + Math.sqrt(Math.max(0, R * R - x * x)) - (R - h), f = d + out;
  for (let i = 0; i < n; i++) {
    const a = -r + w * i / n, b = -r + w * (i + 1) / n, ya = at(a), yb = at(b);
    g.quad(u + a, ya + 0.07, f, u + b, yb + 0.07, f, u + b, yb + 0.07, d, u + a, ya + 0.07, d, C.metalDark); g.quad(u + a, ya, d, u + b, yb, d, u + b, yb, f, u + a, ya, f, C.iron);
    g.quad(u + a, ya - 0.05, f + 0.03, u + b, yb - 0.05, f + 0.03, u + b, yb + 0.1, f + 0.03, u + a, ya + 0.1, f + 0.03, C.iron);
    if (o.awning) g.quad(u + a, y, f - 0.04, u + b, y, f - 0.04, u + b, yb, f - 0.04, u + a, ya, f - 0.04, C.iron);
  }
  for (const s of [-1, 1]) {
    g.bar([u + s * (r - 0.12), y + 0.05, f, u + s * (r + 0.12), y + 0.02, f, u + s * (r + 0.26), y + 0.13, f], 0.05, C.iron);
    // Two scrolls on either side of the medallion, the outer one smaller.
    arch(g, u + s * r * 0.38, y + h * 0.36, h * 0.24, 0.05, f - 0.02, f + 0.02, ink, 8); disc(g, u + s * r * 0.38, y + h * 0.36, h * 0.1, f - 0.02, ink, 0.04, 7); g.bar([u + s * r * 0.24, y + h * 0.36, f, u + s * r * 0.2, y + h * 0.1, f, u + s * r * 0.52, y + h * 0.12, f, u + s * r * 0.62, y + h * 0.34, f, u + s * r * 0.72, y + h * 0.1, f], 0.03, ink); disc(g, u + s * r * 0.66, y + h * 0.2, h * 0.12, f - 0.02, ink, 0.04, 7);
    if (o.rods) { const x = u + s * r * 0.62; disc(g, x, y + h + 0.55, 0.15, d, C.iron, 0.1, 8); g.bar([x, y + h + 0.55, d + 0.05, u + s * r * 0.86, at(r * 0.86) + 0.08, f - 0.1], 0.025, C.iron); }
  }
  disc(g, u, y + h * 0.48, h * 0.45, f - 0.03, C.iron, 0.05, 14); arch(p.gold, u, y + h * 0.48, h * 0.36, 0.035, f + 0.02, f + 0.04, C.gilt, 10); disc(p.gold, u, y + h * 0.48, h * 0.16, f + 0.02, C.gilt, 0.03, 8);
  g.box(u - r, u + r, y - 0.07, y + 0.03, f - 0.05, f + 0.03, C.iron, 0); for (const s of [-1, 1]) g.box(u + s * r - 0.04, u + s * r + 0.04, y - 0.07, y + 0.05, d, f, C.iron, 0);
  if (o.awning) { g.box(u - r + 0.05, u + r - 0.05, y - o.awning, y - 0.05, f - 0.04, f + 0.01, C.iron, 0); for (const s of [-1, 1]) g.box(u + s * (r - 0.05) - 0.02, u + s * (r - 0.05) + 0.02, y - o.awning, y - 0.05, d, f, C.iron, 0); }
  if (o.board) { const [half, y0, y1] = o.board; g.box(u - half, u + half, y0, y1, d, f - 0.02, C.iron, NO.back); g.box(u - half - 0.12, u + half + 0.12, y1 - 0.08, y1, d, f + 0.04, C.iron, NO.back); }
  lampAt(p, u, y - 0.3, d + out * 0.5); for (let i = 0; i < 4; i++) p.globe.ball(u - r + (i + 0.5) * w / 4, Math.min(at(-r + (i + 0.5) * w / 4) - 0.08, o.board ? o.board[1] : 99), d + out * 0.6, 0.07, C.white, 4, 3);
}

/** What carries the smaller canopies: a post of black iron on a turned foot, standing on a stone base or held by the wall. */
function standard(p: Parts, u: number, d: number, y: number, top: number, stands: boolean) {
  if (stands) { p.stone.box(u - 0.36, u + 0.36, y, y + 0.14, d - 0.36, d + 0.36, C.stone, 0); p.stone.box(u - 0.28, u + 0.28, y + 0.14, y + 0.5, d - 0.28, d + 0.28, C.marble, 0); } else p.stone.lathe(u, d, [0, y, 0.1, y + 0.2, 0.2, y + 0.42, 0.24, y + 0.5], 7, C.stone);
  const b = y + 0.5; p.trim.lathe(u, d, [0.26, b, 0.27, b + 0.12, 0.16, b + 0.28, 0.21, b + 0.5, 0.1, b + 0.75, 0.14, b + 1.0, 0.08, b + 1.25, 0.1, b + 1.4, 0.05, b + 1.45, 0.05, top - 0.1], 7, C.iron); p.trim.ball(u, top - 0.1, d, 0.1, C.iron, 6, 4);
}

/** The openings of one front: a shop window (`area`: with a basement window below it), or a door that goes down to the street. */
interface Bay { u: number; w: number; kind: 'shop' | 'louvre' | 'open'; area?: boolean }
const flat = (m: Mesher, u0: number, u1: number, y0: number, y1: number, d: number, t: Tint) => wall(m, u0, u1, y0, y1, d, [], t);
const JAMB = 0.2, edge = (b: Bay, s: number) => b.u + s * (b.w / 2 + JAMB);
/** The wall of one stretch between u0 and u1, with its piers; between `p0` and `p1` they get their plinth here (a corner's is swept around it). */
function ground(p: Parts, u0: number, u1: number, d: number, bays: Bay[], p0 = u0, p1 = u1) {
  const m = p.stone, list = [...bays].sort((a, b) => a.u - b.u), far = m.least > 0;
  courses(m, u0, u1, G.pier, G.head, d, list.map((b) => hole(b.u, b.w + 2 * JAMB, G.pier, G.head)), C.marble, 0.52); flat(m, u0, u1, G.head, Y.ground, d, C.marble);
  const cuts = [p0, ...list.flatMap((b) => [edge(b, -1), edge(b, 1)]), p1];
  for (let i = 0; i < cuts.length; i += 2) if (cuts[i + 1] - cuts[i] > 0.05) { m.molding(cuts[i], cuts[i + 1], PLINTH.map((v, k) => (k % 2 ? v : v + d)), C.granite, true); m.molding(cuts[i], cuts[i + 1], PIER.map((v, k) => (k % 2 ? v : v + d)), C.marble, true); }
  for (const b of list) {
    const a = edge(b, -1), e = edge(b, 1), l = b.u - b.w / 2, r = b.u + b.w / 2;
    // The joints of the flat arch over it.
    if (!far && !(m.turn === FACE_NORTH && b.kind === 'open')) for (let i = 0; i < 6; i++) { const x = l + b.w * (i + 0.5) / 6, k = (x - b.u) * 0.2; m.quad(x - 0.018, G.top, d + 0.006, x + 0.018, G.top, d + 0.006, x + k + 0.018, Y.ground, d + 0.006, x + k - 0.018, Y.ground, d + 0.006, shade(C.marble, 0.68)); }
    if (b.kind === 'open') continue;
    flat(m, a, l, G.sill, G.head, d, C.marble); flat(m, r, e, G.sill, G.head, d, C.marble); flat(m, l, r, G.top, G.head, d, C.marble);
    if (b.kind === 'shop') pane(p, hole(b.u, b.w, G.sill, G.top), d, 0.4, 'shop', C.marble);
    else { pane(p, hole(b.u, b.w, G.sill, 4.78), d, 0.4, CELL.shutter, C.marble); pane(p, hole(b.u, b.w, 4.78, G.top), d, 0.4, CELL.pane, C.marble); }
    p.trim.box(l, r, 4.74, 5.0, d - 0.4, d - 0.24, C.wood, NO.back);
    // Under it a flat course, and the basement's window behind iron spikes.
    m.box(a, e, b.area ? 0.62 : -3, G.sill, d - 0.4, d + 0.2, b.area ? C.granite : C.marble, NO.back); if (!b.area) continue;
    p.trim.wall(a, e, -0.4, 0.62, d, C.metalDark); m.box(a, e, -3, -0.3, d, d + 0.3, C.granite, NO.back | NO.bottom); if (far) continue;
    for (const y of [-0.28, 0.12]) p.trim.box(l + 0.02, r - 0.02, y, y + 0.06, d + 0.22, d + 0.27, C.iron, NO.back);
    for (let i = 0; i < 15; i++) { const x = l + 0.06 + (b.w - 0.12) * i / 14; p.trim.wall(x - 0.016, x + 0.016, -0.28, 0.38, d + 0.275, C.iron); p.trim.tri3(x - 0.032, 0.36, d + 0.275, x + 0.032, 0.36, d + 0.275, x, 0.48, d + 0.275, C.iron); if (i < 14) { const c = x + (b.w - 0.12) / 28; p.trim.quad(c, -0.2, d + 0.272, c + 0.055, -0.07, d + 0.272, c, 0.08, d + 0.272, c - 0.055, -0.07, d + 0.272, C.iron); } }
  }
}
/** The shelf on a carved band over a door or a window: `y` is the shelf's top. */
function shelf(p: Parts, u: number, half: number, d: number, y: number, band = 0.4, t: Tint = C.stone) {
  const m = p.stone; m.molding(u - half, u + half, [d, y - 0.46, d + 0.08, y - 0.42, d + 0.14, y - 0.28, d + 0.32, y - 0.16, d + 0.34, y - 0.04, d, y], C.worn, true); if (!band) return;
  m.box(u - half + 0.22, u + half - 0.22, y - 0.46 - band, y - 0.46, d - 0.4, d + 0.02, t, NO.back); for (const s of [-1, 1]) console_(m, u + s * (half - 0.3), 0.22, y - 0.46 - band, y - 0.4, 0.12, d, C.worn);
  const c = y - 0.46 - band / 2; m.plate([u - 0.17, c, u, c - 0.15, u + 0.17, c, u, c + 0.15], d + 0.02, d + 0.06, C.worn);
}
const doorOf = (p: Parts, u: number, w: number, y0: number, y1: number, d: number) => { p.glass.wall(u - w / 2, u + w / 2, y0, y1, d, C.white, cell(CELL.bronzeDoor)); p.trim.box(u - w / 2 - 0.1, u - w / 2, y0, y1 + 0.1, d - 0.02, d + 0.1, C.bronze, NO.back); p.trim.box(u + w / 2, u + w / 2 + 0.1, y0, y1 + 0.1, d - 0.02, d + 0.1, C.bronze, NO.back); p.trim.box(u - w / 2, u + w / 2, y1, y1 + 0.1, d - 0.02, d + 0.1, C.bronze, NO.back); };

const A = -AXIS, near = (s: number) => EAST_BAYS.map((v) => A + s * v);
/** Fifth Avenue, on both sides of the portico: four shop windows and, next to the columns, a door. */
function eastGround(p: Parts) {
  face(p, PLANE.east, 0, EAST); const m = p.stone, d = F;
  for (const s of [-1, 1]) {
    const [door, ...rest] = near(s), bays: Bay[] = [{ u: door, w: 2.1, kind: 'open' }, ...[...rest, A + s * EAST_CORNER].map((u): Bay => ({ u, w: 2.1, kind: 'shop', area: true }))], last = bays[bays.length - 1];
    const [u0, u1] = s < 0 ? [-29.4, -STEP.mid[1]] : [-STEP.mid[0], 29.6]; ground(p, u0, u1, d, bays, s < 0 ? edge(last, -1) : u0, s < 0 ? u1 : edge(last, 1));
    const l = door - 1.05, r = door + 1.05, k = d - 0.42; for (const [a, b] of [[l - JAMB, l], [r, r + JAMB]]) flat(m, a, b, s < 0 ? 0.63 : -3, G.head, d, C.marble); flat(m, l, r, G.top, G.head, d, C.marble);
    pane(p, hole(door, 2.1, 5.0, G.top), d, 0.35, s < 0 ? CELL.shutter : CELL.mezz, C.marble); shelf(p, door, 1.3, d, 4.98, 0.36, C.bronze);
    for (const q of [l, r]) { const y0 = s < 0 ? 0.63 : -0.6; if (q === l) m.quad(q, y0, d, q, y0, k, q, 4.16, k, q, 4.16, d, C.marble); else m.quad(q, y0, k, q, y0, d, q, 4.16, d, q, 4.16, k, C.marble); }
    if (s < 0) {
      // Up five steps: bronze doors, a pane of glass and two panels over them.
      p.trim.wall(l, r, 0.63, 4.16, k, C.bronze); doorOf(p, door, 1.85, 0.63, 2.78, k + 0.02); p.glass.wall(l + 0.1, r - 0.1, 2.9, 3.48, k + 0.02, C.white, cell(CELL.pane)); for (const q of [-1, 1]) panel(p.gold, door + q * 0.5 - 0.44, door + q * 0.5 + 0.44, 3.62, 4.02, k + 0.02, C.brass, 0.04, 0.03);
      m.floor(l - JAMB, r + JAMB, k, d + 0.3, 0.63, C.stone); steps(p, door - 1.46, door + 1.3, 0.63, d - 0.1, d + 1.75, 6, undefined, -0.5); m.box(door - 2.16, door - 1.46, -3, 0.5, d, d + 1.75, C.granite, NO.back | NO.bottom); m.box(door - 2.24, door - 1.42, 0.5, 0.64, d, d + 1.82, C.stone, NO.back);
    } else {
      // At the sidewalk: glazed doors under a tall grille.
      p.trim.wall(l, r, -3, 4.16, k, C.bronze); doorOf(p, door, 1.8, -0.55, 1.42, k + 0.02); p.glass.wall(l + 0.04, r - 0.04, 1.62, 4.1, k + 0.03, C.white, cell(CELL.lattice)); m.box(door + 1.52, door + 2.2, -3, 0.45, d, d + 1.2, C.granite, NO.back | NO.bottom); m.box(door + 1.46, door + 2.26, 0.45, 0.6, d, d + 1.26, C.stone, NO.back);
    }
  }
}
/** Central Park South: the pavilion by Fifth Avenue, what the porch leaves of the middle, and the west pavilion. */
function northGround(p: Parts) {
  const m = p.stone, nu = (x: number) => -x, N0 = -PLANE.north, N1 = -PLANE.northMid, N2 = -PLANE.northWest; face(p, 0, 0, FACE_NORTH);
  const east = [...NORTH.east, NORTH.corner].map((x): Bay => ({ u: nu(x), w: 2.1, kind: 'shop', area: true })), first = Math.min(...east.map((b) => edge(b, -1)));
  ground(p, nu(41.35), nu(STEP.northEast), N0 + F, east, first);
  // On either side of the porch a door under a canopy, and a window over it.
  const [a, b] = G.canopies.map(nu), d = N1 + F; ground(p, nu(STEP.northEast), nu(PORCH.x1), d, [{ u: a, w: 1.6, kind: 'open' }]); ground(p, nu(PORCH.x0), nu(STEP.northInner), d, [{ u: b, w: 1.6, kind: 'open' }]);
  for (const u of [a, b]) {
    const l = u - 0.8, r = u + 0.8, k = d - 0.35, food = u === a; flat(m, l - JAMB, l, -3, G.head, d, C.marble); flat(m, r, r + JAMB, -3, G.head, d, C.marble); flat(m, l, r, 6.77, G.head, d, C.marble); flat(m, l, r, 3.4, food ? 4.8 : 5.0, d, C.marble);
    pane(p, hole(u, 1.6, food ? 4.8 : 5.0, 6.77), d, 0.3, food ? CELL.grille : CELL.mezz, C.marble); m.molding(u - 0.98, u + 0.98, [d, 4.52, d + 0.06, 4.55, d + 0.2, 4.7, d + 0.2, 4.79, d, 4.82], C.worn, true);
    p.trim.wall(l, r, -3, 3.4, k, C.bronze); p.glass.wall(l + 0.05, r - 0.05, 2.28, 3.36, k + 0.02, C.white, cell(CELL.grille)); doorOf(p, u, 1.4, food ? -0.5 : -0.12, 2.12, k + 0.02);
    for (const [q, s] of [[l, 1], [r, -1]]) if (s > 0) m.quad(q, -0.6, d, q, -0.6, k, q, 3.4, k, q, 3.4, d, C.marble); else m.quad(q, -0.6, k, q, -0.6, d, q, 3.4, d, q, 3.4, k, C.marble);
    canopy(p, u, 4.5, d, 3.5, 1.02, 2.6, { rods: true, awning: food ? 0.62 : 0 });
    if (food) {
      // The Food Hall's black vestibule, and the brass rails beside it.
      const v = d + 1.35; p.trim.box(u - 1.1, u + 1.1, -0.65, 2.0, d, v, C.iron, NO.back); p.trim.box(u - 1.2, u + 1.2, 2.0, 2.2, d, v + 0.1, C.metalDark, NO.back); p.glass.wall(u - 0.72, u + 0.72, -0.4, 1.78, v + 0.015, C.white, cell(CELL.pane)); for (const q of [-1, 1]) panel(p.trim, u + q * 0.9 - 0.13, u + q * 0.9 + 0.13, -0.3, 1.7, v, C.metalDark, 0.04, 0.03);
      for (const [q0, q1] of [[u - 2.05, u - 1.25], [u + 1.25, u + 2.05]]) { const g = p.gold, z = v + 0.05; for (const q of [q0, q1]) { g.lathe(q, z, [0.07, -0.6, 0.07, -0.5, 0.04, -0.42, 0.04, 0.42, 0.07, 0.5, 0.05, 0.58, 0.08, 0.68, 0, 0.76], 6, C.brass); } for (const y of [-0.28, 0.42]) g.bar([q0, y, z, q1, y, z], 0.03, C.brass); for (const q of [0.3, 0.7]) { const x = q0 + (q1 - q0) * q; g.plate([x, -0.25, x + 0.09, 0.07, x, 0.4, x - 0.09, 0.07], z - 0.02, z + 0.02, C.brass); } }
    }
  }
  // The quiet bay: two small windows with a shelf between them.
  const lone = nu(NORTH.single), q = N2 + F; ground(p, nu(STEP.northInner), nu(STEP.northWest), q, [{ u: lone, w: 1.1, kind: 'open' }]);
  for (const [x0, x1] of [[lone - 0.75, lone - 0.55], [lone + 0.55, lone + 0.75]]) flat(m, x0, x1, G.sill, G.head, q, C.marble); flat(m, lone - 0.55, lone + 0.55, 6.76, G.head, q, C.marble); flat(m, lone - 0.55, lone + 0.55, 4.15, 4.85, q, C.marble); m.box(lone - 0.75, lone + 0.75, -3, G.sill, q - 0.3, q + 0.08, C.marble, NO.back); flat(m, lone - 0.55, lone + 0.55, 3.55, 3.7, q, C.marble);
  pane(p, hole(lone, 1.1, 1.25, 3.55), q, 0.3, 'sash', C.marble); p.trim.wall(lone - 0.5, lone + 0.5, 3.7, 4.15, q - 0.05, C.metalDark); pane(p, hole(lone, 1.1, 4.85, 6.76), q, 0.3, 'sash', C.marble); shelf(p, lone, 0.75, q, 4.72, 0);
  // The west pavilion: a door up three steps, then four windows in two parts.
  const w = N0 + F, dx = nu(TALL.door), at = TALL.low.map(nu), wide = (i: number) => (i === at.length - 1 ? 1.58 : 2.12), u1 = nu(PLANE.west);
  ground(p, nu(STEP.northWest), u1, w, [{ u: dx, w: 1.58, kind: 'open' }, ...at.map((u, i): Bay => ({ u, w: wide(i), kind: 'open' }))]);
  at.forEach((u, i) => {
    const h = wide(i) / 2; for (const [x0, x1] of [[u - h - JAMB, u - h], [u + h, u + h + JAMB]]) flat(m, x0, x1, G.sill - 0.05, G.head, w, C.marble); flat(m, u - h, u + h, 6.74, G.head, w, C.marble); flat(m, u - h, u + h, 4.7, 4.92, w, C.marble); m.box(u - h - JAMB, u + h + JAMB, -3, 1.24, w - 0.3, w + 0.1, C.marble, NO.back);
    pane(p, hole(u, 2 * h, 1.24, 4.06), w, 0.32, CELL.mezz, C.marble); pane(p, hole(u, 2 * h, 4.92, 6.74), w, 0.3, CELL.mezz, C.marble); shelf(p, u, h + 0.2, w, 4.76, 0.24);
  });
  const l = dx - 0.79, r = dx + 0.79, k = w - 0.42; for (const [x0, x1] of [[l - JAMB, l], [r, r + JAMB]]) flat(m, x0, x1, -3, G.head, w, C.marble); flat(m, l, r, 6.76, G.head, w, C.marble); flat(m, l, r, 3.9, 5.43, w, C.marble); pane(p, hole(dx, 1.58, 5.43, 6.76), w, 0.3, CELL.mezz, C.marble);
  m.quad(l, 0.63, w, l, 0.63, k, l, 3.9, k, l, 3.9, w, C.marble); m.quad(r, 0.63, k, r, 0.63, w, r, 3.9, w, r, 3.9, k, C.marble); m.quad(l, 3.9, k, r, 3.9, k, r, 3.9, w, l, 3.9, w, C.stone);
  p.trim.wall(l, r, 0.63, 3.9, k, C.bronze); p.glass.wall(l + 0.04, r - 0.04, 2.92, 3.86, k + 0.02, C.white, cell(CELL.pane)); doorOf(p, dx, 1.4, 0.63, 2.78, k + 0.02); m.floor(l - JAMB, r + JAMB, k, w, 0.63, C.stone); steps(p, dx - 0.98, dx + 0.98, 0.63, w - 0.05, w + 1.2, 4, undefined, -0.12);
  canopy(p, dx, 3.0, w, 4.2, 0.95, 1.7, { board: [1.79, 3.78, 4.22] }); for (const s of [-1, 1]) standard(p, dx + s * 1.61, w + 0.24, 1.3, 3.8, false);
}
/** 58th Street east of the annex: the pavilion's five windows, a louvre, the arched door up five steps, and one more window. */
function southGround(p: Parts) {
  const m = p.stone; face(p, 0, 0, FACE_SOUTH); const S0 = PLANE.south + F, S1 = PLANE.southMid + F, D = SOUTH.pair, [louvre, plain] = SOUTH.single;
  const east = [...SOUTH.east, SOUTH.corner].map((u, i): Bay => ({ u, w: 2.1, kind: i === SOUTH.east.length - 1 ? 'louvre' : 'shop', area: true })); ground(p, STEP.southEast, 41.35, S0, east, STEP.southEast, Math.max(...east.map((b) => edge(b, 1))));
  ground(p, STEP.annex, D - 2.65, S1, [{ u: plain, w: 2.1, kind: 'shop' }]); ground(p, D + 2.65, STEP.southEast, S1, [{ u: louvre, w: 2.1, kind: 'louvre', area: true }]);
  // The door: a round arch in a raised frame, on scrolled brackets.
  const arch0 = hole(D, 2.5, 0.75, 6.9, true); flat(m, D - 2.65, D + 2.65, -3, 0.75, S1, C.marble); wall(m, D - 2.65, D + 2.65, 6.88, Y.ground, S1, [arch0], C.marble); courses(m, D - 2.65, D + 2.65, 0.75, 6.88, S1, [arch0], C.marble);
  pane(p, arch0, S1, 0.6, CELL.pane, C.marble); p.trim.wall(D - 1.1, D + 1.1, 0.75, 4.1, S1 - 0.55, C.bronze); p.glass.wall(D - 1.0, D + 1.0, 3.12, 4.0, S1 - 0.53, C.white, cell(CELL.pane)); doorOf(p, D, 1.9, 0.75, 2.95, S1 - 0.53);
  arch(m, D, 6.9 - 1.25, 1.25, 0.3, S1, S1 + 0.12, C.stone, 12); cartouche(m, D, 7.05, 0.36, S1 + 0.1, C.stone);
  for (const s of [-1, 1]) { console_(m, D + s * 2.15, 0.6, 5.5, 7.2, 0.5, S1, C.stone); m.box(D + s * 1.75 - 0.25, D + s * 1.75 + 0.25, 0.75, 5.6, S1, S1 + 0.1, C.stone); m.box(D + s * 2.17 - 0.48, D + s * 2.17 + 0.48, -3, 0.75, S1, S1 + 1.2, C.granite, NO.back | NO.bottom); standard(p, D + s * 2.17, S1 + 0.75, 0.75, 4.1, true); }
  canopy(p, D, 4.3, S1, 4.15, 1.1, 2.6, { rods: true }); steps(p, D - 1.69, D + 1.69, 0.75, S1 - 0.6, S1 + 1.7, 6, undefined, -0.32);
}
/** The plinths that run around the two round corners, from the last window of one street to the first of the next. */
function corners(p: Parts, paths: number[][]) { for (const path of paths) { sweep(p.stone, path, PLINTH, C.granite, false, true); sweep(p.stone, path, PIER, C.marble, false, true); } }

export function groundFloor(p: Parts, round: [number[], number[]]) {
  eastGround(p); northGround(p); southGround(p);
  const out = EAST_CORNER + 1.05 + JAMB, x = NORTH.corner + 1.05 + JAMB, s = SOUTH.corner + 1.05 + JAMB, E = PLANE.east + F;
  corners(p, [[s, PLANE.south + F, ...round[0], E, AXIS + out], [E, AXIS - out, ...round[1], x, PLANE.north - F]]);
  // Lanterns between the windows, one more on each round corner, and flowers on the sills.
  face(p, PLANE.east, 0, EAST); const outer = [...EAST_BAYS, EAST_CORNER]; for (const q of [-1, 1]) { for (let i = 0; i + 1 < outer.length; i++) lantern(p, A + q * (outer[i] + outer[i + 1]) / 2, F, G.lanterns.east); for (const v of outer.slice(1)) flowers(p, A + q * v - 1.0, A + q * v + 1.0, G.sill, F - 0.05, F + 0.3); }
  face(p, 0, 0, FACE_NORTH); const N0 = -PLANE.north + F, e = [...NORTH.east, NORTH.corner].sort((a, b) => a - b);
  for (let i = 0; i + 1 < e.length; i++) lantern(p, -(e[i] + e[i + 1]) / 2, N0, G.lanterns.north); lantern(p, -20.4, N0, G.lanterns.north); for (const v of e) flowers(p, -v - 1.0, -v + 1.0, G.sill, N0 - 0.05, N0 + 0.3);
  for (const v of [8.95, 12.1]) lantern(p, v, -PLANE.northWest + F, G.lanterns.north); for (const v of TALL.lanterns) lantern(p, -v, N0, G.lanterns.north);
  face(p, 0, 0, FACE_SOUTH); for (const v of SOUTH.lanterns) lantern(p, v, PLANE.south + F, G.lanterns.south); for (const v of [...SOUTH.east.slice(0, -1), SOUTH.corner]) flowers(p, v - 1.0, v + 1.0, G.sill, PLANE.south + F - 0.05, PLANE.south + F + 0.3);
  for (const [z, turn, y] of [[29.5, Math.PI / 4, G.lanterns.south], [-29.7, Math.PI * 0.75, G.lanterns.north]]) { face(p, 41.45, z, turn); lantern(p, 0, 1, y); }
}
