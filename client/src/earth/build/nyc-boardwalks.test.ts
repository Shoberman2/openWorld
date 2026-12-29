// The boardwalks lie as high as measured, on both sides of a tile's edge, on posts; ways go on and off them without a step. And what ends over
// the water (a ferry's catwalks, a landing's gangway) stands on timber just over it, while a real footbridge stays one.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WORLD } from '../frame.ts';
import { decodeTile } from '../mvt.ts';
import { buildChunk } from './chunk.ts';
import { encodeTile, type Drawn } from './fixture.ts';
import { Buf } from './geo.ts';
import { boardwalks } from './nyc-boardwalks.ts';

const E = 4096, K = Math.cos((40.7 * Math.PI) / 180), SIDE = (WORLD / 2 ** 14) * K, S = SIDE / E;
const tileAt = (lat: number, lon: number) => { const n = 2 ** 14, s = Math.sin((lat * Math.PI) / 180), x = ((lon + 180) / 360) * n, y = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n; return { tx: Math.floor(x), ty: Math.floor(y), x: (x % 1) * SIDE, z: (y % 1) * SIDE }; };
const CONEY = tileAt(40.573, -73.979), job = (tx: number, ty: number) => ({ z: 14, tx, ty, k: K, e0: 0 });
function drawn(tx: number, ty: number, ground = 2) {
  const walk = new Buf(), rest = new Buf(), b = boardwalks(job(tx, ty)); b.draw({ size: SIDE, hAt: () => ground, walk, buf: () => rest }, []);
  return { b, pos: walk.pos.read(), uv: walk.uv.read(), idx: walk.idx.read(), posts: rest.pos.read() };
}

test('the boardwalk of Coney Island is a wooden deck about two meters over the sand, on posts', () => {
  const { pos, uv, idx, posts } = drawn(CONEY.tx, CONEY.ty);
  let area = 0, low = Infinity;
  for (let i = 0; i < pos.length; i += 3) { assert.ok(pos[i + 1] > 3.8 && pos[i + 1] < 5.3, `${pos[i + 1]}`); assert.ok(uv[(i / 3) * 2] >= 20000, 'planks, and no sidewalk (nycWays.ts lays those at 1,000 to 8,000)'); }
  for (let i = 0; i < idx.length; i += 3) { const [a, b, c] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3], up = (pos[c] - pos[a]) * (pos[b + 2] - pos[a + 2]) - (pos[b] - pos[a]) * (pos[c + 2] - pos[a + 2]); assert.ok(up >= -1e-3, 'it looks up'); area += up / 2; }
  assert.ok(area > 20000, `${area.toFixed(0)} square meters`);
  for (let i = 1; i < posts.length; i += 3) low = Math.min(low, posts[i]);
  assert.ok(low < 2 && low > 1, 'the posts stand in the sand');
});

test('it goes on over the edge of a tile: same place, same height, same planks', () => {
  const a = drawn(CONEY.tx, CONEY.ty), b = drawn(CONEY.tx + 1, CONEY.ty), edge = (d: typeof a, x: number) => { const out: number[][] = []; for (let i = 0; i < d.pos.length; i += 3) if (Math.abs(d.pos[i] - x) < 0.02) out.push([d.pos[i + 2], d.pos[i + 1], d.uv[(i / 3) * 2], d.uv[(i / 3) * 2 + 1]]); return out.sort((p, q) => p[0] - q[0]); };
  const l = edge(a, SIDE), r = edge(b, 0), apart = (p: number, q: number, by: number) => { const d = (((p - q) % by) + by) % by; return Math.min(d, by - d); };
  assert.ok(l.length > 1); assert.equal(l.length, r.length);
  l.forEach((p, i) => { assert.ok(Math.abs(p[0] - r[i][0]) < 0.05 && Math.abs(p[1] - r[i][1]) < 0.02, `${p} and ${r[i]}`); assert.ok(apart(p[2], r[i][2], 6.1) < 0.05 && apart(p[3], r[i][3], 0.198) < 0.03, 'the planks'); });
});

