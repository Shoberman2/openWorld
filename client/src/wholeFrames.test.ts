import assert from 'node:assert/strict';
import test from 'node:test';
import { WHOLE, Whereabouts, WholeFrames } from './wholeFrames.ts';

const fine = () => {}, no = () => false, yes = () => true;
const broken = () => { throw new Error('not drawn'); };
/** A page whose every frame is what `draw(n)` does, and how many it took. `n` counts from the call to settled(). */
function watch(frames: WholeFrames, draw: (n: number) => void, more: { lost?: (n: number) => boolean; programs?: (n: number) => number; ms?: number; first?: number } = {}) {
  let n = 0;
  const lost = () => more.lost?.(n) ?? false;
  const done = frames.settled({
    next: async () => { n++; try { frames.draw(lost, () => draw(n)); } catch { /* the page's loop goes on */ } },
    lost, hidden: no, programs: () => more.programs?.(n) ?? 1, now: () => n * (more.ms ?? 16) + (n && (more.first ?? 0)),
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
  const quick = watch(f, fine, { ms: 80 });
  await quick.done;
  assert.ok(quick.n >= WHOLE);
  // Every frame takes longer than the limit: it still needs a few of its own.
  const slow = watch(f, fine, { ms: 5000 });
  await slow.done;
  assert.equal(slow.n, 3);
  // It throws at first, then recovers.
  const late = watch(f, (n) => { if (n <= 5 || n === 7) broken(); }, { ms: 5000 });
  await late.done;
  assert.equal(late.n, 10);
});

test('frames of a third of a second: a few of them are enough, if nothing new turns up in them', async () => {
  const w = watch(new WholeFrames(), fine, { ms: 330 });
  await w.done;
  assert.equal(w.n, 4);
  const busy = watch(new WholeFrames(), fine, { ms: 330, programs: (n) => Math.min(n, 5) });
  await busy.done;
  assert.equal(busy.n, 6, 'the last new one came with the fifth');
  // Only the first one took long: the rest cost nothing, so all of them are waited for.
  const usual = watch(new WholeFrames(), fine, { first: 900 });
  await usual.done;
  assert.ok(usual.n >= WHOLE + 5, `${usual.n}`);
});

test('new shaders turning up keep it waiting, until the limit', async () => {
  const w = watch(new WholeFrames(), fine, { programs: (n) => n });
  await w.done;
  assert.equal(w.n, Math.ceil(3000 / 16));
});

test('a lost picture is waited for, and needs whole frames of its own once it is back', async () => {
  const w = watch(new WholeFrames(), fine, { lost: (n) => n > 3 && n < 2000 });
  await w.done;
  assert.equal(w.n, 1999 + WHOLE);
  const slow = watch(new WholeFrames(), fine, { lost: (n) => n > 2 && n < 2000, ms: 5000 });
  await slow.done;
  assert.equal(slow.n, 1999 + 3);
});

test('you are somewhere once it is drawn, and not on the way: through a door, through two in a row, or while it cannot be drawn', async () => {
  let ready: (() => void)[] = [], fails = false, arrivals = 0;
  const you = new Whereabouts(() => (fails ? Promise.reject(new Error('not drawn')) : new Promise((ok) => ready.push(ok))), () => { arrivals++; });
  const drawn = async () => { for (const ok of ready.splice(0)) ok(); await new Promise((ok) => setTimeout(ok)); };
  // The city is opened. A trip on the way there does not count as an arrival: whoever opens it says when it is there.
  const opened = you.settled();
  assert.equal(you.here, false);
  await drawn(); await opened;
  assert.deepEqual([you.here, arrivals], [true, 1]);
  // Through a door: only when what is behind it has been drawn.
  let there = you.leave();
  assert.equal(you.here, false);
  there(); assert.equal(you.here, false);
  await drawn(); assert.deepEqual([you.here, arrivals], [true, 2]);
  // And straight on through the next one, before that: the first is no arrival any more.
  you.leave()(); there = you.leave();
  await drawn(); assert.deepEqual([you.here, arrivals], [false, 2]);
  there(); await drawn(); assert.deepEqual([you.here, arrivals], [true, 3]);
  // It cannot be drawn there. After the next door it goes on.
  fails = true; you.leave()(); await drawn(); assert.equal(you.here, false);
  fails = false; you.leave()(); await drawn(); assert.deepEqual([you.here, arrivals], [true, 4]);
});

test('from the start screen to the last place: nothing on the way there is an arrival', async () => {
  let ready: (() => void)[] = [];
  const you = new Whereabouts(() => new Promise((ok) => ready.push(ok)), () => {}), drawn = async () => { for (const ok of ready.splice(0)) ok(); await new Promise((ok) => setTimeout(ok)); };
  const shown = you.settled(); await drawn(); await shown;
  you.leave(); // (the loading screen is up, and the city says itself when it is there)
  you.leave()(); you.leave()(); await drawn(); // a flight, and a door
  assert.deepEqual([you.here, ready.length], [false, 0]);
  const last = you.settled(); await drawn(); await last;
  assert.equal(you.here, true);
});

test('a door that is opened before the first place has been drawn, or could not be: you are somewhere all the same', async () => {
  for (const drawn of [true, false]) {
    let waiting: ((ok: boolean) => void)[] = [];
    const you = new Whereabouts(() => new Promise((ok, no) => { waiting.push((x) => (x ? ok() : no(new Error('not drawn')))); }), () => {});
    const now = async (x: boolean) => { const all = waiting; waiting = []; for (const f of all) f(x); await new Promise((ok) => { setTimeout(ok); }); };
    const first = you.settled().catch(() => {});
    if (!drawn) await now(false);
    const there = you.leave();
    assert.equal(you.here, false);
    there();
    await now(true); await first;
    assert.equal(you.here, true, drawn ? 'before it was drawn' : 'it could not be drawn');
  }
});
