import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Buf } from './geo.ts';
import { HABITS, cityTree, crownTree, farTrees, furnish, lampPosts } from './nycThings.ts';
import { STEPS, readNyc } from './nycTile.ts';
import { COVER, MEDIAN, ROAD, SIDEWALK, Streetplan, THINGS, layGround, readWays, type CityWays } from './nycWays.ts';
import { STYLES, encodeSeed, styleTable, STYLE_DOTS } from './facades.ts';
import { Streets, highestAt } from './underfoot.ts';
import type { EdgeData } from './types.ts';

/** A file as tools/nyc writes it: a head and streams (0 bytes, 1 numbers from zero up, 2 numbers either way). */
function file(head: object, streams: Record<string, [0 | 1 | 2, number[]]>): ArrayBuffer {
  const body: number[] = [], names: [string, number, number, number][] = [];
  for (const [name, [type, values]] of Object.entries(streams)) {
    const from = body.length;
    for (const v of values) {
      if (type === 0) { body.push(v); continue; }
      let u = type === 2 ? (v << 1) ^ (v >> 31) : v;
      do { body.push((u & 127) | (u > 127 ? 128 : 0)); u >>>= 7; } while (u);
    }
    names.push([name, body.length - from, values.length, type]);
  }
  const h = new TextEncoder().encode(JSON.stringify({ v: 1, ...head, streams: names })), out = new Uint8Array(4 + h.length + body.length);
  new DataView(out.buffer).setUint32(0, h.length, true); out.set(h, 4); out.set(body, 4 + h.length);
  return out.buffer;
}
const SIZE = 1024, U = STEPS / SIZE; // a tile of 1024 m: 32 steps to a meter
const m = (v: number) => v * U;
const steps = (a: number[]) => a.map((v, i) => v - (i ? a[i - 1] : 0));

/** Two streets that cross: one 10 m wide along z = 505, one 12 m wide along x = 506, and the four blocks' sidewalks 4 m deep. */
function crossing(extra: Partial<CityWays> = {}): CityWays {
  const box = (x0: number, z0: number, x1: number, z1: number) => [x0, z0, x1, z0, x1, z1, x0, z1];
  const L = (x: number, z: number, sx: number, sz: number) => [x, z, x + 200 * sx, z, x + 200 * sx, z + 4 * sz, x + 4 * sx, z + 4 * sz, x + 4 * sx, z + 200 * sz, x, z + 200 * sz];
  return {
    trees: [], crowns: [], cover: null, things: [],
    streets: [{ pts: [300, 505, 700, 505], width: 10, lanes: 1, park: 2, way: 1, name: 'E 1 ST' }, { pts: [506, 300, 506, 700], width: 12, lanes: 2, park: 2, way: 0, name: '1 AVE' }],
    ground: [
      { kind: ROAD, painted: false, rings: [[300, 500, 500, 500, 500, 300, 512, 300, 512, 500, 700, 500, 700, 510, 512, 510, 512, 700, 500, 700, 500, 510, 300, 510]] },
      { kind: SIDEWALK, painted: false, rings: [L(500, 500, -1, -1)] }, { kind: SIDEWALK, painted: false, rings: [L(512, 500, 1, -1)] },
      { kind: SIDEWALK, painted: false, rings: [L(500, 510, -1, 1)] }, { kind: SIDEWALK, painted: false, rings: [L(512, 510, 1, 1)] },
      { kind: MEDIAN, painted: false, rings: [box(505, 600, 507, 640)] },
    ],
    ...extra,
  };
}
const edge = (pts: number[], width: number, lanesF: number, lanesB: number): EdgeData => ({ a: pts.slice(0, 2).join(), b: pts.slice(-2).join(), pts, ys: pts.filter((_, i) => i % 2).map(() => 0), width, lanesF, lanesB, cls: 'minor', name: null, bridge: false, drive: true, walk: true });
const area = (b: Buf, lift: number, tol = 0.005) => {
  const p = b.pos.read(), idx = b.idx.read();
  let a = 0;
  for (let i = 0; i < idx.length; i += 3) {
    const [A, B, C] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3];
    if (![A, B, C].every((q) => Math.abs(p[q + 1] - lift) < tol)) continue;
    // (Faces up: counted as more, facing down as less.)
    a += ((p[B + 2] - p[A + 2]) * (p[C] - p[A]) - (p[B] - p[A]) * (p[C + 2] - p[A + 2])) / 2;
  }
  return a;
};
const lay = (ways: CityWays, floor: (x: number, z: number) => number = () => 0) => {
  const plan = new Streetplan(ways, SIZE), road = new Buf(), walk = new Buf(), paint = new Buf(), streets = new Streets();
  layGround(plan, { size: SIZE, cell: 8, lifts: { road: 0.1, curb: 0.14 }, floor, ground: floor, road, walk, paint, wet: () => false, built: () => false, green: () => false, stand: (p, h) => streets.stand(p, h) });
  return { plan, road, walk, paint, under: streets.done(SIZE) };
};

