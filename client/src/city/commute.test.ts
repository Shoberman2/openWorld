import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import type { EdgeData } from '../earth/build/types.ts';
import { RoadNet } from '../earth/net.ts';
import { commute, neighborhoodWalk } from './commute.ts';

function edge(a: string, b: string, pts: number[]): EdgeData {
  return { a, b, pts, ys: [0, 0], width: 8, lanesF: 1, lanesB: 0, cls: 'residential', name: null, bridge: false, drive: true, walk: true };
}

test('drives along connected roads and walks when the journey runs against a one-way street', () => {
  const net = new RoadNet();
  net.add('block', [edge('a', 'b', [0, 0, 110, 0]), edge('b', 'c', [110, 0, 110, 115])], 0, 0, []);
  const home = new Vector3(10, 0, 8);
  const office = new Vector3(105, 0, 100);
  const outbound = commute(net, home, office, false, false);
  assert.deepEqual(outbound.map((leg) => leg.mode), ['walk', 'drive', 'walk']);
  assert.ok(outbound[1].points.some((point) => point.x > 100 && point.z < 12), 'drives around the block');
  const inbound = commute(net, office, home, false, false);
  assert.deepEqual(inbound.map((leg) => leg.mode), ['walk']);
  assert.ok(inbound[0].points.some((point) => point.x > 100 && point.z < 12), 'returns via the sidewalk');
});

test('a car keeps to the side of the road the country drives on, and parks at that curb', () => {
  const street = (): EdgeData => ({ ...edge('a', 'b', [0, 0, 300, 0]), lanesB: 1 });
  const net = new RoadNet();
  net.add('street', [street()], 0, 0, []);
  // Driving east (+x), the right-hand side of the road is south (+z).
  const east = (left: boolean) => commute(net, new Vector3(20, 0, 9), new Vector3(280, 0, 9), left, false)[1];
  const west = (left: boolean) => commute(net, new Vector3(280, 0, -9), new Vector3(20, 0, -9), left, false)[1];
  for (const [drive, side] of [[east(false), 1], [west(false), -1], [east(true), -1], [west(true), 1]] as const) {
    assert.equal(drive.mode, 'drive');
    assert.ok(drive.points.every((point) => point.z * side > 1), 'the whole drive is on its own side of the middle line');
    // In its lane it is a lane's half width from the middle; at both ends it stands by the curb.
    assert.ok(Math.abs(Math.abs(drive.points[1].z) - 1.65) < .01);
    assert.ok(Math.abs(drive.points[0].z) > 2.5 && Math.abs(drive.points.at(-1)!.z) > 2.5);
    assert.ok(drive.way, 'and it knows the roads it takes, for the traffic it joins');
  }
});

test('uses a clear walking path and avoids inventing a route through a blocked block', () => {
  const home = new Vector3(0, 0, 0), office = new Vector3(40, 0, 10);
  const walk = commute(null, home, office, false, true);
  assert.deepEqual(walk, [{ mode: 'walk', points: [home, office] }]);
  assert.deepEqual(commute(null, home, office, false, false), []);
});


test('an off-duty walk turns onto a connected sidewalk and returns to its own entrance', () => {
  const net = new RoadNet();
  net.add('neighborhood', [edge('a', 'b', [0, 0, 15, 0]), edge('b', 'c', [15, 0, 15, 100])], 0, 0, []);
  const home = new Vector3(8, 0, -6);
  const walk = neighborhoodWalk(net, home, 1, () => true);
  assert.ok(walk);
  assert.equal(walk.mode, 'walk');
  assert.deepEqual(walk.points[0], home);
  assert.deepEqual(walk.points.at(-1), home);
  assert.ok(walk.points.some((point) => point.z > 12), 'rounds the corner onto the connected street');
  assert.equal(neighborhoodWalk(net, home, 1, () => false), null);
});
