// What the bot in the corner of the city says to Operations and has from it, with a small one that is made up (studio-fixture.ts).
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test, type TestContext } from 'node:test';
import { NO_STUDIO, type StudioAsk, type StudioBusiness, type StudioFeed, type StudioWork } from '../shared/studio.ts';
import { engine, putKey, says } from './studio-fixture.ts';
import { Unanswered } from '../shared/botMind.ts';
import { opsFor, opsRows } from './studio-talk.ts';

const home = mkdtempSync(join(tmpdir(), 'ow-studio-talk-'));
putKey(home);
after(() => rmSync(home, { recursive: true, force: true }));
const how = (once = 'message-0001', signal = new AbortController().signal) => ({ once, signal }), on = new AbortController().signal;
async function open(ctx: TestContext, answers: Parameters<typeof engine>[0], place: unknown = {}, feed: StudioFeed = NO_STUDIO) {
  const ops = await engine(answers), state = { hidden: false, heard: 0 };
  ctx.after(() => ops.stop());
  return { ops, state, talk: opsFor({ home, port: ops.port }, { feed: () => feed, hidden: () => state.hidden, heard: () => { state.heard++; }, resend: [5, 10, 20] }, place), sent: () => ops.asked.filter((a) => a.method === 'POST').map((a) => [a.path, a.body]) };
}

test('it is said word for word, from where you are, and a button works there and tells what is left', async (ctx) => {
  const confirm = (n: number, label: string) => ({ action: 'project.pause', params: { id: 'bakery' }, label, n }), reply = { id: 'c_2', reply: 'I can pause it.', did: [], confirm: [confirm(0, 'Pause Bakery'), confirm(1, 'Pause them all'), { action: 'open', params: { page: 'replies', project: 'bakery' }, label: 'Open the replies', n: 2 }, { action: 'say', params: { text: 'No, leave it' }, label: 'Leave it', n: 3 }], work: [{ id: 't_1', title: 'Look at the oven' }], open: { project: 'bakery' } };
  const { state, talk, sent, ops } = await open(ctx, { 'POST /api/chat': says(reply), 'POST /api/chat/press': says({ ok: true, message: 'Bakery is paused', work: [] }), 'GET /api/chat': says({ messages: [{ id: 'c_1', from: 'studio', text: 'Older', confirm: [confirm(0, 'Another')] }, { ...reply, from: 'studio', text: reply.reply, confirm: [confirm(1, 'Pause them all')] }] }) },
    { business: 'bakery', work: 't_run', ask: 'a_1', page: 'floors', later: 'hunter2' });
  // (The question in view is not told: a bare yes would answer it there.)
  assert.deepEqual(talk.place, { business: 'bakery', work: 't_run' });
  const line = await talk.say('pause  it', how('message-0007'));
  assert.deepEqual({ ...line, at: '' }, { id: 'c_2', from: 'studio', at: '', text: 'I can pause it.', did: [], work: [{ id: 't_1', title: 'Look at the oven' }], open: { business: 'bakery' },
    buttons: [{ n: 0, label: 'Pause Bakery' }, { n: 1, label: 'Pause them all' }, { n: 2, label: 'Open the replies', open: { business: 'bakery', page: 'replies' } }, { n: 3, label: 'Leave it', say: 'No, leave it' }] });
  const done = await talk.press('c_2', 0, talk.place, on), view = { page: 'project', project: 'bakery', task: 't_run' };
  assert.deepEqual(done, { ok: true, say: 'Bakery is paused', left: [{ n: 1, label: 'Pause them all' }] });
  // (Said from the first page of it, so to say, with this business in view: every other one can be asked about as well.)
  assert.deepEqual(sent(), [['/api/chat', { text: 'pause  it', app: 'openworld', view: { ...view, page: 'floors' }, request: 'message-0007' }], ['/api/chat/press', { id: 'c_2', n: 0, app: 'openworld', view }]]);
  assert.deepEqual([state.heard, ops.paths('GET /api/chat')], [2, ['GET /api/chat?limit=20']]);
  // Something else was said here meanwhile: whoever looks from another place has left this one, and that ends its buttons. What was said last there is known from that.
  assert.equal(await talk.moved(), 'c_2'); assert.deepEqual(ops.paths('app=openworld-city'), ['GET /api/chat?limit=1&app=openworld-city']);
  // Nothing goes there while private projects are hidden, and no press after a stop.
  state.hidden = true; assert.equal(await talk.moved(), null); state.hidden = false; assert.equal(ops.paths('app=openworld-city').length, 1);
  assert.deepEqual([(await talk.press('c_2', 1, talk.place, AbortSignal.abort())).ok, sent().length], [false, 2]);
});