test('a file of streets comes out as it was put in', () => {
  const w = readWays(file({ habits: ['round', 'conifer'], strings: ['Acer', 'E 72 ST'] }, {
    tx: [2, steps([m(10), m(8)])], ty: [2, steps([m(20), m(30)])], td: [0, [12, 4]], tk: [0, [0, 1]], th: [0, [36, 0]], tw: [0, [15, 0]], tg: [1, [0, 0]],
    px: [2, [m(5)]], py: [2, [m(6)]], pk: [0, [THINGS.indexOf('hydrant')]], ps: [0, [0]],
    ux: [2, [m(100) / 4]], uy: [2, [m(40) / 4]], ur: [0, [35]], uh: [0, [41]],
    vn: [1, [COVER * 4, COVER * (COVER - 4)]], vk: [0, [1, 3]],
    cn: [1, [2]], cx: [2, [m(-3), m(50)]], cy: [2, [m(7), 0]], cw: [1, [340]], cl: [0, [1]], cp: [0, [2]], cd: [0, [2]], cs: [1, [1]],
    gk: [0, [2]], gs: [0, [1]], gr: [1, [1]], gn: [1, [3]], gx: [2, steps([m(1), m(9), m(9)])], gy: [2, steps([m(1), m(1), m(4)])],
  }), SIZE);
  assert.deepEqual(w.trees, [{ x: 10, z: 20, trunk: 12, habit: 'round', tall: 18, wide: 7.5 }, { x: 8, z: 30, trunk: 4, habit: 'conifer', tall: 0, wide: 0 }]);
  // Measured trees stand as tall as they are; the others by their trunk.
  assert.equal(cityTree(w.trees[0], 0.3).tall, 18); assert.equal(cityTree(w.trees[0], 0.3).wide, 7.5); assert.ok(cityTree(w.trees[1], 0.3).tall > 4);
  assert.deepEqual(w.things, [{ x: 5, z: 6, kind: 'hydrant', sub: 0 }]);
  assert.deepEqual(w.crowns, [{ x: 100, z: 40, wide: 7, tall: 20.5 }]); assert.equal(crownTree(w.crowns[0], 0.3).tall, 20.5);
  assert.equal(w.cover![COVER * 3 + 5], 1); assert.equal(w.cover![COVER * 4], 3);
  assert.deepEqual(w.streets[0].pts, [-3, 7, 47, 7]);
  assert.ok(Math.abs(w.streets[0].width - 10.3632) < 1e-6); assert.equal(w.streets[0].way, 2); assert.equal(w.streets[0].name, 'E 72 ST');
  assert.deepEqual(w.ground, [{ kind: MEDIAN, painted: true, rings: [[1, 1, 9, 1, 9, 4]] }]);
  assert.throws(() => readWays(file({ v: 2, habits: [], strings: [] }, {}), SIZE), /another version/);
});

