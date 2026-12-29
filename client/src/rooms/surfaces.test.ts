// Floors and walls are painted once, and every room has the same ones.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { MeshStandardMaterial, Texture } from 'three';

const put: { data: Uint8ClampedArray; width: number }[] = [];
let painted = 0;
Object.assign(globalThis, {
  // (Painting a surface makes three lists of dots.)
  Uint8ClampedArray: class extends Uint8ClampedArray { constructor(n: number) { super(n); painted++; } },
  ImageData: class { constructor(public data: Uint8ClampedArray, public width: number) {} },
  document: { createElement: () => ({ width: 0, height: 0, getContext: () => ({ putImageData: (d: { data: Uint8ClampedArray; width: number }) => { put.push(d); } }) }) },
});
const { surface, surfaceMaterial, surfacesReady } = await import('./surfaces.ts');
const LAYERS = ['map', 'normalMap', 'roughnessMap'] as const, layers = (m: unknown) => LAYERS.map((k) => (m as Record<string, Texture>)[k]);

test('one room after another has the same pictures of a surface, each painted once, and again only for a card that lost them', async () => {
  const wall = surfaceMaterial('fabric', { tint: 0xeeeeee }) as MeshStandardMaterial, other = surfaceMaterial('fabric', { tint: 0x334455 });
  assert.deepEqual(layers(wall), layers(other)); assert.ok(layers(wall).every((t, i) => t === layers(other)[i]));
  assert.equal(put.length, 0, 'nothing is put on a canvas until the card asks');
  // A lite room (VR) asks for two of them; the third is still there when a room wants it.
  void wall.map!.image; void wall.roughnessMap!.image; await null;
  void wall.normalMap!.image; await null;
  assert.deepEqual(put.map((d) => [d.width, d.data.length]), [[256, 256 * 256 * 4], [256, 256 * 256 * 4], [256, 256 * 256 * 4]]);
  assert.equal(new Set(put.map((d) => d.data)).size, 3);
  assert.equal(painted, 3, 'once for all three, also for the one that waited');
  wall.dispose(); other.dispose();
  assert.equal(surface('fabric').map, wall.map);
  // The card lost what it had, and asks for all of them in one go: they come out as they were.
  const before = put.splice(0);
  for (const t of layers(wall)) void t.image;
  assert.deepEqual([put.length, painted], [3, 6]);
  for (const [a, b] of [[0, 0], [1, 2], [2, 1]]) assert.ok(before[a].data.every((x, i) => x === put[b].data[i]));
});

test('a pattern is as large in every room as it is painted', () => {
  assert.ok(Math.abs(surface('fabric').map.repeat.x - 1 / 0.3) < 1e-9);
});

test('the painting is done by two others, who are waited for; one who says nothing is not waited for for ever', async (t) => {
  const told: string[][] = [], give: (() => void)[] = [], made = { n: 1, meters: 1, map: [], normalMap: [], roughnessMap: [] };
  (globalThis as { Worker?: unknown }).Worker = class { onmessage?: (e: unknown) => void; postMessage(list: string[]) { told.push(list); give.push(() => { for (const what of list) this.onmessage!({ data: { what, made } }); }); } };
  try {
    const before = painted; let there = false;
    const it = surfacesReady('oak', 'stone', 'epoxy').then(() => { there = true; });
    await new Promise((ok) => { setTimeout(ok); });
    assert.deepEqual([told, there], [[['oak', 'epoxy'], ['stone']], false]);
    for (const f of give.splice(0)) f();
    await it;
    for (const name of ['oak', 'stone', 'epoxy'] as const) surface(name);
    assert.equal(painted, before, 'nothing is painted here');
    t.mock.timers.enable({ apis: ['setTimeout'] });
    let through = false; const silent = surfacesReady('acoustic').then(() => { through = true; });
    t.mock.timers.tick(4000); await new Promise((ok) => { setImmediate(ok); }); assert.equal(through, false);
    t.mock.timers.tick(1500); await silent;
    surface('acoustic'); assert.equal(painted - before, 3, 'then it is painted here');
  } finally { delete (globalThis as { Worker?: unknown }).Worker; }
});

test('what could not be painted once is begun again at the next door', async () => {
  const whole = globalThis.Uint8ClampedArray;
  Object.assign(globalThis, { Uint8ClampedArray: class { constructor() { throw new RangeError('no memory'); } } });
  try { await surfacesReady('plaster'); } finally { Object.assign(globalThis, { Uint8ClampedArray: whole }); }
  const before = painted; await surfacesReady('plaster');
  assert.equal(painted - before, 3, 'not only when the room asks for it');
  surface('plaster'); assert.equal(painted - before, 3);
});

test('what is made ready is painted once, however many wait for it, and is there at once', async () => {
  surface('fabric'); const before = painted;
  await Promise.all([surfacesReady('felt', 'tile'), surfacesReady('tile', 'fabric')]);
  assert.equal(painted - before, 6);
  surface('felt'); surface('tile'); await surfacesReady('felt');
  assert.equal(painted - before, 6);
});
