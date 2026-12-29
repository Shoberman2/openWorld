import assert from 'node:assert/strict';
import test from 'node:test';
import type { AgentInfo, LocalIdeActivity, LocalIdeRun } from '../../../shared/types.ts';
import { DemoFeed, SAMPLES, sampleOf } from './demoFeed.ts';
import { allWork, mark, notTakenUp, savedIdentity, stillWaiting, summary, twin, workItems } from './items.ts';
import { SavedRuns } from './savedRuns.ts';

const [A, B] = ['8a02819a-4187-49d2-bd92-b18cdad839c7', '09852d70-9b77-4c38-b446-be37cad856e8'];
const run = (id: string, over: Partial<LocalIdeRun> = {}): LocalIdeRun => ({ id, residentId: `who-${id}`, projectId: 'p1', title: 'Fix the hidden thing', provider: 'codex', model: null, status: 'running', startedAt: '2026-12-22T10:00:00Z', finishedAt: null, ...over });
const thread = (id: string, threadId: string, over: Partial<LocalIdeRun> = {}) => run(id, { threadId, href: `localide://threads/sample0001/${threadId}`, ...over });
const feed = (active: LocalIdeRun[], recent: LocalIdeRun[] = []): LocalIdeActivity => ({ projects: [{ id: 'p1', name: 'Shop' }, { id: 'p2', name: 'Shopify' }], active, recent, inbox: [] });
const place = (r: LocalIdeRun) => ({ p1: 'Shop', p2: 'Shopify' })[r.projectId];

test('two threads with one title stay two, each with its own link', () => {
  const items = workItems(feed([thread('1', A), thread('2', B)]), [], place);
  assert.deepEqual(items.map((x) => x.source.open?.href.split('/').at(-1)).sort(), [B, A].sort());
  assert.deepEqual(items.map((x) => mark(x, items)).sort(), [A.slice(-4), B.slice(-4)].sort());
  assert.deepEqual(items.map((x) => x.title), ['Fix the hidden thing', 'Fix the hidden thing']);
});

test('a title is enough on the list, unless another there has the same one', () => {
  const alike = workItems(feed([thread('1', A), thread('2', B)]), [], place);
  assert.deepEqual(alike.map((x) => twin(x, alike)).sort(), [A.slice(-4), B.slice(-4)].sort());
  const apart = workItems(feed([thread('1', A), thread('2', B, { title: 'Fix another thing' })]), [], place);
  assert.deepEqual(apart.map((x) => twin(x, apart)), ['', '']);
  // Without a title its place on the list is the project's name, and two of one project look the same again.
  const bare = workItems(feed([thread('1', A, { title: '' }), thread('2', B)]), [], place);
  assert.deepEqual(bare.map((x) => twin(x, bare)), bare.map((x) => (x.title ? '' : A.slice(-4))));
});

test('one id in Local IDE and in T3 Code is two lines, each with the app that holds it', () => {
  const items = workItems(feed([thread('1', A), run('2', { sessionId: `t3code:${A}`, href: `t3code://threads/sample0001/${A}` }), run('3', { sessionId: `antigravity:${B}`, provider: 'Antigravity IDE' })]), [], place);
  assert.deepEqual(items.map((x) => [x.app, x.inside, x.source.open?.label]).sort(), [['Antigravity IDE', '', undefined], ['Codex', 'Local IDE', 'Open in Local IDE'], ['Codex', 'T3 Code', 'Open in T3 Code']]);
});

test('a session is listed once, as what it is doing now', () => {
  const items = workItems(feed([thread('2', A)], [thread('1', A, { status: 'completed', finishedAt: '2026-12-22T09:00:00Z' })]), [], place);
  assert.deepEqual(items.map((x) => [x.key, x.standing]), [[`thread ${A}`, 'work']]);
});

