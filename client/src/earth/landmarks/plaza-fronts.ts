// The Plaza's walls: the three stone floors, ten floors of glazed brick, the big balcony with its brackets, the loggia
// and the arcade, the corner turrets, the annex on 58th Street, and the plain walls around the court.
import { ARCADE, AXIS, EAST_BAYS, EAST_CORNER, EAST_PAIRS, EAST_SINGLES, EAST_SLIT, HIGH, LOGGIA, NORTH, PAIR, PLANE, PORCH, PORTICO, ROOF, SOUTH, STEP, TALL, TURRET, WING, Y, rowOf } from './plaza-facts.ts';
import { C, CELL, cell } from './plaza-look.ts';
import { NO, shade, sweep, type Mesher, type Tint } from './plaza-mesher.ts';
import { groundFloor } from './plaza-base.ts';
import { EAST, NORTH as FACE_NORTH, SOUTH as FACE_SOUTH, WEST, arch, balcony, balusters, cartouche, console_, courses, dentils, disc, face, frame, garlands, panel, pane, swag, wall, type Hole, type Parts } from './plaza-parts.ts';

const hole = (u: number, w: number, y0: number, y1: number, arch = false): Hole => ({ u, w, y0, y1, arch });
const W = 1.26, SLIT = 0.55, F = PLANE.foot;
const BRICK_FLOORS = [4, 5, 6, 7, 8, 9, 10, 11];

/** Outlines (d, y) of the moldings that run around the building. */
const PROFILE = {
  base: [0, 7.3, 0.07, 7.36, 0.07, 7.52, 0.03, 7.58, 0.03, 8.32, 0.12, 8.38, 0.12, 8.56, 0.46, 8.78, 0.52, 9.04, 0, 9.18],
  string: [0, 12.82, 0.09, 12.87, 0.09, 13.4, 0.03, 13.46, 0.03, 13.62, 0.14, 13.72, 0.22, 13.94, 0.22, 14.06, 0, 14.12],
  cornice: [0, 16.95, 0.05, 17.0, 0.05, 17.36, 0.14, 17.42, 0.14, 17.62, 0.5, 17.82, 0.6, 18.06, 0.6, 18.18, -0.21, 18.3],
  ledge: [0, 55.0, 0.14, 55.06, 0.24, 55.28, 0.24, 55.36, 0, 55.42],
  dentil: [0, 50.78, 0.05, 50.8, 0.05, 51.16, 0.14, 51.22, 0.14, 51.36, 0, 51.4],
  ledge15: [0, 57.9, 0.12, 57.95, 0.24, 58.1, 0.35, 58.2, 0.35, 58.42, 0, 58.5],
  green: [0, 65.4, 0.12, 65.45, 0.3, 65.6, 0.46, 65.72, 0.46, 65.88, 0, 65.95],
  green2: [0, 68.52, 0.14, 68.58, 0.34, 68.68, 0.62, 68.8, 0.62, 68.95, 0, 69.05],
  rope: [0, 64.86, 0.08, 64.9, 0.08, 65.02, 0, 65.06],
};

/** The outline of the lower floors, walking so that the wall's u runs forward: along 58th Street, up Fifth Avenue, back along the park. */
const corner = (north: boolean) => {
  // Where two fronts meet stands a round pillar in a notch, under the turret.
  const cx = 41.45, cz = north ? -29.7 : 29.5, out: number[] = [];
  for (let i = 0; i <= 6; i++) { const a = (6 + 78 * i / 6) * Math.PI / 180; out.push(north ? cx + Math.cos(a) : cx + Math.sin(a), north ? cz - Math.sin(a) : cz + Math.cos(a)); }
  return out;
};
const E = PLANE.east + F, N = PLANE.north - F, S = PLANE.south + F;
const south = [PLANE.annexWest, PLANE.annex + F, STEP.annex, PLANE.annex + F, STEP.annex, PLANE.southMid + F, STEP.southEast, PLANE.southMid + F, STEP.southEast, S, 41.35, S, 41.35, 30.48, ...corner(false), 42.43, 29.4, E, 29.4];
const north = [E, -29.6, 42.43, -29.6, ...corner(true), 41.35, -30.68, 41.35, N, STEP.northEast, N, STEP.northEast, PLANE.northMid - F, STEP.northInner, PLANE.northMid - F, STEP.northInner, PLANE.northWest - F, STEP.northWest, PLANE.northWest - F, STEP.northWest, N, PLANE.west, N];
const middle = [E, STEP.mid[1], PLANE.eastMid + F, STEP.mid[1], PLANE.eastMid + F, STEP.mid[0], E, STEP.mid[0]];
export const LOWER = [...south, ...middle, ...north];

/** The narrow faces where one stretch of the lower floors stands before the next. */
function returns(p: Parts) {
  p.stone.at(0, 0, 0); const o = LOWER;
  for (let i = 0; i + 3 < o.length; i += 2) {
    const [ax, az, bx, bz] = o.slice(i, i + 4), l = Math.hypot(bx - ax, bz - az), notch = l < 0.35 && l > 0.05 && ax !== bx && az !== bz;
    // The long fronts are laid in courses by themselves.
    if (l > 2 || (l < 0.01) || notch) continue;
    p.stone.quad(ax, -3, az, bx, -3, bz, bx, 18.3, bz, ax, 18.3, az, C.marble);
  }
}
export function lowerFloors(p: Parts) {
  const m = p.stone; returns(p);
  // The cornices stop where the porch and the portico stand against the wall.
  const [pa, pb] = [AXIS + PORTICO.half, AXIS - PORTICO.half];
  sweep(m, [...south, E, pa], PROFILE.base, C.worn);
  const cut = north.findIndex((v, i) => i % 2 === 0 && i > 0 && v === STEP.northEast && north[i + 1] === PLANE.northMid - F);
  const eastPart = [...north.slice(0, cut + 2), PORCH.x1 - 0.1, PLANE.northMid - F], westPart = [PORCH.x0 + 0.1, PLANE.northMid - F, ...north.slice(cut + 2)];
  for (const path of [[E, pb, ...eastPart], westPart]) sweep(m, path, PROFILE.base, C.worn);
  // The belt under the third floor stops at the pavilions: between them the pilasters run through.
  const [m0, m1] = STEP.mid, In = PLANE.eastMid + F; for (const path of [[...LOWER.slice(4, south.length), E, m1, In, m1], [In, m0, E, m0, ...north]]) sweep(m, path, PROFILE.string, C.worn);
  sweep(m, LOWER.slice(4), PROFILE.cornice, C.worn);
  // The round corner pillars, course by course.
  for (const nn of [false, true]) {
    face(p, 41.45, nn ? -29.7 : 29.5, nn ? Math.PI * 0.75 : Math.PI * 0.25);
    const pr: number[] = [];
    for (const [a, b, n] of [[Y.plinth, Y.ground, 11], [Y.base, 12.82, 7]] as const) for (let i = 0; i < n; i++) { const h = (b - a) / n, y = a + i * h; pr.push(0.94, y, 1, y + 0.05, 1, y + h - 0.05, 0.94, y + h); }
    pr.push(0.98, 14.12, 0.98, 17);
    m.lathe(0, 0, pr, 6, C.marble, -0.93, 0.93);
  }
  groundFloor(p, [[41.35, S, 41.35, 30.48, ...corner(false), 42.43, 29.4, E, 29.4], [E, -29.6, 42.43, -29.6, ...corner(true), 41.35, -30.68, 41.35, N]]);
}

interface Low { u0: number; u1: number; bays: number[]; corner?: number; d: number; plain?: boolean; slits?: number[] }
/** The rusticated second floor and the smooth third, of one stretch of wall. Everything `d` out from the frame. */
function low(p: Parts, o: Low) {
  const all = o.corner === undefined ? o.bays : [...o.bays, o.corner], m = p.stone, { d } = o;
  const second = all.map((u) => hole(u, u === o.corner ? 1.35 : 1.55, ...rows.second)), third = all.map((u) => hole(u, u === o.corner ? 1.35 : 1.5, ...rows.third));
  const slit2 = (o.slits ?? []).map((u) => hole(u, 0.6, 14.8, 16.4));
  courses(m, o.u0, o.u1, Y.base, 12.82, d, second, C.marble, 0.5);
  for (const h of second) { pane(p, h, d, 0.3, 'sash', C.marble); m.box(h.u - h.w / 2 - 0.16, h.u - h.w / 2, h.y0, h.y1 + 0.1, d, d + 0.06, C.stone); m.box(h.u + h.w / 2, h.u + h.w / 2 + 0.16, h.y0, h.y1 + 0.1, d, d + 0.06, C.stone); }
  wall(m, o.u0, o.u1, 14.1, 17, d, [...third, ...slit2], C.marble);
  for (const h of slit2) pane(p, h, d, 0.25, 'pane', C.marble);
  for (const h of third) {
    pane(p, h, d, 0.3, 'sash', C.marble);
    if (o.plain) { m.box(h.u - h.w / 2 - 0.14, h.u + h.w / 2 + 0.14, h.y1, h.y1 + 0.16, d, d + 0.07, C.stone); continue; }
    // Flat strips beside each window and a hood on them; a balcony before all but the corner one.
    for (const s of [-1, 1]) m.box(h.u + s * (h.w / 2 + 0.24) - 0.13, h.u + s * (h.w / 2 + 0.24) + 0.13, 14.1, 16.95, d, d + 0.09, C.stone);
    m.box(h.u - h.w / 2 - 0.42, h.u + h.w / 2 + 0.42, h.y1 + 0.12, h.y1 + 0.24, d, d + 0.13, C.stone);
    if (h.u !== o.corner) balcony(m, h.u, 13.6, 1.25, 0.78, d, C.stone, 0.42, 0.84);
  }
  dentils(m, o.u0 + 0.1, o.u1 - 0.1, 17.44, 17.62, d + 0.14, 0.13, C.stone); dentils(m, o.u0 + 0.1, o.u1 - 0.1, 8.5, 8.68, d + 0.12, 0.14, C.stone);
}
const rows = { second: Y.second as [number, number], third: Y.third as [number, number] };

