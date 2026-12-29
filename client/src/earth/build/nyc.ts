// New York as it is: every building of the city with its own shape, floors, material and street level (nycTile.ts reads them, tools/nyc
// makes them from the city's records). The facade shader (style.ts) paints the windows; what stands out from the wall is built here.
import type { LandmarkClaim } from '../landmarks/zones.ts';
import { GROUND_KIND, STYLE, STYLES, encodeSeed } from './facades.ts';
import { FAMOUS, NO_TANK, prepared } from './famous.ts';
import { Site } from './famousParts.ts';
import { Buf, cleanRing, hash01, inRing, signedArea, triangulate } from './geo.ts';
import type { NycBuilding } from './nycTile.ts';
import { entranceCanopy, fireEscape, gable, gableRise, shopfronts, stoop, trimColor, wallBox, waterTower, type RGB, type WallPoi } from './trim.ts';
import type { ShopHouse } from './shops.ts';
import type { FootprintData } from './types.ts';

/** The tile they stand on. */
export interface Plot {
  size: number; lod: 0 | 1;
  hAt(x: number, z: number): number;
  /** 2 an avenue, 1 a side street, 0 none. */
  streetR: { get(x: number, z: number): number };
  occ: { get(x: number, z: number): number; fill(rings: number[][], v?: number): void };
  /** Meshes of walls by quarter of a quarter of the tile, flat roofs, and ironwork. */
  cells: Buf[]; perSide: number; roofs: Buf; iron: Buf;
  footprints: FootprintData[];
  /** Whose walls stand at the sidewalk (shops.ts hangs signs on them). */
  shops: ShopHouse[];
  density: Float32Array; ground: number[][];
  /** The hand-built landmark that stands here instead. */
  claim(bin: number, x: number, z: number, h: number): string | null;
  claims: LandmarkClaim[];
  /** Gets the whole outlines of the buildings that a landmark takes over. */
  given?: number[][];
  /** What the map knows of shops inside an outline, and along a wall. */
  groundOf(ring: number[]): number;
  poisOn(ax: number, az: number, tx: number, tz: number, len: number): WallPoi[];
}

/** Bits of a wall's fourth byte. */
export const WALL = { light: 4, front: 8, blank: 16 } as const;

const rgb = (c: number): RGB => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
/** Backs and sides that no street sees were built of cheaper brick than the front. */
const FRONTED = new Set(['brownstone', 'townhouse', 'castiron', 'tenement', 'beaux', 'loft']);
const PLAIN = [0x8a5140, 0x9b6a50, 0xa98a6c, 0x7d5243, 0xb3a28a, 0x94694f];
/** How high the wall goes past the roof (meters). */
const PARAPET: Record<string, number> = { brownstone: 0.25, federal: 0.3, townhouse: 0.5, frame: 0.1, rowbrick: 0.35, glass: 0.9, store: 0.9, church: 0.3, blank: 0.4 };

/** One wall as it is drawn: a piece of a longer front, so the windows of all its pieces are one row. */
interface Piece { a: number; b: number; lo: number; hi: number; party: boolean; ax: number; az: number; nx: number; nz: number; tx: number; tz: number; len: number; u: number; W: number; front: number }