test('one that was cut off is not listed as finished', () => {
  const items = workItems(feed([], [thread('1', A, { status: 'interrupted', finishedAt: '2026-12-22T09:00:00Z' }), thread('2', B, { status: 'completed', finishedAt: '2026-12-22T08:00:00Z' })]), [], place);
  assert.deepEqual(items.map((x) => [x.standing, x.cut]), [['done', true], ['done', undefined]]);
});

test('a building shows its own work, and not that of one with a longer name', () => {
  const f = feed([thread('1', A), thread('2', B, { projectId: 'p2' })]);
  assert.deepEqual(workItems(f, [], place, 'Shop').map((x) => x.key), [`thread ${A}`]);
  assert.deepEqual(workItems(f, [], place, 'Shopify').map((x) => x.key), [`thread ${B}`]);
});

test('two projects of one name keep their own threads, told apart by as much of the id as it takes', () => {
  const [C, D] = ['thread:mcp:client:aaaa:0', 'thread:mcp:client:bbbb:0'];
  const twins = { ...feed([thread('1', C), thread('2', D, { projectId: 'p2' })]), projects: [{ id: 'p1', name: 'Shop' }, { id: 'p2', name: 'Shop' }] };
  const items = workItems(twins, [], () => 'Shop', 'Shop'), marks = items.map((x) => mark(x, items));
  assert.equal(items.length, 2);
  assert.ok(marks.every(Boolean) && new Set(marks).size === 2, marks.join());
});

test('work too old for the list is still found', () => {
  const done = Array.from({ length: 30 }, (_, i) => run(`d${i}`, { sessionId: `claude:${i}`, status: 'completed', finishedAt: `2026-12-22T08:00:${String(i).padStart(2, '0')}Z` }));
  assert.equal(workItems(feed([], done), [], place).length, 12);
  assert.ok(allWork(feed([], done), [], place).some((x) => x.key === 'session claude:0'));
});

test('hidden means none: nothing is left of a feed that is gone', () => {
  assert.deepEqual(workItems(null, [], place), []);
  assert.equal(summary([]), '');
});

test('who needs you comes first, and only the latest finished work stays', () => {
  const done = Array.from({ length: 30 }, (_, i) => run(`d${i}`, { sessionId: `claude:${i}`, status: 'completed', finishedAt: `2026-12-22T08:00:${String(i).padStart(2, '0')}Z` }));
  const native = { id: 'n1', repo: 'Shop', name: 'Ada', task: 'hidden', status: 'needs_input', startedAt: '2026-12-22T07:00:00Z', endedAt: null, provider: 'claude' } as unknown as AgentInfo;
  const items = workItems(feed([run('1', { sessionId: 'claude:x' }), run('2', { sessionId: 'claude:y', status: 'waiting' })], done), [native], place);
  assert.deepEqual(items.slice(0, 3).map((x) => x.standing), ['ask', 'ask', 'work']);
  assert.equal(items.length, 3 + 12);
  assert.equal(items[3].key, 'session claude:29');
  assert.equal(summary(items), '2 need you, 1 working');
});

test('work in line is on the list as that, after what is at work and before what is over, with its own way back', () => {
  const at = (id: string, n: number, over: Partial<LocalIdeRun> = {}) => run(id, { sessionId: `t3code:${A.slice(0, -1)}${n}`, href: `t3code://threads/sample0001/${A.slice(0, -1)}${n}`, ...over });
  const done = Array.from({ length: 30 }, (_, i) => run(`d${i}`, { sessionId: `claude:${i}`, status: i ? 'completed' : 'failed', finishedAt: `2026-12-22T11:00:${String(59 - i).padStart(2, '0')}Z` }));
  const f = feed([at('1', 1, { status: 'queued', doing: 'Running the tests' }), at('2', 2), at('3', 3, { status: 'waiting' }), at('4', 4, { status: 'queued', href: null })], done), items = workItems(f, [], place);
  assert.deepEqual(items.slice(0, 5).map((x) => x.standing), ['ask', 'work', 'queued', 'queued', 'error']);
  assert.equal(items.length, 4 + 12);
  assert.equal(summary(items), '1 needs you, 1 failed, 1 working, 2 queued'); assert.equal(summary(items.filter((x) => x.standing === 'queued')), '2 queued');
  const [linked, plain] = ['1', '4'].map((n) => items.find((x) => x.run?.id === n)!);
  assert.deepEqual([linked.step, linked.ended, linked.inside, linked.source.open?.label, linked.source.id], ['', false, 'T3 Code', 'Open in T3 Code', `${A.slice(0, -1)}1`]);
  assert.deepEqual([plain.source.open, plain.source.id], [undefined, `${A.slice(0, -1)}4`]); assert.match(plain.source.where, /Open T3 Code and find the thread/);
});

