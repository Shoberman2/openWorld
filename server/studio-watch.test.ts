// How this server keeps looking at Operations, with a small one that is made up (studio-fixture.ts): while it is away, when much
// changes at once, when the line breaks off, and when it answers something else than it did.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAY } from './studio-engine.ts';
import { business, card, day, halted, isHalted, nap, open, overview, question, says, until } from './studio-fixture.ts';
import { studioNow } from './studio.ts';

test('while it does not answer, what was last known is there, and it is looked at again by itself', async (ctx) => {
  const { ops, go, feed, is, state, opened } = await open(ctx), was = await feed();
  await until(async () => (await feed()).businesses[0].repo, 'it knows the repository'); const known = await feed(); state.told.length = 0;
  await ops.stop(); await is('away');
  assert.deepEqual({ ...await feed(), at: '' }, { ...known, state: 'away', at: '' }); assert.equal(was.state, 'on');
  await nap(200); assert.deepEqual(state.told, ['studio:changed'], 'said once');
  // Nothing is done meanwhile, and nobody is told that it was.
  assert.deepEqual([(await go('/api/studio/open', { place: { work: 't_bad' } })).body, opened], [{ ok: false, say: SAY.away }, []]);
  await ops.start(); await is('on'); assert.deepEqual(state.told, ['studio:changed', 'studio:changed']);
  // One miss is none: it can be busy.
  state.told.length = 0; let misses = 1; const answers = ops.answers['GET /api/overview']; ops.answers['GET /api/overview'] = (...all) => (misses-- > 0 ? says('', 500) : answers)(...all);
  ops.change(); await until(() => misses < 0, 'it was asked again'); await nap(100); assert.deepEqual([state.told, (await feed()).state], [[], 'on']);
});

test('when it goes away in the middle of a look, nothing that was known is lost', async (ctx) => {
  const { ops, state, feed, is } = await open(ctx), tasks = ops.answers['GET /api/tasks'], asked = () => ops.paths('GET /api/tasks?').length, waits = async () => (await feed()).work.some((w) => w.id === 't_wait'); await feed(); await until(async () => (await feed()).businesses[0].repo, 'it knows the repository'); state.told.length = 0;
  // The picture came, and the work that waits did not. Then it answers again.
  // (The same when something breaks there: that is no answer either.)
  let cut = 0, from = 0;
  for (const lost of [(...all: Parameters<typeof tasks>) => { all[0].destroy(); }, says({ error: 'Something broke' }, 500)]) { cut = 1; ops.answers['GET /api/tasks'] = (...all) => (cut-- > 0 ? lost : tasks)(...all); from = asked(); ops.change(); await until(() => asked() > from + 1, 'it was asked again'); await nap(60); assert.deepEqual([state.told, await waits()], [[], true]); }
  // Or it is gone: what waited is part of what was last known.
  ops.answers['GET /api/tasks'] = (res) => { res.destroy(); void ops.stop(); }; ops.change(); await is('away'); assert.equal(await waits(), true);
  // When it never tells that, the rest is there, with what waited before.
  const stands = async () => (await feed()).work.map((w) => `${w.id} ${w.state}`);
  ops.answers['GET /api/tasks'] = (res) => { res.destroy(); }; from = asked(); state.overview = day({ failures: [] }); await ops.start(); await is('on'); assert.ok(asked() >= from + 2, 'it was tried twice'); await until(async () => (await stands()).join() === 't_wait needs_you,t_run running', 'the rest is there');
  // As soon as the rest says that it runs, or that nothing of that business waits, it does not wait any more.
  state.overview = day({ failures: [], running: [card('t_run'), card('t_wait')] }); ops.change(); await until(async () => (await stands()).join() === 't_run running,t_wait running', 'it runs');
  ops.answers['GET /api/tasks'] = tasks; state.overview = day(); await until(waits, 'and all of it again');
  // A Operations that does not know the question has nothing of it.
  ops.answers['GET /api/tasks'] = says({ error: 'Not found' }, 404); ops.change(); await until(async () => !await waits(), 'there is none'); assert.deepEqual((await feed()).work.map((w) => w.id), ['t_bad', 't_run']);
});

test('many changes at once are one look, and only what a page would see is told', async (ctx) => {
  const { ops, state, feed } = await open(ctx, { pace: { every: 5000, burst: 150 } });
  await feed(); await until(() => ops.followers && ops.paths('/api/projects/').length === 2, 'it follows'); await nap(200);
  const looks = () => ops.paths('GET /api/overview').length, before = looks(); state.told.length = 0;
  // Nothing in it is different, whatever was said.
  const began = performance.now(); for (let i = 0; i < 40; i++) { ops.change(); await nap(5); }
  await nap(400); const same = looks() - before, took = performance.now() - began;
  assert.ok(same >= 1 && same <= 1 + Math.ceil(took / 150), `${same} looks for 40 changes, at one in 150 ms, in ${Math.round(took)} ms`); assert.ok(same < 20); assert.deepEqual(state.told, []);
  // The time of the look is no news either, and a business that is paused is.
  state.overview = day({ now: new Date(Date.now() + 5000).toISOString() }); ops.change(); await nap(300); assert.deepEqual(state.told, []);
  state.overview = day({ companies: [{ id: 'shops', name: 'Shops', projects: [business('bakery', 'Bakery', { paused: 1 })] }] });
  const from = performance.now(); ops.change(); await until(() => state.told.length, 'the pages are told'); assert.ok(performance.now() - from < 3000, 'long before the look every so often');
  assert.deepEqual([state.told, (await feed()).businesses.map((b) => [b.id, b.paused])], [['studio:changed'], [['bakery', true]]]);
});

