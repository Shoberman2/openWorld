import assert from 'node:assert/strict';
import { test } from 'node:test';
import { meetRoads, type MeetRoad } from './meet.ts';

const keyAt = (x: number, z: number) => `${Math.round(x * 2)},${Math.round(z * 2)}`;
const road = (pts: number[], more: Partial<MeetRoad> = {}): MeetRoad => {
  const keys: string[] = [];
  for (let q = 0; q < pts.length; q += 2) keys.push(keyAt(pts[q], pts[q + 1]));
  return { pts, keys, deck: 0, join: true, ...more };
};
const SIZE = 1000;

test('two streets that cross with no shared point get one, so the crossing is a junction', () => {
  const a = road([100, 300, 500, 300]), b = road([300, 100, 300, 500]);
  assert.equal(meetRoads([a, b], SIZE, keyAt), 1);
  assert.deepEqual(a.pts, [100, 300, 300, 300, 500, 300]);
  assert.deepEqual(b.pts, [300, 100, 300, 300, 300, 500]);
  assert.equal(a.keys[1], b.keys[1]);
  assert.equal(a.keys.length, 3);
});

test('a street that ends on another joins it there, even if it stops a little short', () => {
  const through = road([100, 300, 500, 300]), side = road([300, 100, 300, 299]);
  assert.equal(meetRoads([through, side], SIZE, keyAt), 1);
  assert.equal(through.keys.length, 3);
  assert.equal(through.keys[1], side.keys[1]);
  assert.deepEqual(through.pts.slice(2, 4), [300, 299]);
  assert.deepEqual(side.pts, [300, 100, 300, 299]);
});

test('streets that already share their corner are left as they are', () => {
  const a = road([100, 300, 300, 300, 500, 300]), b = road([300, 100, 300, 300, 300, 500]);
  assert.equal(meetRoads([a, b], SIZE, keyAt), 0);
  assert.equal(a.keys.length, 3);
  assert.equal(b.keys.length, 3);
});

test('a bridge passes over the street below, and roads side by side do not meet', () => {
  const street = road([100, 300, 500, 300]), bridge = road([300, 100, 300, 500], { deck: 1 });
  const near = road([100, 310, 500, 290]), path = road([200, 100, 200, 500], { join: false });
  assert.equal(meetRoads([street, bridge, near, path], SIZE, keyAt), 0);
  for (const r of [street, bridge, near, path]) assert.equal(r.keys.length, 2);
});

test('three streets through one place make one junction', () => {
  const a = road([100, 300, 500, 300]), b = road([300, 100, 300, 500]), c = road([100, 100, 500, 500]);
  meetRoads([a, b, c], SIZE, keyAt);
  assert.equal(a.keys.length, 3);
  assert.equal(a.keys[1], b.keys[1]);
  assert.equal(a.keys[1], c.keys[1]);
});

test('a point on the tile edge is shared with the next tile, so it is the one that stays', () => {
  const across = road([0, 300, 400, 300]), side = road([0.5, 100, 0.5, 299.5]);
  const seam = across.keys[0];
  meetRoads([across, side], SIZE, keyAt);
  assert.equal(across.keys[0], seam);
  assert.deepEqual(across.pts.slice(0, 2), [0, 300]);
  assert.equal(side.keys[1], seam);
  assert.deepEqual(side.pts.slice(2), [0, 300]);
});