test('a run Agent Lab left is told by its project, and is there once when it was taken up in its own app', () => {
  const saved: AgentInfo = { id: 'n1', repo: 'Shop', name: 'Agent Nova', status: 'needs_input', startedAt: '2026-12-22T07:00:00Z', endedAt: null, openAt: '2026-12-22T07:30:00.000Z', provider: 'claude', sessionId: A, folder: 'workspaces/Shop-agents/n1' };
  const [item] = workItems(feed([]), [saved], place);
  assert.deepEqual([item.project, item.building, item.app, item.inside, item.standing, item.step, item.native, item.source.id, item.source.open], ['Shop', 'Shop', 'Claude Code', 'Agent Lab', 'ask', '', 'n1', A, undefined]);
  assert.match(item.source.where, /claude --resume/);
  assert.deepEqual(workItems(feed([]), [{ ...saved, status: 'stopped', endedAt: '2026-12-22T08:00:00Z' }], place).map((x) => [x.standing, x.at, x.ended]), [['done', '2026-12-22T08:00:00Z', true]]);
  const again = feed([run('1', { sessionId: `claude:${A}` })]);
  assert.deepEqual(notTakenUp([saved], again), []);
  assert.deepEqual(workItems(again, [saved], place).map((x) => x.key), [`session claude:${A}`]);
  // The same id in another app is another session.
  assert.equal(workItems(feed([run('1', { sessionId: `codex:${A}` })]), [saved], place).length, 2);
});

test('a saved question is asked once: by its session while that is there, and by nobody once it was gone on with', () => {
  const saved: AgentInfo = { id: 'n1', repo: 'Shop', name: 'Agent Nova', status: 'needs_input', startedAt: '2026-12-22T07:00:00.000Z', endedAt: null, openAt: '2026-12-22T07:30:00.000Z', provider: 'codex', sessionId: A, folder: null };
  const session = (over: Partial<LocalIdeRun>) => run('1', { sessionId: `codex:${A}`, ...over }), ended = (at: string) => feed([], [session({ status: 'completed', finishedAt: at })]);
  const seen = (f: LocalIdeActivity) => [workItems(f, [saved], place).map((x) => [x.key, x.standing]), stillWaiting([saved], f).length];
  const key = `session codex:${A}`;
  // Not in the feed: the saved run itself.
  assert.deepEqual(seen(feed([])), [[['openworld:n1', 'ask']], 1]);
  // Listed as finished: that says nobody works on it, not that somebody answered. That session is the one that waits.
  assert.deepEqual(seen(ended('2026-12-22T07:29:00.000Z')), [[[key, 'ask']], 1]);
  assert.equal(workItems(ended('2026-12-22T07:29:00.000Z'), [saved], place)[0].native, undefined);
  assert.deepEqual(seen(ended('2026-12-22T09:00:00.000Z')), [[[key, 'ask']], 1]);
  // Gone on with since: at work, or waiting for something of its own.
  assert.deepEqual(seen(feed([session({})])), [[[key, 'work']], 0]);
  assert.deepEqual(seen(feed([session({ status: 'waiting' })])), [[[key, 'ask']], 0]);
  // Once that is known it does not wait again when its session leaves the feed. What the server sent is not changed.
  const runs = new SavedRuns(new Map([[saved.id, saved]]), { hidden: () => false, ask: async () => [] });
  assert.equal(runs.follow(ended('2026-12-22T07:29:00.000Z')), false);
  assert.equal(stillWaiting(runs.runs.values(), feed([])).length, 1);
  // Used and finished again since it was last found to wait: whether that was an answer is asked, and not guessed.
  assert.equal(runs.follow(ended('2026-12-22T07:31:00.000Z')), true);
  assert.equal(stillWaiting(runs.runs.values(), feed([])).length, 1);
  assert.equal(runs.follow(feed([session({})])), false);
  assert.deepEqual(workItems(feed([]), runs.runs.values(), place).map((x) => [x.key, x.standing]), [['openworld:n1', 'done']]);
  // When that ends, whether it left a question open is to be asked.
  assert.equal(runs.follow(ended('2026-12-22T09:00:00.000Z')), true);
  assert.equal(saved.status, 'needs_input');
});

