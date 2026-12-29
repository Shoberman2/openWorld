import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { Euler, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import type { EdgeData, SignalData } from './build/types.ts';
import { RoadNet, along, laneOffset } from './net.ts';
import type { EarthPedestrians as Walkers, EarthTraffic as Traffic } from './traffic.ts';

// The engine looks at the page when it loads; this is all of one it needs here.
const page = { dataset: {}, style: {}, getContext: () => null, addEventListener() {}, append() {} };
Object.assign(globalThis, {
  location: { search: '', href: 'http://localhost/' }, window: globalThis, localStorage: { getItem: () => null, setItem() {} },
  document: { documentElement: page, body: page, createElement: () => page, addEventListener() {}, querySelector: () => null, getElementById: () => null },
});
let EarthTraffic: typeof Traffic, EarthPedestrians: typeof Walkers, lights: typeof import('../post/lights.ts').lights, shared: typeof import('../engine.ts').shared;
before(async () => {
  ({ EarthTraffic, EarthPedestrians } = await import('./traffic.ts'));
  ({ lights } = await import('../post/lights.ts'));
  ({ shared } = await import('../engine.ts'));
});
/** The same chances every run. */
function seeded(seed: number) {
  const was = Math.random;
  Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  return () => { Math.random = was; };
}

type Hill = (x: number, z: number) => number;
const flat: Hill = () => 0;
/** A hillside: 9 up in 100 to the east, 6 down in 100 to the south. */
const slope: Hill = (x, z) => 0.09 * x - 0.06 * z;
const G = 90, N = 5;
/** A town: two-way avenues of two lanes each way, narrower streets, a one-way pair, lights at every other corner. */
function town(h: Hill) {
  const list: EdgeData[] = [], signals: SignalData[] = [];
  const road = (a: [number, number], b: [number, number], width: number, lanesF: number, lanesB: number) => {
    const pts: number[] = [], ys: number[] = [];
    for (let i = 0; i <= 12; i++) { const x = (a[0] + ((b[0] - a[0]) * i) / 12) * G, z = (a[1] + ((b[1] - a[1]) * i) / 12) * G; pts.push(x, z); ys.push(h(x, z)); }
    list.push({ a: a.join(), b: b.join(), pts, ys, width, lanesF, lanesB, cls: 'tertiary', name: null, bridge: false, drive: true, walk: true });
  };
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    if (i < N - 1) road([i, j], [i + 1, j], 13.2, 2, 2);
    if (j < N - 1) { if (i === 2) road([i, j], [i, j + 1], 7, 2, 0); else road([i, j], [i, j + 1], 7, 1, 1); }
    if ((i + j) % 2) signals.push({ key: `${i},${j}`, x: 0, y: 0, z: 0, phase: (i * 7 + j * 11) % 30, ref: 0 });
  }
  const net = new RoadNet();
  net.add('town', list, 0, 0, signals);
  return net;
}
const MID = new Vector3((G * (N - 1)) / 2, 0, (G * (N - 1)) / 2);
const HALF: Record<string, number> = { sedan: 0.92, taxi: 0.95, suv: 0.975, pickup: 0.99, van: 1.02, bus: 1.27, truck: 1.17 };
type Car = Traffic['cars'][number];
/** Where a point of a car is in the world. */
const at = (c: { pos: Vector3; pitch: number; heading: number; bank: number }, x: number, y: number, z: number) =>
  new Vector3(x, y, z).applyMatrix4(new Matrix4().compose(c.pos, new Quaternion().setFromEuler(new Euler(-c.pitch, c.heading, c.bank, 'YXZ')), new Vector3(1, 1, 1)));
const overlap = (a: Car, b: Car) => {
  const box = (c: Car) => [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([l, w]) => at(c, w * (HALF[c.type.id] - 0.08), 0, l * (c.type.length / 2 - 0.1)));
  const A = box(a), B = box(b);
  for (const P of [A, B]) for (let i = 0; i < 2; i++) {
    const nx = P[i + 1].z - P[i].z, nz = P[i].x - P[i + 1].x, on = (Q: Vector3[]) => Q.map((p) => p.x * nx + p.z * nz), p = on(A), q = on(B);
    if (Math.max(...p) < Math.min(...q) || Math.max(...q) < Math.min(...p)) return false;
  }
  return true;
};

