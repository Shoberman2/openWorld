// A model that is an island of its own stands there once: nothing of the ground, the paths and the people that the map has in its place.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { WORLD, mercX, mercY } from '../frame.ts';
import { decodeTile } from '../mvt.ts';
import { buildChunk } from '../build/chunk.ts';
import { encodeTile, type Drawn } from '../build/fixture.ts';
import { inRing } from '../build/geo.ts';
import { HABITS } from '../build/nycThings.ts';
import { ISLANDS, MONUMENTS } from './monument-catalog.ts';
import { BRIDGES, PATHS, THEATER, bridgeTop, edgesOf, free, halfOf, islandPlants, islandTop, islandTrees, offPaths, onIsland } from './monument-island-plan.ts';

/** A city file with no city in it. */
const NOTHING = (() => { const head = new TextEncoder().encode(JSON.stringify({ v: 1, habits: [], strings: [], streams: [] })), u = new Uint8Array(4 + head.length); new DataView(u.buffer).setUint32(0, head.length, true); u.set(head, 4); return u.buffer; })();
const SIDE = WORLD / 2 ** 14, E = 4096;

// The engine looks at the page when it loads; this is all of a page it needs here.
const paint: unknown = new Proxy({}, { get: (_, k) => (k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => paint), set: () => true });
const page = { dataset: {}, style: {}, getContext: (kind: string) => (kind === '2d' ? paint : null), addEventListener() {}, removeEventListener() {}, append() {}, appendChild() {} };

for (const o of ISLANDS) {
  const k = Math.cos((o.lat * Math.PI) / 180), X = mercX(o.lon), Y = mercY(o.lat), tx = Math.floor((X + WORLD / 2) / SIDE), ty = Math.floor((WORLD / 2 - Y) / SIDE);
  const px = (X + WORLD / 2 - tx * SIDE) * k, pz = (WORLD / 2 - ty * SIDE - Y) * k, size = SIDE * k, shore = 108;
  /** A river with the hill the surveyors saw there, 19 m high, and the shore to the east. */
  const at = (mx: number, my: number) => { const e = (mx - X) * k, r = Math.hypot(e, (my - Y) * k); return e > shore ? 3 : r < 74 ? 19 - r * 0.2 : -1; };
  const P = (east: number, south: number) => [((px + east) / size) * E, ((pz + south) / size) * E], path = (...l: number[][]): Drawn => ({ layer: 'transportation', props: { class: 'path', subclass: 'footway' }, line: l.flatMap(([a, b]) => P(a, b)) });
  const [x1] = P(shore, 0), river: Drawn = { layer: 'water', props: { class: 'river' }, area: [0, 0, x1, 0, x1, E, 0, E] };
  const lawn: Drawn = { layer: 'landcover', props: { class: 'grass', subclass: 'park' }, area: [...P(-50, -50), ...P(50, -50), ...P(50, 50), ...P(-50, 50)] };

  for (const lod of [0, 1] as const) test(`${o.id}: no old land above the water, no old paths, nobody on them (detail ${lod})`, async () => {
    const { out } = await buildChunk({ id: 1, z: 14, tx, ty, lod, k, e0: 0 }, { layers: decodeTile(encodeTile([river, lawn, path([-40, 0], [40, 10]), path([30, -38], [42, -60], [106, -24]), path([shore + 15, -300], [shore + 15, 300])])), nyc: null, ways: NOTHING, dem: { at } });
    let seen = 0;
    for (let j = 0; j <= out.n; j++) for (let i = 0; i <= out.n; i++) { const r = Math.hypot((i / out.n) * size - px, (j / out.n) * size - pz); if (r > 80) continue; seen++; assert.ok(out.heights[j * (out.n + 1) + i] < 0.75, `${out.heights[j * (out.n + 1) + i]} m, ${r.toFixed(0)} m from the middle`); }
    assert.ok(seen > 3);
    // Whoever walks there walks on the model: on its hill or on its bridges, never on the river's bed.
    const top = BRIDGES.map(bridgeTop); let on = 0;
    for (const e of out.edges) for (let q = 0; q < e.pts.length; q += 2) {
      const x = e.pts[q] - px, z = e.pts[q + 1] - pz, y = e.ys[q / 2]; if (Math.hypot(x, z) > 80) continue; on++;
      assert.ok(onIsland(x, z) ? Math.abs(y - islandTop(x, z)) < 0.7 : top.some((t) => Math.abs(y - t(x, z)) < 0.2), `at ${x.toFixed(0)}, ${z.toFixed(0)} somebody walks ${y.toFixed(1)} m high`);
    }
    assert.equal(on > 100, lod === 0);
    // All of it hangs together, and with the shore.
    if (!lod) { const seen = new Set<string>(), todo = [out.edges.find((e) => e.pts.some((v, q) => !(q % 2) && Math.hypot(v - px, e.pts[q + 1] - pz) < 10))!.a]; while (todo.length) { const k = todo.pop()!; if (seen.has(k)) continue; seen.add(k); for (const e of out.edges) if (e.a === k) todo.push(e.b); else if (e.b === k) todo.push(e.a); } for (const e of out.edges) if (Math.hypot(e.pts[0] - px, e.pts[1] - pz) < 80) assert.ok(seen.has(e.a), 'a path apart from the others'); assert.ok([...seen].some((key) => key.includes(',')), 'nobody can come from the shore'); }
    if (!lod) assert.ok(out.edges.some((e) => e.walk), 'the walk along the shore is there');
const t = out.parks.trees; let planted = 0;
    for (let q = 0; q < t.length; q += 7) { const x = t[q] - px, z = t[q + 2] - pz; if (Math.hypot(x, z) > 80) continue; planted++; assert.ok(Math.abs(t[q + 1] - islandTop(x, z)) < 0.01 && offPaths(x, z) > 0.25, `a tree at ${x.toFixed(0)}, ${z.toFixed(0)}`); assert.ok(t[q + 5] >= 4 && t[q + 5] <= 8); }
    assert.ok(planted > 95 && planted < 120, `${planted} trees`);
  });
}

