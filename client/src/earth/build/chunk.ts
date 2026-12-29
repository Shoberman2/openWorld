// Builds one map tile of the world (worker side): terrain, painted ground, water, buildings, roads,
// bridges, markings, street furniture and trees, plus the data the main thread needs.
import { WORLD, mercX, mercY } from '../frame.ts';
import { demFor, type Dem } from '../dem.ts';
import { clipLine, clipRing, num, str, type Layers } from '../mvt.ts';
import { FLATS, GLASS, GROUND, ROOFS, taggedColor } from './palette.ts';
import { GROUND_KIND, STYLE, STYLES, chooseStyle, encodeSeed, facadeDims, groundFromPoi, knownStyle } from './facades.ts';
import { Buf, alongY, cleanRing, cumLen, densify, disc, hash01, hashStr, inRing, reversed, ribbon, signedArea, strip, triangulate } from './geo.ts';
import type { ChunkJob, ChunkOut, EdgeData, FootprintData, SignalData } from './types.ts';
import { buildParks, isGreenPark } from './parks.ts';
import { ISLANDS, LEVELED } from '../landmarks/monument-catalog.ts';
import { islandTrees, islandWays } from '../landmarks/monument-island-plan.ts';
import { Piers } from './piers.ts';
import { assignHousenumbers, landmarkZones, type LandmarkClaim } from '../landmarks/zones.ts';
// ---- NYC: where the great bridges run, and how high
import { realDecks } from './nyc-bridges.ts';
import { meetRoads, type MeetRoad } from './meet.ts';
import { aboveGround, openTo } from './roadRules.ts';
import { Roadway, fitSideBySide } from './roadway.ts';
import { streetNames } from './streetNames.ts';
import { Streets } from './underfoot.ts';
import { buildNyc } from './nyc.ts';
import { nycTile, readNyc } from './nycTile.ts';
import { COVER, GRASS, ROAD, SIDEWALK, SOIL, SQUARE, STATION, Streetplan, intoTheMiddle, layGround, readWays, type CityStreet } from './nycWays.ts';
import { FIRST_HABIT, HABITS, farTrees, furnish, lampPosts } from './nycThings.ts';
import { boardwalks, jetty } from './nyc-boardwalks.ts';
import { railHeights } from './nyc-rails.ts';
import { buildRails } from './rails.ts';
import { buildShops, type ShopHouse } from './shops.ts';
import { entranceCanopy, fireEscape, fuelCanopy, gable, ledge, roofBox, shed, shopfronts, stoop, streetWalls, trimBand, trimColor, waterTower } from './trim.ts';

import { coveredOutlines, dimensions, hidden3d, supported } from './buildingData.ts';
import { boxOf, buildingKey, marginOf, ownPart, share } from './seam.ts';
import { vectorTile } from '../vectorTile.ts';
const DRIVE = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service', 'busway']);
const MAJOR = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary']);
const SKIP_ROAD = new Set(['rail', 'transit', 'ferry', 'aerialway', 'raceway', 'bus_guideway', 'construction', 'proposed']);

interface RoadSpec { width: number; lanes: number; drive: boolean; walk: boolean }
function roadSpec(cls: string, sub: string, oneway: boolean, ramp: boolean, service: string): RoadSpec | null {
  const d = (width: number, lanes: number, walk = true): RoadSpec => ({ width, lanes, drive: true, walk });
  switch (cls) {
    case 'motorway': return ramp ? d(6.5, 1, false) : oneway ? d(11.5, 3, false) : d(22, 6, false);
    case 'trunk': return ramp ? d(6.5, 1, false) : oneway ? d(8.5, 2, false) : d(15, 4, false);
    case 'primary': return ramp ? d(6.5, 1) : oneway ? d(10.5, 3) : d(14, 4);
    case 'secondary': return oneway ? d(9, 2) : d(12, 2);
    case 'tertiary': return oneway ? d(7.5, 2) : d(10, 2);
    case 'minor': return oneway ? d(7, 1) : d(8, 2);
    case 'busway': return d(7, 2);
    case 'service':
      if (service === 'driveway') return d(3.5, 1);
      if (service === 'parking_aisle') return d(5.5, oneway ? 1 : 2);
      return d(5.5, oneway ? 1 : 2);
    case 'track': return { width: 3.2, lanes: 1, drive: false, walk: true };
    case 'path': {
      const w = sub === 'pedestrian' ? 6 : sub === 'footway' ? 2.4 : sub === 'steps' ? 2.4 : sub === 'cycleway' ? 2.3 : 2.1;
      if (sub === 'corridor' || sub === 'platform' || sub === 'elevator') return null;
      return { width: w, lanes: 1, drive: false, walk: true };
    }
    case 'pier': return { width: 6, lanes: 1, drive: false, walk: true };
    default: return null;
  }
}

/** Boolean raster over the chunk for "is something already here" checks. */
class Raster {
  data: Uint8Array;
  cell: number;
  constructor(public n: number, public size: number) { this.data = new Uint8Array(n * n); this.cell = size / n; }
  get(x: number, z: number) {
    const i = Math.floor(x / this.cell), j = Math.floor(z / this.cell);
    if (i < 0 || j < 0 || i >= this.n || j >= this.n) return 0;
    return this.data[j * this.n + i];
  }
  fill(rings: number[][], v = 1) {
    scan(rings, this.n, this.cell, 0.5, (i, j) => { this.data[j * this.n + i] = v; });
  }
  seg(ax: number, az: number, bx: number, bz: number, r: number, val = 1) {
    const len = Math.hypot(bx - ax, bz - az), steps = Math.max(1, Math.ceil(len / (this.cell * 0.7)));
    const rc = Math.ceil(r / this.cell);
    for (let s = 0; s <= steps; s++) {
      const x = ax + ((bx - ax) * s) / steps, z = az + ((bz - az) * s) / steps;
      const i0 = Math.floor(x / this.cell), j0 = Math.floor(z / this.cell);
      for (let dj = -rc; dj <= rc; dj++) for (let di = -rc; di <= rc; di++) {
        const i = i0 + di, j = j0 + dj;
        if (i >= 0 && j >= 0 && i < this.n && j < this.n) this.data[j * this.n + i] = Math.max(this.data[j * this.n + i], val);
      }
    }
  }
}

/** Even-odd scanline over grid points ((i + off) * step, (j + off) * step) inside the rings. */
function scan(rings: number[][], n: number, step: number, off: number, cb: (i: number, j: number) => void) {
  let minZ = Infinity, maxZ = -Infinity;
  for (const r of rings) for (let k = 1; k < r.length; k += 2) { if (r[k] < minZ) minZ = r[k]; if (r[k] > maxZ) maxZ = r[k]; }
  const j0 = Math.max(0, Math.ceil(minZ / step - off)), j1 = Math.min(n - 1, Math.floor(maxZ / step - off));
  const xs: number[] = [];
  for (let j = j0; j <= j1; j++) {
    const z = (j + off) * step;
    xs.length = 0;
    for (const r of rings) for (let i = 0, k = r.length - 2; i < r.length; k = i, i += 2) {
      const z1 = r[k + 1], z2 = r[i + 1];
      if ((z1 > z) !== (z2 > z)) xs.push(r[k] + ((z - z1) / (z2 - z1)) * (r[i] - r[k]));
    }
    xs.sort((a, b) => a - b);
    for (let q = 0; q + 1 < xs.length; q += 2) {
      const i0 = Math.max(0, Math.ceil(xs[q] / step - off)), i1 = Math.min(n - 1, Math.floor(xs[q + 1] / step - off));
      for (let i = i0; i <= i1; i++) cb(i, j);
    }
  }
}

const rgb = (c: number): [number, number, number] => [(c >> 16) & 255, (c >> 8) & 255, c & 255];

/** What a tile is made of: the map, New York's own files (null where it has none), and the ground. */
export interface Sources { layers: Layers; nyc?: ArrayBuffer | null; ways?: ArrayBuffer | null; dem: Dem }
async function sourcesOf({ z, tx, ty, lod }: ChunkJob): Promise<Sources> {
  const s = WORLD / 2 ** z, mxW = tx * s - WORLD / 2, myN = WORLD / 2 - ty * s;
  const [layers, nyc, ways, dem] = await Promise.all([
    vectorTile(`/api/tiles/v/${z}/${tx}/${ty}`),
    z === 14 ? nycTile(tx, ty) : null,
    z === 14 ? nycTile(tx, ty, 'way') : null,
    demFor(lod === 0 ? Math.min(13, z - 1) : Math.min(12, z - 2), mxW - s * 0.03, myN - s * 1.03, mxW + s * 1.03, myN + s * 0.03, lod === 0 ? 1.4 : 0.8),
  ]);
  return { layers, nyc, ways, dem };
}

