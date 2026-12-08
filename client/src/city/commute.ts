import * as THREE from 'three';
import { along, curbLane, curbOffset, junctionReach, laneOffset, roadsAt, type NEdge, type NNode, type RoadNet, type Way } from '../earth/net.ts';

type Mode = 'drive' | 'walk';
/** `way`: the roads a drive takes, lane by lane, for the traffic it joins. */
export interface Leg { mode: Mode; points: THREE.Vector3[]; way?: Way }

interface Snap { edge: NEdge; s: number; distance: number }
interface Section { edge: NEdge; from: number; to: number }
interface RouteStep { cost: number; prev: NNode | null; via: Section }
const snapLimit = 34;
/** The agents' car, door to door, and how far from the curb it parks. */
const CAR_WIDTH = 1.52, CURB_GAP = .35;
/** A car swings out from the curb into its lane over this many meters, and back in at the end. */
const PULL = 9;
/** Half the car as it is drawn from high above, and a little air: it parks this far clear of a junction. */
const CLEAR_OF_JUNCTION = 3.5;

function closest(net: RoadNet, point: THREE.Vector3, mode: Mode): Snap[] {
  const result: Snap[] = [];
  for (const edge of net.near(point.x, point.z, 46, mode)) {
    if (!edge.alive || (mode === 'walk' && edge.bridge && edge.drive) || edge.len < 1) continue;
    let best: Snap | undefined;
    for (let i = 2; i < edge.pts.length; i += 2) {
      const a = i - 2;
      const ax = edge.pts[a], az = edge.pts[a + 1];
      const dx = edge.pts[i] - ax, dz = edge.pts[i + 1] - az;
      const d2 = dx * dx + dz * dz;
      if (d2 < .001) continue;
      const f = THREE.MathUtils.clamp(((point.x - ax) * dx + (point.z - az) * dz) / d2, 0, 1);
      const distance = Math.hypot(point.x - ax - dx * f, point.z - az - dz * f);
      if (distance < (best?.distance ?? snapLimit)) best = { edge, s: edge.cum[a / 2] + Math.sqrt(d2) * f, distance };
    }
    if (best) result.push(best);
  }
  return result.sort((a, b) => a.distance - b.distance).slice(0, 4);
}

function networkRoute(net: RoadNet, from: THREE.Vector3, to: THREE.Vector3, mode: Mode, left: boolean) {
  const starts = closest(net, from, mode), ends = closest(net, to, mode);
  if (!starts.length || !ends.length) return { points: [], sections: [] };
  const forward = (edge: NEdge) => mode === 'walk' || edge.lanesF > 0;
  const backward = (edge: NEdge) => mode === 'walk' || edge.lanesB > 0;
  let bestCost = Infinity, best: Section[] = [];
  const seen = new Map<NNode, RouteStep>();
  const queue = new Set<NNode>();
  const offer = (node: NNode, cost: number, prev: NNode | null, via: Section) => {
    if (cost >= bestCost || cost >= (seen.get(node)?.cost ?? Infinity)) return;
    seen.set(node, { cost, prev, via });
    queue.add(node);
  };
  const target = new Map<NNode, { cost: number; last: Section }>();
  const goal = (node: NNode, end: Snap, fromS: number) => {
    const cost = Math.abs(end.s - fromS) + end.distance * 2;
    if (cost < (target.get(node)?.cost ?? Infinity)) target.set(node, { cost, last: { edge: end.edge, from: fromS, to: end.s } });
  };
  for (const end of ends) {
    if (forward(end.edge)) goal(end.edge.a, end, 0);
    if (backward(end.edge)) goal(end.edge.b, end, end.edge.len);
    for (const start of starts) {
      if (start.edge !== end.edge || !(start.s <= end.s ? forward(end.edge) : backward(end.edge))) continue;
      const cost = Math.abs(end.s - start.s) + (start.distance + end.distance) * 2;
      if (cost < bestCost) {
        bestCost = cost;
        best = [{ edge: start.edge, from: start.s, to: end.s }];
      }
    }
  }
  for (const start of starts) {
    if (backward(start.edge)) offer(start.edge.a, start.s + start.distance * 2, null, { edge: start.edge, from: start.s, to: 0 });
    if (forward(start.edge)) offer(start.edge.b, start.edge.len - start.s + start.distance * 2, null,
      { edge: start.edge, from: start.s, to: start.edge.len });
  }
  const searchLimit = Math.max(400, from.distanceTo(to) * 3);
  for (let count = 0; queue.size && count < 750; count++) {
    let node: NNode | undefined;
    let cost = Infinity;
    for (const candidate of queue) {
      const distance = seen.get(candidate)!.cost;
      if (distance < cost) { node = candidate; cost = distance; }
    }
    if (!node || cost >= bestCost || cost > searchLimit) break;
    queue.delete(node);
    const end = target.get(node);
    if (end && cost + end.cost < bestCost) {
      bestCost = cost + end.cost;
      const path = [end.last];
      for (let n: NNode | null = node; n;) {
        const step: RouteStep = seen.get(n)!;
        path.push(step.via);
        n = step.prev;
      }
      best = path.reverse();
    }
    for (const edge of node.edges) {
      if (!edge.alive || (mode === 'drive' ? !edge.drive || edge.cls === 'service' : !edge.walk || (edge.bridge && edge.drive))) continue;
      const f = node === edge.a;
      if (f ? !forward(edge) : !backward(edge)) continue;
      offer(f ? edge.b : edge.a, cost + edge.len, node, { edge, from: f ? 0 : edge.len, to: f ? edge.len : 0 });
    }
  }
  const points: THREE.Vector3[] = [];
  for (const section of best) for (const point of sectionPoints(section, mode, left)) {
    if (!points.length || points.at(-1)!.distanceToSquared(point) > .08) points.push(point);
  }
  return { points, sections: best };
}

