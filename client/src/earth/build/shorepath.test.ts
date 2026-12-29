import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isDeepStrictEqual } from 'node:util';
import { demFor } from '../dem.ts';
import { WORLD } from '../frame.ts';
import { buildChunk } from './chunk.ts';
import { TILE, encodeTile, type Drawn } from './fixture.ts';
import type { ChunkOut } from './types.ts';

// Land that rises to the east and to the south, 2 to 12 m above the sea, and a sea floor 8 m down in the tiles of `DEEP`.
const E = 4096, M = 64, SIDE = WORLD / 2 ** 14, DEEP = TILE.tx + 8;
const land = (tx: number, ty: number, x: number, y: number) => (tx + x / E > DEEP - 1 ? -8 : 2 + (tx - TILE.tx + x / E) * 3 + (ty - TILE.ty + y / E) * 2);

// The terrain comes as pictures, which Node cannot read: these answer for them once, and stay in the terrain's own cache.
const g = globalThis as Record<string, unknown>, n = 256;
async function load(tx: number) {
  const real = [globalThis.fetch, g.createImageBitmap, g.OffscreenCanvas];
  g.fetch = async (url: string) => new Response(String(url).split('/dem/')[1]);
  g.createImageBitmap = async (b: Blob) => ({ width: n, name: await b.text(), close() {} });
  g.OffscreenCanvas = class {
    getContext() {
      let name = '';
      return { drawImage: (b: { name: string }) => { name = b.name; }, getImageData: () => {
        const [z, x, y] = name.split('/').map(Number), k = 2 ** (14 - z), data = new Uint8ClampedArray(n * n * 4);
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
          const v = Math.round((land((x + (i + 0.5) / n) * k, (y + (j + 0.5) / n) * k, 0, 0) + 32768) * 256);
          data.set([v >> 16, (v >> 8) & 255, v & 255, 255], (j * n + i) * 4);
        }
        return { data };
      } };
    }
  };
  const mx = tx * SIDE - WORLD / 2, my = WORLD / 2 - TILE.ty * SIDE;
  try { await demFor(13, mx - SIDE * 0.1, my - SIDE * 2.1, mx + SIDE * 2.1, my + SIDE * 0.1); }
  finally { [g.fetch, g.createImageBitmap, g.OffscreenCanvas] = real; }
}
await load(TILE.tx);
await load(DEEP);

async function build(features: Drawn[], at: { tx: number; ty: number }): Promise<ChunkOut> {
  const data = encodeTile(features), real = globalThis.fetch;
  globalThis.fetch = (async (url: string) => (String(url).includes('/v/') ? new Response(data.slice(0)) : new Response(null, { status: 204 }))) as typeof fetch;
  try { return (await buildChunk({ id: 1, z: 14, ...at, lod: 0, k: Math.cos((40.59 * Math.PI) / 180), e0: 0 })).out; }
  finally { globalThis.fetch = real; }
}

const way = (line: number[], props: Drawn['props'] = {}): Drawn => ({ layer: 'transportation', props: { class: 'path', subclass: 'footway', ...props }, line });
const water = (x0: number, y0: number, x1: number, y1: number, cls = 'ocean'): Drawn => ({ layer: 'water', props: { class: cls }, area: [x0, y0, x1, y0, x1, y1, x0, y1] });
const key = (at: { tx: number; ty: number }, x: number, y: number) => `${(at.tx * E + x) * 2},${(at.ty * E + y) * 2}`;
/** How high each way that ends at a point stands there. */
const ends = (o: ChunkOut, k: string, drive = false) => o.edges.filter((e) => e.drive === drive).flatMap((e) => [...(e.a === k ? [e.ys[0]] : []), ...(e.b === k ? [e.ys.at(-1)!] : [])]);
const near = (a: number, b: number, off = 0.03) => assert.ok(Math.abs(a - b) < off, `${a} is not ${b}`);
/** The drawn ground at the grid point nearest to a spot. */
const drawn = (o: ChunkOut, x: number, y: number) => o.heights[Math.round((y / E) * o.n) * (o.n + 1) + Math.round((x / E) * o.n)];

