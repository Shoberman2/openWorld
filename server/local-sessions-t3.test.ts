// T3 Code's threads, read from a store made with the tables of its public source (apps/server/src/persistence/Migrations,
// 005, 055 and OrchestrationV2; the same in 0.1.6 and 0.1.17). Everything in it is made up.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import test, { type TestContext } from 'node:test';
import type { DatabaseSync } from 'node:sqlite';

const TABLES = `
  CREATE TABLE projection_projects (project_id TEXT PRIMARY KEY, title TEXT NOT NULL, workspace_root TEXT NOT NULL, scripts_json TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT, archived_at TEXT);
  CREATE TABLE orchestration_v2_projection_threads (thread_id TEXT PRIMARY KEY, project_id TEXT NOT NULL, title TEXT NOT NULL, default_provider TEXT NOT NULL, runtime_mode TEXT NOT NULL, interaction_mode TEXT NOT NULL,
    active_provider_thread_id TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, archived_at TEXT, deleted_at TEXT, payload_json TEXT NOT NULL, provider_instance_id TEXT);
  CREATE TABLE orchestration_v2_projection_runs (run_id TEXT PRIMARY KEY, thread_id TEXT NOT NULL, ordinal INTEGER NOT NULL, provider TEXT NOT NULL, provider_thread_id TEXT, status TEXT NOT NULL, requested_at TEXT NOT NULL,
    completed_at TEXT, payload_json TEXT NOT NULL, provider_instance_id TEXT);
  CREATE TABLE orchestration_v2_projection_provider_threads (provider_thread_id TEXT PRIMARY KEY, thread_id TEXT, owner_node_id TEXT, provider TEXT NOT NULL, provider_session_id TEXT, status TEXT NOT NULL,
    first_run_ordinal INTEGER, last_run_ordinal INTEGER, updated_at TEXT NOT NULL, payload_json TEXT NOT NULL, driver TEXT, provider_instance_id TEXT);
  CREATE TABLE orchestration_v2_projection_runtime_requests (runtime_request_id TEXT PRIMARY KEY, thread_id TEXT NOT NULL, node_id TEXT NOT NULL, provider_turn_id TEXT, kind TEXT NOT NULL, status TEXT NOT NULL,
    created_at TEXT NOT NULL, resolved_at TEXT, payload_json TEXT NOT NULL);
  CREATE TABLE orchestration_v2_projection_turn_items (turn_item_id TEXT PRIMARY KEY, thread_id TEXT NOT NULL, run_id TEXT, node_id TEXT, provider_thread_id TEXT, provider_turn_id TEXT, parent_item_id TEXT,
    ordinal INTEGER NOT NULL, type TEXT NOT NULL, status TEXT NOT NULL, updated_at TEXT NOT NULL, payload_json TEXT NOT NULL);
  CREATE TABLE orchestration_v2_projection_subagents (subagent_id TEXT PRIMARY KEY, thread_id TEXT NOT NULL, run_id TEXT, parent_node_id TEXT NOT NULL, provider TEXT NOT NULL, provider_thread_id TEXT, child_thread_id TEXT,
    origin TEXT NOT NULL, status TEXT NOT NULL, started_at TEXT, completed_at TEXT, updated_at TEXT NOT NULL, payload_json TEXT NOT NULL, driver TEXT, provider_instance_id TEXT);`;
const id = (n: number) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

