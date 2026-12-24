import assert from 'node:assert/strict';
import test from 'node:test';
import { Arrival } from './arrival.ts';

/** Goes through `tries` (true: there, false: not, an error: thrown) and `answers`, and notes what was told. */
function trip(tries: (boolean | Error)[], answers: ('again' | 'on')[] = []) {
  const told: string[] = [];
  const a = new Arrival((outcome, leaving) => told.push(leaving ? `${outcome}, leaving` : outcome));
  const went = a.go(async () => { const t = tries.shift()!; if (t instanceof Error) throw t; return t; }, async () => answers.shift()!);
  return { a, told, went, tries, answers };
}

test('getting there is told once it is on the screen, not before', async () => {
  const t = trip([true]);
  assert.equal(await t.went, true);
  assert.deepEqual(t.told, []);
  t.a.end('opened');
  t.a.end('opened');
  t.a.left();
  assert.deepEqual(t.told, ['opened']);
});

test('choosing the city instead is not an arrival, whatever is drawn afterwards', async () => {
  const t = trip([false], ['on']);
  assert.equal(await t.went, false);
  t.a.end('opened');
  assert.deepEqual(t.told, ['failed']);
});

test('declined after trying again, with an error in between: told once', async () => {
  const t = trip([false, new Error('no map'), false], ['again', 'again', 'on']);
  assert.equal(await t.went, false);
  assert.deepEqual([t.tries.length, t.answers.length], [0, 0]);
  assert.deepEqual(t.told, ['failed']);
});

test('there at the second try is an arrival', async () => {
  const t = trip([false, true], ['again']);
  assert.equal(await t.went, true);
  t.a.end('opened');
  assert.deepEqual(t.told, ['opened']);
});

test('a place that opens and is then not drawn has failed', async () => {
  const t = trip([true]);
  await t.went;
  t.a.end('failed');
  assert.deepEqual(t.told, ['failed']);
});

test('leaving at the question is counted, once and in time', async () => {
  const told: string[] = [];
  let asked!: () => void;
  const asking = new Promise<void>((r) => { asked = r; });
  const a = new Arrival((outcome, leaving) => told.push(`${outcome} ${leaving}`));
  a.left();
  assert.deepEqual(told, [], 'nothing was tried yet');
  void a.go(async () => false, () => { asked(); return new Promise(() => {}); });
  await asking;
  a.left();
  a.left();
  assert.deepEqual(told, ['failed true']);
});
