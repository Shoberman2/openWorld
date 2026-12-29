import assert from 'node:assert/strict';
import test from 'node:test';
import type { Tier } from '../../../shared/types.ts';
import { APART, covered, downtown, headquarters, outOfView, ROOM, roofIn, type Plot } from './downtown.ts';

/** A town: a building every so many meters, their heights all mixed up. */
function town(step = 28, half = 900): Plot[] {
  const plots: Plot[] = [];
  let n = 7;
  for (let x = -half; x <= half; x += step) for (let z = -half; z <= half; z += step) { n = (n * 1103515245 + 12345) % 2147483648; const h = 6 + n % 90; plots.push({ cx: x + n % 9, cz: z + n % 7, h, top: h }); }
  return plots;
}
const projects = (count: number, tier: Tier = 'tower') => Array.from({ length: count }, (_, i) => ({ name: `P${i}`, tier }));
/** The least room between two of them in the opening view, in cards of 238 by 132 pixels. */
const between = (all: Plot[]) => Math.min(...all.flatMap((a, i) => all.slice(i + 1).map((b) => { const p = roofIn(a), q = roofIn(b); return Math.max(Math.abs(p.x - q.x) / 238, Math.abs(p.y - q.y) / 132); })));
const off = (p: Plot) => { const { x, y } = roofIn(p); return Math.hypot((x - 720) / 586, (y - 491) / 345); };

test('twenty projects: each one has a building of its own, with room for its card, and all of them are in the opening view', () => {
  const list = projects(20), got = downtown(list, town(), () => true), all = list.map((p) => got.get(p)!);
  assert.equal(got.size, 20);
  assert.ok(between(all) >= .74, `${between(all)}`);
  for (const p of all) { const { x, y } = roofIn(p); assert.ok(x >= 134 && x <= 1306 && y >= 146 && y <= 836, `${x}, ${y}`); assert.ok(!(x < 312 && y > 672) && !(x > 1236 && y > 792), 'and not under the small map or the operator'); }
  // Who comes first is nearest to the middle, and in a town it is the same every time.
  assert.ok(off(all[0]) < .12, `${off(all[0])}`);
  assert.deepEqual([...downtown(projects(20), town(), () => true).values()], all);
});

test('few of them have all the room there is, many have less, and still none is left out', () => {
  assert.ok(between([...downtown(projects(10), town(), () => true).values()]) >= ROOM[0]);
  const many = [...downtown(projects(38), town(), () => true).values()];
  assert.equal(many.length, 38);
  assert.ok(many.every((a, i) => many.slice(i + 1).every((b) => Math.hypot(a.cx - b.cx, a.cz - b.cz) >= APART)));
});

test('the more it matters the taller, and nothing so tall that it hides the others', () => {
  const list = [...projects(2, 'landmark'), ...projects(4, 'tower'), ...projects(3, 'midrise'), ...projects(3, 'small')], got = downtown(list, town(), () => true);
  const high = (tier: Tier) => list.filter((p) => p.tier === tier).map((p) => got.get(p)!.h);
  assert.ok(high('landmark').every((h) => h >= 40 && h <= 95), String(high('landmark')));
  assert.ok(high('tower').every((h) => h >= 24 && h <= 72), String(high('tower')));
  assert.ok(Math.max(...high('small')) < Math.min(...high('landmark')));
});

test('no project has a building that stands behind a tower, out of sight', () => {
  const at = (cx: number, cz: number, h: number): Plot => ({ cx, cz, h, top: h, wide: 15 }), low = at(0, 0, 30);
  // (The camera stands south of it and a little west, and looks north.)
  const before = at(-24, 39, 160), behind = at(24, -39, 160), beside = at(80, 50, 160), lower = at(-24, 39, 45);
  assert.deepEqual([before, behind, beside, lower].map((other) => covered(low, [low, other])), [1, 0, 0, 0]);
  const [one] = projects(1), free = at(90, -60, 30);
  assert.equal(downtown([one], [low, free], () => true, [], [low, free, before]).get(one), free);
  assert.equal(downtown([one], [low, free], () => true, [], [low, free, behind]).get(one), low);
});

