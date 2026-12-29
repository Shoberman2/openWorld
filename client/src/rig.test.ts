// A figure in one piece is the figure in parts: every corner in the same place, with the same normal and color, in any pose; and its shadow is that of all its parts.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';

/** A canvas that keeps nothing. */
const g = new Proxy({} as Record<PropertyKey, unknown>, { set: (t, k, v) => { t[k] = v; return true; }, get: (t, k) => (k in t ? t[k] : k === 'getImageData' ? () => ({ data: new Uint8ClampedArray(4) }) : () => ({ addColorStop() {} })) });
Math.random = () => 0.5; // (Glances and blinks come by chance: here both look the same way.)
Object.assign(globalThis, { document: { createElement: () => ({ width: 0, height: 0, getContext: () => g }) }, Image: class {} });
const { botAccent, makeBot } = await import('./city/bot.ts'), { makeRobot } = await import('./robot.ts'), { podCarModel } = await import('./city/podcar.ts');

type Drawn = THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
interface Corner { at: THREE.Vector3; normal: THREE.Vector3; color: THREE.Color }
const drawn = (root: THREE.Object3D) => { const all: Drawn[] = []; root.updateMatrixWorld(true); root.traverseVisible((o) => { if ((o as Drawn).isMesh) all.push(o as Drawn); }); return all; };
const ghostly = (m: Drawn) => m.material.depthFunc === THREE.GreaterDepth, solid = (m: Drawn) => !m.material.transparent && !ghostly(m);
/** What a mesh draws from here to there, in the world. */
function corners(m: Drawn, start = m.geometry.drawRange.start, count = Math.min(m.geometry.drawRange.count, m.geometry.index?.count ?? m.geometry.attributes.position.count)): Corner[] {
  const { position, normal, color, skinIndex } = m.geometry.attributes, joints = (m as unknown as THREE.SkinnedMesh).skeleton?.bones;
  return Array.from({ length: count }, (_, k) => {
    const i = m.geometry.index ? m.geometry.index.getX(start + k) : start + k, on = joints ? joints[skinIndex.getX(i)].matrixWorld : m.matrixWorld;
    const paint = m.material.color?.clone() ?? new THREE.Color();
    if (color && m.material.vertexColors) paint.multiply(new THREE.Color().fromBufferAttribute(color as THREE.BufferAttribute, i));
    return { at: m.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(m.matrixWorld), normal: new THREE.Vector3().fromBufferAttribute(normal as THREE.BufferAttribute, i).transformDirection(on), color: paint };
  });
}
/** Every corner of the one is one of the other's, and there are as many. */
function same(a: Corner[], b: Corner[], what: string, painted = true) {
  assert.equal(a.length, b.length, `${what}: as many corners`);
  const cell = (v: THREE.Vector3) => v.toArray().map((n) => Math.round(n * 200)), near = new Map<string, Corner[]>();
  for (const c of b) { const k = cell(c.at).join(); near.set(k, [...near.get(k) ?? [], c]); }
  for (const c of a) {
    const [x, y, z] = cell(c.at), found = [-1, 0, 1].some((i) => [-1, 0, 1].some((j) => [-1, 0, 1].some((k) => near.get([x + i, y + j, z + k].join())?.some((d) =>
      d.at.distanceTo(c.at) < 1e-5 && d.normal.dot(c.normal) > 0.9999 && (!painted || Math.abs(d.color.r - c.color.r) + Math.abs(d.color.g - c.color.g) + Math.abs(d.color.b - c.color.b) < 1e-6)))));
    assert.ok(found, `${what}: a corner at ${c.at.toArray().map((n) => n.toFixed(3))} is in no part`);
  }
}
const seen = (root: THREE.Object3D) => drawn(root).filter(solid).flatMap((m) => corners(m));
/** What the shadow is made of: as the renderer asks for it, with the hooks around it. */
const shadow = (root: THREE.Object3D) => drawn(root).filter((m) => !ghostly(m) && m.castShadow).flatMap((m) => {
  (m.onBeforeShadow as () => void)();
  const { start, count } = m.geometry.drawRange, all = corners(m, start, Math.min(count, (m.geometry.index?.count ?? m.geometry.attributes.position.count) - start));
  (m.onAfterShadow as () => void)();
  return all;
});

