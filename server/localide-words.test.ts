// The threads and words of Local IDE and T3 Code, read from a store made with the tables of Local IDE 0.6.3 and T3 Code 0.1.6. Everything in it is made up.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test, { type TestContext } from 'node:test';
import { hostSessions, hostThreads, hostWords, type Host } from './localide-words.ts';

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString(), DAY_AGO = () => Date.now() - 86_400_000;
const HOST: [Host, string][] = [['localide', 'OPENWORLD_LOCALIDE_DB'], ['t3code', 'OPENWORLD_T3CODE_DB']];

function home(ctx: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'openworld-words-')), before = { ...process.env };
  ctx.after(() => { for (const key of Object.keys(process.env)) if (!(key in before)) delete process.env[key]; Object.assign(process.env, before); rmSync(root, { recursive: true, force: true }); });
  delete process.env.T3CODE_HOME;
  for (const [app, key] of HOST) process.env[key] = join(root, app, 'userdata', 'statev2.sqlite');
  return root;
}
function store(root: string, app: Host) {
  const folder = join(root, app, 'userdata'), path = join(folder, 'statev2.sqlite'); mkdirSync(folder, { recursive: true }); writeFileSync(join(folder, 'environment-id'), `environment-${app}\n`);
  const db = new DatabaseSync(path);
  db.exec(`CREATE TABLE projection_projects (project_id TEXT PRIMARY KEY, title TEXT, workspace_root TEXT, deleted_at TEXT, default_model_selection_json TEXT);
    CREATE TABLE orchestration_v2_projection_threads (thread_id TEXT PRIMARY KEY, project_id TEXT, title TEXT, created_at TEXT, updated_at TEXT, archived_at TEXT, deleted_at TEXT, payload_json TEXT);
    CREATE TABLE orchestration_v2_projection_runs (run_id TEXT PRIMARY KEY, thread_id TEXT, ordinal INTEGER, status TEXT, requested_at TEXT, completed_at TEXT, payload_json TEXT);
    CREATE TABLE orchestration_v2_projection_runtime_requests (runtime_request_id TEXT PRIMARY KEY, thread_id TEXT, kind TEXT, status TEXT, created_at TEXT, resolved_at TEXT);
    CREATE TABLE orchestration_v2_projection_turn_items (turn_item_id TEXT PRIMARY KEY, thread_id TEXT, run_id TEXT, ordinal INTEGER, type TEXT, updated_at TEXT, payload_json TEXT);
    INSERT INTO projection_projects VALUES ('shop', 'Shop', '/work/shop', NULL, NULL), ('none', 'No project', '/work/scratch', NULL, NULL), ('old', 'Old', '/work/old', '2026-01-01T00:00:00Z', NULL);`);
  let n = 0;
  const thread = (id: string, over: { title?: string; project?: string; at?: number; lineage?: object; archived?: string; worktree?: string | null } = {}) => db.prepare('INSERT INTO orchestration_v2_projection_threads VALUES (?, ?, ?, ?, ?, ?, NULL, ?)')
    .run(id, over.project ?? 'shop', over.title ?? id, ago(over.at ?? 60), ago(over.at ?? 60), over.archived ?? null, JSON.stringify({ worktreePath: over.worktree ?? null, modelSelection: { instanceId: 'codex', model: 'first-pick' }, lineage: { relationshipToParent: null, ...over.lineage } }));
  const run = (id: string, status: string, asked: number, over: { began?: boolean } = {}) => {
    const key = `run-${++n}`, ended = /completed|failed|interrupted|cancelled/.test(status) ? ago(asked - 1) : null;
    db.prepare('INSERT INTO orchestration_v2_projection_runs VALUES (?, ?, ?, ?, ?, ?, ?)').run(key, id, n, status, ago(asked), ended, JSON.stringify({ modelSelection: { instanceId: 'codex', model: 'last-used' }, startedAt: over.began ?? status !== 'queued' ? ago(asked) : null }));
    return key;
  };
  const item = (id: string, key: string | null, type: string, payload: object, at = 1) => db.prepare('INSERT INTO orchestration_v2_projection_turn_items VALUES (?, ?, ?, ?, ?, ?, ?)').run(`item-${++n}`, id, key, n, type, ago(at), JSON.stringify(payload));
  const asks = (id: string, kind: string, at: number, status = 'pending') => db.prepare('INSERT INTO orchestration_v2_projection_runtime_requests VALUES (?, ?, ?, ?, ?, ?)').run(`ask-${++n}`, id, kind, status, ago(at), status === 'pending' ? null : ago(at));
  return { db, path, thread, run, item, asks };
}

