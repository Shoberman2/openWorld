// How an Local IDE thread with a request in line stands. The store is a stand-in with only what is read, and all of it is made up.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { workItems } from '../client/src/work/items.ts';
import { newsOf } from '../client/src/work/news.ts';
import type { LocalIdeActivity, LocalIdeRun } from '../shared/types.ts';
import { sourceOf, STANDING, standing, workKey } from '../shared/work.ts';

const DAY = 1440, ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const id = (name: string) => `thread:project:${name}`;
/** A run by its status, when it was asked for, when it ended and when it began (all in minutes ago). Began null: it never did. Left out: the store does not say. */
type Step = [status: string, asked?: number, ended?: number | null, began?: number | null];

async function store(ctx: TestContext) {
  const sqlite = await import('node:sqlite').catch(() => null);
  if (!sqlite) { ctx.skip('this Node has no SQLite'); return null; }
  const dir = mkdtempSync(join(tmpdir(), 'openworld-queue-')), file = join(dir, 'statev2.sqlite'), before = process.env.OPENWORLD_LOCAL_SESSIONS;
  process.env.OPENWORLD_LOCAL_SESSIONS = '0';
  mkdirSync(join(dir, 'shop'));
  writeFileSync(join(dir, 'environment-id'), 'sample0001\n');
  const db = new sqlite.DatabaseSync(file);
  // A stand-in for ps: this process, which stands in for Local IDE, began long ago.
  const path = process.env.PATH, ps = (began: string) => { writeFileSync(join(dir, 'ps'), `#!/bin/sh\necho "${process.pid} ${began}"\n`); chmodSync(join(dir, 'ps'), 0o755); };
  ps('Thu Jan  1 00:00:00 2026'); process.env.PATH = `${dir}${delimiter}${path}`;
  ctx.after(() => {
    process.env.PATH = path; db.close(); rmSync(dir, { recursive: true, force: true });
    if (before === undefined) delete process.env.OPENWORLD_LOCAL_SESSIONS; else process.env.OPENWORLD_LOCAL_SESSIONS = before;
  });
  db.exec(`CREATE TABLE projection_projects (project_id TEXT, title TEXT, workspace_root TEXT, deleted_at TEXT);
    CREATE TABLE orchestration_v2_projection_threads (thread_id TEXT, title TEXT, project_id TEXT, payload_json TEXT, archived_at TEXT, deleted_at TEXT);
    CREATE TABLE orchestration_v2_projection_runs (run_id TEXT, thread_id TEXT, ordinal INT, provider TEXT, provider_instance_id TEXT, payload_json TEXT, requested_at TEXT, completed_at TEXT, status TEXT);
    CREATE TABLE orchestration_v2_projection_subagents (subagent_id TEXT, thread_id TEXT, child_thread_id TEXT, provider TEXT, provider_instance_id TEXT, payload_json TEXT, started_at TEXT, completed_at TEXT, status TEXT);
    CREATE TABLE orchestration_v2_projection_runtime_requests (runtime_request_id TEXT, thread_id TEXT, node_id TEXT, kind TEXT, status TEXT, created_at TEXT, resolved_at TEXT);
    CREATE TABLE orchestration_v2_projection_turn_items (turn_item_id TEXT, thread_id TEXT, run_id TEXT, node_id TEXT, ordinal INT, type TEXT, status TEXT, payload_json TEXT, updated_at TEXT);`);
  db.prepare("INSERT INTO projection_projects VALUES ('p', 'Shop', ?, NULL)").run(join(dir, 'shop'));
  const { activityFeed } = await import('./activity-feed.ts'), { readLocalIdeActivity } = await import('./localide.ts');
  const read = () => readLocalIdeActivity(file, Date.now(), new Map());
  return {
    /** A thread with its runs, the oldest first. They are "<name> 1", "<name> 2" and so on, each on a model of its own. */
    thread(name: string, ...runs: Step[]) {
      db.prepare("INSERT INTO orchestration_v2_projection_threads VALUES (?, 'The password is hunter2', 'p', '{}', NULL, NULL)").run(id(name));
      runs.forEach((run, i) => this.run(name, i + 1, ...run));
    },
    run(name: string, n: number, status: string, asked = 10, ended: number | null = /^(queued|preparing|starting|running|waiting)$/.test(status) ? null : 5, began?: number | null) {
      db.prepare("INSERT INTO orchestration_v2_projection_runs VALUES (?, ?, ?, 'codex', NULL, ?, ?, ?, ?)").run(`${name} ${n}`, id(name), n, JSON.stringify({ modelSelection: { model: `model ${n}` }, ...(began === undefined ? {} : { startedAt: began === null ? null : ago(began) }) }), ago(asked), ended === null ? null : ago(ended), status);
    },
    project: (key: string, title: string) => db.prepare('INSERT INTO projection_projects VALUES (?, ?, ?, NULL)').run(key, title, join(dir, key)),
    move: (name: string, project: string) => db.prepare('UPDATE orchestration_v2_projection_threads SET project_id = ? WHERE thread_id = ?').run(project, id(name)),
    change: (run: string, status: string, ended: number | null = null) => db.prepare('UPDATE orchestration_v2_projection_runs SET status = ?, completed_at = ? WHERE run_id = ?').run(status, ended === null ? null : ago(ended), run),
    step: (name: string, n: number, type: string, input: string, at = 1) => db.prepare("INSERT INTO orchestration_v2_projection_turn_items VALUES (?, ?, ?, 'n', 1, ?, 'completed', ?, ?)").run(`item ${name} ${n}`, id(name), `${name} ${n}`, type, JSON.stringify({ input }), ago(at)),
    /** What Local IDE says of itself: its process, and since when it runs. */
    ps, host: (pid: number, began: number) => writeFileSync(join(dir, 'server-runtime.json'), JSON.stringify({ version: 1, pid, startedAt: ago(began) })),
    ask: (name: string, at: number) => db.prepare("INSERT INTO orchestration_v2_projection_runtime_requests VALUES (?, ?, 'n', 'command', 'pending', ?, NULL)").run(`q ${name}`, id(name), ago(at)),
    helper: (name: string, of: string, status: string, child: string | null = null) => db.prepare("INSERT INTO orchestration_v2_projection_subagents VALUES (?, ?, ?, 'codex', NULL, '{}', ?, NULL, ?)").run(name, id(of), child && id(child), ago(3), status),
    endHelper: (name: string, status: string, ended: number, began: number) => db.prepare('UPDATE orchestration_v2_projection_subagents SET status = ?, completed_at = ?, started_at = ? WHERE subagent_id = ?').run(status, ago(ended), ago(began), name),
    bytes: () => createHash('sha256').update(readFileSync(file)).digest('hex'),
    feed: async () => (await activityFeed(() => true, true, read)).activity!,
    hidden: () => activityFeed(() => false, true, read),
  };
}
const name = (run: LocalIdeRun) => run.threadId!.replace('thread:project:', '');
/** Each thread and what is said of it: of several runs that are over, the latest. */
const told = (runs: LocalIdeRun[]) => Object.fromEntries([...runs].reverse().map((r) => [name(r), `${STANDING[standing(r)]}${r.doing ? `, ${r.doing}` : ''}`]));

