import assert from 'node:assert/strict';
import test from 'node:test';
import { arrange, boxOf, clash, type Box, type Seat, type Tag } from './arrange.ts';

const FRAME: Box = { x0: 0, x1: 1440, y0: 0, y1: 900 };
const tag = (id: string, x: number, y: number, more: Partial<Tag> = {}): Tag => ({ id, x, y, w: 210, h: 76, gap: 14, rank: 5, must: true, seat: null, ...more });
const boxes = (tags: Tag[], seats: Map<string, Seat | null>) => tags.flatMap((t) => { const seat = seats.get(t.id); return seat ? [boxOf(t, seat, FRAME)] : []; });
const overlaps = (all: Box[]) => all.reduce((n, a, i) => n + all.slice(i + 1).filter((b) => clash(a, b)).length, 0);
const seated = (tags: Tag[], seats: Map<string, Seat | null>) => tags.map((t) => ({ ...t, seat: seats.get(t.id) ?? null }));

test('alone, a tag stands straight over its spot', () => {
  assert.deepEqual(arrange([tag('a', 700, 500)], FRAME).get('a'), { dx: 0, up: 0 });
});

test('eighteen buildings close together: every one has its tag, and no two lie on each other', () => {
  const tags = Array.from({ length: 18 }, (_, i) => tag(`b${i}`, 250 + (i % 6) * 185 + (i % 2) * 40, 330 + Math.floor(i / 6) * 170 + (i % 3) * 25));
  const seats = arrange(tags, FRAME);
  assert.equal([...seats.values()].filter(Boolean).length, 18);
  assert.equal(overlaps(boxes(tags, seats)), 0);
});

test('nothing moves while everything stays where it is, however often it is asked', () => {
  let tags = Array.from({ length: 14 }, (_, i) => tag(`b${i}`, 300 + (i % 5) * 190, 350 + Math.floor(i / 5) * 150));
  const first = arrange(tags, FRAME);
  for (let n = 0; n < 20; n++) { tags = seated(tags, first); assert.deepEqual([...arrange(tags, FRAME)].sort(), [...first].sort()); }
});

test('a slow turn of the camera moves few of them, and puts none away', () => {
  const at = (i: number, turn: number) => { const r = 100 + (i % 4) * 118, a = i * 2.4 + turn; return { x: 720 + Math.cos(a) * r * 1.5, y: 540 + Math.sin(a) * r * .8 }; };
  let tags = Array.from({ length: 16 }, (_, i) => tag(`b${i}`, 0, 0, at(i, 0)));
  tags = seated(tags, arrange(tags, FRAME));
  let moves = 0;
  // Fifteen seconds of it, looked at four times a second.
  for (let step = 1; step <= 60; step++) {
    tags = tags.map((t, i) => ({ ...t, ...at(i, step * .0033) }));
    const next = arrange(tags, FRAME);
    for (const t of tags) { const seat = next.get(t.id); assert.ok(seat, `${t.id} is there`); if (seat.dx !== t.seat!.dx || seat.up !== t.seat!.up) moves++; }
    tags = seated(tags, next);
    assert.equal(overlaps(boxes(tags, next)), 0);
  }
  assert.ok(moves <= 16, `${moves} moves`);
});

test('one that matters more keeps its place, and the other one makes room', () => {
  const low = tag('low', 700, 500, { rank: 1 }), high = tag('high', 720, 505, { rank: 7 }), seats = arrange([low, high], FRAME);
  assert.deepEqual(seats.get('high'), { dx: 0, up: 0 });
  assert.notDeepEqual(seats.get('low'), { dx: 0, up: 0 });
});

test('whoever is there already stays when somebody of the same rank comes', () => {
  const there = tag('z', 700, 500, { seat: { dx: 0, up: 0 } });
  assert.deepEqual(arrange([tag('a', 705, 520), there], FRAME).get('z'), { dx: 0, up: 0 });
});

test('a tag is whole in the window, also over a roof at its edge', () => {
  for (const [x, y] of [[4, 400], [1436, 400], [700, 20], [2, 5], [1439, 899]]) {
    const t = tag('a', x, y), box = boxOf(t, arrange([t], FRAME).get('a')!, FRAME);
    assert.ok(box.x0 >= 6 && box.x1 <= 1434 && box.y0 >= 6 && box.y1 <= 894, JSON.stringify(box));
  }
});

test('nothing goes under the buttons and windows', () => {
  const panel: Box = { x0: 1000, x1: 1440, y0: 0, y1: 900 }, tags = [tag('under', 1010, 400), tag('beside', 990, 500), tag('near', 900, 300)], seats = arrange(tags, FRAME, [panel]);
  assert.equal(seats.get('under'), null, 'nor is there a tag for what lies under them');
  assert.ok(seats.get('beside') && seats.get('near'));
  for (const box of boxes(tags, seats)) assert.ok(!clash(box, panel), JSON.stringify(box));
});

test('a face on a roof is left free, and its building has a tag all the same', () => {
  const face = { x0: 660, x1: 740, y0: 430, y1: 510 }, t = tag('hq', 700, 440);
  assert.equal(arrange([t], FRAME, [face]).get('hq'), null, 'under a window it would have none');
  const seat = arrange([t], FRAME, [{ ...face, roof: true }]).get('hq')!;
  assert.ok(!clash(boxOf(t, seat, FRAME), face));
});

