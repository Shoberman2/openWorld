import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Layers } from '../mvt.ts';
import { colorsOf, hang, short, shopsOf, type Shop, type ShopHouse } from './shops.ts';

const wall = (ax: number, az: number, tx: number, tz: number, len: number, avenue = false) => ({ ax, az, tx, tz, nx: -tz, nz: tx, len, gmin: 0, street: 4, h: 15, avenue });
/** A house 20 by 10 m with its front to the south (z grows to the south). */
const house: ShopHouse = { key: 7, ring: [0, 0, 20, 0, 20, 10, 0, 10], walls: [wall(20, 10, -1, 0, 20)] };
const shop = (x: number, z: number, name = 'Corner Bakery', rank = 1): Shop => ({ x, z, name, kind: 'bakery', rank });

test('a name hangs over its own door', () => {
  const [s] = hang([shop(5, 6)], [house], () => 4);
  assert.equal(s.key, 7);
  assert.ok(Math.abs(s.u - 15) < 1e-6, 'the wall runs the other way: 20 - 5');
});

test('names on one wall do not cover each other, and stay on it', () => {
  for (const n of [2, 3, 5, 9]) {
    const signs = hang(Array.from({ length: n }, (_, i) => shop(9 + i * 0.4, 8, `Shop ${i}`, i)), [house], () => 5).sort((a, b) => a.u - b.u);
    assert.ok(signs.length >= Math.min(n, 5), `${signs.length} of ${n}`);
    signs.forEach((s, i) => {
      assert.ok(s.u - s.w / 2 > 0.1 && s.u + s.w / 2 < 19.9);
      if (i) assert.ok(s.u - s.w / 2 - (signs[i - 1].u + signs[i - 1].w / 2) > 0.29);
    });
  }
});

test('where there is no house, no name hangs', () => {
  assert.equal(hang([shop(60, 60)], [house], () => 4).length, 0);
  assert.equal(hang([shop(10, 12)], [house], () => 4).length, 1, 'right in front of the wall it does');
});

test('only what has a name and a door at the sidewalk', () => {
  const poi = (props: Record<string, string | number>, x = 10, y = 10) => ({ x, y, props });
  const layers = { points: { poi: [poi({ class: 'cafe', name: 'Cafe One' }), poi({ class: 'cafe', name: 'Cafe One' }), poi({ class: 'cafe', name: 'Upstairs', level: 2 }), poi({ class: 'cafe' }), poi({ class: 'bus', name: 'A Stop' }), poi({ class: 'shop', name: '金豐 Bakery' }, 80)] } } as unknown as Layers;
  assert.deepEqual(shopsOf(layers, 1, 100).map((s) => s.name), ['Cafe One', '金豐 Bakery']);
});

test('long names are cut where they may be', () => {
  assert.equal(short("Biscuits & Bath - Hell's Kitchen"), 'Biscuits & Bath');
  assert.equal(short('Joe  Coffee'), 'Joe Coffee');
  assert.ok(short('The Very Long Name Of A Shop That Never Seems To End').length <= 34);
});

test('letters can be told from their sign', () => {
  const light = ([r, g, b]: number[]) => { const f = (v: number) => ((v / 255) ** 2.2); return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  for (const name of ['Starbucks', 'Dunkin\'', 'McDonald\'s', 'Chase', 'Subway', 'IKEA', 'sweetgreen', ...Array.from({ length: 60 }, (_, i) => `${String.fromCharCode(65 + i % 26)}shop${i}`)]) for (const kind of ['grocery', 'restaurant']) {
    const [plate, ink] = colorsOf({ ...shop(0, 0, name), kind }).map(light), c = (Math.max(plate, ink) + 0.05) / (Math.min(plate, ink) + 0.05);
    assert.ok(c > 2.9, `${name} ${kind}: ${c.toFixed(1)}`);
  }
});
