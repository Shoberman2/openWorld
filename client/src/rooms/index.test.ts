// Before a room is built it says what has to be painted for it, so that this is done on another thread. The real rooms, without a browser.
import assert from 'node:assert/strict';
import * as nodeModule from 'node:module';
import test from 'node:test';
import type { BuildingInfo } from './index.ts';

const hooks = (nodeModule as unknown as { registerHooks?: (h: object) => void }).registerHooks;
const g: Record<PropertyKey, unknown> = new Proxy({}, { set: () => true, get: (_t, k) => (k === 'canvas' ? { width: 64, height: 64 } : k === 'measureText' ? () => ({ width: 10 })
  : k === 'getImageData' || k === 'createImageData' ? (...a: number[]) => ({ data: new Uint8ClampedArray(4 * a.at(-1)! * a.at(-2)!) }) : () => ({ addColorStop() {} })) });

test('a room is painted with what it said beforehand, and with nothing else', { skip: hooks ? false : 'this Node cannot stand in for the page' }, async () => {
  const asked: string[] = [];
  Object.assign(globalThis, { window: globalThis, __asked: asked, document: { createElement: () => ({ width: 0, height: 0, getContext: () => g }), documentElement: { dataset: {}, style: {}, classList: { toggle() {}, add() {}, remove() {} } }, body: { classList: { toggle() {} } }, querySelector: () => null, addEventListener() {} }, Image: class {}, getComputedStyle: () => ({ getPropertyValue: () => '' }), devicePixelRatio: 1,
    matchMedia: () => ({ matches: false, addEventListener() {} }), location: { search: '', href: 'http://localhost/', pathname: '/', host: 'localhost' }, addEventListener() {} });
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => null, setItem() {}, removeItem() {} } });
  hooks!({ resolve: (name: string, at: object, next: (name: string, at: object) => unknown) => {
    const stub = /\.css$/.test(name) ? '' : /\/cityView\.ts$/.test(name) ? 'export class FloorViews { show() { return false; } dispose() {} }'
      : /\/surfaces\.ts$/.test(name) ? `import { MeshStandardMaterial } from ${JSON.stringify(import.meta.resolve('three'))}; export const surfaceMaterial = (name) => { globalThis.__asked.push(name); return new MeshStandardMaterial(); }, plasterDetail = () => { globalThis.__asked.push('plaster'); }, planarUV = (g) => g;` : null;
    return stub === null ? next(name, at) : { url: `data:text/javascript,${encodeURIComponent(stub)}`, format: 'module', shortCircuit: true };
  } });
  const { buildGenericInterior, surfacesOf } = await import('./index.ts');
  const box = (w: number, d: number) => [-w / 2, -d / 2, -w / 2, d / 2, w / 2, d / 2, w / 2, -d / 2];
  const store = (cls: string, name: string, kind: BuildingInfo['kind'], height = 12) => ({ kind, height, ring: box(26, 22), poi: { name, cls, sub: '' } as BuildingInfo['poi'] });
  const plain = (kind: BuildingInfo['kind'], height: number, w = 26, d = 22) => ({ kind, height, ring: box(w, d) });
  const seen = new Set<string>();
  for (const it of [plain('house', 6, 12, 10), plain('apartments', 30), plain('office', 40), plain('tower', 90, 40, 36), plain('shop', 9), plain('mall', 16, 90, 70), plain('church', 20, 20, 34), plain('warehouse', 9, 60, 40),
    store('cafe', 'Corner Coffee', 'shop'), store('restaurant', 'The Table', 'shop'), store('bank', 'First Bank', 'warehouse'), store('lodging', 'Grand Hotel', 'office', 40), store('bar', 'The Tap', 'apartments', 30), { ...plain('office', 40), name: 'City Pharmacy' }]) {
    asked.length = 0;
    const said = surfacesOf(it), room = buildGenericInterior({ ...it, key: 1, seed: 7, doorWall: 1 });
    assert.deepEqual(asked.filter((name) => !said.includes(name as never)), [], `${it.kind}: ${asked}`);
    if (room.floors > 1) assert.deepEqual([...said].sort(), [...new Set(asked)].sort(), `${it.kind} paints nothing for nobody`);
    room.dispose(); for (const name of said) seen.add(name);
  }
  assert.ok(seen.size > 8, [...seen].join());
  assert.deepEqual([plain('office', 40), plain('house', 6), store('restaurant', 'The Table', 'shop')].map(surfacesOf), [['marble', 'acoustic', 'plaster', 'carpet'], ['oak', 'plaster'], ['herringbone', 'plaster']]);
});
