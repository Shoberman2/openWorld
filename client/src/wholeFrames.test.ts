import assert from 'node:assert/strict';
import test from 'node:test';
import { WHOLE, WholeFrames } from './wholeFrames.ts';

const fine = () => {}, no = () => false, yes = () => true;
const broken = () => { throw new Error('not drawn'); };
/** A page whose every frame is what `draw(n)` does, and how many it took. `n` counts from the call to settled(). */
function watch(frames: WholeFrames, draw: (n: number) => void, more: { lost?: (n: number) => boolean; programs?: (n: number) => number; ms?: number } = {}) {
  let n = 0;
  const lost = () => more.lost?.(n) ?? false;
  const done = frames.settled({
    next: async () => { n++; try { frames.draw(lost, () => draw(n)); } catch { /* the page's loop goes on */ } },
    lost, hidden: no, programs: () => more.programs?.(n) ?? 1, now: () => n * (more.ms ?? 16),
  });
  return { done, get n() { return n; } };
}

test('five whole frames, one that throws and one more are one in a row, not six', () => {
  const f = new WholeFrames();
  for (let i = 0; i < 5; i++) f.draw(no, fine);
  assert.equal(f.count, 5);
  assert.throws(() => f.draw(no, broken));
  assert.equal(f.count, 0);
  f.draw(no, fine);
  assert.equal(f.count, 1);
});

test('a picture lost before or during a frame starts it over', () => {
  const f = new WholeFrames();
  for (let i = 0; i < WHOLE; i++) f.draw(no, fine);
  let drew = false;
  f.draw(yes, () => { drew = true; });
  assert.deepEqual([f.count, drew], [0, false]);
  f.draw(no, fine);
  let gone = false;
  f.draw(() => gone, () => { gone = true; });
  assert.equal(f.count, 0);
});

test('a place that stops drawing does not open on the frames of the place before it', async () => {
  const f = new WholeFrames();
  for (let i = 0; i < 500; i++) f.draw(no, fine);
  const w = watch(f, broken);
  await assert.rejects(w.done, /could not be drawn/);
  assert.equal(w.n, 601, 'and it does not wait for ever');
});

test('five good frames and a bad one, over and over, is not a picture either', async () => {
  const w = watch(new WholeFrames(), (n) => { if (n % 6 === 0) broken(); });
  await assert.rejects(w.done, /could not be drawn/);
});

test('a place that draws is there after whole frames of its own, also past the time limit', async () => {
  const f = new WholeFrames();
  for (let i = 0; i < 500; i++) f.draw(no, fine);
  // Every frame takes longer than the limit: it still needs all of them.
  const slow = watch(f, fine, { ms: 5000 });
  await slow.done;
  assert.equal(slow.n, WHOLE);
  // It throws at first, then recovers.
  const late = watch(f, (n) => { if (n <= 5 || n === 9) broken(); }, { ms: 5000 });
  await late.done;
  assert.equal(late.n, 9 + WHOLE);
});

test('new shaders turning up keep it waiting, until the limit', async () => {
  const w = watch(new WholeFrames(), fine, { programs: (n) => n });
  await w.done;
  assert.equal(w.n, Math.ceil(3000 / 16));
});

test('a lost picture is waited for, and needs whole frames of its own once it is back', async () => {
  const w = watch(new WholeFrames(), fine, { lost: (n) => n > 3 && n < 2000, ms: 5000 });
  await w.done;
  assert.equal(w.n, 1999 + WHOLE);
});