/** What the city says when nobody looks (tellNews in client/src/main.ts), from one look to the next. */
function looks(s: NonNullable<Awaited<ReturnType<typeof store>>>) {
  let was: LocalIdeActivity | null = null;
  return async () => {
    const next = await s.feed(), said = was ? newsOf(was, next) : [], all = [...next.active, ...next.recent];
    assert.equal(new Set(all.map((r) => r.id)).size, all.length);
    assert.equal(new Set(said.map((r) => r.residentId)).size, said.length);
    was = next;
    return said;
  };
}

test('an Local IDE thread with nothing but a request in line is Queued, with the link to that thread', async (ctx) => {
  const s = await store(ctx);
  if (!s) return;
  s.thread('first', ['queued', 1]);
  // Whatever became of the run before it, also of one that was left open before that.
  for (const status of ['completed', 'failed', 'interrupted', 'cancelled', 'rolled_back']) s.thread(status, [status], ['queued', 1]);
  s.thread('long-ago', ['completed', 3 * DAY, 2 * DAY], ['queued', 180]);
  s.thread('left-open', ['running', 2 * DAY], ['completed'], ['queued', 1]);
  s.thread('left-asking', ['waiting', 2 * DAY], ['failed', 10, 6], ['cancelled'], ['queued', 1]);
  s.thread('two', ['completed'], ['queued', 2], ['queued', 1]);
  // A question that was open before it was asked for is not its own. What was asked is in the store too, and is no step.
  s.ask('completed', 7); s.step('first', 1, 'user_message', 'hunter2');
  const before = s.bytes(), feed = await s.feed(), names = ['first', 'completed', 'failed', 'interrupted', 'cancelled', 'rolled_back', 'long-ago', 'left-open', 'left-asking', 'two'];
  assert.deepEqual(told(feed.active), Object.fromEntries(names.map((n) => [n, 'Queued'])));
  assert.equal(feed.active.length, names.length);
  for (const run of feed.active) {
    const thread = id(name(run)), href = `localide://threads/sample0001/${encodeURIComponent(thread)}`;
    assert.deepEqual([run.threadId, run.href, run.finishedAt, run.doing], [thread, href, null, undefined]);
    assert.deepEqual(sourceOf(run), { open: { label: 'Open in Local IDE', href }, where: 'Open Local IDE and find the thread in this project.' });
  }
  // What is over stays in the history as it was, and the list has each thread once.
  assert.deepEqual(told(feed.recent), { completed: 'Finished', failed: 'Hit a problem', interrupted: 'Finished', cancelled: 'Finished', rolled_back: 'Finished', 'left-open': 'Finished', 'left-asking': 'Finished', two: 'Finished' });
  assert.deepEqual(feed.recent.filter((r) => name(r) === 'left-asking').map((r) => r.status).sort(), ['cancelled', 'failed']);
  const items = workItems(feed, [], () => 'Shop');
  assert.deepEqual([items.length, new Set(items.map((x) => x.standing)), new Set(items.map((x) => x.step))], [names.length, new Set(['queued']), new Set([''])]);
  assert.deepEqual([feed.inbox.map((x) => x.threadId), feed.projects.map((p) => p.name)], [[id('completed')], ['Shop', 'Open Work']]);
  assert.doesNotMatch(JSON.stringify(feed), /hunter2/);
  assert.equal(s.bytes(), before);
  assert.deepEqual(await s.hidden(), { available: false });
});

