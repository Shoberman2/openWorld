// The Plaza's repeating parts: walls with their openings, windows, balconies, brackets, garlands, balusters.
import { C, CELL, cell, noise, pick } from './plaza-look.ts';
import { LIFT, RISE } from './plaza-facts.ts';
import { Mesher, NO, shade, type Tint } from './plaza-mesher.ts';
import { BRICK, TILES } from './plaza-look.ts';

export interface Parts { brick: Mesher; stone: Mesher; tile: Mesher; trim: Mesher; glass: Mesher; gold: Mesher; globe: Mesher; flag: Mesher }
/** One mesher per material. `least`: the light copy, without faces smaller than so many square meters. */
export function parts(least = 0): Parts {
  const k = least ? 0.1 : 1, p: Parts = {
    brick: new Mesher(BRICK, 24000 * k), stone: new Mesher(null, 220000 * k), tile: new Mesher(TILES, 6000 * k), trim: new Mesher(null, 90000 * k),
    glass: new Mesher([1, 1], 12000), gold: new Mesher(null, 24000 * k), globe: new Mesher(null, 9000 * k), flag: new Mesher([1, 1], 1600),
  };
  for (const m of Object.values(p) as Mesher[]) { m.least = least; m.lift = LIFT; m.tall = RISE; }
  return p;
}
/** From here on heights count from the sidewalk of Fifth Avenue (0), or as on the drawings of the walls again (LIFT). */
export function level(p: Parts, lift: number) { for (const m of Object.values(p) as Mesher[]) m.lift = lift; }
/** Work on the wall that looks along `turn` through (x, z), with every material. */
export function face(p: Parts, x: number, z: number, turn: number, y = 0) { for (const m of Object.values(p) as Mesher[]) m.at(x, z, turn, y); }
export const EAST = Math.PI / 2, NORTH = Math.PI, SOUTH = 0, WEST = -Math.PI / 2;

/** An opening in a wall: its middle, width, sill and top (with `arch` the top is round). */
export interface Hole { u: number; w: number; y0: number; y1: number; arch?: boolean }

let picture: ((turn: number, depth: number, y: number) => boolean) | null = null;
/** For the light copy: tells which walls are already in its painted picture. */
export const onPicture = (f: typeof picture) => { picture = f; };

