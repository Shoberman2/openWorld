// What Operations has, one line each: what it says and where its button leads. Made-up businesses.
import assert from 'node:assert/strict';
import test from 'node:test';
import { NO_STUDIO, type StudioAsk, type StudioBusiness, type StudioFeed, type StudioWork } from '../../../shared/studio.ts';
import { lineOf } from './lines.ts';

const NOW = Date.parse('2026-12-24T12:00:00Z'), hoursAgo = (n: number) => new Date(NOW - n * 3_600_000).toISOString();
const business = (id: string): StudioBusiness => ({ id, name: id[0].toUpperCase() + id.slice(1), company: 'main', tier: 'active', paused: false, about: null, hold: null, site: null, repo: null, counts: { running: 0, needs_you: 0, failed: 0, queued: 0, done: 0 } });
const question = (id: string, more: Partial<StudioAsk> = {}): StudioAsk => ({ id, business: 'bakery', work: null, title: `Question ${id}?`, askedAt: hoursAgo(2), until: null, ...more });
const work = (id: string, more: Partial<StudioWork> = {}): StudioWork => ({ id, business: 'bakery', team: 'product', title: `Work ${id}`, state: 'running', by: 'agent', who: 'Claude Opus', since: hoursAgo(1), ended: null, note: null, thread: null, ask: null, ...more });

test('a question, a piece of work and the questions that only start the next work are one line each', (ctx) => {
  ctx.mock.timers.enable({ apis: ['Date'], now: NOW });
  const start = (id: string, of: string) => question(id, { business: of, starts: true });
  const feed: StudioFeed = { ...NO_STUDIO, state: 'on', businesses: ['bakery', 'travel', 'garden', 'harbor'].map(business),
    asks: [question('a1'), question('a2', { business: null, until: '2026-12-24T17:00:00Z', work: 't4' }), start('s1', 'travel'), start('s2', 'bakery'), start('s3', 'garden'), start('s4', 'harbor')],
    work: [work('t1'), work('t2', { state: 'failed', note: 'The key ran out', ended: hoursAgo(3), since: null }), work('t3', { state: 'needs_you', by: 'you' }), work('t4', { state: 'needs_you', business: null }),
      work('act-1', { state: 'done', who: 'GitHub', link: 'https://example.com/pull/7', ended: hoursAgo(1) }), work('act-2', { state: 'done', who: 'A bot', ended: hoursAgo(1) })] };
  const say = (key: string) => { const l = lineOf(feed, key); return l && [l.standing, l.name, l.sub, l.when, l.label, l.place ?? l.href]; };
  assert.deepEqual(say('ask a1'), ['ask', 'Question a1?', 'Bakery · Asked 2 h ago', '', 'Answer in Operations', { ask: 'a1' }]);
  assert.match(String(say('ask a2')![2]), /^Operations · Answer by /);
  assert.deepEqual(say('starts all'), ['ask', 'Start the next work on 4 businesses?', 'Travel, Bakery, Garden and 1 more', '', 'Answer in Operations', { page: 'home' }]);
  assert.deepEqual(say('work t1'), ['work', 'Work t1', 'Bakery · Product · Claude Opus', '1 h', 'Open in Operations', { work: 't1' }]);
  assert.deepEqual(say('work t2'), ['error', 'Work t2', 'Bakery · Product · The key ran out', '3 h ago', 'Open in Operations', { work: 't2' }]);
  // What waits for you is answered: on the page of its question, or on its own where there is none.
  assert.deepEqual([say('work t3')!.slice(4), say('work t4')!.slice(4)], [['Answer in Operations', { work: 't3' }], ['Answer in Operations', { ask: 'a2' }]]);
  // What another program did has a page on the web, or none.
  assert.deepEqual([say('work act-1')!.slice(4), say('work act-2')!.slice(4)], [['See it on GitHub', 'https://example.com/pull/7'], ['Open in Operations', { business: 'bakery' }]]);
  assert.deepEqual(['ask nobody', 'work nobody', 'line bakery x', ''].map((key) => lineOf(feed, key)), [null, null, null, null]);
  assert.equal(lineOf(NO_STUDIO, 'starts all'), null);
});