test('a file of buildings comes out as it was put in', () => {
  const one = (v: number): [1, number[]] => [1, [v]], b0 = (v: number): [0, number[]] => [0, [v]];
  const { buildings, outside } = readNyc(file({ n: 1, kinds: ['brownstone'], strings: ['', '12 E 1 ST'], outside: [[0, 0, m(1), 0, 0, m(1)]] }, {
    bin: one(1000001), x: [2, [m(100)]], y: [2, [m(200)]], ncol: one(4), cx: [2, steps([0, m(6), m(6), 0])], cy: [2, steps([0, 0, m(15), m(15)])],
    nh: one(2), h: [2, [0, 240]], nw: one(1), wa: [2, [0]], wb: [2, [1]], wl: [2, [0]], wh: [2, [1]], wf: b0(0),
    nr: one(1), rh: one(1), rn: one(4), rc: [2, steps([0, 1, 2, 3])], nu: one(0), nt: one(0), no: one(1), on: one(4), oc: [2, steps([0, 1, 2, 3])],
    kind: b0(0), wr: b0(0x6f), wg: b0(0x4a), wb8: b0(0x3a), fl: b0(140), gr: b0(0), bay: b0(76), bits: b0(8), street: b0(0), floors: b0(4), year: one(290), mainh: one(240), addr: one(1), name: one(0),
  }), SIZE);
  const b = buildings[0];
  assert.equal(b.bin, 1000001); assert.equal(b.h, 12); assert.equal(b.year, 1890); assert.equal(b.address, '12 E 1 ST'); assert.equal(b.wall, 0x6f4a3a);
  assert.deepEqual([...b.at], [100, 200, 106, 200, 106, 215, 100, 215]); assert.deepEqual([...b.heights], [0, 12]);
  assert.deepEqual([...b.walls], [0, 1, 0, 1, 0]); assert.deepEqual(b.outlines, [[100, 200, 106, 200, 106, 215, 100, 215]]);
  assert.ok(b.tank && !b.light && !b.pitched && !b.famous); assert.ok(Math.abs(b.floor - 3.5) < 1e-9);
  assert.deepEqual(outside, [[0, 0, 1, 0, 0, 1]]);
});

test('what lies where: the road from curb to curb, and its measure across', () => {
  const plan = new Streetplan(crossing(), SIZE);
  assert.equal(plan.at(400, 505), ROAD); assert.equal(plan.at(400, 498), SIDEWALK); assert.equal(plan.at(400, 490), 0); assert.equal(plan.at(506, 620), MEDIAN); assert.equal(plan.at(-5, 5), 0);
  const a = plan.across(400, 506, 1, 0)!;
  assert.ok(Math.abs(a.width - 10) < 0.8, String(a.width)); assert.ok(Math.abs(a.off + 1) < 0.6, String(a.off));
  // In the middle of the crossing there is no curb to either side; off the road there is nothing to measure.
  assert.equal(plan.across(506, 505, 1, 0), null); assert.equal(plan.across(400, 480, 1, 0), null);
  assert.equal(plan.street(400, 507, 1, 0)?.name, 'E 1 ST'); assert.equal(plan.street(400, 507, 0, 1), null); assert.equal(plan.street(400, 540, 1, 0), null);
});

test('every piece of ground is laid once, facing up, and a curb stands where it meets the road', () => {
  const ways = crossing(), { road, walk, under } = lay(ways);
  const roads = 200 * 10 + 188 * 10 + 12 * 200 + 12 * 190 + 120, walks = 4 * (200 * 4 + 196 * 4), median = 2 * 40;
  assert.ok(Math.abs(area(road, 0.1) - roads) < 1, `${area(road, 0.1)} of ${roads}`);
  assert.ok(Math.abs(area(walk, 0.24) - walks) < 1, `${area(walk, 0.24)} of ${walks}`);
  // (A median lies two centimeters lower: many a sidewalk is drawn inside one, and in the same plane they tear each other to shreds.)
  assert.ok(Math.abs(area(walk, 0.22) - median) < 1, `${area(walk, 0.22)} of ${median}`);
  // The curbs: 0.17 m of face along every edge on the road, all the way round the median.
  const uv = walk.uv.read(), codes = new Set<number>();
  for (let i = 0; i < uv.length; i += 2) if (uv[i] < 0) codes.add(uv[i]);
  assert.deepEqual([...codes].sort(), [-1, -2]);
  assert.ok(Math.abs(highestAt(under, 401.3, 505.2) - 0.1) < 1e-6); assert.ok(Math.abs(highestAt(under, 401.3, 498.2) - 0.24) < 1e-6); assert.equal(highestAt(under, 401.3, 480), 0);
});