const people = ['claude', 'codex', 'gemini', 'grok', 'llama', 'somebody'].map((name) => botAccent(name));
test('an agent in one piece is the agent in parts, walking, waving and sitting, whoever made it', () => {
  for (const accent of people) {
    const [one, parts] = [false, true].map((apart) => makeBot({ accent, seed: 5, name: 'A', apart }));
    for (const [say, set] of Object.entries<(b: typeof one) => void>({ walking: (b) => { b.speed = 1.4; }, waving: (b) => { b.speed = 0; b.wave(3); b.carry = true; }, sitting: (b) => { b.seated = b.typing = true; b.carry = false; } })) {
      for (const b of [one, parts]) { set(b); b.root.position.set(812.4, 6, -1930.7); b.root.rotation.y = 0.7; b.root.scale.setScalar(4.5); for (let i = 0; i < 40; i++) b.update(1 / 60); }
      same(seen(one.root), seen(parts.root), say);
      same(shadow(one.root), shadow(parts.root), `${say}, its shadow`, false);
    }
    assert.ok(drawn(one.root).length <= 6, `${drawn(one.root).length} things to draw`);
    for (const b of [one, parts]) { b.through = 0.5; b.update(0.01); }
    const outline = (b: typeof one) => drawn(b.root).filter(ghostly);
    assert.equal(outline(one).length, 1);
    const [g] = outline(one);
    (g.onBeforeRender as () => void)();
    const whole = corners(g, g.geometry.drawRange.start, g.geometry.drawRange.count);
    (g.onAfterRender as () => void)();
    same(whole, outline(parts).flatMap((m) => corners(m)), 'the shape that shows through a house', false);
    same(seen(one.root), seen(parts.root), 'and after it what is seen is as before');
    one.dispose(); parts.dispose();
  }
});

test('alike ones share their shape, and each keeps its own pose', () => {
  const [a, b] = [1, 2].map((seed) => makeBot({ accent: people[0], seed, name: String(seed) })), body = (x: typeof a) => drawn(x.root).find((m) => m.castShadow)! as unknown as THREE.SkinnedMesh;
  assert.equal(body(a).geometry, body(b).geometry);
  assert.notEqual(body(a).skeleton, body(b).skeleton);
  a.dispose();
  assert.ok(body(b).geometry.attributes.position.count > 0);
  b.dispose();
});

test('your robot in one piece is the robot in parts, in every way it moves, and its eyes still blink', () => {
  const [one, parts] = [makeRobot(true), makeRobot()];
  for (const state of ['idle', 'run', 'wave', 'fly', 'sprawl'] as const) {
    for (const r of [one, parts]) { r.speed = state === 'run' ? 5 : 0; r.play(state); for (let i = 0; i < 25; i++) r.update(1 / 60); r.root.position.set(-300, 2, 77); }
    same(seen(one.root), seen(parts.root), state);
    same(shadow(one.root), shadow(parts.root), `${state}, its shadow`, false);
  }
  const eyes = (r: typeof one) => drawn(r.root).filter((m) => m.material.color?.getHex() === drawn(parts.root).find((x) => !x.castShadow)!.material.color.getHex()).map((m) => m.scale.y);
  assert.deepEqual(eyes(one), eyes(parts));
  assert.ok(drawn(one.root).length < 30, `${drawn(one.root).length} things to draw (over 100 in parts)`);
  assert.equal(drawn(one.root).filter((m) => m.castShadow).length, 1);
  one.dispose(); parts.dispose();
});

test('far out in the world the joints stay exact: the skin is measured from the figure', () => {
  const bot = makeBot({ accent: people[1], seed: 1, name: 'Far' });
  bot.root.position.set(61234.5, 12, -48210.25);
  const body = drawn(bot.root).find((m) => m.castShadow)! as unknown as THREE.SkinnedMesh;
  body.skeleton.update();
  assert.ok(Math.max(...Array.from(body.skeleton.boneMatrices!, Math.abs)) < 2, 'no large numbers for the graphics card');
  bot.dispose();
});

test('a car: its wheels turn on their joints, and the body casts the shadow of everything on it', () => {
  const car = podCarModel(0xd97757), all = drawn(car.group), wheels = all.find((m) => m.name === 'car' && !m.castShadow)!;
  assert.equal(all.filter((m) => m.castShadow).length, 1);
  const before = corners(wheels), box = (c: Corner[]) => new THREE.Box3().setFromPoints(c.map((x) => x.at));
  for (const w of car.wheels) w.obj.rotateX(0.4);
  car.group.updateMatrixWorld(true);
  const after = corners(wheels);
  assert.ok(before.filter((c, i) => c.at.distanceTo(after[i].at) > 0.02).length > before.length / 2, 'they roll');
  assert.ok(box(before).min.distanceTo(box(after).min) < 0.02, 'where they are');
  // From the road to the lamps.
  const cast = box(shadow(car.group)), whole = new THREE.Box3().setFromObject(car.group);
  assert.ok(cast.min.distanceTo(whole.min) < 0.05 && cast.max.distanceTo(whole.max) < 0.05);
  car.dispose();
});