/** The walls of a building with the way along the front each one stands in. A front goes on around a gentle bend (a round tower). */
export function pieces(b: NycBuilding): Piece[] {
  const all: Piece[] = [];
  for (let i = 0; i < b.walls.length; i += 5) {
    const a = b.walls[i], c = b.walls[i + 1], lo = b.walls[i + 2], hi = b.walls[i + 3], party = b.walls[i + 4];
    const ax = b.at[a * 2], az = b.at[a * 2 + 1], dx = b.at[c * 2] - ax, dz = b.at[c * 2 + 1] - az, len = Math.hypot(dx, dz);
    if (len < 0.05 || b.heights[hi] - b.heights[lo] < 0.05) continue;
    const p: Piece = { a, b: c, lo: b.heights[lo], hi: b.heights[hi], party: !!party, ax, az, nx: -dz / len, nz: dx / len, tx: dx / len, tz: dz / len, len, u: 0, W: len, front: 0 };
    all.push(p);
  }
  const meets = (p: Piece, q: Piece) => p.tx * q.tx + p.tz * q.tz > 0.86 && p.lo < q.hi - 0.5 && q.lo < p.hi - 0.5;
  // (Most houses have a dozen walls: looking through them is quicker than any list of who begins where. The few with hundreds get one.)
  const lists = all.length > 60, from = new Map<number, Piece[]>(), into = new Map<number, Piece[]>();
  if (lists) for (const p of all) for (const [m, k] of [[from, p.a], [into, p.b]] as const) { const l = m.get(k); if (l) l.push(p); else m.set(k, [p]); }
  /** The one that goes on where p ends, as straight as any does. */
  const after = (p: Piece) => { let best: Piece | undefined, most = -Infinity; for (const q of lists ? from.get(p.b) ?? [] : all) { if (q.a !== p.b || q === p || !meets(p, q)) continue; const d = p.tx * q.tx + p.tz * q.tz; if (d > most) { most = d; best = q; } } return best; };
  const led = (p: Piece) => { for (const r of lists ? into.get(p.a) ?? [] : all) if (r.b === p.a && r !== p && meets(r, p)) return true; return false; };
  const done = new Set<Piece>();
  // Fronts begin where none leads into them; a ring that closes on itself begins anywhere.
  for (const first of [true, false]) for (const p of all) {
    if (done.has(p) || (first && led(p))) continue;
    const row: Piece[] = [];
    for (let q: Piece | undefined = p; q && !done.has(q); q = after(q)) { done.add(q); row.push(q); }
    let u = 0;
    for (const q of row) { q.u = u; u += q.len; }
    for (const q of row) q.W = u;
  }
  return all;
}

/** A wall's own four bytes. */
const dimOf = (b: NycBuilding, bits: number) => [Math.round(b.floor / 0.025), Math.round(b.street / 0.05), Math.round(b.bay / 0.025), b.system | bits] as const;

/** Ballparks and arenas whose walls inside are the stands: no windows there. */
const STANDS = new Set([2114490, 4536844, 4458807, 4467715]);
const STAND_WALL: RGB = [168, 170, 172];
/** The Secretariat of the United Nations: its two narrow ends are white marble from bottom to top, and look along the avenues. */
const MARBLE = new Map([[1083875, { x: 0.485, z: -0.875, color: [236, 233, 225] as RGB }]]);

/** Does a wooden tank stand on its roof? Inspectors list the tanks, not where they are: a church has none in sight. */
export const tankOn = (b: Pick<NycBuilding, 'bin' | 'tank' | 'year' | 'kind'>, high: number) => b.tank && b.year < 1966 && high < 190 && b.kind !== 'church' && b.kind !== 'plain' && !NO_TANK.has(b.bin);

