// The end of New York City, on foot, at the wheel, on the water and in the air: the city limits are as far as you go. What lies across
// the river is there to look at.
import type { Vector3 } from 'three';
import { CITY_LIMITS, heldInNewYork, inNewYork } from '../../shared/nyc.ts';
import { haversine, type GeoFrame } from './earth/frame.ts';

interface Goer { position: Vector3; vel: Vector3; vehicleObj: { pos: Vector3 } | null }

/** Whoever went past the limits, and what they ride, is back on the line. What of their speed leads out of the city is gone, and they go on along it. True when that was so. */
export function holdInCity(who: Goer, frame: Pick<GeoFrame, 'toGeo' | 'toLocal'>): boolean {
  const p = who.position, at = frame.toGeo(p.x, p.z);
  if (inNewYork(at)) return false;
  const held = heldInNewYork(at), to = frame.toLocal(held.lat, held.lon), dx = to.x - p.x, dz = to.z - p.z, far = Math.hypot(dx, dz) || 1;
  p.x = to.x; p.z = to.z;
  if (who.vehicleObj) { who.vehicleObj.pos.x = to.x; who.vehicleObj.pos.z = to.z; }
  const v = who.vel, over = (v.x * dx + v.z * dz) / far;
  if (over < 0) { v.x -= over * dx / far; v.z -= over * dz / far; }
  return true;
}

/** For the map from above: the spot itself, or the nearest one in the city. */
export function nearestInCity(frame: Pick<GeoFrame, 'toGeo' | 'toLocal'>): (x: number, z: number) => { x: number; z: number } {
  return (x, z) => { const at = frame.toGeo(x, z); if (inNewYork(at)) return { x, z }; const held = heldInNewYork(at), to = frame.toLocal(held.lat, held.lon); return { x: to.x, z: to.z }; };
}

interface Spot { lat: number; lon: number }
/** Where the land next door reaches into the city: a little way beside each of those corners, one can fly around it. */
const corners = (): Spot[] => CITY_LIMITS.flatMap(([x, y], i) => {
  const k = Math.cos((y * Math.PI) / 180), to = (step: number) => { const [ax, ay] = CITY_LIMITS[(i + step + CITY_LIMITS.length) % CITY_LIMITS.length], dx = (ax - x) * k, dy = ay - y, long = Math.hypot(dx, dy); return [dx / long, dy / long]; };
  const [a, b] = [to(-1), to(1)], sx = a[0] + b[0], sy = a[1] + b[1], long = Math.hypot(sx, sy) || 1, at = { lat: y - (sy / long) * .004, lon: x - (sx / long / k) * .004 };
  // (The limits go around against the clock: where they turn right, the corner points into the city.)
  return a[0] * b[1] - a[1] * b[0] > 0 && inNewYork(at) ? [at] : [];
});
/** Is all of the straight way between two spots of the city in the city? */
const straight = (a: Spot, b: Spot) => CITY_LIMITS.every(([x, y], i) => {
  const [u, v] = CITY_LIMITS[(i + 1) % CITY_LIMITS.length], side = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) => (qx - px) * (ry - py) - (qy - py) * (rx - px) > 0;
  return side(a.lon, a.lat, b.lon, b.lat, x, y) === side(a.lon, a.lat, b.lon, b.lat, u, v) || side(x, y, u, v, a.lon, a.lat) === side(x, y, u, v, b.lon, b.lat);
});
/**
 * Where to turn on the way from one part of the city to another, so that it does not lead through the land next door: between the Rockaways
 * and the east of Queens a straight line does. (A few hundred meters over the limits are no matter: there one goes along them.)
 */
export function wayInCity(from: Spot, to: Spot): Spot[] {
  const out = Array.from({ length: 39 }, (_, i) => ({ lat: from.lat + ((to.lat - from.lat) * (i + 1)) / 40, lon: from.lon + ((to.lon - from.lon) * (i + 1)) / 40 }));
  if (!out.some((at) => !inNewYork(at) && haversine(at, heldInNewYork(at)) > 500)) return [];
  // The shortest way around the corners, from the end back to the beginning.
  const all = [to, ...corners(), from], far = all.map((_, i) => (i ? Infinity : 0)), next = all.map(() => 0), open = new Set(all.keys());
  while (open.size) {
    const i = [...open].reduce((a, b) => (far[b] < far[a] ? b : a));
    open.delete(i);
    for (const j of open) { const d = far[i] + haversine(all[i], all[j]); if (d < far[j] && straight(all[i], all[j])) { far[j] = d; next[j] = i; } }
  }
  const way: Spot[] = [];
  if (far[all.length - 1] < Infinity) for (let i = next[all.length - 1]; i; i = next[i]) way.push(all[i]);
  return way;
}
