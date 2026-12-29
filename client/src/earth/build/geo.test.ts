import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Buf, Numbers } from './geo.ts';

/** Numbers that round differently in 4 bytes than in 8, that are cut off or wrap around in one, and none at all. */
const odd = [0.1, -0.1, 1 / 3, 255, 256, 300.7, -1, -0, 1e10, 16777217, Number.NaN, 0.5 / 127, 1.5 / 127, 0.9999];
const some = (n: number, seed = 1) => Array.from({ length: n }, (_, i) => (i % 5 ? Math.sin((i + 1) * 12.9898 * seed) * 43758.5453 % 300 : odd[i / 5 % odd.length]));

test('a list of numbers holds what a plain one does, however it is filled', () => {
  for (const Kind of [Float64Array, Float32Array, Uint32Array, Uint8Array] as const) {
    const list = new Numbers(Kind), plain: number[] = [], from = some(5000);
    // One to nine at a time, and once none.
    for (let i = 0, n = 0; i < from.length; i += n, n = (n + 1) % 10) { const now = from.slice(i, i + n); list.push(...now); plain.push(...now); assert.equal(list.length, plain.length); }
    assert.deepEqual([...list.read()], [...new Kind(plain)]);
    assert.ok(plain.every((_, i) => Object.is(list.get(i), new Kind(plain)[i])));
  }
});

test('nothing of what lies behind its last number is ever read', () => {
  const list = new Numbers(); list.push(1, 2, 3);
  assert.deepEqual([list.read().length, list.read()[3]], [3, undefined]);
  assert.equal(new Numbers().read().length, 0);
});

test('a list that was given away is empty, can be filled anew, and what it gave stays', () => {
  const list = new Numbers(); list.push(...some(300)); const gave = list.give(Float32Array), was = [...gave];
  assert.deepEqual([list.length, list.read().length], [0, 0]);
  list.push(7, 8); assert.deepEqual([...list.read()], [7, 8]);
  assert.deepEqual([...gave], was); assert.equal(gave.buffer.byteLength, 300 * 4, 'and it has nothing to spare: it is sent to another thread');
});

test('a browser that cannot hand a piece of memory on copies it', () => {
  const transfer = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'transfer'), all = () => { const l = new Numbers(); for (const n of some(1000)) l.push(n); return [...l.give(Float32Array)]; }, usual = all();
  if (transfer) delete (ArrayBuffer.prototype as { transfer?: unknown }).transfer;
  try { assert.deepEqual(all(), usual); } finally { if (transfer) Object.defineProperty(ArrayBuffer.prototype, 'transfer', transfer); }
});

test('shapes come out as from plain lists', () => {
  const b = new Buf(), p = some(900, 2), n = some(900, 3).map((v) => v / 300), c = some(900, 4), f = some(1200, 5);
  for (let i = 0; i < 300; i++) { assert.equal(b.v(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]), i); b.nrm.push(...n.slice(i * 3, i * 3 + 3)); b.col.push(...c.slice(i * 3, i * 3 + 3)); b.fac.push(...f.slice(i * 4, i * 4 + 4)); b.seed.push(f[i]); b.uv.push(p[i], n[i]); }
  for (let i = 0; i + 3 < 300; i += 4) b.quad(i, i + 1, i + 2, i + 3);
  assert.equal(b.idx.length, 75 * 6);
  const m = b.out()!, idx = Array.from({ length: 75 }, (_, k) => [0, 1, 2, 0, 2, 3].map((q) => k * 4 + q)).flat();
  assert.deepEqual({ ...m, nrm: [...m.nrm!] }, { pos: new Float32Array(p), idx: new Uint16Array(idx), nrm: n.map((v) => new Int8Array([Math.max(-127, Math.min(127, Math.round(v * 127)))])[0]), col: new Uint8Array(c), fac: new Float32Array(f), seed: new Float32Array(f.slice(0, 300)), uv: new Float32Array(p.slice(0, 300).flatMap((v, i) => [v, n[i]])) });
  assert.equal(new Buf().out(), null);
});

test('a shape with more corners than 16 bits can tell apart gets 32', () => {
  for (const [corners, kind] of [[65_534, Uint16Array], [65_535, Uint32Array], [70_000, Uint32Array]] as const) {
    const b = new Buf(); for (let i = 0; i < corners; i++) b.v(i, 0, i % 7);
    b.tri(0, 1, 2); b.tri(corners - 3, corners - 2, corners - 1);
    const { idx, pos, nrm } = b.out()!;
    assert.ok(idx instanceof kind, `${corners} corners`);
    assert.deepEqual([[...idx!], pos.length, nrm!.length], [[0, 1, 2, corners - 3, corners - 2, corners - 1], corners * 3, corners * 3]);
  }
});

test('a number that is missing does not pass for 0', () => {
  const l = new Numbers(), none = undefined as unknown as number, want: number[] = [];
  for (const n of [[none], [1, none, 3], [none, 2, 3, 4], [1, 2, 3, 4, none], [0, -0]]) { l.push(...n); want.push(...n.map((v) => v ?? NaN)); }
  assert.deepEqual([...l.read()], want);
});
