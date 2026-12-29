import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { Group, PerspectiveCamera, Vector3 } from 'three';
import type { Input } from '../input.ts';
import type { Robot } from '../robot.ts';
import type { Chunks as World } from './chunks.ts';
import { TILE, buildTile, type Drawn } from './build/fixture.ts';
import { GeoFrame } from './frame.ts';
import type { Pool } from './pool.ts';

// The engine looks at the page when it loads, and the city paints a few textures; this is all of a page they need here.
const paint: unknown = new Proxy({}, { get: (_, k) => (k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => paint), set: () => true });
const page = { dataset: {}, style: {}, getContext: (kind: string) => (kind === '2d' ? paint : null), addEventListener() {}, removeEventListener() {}, append() {}, appendChild() {} };
Object.assign(globalThis, {
  location: { search: '', href: 'http://localhost/' }, window: globalThis, addEventListener() {}, localStorage: { getItem: () => null, setItem() {} },
  document: { documentElement: page, body: page, createElement: () => page, createElementNS: () => page, addEventListener() {}, querySelector: () => null, getElementById: () => null },
});
let Chunks: typeof World, player: typeof import('../player.ts'), Kayak: typeof import('../vehicles/index.ts').Kayak;
before(async () => {
  ({ Chunks } = await import('./chunks.ts'));
  player = await import('../player.ts');
  ({ Kayak } = await import('../vehicles/index.ts'));
});

// The sea over the south edge of a tile, on flat ground: the land is at 0 like the water, and the bed 2.4 m down.
const E = 4096, S = { tx: TILE.tx, ty: TILE.ty + 1 };
const way = (line: number[], props: Drawn['props'] = {}): Drawn => ({ layer: 'transportation', props: { class: 'path', subclass: 'footway', ...props }, line });
const box = (layer: string, x0: number, y0: number, x1: number, y1: number, props: Drawn['props']): Drawn => ({ layer, props, area: [x0, y0, x1, y0, x1, y1, x0, y1] });
const MAP: Drawn[] = [
  box('water', 1000, 3000, 3600, 5600, { class: 'ocean' }),
  way([2000, 2500, 2000, 4700]), // out on a pier, over the edge of the tile, to where it ends
  way([1500, 3300, 2000, 3300]), // to a corner of its own on that pier
  way([2400, 2500, 2400, 4700], { access: 'private' }),
  box('building', 2600, 3300, 2800, 3700, { render_height: 12 }),
  way([2700, 3350, 2700, 3650], { level: 1 }), // upstairs in there: not drawn
  way([3200, 2500, 3200, 5900], { class: 'secondary', subclass: '', brunnel: 'bridge', layer: 1 }),
];
const seen = (map: Drawn[], ty: number) => map.map((f) => {
  const down = (l?: number[]) => l?.map((v, i) => (i % 2 ? v - (ty - TILE.ty) * E : v));
  return { ...f, line: down(f.line), area: down(f.area) };
});

async function city(map = MAP) {
  const frame = new GeoFrame(40.59, (TILE.tx / 2 ** 14) * 360 - 180), colliders = new player.Colliders();
  const pool = { chunk: (job: { tx: number; ty: number; lod: 0 | 1 }) => buildTile([TILE.ty, S.ty].includes(job.ty) && job.tx === TILE.tx ? seen(map, job.ty) : [], job) } as unknown as Pool;
  const chunks = new Chunks(frame, 0, pool, colliders);
  const rect = frame.tileRect(14, TILE.tx, TILE.ty), at = (x: number, y: number): [number, number] => [rect.x0 + (x / E) * rect.size, rect.z0 + (y / E) * rect.size];
  await chunks.loadAround(...at(2000, E), 60);
  assert.deepEqual([...chunks.chunks.keys()].sort(), [TILE, S].map((t) => `${t.tx},${t.ty}`));
  // As the world outdoors does it (earth/index.ts).
  const world = {
    colliders, groundY: (x: number, z: number) => chunks.heightAt(x, z) ?? 0, water: (x: number, z: number) => chunks.waterAt(x, z),
    support: (x: number, z: number, y: number) => Math.max((chunks.heightAt(x, z) ?? 0) + chunks.standAt(x, z), chunks.deckAt(x, z, y)),
  };
  const keys = { x: 0, y: 0 };
  const input = { axes: () => keys, down: () => false, consumeMouse: () => ({ x: 0, y: 0 }) } as unknown as Input;
  const robot = { root: new Group(), lean: new Vector3(), ride: {}, play() {}, update() {} } as unknown as Robot;
  const you = new player.Player(robot, input, new PerspectiveCamera());
  const [x, z] = at(2000, 2600);
  you.setWorld(world, new Vector3(x, 0, z));
  const go = (seconds: number, y = 0) => { keys.y = y; for (let t = 0; t < seconds; t += 1 / 60) you.update(1 / 60); };
  return { chunks, world, at, you, go };
}
const near = (a: number, b: number, off = 0.35) => assert.ok(Math.abs(a - b) < off, `${a} is not ${b}`);
const BED = -2.4, PATH = 0.57;