const skip = process.platform === 'win32' ? 'the stand-in app is a shell script' : false;
async function home(ctx: TestContext) {
  const { DatabaseSync } = await import('node:sqlite');
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'openworld-t3-'))), before = { ...process.env };
  ctx.after(() => { for (const key of Object.keys(process.env)) if (!(key in before)) delete process.env[key]; Object.assign(process.env, before); rmSync(root, { recursive: true, force: true }); });
  const at = (...p: string[]) => join(root, ...p), dir = (...p: string[]) => (mkdirSync(at(...p), { recursive: true }), at(...p));
  Object.assign(process.env, { HOME: root, USERPROFILE: root, OPENWORLD_HOME: dir('ow'), OPENWORLD_TERMINALS: '0', CLAUDE_CONFIG_DIR: dir('claude'), CODEX_HOME: dir('codex'), GROK_HOME: dir('grok'), PATH: `${dir('bin')}${delimiter}/usr/bin${delimiter}/bin` });
  writeFileSync(at('bin', 'claude'), '#!/bin/sh\necho []\n'); chmodSync(at('bin', 'claude'), 0o755);
  // A stand-in for ps: this process, which stands in for T3 Code, began long ago.
  writeFileSync(at('bin', 'ps'), `#!/bin/sh\necho "${process.pid} Thu Jan  1 00:00:00 2026"\n`); chmodSync(at('bin', 'ps'), 0o755);
  for (const key of ['OPENWORLD_LOCAL_SESSIONS', 'OPENWORLD_LOCALIDE_DB', 'OPENWORLD_T3CODE_DB', 'T3CODE_HOME']) delete process.env[key];
  const make = (path: string): DatabaseSync => { const db = new DatabaseSync(path); db.exec(`PRAGMA journal_mode = WAL;${TABLES}`); return db; };
  return { at, dir, make };
}
type Over = { project?: string; status?: string; asked?: string; ended?: string | null; driver?: string; instance?: string; lineage?: object; archived?: string; deleted?: string; ordinal?: number; run?: string; native?: string; model?: string;
  /** When it began. null: it never did. false: the store does not say. */
  began?: string | null | false };