interface High { u0: number; u1: number; bays: number[]; slits?: { u: number; floors: number[] }[]; green?: number[]; top: number; shields?: boolean; low?: boolean; t?: Tint; bare?: boolean }
/** A pavilion's brick floors up to the first copper cornice: framed windows, balconies on the twelfth floor, brackets and garlands, panels and shields. */
function high(p: Parts, o: High) {
  const b = p.brick, m = p.stone, t = o.t ?? C.brick, { u0, u1 } = o;
  const at = (f: number) => [...o.bays.map((u) => hole(u, W, ...rowOf(f))), ...(o.slits ?? []).filter((s) => s.floors.includes(f)).map((s) => hole(s.u, SLIT, rowOf(f)[0] + 0.5, rowOf(f)[1] - 0.15))];
  wall(b, u0, u1, 18.25, 50.8, 0, BRICK_FLOORS.flatMap(at), t);
  for (const f of BRICK_FLOORS) for (const h of at(f)) { const s = h.w < 1; pane(p, h, 0, 0.28, s ? 'pane' : 'sash'); if (f === 4 && !s) { m.box(h.u - 0.83, h.u - 0.68, h.y0, h.y1, 0, 0.07, C.terra); m.box(h.u + 0.68, h.u + 0.83, h.y0, h.y1, 0, 0.07, C.terra); m.box(h.u - 0.95, h.u + 0.95, h.y1, h.y1 + 0.2, 0, 0.09, C.terra); } else frame(m, h, 0, C.terra, !s); if (s) m.lathe(h.u, 0.02, [0, h.y1 + 0.2, 0.3, h.y1 + 0.22, 0.26, h.y1 + 0.34, 0.1, h.y1 + 0.46, 0, h.y1 + 0.5], 6, C.terra, -1.5, 1.5); }
  // Twelfth floor.
  const twelve = at(12), slim = (h: Hole) => h.w < 1;
  wall(b, u0, u1, 51.36, 53.95, 0, twelve, t);
  for (const h of twelve) { pane(p, h, 0, 0.28, slim(h) ? 'pane' : 'sash'); if (!slim(h) && !o.bare) balcony(m, h.u, 51.62, 1.02, 0.85, 0, C.terra); }
  band(p, u0, u1, o.bays);
  // Thirteenth: panels between the windows, a shield at each end.
  const thirteen = at(13); wall(m, u0, u1, 55.4, 57.4, 0, thirteen, C.terra);
  for (const h of thirteen) pane(p, h, 0, 0.26, slim(h) ? 'pane' : 'sash');
  const s = [...o.bays].sort((a, c) => a - c);
  for (let i = 0; i + 1 < s.length; i++) if (!(o.slits ?? []).some((q) => q.u > s[i] && q.u < s[i + 1])) panel(m, s[i] + 0.95, s[i + 1] - 0.95, 55.65, 57.0, 0, C.stone);
  if (o.shields !== false) { cartouche(m, (u0 + s[0] - W / 2) / 2, 56.35, 0.62, 0, C.stone); cartouche(m, (u1 + s[s.length - 1] + W / 2) / 2, 56.35, 0.62, 0, C.stone); }
  // Two floors above the ledge.
  const up = [...at(14), ...at(15)]; wall(b, u0, u1, 57.4, 65.5, 0, up, t);
  for (const h of up) {
    pane(p, h, 0, 0.28, slim(h) ? 'pane' : 'sash'); if (slim(h)) { m.box(h.u - 0.42, h.u + 0.42, h.y0 - 0.14, h.y0, 0, 0.14, C.terra); continue; }
    if (h.y0 < 61) continue;
    m.box(h.u - 0.98, h.u + 0.98, h.y0 - 0.17, h.y0, 0, 0.32, C.terra); console_(m, h.u - 0.8, 0.22, h.y0 - 0.55, h.y0 - 0.17, 0.26, 0, C.terra); console_(m, h.u + 0.8, 0.22, h.y0 - 0.55, h.y0 - 0.17, 0.26, 0, C.terra);
    m.plate([h.u, h.y0 - 0.86, h.u + 0.28, h.y0 - 0.62, h.u, h.y0 - 0.38, h.u - 0.28, h.y0 - 0.62], 0, 0.05, C.stone);
    for (let i = -2; i <= 2; i++) m.box(h.u + i * 0.27 - 0.1, h.u + i * 0.27 + 0.1, h.y1 + 0.02, h.y1 + (i ? 0.36 : 0.46), 0, 0.06, C.terra);
    if (o.green?.includes(h.u)) ironBalcony(p.trim, h.u, h.y0, 0.7, 0.4);
  }
  // Small reliefs under the molding, between the windows.
  for (let i = 0; i + 1 < s.length; i++) { const c = (s[i] + s[i + 1]) / 2, w = (s[i + 1] - s[i]) / 2 - 1; if (w > 0.4) m.box(c - w, c + w, 64.45, 64.78, 0, 0.05, C.stone); }
}
/** The dentil belt, the garlands with their brackets, and the ledge over them. */
function band(p: Parts, u0: number, u1: number, bays: number[], half = 0.86, d = 0) {
  const m = p.stone; m.molding(u0, u1, PROFILE.dentil.map((v, i) => (i % 2 ? v : v + d)), C.terra, false);
  wall(m, u0, u1, 53.95, 55, d, [], C.terra); garlands(m, bays, u0, u1, 53.95, 55, d, C.stone, half); m.molding(u0, u1, PROFILE.ledge.map((v, i) => (i % 2 ? v : v + d)), C.stone, false);
}
export function ironBalcony(m: Mesher, u: number, y: number, half: number, out: number, t: Tint = C.verdigris) {
  const n = 7; m.box(u - half, u + half, y - 0.06, y, 0, out, t, 0); m.box(u - half, u + half, y + 0.78, y + 0.84, out - 0.06, out, t, 0);
  for (let i = 0; i <= n; i++) { const a = u - half + 0.03 + (2 * half - 0.06) * i / n; m.box(a - 0.02, a + 0.02, y, y + 0.78, out - 0.05, out - 0.014, t, NO.top | NO.bottom | NO.back); }
  for (const s of [-1, 1]) m.box(u + s * half - (s > 0 ? 0.05 : 0), u + s * half + (s > 0 ? 0 : 0.05), y + 0.78, y + 0.84, 0, out, t, 0);
}
/** Over the thirteenth floor, where the great stone balcony ran until it was taken down in 2022: the bare ledge, and the steel arms that stand out of it for the balcony that is to come back. */
function ledge(p: Parts, u0: number, u1: number, d = 0) {
  p.stone.molding(u0, u1, PROFILE.ledge15.map((v, i) => (i % 2 ? v : v + d)), C.stone, true); if (p.stone.least) return;
  for (let i = 0, n = Math.round((u1 - u0) / 1.3); i < n; i++) { const u = u0 + (i + 0.5) * (u1 - u0) / n; p.trim.box(u - 0.05, u + 0.05, 58.48, 58.68, d, d + 1.15, C.metal, NO.back); }
}

