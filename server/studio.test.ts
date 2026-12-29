// Operations through the routes of this server, with a small one that is made up (studio-fixture.ts): what a page gets, what only
// OpenWorld's own window may do, and that nothing of it is told while private projects are hidden.
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { test } from 'node:test';
import { reaches } from '../shared/botMind.ts';
import { NO_STUDIO } from '../shared/studio.ts';
import { SAY } from './studio-engine.ts';
import { day, halted, isHalted, nap, no, open, putKey, says, type engine, until, WINDOW } from './studio-fixture.ts';
import { studioNow } from './studio.ts';

const HUSH = no('Private projects are hidden.'), NOT_YOU = no('Only the window of the OpenWorld app opens Operations for you. Open it yourself, or use that window.');
/** All that there is to ask for: how it stands, and, from the window, that something of it comes up in Operations itself. */
const LOOK = '/api/studio', OPEN: [string, object] = ['/api/studio/open', { place: { work: 't_bad' }, app: 'ops' }], BOTH: [string, object?][] = [[LOOK], OPEN], TICKET = says({ ticket: 'ticket-hunter2-0123' });

test('without Operations nobody is asked for anything, and when it comes it is found', async (ctx) => {
  const { ops, home, go, feed, is, state, opened } = await open(ctx, { key: false });
  assert.deepEqual(await feed(), NO_STUDIO);
  const answers = await Promise.all(BOTH.map(([path, body]) => go(path, body)));
  assert.deepEqual([answers.map((a) => [a.status, a.body]), opened], [[[200, NO_STUDIO], [200, { ok: false, say: SAY.off }]], []]);
  await nap(300);
  assert.deepEqual([ops.asked, state.told], [[], []]);
  putKey(home); await is('on');
  assert.deepEqual([(await feed()).businesses.map((b) => b.name), state.told.length > 0], [['Bakery', 'Calendar'], true]);
  // And when it is taken off this computer, nothing of it stays.
  rmSync(home, { recursive: true }); await is('off');
  assert.deepEqual(await feed(), NO_STUDIO);
});

test('what a page gets: all of it at once, never kept, and with no folder and no key in it', async (ctx) => {
  const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((how) => ctx.mock.method(console, how, () => { /* Only counted. */ }));
  const { ops, go, feed, said, studio } = await open(ctx, { answers: { 'POST /api/ticket': says({ error: 'No page for hunter2' }, 404) } });
  const first = await feed();
  assert.deepEqual([first.state, first.yours, first.work.map((w) => [w.id, w.state, w.thread]), first.asks.map((a) => [a.id, a.title])], ['on', true, [['t_wait', 'needs_you', null], ['t_bad', 'failed', null], ['t_run', 'running', 'thread-1']], [['a_1', 'Question 7?'], ['a_see', 'Question 8?']]]);
  // (What a question says is read where it is answered, and no page shows it.)
  assert.doesNotMatch(JSON.stringify(first), /Yes starts it|Approve|Not now|pictures/);
  await until(() => studio && ops.paths('/api/projects/').length === 2, 'it asked where they are'); await until(async () => (await feed()).businesses[0].repo, 'it knows the repository');
  for (const [path, body] of BOTH) assert.equal((await go(path, body)).cache, 'no-store', path);
  // The folder is known in here, and only in here.
  assert.deepEqual((await studioNow()).places, [{ id: 'bakery', name: 'Bakery', folder: '/work/hunter2-folder', repo: 'sam/bakery' }, { id: 'calendar', name: 'Calendar', folder: null, repo: null }]);
  assert.doesNotMatch(said.join('\n'), /hunter2/); assert.ok(said.length >= 8);
  assert.deepEqual(logs.map((l) => l.mock.callCount()), [0, 0, 0, 0, 0]);
});

test('while private projects are hidden there is nothing, and nobody is asked', async (ctx) => {
  const { ops, state, studio, go, feed, is } = await open(ctx); await feed(); await until(() => ops.followers, 'it follows'); await until(() => ops.paths('/api/projects/').length === 2, 'it asked where they are'); await nap(50);
  state.told.length = 0; state.hidden = true; studio.turned();
  assert.deepEqual(state.told, ['studio:changed'], 'the pages are told at once'); await until(() => !ops.followers, 'it hung up'); await nap(150);
  ops.asked.length = 0;
  const answers = await Promise.all(BOTH.map(([path, body]) => go(path, body)));
  assert.deepEqual(answers.map((a) => [a.status, a.body]), [[200, NO_STUDIO], [403, HUSH]]);
  // (And whether it still is, is not asked all the time either.)
  let looks = 0; Object.defineProperty(state, 'hidden', { configurable: true, get: () => { looks++; return true; } });
  state.overview = halted(); const from = performance.now(); await nap(700); assert.deepEqual([ops.asked, state.told], [[], ['studio:changed']]); assert.ok(looks <= 3 * (1 + Math.ceil((performance.now() - from) / 250)), `${looks} times`);
  Object.defineProperty(state, 'hidden', { value: false, writable: true }); studio.turned(); await until(() => state.told.length > 1, 'they are told that it is back'); await is('on'); assert.ok(isHalted(await feed()));
});

