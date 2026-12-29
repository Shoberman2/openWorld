// The Plaza from further away: a few thousand triangles. Its walls are pictures, painted by the very code that builds the
// near model (each front draws itself, flat, on a canvas), so windows, balconies and colors stand where they stand up close.
import * as THREE from 'three';
import { nightMats } from './kit.ts';
import { street } from './plaza-door.ts';
import { LIFT, PLANE, RISE, STEP, WING, Y } from './plaza-facts.ts';
import { court, eastFront, lowerFloors, northFront, pavilionTops, southFront, turrets } from './plaza-fronts.ts';
import { C, canvas, lamplit, plazaMats, texture } from './plaza-look.ts';
import { Mesher, type Tint } from './plaza-mesher.ts';
import { EAST, NORTH, SOUTH, onPicture, parts, resetWindows, type Parts } from './plaza-parts.ts';
import { roofs } from './plaza-roof.ts';

/** Pixels per meter of wall, and the size of the picture that holds all three fronts. */
const S = 7, WIDE = 1024, HIGH = 1024;
/** The pictures reach this far under the drawings' zero, down to the sidewalk of Fifth Avenue. */
const FOOT = 0.6;
interface Sheet { turn: number; plane: number; u0: number; u1: number; top: number; x: number; y: number; draw: (p: Parts) => void }
export const SHEETS: Sheet[] = [
  { turn: EAST, plane: PLANE.east, u0: -31, u1: 31, top: 70, x: 0, y: 0, draw: (p) => { lowerFloors(p); eastFront(p); pavilionTops(p); street(p); } },
  { turn: SOUTH, plane: PLANE.south, u0: -43.9, u1: 43, top: 67.5, x: 415, y: 0, draw: (p) => { lowerFloors(p); southFront(p); street(p); } },
  { turn: NORTH, plane: -PLANE.north, u0: -43, u1: 33.5, top: 67.5, x: 0, y: 512, draw: (p) => { lowerFloors(p); northFront(p); street(p); } },
];