const near = (s: number) => EAST_BAYS.map((v) => -AXIS + s * v);
export function eastFront(p: Parts) {
  face(p, PLANE.east, 0, EAST);
  for (const s of [-1, 1]) {
    const bays = near(s), u0 = s < 0 ? -STEP.turret : -STEP.mid[0], u1 = s < 0 ? -STEP.mid[1] : STEP.turret;
    low(p, { u0: s < 0 ? -29.4 : u0, u1: s < 0 ? u1 : 29.6, bays, corner: -AXIS + s * EAST_CORNER, d: F });
    high(p, { u0, u1, bays, green: s < 0 ? [bays[0]] : [bays[2], bays[3]], top: Y.parapet });
    ledge(p, u0, u1);
    // Where the pavilion stands forward: the wall that looks along the front, with a small window on every floor.
    const m = p.stone, side = s < 0 ? u1 : u0;
    const deep = PLANE.east - PLANE.eastMid;
    const a = s < 0 ? 0 : -deep, b = s < 0 ? deep : 0, slits = BRICK_FLOORS.map((f) => hole((a + b) / 2, SLIT, rowOf(f)[0] + 0.35, rowOf(f)[1] - 0.25));
    face(p, PLANE.east, -side, s < 0 ? FACE_NORTH : FACE_SOUTH);
    wall(p.brick, a, b, 18.25, 65.5, 0, slits, C.brick); wall(m, a, b, 65.5, Y.parapet, 0, [], C.terra);
    for (const h of slits) { pane(p, h, 0, 0.2, 'pane'); m.box(h.u - 0.4, h.u + 0.4, h.y0 - 0.12, h.y0, 0, 0.12, C.terra); }
    face(p, PLANE.east, 0, EAST);
    // Towards the turret the wall turns back.
    const e = s < 0 ? u0 : u1; for (const [y0, y1, w, t] of [[18.25, 65.5, p.brick, C.brick], [65.5, Y.parapet, p.stone, C.terra]] as [number, number, Mesher, Tint][]) { if (s < 0) w.quad(e, y0, -1.5, e, y0, 0, e, y1, 0, e, y1, -1.5, t); else w.quad(e, y0, 0, e, y0, -1.5, e, y1, -1.5, e, y1, 0, t); }
  }
  eastMiddle(p);
}
/** Fifth Avenue's recessed middle, with the arches over the door and the loggia under the eaves. */
function eastMiddle(p: Parts) {
  face(p, PLANE.eastMid, 0, EAST);
  const b = p.brick, m = p.stone, u0 = -STEP.mid[1], u1 = -STEP.mid[0], A = -AXIS, pairs = EAST_PAIRS.flatMap((v) => [A + v - PAIR, A + v + PAIR]), singles = EAST_SINGLES.map((v) => A + v);
  // Second and third floor: five round-headed windows over five square ones, and pairs of tall pilasters between.
  const lowW = LOGGIA.at.flatMap((v) => [hole(A + v, 1.67, 9.6, 12.34), hole(A + v, 1.67, 14.08, 16.17, true)]);
  const slits = [-6.15, 6.15].map((v) => hole(A + v, 0.34, 14.76, 16.02)); wall(m, u0, u1, 8.6, 17, F, [...lowW, ...slits], C.marble); for (const h of slits) pane(p, h, F, 0.25, 'pane', C.marble);
  for (const h of lowW) { pane(p, h, F, 0.4, 'sash', C.marble); m.box(h.u - 1.05, h.u + 1.05, h.y0 - 0.16, h.y0, F, F + 0.16, C.stone); if (h.arch) { arch(m, h.u, h.y1 - 0.835, 0.835, 0.24, F, F + 0.09, C.stone); m.box(h.u - 0.14, h.u + 0.14, 16.1, 16.66, F, F + 0.16, C.stone); for (const s of [-1, 1]) m.box(h.u + s * 1.0 - 0.13, h.u + s * 1.0 + 0.13, 14.95, 15.17, F, F + 0.15, C.stone);
    // Under each arch a shelf on two blocks, and a sunk panel with a diamond.
    m.box(h.u - 0.92, h.u + 0.92, 13.56, 13.72, F, F + 0.24, C.stone); for (const s of [-1, 1]) m.box(h.u + s * 0.74 - 0.18, h.u + s * 0.74 + 0.18, 13.34, 13.56, F, F + 0.17, C.stone); panel(m, h.u - 0.98, h.u + 0.98, 12.56, 13.36, F, C.stone, 0.08, 0.05); m.plate([h.u, 12.78, h.u + 0.31, 13.0, h.u, 13.22, h.u - 0.31, 13.0], F, F + 0.05, C.stone); } }
  const posts = [-8.2 - 2.05, -6.15, -2.05, 2.05, 6.15, 8.2 + 2.05];
  posts.forEach((v, i) => { for (const o of i === 0 ? [0.56] : i === 5 ? [-0.56] : [-0.56, 0.56]) {
    // A pilaster from the balustrade to the frieze: base, shaft with a rosette and a point at either end, a capital with two scrolls.
    const u = A + v + o, k = F + 0.2; m.box(u - 0.43, u + 0.43, 8.6, 10.0, F, F + 0.34, C.stone); m.box(u - 0.39, u + 0.39, 10.0, 10.2, F, F + 0.27, C.stone); m.box(u - 0.345, u + 0.345, 10.2, 15.77, F, k, C.marble);
    m.plate([u - 0.28, 10.32, u + 0.28, 10.32, u, 10.62], k, k + 0.05, C.stone); m.plate([u - 0.28, 15.7, u, 15.34, u + 0.28, 15.7], k, k + 0.05, C.stone); disc(m, u, 13.2, 0.33, k, C.stone, 0.05, 12); disc(m, u, 13.2, 0.18, k + 0.05, C.worn, 0.05, 8);
    m.box(u - 0.37, u + 0.37, 15.77, 15.85, F, k + 0.06, C.stone); m.box(u - 0.35, u + 0.35, 15.85, 16.36, F, k + 0.05, C.stone); m.box(u - 0.48, u + 0.48, 16.36, 16.54, F, k + 0.16, C.stone); for (const s of [-1, 1]) disc(m, u + s * 0.36, 16.24, 0.14, k + 0.05, C.stone, 0.12, 8); m.plate([u - 0.16, 15.9, u + 0.16, 15.9, u + 0.24, 16.3, u, 16.12, u - 0.24, 16.3], k + 0.05, k + 0.12, C.worn);
  } });
  m.molding(u0, u1, [F, 16.52, F + 0.38, 16.56, F + 0.38, 16.68, F + 0.3, 16.74, F + 0.34, 16.95, F, 17.0], C.stone, false); dentils(m, u0, u1, 17.44, 17.62, F + 0.14, 0.13, C.stone);
  // Brick floors.
  const slit = A + EAST_SLIT.v, at = (f: number) => [...[...pairs, ...singles].map((u) => hole(u, pairs.includes(u) ? 0.94 : 1.05, ...rowOf(f))), ...(EAST_SLIT.floors.includes(f) ? [hole(slit, SLIT, rowOf(f)[0] + 0.6, rowOf(f)[1] - 0.2)] : [])];
  wall(b, u0, u1, 18.25, 50.8, 0, BRICK_FLOORS.flatMap(at), C.brick);
  for (const f of BRICK_FLOORS) for (const h of at(f)) { pane(p, h, 0, 0.28, h.w < 1 ? 'pane' : 'sash'); if (pairs.includes(h.u)) pairFrame(m, h, pairs.indexOf(h.u) % 2 === 0); else frame(m, h, 0, C.terra, h.w > 0.9); }
  const twelve = at(12), thirteen = at(13); wall(b, u0, u1, 51.36, 53.95, 0, twelve, C.brick); for (const h of twelve) pane(p, h, 0, 0.28, h.w < 1 ? 'pane' : 'sash');
  band(p, u0, u1, [...pairs, ...singles], 0.8);
  wall(m, u0, u1, 55.4, 58.8, 0, thirteen, C.terra); for (const h of thirteen) pane(p, h, 0, 0.26, h.w < 1 ? 'pane' : 'sash');
  for (const [a, c] of [[-6.6, -4.75], [-3, -1.6], [1.6, 3], [4.75, 5.2]]) if (c - a > 0.6) panel(m, A + a, A + c, 55.65, 57.0, 0, C.stone);
  loggia(p, u0, u1);
}
/** Two windows side by side share a frame. */
function pairFrame(m: Mesher, h: Hole, first: boolean) {
  const a = h.u - h.w / 2, b = h.u + h.w / 2, inner = PAIR - h.w / 2, slim = NO.back | NO.top | NO.bottom;
  if (first) { m.box(a - 0.15, a, h.y0, h.y1, 0, 0.07, C.terra, slim); m.box(b, b + 2 * inner, h.y0, h.y1, 0, 0.05, C.terra, slim); m.box(a - 0.27, b + 2 * inner + h.w + 0.27, h.y1, h.y1 + 0.2, 0, 0.09, C.terra, NO.back | NO.top); m.box(a - 0.27, b + 2 * inner + h.w + 0.27, h.y0 - 0.15, h.y0, 0, 0.17, C.terra); }
  else m.box(b, b + 0.15, h.y0, h.y1, 0, 0.07, C.terra, slim);
}
/** Five tall arches on columns, and a gallery behind them with two floors of windows. */
function loggia(p: Parts, u0: number, u1: number) {
  const m = p.stone, A = -AXIS, L = LOGGIA, back = -1.25, front = 0.05;
  m.molding(u0, u1, [0, 57.95, 0.3, 58.05, 0.5, 58.2, 0.62, 58.4, 0.62, 58.65, back, 58.72], C.worn, false);
  for (const v of [-6.15, -2.05, 2.05, 6.15]) console_(m, A + v, 0.55, 57.5, 58.0, 0.42, 0, C.stone);
  // The gallery's back wall: low windows, a diamond panel, a sill, and a pair of windows under each arch.
  const holes = L.at.flatMap((v) => [-0.62, 0.62].flatMap((q) => [hole(A + v + q, 1.0, 58.8, 60.82), hole(A + v + q, 1.0, 62.17, 64.25)]));
  wall(m, u0, u1, 58.7, 66.2, back, holes, C.terra);
  for (const h of holes) pane(p, h, back, 0.2);
  for (const v of L.at) { m.box(A + v - 1.3, A + v + 1.3, 61.98, 62.15, back, back + 0.2, C.stone); m.plate([A + v, 61.12, A + v + 0.3, 61.42, A + v, 61.72, A + v - 0.3, 61.42], back, back + 0.06, C.stone); m.box(A + v - 0.09, A + v + 0.09, 62.17, 64.4, back, back + 0.12, C.stone); }
  // The arches themselves.
  const open = L.at.map((v) => hole(A + v, L.w, L.foot, L.spring + L.w / 2, true));
  wall(m, u0, u1, L.foot, 65.4, front, open, C.terra);
  for (const h of open) {
    const r = h.w / 2, k = front - 0.6, y = L.spring;
    for (const s of [-1, 1]) { const e = h.u + s * r; if (s < 0) m.quad(e, L.foot, front, e, L.foot, k, e, y, k, e, y, front, C.terra); else m.quad(e, L.foot, k, e, L.foot, front, e, y, front, e, y, k, C.terra); m.box(e - (s > 0 ? 0.06 : 0.3), e + (s > 0 ? 0.3 : 0.06), y - 0.24, y, front - 0.4, front + 0.1, C.stone, 0); }
    for (let i = 0; i < 12; i++) { const a = Math.PI * i / 12, b = Math.PI * (i + 1) / 12; m.quad(h.u + Math.cos(a) * r, y + Math.sin(a) * r, k, h.u + Math.cos(a) * r, y + Math.sin(a) * r, front, h.u + Math.cos(b) * r, y + Math.sin(b) * r, front, h.u + Math.cos(b) * r, y + Math.sin(b) * r, k, C.terra); }
    arch(m, h.u, y, r, 0.22, front, front + 0.08, C.stone); m.box(h.u - 0.13, h.u + 0.13, y + r - 0.05, y + r + 0.5, front, front + 0.16, C.stone);
    balusters(m, h.u - r + 0.05, h.u + r - 0.05, L.foot, 0.66, front + 0.18, C.stone, 0.26); m.box(h.u - r - 0.1, h.u + r + 0.1, 59.38, L.rail, front + 0.04, front + 0.32, C.stone, 0);
  }
  for (const v of [-6.15, -2.05, 2.05, 6.15]) {
    const u = A + v; m.box(u - 0.42, u + 0.42, L.foot, 59.62, front, front + 0.46, C.stone);
    m.lathe(u, front + 0.2, [0.36, 59.62, 0.36, 59.74, 0.3, 59.84, 0.3, 59.92, 0.26, 64.1, 0.29, 64.16, 0.26, 64.22, 0.4, 64.6], 10, C.marble, -2, 2); m.box(u - 0.42, u + 0.42, 64.6, 64.74, front, front + 0.52, C.stone); disc(m, u, 64.42, 0.16, front + 0.45, C.stone, 0.06, 7);
  }
  for (const u of [u0 + 0.35, u1 - 0.35]) m.box(u - 0.33, u + 0.33, L.foot, 64.74, front, front + 0.12, C.terra);
  m.molding(u0, u1, [front, 64.74, front + 0.26, 64.76, front + 0.3, 64.92, front + 0.3, 65.36, 0.1, 65.4], C.stone, false);
  for (const v of [...L.at, -6.15, -2.05, 2.05, 6.15]) disc(m, A + v, 65.12, 0.2, front + 0.3, C.stone, 0.05, 7);
  p.trim.molding(u0, u1, [0.1, 65.4, 0.42, 65.46, 0.62, 65.68, 0.62, 65.86, -0.3, 65.97], C.verdigris, false);
}