test('what was said last there is known, or that nobody can tell', async (ctx) => {
  const { ops, talk } = await open(ctx, {});
  for (const [messages, last] of [[[], ''], [[{ id: 'c_1', from: 'studio' }, { id: 'c_2', from: 'you' }], 'c_2'], [[{ id: '../x' }], ''], [undefined, ''], ['c_1', '']] as const) { ops.answers['GET /api/chat'] = says({ messages }); assert.equal(await talk.moved(), last, JSON.stringify(messages)); }
  for (const turn of [says({ error: 'No' }, 500), says({ error: 'Sign in first' }, 401), (res) => { res.destroy(); }] satisfies Parameters<typeof engine>[0][string][]) { ops.answers['GET /api/chat'] = turn; assert.equal(await talk.moved(), null); }
});

test('a button is pressed on the screen it was shown on', async (ctx) => {
  const { talk, sent } = await open(ctx, { 'POST /api/chat': says({ id: 'c_2', reply: 'Shall I?', confirm: [{ action: 'x', label: 'Do it', n: 0 }] }), 'POST /api/chat/press': says({ ok: true, message: 'Done' }) }, { business: 'bakery' });
  const { id } = await talk.say('pause it', how()), later = opsFor({ home, port: 1 }, { feed: () => NO_STUDIO, hidden: () => false, heard: () => { /* Nobody. */ }, resend: [] }, {});
  assert.deepEqual(later.place, {});
  await talk.press(id, 0, talk.place, on);
  assert.deepEqual(sent().map(([, body]) => (body as { view: unknown }).view), Array(2).fill({ page: 'project', project: 'bakery' }));
});

test('what does not work is said in its words, and what nobody knows is said to be so', async (ctx) => {
  const { ops, state, talk, sent } = await open(ctx, { 'POST /api/chat': says({ error: 'Say something first' }, 400), 'POST /api/chat/press': says({ error: 'That button has ended. Ask me again.' }, 409) });
  await assert.rejects(talk.say('', how()), /^Error: Say something first$/);
  assert.deepEqual(await talk.press('c_1', 0, {}, on), { ok: false, say: 'That button has ended. Ask me again.', left: [] });
  ops.answers['POST /api/chat'] = says({ fine: true }); await assert.rejects(talk.say('x', how()), /does not know/);
  ops.answers['POST /api/chat/press'] = (res) => { res.destroy(); };
  assert.deepEqual(await talk.press('c_1', 0, {}, on), { ok: false, unsure: true, say: 'Operations did not say whether that went through. Look there before you try again.', left: [] });
  ops.answers['POST /api/chat/press'] = says({ ok: false, message: 'It is paused already' }); assert.deepEqual(await talk.press('c_1', 0, {}, on), { ok: false, say: 'It is paused already', left: [] });
  // Private projects were hidden right after a button was pressed: then it is not pressed there.
  ops.asked.length = 0; state.hidden = true; assert.equal((await talk.press('c_1', 0, {}, on)).ok, false); assert.deepEqual(sent(), []);
});