export async function buildChunk(job: ChunkJob, from?: Sources): Promise<{ out: ChunkOut; transfer: Transferable[] }> {
  const t0 = performance.now();
  const { z, tx, ty, lod, k, e0 } = job;
  const s = WORLD / 2 ** z;
  const size = s * k;
  const mxW = tx * s - WORLD / 2, myN = WORLD / 2 - ty * s;

  from ??= await sourcesOf(job);
  const { layers, dem } = from;
  const E = layers.extent, S = size / E;
  const toM = (r: number[]) => r.map((v) => v * S);
  const nodeKey = (px: number, py: number) => `${Math.round((tx * E + px) * 2)},${Math.round((ty * E + py) * 2)}`;

  // ---------------------------------------------------------------- terrain
  const N = lod === 0 ? 128 : 48;
  const cell = size / N;
  const H = new Float32Array((N + 1) * (N + 1));
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) H[j * (N + 1) + i] = dem.at(mxW + (i / N) * s, myN - (j / N) * s) - e0;
  /** Is this spot where a model brings its own island? There the river goes on, and the map's paths are not drawn. */
  const here = <T extends { lat: number; lon: number; r: number }>(list: T[]) => list.map((o) => ({ ...o, x: (mercX(o.lon) - mxW) * k, z: (myN - mercY(o.lat)) * k })).filter((o) => o.x > -o.r && o.z > -o.r && o.x < size + o.r && o.z < size + o.r);
  const own = here(ISLANDS);
  const owned = (x: number, zz: number) => own.some((o) => Math.hypot(x - o.x, zz - o.z) < o.r);
  if (own.length) for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) if (owned(i * cell, j * cell)) H[j * (N + 1) + i] = Math.min(H[j * (N + 1) + i], -e0);
  for (const o of here(LEVELED)) for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) if (Math.hypot(i * cell - o.x, j * cell - o.z) < o.r) H[j * (N + 1) + i] = Math.min(H[j * (N + 1) + i], o.high - e0);
  const RAW = H.slice();
  /** The land people walk on: without the bed that is dug into `H` for the water, and out at sea just clear of a calm day's waves. */
  const LAND = H.slice();
  const interp = (g: Float32Array, x: number, zz: number) => {
    const gx = Math.min(N - 1e-6, Math.max(0, x / cell)), gz = Math.min(N - 1e-6, Math.max(0, zz / cell));
    const i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j;
    const r = N + 1;
    const a = g[j * r + i], b = g[j * r + i + 1], c = g[(j + 1) * r + i], d = g[(j + 1) * r + i + 1];
    return fx + fz <= 1 ? a + (b - a) * fx + (c - a) * fz : d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
  };
  const raw = (x: number, zz: number) => interp(RAW, x, zz);

  // ---------------------------------------------------------------- water
  const M = lod === 0 ? 128 : 32;
  const wcell = size / M;
  const wet = new Float32Array(M * M).fill(NaN);
  const waterBuf = new Buf();
  const shoreBuf = new Buf();
  const waters: { rings: number[][]; level: number; tidal: boolean }[] = [];
  const waterPaint: number[][][] = [], bed = new Uint8Array(H.length), tide = new Uint8Array(H.length), shores: { rings: number[][]; level: number; strength: number }[] = [];
  for (const f of layers.polys.water ?? []) {
    const cls = str(f.props.class);
    if (num(f.props.intermittent) === 1) continue;
    for (const poly of f.polys) {
      const outer = clipRing(poly[0], E);
      if (!outer.length) continue;
      const rings = [toM(outer), ...poly.slice(1).map((r) => clipRing(r, E)).filter((r) => r.length).map(toM)];
      let level: number;
      if (cls === 'ocean') level = -e0;
      else {
        const hs: number[] = [];
        const r0 = rings[0], step = Math.max(2, Math.floor(r0.length / 2 / 40)) * 2;
        for (let q = 0; q < r0.length; q += step) hs.push(raw(r0[q], r0[q + 1]));
        hs.sort((a, b) => a - b);
        level = hs[Math.floor(hs.length * 0.3)] ?? 0;
      }
      // The Hudson, the East River and the creeks of New York are arms of the sea: one level, from tile to tile.
      const tidal = cls === 'ocean' || (!!from.ways && (cls === 'river' || cls === 'dock') && level + e0 < 3.5);
      if (tidal) level = -e0;
      waterPaint.push(rings); waters.push({ rings, level, tidal });
      if (lod === 0) shores.push({ rings, level, strength: cls === 'ocean' ? 0.4 : cls === 'river' ? 0.22 : 0.05 });
      scan(rings, M, wcell, 0.5, (i, j) => { const o = wet[j * M + i]; wet[j * M + i] = Number.isNaN(o) ? level : Math.max(o, level); });
      // (By the whole outline, so the next tile finds the same on the edge between them.)
      scan(poly.map(toM), N + 1, cell, 0, (i, j) => { const q = j * (N + 1) + i; H[q] = Math.min(H[q], level - 2.4); bed[q] = 1; });
      // (Only the sea has one level in every tile.)
      if (tidal) scan(poly.map(toM), N + 1, cell, 0, (i, j) => { const q = j * (N + 1) + i; LAND[q] = Math.max(LAND[q], level + 0.5); tide[q] = 1; });
      // Surface.
      let outerR = rings[0];
      if (signedArea(outerR) > 0) outerR = reversed(outerR);
      const holes = rings.slice(1).map((h) => (signedArea(h) < 0 ? reversed(h) : h));
      const all = outerR.concat(...holes);
      const tris = triangulate(outerR, holes);
      const base = waterBuf.count;
      for (let q = 0; q < all.length; q += 2) { waterBuf.v(all[q], level, all[q + 1]); waterBuf.nrm.push(0, 1, 0); waterBuf.uv.push(all[q] / 40, all[q + 1] / 40); }
      for (let q = 0; q < tris.length; q += 3) {
        const A = tris[q], B = tris[q + 1], C = tris[q + 2];
        const ax = all[A * 2], az = all[A * 2 + 1], bx = all[B * 2], bz = all[B * 2 + 1], cx = all[C * 2], cz = all[C * 2 + 1];
        const ny = (cx - ax) * (bz - az) - (bx - ax) * (cz - az);
        if (ny >= 0) waterBuf.tri(base + A, base + B, base + C); else waterBuf.tri(base + A, base + C, base + B);
      }
    }
  }
  /** Islands that were built in the river after the map's shores were drawn (Little Island). */
  const built = from.ways ? newLand(RAW, bed, tide, N, -e0) : [];
  if (from.ways) {
    const around = (q: number) => [-N - 2, -N - 1, -N, -1, 1, N, N + 1, N + 2].reduce((n, d) => n + (bed[q + d] ?? 0), 0), dry = 0.75 - e0;
    // Dry land is above high tide (0.75 m): what the survey has lower is a cut for a railway, and the sea does not stand in it.
    // (With water on nearly every side it is the seam between two waters of the map.)
    const seam: number[] = [];
    for (let q = 0; q < H.length; q++) { LAND[q] = Math.max(LAND[q], dry); if (!bed[q] && H[q] < dry) { if (around(q) >= 5) seam.push(q); else H[q] = dry; } }
    for (const q of seam) H[q] = -e0 - 2.4;
    for (const q of built) { H[q] = LAND[q] = RAW[q]; const i = q % (N + 1), j = Math.floor(q / (N + 1)); if (M === N && i < M && j < M) wet[j * M + i] = NaN; }
  }
  // (Where one water meets another there is no shore. Only the wide ones do: rivers, bays, lakes. And none where the map has a sliver of land
  // between two waters that is not drawn.)
  const wide = waterPaint.filter((r) => Math.abs(signedArea(r[0])) > 4000);
  for (const p of shores) shoreline(shoreBuf, p.rings, p.level, size, p.strength, wide.includes(p.rings) ? wide : [], (x, zz) => {
    const i = Math.round(x / cell), j = Math.round(zz / cell);
    for (let v = Math.max(0, j - 1); v <= Math.min(N, j + 1); v++) for (let u = Math.max(0, i - 1); u <= Math.min(N, i + 1); u++) if (H[v * (N + 1) + u] > p.level + 0.3) return true;
    return false;
  });
  // Past the land that is drawn: the water itself, more finely than `wet`.
  const sea = new Raster(from.ways ? (lod === 0 ? 1024 : 512) : 1, size);
  if (sea.n > 1) for (const rings of waterPaint) sea.fill(rings);
  // New York's own buildings, from the city's records. The map's are drawn only past the city limits.
  const nyc = from.nyc ? readNyc(from.nyc, size) : null;
  // Landmarks are drawn by hand (landmarks/): their map buildings are handed over, not extruded.
  const lmZones = landmarkZones(job);
  const piers = sea.n > 1 ? new Piers({
    layers, size, e0, wet: (x, zz) => sea.get(x, zz) > 0, water: (x, zz) => {
      // (By the outlines themselves: from afar the grid of `wet` is too coarse for a pond.)
      const w = waters.find(({ rings }) => inRing(rings[0], x, zz) && !rings.slice(1).some((h) => inRing(h, x, zz))) ?? waters.find((q) => q.tidal); return { level: w?.level ?? -e0, tidal: w?.tidal ?? true };
    }, ground: (x, zz) => dem.at(mxW + x / k, myN - zz / k) - e0, spot: (lat, lon) => [(mercX(lon) - mxW) * k, (myN - mercY(lat)) * k],
    houses: nyc?.buildings ?? [], taken: (b, x, zz) => !!lmZones.any && lmZones.claim(x, zz, b.h) !== null, scan: (rings, n, step, cb) => scan(rings, n, step, 0.5, cb),
  }) : null;
  // (A pier with sheds on it is no island: the bed goes on under it. So it does under a pier that the map cut out of the water.)
  const sink = (q: number) => { const i = q % (N + 1), j = Math.floor(q / (N + 1)); H[q] = -e0 - 2.4; LAND[q] = -e0 + 0.5; if (M === N && i < M && j < M) wet[j * M + i] = -e0; };
  const islands = built.filter((q) => { if (piers?.beside((q % (N + 1)) * cell, Math.floor(q / (N + 1)) * cell) === undefined) return true; sink(q); return false; });
  if (piers?.any) for (let q = 0; q < H.length; q++) if (piers.cut((q % (N + 1)) * cell, Math.floor(q / (N + 1)) * cell)) sink(q);
  piers?.dry((rings) => sea.fill(rings, 0));
  /** The ground, or the pier that stands on it. */
  const hAt = (x: number, zz: number) => Math.max(piers?.beside(x, zz) ?? -Infinity, interp(H, x, zz));
  const wetAt = (x: number, zz: number) => {
    const i = Math.floor(x / wcell), j = Math.floor(zz / wcell);
    if (i < 0 || j < 0 || i >= M || j >= M) return false;
    return !Number.isNaN(wet[j * M + i]) && piers?.at(x, zz) === undefined;
  };

  // ---------------------------------------------------------------- the city's own streets
  const ways = from.ways ? readWays(from.ways, size) : null;
  // (An island that a model brings has its own trees; the laser scan has them too.)
  if (ways && own.length) { ways.trees = ways.trees.filter((t) => !owned(t.x, t.z)); ways.crowns = ways.crowns.filter((t) => !owned(t.x, t.z)); }
  const plan = ways && lod === 0 ? new Streetplan(ways, size) : null;
  /** What carries a street of the city: the land as it is, also where a bed was dug beside it for the water. */
  const floor = (x: number, zz: number) => Math.max(piers?.beside(x, zz) ?? -Infinity, interp(LAND, x, zz));
  /** Lawns, as far as a median can be one. */
  const greens = plan ? (layers.polys.landcover ?? []).filter((f) => str(f.props.class) === 'grass' || str(f.props.class) === 'wood').flatMap((f) => f.polys.map((p) => p.map(toM))) : [];
  /** The city's street here, for a road of the map that runs along `tx, tz`. */
  const cityStreet = (x: number, zz: number, tx: number, tz: number): CityStreet | null => plan?.street(x, zz, tx, tz) ?? null;

  // ---------------------------------------------------------------- buildings
  const occ = new Raster(lod === 0 ? 512 : 128, size);
  // Where the drivable streets are, so shopfronts know which walls face one.
  const streetR = new Raster(lod === 0 ? 512 : 1, size);
  if (lod === 0) for (const f of layers.lines.transportation ?? []) {
    const cls = str(f.props.class);
    if (!DRIVE.has(cls) || cls === 'motorway' || cls === 'service' || str(f.props.brunnel) === 'tunnel') continue;
    const sp = roadSpec(cls, str(f.props.subclass), num(f.props.oneway) !== 0, num(f.props.ramp) === 1, '');
    if (!sp) continue;
    for (const line of f.lines) for (const piece of clipLine(line, E)) {
      const m = toM(piece);
      // 2 = an avenue or main street (shops), 1 = a side street.
      const major = cls === 'primary' || cls === 'secondary' || cls === 'tertiary' || cls === 'trunk';
      for (let q = 2; q < m.length; q += 2) {
        const len = Math.hypot(m[q] - m[q - 2], m[q + 1] - m[q - 1]) || 1;
        const own = cityStreet((m[q] + m[q - 2]) / 2, (m[q + 1] + m[q - 1]) / 2, (m[q] - m[q - 2]) / len, (m[q + 1] - m[q - 1]) / len);
        // (The sidewalks of New York are up to some 9 m deep.)
        streetR.seg(m[q - 2], m[q - 1], m[q], m[q + 1], own ? own.width / 2 + 5 : sp.width / 2 + 2.5, major ? 2 : 1);
      }
    }
  }
  // Commercial and retail land: shops on every street there.
  const commR = new Raster(lod === 0 ? 128 : 1, size);
  if (lod === 0) for (const f of layers.polys.landuse ?? []) {
    const c = str(f.props.class);
    if (c !== 'commercial' && c !== 'retail') continue;
    for (const poly of f.polys) { const o = clipRing(poly[0], E); if (o.length) commR.fill([toM(o)]); }
  }
  // Buildings go into a 4x4 grid of meshes so the camera and the shadow pass can cull them.
  const CELLS = 4;
  const cells = Array.from({ length: CELLS * CELLS }, () => new Buf());
  // Flat roofs of the city's own buildings: drawn from the aerial photo.
  const roofBuf = new Buf();
  // See-through ironwork (fire escapes): its own alpha-tested mesh.
  const iron = new Buf();
  const shopHouses: ShopHouse[] = [];
  const footprints: FootprintData[] = [];
  const density = new Float32Array(16 * 16);
  const paintBuildings: number[][] = [];
  let nBuildings = 0;
  const mapped = layers.polys.building ?? [];
  const covered = coveredOutlines(mapped);
  const margin = marginOf(mapped.flatMap((f) => f.polys.map((p) => boxOf(p[0]))), E);
  const lmClaims: LandmarkClaim[] = [];
  /** The whole outlines of the buildings that landmarks take over, also of those whose middle lies in another tile: no tree grows inside them. */
  const lmRings: number[][] = [];
  /** In a landmark, or less than two steps from its wall (its model may stand a little outside the surveyed outline). */
  const inLandmark = (x: number, zz: number) => [[0, 0], [1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]].some(([a, b]) => lmRings.some((r) => inRing(r, x + a, zz + b)));
  // Where each building stands (its neighborhood picks the architecture), and what its shops are.
  const n2 = 2 ** z;
  const lonAt = (x: number) => ((tx + x / size) / n2) * 360 - 180;
  const latAt = (zz: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * (ty + zz / size)) / n2))) * 180) / Math.PI;
  const poiGrid = new Map<string, { x: number; z: number; g: number }[]>();
  if (lod === 0) for (const p of layers.points.poi ?? []) {
    const g = groundFromPoi(str(p.props.class), str(p.props.subclass));
    if (g < 0) continue;
    const x = p.x * S, zz = p.y * S, k = `${Math.floor(x / 40)},${Math.floor(zz / 40)}`;
    let l = poiGrid.get(k); if (!l) poiGrid.set(k, (l = [])); l.push({ x, z: zz, g });
  }
  /** The map's points of interest along one wall (inside the building behind it, or just in front). */
  const poisOn = (ax: number, az: number, tx: number, tz: number, len: number) => {
    const out: { u: number; g: number }[] = [];
    const x0 = Math.min(ax, ax + tx * len) - 10, x1 = Math.max(ax, ax + tx * len) + 10, z0 = Math.min(az, az + tz * len) - 10, z1 = Math.max(az, az + tz * len) + 10;
    for (let i = Math.floor(x0 / 40); i <= Math.floor(x1 / 40); i++) for (let j = Math.floor(z0 / 40); j <= Math.floor(z1 / 40); j++)
      for (const p of poiGrid.get(`${i},${j}`) ?? []) {
        const u = (p.x - ax) * tx + (p.z - az) * tz, o = (p.x - ax) * -tz + (p.z - az) * tx;
        if (u >= 0 && u <= len && o > -10 && o < 3) out.push({ u, g: p.g });
      }
    return out;
  };
  /** The street-level kind the map's points of interest inside this footprint suggest (-1: none). */
  const groundOf = (ring: number[]) => {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let q = 0; q < ring.length; q += 2) { x0 = Math.min(x0, ring[q]); x1 = Math.max(x1, ring[q]); z0 = Math.min(z0, ring[q + 1]); z1 = Math.max(z1, ring[q + 1]); }
    const votes = new Map<number, number>();
    for (let i = Math.floor(x0 / 40); i <= Math.floor(x1 / 40); i++) for (let j = Math.floor(z0 / 40); j <= Math.floor(z1 / 40); j++)
      for (const p of poiGrid.get(`${i},${j}`) ?? []) if (inRing(ring, p.x, p.z)) votes.set(p.g, (votes.get(p.g) ?? 0) + 1);
    let best = -1, bn = 0;
    for (const [g, n] of votes) if (n > bn || (n === bn && g > best)) { best = g; bn = n; }
    return best;
  };
  if (nyc) nBuildings += buildNyc(nyc.buildings, {
    size, lod, hAt: piers?.any ? (x, zz) => piers.carries(x, zz, hAt(x, zz)) : hAt, streetR, occ, cells, perSide: CELLS, roofs: roofBuf, iron, footprints, shops: shopHouses, density, ground: paintBuildings, groundOf, poisOn, claims: lmClaims, given: lmRings,
    claim: (_bin, x, zz, h) => (lmZones.any ? lmZones.claim(x, zz, h) : null),
  });
  /** Is this place outside the city (New Jersey, Yonkers, Nassau)? Where there is no city file, all of it is. */
  const beyond = (x: number, zz: number) => !nyc || nyc.outside.some((r) => inRing(r, x, zz));
  for (const f of mapped) {
    if (hidden3d(f.props)) continue;
    const { height: h, minH } = dimensions(f.props);
    const colourTag = str(f.props.colour ?? f.props['building:colour'] ?? f.props.color);
    // A roof color of its own: few buildings on the map have one.
    const roofTag = str(f.props.roof_colour ?? f.props['roof:colour']);
    f.polys.forEach((poly, pi) => {
      // Whole, or across the tile's edge: the neighbors see it too, and seam.ts says who draws what.
      const bb = boxOf(poly[0]), part = share(bb, E, margin);
      const held = bb[0] + bb[2] >= 0 && bb[1] + bb[3] >= 0 && bb[0] + bb[2] < 2 * E && bb[1] + bb[3] < 2 * E;
      if (part === 'none' && !(held && lmZones.any)) return;
      let ring = cleanRing(toM(poly[0]));
      if (ring.length < 6) return;
      let sa = signedArea(ring);
      if (Math.abs(sa) < 4) return;
      if (sa > 0) ring = reversed(ring);
      const inner = (rings: number[][]) => rings.map((h) => { const c = cleanRing(toM(h)); return c.length >= 6 ? (signedArea(c) < 0 ? reversed(c) : c) : null; }).filter((h): h is number[] => !!h);
      let hs = inner(poly.slice(1));
      let area = Math.abs(sa);
      // Far away, small low buildings are just noise: leave them out.
      if (lod === 1 && area < 35 && h < 7) return;
      // What it looks like is drawn from its number. The two halves of a shared building go by the map's id alone, so they match.
      const shared = typeof part === 'object';
      const key = f.id * 16 + (shared ? 0 : pi % 16);
      const seed = hash01(key % 2147483647 + (shared ? 0 : pi));
      let gmin = Infinity, cx = 0, cz = 0;
      const stand = () => {
        gmin = Infinity; cx = 0; cz = 0;
        for (let q = 0; q < ring.length; q += 2) { gmin = Math.min(gmin, hAt(ring[q], ring[q + 1])); cx += ring[q]; cz += ring[q + 1]; }
        cx /= ring.length / 2; cz /= ring.length / 2;
      };
      stand();
      if (!beyond(cx, cz)) return;
      // A landmark gets its buildings as the tile that holds their middle sees them.
      const lmId = lmZones.any ? lmZones.claim(cx, cz, h) : null;
      if (lmId) { lmRings.push(ring); if (held) lmClaims.push({ id: lmId, ring, holes: hs, base: gmin, top: gmin + h, minH }); return; }
      if (part === 'none') return;
      // Out of sight inside another: it keeps its place on record (a project may live there), and nothing of it is drawn.
      const unseen = covered.has(poly);
      if (shared) {
        ring = cleanRing(toM(ownPart(poly[0], E, part)));
        if (ring.length < 6) return;
        sa = signedArea(ring);
        if (Math.abs(sa) < 4) return;
        if (sa > 0) ring = reversed(ring);
        hs = inner(poly.slice(1).map((r) => ownPart(r, E, part)));
        area = Math.abs(sa);
        stand();
      }
      // Ensembles everyone knows (Rockefeller Center) are never glass.
      const known = knownStyle(latAt(cz), lonAt(cx), h);
      const glass = known >= 0 ? false : h >= 70 ? seed < 0.55 : h >= 40 ? seed < 0.18 : h >= 18 ? seed < 0.03 : false;
      // Architecture: from the neighborhood, height and footprint (facades.ts), and what's on the ground floor.
      const style = known >= 0 ? known : glass ? STYLE.generic : chooseStyle(latAt(cz), lonAt(cx), h, area, hash01(key + 101));
      const sty = STYLES[style];
      const poiG = lod === 0 && minH < 0.5 ? groundOf(ring) : -1;
      const groundK = poiG >= 0 ? poiG : h < 7 ? GROUND_KIND.none : sty.ground0 === 1 ? GROUND_KIND.shops : sty.ground0 === 2 ? (hash01(key + 103) < 0.55 ? GROUND_KIND.lobby : GROUND_KIND.shops) : GROUND_KIND.none;
      // A few towers in colored glass (green, bronze, red, deep blue), like the video's red one.
      const tint = glass && hash01(key + 107) < 0.14 ? [0x4f7a6a, 0x7a5c44, 0x8a3c38, 0x3c5a86][Math.floor(hash01(key + 109) * 4)] : null;
      const pal = glass ? GLASS : sty.walls;
      const tagged = colourTag ? taggedColor(colourTag) : null;
      const wall = tagged ?? tint ?? pal[Math.floor(hash01(key + 3) * pal.length)];
      const roofTagged = roofTag ? taggedColor(roofTag) : null;
      const roof = roofTagged ?? (glass ? 0x9aa4ad : ROOFS[Math.floor(hash01(key + 5) * ROOFS.length)]);
      // Flat roofs: a mix of roofing (a city from above is not one gray), and on glass towers one color in three shades.
      const flat = roofTagged ?? (glass ? 0x7d7b77 - Math.floor(hash01(key + 7) * 3) * 0x060606 : FLATS[Math.floor(hash01(key + 7) * FLATS.length) % FLATS.length]);
      const y0 = minH > 0.5 ? gmin + minH : gmin - 1.6;
      const top = gmin + h;
      const cell = Math.min(CELLS - 1, Math.max(0, Math.floor((cz / size) * CELLS))) * CELLS + Math.min(CELLS - 1, Math.max(0, Math.floor((cx / size) * CELLS)));
      const bld = unseen ? new Buf() : cells[cell];
      const start = bld.count;
      const fs = seed * 0.999;
      const sd = encodeSeed(seed, glass, style, groundK);
      const W = rgb(wall);
      const dims = facadeDims(style, fs, h, groundK);
      // Street level, wall by wall: shops face avenues (and every street in commercial districts and
      // Manhattan's busy core), houses and walk-ups face side streets, back walls have none.
      const lat0 = latAt(cz), lon0 = lonAt(cx);
      const busy = lod === 0 && (commR.get(cx, cz) > 0 || (lat0 < 40.766 && lat0 > 40.70 && lon0 > -74.02 && lon0 < -73.965 && h >= 12));
      const wallGround = (front: number) => {
        if (glass || lod > 0) return groundK;
        if (h < 7 || front === 0) return GROUND_KIND.none;
        if (poiG >= 0) return poiG;
        // Row houses on an avenue have shops below (the avenue walls of a merged row).
        if (sty.ground0 === 0) return front === 2 && h >= 9 && style === STYLE.brownstone ? GROUND_KIND.shops : GROUND_KIND.none;
        if (front === 2 || busy) return groundK;
        return sty.ground0 === 2 && hash01(key + 117) < 0.5 ? GROUND_KIND.lobby : GROUND_KIND.none;
      };
      // Walls (outer + courtyard rings).
      for (const r of [ring, ...hs]) {
        const n = r.length / 2;
        for (let q = 0; q < n; q++) {
          const p2 = (q + 1) % n;
          const ax = r[q * 2], az = r[q * 2 + 1], bx = r[p2 * 2], bz = r[p2 * 2 + 1];
          const len = Math.hypot(bx - ax, bz - az);
          if (len < 0.05) continue;
          const nx = -(bz - az) / len, nz = (bx - ax) / len;
          const front = r === ring && lod === 0 ? streetR.get((ax + bx) / 2 + nx * 4, (az + bz) / 2 + nz * 4) : 1;
          const wsd = encodeSeed(seed, glass, style, wallGround(front));
          const a0 = bld.v(ax, y0, az), b0 = bld.v(bx, y0, bz), b1 = bld.v(bx, top, bz), a1 = bld.v(ax, top, az);
          bld.quad(a0, b0, b1, a1);
          for (const [u, y] of [[0, y0], [len, y0], [len, top], [0, top]]) {
            bld.nrm.push(nx, 0, nz); bld.col.push(...W); bld.fac.push(u, y - gmin, len, h); bld.seed.push(wsd);
          }
        }
      }
      // Roof: gabled where the map says so, flat otherwise.
      let pitched = false;
      const pitchedHere = ['gabled', 'gable'].includes(str(f.props['roof:shape'] ?? f.props.roof_shape));
      if (!glass && pitchedHere && !hs.length && area >= 25 && area <= 520 && minH < 0.5) {
        pitched = gable(bld, ring, area, top, h, gmin, sd, W, rgb(roof));
      }
      if (!pitched) {
        const tris = triangulate(ring, hs);
        const all = ring.concat(...hs);
        const base = bld.count;
        const R = rgb(flat);
        for (let q = 0; q < all.length; q += 2) { bld.v(all[q], top, all[q + 1]); bld.nrm.push(0, 1, 0); bld.col.push(...R); bld.fac.push(0, h, 0, h); bld.seed.push(sd); }
        for (let q = 0; q < tris.length; q += 3) {
          const A = tris[q], Bq = tris[q + 1], C = tris[q + 2];
          const ax = all[A * 2], az = all[A * 2 + 1], bx = all[Bq * 2], bz = all[Bq * 2 + 1], qx = all[C * 2], qz = all[C * 2 + 1];
          const ny = (qx - ax) * (bz - az) - (bx - ax) * (qz - az);
          if (ny >= 0) bld.tri(base + A, base + Bq, base + C); else bld.tri(base + A, base + C, base + Bq);
        }
      }
      // Rooftop clutter: AC boxes and stair bulkheads, and New York's wooden water towers.
      if (!pitched && lod === 0 && area > 120 && h < 120) {
        const nBox = 1 + Math.floor(hash01(key + 13) * Math.min(4, area / 300));
        for (let q = 0; q < nBox; q++) {
          const bx = cx + (hash01(key + q * 17) - 0.5) * Math.sqrt(area) * 0.6, bz = cz + (hash01(key + q * 29) - 0.5) * Math.sqrt(area) * 0.6;
          const w = 1.6 + hash01(key + q * 3) * 2.6, d = 1.4 + hash01(key + q * 5) * 2.2, hh = 1.2 + hash01(key + q * 7) * 2;
          if (!supported(ring, hs, bx, bz, w, d)) continue;
          roofBox(bld, bx, bz, w, d, top, top + hh, glass ? [196, 200, 204] : [178, 175, 168], sd, h);
        }
        const towerP = style === STYLE.prewar || style === STYLE.tenement || style === STYLE.castiron ? 0.55 : style === STYLE.office || style === STYLE.deco ? 0.35 : 0.2;
        if (!glass && h > 15 && h < 90 && area > 220 && hash01(key + 21) < towerP) {
          const tx0 = cx + (hash01(key + 23) - 0.5) * Math.sqrt(area) * 0.4, tz0 = cz + (hash01(key + 25) - 0.5) * Math.sqrt(area) * 0.4;
          if (supported(ring, hs, tx0, tz0, 4.5, 4.5)) waterTower(bld, tx0, tz0, top, sd, h);
        }
      }
      // Near tier: real trim. A cornice and parapet around flat roofs (a thin metal coping on glass
      // towers), a string course over the shop floor, and awnings and blade signs over street-front shops.
      if (lod === 0 && !pitched && !hs.length) {
        if (glass) trimBand(bld, ring, top - 0.15, top + 1.0, top, 0.06, 0.25, [78, 82, 86], sd, h, gmin);
        else if (h >= 5) {
          // Each style's cornice: brownstones and tenements carry a big bracketed (often dark, pressed-metal) one.
          const big = sty.cornice >= 0.5;
          const proj = sty.cornice * (0.75 + hash01(key + 31) * 0.5), par = big ? 0.25 + hash01(key + 33) * 0.3 : 0.4 + hash01(key + 33) * 0.75;
          const cc = sty.corniceColor && hash01(key + 35) < 0.7 ? sty.corniceColor : trimColor(W, key);
          trimBand(bld, ring, top - (big ? 0.9 : 0.5), top + par, top, Math.max(0.06, proj), 0.3, cc, sd, h, gmin);
        }
      }
      if (lod === 0 && !glass && h >= 7 && minH < 0.5 && dims.groundH > 0) {
        // Same shop-floor height as the facade shader (both read it from facades.ts).
        ledge(bld, ring, gmin + dims.groundH - 0.02, 0.13, 0.22, trimColor(W, key), sd, h, gmin);
        shopfronts(bld, ring, streetR, gmin, dims.groundH, key, sd, h, wallGround, poisOn);
      }
      // A canopy over the main entrance of hotels and office towers, on the longest street front.
      if (lod === 0 && minH < 0.5 && h >= 9 && !hs.length) {
        let best = -1, bestLen = 0, hotel = false;
        const n = ring.length / 2;
        for (let q = 0; q < n; q++) {
          const r = (q + 1) % n;
          const len = Math.hypot(ring[r * 2] - ring[q * 2], ring[r * 2 + 1] - ring[q * 2 + 1]);
          if (len < 8 || len <= bestLen) continue;
          const nx = -(ring[r * 2 + 1] - ring[q * 2 + 1]) / len, nz = (ring[r * 2] - ring[q * 2]) / len;
          const front = streetR.get((ring[q * 2] + ring[r * 2]) / 2 + nx * 4, (ring[q * 2 + 1] + ring[r * 2 + 1]) / 2 + nz * 4);
          const k = glass ? (groundK > 0 ? groundK : GROUND_KIND.lobby) : front ? wallGround(front) : GROUND_KIND.none;
          if (k === GROUND_KIND.hotel || (k === GROUND_KIND.lobby && h >= 30)) { best = q; bestLen = len; hotel = k === GROUND_KIND.hotel; }
        }
        if (best >= 0 && (hotel || hash01(key + 121) < 0.6)) {
          const r = (best + 1) % n, ax = ring[best * 2], az = ring[best * 2 + 1];
          const tx = (ring[r * 2] - ax) / bestLen, tz = (ring[r * 2 + 1] - az) / bestLen;
          entranceCanopy(bld, ax, az, tx, tz, -tz, tx, bestLen, gmin, hotel, sd, h);
        }
      }
      // Street-facing extras: stoops, fire escapes, sidewalk sheds.
      if (lod === 0 && !glass && minH < 0.5 && !hs.length) {
        const wantStoop = sty.stoop > 0 && hash01(key + 111) < sty.stoop && h < 26;
        const wantEscape = sty.fireEscape > 0 && hash01(key + 113) < sty.fireEscape && h >= 9 && h < 50;
        const wantShed = h > 14 && hash01(key + 115) < 0.035;
        if (wantStoop || wantEscape || wantShed) streetWalls(ring, streetR, (ax, az, bx, bz, len, nx, nz) => {
          const tx0 = (bx - ax) / len, tz0 = (bz - az) / len;
          const dims = facadeDims(style, fs, h, wallGround(streetR.get((ax + bx) / 2 + nx * 4, (az + bz) / 2 + nz * 4)));
          const bays = Math.max(1, Math.floor((len - 0.9) / dims.bayW)), margin = (len - bays * dims.bayW) / 2;
          const sideStreet = streetR.get((ax + bx) / 2 + nx * 4, (az + bz) / 2 + nz * 4) === 1;
          if (wantStoop && sideStreet && len >= 3.5) {
            // One stoop per house front (~6 m lots on long rows), up to the parlor-floor door in the first bay.
            // The facade shader lays each lot out the same way and puts the door in its first bay.
            const lots = Math.max(1, Math.round(len / 6.2)), lotW = len / lots;
            const lotBays = Math.max(1, Math.floor((lotW - 0.4) / dims.bayW)), lotMargin = (lotW - lotBays * dims.bayW) / 2;
            for (let k = 0; k < lots; k++) {
              const uDoor = lotW * k + lotMargin + dims.bayW * 0.5;
              stoop(bld, ax + tx0 * uDoor, az + tz0 * uDoor, tx0, tz0, nx, nz, gmin, dims.plinth || 1.6, sty.base, sd, h);
            }
          }
          if (wantEscape && len >= 6) {
            const n = len > 22 ? 2 : 1;
            for (let k = 0; k < n; k++) {
              const bay0 = Math.min(bays - 2, Math.max(0, Math.floor(((k + 0.5) / n) * bays) - 1));
              if (bay0 < 0) continue;
              const u0 = margin + bay0 * dims.bayW + 0.15, u1 = margin + (bay0 + 2) * dims.bayW - 0.15;
              fireEscape(unseen ? new Buf() : iron, ax, az, tx0, tz0, nx, nz, u0, u1, gmin, dims.first, dims.floorH, h);
            }
          }
          if (wantShed && len >= 8) shed(bld, ax, az, tx0, tz0, nx, nz, len, gmin, sd, h);
        });
      }
      if (!unseen) nBuildings++;
      if (minH < 2.5) {
        occ.fill([ring]);
        paintBuildings.push(ring);
        const di = Math.min(15, Math.max(0, Math.floor((cx / size) * 16))), dj = Math.min(15, Math.max(0, Math.floor((cz / size) * 16)));
        density[dj * 16 + di] += area;
        if (lod === 0) footprints.push({ key: buildingKey(f.id, pi), ring, area, cx, cz, base: gmin, top, h, glass, color: wall, roof, pitched, cell, start, count: unseen ? 0 : bld.count - start });
      }
    });
  }

  // Points of interest name the buildings they sit in (and tell interiors what kind of place it is).
  if (lod === 0 && footprints.length) {
    const G = 40, cellsF = new Map<string, FootprintData[]>();
    for (const f of footprints) {
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (let q = 0; q < f.ring.length; q += 2) { x0 = Math.min(x0, f.ring[q]); x1 = Math.max(x1, f.ring[q]); z0 = Math.min(z0, f.ring[q + 1]); z1 = Math.max(z1, f.ring[q + 1]); }
      for (let i = Math.floor(x0 / G); i <= Math.floor(x1 / G); i++) for (let j = Math.floor(z0 / G); j <= Math.floor(z1 / G); j++) {
        const k = `${i},${j}`; let l = cellsF.get(k); if (!l) cellsF.set(k, (l = [])); l.push(f);
      }
    }
    const RANK: Record<string, number> = { place_of_worship: 9, shop: 3, grocery: 3, clothing_store: 3, department_store: 6, mall: 7, museum: 8, cinema: 6, theatre: 7, library: 6, restaurant: 2, cafe: 2, bar: 2, fast_food: 1, hotel: 5, bank: 3, college: 5, school: 4, hospital: 6, town_hall: 7, attraction: 6 };
    for (const p of layers.points.poi ?? []) {
      const name = str(p.props.name_en) || str(p.props.name);
      if (!name || num(p.props.level) !== 0 && p.props.level !== undefined) continue;
      const x = p.x * S, z = p.y * S;
      const cls = str(p.props.class), sub = str(p.props.subclass);
      for (const f of cellsF.get(`${Math.floor(x / G)},${Math.floor(z / G)}`) ?? []) {
        if (!inRing(f.ring, x, z)) continue;
        if (!f.poi || (RANK[cls] ?? 1) > (RANK[f.poi.cls] ?? 1)) f.poi = { name, cls, sub };
        break;
      }
    }
  }
  // Gas stations: a canopy over the pumps, square to the nearest street and set back off it.
  if (lod === 0) for (const p of layers.points.poi ?? []) {
    if (str(p.props.class) !== 'fuel') continue;
    let x = p.x * S, zz = p.y * S;
    if (x < 10 || zz < 10 || x > size - 10 || zz > size - 10) continue;
    let best = Infinity, dx = 1, dz = 0, ox = 0, oz = 0;
    for (const f of layers.lines.transportation ?? []) {
      if (!DRIVE.has(str(f.props.class))) continue;
      for (const line of f.lines) for (let q = 2; q < line.length; q += 2) {
        const ax = line[q - 2] * S, az = line[q - 1] * S, bx = line[q] * S, bz = line[q + 1] * S, L = Math.hypot(bx - ax, bz - az);
        if (L < 1) continue;
        const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (zz - az) * (bz - az)) / (L * L)));
        const cx = ax + (bx - ax) * t, cz = az + (bz - az) * t, d = Math.hypot(x - cx, zz - cz);
        if (d < best) { best = d; dx = (bx - ax) / L; dz = (bz - az) / L; ox = cx; oz = cz; }
      }
    }
    if (best > 60 || best < 0.5) continue;
    // The map's point is often the kiosk: the pumps are in front of it, between it and the street.
    const awayX = (x - ox) / best, awayZ = (zz - oz) / best;
    for (let k = 0; k < 40 && occ.get(x, zz); k++) { x -= awayX; zz -= awayZ; }
    if (occ.get(x, zz)) continue;
    x -= awayX * 5; zz -= awayZ * 5;
    // Off the roadway and sidewalk: step back until the forecourt's street edge is clear of them.
    for (let k = 0; k < 8 && streetR.get(x - awayX * 4.5, zz - awayZ * 4.5); k++) { x += awayX * 1.5; zz += awayZ * 1.5; }
    const corners = [[-8, -4.5], [8, -4.5], [8, 4.5], [-8, 4.5], [0, 0], [0, -4.5], [0, 4.5]];
    if (corners.some(([a, c]) => occ.get(x + dx * a - dz * c, zz + dz * a + dx * c) || streetR.get(x + dx * a - dz * c, zz + dz * a + dx * c))) continue;    const cell = Math.min(CELLS - 1, Math.max(0, Math.floor((zz / size) * CELLS))) * CELLS + Math.min(CELLS - 1, Math.max(0, Math.floor((x / size) * CELLS)));
    const key = hashStr(`${Math.round(x)},${Math.round(zz)}`);
    fuelCanopy(cells[cell], x, zz, dx, dz, hAt(x, zz), encodeSeed(hash01(key), false, STYLE.generic, 0), key);
  }
  if (lod === 0) assignHousenumbers(layers, footprints, S);

  // ---------------------------------------------------------------- the elevated subway, the railroads' viaducts
  const decks = realDecks(job); // ---- NYC
  /** The mesh for what stands around a spot. */
  const spotBuf = (x: number, zz: number) => cells[Math.min(CELLS - 1, Math.max(0, Math.floor((zz / size) * CELLS))) * CELLS + Math.min(CELLS - 1, Math.max(0, Math.floor((x / size) * CELLS)))];
  buildRails({
    decks, heights: railHeights(job), layers, E, S, size, lod, hAt, wet: wetAt, stations: ways?.ground.filter((g) => g.kind === STATION).map((g) => g.rings) ?? [],
    buf: spotBuf,
  });

  // ---------------------------------------------------------------- roads
  /** Where a path that is left out for a model begins on the shore. */
  const ashore: { key: string; x: number; z: number }[] = [];
  const roads: (MeetRoad & { spec: RoadSpec; cls: string; sub: string; bridge: boolean; layer: number; oneway: boolean; service: string; upstairs: boolean; open: { cars: boolean; feet: boolean }; ramp: ReturnType<typeof decks.of>; planks: boolean })[] = [];
  const boards = boardwalks(job); // ---- NYC
  /** A way that runs mostly inside buildings. */
  const indoors = (m: number[]) => {
    let inside = 0, n = 0;
    for (let q = 2; q < m.length; q += 2) {
      const steps = Math.max(1, Math.ceil(Math.hypot(m[q] - m[q - 2], m[q + 1] - m[q - 1]) / 2));
      for (let i = 0; i < steps; i++, n++) if (occ.get(m[q - 2] + ((m[q] - m[q - 2]) * (i + 0.5)) / steps, m[q - 1] + ((m[q + 1] - m[q - 1]) * (i + 0.5)) / steps)) inside++;
    }
    return inside > n / 2;
  };
  /** Points on the tile's edge where a bridge goes on in the next tile: its line is cut there, or runs along the edge. */
  const goesOn = new Set<string>();
  for (const f of layers.lines.transportation ?? []) {
    const p = f.props;
    const cls = str(p.class), sub = str(p.subclass), brunnel = str(p.brunnel);
    if (SKIP_ROAD.has(cls) || brunnel === 'tunnel' || brunnel === 'ford' || num(p.level) < 0 || p.indoor === 1) continue;
    const oneway = num(p.oneway) !== 0;
    const spec = roadSpec(cls, sub, oneway, num(p.ramp) === 1, str(p.service));
    if (!spec) continue;
    // ---- NYC: a road that comes off a great bridge on a ramp is still up there, where the map has it on the ground.
    const climb = (piece: number[]): { piece: number[]; ramp: ReturnType<typeof decks.of>; planks: boolean }[] => {
      const back = (cut: { pts: number[]; y: ReturnType<typeof decks.of> }[], planks: boolean) => cut.map((c) => ({ piece: c.pts.map((v) => v / S), ramp: c.y, planks: planks && !!c.y }));
      // (And a walk on one of the boardwalks lies on its deck.)
      const walk = !spec.drive && boards.any ? boards.cut(toM(piece)) : [];
      if (walk.some((c) => c.y)) return back(walk, true);
      const cut = cls !== 'service' && brunnel !== 'bridge' && decks.any ? decks.ramps(toM(piece), !spec.drive) : [];
      return cut.some((c) => c.y) ? back(cut, false) : [{ piece, ramp: null, planks: false }];
    };
    for (const line of f.lines) for (let { piece, ramp, planks } of clipLine(line, E).flatMap(climb)) {
      const bridge = brunnel === 'bridge' || !!ramp || (spec.drive && cls !== 'service' && decks.any && decks.solid(toM(piece)));
      if (bridge) {
        const n = piece.length - 2, m = line.length - 2, on = (q: number) => goesOn.add(nodeKey(piece[q], piece[q + 1])), edge = (q: number) => !ramp || [piece[q], piece[q + 1]].some((c) => c === 0 || c === E);
        if ((piece[0] !== line[0] || piece[1] !== line[1]) && edge(0)) on(0);
        if ((piece[n] !== line[m] || piece[n + 1] !== line[m + 1]) && edge(n)) on(n);
        for (let q = 2; q <= n; q += 2) for (const c of [q, q + 1]) if (piece[c] === piece[c - 2] && (piece[c] === 0 || piece[c] === E)) { on(q - 2); on(q); }
      }
      // A point right on the tile's edge comes out of the clipping twice. A footbridge that is cut there would pass over its
      // own end, and sink toward the ground with every round of `lay` below.
      if (bridge && !spec.drive) {
        while (piece.length > 4 && piece[0] === piece[2] && piece[1] === piece[3]) piece = piece.slice(2);
        while (piece.length > 4 && piece.at(-2) === piece.at(-4) && piece.at(-1) === piece.at(-3)) piece = piece.slice(0, -2);
      }
      if (num(p.oneway) === -1) piece = reversed(piece);
      const pts = toM(piece);
      if (own.length && pts.some((v, q) => !(q % 2) && owned(v, pts[q + 1]))) {
        // (Where one of them begins on the shore, the model's own bridge does.)
        for (const q of [0, pts.length - 2]) if (!owned(pts[q], pts[q + 1])) ashore.push({ key: nodeKey(piece[q], piece[q + 1]), x: pts[q], z: pts[q + 1] });
        continue;
      }
      const middle = planks ? Math.floor(pts.length / 4) * 2 : 0;
      // A roof garden's path, an upstairs passage: not on the ground under the building, so it is not drawn and nobody
      // walks it. It stays on record, because a project's building may have its door by it.
      const upstairs = !spec.drive && aboveGround(p) && indoors(pts);
      const keys: string[] = [];
      for (let q = 0; q < piece.length; q += 2) keys.push(nodeKey(piece[q], piece[q + 1]));
      roads.push({ pts, keys, spec: planks ? { ...spec, width: boards.width(pts[middle], pts[middle + 1]) } : spec, cls, sub, bridge, layer: num(p.layer), oneway, service: str(p.service), deck: bridge ? 100 + num(p.layer) : 0, join: spec.drive, upstairs, open: upstairs ? { cars: false, feet: false } : openTo(p, spec.drive), ramp, planks });
    }
  }
  // In the city every street is as wide as it was measured, and has the lanes that are painted on it.
  if (plan) for (const r of roads) {
    if (!r.spec.drive || r.cls === 'service') continue;
    const cum = cumLen(r.pts), at = alongY(r.pts, cum, cum, cum[cum.length - 1] / 2, { x: 0, z: 0, y: 0, tx: 0, tz: 0 }), own = cityStreet(at.x, at.z, at.tx, at.tz);
    if (own) r.spec = { ...r.spec, width: Math.max(3.5, own.width), lanes: Math.max(1, own.lanes || r.spec.lanes) };
  }
  // Streets that cross or end on each other with no shared point in the map data become junctions too.
  if (lod === 0) {
    meetRoads(roads, size, (x, zz) => nodeKey(x / S, zz / S));
    for (let q = roads.length - 1; q >= 0; q--) if (roads[q].keys.length < 2) roads.splice(q, 1);
    // The halves of a divided road are as wide as the distance between them allows (bridges keep the width their deck is built for).
    const lines = roads.filter((r) => r.spec.drive && r.cls !== 'service' && !r.bridge).map((road) => ({ road, pts: road.pts, width: road.spec.width, lanes: road.spec.lanes, oneway: road.oneway }));
    for (const [l, fit] of fitSideBySide(lines)) l.road.spec = { ...l.road.spec, ...fit };
  }
  // The map draws the middle of a street by eye. The curbs say where it really is: every point goes there.
  if (plan) intoTheMiddle(roads.filter((r) => r.spec.drive && !r.bridge && r.cls !== 'service'), roads, plan, size);
  // Node use: shared vertices are intersections.
  const use = new Map<string, number>();
  const bridgeEnds = new Map<string, number>();
  /** How high the bridges that end at a point stand there: where decks of two levels meet, they meet at one height. */
  const clearAt = new Map<string, number>();
  const clearance = (layer: number) => (layer >= 1 ? 6.5 * Math.min(3, layer) : 0);
  for (const r of roads) {
    r.keys.forEach((kk, q) => use.set(kk, (use.get(kk) ?? 0) + (q === 0 || q === r.keys.length - 1 ? 2 : 1)));
    if (r.bridge && r.layer >= 1) for (const kk of [r.keys[0], r.keys[r.keys.length - 1]]) {
      bridgeEnds.set(kk, (bridgeEnds.get(kk) ?? 0) + 1);
      clearAt.set(kk, Math.max(clearAt.get(kk) ?? 0, clearance(r.layer)));
    }
  }

  const edges: EdgeData[] = [];
  /** Who may use each edge. Applied last: everything drawn here goes by the road as it is. */
  const openOf = new Map<EdgeData, { cars: boolean; feet: boolean }>();
  const roadBuf = new Buf(), walkBuf = new Buf(), whiteBuf = new Buf(), yellowBuf = new Buf(), deckBuf = new Buf();
  /** What one stands on in a street: all that is drawn of it on the ground. */
  const streets = new Streets();
  const pillars: number[] = [];
  const rd = new Raster(lod === 0 ? 512 : 64, size);
  const nodes = new Map<string, { x: number; z: number; edges: EdgeData[]; maxW: number; drive: number; major: number }>();
  const LIFT_ROAD = 0.1, LIFT_WALK = 0.07, CURB = 0.14;
  // The ground under a walking way. A map tile can dig the bed right up to its edge where the next one does not, and a path
  // along the shore or out on a pier would end up in it, so people keep to the land. Cars go by the ground as it is drawn:
  // on their road, and less and less over the next few meters, so do the ways that cross it.
  const EASE = 12;
  const carGround = new Roadway();
  const dug = (x: number, zz: number) => floor(x, zz) - hAt(x, zz) > 0.01;
  if (lod === 0 && waterPaint.length) roads.forEach((r, i) => {
    if (!r.spec.drive || r.bridge) return;
    const line = densify(r.pts, 7);
    for (let q = 0; q < line.length; q += 2) if (dug(line[q], line[q + 1])) { carGround.add(r.pts, r.spec.width + EASE * 2, i); break; }
  });
  const footAt = (x: number, zz: number) => {
    const g = hAt(x, zz);
    return g + (floor(x, zz) - g) * Math.min(1, Math.max(0, 1 - carGround.depth(x, zz) / EASE));
  };
  /** Where a deck passes over a point, and how high: a bridge that ends there (a stair, a ramp) ends at that height. */
  const passing = new Map<string, number>();
  // ---- NYC: and where a great bridge's own roadway has a point, that high is everything that begins or ends there.
  const deckOf = new Map<(typeof roads)[number], NonNullable<ReturnType<typeof decks.of>>>();
  if (decks.any || boards.any) for (const r of roads) {
    const d = r.ramp ?? (r.bridge ? decks.of(r.pts, r.layer, !r.spec.drive) : null);
    if (!d) continue;
    deckOf.set(r, d);
    if (r.spec.drive || r.ramp) r.keys.forEach((kk, q) => { const o = d(r.pts[q * 2], r.pts[q * 2 + 1]); if (!(passing.has(kk) && (r.ramp || o.loose)) && (o.loose < 1 || ((!q || q === r.keys.length - 1) && !goesOn.has(kk)))) passing.set(kk, Math.max(o.y - o.loose, hAt(r.pts[q * 2], r.pts[q * 2 + 1])) + LIFT_ROAD); });
  }
  // ---- NYC: a pier, a catwalk beside a ferry's berth, a gangway down to a landing: the map calls the last two bridges, but they end over the
  // water. They stand on timber a little over it, and come down to that from the shore (or keep to the boardwalk they begin at).
  const timber = new Set<(typeof roads)[number]>(), JETTY = 2.1;
  if (ways && lod === 0) {
    const wetPart = (p: number[]) => { let over = 0, all = 0; for (let q = 2; q < p.length; q += 2) { const l = Math.hypot(p[q] - p[q - 2], p[q + 1] - p[q - 1]), n = Math.max(1, Math.ceil(l / 4)); all += l; for (let i = 0; i < n; i++) if (sea.get(p[q - 2] + ((p[q] - p[q - 2]) * (i + 0.5)) / n, p[q - 1] + ((p[q + 1] - p[q - 1]) * (i + 0.5)) / n) > 0) over += l / n; } return all ? over / all : 0; };
    // (A path out over the water where the map has neither bridge nor pier, all of it farther than 3 m from land: a boardwalk on piles.)
    const deep = (x: number, z: number) => [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]].every(([a, b]) => sea.get(x + a, z + b) > 0), open = new Set(roads.filter((r) => { if (r.spec.drive || r.bridge || r.cls !== 'path' || wetPart(r.pts) < 0.6) return false; const line = densify(r.pts, 4); let n = 0; for (let q = 0; q < line.length; q += 2) if (deep(line[q], line[q + 1])) n++; return n * 2 > line.length * 0.5 && n > 4; }));
    const low = roads.filter((r) => !r.spec.drive && !deckOf.has(r) && (r.bridge ? r.layer <= 1 : r.cls === 'pier' || open.has(r)) && wetPart(r.pts) > 0.3), group = new Map<string, string>(), root = (k: string): string => { const g = group.get(k) ?? k; return g === k ? k : root(g); };
    for (const r of low) for (const k of r.keys) group.set(root(k), root(r.keys[0]));
    const landings = new Set<string>(), paths = new Set<string>();
    for (const r of roads) if (!r.bridge && r.cls !== 'pier' && !open.has(r)) for (const k of r.keys) paths.add(k);
    for (const r of low) for (const q of [0, r.keys.length - 1]) if (r.cls === 'pier' || open.has(r) || ((use.get(r.keys[q]) ?? 0) <= 2 && !goesOn.has(r.keys[q]) && sea.get(r.pts[q * 2], r.pts[q * 2 + 1]) > 0)) landings.add(root(r.keys[0]));
    for (const r of low) {
      if (!landings.has(root(r.keys[0]))) continue;
      const cum = cumLen(r.pts), n = r.keys.length - 1, tide = JETTY - e0, shore = [0, n].map((q) => { const x = r.pts[q * 2], z = r.pts[q * 2 + 1], up = passing.get(r.keys[q]); return up !== undefined ? up - LIFT_ROAD : paths.has(r.keys[q]) ? footAt(x, z) : sea.get(x, z) > 0 ? tide : Math.max(tide, footAt(x, z)); }), stay = [0, n].some((q) => passing.has(r.keys[q])) ? Math.max(...shore) : tide;
      const dry = shore.map((y) => Math.abs(y - stay)), run = dry.map((d) => Math.max(0.01, Math.min(cum[n] / 2, d / 0.12)));
      const deck = (x: number, z: number) => { const s = along(r.pts, cum, x, z); return { y: stay + (shore[0] - stay) * Math.max(0, 1 - s / run[0]) + (shore[1] - stay) * Math.max(0, 1 - (cum[n] - s) / run[1]), loose: 0 }; };
      r.bridge = true; r.spec = { ...r.spec, width: r.cls === 'pier' ? (cum[n] > 150 ? 6 : 2.6) : 2.2 }; deckOf.set(r, deck); timber.add(r);
    }
  }
  const fixed = new Set(passing.keys()), stairs = new Set<string>();
  for (const r of roads) if (r.ramp && !r.spec.drive) for (const kk of r.keys) stairs.add(kk);
  // Any other street that begins at a point up there comes down from it on a ramp of its own, 8% steep, between two walls.
  const walled = new Set<(typeof roads)[number]>();
  if (decks.any || boards.any) for (let i = roads.length - 1; i >= 0; i--) for (const atA of [true, false]) {
    const r = roads[i], n = r.keys.length, kk = r.keys[atA ? 0 : n - 1], up = passing.get(kk);
    if (up === undefined || r.bridge || (!r.spec.drive && !stairs.has(kk))) continue;
    const pts = atA ? r.pts : reversed(r.pts), keys = atA ? r.keys : [...r.keys].reverse(), x0 = pts[0], z0 = pts[1], over = up - LIFT_ROAD - hAt(x0, z0), cum = cumLen(pts);
    if (over < 0.4) continue;
    // Down to the ground before the first crossing, if that is not right there.
    const cross = keys.findIndex((k, q) => q > 0 && (use.get(k) ?? 0) > 1 && cum[q] > (r.spec.drive ? 12 : over / 0.4)), L = Math.min(r.spec.drive ? Math.max(15, over / 0.08) : r.sub === 'steps' ? over / 0.5 : over / 0.1, cross > 0 ? cum[cross] : cum[n - 1]);
    let v = 1; while (v < n - 1 && cum[v] < L) v++;
    const f = (L - cum[v - 1]) / (cum[v] - cum[v - 1] || 1), whole = f > 0.98 && v === n - 1, x = pts[v * 2 - 2] + (pts[v * 2] - pts[v * 2 - 2]) * Math.min(1, f), z = pts[v * 2 - 1] + (pts[v * 2 + 1] - pts[v * 2 - 1]) * Math.min(1, f), at = f > 0.98 ? keys[v] : nodeKey(x / S, z / S);
    const back = <T,>(a: T[], two: boolean) => (atA ? a : two ? (reversed(a as number[]) as T[]) : [...a].reverse());
    const ramp = (px: number, pz: number) => ({ y: hAt(px, pz) + over * Math.max(0, 1 - Math.hypot(px - x0, pz - z0) / Math.max(1, Math.hypot(x - x0, z - z0))), loose: 0 });
    const down = { ...r, pts: back([...pts.slice(0, v * 2), x, z], true), keys: back([...keys.slice(0, v), at], false), bridge: true, layer: 0, ramp };
    if (whole) roads[i] = down;
    else {
      roads.push(down); use.set(at, (use.get(at) ?? 0) + 4);
      roads[i] = f > 0.98 ? { ...r, pts: back(pts.slice(v * 2), true), keys: back(keys.slice(v), false) } : { ...r, pts: back([x, z, ...pts.slice(v * 2)], true), keys: back([at, ...keys.slice(v)], false) };
    }
    deckOf.set(down, ramp); walled.add(down);
  }
  /** A road's line, filled in for draping, and how high it runs. */
  const lay = (r: (typeof roads)[number]) => {
    // Densify for draping, remembering where the original vertices landed.
    const dense: number[] = [r.pts[0], r.pts[1]];
    const at: number[] = [0];
    for (let q = 2; q < r.pts.length; q += 2) {
      const ax = r.pts[q - 2], az = r.pts[q - 1], bx = r.pts[q], bz = r.pts[q + 1];
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 7));
      for (let m = 1; m <= n; m++) dense.push(ax + ((bx - ax) * m) / n, az + ((bz - az) * m) / n);
      at.push(dense.length / 2 - 1);
    }
    const np = dense.length / 2;
    const ys: number[] = new Array(np);
    const real = deckOf.get(r);
    const landAt = plan ? (x: number, zz: number) => (plan.at(x, zz) ? floor(x, zz) : (r.spec.drive ? hAt : footAt)(x, zz)) : r.spec.drive ? hAt : footAt;
    if (r.bridge) {
      const cum = cumLen(dense), len = cum[np - 1];
      const clr = clearance(r.layer);
      const endY = (q: number, kk: string) => {
        const x = dense[q * 2], zz = dense[q * 2 + 1], deck = passing.get(kk);
        if (deck !== undefined) return { y: deck, free: false };
        // A footbridge or a stair can also simply end on the edge: then it comes down as it does anywhere else. (A tile that
        // shows nothing past its edge cannot tell.)
        const edge = (x < 0.01 || zz < 0.01 || x > size - 0.01 || zz > size - 0.01) && (r.spec.drive || !layers.buffer || goesOn.has(kk));
        const elevated = (bridgeEnds.get(kk) ?? 0) >= 2 || edge;
        return { y: elevated ? Math.max(hAt(x, zz), raw(x, zz)) + Math.max(clr, clearAt.get(kk) ?? 0, edge ? 6 : 0) + LIFT_ROAD : landAt(x, zz) + LIFT_ROAD, free: !elevated };
      };
      const A = endY(0, r.keys[0]), Bn = endY(np - 1, r.keys[r.keys.length - 1]);
      // From the ground it climbs 12%, or as steeply as it must to reach a deck at its other end (a footbridge's stairs).
      const climbA = Math.max(0.12, Bn.free ? 0 : (Bn.y - A.y) / Math.max(1, len)), climbB = Math.max(0.12, A.free ? 0 : (A.y - Bn.y) / Math.max(1, len));
      for (let q = 0; q < np; q++) {
        const x = dense[q * 2], zz = dense[q * 2 + 1], t = len > 0 ? cum[q] / len : 0;
        const over = wetAt(x, zz) ? 7 : clr;
        let y = Math.max(A.y + (Bn.y - A.y) * t, Math.max(raw(x, zz), hAt(x, zz)) + over);
        if (A.free) y = Math.min(y, A.y + cum[q] * climbA);
        if (Bn.free) y = Math.min(y, Bn.y + (len - cum[q]) * climbB);
        // ---- NYC: a great bridge's roadway at its real height.
        const on = real?.(x, zz);
        if (on) y = Math.max(on.y - on.loose, Math.min(on.y + on.loose, y)) + LIFT_ROAD;
        ys[q] = Math.max(y, hAt(x, zz) + LIFT_ROAD);
      }
      for (let pass = 0; pass < 3; pass++) for (let q = 1; q < np - 1; q++) ys[q] = (ys[q - 1] + ys[q] * 2 + ys[q + 1]) / 4;
      // (Two roadways of different height that meet at a point come together over the last meters before it.)
      const meet = r.keys.flatMap((kk, v) => (fixed.has(kk) ? [{ c: cum[at[v]], off: passing.get(kk)! - ys[at[v]] }] : []));
      meet.forEach(({ c, off }, i) => {
        if (Math.abs(off) < 0.02) return;
        const reach = Math.max(20, Math.abs(off) / 0.08), before = Math.min(reach, c - (meet[i - 1]?.c ?? 0)) || 1, after = Math.min(reach, (meet[i + 1]?.c ?? len) - c) || 1;
        for (let q = 0; q < np; q++) ys[q] += off * Math.max(0, 1 - Math.abs(cum[q] - c) / (cum[q] < c ? before : after));
      });
    } else {
      for (let q = 0; q < np; q++) ys[q] = landAt(dense[q * 2], dense[q * 2 + 1]) + LIFT_ROAD;
    }
    return { dense, at, ys };
  };
  const bridges = roads.filter((r) => r.bridge), laid = new Map<(typeof roads)[number], ReturnType<typeof lay>>();
  // A few rounds: a stair can end on a deck that itself ends on another.
  for (let round = 0; round < 4; round++) for (const r of bridges) {
    if (round && !passing.has(r.keys[0]) && !passing.has(r.keys[r.keys.length - 1])) continue;
    const l = lay(r);
    laid.set(r, l);
    if (r.layer >= 1 && !deckOf.has(r)) for (let v = 1; v < r.keys.length - 1; v++) { if (!fixed.has(r.keys[v])) passing.set(r.keys[v], l.ys[l.at[v]]); }
    else if (deckOf.has(r)) for (let v = 1; v < r.keys.length - 1; v++) if (!passing.has(r.keys[v])) { passing.set(r.keys[v], l.ys[l.at[v]]); fixed.add(r.keys[v]); }
  }
  /** How wide a stretch of road really is, and which street of the city it is. */
  const measured = (pts: number[], usual: number) => {
    const cum = cumLen(pts), len = cum[cum.length - 1], tmp = { x: 0, z: 0, y: 0, tx: 0, tz: 0 }, wide: number[] = [];
    let street: CityStreet | null = null;
    for (const f of [0.5, 0.35, 0.65, 0.22, 0.78]) {
      alongY(pts, cum, cum, len * f, tmp);
      street ??= cityStreet(tmp.x, tmp.z, tmp.tx, tmp.tz);
      const a = plan!.across(tmp.x, tmp.z, tmp.tx, tmp.tz);
      if (a) wide.push(a.width);
    }
    wide.sort((a, b) => a - b);
    const w = wide.length ? wide[wide.length >> 1] : 0;
    // (Two halves of a road with only paint between them are measured as one: each keeps its share.)
    return { width: w > 3 ? Math.min(w, Math.max(usual, w * 0.6)) : usual, street };
  };
  const below = new Roadway();
  if (decks.any) roads.forEach((r, i) => { if (r.spec.drive && !r.bridge) below.add(r.pts, r.spec.width + 8, i); });
  if (plan) layGround(plan, {
    size, cell, lifts: { road: LIFT_ROAD, curb: CURB }, floor, ground: hAt, road: roadBuf, walk: walkBuf, paint: whiteBuf,
    wet: (x, zz) => sea.get(x, zz) > 0, aloft: decks.any ? (x, zz) => (decks.over(x, zz) ?? -Infinity) - hAt(x, zz) > 4 && below.depth(x, zz) <= 0 : undefined, built: (x, zz) => occ.get(x, zz) > 0, stand: (piece, high) => streets.stand(piece, high),
    green: (x, zz) => greens.some((g) => inRing(g[0], x, zz) && !g.slice(1).some((h) => inRing(h, x, zz))),
  });
  /** The stretches of a line where the city has laid no road. */
  const unpaved = (dense: number[]) => {
    if (!plan) return [dense];
    const out: number[][] = [];
    let run: number[] = [];
    for (let q = 0; q < dense.length; q += 2) {
      if (plan.at(dense[q], dense[q + 1]) !== ROAD) { if (!run.length && q) run.push(dense[q - 2], dense[q - 1]); run.push(dense[q], dense[q + 1]); }
      else if (run.length) { run.push(dense[q], dense[q + 1]); out.push(run); run = []; }
    }
    if (run.length) out.push(run);
    return out.filter((r) => cumLen(r).at(-1)! > 9);
  };
  if (boards.any && lod === 0) boards.draw({ size, hAt, walk: walkBuf, buf: spotBuf }, roads.flatMap((r) => (r.planks ? [r.pts[0], r.pts[1], r.pts[r.pts.length - 2], r.pts[r.pts.length - 1]] : [])));
  for (const r of roads) {
    const { dense, at, ys } = laid.get(r) ?? lay(r), real = deckOf.get(r);
    // Surfaces.
    const yRoad = r.bridge ? (_x: number, _z: number, q: number) => ys[q] : (x: number, zz: number) => hAt(x, zz) + LIFT_ROAD;
    const yWalk = r.bridge ? (_x: number, _z: number, q: number) => ys[q] - 0.02 : (x: number, zz: number) => (r.spec.drive ? hAt : footAt)(x, zz) + LIFT_WALK;
    if (lod === 0 && !r.upstairs) {
      // Street surfaces carry their own pattern coordinates: asphalt uv = (meters across, road width);
      // paving uv = (meters in from the curb, or 500+ where there's no curb; meters along).
      if (r.spec.drive) {
        for (const line of r.bridge ? [dense] : unpaved(dense)) {
          const road = roadBuf.idx.length, walk = walkBuf.idx.length;
          ribbon(roadBuf, line, r.spec.width, yRoad, 0, (o) => o, r.spec.width);
          if (!r.bridge) streets.add(roadBuf, road, LIFT_ROAD);
          if (r.spec.walk && r.cls !== 'service' && !r.bridge && !plan) {
            const sw = r.cls === 'minor' ? 2.6 : 3.4;
            ribbon(walkBuf, line, r.spec.width + sw * 2, yWalk, 0, (o) => 500 + o);
            streets.add(walkBuf, walk, LIFT_WALK);
          }
        }
      } else if (timber.has(r)) jetty({ size, hAt, walk: walkBuf, buf: spotBuf }, dense, ys, r.spec.width);
      else if (!r.planks) ribbon(walkBuf, dense, r.spec.width, yWalk, 0, (o) => 500 + o);
      if (r.bridge && !r.planks && !timber.has(r)) bridgeSides(deckBuf, dense, ys, r.spec.width + (r.spec.drive ? 1 : 0.4), pillars, hAt, real ? (x, zz) => !real(x, zz).loose : undefined, walled.has(r));
    }
    if (!r.upstairs) for (let q = 2; q < dense.length; q += 2) rd.seg(dense[q - 2], dense[q - 1], dense[q], dense[q + 1], r.spec.width / 2 + (r.spec.drive ? 2.5 : 0.8));
    // Split into graph edges at intersections.
    let startV = 0;
    for (let v = 1; lod === 0 && v < r.keys.length; v++) {
      if (v < r.keys.length - 1 && (use.get(r.keys[v]) ?? 0) < 2) continue;
      const d0 = at[startV], d1 = at[v];
      const pts = dense.slice(d0 * 2, d1 * 2 + 2), eys = ys.slice(d0, d1 + 1);
      let len = 0;
      for (let q = 2; q < pts.length; q += 2) len += Math.hypot(pts[q] - pts[q - 2], pts[q + 1] - pts[q - 1]);
      if (len > 0.5) {
        let lanes = r.spec.lanes, width = r.spec.width, oneway = r.oneway;
        const paved = r.spec.drive && !r.bridge && r.cls !== 'service' && plan ? measured(pts, r.spec.width) : null;
        if (paved) {
          width = paved.width;
          if (paved.street) {
            lanes = Math.max(1, Math.min(paved.street.lanes || lanes, Math.floor(width / 2.6)));
            // (The map says which way a street runs; the city whether it is one way at all.)
            if (paved.street.way === 0) oneway = r.oneway && width < 5;
          }
        }
        const lanesF = r.spec.drive ? (oneway ? lanes : Math.max(1, Math.floor(lanes / 2))) : 1;
        const lanesB = r.spec.drive ? (oneway ? 0 : Math.max(1, lanes - lanesF)) : 1;
        const e: EdgeData = { a: r.keys[startV], b: r.keys[v], pts, ys: eys, width, lanesF, lanesB, cls: r.cls === 'path' ? r.sub || 'path' : r.cls, name: null, bridge: r.bridge, drive: r.spec.drive, walk: r.spec.walk };
        edges.push(e);
        openOf.set(e, r.open);
        for (const [kk, idx] of [[e.a, 0], [e.b, pts.length - 2]] as const) {
          let nd = nodes.get(kk);
          if (!nd) nodes.set(kk, (nd = { x: pts[idx], z: pts[idx + 1], edges: [], maxW: 0, drive: 0, major: 0 }));
          nd.edges.push(e);
          if (e.drive) { nd.drive++; nd.maxW = Math.max(nd.maxW, e.width); if (MAJOR.has(r.cls)) nd.major++; }
        }
      }
      startV = v;
    }
  }

  // Street names (signs, signals and the HUD read them).
  if (lod === 0) {
    const nameAt = streetNames(layers.lines.transportation_name ?? [], S);
    const tmpN = { x: 0, z: 0, y: 0, tx: 0, tz: 0 };
    for (const e of edges) {
      if (!e.drive || e.cls === 'service') continue;
      const cum = cumLen(e.pts), len = cum[cum.length - 1];
      for (const f of [0.5, 0.25, 0.75]) {
        alongY(e.pts, e.ys, cum, len * f, tmpN);
        if ((e.name = nameAt(tmpN.x, tmpN.z, tmpN.tx, tmpN.tz, e.cls))) break;
      }
    }
  }

  // The asphalt on the ground: nothing put up beside one road may stand in another.
  const roadway = new Roadway();
  if (lod === 0) edges.forEach((e, i) => { if (e.drive && !e.bridge) roadway.add(e.pts, e.width, i); });
  const onRoad = (x: number, zz: number) => (plan && plan.at(x, zz) ? plan.at(x, zz) === ROAD : roadway.depth(x, zz) > 0.2);
  // A bridge's pillar in the street below moves to the nearest spot beside it that is still under the deck.
  for (let i = pillars.length - 4; i >= 0; i -= 4) {
    const [x, y0, zz, h] = pillars.slice(i, i + 4);
    if (!roadway.depth(x, zz)) continue;
    let spot: [number, number] | null = null;
    for (let r = 1; r <= 4 && !spot; r++) for (let a = 0; a < 12 && !spot; a++) {
      const px = x + Math.cos(a * 0.5236) * r, pz = zz + Math.sin(a * 0.5236) * r;
      if (!roadway.depth(px, pz) && !occ.get(px, pz)) spot = [px, pz];
    }
    if (!spot) { pillars.splice(i, 4); continue; }
    const g = hAt(spot[0], spot[1]) - 1;
    pillars.splice(i, 4, spot[0], g, spot[1], y0 + h - g);
  }

  // Intersections, signals, markings, lamps.
  const signals: SignalData[] = [];
  const poles: number[] = [];
  const lamps: number[] = [];
  const trees: number[] = [];
  const pits: number[] = [];
  const props: number[] = [];
  const leaving = (e: EdgeData, atA: boolean) => {
    const p = e.pts, m = p.length;
    if (atA) { const l = Math.hypot(p[2] - p[0], p[3] - p[1]) || 1; return { x: (p[2] - p[0]) / l, z: (p[3] - p[1]) / l }; }
    const l = Math.hypot(p[m - 4] - p[m - 2], p[m - 3] - p[m - 1]) || 1;
    return { x: (p[m - 4] - p[m - 2]) / l, z: (p[m - 3] - p[m - 1]) / l };
  };
  if (lod === 0) {
    const sigNodes: { key: string; nd: { x: number; z: number; edges: EdgeData[]; maxW: number; drive: number; major: number }; phase: number; ref: number }[] = [];
    const lights = ways?.things.filter((t) => t.kind === 'signal') ?? [];
    for (const [key, nd] of nodes) {
      if (nd.drive >= 2) {
        const bridgeNode = nd.edges.some((e) => e.bridge);
        const y = bridgeNode ? undefined : (x: number, zz: number) => hAt(x, zz) + LIFT_ROAD;
        if (y && plan?.at(nd.x, nd.z) !== ROAD) { const began = roadBuf.idx.length; disc(roadBuf, nd.x, nd.z, nd.maxW / 2, y, 14, [-1, 0]); streets.add(roadBuf, began, LIFT_ROAD); }
      }
      const minor = nd.edges.filter((e) => e.drive && !MAJOR.has(e.cls)).length;
      const plain = nd.drive >= 3 && !nd.edges.some((e) => e.bridge || e.cls === 'motorway' || e.cls === 'service');
      // Busy town crossings of two named streets get lights too (not quiet suburban corners: there must be buildings close by).
      const crossing = () => {
        if (nd.drive < 4 || nd.maxW < 8 || new Set(nd.edges.filter((e) => e.drive && e.name).map((e) => e.name)).size < 2) return false;
        // Buildings in at least two directions, looking a few distances out (building lines sit anywhere from 5 to 15 m back).
        let built = 0;
        for (let q = 0; q < 8; q++) {
          const cx = Math.cos(q * 0.785), cz = Math.sin(q * 0.785);
          if ([5, 9, 14].some((d) => occ.get(nd.x + cx * (nd.maxW / 2 + d), nd.z + cz * (nd.maxW / 2 + d)))) built++;
        }
        return built >= 2;
      };
      const isSignal = plain && (plan && lights.length ? lights.some((l) => Math.hypot(l.x - nd.x, l.z - nd.z) < nd.maxW / 2 + 11) : nd.major >= 2 || (nd.major >= 1 && minor >= 2 && nd.maxW >= 10) || crossing());
      if (isSignal) {
        const d = leaving(nd.edges[0], nd.edges[0].a === key);
        sigNodes.push({ key, nd, phase: hash01(hashStr(key)) * 30, ref: Math.atan2(d.z, d.x) });
      }
    }
    // Clustered signals (dual carriageways) share a phase.
    for (const a of sigNodes) for (const b of sigNodes) if (b !== a && b.key < a.key && Math.hypot(a.nd.x - b.nd.x, a.nd.z - b.nd.z) < 32) { a.phase = b.phase; a.ref = b.ref; }
    for (const sg of sigNodes) {
      const idx = signals.length;
      signals.push({ key: sg.key, x: sg.nd.x, y: hAt(sg.nd.x, sg.nd.z), z: sg.nd.z, phase: sg.phase, ref: sg.ref });
      for (const e of sg.nd.edges) {
        if (!e.drive) continue;
        const d = leaving(e, e.a === sg.key);
        const rx = d.z, rz = -d.x;
        const da = Math.atan2(d.z, d.x) - sg.ref;
        const a = ((da % Math.PI) + Math.PI) % Math.PI;
        const group = a < Math.PI / 4 || a > (3 * Math.PI) / 4 ? 0 : 1;
        const back = sg.nd.maxW / 2 + 1.2, out = e.width / 2 + 0.9;
        let x = sg.nd.x + d.x * back + rx * out, zz = sg.nd.z + d.z * back + rz * out;
        if (onRoad(x, zz)) {
          // A little farther back from the corner, or on the other side of the street.
          const spot = [[back + 3, out], [back + 6, out], [back, -out], [back + 3, -out]].map(([b, o]) => [sg.nd.x + d.x * b + rx * o, sg.nd.z + d.z * b + rz * o]).find(([px, pz]) => !onRoad(px, pz) && !occ.get(px, pz));
          // One pole for the lot, where several halves of a road would put theirs in one place.
          if (!spot || poles.some((v, i) => i % 6 === 0 && poles[i + 5] === group && Math.hypot(v - spot[0], poles[i + 2] - spot[1]) < 3)) continue;
          [x, zz] = spot;
        }
        if (occ.get(x, zz) || x < 0 || zz < 0 || x > size || zz > size) continue;
        poles.push(x, hAt(x, zz), zz, Math.atan2(d.x, d.z), idx, group);
      }
    }
    const isSig = new Set(sigNodes.map((q) => q.key));
    // Lamp posts: where they are on record, and in between as they usually stand.
    const known = plan ? lampPosts(plan, size, (x, zz) => !occ.get(x, zz) && !wetAt(x, zz)) : [], posts = new Set<number>(), POST = 20;
    for (const p of known) {
      if (p.park) { props.push(p.x, hAt(p.x, p.z), p.z, 0, 25); continue; }
      lamps.push(p.x, hAt(p.x, p.z), p.z, p.turn);
      posts.add(Math.floor(p.x / POST) * 65536 + Math.floor(p.z / POST));
    }
    const lampNear = (x: number, zz: number) => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (posts.has((Math.floor(x / POST) + i) * 65536 + Math.floor(zz / POST) + j)) return true; return false; };
    const tmp = { x: 0, z: 0, y: 0, tx: 0, tz: 0 };
    const clear = (key: string) => { const nd = nodes.get(key)!; return nd.drive >= 3 || isSig.has(key) ? nd.maxW / 2 + 4.5 : 0; };
    for (const e of edges) {
      if (!e.drive) continue;
      const cum = cumLen(e.pts), len = cum[cum.length - 1];
      const yOf = (q: typeof tmp) => (e.bridge ? q.y + 0.04 : hAt(q.x, q.z) + LIFT_ROAD + 0.04);
      if (e.width >= 7 && e.cls !== 'service') {
        const s0 = clear(e.a), s1 = len - clear(e.b);
        if (s1 - s0 > 6) {
          const pt = (sv: number, off: number) => { alongY(e.pts, e.ys, cum, sv, tmp); return { x: tmp.x - tmp.tz * off, z: tmp.z + tmp.tx * off, y: yOf(tmp) }; };
          const solid = (off: number, w: number, dst: Buf) => {
            let p = pt(s0, off);
            for (let sv = s0 + 3; sv <= s1 + 0.01; sv += 3) { const q = pt(Math.min(sv, s1), off); strip(dst, p.x, p.z, p.y, q.x, q.z, q.y, w); p = q; }
          };
          const dashed = (off: number, dst: Buf) => {
            for (let sv = s0; sv + 3 <= s1; sv += 9) { const p = pt(sv, off), q = pt(sv + 3, off); strip(dst, p.x, p.z, p.y, q.x, q.z, q.y, 0.14); }
          };
          const twoWay = e.lanesB > 0;
          if (twoWay) { solid(-0.17, 0.11, yellowBuf); solid(0.17, 0.11, yellowBuf); }
          const laneW = Math.min(3.3, e.width / Math.max(1, e.lanesF + e.lanesB));
          const side = (lanes: number, sign: number, c0: number) => { for (let q = 1; q < lanes; q++) dashed(sign * (c0 + laneW * q), whiteBuf); };
          if (twoWay) { side(e.lanesF, 1, 0); side(e.lanesB, -1, 0); }
          else side(e.lanesF, 1, -(e.lanesF * laneW) / 2);
          if (e.width >= 11) { solid(e.width / 2 - 0.5, 0.12, whiteBuf); solid(-(e.width / 2 - 0.5), 0.12, whiteBuf); }
        }
      }
      // Street lights.
      if (!(e.cls === 'service' && len < 40)) {
        const spacing = e.cls === 'motorway' ? 45 : 32;
        let q = 0;
        for (let sv = 10; sv < len - 8; sv += spacing, q++) {
          alongY(e.pts, e.ys, cum, sv, tmp);
          let sideL = q % 2 === 0 || e.width >= 12 ? [1, -1][q % 2] : 1;
          const off = e.width / 2 + 0.9;
          let x = tmp.x - tmp.tz * off * sideL, zz = tmp.z + tmp.tx * off * sideL;
          if (!e.bridge && onRoad(x, zz)) {
            sideL = -sideL;
            x = tmp.x - tmp.tz * off * sideL; zz = tmp.z + tmp.tx * off * sideL;
            if (onRoad(x, zz)) continue;
          }
          if (x < 0 || zz < 0 || x > size || zz > size || occ.get(x, zz) || wetAt(x, zz) || lampNear(x, zz)) continue;
          lamps.push(x, e.bridge ? tmp.y - LIFT_ROAD : hAt(x, zz), zz, Math.atan2(tmp.tz * sideL, -tmp.tx * sideL));
        }
      }
      // Street trees on city streets.
      if (!plan && ['minor', 'tertiary', 'secondary', 'primary'].includes(e.cls) && !e.bridge) {
        const spacing = 11;
        // Keep the corners clear (the signal and sign poles, the crossings): trees start past them.
        const clearA = Math.max(6, (nodes.get(e.a)?.maxW ?? 0) / 2 + 5), clearB = Math.max(6, (nodes.get(e.b)?.maxW ?? 0) / 2 + 5);
        let q = 0;
        for (let sv = clearA; sv < len - clearB; sv += spacing, q++) {
          if (hash01(hashStr(e.a) + q * 7) < 0.35) continue;
          alongY(e.pts, e.ys, cum, sv, tmp);
          const sd = q % 2 ? 1 : -1, off = e.width / 2 + 1.5;
          const x = tmp.x - tmp.tz * off * sd, zz = tmp.z + tmp.tx * off * sd;
          if (x < 0 || zz < 0 || x > size || zz > size || occ.get(x, zz) || wetAt(x, zz) || onRoad(x, zz)) continue;
          const grown = 0.75 + hash01(q + sv) * 0.4;
          trees.push(x, hAt(x, zz), zz, hash01(q * 13 + sv) * 6.28, grown, grown, 0);
          // A tree pit in the paving, square to the street.
          pits.push(x, zz, Math.atan2(-tmp.tz, tmp.tx));
        }
      }
    }
    const mapped = plan ? furnish({
      plan, size, edges, stand: (x, zz) => floor(x, zz) + (plan.at(x, zz) ? LIFT_ROAD + CURB : 0), asphalt: (x, zz) => floor(x, zz) + LIFT_ROAD,
      built: (x, zz) => occ.get(x, zz) > 0 || inLandmark(x, zz), wet: (x, zz) => sea.get(x, zz) > 0, props, trees, paint: whiteBuf, roof: tops(roofBuf, size),
    }) : [];
    // Zebra crossings at busy intersections.
    const edgeNo = new Map(edges.map((e, i) => [e, i]));
    for (const [key, nd] of nodes) {
      if (!(isSig.has(key) || nd.drive >= 4)) continue;
      for (const e of nd.edges) {
        if (!e.drive || e.cls === 'motorway' || e.cls === 'service' || e.bridge) continue;
        const d = leaving(e, e.a === key);
        const dist = nd.maxW / 2 + 1.8;
        const cx = nd.x + d.x * dist, cz = nd.z + d.z * dist, mine = edgeNo.get(e)!;
        // Not in the middle of the next junction (the short piece between the halves of a divided road), nor across a road alongside.
        const far = nodes.get(e.a === key ? e.b : e.a)!, len = cumLen(e.pts).at(-1)!;
        if (len < dist + 1.6 + (far.drive >= 3 ? far.maxW / 2 : 0) || roadway.depth(cx, cz, mine) > 0.3) continue;
        // The map knows this one, or that there is none.
        if (mapped.some((m) => Math.hypot(m.x - cx, m.z - cz) < 9)) continue;
        const rx = -d.z, rz = d.x;
        for (let o = -e.width / 2 + 0.6; o < e.width / 2 - 0.4; o += 1.2) {
          const px = cx + rx * o, pz = cz + rz * o;
          if (roadway.depth(px, pz, mine) > 0.3) continue;
          const ax = px - d.x * 1.6, az = pz - d.z * 1.6, bx = px + d.x * 1.6, bz = pz + d.z * 1.6;
          strip(whiteBuf, ax, az, hAt(ax, az) + LIFT_ROAD + 0.04, bx, bz, hAt(bx, bz) + LIFT_ROAD + 0.04, 0.6);
        }
      }
    }
  }

  // Raised sidewalks with a curb along city streets, cut back at intersections (the flat paving shows
  // there, like a dropped curb at the crossing), and the street furniture standing on them.
  // Where the map has real litter bins and mailboxes, use those instead of made-up ones.
  let poiBins = false, poiBoxes = false;
  if (lod === 0) {
    let nb = 0, nm = 0;
    for (const p of layers.points.poi ?? []) { const c = str(p.props.class); if (c === 'waste_basket') nb++; else if (c === 'post' && str(p.props.subclass) === 'post_box') nm++; }
    poiBins = nb >= 6; poiBoxes = nm >= 3;
  }
  if (lod === 0) {
    const tmp = { x: 0, z: 0, y: 0, tx: 0, tz: 0 };
    const trimAt = (key: string) => { const nd = nodes.get(key); return nd && nd.drive >= 3 ? nd.maxW / 2 + 1.2 : 0; };
    for (const e of edges) {
      if (!e.drive || !e.walk || e.bridge || e.cls === 'service' || e.cls === 'motorway' || e.cls === 'trunk') continue;
      const mid = e.pts.length >> 2 << 1, own = !!plan?.at(e.pts[mid], e.pts[mid + 1]);
      const sw = e.cls === 'minor' ? 2.6 : 3.4, inner = e.width / 2;
      const cum = cumLen(e.pts), len = cum[cum.length - 1];
      const s0 = trimAt(e.a), s1 = len - trimAt(e.b);
      if (s1 - s0 < 1.5) continue;
      const began = walkBuf.idx.length;
      if (!own) raisedWalk(walkBuf, e.pts, cum, s0, s1, inner, inner + sw, hAt, LIFT_ROAD, CURB, (x, zz) => occ.get(x, zz) === 1, (x, zz) => roadway.depth(x, zz) > 0.15);
      streets.add(walkBuf, began, LIFT_ROAD + CURB);
      const seed = hashStr(e.a + e.b);
      const put = (sv: number, side: number, off: number, kind: number) => {
        if (plan || (kind === 1 && poiBins) || (kind === 4 && poiBoxes)) return; // the real ones are on record
        alongY(e.pts, e.ys, cum, sv, tmp);
        const x = tmp.x - tmp.tz * off * side, zz = tmp.z + tmp.tx * off * side;
        if (x < 0 || zz < 0 || x > size || zz > size || occ.get(x, zz) || wetAt(x, zz) || onRoad(x, zz)) return;
        // Faces the road.
        props.push(x, hAt(x, zz) + LIFT_ROAD + CURB, zz, Math.atan2(side * tmp.tz, -side * tmp.tx), kind);
      };
      let k = 0;
      for (let sv = s0 + 6; sv < s1 - 3; sv += 30, k++) {
        const side = k % 2 ? 1 : -1, h = hash01(seed + k * 13 + 7);
        if (h < 0.28) put(sv, side, inner + 1.15, 0);
        else if (h < 0.56) put(sv, side, inner + 0.5, 1);
        else if (h < 0.63) put(sv, side, inner + 0.55, 4);
      }
      if (hash01(seed + 3) < 0.6) put(s0 + 1.6, 1, inner + 0.45, 2);
      if (hash01(seed + 5) < 0.45) put(s1 - 1.6, -1, inner + 0.45, 2);
      // Manholes in the lanes.
      k = 0;
      for (let sv = s0 + 8; sv < s1 - 4; sv += 41, k++) {
        alongY(e.pts, e.ys, cum, sv, tmp);
        const off = (hash01(seed + k * 31) - 0.5) * e.width * 0.55;
        const x = tmp.x - tmp.tz * off, zz = tmp.z + tmp.tx * off;
        if (x < 0 || zz < 0 || x > size || zz > size) continue;
        props.push(x, hAt(x, zz) + LIFT_ROAD + 0.004, zz, hash01(seed + k) * 6.28, 3);
      }
    }
    // Tree pits under the street trees (on the raised sidewalk).
    for (let i = 0; i < pits.length; i += 3) props.push(pits[i], hAt(pits[i], pits[i + 1]) + LIFT_ROAD + CURB + 0.004, pits[i + 1], pits[i + 2], 5);
    // Street furniture where the map says it is: subway entrances, bus shelters, bike-share docks,
    // litter bins, mailboxes, newsstands. Oriented to the nearest street.
    const segs = new Map<string, number[]>();
    for (const e of edges) {
      if (!e.drive || e.bridge || e.cls === 'motorway') continue;
      for (let q = 2; q < e.pts.length; q += 2) {
        const ax = e.pts[q - 2], az = e.pts[q - 1], bx = e.pts[q], bz = e.pts[q + 1];
        const k = `${Math.floor((ax + bx) / 2 / 30)},${Math.floor((az + bz) / 2 / 30)}`;
        let l = segs.get(k); if (!l) segs.set(k, (l = [])); l.push(ax, az, bx, bz, e.width);
      }
    }
    const nearest = (x: number, zz: number) => {
      let best: { d: number; px: number; pz: number; tx: number; tz: number; w: number } | null = null;
      const ci = Math.floor(x / 30), cj = Math.floor(zz / 30);
      for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
        const l = segs.get(`${i},${j}`); if (!l) continue;
        for (let q = 0; q < l.length; q += 5) {
          const ax = l[q], az = l[q + 1], ex = l[q + 2] - ax, ez = l[q + 3] - az, l2 = ex * ex + ez * ez;
          if (l2 < 0.01) continue;
          const t = Math.max(0, Math.min(1, ((x - ax) * ex + (zz - az) * ez) / l2));
          const px = ax + ex * t, pz = az + ez * t, d = Math.hypot(x - px, zz - pz);
          if (!best || d < best.d) { const ll = Math.sqrt(l2); best = { d, px, pz, tx: ex / ll, tz: ez / ll, w: l[q + 4] }; }
        }
      }
      return best;
    };
    const city = density.reduce((a, b) => a + b, 0) / (size * size) > 0.18;
    for (const p of layers.points.poi ?? []) {
      const cls = str(p.props.class), sub = str(p.props.subclass);
      // (In the city these come from its own lists.)
      if (plan && ['subway_entrance', 'bus_stop', 'post_box', 'kiosk', 'newsagent'].includes(sub) || plan && cls === 'waste_basket') continue;
      const kind = sub === 'subway_entrance' ? 6 : cls === 'bus' && sub === 'bus_stop' && city ? 8 : cls === 'bicycle_rental' && city ? 9
        : cls === 'waste_basket' ? 1 : cls === 'post' && sub === 'post_box' ? 4 : (sub === 'kiosk' || sub === 'newsagent') && city ? 7 : -1;
      if (kind < 0) continue;
      let x = p.x * S, zz = p.y * S;
      if (x < 0 || zz < 0 || x >= size || zz >= size) continue;
      const nr = nearest(x, zz);
      if (!nr || nr.d > 22) continue;
      // Which side of the street, and how far out from its centerline.
      const side = (x - nr.px) * -nr.tz + (zz - nr.pz) * nr.tx >= 0 ? 1 : -1;
      const rx = -nr.tz * side, rz = nr.tx * side;
      const curbOff = nr.w / 2;
      if (kind === 8 || kind === 4 || kind === 1 || kind === 7) {
        // Put it on the sidewalk by the curb.
        const off = curbOff + (kind === 8 ? 1.5 : kind === 7 ? 2.0 : 0.6);
        x = nr.px + rx * off; zz = nr.pz + rz * off;
        if (onRoad(x, zz)) continue;
      } else if (kind === 6 && nr.d < curbOff + 1.0) {
        x = nr.px + rx * (curbOff + 1.6); zz = nr.pz + rz * (curbOff + 1.6);
      }
      if (occ.get(x, zz) || wetAt(x, zz)) continue;
      const d = Math.hypot(x - nr.px, zz - nr.pz);
      const onWalk = d > curbOff + 0.1 && d < curbOff + 3.6;
      const y = hAt(x, zz) + (onWalk ? LIFT_ROAD + CURB : d <= curbOff ? LIFT_ROAD : 0.02);
      // Facing the road (the bench convention), or along it for entrances and docks.
      const face = Math.atan2(-rx, -rz);
      props.push(x, y, zz, kind === 6 || kind === 9 ? Math.atan2(-nr.tz, nr.tx) : face, kind);
    }
  }

  // (One by one: handed over at once, the trees of a park are more than a worker takes.)
  if (ways && lod === 1) for (const v of farTrees(ways, size, hAt, wetAt)) trees.push(v);

  // ---------------------------------------------------------------- parks and woods (parks.ts)
  const parks = buildParks({
    layers, E, S, size, lod, tx, ty, hAt, wetAt,
    built: (x, zz) => occ.get(x, zz) > 0, road: (x, zz) => rd.get(x, zz) > 0, known: ways?.cover ? null : ways?.trees ?? [], street: trees,
  });

  // Little Island: its trees among the others, its paths and bridges for people to walk. (The model draws them: monuments-famous.ts.)
  for (const o of own) {
    const extra = islandTrees(HABITS).flatMap((t) => [o.x + t.x, t.y - e0, o.z + t.z, t.turn, t.wide, t.tall, FIRST_HABIT + t.habit]);
    if (o.x > 0 && o.z > 0 && o.x < size && o.z < size) { const all = new Float32Array(parks.out.trees.length + extra.length); all.set(parks.out.trees); all.set(extra, parks.out.trees.length); parks.out.trees = all; } else continue;
    if (lod === 0) for (const w of islandWays()) {
      const pts = w.pts.map((v, q) => v + (q % 2 ? o.z : o.x)), ys = w.ys.map((y) => y - e0), from = w.a.startsWith('shore') ? ashore.map((s) => ({ s, d: Math.hypot(s.x - pts[0], s.z - pts[1]) })).sort((p, q) => p.d - q.d)[0] : undefined;
      if (from && from.d < 20) { pts.unshift(from.s.x, from.s.z); ys.unshift(footAt(from.s.x, from.s.z) + LIFT_ROAD); }
      edges.push({ a: from && from.d < 20 ? from.s.key : w.a, b: w.b, pts, ys, width: w.half * 2, lanesF: 1, lanesB: 1, cls: 'footway', name: null, bridge: false, drive: false, walk: true });
    }
  }

  // ---------------------------------------------------------------- ground mesh
  const ground = new Buf();
  const r1 = N + 1;
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const h = H[j * r1 + i];
    ground.v(i * cell, h, j * cell);
    ground.uv.push(i / N, j / N);
    const hl = H[j * r1 + Math.max(0, i - 1)], hr = H[j * r1 + Math.min(N, i + 1)];
    const hu = H[Math.max(0, j - 1) * r1 + i], hd = H[Math.min(N, j + 1) * r1 + i];
    const dx = (hr - hl) / ((Math.min(N, i + 1) - Math.max(0, i - 1)) * cell), dz = (hd - hu) / ((Math.min(N, j + 1) - Math.max(0, j - 1)) * cell);
    const l = Math.hypot(dx, 1, dz);
    ground.nrm.push(-dx / l, 1 / l, -dz / l);
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = j * r1 + i, b = a + 1, c = a + r1, d = c + 1;
    ground.tri(a, c, b); ground.tri(b, c, d);
  }
  // Skirts hide cracks between neighbors at different detail.
  const skirt = (list: number[], flip: boolean) => {
    const base = ground.count;
    for (const v of list) {
      ground.v(ground.pos.get(v * 3), ground.pos.get(v * 3 + 1) - 10, ground.pos.get(v * 3 + 2));
      ground.uv.push(ground.uv.get(v * 2), ground.uv.get(v * 2 + 1));
      ground.nrm.push(ground.nrm.get(v * 3), ground.nrm.get(v * 3 + 1), ground.nrm.get(v * 3 + 2));
    }
    for (let q = 0; q + 1 < list.length; q++) {
      const t0v = list[q], t1v = list[q + 1], b0 = base + q, b1 = base + q + 1;
      if (flip) { ground.tri(t0v, b1, t1v); ground.tri(t0v, b0, b1); } else { ground.tri(t0v, t1v, b1); ground.tri(t0v, b1, b0); }
    }
  };
  const rowN = [...Array(r1).keys()];
  skirt(rowN.map((i) => i), false);
  skirt(rowN.map((i) => N * r1 + i), true);
  skirt(rowN.map((j) => j * r1), true);
  skirt(rowN.map((j) => j * r1 + N), false);

  if (piers?.any) { piers.draw(ground, deckBuf); if (lod === 0) piers.stand((p, high) => streets.stand(p, high), (x, zz) => interp(H, x, zz), cell); }

  // ---------------------------------------------------------------- painted ground texture
  let tex: ImageBitmap | null = null;
  if (typeof OffscreenCanvas !== 'undefined') {
    const T = lod === 0 ? 1024 : 256;
    const cv = new OffscreenCanvas(T, T);
    // Software canvas: workers painting on the GPU process at once can overwhelm it.
    const g = cv.getContext('2d', { willReadFrequently: true })!;
    const P = T / size;
    // Base: grass where it's open, paving where it's built up.
    const small = new OffscreenCanvas(16, 16), sg = small.getContext('2d', { willReadFrequently: true })!;
    const grass = rgb(parseInt(GROUND.grass.slice(1), 16)), urban = rgb(parseInt(GROUND.urban.slice(1), 16));
    const cellA = (size / 16) ** 2;
    for (let q = 0; q < 256; q++) {
      const cov = density[q] / cellA;
      const t = Math.min(1, Math.max(0, (cov - 0.08) / 0.24));
      sg.fillStyle = `rgb(${grass.map((v, c) => Math.round(v + (urban[c] - v) * t)).join(',')})`;
      sg.fillRect(q % 16, Math.floor(q / 16), 1, 1);
    }
    g.imageSmoothingEnabled = true;
    g.drawImage(small, -T / 32, -T / 32, T + T / 16, T + T / 16);
    const path = (rings: number[][]) => {
      g.beginPath();
      for (const r of rings) { for (let q = 0; q < r.length; q += 2) (q ? g.lineTo : g.moveTo).call(g, r[q] * P, r[q + 1] * P); g.closePath(); }
    };
    const fillLayer = (layer: string, color: (p: Record<string, unknown>) => string | null) => {
      for (const f of layers.polys[layer] ?? []) {
        const c = color(f.props);
        if (!c) continue;
        g.fillStyle = c;
        for (const poly of f.polys) { path(poly.map((r) => r.map((v) => v * S))); g.fill('evenodd'); }
      }
    };
    fillLayer('landuse', (p) => {
      const c = str(p.class);
      if (['commercial', 'retail', 'industrial', 'railway', 'garages', 'quarry'].includes(c)) return GROUND.urban;
      if (['school', 'university', 'college', 'hospital', 'kindergarten', 'library', 'theme_park', 'zoo'].includes(c)) return GROUND.civic;
      if (c === 'cemetery') return GROUND.cemetery;
      if (['pitch', 'playground', 'stadium'].includes(c)) return GROUND.pitch;
      if (c === 'residential' || c === 'suburb' || c === 'neighbourhood') return null;
      return null;
    });
    // Only the park layer's green classes, under the landcover (sand stays sand).
    fillLayer('park', (p) => (isGreenPark(p) ? GROUND.park : null));
    fillLayer('landcover', (p) => {
      const c = str(p.class), sub = str(p.subclass);
      return c === 'wood' ? GROUND.wood : c === 'grass' ? (sub === 'park' ? GROUND.park : GROUND.grass) : c === 'farmland' ? GROUND.farmland
        : c === 'sand' ? GROUND.sand : c === 'wetland' ? GROUND.wetland : c === 'ice' ? GROUND.ice : c === 'rock' ? GROUND.rock : null;
    });
    // The city: what really covers each spot. (Past its limits the map's areas stay.)
    const kinds = ways?.cover ?? null, cover = (only: number) => {
      const over = new OffscreenCanvas(COVER, COVER), og = over.getContext('2d', { willReadFrequently: true })!, dots = og.createImageData(COVER, COVER), d = dots.data, c = kinds!;
      const as = [rgb(parseInt(GROUND.yard.slice(1), 16)), rgb(parseInt(GROUND.lawn.slice(1), 16)), rgb(parseInt(GROUND.soil.slice(1), 16)), rgb(parseInt(GROUND.water.slice(1), 16))];
      for (let q = 0; q < c.length; q++) if (c[q] < 4 && only & (1 << c[q])) { const k = as[c[q]]; d[q * 4] = k[0]; d[q * 4 + 1] = k[1]; d[q * 4 + 2] = k[2]; d[q * 4 + 3] = 255; }
      og.putImageData(dots, 0, 0);
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
      g.drawImage(over, 0, 0, T, T);
    };
    if (kinds) cover(15);
    parks.paint(g, P);
    // Beaches stay sand where a park polygon covers them (Coney Island, the Rockaways).
    fillLayer('landcover', (p) => (str(p.class) === 'sand' ? GROUND.sand : null));
    // Pedestrian squares are paved, not lawn.
    fillLayer('transportation', (p) => (str(p.class) === 'path' && str(p.subclass) === 'pedestrian' ? GROUND.paved : null));
    // Soft contact shadow around buildings.
    // One path, one blur (a filter applies per draw call).
    g.save();
    g.filter = `blur(${Math.max(1, 2.2 * P)}px)`;
    g.fillStyle = 'rgba(60,60,52,0.28)';
    g.beginPath();
    for (const r of paintBuildings) { for (let q = 0; q < r.length; q += 2) (q ? g.lineTo : g.moveTo).call(g, r[q] * P, r[q + 1] * P); g.closePath(); }
    g.fill('nonzero');
    g.restore();
    // Rivers drawn as lines, then water bodies.
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (const f of layers.lines.waterway ?? []) {
      if (str(f.props.brunnel) === 'tunnel') continue;
      const c = str(f.props.class);
      const w = c === 'river' ? 14 : c === 'canal' ? 9 : 3;
      g.strokeStyle = GROUND.water; g.lineWidth = Math.max(1, w * P);
      for (const l of f.lines) { g.beginPath(); for (let q = 0; q < l.length; q += 2) (q ? g.lineTo : g.moveTo).call(g, l[q] * S * P, l[q + 1] * S * P); g.stroke(); }
    }
    g.fillStyle = GROUND.water;
    for (const rings of waterPaint) { path(rings); g.fill('evenodd'); }
    if (islands.length) { g.fillStyle = GROUND.lawn; g.beginPath(); for (const q of islands) { const x = (q % (N + 1)) * cell * P, y = Math.floor(q / (N + 1)) * cell * P; g.moveTo(x + cell * P, y); g.arc(x, y, cell * P, 0, 7); } g.fill(); }
    // The decks of the piers: paved, with the lawns and fields that are on them.
    if (piers?.any) {
      g.save(); g.beginPath(); piers.dry((rings) => { for (const r of rings) { for (let q = 0; q < r.length; q += 2) (q ? g.lineTo : g.moveTo).call(g, r[q] * P, r[q + 1] * P); g.closePath(); } }); g.clip('evenodd');
      // (By the city's own survey of the ground: what the map calls a park is all of the shore, with its paved piers.)
      g.fillStyle = GROUND.paved; g.fillRect(0, 0, T, T); if (kinds) cover((1 << GRASS) | (1 << SOIL)); else fillLayer('landcover', (p) => (['grass', 'wood'].includes(str(p.class)) && str(p.subclass) !== 'park' ? GROUND.lawn : null)); g.restore();
    }
    // Roads and rails, so the ground reads as a map from the air.
    for (const r of roads) {
      if (r.upstairs || (ways && r.spec.drive && !r.bridge && r.cls !== 'service')) continue;
      g.strokeStyle = r.spec.drive ? GROUND.road : GROUND.path;
      g.lineWidth = Math.max(lod === 0 ? 1 : 1.5, (r.spec.width + (r.spec.drive && lod === 1 ? 4 : 0)) * P);
      g.beginPath();
      for (let q = 0; q < r.pts.length; q += 2) (q ? g.lineTo : g.moveTo).call(g, r.pts[q] * P, r.pts[q + 1] * P);
      g.stroke();
    }
    // The city's own ground: its sidewalks and squares, then the asphalt.
    if (ways) for (const kind of [SQUARE, SIDEWALK, ROAD]) {
      g.fillStyle = kind === ROAD ? GROUND.road : GROUND.paved;
      g.beginPath();
      for (const o of ways.ground) if (o.kind === kind || (o.painted && kind === ROAD)) for (const r of o.rings) { for (let q = 0; q < r.length; q += 2) (q ? g.lineTo : g.moveTo).call(g, r[q] * P, r[q + 1] * P); g.closePath(); }
      g.fill('evenodd');
    }
    for (const f of layers.lines.transportation ?? []) {
      if (str(f.props.class) !== 'rail' || str(f.props.brunnel)) continue;
      g.strokeStyle = GROUND.rail; g.lineWidth = Math.max(1, 3.5 * P);
      for (const l of f.lines) { g.beginPath(); for (let q = 0; q < l.length; q += 2) (q ? g.lineTo : g.moveTo).call(g, l[q] * S * P, l[q + 1] * S * P); g.stroke(); }
    }
    tex = cv.transferToImageBitmap();
  }

  // ---------------------------------------------------------------- labels
  const names: ChunkOut['names'] = [];
  for (const f of layers.lines.transportation_name ?? []) {
    const name = str(f.props.name_en) || str(f.props.name) || str(f.props.ref);
    if (!name) continue;
    const cls = str(f.props.class);
    const spec = roadSpec(cls, str(f.props.subclass), false, false, '');
    for (const l of f.lines) for (const piece of clipLine(l, E)) names.push({ name, pts: toM(piece), w: spec?.width ?? 8 });
  }
  const places: ChunkOut['places'] = [];
  for (const p of layers.points.place ?? []) {
    if (p.x < 0 || p.y < 0 || p.x >= E || p.y >= E) continue;
    const name = str(p.props.name_en) || str(p.props.name);
    if (name) places.push({ name, cls: str(p.props.class), x: p.x * S, z: p.y * S, rank: num(p.props.rank, 10) });
  }

  // Closed to cars: no lane to drive in. Closed to people: nobody walks it.
  for (const [e, open] of openOf) {
    if (!open.cars) e.lanesF = e.lanesB = 0;
    if (!open.feet) e.walk = false;
  }

  const shops = lod === 0 ? buildShops(layers, S, size, shopHouses) : null;

  // ---------------------------------------------------------------- pack
  // (Before the lists are handed over: they are empty then.)
  const verts = cells.reduce((a, b) => a + b.count, 0);
  const groundM = ground.out()!;
  const out: ChunkOut = {
    id: job.id, z, tx, ty, lod, size, n: N, heights: H, wetN: M, wet,
    ground: groundM, tex,
    water: waterBuf.out(), buildings: cells.map((b) => b.out()), roofs: roofBuf.out(), footprints,
    iron: iron.out(), shops,
    road: roadBuf.out(), walk: walkBuf.out(), paintW: whiteBuf.out(), paintY: yellowBuf.out(), deck: deckBuf.out(),
    parks: parks.out, lamps: new Float32Array(lamps), poles: new Float32Array(poles), pillars: new Float32Array(pillars),
    props: new Float32Array(props), underfoot: lod === 0 ? streets.done(size) : null, shore: shoreBuf.out(),
    signals, landmarks: lmClaims, edges: lod === 0 ? edges : [], names: lod === 0 ? names : [], places,
    stats: { buildings: nBuildings, roads: roads.length, ms: Math.round(performance.now() - t0), verts },
  };
  const transfer: Transferable[] = [H.buffer, wet.buffer, out.lamps.buffer, out.poles.buffer, out.pillars.buffer, out.props.buffer, parks.out.trees.buffer, parks.out.rocks.buffer];
  for (const m of [out.ground, out.water, parks.out.wall, ...out.buildings, out.roofs, out.iron, out.road, out.walk, out.paintW, out.paintY, out.deck, out.shore, shops?.mesh]) {
    if (!m) continue;
    for (const a of [m.pos, m.nrm, m.uv, m.col, m.fac, m.seed, m.dim, m.ink, m.idx]) if (a) transfer.push(a.buffer);
  }
  if (out.underfoot) for (const a of [out.underfoot.shapes, out.underfoot.from, out.underfoot.list]) transfer.push(a.buffer);
  if (tex) transfer.push(tex);
  if (shops) transfer.push(shops.ink.buffer);
  return { out, transfer };
}


