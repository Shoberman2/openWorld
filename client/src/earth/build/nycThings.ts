// What stands on New York's sidewalks and is painted on its streets, each at the spot the city (or the map) has it on record:
// trees by their kind and the width of their trunk, hydrants, shelters, baskets, kiosks, racks, crosswalks.
import { Buf, hash01, strip } from './geo.ts';
import { MEDIAN, ROAD, SIDEWALK, type CityCrown, type CityThing, type CityTree, type CityWays, type Streetplan, type Thing } from './nycWays.ts';
import type { EdgeData } from './types.ts';

/** The habits of trees that are drawn (cityTrees.ts), and the number the first of them has among the kinds of trees. */
export const HABITS = ['round', 'spreading', 'vase', 'oval', 'small', 'columnar', 'conifer', 'weeping', 'airy'] as const;
export const FIRST_HABIT = 10;
/** How a grown tree of each habit differs from the usual: height, width of its crown. */
const GROWTH: Record<string, [number, number]> = { spreading: [1.12, 1.2], small: [0.62, 0.95], columnar: [1.05, 0.5], conifer: [1.1, 0.7], vase: [1.05, 1.05], oval: [1, 0.82], weeping: [0.85, 1.1], airy: [0.98, 0.95] };

/** How tall and how wide a tree is whose trunk is so thick, and the number of its kind. (As the laser scan saw it; elsewhere from measured street trees: they grow fast and then slowly.) */
export function cityTree(t: CityTree, luck: number) {
  const d = Math.max(2, t.trunk), [up, out] = GROWTH[t.habit] ?? [1, 1], some = 0.9 + luck * 0.2;
  return { tall: t.tall || (3 + 17 * (1 - Math.exp(-d / 15))) * up * some, wide: t.wide || (1.8 + 13.5 * (1 - Math.exp(-d / 17))) * out * some, kind: FIRST_HABIT + Math.max(0, HABITS.indexOf(t.habit as (typeof HABITS)[number])) };
}

/** What grows in New York's gardens and woods, for a crown of which only its size is known: oaks and maples most, sweet gums and tulip trees, locusts, some elms and pines. */
export function crownTree(c: CityCrown, luck: number) {
  const habit = c.wide < 6 ? (luck < 0.45 ? 'small' : luck < 0.7 ? 'oval' : luck < 0.82 ? 'conifer' : 'round') : luck < 0.58 ? 'round' : luck < 0.75 ? 'oval' : luck < 0.86 ? 'airy' : luck < 0.94 ? 'spreading' : luck < 0.98 ? 'vase' : 'conifer';
  // (As in cityTree: a crown so wide belongs to a trunk so thick, and that to a tree so tall.)
  const d = -17 * Math.log(1 - Math.min(0.97, Math.max(0.02, (c.wide - 1.8) / 13.5))), [up] = GROWTH[habit] ?? [1, 1];
  return { wide: c.wide * (habit === 'conifer' ? 0.85 : 1), tall: c.tall || Math.max(c.wide * 1.1, (3 + 17 * (1 - Math.exp(-d / 15))) * up * (0.92 + ((luck * 7) % 1) * 0.16)), kind: FIRST_HABIT + HABITS.indexOf(habit as (typeof HABITS)[number]) };
}

/** The kind of furniture a thing is drawn as (propGeometries in style.ts). */
const AS: Partial<Record<Thing, number>> = { bench: 0, basket: 1, hydrant: 2, mailbox: 4, subway: 6, newsstand: 7, shelter: 8, kiosk: 23, rack: 24 };
/** How far in from the curb each is put up, at the least (m). */
const IN: Partial<Record<Thing, number>> = { bench: 1.1, basket: 0.55, hydrant: 0.5, mailbox: 0.6, newsstand: 1.6, shelter: 1.5, kiosk: 0.75, rack: 0.6, subway: 1.6 };
const PIT = 5, GRID = 30;

