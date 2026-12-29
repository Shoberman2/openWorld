// A pier the map only draws the outline of has ground on it; so has a house out in the water.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodeTile } from '../mvt.ts';
import { WORLD } from '../frame.ts';
import { buildChunk } from './chunk.ts';
import { Piers } from './piers.ts';
import { encodeTile, type Drawn } from './fixture.ts';
import type { ChunkOut } from './types.ts';

const NOTHING = (() => { const head = new TextEncoder().encode(JSON.stringify({ v: 1, habits: [], strings: [], streams: [] })), u = new Uint8Array(4 + head.length); new DataView(u.buffer).setUint32(0, head.length, true); u.set(head, 4); return u.buffer; })();
const E = 4096, SIDE = WORLD / 2 ** 14, k = Math.cos((40.76 * Math.PI) / 180), size = SIDE * k, P = (x: number, z: number) => [(x / size) * E, (z / size) * E];
const box = (x0: number, z0: number, x1: number, z1: number) => [...P(x0, z0), ...P(x1, z0), ...P(x1, z1), ...P(x0, z1)];
const river: Drawn = { layer: 'water', props: { class: 'river' }, area: box(0, 0, 900, size) }, pier: Drawn = { layer: 'transportation', props: { class: 'pier' }, area: box(700, 500, 910, 540) };
const path = (...l: number[][]): Drawn => ({ layer: 'transportation', props: { class: 'path', subclass: 'footway' }, line: l.flatMap(([a, b]) => P(a, b)) }), at = { tx: 4000, ty: 6000 };
/** The river's bed, the shore 3 m high, the pier as the surveyors saw it. */
const dem = { at: (mx: number, my: number) => { const x = (mx + WORLD / 2 - at.tx * SIDE) * k, z = (WORLD / 2 - at.ty * SIDE - my) * k; return x > 900 ? 3 : x > 700 && z > 500 && z < 540 ? 2.7 : -1; } };
const build = async (tile: Drawn[], lod: 0 | 1 = 0) => (await buildChunk({ id: 1, z: 14, ...at, lod, k, e0: 0 }, { layers: decodeTile(encodeTile(tile)), nyc: null, ways: NOTHING, dem })).out;
/** How high one stands at a spot: the ground of the app and what lies over it. */
const stand = (o: ChunkOut, x: number, z: number) => {
  const gx = (x / o.size) * o.n, gz = (z / o.size) * o.n, i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j, r = o.n + 1, h = (a: number, b: number) => o.heights[b * r + a];
  const g = fx + fz <= 1 ? h(i, j) + (h(i + 1, j) - h(i, j)) * fx + (h(i, j + 1) - h(i, j)) * fz : h(i + 1, j + 1) + (h(i, j + 1) - h(i + 1, j + 1)) * (1 - fx) + (h(i + 1, j) - h(i + 1, j + 1)) * (1 - fz);
  let up = 0; const s = o.underfoot!.shapes; for (let q = 0; q < s.length; q += 9) { const xs = [s[q], s[q + 2], s[q + 4], s[q + 6]], zs = [s[q + 1], s[q + 3], s[q + 5], s[q + 7]]; if (x >= Math.min(...xs) && x <= Math.max(...xs) && z >= Math.min(...zs) && z <= Math.max(...zs)) up = Math.max(up, s[q + 8]); } return g + up;
};