/** How far along a line (its lengths in `cum`) the spot on it nearest to (x, z) is. */
function along(pts: number[], cum: number[], x: number, z: number) {
  let best = Infinity, s = 0;
  for (let q = 0; q + 3 < pts.length; q += 2) { const ex = pts[q + 2] - pts[q], ez = pts[q + 3] - pts[q + 1], l = cum[q / 2 + 1] - cum[q / 2], t = Math.max(0, Math.min(1, ((x - pts[q]) * ex + (z - pts[q + 1]) * ez) / (l * l || 1))), d = Math.hypot(x - pts[q] - ex * t, z - pts[q + 1] - ez * t); if (d < best) { best = d; s = cum[q / 2] + l * t; } }
  return s;
}

/** The highest of the flat faces over a place. */
function tops(b: Buf, size: number) {
  const C = 32, n = Math.ceil(size / C), cells = new Map<number, number[]>(), P = b.pos.read(), I = b.idx.read(), at = (v: number) => Math.max(0, Math.min(n - 1, Math.floor(v / C)));
  for (let q = 0; q < I.length; q += 3) {
    const [i, j, k] = [I[q] * 3, I[q + 1] * 3, I[q + 2] * 3], u1 = at(Math.max(P[i], P[j], P[k])), v0 = at(Math.min(P[i + 2], P[j + 2], P[k + 2])), v1 = at(Math.max(P[i + 2], P[j + 2], P[k + 2]));
    for (let u = at(Math.min(P[i], P[j], P[k])); u <= u1; u++) for (let v = v0; v <= v1; v++) { const l = cells.get(v * n + u); if (l) l.push(i, j, k); else cells.set(v * n + u, [i, j, k]); }
  }
  return (x: number, z: number) => {
    let best: number | undefined; const l = cells.get(at(z) * n + at(x)) ?? [];
    for (let q = 0; q < l.length; q += 3) {
      const [i, j, k] = [l[q], l[q + 1], l[q + 2]], ax = P[i], az = P[i + 2], bx = P[j] - ax, bz = P[j + 2] - az, cx = P[k] - ax, cz = P[k + 2] - az, d = bx * cz - cx * bz; if (Math.abs(d) < 1e-3) continue;
      const s = ((x - ax) * cz - cx * (z - az)) / d, t = (bx * (z - az) - (x - ax) * bz) / d; if (s < 0 || t < 0 || s + t > 1) continue;
      best = Math.max(best ?? -Infinity, P[i + 1] + s * (P[j + 1] - P[i + 1]) + t * (P[k + 1] - P[i + 1]));
    }
    return best;
  };
}

