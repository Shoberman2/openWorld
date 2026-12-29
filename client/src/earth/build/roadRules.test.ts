import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Props } from '../mvt.ts';
import { buildTile, type Drawn } from './fixture.ts';
import { aboveGround, openTo } from './roadRules.ts';

const road = (line: number[], props: Props = {}): Drawn => ({ layer: 'transportation', props: { class: 'minor', ...props }, line });
const box = (x0: number, y0: number, x1: number, y1: number) => [x0, y0, x1, y0, x1, y1, x0, y1];

test('who may use a road, by the map’s tags', () => {
  assert.deepEqual(openTo({ class: 'service', access: 'no' }, true), { cars: false, feet: false });
  assert.deepEqual(openTo({ class: 'service', access: 'no', foot: 'yes' }, true), { cars: false, feet: true });
  assert.deepEqual(openTo({ class: 'busway' }, true), { cars: false, feet: true });
  // Its sidewalks are mapped as lines of their own: people still walk along it.
  for (const foot of ['no', 'use_sidepath']) assert.deepEqual(openTo({ class: 'tertiary', foot }, true), { cars: true, feet: true });
  assert.equal(openTo({ class: 'path', subclass: 'cycleway', foot: 'no' }, false).feet, false);
  assert.equal(openTo({ class: 'path', foot: 'private' }, false).feet, false);
  assert.equal(openTo({ class: 'path', access: 'no', foot: 'designated' }, false).feet, true);
  assert.equal(openTo({ class: 'path' }, false).feet, true);
});

test('above the ground: an upper level, not a bridge and not the ground floor', () => {
  assert.equal(aboveGround({ level: 2 }), true);
  assert.equal(aboveGround({ layer: 5 }), true);
  assert.equal(aboveGround({ layer: 1, brunnel: 'bridge' }), false);
  assert.equal(aboveGround({ level: 0 }), false);
});

test('a closed road looks the same as an open one; only its lanes are shut', async () => {
  const street = road([500, 500, 1500, 500, 2500, 500]);
  const open = await buildTile([street, road([1500, 500, 1500, 1500], { class: 'tertiary' })]);
  const shut = await buildTile([street, road([1500, 500, 1500, 1500], { class: 'tertiary', access: 'no' })]);
  for (const k of ['road', 'walk', 'paintW', 'paintY', 'lamps', 'parks', 'props', 'underfoot'] as const) assert.deepEqual(shut[k], open[k], k);
  const lanes = (o: typeof open) => o.edges.filter((e) => e.cls === 'tertiary').map((e) => [e.lanesF, e.lanesB, e.walk, e.drive]);
  assert.deepEqual(lanes(open), [[1, 1, true, true]]);
  assert.deepEqual(lanes(shut), [[0, 0, false, true]]);
});

test('a path on a roof is not drawn on the ground under the building; one beside it is', async () => {
  const block: Drawn = { layer: 'building', props: { render_height: 30 }, area: box(1000, 1000, 1400, 1400) };
  const path = (line: number[], props: Props) => road(line, { class: 'path', subclass: 'footway', ...props });
  const none = await buildTile([block]);
  const roof = await buildTile([block, path([1050, 1200, 1350, 1200], { layer: 3 })]);
  const beside = await buildTile([block, path([1050, 1500, 1350, 1500], { layer: 1 })]);
  const passage = await buildTile([block, path([1050, 1200, 1350, 1200], {})]);
  assert.equal(none.walk, null);
  assert.equal(roof.walk, null);
  assert.deepEqual(roof.edges.map((e) => e.walk), [false]);
  assert.ok(beside.walk && beside.edges[0].walk);
  assert.ok(passage.walk && passage.edges[0].walk);
});

test('a covered road passes under a street without a junction, and still ends on one', async () => {
  const street = road([500, 1000, 2500, 1000]);
  const at = async (props: Props, line = [1500, 500, 1500, 1500]) => (await buildTile([street, road(line, { class: 'service', ...props })])).edges.length;
  assert.equal(await at({}), 4);
  assert.equal(await at({ layer: -1 }), 2);
  assert.equal(await at({ layer: -1 }, [1500, 500, 1500, 1000]), 3);
});

test('decks that meet, meet at one height, and a stair reaches the deck it leads to', async () => {
  const deck = (line: number[], props: Props) => road(line, { class: 'path', subclass: 'footway', brunnel: 'bridge', ...props });
  const out = await buildTile([
    deck([1000, 1000, 1400, 1000], { layer: 1 }), deck([1400, 1000, 1500, 1000, 1800, 1000], { layer: 2 }),
    // Off the middle of the upper deck, 30 m down to the street.
    deck([1500, 1000, 1500, 1065], { layer: 1, subclass: 'steps' }), deck([1800, 1000, 2200, 1000], { layer: 1 }),
  ]);
  const at = new Map<string, number[]>();
  for (const e of out.edges) for (const [k, y] of [[e.a, e.ys[0]], [e.b, e.ys[e.ys.length - 1]]] as const) at.set(k, [...(at.get(k) ?? []), y]);
  const shared = [...at.values()].filter((ys) => ys.length > 1);
  assert.equal(shared.length, 3);
  for (const ys of shared) assert.ok(Math.max(...ys) - Math.min(...ys) < 0.01, ys.join(' '));
  const stairs = out.edges.find((e) => e.cls === 'steps')!;
  assert.ok(Math.max(stairs.ys[0], stairs.ys.at(-1)!) > 10);
  assert.ok(Math.min(stairs.ys[0], stairs.ys.at(-1)!) < 0.5);
});