const startOf = (step: Way['steps'][number]) => (step.dir > 0 ? step.e.a : step.e.b);
const endOf = (step: Way['steps'][number]) => (step.dir > 0 ? step.e.b : step.e.a);
const isJunction = (node: NNode) => node.signal || roadsAt(node) >= 3;

/**
 * The roads of a route as a car drives them: each road and its direction, from where the car pulls out to where it
 * pulls in. Both ends are kept clear of the junctions, where nobody parks. Null: too short a way to be worth driving.
 */
function wayOf(sections: Section[]): Way | null {
  const steps: Way['steps'] = [], spans: [number, number][] = [];
  for (const { edge, from, to } of sections) {
    if (Math.abs(to - from) < .25) continue;
    const dir = from <= to ? 1 : -1;
    steps.push({ e: edge, dir });
    spans.push(dir > 0 ? [from, to] : [edge.len - from, edge.len - to]);
  }
  if (!steps.length) return null;
  const first = steps[0], last = steps.at(-1)!;
  const clear = (step: Way['steps'][number], s: number) => {
    const low = isJunction(startOf(step)) ? junctionReach(startOf(step), step.e) - 2 + CLEAR_OF_JUNCTION : 0;
    const high = step.e.len - (isJunction(endOf(step)) ? junctionReach(endOf(step), step.e) + CLEAR_OF_JUNCTION : 0);
    return low < high ? THREE.MathUtils.clamp(s, low, high) : step.e.len / 2;
  };
  const from = clear(first, spans[0][0]), to = clear(last, spans.at(-1)![1]);
  let length = steps.length === 1 ? to - from : first.e.len - from + to;
  for (let i = 1; i < steps.length - 1; i++) length += steps[i].e.len;
  return length >= PULL * 2 + 6 ? { steps, from, to } : null;
}

/** The whole length of a way. */
export function wayLength(way: Way) {
  if (way.steps.length === 1) return way.to - way.from;
  let length = way.steps[0].e.len - way.from + way.to;
  for (let i = 1; i < way.steps.length - 1; i++) length += way.steps[i].e.len;
  return length;
}

/** The middle of the lane a car keeps to along a way, between two distances from its start. */
function lanePoints(way: Way, a: number, b: number, left: boolean) {
  const points: THREE.Vector3[] = [], t = { x: 0, z: 0, y: 0, tx: 0, tz: 0 };
  let done = 0;
  for (const [i, step] of way.steps.entries()) {
    const s0 = i ? 0 : way.from, s1 = i === way.steps.length - 1 ? way.to : step.e.len;
    const lo = Math.max(s0, s0 + a - done), hi = Math.min(s1, s0 + b - done);
    done += s1 - s0;
    if (hi < lo) continue;
    const offset = laneOffset(step.e, step.dir, curbLane(step.e, step.dir, left), left);
    const travel = (s: number) => (step.dir > 0 ? s : step.e.len - s);
    const via = step.e.cum.map(travel).filter((s) => s > lo && s < hi).sort((p, q) => p - q);
    for (const s of [lo, ...via, hi]) {
      along(step.e, travel(s), t);
      const point = new THREE.Vector3(t.x - t.tz * step.dir * offset, t.y, t.z + t.tx * step.dir * offset);
      if (!points.length || points.at(-1)!.distanceToSquared(point) > .08) points.push(point);
    }
  }
  return points;
}

