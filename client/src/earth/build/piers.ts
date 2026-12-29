// Piers. The map cuts some of them out of the river; of most it has only an outline ("pier") and the water goes on under it, and what stands
// there (paths, houses, lawns) had nothing under its feet. Each of those is a deck of concrete here: its top is part of the ground's mesh and has the
// ground's picture, its sides go down into the water. A house that stands out in the water where the map has no pier at all gets a deck of its own size.
import { ISLANDS, PIERS } from '../landmarks/monument-catalog.ts';
import { clipRing, str, type Layers } from '../mvt.ts';
import { triangulate, signedArea, reversed, type Buf } from './geo.ts';
import type { NycBuilding } from './nycTile.ts';

export interface Pier { rings: number[][]; /** Height of its top, in the tile. */ top: number; drawn: boolean; house: boolean; /** No pier: the ground under a house with a pool or a pond. */ land?: boolean; /** The map cut it out of the water. */ cut?: boolean }
/** What is asked of the tile. `wet`: the map's water; `ground`: the terrain as it was surveyed; `spot`: where a place is in the tile. */
export interface PierCtx { layers: Layers; size: number; e0: number; wet(x: number, z: number): boolean; ground(x: number, z: number): number; /** The water at a spot: how high it stands, and whether it is the sea or an arm of it (a river, a dock). */ water(x: number, z: number): { level: number; tidal: boolean }; spot(lat: number, lon: number): [number, number]; houses: NycBuilding[]; taken(b: NycBuilding, x: number, z: number): boolean; scan(rings: number[][], n: number, step: number, cb: (i: number, j: number) => void): void }

/** Dots in a row of the grid that knows what is a pier (some 1.8 m each). */
const DOTS = 1024;
const middle = (r: number[]): [number, number] => { let x = 0, z = 0; for (let i = 0; i < r.length; i += 2) { x += r[i]; z += r[i + 1]; } return [(x * 2) / r.length, (z * 2) / r.length]; };
const median = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1];

export class Piers {
  readonly list: Pier[] = [];
  /** Which pier each dot belongs to, from 1 (the houses' and the wide ones' edges reach a dot or two farther in `near`). */
  private on: Uint16Array | null = null; private near: Uint16Array | null = null;
  /** The same for the houses on them, as far as they reach. */
  private under: Uint16Array | null = null;
  private step: number;