test('a pier has a deck: one stands on it, a path lies on it, its lawn too, and beside it is the river', async () => {
  const o = await build([river, pier, path([890, 520], [720, 520]), path([950, 0], [950, size])]);
  for (const x of [705, 750, 800, 850, 890]) assert.ok(Math.abs(stand(o, x, 520) - 2.7) < 0.6, `at ${x}: ${stand(o, x, 520).toFixed(2)} m`);
  assert.ok(stand(o, 750, 560) < -1 && stand(o, 650, 520) < -1);
  const ways = o.edges.filter((e) => e.pts[0] < 895 && e.pts[1] > 500 && e.pts[1] < 540); assert.ok(ways.length); for (const e of ways) for (const y of e.ys) assert.ok(Math.abs(y - 2.8) < 0.15, `a path ${y.toFixed(2)} m high`);
  const p = o.ground.pos; let top = 0; for (let q = 0; q < p.length; q += 3) if (Math.abs(p[q + 1] - 2.7) < 0.01 && p[q] < 890 && p[q + 2] > 499 && p[q + 2] < 541) top++; assert.ok(top >= 2, 'its deck is drawn'); assert.ok(o.deck, 'with sides');
  assert.ok(Math.abs((await build([river, pier], 1)).ground.pos.reduce((m, v, q, a) => (q % 3 === 1 && a[q - 1] < 890 ? Math.max(m, v) : m), -9) - 2.7) < 0.05, 'from afar as well');
});
test('a pier that is cut out of the river already has straight edges and corners at its height as well', async () => {
  const cut: Drawn = { layer: 'water', props: { class: 'river' }, area: [...P(0, 0), ...P(900, 0), ...P(900, 498), ...P(698, 498), ...P(698, 542), ...P(900, 542), ...P(900, size), ...P(0, size)] };
  for (const lod of [0, 1] as const) { const o = await build([cut, pier], lod); assert.ok(o.deck); if (!lod) for (const [x, z] of [[701, 501], [701, 539], [760, 501], [890, 520]]) assert.ok(Math.abs(stand(o, x, z) - 2.7) < 0.6, `at ${x}, ${z}: ${stand(o, x, z).toFixed(2)} m`); }
  assert.ok(!(await build([cut])).deck, 'without a pier on the map all is as it was');
  // On land an outline of a pier is nothing.
  assert.ok(!(await build([river, { ...pier, area: box(1000, 500, 1200, 540) }])).deck);
});
test('a path out over the river without a pier stands on piles', async () => {
  const o = await build([river, path([950, 700], [905, 700], [600, 700]), path([950, 0], [950, size])]), e = o.edges.filter((w) => w.pts.some((v, q) => !(q % 2) && v < 850)); assert.ok(e.length);
  for (const w of e) w.ys.forEach((y, q) => { if (w.pts[q * 2] < 850) assert.ok(y > 1.9 && y < 2.6, `${y.toFixed(2)} m`); });
});
test('a square for people out over the river is a pier too', async () => {
  const square: Drawn = { layer: 'transportation', props: { class: 'path', subclass: 'pedestrian' }, area: box(700, 500, 910, 540) }, o = await build([river, square]);
  for (const x of [705, 800, 890]) assert.ok(Math.abs(stand(o, x, 520) - 2.7) < 0.6);
});
test('a house with a pool or a pond stands on the land around it, one out in the river on a deck', () => {
  const house = (x: number, z: number) => ({ bin: x, outlines: [[x - 10, z - 10, x + 10, z - 10, x + 10, z + 10, x - 10, z + 10]] }) as never, pools = [[100, 100, 30, 21], [500, 500, 300, 0]];
  const in_ = (x: number, z: number) => pools.find(([a, b, r]) => Math.hypot(x - a, z - b) < r);
  const p = new Piers({ layers: { extent: 4096, polys: {}, lines: {}, points: {} } as never, size: 1000, e0: 0, wet: (x, z) => !!in_(x, z), water: (x, z) => { const w = in_(x, z); return { level: w?.[3] ?? 0, tidal: w?.[3] === 0 }; }, ground: (x, z) => (Math.hypot(x - 100, z - 100) < 60 ? 22 : -1), spot: () => [-9, -9], houses: [house(100, 100), house(500, 500)], taken: () => false, scan: (rings, n, step, cb) => { const r = rings[0]; for (let j = Math.floor(r[1] / step); j * step < r[5]; j++) for (let i = Math.floor(r[0] / step); i * step < r[4]; i++) cb(i, j); } });
  assert.equal(p.carries(100, 100, 18), 22); assert.equal(p.at(100, 100), undefined, 'no deck in a pond'); assert.equal(p.at(500, 500), 1.4); assert.equal(p.carries(500, 500, -2.4), 1.4);
  let dried = 0; p.dry(() => dried++); assert.equal(dried, 1);
});