test('out on a pier you stand and walk on the path as it is drawn, on both sides of the edge of a tile', async () => {
  const { chunks, world, at, you, go } = await city();
  const key = `${(TILE.tx * E + 2000) * 2},${S.ty * E * 2}`;
  const met = [...chunks.net.walk].filter((e) => e.a.key === key || e.b.key === key);
  assert.equal(met.length, 2);
  for (const e of met) {
    // A little way into each tile from the edge between them.
    const n = e.ys.length, [i, j] = e.a.key === key ? [0, 1] : [n - 1, n - 2], mix = (a: number, b: number) => a + (b - a) * 0.35;
    const x = mix(e.pts[i * 2], e.pts[j * 2]), z = mix(e.pts[i * 2 + 1], e.pts[j * 2 + 1]), y = mix(e.ys[i], e.ys[j]) - 0.03;
    near(y, PATH, 0.01);
    near(world.support(x, z, y), y);
    you.placeAt(x, z);
    near(you.position.y, y);
  }
  // From the land out to sea, over the edge between the tiles, and back.
  you.placeAt(...at(2000, 2900), 0);
  near(you.position.y, 0.07);
  for (const [facing, y] of [[0, 4300], [Math.PI, 2900]]) {
    you.placeAt(you.position.x, you.position.z, facing);
    for (let s = 0; s < 400 && Math.abs(you.position.z - at(0, y)[1]) > 2; s++) {
      go(0.5, 1);
      assert.equal(you.mode, 'walk');
      const wet = !Number.isNaN(world.water(you.position.x, you.position.z));
      assert.ok(you.position.y > (wet ? PATH - 0.35 : -0.35), `${you.position.y} at ${you.position.z}`);
    }
    near(you.position.z, at(0, y)[1], 3);
  }
});

test('beside a path, past its end and where it is closed or not drawn there is only the water', async () => {
  const { chunks, world, at, you, go } = await city();
  const open = (x: number, z: number) => {
    assert.equal(chunks.deckAt(x, z, 400), -Infinity);
    near(world.support(x, z, 400), BED, 0.01);
    you.placeAt(x, z);
    go(1);
    assert.equal(you.mode, 'swim');
  };
  const [px, pz] = at(2000, 3700), [, end] = at(0, 4700), half = 1.2;
  assert.ok(chunks.deckAt(px + half, pz, 400) > 0 && chunks.deckAt(px, end - 0.1, 400) > 0);
  for (const side of [-1, 1]) open(px + side * (half + 0.3), pz);
  open(px, end + 0.3);
  open(...at(2400, 3700));
  open(...at(2400, 4300));
  open(...at(2200, 3700));
  assert.equal(chunks.deckAt(...at(2700, 3500), 400), -Infinity);
  // Someone in the water under the path stays in it, and a boat beside it goes on.
  you.placeAt(px + 3, pz, -Math.PI / 2);
  go(1);
  go(3, 1);
  assert.equal(you.mode, 'swim');
  assert.ok(you.position.x < px);
  near(you.position.y, -1.05, 0.1);
  const boat = new Kayak(), w = { surface: world.support, water: world.water, colliders: world.colliders };
  boat.pos.set(px + 5, 0, pz);
  for (let t = 0; t < 5; t += 1 / 60) boat.step(1 / 60, { throttle: 1, steer: 0, space: false, spacePressed: false, shift: false, dive: false }, w);
  assert.ok(Math.abs(boat.pos.z - pz) > 5 && boat.speed > 1);
  // On land a path lies on the ground, and a bridge for cars is where it was.
  assert.equal(chunks.deckAt(...at(2000, 2700), 400), -Infinity);
  assert.ok(chunks.deckAt(...at(3200, 3700), 400) > 6);
});