test('hidden while the answer is made: then it is hidden, and what was done says no more than that', async (ctx) => {
  const { ops, state, go, studio, opened } = await open(ctx), hidden = (how: PropertyDescriptor) => { Object.defineProperty(state, 'hidden', { configurable: true, ...how }); }, shown = async () => { hidden({ value: false, writable: true }); studio.turned(); await nap(80); }, asked = async () => { const { status, body } = await go(...OPEN); assert.equal(state.hidden, true); return [status, body]; }; await go(LOOK);
  ops.answers['POST /api/ticket'] = (...all) => { state.hidden = true; TICKET(...all); };
  assert.deepEqual([await asked(), opened], [[403, HUSH], []], 'no page of a business comes up on a screen that others may see by now'); await shown();
  // Or right as it comes up: that is done then.
  ops.answers['POST /api/ticket'] = TICKET; hidden({ get: () => opened.length > 0 });
  assert.deepEqual([await asked(), opened.length], [[200, { ok: true, say: HUSH.say }], 1]); await shown();
  // The look itself as well: what comes back after it was hidden is for nobody, and nobody is asked for the rest of it.
  let from = Infinity; ops.answers['GET /api/overview'] = (...all) => { state.hidden = true; from = Math.min(from, ops.asked.length); says(day({ paused: true }))(...all); }; ops.change(); await until(() => state.hidden, 'it was hidden meanwhile'); await nap(400);
  assert.deepEqual([(await go(LOOK)).body, ops.asked.slice(from).map((a) => a.path), ops.followers], [NO_STUDIO, [], 0]);
});

test("only OpenWorld's own window has something come up, and nobody who does not know its key", async (ctx) => {
  const { ops, go, opened } = await open(ctx, { answers: { 'POST /api/ticket': TICKET } });
  assert.equal(process.env.OPENWORLD_WINDOW_KEY, undefined, 'no agent that is started from here gets it');
  const wrong: Record<string, string>[] = [{}, { 'x-openworld-window': '' }, { 'x-openworld-window': WINDOW.slice(0, -1) }, { 'x-openworld-window': `${WINDOW}x` }, { 'x-openworld-window': WINDOW.toUpperCase() }, { 'x-openworld-window': `${WINDOW}, ${WINDOW}` }, { authorization: `Bearer ${WINDOW}` }];
  for (const headers of wrong) {
    assert.equal((await go(LOOK, undefined, headers)).body.yours, false);
    assert.deepEqual(await go(...OPEN, headers), { status: 403, cache: 'no-store', body: NOT_YOU });
  }
  assert.deepEqual([ops.paths('POST'), opened], [[], []]);
  assert.equal((await go(LOOK)).body.yours, true); assert.deepEqual([(await go(...OPEN)).body, opened.length], [{ ok: true, say: 'It is open in your browser.' }, 1]);
});

test('without a key for it no page is the window, whatever it says', async (ctx) => {
  const { ops, go } = await open(ctx, { window: null });
  for (const said of ['', 'undefined', 'null', WINDOW]) { const headers = { 'x-openworld-window': said }; assert.equal((await go(LOOK, undefined, headers)).body.yours, false); assert.equal((await go(...OPEN, headers)).status, 403); }
  assert.deepEqual(ops.paths('POST'), []);
});

test('another computer gets nothing, with or without the key', async (ctx) => {
  const { ops, state, go } = await open(ctx); await go(LOOK); state.from = '192.168.1.20'; ops.asked.length = 0;
  for (const [path, body] of BOTH) { const a = await go(path, body); assert.deepEqual([a.status, a.cache, a.body.ok], [403, 'no-store', false], path); }
  assert.deepEqual(ops.paths().filter((p) => !/overview|events|health|tasks\?|projects|activity/.test(p)), []);
});

test('a page of Operations is opened signed in, by a link that no page of the city gets, and its app where that is all', async (ctx) => {
  const { ops, go, opened, said } = await open(ctx, { answers: { 'POST /api/ticket': TICKET } }), there = (place: unknown, app = 'ops') => go('/api/studio/open', { place, app });
  await go('/api/studio');
  assert.deepEqual((await there({ work: 't_run', business: 'bakery' })).body, { ok: true, say: 'It is open in your browser.' });
  assert.deepEqual(opened.pop(), [`http://127.0.0.1:${ops.port}/enter?ticket=ticket-hunter2-0123&to=${encodeURIComponent('/?work=t_run')}`]);
  assert.deepEqual([(await there({})).body, opened.pop(), (await there({}, 'mail')).body, opened.pop()], [{ ok: true, say: 'Operations is open.' }, ['-a', 'Operations'], { ok: true, say: 'Project mail is open.' }, ['-a', 'Project mail']]);
  assert.equal(ops.paths('POST /api/ticket').length, 1, 'its app needs no link');
  // What it is asked for is an id or one of its pages, and never an address.
  for (const [place, path] of [[{ ask: 'a_1' }, '/?ask=a_1'], [{ business: 'bakery' }, '/p/bakery'], [{ page: 'replies', business: 'bakery' }, '/mail/replies?from=bakery'], [{ page: 'replies' }, '/mail/replies'], [{ business: '../enter?x', work: '//evil.example', page: 'replies' }, '/mail/replies']] as const) { await there(place); assert.equal(decodeURIComponent(opened.pop()![0].split('&to=')[1]), path); }
  await there({ business: '../x', page: 'https://evil.example' }); assert.deepEqual(opened.pop(), ['-a', 'Operations']);
  // No ticket: nothing is opened.
  for (const odd of [says({ ticket: 'a b&to=//evil.example' }), says({}), says({ error: 'No' }, 500)]) { ops.answers['POST /api/ticket'] = odd; assert.equal((await there({ work: 't_run' })).body.ok, false); }
  assert.deepEqual(opened, []);
  assert.doesNotMatch(said.join(), /ticket/);
});

