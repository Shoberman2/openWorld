import { test } from 'node:test';
import assert from 'node:assert/strict';
import { asToday } from './dem.ts';
import { newLand } from './build/chunk.ts';
import land from './land.json';

test('the pits of Hudson Yards are filled where the city has built over them, and nowhere else', () => {
  const key = '13/2412/3078', flat = asToday(key, { size: 512, h: new Float32Array(512 * 512) }).h;
  const n = flat.reduce((s, v) => s + (v ? 1 : 0), 0), most = flat.reduce((a, b) => Math.max(a, b), 0);
  assert.ok(n > 500 && n < 8000, `${n} dots`); assert.ok(most > 10 && most < 25, `${most} m`);
  assert.deepEqual(asToday('13/1/1', { size: 512, h: new Float32Array(4) }).h, new Float32Array(4));
  for (const row of Object.values(land as Record<string, number[]>)) { let at = 0; for (let i = 0; i < row.length;) { at += row[i++]; const k = row[i++]; at += k; i += k; } assert.ok(at <= 512 * 512); }
});

test('an island where the map has the river is land; a pier, a bank and the bottom of a lake are not', () => {
  const N = 24, r = N + 1, raw = new Float32Array(r * r).fill(-0.4), bed = new Uint8Array(r * r).fill(1), tide = new Uint8Array(r * r).fill(1);
  const put = (x: number, z: number, w: number, d: number, h: number) => { for (let j = z; j < z + d; j++) for (let i = x; i < x + w; i++) raw[j * r + i] = h; };
  put(4, 4, 5, 5, 6);                                                                                        // an island of hills
  for (let j = 0; j < r; j++) for (let i = 21; i < r; i++) { raw[j * r + i] = 9; bed[j * r + i] = tide[j * r + i] = 0; }     // the shore
  put(18, 4, 3, 4, 5); put(12, 12, 9, 2, 2.6);                                                               // its bank, and a pier
  for (let j = 16; j < 23; j++) for (let i = 3; i < 12; i++) tide[j * r + i] = 0; put(3, 16, 9, 7, 30);       // a lake up on a hill
  const got = newLand(raw, bed, tide, N, 0);
  assert.equal(got.length, 25); assert.ok(got.every((q) => raw[q] === 6));
});