/** A thread with one run. Every text that somebody could have written has "hunter2" in it. */
function thread(db: DatabaseSync, threadId: string, over: Over = {}) {
  const { project = 'shop', status = 'completed', asked = ago(10), ended = /completed|failed|interrupted|cancelled/.test(status) ? ago(5) : null, began = /queued|cancelled|preparing|starting/.test(status) ? null : asked, driver = 'codex', instance = driver, lineage = {}, ordinal = 1, run = `run-${threadId}-${ordinal}` } = over;
  db.prepare('INSERT OR IGNORE INTO orchestration_v2_projection_threads VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)').run(threadId, project, 'hunter2 title', instance, 'full-access', 'default', asked, asked, over.archived ?? null, over.deleted ?? null,
    JSON.stringify({ title: 'hunter2 title', worktreePath: '/somewhere/worktrees/hunter2-branch', lineage: { parentThreadId: null, relationshipToParent: null, rootThreadId: threadId, ...lineage } }), instance);
  db.prepare('INSERT INTO orchestration_v2_projection_runs VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(run, threadId, ordinal, instance, `pt-${threadId}`, status, asked, ended, JSON.stringify({ modelSelection: { model: over.model ?? 'gpt-6.3-astra' }, prompt: 'hunter2 prompt', ...(began === false ? {} : { startedAt: began }) }), instance);
  db.prepare('INSERT OR IGNORE INTO orchestration_v2_projection_provider_threads VALUES (?, ?, NULL, ?, NULL, ?, 1, 1, ?, ?, ?, ?)').run(`pt-${threadId}`, threadId, instance, 'idle', asked, JSON.stringify({ nativeThreadRef: { driver, nativeId: over.native ?? `native-${threadId}` } }), driver, instance);
  return run;
}
const item = (db: DatabaseSync, threadId: string, run: string, type: string, payload: object, at: string, ordinal = 1) =>
  db.prepare('INSERT INTO orchestration_v2_projection_turn_items VALUES (?, ?, ?, NULL, NULL, NULL, NULL, ?, ?, ?, ?, ?)').run(`item-${run}-${ordinal}`, threadId, run, ordinal, type, 'completed', at, JSON.stringify(payload));
const request = (db: DatabaseSync, threadId: string, at: string, done: string | null = null) =>
  db.prepare('INSERT INTO orchestration_v2_projection_runtime_requests VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?)').run(`q-${threadId}`, threadId, 'n', 'command', done ? 'resolved' : 'pending', at, done, '{"prompt":"hunter2 approve"}');
function store(ctx: { dir: (...p: string[]) => string; at: (...p: string[]) => string; make: (path: string) => DatabaseSync }, name = '.t3', environment = 'environment-t3') {
  const db = ctx.make(join(ctx.dir(name, 'userdata'), 'statev2.sqlite'));
  writeFileSync(ctx.at(name, 'userdata', 'environment-id'), `${environment}\n`);
  const project = db.prepare('INSERT INTO projection_projects VALUES (?, ?, ?, ?, ?, ?, NULL, NULL)');
  ctx.dir('work', 'shop', '.git');
  for (const [projectId, title, root] of [['shop', 'hunter2 project', ctx.at('work', 'shop')], ['none', 'No project', ctx.at('hunter2-scratch')]]) project.run(projectId, title, root, '[]', ago(9999), ago(9999));
  return db;
}

test('threads of T3 Code are found by their state, each with its own link, and nothing said in them is', { skip }, async (ctx) => {
  const h = await home(ctx), db = store(h);
  const works = thread(db, id(1), { status: 'running', driver: 'claudeAgent', instance: 'jane-at-work' });
  item(db, id(1), works, 'assistant_message', { text: 'hunter2' }, ago(3));
  item(db, id(1), works, 'command_execution', { input: 'TOKEN=hunter2 npm test', output: 'hunter2' }, ago(2), 2);
  thread(db, id(2), { status: 'running' }); request(db, id(2), ago(9));
  thread(db, id(3)); thread(db, id(4), { status: 'failed' });
  thread(db, id(5), { status: 'interrupted', project: 'none' });
  // One that was answered is at work again. One that showed nothing for a while was cut off.
  thread(db, id(6), { status: 'running' }); request(db, id(6), ago(9), ago(8));
  thread(db, id(7), { status: 'running', asked: ago(45) });
  // At work, with another request in line behind it. And finished, with a new run at work.
  thread(db, id(8), { status: 'running' }); thread(db, id(8), { status: 'queued', ordinal: 2, asked: ago(1) });
  thread(db, id(9), { ended: ago(60) }); thread(db, id(9), { status: 'starting', ordinal: 2, asked: ago(1) });
  thread(db, `thread:mcp:client:${id(10)}:0`);
  // Not in T3 Code's own list, put away, or not of today.
  thread(db, id(11), { lineage: { relationshipToParent: 'subagent', parentThreadId: id(1) } }); thread(db, id(12), { lineage: { sideChat: true } }); thread(db, id(13), { lineage: { workflowStep: true } });
  thread(db, id(14), { archived: ago(1) }); thread(db, id(15), { deleted: ago(1) });
  thread(db, id(16), { ended: ago(1500) }); thread(db, id(17), { status: 'running', asked: ago(1500) }); thread(db, 'bad id?prompt=hunter2');
  // (Left open, as it is while T3 Code runs: what was written last is in the file beside it.)
  ctx.after(() => { try { db.close(); } catch { /* Closed. */ } });
  const files = () => readdirSync(h.at('.t3', 'userdata')).filter((f) => !f.endsWith('-shm')).sort().map((f) => `${f} ${createHash('sha256').update(readFileSync(h.at('.t3', 'userdata', f))).digest('hex')}`), before = files();

  const { activityFeed } = await import('./activity-feed.ts'), { sourceOf, holderOf, STANDING, standing } = await import('../shared/work.ts');
  const feed = await activityFeed(() => true, true), { active, recent, projects, inbox } = feed.activity!;
  const told = [...active, ...recent].map((r) => `${r.sessionId!.slice(-2)} ${r.provider}: ${STANDING[standing(r)]}${r.doing ? `, ${r.doing}` : ''}`).sort();
  assert.deepEqual(told, ['01 Claude Code: Working, Running the tests', '02 Codex: Needs you', '03 Codex: Finished', '04 Codex: Hit a problem', '05 Codex: Finished', '06 Codex: Working', '07 Codex: Finished', '08 Codex: Working', '09 Codex: Working', ':0 Codex: Finished'].sort());
  assert.deepEqual([projects.map((p) => p.name).sort(), inbox, feed.unsure], [['Open Work', 'shop'], [], []]);
  assert.doesNotMatch(JSON.stringify(feed), /hunter2|jane/);
  assert.doesNotMatch(JSON.stringify(feed), new RegExp(h.at('')));
  for (const r of [...active, ...recent]) {
    const thread = r.sessionId!.slice('t3code:'.length);
    assert.equal(sourceOf(r).open?.href, `t3code://threads/environment-t3/${encodeURIComponent(thread)}`);
    assert.deepEqual([holderOf(r), r.threadId, sourceOf(r).id, r.model], ['T3 Code', undefined, thread, 'gpt-6.3-astra']);
  }
  assert.deepEqual(files(), before);
  // Without the name of its store no link can be made: then it is the id.
  rmSync(h.at('.t3', 'userdata', 'environment-id'));
  const plain = (await activityFeed(() => true, true)).activity!.active[0];
  assert.deepEqual([sourceOf(plain).open, /Open T3 Code and find/.test(sourceOf(plain).where)], [undefined, true]);
});

test('a request in line is Queued: after what ended or was cut off, and never before what is at work or waits for you', { skip }, async (ctx) => {
  const h = await home(ctx), db = store(h), DAY = 1440;
  const queue = (n: number, asked = 1, ordinal = 2) => thread(db, id(n), { status: 'queued', ordinal, asked: ago(asked) });
  queue(1, 1, 1);
  // What went before it ended today, ended days ago, failed, was cut off, or was never closed.
  thread(db, id(2)); queue(2);
  thread(db, id(3), { asked: ago(3 * DAY), ended: ago(2 * DAY) }); queue(3);
  thread(db, id(4), { status: 'failed' }); queue(4);
  thread(db, id(5), { status: 'running', asked: ago(45) }); queue(5);
  thread(db, id(6), { status: 'running', asked: ago(2 * DAY) }); queue(6);
  // It can be in line for hours, with a question left open by what went before, and more than one of them.
  queue(7, 180, 1);
  thread(db, id(8), { asked: ago(30), ended: ago(20) }); request(db, id(8), ago(0)); queue(8);
  thread(db, id(9)); queue(9, 2); queue(9, 1, 3);
  // Something is at work, or waits for you, in front of it: that is how the thread stands.
  const works = thread(db, id(11), { status: 'running' }); item(db, id(11), works, 'command_execution', { input: 'npm test' }, ago(2)); queue(11);
  thread(db, id(12), { status: 'starting', asked: ago(2) }); queue(12);
  thread(db, id(13), { status: 'running' }); request(db, id(13), ago(0)); queue(13);
  thread(db, id(14), { status: 'waiting', asked: ago(180) }); queue(14);
  // One that is in line since before today is not of today. What ended today in its thread is.
  queue(15, 2 * DAY, 1); thread(db, id(16)); queue(16, 2 * DAY);
  // What was asked is in the store too, and is no step.
  item(db, id(1), `run-${id(1)}-1`, 'user_message', { text: 'hunter2' }, ago(1)); item(db, id(2), `run-${id(2)}-2`, 'command_execution', { input: 'hunter2' }, ago(1));
  ctx.after(() => { try { db.close(); } catch { /* Closed. */ } });
  // T3 Code runs, and all of that began under it.
  writeFileSync(h.at('.t3', 'userdata', 'server-runtime.json'), JSON.stringify({ pid: process.pid, startedAt: ago(5 * DAY) }));
  const files = () => readdirSync(h.at('.t3', 'userdata')).filter((f) => !f.endsWith('-shm')).sort().map((f) => createHash('sha256').update(readFileSync(h.at('.t3', 'userdata', f))).digest('hex')), before = files();

  const { activityFeed } = await import('./activity-feed.ts'), { sourceOf, holderOf, STANDING, standing } = await import('../shared/work.ts');
  const read = async () => (await activityFeed(() => true, true)).activity!, { active, recent } = await read();
  const told = (runs: typeof active) => runs.map((r) => `${r.sessionId!.slice(-2)} ${STANDING[standing(r)]}${r.doing ? `, ${r.doing}` : ''}`).sort();
  assert.deepEqual(told(active), [...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `0${n} Queued`), '11 Working, Running the tests', '12 Working', '13 Needs you', '14 Needs you']);
  assert.deepEqual(told(recent), ['16 Finished']);
  const line = active.filter((r) => r.status === 'queued');
  assert.deepEqual([line.length, line.every((r) => r.finishedAt === null && r.doing === undefined)], [9, true]);
  // It is found the way any other thread is.
  for (const r of line) {
    const thread = r.sessionId!.slice('t3code:'.length), source = sourceOf(r);
    assert.deepEqual([holderOf(r), source.id, source.open], ['T3 Code', thread, { label: 'Open in T3 Code', href: `t3code://threads/environment-t3/${thread}` }]);
  }
  assert.doesNotMatch(JSON.stringify([active, recent]), /hunter2/);
  assert.deepEqual(files(), before);
  rmSync(h.at('.t3', 'userdata', 'environment-id'));
  const plain = sourceOf((await read()).active.find((r) => r.status === 'queued')!);
  assert.deepEqual([plain.open, !!plain.id, /Open T3 Code and find the thread/.test(plain.where)], [undefined, true, true]);
  assert.deepEqual(await activityFeed(() => false, true), { available: false });
});