test('where there is no room at all, what matters is shown all the same and the rest waits', () => {
  const small: Box = { x0: 0, x1: 260, y0: 0, y1: 200 }, tags = [tag('a', 130, 150), tag('b', 130, 152), tag('c', 131, 154, { rank: 1, must: false })];
  const seats = arrange(tags, small);
  assert.ok(seats.get('a') && seats.get('b'));
  assert.equal(seats.get('c'), null);
});

test('one that had to stand high comes down again once there is room', () => {
  const high = tag('a', 700, 500, { seat: { dx: 0, up: 176 } });
  assert.deepEqual(arrange([high], FRAME).get('a'), { dx: 0, up: 0 });
  // But not for a small gain: that would only be restless.
  assert.deepEqual(arrange([tag('a', 700, 500, { seat: { dx: 0, up: 32 } })], FRAME).get('a'), { dx: 0, up: 32 });
});

const SMALL = { w: 100, h: 28 };
test('one that says less for want of room takes nobody\'s place to say more, however much it matters', () => {
  // Between two others there is no room for a whole card, also not higher up.
  const full: Box = { x0: 0, x1: 700, y0: 0, y1: 330 }, side = (id: string, x: number) => tag(id, x, 320, { h: 290, small: SMALL, seat: { dx: 0, up: 0 } });
  const left = side('left', 120), right = side('right', 580), low = tag('low', 350, 320, { h: 290, w: 260, rank: 7, small: SMALL, seat: { dx: 0, up: 0, small: true } });
  const seats = arrange([left, right, low], full, [], { anew: false });
  assert.deepEqual([seats.get('left'), seats.get('right'), seats.get('low')], [{ dx: 0, up: 0 }, { dx: 0, up: 0 }, { dx: 0, up: 0, small: true }]);
  // With them gone it says all of it, though not while the view moves.
  assert.deepEqual(arrange([low], full, [], { anew: false }).get('low'), { dx: 0, up: 0 });
  assert.equal(arrange([low], full, [], { anew: false, grow: false }).get('low')!.small, true);
});

test('one that has more to say since it stands there looks for room, and its neighbor stays', () => {
  const above = tag('above', 700, 400, { seat: { dx: 0, up: 0 } }), below = tag('below', 700, 490, { seat: { dx: 0, up: 0 } });
  assert.deepEqual([...arrange([above, below], FRAME).values()], [{ dx: 0, up: 0 }, { dx: 0, up: 0 }]);
  const seats = arrange([above, { ...below, h: 120, grown: true }], FRAME);
  assert.deepEqual(seats.get('above'), { dx: 0, up: 0 });
  assert.notDeepEqual(seats.get('below'), { dx: 0, up: 0 });
  assert.equal(overlaps(boxes([above, { ...below, h: 120 }], seats)), 0);
});

test('the tag of what is pointed at pushes nobody away, also where there is no room for it', () => {
  const there = Array.from({ length: 6 }, (_, i) => tag(`b${i}`, 115 + i * 218, 300, { must: false, seat: { dx: 0, up: 0 } })), low: Box = { ...FRAME, y1: 310 };
  const all = [...there, tag('over', 420, 290, { rank: 8, w: 120, h: 28 })], seats = arrange(all, low, [], { anew: false });
  assert.ok(seats.get('over'));
  for (const t of there) assert.deepEqual(seats.get(t.id), { dx: 0, up: 0 }, t.id);
  // Asked again with it there, it is the same.
  assert.deepEqual([...arrange(seated(all, seats), low, [], { anew: false })].sort(), [...seats].sort());
});

test('one that comes to matter more has a place, if need be that of somebody who matters less', () => {
  const room: Box = { x0: 0, x1: 230, y0: 0, y1: 110 }, low = tag('low', 115, 100, { rank: 4, must: false, seat: { dx: 0, up: 0 } }), high = tag('high', 118, 101, { rank: 7, must: false });
  const seats = arrange([low, high], room, [], { anew: false });
  assert.ok(seats.get('high'));
  assert.equal(seats.get('low'), null);
});

test('who stands under one that has just come there makes room, however little it is', () => {
  // (A button is where "high" stood, and there is nothing free above "low": the place it finds is four pixels into that of its neighbor.)
  const high = tag('high', 700, 440, { w: 90, h: 28, rank: 4, must: false, seat: { dx: 0, up: 0 } }), low = tag('low', 745, 360, { w: 90, h: 28, rank: 2, must: false, seat: { dx: 0, up: 48 } });
  const seats = arrange([high, low], FRAME, [{ x0: 640, x1: 740, y0: 330, y1: 430 }, { x0: 640, x1: 740, y0: 0, y1: 270 }], { slack: 14, grow: true, anew: false });
  assert.deepEqual(seats.get('high'), { dx: 0, up: 104 });
  assert.equal(overlaps(boxes([high, low], seats)), 0);
  // Two that both stand there may: nobody jumps because the view sways.
  assert.deepEqual([...arrange([{ ...high, seat: { dx: 0, up: 104 } }, low], FRAME, [], { slack: 14, grow: true, anew: false }).values()], [{ dx: 0, up: 104 }, { dx: 0, up: 48 }]);
});