export function buildNyc(list: NycBuilding[], plot: Plot) {
  list = list.map(prepared);
  const { size, lod, hAt, streetR, occ, cells, perSide, roofs, iron, footprints } = plot;
  const keys = new Set<number>();
  let n = 0;
  // All of them stand before the first is drawn: whether a wall looks at a street depends on the others.
  const here = list.map((b) => ({ b, rings: b.outlines.map((r) => { const c = cleanRing(r, 0.1); return signedArea(c) > 0 ? flip(c) : c; }).filter((r) => r.length >= 6) })).filter((x) => x.rings.length);
  for (const { rings } of here) occ.fill(rings.slice(0, 1).length ? [rings[0]] : []);
  for (const { rings } of here) for (const r of rings.slice(1)) occ.fill([r]);
  for (const { b, rings } of here) {
    const ring = rings[0];
    let gmin = Infinity, cx = 0, cz = 0;
    for (const r of rings) for (let q = 0; q < r.length; q += 2) gmin = Math.min(gmin, hAt(r[q], r[q + 1]));
    for (let q = 0; q < ring.length; q += 2) { cx += ring[q]; cz += ring[q + 1]; }
    cx /= ring.length / 2; cz /= ring.length / 2;
    let high = 0;
    for (const h of b.heights) high = Math.max(high, h);
    const area = rings.reduce((s, r) => s + Math.abs(signedArea(r)), 0);
    const mine = plot.claim(b.bin, cx, cz, high);
    if (mine) { plot.given?.push(...b.outlines); for (const { h, ring: r } of b.roofs) plot.claims.push({ id: mine, ring: pointsOf(b, r), holes: [], base: gmin, top: gmin + b.heights[h], minH: 0 }); continue; }
    // From afar a garage is nothing but noise.
    if (lod === 1 && area < 45 && high < 5) continue;
    n++;
    const id = b.bin || Math.round(cx * 97 + cz * 7919), seed = hash01(id), glass = b.kind === 'glass', style = glass ? STYLE.generic : STYLE[b.kind] ?? STYLE.generic, sty = STYLES[style];
    const cell = Math.min(perSide - 1, Math.max(0, Math.floor((cz / size) * perSide))) * perSide + Math.min(perSide - 1, Math.max(0, Math.floor((cx / size) * perSide)));
    const w = cells[cell], start = w.count;
    w.known();
    const wall = rgb(b.wall), walls = pieces(b);
    // Which walls look at a street: out from the wall, up to a front yard away, with no other house between.
    if (lod === 0) for (const p of walls) {
      if (p.lo > 1.5 || p.party || p.len < 1.2) continue;
      const mx = p.ax + p.tx * p.len / 2, mz = p.az + p.tz * p.len / 2;
      for (const d of [2, 4, 7, 10, 13]) {
        const x = mx + p.nx * d, z = mz + p.nz * d;
        // (`occ` comes in steps of some four meters: right by the wall it is still this house.)
        if (d > 4 && occ.get(x, z)) break;
        const s = streetR.get(x, z);
        if (s) { p.front = s; break; }
      }
    }
    const fronts = walls.filter((p) => p.front), avenue = fronts.some((p) => p.front === 2);
    const poi = lod === 0 ? plot.groundOf(ring) : -1;
    // A long front that is not on the avenue has shops only if the building has no other.
    const shopsOn = (front: number): number => {
      if (!front || b.street <= 0) return GROUND_KIND.none;
      if (poi >= 0 && (front === 2 || !avenue)) return poi;
      if (b.ground === GROUND_KIND.shops) return front === 2 || !avenue ? GROUND_KIND.shops : GROUND_KIND.none;
      return b.ground;
    };
    const sd = encodeSeed(seed, glass, style, 0);
    const plainWall = rgb(PLAIN[Math.floor(hash01(id + 3) * PLAIN.length)]), plain = STYLE.rear ?? STYLE.generic, fronted = FRONTED.has(b.kind) && fronts.length > 0 && b.h < 45 && !(b.famous && b.alone);      // (a museum that stands by itself has no back)
    // A house with a gable: its walls end at the eaves.
    const rise = b.pitched && b.roofs.length === 1 && rings.length === 1 && !b.under.length ? gableRise(ring, Math.abs(signedArea(ring))) : 0, gabled = rise > 0 && b.h - rise > 2.3;
    const eaves = gabled ? b.heights[b.roofs[0].h] - rise : Infinity;
    const par = lod === 1 || gabled || b.tilted.length > 8 ? 0 : (PARAPET[b.kind] ?? 0.8) + hash01(id + 5) * 0.25;
    const look = FAMOUS.get(b.bin), top = look?.crown, marble = MARBLE.get(b.bin), roofAt = new Set(b.roofs.map((r) => b.heights[r.h]));
    const quad = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, nx: number, nz: number, col: RGB, u0: number, u1: number, W: number, h: number, s: number, d: readonly [number, number, number, number]) => {
      const i = w.v(x0, y0, z0); w.v(x1, y0, z1); w.v(x1, y1, z1); w.v(x0, y1, z0);
      w.quad(i, i + 1, i + 2, i + 3);
      for (let q = 0; q < 4; q++) { w.nrm.push(nx, 0, nz); w.col.push(col[0], col[1], col[2]); w.fac.push(q === 1 || q === 2 ? u1 : u0, (q > 1 ? y1 : y0) - gmin, W, h); w.seed.push(s); w.dim.push(d[0], d[1], d[2], d[3]); }
    };
    for (const p of walls) {
      const back = fronted && !p.front, hi = Math.min(p.hi, eaves), crown = par > 0 && roofAt.has(p.hi) ? par : 0;
      if (hi - p.lo < 0.05) continue;
      // From afar nobody sees the narrow and the low ones: a quarter of all walls, a fortieth of what they cover.
      if (lod === 1 && (p.len < 1.2 || hi - p.lo < 1.5 || p.len * (hi - p.lo) < 6)) continue;
      const inside = STANDS.has(b.bin) && !p.front && (cx - p.ax - p.tx * p.len / 2) * p.nx + (cz - p.az - p.tz * p.len / 2) * p.nz > 0, end = marble && Math.abs(p.nx * marble.x + p.nz * marble.z) > 0.7, metal = top && p.lo >= top[0] - 0.1, shut = inside || end || metal;
      const g = shut ? GROUND_KIND.none : lod === 0 ? shopsOn(p.front) : b.ground;
      const y0 = gmin + (p.lo <= 0.3 ? Math.min(p.lo, -1.6) : p.lo), y1 = gmin + hi + crown, bx = p.ax + p.tx * p.len, bz = p.az + p.tz * p.len;
      const s = encodeSeed(seed, glass && !end && !metal, shut ? STYLE.blank : back ? plain : style, g), d = dimOf(b, (b.light ? WALL.light : 0) | (p.front ? WALL.front : 0) | ((p.party && !glass) || shut ? WALL.blank : 0));
      quad(p.ax, p.az, bx, bz, y0, y1, p.nx, p.nz, metal ? rgb(top[1]) : end ? marble!.color : inside ? STAND_WALL : back ? plainWall : wall, p.u, p.u + p.len, p.W, hi + crown, s, d);
      if (crown > 0 && p.len > 0.8) {
        // The parapet's back and its coping.
        const t = 0.3, ix = p.ax - p.nx * t, iz = p.az - p.nz * t, jx = bx - p.nx * t, jz = bz - p.nz * t, c = back ? plainWall : wall, dark: RGB = [c[0] * 0.82, c[1] * 0.82, c[2] * 0.82];
        quad(jx, jz, ix, iz, gmin + p.hi, y1, -p.nx, -p.nz, dark, 0, p.len, -3, hi, sd, NONE);
        const i = w.v(p.ax, y1, p.az); w.v(bx, y1, bz); w.v(jx, y1, jz); w.v(ix, y1, iz);
        w.quad(i, i + 1, i + 2, i + 3);
        const cap: RGB = glass ? [92, 96, 100] : [186, 180, 168];
        for (let q = 0; q < 4; q++) { w.nrm.push(0, 1, 0); w.col.push(cap[0], cap[1], cap[2]); w.fac.push(0, hi, -3, hi); w.seed.push(sd); w.dim.push(0, 0, 0, 0); }
      }
      if (lod === 0 && p.front && !glass && !gabled) {
        // The cornice along the top of a street front, and a string course over the shops.
        const last = roofAt.has(p.hi) && p.hi > high * 0.55, proj = last ? sty.cornice : 0;
        const col = sty.corniceColor && hash01(id + 35) < 0.7 ? sty.corniceColor : trimColor(wall, id);
        if (proj >= 0.12) { const big = proj >= 0.5; wallBox(w, p.ax, p.az, p.tx, p.tz, p.nx, p.nz, 0, p.len, 0, proj, y1 - (big ? 1.05 : 0.6), y1 + 0.04, col, sd, hi, gmin, true); }
        if (b.street > 0 && p.len > 2 && p.lo <= 0.3 && hi > b.street + 2) wallBox(w, p.ax, p.az, p.tx, p.tz, p.nx, p.nz, 0, p.len, 0, 0.13, gmin + b.street - 0.02, gmin + b.street + 0.2, trimColor(wall, id), sd, hi, gmin, true);
      }
    }
    // Faces that lean: the slopes of a mansard are roof, a wall that only leans a little keeps its windows.
    for (const t of b.tilted) leaning(w, b, t, gmin, wall, sd, seed, glass, style, dimOf(b, b.light ? WALL.light : 0), top);
    if (gabled) gable(w, ring, Math.abs(signedArea(ring)), gmin + eaves, b.h, gmin, sd, wall, rgb(ROOFING[Math.floor(hash01(id + 9) * ROOFING.length)]));
    else for (const { h, ring: r } of b.roofs) {
      let points = pointsOf(b, r);
      if (lod === 1) { if (Math.abs(signedArea(points)) < 14 && b.roofs.length > 1) continue; const plain = cleanRing(points, 0.9); if (plain.length >= 6) points = plain; }
      flat(roofs, points, gmin + b.heights[h], size, 1, b.year, b.late);
    }
    for (const { h, ring: r } of b.under) flat(roofs, pointsOf(b, r), gmin + b.heights[h], size, -1, b.year);

    if (look && (look.top || look.front)) { const site = new Site(b, walls, w, gmin, high); look.top?.(site); if (lod === 0) look.front?.(site); }
    if (lod === 0) dress(b, plot, w, { id, ring, rings, gmin, walls, fronts, sd, high, glass, shopsOn, wall });
    if (lod === 0) { const at = fronts.filter((p) => p.lo <= 0.3 && p.len > 1.5 && Math.min(p.hi, eaves) > 3); if (at.length) plot.shops.push({ key: b.bin || Math.round(cx * 97 + cz * 7919), ring, walls: at.map((p) => ({ ax: p.ax, az: p.az, tx: p.tx, tz: p.tz, nx: p.nx, nz: p.nz, len: p.len, gmin, street: b.street, h: Math.min(p.hi, eaves), avenue: p.front === 2 })) }); }
    // On record: for who lives there, for walking into it, and for what one is looking at.
    rings.forEach((r, i) => {
      plot.ground.push(r);
      const a = Math.abs(signedArea(r));
      let x = 0, z = 0;
      for (let q = 0; q < r.length; q += 2) { x += r[q]; z += r[q + 1]; }
      x /= r.length / 2; z /= r.length / 2;
      const di = Math.min(15, Math.max(0, Math.floor((x / size) * 16))), dj = Math.min(15, Math.max(0, Math.floor((z / size) * 16)));
      plot.density[dj * 16 + di] += a;
      if (lod !== 0) return;
      let key = b.bin * 8 + i;
      while (keys.has(key)) key += 1e8;
      keys.add(key);
      footprints.push({ key, ring: r, area: a, cx: x, cz: z, base: gmin, top: gmin + b.h, h: b.h, ...(!i && crownOf(b, walls, fronts, gmin)), glass, color: b.wall, roof: 0xa8a49b, pitched: gabled, cell, start, count: i ? 0 : w.count - start,
        ...(b.address && { num: /^\S+/.exec(b.address)![0] }), ...(b.address && { record: { address: b.address, year: b.year, floors: b.floors } }), ...(b.name && !i && { poi: { name: b.name, cls: 'building', sub: '' } }) });
    });
  }
  return n;
}