/** Where the car stands at the curb at one end of its way (the nearside curb for the country), and where its driver stands beside it. */
function curbside(step: Way['steps'][number], s: number, left: boolean) {
  const t = { x: 0, z: 0, y: 0, tx: 0, tz: 0 };
  along(step.e, step.dir > 0 ? s : step.e.len - s, t);
  const park = curbOffset(step.e, step.dir, left, CAR_WIDTH, CURB_GAP), side = left ? -1 : 1;
  const at = (d: number) => new THREE.Vector3(t.x - t.tz * step.dir * d, t.y, t.z + t.tx * step.dir * d);
  return { car: at(park), door: at(park + side * (CAR_WIDTH * .5 + .55)) };
}

/** A car's route from curb to curb: it pulls out into its lane over a few meters, and pulls in again at the end. */
function curbToCurb(way: Way, left: boolean) {
  const start = curbside(way.steps[0], way.from, left), end = curbside(way.steps.at(-1)!, way.to, left);
  const points = [start.car, ...lanePoints(way, PULL, wayLength(way) - PULL, left), end.car];
  return { points, from: start.door, to: end.door };
}

/** The straightest road onward from the end of `step` (or, `back`, the straightest road into its start). */
function onward(step: Way['steps'][number], back: boolean) {
  const node = back ? startOf(step) : endOf(step), t = { x: 0, z: 0, y: 0, tx: 0, tz: 0 };
  along(step.e, (step.dir > 0) === back ? 0 : step.e.len, t);
  const hx = t.tx * step.dir, hz = t.tz * step.dir;
  let best: Way['steps'][number] | null = null, straight = .2;
  for (const e of node.edges) {
    if (e === step.e || !e.alive || !e.drive || e.cls === 'service') continue;
    // Onward: it leaves this node. Back: it arrives at it.
    const dir = (e.a === node) === !back ? 1 : -1;
    if ((dir > 0 ? e.lanesF : e.lanesB) <= 0) continue;
    along(e, e.a === node ? 0 : e.len, t);
    const dot = (t.tx * hx + t.tz * hz) * dir;
    if (dot > straight) { best = { e, dir }; straight = dot; }
  }
  return best;
}

/** The road that leads up to where a way starts, `back` meters of it: a taxi comes along it for its fare, and stops where the way starts. */
export function leadIn(way: Way, back: number): Way {
  const steps = [way.steps[0]];
  let from = way.from, left = back;
  while (left > from && steps.length < 4) {
    const before = onward(steps[0], true);
    if (!before) { left = from; break; }
    left -= from;
    steps.unshift(before);
    from = before.e.len;
  }
  from = Math.max(0, from - left);
  // Not parked in a junction while it waits to set off.
  const first = steps[0], low = isJunction(startOf(first)) ? startOf(first).maxW / 2 + 1 + CLEAR_OF_JUNCTION : 0;
  return { steps, from: Math.min(Math.max(from, low), steps.length > 1 ? first.e.len : way.from), to: way.from };
}

/** The road on from where a way ends, `ahead` meters of it: the taxi drives on along it once its fare is out. */
export function leadOut(way: Way, ahead: number): Way {
  const steps = [way.steps.at(-1)!];
  let to = way.to, left = ahead;
  while (left > steps.at(-1)!.e.len - to && steps.length < 4) {
    const next = onward(steps.at(-1)!, false);
    if (!next) { left = steps.at(-1)!.e.len - to; break; }
    left -= steps.at(-1)!.e.len - to;
    steps.push(next);
    to = 0;
  }
  return { steps, from: way.to, to: Math.min(steps.at(-1)!.e.len, to + left), through: true };
}

