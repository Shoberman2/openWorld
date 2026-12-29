import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { burntOut, flame, inTheDark, shine } from './glow.ts';

// (The badge on his chest is painted on a canvas.)
const pen: Record<PropertyKey, unknown> = new Proxy({} as Record<PropertyKey, unknown>, { get: (t, k) => (k in t ? t[k] : () => ({})), set: (t, k, v) => { t[k] = v; return true; } });
Object.assign(globalThis, { document: { createElement: () => ({ width: 0, height: 0, getContext: () => pen }) } });
const { makeRobot } = await import('./robot.ts');

const eye = new THREE.PerspectiveCamera();
const shining = (scene: THREE.Scene) => { const out: THREE.PointLight[] = []; scene.traverseVisible((o) => { if ((o as THREE.PointLight).isPointLight) out.push(o as THREE.PointLight); }); return out; };

test('every picture has one light, whoever burns or is hidden, and it is where the brightest one burns', () => {
  const city = new THREE.Scene(), room = new THREE.Scene(), who = new THREE.Group(), ship = new THREE.Group(), feet = flame(0x7cc4ff, 5), engines = flame(0xff9a4a, 60);
  who.position.set(10, 2, -4); who.add(feet); feet.position.set(0, 0.05, 0); ship.position.set(50, 9, 0); ship.add(engines); city.add(who, ship);
  const look = (scene = city) => { shine(scene, eye); scene.updateMatrixWorld(); const all = shining(scene); assert.equal(all.length, 1); return all[0]; };
  assert.equal(look().intensity, 0);
  feet.intensity = 6; feet.distance = 12;
  let light = look();
  assert.deepEqual([light.intensity, light.distance, light.color.getHex(), ...light.getWorldPosition(new THREE.Vector3()).toArray().map((n) => +n.toFixed(3))], [6, 12, 0x7cc4ff, 10, 2.05, -4]);
  engines.intensity = 900;
  light = look(); assert.deepEqual([light.intensity, light.distance, light.position.x], [900, 60, 50]);
  // From where you are it is the shuttle's as long as that is near. One that takes off at the other end of town leaves yours alone.
  ship.position.x = 900;
  assert.deepEqual([look().intensity, look().distance], [6, 12]);
  eye.position.set(880, 9, 0); eye.updateMatrixWorld();
  assert.equal(look().intensity, 900);
  eye.position.set(0, 0, 0); eye.updateMatrixWorld(); ship.position.x = 50;
  // Through his eyes neither he nor his light is seen; the light is still counted.
  ship.visible = false; who.visible = false;
  assert.equal(look().intensity, 0);
  who.visible = true; assert.equal(look().intensity, 6);
  // In a room it is that room's. What is drawn of the city meanwhile has it, dark.
  room.add(who);
  assert.equal(look(room).intensity, 6); assert.equal(shining(city).length, 0);
  inTheDark(city, () => { assert.deepEqual(shining(city).map((l) => l.intensity), [0]); assert.equal(shining(room).length, 0); });
  assert.deepEqual(shining(room).map((l) => l.intensity), [6]); assert.equal(shining(city).length, 0);
  assert.throws(() => inTheDark(city, () => { throw new Error('no'); }), /no/); assert.equal(shining(room).length, 1);
  // A room that is torn down puts out every light in it. He was only there on a visit: out in the city his rockets burn again.
  room.traverse((o) => { if ((o as THREE.Light).isLight) (o as THREE.Light).dispose(); });
  city.add(who);
  assert.equal(look().intensity, 6);
  // One that is gone does not burn any more.
  burntOut(feet); assert.equal(look().intensity, 0);
});

test('your robot has no light of his own that would be counted', () => {
  const scene = new THREE.Scene(), robot = makeRobot(true);
  scene.add(robot.root);
  assert.equal(shining(scene).length, 0);
  robot.flash = 1; robot.update(0.016); shine(scene, eye);
  const [light] = shining(scene);
  assert.ok(light.intensity > 30 && light.distance > 15);
  robot.root.visible = false; shine(scene, eye);
  assert.deepEqual(shining(scene).map((l) => l.intensity), [0]);
  // And none is left behind when he is gone.
  robot.root.visible = true; shine(scene, eye);
  assert.ok(shining(scene)[0].intensity > 30);
  robot.dispose(); shine(scene, eye);
  assert.deepEqual(shining(scene).map((l) => l.intensity), [0]);
});