test('one at work or waiting for you comes before what is in line behind it', async (ctx) => {
  const s = await store(ctx);
  if (!s) return;
  for (const status of ['preparing', 'starting', 'running', 'waiting']) s.thread(status, ['completed', 60, 50], [status, 10], ['queued', 1]);
  s.step('running', 2, 'command_execution', 'TOKEN=hunter2 npm test'); s.step('running', 3, 'user_message', 'hunter2');
  s.thread('asks', ['running', 10], ['queued', 1]); s.ask('asks', 5);
  s.thread('two', ['running', 10], ['queued', 2], ['queued', 1]);
  // One that was taken out of the line does not say that the one at work is over.
  s.thread('taken-out', ['running', 10], ['cancelled', 5, 4], ['queued', 1]);
  // Without one in line it is as it was: the newest run says how the thread stands.
  s.thread('alone', ['running', 10]); s.thread('went-on', ['completed', 10], ['running', 1]); s.thread('newer', ['queued', 10], ['running', 1]);
  s.thread('over', ['running', 2 * DAY], ['completed']); s.thread('over-too', ['queued', 2 * DAY], ['failed']);
  // It has asked for something since it is in line: somebody has to look, as before.
  s.thread('asked-since', ['completed'], ['queued', 3]); s.ask('asked-since', 1);
  const { active, recent } = await s.feed();
  assert.deepEqual(told(active), { preparing: 'Working', starting: 'Working', running: 'Working, Running the tests', waiting: 'Needs you', asks: 'Needs you', two: 'Working', 'taken-out': 'Working', alone: 'Working', 'went-on': 'Working', newer: 'Working', 'asked-since': 'Needs you' });
  assert.equal(new Set(active.map(workKey)).size, active.length);
  assert.deepEqual([told(recent).over, told(recent)['over-too']], ['Finished', 'Hit a problem']);
  // It is told with its own model and time, and leads to the same thread.
  const run = active.find((r) => name(r) === 'running')!;
  assert.deepEqual([run.model, run.status, Math.round((Date.now() - Date.parse(run.startedAt!)) / 60_000), run.href], ['model 2', 'running', 10, `localide://threads/sample0001/${encodeURIComponent(id('running'))}`]);
  assert.doesNotMatch(JSON.stringify([active, recent]), /hunter2/);
});

