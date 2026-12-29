// How finely the city is drawn on a phone, in Safari and in Chrome, with a strong card and a weak one, on a computer that is busy: ten simulated minutes each.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Fineness, type Grain } from './fineness.ts';

/** `full`: what the card needs for the finest picture (ms), at a time (s). `fixed`: what it needs however few dots there are. `cpu`: the page's own work. `late`: the share of pictures that something else on the computer holds up. `anew`: so many pictures take 0.2 s longer after every change. */
interface World { full: (s: number) => number; fixed?: number; cpu?: (s: number) => number; late?: (s: number) => number; timed?: boolean; hz?: number; pr?: number; scales?: number[]; arrive?: number; samples?: number; mostHz?: number; long?: number; anew?: number }
function live({ full, fixed = 0, cpu = () => 5, late = () => 0, timed = false, hz = 60, pr = 2, scales = [1, 0.8, 0.67], arrive = Infinity, samples = 1.5, mostHz = hz, long = 600, anew = 0 }: World) {
  const it = new Fineness(), turn = 1000 / hz, cost = (g: Grain) => (g.pr * g.scale) ** 2 * (scales.length > 1 && g.scale === 1 ? samples : 1), most = cost({ pr, scale: 1 });
  let g: Grain = { pr, scale: 1 }, t = 0, behind = 0, seed = 7, n = 0, fresh = 0; const seconds: { pictures: number; fine: number; at: string }[] = [], changes: number[] = [];
  it.start(pr, scales);
  while (t < long * 1000) {
    const s = t / 1000, share = cost(g) / most, card = fixed + full(s) * share;
    if (s >= arrive) { arrive = Infinity; it.anew(); }
    // A picture is shown at a turn of the screen. The card may be one behind, so that they come as often as it can make them; the page's own work has to be done in time.
    behind += Math.max(card / turn, hz / mostHz - 1e-3);
    let turns = Math.max(1, Math.ceil(behind - 1e-6), Math.ceil(cpu(s) / turn - 1e-6));
    behind = Math.max(-1, behind - turns);
    if ((seed = (seed * 48271) % 2147483647) / 2147483647 < late(s)) turns++;
    if (fresh) { fresh--; turns += Math.round(200 / turn); }
    t += turns * turn; n++;
    const second = seconds[Math.floor(t / 1000)] ??= { pictures: 0, fine: 0, at: '' };
    second.pictures++; second.fine = share; second.at = `${g.pr}x${g.scale}`;
    const next = it.frame(turns * turn, t, timed ? card : 0); // (as the engine tells it, however long it was)
    if (next) { assert.notDeepEqual(next, g); g = { ...next }; changes.push(t / 1000); fresh = anew; }
  }
  const mean = (from: number, to: number, what: 'pictures' | 'fine') => { const l = seconds.slice(from, to).filter(Boolean); return l.reduce((sum, x) => sum + x[what], 0) / l.length; };
  return { changes, end: `${g.pr}x${g.scale}`, fps: (from = 60, to = 600) => mean(from, to, 'pictures'), fine: (from = 60, to = 600) => mean(from, to, 'fine'), at: (s: number) => seconds[s].at };
}

test('a card that is strong enough draws all of it, from the first moment to the last', () => {
  for (const hz of [60, 75, 90, 120, 144]) for (const timed of [true, false]) assert.deepEqual(live({ full: () => 9, hz, timed }).changes, [], `${hz} Hz`);
  assert.deepEqual(live({ full: () => 90, pr: 0.6, scales: [1] }).changes, [], 'and where there is only one way to draw, it stays');
});

test('a phone that saves its battery shows 30 pictures a second: they stay fine, for fewer dots would bring no more', () => {
  const it = live({ full: () => 12, pr: 1.75, mostHz: 30 });
  assert.ok(Math.abs(it.fps() - 30) < 0.5 && it.fine(0) > 0.97, `${it.fps()} a second, ${it.fine(0)} of the dots`);
  assert.equal(it.end, '1.75x1'); assert.equal(it.at(6), '1.75x1', 'one look tells');
  assert.ok(it.changes.length <= 16, `and it is tried again less and less often: ${it.changes.map(Math.round)}`);
});

test('neither would they when the page has too much to do: it is as fine as the card can draw in that time', () => {
  assert.deepEqual([live({ full: () => 9, cpu: () => 28 }).end, live({ full: () => 9, cpu: () => 28, timed: true }).changes.length], ['2x1', 0]);
  const both = live({ full: () => 40, cpu: () => 28 });
  assert.ok(both.fine() > 0.38 && both.fps() > 29, `${both.fine()} of the dots at ${both.fps()}`);
});

