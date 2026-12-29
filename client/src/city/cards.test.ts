import assert from 'node:assert/strict';
import test from 'node:test';
import type { StudioState } from '../../../shared/studio.ts';
import { counts, type DeskWork } from '../floors/people.ts';
import { brief, cardHtml, cardOf, tagHtml, type Card, type CardFacts } from './cards.ts';

const NOW = new Date('2026-12-24T15:00:00Z'), ago = (min: number) => new Date(+NOW - min * 60_000).toISOString();
const w = (key: string, state: StudioState, title: string, min = 30, more: Partial<DeskWork> = {}): DeskWork =>
  ({ key, team: 'engineering', state, title, who: 'Claude Code', provider: 'claude', model: null, since: ago(min), ended: null, note: '', ...more });
const card = (work: DeskWork[], more: Partial<CardFacts> = {}) => cardOf({ name: 'Bakery', work, counts: counts(work), ...more });

test('a title leaves out the name that stands over it, and nothing else', () => {
  assert.equal(brief('Publish this for Bakery? Show the prices', 'Bakery'), 'Publish this? Show the prices');
  assert.equal(brief('Publish this fix for Bakery (Bread Finder)? Show the prices', 'Bakery'), 'Publish this fix? Show the prices');
  assert.equal(brief('Start this for Bakery: Bake a rye loaf?', 'Bakery'), 'Start this: Bake a rye loaf?');
  assert.equal(brief('Sell "Ten Loaves" for $5, for Bakery?', 'Bakery'), 'Sell "Ten Loaves" for $5?');
  assert.equal(brief('Let anybody order at Bakery', 'Bakery'), 'Let anybody order');
  // In the middle of a sentence it belongs there.
  assert.equal(brief('Look for Bakery owners in town', 'Bakery'), 'Look for Bakery owners in town');
  assert.equal(brief('Write to Bakery’s regulars', 'Bakery'), 'Write to Bakery’s regulars');
  assert.equal(brief('Bakery', 'Bakery'), 'Bakery');
  assert.equal(brief('A list for C++ (old)?', 'C++ (old)'), 'A list?');
  assert.equal(brief('  Two   words ', ''), 'Two words');
});

test('what is being done is said by its title, and how many more there are', () => {
  const one = card([w('a', 'running', 'Write the menu')]);
  assert.deepEqual(one.lines, [{ state: 'running', text: 'Write the menu' }]);
  assert.equal(one.state, 'running');
  assert.deepEqual(card([w('a', 'running', 'Write the menu', 30), w('b', 'running', 'Take the photos', 5), w('c', 'running', 'Order flour', 50)]).lines, [{ state: 'running', text: 'Take the photos', more: 2 }]);
});

test('who needs you comes first. What it is about is said where nothing is being done, else what that is', () => {
  const asks = [w('x', 'needs_you', 'Publish this for Bakery? Show the prices', 10), w('y', 'needs_you', 'Buy a second oven?', 90)];
  assert.deepEqual(card(asks).lines, [{ state: 'needs_you', sum: true, text: '2 need you', about: 'Buy a second oven?' }]);
  assert.deepEqual(card([asks[0]]).lines, [{ state: 'needs_you', sum: true, text: 'Needs you', about: 'Publish this? Show the prices' }]);
  assert.deepEqual(card([...asks, w('a', 'running', 'Write the menu')]).lines, [{ state: 'needs_you', sum: true, text: '2 need you' }, { state: 'running', text: 'Write the menu' }]);
  assert.equal(card([...asks, w('a', 'running', 'Write the menu')]).state, 'needs_you');
});

test('a question with a day it has to be answered by comes before the others', () => {
  const asks = [w('x', 'needs_you', 'Buy a second oven?', 90), w('y', 'needs_you', 'Send the application?', 10), w('z', 'needs_you', 'Rent the stand?', 20)];
  const day: Record<string, string> = { y: '2027-01-08T00:00:00Z', z: '2027-02-01T00:00:00Z' };
  assert.equal(card(asks, { until: (x) => day[x.key] }).lines[0].about, 'Send the application?');
});

test('what failed is said, also beside what needs you', () => {
  assert.deepEqual(card([w('f', 'failed', 'Count the orders')]).lines, [{ state: 'failed', sum: true, text: 'Failed', about: 'Count the orders' }]);
  assert.deepEqual(card([w('f', 'failed', 'Count the orders', 90, { ended: ago(60) }), w('g', 'failed', 'Print the labels', 80, { ended: ago(5) })]).lines, [{ state: 'failed', sum: true, text: '2 failed', about: 'Print the labels' }]);
  assert.deepEqual(card([w('f', 'failed', 'Count the orders'), w('x', 'needs_you', 'Buy a second oven?')]).lines, [{ state: 'needs_you', sum: true, text: '1 needs you, 1 failed', about: 'Buy a second oven?' }]);
});

