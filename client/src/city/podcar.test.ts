import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Box3, type Color, Mesh, MeshStandardMaterial, Raycaster, Vector3 } from 'three';
import { POD_LENGTH, POD_SEAT, POD_WIDTH, podCarModel } from './podcar.ts';

const meshes = (car: ReturnType<typeof podCarModel>) => { const out: Mesh[] = []; car.group.updateMatrixWorld(true); car.group.traverse((o) => { if ((o as Mesh).isMesh) out.push(o as Mesh); }); return out; };

for (const taxi of [false, true]) test(`an agent's ${taxi ? 'taxi' : 'car'}: its size, its four wheels on the road, room for who is in it, half the draws it was`, () => {
  const car = podCarModel(0xd97757, taxi), all = meshes(car), box = new Box3().setFromObject(car.group);
  assert.ok(all.length <= (taxi ? 9 : 8), `${all.length} meshes (22 before)`);
  const tris = all.reduce((a, m) => a + Math.min(m.geometry.drawRange.count, m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3, 0);
  assert.ok(tris < 4000, `${tris} triangles (23,000 before)`);
  for (const m of all) for (const a of Object.values(m.geometry.attributes)) for (const n of a.array) assert.ok(Number.isFinite(n));
  assert.ok(Math.abs(box.min.y) < 0.02, `stands at ${box.min.y}`);
  assert.ok(box.max.z <= POD_LENGTH / 2 + 0.03 && box.min.z >= -POD_LENGTH / 2 - 0.03 && box.max.x < POD_WIDTH / 2 + 0.2);
  assert.equal(car.wheels.length, 4);
  for (const w of car.wheels) assert.ok(Math.abs(w.obj.getWorldPosition(new Vector3()).y - w.r) < 0.02);
  // Open above both seats: they are seen from every side, and hop in over the door.
  for (const s of [1, -1]) {
    const hips = new Vector3(POD_SEAT.x * s, POD_SEAT.y + 0.02, POD_SEAT.z);
    assert.equal(new Raycaster(hips, new Vector3(0, 1, 0)).intersectObjects(all, false).length, 0);
    const down = new Raycaster(hips, new Vector3(0, -1, 0)).intersectObjects(all, false)[0];
    assert.ok(down && down.distance < 0.15, 'and there is a seat under them');
  }
  // Its lamps say what it does.
  const glow = () => all.map((m) => (m.material as MeshStandardMaterial).emissiveIntensity ?? 0);
  const at = (now: Parameters<typeof car.show>[0]) => { car.show(now); return glow(); };
  const rest = at({ brake: false, signal: 0, pitch: 0, bank: 0 }), stop = at({ brake: true, signal: 0, pitch: 0.1, bank: -0.05 }), left = at({ brake: false, signal: 1, pitch: 0, bank: 0 }), right = at({ brake: false, signal: -1, pitch: 0, bank: 0 });
  const changed = (a: number[]) => a.flatMap((n, i) => (n > rest[i] + 1 ? [i] : []));
  assert.equal(changed(stop).length, 1); assert.equal(changed(left).length, 1); assert.equal(changed(right).length, 1);
  const side = (i: number) => new Box3().setFromObject(all[i]).getCenter(new Vector3());
  assert.ok(side(changed(stop)[0]).z < -1 && side(changed(left)[0]).x > 0.3 && side(changed(right)[0]).x < -0.3);
  car.show({ brake: true, signal: 0, pitch: 0.1, bank: -0.05 });
  assert.deepEqual({ ...car.slope }, { pitch: 0.1, bank: -0.05 });
  car.dispose();
});

test('cars built alike are one set of shapes: only the paint and the lamps are their own, and one that goes leaves the others theirs', () => {
  const a = podCarModel(0xd97757), b = podCarModel(0x10a37f), taxi = podCarModel(0xf2b705, true);
  const shapes = (car: typeof a) => meshes(car).map((m) => m.geometry), body = (car: typeof a) => meshes(car).find((m) => m.name === 'car')!;
  assert.ok(shapes(a).every((g, i) => g === shapes(b)[i]), 'the same shapes');
  assert.ok(body(a).geometry !== body(taxi).geometry, 'a cab is built otherwise');
  const paint = (car: typeof a) => {
    const sh = { uniforms: {} as Record<string, { value: Color }>, vertexShader: '#include <common>\n#include <color_vertex>', fragmentShader: '' };
    (body(car).material as MeshStandardMaterial).onBeforeCompile(sh as never, null as never);
    assert.match(sh.vertexShader, /uniform vec3 uPaint;[^]*else vColor\.rgb = uPaint;/);
    return sh.uniforms.uPaint.value.getHex();
  };
  assert.deepEqual([a, b, taxi].map(paint), [0xd97757, 0x10a37f, 0xf2b705]);
  b.show({ brake: true, signal: 1, pitch: 0, bank: 0 });
  assert.ok(meshes(a).every((m, i) => m.material !== meshes(b)[i].material), 'materials of their own');
  let gone = 0;
  for (const g of shapes(a)) g.addEventListener('dispose', () => { gone++; });
  a.dispose();
  assert.equal(gone, 0);
  for (const car of [b, taxi]) car.dispose();
});