function sectionPoints({ edge, from, to }: Section, mode: Mode, left = false) {
  if (Math.abs(to - from) < .25) return [];
  const direction = from <= to ? 1 : -1;
  const t = { x: 0, z: 0, y: 0, tx: 0, tz: 0 };
  const via = edge.cum.filter((s) => s > Math.min(from, to) && s < Math.max(from, to));
  // Walking stays along the sidewalk on roads. Cars keep to the nearside lane for the city, like the rest of the traffic.
  if (mode === 'drive') {
    const offset = laneOffset(edge, direction, curbLane(edge, direction, left), left);
    return [from, ...(direction === 1 ? via : via.reverse()), to].map((s) => {
      along(edge, s, t);
      return new THREE.Vector3(t.x - t.tz * direction * offset, t.y, t.z + t.tx * direction * offset);
    });
  }
  const offset = edge.drive ? edge.width * .5 + 1.1 : 0;
  return [from, ...(direction === 1 ? via : via.reverse()), to].map((s) => {
    along(edge, s, t);
    return new THREE.Vector3(t.x + t.tz * offset * direction, t.y, t.z - t.tx * offset * direction);
  });
}

/** A short out-and-back along connected sidewalks, returning to the same apartment entrance. */
export function neighborhoodWalk(net: RoadNet, home: THREE.Vector3, seed: number,
  clear: (a: THREE.Vector3, b: THREE.Vector3) => boolean): Leg | null {
  const candidates = closest(net, home, 'walk').flatMap(({ edge, s }) => [1, -1].map((direction) => {
    const distance = 30 + seed % 24;
    const end = direction > 0 ? Math.min(edge.len, s + distance) : Math.max(0, s - distance);
    const points = sectionPoints({ edge, from: s, to: end }, 'walk');
    return { edge, s, end, direction, distance, points };
  })).filter((route) => route.points.length > 0);
  candidates.sort((a, b) => {
    const weight = (r: typeof a) => r.points[0].distanceTo(home) + (r.direction === (seed % 2 ? 1 : -1) ? 0 : 3);
    return weight(a) - weight(b);
  });
  for (const { edge, s, end, direction, distance, points } of candidates) {
    if (!clear(home, points[0])) continue;
    let walked = Math.abs(end - s);
    const node = direction > 0 ? edge.b : edge.a;
    if (walked < distance - 2) {
      const next = node.edges.filter((e) => e !== edge && e.alive && e.walk && (!e.bridge || !e.drive));
      for (let index = 0; index < next.length; index++) {
        const e = next[(seed + index) % next.length];
        const forward = e.a === node;
        const length = Math.min(e.len, distance - walked);
        const addition = sectionPoints({ edge: e, from: forward ? 0 : e.len, to: forward ? length : e.len - length }, 'walk');
        if (!addition.length || !clear(points.at(-1)!, addition[0])) continue;
        points.push(...addition);
        walked += length;
        break;
      }
    }
    if (walked >= 14) return { mode: 'walk', points: [home, ...points, ...points.slice(0, -1).reverse(), home] };
  }
  return null;
}

export function commute(net: RoadNet | null, from: THREE.Vector3, to: THREE.Vector3, driveLeft: boolean, canWalkDirect: boolean): Leg[] {
  if (from.distanceToSquared(to) < 1) return [];
  if (net && !canWalkDirect && from.distanceTo(to) >= 66) {
    const way = wayOf(networkRoute(net, from, to, 'drive', driveLeft).sections);
    if (way) {
      // The car waits at the curb and is left at the curb: they step off the sidewalk into it, and out onto the sidewalk again.
      const drive = curbToCurb(way, driveLeft);
      // A long way between a door and the car goes along the sidewalks, like any other walk.
      const onFoot = (a: THREE.Vector3, b: THREE.Vector3) => (a.distanceTo(b) > 16 ? [a, ...networkRoute(net, a, b, 'walk', driveLeft).points, b] : [a, b]);
      return [{ mode: 'walk', points: onFoot(from, drive.from) }, { mode: 'drive', points: drive.points, way }, { mode: 'walk', points: onFoot(drive.to, to) }];
    }
  }
  const foot = net && !canWalkDirect ? networkRoute(net, from, to, 'walk', driveLeft).points : [];
  return foot.length || canWalkDirect ? [{ mode: 'walk', points: [from, ...foot, to] }] : [];
}