test('it goes on with what it speaks of, whatever else begins or ends there', () => {
  const menu = w('a', 'running', 'Write the menu', 30), photos = w('b', 'running', 'Take the photos', 5), oven = w('y', 'needs_you', 'Buy a second oven?', 90), older = w('z', 'needs_you', 'Rent the stand?', 500);
  let is: Card | undefined;
  const now = (...work: DeskWork[]) => (is = card(work, { was: is })).lines.map((l) => l.about ?? l.text);
  assert.deepEqual(now(menu), ['Write the menu']);
  assert.deepEqual(now(menu, photos), ['Write the menu']);
  assert.deepEqual(now(photos, menu), ['Write the menu']);
  // It is over: on to the other one.
  assert.deepEqual(now(photos, w('a', 'done', 'Write the menu')), ['Take the photos']);
  assert.deepEqual(now(photos, menu), ['Take the photos']);
  is = undefined;
  assert.deepEqual(now(oven), ['Buy a second oven?']);
  assert.deepEqual(now(older, oven), ['Buy a second oven?']);
  // The same words in another order are the same card.
  assert.equal(cardHtml('', 'Bakery', card([photos, menu, oven], { was: is })), cardHtml('', 'Bakery', card([oven, menu, photos], { was: is })));
});

test('without titles it counts: they are switched off, or nobody knows any', () => {
  const n = counts([w('a', 'running', ''), w('b', 'running', ''), w('x', 'needs_you', '')]);
  assert.deepEqual(cardOf({ name: 'Bakery', work: [], counts: n }).lines, [{ state: 'needs_you', sum: true, text: 'Needs you' }, { state: 'running', sum: true, text: '2 working' }]);
  assert.deepEqual(card([w('a', 'running', 'bakery')]).lines, [{ state: 'running', sum: true, text: 'Working' }]);
  // Nor does it say anything when it is written another way.
  const bread = [w('a', 'running', 'bread-shop')];
  assert.deepEqual(cardOf({ name: 'Bread Shop', work: bread, counts: counts(bread) }).lines, [{ state: 'running', sum: true, text: 'Working' }]);
  // What an app calls work that has no name is no title either, and one that has a name is told of first.
  for (const none of ['Subagent', 'New chat', 'task']) assert.deepEqual(card([w('a', 'running', none)]).lines, [{ state: 'running', sum: true, text: 'Working' }], none);
  assert.deepEqual(card([w('a', 'running', 'Subagent', 1), w('b', 'running', 'Write the menu', 90)]).lines, [{ state: 'running', text: 'Write the menu', more: 1 }]);
});

test('a building where nothing is going on has a word at most, and no card', () => {
  assert.deepEqual([card([]).lines, card([]).state, card([]).words], [[], '', '']);
  const next = card([w('q', 'queued', 'Bake a rye loaf'), w('r', 'queued', 'Order flour'), w('d', 'done', 'Write the menu')]);
  assert.deepEqual([next.lines, next.state, next.words], [[], '', '2 next']);
  assert.equal(card([], { finished: true }).words, 'Finished');
  assert.equal(card([w('a', 'running', 'Write the menu')], { finished: true }).words, '');
});

test('nothing of a title is read as HTML', () => {
  const html = cardHtml('<i class="pmark"></i>', 'Bread & <b>Co</b>', cardOf({ name: 'Bread & <b>Co</b>', work: [w('a', 'running', '<img src=x>'), w('b', 'running', 'Mix', 90)], counts: counts([w('a', 'running', ''), w('b', 'running', '')]) }));
  assert.match(html, /^<span class="wl-head"><i class="pmark"><\/i><b>Bread &amp; &lt;b&gt;Co&lt;\/b&gt;<\/b><\/span>/);
  assert.match(html, /<span>&lt;img src=x&gt;<\/span><em>\+1<\/em>/);
  assert.doesNotMatch(html, /<img/);
  assert.equal(tagHtml('', 'A & B', card([w('q', 'queued', 'Mix')]), true), '<b>A &amp; B</b><small>1 next</small>');
  assert.equal(tagHtml('', 'Bakery', card([w('a', 'running', 'Mix')])), '<b>Bakery</b><i class="so-dot running"></i>');
});