test('what stands before a building goes by the outline, not by the size', () => {
  // The camera looks from the south, a little from the west: 60 m that way stands a long low block, across the view or along it.
  const n = Math.hypot(.523, .853), to = { x: -.523 / n, z: .853 / n }, box = (cx: number, cz: number, along: number, across: number): number[] => [[1, 1], [1, -1], [-1, -1], [-1, 1]].flatMap(([a, b]) => [cx + to.x * a * along - to.z * b * across, cz + to.z * a * along + to.x * b * across]);
  const low: Plot = { cx: 0, cz: 0, h: 20, top: 20, wide: 12, ring: box(0, 0, 12, 12) }, block = (side: number, along: number, across: number): Plot => { const cx = to.x * 60 - to.z * side, cz = to.z * 60 + to.x * side; return { cx, cz, h: 110, top: 110, wide: Math.sqrt(along * across), ring: box(cx, cz, along, across) }; };
  // (Both have the same area, and stand 30 m beside the line to the camera.)
  assert.ok(covered(low, [low, block(30, 8, 45)]) > .9, 'the long side is before it');
  assert.equal(covered(low, [low, block(30, 45, 8)]), 0, 'and the short one beside it');
});

test('a project is rather a little closer to another one than out of sight', () => {
  const at = (cx: number, cz: number, h: number): Plot => ({ cx, cz, h, top: h, wide: 15 }), [one, two] = projects(2);
  const first = at(0, 0, 30), hidden = at(170, 120, 30), before = at(146, 159, 200), near = at(-130, -80, 30);
  const got = downtown([one, two], [first, hidden, near], () => true, [], [first, hidden, near, before]);
  assert.equal(got.get(one), first);
  assert.ok(covered(hidden, [before]) > .5 && Math.abs(roofIn(first).x - roofIn(near).x) < 238 * ROOM[0]);
  assert.equal(got.get(two), near);
  assert.equal(downtown([one, two], [first, hidden, near], () => true).get(two), hidden, 'where nothing stands before it, that one is as good');
});

test('among towers the projects have higher buildings, so that they are seen there', () => {
  const towers = town().map((p) => ({ ...p, h: p.h * 2, top: p.h * 2 })), list = projects(6, 'landmark'), high = (all: Plot[]) => [...downtown(list, all, () => true).values()].reduce((sum, p) => sum + p.h, 0) / list.length;
  assert.ok(high(towers) > high(town()) * 1.6, `${high(towers)} and ${high(town())}`);
});

test('one that cannot have a building gets the next, and where there is none for it, none', () => {
  const [a, b] = projects(2), at = (cx: number, cz = 0, h = 40): Plot => ({ cx, cz, h, top: h }), plots = [at(0), at(20), at(200)];
  const got = downtown([a, b], plots, (_, p) => p.cx !== 0);
  assert.deepEqual([got.get(a)?.cx, got.get(b)?.cx], [20, 200]);
  assert.equal(downtown([a], plots, () => false).size, 0);
  assert.equal(downtown([], plots, () => true).size, 0);
  assert.equal(downtown([a], [at(2000)], () => true).size, 0);
});

test('one that comes later has room beside those that are there', () => {
  const there = [...downtown(projects(12), town(), () => true).values()], [late] = [...downtown(projects(1), town(), () => true, there).values()];
  assert.ok(between([...there, late]) >= .8, `${between([...there, late])}`);
});

test('everybody else is out of that view', () => {
  assert.ok(!outOfView({ cx: 0, cz: 0, top: 20 }) && !outOfView({ cx: 150, cz: -120, top: 30 }));
  assert.ok(outOfView({ cx: -560, cz: 0, top: 20 }) && outOfView({ cx: 0, cz: 640, top: 20 }));
  // (What is behind the camera is on no window.)
  assert.ok(outOfView({ cx: -900, cz: 1500, top: 20 }));
});

test('the headquarters is a tower near the middle, and not a low house right in it or one with a tower before it', () => {
  const at = (cx: number, cz: number, h: number, wide = 14): Plot => ({ cx, cz, h, top: h, wide }), low = at(0, 0, 25), tower = at(-60, 70, 90), far = at(330, -60, 90);
  assert.equal(headquarters([low, tower, far], () => true), tower);
  // (The camera stands south of it and a little west. What is before it hides the roof from the city's opening view, and the walls on the start screen.)
  const before = at(-84, 109, 240, 15), short = at(-84, 109, 80, 15);
  assert.equal(headquarters([low, tower, far], () => true, [low, tower, far, before]), far);
  assert.ok(covered(tower, [short]) === 0, 'its roof is seen over that one');
  // It has a door to a street, room for offices, and stands within what the city opens on.
  assert.equal(headquarters([low, tower, far], (p) => p !== tower), far);
  assert.equal(headquarters([at(-60, 70, 90, 4), at(-90, -40, 90)], () => true)?.cx, -90);
  assert.equal(headquarters([at(2000, 0, 90)], () => true), null);
  assert.equal(headquarters([], () => true), null);
  const all = town();
  assert.deepEqual([headquarters(all, () => true)!.h >= 60, off(headquarters(all, () => true)!) < .4], [true, true]);
});
