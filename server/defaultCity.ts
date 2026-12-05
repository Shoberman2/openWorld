// The Default City: a made-up island downtown that needs no real place and no network. It is served
// through the same routes as the real world (vector tiles in the OpenMapTiles schema, terrain tiles in
// terrarium encoding), so the streaming world builds it exactly like New York or San Francisco: streets
// with sidewalks and traffic, towers and apartment blocks, parks, cafes, the sea around it. Nothing in
// the client knows it is invented.
//
// It sits in open ocean (southwest of Bermuda), where the real map is empty water, inside a single tile.
import { deflateSync } from 'node:zlib';
import Pbf from 'pbf';
import type { GeoPlace } from '../shared/types.ts';
import { DEFAULT_CITY } from '../shared/defaultCity.ts';

// ---------- where it is ----------

const WORLD = 2 * Math.PI * 6378137;
const Z = 14, EXT = 4096, UNITS = 2 ** Z * EXT;
const PHI = (DEFAULT_CITY.lat * Math.PI) / 180;
/** Ground meters per unit of the zoom-14 tile grid, here. Everything is snapped to that grid so the same corner lands on the same number in every tile. */
const U = (WORLD / UNITS) * Math.cos(PHI);
const GX0 = Math.round(((DEFAULT_CITY.lon + 180) / 360) * UNITS);
const GY0 = Math.round(((1 - Math.log(Math.tan(PHI) + 1 / Math.cos(PHI)) / Math.PI) / 2) * UNITS);
/** City meters (x east, s south of the central plaza) to grid units. */
const gx = (x: number) => GX0 + Math.round(x / U);
const gy = (s: number) => GY0 + Math.round(s / U);

/** Past this far from the plaza (meters) the real map answers again. */
const REACH = 9000;

// ---------- the plan ----------

const AVES = 12, STREETS = 14, PITCH_X = 116, PITCH_S = 78;
const ax = (i: number) => (i - (AVES - 1) / 2) * PITCH_X;
const sy = (j: number) => (j - (STREETS - 1) / 2) * PITCH_S;
/** The island: a rectangle with cut corners. */
const HX = 740, HS = 600, CUT = 120;
const ISLAND: [number, number][] = [
  [-HX + CUT, -HS], [HX - CUT, -HS], [HX, -HS + CUT], [HX, HS - CUT], [HX - CUT, HS], [-HX + CUT, HS], [-HX, HS - CUT], [-HX, -HS + CUT],
];

