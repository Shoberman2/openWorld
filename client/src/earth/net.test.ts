import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { EdgeData } from './build/types.ts';
import { RoadNet, roadsAt } from './net.ts';

const edge = (a: string, b: string, pts: number[], more: Partial<EdgeData> = {}): EdgeData => ({
  a, b, pts, ys: pts.filter((_, i) => i % 2 === 0).map(() => 0), width: 8, lanesF: 1, lanesB: 1, cls: 'minor', name: null, bridge: false, drive: true, walk: true, ...more,
});
/** Two tiles side by side, 1000 m each: their shared edge is at 8192 half units, x = 1000 m. */
const WEST = 0, EAST = 1000;

test('a street goes on into the next tile even when the two round its crossing of the edge differently', () => {
  const net = new RoadNet();
  net.add('west', [edge('8000,500', '8192,501', [977, 61, 1000, 61.2])], WEST, 0, []);
  net.add('east', [edge('8192,503', '8400,505', [0, 61.4, 25, 61.6])], EAST, 0, [{ key: '8192,503', x: 0, y: 0, z: 61.4, phase: 7, ref: 0 }]);
  assert.equal(net.nodes.size, 3);
  const [w, e] = net.drive;
  assert.equal(w.b, e.a);
  assert.deepEqual(e.pts.slice(0, 2), [1000, 61.2]);
  assert.equal(w.b.signal, true);
  // Either tile can go and come back.
  net.remove('west');
  assert.equal(e.a.edges.length, 1);
  net.add('west', [edge('8000,500', '8192,501', [977, 61, 1000, 61.2])], WEST, 0, []);
  assert.equal(e.a.edges.length, 2);
  net.remove('west'); net.remove('east');
  assert.equal(net.nodes.size, 0);
});

test('streets a little apart stay apart: inside a tile, along an edge, and within one tile', () => {
  const net = new RoadNet();
  net.add('west', [
    edge('100,500', '200,500', [0, 0, 12, 0]), edge('201,500', '300,500', [12.1, 0, 24, 0]),
    edge('8000,900', '8192,900', [977, 110, 1000, 110]), edge('8000,902', '8192,902', [977, 110.3, 1000, 110.3]),
  ], WEST, 0, []);
  assert.equal(net.nodes.size, 8);
  net.add('east', [edge('8192,907', '8400,907', [0, 111, 25, 111])], EAST, 0, []);
  assert.equal(net.nodes.size, 10);
});

test('a closed street is still a street to have a door on, but no car and no junction counts it', () => {
  const net = new RoadNet();
  net.add('t', [
    edge('0,0', '80,0', [0, 0, 40, 0]),
    edge('80,0', '160,0', [40, 0, 80, 0], { lanesF: 0, lanesB: 0 }),
    edge('80,0', '80,80', [40, 0, 40, 40]),
    edge('0,0', '0,80', [0, 0, 0, 40], { cls: 'footway', drive: false, walk: false }),
    edge('0,0', '0,-80', [0, 0, 0, -40], { cls: 'footway', drive: false }),
  ], 0, 0, []);
  assert.equal(net.drive.length, 3);
  assert.equal(net.near(40, 0, 10, 'drive').length, 2);
  assert.equal(net.walk.filter((e) => !e.drive).length, 2);
  assert.equal(net.near(0, 0, 10, 'walk').filter((e) => !e.drive).length, 1);
  assert.equal(roadsAt(net.nodes.get('80,0')!), 2);
});

test('a short road on the edge of a tile keeps both its ends and its length', () => {
  for (const [a, b] of [['0,0', '1,0'], ['8192,1510', '8192,1512'], ['1510,8192', '1511,8192']]) {
    const net = new RoadNet();
    net.add('town', [edge(a, b, [0, 0, 0.56, 0])], 0, 0, []);
    const [e] = net.drive;
    assert.deepEqual([...net.nodes.keys()], [a, b]);
    assert.notEqual(e.a, e.b);
    assert.equal(e.len, 0.56);
    // The tile next door has one of the two ends, a rounding off: that end goes on into it, the other stays.
    const [x, y] = b.split(',').map(Number), along = x % 8192 ? [1, 0] : [0, 1];
    net.add('next', [edge(`${x + along[0]},${y + along[1]}`, `${x + 300},${y + 300}`, [0.6, 0, 40, 40])], 0, 0, []);
    assert.equal(net.drive[1].a, e.b);
    assert.equal(e.a.edges.length, 1);
    net.remove('town');
    net.add('town', [edge(a, b, [0, 0, 0.56, 0])], 0, 0, []);
    const again = net.drive.find((d) => d.owner === 'town')!;
    assert.notEqual(again.a, again.b);
    assert.equal(net.drive.find((d) => d.owner === 'next')!.a, again.b);
    assert.ok(again.len > 0.5, `${again.len}`);
  }
});

