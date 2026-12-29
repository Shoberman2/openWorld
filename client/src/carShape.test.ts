import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BufferGeometry } from 'three';
import { FINISH, LAMP, bus, pickup, sedan, suv, taxi, truck, van } from './carShape.ts';

// How long each has to be (the traffic keeps its distances by it), how wide and how tall it may be, and its floor of detail.
const ALL = {
  sedan: [sedan, 4.7, 1.84, 1.5], taxi: [taxi, 5.1, 1.9, 1.75], suv: [suv, 4.6, 1.95, 1.9], pickup: [pickup, 5.4, 1.98, 1.9], van: [van, 5.9, 2.05, 2.65],
  bus: [bus, 12, 2.55, 3.3], truck: [truck, 7.5, 2.5, 3.45],
} as const;
/** Mirrors reach out past the doors, and the spare wheel past the tail. */
const MIRROR = 0.27, SPARE = 0.2;

const verts = (g: BufferGeometry) => Array.from({ length: g.attributes.position.count }, (_, i) => ({
  x: g.attributes.position.getX(i), y: g.attributes.position.getY(i), z: g.attributes.position.getZ(i), kind: g.attributes.aFinish.getX(i),
}));

for (const [name, [make, length, width, height]] of Object.entries(ALL)) test(`${name}: a whole car of the right size, on its wheels, within its share of vertices`, () => {
  const v = make(), body = verts(v.body), lamps = verts(v.lights);
  assert.equal(v.length, length);
  for (const g of [v.body, v.lights]) for (const a of Object.values(g.attributes)) for (const n of a.array) assert.ok(Number.isFinite(n));
  const span = (k: 'x' | 'y' | 'z') => [Math.min(...body.map((p) => p[k])), Math.max(...body.map((p) => p[k]))];
  const [x0, x1] = span('x'), [y0, y1] = span('y'), [z0, z1] = span('z');
  assert.ok(x1 <= width / 2 + MIRROR && x0 >= -width / 2 - MIRROR && Math.abs(x0 + x1) < 0.02, `width ${x0} ${x1}`);
  assert.ok(z1 <= length / 2 + 0.03 && z1 > length / 2 - 0.1 && z0 >= -length / 2 - SPARE && z0 < -length / 2 + 0.1, `length ${z0} ${z1}`);
  assert.ok(y1 <= height && y1 > height - 0.35, `height ${y1}`);
  // The tires reach the road (a centimeter of give), and nothing else does.
  assert.ok(y0 > -0.02 && y0 < 0.005, `lowest ${y0}`);
  const hub = v.body.attributes.aHub, wheels = new Map<string, { y: number; r: number; steer: number; x: number }>();
  body.forEach((p, i) => {
    if (!hub.getY(i)) { assert.ok(p.y > 0.12, `the body hangs at ${p.y}`); return; }
    const k = [hub.getX(i), hub.getZ(i)].map((n) => n.toFixed(2)).join(), w = wheels.get(k) ?? { y: hub.getY(i), r: 0, steer: hub.getW(i), x: hub.getX(i) };
    w.r = Math.max(w.r, Math.hypot(p.y - hub.getY(i), p.z - hub.getZ(i)));
    wheels.set(k, w);
  });
  assert.equal(wheels.size, 4);
  for (const [k, w] of wheels) {
    assert.ok(Math.abs(w.r - v.wheel) < 1e-3 && w.y < w.r && w.r - w.y < 0.02, 'the tire is pressed flat a little');
    const front = Math.abs(+k.split(',')[1] - v.front) < 0.02;
    assert.ok(front || Math.abs(+k.split(',')[1] - v.rear) < 0.02);
    assert.equal(w.steer, front ? 1 : 0);
  }
  // Glass, plastic, rubber, bright metal and paint are told apart, and so is every kind of lamp, on the side it is on.
  for (const f of ['glass', 'trim', 'rubber', 'metal'] as const) assert.ok(body.some((p) => p.kind === FINISH[f]), f);
  assert.ok(body.some((p) => p.kind === FINISH.paint || p.kind === FINISH.livery));
  for (const k of ['head', 'tail', 'brake', 'left', 'right'] as const) assert.ok(lamps.some((p) => p.kind === LAMP[k]), k);
  for (const p of lamps) {
    if (p.kind === LAMP.left) assert.ok(p.x > 0.2); else if (p.kind === LAMP.right) assert.ok(p.x < -0.2);
    if (p.kind === LAMP.head) assert.ok(p.z > 0); else if (p.kind === LAMP.tail || p.kind === LAMP.brake) assert.ok(p.z < 0);
    // Set in the car, not floating before it.
    assert.ok(Math.abs(p.z) <= length / 2 + 0.03);
  }
  // Each slab car was about 750 to 1100 loose triangles: 2,200 to 3,300 vertices to work out. These are welded.
  assert.ok(v.body.attributes.position.count < 2300, `${v.body.attributes.position.count} vertices`);
  assert.ok(v.body.index!.count / 3 < 2300 && v.lights.index!.count / 3 < 60);
});

test('panels face outward: seen from outside, a car has no holes', () => {
  for (const [name, [make]] of Object.entries(ALL)) {
    const v = make(), p = v.body.attributes.position, n = v.body.attributes.normal, ix = v.body.index!;
    let volume = 0;
    for (let i = 0; i < ix.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => ix.getX(i + k)), P = (q: number) => [p.getX(q), p.getY(q), p.getZ(q)] as const;
      const [A, B, C] = [P(a), P(b), P(c)], u = B.map((x, k) => x - A[k]), w = C.map((x, k) => x - A[k]);
      const f = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      volume += (A[0] * f[0] + A[1] * f[1] + A[2] * f[2]) / 6;
      // Smoothed normals stay on their face's side, or light would fall through it.
      for (const q of [a, b, c]) assert.ok(f[0] * n.getX(q) + f[1] * n.getY(q) + f[2] * n.getZ(q) > 0, name);
    }
    assert.ok(volume > v.length * 1.2, `${name} encloses ${volume.toFixed(1)} m³`);
  }
});