type RoadClass = 'primary' | 'secondary' | 'tertiary' | 'minor';
const aveClass = (i: number): RoadClass => (i === 0 || i === AVES - 1 ? 'tertiary' : i === 5 ? 'primary' : i === 2 || i === 6 || i === 9 ? 'secondary' : 'minor');
const streetClass = (j: number): RoadClass => (j === 0 || j === STREETS - 1 ? 'tertiary' : j === 7 ? 'primary' : j === 3 || j === 10 ? 'secondary' : 'minor');
const ordinal = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : Math.min(n % 10, 4) % 4]}`;
const aveName = (i: number) => (i === 0 ? 'West Shore Drive' : i === AVES - 1 ? 'East Shore Drive' : `${ordinal(i)} Avenue`);
const STREET_NAMES = ['North Shore Drive', 'Alder Street', 'Birch Street', 'Cedar Street', 'Dogwood Street', 'Elm Street', 'Fir Street', 'Main Street', 'Hazel Street', 'Ivy Street', 'Juniper Street', 'Laurel Street', 'Maple Street', 'South Shore Drive'];
/** From the middle of a road to the building line: half the roadway, the sidewalk, a little air. */
const SETBACK: Record<RoadClass, number> = { primary: 10.8, secondary: 9.8, tertiary: 8.8, minor: 7 };

/** Founders Park takes four blocks: the avenue and the street that would cross it stop at its edge. */
const PARK = { c0: 2, c1: 4, r0: 3, r1: 5 };
const POCKETS: [number, number, string][] = [[8, 2, 'Lantern Square'], [1, 9, 'Mill Green'], [8, 9, 'Kite Park']];
const PLAZA = { c: 5, r: 6 };

type Props = Record<string, string | number | boolean>;
interface Line { layer: string; props: Props; pts: number[]; minZ: number }
interface Area { layer: string; props: Props; ring: number[]; minZ: number; id?: number }
interface Point { layer: string; props: Props; x: number; y: number; minZ: number }
interface City { lines: Line[]; areas: Area[]; points: Point[]; island: number[] }

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rect = (x0: number, s0: number, x1: number, s1: number) => [gx(x0), gy(s0), gx(x1), gy(s0), gx(x1), gy(s1), gx(x0), gy(s1)];

const CAFES = ['Tidewater Coffee', 'Lantern Cafe', 'Kestrel Coffee', 'Driftwood Cafe', 'Night Shift Coffee', 'Compile Cafe', 'Morning Commit Coffee', 'Harbor Light Cafe', 'Fog Bell Coffee', 'Paper Crane Cafe', 'Copper Kettle Cafe', 'Seabird Coffee', 'Blue Door Cafe', 'Low Tide Coffee', 'Second Draft Coffee', 'Lighthouse Cafe'];
const SHOPS: [string, string, string][] = [
  ['restaurant', '', 'The Ferry House'], ['restaurant', '', 'Saltline Kitchen'], ['restaurant', '', 'Juniper Table'], ['restaurant', '', 'Nine Lanterns'],
  ['restaurant', '', 'Harbor Noodle Bar'], ['restaurant', '', 'Pier Street Diner'], ['fast_food', '', 'Little Anchor Pizza'], ['restaurant', '', 'The Brass Whale'],
  ['restaurant', '', 'Green Bowl'], ['bar', '', 'The Keel'], ['bar', '', 'Dry Dock Tavern'], ['bar', '', 'Signal Bar'], ['bakery', '', 'Rise Bakery'],
  ['bakery', '', 'Crumb and Company'], ['grocery', 'supermarket', 'Island Grocer'], ['grocery', 'convenience', 'Corner Market'], ['grocery', 'deli', 'Shoreline Deli'],
  ['shop', 'books', 'Paper and Pine Books'], ['shop', 'music', 'Tide Records'], ['shop', 'hardware', 'The Hardware Store'], ['shop', 'toys', 'Kite and Sail'],
  ['clothing_store', 'clothes', 'Northshore Outfitters'], ['clothing_store', 'shoes', 'Cobble Shoes'], ['bank', '', 'Island Savings Bank'], ['bank', '', 'First Harbor Bank'],
  ['lodging', 'hotel', 'The Mariner Hotel'], ['lodging', 'hotel', 'Hotel Lantern'], ['pharmacy', '', 'Plaza Pharmacy'], ['laundry', '', 'Fresh Press Laundry'],
  ['hairdresser', '', 'Shear Harbor'], ['fast_food', '', 'Dockside Tacos'], ['restaurant', '', 'Marrow and Rye'], ['ice_cream', '', 'Cold Front Ice Cream'],
];
/** Civic buildings with a fixed address: [block column, block row, class, name]. */
const CIVIC: [number, number, string, string][] = [
  [5, 5, 'town_hall', 'City Hall'], [4, 6, 'library', 'Public Library'], [6, 7, 'theatre', 'Tidewater Theatre'],
  [7, 4, 'museum', 'Harbor Museum'], [3, 8, 'hospital', 'Island General Hospital'], [1, 5, 'school', 'Founders School'],
];

let built: City | null = null;
function city(): City {
  if (built) return built;
  const lines: Line[] = [], areas: Area[] = [], points: Point[] = [];
  const inPark = (c: number, r: number) => c >= PARK.c0 && c < PARK.c1 && r >= PARK.r0 && r < PARK.r1;

  // ---- streets: one line per run, a corner at every crossing (that shared corner is the intersection)
  const road = (cls: RoadClass, name: string, pts: number[]) => {
    if (pts.length < 4) return;
    lines.push({ layer: 'transportation', props: { class: cls }, pts, minZ: cls === 'minor' ? 12 : cls === 'primary' ? 9 : 10 });
    lines.push({ layer: 'transportation_name', props: { class: cls, name }, pts, minZ: 13 });
  };
  for (let i = 0; i < AVES; i++) {
    let run: number[] = [];
    for (let j = 0; j < STREETS; j++) {
      run.push(gx(ax(i)), gy(sy(j)));
      // The avenue through the middle of the park stops at the park's north edge and picks up at its south edge.
      if (i === PARK.c0 + 1 && j === PARK.r0) { road(aveClass(i), aveName(i), run); run = []; j = PARK.r1 - 1; }
    }
    road(aveClass(i), aveName(i), run);
  }
  for (let j = 0; j < STREETS; j++) {
    let run: number[] = [];
    for (let i = 0; i < AVES; i++) {
      run.push(gx(ax(i)), gy(sy(j)));
      if (j === PARK.r0 + 1 && i === PARK.c0) { road(streetClass(j), STREET_NAMES[j], run); run = []; i = PARK.c1 - 1; }
    }
    road(streetClass(j), STREET_NAMES[j], run);
  }

  // ---- Founders Park: lawn, and paths that meet in the middle and at the street corners around it
  const px0 = ax(PARK.c0), px1 = ax(PARK.c1), ps0 = sy(PARK.r0), ps1 = sy(PARK.r1), pcx = ax(PARK.c0 + 1), pcs = sy(PARK.r0 + 1);
  areas.push({ layer: 'landcover', props: { class: 'grass', subclass: 'park' }, minZ: 9,
    ring: rect(px0 + SETBACK[aveClass(PARK.c0)] - 3, ps0 + SETBACK[streetClass(PARK.r0)] - 3, px1 - SETBACK[aveClass(PARK.c1)] + 3, ps1 - SETBACK[streetClass(PARK.r1)] + 3) });
  const path = (a: [number, number], b: [number, number]) => lines.push({ layer: 'transportation', props: { class: 'path', subclass: 'footway' }, pts: [gx(a[0]), gy(a[1]), gx(b[0]), gy(b[1])], minZ: 13 });
  for (const end of [[pcx, ps0], [pcx, ps1], [px0, pcs], [px1, pcs], [px0, ps0], [px1, ps0], [px0, ps1], [px1, ps1]] as [number, number][]) path(end, [pcx, pcs]);
  points.push({ layer: 'poi', props: { class: 'park', name: 'Founders Park', rank: 1 }, x: gx(pcx + 30), y: gy(pcs - 30), minZ: 13 });

  // ---- the shore: a beach to the south, an esplanade park to the east, trees to the west
  areas.push({ layer: 'landcover', props: { class: 'sand', subclass: 'beach' }, minZ: 9, ring: rect(-560, sy(STREETS - 1) + 22, 560, HS) });
  areas.push({ layer: 'landcover', props: { class: 'grass', subclass: 'park' }, minZ: 9, ring: rect(ax(AVES - 1) + 16, -430, HX - 12, 430) });
  areas.push({ layer: 'landcover', props: { class: 'wood', subclass: 'wood' }, minZ: 9, ring: rect(-HX + 12, -430, ax(0) - 16, 430) });
  // Downtown is commercial land: shopfronts on every street there.
  areas.push({ layer: 'landuse', props: { class: 'commercial' }, minZ: 10, ring: rect(ax(2), sy(3), ax(9), sy(10)) });

  // ---- blocks
  const random = rng(20261203);
  const pick = <T,>(list: T[]) => list[Math.floor(random() * list.length)];
  let id = 1, cafe = 0, shop = 0;
  const civic = new Map(CIVIC.map(([c, r, cls, name]) => [`${c},${r}`, { cls, name }]));
  for (let c = 0; c < AVES - 1; c++) for (let r = 0; r < STREETS - 1; r++) {
    if (inPark(c, r)) continue;
    const x0 = ax(c) + SETBACK[aveClass(c)], x1 = ax(c + 1) - SETBACK[aveClass(c + 1)];
    const s0 = sy(r) + SETBACK[streetClass(r)], s1 = sy(r + 1) - SETBACK[streetClass(r + 1)];
    const cx = (x0 + x1) / 2, cs = (s0 + s1) / 2;
    if (c === PLAZA.c && r === PLAZA.r) {
      // The central plaza, where you arrive: paved, open, the towers around it.
      areas.push({ layer: 'transportation', props: { class: 'path', subclass: 'pedestrian' }, minZ: 12, ring: rect(x0 - 2, s0 - 2, x1 + 2, s1 + 2) });
      continue;
    }
    const pocket = POCKETS.find(([pc, pr]) => pc === c && pr === r);
    if (pocket) {
      areas.push({ layer: 'landcover', props: { class: 'grass', subclass: 'park' }, minZ: 10, ring: rect(x0 - 2, s0 - 2, x1 + 2, s1 + 2) });
      path([ax(c), sy(r)], [ax(c + 1), sy(r + 1)]);
      path([ax(c + 1), sy(r)], [ax(c), sy(r + 1)]);
      points.push({ layer: 'poi', props: { class: 'park', name: pocket[2], rank: 2 }, x: gx(cx), y: gy(cs - 12), minZ: 14 });
      continue;
    }
    // How far out this block is: 0 at the plaza, 1 at the shore drives.
    const out = Math.hypot(cx / 600, cs / 480);
    const main = [aveClass(c), aveClass(c + 1), streetClass(r), streetClass(r + 1)].some((k) => k === 'primary' || k === 'secondary');
    const building = (bx0: number, bs0: number, bx1: number, bs1: number, h: number) => {
      const key = id++;
      areas.push({ layer: 'building', id: key, props: { render_height: Math.round(h), render_min_height: 0 }, minZ: 13, ring: rect(bx0, bs0, bx1, bs1) });
      const fixed = civic.get(`${c},${r}`);
      let poi: { cls: string; sub: string; name: string } | null = null;
      if (fixed) { poi = { cls: fixed.cls, sub: '', name: fixed.name }; civic.delete(`${c},${r}`); }
      else if (random() < (out < 0.75 && main ? 0.5 : 0.1)) {
        if (random() < 0.36) poi = { cls: 'cafe', sub: '', name: CAFES[cafe++ % CAFES.length] };
        else { const [cls, sub, name] = SHOPS[shop++ % SHOPS.length]; poi = { cls, sub, name }; }
      }
      if (poi) points.push({ layer: 'poi', props: { class: poi.cls, ...(poi.sub ? { subclass: poi.sub } : {}), name: poi.name, rank: 5 }, x: gx((bx0 + bx1) / 2), y: gy((bs0 + bs1) / 2), minZ: 14 });
    };
    if (out < 0.34) {
      // Downtown: two or three towers a block, a gap of open pavement between them.
      const n = random() < 0.45 ? 3 : 2, gap = 8, w = (x1 - x0 - gap * (n - 1)) / n;
      for (let k = 0; k < n; k++) {
        const tall = 210 - out * 330;
        const h = Math.max(48, tall * (0.55 + random() * 0.6));
        const inset = random() < 0.4 ? 3 + random() * 5 : 0;
        building(x0 + k * (w + gap), s0 + inset, x0 + k * (w + gap) + w, s1 - (random() < 0.4 ? 3 + random() * 4 : 0), h);
      }
      continue;
    }
    // Everywhere else: two rows of buildings back to back, a narrow yard between them.
    const mid = out < 0.72, yard = 5, depth = (s1 - s0 - yard) / 2;
    for (const row of [0, 1]) {
      let x = x0;
      while (x < x1 - 9) {
        let w = mid ? 22 + random() * 14 : 15 + random() * 11;
        if (x1 - (x + w) < 12) w = x1 - x;
        const front = random() * (mid ? 1.5 : 2.6);
        const h = mid ? 22 + random() * (out < 0.5 ? 52 : 30) : 11 + random() * (out < 0.95 ? 16 : 9);
        const bs0 = row === 0 ? s0 + front : s1 - depth, bs1 = row === 0 ? s0 + depth : s1 - front;
        // Now and then a lot is left open: a yard, a little parking.
        if (mid || random() > 0.08) building(x, bs0, x + w, bs1, h);
        x += w + (mid || random() < 0.5 ? 0 : 2.4);
      }
    }
  }

  // ---- names
  const place = (cls: string, name: string, x: number, s: number, rank: number, minZ: number) => points.push({ layer: 'place', props: { class: cls, name, rank }, x: gx(x), y: gy(s), minZ });
  place('city', DEFAULT_CITY.name, 0, 0, 3, 8);
  place('neighbourhood', 'Downtown', 40, 30, 10, 12);
  place('neighbourhood', 'Founders Park', pcx, pcs + 40, 11, 12);
  place('neighbourhood', 'Northshore', 60, -400, 11, 12);
  place('neighbourhood', 'South Beach', 0, 420, 11, 12);
  place('neighbourhood', 'Harbor East', 480, -20, 11, 12);
  place('neighbourhood', 'West End', -500, 60, 11, 12);

  built = { lines, areas, points, island: ISLAND.flatMap(([x, s]) => [gx(x), gy(s)]) };
  return built;
}

// ---------- geometry ----------

/** Twice the signed area, by the vector tile rule: positive for an outer ring (clockwise with y down). */
function area2(r: number[]) {
  let a = 0;
  for (let i = 0, n = r.length; i < n; i += 2) a += r[i] * r[(i + 3) % n] - r[(i + 2) % n] * r[i + 1];
  return a;
}
const wound = (r: number[], outer: boolean) => {
  if ((area2(r) > 0) === outer) return r;
  const out: number[] = [];
  for (let i = r.length - 2; i >= 0; i -= 2) out.push(r[i], r[i + 1]);
  return out;
};

/** A ring cut to the box (Sutherland-Hodgman). */
function clipRing(ring: number[], x0: number, y0: number, x1: number, y1: number) {
  let pts = ring;
  const edges: [(x: number, y: number) => boolean, (ax: number, ay: number, bx: number, by: number) => [number, number]][] = [
    [(x) => x >= x0, (a, b, c, d) => [x0, b + ((d - b) * (x0 - a)) / (c - a)]],
    [(x) => x <= x1, (a, b, c, d) => [x1, b + ((d - b) * (x1 - a)) / (c - a)]],
    [(_x, y) => y >= y0, (a, b, c, d) => [a + ((c - a) * (y0 - b)) / (d - b), y0]],
    [(_x, y) => y <= y1, (a, b, c, d) => [a + ((c - a) * (y1 - b)) / (d - b), y1]],
  ];
  for (const [inside, cross] of edges) {
    const out: number[] = [];
    for (let i = 0, n = pts.length; i < n; i += 2) {
      const ax_ = pts[i], ay_ = pts[i + 1], bx_ = pts[(i + 2) % n], by_ = pts[(i + 3) % n];
      const ain = inside(ax_, ay_), bin = inside(bx_, by_);
      if (ain) out.push(ax_, ay_);
      if (ain !== bin) out.push(...cross(ax_, ay_, bx_, by_));
    }
    pts = out;
    if (!pts.length) break;
  }
  return pts;
}

/** A line cut to the box: the pieces inside it. */
function clipLine(pts: number[], x0: number, y0: number, x1: number, y1: number) {
  const out: number[][] = [];
  let cur: number[] = [];
  for (let i = 0; i + 3 < pts.length; i += 2) {
    let ax_ = pts[i], ay_ = pts[i + 1], bx_ = pts[i + 2], by_ = pts[i + 3];
    const dx = bx_ - ax_, dy = by_ - ay_;
    let t0 = 0, t1 = 1, ok = true;
    for (const [p, q] of [[-dx, ax_ - x0], [dx, x1 - ax_], [-dy, ay_ - y0], [dy, y1 - ay_]]) {
      if (p === 0) { if (q < 0) ok = false; continue; }
      const t = q / p;
      if (p < 0) { if (t > t1) ok = false; else if (t > t0) t0 = t; } else if (t < t0) ok = false; else if (t < t1) t1 = t;
    }
    if (!ok) { if (cur.length) out.push(cur); cur = []; continue; }
    const sx = ax_ + dx * t0, sy_ = ay_ + dy * t0;
    bx_ = ax_ + dx * t1; by_ = ay_ + dy * t1; ax_ = sx; ay_ = sy_;
    if (!cur.length) cur.push(ax_, ay_);
    cur.push(bx_, by_);
    if (t1 < 1) { out.push(cur); cur = []; }
  }
  if (cur.length) out.push(cur);
  return out;
}

// ---------- vector tiles ----------

interface Feature { id?: number; type: 1 | 2 | 3; props: Props; geom: number[][] }
const zig = (n: number) => (n << 1) ^ (n >> 31);

function commands(type: 1 | 2 | 3, parts: number[][]) {
  const out: number[] = [];
  let x = 0, y = 0;
  for (const r of parts) {
    const n = r.length / 2;
    out.push(1 | (1 << 3), zig(r[0] - x), zig(r[1] - y));
    x = r[0]; y = r[1];
    if (type === 1) continue;
    out.push(2 | ((n - 1) << 3));
    for (let i = 1; i < n; i++) { out.push(zig(r[i * 2] - x), zig(r[i * 2 + 1] - y)); x = r[i * 2]; y = r[i * 2 + 1]; }
    if (type === 3) out.push(7 | (1 << 3));
  }
  return out;
}

function encode(layers: Map<string, Feature[]>) {
  const pbf = new Pbf();
  for (const [name, features] of layers) {
    if (!features.length) continue;
    pbf.writeMessage(3, (_: null, layer: Pbf) => {
      layer.writeVarintField(15, 2);
      layer.writeStringField(1, name);
      const keys = new Map<string, number>(), seen = new Map<string, number>();
      const values: (string | number | boolean)[] = [];
      for (const f of features) {
        const tags: number[] = [];
        for (const [k, v] of Object.entries(f.props)) {
          let ki = keys.get(k);
          if (ki === undefined) keys.set(k, (ki = keys.size));
          const vk = `${typeof v}:${v}`;
          let vi = seen.get(vk);
          if (vi === undefined) { seen.set(vk, (vi = values.length)); values.push(v); }
          tags.push(ki, vi);
        }
        layer.writeMessage(2, (_f: null, out: Pbf) => {
          if (f.id !== undefined) out.writeVarintField(1, f.id);
          out.writePackedVarint(2, tags);
          out.writeVarintField(3, f.type);
          out.writePackedVarint(4, commands(f.type, f.geom));
        }, null);
      }
      for (const k of keys.keys()) layer.writeStringField(3, k);
      for (const v of values) layer.writeMessage(4, (_v: null, out: Pbf) => {
        if (typeof v === 'string') out.writeStringField(1, v);
        else if (typeof v === 'boolean') out.writeBooleanField(7, v);
        else if (Number.isInteger(v)) { if (v >= 0) out.writeVarintField(5, v); else out.writeSVarintField(6, v); }
        else out.writeDoubleField(3, v);
      }, null);
      layer.writeVarintField(5, EXT);
    }, null);
  }
  return Buffer.from(pbf.finish());
}

/** Does this tile lie in the stretch of sea the city answers for? */
function ours(z: number, x: number, y: number) {
  if (z < 8 || z > Z) return false;
  const span = EXT * 2 ** (Z - z), reach = REACH / U;
  return x * span < GX0 + reach && (x + 1) * span > GX0 - reach && y * span < GY0 + reach && (y + 1) * span > GY0 - reach;
}

const BUFFER = 256;
function vectorTile(z: number, x: number, y: number) {
  const c = city();
  const k = 2 ** (Z - z), ox = x * EXT * k, oy = y * EXT * k;
  /** Grid units to this tile's own, whole numbers. */
  const local = (pts: number[]) => pts.map((v, i) => Math.round((v - (i % 2 ? oy : ox)) / k));
  const lo = -BUFFER, hi = EXT + BUFFER;
  const layers = new Map<string, Feature[]>();
  const add = (layer: string, f: Feature) => { let l = layers.get(layer); if (!l) layers.set(layer, (l = [])); l.push(f); };

  // The sea: everything in the tile but the island.
  const island = clipRing(local(c.island), lo, lo, hi, hi);
  const box = [lo, lo, hi, lo, hi, hi, lo, hi];
  if (!island.length) add('water', { type: 3, props: { class: 'ocean' }, geom: [wound(box, true)] });
  else if (Math.abs(area2(island)) < Math.abs(area2(box)) - 4) add('water', { type: 3, props: { class: 'ocean' }, geom: [wound(box, true), wound(island.map(Math.round), false)] });

  for (const a of c.areas) {
    if (z < a.minZ) continue;
    const ring = local(a.ring);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < ring.length; i += 2) { x0 = Math.min(x0, ring[i]); x1 = Math.max(x1, ring[i]); y0 = Math.min(y0, ring[i + 1]); y1 = Math.max(y1, ring[i + 1]); }
    if (a.layer === 'building') {
      // Whole, in every tile it touches: the tile that holds its middle draws it.
      if (x1 < 0 || y1 < 0 || x0 > EXT || y0 > EXT || x1 - x0 < 2 || y1 - y0 < 2) continue;
      add('building', { id: a.id, type: 3, props: a.props, geom: [wound(ring, true)] });
      continue;
    }
    if (x1 < lo || y1 < lo || x0 > hi || y0 > hi) continue;
    const cut = clipRing(ring, lo, lo, hi, hi).map(Math.round);
    if (cut.length >= 6 && area2(cut) !== 0) add(a.layer, { type: 3, props: a.props, geom: [wound(cut, true)] });
  }
  for (const l of c.lines) {
    if (z < l.minZ) continue;
    for (const piece of clipLine(local(l.pts), lo, lo, hi, hi)) {
      const pts = piece.map(Math.round);
      if (pts.length >= 4 && (pts[0] !== pts[pts.length - 2] || pts[1] !== pts[pts.length - 1] || pts.length > 4)) add(l.layer, { type: 2, props: l.props, geom: [pts] });
    }
  }
  for (const p of c.points) {
    if (z < p.minZ) continue;
    const [px, py] = local([p.x, p.y]);
    if (px >= 0 && py >= 0 && px < EXT && py < EXT) add(p.layer, { type: 1, props: p.props, geom: [[px, py]] });
  }
  return encode(layers);
}

// ---------- terrain ----------

/** Meters inside the shoreline (negative out at sea). */
function inland(x: number, s: number) {
  let d = Infinity;
  for (let i = 0; i < ISLAND.length; i++) {
    const [ax_, as] = ISLAND[i], [bx_, bs] = ISLAND[(i + 1) % ISLAND.length];
    const ex = bx_ - ax_, es = bs - as, len = Math.hypot(ex, es);
    // The island is listed clockwise (y down): inside is to the right of each edge.
    d = Math.min(d, ((x - ax_) * -es + (s - as) * ex) / len);
  }
  return d;
}
/** The island stands a few meters clear of the sea, with a bank down to the water. */
const GROUND = 7;
function elevation(x: number, s: number) {
  const t = Math.min(1, Math.max(0, (inland(x, s) + 6) / 30));
  return GROUND * t * t * (3 - 2 * t);
}

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(buf: Buffer) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function png(size: number, rgb: Buffer) {
  const chunk = (type: string, data: Buffer) => {
    const head = Buffer.alloc(8), tail = Buffer.alloc(4);
    head.writeUInt32BE(data.length, 0); head.write(type, 4, 'latin1');
    tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
    return Buffer.concat([head, data, tail]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc(size * (size * 3 + 1));
  for (let row = 0; row < size; row++) rgb.copy(raw, row * (size * 3 + 1) + 1, row * size * 3, (row + 1) * size * 3);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/** Heights as a terrarium picture: meters = red x 256 + green + blue / 256 - 32768. */
function terrainTile(z: number, x: number, y: number) {
  const size = 256, k = (EXT * 2 ** (Z - z)) / size;
  const rgb = Buffer.alloc(size * size * 3);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const cx = ((x * size + i + 0.5) * k - GX0) * U, cs = ((y * size + j + 0.5) * k - GY0) * U;
    const v = elevation(cx, cs) + 32768, q = (j * size + i) * 3;
    rgb[q] = Math.floor(v / 256); rgb[q + 1] = Math.floor(v) % 256; rgb[q + 2] = Math.floor((v - Math.floor(v)) * 256);
  }
  return png(size, rgb);
}

// ---------- what the server asks ----------

const cache = new Map<string, Buffer>();
/** The city's own tile, or null where the real map should answer. */
export function defaultCityTile(kind: string, z: number, x: number, y: number): { body: Buffer; type: string } | null {
  if ((kind !== 'v' && kind !== 'dem') || !ours(z, x, y)) return null;
  const key = `${kind}/${z}/${x}/${y}`;
  let body = cache.get(key);
  if (!body) {
    body = kind === 'v' ? vectorTile(z, x, y) : terrainTile(z, x, y);
    cache.set(key, body);
    if (cache.size > 400) cache.delete(cache.keys().next().value!);
  }
  return { body, type: kind === 'v' ? 'application/x-protobuf' : 'image/png' };
}

/** The address of a spot in or around the city (the real geocoder only knows open water here). */
export function defaultCityPlace(lat: number, lon: number): GeoPlace | null {
  const x = (((lon + 180) / 360) * UNITS - GX0) * U;
  const p = (lat * Math.PI) / 180;
  const s = (((1 - Math.log(Math.tan(p) + 1 / Math.cos(p)) / Math.PI) / 2) * UNITS - GY0) * U;
  if (Math.abs(x) > REACH || Math.abs(s) > REACH) return null;
  const on = inland(x, s) > 0;
  return { name: on ? 'Downtown' : 'Off the shore', label: `${on ? 'Downtown' : 'Off the shore'}, ${DEFAULT_CITY.name}, Open sea`, lat, lon, countryCode: 'us', kind: 'city' };
}
