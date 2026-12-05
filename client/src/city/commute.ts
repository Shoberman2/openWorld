import * as THREE from 'three';
import { along, type NEdge, type NNode, type RoadNet } from '../earth/net.ts';

type Mode = 'drive' | 'walk';
export interface Leg { mode: Mode; points: THREE.Vector3[] }

interface Snap { edge: NEdge; s: number; distance: number }
interface Section { edge: NEdge; from: number; to: number }
interface RouteStep { cost: number; prev: NNode | null; via: Section }
const snapLimit = 34;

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
  if (!starts.length || !ends.length) return [];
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
  return points;
}

function sectionPoints({ edge, from, to }: Section, mode: Mode, left = false) {
  if (Math.abs(to - from) < .25) return [];
  const direction = from <= to ? 1 : -1;
  const t = { x: 0, z: 0, y: 0, tx: 0, tz: 0 };
  const via = edge.cum.filter((s) => s > Math.min(from, to) && s < Math.max(from, to));
  // Walking stays along the sidewalk on roads. Cars use the travel side for the city.
  const offset = mode === 'drive' ? Math.min(2.6, edge.width * .25) * (left ? -1 : 1)
    : edge.drive ? edge.width * .5 + 1.1 : 0;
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
    const roads = networkRoute(net, from, to, 'drive', driveLeft);
    if (roads.length > 1) return [
      { mode: 'walk', points: [from, roads[0]] }, { mode: 'drive', points: roads }, { mode: 'walk', points: [roads.at(-1)!, to] },
    ];
  }
  const foot = net && !canWalkDirect ? networkRoute(net, from, to, 'walk', driveLeft) : [];
  return foot.length || canWalkDirect ? [{ mode: 'walk', points: [from, ...foot, to] }] : [];
}