for (const [app] of HOST) {
  test(`${app}: never here is none, and one that cannot be read is no "none"`, async (ctx) => {
    const root = home(ctx);
    assert.deepEqual(await hostThreads(app, 0), []); assert.deepEqual(await hostWords(app)('any', 5), []);
    const { db } = store(root, app); db.exec('ALTER TABLE orchestration_v2_projection_threads RENAME COLUMN title TO headline'); db.close();
    await assert.rejects(hostThreads(app, 0), 'a newer version that keeps them another way');
    writeFileSync(process.env[HOST.find(([a]) => a === app)![1]]!, 'not a store at all, but long enough to be looked at as one'.repeat(20));
    await assert.rejects(hostThreads(app, 0)); await assert.rejects(hostWords(app)('any', 5));
  });

  test(`${app}: each thread by its title, its project and how it stands`, async (ctx) => {
    const { db, thread, run, item, asks } = store(home(ctx), app);
    thread('running'); item('running', run('running', 'running', 90), 'command_execution', { input: 'npm test -- hunter2' }, 2);
    thread('cut-off'); item('cut-off', run('cut-off', 'running', 90), 'command_execution', { input: 'npm test' }, 45);
    thread('approval'); run('approval', 'running', 5); asks('approval', 'command', 4);
    thread('question'); run('question', 'completed', 5); asks('question', 'user_input', 4);
    thread('answered'); run('answered', 'completed', 9); asks('answered', 'user_input', 8, 'resolved');
    thread('asked-long-ago'); run('asked-long-ago', 'interrupted', 50); asks('asked-long-ago', 'command', 49); run('asked-long-ago', 'completed', 5);
    thread('in-line'); run('in-line', 'completed', 9); run('in-line', 'queued', 3);
    thread('works-with-line'); item('works-with-line', run('works-with-line', 'running', 9), 'reasoning', {}); run('works-with-line', 'queued', 3);
    thread('failed'); run('failed', 'failed', 9); run('failed', 'cancelled', 3, { began: false });
    thread('new'); thread('putting-away'); run('putting-away', 'waiting', 2);
    thread('helper', { lineage: { relationshipToParent: 'subagent' } }); thread('side', { lineage: { sideChat: true } }); thread('step', { lineage: { workflowStep: 1 } }); thread('archived', { archived: ago(1) }); thread('of-a-removed-project', { project: 'old' });
    thread('long-ago', { at: 5000 }); thread('open-since-long-ago', { at: 5000 }); run('open-since-long-ago', 'queued', 5000);
    db.close();
    const states = Object.fromEntries((await hostThreads(app, DAY_AGO())).map((t) => [t.title, t.status]));
    assert.deepEqual(states, { running: 'running', 'cut-off': 'idle', approval: 'waiting', question: 'waiting', answered: 'idle', 'asked-long-ago': 'idle', 'in-line': 'queued', 'works-with-line': 'running', failed: 'failed', new: 'idle', 'putting-away': 'running', 'open-since-long-ago': 'queued' });
    assert.ok((await hostThreads(app, 0)).some((t) => t.title === 'long-ago'));
    const { startedAt, updatedAt, ...session } = (await hostSessions(app)(0)).find((s) => s.id === 'running')!;
    assert.deepEqual(session, { id: 'running', dir: '/work/shop', label: app === 'localide' ? 'Local IDE' : 'T3 Code', title: 'running', model: 'last-used', status: 'running', doing: 'Running the tests', href: `${app}://threads/environment-${app}/running` });
    assert.ok(Date.parse(startedAt) < updatedAt);
  });

  test(`${app}: two threads of one name in one folder stay two, the last used first`, async (ctx) => {
    const { db, thread } = store(home(ctx), app);
    thread('one', { title: 'Fix the login page', at: 30 }); thread('two', { title: 'Fix the login page', at: 10 }); thread('loose', { project: 'none', worktree: '/work/scratch/today' }); thread('bare', { project: 'none' }); db.close();
    assert.deepEqual((await hostThreads(app, 0)).filter((t) => t.title === 'Fix the login page').map((t) => [t.id, t.project]), [['two', 'Shop'], ['one', 'Shop']]);
    const loose = (await hostSessions(app)(0)).filter((s) => /loose|bare/.test(s.id)).sort((a, b) => a.id.localeCompare(b.id));
    assert.deepEqual(loose.map((s) => [s.dir, s.model]), [[homedir(), 'first-pick'], ['/work/scratch/today', 'first-pick']]);
    assert.equal((await hostThreads(app, 0)).find((t) => t.id === 'loose')!.project, '');
  });

  test(`${app}: the last words, the oldest first, and only yours and the agent's`, async (ctx) => {
    const { db, path, thread, run, item } = store(home(ctx), app); thread('talk'); thread('other'); const key = run('talk', 'running', 5);
    item('talk', key, 'user_message', { text: 'one', createdBy: 'user', startedAt: ago(9) }); item('talk', key, 'assistant_message', { text: 'two' }); item('talk', key, 'command_execution', { input: 'ls', text: 'no words' });
    item('talk', key, 'user_message', { text: 'from another agent', createdBy: 'agent' }); item('talk', key, 'user_message', { text: 'a notice', createdBy: 'system' }); item('talk', key, 'assistant_message', { text: '  ' });
    item('talk', key, 'user_message', { text: 'three, from a version that does not say who' }); item('talk', key, 'assistant_message', { text: 'x'.repeat(9000) }); item('other', null, 'user_message', { text: 'elsewhere', createdBy: 'user' }); db.close();
    const print = () => createHash('sha256').update(readFileSync(path)).digest('hex'), before = print(), words = await hostWords(app)('talk', 10);
    assert.deepEqual(words.map((w) => [w.from, w.text.slice(0, 8), w.text.length]), [['you', 'one', 3], ['agent', 'two', 3], ['you', 'three, f', 43], ['agent', 'xxxxxxxx', 4001]]);
    assert.ok(words.every((w) => Date.parse(w.at!) > 0) && Date.parse(words[0].at!) < Date.now() - 8 * 60_000);
    assert.deepEqual((await hostWords(app)('talk', 2)).map((w) => w.from), ['you', 'agent']); assert.deepEqual(await hostWords(app)('gone', 5), []); assert.deepEqual(await hostWords(app)('talk', 0), []);
    await hostThreads(app, 0); assert.equal(print(), before, 'a read leaves the store as it was');
  });
}