// One unit of the map is 0.47 m here, and a path carries you 1.4 m from its middle (one 6 m wide: 3.2 m).
const wide = { subclass: 'pedestrian' }, SEA = box('water', 1000, 3000, 3600, 5600, { class: 'ocean' });

test('a path that ends in short pieces ends where the last of them does', async () => {
  const { chunks, world, at, you, go } = await city([
    SEA,
    way([1200, 3200, 1200, 3500, 1200, 3501]), // straight on
    way([1300, 3501, 1300, 3500, 1300, 3200]), // the same, drawn from its end
    way([1400, 3200, 1400, 3500, 1400, 3501, 1400, 3502]), // two of them
    way([1500, 3200, 1500, 3500, 1501, 3500]), // around a corner
    way([2500, 3200, 2500, 3498]), way([2500, 3498, 2500, 3500, 2501, 3500]), // that one with its straight part in two
    way([2600, 3200, 2600, 3498]), way([2600, 3498, 2600, 3500, 2601, 3501]), // around half of one, the same
    way([2700, 3200, 2700, 3494], wide), way([2700, 3494, 2700, 3500, 2701, 3500]), // a wide one that goes on as a narrow one, around a corner
    way([1600, 3200, 1600, 3500, 1601, 3501]), // around half of one
    way([1700, 3200, 1700, 3500]), way([1700, 3500, 1700, 3502]), // a way of its own
    way([1800, 3200, 1800, 3500]), way([1800, 3502, 1800, 3500]), // that one drawn from its end
    way([1900, 3200, 1900, 3500, 1900, 3502]), way([1900, 3500, 1850, 3400]), // another path joins just before the end
    way([2000, 3200, 2000, 3500], wide), way([2000, 3500, 2000, 3504], wide),
    way([2100, 3200, 2100, 4095, 2100, 4098], wide), // over the edge of the tile
    way([2200, 3500, 2200, 3501, 2200, 3502, 2200, 3503]), // nothing but short pieces
    way([2300, 3200, 2300, 3500], wide), way([2300, 3500, 2300, 3503]), // a wide one that ends as a narrow one
  ]);
  const ends: [x: number, y: number, dx: number, dy: number, half?: number][] = [
    [1200, 3501, 0, 1], [1300, 3501, 0, 1], [1400, 3502, 0, 1], [1501, 3500, 1, 0], [1601, 3501, Math.SQRT1_2, Math.SQRT1_2], [1700, 3502, 0, 1], [1800, 3502, 0, 1],
    [1900, 3502, 0, 1], [2000, 3504, 0, 1, 3], [2100, 4098, 0, 1, 3], [2200, 3503, 0, 1], [2200, 3500, 0, -1], [2300, 3503, 0, 1],
    [2501, 3500, 1, 0], [2601, 3501, Math.SQRT1_2, Math.SQRT1_2], [2701, 3500, 1, 0],
  ];
  for (const [x, y, dx, dy, half = 1.2] of ends) {
    const [ex, ez] = at(x, y), spot = (out: number, side: number): [number, number] => [ex + dx * out - dy * side, ez + dy * out + dx * side];
    // (Around a corner the piece before the last one lies beside the end, as wide as it is, on the side that it comes from.)
    const corner = [1501, 1601, 2501, 2601, 2701].includes(x), sides = corner ? [0.05, 0.3, 0.6] : [0, -0.6, 0.6];
    for (const side of sides) {
      for (const out of [-0.3, 0, 0.1]) assert.ok(chunks.deckAt(...spot(out, side), 400) > 0, `${x},${y}: nothing to stand on ${out} m out, ${side} m aside`);
      for (const out of [0.3, 0.6, 1, 2]) assert.equal(chunks.deckAt(...spot(out, side), 400), -Infinity, `${x},${y}: held ${out} m past the end, ${side} m aside`);
    }
    for (const side of [-half, half]) if (!corner) assert.ok(chunks.deckAt(...spot(-0.2, side), 400) > 0, `${x},${y}: narrower than it is drawn`);
    near(world.support(...spot(0.3, sides[0]), 400), BED, 0.01);
    you.placeAt(...spot(0.3, sides[0]));
    go(1);
    assert.equal(you.mode, 'swim');
    you.placeAt(...spot(0.1, sides[0]));
    assert.equal(you.mode, 'walk');
    near(you.position.y, PATH, 0.1);
  }
});