/** Its main roof, and the walls under it (the one over the street first) that a sign can hang on. */
function crownOf(b: NycBuilding, walls: Piece[], fronts: Piece[], gmin: number): Pick<FootprintData, 'crown' | 'signs' | 'famous'> {
  let best: { ring: number[]; y: number } | undefined, most = 0;
  for (const { h, ring } of b.roofs) {
    if (Math.abs(b.heights[h] - b.h) > 0.6) continue;
    const r = pointsOf(b, ring), a = Math.abs(signedArea(r));
    if (a > most) { most = a; best = { ring: r, y: gmin + b.heights[h] }; }
  }
  const main = [...fronts].sort((p, q) => q.len - p.len)[0], out = main ?? { nx: 0, nz: 1 };
  const high = walls.filter((p) => p.hi > b.h - 0.6 && p.hi - p.lo > 5 && p.len > 5), to = (p: Piece) => (p.nx * out.nx + p.nz * out.nz) * Math.min(p.len, 30);
  const front = [...high].sort((p, q) => to(q) - to(p))[0], back = [...high].sort((p, q) => to(p) - to(q))[0];
  const sign = (p: Piece) => ({ x: p.ax + p.tx * p.len / 2, z: p.az + p.tz * p.len / 2, nx: p.nx, nz: p.nz, len: p.len, top: gmin + p.hi });
  return { ...(best && { crown: best }), signs: front ? (back && back !== front ? [sign(front), sign(back)] : [sign(front)]) : [], ...(b.famous && { famous: true }) };
}