test('a thread keeps the id of its newest run while the one in front of it ends, so that is no news of its own', async (ctx) => {
  const s = await store(ctx);
  if (!s) return;
  s.thread('shop', ['running', 10], ['queued', 1]);
  const look = async () => { const { active, recent } = await s.feed(); return [active, recent].map((runs) => runs.map((r) => `${r.id}: ${r.status}`)); };
  const who = (await s.feed()).active[0].residentId;
  assert.deepEqual(await look(), [['shop 2: running'], []]);
  s.change('shop 1', 'completed', 0);
  assert.deepEqual(await look(), [['shop 2: queued'], ['shop 1: completed']]);
  s.change('shop 2', 'running');
  assert.deepEqual(await look(), [['shop 2: running'], ['shop 1: completed']]);
  assert.equal((await s.feed()).active[0].residentId, who);
  s.change('shop 2', 'completed', 0);
  assert.deepEqual((await look())[0], []);
});

test('helpers are told as before: by their own state, and never as a thread in line', async (ctx) => {
  const s = await store(ctx);
  if (!s) return;
  s.thread('lead', ['running', 10], ['queued', 1]);
  s.thread('child', ['running', 3], ['queued', 1]); s.step('child', 1, 'command_execution', 'npm test');
  s.thread('child-in-line', ['queued', 3]);
  s.helper('works', 'lead', 'running', 'child'); s.helper('line', 'lead', 'queued', 'child-in-line'); s.helper('asks', 'lead', 'pending');
  const { active } = await s.feed(), by = Object.fromEntries(active.map((r) => [r.id, [name(r), STANDING[standing(r)], r.doing]]));
  assert.deepEqual(by, { 'lead 2': ['lead', 'Working', undefined], works: ['child', 'Working', 'Running the tests'], line: ['child-in-line', 'Working', undefined], asks: ['lead', 'Needs you', undefined] });
  const lead = active.find((r) => r.id === 'lead 2')!;
  assert.ok(active.filter((r) => r !== lead).every((r) => r.parentResidentId === lead.residentId));
});