test('a path that turns just before its end ends there, wherever the straight part before the turn is split', async () => {
  // The turn is one unit before the end. The straight part comes from the north, whole and split at each of these. (A way of its
  // own shorter than half a meter is not in the city's net at all.)
  const cuts = [[], [3499], [3498], [3497], [3496], [3496, 3498], [3495, 3497, 3499]], turns: [number, number][] = [[1, 0], [1, 1], [1, -1]];
  const spots = turns.flatMap((turn, j) => cuts.map((cut, i) => ({ turn, cut, x: 1100 + i * 60 + j * 700 })));
  const line = (x: number, ys: number[], [tx, ty]: [number, number]) => [...ys.flatMap((y) => [x, y]), x + tx, 3500 + ty];
  for (const [kind, props, half] of [['as one way', {}, 1.2], ['as ways of their own', {}, 1.2], ['drawn from the end', {}, 1.2], ['6 m wide', wide, 3]] as const) {
    const { chunks, at } = await city([SEA, ...spots.flatMap(({ turn, cut, x }) => {
      if (kind === 'as one way') return [way(line(x, [3200, ...cut, 3500], turn))];
      const from = [3200, ...cut], parts = [...cut.map((y, i) => [x, from[i], x, y]), line(x, [from.at(-1)!, 3500], turn)];
      return parts.map((l) => way(kind === 'drawn from the end' ? l.reduce<number[]>((r, v, i) => (i % 2 ? [l[i - 1], v, ...r] : r), []) : l, props));
    })]);
    const held = (x: number, y: number, dx: number, dz: number) => { const [px, pz] = at(x, y); return chunks.deckAt(px + dx, pz + dz, 400) > 0; };
    for (const { turn: [tx, ty], cut, x } of spots) {
      const l = Math.hypot(tx, ty), dx = tx / l, dz = ty / l, name = `${kind}, turn ${tx},${ty}, split at ${cut}`, whole = spots.find((s) => s.turn[0] === tx && s.turn[1] === ty)!.x;
      // Straight ahead of the end, on the side that the straight part does not lie on.
      if (ty >= 0) for (const side of [0.05, 0.3, 0.6]) {
        assert.ok(held(x + tx, 3500 + ty, dx * 0.1 - dz * side, dz * 0.1 + dx * side), `${name}: nothing to stand on ${side} m aside`);
        for (const out of [0.3, 0.6, 1]) assert.ok(!held(x + tx, 3500 + ty, dx * out - dz * side, dz * out + dx * side), `${name}: held ${out} m past the end, ${side} m aside`);
      }
      // And everywhere around it as if the straight part were whole. (Off the round numbers, where both are at their very edge.)
      for (let a = -half - 1.013; a < half + 1.5; a += 0.1) for (let b = -half - 1.017; b < half + 1.5; b += 0.1) assert.equal(held(x, 3500, a, b), held(whole, 3500, a, b), `${name}: ${a} m east and ${b} m south of the turn`);
    }
  }
});

