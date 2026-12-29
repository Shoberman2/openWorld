// The plan of the city: the projects that matter now stand in the middle of the view the city opens on, with room between them
// for a card over each one, so that they can be told apart at a glance. Whatever else there is stands around that. Rules only.
import type { Tier } from '../../../shared/types.ts';
import { onWindow, OPENING, perPixel, standAt, START } from '../city/mapView.ts';

/** A building that can be had: where it is, in meters from the middle, how high it is, and how high its roof is over the ground in the middle. `wide`: from its middle to a wall, about. `ring`: its outline (x, z, x, z, ...). */
export interface Plot { cx: number; cz: number; h: number; top: number; wide?: number; ring?: readonly number[] }

/** The window the plan is made for, and from how far it is looked at. (A larger one only has more room, and a view that is turned is laid out as well as it goes: arrange.ts.) */
const WINDOW = { width: 1440, height: 900, wide: 62, distance: 520 };
/** The part of it where the roofs are: under the edge there is room for the cards, and at the foot for what lies there (the small map, the operator). */
const FREE = { x0: 134, x1: 1306, y0: 146, y1: 836 }, TAKEN = [{ x0: 0, x1: 312, y0: 672, y1: 900 }, { x0: 1236, x1: 1440, y0: 792, y1: 900 }];
/** What a card and the room around it take of the window. */
const CARD = { x: 238, y: 132 };
/** So much of that is between two of them: the most that all of them can have. (In few and large steps: with one project more the others stay where they were.) */
export const ROOM = [1.04, .9, .74, .6, .5, .44];
/** The projects have their turn one after the other (studio/city.ts `planOf`), and `Repo.rank` says when: so many for each turn. */
export const TURN = 1000;
/** And they are never closer than this on the ground (meters). */
export const APART = 58;
/** How high the building of each size is: the more a project matters the taller, and none so tall that it hides the others. */
const HEIGHT: Record<Tier, readonly [number, number]> = { landmark: [45, 90], tower: [28, 62], midrise: [14, 40], small: [8, 24] };
/** That is for a city where one building in ten is higher than this. Where the towers are higher (New York), so are those of the projects, up to so many times: among them a low one would not be seen. */
const TALL = 82, TALLER = 2.2;
/** One that is a meter too low or too high is as good as one that is so much of the way to the edge farther out. And one that stands behind another, out of sight, as good as one that is this much farther. */
const WRONG = .014, HIDDEN = .8;

/**
 * The headquarters is the one building everybody looks for, and the only one the start screen is about: a tower of such a height near the middle
 * (`near`: how much that counts, `wrong`: a meter too high, and half a meter too low), with room for offices, and nothing before it.
 */
const CHIEF = { height: [60, 100], room: 500, near: .7, wrong: .012, hidden: .8 };