const NONE = [0, 0, 0, 0] as const;
const ROOFING = [0x4b4a4a, 0x5a5550, 0x6b5a4e, 0x504a46, 0x74675c, 0x3f4347];
const flip = (p: number[]) => { const out: number[] = []; for (let i = p.length - 2; i >= 0; i -= 2) out.push(p[i], p[i + 1]); return out; };
const pointsOf = (b: NycBuilding, ring: Int32Array) => { const out: number[] = []; for (const c of ring) out.push(b.at[c * 2], b.at[c * 2 + 1]); return out; };

/** A flat face looking up (1) or down (-1). It takes its picture from the aerial photo; until that is there, a gray by its age. */
function flat(b: Buf, ring: number[], y: number, size: number, up: 1 | -1, year: number, late = false) {
  const bare = up < 0 || late, tris = triangulate(ring, []), base = b.count, g = up < 0 ? 96 : year > 1990 ? 190 : 164;
  for (let q = 0; q < ring.length; q += 2) { b.v(ring[q], y, ring[q + 1]); b.nrm.push(0, up, 0); b.uv.push(bare ? -1 : ring[q] / size, bare ? -1 : ring[q + 1] / size); b.col.push(g, g * 0.985, g * 0.95); }
  for (let q = 0; q < tris.length; q += 3) {
    const A = tris[q], B = tris[q + 1], C = tris[q + 2];
    const ax = ring[A * 2], az = ring[A * 2 + 1], ny = (ring[C * 2] - ax) * (ring[B * 2 + 1] - az) - (ring[B * 2] - ax) * (ring[C * 2 + 1] - az);
    if (ny * up >= 0) b.tri(base + A, base + B, base + C); else b.tri(base + A, base + C, base + B);
  }
}