test("a town's traffic keeps right: on the road, in lane, apart, smooth, with lamps that mean it", () => {
  const back = seeded(11);
  try {
    const t = new EarthTraffic(town(slope), 90, 0.15, 10);
    t.afoot = false;
    const dt = 1 / 30, was = new Map<Car, { x: number; z: number; v: number; h: number }>();
    let touches = 0, pairs = 0, lane = 0, straight = 0, hard = 0, steps = 0, braked = 0, stood = 0, signalled = 0, turned = 0, steered = 0, met = 0;
    for (let f = 0; f < 30 * 70; f++) {
      t.update(dt, MID);
      const live = t.cars.filter((c) => c.live);
      for (const c of live) {
        assert.ok(Number.isFinite(c.pos.x + c.pos.y + c.pos.z + c.heading + c.pitch + c.bank + c.speed + c.accel + Object.values(c.pose).reduce((a: number, b) => a + Number(b), 0)));
        const p = was.get(c), moved = p ? Math.hypot(c.pos.x - p.x, c.pos.z - p.z) : 99;
        if (p && moved < 3) {
          steps++;
          assert.ok(moved < c.speed * dt * 1.6 + 0.12, `a leap of ${moved.toFixed(2)} m at ${c.speed.toFixed(1)} m/s`);
          if ((c.speed - p.v) / dt < -4.5) hard++;
          if (c.accel < -1.5 && c.speed > 0.5) { assert.ok(c.pose.brake); braked++; }
          if (c.speed === 0) { assert.ok(c.pose.brake, 'standing in traffic it holds the brake'); stood++; }
          if (c.accel > 0.5 && c.speed > 1) assert.ok(!c.pose.brake);
          // Its nose is where its front wheels point.
          const rate = Math.atan2(Math.sin(c.heading - p.h), Math.cos(c.heading - p.h)) / dt;
          // (Following a road round its corner is no turn: that is what the town's own four corners are.)
          const edge = (v: number) => v < 20 || v > G * (N - 1) - 20;
          if (Math.abs(rate) > 0.35 && c.type.id !== 'bike' && !(edge(c.pos.x) && edge(c.pos.z))) { turned++; if (Math.sign(c.pose.steer) === Math.sign(rate)) steered++; if (c.sign) signalled++; }
        }
        was.set(c, { x: c.pos.x, z: c.pos.z, v: c.speed, h: c.heading });
      }
      if (f < 300 || f % 10) continue;
      for (const c of live) {
        // All four tires on the hillside, the uphill and the downhill ones alike.
        if (c.type.id !== 'bike') for (const z of [c.type.front, c.type.rear]) for (const x of [-1, 1]) {
          const w = at(c, x * (HALF[c.type.id] - 0.15), 0, z), gap = w.y - slope(w.x, w.z);
          assert.ok(gap > -0.025 && gap < 0.05, `${c.type.id} tire ${(gap * 100).toFixed(1)} cm off the road`);
          met++;
        }
        // In the middle of a block, in the middle of its lane.
        if (c.s > 25 && c.leg.e.len - c.s > 25 && c.type.id !== 'bike') {
          const q = along(c.leg.e, c.leg.dir > 0 ? c.s : c.leg.e.len - c.s, { x: 0, z: 0, y: 0, tx: 0, tz: 0 });
          const off = ((c.pos.x - q.x) * -q.tz + (c.pos.z - q.z) * q.tx) * c.leg.dir;
          straight++;
          if (Math.abs(off - laneOffset(c.leg.e, c.leg.dir, c.lane)) < 0.15) lane++;
          if (c.leg.e.lanesB) assert.ok(off > 0, 'on its own side of the road');
        }
      }
      const cars = live.filter((c) => c.type.id !== 'bike');
      for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) if (cars[i].pos.distanceTo(cars[j].pos) < 13) { pairs++; if (overlap(cars[i], cars[j])) touches++; }
    }
    assert.ok(steps > 50_000 && met > 20_000 && braked > 500 && stood > 500 && turned > 500, JSON.stringify({ steps, met, braked, stood, turned }));
    assert.ok(lane / straight > 0.99, `${lane} of ${straight} in lane`);
    assert.ok(touches / pairs < 0.002, `${touches} touches in ${pairs} close pairs`);
    assert.ok(hard / steps < 0.005, 'hardly anyone stands on the brakes');
    assert.ok(steered / turned > 0.97, `front wheels turned in with the car ${steered}/${turned}`);
    assert.ok(signalled / turned > 0.9, `and it had said so ${signalled}/${turned}`);
  } finally { back(); }
});