test('a line that breaks off is taken up again, less and less often, and it is looked at all the while', async (ctx) => {
  let breaks = 0, holds = false;
  const { ops, state, feed } = await open(ctx, { answers: { 'GET /api/events': (res) => { res.writeHead(200, { 'content-type': 'text/event-stream' }); res.write('event: hello\ndata: {}\n\n'); if (!holds) { breaks++; setTimeout(() => res.destroy(), 5); } } } });
  await feed(); await nap(900); const tried = breaks;
  assert.ok(tried >= 2 && tried <= 6, `${tried} lines in a second that all broke off`);
  state.told.length = 0; state.overview = halted(); await until(() => state.told.length, 'it was seen without a line'); assert.ok(isHalted(await feed()));
  holds = true; const lines = () => ops.paths('/api/events').length, from = lines(); await until(() => lines() > from, 'the line is there again', 6000); const held = lines(); await nap(700); assert.equal(lines(), held, 'one that holds is not opened twice');
});

test('without a line it is looked at every so often', async (ctx) => {
  const { ops, state, feed } = await open(ctx, { pace: { again: 2000 }, answers: { 'GET /api/events': says({ error: 'Not found' }, 404) } });
  await feed(); await nap(150); state.overview = halted(); await until(async () => isHalted(await feed()), 'it was seen', 1500);
  const looks = () => ops.paths('GET /api/overview').length, before = looks(), began = performance.now(); await nap(1000); const more = looks() - before, took = performance.now() - began; assert.ok(more >= 1 && more <= 1 + Math.ceil(took / 250), `${more} looks in ${Math.round(took)} ms, at one in 250`);
});

test('an answer that is something else by now does no harm', async (ctx) => {
  const { ops, state, go, feed, is } = await open(ctx); await feed();
  // Pieces of it that nobody knows are left out.
  state.overview = day({ running: [card('t_new', { state: 'dreaming' }), card('t_ok', { department: 'legal' }), 7, null], needs_you: 'none', your_tasks: { x: 1 }, later: ['more'] }); state.tasks = { tasks: 'none' }; ops.change();
  await until(async () => (await feed()).work.some((w) => w.id === 't_ok'), 'it is read'); assert.deepEqual((await feed()).work.map((w) => [w.id, w.team]), [['t_bad', 'engineering'], ['t_ok', 'operations']]); assert.deepEqual((await feed()).asks, []);
  // Without the businesses it is no picture: the last one stays, and it counts as not answering.
  for (const odd of [{ fine: true }, { companies: 'x' }]) { const was = await feed(); state.overview = odd; ops.change(); await is('away'); assert.deepEqual((await feed()).businesses, was.businesses); state.overview = day(); await is('on'); }
  for (const odd of ['', '<html>', '[]', '{"companies":']) { ops.answers['GET /api/overview'] = says(odd); ops.change(); await is('away'); ops.answers['GET /api/overview'] = says(day()); await is('on'); }
  // The work that waits cannot be read: the rest is there.
  ops.answers['GET /api/tasks'] = says('', 500); state.told.length = 0; ops.change(); await until(async () => !(await feed()).work.some((w) => w.id === 't_wait'), 'it is read'); assert.equal((await feed()).state, 'on');
  assert.equal((await go('/api/studio')).body.asks.length, 2);
});

test('where a business is, is asked for once each and two at a time, and not at all when it is told', async (ctx) => {
  const many = Array.from({ length: 12 }, (_, i) => `shop-${i}`); let at = 0, most = 0, cut = true;
  // (The first two are cut off: they do not keep the others from being found.)
  const { ops, state, feed } = await open(ctx, { answers: Object.fromEntries(many.map((id, i) => [`GET /api/projects/${id}`, (res, one, req) => { most = Math.max(most, ++at); setTimeout(() => { at--; if (cut && i < 2) res.destroy(); else says({ project: { path: `/work/${id}`, repo: i === 3 ? null : `sam/${id}` } })(res, one, req); }, 10); }])) });
  const all = many.map((id, i) => business(id, `Shop ${i}`)), places = async () => (await studioNow()).places, found = async () => (await places()).filter((p) => p.folder).length, asked = () => many.map((id) => ops.paths().filter((p) => p === `GET /api/projects/${id}`).length);
  state.overview = overview(all); ops.change(); await until(async () => await found() === 10, 'the others are known'); cut = false; await until(async () => await found() === 12, 'every one is known'); assert.equal(most, 2);
  const once = asked(); for (let i = 0; i < 5; i++) { ops.change(); await nap(70); } assert.deepEqual([asked(), once.slice(2)], [once, Array(10).fill(1)]); assert.deepEqual((await places())[3], { id: 'shop-3', name: 'Shop 3', folder: '/work/shop-3', repo: null });
  // One that cannot be told is asked for again after a while, and only that one.
  state.overview = overview([...all, business('odd', 'Odd')]); ops.answers['GET /api/projects/odd'] = says({ error: 'Not now' }, 500); ops.change(); await until(() => ops.paths('/odd').length > 1, 'it is asked again'); assert.deepEqual(asked(), once);
  ops.answers['GET /api/projects/odd'] = says({ project: { path: '/work/odd', repo: 'https://github.com/sam/odd.git' } }); await until(async () => (await places()).at(-1)!.repo === 'sam/odd', 'it is known');
  // The picture has it itself.
  ops.asked.length = 0; state.overview = overview([business('told', 'Told', { path: '/work/told', repo: 'sam/told' })]); ops.change(); await until(async () => (await places())[0].folder === '/work/told', 'it is taken from there'); assert.deepEqual([ops.paths('/api/projects/'), (await places()).length], [[], 1]);
  assert.doesNotMatch(JSON.stringify(await feed()), /\/work\//);
});