  constructor(private c: PierCtx) {
    this.step = c.size / DOTS; const E = c.layers.extent, S = c.size / E, toM = (r: number[]) => r.map((v) => v * S), own = ISLANDS.map((o) => [...c.spot(o.lat, o.lon), o.r]), models = PIERS.map((o) => ({ at: c.spot(o.lat, o.lon), top: o.top }));
    // (Some are only a square for people, out over the water: Pier I at West 70th Street.)
    for (const f of c.layers.polys.transportation ?? []) if (str(f.props.class) === 'pier' || (str(f.props.subclass) === 'pedestrian' && !str(f.props.brunnel))) for (const poly of f.polys) {
      const rings = poly.map((r) => clipRing(r, E)).filter((r) => r.length >= 6).map(toM); if (!rings.length) continue;
      const tops: number[] = []; let dots = 0, wet = 0; c.scan(rings, DOTS, this.step, (i, j) => { const x = (i + 0.5) * this.step, z = (j + 0.5) * this.step; dots++; if (c.wet(x, z)) wet++; if (dots % 7 === 0) tops.push(c.ground(x, z)); });
      if (dots < 4) continue;
      // (Cut out of the water already: there is ground, but its grid is too coarse for the edges and corners. So it is a deck as well, if it stands
      // in the water: in place of the ground where that is flat, and where a park has hills under it, as high as its lowest parts, under the planks of a boardwalk.)
      const dry = wet < dots * 0.5; if (dry && this.about(rings[0]) < 0.6) continue; tops.sort((a, b) => a - b); const low10 = tops[Math.floor(tops.length * 0.1)], hills = dry && !(tops[Math.floor(tops.length * 0.9)] - low10 < 1.2), cut = dry && !hills;
      const [x, z] = middle(rings[0]); if (own.some(([a, b, r]) => Math.hypot(x - a, z - b) < r)) continue;
      const model = models.find((m) => m.at[0] > 0 && m.at[1] > 0 && m.at[0] < c.size && m.at[1] < c.size && inside(rings, ...m.at));
      // As high as it was surveyed; a float, a narrow landing and a dock in a pond lie low, no pier higher than the shore.
      const wide = (dots * this.step ** 2 * 2) / length(rings[0]), up = tops.length ? (hills ? low10 : median(tops)) : -Infinity, low = c.water(x, z).level, pond = low + c.e0 > 0.5;
      this.add({ rings, top: model ? model.top - c.e0 : low + (pond ? 0.6 : wide < 3 ? 1.1 : hills ? Math.min(1.9, Math.max(1.4, up - low)) : Math.min(4, Math.max(2, up - low))), drawn: !model, house: false, cut });
    }
    for (const b of c.houses) { const r = b.outlines[0], [x, z] = middle(r), q = this.read(this.on, x, z);
      // (A house on a pier stands as high as the pier, also where it reaches past the outline.)
      if (q) { this.reach([r], q, true); continue; }
      if (!this.out(x, z) || c.taken(b, x, z)) continue;
      const { level, tidal } = c.water(x, z);
      if (tidal) this.add({ rings: [r], top: level + Math.min(4, Math.max(1.4, c.ground(x, z) - level)), drawn: true, house: true });
      // (A pool on its roof, a pond in its garden: it stands on the land as it was surveyed, not on the bed that is dug for the water.)
      else { let top = Infinity; for (let i = 0; i < r.length; i += 2) top = Math.min(top, c.ground(r[i], r[i + 1])); this.list.push({ rings: [r], top, drawn: false, house: true, land: true }); }
      this.reach([r], this.list.length, true);
    }
  }
  get any() { return this.list.length > 0; }
  /** In the water, and farther than 3 m from land. */
  private out(x: number, z: number) { const { wet } = this.c; if (!wet(x, z)) return false; for (let a = 0; a < 8; a++) if (!wet(x + Math.cos(a * 0.785) * 3, z + Math.sin(a * 0.785) * 3)) return false; return true; }
  /** How much of an outline has water beside it (the edge of the tile does not count). */
  private about(r: number[]) { const s = this.c.size, edge = (v: number, w: number) => (v < 0.05 && w < 0.05) || (v > s - 0.05 && w > s - 0.05); let all = 0, by = 0; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { if (edge(r[i], r[j]) || edge(r[i + 1], r[j + 1])) continue; const dx = r[i] - r[j], dz = r[i + 1] - r[j + 1], l = Math.hypot(dx, dz), n = Math.ceil(l / 5); for (let q = 0; q < n; q++) { const x = r[j] + (dx * (q + 0.5)) / n, z = r[j + 1] + (dz * (q + 0.5)) / n; all += l / n; if ([-5, 5].some((o) => this.c.wet(x - (dz / l) * o, z + (dx / l) * o))) by += l / n; } } return all ? by / all : 0; }
  /** Is this spot on a pier that the map cut out of the water? */
  cut(x: number, z: number) { const q = this.read(this.on, x, z); return !!q && !!this.list[q - 1].cut; }
  private add(p: Pier) {
    this.list.push(p); const id = this.list.length, on = (this.on ??= new Uint16Array(DOTS * DOTS));
    this.c.scan(p.rings, DOTS, this.step, (i, j) => { on[j * DOTS + i] = id; }); this.reach(p.rings, id);
  }
  private reach(rings: number[][], id: number, house = false) {
    const near = house ? (this.under ??= new Uint16Array(DOTS * DOTS)) : (this.near ??= new Uint16Array(DOTS * DOTS));
    this.c.scan(rings, DOTS, this.step, (i, j) => { for (let v = Math.max(0, j - 2); v <= Math.min(DOTS - 1, j + 2); v++) for (let u = Math.max(0, i - 2); u <= Math.min(DOTS - 1, i + 2); u++) near[v * DOTS + u] ||= id; });
  }
  private read(g: Uint16Array | null, x: number, z: number) { if (!g) return 0; const i = Math.floor(x / this.step), j = Math.floor(z / this.step); return i < 0 || j < 0 || i >= DOTS || j >= DOTS ? 0 : g[j * DOTS + i]; }
  /** The top of the pier here, if there is one. */
  at(x: number, z: number): number | undefined { const q = this.read(this.on, x, z); return q ? this.list[q - 1].top : undefined; }
  /** Here or a step beside it, over water: what is drawn along a pier's edge keeps to its height. */
  beside(x: number, z: number): number | undefined {
    // (Past the tile's edge it goes on as it is at the edge: a house's corner may lie there.)
    const { size } = this.c, most = size - 0.01; x = Math.max(0, Math.min(most, x)); z = Math.max(0, Math.min(most, z)); const q = this.read(this.on, x, z) || (this.c.wet(x, z) ? this.read(this.near, x, z) : 0); return q ? this.list[q - 1].top : undefined;
  }
  /** What carries a house here, as high as `ground` or as the pier under it: also past the pier's outline, on the bank behind it and past the tile's edge. */
  carries(x: number, z: number, ground: number) { const most = this.c.size - 0.01, q = this.read(this.under, Math.max(0, Math.min(most, x)), Math.max(0, Math.min(most, z))); return q ? Math.max(ground, this.list[q - 1].top) : ground; }
  /** Every dot that is a pier: takes it out of another grid of the tile. */
  dry(f: (rings: number[][]) => void) { for (const p of this.list) if (!p.land) f(p.rings); }

