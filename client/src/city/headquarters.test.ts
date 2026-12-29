// The sign on the headquarters: it fits the roof it is on, it goes over what stands low there and beside or on top of what
// stands high, and it leaves nothing behind. Without a browser, so a roof is told here and not looked at.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import type { Site } from '../place.ts';

const g = new Proxy({} as Record<PropertyKey, unknown>, { set: (t, k, v) => { t[k] = v; return true; }, get: (t, k) => (k in t ? t[k] : () => ({ addColorStop() {} })) });
Object.assign(globalThis, { document: { createElement: () => ({ width: 0, height: 0, getContext: () => g }) } });
const { covers, installHeadquarters, seat } = await import('./headquarters.ts');

const N = 96;
/** A roof `w` across by `d` deep in the middle of the picture, and what stands on it: [from left, to right, from the back, to the front, how high]. */
function roof(w: number, d: number, things: number[][] = []) {
  const step = (Math.max(w, d) + 6) / N, rise = new Float32Array(N * N), at = (i: number) => (i + 0.5 - N / 2) * step;
  for (let k = 0; k < N * N; k++) {
    const x = at(k % N), y = at(Math.floor(k / N));
    rise[k] = Math.abs(x) < w / 2 && Math.abs(y) < d / 2 ? things.reduce((h, [x0, x1, y0, y1, high]) => (x > x0 && x < x1 && y > y0 && y < y1 ? Math.max(h, high) : h), 0) : NaN;
  }
  return { n: N, step, rise };
}
/** Where it goes, in meters from the middle of the roof. */
const put = (r: ReturnType<typeof roof>, near?: number[]) => { const s = seat(r, near); return { x: (s.i - N / 2) * r.step, y: (s.j - N / 2) * r.step, half: s.half * r.step, under: s.under, from: s.from }; };
const close = (a: number, b: number, by: number, what: string) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a.toFixed(2)}, not ${b}`);

test('on a flat roof it takes the middle, as large as the roof is deep', () => {
  const s = put(roof(30, 20));
  close(s.x, 0, 0.4, 'x'); close(s.y, 0, 0.4, 'y'); close(s.half, 10, 0.5, 'half');
  assert.deepEqual([s.under, s.from], [0, 0]);
});

test('boxes and a water tank go under it, and it stands over the highest', () => {
  const s = put(roof(30, 20, [[-4, -1, 2, 5, 2.4], [3, 6, -4, -1, 7.3]]));
  close(s.half, 10, 0.5, 'half'); close(s.under, 7.3, 0.01, 'under');
  assert.equal(s.from, 0, 'its foot reaches down to the roof');
});

test('a mast it stands beside, on the side you look from', () => {
  const mast = [-1.3, 1.3, -1.3, 1.3, 40];
  for (const way of [-1, 1]) {
    const s = put(roof(40, 24, [mast]), [way, 0]);
    assert.ok(Math.abs(s.x) - s.half > 1.2, `clear of the mast (${s.x.toFixed(1)}, ${s.half.toFixed(1)})`);
    assert.equal(Math.sign(s.x), way);
    assert.ok(Math.abs(s.x) + s.half < 20.4 && Math.abs(s.y) + s.half < 12.4, 'and on the roof');
  }
});

test('on a stepped tower it goes on the top step', () => {
  const s = put(roof(43, 34, [[-15.7, 15.7, -11.2, 11.2, 16], [-10.3, 10.3, -5.8, 5.8, 30]]));
  close(s.x, 0, 0.6, 'x'); close(s.y, 0, 0.6, 'y');
  assert.deepEqual([s.under, s.from], [30, 29]);
  assert.ok(s.half > 5.8 && s.half < 11.2, `a little past the step, not past the one under it (${s.half.toFixed(1)})`);
});

test('a thin spire on the top step sends it back to where there is room', () => {
  const s = put(roof(43, 34, [[-5, 5, -5, 5, 12], [-1, 1, -1, 1, 60]]));
  assert.equal(s.from, 0);
  assert.ok(Math.abs(s.x) - s.half > 4.5 || Math.abs(s.y) - s.half > 4.5, 'beside the step the spire stands on');
});

test('a flat roof and a stepped one get a dark one over them, a steep one and one around a yard stay as they are', () => {
  const steps = roof(60, 24, [[-25.9, 25.9, -7.9, 7.9, 4.6], [-22, 22, -4, 4, 8.7]]), gable = roof(16, 10), hollow = roof(40, 40);
  for (let k = 0; k < N * N; k++) if (gable.rise[k] >= 0) gable.rise[k] = Math.max(0, 4.2 - Math.abs((Math.floor(k / N) + 0.5 - N / 2) * gable.step) * 0.84);
  assert.deepEqual([covers({ ...roof(30, 20, [[-4, -1, 2, 5, 2.4]]), yard: 0 }), covers({ ...steps, yard: 0 }), covers({ ...gable, yard: 0 }), covers({ ...hollow, yard: 900 })], [true, true, false, false]);
});

const site = (ring: number[] | undefined, high: number, out = new THREE.Vector3(0, 0, 1), name = 'Bakery') => {
  const cx = ring ? ring.reduce((a, v, i) => a + (i % 2 ? 0 : v), 0) / (ring.length / 2) : 10, cz = ring ? ring.reduce((a, v, i) => a + (i % 2 ? v : 0), 0) / (ring.length / 2) : 20;
  return { repo: { name }, door: new THREE.Vector3(cx, 4, cz), doorOut: out, approach: new THREE.Vector3(cx, 4, cz), top: new THREE.Vector3(cx, 4 + high, cz), center: { x: cx, z: cz }, height: high, footprint: ring } as unknown as Site;
};
const box = (w: number, d: number, turn = 0, at = [100, -50]) => [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].flatMap(([x, z]) => [at[0] + x * Math.cos(turn) + z * Math.sin(turn), at[1] - x * Math.sin(turn) + z * Math.cos(turn)]);
const meshes = (group: THREE.Group) => group.children as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[];
const corners = (m: THREE.Mesh) => { const p = m.geometry.attributes.position; return Array.from({ length: p.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(p, i)); };

test('it stays over its building, whichever way that stands, and every face of it looks outward', () => {
  for (const turn of [0, 0.4, 2, -1.1]) for (const flipped of [false, true]) {
    const out = new THREE.Vector3(Math.sin(turn), 0, Math.cos(turn)), pairs = box(30, 20, turn), ring = flipped ? [6, 7, 4, 5, 2, 3, 0, 1].map((i) => pairs[i]) : pairs;
    const s = installHeadquarters(site(ring, 17, out), new THREE.Scene()), [white, black] = meshes(s.group);
    for (const [m, reach] of [[white, 0], [black, 1.2]] as const) for (const p of corners(m)) {
      const x = p.x - 100, z = p.z + 50, across = x * out.z - z * out.x, deep = x * out.x + z * out.z;
      assert.ok(Math.abs(across) < 15 + reach && Math.abs(deep) < 10 + reach && p.y > 4 + 17 - 1, `${across.toFixed(1)}, ${deep.toFixed(1)}, ${p.y.toFixed(1)}`);
    }
    for (const m of [white, black]) {
      const p = m.geometry.attributes.position, n = m.geometry.attributes.normal, order = m.geometry.index?.array ?? Array.from({ length: p.count }, (_, i) => i), [a, b, c, q] = [0, 0, 0, 0].map(() => new THREE.Vector3());
      for (let i = 0; i < order.length; i += 3) {
        a.fromBufferAttribute(p, order[i]); b.fromBufferAttribute(p, order[i + 1]); c.fromBufferAttribute(p, order[i + 2]);
        b.sub(a).cross(c.sub(a));
        if (b.length() < 1e-6) continue;
        const what = `turned ${turn}, ${flipped ? 'the other way around, ' : ''}${m === white ? 'white' : 'black'}, piece ${i / 3}`;
        assert.ok(b.dot(q.fromBufferAttribute(n, order[i])) > 0, what);
        if (Math.abs(q.y) < 0.1) assert.ok(q.x * (a.x - 100) + q.z * (a.z + 50) > 0, `${what} looks inward`);
      }
    }
    assert.ok(s.top.y > Math.max(...corners(white).map((v) => v.y)) + 5, 'the tag stands clear of it');
  }
});

test('a tall building has the face on its walls as well, a low one only on its roof', () => {
  const low = 4 + 17 - 1, onWalls = (high: number) => { const s = installHeadquarters(site(box(30, 24), high), new THREE.Scene()); return corners(meshes(s.group)[0]).filter((p) => p.y < 4 + high - 2); };
  assert.equal(onWalls(low - 4).length, 0);
  const walls = onWalls(60), sides = new Set(walls.map((p) => (Math.abs(p.x - 100) > 15.3 ? `x${Math.sign(p.x - 100)}` : Math.abs(p.z + 50) > 12.3 ? `z${Math.sign(p.z + 50)}` : '')));
  assert.deepEqual([...sides].filter(Boolean).sort(), ['x-1', 'x1', 'z-1', 'z1']);
});

test('whoever looks out of the windows of the building sees nothing of its sign', () => {
  for (const [w, d, high] of [[30, 20, 17], [43, 34, 146], [9, 8, 6]]) {
    const s = installHeadquarters(site(box(w, d), high), new THREE.Scene()), eye = new THREE.Vector3(100, 4 + high - 3.3, -50), [a, b, c] = [0, 0, 0].map(() => new THREE.Vector3());
    for (const m of meshes(s.group)) {
      const p = m.geometry.attributes.position, order = m.geometry.index?.array ?? Array.from({ length: p.count }, (_, i) => i);
      for (let i = 0; i < order.length; i += 3) {
        a.fromBufferAttribute(p, order[i]).sub(eye); b.fromBufferAttribute(p, order[i + 1]).sub(eye); c.fromBufferAttribute(p, order[i + 2]).sub(eye);
        const steep = a.y / Math.hypot(a.x, a.z), faces = b.sub(a).cross(c.sub(a)).dot(a) < -1e-4;
        assert.ok(!faces || steep > 0.6, `${w} by ${d}, ${high} high: a piece ${steep.toFixed(2)} up`);
      }
    }
  }
});

test('where a building has no outline it still gets its sign', () => {
  const s = installHeadquarters(site(undefined, 12), new THREE.Scene());
  assert.deepEqual([Math.round(s.top.x), Math.round(s.top.z)], [10, 20]);
});

test('the color a project wears on its roof comes off under the sign, and is back when that goes', () => {
  const scene = new THREE.Scene(), building = new THREE.Group(), crown = new THREE.Group(), other = new THREE.Group(), theirs = new THREE.Group();
  building.name = 'repo:Bakery'; crown.name = theirs.name = 'project-crown'; other.name = 'repo:Calendar';
  building.add(crown); other.add(theirs); scene.add(other, building);
  const s = installHeadquarters(site(box(30, 20), 17), scene);
  assert.deepEqual([crown.visible, theirs.visible], [false, true], 'only on that one building');
  s.update(1);
  s.dispose();
  assert.equal(crown.visible, true);
  assert.deepEqual(scene.children, [other, building]);
});