test('Little Island: its low lawns lie 3 to 8 m over the sea, its highest 19 m, its bridges end on the shore', async () => {
  Object.assign(globalThis, {
    location: { search: '', href: 'http://localhost/' }, window: globalThis, addEventListener() {}, localStorage: { getItem: () => null, setItem() {} },
    document: { documentElement: page, body: page, createElement: () => page, createElementNS: () => page, addEventListener() {}, querySelector: () => null, getElementById: () => null },
  });
  const l = MONUMENTS.filter((m) => m.id === 'littleisland'); assert.equal(l.length, 1); assert.equal(l[0].sea, 0, 'its heights are over the sea');
  const { littleIsland } = await import('./monuments-famous.ts'), { solidMat } = await import('./kit.ts'), b = littleIsland(), lawn = solidMat('fam-lawn', 0); let low = Infinity, high = 0, east = 0, end = 0;
  b.group.traverse((m) => {
    const mesh = m as unknown as { geometry?: { getAttribute(n: string): { count: number; getX(i: number): number; getY(i: number): number } }; material?: unknown }; if (!mesh.geometry) return;
    const p = mesh.geometry.getAttribute('position'), green = (mesh.material as unknown) === lawn;
    for (let i = 0; i < p.count; i++) { if (green) { low = Math.min(low, p.getY(i)); high = Math.max(high, p.getY(i)); } if (p.getX(i) > east) { east = p.getX(i); end = p.getY(i); } }
  });
  assert.ok(low > 3 && low < 8, `lowest lawn ${low.toFixed(1)}`); assert.ok(high > 17 && high < 20, `highest lawn ${high.toFixed(1)}`);
  assert.ok(east > 100 && end > 1 && end < 5, `a bridge ends ${east.toFixed(0)} m to the east, ${end.toFixed(1)} m over the sea`);
  // Something to stand on under every part of it.
  for (const [x, z] of [[0, 0], [-50, 10], [40, -10], [10, 40], [-10, -55]]) assert.ok(b.solids.some((s) => s.y1 > 3 && inRing(s.ring, x, z)), `nothing to stand on at ${x}, ${z}`);
});