test('a request that was cancelled in line hides nothing in front of it, and brings back nothing that is over', { skip }, async (ctx) => {
  const h = await home(ctx), db = store(h), DAY = 1440;
  let n = 0;
  const names = new Map<string, string>(), want: Record<string, string> = {};
  /** A thread by its runs, the oldest first, each on a model of its own, and how it should stand: by which of them, and as what. */
  const line = (name: string, by: number, stands: string, ...runs: Over[]) => {
    const key = id(++n);
    names.set(key, name); want[name] = `${by} ${stands}`;
    runs.forEach((run, i) => thread(db, key, { ordinal: i + 1, model: `model ${i + 1}`, ...run }));
    return key;
  };
  const waits: Over = { status: 'waiting', asked: ago(20) }, works: Over = { status: 'running', asked: ago(20) }, silent: Over = { status: 'running', asked: ago(50) };
  const cancelled: Over = { status: 'cancelled', asked: ago(9), ended: ago(8) }, began: Over = { ...cancelled, began: ago(9) }, queued: Over = { status: 'queued', asked: ago(1) };
  // Something is at work or waits for you. What was taken out of the line behind it never began.
  line('waits', 1, 'Needs you', waits, cancelled, queued);
  line('waits, nothing in line', 1, 'Needs you', waits, cancelled);
  const tests = line('works', 1, 'Working, Running the tests', works, cancelled, queued); item(db, tests, `run-${tests}-1`, 'command_execution', { input: 'npm test' }, ago(2));
  line('works, nothing in line', 1, 'Working', works, cancelled);
  line('about to begin', 1, 'Working', { ...works, status: 'starting' }, cancelled, queued);
  request(db, line('asks', 1, 'Needs you', works, cancelled, queued), ago(10));
  line('several', 1, 'Needs you', waits, cancelled, cancelled, queued, queued);
  line('last in line cancelled', 2, 'Needs you', { asked: ago(60), ended: ago(50) }, waits, queued, cancelled);
  // (Where the store does not say whether it began, what is open counts, as for Local IDE.)
  line('not said', 1, 'Needs you', waits, { ...cancelled, began: false }, queued);
  // A later one that began says that the one before it is over, whatever that was left as.
  line('began', 3, 'Queued', waits, began, queued);
  line('began, nothing in line', 2, 'Finished', works, began);
  for (const status of ['completed', 'failed', 'interrupted']) line(status, 4, 'Queued', waits, { status, asked: ago(12), ended: ago(10) }, cancelled, queued);
  line('went on', 2, 'Working', waits, { ...works, asked: ago(12) }, cancelled, queued);
  line('closed', 3, 'Queued', { ...waits, ended: ago(15) }, cancelled, queued);
  // One that was cut off, or is not of today, is not at work.
  line('silent', 3, 'Queued', silent, cancelled, queued); line('silent, nothing in line', 1, 'Finished', silent, cancelled);
  line('old', 3, 'Queued', { ...waits, asked: ago(2 * DAY) }, cancelled, queued); line('old, nothing in line', 2, 'Finished', { ...waits, asked: ago(2 * DAY) }, cancelled);
  // With nothing in front of it.
  line('only cancelled', 1, 'Finished', cancelled); line('cancelled and in line', 2, 'Queued', cancelled, queued);
  line('over before', 3, 'Finished', { asked: ago(3 * DAY), ended: ago(2 * DAY) }, cancelled, { ...cancelled, ended: ago(7) });
  // What went on past the cancelled one is told as what it came to, at its own time.
  line('failed after', 1, 'Hit a problem', { status: 'failed', asked: ago(20), ended: ago(3) }, cancelled);
  line('finished after', 1, 'Finished', { asked: ago(20), ended: ago(3) }, cancelled);
  // And when it ended before that one was taken out of the line.
  line('failed before', 1, 'Hit a problem', { status: 'failed', asked: ago(20), ended: ago(15) }, cancelled); line('failed before two', 1, 'Hit a problem', { status: 'failed', asked: ago(20), ended: ago(15) }, cancelled, { ...cancelled, ended: ago(1) });
  ctx.after(() => { try { db.close(); } catch { /* Closed. */ } });
  const files = () => readdirSync(h.at('.t3', 'userdata')).filter((f) => !f.endsWith('-shm')).sort().map((f) => createHash('sha256').update(readFileSync(h.at('.t3', 'userdata', f))).digest('hex')), before = files();

  const { activityFeed } = await import('./activity-feed.ts'), { t3Threads } = await import('./local-sessions-t3.ts'), { STANDING, standing } = await import('../shared/work.ts');
  const { active, recent } = (await activityFeed(() => true, true)).activity!, threads = await t3Threads(30 * 60_000);
  const stood = new Map([...active, ...recent].map((r) => [r.sessionId!.slice('t3code:'.length), `${STANDING[standing(r)]}${r.doing ? `, ${r.doing}` : ''}`]));
  assert.deepEqual(Object.fromEntries(threads.map((t) => [names.get(t.id)!, `${t.run.split('-').at(-1)} ${stood.get(t.id)}`])), want);
  assert.deepEqual([threads.length, active.length + recent.length], [n, n]);
  // It has the id and the link of its thread, and the model and times of the run it stands by.
  const minutes = (at: number) => Math.round((Date.now() - at) / 60_000), of = (name: string) => threads.find((t) => names.get(t.id) === name)!;
  for (const t of threads) assert.deepEqual([t.href, t.model], [`t3code://threads/environment-t3/${t.id}`, `model ${t.run.split('-').at(-1)}`]);
  assert.deepEqual(['waits', 'works', 'began', 'silent, nothing in line', 'failed after', 'over before'].map((name) => [minutes(Date.parse(of(name).startedAt)), minutes(of(name).updatedAt)]), [[20, 20], [20, 2], [1, 1], [50, 50], [20, 3], [9, 7]]);
  assert.doesNotMatch(JSON.stringify([active, recent]), /hunter2/);
  assert.deepEqual(files(), before);
  assert.deepEqual(await activityFeed(() => false, true), { available: false });
  // Forty at most, and each once.
  while (n < 60) line(`more ${n}`, 1, 'Needs you', waits, cancelled, queued);
  const most = await t3Threads(30 * 60_000);
  assert.deepEqual([most.length, new Set(most.map((t) => t.id)).size], [40, 40]);
});