test('a saved run is the same one only with the same app, session, project and folder', () => {
  const saved: AgentInfo = { id: 'n1', repo: 'Shop', name: 'Agent Nova', status: 'done', startedAt: '2026-12-22T07:00:00.000Z', endedAt: null, openAt: null, provider: 'claude', sessionId: A, folder: 'workspaces/Shop-agents/n1' };
  const who = (over: Partial<AgentInfo>) => savedIdentity(workItems(null, [{ ...saved, ...over }], place)[0]);
  assert.equal(who({ status: 'stopped', name: 'Agent Vega' }), who({}));
  for (const over of [{ id: 'n2' }, { repo: 'Shopify' }, { provider: 'codex' }, { sessionId: B }, { sessionId: null }, { folder: null }, { folder: 'workspaces/Shop-agents/n2' }] as Partial<AgentInfo>[]) assert.notEqual(who(over), who({}), JSON.stringify(over));
});

test('saved runs: an answer from before hiding, for a page that is gone, or overtaken by a newer one is not taken in', async () => {
  const one = (id: string) => [{ id, repo: 'Shop' } as AgentInfo], open: ((list: AgentInfo[]) => void)[] = [];
  let hidden = false, there = true;
  const saved = new SavedRuns(new Map([['a', one('a')[0]]]), { hidden: () => hidden, ask: () => new Promise((ok) => { open.push(ok); }) }), ids = () => [...saved.runs.keys()].join();
  // Newest first, then the older one.
  const first = saved.read(), second = saved.read();
  open[1](one('new'));
  assert.equal(await second, true);
  open[0](one('old'));
  assert.equal(await first, true);
  assert.equal(ids(), 'new');
  // Asked for on a page that was left.
  const left = saved.read(() => there);
  there = false;
  open[2](one('left'));
  assert.deepEqual([await left, ids()], [false, 'new']);
  // Hidden while it was read: gone at once, and that answer is no good either when they are shown again before it comes.
  const late = saved.read(), later = saved.read();
  hidden = true;
  saved.forget();
  assert.equal(ids(), '');
  open[3](one('late'));
  assert.deepEqual([await late, ids()], [false, '']);
  hidden = false;
  open[4](one('later'));
  assert.deepEqual([await later, ids()], [false, '']);
  const again = saved.read();
  open[5](one('shown'));
  assert.deepEqual([await again, ids()], [true, 'shown']);
  // Hidden: it is not even asked for.
  hidden = true;
  assert.deepEqual([await saved.read(), open.length], [false, 6]);
  hidden = false;
  // No answer at all changes nothing, and is told from one that does not count.
  await assert.rejects(saved.read(undefined, 5), /late/);
  assert.equal(ids(), 'shown');
  // Hidden from the start: what was read before that is not kept.
  hidden = true;
  assert.equal(new SavedRuns(new Map([['a', one('a')[0]]]), { hidden: () => hidden, ask: async () => [] }).runs.size, 0);
});

