import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Poly, PolyFeature } from '../mvt.ts';
import { coveredOutlines } from './buildingData.ts';
import { TILE, buildTile, type Drawn } from './fixture.ts';
import { boxOf, buildingKey, marginOf, ownPart, share, type Box } from './seam.ts';

const E = 4096, M = 64;
const box = (x0: number, y0: number, x1: number, y1: number) => [x0, y0, x1, y0, x1, y1, x0, y1];
const house = (ring: number[], more: Partial<Drawn> = {}): Drawn => ({ layer: 'building', props: { render_height: 20, render_min_height: 0 }, area: ring, ...more });
/** What a tile starting at `ox` sees of a building that runs from x0 to x1 in one row of tiles. */
const seen = (x0: number, x1: number, ox: number): Box => [Math.max(-M, x0 - ox), 100, Math.min(E + M, x1 - ox), 200];

test('a building across a tile edge is drawn once, however far it reaches', () => {
  for (let x0 = E - 200; x0 < E; x0 += 7) for (const x1 of [E + 3, E + 40, E + 61, E + 62, E + 63, E + 64, E + 65, E + 120, E + 300]) {
    const parts = [0, E].map((ox) => {
      const b = seen(x0, x1, ox), s = share(b, E, M);
      if (s === 'none') return 0;
      return s === 'whole' ? x1 - x0 : Math.min(E, b[2]) - Math.max(0, b[0]);
    });
    assert.equal(parts[0] + parts[1], x1 - x0, `${x0}..${x1}: ${parts}`);
  }
});

test('one inside the tile is whole, one in the next tile is not drawn, and corners are cut on both axes', () => {
  assert.equal(share([10, 10, 200, 200], E, M), 'whole');
  assert.equal(share([-60, 10, -5, 60], E, M), 'none');
  assert.deepEqual(share([-M, -M, 300, 300], E, M), { x: true, y: true });
  assert.deepEqual(share([-M, 20, 300, 300], E, M), { x: true, y: false });
  const part = boxOf(ownPart(box(-M, -M, 300, 300), E, { x: true, y: true }));
  assert.deepEqual(part, [0, 0, 300, 300]);
  assert.deepEqual(boxOf(ownPart(box(-20, 20, 300, 300), E, { x: false, y: true })), [-20, 20, 300, 300]);
});

test('the margin is the building layer’s own, and never less than every such layer has', () => {
  assert.equal(marginOf([[-64, 0, 10, 10]], E), 64);
  assert.equal(marginOf([[5, 5, 10, 10]], E), 64);
  assert.equal(marginOf([[-3000, 0, 10, 10]], E), 128);
});

test('every building has a number of its own, the same as before for the first outlines of a feature', () => {
  const all = new Set<number>();
  for (const id of [1, 2, 3, 14_000_000_001]) for (let pi = 0; pi < 400; pi++) all.add(buildingKey(id, pi));
  assert.equal(all.size, 1600);
  assert.equal(buildingKey(77, 3), 77 * 16 + 3);
  assert.ok(Math.max(...all) < Number.MAX_SAFE_INTEGER);
});

test('two tiles share a long building: each draws its own half, and the halves meet at the edge', async () => {
  // 400 units either side of the edge: neither tile sees all of it.
  const west = await buildTile([house(box(E - 400, 1000, E + M, 1200), { id: 9 })]);
  const east = await buildTile([house(box(-M, 1000, 400, 1200), { id: 9 })], { tx: TILE.tx + 1 });
  const [w] = west.footprints, [e] = east.footprints;
  assert.equal(west.footprints.length + east.footprints.length, 2);
  const xs = (ring: number[]) => ring.filter((_, i) => i % 2 === 0);
  assert.ok(Math.abs(Math.max(...xs(w.ring)) - west.size) < 1e-6);
  assert.ok(Math.abs(Math.min(...xs(e.ring))) < 1e-6);
  assert.ok(Math.abs(w.area - e.area) < 1);
  assert.equal(w.color, e.color);
  assert.equal(w.glass, e.glass);
});

test('a small building across the edge stays in one piece', async () => {
  const west = await buildTile([house(box(E - 50, 1000, E + 20, 1060))]);
  const east = await buildTile([house(box(-50, 1000, 20, 1060))], { tx: TILE.tx + 1 });
  assert.deepEqual([west.footprints.length, east.footprints.length], [1, 0]);
});

test('merged buildings can be told apart: hiding one hides only that one', async () => {
  const row = Array.from({ length: 40 }, (_, i) => box(100 + i * 90, 1000, 160 + i * 90, 1080));
  const out = await buildTile([house(row[0], { more: row.slice(1) })]);
  assert.equal(out.footprints.length, 40);
  assert.equal(new Set(out.footprints.map((f) => f.key)).size, 40);
});

const feature = (id: number, props: PolyFeature['props'], ...polys: Poly[]): PolyFeature => ({ id, props, polys });

test('an outline inside another of the same height is out of sight; a taller part, a courtyard house and a bridge room stay', () => {
  const block = [box(0, 0, 200, 200)], same = [box(20, 20, 80, 80)], tower = [box(100, 100, 150, 150)];
  const court: Poly = [box(300, 0, 500, 200), [350, 50, 350, 150, 450, 150, 450, 50]], inCourt = [box(370, 70, 430, 130)];
  const covered = coveredOutlines([
    feature(1, { render_height: 30 }, block), feature(2, { render_height: 30 }, same), feature(3, { render_height: 60 }, tower),
    feature(4, { render_height: 30 }, court), feature(5, { render_height: 20 }, inCourt),
    feature(6, { render_height: 40, render_min_height: 12 }, [box(600, 0, 700, 100)]), feature(7, { render_height: 10 }, [box(620, 20, 660, 60)]),
  ]);
  assert.deepEqual([...covered], [same]);
});

test('an outline out of sight keeps its place on record, with nothing drawn for it', async () => {
  const plain = await buildTile([house(box(1000, 1000, 1200, 1200))]);
  const both = await buildTile([house(box(1000, 1000, 1200, 1200)), house(box(1000, 1000, 1060, 1060))]);
  assert.deepEqual(both.footprints.map((f) => f.count > 0), [true, false]);
  assert.ok(plain.stats.verts > 0);
  assert.equal(both.stats.verts, plain.stats.verts);
  assert.equal(both.stats.buildings, 1);
});

test('the same outline twice is drawn once, in the color the map gives it', () => {
  const plain = [box(0, 0, 100, 100)], painted = [box(0, 0, 100, 100)];
  assert.deepEqual([...coveredOutlines([feature(1, { render_height: 9 }, plain), feature(2, { render_height: 9, colour: 'red' }, painted)])], [plain]);
  assert.deepEqual([...coveredOutlines([feature(1, { render_height: 9, hide_3d: true }, plain), feature(2, { render_height: 9 }, painted)])], []);
});