  /** Their tops into the ground (with its picture), their sides into the decks. */
  draw(ground: Buf, sides: Buf) {
    const { size } = this.c, edge = (v: number) => v < 0.05 || v > size - 0.05;
    for (const { rings, top, drawn } of this.list) {
      if (!drawn) continue;
      const outer = signedArea(rings[0]) > 0 ? reversed(rings[0]) : rings[0], holes = rings.slice(1).map((h) => (signedArea(h) < 0 ? reversed(h) : h)), all = outer.concat(...holes), tris = triangulate(outer, holes), base = ground.count;
      for (let q = 0; q < all.length; q += 2) { ground.v(all[q], top, all[q + 1]); ground.uv.push(all[q] / size, all[q + 1] / size); ground.nrm.push(0, 1, 0); }
      for (let q = 0; q < tris.length; q += 3) { const [A, B, C] = [tris[q], tris[q + 1], tris[q + 2]], ax = all[A * 2], az = all[A * 2 + 1]; if ((all[C * 2] - ax) * (all[B * 2 + 1] - az) - (all[B * 2] - ax) * (all[C * 2 + 1] - az) >= 0) ground.tri(base + A, base + B, base + C); else ground.tri(base + A, base + C, base + B); }
      for (const r of [outer, ...holes]) for (let i = 0; i < r.length; i += 2) {
        const n = (i + 2) % r.length, [ax, az, bx, bz] = [r[i], r[i + 1], r[n], r[n + 1]]; if ((edge(ax) && edge(bx) && Math.abs(ax - bx) < 0.1) || (edge(az) && edge(bz) && Math.abs(az - bz) < 0.1)) continue;
        const a = sides.v(ax, top, az), b = sides.v(bx, top, bz), c = sides.v(bx, top - 7, bz), d = sides.v(ax, top - 7, az); sides.quad(a, b, c, d); sides.quad(a, d, c, b);
      }
    }
  }
  /** What one stands on: pieces with their height over the ground as the app knows it (`ground`: the bed under them). */
  stand(put: (corners: number[], high: number) => void, ground: (x: number, z: number) => number, cell: number) {
    if (!this.on) return; const { on, step, list } = this, most = Math.floor(cell / step);
    for (let j = 0; j < DOTS; j++) for (let i = 0; i < DOTS;) {
      const id = on[j * DOTS + i]; if (!id) { i++; continue; }
      const z = j * step, x = i * step, g = ground(x, z + step / 2); let n = 1; while (n < most && i + n < DOTS && on[j * DOTS + i + n] === id && Math.abs(ground((i + n + 1) * step, z + step / 2) - g) < 0.15) n++;
      const X = x + n * step, Z = z + step; const high = list[id - 1].top - ground((x + X) / 2, z + step / 2); if (high > 0.02) put([x, z, x, Z, X, Z, X, z], high); i += n;
    }
  }
}
function length(r: number[]) { let l = 0; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) l += Math.hypot(r[i] - r[j], r[i + 1] - r[j + 1]); return l; }
function inside(rings: number[][], x: number, z: number) { let o = false; for (const r of rings) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > z !== r[j + 1] > z && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) o = !o; return o; }
