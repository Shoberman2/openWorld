import assert from 'node:assert/strict';
import test from 'node:test';
import { TEAMS, type StudioState, type Team } from '../../../shared/studio.ts';
import { buildingWords, byFloor, called, clip, counts, DESKS, dotOf, everyone, floorWords, gist, inOrder, plain, present, seating, shortWords, type DeskWork } from './people.ts';

const NOW = new Date('2026-12-24T15:00:00Z'), ago = (min: number) => new Date(+NOW - min * 60_000).toISOString();
let n = 0;
const w = (state: StudioState, more: Partial<DeskWork> = {}): DeskWork =>
  ({ key: `k${++n}`, team: 'engineering', state, title: 'Fix the order form', who: 'Claude Code', provider: 'claude', model: null, since: ago(30), ended: null, note: '', ...more });
const many = (state: StudioState, count: number, more: Partial<DeskWork> = {}) => Array.from({ length: count }, () => w(state, more));
const keys = (list: readonly (DeskWork | null)[]) => list.map((x) => x?.key ?? null);

test('the words of a floor', () => {
  assert.equal(floorWords([]), '');
  assert.equal(floorWords(many('running', 2)), '2 working');
  assert.equal(floorWords([w('failed')]), '1 failed');
  assert.equal(floorWords([w('needs_you')]), 'Needs you');
  assert.equal(floorWords([w('needs_you'), w('done')]), 'Needs you, 1 done');
  assert.equal(floorWords([w('running'), w('needs_you')]), '1 needs you, 1 working');
  assert.equal(floorWords([...many('running', 1), ...many('needs_you', 2), w('failed')]), '2 need you, 1 failed, 1 working');
  assert.equal(floorWords([w('queued'), w('running')]), '1 working, 1 next');
  assert.equal(floorWords(many('done', 3)), '3 done');
});

test('more people than desks: the words count everybody', () => {
  const floor = [...many('running', 5), w('failed'), w('needs_you'), w('done')];
  assert.equal(floorWords(floor), '1 needs you, 1 failed, 5 working, 1 done');
  assert.equal(floorWords(many('running', 7)), '7 working');
  assert.equal(floorWords([...many('running', 4), ...many('queued', 3)]), '4 working, 3 next');
  assert.equal(floorWords(many('needs_you', 5)), '5 need you');
});

test('one short word where there is no room: what is to be looked at first', () => {
  assert.equal(shortWords([w('running'), w('failed'), w('needs_you')]), 'Needs you');
  assert.equal(shortWords([w('needs_you'), w('needs_you')]), '2 need you');
  assert.equal(shortWords([w('running'), w('failed')]), '1 failed');
  assert.equal(shortWords([w('done'), w('queued')]), '1 next');
  assert.equal(shortWords([]), '');
});

test('the dot of a floor', () => {
  const dot = (...s: StudioState[]) => dotOf(counts(s.map((x) => w(x))));
  assert.equal(dot('running', 'failed', 'needs_you'), 'needs_you');
  assert.equal(dot('running', 'failed'), 'failed');
  assert.equal(dot('queued', 'running'), 'running');
  assert.equal(dot('queued', 'done'), 'queued');
  assert.equal(dot('done'), '');
  assert.equal(dot(), '');
});

test('who gets a desk: who needs you, what failed, who works, then what comes next. What is done has none', () => {
  const next = w('queued'), runs = many('running', 3), failed = w('failed'), asks = w('needs_you'), done = w('done');
  const at = seating([next, ...runs, done, failed, asks]);
  assert.equal(at.length, DESKS);
  assert.deepEqual(keys(at), [asks.key, failed.key, runs[0].key, runs[1].key]);
  assert.deepEqual(keys(seating([next, done])), [next.key, null, null, null]);
  assert.deepEqual(keys(seating([])), [null, null, null, null]);
});