test('short pieces that go on, bends and junctions carry you as far as they did', async () => {
  const { chunks, at } = await city([
    SEA,
    way([1200, 3200, 1200, 3500, 1200, 3501]), way([1200, 3501, 1300, 3501]), // on into another way, around a corner
    way([1400, 3200, 1400, 3500, 1402, 3500]), // a corner just before the end
    way([1500, 3200, 1500, 3500, 1600, 3500]), way([1500, 3500, 1499, 3501]), // a corner that a short way sticks out of
    way([1700, 3200, 1700, 3501, 1700, 3800]), way([1700, 3501, 1702, 3501]), // a short way at the side
    way([1800, 3200, 1800, 3500, 1800, 3501], { brunnel: 'bridge', layer: 1 }), way([1800, 3501, 1800, 3700]), // down from a footbridge
    way([1900, 3200, 1900, 4095, 1900, 4097, 1901, 4099, 1901, 4400]), // over the edge of the tile in short pieces
    way([2000, 3200, 2000, 3500, 2002, 3500, 2002, 3501]), // two corners just before the end
  ]);
  const held = (x: number, y: number, dx: number, dz: number) => { const [px, pz] = at(x, y); assert.ok(chunks.deckAt(px + dx, pz + dz, 400) > 0, `${x},${y}: nothing ${dx} m east and ${dz} m south of it`); };
  // The outside of each corner, and the inside.
  for (const [x, y] of [[1200, 3501], [1400, 3500], [1500, 3500], [2000, 3500]]) for (const [dx, dz] of [[-0.9, 0.9], [-1.1, 0.3], [-0.3, 1.1], [0.9, -0.9]]) held(x, y, dx, dz);
  held(2000, 3500, -0.05, 1.33); // (nearer to the end than to its corner)
  const line = (x: number, y0: number, x1: number, y1: number, half: number) => {
    const [ax, az] = at(x, y0), [bx, bz] = at(x1, y1), n = Math.ceil((bz - az) / 0.05);
    for (let i = 0; i <= n; i++) for (const side of [-half, 0, half]) assert.ok(chunks.deckAt(ax + ((bx - ax) * i) / n + side, az + ((bz - az) * i) / n, 400) > 0, `${x},${y0}: a gap ${(i / n) * (bz - az)} m on, ${side} m aside`);
  };
  line(1700, 3490, 1700, 3520, 1.2);
  line(1800, 3490, 1800, 3520, 1.2);
  line(1900, 4080, 1900, 4097, 1.2);
  line(1900, 4097, 1901, 4099, 1);
  line(1901, 4099, 1901, 4120, 1.2);
});

test('the path carries nobody once its tile is gone or only seen from afar, and does again when it is back', async () => {
  const { chunks, at } = await city();
  const spots = [at(2000, 3700), at(2000, 4300)] as const, [x, z] = at(2000, E), here = new Vector3(x, 0, z);
  const held = () => spots.map(([px, pz]) => chunks.deckAt(px, pz, 400) > 0);
  const pieces = () => [...(chunks as unknown as { deckGrid: Map<string, unknown[]> }).deckGrid.values()].reduce((n, l) => n + l.length, 0);
  const settle = async (p: Vector3, agl: number) => { do { chunks.update(p, agl, 0); await new Promise((r) => setTimeout(r, 5)); } while (chunks.pending); };
  chunks.radius0 = 60; chunks.radius1 = 80;
  const all = pieces();
  assert.deepEqual(held(), [true, true]);
  await settle(here, 1000);
  assert.deepEqual([TILE, S].map((t) => chunks.chunks.get(`${t.tx},${t.ty}`)?.lod), [1, 1]);
  assert.deepEqual([held(), pieces()], [[false, false], 0]);
  await settle(here, 0);
  assert.deepEqual([held(), pieces()], [[true, true], all]);
  // The north tile goes, the south one stays.
  chunks.radius1 = 0;
  await settle(new Vector3(x, 0, z + 900), 0);
  assert.deepEqual([...chunks.chunks.keys()], [`${S.tx},${S.ty}`]);
  assert.deepEqual(held(), [false, true]);
  await settle(new Vector3(x + 9000, 0, z), 0);
  assert.deepEqual([held(), pieces()], [[false, false], 0]);
});

test('in a street you stand on the pavement and on the asphalt as they are drawn, not ankle-deep in them', async () => {
  const { chunks, world, at, you, go } = await city([...MAP, way([1000, 1200, 3000, 1200], { class: 'primary', subclass: '', brunnel: '', layer: 0 })]);
  // From the middle of the road to its pavement.
  const [x, z] = at(2500, 1200), half = [...chunks.net.drive].find((e) => e.cls === 'primary')!.width / 2, walk: [number, number] = [x, z + half + 1.7];
  assert.ok(Math.abs(chunks.standAt(x, z) - 0.1) < 1e-6, 'on the asphalt');
  assert.ok(Math.abs(chunks.standAt(...walk) - 0.24) < 1e-6, 'on the pavement');
  assert.deepEqual([chunks.curbAt(x, z), chunks.curbAt(...walk)], [0, 0.14], 'which is a step above it');
  assert.equal(chunks.standAt(...at(300, 300)), 0, 'and the ground is the ground');
  you.setWorld(world, new Vector3(walk[0], 0, walk[1]));
  go(1);
  assert.ok(Math.abs(you.position.y - (chunks.heightAt(...walk)! + 0.24)) < 0.02, `you stand at ${you.position.y}`);
});