const nu = (x: number) => -x;
export function northFront(p: Parts) {
  const m = p.stone, wide = { u0: nu(STEP.corner), u1: nu(STEP.northEast) };
  // The pavilion by Fifth Avenue.
  face(p, 0, PLANE.north, FACE_NORTH);
  low(p, { u0: nu(41.35), u1: wide.u1, bays: NORTH.east.map(nu), corner: nu(NORTH.corner), d: F });
  high(p, { ...wide, bays: NORTH.east.map(nu), slits: NORTH.eastSlits.map((x) => ({ u: nu(x), floors: [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15] })), green: [nu(NORTH.east[0])], top: 67.4 });
  for (const [y0, y1, w, t] of [[18.25, 65.5, p.brick, C.brick], [65.5, 67.4, m, C.terra]] as [number, number, Mesher, Tint][]) w.quad(wide.u0, y0, -1.5, wide.u0, y0, 0, wide.u0, y1, 0, wide.u0, y1, -1.5, t);
  // The west pavilion: three tall arched windows below, five bays above.
  const w0 = nu(STEP.northWest), w1 = nu(PLANE.west);
  high(p, { u0: w0, u1: w1, bays: NORTH.west.map(nu), slits: [{ u: nu(NORTH.westSlit), floors: [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15] }], green: [NORTH.west[0], NORTH.west[1], NORTH.west[3], NORTH.west[4]].map(nu), top: 67.4 });
  tallWindows(p, w0, w1);
  // The middle: the arcade over the pairs, then the quiet bay beside the west pavilion.
  face(p, 0, PLANE.northMid, FACE_NORTH); northMiddle(p);
  face(p, 0, PLANE.north, FACE_NORTH); ledge(p, wide.u0, wide.u1); ledge(p, w0, w1);
}
function northMiddle(p: Parts) {
  const m = p.stone, b = p.brick, u0 = nu(STEP.northEast), mid = nu(STEP.northInner), u1 = nu(STEP.northWest), d2 = PLANE.northMid - PLANE.northWest;
  const pairs = NORTH.pairs.flatMap((x) => [nu(x) - PAIR, nu(x) + PAIR]), lone = nu(NORTH.single), slit = nu(NORTH.singleSlit);
  // The two stone floors with pairs of windows; the second floor's are a little lower than on Fifth Avenue.
  const PW = 1.02, second = [...pairs.map((u) => hole(u, PW, 9.3, 12.22))], third = [...pairs.map((u) => hole(u, PW, ...rows.third))];
  m.wall(nu(PORCH.x1) - 0.5, nu(PORCH.x0) + 0.5, 8.5, Y.base + 0.02, F, C.marble); courses(m, u0, mid, Y.base, 12.82, F, second, C.marble, 0.5); wall(m, u0, mid, 14.1, 17, F, third, C.marble);
  for (const h of [...second, ...third]) pane(p, h, F, 0.3, 'sash', C.marble);
  NORTH.pairs.forEach((x) => { const u = nu(x); m.box(u - 0.28, u + 0.28, 14.1, 16.57, F, F + 0.09, C.stone); m.lathe(u, F + 0.08, [0, 15.2, 0.12, 15.4, 0.17, 15.9, 0.1, 16.3, 0.18, 16.55, 0, 16.6], 5, C.stone, -1.5, 1.5); for (const s of [-1, 1]) m.box(u + s * 1.48 - 0.13, u + s * 1.48 + 0.13, 14.1, 16.75, F, F + 0.08, C.stone); m.box(u - 1.66, u + 1.66, 16.62, 16.8, F, F + 0.12, C.stone);
    // Small carved corbels at the outer corners of the pair, and a diamond on the pier between its windows one floor up.
    for (const s of [-1, 1]) console_(m, u + s * 1.62, 0.42, 16.42, 16.72, 0.16, F, C.stone);
    m.box(u - 0.25, u + 0.25, 18.3, 19.3, 0, 0.16, C.stone); m.box(u - 0.29, u + 0.29, 19.3, 19.42, 0, 0.22, C.worn); m.plate([u - 0.2, 18.86, u, 18.66, u + 0.2, 18.86, u, 19.06], 0.16, 0.2, C.worn); });
  // Between the pairs of the first brick floor a low wall with a cap stands on the cornice, on four square brackets.
  const walls: [number, number][] = [[u0, nu(NORTH.pairs[0]) - 1.36], ...NORTH.pairs.slice(0, -1).map((x, i): [number, number] => [nu(x) + 1.36, nu(NORTH.pairs[i + 1]) - 1.36]), [nu(NORTH.pairs[4]) + 1.36, mid]];
  for (const [a, c] of walls) { m.box(a, c, 18.25, 19.28, 0, 0.3, C.stone); m.molding(a - 0.04, c + 0.04, [0.3, 19.26, 0.36, 19.3, 0.42, 19.4, 0.42, 19.5, 0, 19.54], C.worn, true); if (c - a > 2) for (const q of [-1.29, -0.43, 0.43, 1.29]) m.box((a + c) / 2 + q - 0.17, (a + c) / 2 + q + 0.17, 17.5, 17.8, F, F + 0.42, C.stone); }
  const q2 = hole(lone, 1.0, 9.3, 11.5), q3 = hole(lone, 1.15, ...rows.third); courses(m, mid, u1, Y.base, 12.82, F + d2, [q2], C.marble, 0.5); wall(m, mid, u1, 14.1, 17, F + d2, [q3], C.marble); pane(p, q2, F + d2); pane(p, q3, F + d2);
  dentils(m, u0, u1, 17.44, 17.62, F + 0.14, 0.13, C.stone);
  // Brick.
  const at = (f: number) => pairs.map((u) => hole(u, 1.06, ...rowOf(f))), one = (f: number) => [hole(lone, 1.14, ...rowOf(f)), ...(f > 4 ? [hole(slit, SLIT, rowOf(f)[0] + 0.5, rowOf(f)[1] - 0.15)] : [])];
  wall(b, u0, mid, 18.25, 50.8, 0, BRICK_FLOORS.flatMap(at), C.brick); wall(b, mid, u1, 18.25, 50.8, d2, BRICK_FLOORS.flatMap(one), C.brick);
  for (const f of BRICK_FLOORS) { for (const h of at(f)) { pane(p, h, 0); pairFrame(m, h, pairs.indexOf(h.u) % 2 === 0); } for (const h of one(f)) { pane(p, h, d2, 0.28, h.w < 1 ? 'pane' : 'sash'); frame(m, h, d2, C.terra, h.w > 1); } }
  // The arcade: a sill on brackets, five arches two floors high with paired pilasters between them.
  m.molding(u0, mid, [0, 50.9, 0.12, 51.0, 0.12, 51.4, 0.4, 51.62, 0.44, 51.85, 0, 51.95], C.stone, false);
  const open = NORTH.pairs.map((x) => hole(nu(x), ARCADE.w, ARCADE.sill, ARCADE.top, true));
  wall(m, u0, mid, 51.4, 58.7, 0, open, C.terra);
  for (const h of open) {
    pane(p, hole(h.u, h.w, h.y0, 54.55), -0.55, 0.1, CELL.copperPane); p.glass.wall(h.u - h.w / 2, h.u + h.w / 2, 55.45, 57.9, -0.6, C.white, [0.004 + 28 % 8 / 8, 0.252, 28 % 8 / 8 + 0.12, 0.38].map((v, i) => (i % 2 ? v - 0.25 : v)));
    m.box(h.u - h.w / 2, h.u + h.w / 2, 54.55, 55.45, -0.6, -0.42, C.stone); panel(m, h.u - 1.1, h.u + 1.1, 54.68, 55.3, -0.42, C.terra);
    const r = h.w / 2, y = h.y1 - r; for (const s of [-1, 1]) { const e = h.u + s * r; if (s < 0) m.quad(e, h.y0, 0, e, h.y0, -0.6, e, y, -0.6, e, y, 0, C.terra); else m.quad(e, h.y0, -0.6, e, h.y0, 0, e, y, 0, e, y, -0.6, C.terra); }
    for (let i = 0; i < 12; i++) { const a = Math.PI * i / 12, c = Math.PI * (i + 1) / 12; m.quad(h.u + Math.cos(a) * r, y + Math.sin(a) * r, -0.6, h.u + Math.cos(a) * r, y + Math.sin(a) * r, 0, h.u + Math.cos(c) * r, y + Math.sin(c) * r, 0, h.u + Math.cos(c) * r, y + Math.sin(c) * r, -0.6, C.terra); }
    arch(m, h.u, y, r, 0.24, 0, 0.1, C.stone); m.box(h.u - 0.14, h.u + 0.14, h.y1 - 0.05, h.y1 + 0.5, 0, 0.18, C.stone);
    for (const s of [-0.75, 0.75]) console_(m, h.u + s, 0.24, 51.0, 51.62, 0.34, 0, C.stone); ironBalcony(p.trim, h.u, 52.0, 1.2, 0.02);
  }
  const between = [u0 + 0.75, ...NORTH.pairs.slice(0, -1).map((x, i) => (nu(x) + nu(NORTH.pairs[i + 1])) / 2), mid - 0.45];
  between.forEach((u, i) => { const end = i === 0 || i === between.length - 1; for (const o of end ? [0] : [-0.95, 0.95]) { m.box(u + o - 0.26, u + o + 0.26, 51.95, 57.35, 0, 0.16, C.terra); m.box(u + o - 0.32, u + o + 0.32, 57.35, 57.75, 0, 0.26, C.stone); } if (!end) { panel(m, u - 0.55, u + 0.55, 52.4, 54.3, 0, C.stone); panel(m, u - 0.55, u + 0.55, 55.6, 57.1, 0, C.stone); disc(m, u, 54.95, 0.3, 0, C.stone); } });
  // The quiet bay keeps the pavilions' bands.
  const t12 = one(12), t13 = one(13); wall(b, mid, u1, 51.36, 53.95, d2, t12, C.brick); band(p, mid, u1, [lone], 0.86, d2); wall(m, mid, u1, 55.4, 58.7, d2, t13, C.terra); for (const h of [...t12, ...t13]) pane(p, h, d2, 0.28, h.w < 1 ? 'pane' : 'sash');
  // Above the ledge one low floor, then the eaves.
  ledge(p, u0, u1);
  const top = [...pairs.map((u) => hole(u, 1.06, ...HIGH[14])), hole(lone, 1.14, ...HIGH[14]), hole(slit, SLIT, 59.2, 60.7)];
  wall(b, u0, u1, 58.4, 61.35, 0.1, top, C.brick); for (const h of top) pane(p, h, 0.1, 0.26, h.w < 1 ? 'pane' : 'sash');
  m.molding(u0, u1, [0.1, 61.28, 0.18, 61.33, 0.18, 61.5, 0.32, 61.6, 0.4, 61.75, 0.4, 61.86, 0.1, 61.92], C.stone, false);
  // The pavilions stand forward of the middle: their side walls, and the small step beside the quiet bay.
  for (const [x, dir] of [[STEP.northEast, WEST], [STEP.northWest, EAST]] as const) { face(p, x, PLANE.north, dir); b.wall(dir === WEST ? 0 : -0.4, dir === WEST ? 0.4 : 0, 18.25, 58.7, 0, C.brick); }
  face(p, STEP.northInner, PLANE.northMid, EAST); b.wall(0, 0.2, 18.25, 58.7, 0, C.brick);
  for (const [x, dir] of [[STEP.northEast, WEST], [STEP.northWest, EAST]] as const) { face(p, x, PLANE.north, dir); if (dir === WEST) { wall(b, 0, 1.6, 58.7, 65.5, 0, [], C.brick); wall(m, 0, 1.6, 65.5, 67.4, 0, [], C.terra); } else { wall(b, -1.6, 0, 58.7, 65.5, 0, [], C.brick); wall(m, -1.6, 0, 65.5, 67.4, 0, [], C.terra); } }
}
function tallWindows(p: Parts, u0: number, u1: number) {
  const m = p.stone, d = F, arches = TALL.at.map((x) => hole(nu(x), TALL.w, TALL.sill, TALL.top, true)), side = [hole(nu(-14.84), 1.15, ...rows.third), hole(nu(-14.9), 1.05, 9.3, 11.5), hole(nu(-31.0), 1.05, 9.3, 11.5)];
  courses(m, u0, u1, Y.base, 12.82, d, [...arches, side[1], side[2]], C.marble, 0.5); wall(m, u0, u1, 12.82, 17, d, [...arches, side[0]], C.marble);
  for (const h of side) { pane(p, h, d, 0.3, 'pane', C.marble); m.box(h.u - 0.85, h.u + 0.85, h.y1 + 0.1, h.y1 + 0.3, d, d + 0.3, C.stone); if (h.y0 < 12) { cartouche(m, h.u, 12.3, 0.38, d, C.stone); m.box(h.u - 0.74, h.u - 0.56, 9.5, 11.6, d, d + 0.16, C.stone); m.box(h.u + 0.56, h.u + 0.74, 9.5, 11.6, d, d + 0.16, C.stone); } }
  for (const h of arches) {
    // Two tiers of green frames, three lights each.
    pane(p, { ...h, y1: h.y1 }, d, 0.75, CELL.copperPane, C.marble); p.trim.box(h.u - 1.3, h.u + 1.3, 12.35, 12.75, d - 0.75, d - 0.62, C.verdigris); for (const s of [-0.5, 0.5]) p.trim.box(h.u + s - 0.07, h.u + s + 0.07, 9.75, 15.7, d - 0.75, d - 0.66, C.verdigris);
    arch(m, h.u, h.y1 - 1.3, 1.3, 0.42, d, d + 0.14, C.stone, 14); m.box(h.u - 0.2, h.u + 0.2, h.y1 - 0.1, h.y1 + 0.62, d, d + 0.3, C.stone); for (const s of [-1, 1]) m.box(h.u + s * 1.55 - 0.28, h.u + s * 1.55 + 0.28, 14.55, 14.8, d, d + 0.2, C.stone);
    balcony(m, h.u, 9.4, 1.55, 0.8, d, C.stone, 0.5, 0.72);
  }
  dentils(m, u0, u1, 17.44, 17.62, d + 0.14, 0.13, C.stone);
}