test('a session is there once, whichever apps know of it', { skip }, async (ctx) => {
  const h = await home(ctx), db = store(h), ssh = store(h, '.localide', 'environment-ssh');
  thread(db, id(1), { status: 'running', native: id(21), run: 'of t3' }); thread(ssh, id(1), { status: 'running', native: id(22), run: 'of ssh' });
  // A run that is in both stores: one was copied from the other.
  thread(db, id(2), { run: 'copied' }); thread(ssh, id(2), { run: 'copied' });
  db.close(); ssh.close();
  const { DatabaseSync } = await import('node:sqlite'), codex = new DatabaseSync(h.at('codex', 'state_1.sqlite'));
  codex.exec('CREATE TABLE threads (id TEXT, cwd TEXT, title TEXT, name TEXT, originator TEXT, model TEXT, source TEXT, archived INT, created_at_ms INT, updated_at_ms INT, rollout_path TEXT)');
  const rollout = join(h.dir('codex', 'sessions'), 'rollout.jsonl'); writeFileSync(rollout, '');
  for (const n of [21, 22, 23]) codex.prepare("INSERT INTO threads VALUES (?, ?, 'hunter2', NULL, 'codex-tui', NULL, 'cli', 0, ?, ?, ?)").run(id(n), h.at('work', 'shop'), Date.now(), Date.now(), rollout);
  codex.close();
  const { activityFeed } = await import('./activity-feed.ts'), { workKey } = await import('../shared/work.ts');
  const { active, recent, projects } = (await activityFeed(() => true, true)).activity!;
  assert.deepEqual([active, recent].map((runs) => runs.map((r) => r.threadId ? `ssh ${r.threadId.slice(-2)}` : r.sessionId!.replace(/:.*-0*/, ' ')).sort()), [['ssh 01', 't3code 1'], ['codex 23', 'ssh 02']]);
  // The same id in two apps is two pieces of work, by two agents. In one building only when it is one project.
  assert.equal(new Set(active.map(workKey)).size, 2); assert.equal(new Set(active.map((r) => r.residentId)).size, 2);
  assert.deepEqual(projects.map((p) => p.name).sort(), ['Open Work', 'hunter2 project', 'shop']);

  // While T3 Code's store cannot be read, its sessions do not turn into Codex's.
  writeFileSync(h.at('.t3', 'userdata', 'statev2.sqlite'), 'not a database');
  const again = await activityFeed(() => true, true);
  assert.deepEqual(again.unsure, ['t3code']);
  assert.deepEqual(again.activity!.recent.filter((r) => r.sessionId?.startsWith('codex')).map((r) => r.sessionId), [`codex:${id(23)}`]);
});