/** Bridge deck edges (parapets), underside, and pillars down to the ground. */
function bridgeSides(b: Buf, pts: number[], ys: number[], width: number, pillars: number[], hAt: (x: number, z: number) => number, hung?: (x: number, z: number) => boolean, walls = false) {
  const n = pts.length / 2;
  let acc = 0, next = 12;
  for (let q = 0; q + 1 < n; q++) {
    const ax = pts[q * 2], az = pts[q * 2 + 1], bx = pts[q * 2 + 2], bz = pts[q * 2 + 3];
    const l = Math.hypot(bx - ax, bz - az) || 1, ox = (-(bz - az) / l) * (width / 2), oz = ((bx - ax) / l) * (width / 2);
    const ya = ys[q], yb = ys[q + 1];
    for (const sg of [-1, 1]) {
      const x0 = ax + ox * sg, z0 = az + oz * sg, x1 = bx + ox * sg, z1 = bz + oz * sg;
      const p0 = b.v(x0, ya + 0.9, z0), p1 = b.v(x1, yb + 0.9, z1), p2 = b.v(x1, walls ? hAt(x1, z1) - 1 : yb - 1.3, z1), p3 = b.v(x0, walls ? hAt(x0, z0) - 1 : ya - 1.3, z0);
      if (sg > 0) b.quad(p0, p1, p2, p3); else b.quad(p0, p3, p2, p1);
    }
    // Underside.
    const u0 = b.v(ax - ox, ya - 1.3, az - oz), u1 = b.v(ax + ox, ya - 1.3, az + oz), u2 = b.v(bx + ox, yb - 1.3, bz + oz), u3 = b.v(bx - ox, yb - 1.3, bz - oz);
    b.quad(u0, u3, u2, u1);
    acc += l;
    while (acc >= next) {
      const t = 1 - (acc - next) / l;
      const x = ax + (bx - ax) * t, zz = az + (bz - az) * t, y = ya + (yb - ya) * t;
      const g = hAt(x, zz);
      if (y - g > 3.5 && !hung?.(x, zz)) pillars.push(x, g - 1, zz, y - 1.3 - g + 1);
      next += 30;
    }
  }
}