/** A wall from u0 to u1 and y0 to y1 in the plane d, with its openings left out. */
export function wall(m: Mesher, u0: number, u1: number, y0: number, y1: number, d: number, holes: Hole[], t: Tint) {
  if (picture) { if (!picture(m.turn, m.depth + d, y1)) m.wall(u0, u1, y0, y1, d, t); return; }
  const on = holes.filter((h) => h.u + h.w / 2 > u0 && h.u - h.w / 2 < u1 && h.y1 > y0 && h.y0 < y1);
  const ys = [...new Set([y0, y1, ...on.flatMap((h) => [h.y0, h.y1])].filter((y) => y >= y0 && y <= y1))].sort((a, b) => a - b);
  for (let i = 0; i + 1 < ys.length; i++) {
    const a = ys[i], b = ys[i + 1], here = on.filter((h) => h.y0 < b - 1e-6 && h.y1 > a + 1e-6).sort((p, q) => p.u - q.u);
    let u = u0;
    for (const h of here) { if (h.u - h.w / 2 > u + 1e-4) m.wall(u, h.u - h.w / 2, a, b, d, t); u = Math.max(u, h.u + h.w / 2); }
    if (u < u1 - 1e-4) m.wall(u, u1, a, b, d, t);
  }
  for (const h of on) if (h.arch) archCorners(m, h, d, t);
}
const ARC = 6, SMALL = NO.back | NO.top | NO.left | NO.right;
/** The wall between a round top and the square hole it was cut from. */
function archCorners(m: Mesher, h: Hole, d: number, t: Tint) {
  const r = h.w / 2, c = h.y1 - r;
  for (let i = 0; i < ARC; i++) {
    const a = Math.PI / 2 * i / ARC, b = Math.PI / 2 * (i + 1) / ARC;
    for (const s of [1, -1]) {
      const ax = h.u + s * Math.cos(a) * r, ay = c + Math.sin(a) * r, bx = h.u + s * Math.cos(b) * r, by = c + Math.sin(b) * r, e = h.u + s * r;
      if (s > 0) { m.tri3(ax, ay, d, e, h.y1, d, bx, by, d, t); } else m.tri3(ax, ay, d, bx, by, d, e, h.y1, d, t);
    }
  }
}
/** The sides of an opening, `deep` into the wall. */
export function reveal(m: Mesher, h: Hole, d: number, deep: number, t: Tint) {
  const a = h.u - h.w / 2, b = h.u + h.w / 2, k = d - deep, top = h.arch ? h.y1 - h.w / 2 : h.y1, dim = shade(t, 0.93);
  m.quad(a, h.y0, d, a, h.y0, k, a, top, k, a, top, d, dim); m.quad(b, h.y0, k, b, h.y0, d, b, top, d, b, top, k, dim);
  m.floor(a, b, k, d, h.y0, t);
  if (!h.arch) { m.quad(a, h.y1, k, b, h.y1, k, b, h.y1, d, a, h.y1, d, dim); return; }
  const r = h.w / 2;
  for (let i = 0; i < ARC * 2; i++) {
    const p = Math.PI * i / (ARC * 2), q = Math.PI * (i + 1) / (ARC * 2), px = h.u + Math.cos(p) * r, py = top + Math.sin(p) * r, qx = h.u + Math.cos(q) * r, qy = top + Math.sin(q) * r;
    m.quad(px, py, k, px, py, d, qx, qy, d, qx, qy, k, dim);
  }
}
let windowNo = 0;
export const countWindows = () => windowNo;
export const resetWindows = () => { windowNo = 0; };
/** A window set back in its wall. */
export function pane(p: Parts, h: Hole, d: number, deep = 0.28, kind: 'sash' | 'shop' | 'pane' | number = 'sash', t: Tint = C.terra) {
  windowNo++;
  // The same window looks the same in the near model and in the light copy's picture.
  const n = Math.round(h.u * 7.3) * 31 + Math.round(h.y0 * 5.1) * 17 + Math.round(p.glass.turn * 9 + p.glass.depth * 3) * 13;
  const c = typeof kind === 'number' ? cell(kind) : kind === 'sash' ? pick(n, CELL.sash, CELL.sashes) : kind === 'shop' ? pick(n, CELL.shop, CELL.shops) : pick(n, CELL.pane, CELL.panes);
  if (picture) { if (h.w * (h.y1 - h.y0) > 1.1 && !picture(p.glass.turn, p.glass.depth + d, h.y1)) p.glass.wall(h.u - h.w / 2, h.u + h.w / 2, h.y0, h.y1, d + 0.06, C.white, c); return; }
  reveal(p.stone, h, d, deep, t);
  p.glass.wall(h.u - h.w / 2, h.u + h.w / 2, h.y0, h.y1, d - deep, C.white, c);
}
/** The raised frame with ears and the sill on two small blocks that every window of the brick floors has. */
export function frame(m: Mesher, h: Hole, d: number, t: Tint, eared = true) {
  const a = h.u - h.w / 2, b = h.u + h.w / 2, w = 0.15, o = 0.07, ends = h.y0 > 32 ? NO.left | NO.right : 0;
  m.box(a - w, a, h.y0, h.y1, d, d + o, t, NO.back | NO.top | NO.bottom | (ends && NO.right)); m.box(b, b + w, h.y0, h.y1, d, d + o, t, NO.back | NO.top | NO.bottom | (ends && NO.left));
  const e = eared ? 0.12 : 0; m.box(a - w - e, b + w + e, h.y1, h.y1 + 0.2, d, d + o + 0.02, t, NO.back | NO.top | ends);
  m.box(a - w - 0.12, b + w + 0.12, h.y0 - 0.15, h.y0, d, d + 0.17, t, NO.back | ends);
  if (eared && h.y0 < 26) { m.box(a - w - 0.04, a - w + 0.18, h.y0 - 0.27, h.y0 - 0.15, d, d + 0.1, t, SMALL); m.box(b + w - 0.18, b + w + 0.04, h.y0 - 0.27, h.y0 - 0.15, d, d + 0.1, t, SMALL); }
}
const TURNED = [0.045, 0, 0.074, 0.34, 0.034, 0.7, 0.056, 1];
/** A row of turned balusters between two posts; the rail lies on top. */
export function balusters(m: Mesher, u0: number, u1: number, y0: number, h: number, d: number, t: Tint, step = 0.32, fat = 1.3) {
  const n = Math.max(1, Math.round((u1 - u0) / step)), pr = TURNED.map((v, i) => (i % 2 ? y0 + v * h : v * fat));
  for (let i = 0; i < n; i++) m.lathe(u0 + (i + 0.5) * (u1 - u0) / n, d, pr, 4, t);
}
/** The same standing along the depth of the wall (the ends of a balcony). */
export function balustersIn(m: Mesher, d0: number, d1: number, y0: number, h: number, u: number, t: Tint, step = 0.25) {
  const n = Math.max(1, Math.round((d1 - d0) / step)), pr = TURNED.map((v, i) => (i % 2 ? y0 + v * h : v * 1.15));
  for (let i = 0; i < n; i++) m.lathe(u, d0 + (i + 0.5) * (d1 - d0) / n, pr, 4, t);
}
/** A stone balcony before one window: a floor on two scrolled brackets, corner posts, balusters and a rail. */
export function balcony(m: Mesher, u: number, y: number, half: number, out: number, d: number, t: Tint, brackets = 0.75, high = 0.82) {
  m.molding(u - half - 0.08, u + half + 0.08, [0, y - 0.26, out - 0.12, y - 0.26, out, y - 0.12, out + 0.06, y, 0, y].map((v, i) => (i % 2 ? v : v ? v + d : d)), t, false);
  for (const s of [-1, 1]) { const e = u + s * (half + 0.08); if (s < 0) m.quad(e, y - 0.26, d, e, y - 0.26, d + out - 0.12, e, y, d + out + 0.06, e, y, d, t); else m.quad(e, y - 0.26, d + out - 0.12, e, y - 0.26, d, e, y, d, e, y, d + out + 0.06, t); }
  for (const s of [-1, 1]) {
    const c = u + s * (half - 0.16); console_(m, c, 0.26, y - 0.26 - brackets, y - 0.26, out * 0.78, d, t);
    m.box(c - 0.13, c + 0.13, y, y + high, d + out - 0.27, d + out - 0.01, t, NO.bottom);
    m.box(u + s * half - (s > 0 ? 0.13 : 0), u + s * half + (s > 0 ? 0 : 0.13), y + high - 0.14, y + high, d, d + out - 0.27, t, NO.back | NO.front);
  }
  m.box(u - half + 0.03, u + half - 0.03, y + high - 0.14, y + high, d + out - 0.26, d + out - 0.02, t, 0);
  balusters(m, u - half + 0.3, u + half - 0.3, y, high - 0.14, d + out - 0.14, t);
}
/** A scrolled bracket `w` wide from y0 up to y1, reaching `out` at its top. */
export function console_(m: Mesher, u: number, w: number, y0: number, y1: number, out: number, d: number, t: Tint) {
  const h = y1 - y0; m.molding(u - w / 2, u + w / 2, [d, y0, d + out * 0.3, y0 + h * 0.06, d + out * 0.42, y0 + h * 0.38, d + out * 0.9, y0 + h * 0.66, d + out, y1].map((v) => v), t, false);
  for (const s of [-1, 1]) { const e = u + s * w / 2, pr = [0, y0, out * 0.3, y0 + h * 0.06, out * 0.42, y0 + h * 0.38, out * 0.9, y0 + h * 0.66, out, y1]; for (let i = 0; i + 3 < pr.length; i += 2) { if (s < 0) m.quad(e, pr[i + 1], d, e, pr[i + 1], d + pr[i], e, pr[i + 3], d + pr[i + 2], e, pr[i + 3], d, t); else m.quad(e, pr[i + 1], d + pr[i], e, pr[i + 1], d, e, pr[i + 3], d, e, pr[i + 3], d + pr[i + 2], t); } }
}
/** A garland hung between two points. */
export function swag(m: Mesher, u0: number, u1: number, y: number, dip: number, d: number, t: Tint, r = 0.09) {
  const pts: number[] = [], n = 3;
  for (let i = 0; i <= n; i++) { const s = i / n; pts.push(u0 + (u1 - u0) * s, y - Math.sin(Math.PI * s) * dip, d + 0.05 + Math.sin(Math.PI * s) * 0.05); }
  m.bar(pts, r, t);
}
/** The band of brackets, drops and garlands over the windows of the twelfth floor. */
export function garlands(m: Mesher, at: number[], u0: number, u1: number, y0: number, y1: number, d: number, t: Tint, half = 0.86) {
  const posts = at.flatMap((u) => [u - half, u + half]).filter((u) => u > u0 && u < u1).sort((a, b) => a - b), h = y1 - y0;
  for (const u of posts) { m.box(u - 0.15, u + 0.15, y0 + h * 0.42, y1, d, d + 0.34, t); m.lathe(u, d + 0.13, [0, y0 - 0.12, 0.09, y0 + 0.1, 0.17, y0 + h * 0.3, 0.12, y0 + h * 0.45], 3, t, -1.6, 1.6); }
  const all = [u0 + 0.1, ...posts, u1 - 0.1];
  for (let i = 0; i + 1 < all.length; i++) if (all[i + 1] - all[i] > 0.75) swag(m, all[i] + 0.14, all[i + 1] - 0.14, y1 - 0.22, Math.min(0.42, (all[i + 1] - all[i]) * 0.17), d, t);
}
/** A raised frame on a plain panel. */
export function panel(m: Mesher, u0: number, u1: number, y0: number, y1: number, d: number, t: Tint, w = 0.09, o = 0.05) {
  m.box(u0, u1, y0, y0 + w, d, d + o, t); m.box(u0, u1, y1 - w, y1, d, d + o, t); m.box(u0, u0 + w, y0 + w, y1 - w, d, d + o, t, NO.back | NO.top | NO.bottom); m.box(u1 - w, u1, y0 + w, y1 - w, d, d + o, t, NO.back | NO.top | NO.bottom);
}
/** A shield in a scrolled frame. */
export function cartouche(m: Mesher, u: number, y: number, r: number, d: number, t: Tint) {
  const o: number[] = [], s: number[] = [];
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, k = i % 2 ? 0.86 : 1.08; o.push(u + Math.cos(a) * r * k * 0.88, y + Math.sin(a) * r * k * 1.1); }
  for (const [a, b] of [[0, -0.8], [0.42, -0.4], [0.5, 0.55], [0, 0.7], [-0.5, 0.55], [-0.42, -0.4]]) s.push(u + a * r, y + b * r);
  m.plate(o, d, d + 0.08, t); m.plate(s, d + 0.08, d + 0.17, t);
}
/** Stone laid in courses with open joints between them, from u0 to u1, around its openings. */
export function courses(m: Mesher, u0: number, u1: number, y0: number, y1: number, d: number, holes: Hole[], t: Tint, high = 0.55, joint = 0.045) {
  const n = Math.max(1, Math.round((y1 - y0) / high)), h = (y1 - y0) / n;
  const back = shade(t, 0.62);
  // From far away the joints only make the wall a little darker.
  if (picture) { wall(m, u0, u1, y0, y1, d, holes, shade(t, 0.94)); return; }
  for (let i = 0; i < n; i++) {
    const a = y0 + i * h, b = a + h, on = holes.filter((q) => q.y1 > a + h * 0.5 && q.y0 < a + h * 0.5).sort((p, q) => p.u - q.u);
    const k = 0.96 + noise(i * 3.1 + u0) * 0.06, tone = shade(t, Math.min(1, k)); let u = u0;
    const block = (p: number, q: number) => { if (q - p < 0.03) return; m.wall(p, q, a + 2 * joint, b, d, tone); m.quad(p, a, d - joint * 1.5, q, a, d - joint * 1.5, q, a + 2 * joint, d, p, a + 2 * joint, d, back); };
    for (const q of on) { block(u, q.u - q.w / 2); u = Math.max(u, q.u + q.w / 2); }
    block(u, u1);
  }
  for (const q of holes) if (q.arch && q.u > u0 && q.u < u1) archCorners(m, q, d, t);
  // What the openings take out of the course above and below them is walled up plainly.
  for (const q of holes) if (q.u > u0 && q.u < u1) {
    const above = Math.min(y1, y0 + Math.ceil((q.y1 - y0) / h - 0.5) * h), below = Math.max(y0, y0 + Math.floor((q.y0 - y0) / h + 0.5) * h);
    if (above > q.y1 + 0.01) m.wall(q.u - q.w / 2, q.u + q.w / 2, q.y1, above, d, t); if (below < q.y0 - 0.01) m.wall(q.u - q.w / 2, q.u + q.w / 2, below, q.y0, d, t);
  }
}
/** The teeth under a cornice. */
export function dentils(m: Mesher, u0: number, u1: number, y0: number, y1: number, d: number, out: number, t: Tint, step = 0.68) {
  const n = Math.max(1, Math.round((u1 - u0) / step)), w = (u1 - u0) / n;
  for (let i = 0; i < n; i++) m.box(u0 + (i + 0.25) * w, u0 + (i + 0.78) * w, y0, y1, d, d + out, t, NO.back | NO.top);
}
/** A finial: a turned vase with a flame. `s` = its height. */
export function finial(m: Mesher, u: number, y: number, d: number, s: number, t: Tint, seg = 5) {
  m.lathe(u, d, [0.13, 0, 0.05, 0.14, 0.05, 0.28, 0.17, 0.45, 0.06, 0.63, 0.1, 0.74, 0, 1].map((v, i) => (i % 2 ? y + v * s : v * s)), seg, t);
}
/** A raised round arch: middle, spring line, inner radius, width of the band. */
export function arch(m: Mesher, u: number, y: number, r: number, w: number, d0: number, d1: number, t: Tint, seg = 12) {
  for (let i = 0; i < seg; i++) {
    const a = Math.PI * i / seg, b = Math.PI * (i + 1) / seg, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), R = r + w;
    m.quad(u + ca * r, y + sa * r, d1, u + ca * R, y + sa * R, d1, u + cb * R, y + sb * R, d1, u + cb * r, y + sb * r, d1, t);
    m.quad(u + ca * R, y + sa * R, d1, u + ca * R, y + sa * R, d0, u + cb * R, y + sb * R, d0, u + cb * R, y + sb * R, d1, t);
    m.quad(u + ca * r, y + sa * r, d0, u + ca * r, y + sa * r, d1, u + cb * r, y + sb * r, d1, u + cb * r, y + sb * r, d0, t);
  }
}
export function disc(m: Mesher, u: number, y: number, r: number, d: number, t: Tint, thick = 0.07, seg = 10) { const o: number[] = []; for (let i = 0; i < seg; i++) { const a = i / seg * Math.PI * 2; o.push(u + Math.cos(a) * r, y + Math.sin(a) * r); } m.plate(o, d, d + thick, t); }