/** A face that leans. */
function leaning(w: Buf, b: NycBuilding, t: Int32Array, gmin: number, wall: RGB, sd: number, seed: number, glass: boolean, style: number, d: readonly [number, number, number, number], crown?: [number, number]) {
  const P: number[][] = [];
  for (let i = 0; i < t.length; i += 2) P.push([b.at[t[i] * 2], gmin + b.heights[t[i + 1]], b.at[t[i] * 2 + 1]]);
  // The way it looks (Newell): its corners run so that this is outward (tools/nyc/tiles.py).
  let nx = 0, ny = 0, nz = 0;
  for (let i = 0; i < P.length; i++) { const [x0, y0, z0] = P[i], [x1, y1, z1] = P[(i + 1) % P.length]; nx += (y0 - y1) * (z0 + z1); ny += (z0 - z1) * (x0 + x1); nz += (x0 - x1) * (y0 + y1); }
  const l = Math.hypot(nx, ny, nz);
  if (l < 1e-6) return;
  nx /= l; ny /= l; nz /= l;
  // Flattened onto the plane it faces most.
  const steep = Math.abs(ny) < 0.35, hl = Math.hypot(nx, nz) || 1, tx = nz / hl, tz = -nx / hl;
  const flatOf = (p: number[]) => (Math.abs(ny) > 0.5 ? [p[0], p[2]] : [p[0] * tx + p[2] * tz, p[1]]);
  const two = P.flatMap(flatOf), tris = triangulate(two, []), base = w.count;
  const u0 = Math.min(...P.map((p) => p[0] * tx + p[2] * tz)), W = Math.max(...P.map((p) => p[0] * tx + p[2] * tz)) - u0, h = Math.max(...P.map((p) => p[1])) - gmin;
  const slate: RGB = [92, 98, 102], low = Math.min(...P.map((p) => p[1])) - gmin, metal = crown && low >= crown[0] - 0.1, windows = !metal && steep && h - low > 2.5 && ny < 0.3, col = metal ? rgb(crown[1]) : windows || glass ? wall : slate;
  const s = encodeSeed(seed, glass, style, 0);
  for (const p of P) {
    w.v(p[0], p[1], p[2]); w.nrm.push(nx, ny, nz); w.col.push(col[0], col[1], col[2]);
    w.fac.push(p[0] * tx + p[2] * tz - u0, p[1] - gmin, windows ? Math.max(0.6, W) : -1, h); w.seed.push(windows ? s : sd);
    if (windows) w.dim.push(d[0], d[1], d[2], d[3]); else w.dim.push(0, 0, 0, 0);
  }
  for (let q = 0; q < tris.length; q += 3) {
    const [A, B, C] = [P[tris[q]], P[tris[q + 1]], P[tris[q + 2]]];
    const ex = B[0] - A[0], ey = B[1] - A[1], ez = B[2] - A[2], fx = C[0] - A[0], fy = C[1] - A[1], fz = C[2] - A[2];
    if ((ey * fz - ez * fy) * nx + (ez * fx - ex * fz) * ny + (ex * fy - ey * fx) * nz >= 0) w.tri(base + tris[q], base + tris[q + 1], base + tris[q + 2]); else w.tri(base + tris[q], base + tris[q + 2], base + tris[q + 1]);
  }
}