test('only a message from the window of OpenWorld is passed on, while Operations is there and may be seen', async (ctx) => {
  const { state, studio, go, is } = await open(ctx), from = (key?: string, address = '127.0.0.1') => studio.operations({ headers: key ? { 'x-openworld-window': key } : {}, socket: { remoteAddress: address } } as never, { business: 'bakery' });
  await go('/api/studio');
  const own = from(WINDOW); assert.ok(reaches(own)); assert.deepEqual(own.place, { business: 'bakery' });
  // Any other page on this computer hears of what it shows anyway, and has no way to say something there. Another computer hears of nothing.
  for (const look of [from(), from('something else')]) { assert.ok(look && !reaches(look)); assert.deepEqual(Object.keys(look).sort(), ['list', 'names']); assert.deepEqual(look.names(), ['Bakery', 'bakery', 'Calendar', 'calendar']); assert.deepEqual(look.list('ask', undefined, 0), own.list('ask', undefined, 0)); assert.ok(look.list('ask', undefined, 0).length > 0); }
  assert.deepEqual([from(WINDOW, '192.168.1.20'), from(undefined, '192.168.1.20')], [null, null]);
  state.hidden = true; assert.deepEqual([from(WINDOW), from()], [null, null]); state.hidden = false;
  state.overview = {}; studio.turned(); await is('away'); assert.deepEqual([from(WINDOW), from()], [null, null]);
});

const change = { id: 'git:1', kind: 'change', project: 'bakery', title: 'Show the prices', state: 'done', where: 'GitHub', started_at: new Date().toISOString(), ended_at: new Date().toISOString() };
test('what every AI tool did is asked for once in a while, and a Operations that does not know it is no trouble', async (ctx) => {
  const { ops, feed, is } = await open(ctx, { answers: { 'GET /api/activity': says({ acts: [change, { id: 'thread-7', kind: 'chat', project: 'calendar' }] }) } }), titles = async () => (await feed()).work.map((w) => w.title);
  await feed(); await until(async () => (await titles()).includes('Show the prices'), 'it is in the picture');
  assert.deepEqual([...(await studioNow()).whose!], [['thread-7', 'calendar']]);
  for (let i = 0; i < 4; i++) { ops.change(); await nap(80); }
  assert.deepEqual(ops.paths('activity'), ['GET /api/activity?hours=24'], 'not with every look');
  assert.ok((await titles()).includes('Show the prices'), 'and it stays');
  const old = await open(ctx, { pace: { acts: 30 } }); await old.feed(); await until(() => old.ops.paths('activity').length > 1, 'it was asked again'); await is('on');
  assert.deepEqual([(await old.feed()).state, (await old.feed()).work.some((w) => w.id.startsWith('act-'))], ['on', false]);
});

test('what every AI tool did stays when no answer comes, and nothing that stands in one ends the reading', async (ctx) => {
  const { ops, feed, is } = await open(ctx, { pace: { every: 80, acts: 60 }, answers: { 'GET /api/activity': says({ acts: [change] }) } }), there = async () => (await feed()).work.some((w) => w.title === 'Show the prices');
  /** (Asked again: then what it said the first time has been read.) */
  const twice = async (answer: Parameters<typeof engine>[0][string]) => { const times = () => ops.paths('/api/activity').length, from = times(); ops.answers['GET /api/activity'] = answer; await until(() => times() >= from + 2, 'it is asked again'); };
  await is('on'); await until(there, 'it is in the picture');
  // No answer is no news, and neither is one that went wrong there, or that is no answer to this.
  for (const odd of [says('hm', 500), ((res) => { res.destroy(); }) as typeof TICKET, says([]), says('<html>')]) { await twice(odd); assert.equal(await there(), true); }
  // Something in it that nobody has thought of ends nothing: it goes on being read.
  const strange = { toString: 1 };
  await twice(says({ acts: [{ id: strange, kind: strange, project: 'bakery', title: strange, state: strange, where: strange, started_at: strange }, strange] }));
  await twice(says({ acts: [change] })); await until(there, 'it is there again');
  // That it does not know the question is an answer.
  await twice(says({ error: 'Not found' }, 404)); assert.equal(await there(), false);
});