test('nobody changes places because somebody else came or went', () => {
  const [a, b, c] = many('running', 3), first = keys(seating([a, b, c]));
  assert.deepEqual(first, [a.key, b.key, c.key, null]);
  const second = keys(seating([a, c], first));
  assert.deepEqual(second, [a.key, null, c.key, null]);
  // Somebody new takes the free desk, and whoever starts to need you stays where they are.
  const late = w('running'), asks: DeskWork = { ...c, state: 'needs_you' };
  assert.deepEqual(keys(seating([late, a, asks], second)), [a.key, late.key, c.key, null]);
});

test('a full floor makes room for somebody who needs you, and for nobody else', () => {
  const four = many('running', 4), before = keys(seating(four)), one = w('running', { since: ago(900) }), asks = w('needs_you');
  assert.deepEqual(keys(seating([...four, one], before)), before, 'one more who works waits, however long ago it began');
  const after = keys(seating([...four, asks], before));
  assert.ok(after.includes(asks.key));
  assert.equal(after.filter((k, i) => k === before[i]).length, 3, 'the other three stay at their desks');
});

test('more people than desks take turns: everybody gets one, whoever needs you first, and then it begins anew', () => {
  const all = [...many('running', 8), w('needs_you'), w('done')], had = new Set<string>(), turns: string[][] = [];
  for (let i = 0; i < 3; i++) { const at = keys(seating(all, [], had)).flatMap((k) => k ?? []); turns.push(at); for (const k of at) had.add(k); }
  assert.deepEqual(turns.map((t) => t.length), [4, 4, 1]);
  assert.equal(turns[0][0], all[8].key);
  assert.deepEqual(new Set(turns.flat()), new Set(present(all).map((x) => x.key)));
  assert.equal(new Set(turns.flat()).size, 9);
  assert.deepEqual(keys(seating(all, [], had)), turns[0]);
  // Somebody who begins to need you while the others have their turn is there at once.
  const asks = w('needs_you'), second = new Set(turns[0]);
  assert.ok(keys(seating([...all, asks], turns[1], second)).includes(asks.key));
});

test('somebody who is to be seen has a desk in any case, and the others keep theirs', () => {
  const five = many('running', 5), before = keys(seating(five)), last = five[4].key;
  assert.ok(!before.includes(last));
  const at = keys(seating(five, before, undefined, last));
  assert.ok(at.includes(last));
  assert.equal(at.filter((k, i) => k === before[i]).length, 3);
  // Also one who had a desk before, beside those whose turn it is. When nobody is left whose turn it is, all of them count again.
  const had = new Set(five.slice(0, 4).map((x) => x.key));
  assert.deepEqual(keys(seating(five, [], had, five[1].key)).flatMap((k) => k ?? []).sort(), [five[1].key, last].sort());
  assert.equal(keys(seating(five.slice(0, 4), [], had, five[1].key)).flatMap((k) => k ?? []).length, 4);
  // Somebody who is not there (any more) changes nothing.
  assert.deepEqual(keys(seating(five, before, undefined, 'gone')), before);
});

test('who needs you or fails after having had a turn has a desk at once', () => {
  const six = many('running', 6), had = new Set(six.slice(0, 4).map((x) => x.key)), before = keys(seating(six, [], had));
  assert.deepEqual(before.flatMap((k) => k ?? []), six.slice(4).map((x) => x.key), 'the last two have their turn');
  for (const state of ['needs_you', 'failed'] as const) {
    const now = six.map((x, i) => (i === 1 ? { ...x, state } : x)), again = new Set(had);
    assert.deepEqual(called(six, now), [six[1].key]);
    for (const key of called(six, now)) again.delete(key);
    const after = keys(seating(now, before, again));
    assert.ok(after.includes(six[1].key), state); assert.deepEqual([after[0], after[1]], [before[0], before[1]], 'and nobody else moves');
    // Only when it is new: whoever waits already takes turns like everybody else.
    assert.deepEqual(called(now, now), []);
  }
  assert.deepEqual(called(six, [...six, w('queued'), w('running')]), []);
});