test('a session that ended before the saved runs came is asked about once, without waiting for more news of it', async () => {
  const saved = (over: Partial<AgentInfo> = {}): AgentInfo => ({ id: 'n1', repo: 'Shop', name: 'Agent Nova', status: 'needs_input', startedAt: '2026-12-22T07:00:00.000Z', endedAt: null, openAt: '2026-12-22T07:30:00.000Z', provider: 'codex', sessionId: A, folder: null, ...over });
  const ended = (at: string) => feed([], [run('1', { sessionId: `codex:${A}`, status: 'completed', finishedAt: at })]), settle = () => new Promise((ok) => { setTimeout(ok, 2); });
  const open: { ok(list: AgentInfo[]): void; no(e: Error): void }[] = [];
  let hidden = false, now = ended('2026-12-22T07:31:00.000Z'), changed = 0;
  const runs = new SavedRuns(new Map(), { hidden: () => hidden, ask: () => new Promise((ok, no) => { open.push({ ok, no }); }) });
  const how = () => [...runs.runs.values()].map((a) => a.status).join(), catchUp = () => runs.catchUp(() => now, () => { changed++; });
  const first = runs.read();
  open[0].ok([saved()]);
  await first;
  // Whoever looks, and however often: one question, and its answer is what is known.
  for (let i = 0; i < 4; i++) catchUp();
  assert.deepEqual([open.length, how(), changed], [2, 'needs_input', 0]);
  open[1].ok([saved({ status: 'stopped', openAt: null })]);
  await settle();
  catchUp();
  assert.deepEqual([open.length, how(), changed], [2, 'stopped', 1]);
  // It ended again. The server finds the question still open, by a clock that is behind: that is the answer, and no reason to ask on and on.
  now = ended('2026-12-22T08:00:00.000Z');
  catchUp();
  open[2].ok([saved()]);
  await settle();
  catchUp();
  assert.deepEqual([open.length, how(), changed], [3, 'needs_input', 2]);
  // Another end while it was asked: that answer cannot know of it.
  now = ended('2026-12-22T08:10:00.000Z');
  catchUp();
  now = ended('2026-12-22T08:20:00.000Z');
  open[3].ok([saved()]);
  await settle();
  assert.equal(open.length, 5);
  // The answers cross: the older one is not taken in after the newer one.
  const late = runs.read();
  open[5].ok([saved({ status: 'stopped', openAt: null })]);
  await late;
  open[4].ok([saved()]);
  await settle();
  assert.deepEqual([how(), open.length], ['stopped', 6]);
  // No answer: the next news asks again.
  now = ended('2026-12-22T09:00:00.000Z');
  catchUp();
  open[6].no(new Error('down'));
  await settle();
  catchUp();
  assert.equal(open.length, 8);
  // Hidden meanwhile: nothing of it is taken in, told or asked for.
  const before = changed;
  hidden = true;
  runs.forget();
  open[7].ok([saved()]);
  await settle();
  catchUp();
  assert.deepEqual([how(), changed, open.length], ['', before, 8]);
});

/** Saved runs whose answers are given by hand, and what the page knows of their sessions. */
function reader(first: AgentInfo[]) {
  const open: { ok(list: AgentInfo[]): void; no(): void }[] = [], o = { hidden: false, feed: null as LocalIdeActivity | null, changed: 0 };
  const runs = new SavedRuns(new Map(first.map((a) => [a.id, a])), { hidden: () => o.hidden, ask: () => new Promise((ok, no) => { open.push({ ok, no: () => no(new Error('down')) }); }) });
  const look = (next = o.feed) => { o.feed = next; runs.catchUp(() => o.feed, () => { o.changed++; }); };
  const come = async (n: number, list?: AgentInfo[]) => { if (list) open[n].ok(list); else open[n].no(); await new Promise((ok) => { setTimeout(ok, 1); }); };
  /** A briefing comes, and says that these wait. */
  const hear = (...told: AgentInfo[]) => runs.heard(told, () => o.feed, () => { o.changed++; });
  return { o, runs, open, look, come, hear, how: () => [...runs.runs.values()].map((a) => a.status).join() };
}
const old = (status: AgentInfo['status'], over: Partial<AgentInfo> = {}): AgentInfo => ({ id: 'n1', repo: 'Shop', name: 'Agent Nova', status, startedAt: '2026-12-22T07:00:00.000Z', endedAt: null, openAt: status === 'needs_input' ? '2026-12-22T07:30:00.000Z' : null, provider: 'codex', sessionId: A, folder: null, ...over });
const busy = () => feed([run('1', { sessionId: `codex:${A}` })]), over = (at: string) => feed([], [run('1', { sessionId: `codex:${A}`, status: 'completed', finishedAt: `2026-12-22T${at}:00.000Z` })]);