export function southFront(p: Parts) {
  const m = p.stone, b = p.brick;
  face(p, 0, PLANE.south, FACE_SOUTH);
  low(p, { u0: STEP.southEast, u1: 41.35, bays: SOUTH.east, corner: SOUTH.corner, d: F, slits: [SOUTH.eastSlits[0]] });
  high(p, { u0: STEP.southEast, u1: STEP.corner, bays: SOUTH.east, slits: [{ u: SOUTH.eastSlits[0], floors: [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15] }, { u: SOUTH.eastSlits[1], floors: BRICK_FLOORS.concat(12, 13) }, { u: SOUTH.highSlits[1], floors: [14, 15] }], top: 67.4, bare: true });
  for (const [y0, y1, w, t] of [[18.25, 65.5, b, C.brick], [65.5, 67.4, m, C.terra]] as [number, number, Mesher, Tint][]) w.quad(STEP.corner, y0, 0, STEP.corner, y0, -1.5, STEP.corner, y1, -1.5, STEP.corner, y1, 0, t);
  ledge(p, STEP.southEast, STEP.corner);
  // The rest of the old part: a single window, a pair over the door, a single window.
  face(p, 0, PLANE.southMid, FACE_SOUTH);
  const u0 = STEP.annex, u1 = STEP.southEast, pr = [SOUTH.pair - PAIR, SOUTH.pair + PAIR], old = [...SOUTH.single, ...pr];
  low(p, { u0, u1, bays: old, d: F, plain: true, slits: [18.4] });
  const at = (f: number) => old.map((u) => hole(u, 1.1, ...rowOf(f)));
  wall(b, u0, u1, 18.25, 50.8, 0, BRICK_FLOORS.flatMap(at), C.brick);
  for (const f of BRICK_FLOORS) for (const h of at(f)) { pane(p, h, 0); if (pr.includes(h.u)) pairFrame(m, h, h.u === pr[0]); else frame(m, h, 0, C.terra); }
  const highs = [...SOUTH.high, SOUTH.highPair - PAIR, SOUTH.highPair + PAIR]; quietTop(p, u0, u1, 0, old, highs, C.brick);
  annex(p);
  for (const u of SOUTH.balconies) { face(p, 0, u > u0 ? PLANE.southMid : PLANE.annex, FACE_SOUTH); wideBalcony(p, u, 0); }
}
/** The annex of 1921, and the ten-story wing at its west end: shop fronts and garages, three doors under an iron marquee, three pedimented windows on a balcony over it, ten pairs of windows on eleven floors. */
function annex(p: Parts) {
  const m = p.stone, b = p.brick, D = 0.12, a0 = PLANE.annexWest, w0 = WING.x0, u1 = STEP.annex, three = [-14.81, -10.42, -6.0], west = [-41.13, -36.36, -31.26, -26.61], east = [-1.99, 2.37];
  face(p, 0, PLANE.annex, FACE_SOUTH);
  const garage = [-41.16, -36.34].map((u) => hole(u, 3.18, -0.1, 3.98)), shop = hole(-29.56, 7.0, -0.12, 3.3), service = hole(-18.55, 1.3, -0.18, 2.39), doors = three.map((u) => hole(u, 2.3, -0.28, 2.97)), arches = three.map((u) => hole(u, 1.5, 4.04, 6.84, true));
  const mezz = [...west.map((u) => hole(u, 1.06, 4.67, 6.53)), ...east.map((u) => hole(u, 1.06, 4.2, 6.1))], street = east.map((u) => hole(u, 1.06, 0.8, 2.92));
  courses(m, w0, u1, 0, 7.12, D, [...garage, shop, service, ...doors, ...arches, ...mezz, ...street], C.stone, 0.62);
  wall(m, w0, u1, -3, 0, D, [...garage, shop, service, ...doors], C.stone); for (const h of garage) { pane(p, h, D, 0.35, CELL.shutter, C.stone); m.box(h.u - 1.85, h.u + 1.85, 3.98, 4.5, D, D + 0.05, C.worn); }
  pane(p, shop, D, 0.3, CELL.shop + 1, C.stone); p.trim.box(shop.u - 3.75, shop.u + 3.75, 3.0, 3.62, D, D + 0.32, C.wood); p.trim.box(shop.u - 3.75, shop.u - 3.45, 0, 3.0, D, D + 0.2, C.wood); p.trim.box(shop.u + 3.45, shop.u + 3.75, 0, 3.0, D, D + 0.2, C.wood); for (const v of [-2.1, 0, 2.1]) p.trim.box(shop.u + v - 0.06, shop.u + v + 0.06, 0, 3.0, D - 0.3, D - 0.1, C.wood);
  pane(p, service, D, 0.25, CELL.bronzeDoor, C.stone); for (const h of doors) { pane(p, h, D, 0.5, CELL.bronzeDoor, C.stone); p.glass.wall(h.u - 1.1, h.u + 1.1, 2.1, 2.95, D - 0.42, C.white, cell(CELL.lattice)); }
  for (const h of arches) { pane(p, h, D, 0.3, CELL.copperPane, C.stone); arch(m, h.u, h.y1 - 0.75, 0.75, 0.2, D, D + 0.07, C.stone, 9); }
  for (const h of [...mezz, ...street]) { pane(p, h, D, 0.25, 'pane', C.stone); m.box(h.u - 0.65, h.u + 0.65, h.y0 - 0.12, h.y0, D, D + 0.09, C.stone); }
  m.molding(w0, u1, [D, 7.08, 0.2, 7.12, 0.24, 7.6, 0.14, 7.68, 0.14, 8.25, 0.26, 8.32, 0.34, 8.7, 0.3, 9.02, 0, 9.12], C.worn, false);
  // The second floor, and the balcony of carved stone before its three pedimented windows.
  const ped = three.map((u) => hole(u, 1.2, 9.5, 11.87)), ends = [...west, 2.37].map((u) => hole(u, 1.06, 9.17, 11.87));
  wall(b, w0, u1, 9.1, 12.9, 0, [...ped, ...ends], C.annex); for (const h of [...ped, ...ends]) pane(p, h, 0, 0.3); for (const h of ends) m.box(h.u - 0.7, h.u + 0.7, 9.07, 9.2, 0, 0.1, C.stone);
  const [q0, q1] = [-17.33, -3.67]; m.box(q0, q1, 8.0, 8.25, 0, 0.95, C.stone, 0); m.box(q0 + 0.1, q1 - 0.1, 8.25, 8.9, 0.66, 0.84, C.stone, 0); m.box(q0, q1, 8.9, 9.07, 0.58, 0.92, C.stone, 0); for (const u of three) { panel(m, u - 1.8, u + 1.8, 8.3, 8.86, 0.84, C.worn, 0.06, 0.04); cartouche(m, u, 8.58, 0.24, 0.84, C.stone); for (const q of [-1, 1]) swag(m, u + q * 0.4 - (q < 0 ? 1.2 : 0), u + q * 0.4 + (q < 0 ? 0 : 1.2), 8.72, 0.2, 0.84, C.stone, 0.05); }
  for (const u of [-16.94, -12.54, -8.16, -3.76]) { console_(m, u, 0.55, 6.84, 8.0, 0.82, D, C.stone); m.box(u - 0.33, u + 0.33, 8.2, 9.12, 0.5, 0.98, C.stone, 0); }
  for (const h of ped) {
    for (const q of [-1, 1]) { m.box(h.u + q * 1.0 - 0.17, h.u + q * 1.0 + 0.17, 9.12, 11.75, 0, 0.22, C.stone); m.box(h.u + q * 1.0 - 0.23, h.u + q * 1.0 + 0.23, 11.75, 12.15, 0, 0.3, C.stone); for (let i = 0; i < 4; i++) m.box(h.u + q * (1.36 + (i % 2) * 0.08) - 0.2, h.u + q * (1.36 + (i % 2) * 0.08) + 0.2, 9.5 + i * 0.75, 9.9 + i * 0.75, 0, 0.07, C.stone); }
    m.box(h.u - 1.3, h.u + 1.3, 12.15, 12.9, 0, 0.3, C.stone); m.plate([h.u - 1.45, 12.9, h.u + 1.45, 12.9, h.u, 13.67], 0, 0.44, C.stone); m.box(h.u - 0.75, h.u + 0.75, 9.3, 9.5, 0, 0.22, C.stone);
  }
  m.molding(w0, u1, [0, 12.84, 0.16, 12.92, 0.2, 13.3, 0.3, 13.5, 0.34, 13.95, 0.3, 14.12, 0, 14.2], C.worn, false);
  // Eleven floors of pairs, the wing's among them up to its last floor.
  const pairs = SOUTH.annex.flatMap((x) => [x - PAIR, x + PAIR]).sort((x, y) => x - y), more = [WING.pair - 0.78, WING.pair + 0.78], row = (f: number, at: number[]) => at.map((u) => hole(u, 1.12, ...(f === 3 ? rows.third : rowOf(f))));
  const sills = (l: Hole[]) => { for (const h of l) { pane(p, h, 0, 0.22); m.box(h.u - 0.66, h.u + 0.66, h.y0 - 0.14, h.y0, 0, 0.07, C.stone, NO.back | NO.left | NO.right); } };
  wall(b, a0, u1, 14.15, 50.8, 0, [3, ...BRICK_FLOORS].flatMap((f) => row(f, pairs)), C.annex); for (const f of [3, ...BRICK_FLOORS]) sills(row(f, pairs));
  const last = more.map((u) => hole(u, 1.15, 30.75, 34.2, true)); wall(b, w0, a0, 14.15, 35, 0, [...[3, 4, 5, 6].flatMap((f) => row(f, more)), ...last], C.annex); for (const f of [3, 4, 5, 6]) sills(row(f, more));
  for (const h of last) { pane(p, h, 0, 0.3, 'sash', C.stone); arch(m, h.u, h.y1 - 0.575, 0.575, 0.24, 0, 0.12, C.stone, 9); disc(m, h.u, 33.95, 0.3, 0.02, C.stone, 0.06, 8); } for (const q of [-1.55, 0, 1.55]) m.lathe(WING.pair + q, 0.1, [0.16, 30.6, 0.16, 30.9, 0.11, 31, 0.11, 33.35, 0.17, 33.6], 7, C.stone, -1.7, 1.7); m.box(WING.pair - 1.75, WING.pair + 1.75, 30.45, 30.62, 0, 0.3, C.stone);
  m.molding(w0, a0, [0, 34.95, 0.2, 35.05, 0.5, 35.25, 0.55, 35.45, -0.3, 35.55], C.stone, true); for (const u of [w0 + 0.55, a0 - 0.3]) console_(m, u, 0.5, 34.4, 35.05, 0.4, 0, C.stone);
  balusters(m, w0 + 0.4, a0 - 0.4, 35.55, 0.75, 0.2, C.stone); m.box(w0, a0, 36.3, 36.45, 0.05, 0.36, C.stone, 0); for (const u of [w0 + 0.2, (w0 + a0) / 2, a0 - 0.2]) m.box(u - 0.22, u + 0.22, 35.55, 36.5, 0, 0.4, C.stone, 0);
  quietTop(p, a0, u1, 0, pairs, pairs, C.annex);
  // The wing's other sides and its roof; the blind end wall over it; and where one wall stands before the next.
  face(p, w0, 0, WEST); b.wall(WING.z0, PLANE.annex, 0, WING.roof, 0, C.annex); face(p, 0, WING.z0, FACE_NORTH); b.wall(-a0, -w0, 0, WING.roof, 0, C.annex); face(p, 0, 0, 0); m.floor(w0, a0, WING.z0, PLANE.annex, WING.roof, C.roof);
  face(p, a0, 0, WEST); wall(b, 9.3, PLANE.annex, 19.4, 67.2, 0, [], C.annex);
  for (const [x, z0, z1, t] of [[STEP.annex, PLANE.annex, PLANE.southMid, C.brick], [STEP.southEast, PLANE.southMid, PLANE.south, C.brick]] as [number, number, number, Tint][]) { face(p, x, 0, WEST); wall(b, z0, z1, 18.25, 66.0, 0, [], t); wall(m, z0, z1 + F, 0, 18.25, 0, [], C.marble); }
}
/** Floors 12 to 15 west of the pavilion: belts, garlands, panels, a molding, two plain floors and a stone cornice. */
function quietTop(p: Parts, u0: number, u1: number, d: number, bays: number[], above: number[], t: Tint) {
  const m = p.stone, b = p.brick, w = 1.12, twelve = bays.map((u) => hole(u, w, 51.6, 53.85)), thirteen = bays.map((u) => hole(u, w, 55.2, 57.1)), up = above.flatMap((u) => [hole(u, w, 58.9, 60.85), hole(u, w, 62.23, 64.46)]);
  wall(b, u0, u1, 51.36, 53.95, d, twelve, t); band(p, u0, u1, bays, 0.78, d); wall(m, u0, u1, 55, 57.3, d, thirteen, C.terra);
  m.molding(u0, u1, [0, 57.2, 0.12, 57.25, 0.24, 57.55, 0.34, 57.8, 0.34, 57.98, 0, 58.1], C.stone, false);
  wall(b, u0, u1, 58.05, 64.9, d, up, t);
  for (const h of [...twelve, ...thirteen, ...up]) {
    pane(p, h, d, 0.22); if (h.y0 > 58) m.box(h.u - 0.66, h.u + 0.66, h.y0 - 0.12, h.y0, d, d + 0.1, C.stone); if (h.y0 < 62) continue;
    for (const i of [-1, 0, 1]) m.box(h.u + i * 0.38 - 0.13, h.u + i * 0.38 + 0.13, h.y1 + 0.02, h.y1 + 0.36, d, d + 0.06, C.terra);
    if (!SOUTH.balconies.some((q) => Math.abs(q - h.u) < 1)) panel(m, h.u - 0.55, h.u + 0.55, 61.28, 61.9, d, C.stone, 0.06, 0.04);
  }
  const s = [...bays].sort((a, c) => a - c), gap = (a: number, c: number) => { if (c - a > 0.35) panel(m, a, c, 55.4, 56.85, d, C.stone); }; gap(u0 + 0.25, s[0] - 0.8); for (let i = 0; i + 1 < s.length; i++) if (s[i + 1] - s[i] > 1.9) gap(s[i] + 0.8, s[i + 1] - 0.8);
  m.molding(u0, u1, [0, 64.8, 0.1, 64.85, 0.16, 65.2, 0.42, 65.5, 0.5, 65.78, 0.5, 65.94, -0.1, 66.02], C.worn, true); dentils(m, u0, u1, 65.22, 65.4, d + 0.16, 0.12, C.stone);
}
/** The long balcony under a pair of windows on the fifteenth floor: iron with small finials, on three brackets. */
function wideBalcony(p: Parts, u: number, d: number) {
  const m = p.stone, g = p.trim; m.box(u - 1.75, u + 1.75, 61.97, 62.18, d, d + 0.7, C.stone, 1); for (const s of [-1.5, 0, 1.5]) console_(m, u + s, 0.32, 61.15, 61.97, 0.6, d, C.stone); for (const s of [-0.75, 0.75]) m.plate([u + s, 61.12, u + s + 0.28, 61.4, u + s, 61.68, u + s - 0.28, 61.4], d, d + 0.06, C.stone);
  g.box(u - 1.7, u + 1.7, 62.66, 62.71, d + 0.61, d + 0.66, C.iron, 0); for (let i = 0; i <= 14; i++) g.box(u - 1.68 + i * 3.34 / 14, u - 1.65 + i * 3.34 / 14, 62.18, 62.66, d + 0.62, d + 0.65, C.iron, NO.top | NO.bottom | NO.back);
  for (const s of [-1.66, -0.83, 0, 0.83, 1.66]) { g.bar([u + s, 62.18, d + 0.64, u + s, 62.92, d + 0.64], 0.03, C.iron); g.ball(u + s, 62.78, d + 0.64, 0.08, C.iron, 4, 3); }
}

