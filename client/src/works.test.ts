// What the painter makes is the same every time, to the last dot, and whoever needs a picture gets it, painter or not.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { paint } from './rooms/paint.ts';
import { buffers, make } from './works.ts';

const print = (...all: (Uint8Array | Uint8ClampedArray)[]) => { const h = createHash('sha256'); for (const a of all) h.update(a); return h.digest('hex').slice(0, 12); };

test('the noise of the clouds and the crowns of the trees are what they always were', () => {
  assert.equal(print(make('clouds')), '69d2d010512c');
  assert.equal(print(make('crowns')), 'e4ae3d303667');
});

test('a surface is painted the same whichever was painted before it', () => {
  const all = (name: 'plaster' | 'carpet') => { const p = paint(name); assert.equal(p.map.length, p.n * p.n * 4); return print(p.map, p.normalMap, p.roughnessMap); };
  const plaster = all('plaster');
  assert.equal(plaster, '704dec250bfc');
  assert.equal(all('carpet'), 'cd2d1d2d6294');
  assert.equal(all('plaster'), plaster);
});

test('all the arrays of a picture are handed over, none is forgotten', () => {
  for (const what of ['clouds', 'crowns', 'walnut'] as const) {
    const made = make(what), copy = structuredClone(made), all = buffers(made);
    assert.ok(all.size > 0, what);
    structuredClone(made, { transfer: [...all] });
    // Gone from here, every one of them.
    const left: string[] = [], walk = (x: unknown, at: string) => { if (ArrayBuffer.isView(x)) { if (x.byteLength) left.push(at); } else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) walk(v, `${at}.${k}`); };
    walk(made, what);
    assert.deepEqual(left, []);
    walk(copy, what);
    assert.ok(left.length > 0, 'and there was something in them');
  }
});

test('without a thread of its own a picture is painted when it is asked for', async () => {
  const { paintAhead, painted } = await import('./painter.ts');
  assert.equal(typeof globalThis.Worker, 'undefined');
  paintAhead('crowns');
  assert.equal(print(await painted('crowns')), print(make('crowns')));
  assert.equal(print(await painted('crowns')), print(make('crowns')), 'also a second time');
});

test('the painter hands each picture over once, and one that fails is painted here', async () => {
  const made: { onmessage?: (e: unknown) => void; onerror?: () => void; list?: string[] }[] = [];
  (globalThis as { Worker?: unknown }).Worker = class { constructor() { made.push(this as never); } postMessage(list: string[]) { (this as { list?: string[] }).list = list; } };
  try {
    const { paintAhead, painted } = await import('./painter.ts');
    paintAhead('walnut', 'clouds');
    assert.deepEqual(made[0].list, ['walnut', 'clouds'], 'it is told what to paint');
    paintAhead('clouds', 'oak'); paintAhead('oak');
    assert.deepEqual(made.slice(1).map((painter) => painter.list), [['oak']], 'what is on its way is not begun again');
    const walnut = painted('walnut'), wood = { n: 1 };
    made[0].onmessage!({ data: { what: 'walnut', made: wood } });
    assert.equal(await walnut, wood);
    const clouds = painted('clouds');
    made[0].onerror!();
    assert.equal(print(await clouds), print(make('clouds')));
  } finally { delete (globalThis as { Worker?: unknown }).Worker; }
});