const fract = (v: number) => v - Math.floor(v);



/**
 * Sidewalks on both sides of a street centerline between arc lengths s0 and s1: a top `curb` above
 * the road from offset `inner` to `outer`, a curb face down to the road, and an outer edge.
 * Another road's asphalt (`road`) is left alone.
 */
function raisedWalk(b: Buf, pts: number[], cum: number[], s0: number, s1: number, inner: number, outer: number, hAt: (x: number, z: number) => number, lift: number, curb: number, solid: (x: number, z: number) => boolean, road: (x: number, z: number) => boolean) {
  const n = pts.length / 2;
  // Mitered right-hand normals per point (as in ribbon()).
  const nx: number[] = [], nz: number[] = [];
  for (let i = 0; i < n; i++) {
    const x = pts[i * 2], z = pts[i * 2 + 1];
    let tx = 0, tz = 0;
    if (i > 0) { const dx = x - pts[i * 2 - 2], dz = z - pts[i * 2 - 1], l = Math.hypot(dx, dz) || 1; tx += dx / l; tz += dz / l; }
    if (i < n - 1) { const dx = pts[i * 2 + 2] - x, dz = pts[i * 2 + 3] - z, l = Math.hypot(dx, dz) || 1; tx += dx / l; tz += dz / l; }
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl; tz /= tl;
    let k = 1;
    if (i > 0 && i < n - 1) {
      const dx = x - pts[i * 2 - 2], dz = z - pts[i * 2 - 1], l = Math.hypot(dx, dz) || 1;
      k = Math.min(2.2, 1 / Math.max(0.3, (dx / l) * tx + (dz / l) * tz));
    }
    nx.push(-tz * k); nz.push(tx * k);
  }
  // Where a building stands a little way back, the paving runs on up to its wall.
  const reach = (i: number, side: number) => {
    for (let d = outer + 0.5; d <= outer + 6; d += 0.75) {
      if (solid(pts[i * 2] + nx[i] * d * side, pts[i * 2 + 1] + nz[i] * d * side)) return d + 0.4;
    }
    return outer;
  };
  const outR = Array.from({ length: n }, (_, i) => reach(i, 1)), outL = Array.from({ length: n }, (_, i) => reach(i, -1));
  interface Spot { x: number; z: number; nx: number; nz: number; oR: number; oL: number }
  const outOf = (p: Spot, side: number) => (side > 0 ? p.oR : p.oL);
  const onto = (p: Spot, off: number, side: number) => road(p.x + p.nx * off * side, p.z + p.nz * off * side);
  /** How far out from the curb there is room here, before another road's asphalt. */
  const room = (p: Spot, side: number) => {
    const o = outOf(p, side);
    for (let d = inner + 0.3; d < o; d += 0.3) if (onto(p, d, side)) return d - 0.4;
    return o;
  };
  const open = (p: Spot, side: number) => {
    const o = outOf(p, side) - 0.2;
    for (let d = inner + 0.3; d < o; d += 1.2) if (onto(p, d, side)) return false;
    return !onto(p, o, side);
  };
  /** One stretch of sidewalk on one side, from A (at `a` meters along) to B (at `c`). */
  const lay = (A: Spot, B: Spot, a: number, c: number, side: number) => {
    const at = (p: Spot, off: number) => { const x = p.x + p.nx * off * side, z = p.z + p.nz * off * side; return { x, z, g: hAt(x, z) }; };
    const ia = at(A, inner), ib = at(B, inner), oa = at(A, outOf(A, side)), ob = at(B, outOf(B, side));
    // uv: (meters in from the curb, meters along) on top; -1 marks the granite curb face, -2 the outer edge.
    const top = (q: { x: number; z: number; g: number }, d: number, s: number) => { b.uv.push(d, s); return b.v(q.x, q.g + lift + curb, q.z); };
    const wR = outOf(A, side) - inner, wR1 = outOf(B, side) - inner;
    // Top (faces up), wound left-to-right across the direction of travel as in ribbon().
    const [l0, l1, r0, r1, dl0, dl1, dr0, dr1] = side > 0 ? [ia, ib, oa, ob, 0, 0, wR, wR1] : [oa, ob, ia, ib, wR, wR1, 0, 0];
    const vl0 = top(l0, dl0, a), vr0 = top(r0, dr0, a), vr1 = top(r1, dr1, c), vl1 = top(l1, dl1, c);
    b.tri(vl0, vr0, vr1); b.tri(vl0, vr1, vl1);
    // Curb face toward the road, and the outer edge down to the ground.
    const wall = (p: { x: number; z: number; g: number }, q: { x: number; z: number; g: number }, y0: number, faceRight: boolean, code: number) => {
      b.uv.push(code, a, code, c, code, c, code, a);
      const p0 = b.v(p.x, p.g + y0, p.z), q0 = b.v(q.x, q.g + y0, q.z), q1 = b.v(q.x, q.g + lift + curb, q.z), p1 = b.v(p.x, p.g + lift + curb, p.z);
      if (faceRight) b.quad(p0, q0, q1, p1); else b.quad(q0, p0, p1, q1);
    };
    wall(ia, ib, lift - 0.02, side < 0, -1);
    wall(oa, ob, 0, side > 0, -2);
  };
  for (let i = 0; i + 1 < n; i++) {
    const a = Math.max(s0, cum[i]), c = Math.min(s1, cum[i + 1]);
    const segL = cum[i + 1] - cum[i];
    if (c - a < 0.05 || segL < 1e-3) continue;
    const ta = (a - cum[i]) / segL, tb = (c - cum[i]) / segL;
    const L = (t: number): Spot => ({
      x: pts[i * 2] + (pts[i * 2 + 2] - pts[i * 2]) * t, z: pts[i * 2 + 1] + (pts[i * 2 + 3] - pts[i * 2 + 1]) * t,
      nx: nx[i] + (nx[i + 1] - nx[i]) * t, nz: nz[i] + (nz[i + 1] - nz[i]) * t,
      oR: outR[i] + (outR[i + 1] - outR[i]) * t, oL: outL[i] + (outL[i + 1] - outL[i]) * t,
    });
    const A = L(ta), B = L(tb), mid = L((ta + tb) / 2);
    const clear = (side: number) => open(A, side) && open(mid, side) && open(B, side);
    // (Both sides are looked at before either is narrowed.)
    const right = clear(1), left = clear(-1);
    for (const side of [1, -1]) {
      if (side > 0 ? right : left) { lay(A, B, a, c, side); continue; }
      // Another road is in the way: the sidewalk narrows to what is left between them (a median), and stops where that is too little to stand on.
      const steps = Math.max(1, Math.ceil((c - a) / 1.2));
      let last: Spot | null = null, lastS = a;
      for (let q = 0; q <= steps; q++) {
        const f = q / steps, p = L(ta + (tb - ta) * f), s = a + (c - a) * f, r = room(p, side);
        if (r - inner < 0.8) { last = null; continue; }
        if (side > 0) p.oR = r; else p.oL = r;
        if (last) lay(last, p, lastS, s, side);
        last = p; lastS = s;
      }
    }
  }
}

