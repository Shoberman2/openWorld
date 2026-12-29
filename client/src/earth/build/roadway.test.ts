import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WORLD } from '../frame.ts';
import { buildTile, type Drawn } from './fixture.ts';
import { Roadway, fitSideBySide } from './roadway.ts';
import type { ChunkOut } from './types.ts';

const street = (line: number[], props: Drawn['props'] = {}): Drawn => ({ layer: 'transportation', props: { class: 'secondary', oneway: 1, ...props }, line });
/** Meters to a tile unit where the made-up tiles are. */
const S = (WORLD / 2 ** 14 / 4096) * Math.cos((40.59 * Math.PI) / 180);

/** What stands in a roadway of this tile, and how many samples of raised sidewalk lie on one. */
function inTheRoad(o: ChunkOut) {
  const r = new Roadway();
  o.edges.forEach((e, i) => { if (e.drive && !e.bridge) r.add(e.pts, e.width, i); });
  const count = (list: Float32Array, step: number, skip: (i: number) => boolean = () => false) => {
    let n = 0;
    for (let i = 0; i < list.length; i += step) if (!skip(i) && r.depth(list[i], list[i + 2]) > 0.3) n++;
    return n;
  };
  let walk = 0;
  const { shapes } = o.underfoot!;
  for (let i = 0; i < shapes.length; i += 9) {
    // (Not the road itself, nor the flat paving under it and beside it: only what is raised. Its middle.)
    const [ax, az, bx, bz, cx, cz, dx, dz, high] = shapes.subarray(i, i + 9);
    if (high > 0.2 && r.depth((ax + bx + cx + dx) / 4, (az + bz + cz + dz) / 4) > 0.3) walk++;
  }
  // Manholes (3) belong in the road.
  return { lamps: count(o.lamps, 4), trees: count(o.parks.trees, 7), poles: count(o.poles, 6), props: count(o.props, 5, (i) => o.props[i + 4] === 3), walk };
}
const NOTHING = { lamps: 0, trees: 0, poles: 0, props: 0, walk: 0 };

test('how deep in a roadway a spot is, whichever stretch it is by', () => {
  const r = new Roadway();
  r.add([0, 0, 100, 0], 8, 1);
  r.add([-50, 60, -50, 160], 6, 2);
  assert.equal(r.depth(50, 1), 3);
  assert.equal(r.depth(50, 4.5), 0);
  assert.equal(r.depth(-49, 100), 2);
  assert.equal(r.depth(50, 1, 1), 0);
  assert.equal(r.depth(5000, 5000), 0);
});

test('two halves of a divided road share the distance between them; a road on its own keeps its width', () => {
  const half = (z: number, more = {}) => ({ pts: [0, z, 400, z], width: 9, lanes: 3, oneway: true, ...more });
  const a = half(0), b = half(6), alone = half(100), crossing = { ...half(0), pts: [200, -200, 200, 200] };
  const fit = fitSideBySide([a, b, alone, crossing]);
  assert.deepEqual([...fit.keys()], [a, b]);
  assert.ok(Math.abs(fit.get(a)!.width - 6) < 1e-6);
  assert.equal(fit.get(a)!.lanes, 2);
  // A slip road beside the last stretch of a street: the street stays as it is.
  const long = half(0), slip = { ...half(5), pts: [300, 5, 400, 5] };
  assert.deepEqual([...fitSideBySide([long, slip]).keys()], [slip]);
  // Never too narrow for the cars it carries.
  const [oneWay] = fitSideBySide([half(0), half(2.5)]).values();
  assert.deepEqual(oneWay, { width: 3.2, lanes: 1 });
  const [twoWay] = fitSideBySide([half(0, { oneway: false }), half(3)]).values();
  assert.equal(twoWay.width, 5.5);
});

test('nothing put beside one half of a divided avenue stands in the other', async () => {
  const gap = 7 / S; // meters between the two center lines: less than two usual roadways
  const out = await buildTile([
    street([200, 1500, 2000, 1500, 3900, 1500]), street([3900, 1500 + gap, 2000, 1500 + gap, 200, 1500 + gap]),
    street([2000, 200, 2000, 1500, 2000, 1500 + gap, 2000, 3900], { class: 'primary', oneway: 0 }),
  ].map((f) => ({ ...f, line: f.line!.map(Math.round) })));
  assert.deepEqual(inTheRoad(out), NOTHING);
  const halves = out.edges.filter((e) => e.cls === 'secondary');
  assert.ok(halves.every((e) => e.width < 7.3 && e.lanesF === 2 && e.lanesB === 0));
  assert.ok(out.underfoot!.shapes.length && out.parks.trees.length && out.lamps.length && out.poles.length);
  // Four ways into the junction, no crossing on the few meters between its halves.
  const short = out.edges.filter((e) => Math.hypot(e.pts[0] - e.pts.at(-2)!, e.pts[1] - e.pts.at(-1)!) < 10);
  assert.equal(short.length, 1);
  const mid = [(short[0].pts[0] + short[0].pts.at(-2)!) / 2, (short[0].pts[1] + short[0].pts.at(-1)!) / 2];
  const P = out.paintW!.pos;
  for (let i = 0; i < P.length; i += 3) assert.ok(Math.hypot(P[i] - mid[0], P[i + 2] - mid[1]) > 3.4);
});

test('blocks like those of Manhattan keep every building, street and crossing, and nothing stands in the roads', async () => {
  // Five avenues, seven streets, and rows of houses back to back between them, 9 m from the middle of a street and 14 from that of an avenue.
  const u = (m: number) => Math.round(m / S), map: Drawn[] = [], named = (line: number[], name: string, props: Drawn['props']) => map.push(street(line.map(u), props), { layer: 'transportation_name', props: { class: String(props.class), name }, line: line.map(u) }), X = [1, 2, 3, 4, 5].map((i) => i * 220), Y = [1, 2, 3, 4, 5, 6, 7].map((i) => i * 80 + 200);
  X.forEach((x, i) => named([x, 220, x, ...Y.flatMap((y) => [y, x]), 820], `${i + 1} Avenue`, { class: 'primary', oneway: i % 2 }));
  Y.forEach((y, i) => named([160, y, ...X.flatMap((x) => [x, y]), 1160, y], `East ${i + 60}th Street`, { class: 'minor', oneway: 1 }));
  let houses = 0;
  for (const x of X.slice(1)) for (const y of Y.slice(1)) for (let k = 0; k < 9; k++) for (const north of [true, false]) {
    const x0 = x - 206 + k * 21.5, y0 = north ? y - 71 : y - 37;
    map.push({ layer: 'building', id: 1000 + houses++, props: { render_height: 12 + ((k * 7) % 5) * 9 }, area: [x0, y0, x0 + 20, y0, x0 + 20, y0 + 28, x0, y0 + 28].map(u) });
  }
  const out = await buildTile(map);
  assert.deepEqual(inTheRoad(out), NOTHING);
  assert.equal(new Set(out.footprints.map((f) => f.key)).size, out.footprints.length);
  assert.ok(out.footprints.length === houses && out.footprints.every((f) => f.count > 0), `${out.footprints.length} of ${houses}`);
  const streets = out.edges.filter((e) => e.drive);
  assert.equal(streets.length, X.length * (Y.length + 1) + Y.length * (X.length + 1));
  assert.ok(streets.every((e) => e.name && e.walk && e.lanesF > 0));
  assert.ok(streets.filter((e) => e.cls === 'primary').every((e) => e.width > 8) && out.lamps.length > 50);
});