test('along a whole street, round its bend and over a crossing, there is no hole in the asphalt, nor in the pavement', async () => {
  // West to east with a bend of some 15 degrees in it, and another street across.
  const { chunks, at } = await city([...MAP, way([400, 1200, 2000, 1200, 3600, 1630], { class: 'primary', subclass: '' }), way([1200, 500, 1200, 1900], { class: 'secondary', subclass: '' })]);
  const heights = (line: [number, number][], off: number) => {
    const all: number[] = [];
    for (let i = 0; i + 1 < line.length; i++) {
      const [ax, az] = at(...line[i]), [bx, bz] = at(...line[i + 1]), long = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / long, nz = (bx - ax) / long;
      for (let s = 0; s <= long; s += 0.2) all.push(+chunks.standAt(ax + (bx - ax) * s / long + nx * off, az + (bz - az) * s / long + nz * off).toFixed(3));
    }
    return all;
  };
  const street: [number, number][] = [[500, 1200], [2000, 1200], [3500, 1603]];
  for (const off of [0, 2, -2, 4, -4]) assert.deepEqual([...new Set(heights(street, off))], [0.1], `${off} m from the middle`);
  // The middle of the pavement, on both sides: up on it, or down on a crossing, and never lower.
  const pave = [...chunks.net.drive].find((e) => e.cls === 'primary')!.width / 2 + 1.7;
  for (const side of [1, -1]) { const on = heights(street, side * pave); assert.ok(on.every((h) => h === 0.24 || h === 0.1), `${[...new Set(on)]}`); assert.ok(on.filter((h) => h === 0.24).length > on.length * 0.7); }
});

/** How high the streets and their paving are drawn at a spot of a tile (its ground is flat, at 0), 0 where there are none. */
function streetsOf(tile: Awaited<ReturnType<typeof buildTile>>) {
  const CELL = 4, near = new Map<string, number[][]>();
  for (const m of [tile.road, tile.walk]) for (let t = 0; m && t < m.idx!.length; t += 3) {
    const { pos, idx } = m;
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = [0, 1, 2].flatMap((k) => [...pos.subarray(idx![t + k] * 3, idx![t + k] * 3 + 3)]), area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
    if (Math.abs(area) < 1e-6) continue; // (the side of a curb)
    for (let i = Math.floor(Math.min(ax, bx, cx) / CELL); i <= Math.max(ax, bx, cx) / CELL; i++) for (let j = Math.floor(Math.min(az, bz, cz) / CELL); j <= Math.max(az, bz, cz) / CELL; j++) {
      const key = `${i},${j}`, l = near.get(key) ?? [];
      l.push([ax, ay, az, bx, by, bz, cx, cy, cz, area]); near.set(key, l);
    }
  }
  return (x: number, z: number) => {
    let top = 0;
    for (const [ax, ay, az, bx, by, bz, cx, cy, cz, area] of near.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? []) {
      const a = ((bx - x) * (cz - z) - (cx - x) * (bz - z)) / area, b = ((cx - x) * (az - z) - (ax - x) * (cz - z)) / area;
      if (a >= 0 && b >= 0 && a + b <= 1) top = Math.max(top, a * ay + b * by + (1 - a - b) * cy);
    }
    return top;
  };
}

