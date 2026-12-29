// How often the city is drawn: all a screen can show while a hand is on it, 60 a second while it is only watched, 30 in the background.
import assert from 'node:assert/strict';
import test from 'node:test';
import { shadowsLast } from './city/mapView.ts';
import { Middle, Pace } from './pace.ts';

/** Pictures in a second on a screen that asks so many times, `after` a touch (ms). */
function drawn(hz: number, o: { away?: boolean; busy?: boolean; after?: number; jitter?: number } = {}) {
  const pace = new Pace(), from = 100000;
  pace.touch(from - (o.after ?? 60000));
  let n = 0;
  for (let i = 0; i < hz * 2; i++) { const now = from + i * 1000 / hz + (i % 3) * (o.jitter ?? 0); if (pace.due(now, !!o.away, !!o.busy) && i >= hz) n++; }
  return n;
}

test('watched, a fast screen gets 60 pictures a second (or a little more), a slower one all it asks for', () => {
  assert.equal(drawn(120), 60);
  assert.equal(drawn(120, { jitter: 0.3 }), 60);
  assert.equal(drawn(144), 72);
  assert.ok(drawn(240) >= 60 && drawn(240) <= 80);
  for (const hz of [60, 75, 90, 100]) assert.equal(drawn(hz), hz, `${hz} Hz: every one, or it would stutter`);
});

test('a fast screen that some pictures come late for still shows them evenly, and one that has become slow gets all it asks for', () => {
  // Drawing takes about as long as this screen gives a picture: now and then the next one is only asked for a turn later.
  const pace = new Pace(), turn = 1000 / 120, gaps: number[] = [];
  let at = 100000, last = at, seed = 7;
  while (at < 110000) {
    const drawn = pace.due(at, false, false);
    if (drawn) { if (at > 101000) gaps.push(at - last); last = at; }
    seed = (seed * 48271) % 2147483647;
    at += turn * (drawn && 8 + seed / 2147483647 * 0.8 > turn ? 2 : 1);
  }
  assert.ok(gaps.length > 400);
  assert.ok(gaps.filter((ms) => ms < 12).length <= gaps.length * 0.01, `${gaps.filter((ms) => ms < 12).length} of ${gaps.length} came too soon`);
  // (As when the lid of a laptop is closed and another screen takes over.)
  for (const hz of [60, 90]) {
    let n = 0;
    for (let i = 1; i <= hz * 2; i++) if (pace.due(at += 1000 / hz, false, false) && i > hz * 1.1) n++;
    assert.equal(n, Math.floor(hz * 0.9), `${hz} Hz, after a second`);
  }
});

test('it tells how much of the time was left out on purpose: the rest is how long a picture took', () => {
  const took = (hz: number, o: { away?: boolean; after?: number } = {}) => {
    const pace = new Pace(), all = new Set<number>();
    let last = 0;
    pace.touch(100000 - (o.after ?? 60000));
    for (let i = 0; i < hz * 2; i++) { const now = 100000 + i * 1000 / hz; if (pace.due(now, !!o.away, false)) { if (i > hz) all.add(+(now - last - pace.leftOut).toFixed(2)); last = now; } }
    return [...all];
  };
  // One turn of the screen, whether every picture of it is drawn or not.
  for (const hz of [60, 120, 240]) for (const o of [{}, { after: 0 }, { away: true }]) assert.deepEqual(took(hz, o), [+(1000 / hz).toFixed(2)], `${hz} Hz ${JSON.stringify(o)}`);
});

test('with a hand on it, or something going on that needs them, every picture is drawn', () => {
  assert.equal(drawn(120, { after: 100 }), 120);
  assert.equal(drawn(120, { busy: true }), 120);
  const pace = new Pace();
  pace.touch(0);
  let last = 0;
  for (let t = 0; t < 8000; t += 1000 / 120) { const ok = pace.due(t, false, false); if (!ok) { last = t; break; } }
  assert.ok(last > 4900 && last < 5100, `it stays so for five seconds after the last touch (${last})`);
  pace.touch(9000);
  assert.ok(pace.due(9001, false, false) && pace.due(9005, false, false), 'and is so again at once');
});

test('a picture that comes late on a slow screen does not cost the next one', () => {
  const pace = new Pace();
  let n = 0;
  for (let i = 0; i < 600; i++) if (pace.due(1e5 + i * 1000 / 60 + (i % 4 === 0 ? 8 : 0), false, false)) n++;
  assert.equal(n, 600);
});

test('a finger that is held still is a hand on it', () => {
  const pace = new Pace(), second = (from: number) => { let n = 0; for (let i = 0; i < 120; i++) if (pace.due(from + i * 1000 / 120, false, false)) n++; return n; };
  pace.touch(0); pace.holding.add(1);
  assert.equal(second(20000), 120);
  pace.holding.delete(1);
  assert.ok(second(40000) <= 62);
});

test('in the background it is 30, whatever is touched', () => {
  assert.equal(drawn(120, { away: true }), 30);
  assert.equal(drawn(60, { away: true }), 30);
  assert.equal(drawn(120, { away: true, after: 0 }), 30);
});

test('shadows are drawn less often only from so far up that nothing leaves its own', () => {
  const at = (meters: number, hz: number) => shadowsLast(meters, 1 / hz), car = 14;
  assert.equal(at(0.1, 60), 1);
  assert.equal(at(0.53, 60), 2);
  assert.equal(at(0.53, 120), 3);
  assert.equal(at(0.53, 30), 1);
  assert.equal(at(50, 60), 3);
  for (const meters of [0.05, 0.2, 0.5, 1, 3]) for (const hz of [30, 60, 120]) assert.ok((at(meters, hz) - 1) * car / hz <= meters / 2 + 1e-9, `${meters} m a pixel at ${hz} Hz`);
});

test('what the graphics card takes is the middle of the last measurements: a street that goes to it in one frame, or two, does not count', () => {
  const took = new Middle(5);
  assert.equal(took.value, 0);
  took.add(290); assert.equal(took.value, 290);
  for (const ms of [8, 9, 120, 7]) took.add(ms);
  assert.equal(took.value, 9);
  // Only the last ones count: when it really takes longer from now on, that is what it says.
  for (const ms of [8, 9, 8, 9, 8, 9, 30, 31, 29]) took.add(ms);
  assert.equal(took.value, 29);
  took.forget(); assert.equal(took.value, 0);
});

test('how long a frame usually takes: a room that is made in between does not count, frames that are missing again and again do', () => {
  const took = new Middle(60), frames = (n: number, ms: (i: number) => number) => { for (let i = 0; i < n; i++) took.add(ms(i)); return took.usual; };
  assert.equal(took.usual, 0);
  assert.equal(frames(1, () => 20), 20);
  assert.ok(Math.abs(frames(60, () => 16.7) - 16.7) < 0.001);
  // (21 ms is where the city begins to be drawn less finely, see fineness.ts.)
  assert.ok(frames(12, () => 200) < 21, 'two seconds and more of standing still');
  assert.ok(frames(60, (i) => (i % 3 < 1 ? 33.3 : 16.7)) > 21, 'every third is late: 45 a second, from a card that needs 22 ms');
  assert.ok(frames(60, (i) => (i % 5 < 1 ? 33.3 : 16.7)) < 21, 'every fifth: 50 a second');
  assert.ok(frames(60, () => 40) > 39);
});
