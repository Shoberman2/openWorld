// The same triangles in the same order, with every corner stored once.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { weld } from './weld.ts';

/** Everything the graphics card is told, corner by corner. */
const told = (g: THREE.BufferGeometry) => Object.fromEntries(Object.entries(g.attributes).map(([name, a]) => [name, Array.from({ length: g.index?.count ?? a.count }, (_, k) => { const i = g.index ? g.index.getX(k) : k; return Array.from({ length: a.itemSize }, (_, c) => a.getComponent(i, c)); })]));

test('a box, a trunk and a ball, taken apart: the same shape, with a third of the corners', () => {
  const apart = [new THREE.BoxGeometry(1, 2, 3), new THREE.CylinderGeometry(0.1, 0.2, 3, 7, 1, true).translate(4, 0, 0), new THREE.SphereGeometry(1, 10, 6).translate(-4, 0, 0)].map((g) => g.toNonIndexed());
  const g = mergeGeometries(apart)!, was = told(g), corners = g.attributes.position.count, joints = new Uint8Array(corners * 4).map((_, i) => (i < corners * 2 ? 1 : 0));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(joints, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(corners * 4).fill(255), 4, true));
  const withJoints = told(g), w = weld(g);
  assert.deepEqual(told(w), withJoints);
  assert.deepEqual(told(w).position, was.position);
  assert.ok(w.attributes.position.count < corners * 0.45, `${corners} -> ${w.attributes.position.count}`);
  assert.equal(w.attributes.skinWeight.normalized, true);
  assert.ok(w.attributes.skinIndex.array instanceof Uint8Array);
  // Once is enough.
  assert.equal(weld(w).attributes.position.count, w.attributes.position.count);
});

test('corners in one place that differ in anything stay apart', () => {
  const box = weld(new THREE.BoxGeometry(1, 1, 1).toNonIndexed());
  assert.equal(box.attributes.position.count, 24, 'every side has its own normals');
});