test('one draw for the bodies and one for the lamps of each kind, whatever they are doing; the night costs one light a car, as before', () => {
  const back = seeded(3);
  try {
    const t = new EarthTraffic(town(flat), 110, 0.2, 6), meshes: InstancedMesh[] = [];
    t.group.traverse((o) => { if ((o as InstancedMesh).isInstancedMesh) meshes.push(o as InstancedMesh); });
    // Seven kinds of car and the bike.
    assert.equal(meshes.length, 16);
    assert.equal(meshes.filter((m) => m.castShadow).length, 8);
    const pushed: number[][] = [], push = lights.push;
    lights.push = (...a: number[]) => { pushed.push(a); };
    try {
      for (let f = 0; f < 90; f++) t.update(1 / 30, MID);
      assert.equal(pushed.length, 0, 'none by day');
      lights.enabled = true; shared.uNight.value = 1;
      t.update(1 / 30, MID);
      const near = t.cars.filter((c) => c.live && c.type.id !== 'bike' && Math.hypot(c.pos.x - MID.x, c.pos.z - MID.z) < 150);
      assert.ok(near.length > 5);
      assert.equal(pushed.length, near.length);
      assert.ok(pushed.every((a) => a[3] === 13 && Math.abs(a[4] - 0.95 * 1.5) < 1e-9));
    } finally { lights.push = push; lights.enabled = false; shared.uNight.value = 0; }
    const live = t.cars.filter((c) => c.live).length;
    assert.equal(meshes.filter((m) => m.castShadow).reduce((a, m) => a + m.count, 0), live);
    // A smaller budget (a slow GPU, VR) draws fewer.
    t.budget = 20;
    t.update(1 / 30, MID);
    assert.ok(t.cars.filter((c) => c.live).length <= 20);
    assert.ok(meshes.every((m) => m.geometry.attributes.aDrive && m.geometry.attributes.position.count > 0));
  } finally { back(); }
});

test("someone's own car leaves the curb, drives its way with the rest and parks: lamps, slope and all", () => {
  const net = town(slope), edge = (a: string, b: string) => { for (const e of net.drive) { if (e.a.key === a && e.b.key === b) return { e, dir: 1 as const }; if (e.b.key === a && e.a.key === b) return { e, dir: -1 as const }; } throw Error(`${a} ${b}`); };
  const t = new EarthTraffic(net, 0, 0);
  t.afoot = false;
  // East two blocks, then south, then a stop half way down the block.
  const ride = t.ride({ steps: [edge('0,1', '1,1'), edge('1,1', '2,1'), edge('2,1', '3,1'), edge('3,1', '3,2')], from: 20, to: 60 }, 2.8, 1.52);
  assert.equal(ride.state, 'curb');
  const start = ride.pos.clone(), state = (q: { state: string }) => q.state, seen = { out: 0, in: 0, turn: 0, brake: 0 };
  t.update(1 / 30, MID);
  assert.ok(ride.pos.distanceTo(start) < 1e-6 && !ride.signal && !ride.brake);
  ride.go = true;
  let last = ride.run, tick = ride.tick, sign = 0;
  for (let f = 0; f < 30 * 120 && state(ride) !== 'parked'; f++) {
    t.update(1 / 30, MID);
    assert.equal(ride.tick, ++tick);
    assert.ok(ride.run >= last && Number.isFinite(ride.pos.x + ride.pitch + ride.bank + ride.steer));
    last = ride.run;
    for (const z of [0.9, -0.95]) for (const x of [-0.68, 0.68]) { const w = at(ride, x, 0, z); assert.ok(Math.abs(w.y - slope(w.x, w.z) - 0.015) < 0.03, 'its wheels are on the street'); }
    sign = ride.signal;
    if (sign === 1 && ride.run < 6) seen.out++;
    if (sign === -1 && ride.run > 285) seen.in++;
    if (sign === -1 && ride.run > 220 && ride.run < 262) seen.turn++;
    if (ride.brake) seen.brake++;
  }
  assert.equal(state(ride), 'parked');
  assert.ok(Math.abs(ride.run - (70 + 90 + 90 + 60)) < 1.5, `drove ${ride.run.toFixed(1)} m`);
  assert.ok(seen.out && seen.in && seen.turn && seen.brake, JSON.stringify(seen));
  assert.ok(ride.speed === 0 && !ride.brake && !ride.signal, 'parked, it goes dark');
  const side = ride.pos.x - 3 * G;
  assert.ok(side < -1.5, `heading south it parks at its own curb: ${side.toFixed(2)}`);
  t.unride(ride);
  // Away from the screen a car simply covers the ground, and the same places come out.
  const quick = t.ride({ steps: [edge('0,1', '1,1'), edge('1,1', '2,1')], from: 20, to: 60 }, 2.8, 1.52);
  quick.go = true;
  for (let i = 0; i < 100 && state(quick) !== 'parked'; i++) t.coast(quick, 1);
  assert.equal(state(quick), 'parked');
  assert.ok(Math.abs(quick.pos.x - (G + 60)) < 0.5);
});

