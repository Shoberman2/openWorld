// What stands between two points: the answer looks only into the squares of the city right at the line, and is the one that looking into all of them around it gives.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import type { Box } from './player.ts';

Object.assign(globalThis, { location: { search: '', href: 'http://localhost/' }, window: globalThis, localStorage: { getItem: () => null, setItem() {} }, document: { documentElement: { dataset: {} }, createElement: () => ({ getContext: () => null }), addEventListener() {} }, addEventListener() {} });
const { Colliders } = await import('./player.ts');

/** Even-odd, as on the map. */
function within(poly: number[], x: number, z: number) {
  let inside = false;
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) if (poly[i + 1] > z !== poly[j + 1] > z && x < ((poly[j] - poly[i]) * (z - poly[i + 1])) / (poly[j + 1] - poly[i + 1]) + poly[i]) inside = !inside;
  return inside;
}
/** The same walk along the line, asking every box there is. */
function plain(all: Box[], from: THREE.Vector3, to: THREE.Vector3) {
  const steps = THREE.MathUtils.clamp(Math.ceil(from.distanceTo(to) / 5), 8, 160), p = new THREE.Vector3();
  for (let i = 1; i <= steps; i++) {
    p.lerpVectors(from, to, i / steps);
    if (all.some((b) => p.y < b.maxY && p.x > b.minX - 0.25 && p.x < b.maxX + 0.25 && p.z > b.minZ - 0.25 && p.z < b.maxZ + 0.25 && (b.minY === undefined || p.y > b.minY) && (!b.poly || within(b.poly, p.x, p.z)))) return Math.max(0.08, (i - 1) / steps);
  }
  return 1;
}

test('in a city of any shape, on any line, near and far', () => {
  let s = 7;
  const rand = () => (s = (s * 16807) % 2147483647) / 2147483647, between = (a: number, b: number) => a + (b - a) * rand();
  let hits = 0, clear = 0;
  for (let city = 0; city < 12; city++) {
    const all: Box[] = [], colliders = new Colliders();
    for (let i = 0; i < 160; i++) {
      // Some of them end exactly on the edge of a square.
      const edge = i % 5 === 0, x = edge ? Math.round(between(-10, 10)) * 32 : between(-300, 300), z = edge ? Math.round(between(-10, 10)) * 32 : between(-300, 300), w = between(0.2, 45), d = between(0.2, 45);
      const b: Box = { minX: x, maxX: x + w, minZ: z, maxZ: z + d, maxY: between(1, 120) };
      if (i % 7 === 0) b.minY = b.maxY / 2;
      if (i % 3 === 0) b.poly = [x, z, x + w, z, x + w / 2, z + d];
      all.push(b); colliders.add(b);
    }
    for (let i = 0; i < 150; i++) {
      const from = new THREE.Vector3(between(-320, 320), between(1, 400), between(-320, 320)), to = new THREE.Vector3(between(-320, 320), between(0, 60), between(-320, 320)), want = plain(all, from, to);
      assert.equal(colliders.rayFraction(from, to), want);
      if (want < 1) hits++; else clear++;
    }
    // Just beside a wall that ends on the edge of a square: a hand's width still counts.
    const wall = all[0], y = Math.min(wall.maxY, 5) / 2;
    for (const off of [-0.3, -0.2, 0.2, 0.3]) { const at = new THREE.Vector3(wall.minX + off, y, wall.minZ + (wall.maxZ - wall.minZ) / 2), from = at.clone().setY(y + 0.01); assert.equal(colliders.rayFraction(from, at), plain(all, from, at)); }
  }
  assert.ok(hits > 200 && clear > 100, `${hits} met something, ${clear} nothing`);
});