test('a session that was at work and ends is asked about once, whichever was known first', async () => {
  // The saved run first, as one that went on.
  const a = reader([old('stopped')]);
  a.look(over('08:00'));
  assert.equal(a.open.length, 0, 'one that ended before anybody looked is no news');
  a.look(busy());
  assert.equal(a.open.length, 0);
  for (let i = 0; i < 3; i++) a.look(over('09:00'));
  assert.equal(a.open.length, 1);
  await a.come(0, [old('needs_input', { openAt: '2026-12-22T09:00:01.000Z' })]);
  a.look();
  assert.deepEqual([a.how(), a.open.length, a.o.changed], ['needs_input', 1, 1]);
  // The next time it only finishes: the old question does not come back, and nobody asks again.
  a.look(busy());
  a.look(over('10:00'));
  await a.come(1, [old('stopped')]);
  a.look();
  assert.deepEqual([a.how(), a.open.length], ['stopped', 2]);
  // Closed while at work, so it is in the feed no more: that is an end as well. Listed no more after an end is not another one.
  a.look(busy());
  for (let i = 0; i < 3; i++) a.look(feed([]));
  await a.come(2, [old('stopped')]);
  a.look(busy());
  a.look(over('11:00'));
  await a.come(3, [old('stopped')]);
  a.look(feed([]));
  assert.equal(a.open.length, 4);
  // One that is done has no question, and neither has a session of another app.
  const none = reader([old('done'), old('stopped', { id: 'n2', provider: 'claude' }), old('stopped', { id: 'n3', sessionId: null })]);
  none.look(busy());
  none.look(over('09:00'));
  assert.equal(none.open.length, 0);

  // The feed first: at work and ended before there is any saved run. The read that was asked for before that cannot know.
  const b = reader([]);
  b.look(busy());
  const first = b.runs.read();
  b.look(over('09:00'));
  await b.come(0, [old('stopped')]);
  assert.equal(await first, true);
  b.look();
  b.look();
  assert.equal(b.open.length, 2);
  await b.come(1, [old('needs_input')]);
  b.look();
  assert.deepEqual([b.how(), b.open.length], ['needs_input', 2]);
  // Asked for after the end was known: that is the answer.
  b.look(busy());
  b.look(feed([]));
  await b.come(2, [old('stopped')]);
  const c = reader([]);
  c.look(busy());
  c.look(over('09:00'));
  const later = c.runs.read();
  c.look();
  await c.come(0, [old('stopped')]);
  assert.equal(await later, true);
  c.look();
  assert.equal(c.open.length, 1);

  // Hidden and shown: the read for showing is the one, and a session that ended meanwhile is no news after it.
  const d = reader([old('stopped')]);
  d.look(busy());
  d.o.hidden = true;
  d.runs.forget();
  d.look(null);
  d.look(over('09:00'));
  assert.equal(d.open.length, 0);
  d.o.hidden = false;
  const shown = d.runs.read();
  d.look(over('09:00'));
  await d.come(0, [old('needs_input', { openAt: '2026-12-22T09:00:01.000Z' })]);
  assert.equal(await shown, true);
  d.look();
  assert.deepEqual([d.how(), d.open.length], ['needs_input', 1]);
  // It is at work when they are shown again, and ends then.
  d.look(busy());
  assert.equal(d.how(), 'stopped');
  d.look(over('10:00'));
  assert.equal(d.open.length, 2);
});