test('a road that goes away takes its cars with it, and nobody is drawn on it', () => {
  const back = seeded(9);
  try {
    const net = town(flat), t = new EarthTraffic(net, 40, 0);
    for (let f = 0; f < 60; f++) t.update(1 / 30, MID);
    assert.ok(t.cars.some((c) => c.live));
    net.remove('town');
    t.update(1 / 30, MID);
    assert.ok(t.cars.every((c) => !c.live));
    let drawn = 0;
    t.group.traverse((o) => { if ((o as InstancedMesh).isInstancedMesh) drawn += (o as InstancedMesh).count; });
    assert.equal(drawn, 0);
  } finally { back(); }
});

test('people spread over the ways by the meter, not over the pieces: no crowd where short ones meet, and few on a lone path', () => {
  const path = (x0: number, x1: number, z: number, z1 = z): EdgeData => ({ a: `${x0},${z}`, b: `${x1},${z1}`, pts: [x0, z, x1, z1], ys: [0, 0], width: 3, lanesF: 1, lanesB: 1, cls: 'footway', name: null, bridge: false, drive: false, walk: true });
  const back = seeded(4);
  try {
    // A long path, twelve pieces of two meters in the middle of it with a stub each, and the long path goes on.
    const net = new RoadNet(), list = [path(-180, 60, 0)];
    for (let i = 0; i < 12; i++) list.push(path(60 + i * 2, 62 + i * 2, 0), path(60 + i * 2, 60 + i * 2, 0, 2));
    list.push(path(84, 180, 0)); net.add('shore', list, 0, 0, []);
    const p = new EarthPedestrians(net, 60, () => false), at = new Vector3(0, 0, 0); let short = 0, all = 0;
    for (let f = 0; f < 900; f++) { p.update(1 / 30, at); if (f % 90) continue; for (const q of (p as unknown as { peds: { leg: { e: { len: number } } | null }[] }).peds) if (q.leg) { all++; if (q.leg.e.len < 3) short++; } }
    const share = short / all; assert.ok(share < 0.3, `${(share * 100).toFixed(0)}% on 48 of 384 meters`);
    // A path of its own, 100 m long: twenty of the sixty, not all.
    const lone = new RoadNet(); lone.add('pier', [path(-50, 50, 0)], 0, 0, []); const l = new EarthPedestrians(lone, 60, () => false);
    for (let f = 0; f < 90; f++) l.update(1 / 30, at);
    const out = (l as unknown as { peds: { leg: unknown }[] }).peds.filter((q) => q.leg).length; assert.ok(out > 5 && out <= 21, `${out}`);
  } finally { back(); }
});