/** The round turrets on the two corners: three windows on each of their fourteen floors, copper rings, a ribbed dome with a crown of finials. */
function turret(p: Parts, s: 1 | -1) {
  const turn = s > 0 ? Math.PI / 4 : Math.PI * 0.75, z = s > 0 ? TURRET.south : TURRET.north, R = TURRET.r, m = p.stone, b = p.brick, g = p.trim, half = Math.asin(0.46 / R), wide = 2.25;
  const on = () => face(p, TURRET.x, z, turn), angles = [-Math.PI / 4, 0, Math.PI / 4];
  const floors: [number, number][] = [...[4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map(rowOf), [58.74, 60.82], [62.17, 64.3], [65.97, 67.79], [69.25, 70.96]];
  on();
  if (m.least) { b.lathe(0, 0, [R, 18.3, R, 71.1], 26, C.brick, -wide, wide); for (const k of angles) { face(p, TURRET.x, z, turn + k); for (const [a, c] of floors) p.glass.wall(-0.46, 0.46, a, c, R + 0.09, C.white, cellOf(a * 7 + k * 5)); } on(); }
  else {
  let y = 18.3; const ring = (y0: number, y1: number, r: number, t: Tint, w = b) => w.lathe(0, 0, [r, y0, r, y1], 14, t, -wide, wide);
  for (const [a, c] of floors) {
    ring(y, a, R, C.brick); let q = -wide;
    for (const k of [...angles, 9]) { const e = k === 9 ? wide : k - half; b.lathe(0, 0, [R, a, R, c], Math.max(2, Math.round((e - q) * 5)), C.brick, q, e); q = k + half; }
    m.lathe(0, 0, [R, a - 0.2, R + 0.12, a - 0.1, R, a], 14, C.terra, -wide, wide); y = c;
  }
  ring(y, 71.1, R, C.brick);
  for (const k of angles) { face(p, TURRET.x, z, turn + k); const d = R * Math.cos(half); for (const [a, c] of floors) { const h = hole(0, 0.92, a, c); pane(p, h, d, 0.2); m.box(-0.54, 0.54, c, c + 0.13, d - 0.05, d + 0.12, C.terra); if (a === 62.17 && s < 0) ironBalcony(g, 0, a, 0.52, d + 0.38); } }
  on();
  }
  // The foot: a round cornice on a corbel, over the corner pillar.
  m.lathe(0, 0, [0, 15.1, 0.22, 15.35, 0.1, 15.6, 0.5, 16.1, 1.1, 16.45, 1.8, 16.95, 2.3, 17.3, 2.45, 17.5, 2.8, 17.75, 2.86, 18.1, 2.8, 18.22, 2.35, 18.36], 20, C.worn, -2, 2);
  const mold = (y0: number, y1: number, out: number, t: Tint, w = m) => w.lathe(0, 0, out < 0.25 ? [R, y0, R + out, y0 + (y1 - y0) * 0.6, R + out, y1 - 0.05, R, y1] : [R, y0, R + out * 0.5, y0 + (y1 - y0) * 0.4, R + out, y0 + (y1 - y0) * 0.75, R + out, y1 - 0.05, R, y1], 14, t, -wide, wide);
  mold(50.8, 51.36, 0.14, C.terra); m.lathe(0, 0, [R + 0.03, 53.9, R + 0.03, 55], 14, C.terra, -wide, wide); mold(55, 55.42, 0.24, C.stone); mold(57.4, 57.9, 0.16, C.stone); mold(57.93, 58.53, 0.34, C.verdigris, g);
  mold(64.72, 65.0, 0.14, C.terra); mold(65.1, 65.42, 0.2, C.terra); mold(65.45, 65.88, 0.28, C.terra); mold(68.5, 68.97, 0.34, C.verdigris, g);
  for (const k of [-0.95, -0.62, -0.17, 0.17, 0.62, 0.95]) { face(p, TURRET.x, z, turn + k); m.box(-0.14, 0.14, 54.35, 55, R - 0.05, R + 0.3, C.stone); m.lathe(0, R + 0.1, [0, 53.8, 0.1, 54.0, 0.16, 54.25, 0.1, 54.4], 5, C.stone, -1.7, 1.7); }
  on(); for (const [a, c] of [[-0.95, -0.62], [-0.62, -0.17], [-0.17, 0.17], [0.17, 0.62], [0.62, 0.95]]) { const q: number[] = []; for (let i = 0; i <= 5; i++) { const k = a + (c - a) * i / 5; q.push(Math.sin(k) * (R + 0.12), 54.75 - Math.sin(Math.PI * i / 5) * 0.3, Math.cos(k) * (R + 0.12)); } m.bar(q, 0.08, C.stone); }
  dome(p, turn, z);
}
/** The dome of a corner: a thin dark rim, a low drum behind eight posts of verdigris joined by a rail, a tall ribbed dome of copper, four leaves and a bud on top. */
function dome(p: Parts, turn: number, z: number) {
  const g = p.trim, foot = 72.4, tall = 3.5, W = 2.2; face(p, TURRET.x, z, turn);
  g.lathe(0, 0, [TURRET.r, 71.0, 2.6, 71.06, 2.66, 71.2, 2.66, 71.44, 2.55, 71.54, 2.1, 71.56, 2.1, 72.3, W, foot], 20, C.copper);
  const shape: [number, number][] = [[1, 0], [0.985, 0.12], [0.95, 0.26], [0.875, 0.43], [0.76, 0.6], [0.6, 0.76], [0.4, 0.9], [0.14, 1]], at = (f: number, k: number) => { const i = Math.min(shape.length - 2, Math.floor(f)), e = f - i; return (shape[i][k] + (shape[i + 1][k] - shape[i][k]) * e) * (k ? tall : W) + (k ? foot : 0); };
  g.lathe(0, 0, shape.flatMap(([r, h]) => [r * W, foot + h * tall]), 20, C.dome);
  for (let i = 1; i < 11; i++) { const f = 0.3 + i * 0.6, r = at(f, 0), y = at(f, 1); g.lathe(0, 0, [r, y - 0.05, r + 0.045, y, r - 0.03, y + 0.05], 20, C.copper); }
  for (let k = 0; k < 8; k++) {
    const a = (k + 0.5) / 8 * Math.PI * 2, q: number[] = []; for (let i = 0; i < shape.length; i++) { const r = at(i, 0) + 0.04; q.push(Math.sin(a) * r, at(i, 1), Math.cos(a) * r); } g.bar(q, 0.08, C.copperLight);
    const u = Math.sin(a) * 2.5, d = Math.cos(a) * 2.5; g.box(u - 0.17, u + 0.17, 71.5, 72.62, d - 0.17, d + 0.17, C.verdigris, 0); g.lathe(u, d, [0.24, 72.6, 0.24, 72.7, 0.12, 72.82, 0.2, 73.0, 0.14, 73.2, 0.08, 73.3, 0.14, 73.42, 0.06, 73.62, 0, 73.85], 6, C.verdigris);
    if (!g.least) for (const y of [72.0, 72.42]) { const b = (k + 1.5) / 8 * Math.PI * 2; g.bar([u, y, d, Math.sin(b) * 2.5, y, Math.cos(b) * 2.5], 0.022, C.copper); }
  }
  const top = foot + tall; g.lathe(0, 0, [0.36, top - 0.05, 0.4, top + 0.05, 0.2, top + 0.18, 0.17, top + 0.45, 0.3, top + 0.62, 0.14, top + 0.72], 8, C.verdigris);
  for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; g.ball(Math.sin(a) * 0.32, top + 0.86, Math.cos(a) * 0.32, 0.23, C.verdigris, 6, 4); } g.lathe(0, 0, [0.1, top + 0.8, 0.27, top + 1.12, 0.22, top + 1.38, 0.08, top + 1.55, 0, top + 1.66], 7, C.verdigris);
}