test('a read that fails is made up for once, and never by one that a later read has told of', async () => {
  for (const hide of [false, true]) {
    const a = reader([old('needs_input')]);
    a.look(over('08:00'));
    if (hide) { a.o.hidden = true; a.runs.forget(); a.o.hidden = false; a.runs.runs.set('n1', old('needs_input')); }
    a.look(over(hide ? '08:00' : '09:00'));
    assert.equal(a.open.length, 2);
    // The first one fails, before or after the second one has told.
    if (hide) await a.come(0);
    a.look();
    assert.equal(a.open.length, 2, 'the second one is on its way');
    await a.come(1, [old('stopped')]);
    if (!hide) await a.come(0);
    a.look();
    assert.deepEqual([a.how(), a.open.length, a.o.changed], ['stopped', 2, 1]);
  }
  // The one that counts fails: the next news asks again, once at a time, until there is an answer.
  const b = reader([old('needs_input')]);
  b.look(over('08:00'));
  await b.come(0);
  assert.equal(b.open.length, 1, 'not by itself');
  for (let i = 0; i < 3; i++) b.look();
  assert.equal(b.open.length, 2);
  await b.come(1);
  b.look();
  await b.come(2, [old('stopped')]);
  b.look();
  assert.deepEqual([b.how(), b.open.length], ['stopped', 3]);
  // The older one has the answer that the newer one failed to give: it cannot know, so it is asked once more.
  const c = reader([old('needs_input')]);
  c.look(over('08:00'));
  c.look(over('09:00'));
  await c.come(1);
  await c.come(0, [old('needs_input')]);
  assert.equal(c.open.length, 3);
  c.look();
  assert.equal(c.open.length, 3);
  // A read for a click may be left out when its page is gone, so it does not stand in for this one.
  const d = reader([old('needs_input')]);
  d.look(over('07:10'));
  d.runs.follow(over('08:00'));
  const click = d.runs.read(() => false);
  d.look();
  assert.equal(d.open.length, 2);
  await d.come(0, [old('needs_input')]);
  assert.equal(await click, false);
});

test('a briefing that differs from what is known, either way, is settled by one read that was asked for after it', async () => {
  const waits = old('needs_input'), went = old('stopped');
  // What is known, what the briefing says, and what the server has.
  for (const [known, told, server] of [[[waits], [], went], [[waits], [], waits], [[went], [waits], waits], [[went], [waits], went], [[], [waits], waits]] as const) {
    const a = reader([...known]), was = a.how();
    a.hear(...told);
    assert.deepEqual([a.open.length, a.how()], [1, was], 'until that is in, nothing changes');
    a.look();
    a.hear(...told);
    assert.equal(a.open.length, 1, 'one at a time');
    await a.come(0, [server]);
    // The second briefing came after that was asked for: it is only read once more where it still differs.
    const again = (server.status === 'needs_input') !== told.length > 0;
    assert.deepEqual([a.how(), a.open.length], [server.status, again ? 2 : 1]);
    if (again) await a.come(1, [server]);
    for (let i = 0; i < 3; i++) a.look();
    assert.deepEqual([a.how(), a.open.length], [server.status, again ? 2 : 1], 'and that is the end of it');
  }
  // Nothing to settle: they agree, or its session is at work or asks something by now.
  const b = reader([waits]);
  b.hear(waits);
  b.look(busy());
  b.hear(waits);
  b.hear();
  b.look(feed([run('1', { sessionId: `codex:${A}`, status: 'waiting' })]));
  b.hear(waits);
  assert.equal(b.open.length, 0);
});