const opening = standAt(WINDOW.distance, { incline: OPENING.tilt, azimuth: OPENING.turn, north: 0, ceiling: 860 });
interface Eye { x: number; y: number; z: number }
/** Where the camera is then. */
const eyeOf = (stand: typeof opening, x = 0, z = 0): Eye => ({ x: x + Math.sin(stand.turn) * Math.cos(stand.incline) * stand.eye, y: 8 + Math.sin(stand.incline) * stand.eye, z: z + Math.cos(stand.turn) * Math.cos(stand.incline) * stand.eye });
const eye = eyeOf(opening);
/** And where it is while the start screen shows this building. */
function startEye(p: Plot): Eye {
  const { tilt, far } = START, stand = standAt(far, { incline: tilt, azimuth: OPENING.turn, north: 0, ceiling: 860 }), m = perPixel(far, WINDOW.wide, WINDOW.height), sin = Math.sin(stand.turn), cos = Math.cos(stand.turn);
  const across = WINDOW.width * START.right * m, down = START.up * WINDOW.height * m / Math.sin(tilt);
  return eyeOf(stand, p.cx - cos * across + sin * down, p.cz + sin * across + cos * down);
}
/** Where the opening view shows the roof of a building, in pixels. */
export const roofIn = (p: Pick<Plot, 'cx' | 'cz' | 'top'>) => onWindow(opening, { x: p.cx, y: p.top, z: p.cz }, WINDOW.wide, WINDOW.width, WINDOW.height);
/** The outline of a building, or a square where that is not known, and how far from its middle it reaches. */
const shapes = new WeakMap<Plot, { ring: readonly number[]; reach: number }>();
function shapeOf(p: Plot) {
  let is = shapes.get(p);
  if (!is) {
    const w = p.wide ?? 8, ring = p.ring ?? [p.cx - w, p.cz - w, p.cx + w, p.cz - w, p.cx + w, p.cz + w, p.cx - w, p.cz + w];
    let reach = 0;
    for (let i = 0; i < ring.length; i += 2) reach = Math.max(reach, Math.hypot(ring[i] - p.cx, ring[i + 1] - p.cz));
    shapes.set(p, is = { ring, reach });
  }
  return is;
}
/** How much of the roof of a building something else stands before in that view (or of what is `y` up in it, from another spot): 0 is nothing of it, 1 all. */
export function covered(p: Plot, others: readonly Plot[], from = eye, y = p.top): number {
  // Looked at in its middle and halfway to its corners.
  const { ring, reach } = shapeOf(p), corners = ring.length / 2, step = Math.max(1, corners / 8), spots = [{ x: p.cx, z: p.cz, seen: true }];
  for (let i = 0; i < corners; i += step) { const at = Math.floor(i) * 2; spots.push({ x: (p.cx + ring[at]) / 2, z: (p.cz + ring[at + 1]) / 2, seen: true }); }
  const dx = from.x - p.cx, dz = from.z - p.cz, far = Math.hypot(dx, dz), up = (from.y - y) / far;
  for (const o of others) {
    if (o === p || o.top <= y) continue;
    // (Most of them are far from the line to the camera, or lower than it is there: from the roof on it only climbs.)
    const it = shapeOf(o), ox = o.cx - p.cx, oz = o.cz - p.cz, along = (ox * dx + oz * dz) / far, near = along - it.reach - reach;
    if (along < -it.reach || near > far || o.top <= y + Math.max(0, near) * up || Math.abs(ox * dz - oz * dx) / far > it.reach + reach) continue;
    for (const spot of spots) if (spot.seen && before(it.ring, o.top, spot.x, y, spot.z, from)) spot.seen = false;
  }
  return spots.filter((spot) => !spot.seen).length / spots.length;
}
/** Whether a building with this outline stands before a spot: the line from there to the camera goes in or out of it under its roof. */
function before(ring: readonly number[], top: number, x: number, y: number, z: number, from: Eye): boolean {
  const dx = from.x - x, dz = from.z - z, dy = from.y - y;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const ax = ring[j] - x, az = ring[j + 1] - z, bx = ring[i] - ring[j], bz = ring[i + 1] - ring[j + 1], turn = dx * bz - dz * bx;
    if (Math.abs(turn) < 1e-9) continue;
    const t = (ax * bz - az * bx) / turn, u = (ax * dz - az * dx) / turn;
    if (t > 0 && t < 1 && u >= 0 && u <= 1 && y + dy * t < top) return true;
  }
  return false;
}
/** Whether a building is out of that view: there is where everybody else stands. */
export function outOfView(p: Pick<Plot, 'cx' | 'cz' | 'top'>): boolean {
  const { x, y } = roofIn(p);
  return Math.hypot(p.cx, p.cz) > 900 || x < -10 || x > WINDOW.width + 10 || y < -10 || y > WINDOW.height + 10;
}

const middle = { x: (FREE.x0 + FREE.x1) / 2, y: (FREE.y0 + FREE.y1) / 2 }, wide = (FREE.x1 - FREE.x0) / 2, high = (FREE.y1 - FREE.y0) / 2;
/** How far from the middle of that view: 1 is at the edge. */
const out = ({ x, y }: { x: number; y: number }) => Math.hypot((x - middle.x) / wide, (y - middle.y) / high);
/** The buildings with their roofs where there is room for a card over them. */
const inside = <P extends Plot>(plots: readonly P[], spot: (p: Plot) => { x: number; y: number }) => plots.filter((p) => { const { x, y } = spot(p); return Math.hypot(p.cx, p.cz) < 900 && x >= FREE.x0 && x <= FREE.x1 && y >= FREE.y0 && y <= FREE.y1 && !TAKEN.some((t) => x > t.x0 && x < t.x1 && y > t.y0 && y < t.y1); });
/** How much taller than elsewhere what matters has to be in this city. */
function tallerIn(all: readonly Plot[]) {
  const heights = all.filter((p) => Math.hypot(p.cx, p.cz) < 500).map((p) => p.h).sort((a, b) => a - b);
  return Math.min(TALLER, Math.max(1, (heights[Math.floor(heights.length * .9)] ?? 0) / TALL));
}