for (const south of [false, true]) for (const cls of ['ocean', 'river', 'lake']) test(`a path on the ${cls} runs on at one height, above the water, over the ${south ? 'south' : 'east'} edge of a tile`, async () => {
  // Drawn along the east edge; for the south edge the map is turned over its diagonal.
  const turn = (l: number[]) => (south ? l.map((_, i) => l[i ^ 1]) : l), next = south ? { tx: TILE.tx, ty: TILE.ty + 1 } : { tx: TILE.tx + 1, ty: TILE.ty };
  const seen = (off: number) => {
    // The water reaches farther into the next tile than into this one, so a river's level is not the same in both. One path is well out on it, one by the shore.
    const [x0, y0, x1, y1] = turn([Math.max(-M, E - 900 - off), 1000, Math.min(E + M, E + 2500 - off), 1500]);
    return [water(x0, y0, x1, y1, cls), ...[1200, 1505].map((y) => way(turn([E - 300 - off, y, E + 300 - off, y])))];
  };
  const tiles = [await build(seen(0), TILE), await build(seen(E), next)];
  for (const y of [1200, 1505]) {
    const [x0, z0] = turn([E, y]), [a, b] = tiles.map((o) => ends(o, key(TILE, x0, z0)));
    assert.deepEqual([a.length, b.length], [1, 1]);
    near(a[0], b[0]);
    near(a[0], land(TILE.tx, TILE.ty, x0, z0) + 0.1);
  }
  // The bed itself is dug as before.
  const [x, z] = turn([E - 300, 1200]);
  if (cls === 'ocean') near(drawn(tiles[0], x, z), -2.4);
  else assert.ok(drawn(tiles[0], x, z) < land(TILE.tx, TILE.ty, x, z) - 1);
});

test('where the map has the sea floor, a path over the sea stays above the water, the same in both tiles', async () => {
  const at = { tx: DEEP, ty: TILE.ty }, next = { tx: DEEP, ty: TILE.ty + 1 };
  const tiles = [await build([water(-M, 2000, E + M, E + M), way([900, E - 400, 900, E + M])], at), await build([water(-M, -M, E + M, 1000), way([900, -M, 900, 400])], next)];
  for (const o of tiles) {
    near(ends(o, key(next, 900, 0))[0], 0.6);
    for (const e of o.edges) for (const y of e.ys) near(y, 0.6);
    near(drawn(o, 900, o === tiles[0] ? E - 200 : 200), -8);
  }
});

test('a path that crosses a street by the water meets it, and is back on the land a few meters on', async () => {
  const sea = water(1000, 1000, 2000, 2000), street = way([500, 1500, 1500, 1500, 2500, 1500], { class: 'secondary', subclass: '' });
  const alone = await build([sea, street], TILE);
  // With a point the two share, and without one.
  for (const line of [[1500, 1300, 1500, 1500, 1500, 1700], [1500, 1300, 1500, 1700]]) {
    const o = await build([sea, street, way(line)], TILE), shared = line.length === 6, k = key(TILE, 1500, 1500);
    if (shared) { const [road] = ends(o, k, true); near(road, -2.3); for (const y of ends(o, k)) near(y, road, 1e-6); }
    for (const e of o.edges.filter((e) => !e.drive)) for (let q = 0; q < e.ys.length; q++) {
      const x = e.pts[q * 2], z = e.pts[q * 2 + 1], off = Math.abs(z - (1500 / E) * o.size);
      if (off < 6) near(e.ys[q], -2.3); // the street is 12 m wide
      if (off > 18.1) near(e.ys[q], land(TILE.tx, TILE.ty, (x / o.size) * E, (z / o.size) * E) + 0.1);
    }
    // The street, the ground and the water are as they are without the path.
    assert.deepEqual([...new Set(o.edges.filter((e) => e.drive).flatMap((e) => e.ys))], [...new Set(alone.edges.flatMap((e) => e.ys))]);
    // (A point they share splits the street there, which adds a round piece of asphalt.)
    for (const part of ['heights', 'wet', 'water', 'shore', ...(shared ? [] : ['road' as const])] as const) assert.ok(isDeepStrictEqual(o[part], alone[part]), part);
  }
});

test('a footbridge that lands on a pier ends as high as the path there', async () => {
  const o = await build([water(1000, 1000, 2000, 2000), way([700, 1500, 1500, 1500], { brunnel: 'bridge', layer: 1 }), way([1500, 1500, 1800, 1500])], TILE);
  const ys = ends(o, key(TILE, 1500, 1500));
  assert.equal(ys.length, 2);
  for (const y of ys) near(y, land(TILE.tx, TILE.ty, 1500, 1500) + 0.1);
});

test('away from the water a path lies on the ground as it is drawn', async () => {
  const path = way([200, 3000, 900, 3500]);
  const [dry, wet] = [await build([path], TILE), await build([path, water(3000, 200, 3900, 900)], TILE)];
  assert.deepEqual(wet.edges[0].ys, dry.edges[0].ys);
  assert.deepEqual(wet.walk, dry.walk);
  near(dry.edges[0].ys[0], land(TILE.tx, TILE.ty, 200, 3000) + 0.1);
});