test('after a while in which the computer was busy it is sharp again, whether the card can be timed or not', () => {
  for (const timed of [true, false]) for (const late of [0, 0.15]) {
    const it = live({ full: () => 8, cpu: (s) => (s > 30 && s < 50 ? 30 : 5), late: () => late, timed });
    assert.ok(it.fine(55, 600) > 0.97, `${timed} ${late}: ${it.fine(55, 600)}`);
  }
  // It got coarser for a reason, and that is over, while every fifth picture is late for another.
  for (const timed of [true, false]) { const it = live({ full: (s) => (s < 20 ? 40 : 7), late: (s) => (s < 20 ? 0 : 0.2), timed }); assert.ok(it.fine(120) > 0.95, `${timed}: ${it.fine(120)}`); }
});

test('a card that is too weak gets as many dots as it can draw 60 times a second, and is hardly ever asked for more', () => {
  for (const [full, end] of [[24, '2x0.8'], [50, '2x0.67'], [130, '1.25x0.67'], [200, '1x0.67']] as const) for (const timed of [true, false]) {
    const it = live({ full: () => full, timed });
    assert.equal(it.end, end, `${full} ms, ${timed ? '' : 'not '}timed: ${it.changes}`);
    if (timed) assert.equal(it.at(3), end, 'one look tells how many');
    assert.ok(it.fps(timed ? 3 : 7) > 57 && it.changes.length <= (timed ? 1 : 14), `${full} ms: ${it.fps(7)} a second, ${it.changes.length} changes`);
  }
});

test('it does not go up and down for ever where the next finer picture costs more than one would think', () => {
  for (const samples of [1.5, 2.2, 3]) for (const late of [0, 0.1, 0.25]) for (const full of [10, 14, 18, 22]) for (const timed of [true, false]) {
    const it = live({ full: (s) => (s < 20 ? 45 : full), late: () => late, samples, timed });
    assert.ok(it.changes.filter((s) => s > 60).length <= (timed ? 8 : 20), `x${samples}, ${late} late, ${full} ms, ${timed}: ${it.changes.map(Math.round)}`);
  }
});

test('on the way up none is kept that costs smoothness', () => {
  for (const timed of [true, false]) for (const full of [14, 17, 20, 23, 30]) for (const late of [0, 0.2]) {
    const it = live({ full: (s) => (s < 20 ? 60 : full), late: () => late, samples: 2.2, timed }), most = 60 / (1 + late);
    assert.ok(it.fps(120) > most * 0.86, `${full} ms, ${late} late, ${timed}: ${it.fps(120)} of ${most} a second`);
  }
  // (Nor a little with every step, without end.)
  const little = live({ full: (s) => (s < 20 ? 200 : 40), fixed: 15 });
  assert.ok(little.fps(120) > 47, `${little.fps(120)} a second at ${little.end}`);
});

test('it gets finer when the card has less to do for a while, not for a moment', () => {
  const lull = live({ full: (s) => (s > 70 && s < 73 ? 4 : 24), timed: true });
  assert.equal(lull.changes.length, 1, `${lull.changes}`);
  // Out of the dense streets and over the water: what was too much there is not too much here.
  const water = live({ full: (s) => (s < 20 ? 45 : 5), timed: true });
  assert.equal(water.at(31), '2x1', `${water.changes}`);
  assert.equal(live({ full: (s) => (s < 20 ? 200 : 5), timed: true }).at(27), '2x1', 'all of it at once, as far as it fits');
  // (Where nobody can tell, it takes until the next try: that comes soon again after fewer dots were of real help.)
  const later = live({ full: (s) => (s < 300 ? 24 : s < 310 ? 90 : 5) });
  assert.equal(later.at(425), '2x1', `${later.changes}`);
});

test('what was for nothing is tried again with one look, and never given up', () => {
  assert.ok(live({ full: () => 24 }).changes.length >= 9);
  const it = live({ full: () => 40, cpu: () => 28 }), probes = it.changes.filter((s, i) => s - it.changes[i - 1] < 3);
  assert.ok(it.changes.length <= 24 && probes.length >= 6, `${it.changes.map(Math.round)}`);
  assert.ok(it.fine() > 0.41, `${it.fine()} of the dots`);
});

test('a few slow pictures after every change, because what they are drawn into is made anew, do not make it go up and down for ever', () => {
  for (const full of [30, 70, 100, 130, 160]) for (const timed of [true, false]) {
    const it = live({ full: () => full, anew: 4, long: 200, timed });
    assert.ok(it.fps(30, 200) > 45 && it.changes.length < 20, `${full} ms: ${it.fps(30, 200)} a second, ${it.changes.length} changes`);
  }
});