/** The building of the headquarters, which picks before everybody else. */
export function headquarters<P extends Plot>(plots: readonly P[], fits: (plot: P) => boolean, all: readonly Plot[] = plots): P | null {
  const taller = tallerIn(all), [lo, hi] = CHIEF.height.map((h) => h * taller);
  const plain = new Map(inside(plots, roofIn).map((p) => [p, out(roofIn(p)) * CHIEF.near + Math.max(0, 2 * (lo - p.h), p.h - hi) * CHIEF.wrong / taller + Math.max(0, CHIEF.room - (2 * (p.wide ?? 8)) ** 2) / 1000]));
  let best: P | null = null, least = Infinity;
  for (const p of [...plain.keys()].sort((a, b) => plain.get(a)! - plain.get(b)! || a.cx - b.cx || a.cz - b.cz)) {
    if (plain.get(p)! >= least) break;
    // (On the start screen it is seen from the side: the upper half of its walls is what counts.)
    const from = startEye(p), cost = plain.get(p)! + CHIEF.hidden * (covered(p, all) + [0, .25, .5].reduce((sum, part) => sum + covered(p, all, from, p.top - p.h * part), 0) / 3);
    if (cost < least && fits(p)) { best = p; least = cost; }
  }
  return best;
}

/**
 * A plot for each project, who comes first nearest to the middle. `fits`: whether a project can have that one (it needs a wall with
 * a street before it). `taken`: what stands there already. `all`: every building there is, for what one stands behind. A project that
 * finds none has none.
 */
export function downtown<R extends { tier: Tier }, P extends Plot>(projects: readonly R[], plots: readonly P[], fits: (project: R, plot: P) => boolean, taken: readonly Plot[] = [], all: readonly Plot[] = plots): Map<R, P> {
  const at = new Map<Plot, { x: number; y: number }>(), spot = (p: Plot) => { let is = at.get(p); if (!is) at.set(p, is = roofIn(p)); return is; };
  const within = inside(plots, spot), taller = tallerIn(all);
  // (What stands before one is only looked for when it is thought of: that takes a while, and most of them never are.)
  const behind = new Map<P, number>(), hidden = (p: P) => { let is = behind.get(p); if (is === undefined) behind.set(p, is = covered(p, all)); return is; };
  const byTier = new Map<Tier, { p: P; cost: number }[]>(), first = (tier: Tier) => {
    let list = byTier.get(tier);
    if (!list) {
      const [lo, hi] = HEIGHT[tier].map((h) => h * taller);
      byTier.set(tier, list = within.map((p) => ({ p, cost: out(spot(p)) + Math.max(0, lo - p.h, p.h - hi) * WRONG / taller })).sort((a, b) => a.cost - b.cost || a.p.cx - b.p.cx || a.p.cz - b.p.cz));
    }
    return list;
  };
  const apart = (a: Plot, b: Plot, room: number) => { const p = spot(a), q = spot(b); return (Math.abs(p.x - q.x) >= CARD.x * room || Math.abs(p.y - q.y) >= CARD.y * room) && Math.hypot(a.cx - b.cx, a.cz - b.cz) >= APART; };
  /** The best one for a project with this much room around it. */
  const find = (project: R, stand: readonly Plot[], room: number): P | null => {
    let best: P | null = null, least = Infinity;
    for (const { p, cost } of first(project.tier)) {
      if (cost >= least) break;
      if (!stand.every((s) => s !== p && apart(s, p, room)) || cost + hidden(p) * HIDDEN >= least || !fits(project, p)) continue;
      best = p; least = cost + hidden(p) * HIDDEN;
    }
    return best;
  };
  let best = new Map<R, P>();
  for (const [i, room] of ROOM.entries()) {
    const got = new Map<R, P>(), stand: Plot[] = [...taken];
    for (const project of projects) {
      let plot = find(project, stand, room);
      if (!plot) continue;
      // (Rather a little closer to somebody else than out of sight.)
      if (hidden(plot) > .5 && i + 1 < ROOM.length) { const closer = find(project, stand, ROOM[i + 1]); if (closer && hidden(closer) <= .5) plot = closer; }
      got.set(project, plot);
      stand.push(plot);
    }
    if (got.size > best.size) best = got;
    if (best.size === projects.length) break;
  }
  return best;
}