test('a request that was cancelled in line hides nothing in front of it, and brings back nothing that is over', async (ctx) => {
  const s = await store(ctx);
  if (!s) return;
  const want: Record<string, string> = {}, over: Record<string, string> = {};
  /** A thread by its runs, and how it should stand: by which of them, under the id of which, and as what. */
  const line = (n: string, by: number, entry: number, stands: string, ...runs: Step[]) => { s.thread(n, ...runs); want[n] = `${by} as ${entry}, ${stands}`; };
  /** One with nothing at work or in line: what is said last of it. */
  const ended = (n: string, stands: string, ...runs: Step[]) => { s.thread(n, ...runs); over[n] = stands; };
  const waits: Step = ['waiting', 20, null, 19], works: Step = ['running', 20, null, 19], queued: Step = ['queued', 1, null, null];
  const taken: Step = ['cancelled', 9, 8, null], began: Step = ['cancelled', 9, 8, 9], unsaid: Step = ['cancelled', 9, 8];
  // Something is at work or waits for you. What was taken out of the line behind it never began.
  line('waits', 1, 1, 'Needs you', waits, taken);
  line('waits-one-in-line', 1, 3, 'Needs you', waits, taken, queued);
  line('works', 1, 1, 'Working, Running the tests', works, taken); s.step('works', 1, 'command_execution', 'TOKEN=hunter2 npm test');
  line('about-to-begin', 1, 1, 'Working', ['starting', 20, null, null], taken);
  line('asks', 1, 1, 'Needs you', works, taken); s.ask('asks', 15);
  line('several', 1, 5, 'Needs you', waits, taken, queued, taken, queued, taken, taken);
  line('went-on', 2, 2, 'Working', waits, works, taken);
  line('after-another', 2, 3, 'Needs you', ['completed', 60, 50, 60], waits, queued, taken);
  // (Where the store does not say whether it began, what is open counts.)
  line('not-said', 1, 1, 'Needs you', waits, unsaid); line('not-said-one-in-line', 1, 3, 'Needs you', waits, unsaid, queued);
  // Nothing is at work, and one is still in line, wherever the others were taken out.
  line('in-line', 1, 1, 'Queued', queued, taken); line('in-line-behind-it', 2, 2, 'Queued', taken, queued);
  line('in-line-between', 3, 3, 'Queued', ['completed', 60, 50, 60], taken, queued, taken);
  // A later one that began says that the ones before it are over, whatever they were left as.
  line('began', 3, 3, 'Queued', waits, began, queued); line('began-then-taken-out', 4, 4, 'Queued', works, began, taken, queued);
  ended('began-nothing-in-line', 'Finished', waits, began); ended('began-one-taken-out', 'Finished', works, began, taken); ended('was-in-line', 'Finished', queued, began);
  for (const status of ['completed', 'failed', 'interrupted', 'rolled_back']) {
    line(`${status}-one-in-line`, 4, 4, 'Queued', waits, [status, 12, 10, 12], taken, queued);
    ended(status, status === 'failed' ? 'Hit a problem' : 'Finished', waits, taken, [status, 7, 6, 7]);
  }
  ended('closed', 'Finished', ['waiting', 20, 15, 19], taken);
  // Nothing but what was taken out, and what ended after it: that has its own result.
  ended('only-taken-out', 'Finished', taken); ended('all-taken-out', 'Finished', taken, taken);
  ended('failed-after', 'Hit a problem', ['failed', 20, 3, 19], taken); ended('finished-after', 'Finished', ['completed', 20, 3, 19], taken);

  const before = s.bytes(), feed = await s.feed(), { active, recent } = feed, stands = told(active);
  assert.deepEqual(Object.fromEntries(active.map((r) => [name(r), `${r.model!.slice('model '.length)} as ${r.id.slice(name(r).length + 1)}, ${stands[name(r)]}`])), want);
  assert.equal(active.length, Object.keys(want).length);
  const last = told(recent);
  assert.deepEqual(Object.fromEntries(Object.keys(over).map((n) => [n, last[n]])), over);
  // Each is there once and leads to its own thread, with the time of the run it stands by.
  const items = workItems(feed, [], () => 'Shop');
  assert.equal(new Set(items.map((x) => x.key)).size, items.length);
  for (const run of [...active, ...recent]) assert.deepEqual([run.threadId, run.href], [id(name(run)), `localide://threads/sample0001/${encodeURIComponent(id(name(run)))}`]);
  const minutes = (at?: string | null) => (at ? Math.round((Date.now() - Date.parse(at)) / 60_000) : null), at = (n: string) => { const r = [...active, ...recent].find((x) => name(x) === n)!; return [minutes(r.startedAt), minutes(r.finishedAt)]; };
  assert.deepEqual(['waits', 'waits-one-in-line', 'in-line', 'began', 'began-nothing-in-line', 'only-taken-out', 'failed-after'].map(at), [[20, null], [20, null], [1, null], [1, null], [9, 8], [9, 8], [20, 3]]);
  assert.doesNotMatch(JSON.stringify(feed), /hunter2/);
  assert.equal(s.bytes(), before);
  assert.deepEqual(await s.hidden(), { available: false });
});

