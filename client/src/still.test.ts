// What stands still is not placed anew in every frame, and nothing that is put into it, or moves in it, is left behind.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { still } from './still.ts';

const at = (o: THREE.Object3D) => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld).toArray();
/** How many places a frame works out. */
function placed(scene: THREE.Scene) {
  const plain = THREE.Matrix4.prototype.multiplyMatrices;
  let n = 0;
  THREE.Matrix4.prototype.multiplyMatrices = function (a, b) { n++; return plain.call(this, a, b); };
  try { scene.updateMatrixWorld(); } finally { THREE.Matrix4.prototype.multiplyMatrices = plain; }
  return n;
}
function city() {
  const scene = new THREE.Scene(), group = new THREE.Group(), houses = Array.from({ length: 500 }, (_, i) => { const m = new THREE.Mesh(); m.position.x = i; m.updateMatrix(); m.matrixAutoUpdate = false; return m; }), car = new THREE.Group(), wheel = new THREE.Mesh();
  car.add(wheel); wheel.position.y = 1; group.add(...houses, car); scene.add(group);
  return { scene, group, houses, car, wheel };
}

test('a frame places what moves, not the whole city', () => {
  const plain = city(), quiet = city();
  still(quiet.scene, quiet.group);
  for (const c of [plain, quiet]) c.scene.updateMatrixWorld();
  assert.ok(placed(plain.scene) > 500, 'as three.js does it by itself');
  assert.ok(placed(quiet.scene) <= 2, 'the car and its wheel');
  assert.deepEqual(at(quiet.houses[499]), [499, 0, 0]);
  quiet.car.position.set(3, 0, 4);
  quiet.scene.updateMatrixWorld();
  assert.deepEqual(at(quiet.wheel), [3, 1, 4], 'what moves in it moves, with what is on it');
});

test('what is put into it later is where it belongs, however it was placed, and also when it moves house', () => {
  const { scene, group, car } = city(), far = new THREE.Group();
  far.position.set(100, 0, 0);
  scene.add(far);
  still(scene, group, far);
  scene.updateMatrixWorld();
  // A piece that stands still and was placed by its matrix alone.
  const ghost = new THREE.Group(), inside = new THREE.Mesh();
  ghost.matrixAutoUpdate = inside.matrixAutoUpdate = false;
  ghost.matrix.makeTranslation(7, 8, 9);
  ghost.add(inside);
  far.add(ghost);
  scene.updateMatrixWorld();
  assert.deepEqual([at(ghost), at(inside)], [[107, 8, 9], [107, 8, 9]]);
  group.add(ghost);
  scene.updateMatrixWorld();
  assert.deepEqual([at(ghost), at(inside)], [[7, 8, 9], [7, 8, 9]]);
  far.add(car);
  scene.updateMatrixWorld();
  assert.deepEqual(at(car), [100, 0, 0]);
  // Moved, and asked where it is before the next frame comes: what is in it comes along.
  const crate = new THREE.Group(), jar = new THREE.Mesh();
  crate.matrixAutoUpdate = jar.matrixAutoUpdate = false;
  crate.add(jar); group.add(crate); scene.updateMatrixWorld();
  far.add(crate);
  assert.deepEqual(crate.getWorldPosition(new THREE.Vector3()).toArray(), [100, 0, 0]);
  scene.updateMatrixWorld();
  assert.deepEqual(at(jar), [100, 0, 0]);
  crate.position.y = 3; crate.updateMatrix(); crate.getWorldPosition(new THREE.Vector3());
  scene.updateMatrixWorld();
  assert.deepEqual(at(jar), [100, 3, 0]);
  // Also when it is something further down that is asked, and when what moved places itself.
  const lid = new THREE.Mesh();
  lid.matrixAutoUpdate = false;
  jar.add(lid); scene.updateMatrixWorld();
  crate.position.y = 5; crate.updateMatrix();
  assert.deepEqual(jar.getWorldPosition(new THREE.Vector3()).toArray(), [100, 5, 0]);
  scene.updateMatrixWorld();
  assert.deepEqual(at(lid), [100, 5, 0]);
  car.add(crate); car.position.set(1, 2, 3);
  assert.deepEqual(lid.getWorldPosition(new THREE.Vector3()).toArray(), [101, 7, 3]);
  car.position.set(0, 0, 0);
  // Moved after all, by someone who says so.
  far.position.x = 50; far.updateMatrix();
  scene.updateMatrixWorld();
  assert.deepEqual(at(car), [50, 0, 0]);
});