interface Spot { d: number; px: number; pz: number; tx: number; tz: number; s: number; edge: EdgeData }
export interface FurnishCtx {
  plan: Streetplan; size: number; edges: EdgeData[];
  /** The height things stand at here. */
  stand(x: number, z: number): number;
  /** How high the roof over a place is, where there is one. */
  roof?(x: number, z: number): number | undefined;
  /** The asphalt's height. */
  asphalt(x: number, z: number): number;
  built(x: number, z: number): boolean;
  wet(x: number, z: number): boolean;
  /** x, y, z, turn, kind each. */
  props: number[];
  /** x, y, z, turn, wide, tall, kind each. */
  trees: number[];
  paint: Buf;
}

/** The lamp posts whose place is on record: beside the asphalt with the arm out over it, or in a park, a short one with its lantern on top. */
export function lampPosts(plan: Streetplan, size: number, free: (x: number, z: number) => boolean): { x: number; z: number; turn: number; park: boolean }[] {
  const out: { x: number; z: number; turn: number; park: boolean }[] = [];
  /** The way to the nearest asphalt (or away from it), up to so far. */
  const toward = (x: number, z: number, road: boolean, most: number) => {
    for (let r = 0.75; r <= most; r += 0.5) for (let a = 0; a < 16; a++) { const dx = Math.sin(a * Math.PI / 8), dz = Math.cos(a * Math.PI / 8); if ((plan.at(x + dx * r, z + dz * r) === ROAD) === road) return { dx, dz, r }; }
    return null;
  };
  for (const t of plan.ways.things) {
    if (t.kind !== 'lamp') continue;
    let { x, z } = t;
    if (plan.at(x, z) === ROAD) { const w = toward(x, z, false, 4); if (!w) continue; x += w.dx * (w.r + 0.6); z += w.dz * (w.r + 0.6); }
    if (x < 0 || z < 0 || x >= size || z >= size || !free(x, z)) continue;
    const to = toward(x, z, true, 7);
    out.push({ x, z, turn: to ? Math.atan2(to.dx, to.dz) : 0, park: !to });
  }
  return out;
}

