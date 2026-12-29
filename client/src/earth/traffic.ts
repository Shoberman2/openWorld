// Cars and pedestrians on the streamed road network: lanes, one-ways, signals, hills, bridges.
import { lights } from '../post/lights.ts';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { weld } from '../weld.ts';
import { makeTypes, pickType, type CarType, type TypeId } from '../traffic.ts';
import { quality, shared } from '../engine.ts';
import { CarFleet, type Pose } from '../carFleet.ts';
import { FINISH, LAMP, type VehicleShape } from '../carShape.ts';
import { Bend, blink, cruise, follow, press, slowFor, stopping, turnBy, type Pedals } from '../driving.ts';
import { Crowd, type CrowdMember } from './crowd.ts';
import { along, approachGroup, curbLane, curbOffset, junctionReach, laneOffset, roadsAt, signalState, type NEdge, type NNode, type RoadNet, type Way } from './net.ts';

// Paint like the game's procedural cars: real-world whites, greys and blacks, plus the dusty reds,
// teals, beiges and sage greens its pickups and jeeps wear.
const PAINT: [number, number][] = [
  [0xe9eaea, 18], [0x1c1e21, 14], [0x6a6e73, 12], [0xa7abaf, 10], [0x2a4a6b, 7], [0x9a2f2a, 8], [0x2f6f6a, 7], [0xc9b79a, 7], [0x7d8f6e, 5], [0x6b4a3a, 3], [0xd8cbb4, 4],
];
const PAINT_SUM = PAINT.reduce((a, p) => a + p[1], 0);
function paint() {
  let r = Math.random() * PAINT_SUM;
  for (const [c, w] of PAINT) { r -= w; if (r <= 0) return c; }
  return PAINT[0][0];
}

/** A car type, or the bicycle (with its rider), which shares the lanes with them; or someone's own car, which its owner draws. */
type VType = Omit<CarType, 'id'> & { id: TypeId | 'bike' | 'ride' };

/** Paint a piece one color (vertex colors; the instance color stays white for bikes). */
export function tint(g: THREE.BufferGeometry, c: number) {
  const geo = g.index ? g.toNonIndexed() : g;
  const col = new THREE.Color(c), arr = new Float32Array(geo.attributes.position.count * 3);
  for (let i = 0; i < arr.length; i += 3) { arr[i] = col.r; arr[i + 1] = col.g; arr[i + 2] = col.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  if (geo.attributes.uv) geo.deleteAttribute('uv');
  return geo;
}

/** A city bike with a cyclist riding it (jacket, jeans, a helmet), facing +Z, wheels on y = 0. */
function bikeType(): VType {
  const R = 0.34, D = 0x2a2d32;
  const frame = [0x2f6f6a, 0x9a2f2a, 0x1c1e21, 0xd8cbb4][Math.floor(Math.random() * 4)];
  /** A painted piece, and what it is made of (see carShape.ts). */
  const part = (g: THREE.BufferGeometry, c: number, kind: number) => {
    const geo = tint(g, c), n = geo.attributes.position.count;
    geo.setAttribute('aFinish', new THREE.BufferAttribute(new Float32Array(n).fill(kind), 1));
    geo.setAttribute('aHub', new THREE.BufferAttribute(new Float32Array(n * 4), 4));
    return geo;
  };
  const tube = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number, c: number) => {
    const a = new THREE.Vector3(ax, ay, az), b = new THREE.Vector3(bx, by, bz);
    const g = new THREE.CylinderGeometry(r, r, a.distanceTo(b), 6);
    g.applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()), new THREE.Vector3(1, 1, 1)));
    return part(g, c, c === frame ? FINISH.livery : c === D ? FINISH.trim : FINISH.rubber);
  };
  const jacket = [0x2b3a55, 0x3d5a3d, 0x6b2e2e, 0x1f1f24, 0x8a7a5c][Math.floor(Math.random() * 5)];
  const jeans = 0x2f4466, skin = [0xe8bf9c, 0xc89068, 0x8d5a3b, 0x6d4229][Math.floor(Math.random() * 4)], helmet = [0xf2f1ee, 0x1c1e21, 0xd8452f][Math.floor(Math.random() * 3)];
  const solid = (g: THREE.BufferGeometry, c: number) => part(g, c, c === helmet ? FINISH.livery : c === D ? FINISH.trim : FINISH.rubber);
  const parts = [
    solid(new THREE.TorusGeometry(R, 0.03, 6, 18).rotateY(Math.PI / 2).translate(0, R, -0.52), D),
    solid(new THREE.TorusGeometry(R, 0.03, 6, 18).rotateY(Math.PI / 2).translate(0, R, 0.52), D),
    tube(0, R, -0.52, 0, 0.32, 0, 0.025, frame), tube(0, R, -0.52, 0, 0.85, -0.18, 0.022, frame), tube(0, 0.32, 0, 0, 0.86, -0.16, 0.028, frame),
    tube(0, 0.32, 0, 0, 0.8, 0.36, 0.028, frame), tube(0, 0.86, -0.16, 0, 0.88, 0.34, 0.024, frame), tube(0, 0.8, 0.36, 0, R, 0.52, 0.02, D),
    tube(-0.25, 1.04, 0.42, 0.25, 1.04, 0.42, 0.018, D), tube(0, 0.8, 0.36, 0, 1.04, 0.4, 0.02, D),
    solid(new THREE.BoxGeometry(0.12, 0.05, 0.24).translate(0, 0.98, -0.2), D),
    // The rider, leaning onto the bars.
    solid(new THREE.CapsuleGeometry(0.15, 0.36, 3, 8).scale(1.05, 1, 0.75).rotateX(0.45).translate(0, 1.3, -0.05), jacket),
    solid(new THREE.CylinderGeometry(0.045, 0.05, 0.1, 8).translate(0, 1.56, 0.06), skin),
    solid(new THREE.SphereGeometry(0.1, 10, 8).scale(0.9, 1.15, 1).translate(0, 1.66, 0.11), skin),
    solid(new THREE.SphereGeometry(0.115, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.95, 0.85, 1.15).translate(0, 1.69, 0.1), helmet),
    tube(0.17, 1.48, 0.05, 0.22, 1.06, 0.4, 0.045, jacket), tube(-0.17, 1.48, 0.05, -0.22, 1.06, 0.4, 0.045, jacket),
    solid(new THREE.SphereGeometry(0.04, 6, 4).translate(0.22, 1.05, 0.41), skin), solid(new THREE.SphereGeometry(0.04, 6, 4).translate(-0.22, 1.05, 0.41), skin),
    tube(0.1, 1.0, -0.18, 0.1, 0.62, 0.12, 0.065, jeans), tube(0.1, 0.62, 0.12, 0.08, 0.32, 0.05, 0.05, jeans),
    tube(-0.1, 1.0, -0.18, -0.1, 0.72, -0.1, 0.065, jeans), tube(-0.1, 0.72, -0.1, -0.08, 0.32, -0.08, 0.05, jeans),
    solid(new THREE.BoxGeometry(0.09, 0.07, 0.24).translate(0.08, 0.3, 0.09), D), solid(new THREE.BoxGeometry(0.09, 0.07, 0.24).translate(-0.08, 0.3, -0.04), D),
  ];
  for (const g of parts) if (!g.attributes.normal) g.computeVertexNormals();
  const lamp = part(new THREE.SphereGeometry(0.045, 6, 4).translate(0, 0.9, 0.48), 0xfff2c8, LAMP.head);
  const tail = part(new THREE.SphereGeometry(0.035, 6, 4).translate(0, 0.86, -0.45), 0xff2a1a, LAMP.sign);
  // Up by the thickness of its tires: it rolls on the road, not in it.
  return { id: 'bike', length: 1.8, speed: 5.5, front: 0.52, rear: -0.52, wheel: R, body: weld(mergeGeometries(parts)!.translate(0, 0.03, 0)), lights: mergeGeometries([lamp, tail])!.translate(0, 0.03, 0) };
}

/** Bikes keep off the fast roads. */
const NO_BIKES = new Set(['motorway', 'trunk']);

interface Leg { e: NEdge; dir: 1 | -1 }
/**
 * A car's turn at a junction, kept from before it drives in until its tail is out the other side: meanwhile nothing
 * whose way crosses its own goes. `pts`: its way through (x, z), from the line it waits at to clear of the junction.
 */
interface Hold {
  car: Car; n: NNode; inLeg: Leg; inLane: number; outLeg: Leg; outLane: number; pts: number[];
  /** The car has reached this junction's roads; and, once it has left the road it took out of it, how far past the junction that road's end is. */
  entered: boolean; past: number;
  /** Taken together with the junction before it (too close to stand between): its light is not waited for again. */
  linked: boolean;
}
/**
 * A car that has stood at a junction's line a while, kept out by the cars crossing its way: from then on nobody new
 * goes across its way, so it gets its turn (the car turning across a stream of oncoming traffic, the one from a side street).
 */
interface Claim {
  car: Car; n: NNode; since: number; seen: number; pts: number[];
  /** Set when what it waits for is room on the road beyond (this road, this lane), not the crossing cars. */
  out: Leg | null; lane: number;
}
interface Car extends Pedals {
  type: VType;
  leg: Leg; next: Leg | null;
  /** The roads after `next`, where they are settled already: a ride's whole way, or the way on from a link too short to stand on. */
  after: Leg[];
  lane: number; s: number; max: number;
  pos: THREE.Vector3; heading: number; pitch: number;
  live: boolean;
  paint: THREE.Color;
  holds: Hold[];
  /** Seconds it has waited at a junction for room on the road beyond. */
  stuck: number;
  /** Seconds it has stood without moving at all. */
  idle: number;
  /** Seconds it has stood at a junction's line with other cars crossing its way, and its claim to go next once that has been long. */
  wait: number;
  claim: Claim | null;
  ride: Guest | null;
  /** The road it came from and the lane it had there (its back wheels may still be on it), and its line from there onto this one. */
  from: Leg | null; fromLane: number; back: Bend | null;
  /** Its line onto the next road, and what that was worked out for. */
  bend: Bend | null; bendTo: Leg | null; bendLane: number;
  /** Which way it means to turn, and the way it turned onto this road (1 left, -1 right, 0 neither). */
  sign: number; turned: number;
  /** How it shows, and how far it leans with the slope across the road. */
  pose: Pose; bank: number;
  /** Where its line had it last (x, y, z, heading), and what is left of a jump in that line: taken back smoothly, never at once. */
  was: [number, number, number, number]; slack: [number, number, number, number];
}