test('Little Island: every path is one strip of one width, its joints closed and without spikes', () => {
  PATHS.forEach((l, i) => {
    const w = halfOf(i), { left, right } = edgesOf(l, w), n = l.length / 2; assert.equal(left.length, l.length); assert.equal(right.length, l.length);
    for (let q = 0; q < n; q++) { const d = Math.hypot(left[q * 2] - right[q * 2], left[q * 2 + 1] - right[q * 2 + 1]); assert.ok(d > w * 1.98 && d < w * 2.25, `path ${i}: ${d.toFixed(2)} m wide at ${l[q * 2].toFixed(0)}, ${l[q * 2 + 1].toFixed(0)}`); }
    for (let q = 1; q + 1 < n; q++) { const a = [l[q * 2] - l[q * 2 - 2], l[q * 2 + 1] - l[q * 2 - 1]], b = [l[q * 2 + 2] - l[q * 2], l[q * 2 + 3] - l[q * 2 + 1]]; assert.ok((a[0] * b[0] + a[1] * b[1]) / Math.hypot(...a) / Math.hypot(...b) > 0.8, `path ${i} has a corner at ${l[q * 2].toFixed(0)}, ${l[q * 2 + 1].toFixed(0)}`); }
  });
  const { shrubs, grasses } = islandPlants(); assert.ok(shrubs.length > 200 && shrubs.length < 900, `${shrubs.length} shrubs`);
  for (const [x, z] of [...shrubs, ...grasses]) { assert.ok(free(x, z, 0.3)); assert.ok(Math.hypot(x - THEATER[0], z - THEATER[1]) > THEATER[2]); }
});
test('Four Freedoms: the room is a closed square of 22 m on a floor that stands in the river, open to the south', async () => {
  const { fourFreedoms } = await import('./monuments-famous.ts'), b = fourFreedoms(), S = (a: number, c: number) => [-2.9 - 0.592 * a + 0.806 * c, -13.6 + 0.806 * a + 0.592 * c];
  const top = (x: number, z: number) => { let y = -99; for (const s of b.solids) { let o = false; const r = s.ring; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > z !== r[j + 1] > z && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) o = !o; if (o) y = Math.max(y, s.y1); } return y; };
  const at = (a: number, c: number) => top(...(S(a, c) as [number, number]));
  for (let a = 1; a < 17; a += 2) { assert.equal(at(a, 11), 0, `no floor ${a} m in`); assert.ok(at(a, 0.9) > 3.5 && at(a, 21.1) > 3.5, 'no wall'); }
  assert.ok(at(21, 11) === -1 && at(23, 11) === -99 && at(0.9, 3) > 3.5 && at(0.9, 19) > 3.5 && at(0.9, 11) === 0);
});

test('Little Island: its own trees stand on it, and not those of the laser scan as well', async (t) => {
  const o = ISLANDS[0], s = WORLD / 2 ** 14, tx = Math.floor((mercX(o.lon) + WORLD / 2) / s), ty = Math.floor((WORLD / 2 - mercY(o.lat)) / s), k = Math.cos((o.lat * Math.PI) / 180);
  const read = (kind: string) => { const f = new URL(`../../../public/nyc/${tx}/${ty}.${kind}`, import.meta.url); if (!existsSync(f)) return null; const g = gunzipSync(readFileSync(f)); return g.buffer.slice(g.byteOffset, g.byteOffset + g.byteLength) as ArrayBuffer; };
  const nyc = read('nyc'), ways = read('way'); if (!nyc || !ways) { t.skip('no tiles here'); return; }
  const x = (mercX(o.lon) + WORLD / 2 - tx * s) * k, z = (WORLD / 2 - ty * s - mercY(o.lat)) * k, own = islandTrees(HABITS).length;
  for (const lod of [0, 1] as const) {
    const { out } = await buildChunk({ id: 1, z: 14, tx, ty, lod, k, e0: 0 }, { layers: decodeTile(encodeTile([])), nyc: nyc.slice(0), ways: ways.slice(0), dem: { at: () => 2 } }), l = out.parks.trees; let on = 0;
    for (let q = 0; q < l.length; q += 7) if (Math.hypot(l[q] - x, l[q + 2] - z) < o.r) on++;
    assert.equal(on, own, `${on} trees on the island seen from ${lod ? 'afar' : 'near'}`);
  }
});