/** Puts them all there. Gives back the crossings that are on record, painted or not. */
export function furnish(c: FurnishCtx): { x: number; z: number }[] {
  const { plan, size } = c, grid = new Map<number, [EdgeData, number, number][]>();
  for (const e of c.edges) {
    if (!e.drive || e.bridge || e.cls === 'motorway' || e.cls === 'service') continue;
    let s = 0;
    for (let q = 2; q < e.pts.length; q += 2) {
      const ax = e.pts[q - 2], az = e.pts[q - 1], bx = e.pts[q], bz = e.pts[q + 1];
      for (let i = Math.floor((Math.min(ax, bx) - 16) / GRID); i <= Math.floor((Math.max(ax, bx) + 16) / GRID); i++)
        for (let j = Math.floor((Math.min(az, bz) - 16) / GRID); j <= Math.floor((Math.max(az, bz) + 16) / GRID); j++) { const k = i * 65536 + j, l = grid.get(k); if (l) l.push([e, q, s]); else grid.set(k, [[e, q, s]]); }
      s += Math.hypot(bx - ax, bz - az);
    }
  }
  /** The street nearest to a spot. */
  const near = (x: number, z: number, most: number): Spot | null => {
    let best: Spot | null = null;
    for (const [edge, q, s] of grid.get(Math.floor(x / GRID) * 65536 + Math.floor(z / GRID)) ?? []) {
      const ax = edge.pts[q - 2], az = edge.pts[q - 1], ex = edge.pts[q] - ax, ez = edge.pts[q + 1] - az, l = Math.hypot(ex, ez);
      if (l < 0.01) continue;
      const t = Math.max(0, Math.min(l, ((x - ax) * ex + (z - az) * ez) / l)), px = ax + (ex * t) / l, pz = az + (ez * t) / l, d = Math.hypot(x - px, z - pz);
      if (d < (best?.d ?? most)) best = { d, px, pz, tx: ex / l, tz: ez / l, s: s + t, edge };
    }
    return best;
  };
  const inside = (x: number, z: number) => x >= 0 && z >= 0 && x < size && z < size;
  /** Next to the asphalt: the nearest place that is off it. */
  const off = (x: number, z: number, most: number): [number, number] | null => {
    if (plan.at(x, z) !== ROAD) return [x, z];
    for (let r = 0.75; r <= most; r += 0.5) for (let a = 0; a < 12; a++) { const px = x + Math.cos(a * 0.5236) * r, pz = z + Math.sin(a * 0.5236) * r; if (plan.at(px, pz) !== ROAD) return [px + Math.cos(a * 0.5236) * 0.6, pz + Math.sin(a * 0.5236) * 0.6]; }
    return null;
  };

  for (const t of plan.ways.trees) {
    const at = off(t.x, t.z, 3);
    if (!at || !inside(...at)) continue;
    const [x, z] = at, on = plan.at(x, z), luck = hash01(Math.round(t.x * 16) * 7919 + Math.round(t.z * 16));
    if (!on && (c.built(x, z) || c.wet(x, z))) continue;
    const g = cityTree(t, luck), y = c.stand(x, z);
    // (On record beside a house, drawn a step inside it: it would grow out of the roof.)
    if ((c.roof?.(x, z) ?? -Infinity) > y + 1) continue;
    c.trees.push(x, y, z, luck * 6.28, g.wide, g.tall, g.kind);
    if (on !== SIDEWALK) continue;
    const s = near(x, z, 20);
    if (s) c.props.push(x, y + 0.004, z, Math.atan2(-s.tz, s.tx), PIT);
  }

  for (const t of plan.ways.crowns) {
    const on = plan.at(t.x, t.z);
    if (!inside(t.x, t.z) || on === ROAD || (!on && (c.built(t.x, t.z) || c.wet(t.x, t.z)))) continue;
    const luck = hash01(Math.round(t.x * 4) * 7919 + Math.round(t.z * 4)), g = crownTree(t, luck), y = c.stand(t.x, t.z), roof = c.roof?.(t.x, t.z) ?? -Infinity;
    // (Over a low terrace it stands on that, as the laser saw it; not in the middle of a house.)
    if (roof > y + 4) continue;
    c.trees.push(t.x, Math.max(y, roof), t.z, luck * 6.28, g.wide, g.tall, g.kind);
  }

  const taken = new Map<string, number>();
  for (const t of plan.ways.things) {
    const kind = AS[t.kind];
    if (kind === undefined) continue;
    const s = near(t.x, t.z, t.kind === 'subway' ? 40 : 26);
    let { x, z } = t, turn = 0;
    if (s) {
      const side = (x - s.px) * -s.tz + (z - s.pz) * s.tx >= 0 ? 1 : -1, rx = -s.tz * side, rz = s.tx * side;
      // Several on one spot (racks) stand in a row along the street.
      const key = `${t.kind} ${Math.round(x)},${Math.round(z)}`, n = taken.get(key) ?? 0;
      taken.set(key, n + 1);
      const along = n ? Math.ceil(n / 2) * (n % 2 ? 1 : -1) * 0.95 : 0, px = s.px + s.tx * along, pz = s.pz + s.tz * along;
      const curb = plan.at(px, pz) === ROAD ? plan.reach(px, pz, rx, rz, 24) : 0, least = curb + (IN[t.kind] ?? 0.6);
      // By the curb, on the side it is on record for; farther in only where the sidewalk really goes on.
      const d = s.d < least ? least : s.d > curb + 3.5 && plan.at(x, z) !== SIDEWALK ? least + 0.4 : s.d;
      if (curb && curb < 24) { x = px + rx * d; z = pz + rz * d; }
      turn = t.kind === 'subway' || t.kind === 'rack' ? Math.atan2(-s.tz, s.tx) : t.kind === 'kiosk' ? Math.atan2(s.tx, s.tz) : Math.atan2(-rx, -rz);
    }
    const on = plan.at(x, z);
    if (!inside(x, z) || on === ROAD || on === MEDIAN && t.kind !== 'bench' || (!on && (c.built(x, z) || c.wet(x, z)))) continue;
    c.props.push(x, c.stand(x, z), z, turn, kind);
  }

  // Crosswalks: from curb to curb where people cross.
  const crossings = plan.ways.things.filter((t) => t.kind === 'crossing' && inside(t.x, t.z)), done: [number, number, number, number][] = [];
  const Y = 0.04, bar = (ax: number, az: number, bx: number, bz: number, w: number) => strip(c.paint, ax, az, c.asphalt(ax, az) + Y, bx, bz, c.asphalt(bx, bz) + Y, w);
  for (const t of crossings) {
    if (!t.sub) continue;
    const s = near(t.x, t.z, 6);
    if (!s || plan.at(s.px, s.pz) !== ROAD) continue;
    const { px, pz, tx, tz } = s, nx = -tz, nz = tx;
    if (done.some(([x, z, dx, dz]) => Math.hypot(x - px, z - pz) < 5 && Math.abs(dx * tx + dz * tz) > 0.8)) continue;
    const r = plan.reach(px, pz, nx, nz, 28), l = plan.reach(px, pz, -nx, -nz, 28);
    if (r >= 28 || l >= 28 || r + l < 4) continue;
    done.push([px, pz, tx, tz]);
    const half = r + l > 14 ? 1.8 : 1.5;
    if (t.sub !== 2) for (let o = -l + 0.55; o < r - 0.3; o += 1.22) {
      const x = px + nx * o, z = pz + nz * o;
      if (plan.at(x - tx * half, z - tz * half) === ROAD && plan.at(x + tx * half, z + tz * half) === ROAD) bar(x - tx * half, z - tz * half, x + tx * half, z + tz * half, 0.61);
    }
    if (t.sub !== 1) for (const e of [-half, half]) {
      // (In pieces, to follow the ground.)
      const x = px + tx * e, z = pz + tz * e, n = Math.ceil((r + l - 0.4) / 3), at = (i: number) => -l + 0.2 + ((r + l - 0.4) * i) / n;
      for (let i = 0; i < n; i++) if (plan.at(x + nx * (at(i) + at(i + 1)) / 2, z + nz * (at(i) + at(i + 1)) / 2) === ROAD) bar(x + nx * at(i), z + nz * at(i), x + nx * at(i + 1), z + nz * at(i + 1), 0.3);
    }
    // Where cars wait for it: a line across the lanes that lead there.
    let len = 0;
    for (let q = 2; q < s.edge.pts.length; q += 2) len += Math.hypot(s.edge.pts[q] - s.edge.pts[q - 2], s.edge.pts[q + 1] - s.edge.pts[q - 1]);
    const toB = s.s > len / 2, lanes = toB ? s.edge.lanesF : s.edge.lanesB, both = s.edge.lanesF > 0 && s.edge.lanesB > 0;
    if (!lanes || Math.min(s.s, len - s.s) > 22 || len < 25) continue;
    const back = (half + 1.3) * (toB ? -1 : 1), x = px + tx * back, z = pz + tz * back;
    if (plan.at(x, z) !== ROAD) continue;
    const from = both ? (toB ? 0.25 : -l + 0.3) : -l + 0.3, to = both ? (toB ? r - 0.3 : -0.25) : r - 0.3, n = Math.max(1, Math.ceil((to - from) / 3));
    for (let i = 0; i < n; i++) { const a = from + ((to - from) * i) / n, b = from + ((to - from) * (i + 1)) / n; if (plan.at(x + (nx * (a + b)) / 2, z + (nz * (a + b)) / 2) === ROAD) bar(x + nx * a, z + nz * a, x + nx * b, z + nz * b, 0.4); }
  }
  return crossings;
}

/** For the far tiles: the larger trees only, as [x, y, z, turn, wide, tall, kind]. */
export function farTrees({ trees, crowns }: CityWays, size: number, ground: (x: number, z: number) => number, wet: (x: number, z: number) => boolean) {
  const out: number[] = [];
  for (const t of trees) {
    if (t.trunk < 9 || t.x < 0 || t.z < 0 || t.x >= size || t.z >= size || wet(t.x, t.z)) continue;
    const luck = hash01(Math.round(t.x * 16) * 7919 + Math.round(t.z * 16)), g = cityTree(t, luck);
    out.push(t.x, ground(t.x, t.z), t.z, luck * 6.28, g.wide, g.tall, g.kind);
  }
  for (const t of crowns) {
    if (t.wide < 6 || t.x < 0 || t.z < 0 || t.x >= size || t.z >= size || wet(t.x, t.z)) continue;
    const luck = hash01(Math.round(t.x * 4) * 7919 + Math.round(t.z * 4)), g = crownTree(t, luck);
    out.push(t.x, ground(t.x, t.z), t.z, luck * 6.28, g.wide, g.tall, g.kind);
  }
  return out;
}
export type { CityThing };