const srgb = (v: number) => { const c = v / 65535; return Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)); };
interface Pens { day: CanvasRenderingContext2D; night: CanvasRenderingContext2D; rough: CanvasRenderingContext2D; windows: [CanvasImageSource, CanvasImageSource]; at: Sheet }
/** Takes the same calls as a mesher, but paints what lies in one front's plane. */
class Painter extends Mesher {
  private on = false; private shift = 0; private deep = 0; private inks = new Map<Tint, string[]>();
  /** `shine`: its color at night, for lamps. */
  constructor(private pens: Pens, private tone: number, private shine = '') { super(null, 1); }
  at(x: number, z: number, turn: number, y = 0) {
    super.at(x, z, turn, y); const s = Math.sin(turn), c = Math.cos(turn);
    this.on = Math.abs(turn - this.pens.at.turn) < 0.01 && !y; this.shift = x * c - z * s; this.deep = x * s + z * c;
    return this;
  }
  private near(d: number) { const q = this.deep + d - this.pens.at.plane; return this.on && q > -3.2 && q < 0.75; }
  private X(u: number) { const a = this.pens.at; return a.x + (u + this.shift - a.u0) * S; }
  private Y(y: number) { const a = this.pens.at; return a.y + (a.top - y - this.lift + LIFT) * S; }
  /** Its color as it stands (0), looking up (1), or looking down, in its own shadow (2). */
  private ink(t: Tint, side: number) {
    let l = this.inks.get(t); if (!l) this.inks.set(t, (l = [1, 1.06, 0.5].map((k) => `rgb(${t.map((v) => srgb(Math.min(65535, v * k * this.tone))).join()})`)));
    return l[side];
  }
  private fill(pts: number[], style: string) {
    const { day, night, rough } = this.pens; day.fillStyle = style; day.beginPath(); for (let i = 0; i < pts.length; i += 2) { const x = this.X(pts[i]), y = this.Y(pts[i + 1]); if (i) day.lineTo(x, y); else day.moveTo(x, y); } day.closePath(); day.fill();
    // Whatever stands before a window also hides its light and its shine.
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (let i = 0; i < pts.length; i += 2) { x0 = Math.min(x0, pts[i]); x1 = Math.max(x1, pts[i]); y0 = Math.min(y0, pts[i + 1]); y1 = Math.max(y1, pts[i + 1]); }
    if ((x1 - x0) * (y1 - y0) > 0.05) for (const g of [night, rough]) g.fillRect(this.X(x0), this.Y(y1), (x1 - x0) * S, (y1 - y0) * S);
    if (this.shine) { night.fillStyle = this.shine; night.fillRect(this.X(x0), this.Y(y1), Math.max(1, (x1 - x0) * S), Math.max(1, (y1 - y0) * S)); night.fillStyle = '#000'; }
  }
  vert() { return 0; }
  tri() { /* nothing to paint */ }
  quad(u0: number, y0: number, d0: number, u1: number, y1: number, d1: number, u2: number, y2: number, d2: number, u3: number, y3: number, d3: number, t: Tint, cell?: ArrayLike<number>) {
    if (!this.near((d0 + d2) / 2)) return 0;
    const ax = u2 - u0, ay = y2 - y0, az = d2 - d0, bx = u3 - u1, by = y3 - y1, bz = d3 - d1, c = ax * by - ay * bx, b = az * bx - ax * bz; if (c < 0.02) return 0;
    if (cell) {
      const { day, night, rough, windows: [a, e] } = this.pens, w = (a as HTMLCanvasElement).width, h = (a as HTMLCanvasElement).height, sx = cell[0] * w, sy = (1 - cell[3]) * h, sw = (cell[2] - cell[0]) * w, sh = (cell[3] - cell[1]) * h, x = this.X(u0), y = this.Y(y2), W = (u1 - u0) * S, H = (y2 - y0) * S;
      day.drawImage(a, sx, sy, sw, sh, x, y, W, H); night.drawImage(e, sx, sy, sw, sh, x, y, W, H); rough.save(); rough.fillStyle = '#4a4a4a'; rough.fillRect(x + W * 0.1, y + H * 0.05, W * 0.8, H * 0.9); rough.restore(); return 0;
    }
    this.fill([u0, y0, u1, y1, u2, y2, u3, y3], this.ink(t, b > c * 0.4 ? 1 : b < -c * 0.4 ? 2 : 0)); return 0;
  }
  tri3(u0: number, y0: number, d0: number, u1: number, y1: number, _d1: number, u2: number, y2: number, _d2: number, t: Tint) { if (this.near(d0) && (u1 - u0) * (y2 - y0) - (y1 - y0) * (u2 - u0) > 0) this.fill([u0, y0, u1, y1, u2, y2], this.ink(t, 0)); }
  lathe(u: number, d: number, pr: number[], _seg: number, t: Tint) {
    if (!this.near(d)) return; const a: number[] = [], b: number[] = []; for (let i = 0; i < pr.length; i += 2) { a.push(u + pr[i], pr[i + 1]); b.unshift(u - pr[i], pr[i + 1]); } this.fill([...a, ...b], this.ink(t, 0));
  }
  bar(p: number[], r: number, t: Tint) {
    if (!this.near(p[2])) return; const g = this.pens.day; g.strokeStyle = this.ink(t, 0); g.lineWidth = Math.max(0.5, 2 * r * S); g.beginPath(); for (let i = 0; i < p.length; i += 3) { if (i) g.lineTo(this.X(p[i]), this.Y(p[i + 1])); else g.moveTo(this.X(p[i]), this.Y(p[i + 1])); } g.stroke();
  }
  plate(o: number[], _d0: number, d1: number, t: Tint) { if (this.near(d1)) this.fill(o, this.ink(t, 0)); }
}