/**
 * Someone's own car on the road (an agent's, a taxi): it keeps to the same lanes, lights and right of way as the
 * rest of the traffic, along a way it is given, and its owner draws it where this says it is.
 */
export interface Ride {
  readonly pos: THREE.Vector3;
  heading: number;
  speed: number;
  /** Meters driven so far. */
  run: number;
  /** Standing at the curb where it starts, driving, stopped where its way ends; or its road is no longer there. */
  state: 'curb' | 'road' | 'parked' | 'lost';
  /** Set by its owner: pull out as soon as the lane is clear. */
  go: boolean;
  /** Its length as it is drawn (its owner may draw it larger than life from high above): the room it takes in its lane. */
  length: number;
  /** Counts the steps the traffic has taken it. */
  tick: number;
  /** How it stands on the road: its nose up (radians), and its left side up. */
  pitch: number; bank: number;
  /** Its front wheels (radians, left is positive), its brake lamps, and the indicator lit this moment (1 left, -1 right). */
  steer: number; brake: boolean; signal: number;
}
interface Guest extends Ride { width: number; from: number; to: number; at: number; last: number; through: boolean; car: Car }

const endNode = (l: Leg) => (l.dir > 0 ? l.e.b : l.e.a);
const startNode = (l: Leg) => (l.dir > 0 ? l.e.a : l.e.b);
const lanesOf = (l: Leg) => (l.dir > 0 ? l.e.lanesF : l.e.lanesB);
const same = (a: Leg, b: Leg) => a.e === b.e && a.dir === b.dir;
const key = (l: Leg, lane: number) => `${l.e.id}:${l.dir}:${lane}`;
const newCar = (type: VType, leg: Leg, max: number, paint: THREE.Color): Car => ({
  type, leg, next: null, after: [], lane: 0, s: 0, speed: 0, accel: 0, brake: false, max, pos: new THREE.Vector3(), heading: 0, pitch: 0, live: false, paint,
  holds: [], stuck: 0, idle: 0, wait: 0, claim: null, ride: null, from: null, fromLane: 0, back: null, bend: null, bendTo: null, bendLane: 0,
  sign: 0, turned: 0, pose: { steer: 0, spin: 0, dive: 0, lean: 0, brake: false, signal: 0 }, bank: 0, was: [0, 0, 0, 0], slack: [0, 0, 0, 0],
});
const smooth = (k: number) => { const t = Math.min(1, Math.max(0, k)); return t * t * (3 - 2 * t); };
/** A car's tail is out of a junction once it is this far past its middle. */
const outReach = (n: NNode, e: NEdge) => junctionReach(n, e) - 2;
/** How fast someone's own car drives, and the meters over which it swings out from the curb and back in. */
const RIDE_SPEED = 8.6, PULL = 9;
/** How far from the road's edge a car stands at the curb. */
export const CURB_GAP = 0.35;
/** How near two cars' ways through a junction may run: a car's width and a little air. */
const CLEAR = 2.4;
/** The extra room a long vehicle takes as it swings through a turn. */
const swing = (c: Car) => Math.max(0, c.type.length - 5.5) * 0.25;
/** The room a standing car takes in a queue beyond its own length, and the clear road a new car needs ahead and behind. */
const QUEUE_GAP = 2.5, SPAWN_GAP = 12;
/** Seconds a car stands at the line, kept out by crossing cars, before it is its turn next. */
const CLAIM_AFTER = 4;
/** A turn kept this long without being taken is given up for a moment, so two cars waiting on each other come unstuck. */
const CLAIM_FOR = 30;
/** A car that has not moved at all for this long leaves the road: nothing may stand for good. */
const GIVE_UP = 90;
/** With more than this share of the cars standing still, the streets are full. */
const PACKED = 0.36;
const NO_SHAPE = new THREE.BufferGeometry(), NO_PAINT = new THREE.Color(0xffffff);
/** How far over the road's surface the tires stand: the road is drawn a hair toward the eye (see `overlay` in style.ts). */
const ROAD_GAP = 0.015;
/** No turn at a junction begins farther out than this. */
const BEND_MAX = 14;

/** A point of a car's line on the road's surface: which way it goes there, and how the ground slopes (rise per meter along x and z). */
interface Point { x: number; y: number; z: number; tx: number; tz: number; gx: number; gz: number }
const point = (): Point => ({ x: 0, y: 0, z: 0, tx: 0, tz: 1, gx: 0, gz: 0 });
const flat = { x: 0, z: 0, y: 0, tx: 0, tz: 0 };

/** How the ground slopes where roads meet, from how steeply each of them leaves (null: they do not tell). */
function groundAt(n: NNode): { x: number; z: number } | null {
  let xx = 0, xz = 0, zz = 0, xs = 0, zs = 0;
  for (const e of n.edges) {
    if (e.bridge || !e.alive || e.len < 2) continue;
    const d = Math.min(12, e.len);
    along(e, e.a === n ? d : e.len - d, flat);
    const dx = flat.x - n.x, dz = flat.z - n.z, l = Math.hypot(dx, dz);
    if (l < 1) continue;
    const x = dx / l, z = dz / l, rise = (flat.y - (e.a === n ? e.ys[0] : e.ys[e.ys.length - 1])) / l;
    xx += x * x; xz += x * z; zz += z * z; xs += x * rise; zs += z * rise;
  }
  const det = xx * zz - xz * xz, all = xx + zz;
  return det > all * all * 0.03 ? { x: (xs * zz - zs * xz) / det, z: (zs * xx - xs * xz) / det } : null;
}
const tilts = new WeakMap<NEdge, { na: number; nb: number; a: number; b: number }>();
/**
 * How much a road rises to its right (seen from its first end), `u` meters along it. A street across a hillside is
 * drawn lying on the hill, but the network knows only the height of its middle line: the streets that cross it tell the rest.
 */
function tilt(e: NEdge, u: number) {
  if (e.bridge) return 0;
  let t = tilts.get(e);
  if (!t || t.na !== e.a.edges.length || t.nb !== e.b.edges.length) {
    const side = (n: NNode, s: number) => {
      const g = groundAt(n);
      if (!g) return null;
      along(e, s, flat);
      return Math.min(0.2, Math.max(-0.2, g.z * flat.tx - g.x * flat.tz));
    };
    const a = side(e.a, 0), b = side(e.b, e.len);
    tilts.set(e, (t = { na: e.a.edges.length, nb: e.b.edges.length, a: a ?? b ?? 0, b: b ?? a ?? 0 }));
  }
  return t.a + (t.b - t.a) * Math.min(1, Math.max(0, u / (e.len || 1)));
}
/** The middle of a road, `s` meters along it as `leg` travels it, its direction evened out over the corners of its line. */
function middle(leg: Leg, s: number, out: Point) {
  const e = leg.e, on = Math.min(e.len, Math.max(0, s)), u = leg.dir > 0 ? on : e.len - on, reach = 2.5;
  const u0 = Math.max(0, u - reach), u1 = Math.min(e.len, u + reach), across = tilt(e, u) * leg.dir;
  along(e, u0, flat);
  const x0 = flat.x, y0 = flat.y, z0 = flat.z;
  along(e, u1, flat);
  const dx = flat.x - x0, dz = flat.z - z0, l = Math.hypot(dx, dz), rise = l > 0.05 ? (flat.y - y0) / l : 0;
  along(e, u, flat);
  const tx = (l > 0.05 ? dx / l : flat.tx) * leg.dir, tz = (l > 0.05 ? dz / l : flat.tz) * leg.dir;
  const up = rise * leg.dir;
  out.tx = tx; out.tz = tz;
  out.gx = up * tx - across * tz; out.gz = up * tz + across * tx;
  // Past the end of the road (its nose, where its way stops there): straight on.
  const over = s - on;
  out.x = flat.x + tx * over; out.z = flat.z + tz * over; out.y = flat.y + up * over;
}