test('what a briefing says is not lost with an older read that is still on its way', async () => {
  const waits = old('needs_input', { openAt: '2026-12-22T09:30:00.000Z' }), went = old('stopped');
  for (const [older, told, newer] of [[went, [waits], waits], [waits, [], went]] as const) {
    // Its session ended, and the read for that is on its way when the briefing comes.
    const begin = () => { const a = reader([old('needs_input')]); a.look(busy()); a.look(over('09:00')); assert.equal(a.open.length, 1); a.hear(...told); a.look(); assert.equal(a.open.length, 1); return a; };
    const a = begin();
    await a.come(0, [older]);
    assert.deepEqual([a.how(), a.open.length], [older.status, 2]);
    await a.come(1, [newer]);
    a.look();
    assert.deepEqual([a.how(), a.open.length], [newer.status, 2]);

    // The one that is to settle it fails: at the next look, once at a time, until there is an answer.
    const b = begin();
    await b.come(0, [older]);
    await b.come(1);
    assert.equal(b.open.length, 2, 'not by itself');
    for (let i = 0; i < 3; i++) b.look();
    assert.equal(b.open.length, 3);
    await b.come(2);
    b.look();
    await b.come(3, [newer]);
    b.look();
    assert.deepEqual([b.how(), b.open.length], [newer.status, 4]);

    // The older one fails, and the one after it has the answer. Another read was taken in meanwhile: the late one is left out.
    const c = begin(), click = c.runs.read();
    await c.come(0);
    c.look();
    assert.equal(c.open.length, 2, 'that one is on its way');
    await c.come(1, [newer]);
    assert.equal(await click, true);
    c.look();
    assert.deepEqual([c.how(), c.open.length], [newer.status, 2]);
    const d = begin(), later = d.runs.read();
    await d.come(1, [newer]);
    await later;
    await d.come(0, [older]);
    d.look();
    assert.deepEqual([d.how(), d.open.length], [newer.status, 2]);

    // Its session is at work again before the older one is in: that comes first, and its end is asked about.
    const e = begin();
    e.look(busy());
    await e.come(0, [older]);
    e.look();
    assert.deepEqual([e.how(), e.open.length], ['stopped', 1]);
    e.look(over('10:00'));
    await e.come(1, [newer]);
    e.look();
    assert.deepEqual([e.how(), e.open.length], [newer.status, 2]);

    // Hidden: nothing is asked for, no late answer is taken in, and nothing is left to settle when they are shown again.
    for (const pending of [0, 1]) {
      const f = begin();
      if (pending) await f.come(0, [older]);
      f.o.hidden = true;
      f.runs.forget();
      f.look(null);
      f.hear(waits);
      const { changed } = f.o;
      await f.come(pending, [older]);
      f.look();
      assert.deepEqual([f.how(), f.open.length, f.o.changed], ['', pending + 1, changed]);
      f.o.hidden = false;
      const shown = f.runs.read();
      await f.come(pending + 1, [newer]);
      assert.equal(await shown, true);
      f.look(over('09:00'));
      assert.deepEqual([f.how(), f.open.length], [newer.status, pending + 2]);
    }
  }
  // Without any news of sessions it is settled as well.
  const g = reader([went]);
  g.hear(waits);
  await g.come(0);
  g.look(null);
  await g.come(1, [waits]);
  assert.deepEqual([g.how(), g.open.length], ['needs_input', 2]);
});

test('the demo has samples only, and following one sends it to work', () => {
  const demo = new DemoFeed(1000), at = (t: number) => demo.read(1000 + t);
  assert.ok(!at(1).active.some((r) => r.residentId === 'fix'));
  assert.equal(demo.start('fix', 1005), true);
  assert.ok(at(5).active.some((r) => r.residentId === 'fix'));
  assert.equal(demo.start('fix', 1010), false);
  const steps = new Set(Array.from({ length: 12 }, (_, i) => at(6 + i * 7).active.find((r) => r.residentId === 'fix')?.doing));
  assert.ok(steps.size >= 4, 'its steps change');
  const items = workItems(at(100), [], () => '');
  assert.equal(items.length, SAMPLES.length);
  assert.ok(items.some((x) => x.standing === 'ask') && items.every((x) => !x.source.open && !x.source.id));
  assert.equal(sampleOf('localide:fix')?.project, 'Harbor App');
  assert.equal(sampleOf('localide:other'), null);
});