test('a message that did not get through is sent again under the same number, and no other one ever is', async (ctx) => {
  let away = 2;
  const { ops, state, talk } = await open(ctx, { 'POST /api/chat': (res, asked, req) => { if (away-- > 0) return res.destroy(); return says({ id: 'c_1', reply: 'Here again.' })(res, asked, req); } }), sent = () => ops.asked.filter((a) => a.path === '/api/chat').map((a) => a.body!.request);
  assert.equal((await talk.say('what failed', how('message-0002'))).text, 'Here again.');
  assert.deepEqual(sent(), ['message-0002', 'message-0002', 'message-0002']);
  // It answered: that is that, whatever it said.
  ops.asked.length = 0; for (const status of [400, 409]) { ops.answers['POST /api/chat'] = says({ error: 'No' }, status); await assert.rejects(talk.say('x', how()), /^Error: No$/); } assert.equal(sent().length, 2);
  // Something broke there. That is an answer as well: it can have been done, and nobody waits for more of it.
  ops.asked.length = 0; for (const status of [500, 502, 503]) { ops.answers['POST /api/chat'] = says({ error: 'No' }, status); await assert.rejects(talk.say('x', how()), /^Error: Something broke in Operations\. Look there before you try again\.$/); } assert.equal(sent().length, 3);
  // It never does: after a few times it is left, and said to be so. Once it was stopped or is hidden it is not sent again.
  ops.asked.length = 0; ops.answers['POST /api/chat'] = (res) => { res.destroy(); };
  await assert.rejects(talk.say('x', how('message-0003')), /Operations has not answered yet/); assert.deepEqual(sent(), Array(4).fill('message-0003'));
  // Stopped or hidden before it is out, it does not go out. While it waits to go out once more, it does not either.
  ops.asked.length = 0; await assert.rejects(talk.say('x', how('message-0004', AbortSignal.abort()))); state.hidden = true; await assert.rejects(talk.say('x', how('message-0005'))); state.hidden = false; assert.deepEqual(sent(), []);
  const stop = new AbortController(); ops.answers['POST /api/chat'] = (res) => { setTimeout(() => stop.abort(), 5); res.destroy(); };
  await assert.rejects(talk.say('x', how('message-0006', stop.signal))); assert.deepEqual(sent(), ['message-0006']);
  ops.asked.length = 0; ops.answers['POST /api/chat'] = (res) => { setTimeout(() => { state.hidden = true; }, 5); res.destroy(); };
  await assert.rejects(talk.say('x', how('message-0007'))); assert.deepEqual(sent(), ['message-0007']);
});

test('it is told whether an answer can still come there: only when a message went out and nothing came back', async (ctx) => {
  const { ops, state, talk } = await open(ctx, {}), fails = async (once: string) => talk.say('x', how(once)).then(() => 'answered', (e) => (e instanceof Unanswered ? 'open' : 'over')), cut: Parameters<typeof engine>[0][string] = (res) => { res.destroy(); };
  for (const status of [400, 401, 404, 409, 500, 503]) { ops.answers['POST /api/chat'] = says({ error: 'No' }, status); assert.equal(await fails(`message-0${status}`), 'over', String(status)); }
  // It said something that is no line of a talk: that was its answer.
  ops.answers['POST /api/chat'] = says({ fine: true }); assert.equal(await fails('message-0001'), 'over');
  ops.answers['POST /api/chat'] = cut; assert.equal(await fails('message-0002'), 'open');
  // The first try was cut, and the next ones were told that it is still at that, or were left because it was hidden meanwhile.
  let tries = 0; ops.answers['POST /api/chat'] = (res, asked, req) => (tries++ ? says({ error: 'Still working on that' }, 409)(res, asked, req) : res.destroy()); assert.equal(await fails('message-0003'), 'open');
  ops.answers['POST /api/chat'] = (res) => { setTimeout(() => { state.hidden = true; }, 2); res.destroy(); }; assert.equal(await fails('message-0004'), 'open');
  // It never went out: hidden before that, or nobody is there.
  assert.equal(await fails('message-0005'), 'over'); state.hidden = false;
  await ops.stop(); assert.equal(await fails('message-0006'), 'over');
});