/** Is (x, z) inside a ring? */
function within(r: number[], x: number, z: number) {
  let odd = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > z !== r[j + 1] > z && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) odd = !odd;
  return odd;
}

/** The dots of a terrain grid that are an island where the map still has the river: hills higher than any pier, with water all round (a lake up
 * in a park is not the river, and a hill that goes on ashore is the bank). `bed`: under some water of the map; `tide`: under the sea and its arms. */
export function newLand(raw: Float32Array, bed: Uint8Array, tide: Uint8Array, N: number, sea: number) {
  const r = N + 1, out: number[] = [], beside = [-r - 1, -r, -r + 1, -1, 1, r - 1, r, r + 1], seen = new Uint8Array(raw.length);
  const hill = (q: number) => tide[q] > 0 && raw[q] > sea + 2.2;
  for (let j = 1; j < N; j++) for (let i = 1; i < N; i++) {
    if (seen[j * r + i] || !hill(j * r + i)) continue;
    const dots = [j * r + i]; let ashore = false, high = 0; seen[dots[0]] = 1;
    for (let a = 0; a < dots.length; a++) {
      const q = dots[a], x = q % r, y = Math.floor(q / r);
      if (raw[q] > sea + 3.2) high++;
      if (x === 0 || y === 0 || x === N || y === N) continue;
      for (const d of beside) { if (!bed[q + d]) ashore = true; else if (!seen[q + d] && hill(q + d)) { seen[q + d] = 1; dots.push(q + d); } }
    }
    if (!ashore && high >= 6) out.push(...dots);
  }
  return out;
}