function pointGap(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.min(1, Math.max(0, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0;
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
}
/** How near two straight stretches come to each other (0 where they cross). */
function stretchGap(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number) {
  const turn = (px: number, pz: number, qx: number, qz: number, rx: number, rz: number) => (qx - px) * (rz - pz) - (qz - pz) * (rx - px);
  const a = turn(cx, cz, dx, dz, ax, az), b = turn(cx, cz, dx, dz, bx, bz), c = turn(ax, az, bx, bz, cx, cz), d = turn(ax, az, bx, bz, dx, dz);
  if (a * b < 0 && c * d < 0) return 0;
  return Math.min(pointGap(ax, az, cx, cz, dx, dz), pointGap(bx, bz, cx, cz, dx, dz), pointGap(cx, cz, ax, az, bx, bz), pointGap(dx, dz, ax, az, bx, bz));
}
/** How near two ways (x, z, x, z, ...) come to each other. */
function pathGap(a: number[], b: number[]) {
  let best = Infinity;
  for (let i = 0; i + 3 < a.length; i += 2) for (let j = 0; j + 3 < b.length; j += 2) {
    best = Math.min(best, stretchGap(a[i], a[i + 1], a[i + 2], a[i + 3], b[j], b[j + 1], b[j + 2], b[j + 3]));
  }
  return best;
}

export class EarthTraffic {
  group = new THREE.Group();
  cars: Car[] = [];
  private types: VType[] = [...makeTypes(), bikeType()];
  private fleet: CarFleet<VType['id']>;
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private eu = new THREE.Euler();
  private one = new THREE.Vector3(1, 1, 1);
  private tmp = { x: 0, z: 0, y: 0, tx: 0, tz: 0 };
  private time = 0;
  private nearEdges: NEdge[] = [];
  private nearAt = -1;
  private nearV = -1;
  /** Everyone on the road this step, lane by lane, back to front. */
  private lanes = new Map<string, Car[]>();
  /** The cars with a turn at each junction, and those who have waited long enough to be next. */
  private boxes = new Map<NNode, Hold[]>();
  private claims = new Map<NNode, Claim[]>();
  private frame = 0;
  /** The way through the junction a car last asked for. */
  private asked: number[] = [];
  /** Where a car last found no room: the junction before that road, the road and the lane. */
  private full: { n: NNode; out: Leg; lane: number } | null = null;
  /** The share of cars standing still (smoothed), and how many new cars may come in now (fewer the fuller the streets are). */
  private crowd = 0;
  private fill = 0;
  /** Someone stands at the point the traffic is centered on, and cars stop for them. Nobody does while the city is watched from above. */
  afoot = true;
  /** Cars that are someone's own (agents' cars, taxis): on the same road as the rest, drawn by their owners. */
  private guests: Car[] = [];
  /** Those of them standing at a curb this step: where, and how far out from the road's middle their near side is. */
  private parked: { car: Car; e: NEdge; dir: 1 | -1; s: number; length: number; inner: number }[] = [];
  private nose = point();
  private tail = point();
  private a = { x: 0, z: 0, tx: 0, tz: 1 };
  private b = { x: 0, z: 0, tx: 0, tz: 1 };
  /** How many of the cars are on the road (the rest wait hidden): lowered for slow GPUs and VR. */
  budget: number;

  /** `bikes` more ride with the cars, in the curb lane at bike speed. */
  constructor(public net: RoadNet, count: number, taxiShare: number, bikes = 0) {
    this.budget = count + bikes;
    const want = this.mix();
    const pick = (): TypeId => (Math.random() < taxiShare ? 'taxi' : pickType(Math.random()));
    // Bikes interleaved through the plan, so a lower budget (VR, ?q=low) keeps some of each.
    const plan: VType['id'][] = Array.from({ length: count }, pick);
    for (let i = 0; i < bikes; i++) plan.splice(Math.floor(((i + 0.5) / bikes) * plan.length), 0, 'bike');
    plan.forEach((t) => want[t]++);
    // One instanced draw for the bodies and one for the lamps of each kind.
    this.fleet = new CarFleet(this.types, want, quality.low, shared.uNight);
    this.group.add(this.fleet.group);
    for (const tid of plan) {
      const type = this.types.find((t) => t.id === tid)!;
      this.cars.push(newCar(type, null!, type.speed * (0.75 + Math.random() * 0.35), new THREE.Color(tid === 'taxi' || tid === 'bus' || tid === 'bike' ? 0xffffff : paint())));
    }
  }

  private mix() { return Object.fromEntries(this.types.map((t) => [t.id, 0])) as Record<VType['id'], number>; }

  // ---- order on the road: one lane each, the car ahead, the lights, and whose turn it is at a junction ----

  private list(c: Car) {
    const k = key(c.leg, c.lane);
    let a = this.lanes.get(k);
    if (!a) this.lanes.set(k, (a = []));
    a.push(c);
  }

  /** Off the road: whatever it was holding at a junction is free again. */
  private retire(c: Car) {
    c.live = false;
    c.after.length = 0;
    c.stuck = c.wait = c.idle = 0;
    this.unclaim(c);
    this.release(c, 0);
  }

  private unclaim(c: Car) {
    const q = c.claim;
    if (!q) return;
    c.claim = null;
    const list = this.claims.get(q.n);
    if (!list) return;
    const at = list.indexOf(q);
    if (at >= 0) list.splice(at, 1);
    if (!list.length) this.claims.delete(q.n);
  }

  /** Gives up a car's places in junctions, from the `from`-th it holds on. */
  private release(c: Car, from: number) {
    for (let i = c.holds.length - 1; i >= from; i--) {
      const h = c.holds[i], list = this.boxes.get(h.n);
      if (!list) continue;
      const at = list.indexOf(h);
      if (at >= 0) list.splice(at, 1);
      if (!list.length) this.boxes.delete(h.n);
    }
    c.holds.length = Math.min(c.holds.length, from);
  }

  private spawn(c: Car, around: THREE.Vector3, rMin: number, rMax: number) {
    this.retire(c);
    // Candidates come from a spatial index; refreshed a few times a second, not per car.
    if (this.time - this.nearAt > 0.5 || this.nearV !== this.net.version) {
      this.nearEdges = this.net.near(around.x, around.z, 360, 'drive');
      this.nearAt = this.time; this.nearV = this.net.version;
    }
    const edges = this.nearEdges;
    if (!edges.length) return;
    const bike = c.type.id === 'bike', half = c.type.length / 2;
    for (let tries = 0; tries < 30; tries++) {
      const e = edges[Math.floor(Math.random() * edges.length)];
      if (bike && NO_BIKES.has(e.cls)) continue;
      const s = Math.random() * e.len;
      along(e, s, this.tmp);
      const d = Math.hypot(this.tmp.x - around.x, this.tmp.z - around.z);
      if (d < rMin || d > rMax) continue;
      const dirs: (1 | -1)[] = [];
      if (e.lanesF > 0) dirs.push(1);
      if (e.lanesB > 0) dirs.push(-1);
      if (!dirs.length) continue;
      const leg: Leg = { e, dir: dirs[Math.floor(Math.random() * dirs.length)] };
      const lane = bike ? lanesOf(leg) - 1 : Math.floor(Math.random() * lanesOf(leg));
      const at = leg.dir > 0 ? s : e.len - s;
      // Never inside a junction, or so near one that it could not stop for it.
      if (at < outReach(startNode(leg), e) + half + 2 || e.len - at < junctionReach(endNode(leg), e) + half + 6) continue;
      // Never onto another car, or right in front of one.
      const k = key(leg, lane), list = this.lanes.get(k);
      if (list?.some((o) => o.live && same(o.leg, leg) && Math.abs(o.s - at) < (o.type.length + c.type.length) / 2 + SPAWN_GAP)) continue;
      c.leg = leg; c.lane = lane; c.s = at;
      c.next = this.choose(leg, bike);
      c.speed = c.max * 0.6;
      c.accel = 0; c.brake = false;
      c.from = c.back = c.bend = null;
      c.sign = c.turned = 0;
      this.settle(c, 0);
      c.live = true;
      if (!list) this.lanes.set(k, [c]);
      else { let i = 0; while (i < list.length && list[i].s < at) i++; list.splice(i, 0, c); }
      return;
    }
  }

  private choose(l: Leg, bike = false): Leg | null {
    const n = endNode(l);
    const arrive = this.travelTangent(l, l.e.len - 0.1);
    const opts: { leg: Leg; w: number }[] = [], spare: { leg: Leg; w: number }[] = [];
    for (const e of n.edges) {
      if (!e.drive || !e.alive || (e === l.e && n.edges.length > 1)) continue;
      const dir: 1 | -1 = e.a === n ? 1 : -1;
      if ((dir > 0 ? e.lanesF : e.lanesB) <= 0) continue;
      if (bike && NO_BIKES.has(e.cls)) continue;
      const leg = { e, dir };
      const t = this.travelTangent(leg, 0.1);
      const dot = arrive.x * t.x + arrive.z * t.z;
      // Service roads are mostly passed by, but they are a way on when there is no other.
      (e.cls === 'service' && Math.random() < 0.85 ? spare : opts).push({ leg, w: 0.15 + Math.max(0, dot) ** 2 * 2.5 });
    }
    if (!opts.length) opts.push(...spare);
    if (!opts.length) return null;
    let r = Math.random() * opts.reduce((a, o) => a + o.w, 0);
    for (const o of opts) { r -= o.w; if (r <= 0) return o.leg; }
    return opts[opts.length - 1].leg;
  }

  private travelTangent(l: Leg, s: number) {
    along(l.e, l.dir > 0 ? s : l.e.len - s, this.tmp);
    return { x: this.tmp.tx * l.dir, z: this.tmp.tz * l.dir };
  }

  /** The lane a car takes on the road it turns onto. */
  private laneOn(c: Car, l: Leg, from: number) {
    if (c.ride) return curbLane(l.e, l.dir);
    return c.type.id === 'bike' ? lanesOf(l) - 1 : Math.min(from, lanesOf(l) - 1);
  }

  /** How far right of a road's middle line the car's lane runs (seen the way it travels). */
  private laneAt(c: Car, l: Leg, lane: number) {
    const off = laneOffset(l.e, l.dir, lane);
    // Bikes hug the curb side of their lane.
    return c.type.id === 'bike' ? off + Math.min(3.3, l.e.width / Math.max(1, l.e.lanesF + l.e.lanesB)) * 0.32 : off;
  }

  /** How far the car keeps to one side of its lane, `s` meters along one of its roads: to and from the curb, and round whoever stands there. */
  private aside(c: Car, l: Leg, s: number, lane: number) {
    const r = c.ride, e = l.e;
    let off = lane, atCurb = 0;
    if (r) {
      // Someone's own car swings out from the curb where it starts, and back in to the curb where it stops.
      const at = l === c.leg ? r.at : l === c.from ? r.at - 1 : r.at + 1;
      let k = at === 0 ? 1 - smooth((s - r.from) / PULL) : 0;
      if (at === r.last && !r.through) k = Math.max(k, smooth(1 - (r.to - s) / PULL));
      if (k > 0) off += (curbOffset(e, l.dir, r.width, CURB_GAP) - off) * k;
      atCurb = k;
    }
    // Round a car standing at the curb, as far as its own side of the road allows (a car at the curb itself stays there).
    if (atCurb < 1) for (const p of this.parked) {
      if (p.e !== e || p.dir !== l.dir || p.car === c) continue;
      const d = Math.abs(s - p.s) - (p.length + c.type.length) / 2;
      if (d > 7) continue;
      const need = off + (c.type.id === 'bike' ? 0.3 : r ? r.width / 2 : 0.92) + 0.3 - p.inner;
      if (need > 0) off -= Math.min(need, 1.4) * (1 - smooth(d / 7)) * (1 - atCurb);
    }
    return off - lane;
  }

  /** The car's line onto the road after the one it is on (null: its way ends here). */
  private onward(c: Car): Bend | null {
    const to = c.next, l = c.leg;
    if (!to) return null;
    if (c.bend && c.bendTo === to && c.bendLane === c.lane) return c.bend;
    const n = endNode(l), lane = this.laneOn(c, to, c.lane), p = this.nose, a = this.a, b = this.b;
    middle(l, l.e.len, p);
    const tx = p.tx, tz = p.tz;
    middle(to, 0, p);
    let r0: number, r1: number;
    if (to.e === l.e) r0 = r1 = 5;
    else if (n.signal || roadsAt(n) >= 3) { r0 = Math.min(BEND_MAX, junctionReach(n, l.e) - 1); r1 = Math.min(BEND_MAX, junctionReach(n, to.e) - 1); }
    else r0 = r1 = Math.min(9, 2.5 + 7 * Math.abs(Math.atan2(tx * p.tz - tz * p.tx, tx * p.tx + tz * p.tz)));
    r0 = Math.min(r0, l.e.len * 0.45); r1 = Math.min(r1, to.e.len * 0.45);
    const lay = (leg: Leg, s: number, ln: number, out: typeof a) => {
      middle(leg, s, p);
      const off = this.laneAt(c, leg, ln);
      out.x = p.x - p.tz * off; out.z = p.z + p.tx * off; out.tx = p.tx; out.tz = p.tz;
    };
    lay(l, l.e.len - r0, c.lane, a);
    lay(to, r1, lane, b);
    c.bend = new Bend(r0, r1, a, b);
    c.bendTo = to; c.bendLane = c.lane;
    return c.bend;
  }

  /**
   * Where on its road the car is `d` meters further on (or back) along its own line. Round a corner that line is shorter
   * than the way by the middle of the junction, or a little longer: this is what makes it drive, and stand on its
   * axles, by real meters all the way through.
   */
  private go(c: Car, d: number) {
    const len = c.leg.e.len, back = c.back, on = c.next && len - c.s < BEND_MAX + Math.abs(d) + 1 ? this.onward(c) : null;
    let s = c.s, left = Math.abs(d);
    for (let i = 0; i < 2; i++) {
      // The nearer bend first.
      const b = (d > 0) === !i ? back : on;
      if (!b) continue;
      const mid = b === back ? 0 : len, a = d > 0 ? mid - b.into : mid + b.out, z = d > 0 ? mid + b.out : mid - b.into, dir = d > 0 ? 1 : -1;
      const before = (a - s) * dir;
      if (before > 0) { if (before >= left) return s + left * dir; s = a; left -= before; }
      const inside = (z - s) * dir;
      if (inside > 0) { if (left * b.pace <= inside) return s + left * b.pace * dir; s = z; left -= inside / b.pace; }
    }
    return s + (d > 0 ? left : -left);
  }

  /**
   * A point of the car's line `s` meters along its road: before the road starts it is on the one it came from, past its
   * end on the next, and where two roads meet on its line from lane to lane. On the road's surface, hills and all.
   */
  private lineAt(c: Car, s: number, out: Point) {
    const len = c.leg.e.len;
    let l = c.leg, at = s, lane = c.lane, bend: Bend | null = null, past = 0;
    if (c.back && s < c.back.out) { if (s > -c.back.into) { bend = c.back; past = s; } }
    else if (c.next && s > len - BEND_MAX) {
      const b = this.onward(c)!;
      if (s > len - b.into && s < len + b.out) { bend = b; past = s - len; }
    }
    if (s < 0 && c.from) { l = c.from; lane = c.fromLane; at = l.e.len + s; }
    else if (s > len && c.next) { l = c.next; lane = this.laneOn(c, l, lane); at = s - len; }
    middle(l, at, out);
    const mx = out.x, mz = out.z, off = this.laneAt(c, l, lane), more = this.aside(c, l, at, off);
    if (bend) {
      const p = bend.spot(past, this.a);
      out.tx = p.tx; out.tz = p.tz;
      out.x = p.x - p.tz * more; out.z = p.z + p.tx * more;
    } else { out.x = mx - out.tz * (off + more); out.z = mz + out.tx * (off + more); }
    out.y += out.gx * (out.x - mx) + out.gz * (out.z - mz) + ROAD_GAP;
    return out;
  }

  /**
   * Stands the car on the road: its front and its back wheels each on its line, the body between them. So it turns in
   * behind its front wheels, follows every hill and lies with the street, without its tires leaving the ground.
   * `dt` 0: it is put there at once.
   */
  private settle(c: Car, dt: number) {
    const t = c.type, span = t.front - t.rear, back = this.lineAt(c, this.go(c, t.rear), this.tail), head = this.lineAt(c, this.go(c, t.front), this.nose);
    const dx = head.x - back.x, dz = head.z - back.z, k = -t.rear / span;
    const face = dx * dx + dz * dz > 0.01 ? Math.atan2(dx, dz) : Math.atan2(back.tx, back.tz);
    const x = back.x + dx * k, y = back.y + (head.y - back.y) * k, z = back.z + dz * k, was = c.was, slack = c.slack, o = c.pose, before = c.heading;
    const moved = Math.hypot(x - was[0], z - was[2]);
    if (!dt || moved > 20) slack.fill(0);
    else {
      // A jump in its line (its way changed, someone stopped beside it): it eases over instead of leaping.
      const step = c.speed * dt, turn = turnBy(was[3], face);
      if (moved > step * 1.5 + 0.06) { slack[0] += was[0] - x + Math.sin(face) * step; slack[2] += was[2] - z + Math.cos(face) * step; }
      if (Math.abs(y - was[1]) > step * 0.4 + 0.04) slack[1] += was[1] - y;
      if (Math.abs(turn) > step * 0.6 + 0.03) slack[3] -= turn;
      const left = Math.exp(-3.5 * dt);
      for (let i = 0; i < 4; i++) slack[i] *= left;
    }
    was[0] = x; was[1] = y; was[2] = z; was[3] = face;
    c.pos.set(x + slack[0], y + slack[1], z + slack[2]);
    c.heading = face + slack[3];
    c.pitch = Math.atan2(head.y - back.y, span);
    c.bank = Math.atan(((head.gx + back.gx) * dz - (head.gz + back.gz) * dx) / (2 * (Math.hypot(dx, dz) || 1)));
    // The front wheels point along the line where they are; the body leans out of the corner and noses down braking.
    const aim = THREE.MathUtils.clamp(turnBy(face, Math.atan2(head.tx, head.tz)), -0.6, 0.6);
    if (!dt) { o.steer = aim; o.lean = o.dive = 0; return; }
    const rate = turnBy(before, c.heading) / dt;
    o.steer = THREE.MathUtils.damp(o.steer, aim, 14, dt);
    o.spin = (o.spin + (c.speed * dt) / t.wheel) % (Math.PI * 2);
    o.lean = THREE.MathUtils.damp(o.lean, THREE.MathUtils.clamp(rate * c.speed * 0.008, -0.035, 0.035), 5, dt);
    o.dive = THREE.MathUtils.damp(o.dive, THREE.MathUtils.clamp(-c.accel * 0.006, -0.018, 0.03), 6, dt);
  }

  /** A point on a lane's middle line, `s` meters along its road, added to `out` (x, z). */
  private lanePt(l: Leg, lane: number, s: number, out: number[]) {
    along(l.e, l.dir > 0 ? s : l.e.len - s, this.tmp);
    const off = laneOffset(l.e, l.dir, lane);
    out.push(this.tmp.x - this.tmp.tz * l.dir * off, this.tmp.z + this.tmp.tx * l.dir * off);
  }

  /** The car nearest the start of a lane (other than `c`). */
  private firstOn(l: Leg, lane: number, c: Car) {
    const list = this.lanes.get(key(l, lane));
    if (list) for (const o of list) if (o !== c && o.live && o.lane === lane && same(o.leg, l)) return o;
    return null;
  }

  /** One of the roads on a car's way: the one it is on (0), the next (1), and those settled after it. */
  private legAt(c: Car, i: number): Leg | null {
    return i === 0 ? c.leg : i === 1 ? c.next : c.after[i - 2] ?? null;
  }

  /**
   * The road from the start of the `i`-th road on a car's way up to the next junction on it: bends and plain joins
   * in between are simply road. Its length, the last road of it, that junction (null: none close ahead, or its way ends),
   * and how much of its far end a car must keep clear of.
   */
  private stretch(c: Car, i: number) {
    let last = i, leg = this.legAt(c, i)!, len = leg.e.len;
    // How far ahead it looks is counted from the car itself when this is the road it is on.
    const behind = i === 0 ? c.s : 0;
    for (;;) {
      let next = this.legAt(c, last + 1);
      if (!next && !c.ride && last >= 1 && (next = this.choose(leg, c.type.id === 'bike'))) c.after[last - 1] = next;
      const n = endNode(leg), junction = n.signal || roadsAt(n) >= 3;
      if (!next) return { last, len, gate: null, clear: junction ? junctionReach(n, leg.e) : 0 };
      if (junction || lanesOf(next) < lanesOf(leg)) return { last, len, gate: n, clear: junctionReach(n, leg.e) };
      if (len - behind > 90 || last - i > 5) return { last, len, gate: null, clear: 0 };
      last++; leg = next; len += leg.e.len;
    }
  }

  /** How far a car still is from a junction it has a turn at (Infinity: not on its way to it any more). */
  private short(h: Hold) {
    const c = h.car;
    if (same(c.leg, h.inLeg)) return h.inLeg.e.len - c.s;
    let d = c.leg.e.len - c.s;
    for (let i = 1; i < 8; i++) {
      const l = this.legAt(c, i);
      if (!l) break;
      d += l.e.len;
      if (same(l, h.inLeg)) return d;
    }
    return Infinity;
  }

  /** What is left of a car's way through a junction, from its tail on. Null: it is through. */
  private rest(h: Hold): number[] | null {
    const c = h.car, onOut = same(c.leg, h.outLeg);
    if (onOut || h.past > 0) {
      h.entered = true;
      const tail = (onOut ? 0 : h.past) + c.s - c.type.length / 2 - 0.3;
      if (tail >= outReach(h.n, h.outLeg.e)) return null;
      if (tail <= 0) return h.pts.slice(2);
      const out: number[] = [];
      this.lanePt(h.outLeg, h.outLane, Math.min(tail, h.outLeg.e.len), out);
      out.push(h.pts[6], h.pts[7]);
      return out;
    }
    if (same(c.leg, h.inLeg)) {
      h.entered = true;
      const out: number[] = [];
      this.lanePt(h.inLeg, h.inLane, Math.max(c.s - c.type.length / 2 - 0.3, h.inLeg.e.len - junctionReach(h.n, h.inLeg.e) - 6), out);
      out.push(h.pts[2], h.pts[3], h.pts[4], h.pts[5], h.pts[6], h.pts[7]);
      return out;
    }
    return h.entered ? null : h.pts;
  }

  /** Is another car's way through this junction in the way of this one (which is `toNode` meters short of it)? */
  private blocked(n: NNode, pts: number[], c: Car, inLeg: Leg, inLane: number, outLeg: Leg, outLane: number, toNode: number) {
    const list = this.boxes.get(n);
    if (list) for (const h of list) {
      if (h.car === c) continue;
      if (same(h.inLeg, inLeg) && h.inLane === inLane) {
        // One behind the other in the same lane to the same lane: they simply follow. And whoever is in front goes first.
        if (same(h.outLeg, outLeg) && h.outLane === outLane) continue;
        // A car still coming up behind this one waits for it; one already in the junction is checked like any other.
        const d = this.short(h);
        if (d > toNode && d < Infinity) continue;
      }
      const rest = this.rest(h);
      if (rest && pathGap(pts, rest) < CLEAR + swing(c) + swing(h.car)) return true;
    }
    // Nor across the way of a car that has waited longer for its turn here.
    const claims = this.claims.get(n);
    if (claims) for (const q of claims) {
      if (q.out || q.car === c || (c.claim && c.claim.since <= q.since)) continue;
      if (pathGap(pts, q.pts) < CLEAR) return true;
    }
    return false;
  }

  /**
   * Is there room for a car to stand on the road beyond a junction (the `first` to `last` roads on its way), clear of
   * the junctions at both its ends, behind everyone on it and everyone already headed for it?
   */
  private room(c: Car, first: number, last: number, lane: number, n: NNode, usable: number) {
    let used = c.type.length + QUEUE_GAP, at = lane;
    const out = this.legAt(c, first)!;
    const bound = (o: Car) => o.holds.some((h) => h.n === n && same(h.outLeg, out));
    for (let i = first; i <= last; i++) {
      const leg = this.legAt(c, i)!;
      if (i > first) at = this.laneOn(c, leg, at);
      const list = this.lanes.get(key(leg, at));
      if (list) for (const o of list) if (o !== c && o.live && o.lane === at && same(o.leg, leg) && !bound(o)) used += o.type.length + QUEUE_GAP;
    }
    const coming = this.boxes.get(n);
    if (coming) for (const h of coming) if (h.car !== c && h.outLane === lane && same(h.outLeg, out)) used += h.car.type.length + QUEUE_GAP;
    // Whoever has waited longer for room here is let in first (a long bus would otherwise never find a gap its size).
    const waiting = this.claims.get(n);
    if (waiting) for (const q of waiting) {
      if (!q.out || q.car === c || q.lane !== lane || !same(q.out, out) || (c.claim && c.claim.since <= q.since)) continue;
      used += q.car.type.length + QUEUE_GAP;
    }
    if (used > usable) this.full = { n, out, lane };
    return used <= usable;
  }

  /**
   * Asks for the junction at the end of the `j`-th road on a car's way (`toNode` meters off), and with it any junction
   * so close beyond that the car could not stand between the two.
   * 0: it is this car's turn. 1: another car's way crosses its own. 2: no room on the road beyond (it would stand in the junction).
   */
  private enter(c: Car, j: number, toNode: number): 0 | 1 | 2 {
    const got: Hold[] = [];
    let lane = c.lane;
    for (let i = 1; i <= j; i++) lane = this.laneOn(c, this.legAt(c, i)!, lane);
    for (let k = 0; ; k++) {
      const inLeg = this.legAt(c, j)!, outLeg = this.legAt(c, j + 1)!, n = endNode(inLeg), inLane = lane;
      const outLane = this.laneOn(c, outLeg, inLane), pts: number[] = [];
      this.lanePt(inLeg, inLane, Math.max(j ? 0 : c.s, inLeg.e.len - junctionReach(n, inLeg.e) - 6), pts);
      this.lanePt(inLeg, inLane, inLeg.e.len, pts);
      this.lanePt(outLeg, outLane, 0, pts);
      this.lanePt(outLeg, outLane, Math.min(outLeg.e.len, outReach(n, outLeg.e) + c.type.length + 1), pts);
      if (!k) this.asked = pts;
      if (this.blocked(n, pts, c, inLeg, inLane, outLeg, outLane, toNode)) return 1;
      got.push({ car: c, n, inLeg, inLane, outLeg, outLane, pts, entered: j === 0, past: 0, linked: k > 0 });
      // The road beyond, as far as the next junction: can the car stand on it clear of both?
      const road = this.stretch(c, j + 1);
      const usable = road.len - outReach(n, outLeg.e) - road.clear, own = c.type.length + QUEUE_GAP;
      if (usable >= own) {
        if (!this.room(c, j + 1, road.last, outLane, n, usable)) return 2;
        break;
      }
      if (!road.gate || k >= 2) {
        // Too short to stand on and no junction to take with it: only when nobody else is on it.
        if (!this.room(c, j + 1, road.last, outLane, n, own)) return 2;
        break;
      }
      // Too short to stand on: the junction after it is taken in the same go.
      lane = outLane;
      for (let i = j + 2; i <= road.last; i++) lane = this.laneOn(c, this.legAt(c, i)!, lane);
      toNode += road.len;
      j = road.last;
    }
    for (const h of got) {
      c.holds.push(h);
      const list = this.boxes.get(h.n);
      if (list) list.push(h); else this.boxes.set(h.n, [h]);
    }
    return 0;
  }

  // ---- someone's own car (an agent's, a taxi): the same road, the same rules, along a way it is given ----

  /** Puts a car at the curb where its way starts. It pulls out once `go` is set and its lane is clear. */
  ride(way: Way, length: number, width: number): Ride {
    const steps = way.steps;
    const type: VType = { id: 'ride', length, speed: RIDE_SPEED, front: 0, rear: 0, wheel: 0.27, body: NO_SHAPE, lights: NO_SHAPE };
    const g = newCar(type, steps[0], RIDE_SPEED, NO_PAINT);
    g.next = steps[1] ?? null; g.after = steps.slice(2); g.s = way.from;
    const r: Guest = {
      pos: g.pos, heading: 0, speed: 0, run: 0, state: 'curb', go: false, length, tick: 0, pitch: 0, bank: 0, steer: 0, brake: false, signal: 0,
      width, from: way.from, to: way.to, at: 0, last: steps.length - 1, through: !!way.through, car: g,
    };
    g.ride = r;
    let sound = steps.length > 0;
    for (let i = 0; i < steps.length; i++) {
      const l = steps[i];
      if (!l.e.alive || lanesOf(l) <= 0 || (i > 0 && startNode(l) !== endNode(steps[i - 1]))) sound = false;
    }
    if (!sound) { r.state = 'lost'; return r; }
    r.to = Math.min(r.to, steps[r.last].e.len);
    g.lane = curbLane(g.leg.e, g.leg.dir);
    this.place(g, 0);
    this.guests.push(g);
    return r;
  }

  /** The car is gone from the road (its owner put it away). */
  unride(ride: Ride) {
    const g = (ride as Guest).car;
    this.retire(g);
    const i = this.guests.indexOf(g);
    if (i >= 0) this.guests.splice(i, 1);
  }

  /** One step of a ride while nobody is watching the road (the time away from a hidden tab): it simply covers the ground. */
  coast(ride: Ride, dt: number) {
    const r = ride as Guest, g = r.car;
    if (r.state === 'lost' || r.state === 'parked' || !r.go) return;
    if (!g.leg.e.alive) { this.lose(g); return; }
    r.state = 'road';
    g.live = true;
    this.release(g, 0);
    for (let step = RIDE_SPEED * dt; step > 0;) {
      const left = (g.next ? g.leg.e.len : r.to) - g.s;
      if (step < left) { g.s += step; r.run += step; break; }
      step -= Math.max(0, left); r.run += Math.max(0, left);
      if (!g.next) { g.s = r.to; this.park(g); break; }
      if (!g.next.e.alive) { this.lose(g); return; }
      g.from = g.back = null;
      g.s = 0; g.leg = g.next; g.lane = this.laneOn(g, g.leg, g.lane); g.next = g.after.shift() ?? null; r.at++;
    }
    this.place(g, 0);
    r.speed = g.speed = r.state === 'road' ? RIDE_SPEED : 0;
  }

  private lose(g: Car) { g.ride!.state = 'lost'; g.speed = g.accel = 0; this.retire(g); }
  private park(g: Car) { g.ride!.state = 'parked'; g.speed = g.accel = 0; this.retire(g); }

  /** A ride's place in this step: standing at the curb (the rest steer round it), or in its lane with everyone else. */
  private admit(g: Car) {
    const r = g.ride!;
    r.tick++;
    g.type.length = r.length;
    if (r.state === 'lost') return;
    if (!g.leg.e.alive) { this.lose(g); return; }
    if (r.state === 'curb' && r.go && this.clearToPull(g)) { r.state = 'road'; g.live = true; }
    if (r.state === 'road') { this.list(g); return; }
    if (r.through && r.state === 'parked') return;
    const inner = curbOffset(g.leg.e, g.leg.dir, r.width, CURB_GAP) - r.width / 2;
    this.parked.push({ car: g, e: g.leg.e, dir: g.leg.dir, s: g.s, length: r.length, inner });
  }

  /** May a car at the curb pull out now? Not into, or right in front of, a car in its lane. */
  private clearToPull(g: Car) {
    const list = this.lanes.get(key(g.leg, g.lane));
    if (list) for (const o of list) {
      const d = o.s - g.s, room = (o.type.length + g.type.length) / 2;
      if (d < room + 6 && d > -(room + 8 + o.speed * 2.5)) return false;
    }
    // Near the start of its road: nor in front of a car about to turn onto it.
    if (g.s < 30) for (const group of [this.cars, this.guests]) for (const o of group) {
      if (o !== g && o.live && o.next && same(o.next, g.leg) && o.leg.e.len - o.s + g.s < (o.type.length + g.type.length) / 2 + 8 + o.speed * 2.5) return false;
    }
    // Already past the line of the junction ahead: only once the junction is its own.
    const n = endNode(g.leg);
    if (g.next && (n.signal || roadsAt(n) >= 3) && g.leg.e.len - g.s - junctionReach(n, g.leg.e) - g.type.length / 2 < 0 && !g.holds.some((h) => h.n === n)) return this.enter(g, 0, g.leg.e.len - g.s) === 0;
    return true;
  }

  /** Where a ride is drawn and how it shows: on its way (the swing to and from the curb included), `dt` 0: at once. */
  private place(g: Car, dt: number) {
    const r = g.ride!;
    // Its owner may draw it larger than life: its wheels stand as far apart as they are drawn.
    g.type.front = r.length * 0.322; g.type.rear = r.length * -0.34;
    this.settle(g, dt);
    r.heading = g.heading; r.pitch = g.pitch; r.bank = g.bank; r.steer = g.pose.steer;
    r.brake = r.state === 'road' && g.brake;
    // It signals its way out from the curb, and back in to it.
    const sign = r.state === 'curb' ? (r.go ? 1 : 0) : r.state !== 'road' ? 0 : r.at === 0 && g.s - r.from < PULL * 0.7 ? 1 : r.at === r.last && !r.through && r.to - g.s < 28 ? -1 : g.sign;
    r.signal = sign && blink(this.time, g.max + r.from) ? sign : 0;
  }

  update(dt: number, player: THREE.Vector3) {
    this.time += dt;
    this.frame++;
    // A claim lasts only while its car is still at the line asking.
    for (const [n, list] of this.claims) {
      for (let i = list.length - 1; i >= 0; i--) {
        const q = list[i];
        if (q.car.live && q.seen >= this.frame - 1) continue;
        list.splice(i, 1);
        if (q.car.claim === q) q.car.claim = null;
      }
      if (!list.length) this.claims.delete(n);
    }
    const lanes = this.lanes;
    lanes.clear();
    const idle: Car[] = [];
    let on = 0, standing = 0;
    for (let i = 0; i < this.cars.length; i++) {
      const c = this.cars[i];
      if (i >= this.budget) { if (c.live) this.retire(c); continue; }
      if (c.live && !c.leg.e.alive) this.retire(c);
      if (c.live) { this.list(c); on++; if (c.speed < 0.3) standing++; } else idle.push(c);
    }
    // Streets that are filling up take fewer new cars, and none once they are full, until they flow again
    // (a tight street grid holds fewer cars than a wide one).
    this.crowd += ((on ? standing / on : 0) - this.crowd) * Math.min(1, dt / 5);
    // (Never so few that the streets look empty: below a third of the usual number, cars come in whatever the queues.)
    this.fill = this.crowd < PACKED - 0.2 || on < this.budget / 3 ? 24 : Math.min(24, this.fill + Math.max(0, PACKED - this.crowd) * 50 * dt);
    this.parked.length = 0;
    for (const g of this.guests) this.admit(g);
    for (const list of lanes.values()) list.sort((a, b) => a.s - b.s);
    // New cars come in a few at a time, each where there is room for it.
    for (let i = 0; i < idle.length && this.fill >= 1; i++, this.fill--) this.spawn(idle[i], player, 50, 330);
    // A car that is through a junction gives it up.
    for (const [n, list] of this.boxes) {
      for (let i = list.length - 1; i >= 0; i--) {
        const h = list[i];
        if (h.car.live && this.rest(h)) continue;
        list.splice(i, 1);
        const at = h.car.holds.indexOf(h);
        if (at >= 0) h.car.holds.splice(at, 1);
      }
      if (!list.length) this.boxes.delete(n);
    }
    for (const list of lanes.values()) {
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (!c.live) continue;
        const len = c.leg.e.len, half = c.type.length / 2, ride = c.ride, bike = c.type.id === 'bike', v = c.speed;
        // How briskly it pulls away: a bus takes its time.
        const pull = bike ? 1.2 : c.type.length > 7 ? 2 : 3.2;
        let limit = c.max;
        if (c.leg.e.cls === 'minor' || c.leg.e.cls === 'service') limit = Math.min(limit, 9);
        const toEnd = len - c.s;
        // What its driver does with the pedals: the most careful of everything there is to mind.
        let want = cruise(v, limit, pull);
        // It signals until its back wheels are round as well.
        c.sign = c.back && c.s + c.type.rear < c.back.out ? c.turned : 0;
        // The next junction on its way: bends and plain joins before it are simply road.
        const road = c.next && toEnd < 70 ? this.stretch(c, 0) : null;
        // The car ahead: in this lane, or the last one into the lane this car is headed for.
        let lead: Car | null = list[i + 1] ?? null, leadAt = 0, gap = Infinity;
        if (lead) gap = lead.s - c.s - (lead.type.length + c.type.length) / 2;
        else {
          let far = toEnd, lane = c.lane;
          for (let q = 1; far < 60; q++) {
            const l = this.legAt(c, q);
            if (!l) break;
            lane = this.laneOn(c, l, lane);
            const o = this.firstOn(l, lane, c);
            if (o) { lead = o; leadAt = q; gap = far + o.s - (o.type.length + c.type.length) / 2; break; }
            far += l.e.len;
          }
        }
        // Where the road ends and everyone turns right round there is room for one car at a time.
        if (lead && c.next && c.next.e === c.leg.e && toEnd < 60) {
          const turn = this.onward(c)!, line = toEnd - turn.into - half, lh = lead.type.length / 2;
          if (line > -1 && (leadAt === 0 ? lead.s + lh > len - turn.into : leadAt === 1 && lead.s - lh < turn.out + 1)) want = Math.min(want, slowFor(v, line));
        }
        if (lead && gap < 70) want = Math.min(want, follow(v, gap, lead.speed, pull));
        if (c.next) {
          const n = road?.gate ?? null, toNode = road ? road.len - c.s : 0;
          if (n && road && toNode < 70) {
            const j = road.last, inLeg = this.legAt(c, j)!, outLeg = this.legAt(c, j + 1)!;
            // How far it is from standing at the junction's line.
            const stop = toNode - junctionReach(n, inLeg.e) - half;
            let mine = -1;
            for (let h = 0; h < c.holds.length; h++) if (c.holds[h].n === n) { mine = h; break; }
            let red = false;
            if (n.signal && stop > -0.5 && !(mine >= 0 && c.holds[mine].linked)) {
              const st = signalState(n.phase, approachGroup(n, inLeg.e), this.time);
              // On yellow it stops where it still can without standing on the brakes.
              red = st === 'r' || (st === 'y' && stop > Math.max(9, (v * v) / 7));
            }
            if (red && mine >= 0) { this.release(c, mine); mine = -1; }
            if (mine < 0) {
              // It asks for the junction once it is near enough that it would otherwise have to brake, and never past a car that is still waiting for it.
              let go = !red && stop < Math.max(6, stopping(v) + v * 0.4 + 1.5) && !(lead && leadAt <= j && !lead.holds.some((h) => h.n === n));
              if (go) {
                const answer = this.enter(c, j, toNode);
                go = answer === 0;
                if (go) { c.wait = 0; this.unclaim(c); }
                else if (c.speed < 0.5 && stop < 3 && (c.wait += dt) > CLAIM_AFTER) {
                  // Kept waiting at the line: it is next. By crossing cars: nobody new goes across its way.
                  // For room on the road beyond: nobody who came later takes that room first.
                  const at = answer === 2 && this.full ? this.full : null, node = at ? at.n : n;
                  let q = c.claim;
                  if (q && this.time - q.since > CLAIM_FOR && !q.out) {
                    // It had its turn for a long while and could not take it: others go first for a moment.
                    this.unclaim(c);
                    c.wait = 0;
                  } else {
                    if (!q || q.n !== node || (q.out ? !at || !same(q.out, at.out) || q.lane !== at.lane : !!at)) {
                      const since = q ? q.since : this.time - c.wait;
                      this.unclaim(c);
                      q = c.claim = { car: c, n: node, since, seen: 0, pts: this.asked, out: at ? at.out : null, lane: at ? at.lane : 0 };
                      const waiting = this.claims.get(node);
                      if (waiting) waiting.push(q); else this.claims.set(node, [q]);
                    }
                    q.seen = this.frame;
                    q.pts = this.asked;
                  }
                }
                if (answer !== 2) c.stuck = 0;
                else if ((c.stuck += dt) > 8 && !ride) {
                  // No room where it meant to go, for a long while: it goes another way.
                  if (j === 0) { c.next = this.choose(c.leg, bike); c.after.length = 0; } else c.after.length = j - 1;
                  c.stuck = 3;
                }
              }
              if (!go) want = Math.min(want, slowFor(v, stop - 0.25));
            }
            // Which way it goes there: the indicator, and slower round a corner beyond the next join.
            if (toNode < 45) {
              const a = this.travelTangent(inLeg, inLeg.e.len - 0.1), b = this.travelTangent(outLeg, 0.1), turn = Math.atan2(a.z * b.x - a.x * b.z, a.x * b.x + a.z * b.z);
              if (Math.abs(turn) > 0.45 && toNode < 38) c.sign = outLeg.e === inLeg.e ? 1 : Math.sign(turn);
              if (j > 0 && Math.abs(turn) > 0.8) want = Math.min(want, slowFor(v, toNode - 8, 4.5));
            }
          }
          // Slow for the corner at the end of this road, and all the way round it.
          if (toEnd < 45) {
            const bend = this.onward(c)!;
            if (bend.speed < c.max) want = Math.min(want, toEnd > bend.into ? slowFor(v, toEnd - bend.into, bend.speed) : Math.max(-4, (bend.speed - v) / 0.4));
          }
        } else if (ride) {
          // The end of its way: it eases in to the curb.
          if (!ride.through) want = Math.min(want, slowFor(v, ride.to - c.s) + 1);
        } else {
          // Nowhere to go on from here: it rolls to the end of its road (to the line, where that is a junction) and leaves the road there.
          const n0 = endNode(c.leg), left = toEnd - (n0.signal || roadsAt(n0) >= 3 ? junctionReach(n0, c.leg.e) + half : 0);
          if (left < 0.4) { this.retire(c); continue; }
          want = Math.min(want, Math.max(slowFor(v, left), (1.2 - v) / 0.4));
        }
        if (c.back && c.s < c.back.out && c.back.speed < c.max) want = Math.min(want, Math.max(-4, (c.back.speed - v) / 0.4));
        const fx = Math.sin(c.heading), fz = Math.cos(c.heading);
        const dx = player.x - c.pos.x, dz = player.z - c.pos.z;
        const fwd = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
        if (this.afoot && fwd > 0 && fwd < Math.max(12, stopping(v) + 5) + half && side < 1.8 && Math.abs(player.y - c.pos.y) < 2) want = Math.min(want, slowFor(v, fwd - half - 2));
        press(c, want, dt);
        if (c.speed > 0.3) c.idle = 0;
        else if ((c.idle += dt) > GIVE_UP && !ride) { this.retire(c); continue; }
        const step = c.speed > 0 ? this.go(c, c.speed * dt) - c.s : 0;
        c.s += step;
        if (ride) {
          ride.run += step;
          if (!c.next && c.s >= ride.to - 0.12) { c.s = ride.to; this.park(c); continue; }
        }
        if (c.s >= len) {
          const to = c.next;
          if (!to || !to.e.alive) { if (ride) this.lose(c); else this.retire(c); continue; }
          // Leaving a road out of a junction: its tail may still be in the junction behind.
          for (const h of c.holds) { if (h.past > 0) h.past += len; else if (same(c.leg, h.outLeg)) h.past = len; }
          c.back = this.onward(c);
          c.from = c.leg; c.fromLane = c.lane;
          c.turned = c.sign;
          c.s -= len;
          c.leg = to;
          c.wait = 0;
          c.lane = this.laneOn(c, to, c.lane);
          c.next = c.after.shift() ?? (ride ? null : this.choose(to, bike));
          if (ride) ride.at++;
        }
      }
    }
    // Only the cars on the road are drawn.
    this.fleet.begin();
    const headK = lights.enabled ? shared.uNight.value * 1.5 : 0;
    for (let i = 0; i < this.cars.length; i++) {
      const c = this.cars[i];
      if (c.live && Math.hypot(c.pos.x - player.x, c.pos.z - player.z) > 400) this.spawn(c, player, 140, 330);
      if (!c.live) continue;
      this.settle(c, dt);
      const o = c.pose;
      o.brake = c.brake;
      o.signal = c.sign && blink(this.time, i) ? c.sign : 0;
      this.q.setFromEuler(this.eu.set(-c.pitch, c.heading, c.bank, 'YXZ'));
      this.fleet.add(c.type.id, this.m4.compose(c.pos, this.q, this.one), c.paint, o);
      // Headlights after dark: a pool of light on the road ahead of each car near you.
      if (headK > 0 && c.type.id !== 'bike') {
        const ddx = c.pos.x - player.x, ddz = c.pos.z - player.z;
        if (ddx * ddx + ddz * ddz < 150 * 150) {
          const fx = Math.sin(c.heading), fz = Math.cos(c.heading), a = c.type.length / 2 + 5;
          lights.push(c.pos.x + fx * a, c.pos.y + 1.1, c.pos.z + fz * a, 13, 0.95 * headK, 0.93 * headK, 0.85 * headK);
        }
      }
    }
    this.fleet.end();
    for (const g of this.guests) {
      const r = g.ride!;
      if (r.state === 'lost') continue;
      this.place(g, r.state === 'curb' ? 0 : dt);
      r.speed = g.speed;
    }
  }
}

// ---------------------------------------------------------------------------------------------

type Job = 'walk' | 'sit' | 'clean' | 'sweep' | 'enter' | 'exit';
interface Ped {
  m: CrowdMember; leg: Leg | null; s: number; off: number; side: number; speed: number;
  wait: number; cooldown: number;
  job: Job; jobT: number;
  /** Sideways step toward or away from a building (doors, windows), meters off the walking line. */
  lean: number;
  /** In a group: walks next to its leader. */
  lead: Ped | null; gap: number; beside: number;
  bench: number; // index into the bench list while sitting
}

/**
 * The people on every sidewalk. Most walk (some in twos and threes, some carrying packages), wait
 * at signals, step in and out of doors; others sit on benches, wipe shop windows or sweep the pavement.
 */
export class EarthPedestrians {
  group = new THREE.Group();
  private peds: Ped[] = [];
  private crowd: Crowd;
  private tmp = { x: 0, z: 0, y: 0, tx: 0, tz: 0 };
  private nearEdges: NEdge[] = [];
  /** How many meters of way there are up to and with each of them, and how many people are on them. */
  private upTo: number[] = [];
  private out = 0;
  private nearAt = -1;
  private nearV = -1;
  private clock = 0;
  private seated = new Set<number>();
  /** How many people are out (the rest stay hidden): lowered for slow GPUs and VR. */
  budget: number;

  constructor(
    public net: RoadNet, count: number, private solid: (x: number, z: number) => boolean,
    private curb: (x: number, z: number) => number = () => 0,
    private benches: (x: number, z: number, r: number) => number[] = () => [],
  ) {
    this.budget = count;
    this.crowd = new Crowd(count);
    this.group.add(this.crowd.group);
    for (const m of this.crowd.members) {
      m.scale = 0.95 + Math.random() * 0.1;
      this.peds.push({ m, leg: null, s: 0, off: 0, side: Math.random() < 0.5 ? 1 : -1, speed: 1.15 + Math.random() * 0.45, wait: 0, cooldown: 5 + Math.random() * 20, job: 'walk', jobT: 0, lean: 0, lead: null, gap: 0, beside: 0, bench: -1 });
    }
  }

  private setOffset(p: Ped) {
    const e = p.leg!.e;
    p.off = e.drive ? p.side * (e.width / 2 + 0.9 + Math.random() * 1.4) : (Math.random() - 0.5) * e.width * 0.5;
    along(e, e.len / 2, this.tmp);
    const test = (o: number) => this.solid(this.tmp.x - this.tmp.tz * o, this.tmp.z + this.tmp.tx * o);
    if (test(p.off)) { p.off = -p.off; if (test(p.off)) p.off = 0; }
  }

  /** World position on the walking line (plus a sideways step) and the travel tangent. */
  private at(p: Ped, s: number, extra = 0) {
    const l = p.leg!, e = l.e;
    along(e, THREE.MathUtils.clamp(l.dir > 0 ? s : e.len - s, 0, e.len), this.tmp);
    const side = Math.sign(p.off || 1), o = p.off + side * extra;
    return {
      x: this.tmp.x - this.tmp.tz * o, z: this.tmp.z + this.tmp.tx * o, y: this.tmp.y,
      tx: this.tmp.tx * l.dir, tz: this.tmp.tz * l.dir,
      nx: -this.tmp.tz * side, nz: this.tmp.tx * side, // toward the buildings
    };
  }

  /** Is there a building wall right beside this sidewalk spot (door / shop window)? Returns its distance. */
  private wallBeside(p: Ped) {
    if (!p.leg?.e.drive || !p.off) return 0;
    for (const d of [1.2, 2.2, 3.4, 4.8]) {
      const q = this.at(p, p.s, d);
      if (this.solid(q.x, q.z)) return d;
    }
    return 0;
  }

  private place(p: Ped, around: THREE.Vector3, rMin: number, rMax: number) {
    p.leg = null; p.lead = null; p.job = 'walk'; p.lean = 0; p.m.pose = 'stand'; p.m.fade = 1; p.m.carry = Math.random() < 0.14;
    if (p.bench >= 0) { this.seated.delete(p.bench); p.bench = -1; }
    if (this.clock - this.nearAt > 0.5 || this.nearV !== this.net.version) {
      this.nearEdges = this.net.near(around.x, around.z, 200, 'walk');
      this.nearAt = this.clock; this.nearV = this.net.version;
      let sum = 0; this.upTo = this.nearEdges.map((e) => (sum += e.len));
    }
    const edges = this.nearEdges, upTo = this.upTo, all = upTo[edges.length - 1] ?? 0;
    // (On a lone path along the water or a pier they do not all crowd together: one for every five meters.)
    if (!edges.length || this.out > all / 5) return;
    for (let tries = 0; tries < 30; tries++) {
      // Every meter has the same chance, not every way: the short pieces where paths meet were full of people.
      const pick = Math.random() * all; let lo = 0, hi = edges.length - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (upTo[m] > pick) hi = m; else lo = m + 1; }
      const e = edges[lo];
      if (e.bridge && e.drive) continue;
      const s = Math.random() * e.len;
      along(e, s, this.tmp);
      const d = Math.hypot(this.tmp.x - around.x, this.tmp.z - around.z);
      if (d < rMin || d > rMax) continue;
      p.leg = { e, dir: Math.random() < 0.5 ? 1 : -1 }; this.out++;
      p.s = p.leg.dir > 0 ? s : e.len - s;
      this.setOffset(p);
      const q = this.at(p, p.s);
      p.m.pos.set(q.x, q.y, q.z);
      // A job for some: wipe a window or sweep; others just came out of a door.
      const r = Math.random();
      const wall = this.wallBeside(p);
      if (wall && r < 0.1) { p.job = 'clean'; p.jobT = 12 + Math.random() * 25; p.lean = wall - 0.75; p.m.carry = false; }
      else if (r < 0.17) { p.job = 'sweep'; p.jobT = 15 + Math.random() * 30; p.speed = 0.35; p.m.carry = false; }
      else if (wall && r < 0.27) { p.job = 'exit'; p.jobT = 0; p.lean = wall - 0.2; p.m.fade = 0; }
      return;
    }
  }

  /** Sit down on a free bench near the player. */
  private sit(p: Ped, around: THREE.Vector3) {
    const b = this.benches(around.x, around.z, 150);
    for (let tries = 0; tries < 6 && b.length; tries++) {
      const i = Math.floor(Math.random() * (b.length / 4)) * 4;
      const key = Math.round(b[i] * 10) * 100003 + Math.round(b[i + 2] * 10);
      if (this.seated.has(key)) continue;
      const d = Math.hypot(b[i] - around.x, b[i + 2] - around.z);
      if (d < 30) continue; // don't pop in right next to the player
      this.seated.add(key);
      p.bench = key; p.leg = null; p.lead = null; p.job = 'sit'; p.jobT = 20 + Math.random() * 60;
      const rot = b[i + 3], seat = (Math.random() - 0.5) * 1.1;
      p.m.pos.set(b[i] + Math.cos(rot) * seat + Math.sin(rot) * 0.05, b[i + 1], b[i + 2] - Math.sin(rot) * seat + Math.cos(rot) * 0.05);
      p.m.yaw = rot; p.m.pose = 'sit'; p.m.speed = 0; p.m.carry = false; p.m.fade = 1;
      return true;
    }
    return false;
  }

  /** A few walkers bring company: followers join a leader on the same sidewalk. */
  private joinGroup(p: Ped) {
    const leaders = this.peds.filter((q) => q !== p && q.leg && !q.lead && q.job === 'walk' && q.m.visible && q.leg.e.drive);
    if (!leaders.length) return false;
    const lead = leaders[Math.floor(Math.random() * leaders.length)];
    const mates = this.peds.filter((q) => q.lead === lead).length;
    if (mates >= 2) return false;
    p.lead = lead; p.leg = lead.leg; p.job = 'walk'; p.m.pose = 'stand'; p.m.fade = 1; p.m.carry = false;
    p.gap = mates ? -1.1 : 0.15; p.beside = (mates ? 0 : 0.75) * (Math.random() < 0.5 ? 1 : -1);
    return true;
  }

  private next(p: Ped) {
    const l = p.leg!;
    const n: NNode = endNode(l);
    const opts = n.edges.filter((e) => e !== l.e && e.walk && e.alive);
    if (!opts.length) { p.leg = { e: l.e, dir: (l.dir * -1) as 1 | -1 }; p.s = 0; p.off = -p.off; return; }
    // At a signalled corner some wait for the light before crossing.
    if (n.signal && Math.random() < 0.6) p.wait = 2 + Math.random() * 7;
    const e = opts[Math.floor(Math.random() * opts.length)];
    p.leg = { e, dir: e.a === n ? 1 : -1 };
    p.s = 0;
    this.setOffset(p);
  }

  update(dt: number, player: THREE.Vector3) {
    this.clock += dt;
    this.out = 0; for (const p of this.peds) if (p.leg) this.out++;
    for (let i = 0; i < this.peds.length; i++) {
      const p = this.peds[i], m = p.m;
      if (i >= this.budget) { m.visible = false; p.leg = null; continue; }
      const dist = Math.hypot(m.pos.x - player.x, m.pos.z - player.z);

      if (p.job === 'sit') {
        p.jobT -= dt;
        m.visible = dist < 200;
        if (p.jobT < 0 || dist > 230) { m.pose = 'stand'; this.place(p, player, 60, 190); }
        continue;
      }
      if (p.lead) {
        // Follow the leader: same sidewalk, a step behind or beside.
        const L = p.lead;
        if (!L.leg || L.job !== 'walk' || !L.m.visible) { p.lead = null; p.leg = null; }
        else {
          p.leg = L.leg; p.off = L.off; p.s = L.s + p.gap;
          const q = this.at(p, p.s, p.beside);
          m.pos.x = THREE.MathUtils.damp(m.pos.x, q.x, 8, dt); m.pos.z = THREE.MathUtils.damp(m.pos.z, q.z, 8, dt);
          m.pos.y = THREE.MathUtils.damp(m.pos.y, q.y - 0.06 + this.curb(q.x, q.z), 10, dt);
          m.yaw = L.m.yaw; m.speed = L.m.speed; m.visible = L.m.visible;
          continue;
        }
      }
      if (p.leg && !p.leg.e.alive) p.leg = null;
      if (!p.leg || dist > 240) {
        const start = !m.visible && this.clock < 1;
        const r = Math.random();
        if (r < 0.08 && this.sit(p, player)) continue;
        if (r < 0.22 && this.joinGroup(p)) continue;
        // Most come in close, so the street you're on is busy; the rest fill the blocks around.
        this.place(p, player, start ? 4 : 45, Math.random() < 0.6 ? 110 : 190);
        if (!p.leg) { m.visible = false; continue; }
      }

      let extra = p.lean;
      if (p.job === 'clean') {
        p.jobT -= dt; m.speed = 0; m.pose = 'clean';
        if (p.jobT < 0) { p.job = 'walk'; p.lean = 0; m.pose = 'stand'; }
      } else if (p.job === 'enter') {
        // Step up to the door and go in.
        p.jobT += dt; m.speed = 1.0;
        extra = p.lean * Math.min(1, p.jobT / 1.6);
        m.fade = Math.max(0, 1 - (p.jobT - 1.2) / 0.5);
        if (p.jobT > 1.8) { m.visible = false; p.leg = null; continue; }
      } else if (p.job === 'exit') {
        // Come out of a door onto the sidewalk.
        p.jobT += dt; m.speed = 1.0;
        extra = p.lean * Math.max(0, 1 - p.jobT / 1.6);
        m.fade = Math.min(1, p.jobT / 0.5);
        if (p.jobT > 1.6) { p.job = 'walk'; p.lean = 0; }
      } else if (p.wait > 0) {
        p.wait -= dt;
        m.speed = 0;
      } else {
        if (p.job === 'sweep') { m.pose = 'sweep'; p.jobT -= dt; if (p.jobT < 0) { p.job = 'walk'; m.pose = 'stand'; p.speed = 1.15 + Math.random() * 0.45; } }
        p.cooldown -= dt;
        if (p.cooldown < 0) {
          p.cooldown = 12 + Math.random() * 30;
          const wall = p.job === 'walk' && !m.carry ? this.wallBeside(p) : 0;
          if (wall && Math.random() < 0.35) { p.job = 'enter'; p.jobT = 0; p.lean = wall - 0.2; continue; }
          p.wait = 2 + Math.random() * 6;
        }
        p.s += p.speed * dt;
        m.speed = p.speed;
        if (p.s >= p.leg!.e.len) this.next(p);
      }
      const q = this.at(p, p.s, extra);
      let x = q.x, z = q.z;
      const e = p.leg!.e;
      const y = q.y - 0.06 + (e.drive && !e.bridge ? this.curb(x, z) : 0);
      const dx = x - player.x, dz = z - player.z, dd = Math.hypot(dx, dz);
      if (dd < 1.2 && dd > 0.01) { x += (dx / dd) * (1.2 - dd); z += (dz / dd) * (1.2 - dd); }
      if (Math.hypot(m.pos.x - x, m.pos.z - z) > 6) m.pos.set(x, y, z);
      else { m.pos.x = THREE.MathUtils.damp(m.pos.x, x, 8, dt); m.pos.z = THREE.MathUtils.damp(m.pos.z, z, 8, dt); m.pos.y = THREE.MathUtils.damp(m.pos.y, y, 10, dt); }
      // Face the way they walk; window cleaners and door-goers face the building.
      const faceWall = p.job === 'clean' || (p.job === 'enter' && p.jobT > 0.3);
      const heading = faceWall ? Math.atan2(q.nx, q.nz) : p.job === 'exit' && p.jobT < 1.2 ? Math.atan2(-q.nx, -q.nz) : Math.atan2(q.tx, q.tz);
      let dh = heading - m.yaw; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      m.yaw += dh * Math.min(1, dt * 8);
      m.visible = dist < 200;
    }
    this.crowd.update(dt);
  }
}
