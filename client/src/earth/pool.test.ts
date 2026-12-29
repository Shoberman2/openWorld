import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import type { ChunkJob } from './build/types.ts';
import { Pool, REST } from './pool.ts';

type Msg = { type: string; id?: number; job?: ChunkJob };
/** A thread that answers when it is told to. */
class Thread {
  static all: Thread[] = [];
  onmessage: ((_: { data: unknown }) => void) | null = null;
  onerror: ((_: { message: string }) => void) | null = null;
  has: Msg[] = [];
  ended = false;
  constructor() { Thread.all.push(this); }
  postMessage(m: Msg) { this.has.push(m); }
  terminate() { this.ended = true; }
  answer() { for (const m of this.has.splice(0)) this.onmessage?.({ data: m.type === 'elev' ? { type: 'elev', id: m.id, h: 7 } : { type: m.type, out: { id: m.job!.id, tx: m.job!.tx } } }); }
}
const running = () => Thread.all.filter((t) => !t.ended), answer = () => { for (const t of running()) t.answer(); };
const tile = (tx: number) => ({ z: 14, tx, ty: 1, lod: 0 as const, k: 1, e0: 0 });
const was = globalThis.Worker, said = console.error;
beforeEach(() => { Thread.all = []; globalThis.Worker = Thread as never; console.error = () => {}; mock.timers.enable({ apis: ['setTimeout'] }); });
afterEach(() => { globalThis.Worker = was; console.error = said; mock.timers.reset(); });

test('when nothing is asked for any more all threads but one go, and they come back with the next tiles', async () => {
  const pool = new Pool(4), first = [1, 2, 3, 4, 5].map((n) => pool.chunk(tile(n), () => n));
  assert.equal(running().length, 4);
  answer(); mock.timers.tick(REST * 2); // the fifth is still being built
  assert.equal(running().length, 4);
  answer(); assert.deepEqual((await Promise.all(first)).map((o) => o.tx), [1, 2, 3, 4, 5]);
  mock.timers.tick(REST - 1); assert.equal(running().length, 4, 'not yet');
  mock.timers.tick(1); assert.equal(running().length, 1);
  // One tile is work for the one that stayed.
  const next = pool.chunk(tile(6), () => 0); assert.equal(running().length, 1); answer(); assert.equal((await next).tx, 6);
  // More of them at once: as many as before, and no more.
  const many = [7, 8, 9, 10, 11, 12].map((n) => pool.chunk(tile(n), () => n)); assert.deepEqual([running().length, pool.queued, pool.busy], [4, 2, 4]);
  answer(); answer(); assert.deepEqual((await Promise.all(many)).map((o) => o.tx), [7, 8, 9, 10, 11, 12]);
  assert.equal(pool.busy, 0);
  pool.dispose();
});

test('whoever asks for the height of the ground meanwhile gets it', async () => {
  const pool = new Pool(3), one = pool.elev(1, 2); answer(); assert.equal(await one, 7);
  mock.timers.tick(REST); assert.equal(running().length, 1);
  const two = pool.elev(3, 4); mock.timers.tick(REST * 2); answer(); assert.equal(await two, 7);
  pool.dispose(); mock.timers.tick(REST * 2);
  assert.equal(running().length, 0);
});

test('a thread that cannot start again (its file is gone) leaves its tile to the one that stayed', async () => {
  const pool = new Pool(3), one = pool.chunk(tile(1), () => 0); answer(); await one; mock.timers.tick(REST);
  const [stayed] = running(), a = pool.chunk(tile(2), () => 0), b = pool.chunk(tile(3), () => 0);
  const [, again] = running(); assert.equal(running().length, 2);
  again.onerror?.({ message: '' });
  assert.deepEqual([running(), pool.busy, pool.queued], [[stayed], 1, 1]);
  // Nobody has to ask for it again, and no other thread is tried.
  const c = pool.chunk(tile(4), () => 1); assert.deepEqual([running(), pool.queued], [[stayed], 2]);
  for (let i = 0; i < 3; i++) stayed.answer();
  assert.deepEqual([(await a).tx, (await b).tx, (await c).tx, pool.busy, pool.queued], [2, 3, 4, 0, 0]);
  pool.dispose();
});

test('a thread that fails in the middle of its work is not taken away', async () => {
  const pool = new Pool(2), one = pool.chunk(tile(1), () => 0); answer(); await one; mock.timers.tick(REST);
  const both = [pool.chunk(tile(2), () => 0), pool.chunk(tile(3), () => 0)]; answer(); await Promise.all(both);
  for (const t of running()) t.onerror?.({ message: 'something else' });
  const more = [pool.chunk(tile(4), () => 0), pool.chunk(tile(5), () => 0)]; assert.equal(running().length, 2); answer(); await Promise.all(more);
  pool.dispose();
});

test('a tile that was begun ahead is not built again when it is asked for', async () => {
  const pool = new Pool(2), sent = () => Thread.all.reduce((n, t) => n + t.has.length, 0);
  pool.ahead(tile(1));
  assert.equal(sent(), 1, 'at once');
  const both = [pool.chunk(tile(1), () => 0), pool.chunk(tile(2), () => 0)];
  assert.equal(sent(), 2);
  answer(); assert.deepEqual((await Promise.all(both)).map((o) => o.tx), [1, 2]);
  const again = pool.chunk(tile(1), () => 0);
  assert.equal(sent(), 1, 'and the next time it is a new one');
  answer(); await again;
  pool.dispose();
});