test('streets follow the ground: no corner of one lies inside a facet of the terrain', () => {
  const hill = (x: number, z: number) => { const c = 8, i = Math.floor(x / c), j = Math.floor(z / c), h = (a: number, b: number) => Math.sin(a * 0.7) * 2 + Math.cos(b * 0.9) * 1.5, u = x / c - i, v = z / c - j; return u + v <= 1 ? h(i, j) + (h(i + 1, j) - h(i, j)) * u + (h(i, j + 1) - h(i, j)) * v : h(i + 1, j + 1) + (h(i, j + 1) - h(i + 1, j + 1)) * (1 - u) + (h(i + 1, j) - h(i + 1, j + 1)) * (1 - v); };
  const { road } = lay(crossing(), hill), p = road.pos.read(), idx = road.idx.read();
  for (let i = 0; i < idx.length; i += 3) {
    const at = [idx[i], idx[i + 1], idx[i + 2]].map((q) => [p[q * 3], p[q * 3 + 1], p[q * 3 + 2]]), x = (at[0][0] + at[1][0] + at[2][0]) / 3, z = (at[0][2] + at[1][2] + at[2][2]) / 3;
    assert.ok(Math.abs((at[0][1] + at[1][1] + at[2][1]) / 3 - 0.1 - hill(x, z)) < 0.05, `${x} ${z}`);
  }
});

test('things stand at their place on the sidewalk, never on the road, and a crosswalk reaches from curb to curb', () => {
  const ways = crossing({
    things: [{ x: 400, z: 499, kind: 'hydrant', sub: 0 }, { x: 420, z: 501.5, kind: 'basket', sub: 0 }, { x: 440, z: 512, kind: 'rack', sub: 0 }, { x: 440, z: 512, kind: 'rack', sub: 0 }, { x: 490, z: 505, kind: 'crossing', sub: 1 }, { x: 506, z: 480, kind: 'crossing', sub: 0 }],
    trees: [{ x: 380, z: 498.5, trunk: 10, habit: 'airy' }, { x: 360, z: 501, trunk: 30, habit: 'spreading' }, { x: 340, z: 450, trunk: 6, habit: 'small' }],
    crowns: [{ x: 350, z: 440, wide: 9 }, { x: 350, z: 505, wide: 9 }],
  });
  const plan = new Streetplan(ways, SIZE), props: number[] = [], trees: number[] = [], paint = new Buf();
  const known = furnish({ plan, size: SIZE, edges: [edge([300, 505, 506, 505], 10, 1, 0), edge([506, 505, 700, 505], 10, 1, 0), edge([506, 300, 506, 505], 12, 1, 1)], stand: (x, z) => (plan.at(x, z) ? 0.24 : 0), asphalt: () => 0.1, built: () => false, wet: () => false, props, trees, paint });
  assert.equal(known.length, 2);
  const kinds = (k: number) => { const out: [number, number][] = []; for (let i = 0; i < props.length; i += 5) if (props[i + 4] === k) out.push([props[i], props[i + 2]]); return out; };
  for (let i = 0; i < props.length; i += 5) { assert.notEqual(plan.at(props[i], props[i + 2]), ROAD); assert.equal(props[i + 1] >= 0.24, true); }
  assert.ok(Math.abs(kinds(2)[0][0] - 400) < 0.01 && Math.abs(kinds(2)[0][1] - 499) < 0.35); // the hydrant
  assert.ok(kinds(1)[0][1] < 500); // the basket that was on record in the gutter
  assert.equal(kinds(24).length, 2); assert.ok(Math.abs(kinds(24)[0][0] - kinds(24)[1][0]) > 0.8); // two racks side by side
  assert.equal(kinds(5).length, 2); // a pit for each street tree, none in the garden
  assert.equal(trees.length / 7, 4); // (the crown over the road belongs to nobody)
  for (let i = 0; i < trees.length; i += 7) assert.notEqual(plan.at(trees[i], trees[i + 2]), ROAD);
  const P = paint.pos.read(); let low = 1e9, high = -1e9;
  for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i] - 490) < 1.6) { low = Math.min(low, P[i + 2]); high = Math.max(high, P[i + 2]); }
  assert.ok(low > 499.5 && low < 501 && high > 508.5 && high < 510.5, `${low} ${high}`);
});