/** What stands in front of the walls and on the roof: shops, a canopy, a stoop, fire escapes, the water tank. */
function dress(b: NycBuilding, plot: Plot, w: Buf, o: { id: number; ring: number[]; rings: number[][]; gmin: number; walls: Piece[]; fronts: Piece[]; sd: number; high: number; glass: boolean; shopsOn(front: number): number; wall: RGB }) {
  const { id, ring, gmin, fronts, sd, high, glass } = o, sty = STYLES[STYLE[b.kind] ?? 0], h = b.h;
  if (!glass && b.street > 0 && h >= 4) shopfronts(w, ring, plot.streetR, gmin, b.street, id, sd, h, o.shopsOn, plot.poisOn);
  const main = fronts.filter((p) => p.lo <= 0.3).sort((p, q) => q.len - p.len)[0];
  if (main && main.len >= 8 && h >= 12) {
    const g = o.shopsOn(main.front), hotel = g === GROUND_KIND.hotel;
    if (hotel || (g === GROUND_KIND.lobby && (h >= 30 || b.kind === 'prewar') && hash01(id + 121) < 0.6)) entranceCanopy(w, main.ax, main.az, main.tx, main.tz, main.nx, main.nz, main.len, gmin, hotel, sd, h);
  }
  // Up the stoop to the parlor floor, where the walk is deep enough for it.
  if (main && sty.stoop > 0 && b.street <= 0 && h < 26 && main.front && hash01(id + 111) < sty.stoop) {
    const door = Math.min(main.len, main.W), bays = Math.max(1, Math.floor((door - 0.4) / b.bay)), at = (door - bays * b.bay) / 2 + b.bay / 2, rise = sty.plinth || 1.0, deep = 1.25 + Math.max(4, Math.round(rise / 0.19)) * 0.29 + 0.4;
    const x = main.ax + main.tx * at, z = main.az + main.tz * at;
    if (door >= 3.2 && !plot.streetR.get(x + main.nx * (deep - 1.2), z + main.nz * (deep - 1.2)) && !plot.occ.get(x + main.nx * deep, z + main.nz * deep)) stoop(w, x, z, main.tx, main.tz, main.nx, main.nz, gmin, rise, b.kind === 'brownstone' ? o.wall : sty.base, sd, h);
  }
  // Fire escapes: on walk-ups and lofts from before 1930, over the street.
  if (sty.fireEscape > 0 && b.year < 1932 && h >= 9 && h < 32 && hash01(id + 113) < sty.fireEscape) for (const p of fronts) {
    if (p.len < 5.5 || p.lo > 0.3 || (p.front !== 2 && fronts.length > 1 && p !== main)) continue;
    const bays = Math.max(1, Math.floor((p.W - 0.9) / b.bay)), margin = (p.W - bays * b.bay) / 2, n = p.len > 22 ? 2 : 1;
    if (p.W - p.len > 0.5) continue;
    for (let k = 0; k < n; k++) {
      const first = Math.min(bays - 2, Math.max(0, Math.floor(((k + 0.5) / n) * bays) - 1));
      if (first < 0) continue;
      fireEscape(plot.iron, p.ax, p.az, p.tx, p.tz, p.nx, p.nz, margin + first * b.bay + 0.15, margin + (first + 2) * b.bay - 0.15, gmin, b.street || sty.plinth || 0.6, b.floor, p.hi);
    }
  }
  // The machines on its roofs, where they are: gray housings.
  for (const m of b.machines) {
    let y = -1;
    for (const { h: at, ring: r } of b.roofs) if (b.heights[at] > y && inRing(pointsOf(b, r), m.x, m.z)) y = b.heights[at];
    const l = Math.hypot(m.ux, m.uz);
    if (y < 0 || l < 0.5 || l > 14) continue;
    const tx = m.ux / l, tz = m.uz / l, tall = Math.min(5, 1.6 + m.deep * 0.45), g = 168 + hash01(id + Math.round(m.x)) * 40;
    wallBox(w, m.x - m.ux - tz * -m.deep / 2, m.z - m.uz - tx * m.deep / 2, tx, tz, -tz, tx, 0, l * 2, 0.02, m.deep, gmin + y + 0.4, gmin + y + tall, [g, g, g * 0.98], sd, h, gmin);
  }
  // The water tank stands on the highest roof that has room for it (one that inspectors found; newer towers hide theirs).
  if (tankOn(b, high)) {
    for (const { h: at, ring: r } of [...b.roofs].sort((p, q) => b.heights[q.h] - b.heights[p.h])) {
      const pts = pointsOf(b, r), a = Math.abs(signedArea(pts));
      if (a < 22) continue;
      let x = 0, z = 0;
      for (let q = 0; q < pts.length; q += 2) { x += pts[q]; z += pts[q + 1]; }
      x /= pts.length / 2; z /= pts.length / 2;
      if (![[0, 0], [2.2, 0], [-2.2, 0], [0, 2.2], [0, -2.2]].every(([dx, dz]) => inRing(pts, x + dx, z + dz))) continue;
      waterTower(w, x, z, gmin + b.heights[at], sd, h);
      break;
    }
  }
}