test('a store belongs to one app, whatever points to it', { skip }, async (ctx) => {
  const h = await home(ctx), db = store(h); thread(db, id(1)); db.close();
  const { localideStore, t3Store, localideThreadUrl } = await import('./localide.ts'), { t3Threads } = await import('./local-sessions-t3.ts');
  const { t3ThreadUrl } = await import('../shared/work.ts'), count = async () => (await t3Threads(1)).length;
  const own = h.at('.localide', 'userdata', 'statev2.sqlite'), theirs = h.at('.t3', 'userdata', 'statev2.sqlite');
  assert.deepEqual([localideStore(), t3Store(), await count()], [own, theirs, 1]);
  // T3CODE_HOME is a setting of both. On T3 Code's own folder it does not make its threads Local IDE's, by a link neither.
  symlinkSync(h.at('.t3'), h.at('linked'));
  for (const folder of ['.t3', 'linked']) { process.env.T3CODE_HOME = h.at(folder); assert.deepEqual([localideStore(), await count()], [own, 1], folder); }
  // Anywhere else it is Local IDE's as before, until it is said to be T3 Code's.
  process.env.T3CODE_HOME = h.at('else'); const other = h.at('else', 'userdata', 'statev2.sqlite');
  assert.equal(localideStore(), other);
  process.env.OPENWORLD_T3CODE_DB = other; assert.deepEqual([localideStore(), t3Store()], [own, other]);
  delete process.env.OPENWORLD_T3CODE_DB;
  // Named outright as Local IDE's, it is that, and there once.
  process.env.OPENWORLD_LOCALIDE_DB = theirs; assert.deepEqual([localideStore(), await count()], [theirs, 0]);
  assert.equal(t3ThreadUrl('environment-t3', id(1))!.replace('t3code', 'localide'), localideThreadUrl('environment-t3', id(1)));
  for (const bad of ['', '..', 'x/y', 'a b', 'short']) assert.equal(t3ThreadUrl(bad, id(1)), null, bad);
});

