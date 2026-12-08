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
import { DEFAULT_CITY, DEFAULT_CITY_EDGE } from '../shared/defaultCity.ts';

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

/** Fourteen avenues and fourteen streets, a long block apart: there is room between the buildings to see the street from above. */
const AVES = 14, STREETS = 14, PITCH_X = 150, PITCH_S = 118;
const ax = (i: number) => (i - (AVES - 1) / 2) * PITCH_X;
const sy = (j: number) => (j - (STREETS - 1) / 2) * PITCH_S;
/** The island: a rectangle with cut corners. The shore is a short walk past the last street, and it still fits one map tile. */
const HX = DEFAULT_CITY_EDGE.x, HS = DEFAULT_CITY_EDGE.z, CUT = 190;
const ISLAND: [number, number][] = [
  [-HX + CUT, -HS], [HX - CUT, -HS], [HX, -HS + CUT], [HX, HS - CUT], [HX - CUT, HS], [-HX + CUT, HS], [-HX, HS - CUT], [-HX, -HS + CUT],
];

type RoadClass = 'primary' | 'secondary' | 'tertiary' | 'minor';
const aveClass = (i: number): RoadClass => (i === 0 || i === AVES - 1 ? 'tertiary' : i === 7 ? 'primary' : i === 3 || i === 6 || i === 10 ? 'secondary' : 'minor');
const streetClass = (j: number): RoadClass => (j === 0 || j === STREETS - 1 ? 'tertiary' : j === 7 ? 'primary' : j === 3 || j === 6 || j === 10 ? 'secondary' : 'minor');
const ordinal = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : Math.min(n % 10, 4) % 4]}`;
const aveName = (i: number) => (i === 0 ? 'West Shore Drive' : i === AVES - 1 ? 'East Shore Drive' : i === 7 ? 'Central Avenue' : `${ordinal(i)} Avenue`);
const STREET_NAMES = ['North Shore Drive', 'Alder Street', 'Birch Street', 'Cedar Street', 'Dogwood Street', 'Elm Street', 'Fir Street', 'Main Street', 'Hazel Street', 'Ivy Street', 'Juniper Street', 'Laurel Street', 'Maple Street', 'South Shore Drive'];
/**
 * From the middle of a road to the building line: half the roadway, the sidewalk, then open ground (a verge, a
 * forecourt). Wide on purpose: from the map you look down into every street, and whoever walks there is in plain view.
 */
const SETBACK: Record<RoadClass, number> = { primary: 23, secondary: 18, tertiary: 14, minor: 13 };

/** Founders Park takes four blocks beside downtown: the avenue and the street that would cross it stop at its edge. */
const PARK = { c0: 3, c1: 5, r0: 4, r1: 6 };
const POCKETS: [number, number, string][] = [[9, 3, 'Lantern Square'], [2, 9, 'Mill Green'], [10, 9, 'Kite Park'], [8, 11, 'Harbor Green'], [1, 2, 'Gull Field'], [11, 6, 'Orchard Square']];
/** Playing fields: [block column, block row]. */
const FIELDS: [number, number][] = [[2, 7], [10, 2]];
const PLAZA = { c: 6, r: 6 };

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
  [6, 5, 'town_hall', 'City Hall'], [5, 6, 'library', 'Public Library'], [7, 7, 'theatre', 'Tidewater Theatre'],
  [8, 5, 'museum', 'Harbor Museum'], [4, 9, 'hospital', 'Island General Hospital'], [2, 6, 'school', 'Founders School'],
];

/** Painted walls and roofs, picked per building: a model city in clear colors (the client softens them to real paint). */
const WALLS = ['#f1e7d3', '#e8d4b1', '#d9795f', '#e39a78', '#e3b65a', '#6fae9f', '#8fc0ae', '#6b98c9', '#8fb1d6', '#b9503f', '#e8aaa2', '#c7cbd0', '#f4f1ea', '#d6c29a'];
const TOWER_WALLS = ['#e9e2d4', '#c9d3dc', '#d8c7a6', '#b8c4cf', '#e3cdb6', '#a9bccb', '#cfd6d2', '#d9a48c'];
const FLAT_ROOFS = ['#ddd6c6', '#cfc8ba', '#cf9c86', '#a3ba9d', '#86aa66', '#e9e6dd', '#929ca8', '#b9bec5', '#d9c08a', '#86aa66'];
const HOUSE_ROOFS = ['#c25a3c', '#a8443a', '#4f6170', '#3f807a', '#8a5a44', '#c98b3d', '#5f7350'];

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

  const lawn = (x0: number, s0: number, x1: number, s1: number, minZ = 12) => {
    if (x1 - x0 > 6 && s1 - s0 > 6) areas.push({ layer: 'landcover', props: { class: 'grass', subclass: 'park' }, minZ, ring: rect(x0, s0, x1, s1) });
  };
  const paved = (x0: number, s0: number, x1: number, s1: number) => areas.push({ layer: 'transportation', props: { class: 'path', subclass: 'pedestrian' }, minZ: 12, ring: rect(x0, s0, x1, s1) });
  const path = (a: [number, number], b: [number, number]) => lines.push({ layer: 'transportation', props: { class: 'path', subclass: 'footway' }, pts: [gx(a[0]), gy(a[1]), gx(b[0]), gy(b[1])], minZ: 13 });

  // ---- Founders Park: lawn, and paths that meet in the middle and at the street corners around it
  const px0 = ax(PARK.c0), px1 = ax(PARK.c1), ps0 = sy(PARK.r0), ps1 = sy(PARK.r1), pcx = ax(PARK.c0 + 1), pcs = sy(PARK.r0 + 1);
  areas.push({ layer: 'landcover', props: { class: 'grass', subclass: 'park' }, minZ: 9,
    ring: rect(px0 + SETBACK[aveClass(PARK.c0)] - 8, ps0 + SETBACK[streetClass(PARK.r0)] - 8, px1 - SETBACK[aveClass(PARK.c1)] + 8, ps1 - SETBACK[streetClass(PARK.r1)] + 8) });
  for (const end of [[pcx, ps0], [pcx, ps1], [px0, pcs], [px1, pcs], [px0, ps0], [px1, ps0], [px0, ps1], [px1, ps1]] as [number, number][]) path(end, [pcx, pcs]);
  points.push({ layer: 'poi', props: { class: 'park', name: 'Founders Park', rank: 1 }, x: gx(pcx + 30), y: gy(pcs - 30), minZ: 13 });

  // ---- the shore: a beach to the south, an esplanade park to the east, trees to the west, a green to the north
  const SX = HX - CUT - 30, SS = HS - CUT - 30;
  areas.push({ layer: 'landcover', props: { class: 'sand', subclass: 'beach' }, minZ: 9, ring: rect(-SX, sy(STREETS - 1) + 18, SX, HS) });
  areas.push({ layer: 'landcover', props: { class: 'grass', subclass: 'park' }, minZ: 9, ring: rect(ax(AVES - 1) + 14, -SS, HX - 10, SS) });
  areas.push({ layer: 'landcover', props: { class: 'wood', subclass: 'wood' }, minZ: 9, ring: rect(-HX + 10, -SS, ax(0) - 14, SS) });
  areas.push({ layer: 'landcover', props: { class: 'grass', subclass: 'park' }, minZ: 9, ring: rect(-SX, -HS + 10, SX, sy(0) - 14) });
  // Downtown is commercial land: shopfronts on every street there.
  areas.push({ layer: 'landuse', props: { class: 'commercial' }, minZ: 10, ring: rect(ax(4), sy(4), ax(9), sy(9)) });

  // ---- blocks
  const random = rng(20261207);
  const pick = <T,>(list: T[]) => list[Math.floor(random() * list.length)];
  const span = (lo: number, hi: number) => lo + random() * (hi - lo);
  let id = 1, cafe = 0, shop = 0;
  const civic = new Map(CIVIC.map(([c, r, cls, name]) => [`${c},${r}`, { cls, name }]));
  for (let c = 0; c < AVES - 1; c++) for (let r = 0; r < STREETS - 1; r++) {
    if (inPark(c, r)) continue;
    const x0 = ax(c) + SETBACK[aveClass(c)], x1 = ax(c + 1) - SETBACK[aveClass(c + 1)];
    const s0 = sy(r) + SETBACK[streetClass(r)], s1 = sy(r + 1) - SETBACK[streetClass(r + 1)];
    const cx = (x0 + x1) / 2, cs = (s0 + s1) / 2, W = x1 - x0, D = s1 - s0;
    if (c === PLAZA.c && r === PLAZA.r) {
      // The central plaza, where you arrive: paved and open, a lawn at each end, the towers around it.
      paved(x0 - 6, s0 - 6, x1 + 6, s1 + 6);
      lawn(x0 + 4, s0 + 6, x0 + 30, s1 - 6);
      lawn(x1 - 30, s0 + 6, x1 - 4, s1 - 6);
      continue;
    }
    const pocket = POCKETS.find(([pc, pr]) => pc === c && pr === r);
    if (pocket) {
      lawn(x0 - 6, s0 - 6, x1 + 6, s1 + 6, 10);
      path([ax(c), sy(r)], [ax(c + 1), sy(r + 1)]);
      path([ax(c + 1), sy(r)], [ax(c), sy(r + 1)]);
      points.push({ layer: 'poi', props: { class: 'park', name: pocket[2], rank: 2 }, x: gx(cx), y: gy(cs - 12), minZ: 14 });
      continue;
    }
    // How far out this block is: 0 at the plaza, about 1 at the shore drives.
    const out = Math.hypot(cx / 860, cs / 680);
    const main = [aveClass(c), aveClass(c + 1), streetClass(r), streetClass(r + 1)].some((k) => k === 'primary' || k === 'secondary');
    /** A building from the ground up. `min`: a part that starts higher (a crown, a mast): it stands on what is below it. */
    const building = (bx0: number, bs0: number, bx1: number, bs1: number, h: number, wall: string, roof: string, min = 0) => {
      const key = id++;
      areas.push({ layer: 'building', id: key, props: { render_height: Math.round(h), render_min_height: Math.round(min), colour: wall, roof_colour: roof }, minZ: 13, ring: rect(bx0, bs0, bx1, bs1) });
      if (min > 0) return;
      const fixed = civic.get(`${c},${r}`);
      let poi: { cls: string; sub: string; name: string } | null = null;
      if (fixed) { poi = { cls: fixed.cls, sub: '', name: fixed.name }; civic.delete(`${c},${r}`); }
      else if (random() < (out < 0.78 && main ? 0.5 : 0.12)) {
        if (random() < 0.36) poi = { cls: 'cafe', sub: '', name: CAFES[cafe++ % CAFES.length] };
        else { const [cls, sub, name] = SHOPS[shop++ % SHOPS.length]; poi = { cls, sub, name }; }
      }
      if (poi) points.push({ layer: 'poi', props: { class: poi.cls, ...(poi.sub ? { subclass: poi.sub } : {}), name: poi.name, rank: 5 }, x: gx((bx0 + bx1) / 2), y: gy((bs0 + bs1) / 2), minZ: 14 });
    };
    /** A tower: the shaft, and on some a stepped crown, a mast or a plant room on the roof. */
    const tower = (bx0: number, bs0: number, bx1: number, bs1: number, h: number) => {
      const wall = pick(TOWER_WALLS), roof = pick(FLAT_ROOFS);
      building(bx0, bs0, bx1, bs1, h, wall, roof);
      const w = bx1 - bx0, d = bs1 - bs0, mx = (bx0 + bx1) / 2, ms = (bs0 + bs1) / 2, top = random();
      if (top < 0.34) {
        const a = Math.min(w, d) * 0.17, b = Math.min(w, d) * 0.33, h1 = h + Math.min(16, h * 0.1), h2 = h1 + Math.min(14, h * 0.09);
        building(bx0 + a, bs0 + a, bx1 - a, bs1 - a, h1, wall, roof, h);
        building(bx0 + b, bs0 + b, bx1 - b, bs1 - b, h2, wall, roof, h1);
      } else if (top < 0.56) {
        building(mx - 5, ms - 5, mx + 5, ms + 5, h + 7, wall, roof, h);
        building(mx - 1.3, ms - 1.3, mx + 1.3, ms + 1.3, h + 7 + Math.min(34, h * 0.24), '#c7cbd0', '#c7cbd0', h + 7);
      } else if (top < 0.8) building(bx0 + w * 0.22, bs0 + d * 0.22, bx1 - w * 0.22, bs1 - d * 0.22, h + 5, wall, roof, h);
    };

    const fixed = civic.get(`${c},${r}`);
    if (fixed) {
      // A civic building: low and wide in its own grounds, with a forecourt to the street.
      const w = Math.min(W - 30, fixed.cls === 'hospital' ? 84 : 66), d = Math.min(D - 34, fixed.cls === 'hospital' ? 30 : 38);
      const h = fixed.cls === 'hospital' ? 34 : fixed.cls === 'school' ? 13 : fixed.cls === 'town_hall' ? 24 : 18;
      const bx0 = cx - w / 2, bs0 = s0 + 4;
      const wall = fixed.cls === 'town_hall' || fixed.cls === 'museum' || fixed.cls === 'library' ? '#efe6d2' : pick(WALLS);
      building(bx0, bs0, bx0 + w, bs0 + d, h, wall, '#b9bec5');
      // City Hall has its clock tower; the theatre its fly tower.
      if (fixed.cls === 'town_hall') { building(cx - 7, bs0 + d / 2 - 7, cx + 7, bs0 + d / 2 + 7, h + 26, wall, '#4f6170', h); building(cx - 3.5, bs0 + d / 2 - 3.5, cx + 3.5, bs0 + d / 2 + 3.5, h + 38, wall, '#4f6170', h + 26); }
      if (fixed.cls === 'theatre') building(bx0 + w * 0.55, bs0 + 3, bx0 + w - 3, bs0 + d - 3, h + 12, wall, '#929ca8', h);
      lawn(x0 + 2, bs0 + d + 8, x1 - 2, s1 - 2);
      path([cx, bs0 + d], [cx, sy(r + 1)]);
      if (fixed.cls === 'school') areas.push({ layer: 'landuse', props: { class: 'pitch' }, minZ: 12, ring: rect(x0 + 10, bs0 + d + 12, x1 - 10, s1 - 4) });
      continue;
    }
    if (FIELDS.some(([fc, fr]) => fc === c && fr === r)) {
      // Playing fields, and a clubhouse on the corner.
      areas.push({ layer: 'landuse', props: { class: 'pitch' }, minZ: 12, ring: rect(x0 + 4, s0 + 4, cx - 5, s1 - 4) });
      areas.push({ layer: 'landuse', props: { class: 'pitch' }, minZ: 12, ring: rect(cx + 5, s0 + 30, x1 - 4, s1 - 4) });
      building(cx + 8, s0 + 2, cx + 34, s0 + 18, 7, pick(WALLS), pick(HOUSE_ROOFS));
      continue;
    }
    if (out < 0.43) {
      // Downtown: a tower or two on an open, paved block, with a lawn between them.
      paved(x0 - 5, s0 - 5, x1 + 5, s1 + 5);
      const tall = 172 - out * 250, lift = () => Math.max(46, tall * span(0.62, 1.18));
      const kind = random();
      if (kind < 0.42) {
        // Two towers on opposite corners.
        const w1 = W * span(0.34, 0.4), d1 = D * span(0.4, 0.48), w2 = W * span(0.3, 0.38), d2 = D * span(0.38, 0.46);
        const flip = random() < 0.5;
        tower(flip ? x1 - w1 : x0, s0, flip ? x1 : x0 + w1, s0 + d1, lift());
        tower(flip ? x0 : x1 - w2, s1 - d2, flip ? x0 + w2 : x1, s1, lift() * 0.8);
        lawn(flip ? x0 + 4 : x1 - W * 0.42, s0 + 6, flip ? x0 + W * 0.42 : x1 - 4, s0 + D * 0.34);
        // The other free corner: a lawn, or a small apartment house.
        if (random() < 0.5) building(flip ? x1 - 28 : x0, s1 - 19, flip ? x1 : x0 + 28, s1, span(13, 19), pick(WALLS), pick(FLAT_ROOFS));
        else lawn(flip ? x1 - W * 0.42 : x0 + 4, s1 - D * 0.34, flip ? x1 - 4 : x0 + W * 0.42, s1 - 6);
      } else if (kind < 0.74) {
        // One slab along the street, a garden behind it and a pavilion at its side.
        const north = random() < 0.5, d1 = D * span(0.34, 0.42), in0 = W * span(0.06, 0.16), in1 = W * span(0.06, 0.16);
        tower(x0 + in0, north ? s0 : s1 - d1, x1 - in1, north ? s0 + d1 : s1, lift());
        lawn(x0 + 6, north ? s0 + d1 + 10 : s0 + 6, x1 - 34, north ? s1 - 6 : s1 - d1 - 10);
        // An apartment house on the far corner: people live downtown too (it is where the agents come out in the morning).
        building(x1 - 30, north ? s1 - 20 : s0, x1, north ? s1 : s0 + 20, span(13, 19), pick(WALLS), pick(FLAT_ROOFS));
      } else {
        // Twin towers, a square between them.
        const w1 = W * span(0.28, 0.34), gap = D * span(0.06, 0.14);
        tower(x0, s0 + gap, x0 + w1, s1 - gap, lift());
        tower(x1 - w1, s0 + gap, x1, s1 - gap, lift() * span(0.7, 1));
        lawn(x0 + w1 + 12, s0 + 10, x1 - w1 - 12, s1 - 10);
      }
      path([ax(c), sy(r)], [ax(c + 1), sy(r + 1)]);
      continue;
    }
    if (out < 0.8) {
      // Around downtown: apartment and office blocks along the streets, a garden courtyard in the middle of each block.
      const base = 50 - out * 40, dN = span(16, 20), dS = span(16, 20), gap = span(12, 18);
      const height = () => (out < 0.6 && random() < 0.14 ? span(62, 92) : Math.max(13, base * span(0.55, 1.3)));
      for (const row of [0, 1]) {
        const depth = row === 0 ? dN : dS, bs0 = row === 0 ? s0 : s1 - depth;
        // Two or three buildings to a side, with a way through between them.
        const n = random() < 0.4 ? 3 : 2, share = (W - gap * (n - 1)) / n;
        let x = x0;
        for (let k = 0; k < n; k++) {
          const w = k === n - 1 ? x1 - x : share * span(0.82, 1.14);
          building(x, bs0 + (row === 0 ? span(0, 3) : 0), x + w, bs0 + depth - (row === 1 ? span(0, 3) : 0), height(), pick(WALLS), pick(FLAT_ROOFS));
          x += w + gap;
        }
      }
      // Now and then a wing closes one end of the courtyard.
      const yard0 = s0 + dN + 9, yard1 = s1 - dS - 9;
      if (yard1 - yard0 > 18 && random() < 0.4) {
        const west = random() < 0.5;
        building(west ? x0 : x1 - 16, yard0 + 3, west ? x0 + 16 : x1, yard1 - 3, Math.max(13, base * span(0.5, 0.9)), pick(WALLS), pick(FLAT_ROOFS));
        lawn(west ? x0 + 26 : x0 + 6, yard0, west ? x1 - 6 : x1 - 26, yard1);
      } else lawn(x0 + 6, yard0, x1 - 6, yard1);
      continue;
    }
    // The neighborhoods: houses in their own gardens, a bigger building on some corners, trees behind them.
    for (let k = 0, n = 2 + Math.floor(random() * 2); k < n; k++) {
      const gw = span(16, 30), gx0 = x0 + 8 + (W - 16 - gw) * (k + random() * 0.8) / n;
      lawn(gx0, cs - span(7, 12), gx0 + gw, cs + span(7, 12));
    }
    for (const row of [0, 1]) {
      let x = x0 + span(0, 5);
      while (x < x1 - 12) {
        const big = random() < 0.12;
        let w = big ? span(22, 30) : span(14, 20);
        if (x + w > x1) w = x1 - x;
        if (w < 10) break;
        const d = big ? span(15, 18) : span(12, 15), front = span(0, 4);
        const bs0 = row === 0 ? s0 + front : s1 - front - d;
        // Now and then a lot is left open: a garden, a little parking.
        if (random() > 0.09) building(x, bs0, x + w, bs0 + d, big ? span(13, 17) : span(6.5, 10.5), pick(WALLS), big ? pick(FLAT_ROOFS) : pick(HOUSE_ROOFS));
        x += w + span(7, 11);
      }
    }
  }

  // ---- names
  const place = (cls: string, name: string, x: number, s: number, rank: number, minZ: number) => points.push({ layer: 'place', props: { class: cls, name, rank }, x: gx(x), y: gy(s), minZ });
  place('city', DEFAULT_CITY.name, 0, 0, 3, 8);
  place('neighbourhood', 'Downtown', 40, 30, 10, 12);
  place('neighbourhood', 'Founders Park', pcx, pcs + 40, 11, 12);
  place('neighbourhood', 'Northshore', 80, -600, 11, 12);
  place('neighbourhood', 'South Beach', 0, 640, 11, 12);
  place('neighbourhood', 'Harbor East', 740, -20, 11, 12);
  place('neighbourhood', 'West End', -760, 80, 11, 12);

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
