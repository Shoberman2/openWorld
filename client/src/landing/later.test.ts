import assert from 'node:assert/strict';
import test from 'node:test';
import { Later } from './later.ts';

const turn = (ms = 0) => new Promise<void>((r) => setTimeout(r, ms));
function page(limit = 60_000) {
  const log: string[] = [];
  let busy = false;
  const later = new Later<'a' | 'b'>({ busy: (on) => { busy = on; }, failed: (what) => log.push(`${what} failed`) }, limit);
  /** Asks for something whose code arrives when `come` is called. */
  const ask = (what: 'a' | 'b', name: string = what) => {
    let come!: (show?: () => void) => void, refuse!: (e: Error) => void;
    const code = new Promise<() => void>((yes, no) => { come = (show = () => log.push(`${name} opens`)) => yes(show); refuse = no; });
    return { done: later.open(what, () => code), come, refuse };
  };
  return { log, later, ask, get busy() { return busy; } };
}

test('pressed twice it opens once', async () => {
  const p = page(), one = p.ask('a', 'first'), two = p.ask('a', 'second');
  assert.ok(p.busy);
  two.come(); one.come();
  await Promise.all([one.done, two.done]);
  assert.deepEqual(p.log, ['first opens']);
  assert.ok(!p.busy);
});

test('code that never arrives is given up, and a late arrival opens nothing', async () => {
  const p = page(20), a = p.ask('a');
  await a.done;
  assert.deepEqual(p.log, ['a failed']);
  assert.ok(!p.busy);
  a.come();
  await turn();
  assert.deepEqual(p.log, ['a failed']);
  // It can be asked for again.
  const again = p.ask('a', 'again');
  again.come();
  await again.done;
  assert.deepEqual(p.log, ['a failed', 'again opens']);
});

test('a, then b, then a again: only the last request opens, in whatever order they arrive', async () => {
  for (const order of [[0, 1, 2], [2, 1, 0], [1, 0, 2], [0, 2, 1]]) {
    const p = page(), all = [p.ask('a', 'a1'), p.ask('b'), p.ask('a', 'a2')];
    for (const i of order) { all[i].come(); await turn(); assert.equal(p.busy, !p.log.length); }
    assert.deepEqual(p.log, ['a2 opens'], String(order));
  }
});

test('a dropped request that fails says nothing and does not end the wait of the next', async () => {
  const p = page(), a = p.ask('a'), b = p.ask('b');
  a.refuse(new Error('blocked'));
  await a.done;
  assert.deepEqual(p.log, []);
  assert.ok(p.busy);
  b.come();
  await b.done;
  assert.deepEqual(p.log, ['b opens']);
});

test('what throws while it opens, or before it is fetched, is a failure like any other', async () => {
  const p = page(), a = p.ask('a');
  a.come(() => { throw new Error('half way'); });
  await a.done;
  await p.later.open('b', () => { throw new Error('at once'); });
  assert.deepEqual(p.log, ['a failed', 'b failed']);
  assert.ok(!p.busy);
});

test('a started city cancels what is on its way', async () => {
  const p = page(), a = p.ask('a');
  p.later.cancel();
  assert.ok(!p.busy);
  a.come();
  await a.done;
  assert.deepEqual(p.log, []);
});