test('at crossings, in bends, on a roundabout, beside houses and at the edge of a tile you stand on what is drawn there, wherever that is', async () => {
  const road = (line: number[], cls = 'primary', more: Drawn['props'] = {}) => way(line.map(Math.round), { class: cls, subclass: '', ...more }), through = road([1700, 2000, 2000, 2000, 2300, 2000]);
  /** On from (2000, y), turned by so many degrees (0 is east). */
  const from = (y: number, deg: number, long = 200) => [2000 + long * Math.cos(deg * Math.PI / 180), y + long * Math.sin(deg * Math.PI / 180)];
  const ring = Array.from({ length: 17 }, (_, i) => from(2000, i * 22.5, 34)).flat();
  const streets: Record<string, Drawn[]> = {
    'a crossing': [through, road([2000, 1700, 2000, 2000, 2000, 2300], 'minor')],
    'a slanted one': [through, road([1850, 1700, 2000, 2000, 2150, 2300], 'minor')],
    'a street that ends on another': [through, road([2000, 2000, 2000, 2300], 'minor')],
    'a driveway': [through, road([2000, 2000, 2000, 2200], 'service')],
    'a bend': [road([1700, 2000, 2000, 2000, ...from(2000, 45)])],
    'a corner': [road([1700, 2000, 2000, 2000, ...from(2000, 90)], 'minor')],
    'a corner of two streets': [road([1700, 2000, 2000, 2000]), road([2000, 2000, ...from(2000, 70)])],
    'a hairpin': [road([1700, 2000, 2000, 2000, ...from(2000, 160)], 'minor')],
    'a dead end': [road([1700, 2000, 2030, 2000], 'minor')],
    'a roundabout': [road(ring, 'minor', { oneway: 1 }), road([...from(2000, 0, 34), ...from(2000, 0)], 'minor'), road([...from(2000, 135, 34), ...from(2000, 135)], 'minor')],
    'a fork before a bend': [road([1700, 2000, 1965, 2000, 2000, 2000, ...from(2000, 15)]), road([1965, 2000, 1940, 1800], 'minor')],
    'the two halves of an avenue in a bend': [0, 26].map((y) => road(y ? [1700, 2000 + y, 2000, 2000 + y, ...from(2000 + y, 25)] : [...from(2000, 25), 2000, 2000, 1700, 2000], 'secondary', { oneway: 1 })),
    'houses that stand a little back': [through, box('building', 1900, 2024, 1990, 2060, { render_height: 12 }), box('building', 2030, 1930, 2090, 1978, { render_height: 12 })],
    'straight over the edge of a tile': [road([2000, E - 300, 2000, E + 300])],
    'over the edge at a slant': [road([1800, E - 100, 2200, E + 100]), road([2000, E, 2030, E - 200], 'minor')],
    'along the edge': [road([1700, E - 12, 2300, E - 12])],
  };
  for (const [name, map] of Object.entries(streets)) {
    const y = / tile$| slant$|^along /.test(name) ? E : 2000, { chunks, at } = await city(map), [mx, mz] = at(2000, y), [x0, z0] = at(0, 0), south = at(0, E)[1];
    const here = streetsOf(await buildTile(seen(map, TILE.ty))), next = streetsOf(await buildTile(seen(map, S.ty), { ty: S.ty }));
    let all = 0;
    const off: string[] = [], heights = new Set<string>();
    for (let x = mx - 34.9; x < mx + 35; x += 0.47) for (let z = mz - 34.9; z < mz + 35; z += 0.47) {
      const top = Math.max(here(x - x0, z - z0), next(x - x0, z - south)), is = chunks.standAt(x, z);
      if (top) all++;
      heights.add(is.toFixed(2));
      if (Math.abs(top - is) > 0.001) off.push(`${top.toFixed(2)} is drawn ${(x - mx).toFixed(1)}, ${(z - mz).toFixed(1)} from its middle, and you stand at ${is.toFixed(2)}`);
    }
    assert.ok(all > 1500 && heights.has('0.24') && heights.has('0.10') && heights.has('0.00'), `${name}: ${all}, ${[...heights]}`);
    // (Exactly on a line it may be either.)
    assert.ok(off.length < 3, `${name}: ${off.length} of ${all} are wrong, such as ${off.slice(0, 3).join('; ')}`);
  }
});

test('a pavement that comes over from the next tile is level, whatever the ground does there', async () => {
  // A street along the edge of the north tile. The ground is flat there, and rises or falls by a tenth in the south one.
  const map = [way([1700, E - 12, 2300, E - 12], { class: 'primary', subclass: '' })], { chunks, at } = await city(map), [x, edge] = at(2000, E), south = chunks.chunks.get(`${S.tx},${S.ty}`)!;
  const high = [0.5, 1, 1.5, 2, 2.5, 3, 3.5].filter((d) => chunks.standAt(x, edge + d) > 0.2);
  assert.ok(high.length >= 4, 'it reaches over the edge');
  for (const slope of [0.1, -0.1]) {
    south.heights.forEach((_, i) => { south.heights[i] = slope * Math.floor(i / (south.n + 1)) * south.size / south.n; });
    for (const d of high) {
      const ground = chunks.heightAt(x, edge + d)!;
      near(ground, slope * d, 0.01);
      near(ground + chunks.standAt(x, edge + d), Math.max(0.24, ground), 0.01);
      assert.equal(chunks.curbAt(x, edge + d), 0.14, 'and it is a pavement all the same');
    }
  }
});