const NOTHING = (() => { const head = new TextEncoder().encode(JSON.stringify({ v: 1, habits: [], strings: [], streams: [] })), u = new Uint8Array(4 + head.length); new DataView(u.buffer).setUint32(0, head.length, true); u.set(head, 4); return u.buffer; })();
async function city(features: Drawn[], ground: number, at = { tx: CONEY.tx, ty: CONEY.ty }) {
  return (await buildChunk({ id: 1, lod: 0, ...job(at.tx, at.ty) }, { layers: decodeTile(encodeTile(features)), nyc: null, ways: NOTHING, dem: { at: () => ground } })).out;
}
const way = (line: number[], props: Drawn['props'] = {}): Drawn => ({ layer: 'transportation', props: { class: 'path', subclass: 'footway', ...props }, line: line.map(Math.round) });
/** The biggest step between ways that meet. */
function step(o: Awaited<ReturnType<typeof city>>) {
  const at = new Map<string, number[]>(); for (const e of o.edges) for (const [k, y] of [[e.a, e.ys[0]], [e.b, e.ys.at(-1)!]] as const) at.set(k, [...(at.get(k) ?? []), y]);
  return Math.max(...[...at.values()].map((y) => Math.max(...y) - Math.min(...y)));
}

test('a walk on the boardwalk lies on its deck, and a path from it comes down to the ground without a step', async () => {
  const b = boardwalks(job(CONEY.tx, CONEY.ty)), { x, z } = CONEY, c = b.cut([x, z - 90, x, z + 90]); assert.equal(c.length, 3, 'onto it and off again');
  const mid = c[1].pts, north = mid[1], here = [x, (mid[1] + mid.at(-1)!) / 2], deck = c[1].y!(here[0], here[1]).y;
  const o = await city([way([x - 60, here[1], x, here[1], x + 60, here[1]].map((v) => v / S)), way([x, here[1], x, north - 80].map((v) => v / S))], 2.5);
  const walk = o.edges.filter((e) => !e.drive); assert.ok(walk.length >= 3); assert.ok(step(o) < 0.05, `a step of ${step(o).toFixed(2)} m`);
  const ys = walk.flatMap((e) => e.ys); assert.ok(Math.abs(Math.max(...ys) - deck) < 0.5, `${Math.max(...ys)} on a deck at ${deck}`); assert.ok(Math.min(...ys) < 2.5 + 0.4, `down at ${Math.min(...ys)}`);
});

const SEA: Drawn = { layer: 'water', props: { class: 'ocean' }, area: [1000, 0, E, 0, E, E, 1000, E] }, PLAIN = { tx: 4829, ty: 6167 };
test('a catwalk beside a ferry berth stands on timber just over the water, and begins where the path at its shore is', async () => {
  const o = await city([SEA, way([500, 2000, 980, 2000]), way([980, 2000, 1300, 2000], { brunnel: 'bridge', layer: 1 }), way([1300, 2000, 1500, 2050], { brunnel: 'bridge', layer: 1 })], 3, PLAIN);
  const over = o.edges.filter((e) => e.bridge).flatMap((e) => e.ys); assert.ok(over.length); assert.ok(Math.min(...over) > 1.8 && Math.min(...over) < 2.6, `${Math.min(...over)}`); assert.ok(Math.max(...over) < 3.5, `${Math.max(...over)} is no viaduct`); assert.ok(step(o) < 0.05);
});

test('a pier drawn as a line is a way over the water', async () => {
  const o = await city([SEA, way([980, 1000, 1500, 1000], { class: 'pier', subclass: 'pier' })], 3, PLAIN), ys = o.edges.flatMap((e) => e.ys);
  assert.ok(ys.length && Math.min(...ys) > 1.8 && Math.max(...ys) < 3.5, `${ys}`);
});

test('a footbridge from shore to shore stays a footbridge', async () => {
  const pond: Drawn = { layer: 'water', props: { class: 'lake' }, area: [1000, 0, 1200, 0, 1200, E, 1000, E] };
  const o = await city([pond, way([500, 2000, 950, 2000]), way([950, 2000, 1250, 2000], { brunnel: 'bridge', layer: 1 }), way([1250, 2000, 1700, 2000])], 3, PLAIN), up = o.edges.filter((e) => e.bridge);
  assert.ok(up.length); assert.ok(Math.min(...up.flatMap((e) => e.ys)) > 2.9, 'not down at the water');
});