let look: { mat: THREE.MeshStandardMaterial; todo: (() => void)[] } | null = null;
/** The material with the painted fronts. It starts plain; every call of `paintMore` adds one front. */
function painted() {
  if (look) return look;
  const mat = lamplit(new THREE.MeshStandardMaterial({ roughness: 1, emissive: 0xffffff, emissiveIntensity: 0 }), true), todo: (() => void)[] = []; mat.userData.glow = 1.25; nightMats.push(mat); look = { mat, todo };
  if (typeof document === 'undefined') return look;
  const glass = plazaMats().glass, make = (fill: string) => { const c = canvas(WIDE, HIGH), g = c.getContext('2d')!; g.fillStyle = fill; g.fillRect(0, 0, WIDE, HIGH); return g; };
  const day = make('#cdc2b1'), night = make('#000'), rough = make('#c4c4c4'), maps = [day, night, rough].map((g) => texture(g.canvas)); maps[2].colorSpace = THREE.NoColorSpace;
  [mat.map, mat.emissiveMap, mat.roughnessMap] = maps;
  for (const at of SHEETS) todo.push(() => {
    const pens: Pens = { day, night, rough, windows: [glass.map!.image as HTMLCanvasElement, glass.emissiveMap!.image as HTMLCanvasElement], at };
    for (const g of [day, night, rough]) { g.save(); g.beginPath(); g.rect(at.x, at.y, (at.u1 - at.u0) * S, (at.top + FOOT) * S); g.clip(); } night.fillStyle = '#000'; rough.fillStyle = '#c4c4c4';
    const pen = new Painter(pens, 1), brick = new Painter(pens, 0.96), lamp = new Painter(pens, 1, '#ffd9a2'); pen.lift = brick.lift = lamp.lift = LIFT; resetWindows();
    at.draw({ brick, stone: pen, tile: pen, trim: pen, glass: pen, gold: pen, globe: lamp, flag: pen });
    for (const g of [day, night, rough]) g.restore(); for (const m of maps) m.needsUpdate = true;
  });
  return look;
}
/** Paint one more front; false when all of them are done. */
export function paintMore() { const t = look?.todo.shift(); t?.(); return !!look?.todo.length; }

/** The fronts themselves: stretches of wall that carry the picture. */
function panels() {
  const m = new Mesher([1, 1], 400), F = PLANE.foot, white = C.white; m.lift = LIFT; m.tall = RISE;
  const put = (i: number, plane: number, u0: number, u1: number, y0: number, y1: number) => {
    const s = SHEETS[i], x = (u: number) => (s.x + (u - s.u0) * S) / WIDE, y = (h: number) => 1 - (s.y + (s.top - h) * S) / HIGH; m.at(0, 0, s.turn);
    // Below the sidewalk the picture ends: that strip repeats its last row.
    const low = Math.max(-FOOT, y0); m.wall(u0, u1, low, y1, plane, white, [x(u0), y(low), x(u1), y(y1)]); if (y0 < low) m.wall(u0, u1, y0, low, plane, white, [x(u0), y(low + 0.1), x(u1), y(low + 0.35)]);
  };
  const low = 18.28, both = (i: number, plane: number, u0: number, u1: number, top: number, l0 = u0, l1 = u1) => { put(i, plane + F, l0, l1, -3, low); put(i, plane, u0, u1, low, top); };
  const [a, b] = STEP.mid, t = STEP.turret;
  both(0, PLANE.east, -t, -b, Y.parapet, -29.6); both(0, PLANE.eastMid, -b, -a, 65.97); both(0, PLANE.east, -a, t, Y.parapet, -a, 29.6);
  both(1, PLANE.annex, PLANE.annexWest, STEP.annex, 65.98); put(1, PLANE.annex, WING.x0, PLANE.annexWest, -3, 35.5); both(1, PLANE.southMid, STEP.annex, STEP.southEast, 65.98); both(1, PLANE.south, STEP.southEast, STEP.corner, 65.98, STEP.southEast, 41.4);
  both(2, -PLANE.north, -STEP.corner, -STEP.northEast, 65.98, -41.4); both(2, -PLANE.northMid, -STEP.northEast, -STEP.northInner, 61.9); both(2, -PLANE.northWest, -STEP.northInner, -STEP.northWest, 61.9); both(2, -PLANE.north, -STEP.northWest, -PLANE.west, 65.98);
  return m;
}

/** Builds the light copy in steps of a few milliseconds, like the near model. */
export function* farly(g: THREE.Group) {
  const p = parts(1.1), m = plazaMats(); resetWindows(); yield;
  const covered = (turn: number, depth: number, y: number) => SHEETS.some((s) => Math.abs(s.turn - turn) < 0.01 && Math.abs(depth - s.plane) < 2.6 && y < (s.turn === EAST ? 70 : 67.5));
  for (const f of [lowerFloors, eastFront, northFront, southFront, turrets, pavilionTops, court, roofs, street]) { onPicture(covered); f(p); onPicture(null); yield; }
  g.add(panels().mesh(painted().mat, 'plaza-walls'));
  for (const k of Object.keys(p) as (keyof Parts)[]) if (p[k].verts) g.add(p[k].mesh(m[k], `plaza-far-${k}`, k !== 'globe' && k !== 'glass'));
}
export function plazaFar() { const g = new THREE.Group(); g.name = 'plaza-far'; for (const _ of farly(g)) { /* all of it now */ } return g; }