test('a request that is cancelled in line is no news of a thread that goes on, and its end is told once', async (ctx) => {
  const s = await store(ctx);
  if (!s) return;
  const look = looks(s), news = async () => (await look()).map((r) => `${name(r)}: ${STANDING[standing(r)]}`);
  const now = () => s.feed().then(({ active }) => told(active));
  for (const [thread, status] of [['works', 'running'], ['waits', 'waiting']] as const) s.thread(thread, [status, 20, null, 19], ['queued', 5, null, null]);
  s.thread('line', ['queued', 5, null, null], ['queued', 4, null, null]);
  const going = { works: 'Working', waits: 'Needs you', line: 'Queued' };
  assert.deepEqual([await news(), await now()], [[], going]);
  // The last in line is cancelled, and nothing changes. Then another is asked for, and cancelled between two looks, with one more behind it.
  for (const n of ['works', 'waits', 'line']) s.change(`${n} 2`, 'cancelled', 3);
  assert.deepEqual([await news(), await now(), await news()], [[], going, []]);
  for (const n of ['works', 'waits', 'line']) s.run(n, 3, 'queued', 2, null, null);
  assert.deepEqual([await news(), await now()], [[], going]);
  for (const n of ['works', 'waits']) { s.change(`${n} 3`, 'cancelled', 1); s.run(n, 4, 'queued', 1, null, null); }
  assert.deepEqual([await news(), await now()], [[], going]);
  for (const run of ['works 4', 'waits 4', 'line 3']) s.change(run, 'cancelled', 1);
  assert.deepEqual([await news(), await now()], [[], going]);
  // It ends: once, and as what it came to. What was cancelled is in the history then.
  s.change('works 1', 'failed', 0); s.change('waits 1', 'completed', 0); s.change('line 1', 'running');
  assert.deepEqual([(await news()).sort(), await now()], [['waits: Finished', 'works: Hit a problem'], { line: 'Working' }]);
  assert.deepEqual((await s.feed()).recent.filter((r) => name(r) === 'works').map((r) => `${r.id}: ${r.status}`), ['works 1: failed', 'works 4: cancelled', 'works 3: cancelled', 'works 2: cancelled']);
  assert.deepEqual(await news(), []);
});

