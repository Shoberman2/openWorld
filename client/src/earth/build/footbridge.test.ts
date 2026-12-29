import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Props } from '../mvt.ts';
import { TILE, buildTile, type Drawn } from './fixture.ts';
import type { ChunkOut } from './types.ts';

const E = 4096;
/** A way on the map around the edge between two tiles: `line` in units of the first tile, which the second one sees `E` further along. */
type Mapped = { line: number[]; props: Props };
const path = (line: number[], props: Props = {}): Mapped => ({ line, props: { class: 'path', subclass: 'footway', ...props } });
const over = (line: number[], layer = 1, props: Props = {}) => path(line, { brunnel: 'bridge', layer, ...props });
const steps = (line: number[]) => path(line, { subclass: 'steps', brunnel: 'bridge' });

/** Two tiles side by side (or one south of the other), and how high the walking ways of each stand at a point on the edge between them. */
async function pair(ways: Mapped[], south = false) {
  const seen = (off: number): Drawn[] => ways.map(({ line, props }) => ({ layer: 'transportation', props, line: line.map((_, i) => (south ? line[i ^ 1] : line[i]) - ((i % 2 === 1) === south ? off : 0)) }));
  const tiles = [await buildTile(seen(0)), await buildTile(seen(E), south ? { ty: TILE.ty + 1 } : { tx: TILE.tx + 1 })];
  const key = (x: number, y: number) => (south ? `${(TILE.tx * E + y) * 2},${(TILE.ty * E + x) * 2}` : `${(TILE.tx * E + x) * 2},${(TILE.ty * E + y) * 2}`);
  const at = (o: ChunkOut, k: string) => o.edges.filter((e) => !e.drive).flatMap((e) => [...(e.a === k ? [e.ys[0]] : []), ...(e.b === k ? [e.ys.at(-1)!] : [])]).map((y) => +y.toFixed(2));
  return { tiles, at: (x: number, y: number) => tiles.map((o) => at(o, key(x, y))) };
}

for (const south of [false, true]) {
  const where = south ? 'south' : 'east';

  test(`a footbridge with a point right on the ${where} edge stands as high on both sides of it`, async () => {
    for (const oneway of [0, 1, -1]) {
      // A landing a few meters long (New York, by the FDR Drive), a long bridge, and the same with no point on the edge.
      const landing = await pair([over([E - 3, 2577, E, 2579, E + 6, 2590], 1, { oneway }), path([E + 6, 2590, E + 90, 2590])], south);
      assert.deepEqual(landing.at(E, 2579), [[6.6], [6.6]]);
      for (const line of [[E - 300, 900, E, 900, E + 300, 900], [E - 300, 900, E + 300, 900], [E + 300, 900, E, 900, E - 300, 900]]) assert.deepEqual((await pair([over(line, 1, { oneway })], south)).at(E, 900), [[6.6], [6.6]]);
      assert.deepEqual((await pair([over([E - 300, 900, E, 900, E + 300, 900], 2, { oneway })], south)).at(E, 900), [[13.1], [13.1]]);
    }
  });

  test(`a stair or a footbridge that ends on the ${where} edge comes down to the path there`, async () => {
    // The path runs on through both tiles, the stair is all in one.
    const ground = path([E + 14, 3557, E, 3175, E - 7, 3068]);
    for (const line of [[E, 3175, E - 1, 3143], [E - 1, 3143, E, 3175], [E, 3175, E + 1, 3143], [E + 60, 3175, E, 3175]]) for (const way of [steps(line), over(line)]) {
      const p = await pair([ground, way], south), [w, e] = p.at(E, 3175);
      assert.ok(w.length && e.length && w.length + e.length === 3);
      assert.ok([...w, ...e].every((y) => y === 0.1), `${line}: ${w} | ${e}`);
    }
  });

  test(`a footbridge in two parts that meet on the ${where} edge goes on, and so does a stair up to it`, async () => {
    const west = [E - 200, 700, E, 700], east = [E, 700, E + 200, 700];
    assert.deepEqual((await pair([over(west), over(east)], south)).at(E, 700), [[6.6], [6.6]]);
    assert.deepEqual((await pair([over(west), over(east, 2)], south)).at(E, 700), [[13.1], [13.1]]);
    assert.deepEqual((await pair([steps(west), over(east)], south)).at(E, 700), [[6.6], [6.6]]);
    assert.deepEqual((await pair([over([E - 200, 700, E, 700, E + 200, 700]), steps([E, 700, E - 40, 640])], south)).at(E, 700), [[6.6, 6.6], [6.6]]);
    // Along the edge itself: both tiles have that stretch.
    const p = await pair([over([E - 200, 700, E, 700, E, 760]), steps([E, 760, E + 40, 800])], south);
    assert.deepEqual(p.at(E, 760), [[6.6], [6.6, 6.6]]);
  });

  test(`near the ${where} edge a way keeps to its own level: the bridge over, the path and the street under it`, async () => {
    // One and two meters (2 and 4 units) this side of the edge the bridge ends in its own tile, on the ground.
    for (const short of [2, 4]) {
      const p = await pair([over([E - 200, 700, E - short, 700]), path([E - short, 700, E + 200, 700])], south);
      assert.deepEqual(p.at(E, 700), [[0.1], [0.1]]);
      assert.deepEqual(p.at(E - short, 700)[0], [0.1, 0.1]);
    }
    const street: Mapped = { line: [E - 300, 702, E + 300, 702], props: { class: 'secondary' } };
    const p = await pair([over([E - 300, 700, E, 700, E + 300, 700]), path([E - 300, 699, E + 300, 699]), street], south);
    assert.deepEqual([p.at(E, 700), p.at(E, 699)], [[[6.6], [6.6]], [[0.1], [0.1]]]);
    for (const o of p.tiles) assert.ok(o.edges.filter((e) => e.drive).every((e) => e.ys.every((y) => Math.abs(y - 0.1) < 1e-6)));
  });
}

test('in a tile that shows nothing past its edge, a footbridge up to the edge goes on as before', async () => {
  const [edge] = (await buildTile([{ layer: 'transportation', ...over([E - 300, 900, E, 900]) }])).edges;
  assert.ok(Math.abs(Math.max(edge.ys[0], edge.ys.at(-1)!) - 6.6) < 1e-6);
});