test('one store is one app: Local IDE pointed at the store of T3 Code keeps it', async (ctx) => {
  const root = home(ctx), { db, thread } = store(root, 't3code'); thread('one'); db.close();
  process.env.OPENWORLD_LOCALIDE_DB = process.env.OPENWORLD_T3CODE_DB;
  assert.equal((await hostThreads('localide', 0)).length, 1); assert.deepEqual(await hostThreads('t3code', 0), []);
});

test('a store that its app has closed gets no files beside it, whoever reads it', async (ctx) => {
  const root = home(ctx), { readLocalIdeActivity, localideSessionIds } = await import('./localide.ts'), { t3Threads } = await import('./local-sessions-t3.ts');
  for (const [app] of HOST) {
    const { db, path, thread, run } = store(root, app); thread('one'); run('one', 'running', 1);
    db.exec(`PRAGMA journal_mode = WAL; CREATE TABLE orchestration_v2_projection_provider_threads (provider_thread_id TEXT, payload_json TEXT, driver TEXT);
      CREATE TABLE orchestration_v2_projection_subagents (subagent_id TEXT, thread_id TEXT, child_thread_id TEXT, provider TEXT, provider_instance_id TEXT, payload_json TEXT, started_at TEXT, completed_at TEXT, status TEXT);
      ALTER TABLE orchestration_v2_projection_runs ADD COLUMN provider TEXT; ALTER TABLE orchestration_v2_projection_runs ADD COLUMN provider_instance_id TEXT; ALTER TABLE orchestration_v2_projection_runs ADD COLUMN provider_thread_id TEXT;`); db.close();
    const names = () => readdirSync(dirname(path)).sort(), before = names(); assert.deepEqual(before, ['environment-id', 'statev2.sqlite']);
    assert.equal((await hostThreads(app, 0)).length, 1); await hostWords(app)('one', 5); assert.deepEqual(await localideSessionIds(path), []);
    if (app === 'localide') assert.equal((await readLocalIdeActivity(path))!.active.length, 1); else assert.equal((await t3Threads(60_000 * 30, Date.now(), path)).length, 1);
    assert.deepEqual(names(), before, app);
  }
});