/** Foam and shallow water along the real shoreline of a water polygon (tile-edge cuts are skipped). */
function shoreline(b: Buf, rings: number[][], level: number, size: number, strength: number, waters: number[][][], land: (x: number, z: number) => boolean) {
  /** Is there other water here? (The river ends in the map where the bay begins: that is no shore.) */
  const water = (x: number, z: number) => waters.some((w) => w[0] !== rings[0] && w.reduce((odd, r) => odd !== within(r, x, z), false));
  const width = 4 + strength * 5;
  const edge = (v: number) => v < 0.05 || v > size - 0.05;
  rings.forEach((r, ri) => {
    const area = signedArea(r);
    // Water lies inside the outer ring and outside the holes; (-dz, dx) points out of a ring with area < 0.
    const inward = (area < 0) !== (ri > 0) ? -1 : 1;
    let u = 0;
    const n = r.length / 2;
    for (let q = 0; q < n; q++) {
      const p = (q + 1) % n;
      const ax = r[q * 2], az = r[q * 2 + 1], bx = r[p * 2], bz = r[p * 2 + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.2) continue;
      if ((edge(ax) && edge(bx) && Math.abs(ax - bx) < 0.1) || (edge(az) && edge(bz) && Math.abs(az - bz) < 0.1)) { u += len; continue; }
      const ix = (-(bz - az) / len) * inward, iz = ((bx - ax) / len) * inward;
      if (waters.length > 1 && [0.2, 0.5, 0.8].filter((t) => water(ax + (bx - ax) * t - ix * 4, az + (bz - az) * t - iz * 4)).length > 1) { u += len; continue; }
      if (!land((ax + bx) / 2, (az + bz) / 2)) { u += len; continue; }
      const y = level + 0.035;
      const base = b.count;
      for (const [x, z, uu, vv] of [[ax, az, u, 0], [bx, bz, u + len, 0], [bx + ix * width, bz + iz * width, u + len, 1], [ax + ix * width, az + iz * width, u, 1]]) {
        b.v(x, y, z); b.nrm.push(0, 1, 0); b.uv.push(uu, vv); b.col.push(Math.round(strength * 255), 0, 0);
      }
      b.tri(base, base + 2, base + 1); b.tri(base, base + 3, base + 2);
      u += len;
    }
  });
}