test('no tree grows out of a roof: on a low terrace it stands, one on record under a house goes', () => {
  const ways = crossing({ trees: [{ x: 340, z: 450, trunk: 10, habit: 'round' }, { x: 360, z: 450, trunk: 10, habit: 'round' }], crowns: [{ x: 340, z: 440, wide: 9 }, { x: 340, z: 460, wide: 9 }, { x: 360, z: 440, wide: 9 }] });
  const plan = new Streetplan(ways, SIZE), trees: number[] = [];
  // Houses west of 350: a terrace of 3 m north of 445, one of 20 m south of it.
  furnish({ plan, size: SIZE, edges: [], stand: () => 0, asphalt: () => 0, built: () => false, wet: () => false, props: [], trees, paint: new Buf(), roof: (x, z) => (x > 350 ? undefined : z < 445 ? 3 : 20) });
  assert.deepEqual([...Array(trees.length / 7)].map((_, i) => [trees[i * 7], trees[i * 7 + 2], trees[i * 7 + 1]]), [[360, 450, 0], [340, 440, 3], [360, 440, 0]]);
});

test('trees grow with their trunk, and each habit is one that is drawn', () => {
  let was = 0;
  for (const trunk of [2, 5, 10, 20, 40]) { const t = cityTree({ x: 0, z: 0, trunk, habit: 'round' }, 0.5); assert.ok(t.tall > was && t.tall < 22); was = t.tall; }
  assert.ok(cityTree({ x: 0, z: 0, trunk: 20, habit: 'columnar' }, 0.5).wide < cityTree({ x: 0, z: 0, trunk: 20, habit: 'spreading' }, 0.5).wide / 2);
  for (let i = 0; i < 50; i++) { const t = crownTree({ x: 0, z: 0, wide: 3 + i / 4 }, i / 50); assert.ok(t.kind >= 10 && t.kind < 10 + HABITS.length && t.tall > 3 && t.tall < 26); }
  const far = farTrees(crossing({ trees: [{ x: 5, z: 5, trunk: 3, habit: 'round' }, { x: 9, z: 5, trunk: 14, habit: 'round' }] }), SIZE, () => 2, () => false);
  assert.equal(far.length, 7); assert.equal(far[1], 2);
});

test('every style of facade has its number, and the shader its row', () => {
  // (A wall's seed holds the style in five bits, under the kind of its street level.)
  assert.ok(STYLES.length <= 32, String(STYLES.length));
  assert.equal(new Set(STYLES.map((s) => s.name)).size, STYLES.length);
  assert.equal(styleTable().length, STYLES.length * STYLE_DOTS * 4);
  assert.ok(![...styleTable()].some(Number.isNaN));
  for (const need of ['federal', 'townhouse', 'rowbrick', 'frame', 'loft', 'project', 'condobrick', 'pier', 'grid', 'arch', 'civic', 'church', 'store', 'industrial', 'blank', 'beaux', 'rear']) assert.ok(STYLES.some((s) => s.name === need), need);
  const s = encodeSeed(0.4, false, 31, 7); assert.equal(Math.floor(s / 128), 7); assert.equal(Math.floor((s % 128) / 4), 31);
});

test('a lamp on record stands beside the asphalt with its arm over it, one in a park has none', () => {
  const m = (v: number) => v, w: CityWays = { trees: [], crowns: [], cover: null, streets: [], things: [{ x: 500, z: 492.5, kind: 'lamp', sub: 0 }, { x: 500, z: 504, kind: 'lamp', sub: 0 }, { x: 500, z: 700, kind: 'lamp', sub: 0 }],
    ground: [{ kind: ROAD, sub: 0, painted: false, rings: [[m(0), 494, 1000, 494, 1000, 506, 0, 506]] }] } as unknown as CityWays;
  const [a, b, c] = lampPosts(new Streetplan(w, 1000), 1000, () => true);
  assert.ok(!a.park && Math.cos(a.turn) > 0.9, 'north of the road its arm points south');
  assert.ok(!b.park && (b.z < 494 || b.z > 506), 'drawn on the road, it stands beside it');
  assert.ok(c.park);
});