test('what waits, runs, failed and was done there, each once and what needs you first', () => {
  const work = (id: string, state: StudioWork['state'], more: Partial<StudioWork> = {}): StudioWork => ({ id, business: 'bakery', team: 'sales', title: `Do ${id}`, state, by: 'agent', who: null, since: '2026-12-24T09:00:00Z', ended: state === 'done' || state === 'failed' ? '2026-12-24T10:00:00Z' : null, note: null, thread: null, ask: null, ...more });
  const asks = [{ id: 'a_1', business: 'bakery', work: 't_wait', title: 'Buy flour?', askedAt: '2026-12-24T08:00:00Z' }, { id: 'a_2', business: 'travel', work: null, title: 'Book it?', askedAt: '2026-12-24T09:00:00Z' }] as StudioAsk[];
  const feed: StudioFeed = { ...NO_STUDIO, state: 'on', asks, businesses: [{ id: 'bakery', name: 'Bakery', repo: 'sam/corner-bakery' }, { id: 'travel', name: 'Travel Site', repo: null }] as StudioBusiness[],
    work: [work('t_done', 'done'), work('t_old', 'done', { ended: '2026-12-23T10:00:00Z' }), work('t_run', 'running'), work('t_seen', 'running', { thread: 'thread-1' }), work('t_wait', 'needs_you'), work('t_list', 'needs_you', { by: 'you' }), work('t_bad', 'failed', { business: 'travel', thread: 'thread-2' }), work('t_next', 'queued')] };
  const keys = (...of: [Parameters<typeof opsRows>[1], string?, number?]) => opsRows(feed, ...of).map((r) => r.key);
  // (One that runs in a session here is told as that session. That it failed is only known there.)
  assert.deepEqual(keys('all'), ['ask a_2', 'work t_list', 'ask a_1', 'work t_bad', 'work t_run', 'work t_next']);
  assert.deepEqual([keys('ask'), keys('work'), keys('error'), keys('queued')], [['ask a_2', 'work t_list', 'ask a_1'], ['work t_run'], ['work t_bad'], ['work t_next']]);
  assert.deepEqual([keys('done'), keys('done', undefined, Date.parse('2026-12-24T00:00:00Z'))], [['work t_done', 'work t_old'], ['work t_done']]);
  assert.deepEqual([keys('ask', 'travel site'), keys('error', 'Travel Site'), keys('ask', 'Corner Bakery'), keys('ask', 'Nobody knows this')], [['ask a_2'], ['work t_bad'], ['work t_list', 'ask a_1'], []]);
  // Questions that only start the next work of a business each are one thing, and in one business it is its own.
  const start = (id: string, of: string, askedAt: string) => ({ id, business: of, work: null, title: `Start 2 pieces of work for ${of}?`, askedAt, starts: true as const }), many = { ...feed, asks: [...asks, start('a_s1', 'bakery', '2026-12-24T08:30:00Z'), start('a_s2', 'travel', '2026-12-24T08:40:00Z')] as StudioAsk[] };
  assert.deepEqual(opsRows(many, 'ask').map((r) => [r.key, r.title]), [['ask a_2', 'Book it?'], ['work t_list', 'Do t_list'], ['starts all', 'Start the next work on 2 businesses?'], ['ask a_1', 'Buy flour?']]);
  assert.deepEqual([opsRows(many, 'ask', 'Travel Site').map((r) => r.key), opsRows({ ...many, asks: many.asks.slice(0, 3) }, 'ask').map((r) => r.key)], [['ask a_2', 'ask a_s2'], ['ask a_2', 'work t_list', 'ask a_s1', 'ask a_1']]);
  assert.deepEqual(opsRows(many, 'work').map((r) => r.key), ['work t_run']);
});