/** The copper cornices of the pavilions, and the stone floor between them on Fifth Avenue. */
export function pavilionTops(p: Parts) {
  const m = p.stone, g = p.trim;
  for (const s of [-1, 1]) {
    face(p, PLANE.east, 0, EAST);
    const bays = near(s), u0 = s < 0 ? -STEP.turret : -STEP.mid[0], u1 = s < 0 ? -STEP.mid[1] : STEP.turret, sixteen = bays.map((u) => hole(u, W, ...HIGH[16]));
    wall(m, u0, u1, 65.9, 68.55, 0, sixteen, C.terra); for (const h of sixteen) pane(p, h, 0);
    wall(m, u0, u1, 68.95, Y.parapet, 0.05, [], C.terra); m.floor(u0, u1, -0.6, 0.05, Y.parapet, C.stone);
    for (const u of [u0 + 0.6, u1 - 0.6]) { cartouche(m, u, 68.0, 0.4, 0, C.stone); m.lathe(u, 0.05, [0, 66.6, 0.16, 67.0, 0.24, 67.5, 0, 67.65], 5, C.stone, -1.5, 1.5); }
  }
  const back = PLANE.eastMid, e = PLANE.east;
  for (const [z0, z1] of [[STEP.turret, STEP.mid[1]], [STEP.mid[0], -STEP.turret]]) for (const pr of [PROFILE.green, PROFILE.green2]) sweep(g, z0 > 0 ? [e, z0, e, z1, back, z1] : [back, z0, e, z0, e, z1], pr, C.verdigris);
  for (const [z0, z1] of [[STEP.turret, STEP.mid[1]], [STEP.mid[0], -STEP.turret]]) sweep(m, z0 > 0 ? [e, z0, e, z1, back, z1] : [back, z0, e, z0, e, z1], PROFILE.rope, C.stone);
  const nM = PLANE.northMid, n0 = PLANE.north, sS = PLANE.south, sM = PLANE.southMid;
  for (const path of [[STEP.corner, n0, STEP.northEast, n0, STEP.northEast, nM + 0.8], [STEP.northWest, nM + 0.8, STEP.northWest, n0, PLANE.west, n0, PLANE.west, -26], [STEP.southEast, sM - 0.8, STEP.southEast, sS, STEP.corner, sS]]) {
    sweep(g, path, PROFILE.green, C.verdigris); sweep(m, path, PROFILE.rope, C.stone);
  }
}
/** The plain brick walls around the court and at the back, with their rows of windows. */
export function court(p: Parts) {
  const b = p.brick, y0 = ROOF.court, y1 = ROOF.flat;
  const ring = [-39.15, 9.3, 3.2, 9.3, 3.2, 13.8, 19.2, 13.8, 21.7, 12.3, 21.95, 7.55, 21.4, 7.55, 21.4, -9.65, 19.4, -12.3, 6.75, -12.3, 5.3, -10.05, 4.3, -10.05, 4.3, -6.9, -11.2, -6.9, -11.2, -8.93, -16.3, -8.93, -16.3, -6.85, -22.95, -6.85, -22.95, -2.15, -30.35, -2.15, -30.35, -21.1, -32.9, -21.1];
  for (let i = 0; i + 3 < ring.length; i += 2) {
    const [ax, az, bx, bz] = ring.slice(i, i + 4), l = Math.hypot(bx - ax, bz - az), ux = (ax - bx) / l, uz = (az - bz) / l;
    // Seen from the court the wall runs the other way round.
    const turn = Math.atan2(-uz, ux); face(p, bx, bz, turn);
    const west = i >= ring.length - 6; b.wall(0, l, west ? 0 : y0, west && i > ring.length - 6 ? 81.5 : y1, 0, C.annex);
    const n = Math.floor(l / 3.1); if (l < 3) continue;
    for (let k = 0; k < n; k++) for (let f = b.least ? 11 : 0; f < 16; f++) { const u = (k + 0.5) * l / n, y = y0 + 1.1 + f * 4.0; if (y + 2.2 < (west ? 80 : y1) && !(west && y < 34)) { p.glass.wall(u - 0.6, u + 0.6, y, y + 2.1, 0.02, C.white, cellOf(k * 31 + f * 7 + i)); } }
  }
  // The west end of the old north wing, and the low part of the block.
  face(p, PLANE.west, 0, WEST); b.wall(PLANE.north, -21.1, 0, 67.4, 0, C.annex);
  for (const z of [-28.6, -24.0]) for (let f = 8; f < 15; f++) { const y = 18.7 + (f - 4) * 4.11; p.glass.wall(z - 0.55, z + 0.55, y, y + 2.3, 0.02, C.white, cellOf(f * 5 + z)); }
  b.at(WING.x0, 0, WEST).wall(-0.55, WING.z0, -3, y0, 0, C.annex); b.at(WING.x0, -0.55, FACE_NORTH).wall(0, 13.4, -3, y0, 0, C.annex);
}
const cellOf = (n: number): [number, number, number, number] => { const i = Math.abs(Math.round(Math.sin(n * 12.9) * 43758)) % 16, c = i % 8, r = i >> 3; return [c / 8 + 0.004, 1 - (r + 1) / 4 + 0.002, (c + 1) / 8 - 0.004, 1 - r / 4 - 0.002]; };

export function turrets(p: Parts) { turret(p, 1); turret(p, -1); }