test('when the run at work ends and what was in line behind it is cancelled between two looks, the news is how that run ended', async (ctx) => {
  const s = await store(ctx);
  if (!s) return;
  const works: Step = ['running', 20, null, 19], waits: Step = ['waiting', 20, null, 19], line: Step = ['queued', 5, null, null], over: Step = ['failed', 60, 50, 60];
  const look = looks(s), want: Record<string, string> = {}, then: (() => void)[] = [];
  /** A thread, what happens to its runs before the next look ([run, status, minutes ago]), and what is said of it then: by which run, and as what. */
  const thread = (n: string, runs: Step[], ends: [run: number, status: string, at?: number | null][], said?: string) => {
    s.thread(n, ...runs);
    then.push(() => { for (const [run, status, at = 1] of ends) s.change(`${n} ${run}`, status, at); });
    if (said) want[n] = said;
  };
  thread('failed', [works, line], [[2, 'cancelled', 2], [1, 'failed']], 'failed 1: Hit a problem');
  thread('failed-first', [works, line], [[1, 'failed', 2], [2, 'cancelled']], 'failed-first 1: Hit a problem');
  thread('completed', [works, line], [[2, 'cancelled', 2], [1, 'completed']], 'completed 1: Finished');
  thread('interrupted', [works, line], [[2, 'cancelled', 2], [1, 'interrupted']], 'interrupted 1: Finished');
  thread('waited', [waits, line], [[2, 'cancelled', 2], [1, 'failed']], 'waited 1: Hit a problem');
  thread('asked', [works, line], [[2, 'cancelled', 2], [1, 'failed']], 'asked 1: Hit a problem'); s.ask('asked', 10);
  thread('several', [over, works, line, line, line], [[3, 'cancelled', 2], [4, 'cancelled', 2], [5, 'cancelled', 2], [2, 'failed']], 'several 2: Hit a problem');
  // What came behind it goes on, or the run at work does: that is no end of the thread.
  thread('next-in-line', [works, line, line], [[3, 'cancelled', 2], [1, 'failed'], [2, 'running', null]]);
  thread('goes-on', [works, line], [[2, 'cancelled', 2]]);
  thread('still-in-line', [works, line], [[1, 'failed']]);
  // The one in line had its turn: then the news is its own, as before.
  thread('had-its-turn', [works, line], [[1, 'completed', 2], [2, 'failed']], 'had-its-turn 2: Hit a problem');
  thread('both-completed', [works, line], [[1, 'failed', 2], [2, 'completed']], 'both-completed 2: Finished');
  thread('was-over', [over, line], [[2, 'cancelled', 2]], 'was-over 2: Finished');
  thread('alone', [works], [[1, 'failed']], 'alone 1: Hit a problem');
  // A helper is told by its own state, also when the run of the thread that asked it ends at the same time.
  thread('lead', [works, line], [[2, 'cancelled', 2], [1, 'failed']], 'lead 1: Hit a problem');
  s.helper('helps', 'lead', 'running'); s.helper('in-line', 'lead', 'queued');

  assert.deepEqual(await look(), []);
  for (const change of then) change();
  s.endHelper('helps', 'cancelled', 1, 3); s.endHelper('in-line', 'cancelled', 1, 2);
  const said = await look(), told = said.map((r) => `${r.id}: ${STANDING[standing(r)]}`);
  assert.deepEqual(told.sort(), [...Object.values(want), 'helps: Finished', 'in-line: Finished'].sort());
  // Each leads to its own thread, and is told once.
  for (const run of said) assert.deepEqual([run.threadId, run.href], [id(name(run)), `localide://threads/sample0001/${encodeURIComponent(id(name(run)))}`]);
  assert.deepEqual(await look(), []);
});

test('a new request does not hide how the run before it ended, with one cancelled in line between them', async (ctx) => {
  const s = await store(ctx);
  if (!s) return;
  const look = looks(s), started: [string, string][] = [['at-work', 'running'], ['in-line', 'queued']];
  for (const [n] of started) s.thread(n, ['running', 20, null, 19], ['queued', 5, null, null]);
  await look();
  for (const [n, status] of started) { s.change(`${n} 2`, 'cancelled', 3); s.change(`${n} 1`, 'failed', 2); s.run(n, 3, status, 1, null, status === 'running' ? 1 : null); }
  assert.deepEqual((await look()).map((r) => `${r.id}: ${STANDING[standing(r)]}`).sort(), ['at-work 1: Hit a problem', 'in-line 1: Hit a problem']);
  assert.deepEqual(await look(), []);
});

test("a helper's own thread has its step, also with a request cancelled in line behind it", async (ctx) => {
  const s = await store(ctx);
  if (!s) return;
  s.thread('lead', ['running', 10, null, 10], ['cancelled', 5, 4, null]);
  s.thread('child', ['running', 3, null, 3], ['cancelled', 2, 1, null]); s.step('child', 1, 'command_execution', 'npm test');
  s.helper('works', 'lead', 'running', 'child');
  const { active, recent } = await s.feed();
  assert.deepEqual(active.map((r) => [r.id, name(r), STANDING[standing(r)], r.doing]), [['lead 1', 'lead', 'Working', undefined], ['works', 'child', 'Working', 'Running the tests']]);
  assert.equal(active[1].parentResidentId, active[0].residentId);
  assert.deepEqual(recent, []);
});