test('told twice, it is there once, and what is more urgent counts', () => {
  const one = w('running', { key: 'same' }), two = w('needs_you', { key: 'same' }), three = w('done', { key: 'same' });
  const all = everyone([one, w('running'), two, three]);
  assert.equal(all.length, 2);
  assert.deepEqual([all[0].key, all[0].state], ['same', 'needs_you']);
  assert.equal(seating(all).filter((x) => x?.key === 'same').length, 1);
});

test('a team nobody knows is a guess by the title, and never nowhere', () => {
  const [x] = everyone([w('running', { team: 'legal' as Team, title: 'Send the invoices for November' })]);
  assert.equal(x.team, 'finance');
  assert.equal(byFloor([x]).flat().length, 1);
});

test('everybody is on one floor, once, and whoever has a desk is on that floor', () => {
  const states: StudioState[] = ['running', 'needs_you', 'failed', 'queued', 'done'];
  const all = everyone(Array.from({ length: 60 }, (_, i) => w(states[(i * 7) % 5], { team: TEAMS[(i * 3) % 7], since: ago(i) }))), floors = byFloor(all);
  assert.deepEqual([floors.flat().length, new Set(floors.flat().map((x) => x.key)).size], [60, 60]);
  floors.forEach((floor, i) => { for (const x of seating(floor)) if (x) assert.ok(x.team === TEAMS[i] && floor.includes(x)); });
});

test('the longest wait is first, and what is over latest first', () => {
  const old = w('needs_you', { since: ago(500) }), young = w('needs_you', { since: ago(5) }), unknown = w('needs_you', { since: null });
  const first = w('done', { ended: ago(600) }), last = w('done', { ended: ago(10) });
  assert.deepEqual(keys(inOrder([young, first, unknown, last, old])), keys([old, young, unknown, last, first]));
});

test('words are cut between words', () => {
  assert.equal(clip('Send the offers', 40), 'Send the offers');
  assert.equal(clip('Send the offers, and then wait', 18), 'Send the offers…');
  assert.equal(clip('  two\n lines ', 40), 'two lines');
  assert.ok(clip('x'.repeat(300), 50).length <= 50);
  assert.equal(clip('Going through page 3 of the notes', 28), 'Going through page 3…', 'no "of the" that nothing follows');
  assert.ok(clip('of the and to be continued here', 11).length > 1, 'but never nothing at all');
  assert.equal(plain('The bread is missing.'), 'The bread is missing');
  assert.equal(plain('Reading the menu code of the site.', 24), 'Reading the menu code…');
});

test('what is said aloud of the whole building', () => {
  assert.equal(buildingWords([w('running'), w('needs_you'), w('queued')]), '1 needs you, 1 working');
  assert.equal(buildingWords([w('done')]), 'Nobody is at work');
});

test('of a long rule the first sentence is enough', () => {
  assert.equal(gist('Only bug fixes go live until the launch (set Nov 25). No feature or design is merged, deployed or switched on; held pull requests stay drafts.'), 'Only bug fixes go live until the launch (set Nov 25)');
  assert.equal(gist('Nobody pays before 1.5 million people came'), 'Nobody pays before 1.5 million people came');
  // An abbreviation is no end of a sentence.
  assert.equal(gist('Only bug fixes, e.g. typos and dead links, go live. No feature does.'), 'Only bug fixes, e.g. typos and dead links, go live');
  assert.equal(gist('Nothing for the U.S. market before May.'), 'Nothing for the U.S. market before May');
  assert.equal(gist('Is this one live already? Éclair says that nobody is to touch it before May.'), 'Is this one live already?');
  assert.equal(gist('Everything waits for Dr. Smith to approve it.'), 'Everything waits for Dr. Smith to approve it');
  assert.ok(gist(`${'word '.repeat(60)}end.`).length <= 110);
});
