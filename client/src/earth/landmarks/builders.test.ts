// Every landmark is built once: it stands on the ground, is as high as the catalog says, and stays cheap to draw.
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import * as THREE from 'three';
import { LANDMARKS } from './catalog.ts';
import type { Built } from './kit.ts';

// The engine looks at the page when it loads, and the walls are painted on a canvas; this is all of a page they need here.
const paint: unknown = new Proxy({}, { get: (_, k) => (k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => paint), set: () => true });
const page = { dataset: {}, style: {}, getContext: (kind: string) => (kind === '2d' ? paint : null), addEventListener() {}, removeEventListener() {}, append() {}, appendChild() {} };
Object.assign(globalThis, {
  location: { search: '', href: 'http://localhost/' }, window: globalThis, addEventListener() {}, localStorage: { getItem: () => null, setItem() {} },
  document: { documentElement: page, body: page, createElement: () => page, createElementNS: () => page, addEventListener() {}, querySelector: () => null, getElementById: () => null },
});
const made = new Map<string, { b: Built; ms: number }>();
before(async () => {
  const { BUILDERS } = await import('./models.ts');
  for (const l of LANDMARKS) { if (['plaza', 'pulitzer', 'sherman'].includes(l.id)) continue; const t = performance.now(), b = BUILDERS[l.model]({ rings: [], minY: 0 }); made.set(l.id, { b, ms: performance.now() - t }); }
});

const size = (b: Built) => { let triangles = 0, meshes = 0; b.group.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; meshes++; triangles += (m.geometry.index?.count ?? m.geometry.getAttribute('position').count) / 3; }); return { triangles, meshes, box: new THREE.Box3().setFromObject(b.group) }; };

test('each one reaches its height and the ground, and has something to bump into', () => {
  for (const l of LANDMARKS) {
    const m = made.get(l.id); if (!m) continue;
    const { box } = size(m.b);
    assert.ok(Number.isFinite(box.max.y) && Number.isFinite(box.min.x), l.id);
    assert.ok(Math.abs(box.max.y - l.height) < Math.max(3.5, l.height * 0.03), `${l.id} is ${box.max.y.toFixed(1)} m high, not ${l.height}`);
    assert.ok(box.min.y < 1, `${l.id} hangs ${box.min.y.toFixed(1)} m over the ground`);
    if (!l.road && l.height > 12) assert.ok(m.b.solids.length, l.id);
  }
});

test('each one is cheap: few meshes, and no more triangles than a block of houses', () => {
  for (const [id, m] of made) { const s = size(m.b); if (process.env.SAY) console.log(id.padEnd(14), Math.round(s.triangles), 'triangles', s.meshes, 'meshes', Math.round(m.ms), 'ms', `x ${s.box.min.x.toFixed(0)}..${s.box.max.x.toFixed(0)} y ${s.box.min.y.toFixed(1)}..${s.box.max.y.toFixed(1)} z ${s.box.min.z.toFixed(0)}..${s.box.max.z.toFixed(0)}`); assert.ok(s.triangles < 26000, `${id}: ${s.triangles}`); assert.ok(s.meshes < 40, `${id}: ${s.meshes} meshes`); }
});

test('no tree grows inside a monument', async (t) => {
  // (The trees come with the city's tiles, which are not part of the repository. One inside a building of the survey is never drawn.)
  const { existsSync, readFileSync } = await import('node:fs'), { gunzipSync } = await import('node:zlib'), { readWays } = await import('../build/nycWays.ts'), { readNyc } = await import('../build/nycTile.ts'), { inRing } = await import('../build/geo.ts'), { WORLD, tileXY } = await import('../frame.ts'), { ISLANDS, MONUMENTS } = await import('./monument-catalog.ts');
  const read = (at: string) => { const f = new URL(`../../../public/nyc/${at}`, import.meta.url); if (!existsSync(f)) return null; const g = gunzipSync(readFileSync(f)); return g.buffer.slice(g.byteOffset, g.byteOffset + g.byteLength) as ArrayBuffer; };
  let seen = 0; const bad: string[] = [];
  // (Of an island that a model brings along the city's own trees are left out: monument-islands.test.ts.)
  for (const m of MONUMENTS.filter((m) => !ISLANDS.some((o) => o.id === m.id))) {
    const q = tileXY(m.lat, m.lon, 14), tx = Math.floor(q.x), ty = Math.floor(q.y), side = (WORLD / 2 ** 14) / Math.cosh(Math.PI * (1 - (2 * (ty + 0.5)) / 2 ** 14)), way = read(`${tx}/${ty}.way`), nyc = read(`${tx}/${ty}.nyc`); if (!way || !nyc) continue; seen++;
    const w = readWays(way, side), houses = readNyc(nyc, side).buildings, a = (m.bearing * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a), low = made.get(m.id)!.b.solids.filter((o) => o.y0 < 2 && o.y1 > 1);
    for (const g of [...w.trees, ...w.crowns]) {
      const dx = g.x - (q.x - tx) * side, dz = g.z - (q.y - ty) * side, x = dx * cos + dz * sin, z = -dx * sin + dz * cos; if (Math.hypot(x, z) > 130 || !low.some((o) => inRing(o.ring, x, z))) continue;
      if (!houses.some((h) => h.outlines.some((r) => inRing(r, g.x, g.z)))) bad.push(`${m.id}: at ${x.toFixed(1)}, ${z.toFixed(1)}`);
    }
  }
  if (!seen) return t.skip('no tiles here'); assert.deepEqual(bad, []);
});