/** Ends on the edge of two tiles, each the end of a road that comes from inside its tile. */
const ends = (side: number, list: number[]) => list.map((y) => edge(`8192,${y}`, `${8192 + side * 200},${y * 3}`, side < 0 ? [1000, y / 8, 975, y] : [0, y / 8, 25, y]));
/** Which ends are one point: `901+902` is the west's 901 and the east's 902. */
const joined = (net: RoadNet, west: number[], east: number[]) => {
  const at = (owner: string, list: number[]) => {
    const nodes = net.drive.filter((e) => e.owner === owner).map((e) => e.a);
    assert.equal(new Set(nodes).size, list.length, `every end in the ${owner} is a point of its own`);
    return nodes.map((n, i) => ({ n, y: list[i] }));
  };
  const W = at('west', west), E = at('east', east);
  return W.flatMap((w) => E.filter((e) => e.n === w.n).map((e) => `${w.y}+${e.y}`)).sort().join(' ');
};

test('ends close together on a tile edge each find their own other half, whichever comes first, and again after they have been away', () => {
  const cases: [number[], number[], string][] = [
    [[901], [901, 902], '901+901'],        // California Street, and a service road beside it on one side only
    [[901], [902, 901], '901+901'],        // the same, with the service road first in the list
    [[583, 585], [582, 585], '583+582 585+585'],
    [[900, 902], [901, 903], '900+901 902+903'],
    [[902, 900], [903, 901], '900+901 902+903'],
    [[901], [900, 902], '901+902'],        // as near either way
    [[900, 902], [901], '902+901'],
    [[901], [903, 902], '901+902'],
    [[900], [904], ''],
  ];
  for (const [west, east, want] of cases) for (const first of ['west', 'east']) {
    const net = new RoadNet(), say = `${west} and ${east}, ${first} first`;
    const put = (owner: string) => (owner === 'west' ? net.add('west', ends(-1, west), 0, 0, []) : net.add('east', ends(1, east), 1000, 0, []));
    put(first); put(first === 'west' ? 'east' : 'west');
    const size = net.nodes.size;
    assert.equal(joined(net, west, east), want, say);
    // Gone and back, replaced in place, both ways round.
    for (const owner of ['west', 'east', 'east', 'west']) {
      net.remove(owner); put(owner);
      assert.equal(joined(net, west, east), want, `${say}, ${owner} back`);
      put(owner);
      assert.equal(joined(net, west, east), want, `${say}, ${owner} replaced`);
      assert.equal(net.nodes.size, size);
    }
    net.remove('west'); net.remove('east');
    assert.equal(net.nodes.size, 0);
  }
});

test('a street does not go on along the bridge over it, however near the two cross the edge of a tile', () => {
  const level = (y: number, more: Partial<EdgeData> = {}): Partial<EdgeData> => ({ ys: [y, y], ...more }), deck = level(13.1, { bridge: true }), street = level(.1);
  // Which ends are one point, by what they are: every order in which the tiles come, go and are replaced.
  const check = (west: [number, Partial<EdgeData>][], east: [number, Partial<EdgeData>][], want: string, along = false) => {
    const key = (y: number) => (along ? `${y},8192` : `8192,${y}`), inland = (side: number, y: number) => (along ? `${y * 3},${8192 + side * 200}` : `${8192 + side * 200},${y * 3}`);
    const list = (side: number, all: [number, Partial<EdgeData>][]) => all.map(([y, more]) => edge(key(y), inland(side, y), side < 0 ? [1000, y / 8, 975, y] : [0, y / 8, 25, y], more));
    for (const first of ['west', 'east']) {
      const net = new RoadNet(), say = `${want || 'apart'}, ${first} first${along ? ', north to south' : ''}`;
      const put = (owner: string) => (owner === 'west' ? net.add('west', list(-1, west), 0, 0, []) : net.add('east', list(1, east), 1000, 0, []));
      const joins = () => {
        const at = (owner: string) => net.drive.filter((e) => e.owner === owner).map((e) => e.a), W = at('west'), E = at('east');
        assert.ok([W, E].every((l) => new Set(l).size === l.length), say);
        return W.flatMap((w, i) => E.flatMap((e, j) => (e === w ? [`${west[i][0]}+${east[j][0]}`] : []))).sort().join(' ');
      };
      put(first); put(first === 'west' ? 'east' : 'west');
      assert.equal(joins(), want, say);
      for (const owner of ['west', 'east', 'east', 'west']) {
        const version = net.version;
        net.remove(owner); put(owner);
        assert.equal(joins(), want, `${say}, ${owner} back`);
        put(owner);
        assert.equal(joins(), want, `${say}, ${owner} replaced`);
        assert.ok(net.version > version);
        // Nobody finds a way from the one to the other.
        for (const n of net.nodes.values()) for (const e of n.edges) for (const o of n.edges) assert.ok(Math.abs(e.ys[e.a === n ? 0 : e.ys.length - 1] - o.ys[o.a === n ? 0 : o.ys.length - 1]) < 3, say);
      }
      net.remove('west'); net.remove('east');
      assert.equal(net.nodes.size, 0);
    }
  };
  for (const along of [false, true]) {
    check([[501, street]], [[503, deck]], '', along);
    check([[501, deck]], [[503, street]], '', along);
    // Side by side each goes on at its own height, also where the other one is nearer.
    check([[501, street], [505, deck]], [[503, street], [504, deck]], '501+503 505+504', along);
    check([[901, street]], [[902, deck], [903, street]], '901+903', along);
    check([[901, street], [903, deck]], [[900, street]], '901+900', along);
    // A deck goes on as a deck, and on a hill the two tiles are a little apart in height as well.
    check([[501, deck]], [[503, level(13.4, { bridge: true })]], '501+503', along);
    check([[501, street]], [[503, level(.7)]], '501+503', along);
  }
});