test('T3 Code that cannot be read keeps what it said last for a minute, takes nobody with it, and hidden is hidden', { skip }, async (ctx) => {
  const h = await home(ctx), db = store(h); thread(db, id(1), { status: 'running', asked: ago(0) }); db.close();
  const { activityFeed } = await import('./activity-feed.ts'), { DatabaseSync } = await import('node:sqlite'), path = h.at('.t3', 'userdata', 'statev2.sqlite'), good = readFileSync(path);
  const feed = async () => { const { available, activity, unsure } = await activityFeed(() => true, true, async () => null); return [available, activity?.active.map((r) => r.sessionId), unsure]; };
  const there = [true, [`t3code:${id(1)}`]];
  assert.deepEqual(await feed(), [...there, []]);
  const start = Date.now(), from = performance.now();
  ctx.mock.timers.enable({ apis: ['Date'], now: start }); ctx.mock.method(performance, 'now', () => from + Date.now() - start);
  // Another kind of store, by a version that is not known, is one that cannot be read.
  rmSync(path); const changed = new DatabaseSync(path); changed.exec('CREATE TABLE something_new (id TEXT)'); changed.close();
  for (const seconds of [1, 59]) { ctx.mock.timers.setTime(start + seconds * 1000); assert.deepEqual(await feed(), [...there, ['t3code']]); }
  assert.deepEqual(await activityFeed(() => false, true, async () => null), { available: false });
  let looks = 0; assert.deepEqual(await activityFeed(() => looks++ < 1, true, async () => null), { available: false });
  ctx.mock.timers.setTime(start + 62_000); assert.deepEqual(await feed(), [false, undefined, ['t3code']]);
  writeFileSync(path, good); assert.deepEqual(await feed(), [...there, []]);
  process.env.OPENWORLD_LOCAL_SESSIONS = '0'; assert.deepEqual(await feed(), [false, undefined, []]);
});