/** A process that is over. */
const gone = () => spawnSync(process.execPath, ['-e', '']).pid;
test('Local IDE was closed or crashed: nobody is at work in it any more, whatever its store still says', async (ctx) => {
  const s = await store(ctx);
  if (!s) return;
  s.thread('busy', ['running', 60, null, 60]); s.step('busy', 1, 'command_execution', 'npm test', 40);
  s.thread('asks', ['running', 50, null, 50]); s.ask('asks', 45);
  s.thread('line', ['queued', 30, null, null]);
  s.thread('just', ['running', 1, null, 1]);
  s.thread('lead', ['running', 70, null, 70]); s.helper('helps', 'lead', 'running');
  s.thread('days', ['running', 3 * DAY, null, 3 * DAY]);
  // Nothing says whether it runs: it was closed, or it is of a version that never says so. Then half an hour after the last thing in a run that is over, also one that waits.
  assert.deepEqual(told((await s.feed()).active), { just: 'Working', line: 'Queued' });
  s.host(gone(), 200);
  const { active, recent, inbox } = await s.feed();
  // (It can be starting again in this moment, as after an update: what went on a minute ago is not given up yet.)
  assert.deepEqual(told(active), { just: 'Working', line: 'Queued' });
  assert.deepEqual(told(recent), { busy: 'Finished', asks: 'Finished', lead: 'Finished' });
  assert.equal(recent.find((r) => name(r) === 'busy')!.finishedAt!.slice(0, 16), ago(40).slice(0, 16), 'it ended with the last thing in it');
  assert.equal(recent.find((r) => r.id === 'helps')?.status, 'interrupted');
  assert.deepEqual(inbox, []);
});
test('Local IDE was started again: what it has not touched since is over, and a question or a request in line stays', async (ctx) => {
  const s = await store(ctx);
  if (!s) return;
  s.thread('left', ['running', 60, null, 60]); s.step('left', 1, 'command_execution', 'npm test', 40);
  s.thread('goes-on', ['running', 60, null, 60]); s.step('goes-on', 1, 'command_execution', 'npm test', 5);
  s.thread('new', ['running', 10, null, 10]);
  s.thread('asks', ['running', 50, null, 50]); s.ask('asks', 45);
  s.thread('line', ['queued', 45, null, null]);
  s.host(process.pid, 3);
  assert.equal(Object.keys(told((await s.feed()).active)).length, 5, 'it has only just begun');
  s.host(process.pid, 30);
  const { active, recent, inbox } = await s.feed();
  assert.deepEqual(told(active), { 'goes-on': 'Working, Running the tests', new: 'Working', asks: 'Needs you', line: 'Queued' });
  assert.deepEqual(told(recent), { left: 'Finished' });
  assert.equal(inbox.length, 1);
});

test('a project that is called by where it is does not say so, in its name or its id, and every other one keeps both', async (ctx) => {
  const s = await store(ctx);
  if (!s) return;
  s.thread('one', ['running', 1, null, 1]); const plain = (await s.feed()).projects; assert.deepEqual(plain, [{ id: 'shop', name: 'Shop' }, { id: 'open work', name: 'Open Work' }]);
  const names = ['/work/hunter2/private', 'C:\\hunter2\\api', '~/hunter2', 'A/B test', 'client/server'];
  names.forEach((name, i) => s.project(`p${i}`, name)); s.move('one', 'p0');
  const { projects, active } = await s.feed();
  assert.doesNotMatch(JSON.stringify(projects), /hunter2/);
  // (An office is found by both. A name that only has a "/" in it is no place.)
  assert.deepEqual(projects.map((p) => [p.name, p.id.replace(/[0-9a-f]{16}$/, '#')]), [['Shop', 'shop'], ['A project', 'path:#'], ['A project 2', 'path:#'], ['A project 3', 'path:#'], ['A/B test', 'a/b test'], ['client/server', 'client/server'], ['Open Work', 'open work']]);
  assert.equal(new Set(projects.map((p) => p.id)).size, 7); assert.equal(active[0].projectId, projects[1].id); assert.deepEqual((await s.feed()).projects, projects);
});