test('the height of a point on the edge is that of the roads that are there, not of one that is gone', () => {
  const net = new RoadNet(), ramp = { ys: [2.4, 2.4] }, low = { ys: [0, 0] }, high = { ys: [4.8, 4.8] };
  net.add('west', [edge('8000,500', '8192,501', [977, 61, 1000, 61.2], low)], WEST, 0, []);
  net.add('east', [edge('8192,503', '8400,505', [0, 61.4, 25, 61.6], ramp)], EAST, 0, []);
  net.remove('west');
  // The point was made at 0 m. What is left of it is at 2.4 m, and the next road that comes goes on from there.
  net.add('west', [edge('8000,500', '8192,502', [977, 61, 1000, 61.3], high)], WEST, 0, []);
  assert.equal(net.nodes.size, 3);
});

test('four tiles meet at a corner, and no end is taken twice', () => {
  const tiles: [string, EdgeData[]][] = [
    ['nw', [edge('8192,8191', '8000,8000', [0, 0, -40, -40]), edge('8191,8192', '7900,8000', [0, 0, -60, -40])]],
    ['ne', [edge('8192,8190', '8400,8000', [0, 0, 40, -40]), edge('8192,8192', '8500,8000', [0, 0, 60, -40])]],
    ['sw', [edge('8190,8192', '8000,8400', [0, 0, -40, 40]), edge('8192,8193', '7900,8400', [0, 0, -60, 40])]],
    ['se', [edge('8193,8192', '8400,8400', [0, 0, 40, 40]), edge('8192,8194', '8500,8400', [0, 0, 60, 40])]],
  ];
  for (let turn = 0; turn < 4; turn++) {
    const net = new RoadNet(), order = [...tiles.slice(turn), ...tiles.slice(0, turn)];
    for (let round = 0; round < 3; round++) for (const [owner, list] of order) {
      net.add(owner, list, 0, 0, []);
      for (const n of net.nodes.values()) assert.equal(new Set(n.edges.map((e) => e.owner)).size, n.edges.length, `${n.key} after ${owner}`);
    }
    for (const [owner] of order) net.remove(owner);
    assert.equal(net.nodes.size, 0);
  }
});

test('a closed way goes on over a tile edge like any other, for doors; nobody is sent along it', () => {
  const net = new RoadNet(), shut = { lanesF: 0, lanesB: 0, walk: false }, path = { cls: 'footway', drive: false };
  net.add('west', [
    edge('8000,500', '8192,501', [977, 61, 1000, 61.2], shut), edge('8000,600', '8192,601', [977, 73, 1000, 73.2], { ...path, walk: false }),
    edge('8000,700', '8192,701', [977, 85, 1000, 85.2], { cls: 'service' }), edge('8000,800', '8192,801', [977, 97, 1000, 97.2], { lanesF: 0, lanesB: 0 }),
  ], WEST, 0, []);
  net.add('east', [
    edge('8192,502', '8400,505', [0, 61.4, 25, 61.6]), edge('8192,602', '8400,605', [0, 73.4, 25, 73.6], path),
  ], EAST, 0, []);
  const [closed, open] = net.drive.filter((e) => e.a.key === '8192,501' || e.b.key === '8192,501');
  assert.equal(closed.b, open.a);
  assert.equal(roadsAt(open.a), 1);
  // For siting: every street (a service road is no address) and every path, open or not.
  assert.equal(net.drive.length, 3);
  assert.equal(net.walk.filter((e) => !e.drive).length, 2);
  // For going somewhere: cars on open streets only; people on all that is open to them, a street closed to cars too.
  assert.deepEqual(net.near(1000, 80, 100, 'drive'), [open]);
  assert.deepEqual(net.near(1000, 80, 100, 'walk').map((e) => `${e.owner} ${e.cls} ${e.lanesF}`).sort(), ['east footway 1', 'east minor 1', 'west minor 0', 'west service 1']);
  assert.ok(net.near(1000, 80, 100, 'walk').every((e) => e.walk));
});