test('what waits in an app that crashed waits for nobody, also after its number went to another program', { skip: process.platform === 'win32' && 'nobody says there when a program began' }, async (ctx) => {
  const root = home(ctx), path = process.env.PATH, bin = join(root, 'bin'), real = performance.now.bind(performance); let later = 0;
  ctx.mock.method(performance, 'now', () => real() + later); mkdirSync(bin); ctx.after(() => { process.env.PATH = path; }); process.env.PATH = `${bin}${delimiter}${path}`;
  const began = (at: string | null) => { writeFileSync(join(bin, 'ps'), at ? `#!/bin/sh\necho "${process.pid} ${at}"\n` : '#!/bin/sh\nexit 1\n'); chmodSync(join(bin, 'ps'), 0o755); later += 11_000; };
  const { hostOf } = await import('./localide.ts');
  for (const [app] of HOST) {
    const { db, path: file, thread, run, asks } = store(root, app), how = async () => Object.fromEntries((await hostThreads(app, 0)).map((t) => [t.title, t.status]));
    thread('asks'); run('asks', 'running', 300); asks('asks', 'command', 290); thread('just'); run('just', 'running', 20); asks('just', 'command', 15); db.close();
    // Nothing says whether it runs: half an hour.
    began('Thu Jan  1 00:00:00 2026'); assert.deepEqual([await hostOf(file), await how()], [null, { asks: 'idle', just: 'waiting' }]);
    writeFileSync(join(dirname(file), 'server-runtime.json'), JSON.stringify({ version: 1, pid: process.pid, startedAt: ago(400) }));
    // It really runs, since before that was written: it stays as the app shows it, for as long as that takes.
    assert.deepEqual([typeof await hostOf(file), await how()], ['object', { asks: 'waiting', just: 'waiting' }]);
    // The computer was started again, and another program has that number.
    began(new Date(Date.now() - 60_000).toString().replace(/^(\w+ \w+ \d+) (\d+) ([\d:]+).*/, '$1 $3 $2')); assert.deepEqual([await hostOf(file), await how()], ['gone', { asks: 'idle', just: 'idle' }]);
  }
});

test('while a store cannot be read, the sessions that its app runs are the ones it said last, for everybody who asks', async (ctx) => {
  const root = home(ctx), { localideSessionIds, localideStore, t3Store } = await import('./localide.ts'), { t3SessionIds } = await import('./local-sessions-t3.ts'), { DatabaseSync } = await import('node:sqlite');
  Object.assign(process.env, { OPENWORLD_LOCALIDE_DB: join(root, 'ids-ssh.sqlite'), OPENWORLD_T3CODE_DB: join(root, 'ids-t3.sqlite') });
  for (const [path, ask] of [[localideStore(), () => localideSessionIds()], [t3Store(), t3SessionIds]] as const) {
    assert.deepEqual(await ask(), []); const db = new DatabaseSync(path); db.exec('CREATE TABLE orchestration_v2_projection_provider_threads (payload_json TEXT)');
    db.prepare('INSERT INTO orchestration_v2_projection_provider_threads VALUES (?)').run(JSON.stringify({ nativeThreadRef: { nativeId: path } })); db.close();
    assert.deepEqual(await ask(), [path]); const good = readFileSync(path); writeFileSync(path, 'this is no store'.repeat(100)); assert.deepEqual([await ask(), await ask()], [[path], [path]]);
    writeFileSync(path, good); assert.deepEqual(await ask(), [path]);
    // As long as nobody wrote in it, it is not read again.
    const other = path.replace('ids', 'IDS'), then = new Date(1_798_000_000_000); utimesSync(path, then, then); assert.deepEqual(await ask(), [path]);
    writeFileSync(path, Buffer.from(good.toString('latin1').replace(path, other), 'latin1')); utimesSync(path, then, then); assert.deepEqual(await ask(), [path]); utimesSync(path, new Date(), new Date()); assert.deepEqual(await ask(), [other]);
    utimesSync(path, then, then); writeFileSync(path, good); assert.deepEqual(await ask(), [path]); // (It is not there while it is moved, or its app is updated.)
    rmSync(path); assert.deepEqual([await ask(), await ask()], [[path], [path]]);
  }
});
