import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { repainted, sendAhead } from './ahead.ts';

test('a picture that was painted anew goes to the card before the frame it is seen in, once, and one that is not seen waits', () => {
  const scene = new THREE.Scene(), who = new THREE.Group(), camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100), sent: string[] = [];
  const card = { initTexture: (t: THREE.Texture) => { sent.push(t.name); } }, frame = () => { sent.length = 0; scene.updateMatrixWorld(); camera.updateMatrixWorld(); sendAhead(card, scene, camera); return [...sent]; };
  const face = (name: string, x: number, z: number, to: THREE.Object3D = who) => { const map = new THREE.Texture(); map.name = name; const m = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({ map })); m.position.set(x, 0, z); to.add(m); return m; };
  scene.add(who);
  const paint = (m: THREE.Mesh) => repainted((m.material as THREE.MeshBasicMaterial).map!, m), front = face('in front', 0, -5), behind = face('behind', 0, 5), hidden = face('hidden', 1, -5), nowhere = face('in no city', 0, -5, new THREE.Group());
  hidden.visible = false;
  assert.deepEqual(frame(), []);
  for (const m of [front, front, behind, hidden, nowhere]) paint(m);
  assert.deepEqual(frame(), ['in front']);
  assert.deepEqual(frame(), []);
  // Whoever is turned to, or comes out, has it before the frame as well.
  camera.rotation.y = Math.PI;
  assert.deepEqual(frame(), ['behind']);
  camera.rotation.y = 0; hidden.visible = true; who.visible = false;
  assert.deepEqual(frame(), []);
  who.visible = true;
  assert.deepEqual(frame(), ['hidden']);
  // One that has gone is let go of: when it comes back it is sent as every picture is.
  who.add(nowhere);
  assert.deepEqual(frame(), []);
  // In a room it waits for a frame of that room, whatever is drawn before.
  const room = new THREE.Scene(), inside = face('in a room', 0, -5, room);
  room.updateMatrixWorld(); paint(inside);
  assert.deepEqual(frame(), []);
  sent.length = 0; sendAhead(card, room, camera); assert.deepEqual(sent, ['in a room']);
  // In the opened building everybody is made of something else, which has no picture that it names.
  const map = (inside.material as THREE.MeshBasicMaterial).map!;
  (inside as THREE.Mesh).material = new THREE.ShaderMaterial({ uniforms: { uMap: { value: map } } });
  repainted(map, inside); sent.length = 0; sendAhead(card, room, camera); assert.deepEqual(sent, ['in a room']);
});