test('a page that is held up for a while is as fine after that as before, whenever it ends', () => {
  let coarse = 0, all = 0;
  for (const cpu of [28, 45, 62]) for (const held of [2, 3, 6, 9, 30]) for (let from = 20; from < 22; from += 0.25) {
    const it = live({ full: () => 9, cpu: (s) => (s > from && s < from + held + from % 1 / 2 ? cpu : 5), long: 90 });
    all++; if (it.fine(from + held + 3, 90) < 0.95) coarse++;
  }
  assert.ok(coarse < all / 5, `${coarse} of ${all} are not`);
});

test('a page that has more to do at one time than at another does not make it coarse, and it does not go up and down with it', () => {
  for (const cpu of [(s: number) => (s % 20 < 10 ? 26 : 40), (s: number) => (s % 45 < 15 ? 30 : 6), (s: number) => (s % 20 < 6 ? 30 : 6)]) {
    const it = live({ full: () => 9, cpu });
    assert.ok(it.fine() > 0.8 && it.changes.length < 35, `${it.fine()} of the dots, ${it.changes.length} changes`);
  }
});

test('one long standstill tells nothing', () => {
  const it = new Fineness(); it.start(2, [1, 0.8, 0.67]);
  for (let t = 5000, n = 0; n < 600; n++) { const ms = n % 200 ? 16 : 5000; assert.equal(it.frame(ms, t += ms, 0), null); }
});

test('what the card, the computer or the screen did before does not mislead it', () => {
  assert.ok(live({ full: () => 480, fixed: 20 }).fps() > 10, 'half a second a picture');
  assert.ok(live({ full: () => 600, fixed: 180 }).fps() > 4.2, 'and so slow that nobody can tell');
  const bursts = live({ full: (s) => (s < 20 ? 170 : 5), late: (s) => (s % 7 < 2 ? 0.5 : 0), timed: true });
  assert.ok(bursts.fine(60, 200) > 0.9, `busy now and then: ${bursts.fine(60, 200)}`);
  const unlucky = live({ full: (s) => (s < 20 ? 170 : 5), late: (s) => (s > 23 && s < 29 ? 1 : 0), timed: true });
  assert.ok(unlucky.fine(32, 100) > 0.9, `busy just when it is tried: ${unlucky.changes}`);
  const water = live({ full: (s) => (s < 60 ? 240 : 5), fixed: 5, timed: true });
  assert.notEqual(water.at(70), water.at(50), 'over the water, after streets for which even the fewest dots were too many');
  for (const from of [22, 24, 25, 28, 32]) assert.ok(live({ full: (s) => (s < 20 ? 170 : 8), cpu: (s) => (s < from ? 5 : 28) }).fine(240) > 0.9, `held up at the coarsest, from second ${from}`);
  assert.ok(live({ full: (s) => (s < 30 ? 9 : 38), cpu: (s) => (s < 8 ? 30 : 6) }).fps(34, 94) > 50, 'first the processor, then the card');
  assert.ok(live({ full: (s) => (s < 60 ? 9 : 26), cpu: (s) => (s > 55 && s < 66 ? 30 : 6) }).fps(80, 300) > 54, 'both at once: a dense street arrives');
  assert.ok(live({ full: (s) => (s < 300 ? 9 : 90), cpu: () => 28 }).fps(306, 330) > 25, 'after a long time in which it was not the dots, it is');
  assert.ok(live({ full: (s) => (s < 66 ? 9 : 26), cpu: (s) => (s < 60 ? 28 : 6) }).fps(70, 82) > 54, 'and after a moment in which nothing was');
  assert.ok(live({ full: (s) => (s < 20 ? 60 : 6), hz: 50 }).fine(200) > 0.95, '50 a second');
});

test('it begins with what is drawn', () => {
  const it = new Fineness(), told: Grain[] = [];
  it.start(2, [1, 0.8, 0.67], 0.67);
  for (let t = 0; t < 9000; t += 16) { const next = it.frame(16, t, 0); if (next) told.push(next); }
  assert.deepEqual(told, [{ pr: 2, scale: 0.8 }, { pr: 2, scale: 1 }]);
});

test('in another place it begins to try at once', () => {
  for (const timed of [true, false]) {
    const it = live({ full: (s) => (s < 40 ? 200 : 5), arrive: 40, timed });
    assert.equal(it.at(39), '1x0.67');
    assert.equal(it.at(72), '2x1', `${it.changes}`);
  }
  // Neither does it wait as long as it had learned to, nor ignore the card because it was the processor there.
  const weak = live({ full: (s) => (s < 310 ? 24 : 5), arrive: 300 });
  assert.equal(weak.at(410), '2x1', `${weak.changes}`);
  assert.ok(live({ full: (s) => (s < 300 ? 9 : 34), cpu: (s) => (s < 300 ? 28 : 5), arrive: 300 }).fps(306, 330) > 50);
});