test('a thread that is in the stores of both apps is Local IDE\'s, also with something in line behind it', { skip }, async (ctx) => {
  const h = await home(ctx), dbs = [store(h), store(h, '.localide', 'environment-ssh')];
  for (const db of dbs) { thread(db, id(1), { status: 'running' }); thread(db, id(1), { status: 'queued', ordinal: 2, asked: ago(1) }); thread(db, id(2)); db.close(); }
  const { activityFeed } = await import('./activity-feed.ts'), { active, recent } = (await activityFeed(() => true, true)).activity!;
  assert.deepEqual([active, recent].map((all) => all.map((r) => [r.threadId, r.sessionId])), [[[id(1), undefined]], [[id(2), undefined]]]);
});

test('a thread that was cut off says that nothing told its end, and that it did not finish', { skip }, async (ctx) => {
  const h = await home(ctx), db = store(h); ctx.after(() => db.close());
  thread(db, id(1), { status: 'running', asked: ago(50) }); thread(db, id(2), { status: 'completed' }); thread(db, id(3), { status: 'interrupted' }); thread(db, id(4), { status: 'running', asked: ago(2) });
  const { t3Threads } = await import('./local-sessions-t3.ts'), found = await t3Threads(30 * 60_000);
  assert.deepEqual(Object.fromEntries(found.map((t) => [Number(t.id.slice(-2)), [t.status, t.unended, t.cut]])), { 1: ['idle', true, true], 2: ['idle', undefined, undefined], 3: ['idle', undefined, true], 4: ['running', undefined, undefined] });
  // A request that was taken out of the line ran never: how the run before it ended counts.
  thread(db, id(5), { status: 'interrupted' }); thread(db, id(5), { status: 'cancelled', ordinal: 2, asked: ago(4) }); thread(db, id(6)); thread(db, id(6), { status: 'cancelled', ordinal: 2, asked: ago(4) }); thread(db, id(7), { status: 'cancelled', began: ago(9) });
  const later = await t3Threads(30 * 60_000); assert.deepEqual([5, 6, 7].map((n) => { const t = later.find((one) => one.id === id(n))!; return [t.status, t.unended, t.cut]; }), [['idle', undefined, true], ['idle', undefined, undefined], ['idle', undefined, true]]);
});
