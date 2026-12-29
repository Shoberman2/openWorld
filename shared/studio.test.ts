import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ago, at, spent } from '../client/src/design/words.ts';
import { NO_STUDIO, TEAMS, lively, niceName, standWords, standsAt, studioLink, teamOf, together, type StudioBusiness } from './studio.ts';

test('a business has one dot: what needs you comes before what failed, and that before what runs', () => {
  assert.equal(standsAt({ running: 3, failed: 1, needs_you: 1 }), 'needs_you');
  assert.equal(standsAt({ running: 3, failed: 1 }), 'failed');
  assert.equal(standsAt({ running: 3, done: 9, queued: 2 }), 'running');
  assert.equal(standsAt({ done: 9, queued: 2 }), '');
  assert.equal(standWords({ needs_you: 1, failed: 2, running: 3 }), '1 needs you, 2 failed, 3 working');
  assert.equal(standWords({ needs_you: 2 }), '2 need you');
  assert.equal(standWords({ done: 4 }), '');
});
test('several questions that only start the next work are one thing to do', () => {
  assert.deepEqual([together(0, 0), together(3, 0), together(3, 1), together(5, 3), together(4, 4)], [0, 3, 3, 3, 1]);
});
test('names go without what is in brackets behind them, and a name that is only that stays', () => {
  assert.equal(niceName('Bakery (Bread Finder)'), 'Bakery');
  assert.equal(niceName('Travel Site'), 'Travel Site');
  assert.equal(niceName('(untitled)'), '(untitled)');
});
test('a parked business comes into view when something happens there', () => {
  const quiet: StudioBusiness = { id: 'x', name: 'X', company: 'c', tier: 'parked', paused: false, about: null, hold: null, site: null, repo: null, counts: { running: 0, needs_you: 0, failed: 0, queued: 0, done: 4 } };
  assert.equal(lively(quiet), false);
  assert.equal(lively({ ...quiet, counts: { ...quiet.counts, failed: 1 } }), true);
  assert.equal(lively({ ...quiet, tier: 'active' }), true);
});
test('a link leads to that one page of Operations, whatever is in the id', () => {
  assert.equal(studioLink({ work: 't_1' }), 'http://127.0.0.1:4477/?work=t_1');
  assert.equal(studioLink({ ask: 'a_1' }), 'http://127.0.0.1:4477/?ask=a_1');
  assert.equal(studioLink({ business: 'a/../b?c' }, 5000), 'http://127.0.0.1:5000/p/a%2F..%2Fb%3Fc');
  assert.equal(studioLink({}), 'http://127.0.0.1:4477/');
});
test('the team of a session is guessed from the words of its title, and a coder without any is an engineer', () => {
  const says: [string, string][] = [['Fix the apply button', 'engineering'], ['Reconcile the November invoices', 'finance'], ['Write a LinkedIn post for the launch', 'marketing'], ['Cold email 20 law firms', 'sales'],
    ['Answer the support tickets', 'support'], ['Redesign the settings page', 'product'], ['Nightly backup audit', 'operations'], ['hello', 'engineering'], ['', 'engineering']];
  for (const [title, team] of says) assert.equal(teamOf(title), team, title);
  for (const [, team] of says) assert.ok((TEAMS as readonly string[]).includes(team));
});
test('times read as they do in Operations', () => {
  const now = new Date('2026-12-24T17:30:00-05:00'), back = (min: number) => new Date(+now - min * 60_000).toISOString();
  assert.equal(ago(back(0.2), now), 'just now');
  assert.equal(ago(back(4), now), '4 min ago');
  assert.equal(ago(back(200), now), '3 h ago');
  assert.equal(ago(null, now), '');
  assert.equal(at('not a time', now), '');
  assert.equal(spent(back(125), null, +now), '2 h 5 min');
  assert.equal(spent(back(1500), null, +now), '1 day');
  assert.equal(spent(back(0), null, +now), 'just started');
});
test('without Operations there is nothing of it', () => assert.deepEqual([NO_STUDIO.state, NO_STUDIO.businesses.length, NO_STUDIO.yours], ['off', 0, false]));
