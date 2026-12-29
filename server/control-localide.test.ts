// What the bot can do in Local IDE and T3 Code, against a stand-in for each: a command that gives and takes back grants, and a server that keeps what it
// is told in a made-up store, as the real ones do. (The real 0.6.3 and 0.1.6 were tried by hand, in folders of their own.)
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test, { type TestContext } from 'node:test';
import { WebSocketServer, type WebSocket } from 'ws';
import { closeHosts, hostControl } from './control-localide.ts';
import type { SeenSession } from './session-types.ts';
import type { Host } from './localide-words.ts';

const skip = process.platform === 'win32' ? 'the stand-in command is a shell script' : false;
const at = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
const session = (id: string) => ({ id }) as SeenSession;
type Told = { tag: string; payload: Record<string, any> };

async function host(ctx: TestContext, app: Host, over: { protocol?: number } = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'openworld-control-'))), before = { ...process.env }, base = join(root, 'base'), folder = join(base, 'userdata'), path = join(folder, 'statev2.sqlite'), calls = join(root, 'calls');
  for (const dir of [folder, join(root, 'shop', 'web', 'src'), join(root, 'scratch', 'today'), join(root, 'shop-two')]) mkdirSync(dir, { recursive: true });
  writeFileSync(calls, ''); writeFileSync(join(folder, 'environment-id'), 'environment-one\n');
  // It writes down what it was asked, and which of the variables of an app that OpenWorld was started from it can see.
  const grants = (id: string) => { writeFileSync(join(root, 'cli'), `#!/bin/sh\necho "$*|$T3CODE_HOME$NODE_OPTIONS" >> '${calls}'\n[ "$3" = issue ] && echo '{"token":"secret-token","sessionId":"${id}","expiresAt":"${at(15)}"}'\nexit 0\n`); chmodSync(join(root, 'cli'), 0o755); };
  grants('grant-1');
  Object.assign(process.env, { T3CODE_HOME: '/somewhere/else', [app === 'localide' ? 'OPENWORLD_LOCALIDE_DB' : 'OPENWORLD_T3CODE_DB']: path, [app === 'localide' ? 'OPENWORLD_T3CODE_DB' : 'OPENWORLD_LOCALIDE_DB']: join(root, 'nowhere'), OPENWORLD_LOCALIDE_CLI: join(root, 'cli'), OPENWORLD_T3CODE_CLI: join(root, 'cli') });
  const db = new DatabaseSync(path);
  db.exec(`CREATE TABLE projection_projects (project_id TEXT PRIMARY KEY, title TEXT, workspace_root TEXT, deleted_at TEXT, default_model_selection_json TEXT);
    CREATE TABLE orchestration_v2_projection_threads (thread_id TEXT PRIMARY KEY, project_id TEXT, title TEXT, updated_at TEXT, archived_at TEXT, deleted_at TEXT, payload_json TEXT);
    CREATE TABLE orchestration_v2_projection_runs (run_id TEXT PRIMARY KEY, thread_id TEXT, ordinal INTEGER, status TEXT, requested_at TEXT, completed_at TEXT, payload_json TEXT);
    CREATE TABLE orchestration_v2_projection_runtime_requests (thread_id TEXT, kind TEXT, status TEXT, created_at TEXT, resolved_at TEXT);
    CREATE TABLE orchestration_v2_projection_messages (message_id TEXT PRIMARY KEY, thread_id TEXT, run_id TEXT);
    CREATE TABLE orchestration_v2_projection_turn_items (thread_id TEXT, run_id TEXT, type TEXT, payload_json TEXT);`);
  let n = 0;
  const project = (id: string, dir: string, title = id, model: object | null = null) => db.prepare('INSERT INTO projection_projects VALUES (?, ?, ?, NULL, ?)').run(id, title, dir, model && JSON.stringify(model));
  const thread = (id: string, project = 'shop', more: object = {}) => db.prepare('INSERT INTO orchestration_v2_projection_threads VALUES (?, ?, ?, ?, NULL, NULL, ?)').run(id, project, id, at(-9), JSON.stringify(more));
  const run = (id: string, status: string, asked = -5, model: object | null = null, message = '') => { const key = `run-${++n}`; db.prepare('INSERT INTO orchestration_v2_projection_runs VALUES (?, ?, ?, ?, ?, ?, ?)').run(key, id, n, status, at(asked), /completed|interrupted/.test(status) ? at(asked + 1) : null,
    JSON.stringify({ startedAt: status === 'queued' ? null : at(asked), modelSelection: model, userMessageId: message })); return key; };
  const ends = (key: string, status = 'completed') => db.prepare('UPDATE orchestration_v2_projection_runs SET status = ?, completed_at = ? WHERE run_id = ?').run(status, at(0), key);
  const asks = (id: string, kind: string) => db.prepare("INSERT INTO orchestration_v2_projection_runtime_requests VALUES (?, ?, 'pending', ?, NULL)").run(id, kind, at(0));
  project('shop', join(root, 'shop'));
  const told: Told[] = [], signed: string[] = [], state = { answer: 'yes' as 'yes' | 'lost' | 'lost before' | 'no' | 'deaf', reached: () => {} };
  /** What the app does with what it is told: the same command does nothing the second time. */
  const act = ({ tag, payload }: Told) => {
    const has = db.prepare('SELECT thread_id AS id FROM orchestration_v2_projection_messages WHERE message_id = ?');
    if (tag === 'orchestration.launchThread') {
      const old = has.get(payload.commandId) as { id: string } | undefined, id = old?.id ?? `new-${++n}`;
      if (!old) { thread(id, payload.projectId); db.prepare('INSERT INTO orchestration_v2_projection_messages VALUES (?, ?, ?)').run(payload.initialMessage.messageId, id, run(id, 'running', 0, payload.modelSelection, payload.initialMessage.messageId)); }
      return { threadId: id };
    }
    // (An agent that does not answer when it is told to stop: the run goes on.)
    if (payload.type === 'run.interrupt') { if (state.answer !== 'deaf') ends(payload.runId, 'interrupted'); }
    else if (!has.get(payload.messageId)) {
      const open = db.prepare("SELECT run_id AS id, json_extract(payload_json, '$.steers') AS steers FROM orchestration_v2_projection_runs WHERE thread_id = ? AND status = 'running'").get(payload.threadId) as { id: string; steers: number | null } | undefined;
      db.prepare('INSERT INTO orchestration_v2_projection_messages VALUES (?, ?, ?)').run(payload.messageId, payload.threadId, open?.steers ? open.id : run(payload.threadId, open ? 'queued' : 'running', 0, null, payload.messageId));
    }
    return { sequence: 1 };
  };
  const server: Server = createServer((_, answer) => { state.reached(); answer.end(JSON.stringify({ environmentId: 'environment-one', orchestrationProtocolVersion: over.protocol ?? 2 })); });
  new WebSocketServer({ server }).on('connection', (socket: WebSocket, request) => {
    signed.push(`${request.url} ${request.headers.authorization}`);
    socket.on('message', (raw) => {
      const asked = JSON.parse(String(raw)) as Told & { id: string }; told.push(asked);
      if (state.answer === 'lost before') { state.answer = 'yes'; return socket.terminate(); }
      const value = state.answer === 'no' ? null : act(asked);
      if (state.answer === 'lost') { state.answer = 'yes'; return socket.terminate(); }
      socket.send(JSON.stringify({ _tag: 'Exit', requestId: asked.id, exit: value ? { _tag: 'Success', value } : { _tag: 'Failure', cause: [] } }));
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const port = (server.address() as { port: number }).port, open = () => writeFileSync(join(folder, 'server-runtime.json'), JSON.stringify({ port }));
  open();
  ctx.after(() => { closeHosts(); server.closeAllConnections(); server.close(); db.close(); for (const key of Object.keys(process.env)) if (!(key in before)) delete process.env[key]; Object.assign(process.env, before); setTimeout(() => rmSync(root, { recursive: true, force: true }), 300); });
  return { root, base, folder, db, project, thread, run, ends, asks, told, signed, state, open, grants, control: hostControl(app), calls: () => readFileSync(calls, 'utf8').trim().split('\n').filter(Boolean), dir: (...p: string[]) => join(root, ...p) };
}

for (const [app, name] of [['localide', 'Local IDE'], ['t3code', 'T3 Code']] as [Host, string][]) {
  test(`${name}: a message arrives once, and the same words after the turn are a new one`, { skip }, async (ctx) => {
    const h = await host(ctx, app); h.thread('one');
    assert.deepEqual(await h.control.send!(session('one'), '  Continue \n'), { ok: true, say: `${name} has your message, and the agent starts on it.` });
    const { messageId, commandId, ...rest } = h.told[0].payload;
    assert.equal(h.told[0].tag, 'orchestration.dispatchCommand'); assert.equal(messageId, commandId); assert.match(messageId, /^openworld-[0-9a-f]{64}$/);
    assert.deepEqual(rest, { type: 'message.dispatch', threadId: 'one', text: 'Continue', attachments: [], createdBy: 'user', creationSource: 'web', deliveryIntent: 'auto', dispatchMode: { type: 'start_immediately' } });
    assert.deepEqual(await h.control.send!(session('one'), 'Continue'), { ok: true, say: `${name} has that message already.` }); assert.equal(h.told.length, 1);
    assert.match((await h.control.send!(session('one'), 'Something else')).say, /waits in line/);
    h.db.exec("UPDATE orchestration_v2_projection_runs SET status = 'completed', completed_at = '2030-01-01T00:00:00Z'");
    assert.match((await h.control.send!(session('one'), 'Continue')).say, /starts on it/); assert.equal(h.told.length, 3); assert.notEqual(h.told[2].payload.messageId, messageId);
    h.db.exec("UPDATE orchestration_v2_projection_runs SET payload_json = json_set(payload_json, '$.steers', 1) WHERE status = 'running'");
    assert.equal((await h.control.send!(session('one'), 'And this')).say, `${name} gave your message to the turn that is running.`);
    // One grant for all of it, asked of this app and of no other, and it goes nowhere but into the header.
    assert.deepEqual(h.calls(), [`auth session issue --base-dir ${h.base} --ttl 15m --scope orchestration:read --scope orchestration:operate --label OpenWorld --json|`]);
    assert.deepEqual(h.signed, ['/ws?orchestrationProtocol=2 Bearer secret-token']);
  });

  test(`${name}: a thread that waits for you gets no message, also when it began to wait just now`, { skip }, async (ctx) => {
    const h = await host(ctx, app); for (const id of ['approval', 'answer', 'late']) { h.thread(id); h.run(id, 'running'); } h.asks('approval', 'command'); h.asks('answer', 'user_input');
    assert.deepEqual(await h.control.send!(session('approval'), 'Go'), { ok: false, say: `That thread waits for your approval in ${name}, so nothing was sent. Give it there first.` });
    assert.match((await h.control.send!(session('answer'), 'Go')).say, /waits for your answer/); assert.deepEqual(h.calls(), [], 'nothing was asked of the app');
    h.state.reached = () => { h.asks('late', 'file_change'); h.state.reached = () => {}; };
    assert.match((await h.control.send!(session('late'), 'Go')).say, /waits for your approval/); assert.equal(h.told.length, 0);
    assert.equal((await h.control.send!(session('late'), '  ')).ok, false); assert.equal((await h.control.send!(session('gone'), 'Go')).say, `That thread is not in ${name} any more.`);
  });

  test(`${name}: an answer that is lost is looked up, and asked again it is the same message`, { skip }, async (ctx) => {
    const h = await host(ctx, app); h.thread('one'); h.state.answer = 'lost';
    assert.match((await h.control.send!(session('one'), 'First')).say, /starts on it/);
    h.state.answer = 'lost before'; const lost = await h.control.send!(session('one'), 'Second'); assert.deepEqual([lost.ok, lost.unsure], [false, true]); assert.match(lost.say, /did not say whether/);
    h.db.exec("UPDATE orchestration_v2_projection_runs SET status = 'completed', completed_at = '2030-01-01T00:00:00Z'");
    assert.equal((await h.control.send!(session('one'), 'Second')).ok, true); assert.equal(h.told[1].payload.messageId, h.told[2].payload.messageId, 'also when a turn has ended since');
    h.state.answer = 'no'; assert.deepEqual(await h.control.send!(session('one'), 'Third'), { ok: false, say: `${name} did not take the message. Open the thread there to see why.` });
    assert.equal(h.calls().length, 1, 'a line that dropped needs no new grant');
  });

  test(`${name}: what got no answer and arrived all the same is the same message until its turn is over, and then the same words are a new one`, { skip }, async (ctx) => {
    const h = await host(ctx, app); h.thread('one'); const first = h.run('one', 'running'), ids = () => h.told.map((t) => t.payload.messageId), has = { ok: true, say: `${name} has that message already.` };
    h.state.answer = 'lost before'; assert.equal((await h.control.send!(session('one'), 'Continue')).unsure, true);
    // It gets there late, and waits in line. That the turn before it ends says nothing about it, and neither does that it goes on.
    const its = h.run('one', 'queued', 0, null, ids()[0]); h.db.prepare('INSERT INTO orchestration_v2_projection_messages VALUES (?, ?, ?)').run(ids()[0], 'one', its);
    h.ends(first); assert.deepEqual(await h.control.send!(session('one'), 'Continue'), has);
    // (Known to have arrived, it is remembered no more. So this one is lost once more.)
    h.state.answer = 'lost before'; assert.equal((await h.control.send!(session('one'), 'Go on')).unsure, true); const late = h.run('one', 'running', 0, null, ids()[1]); h.db.prepare('INSERT INTO orchestration_v2_projection_messages VALUES (?, ?, ?)').run(ids()[1], 'one', late);
    h.ends(its); h.ends(late); assert.equal((await h.control.send!(session('one'), 'Go on')).ok, true); assert.equal(h.told.length, 3); assert.notEqual(ids()[2], ids()[1]);
  });

  test(`${name}: a start that got no answer is the same one for ten minutes`, { skip }, async (ctx) => {
    const h = await host(ctx, app); h.thread('one', 'shop', { modelSelection: { model: 'mine' } }); ctx.mock.timers.enable({ apis: ['Date'], now: Date.now() }); const ids = () => h.told.map((t) => t.payload.commandId), start = (once: string) => h.control.start!(h.dir('shop'), 'Hi again', once);
    /** Not answered, and the thread is there all the same. */
    const lost = async (once: string) => { h.state.answer = 'lost before'; assert.equal((await start(once)).unsure, true); const id = `late-${once}`; h.thread(id, 'shop', { modelSelection: { model: 'mine' } }); h.db.prepare('INSERT INTO orchestration_v2_projection_messages VALUES (?, ?, ?)').run(ids().at(-1), id, h.run(id, 'running', 0)); return id; };
    const first = await lost('new-1'); ctx.mock.timers.tick(9 * 60_000); assert.deepEqual(await start('new-2'), { ok: true, say: `${name} began a thread on that already.`, id: first }); assert.equal(h.told.length, 1);
    const second = await lost('new-3'); ctx.mock.timers.tick(11 * 60_000); h.grants('grant-2'); const other = await start('new-4'); assert.ok(other.ok && other.id && other.id !== second); assert.equal(h.told.length, 3); assert.notEqual(ids()[2], ids()[1]);
  });

  test(`${name}: a request with an id is one request, whatever happened since`, { skip }, async (ctx) => {
    const h = await host(ctx, app), { send, start } = h.control as { send(s: SeenSession, text: string, once?: string): Promise<{ say: string }>; start(dir: string, text: string, once?: string): Promise<{ ok: boolean; id?: string }> };
    h.thread('one', 'shop', { modelSelection: { model: 'mine' } });
    assert.match((await send(session('one'), 'Continue', 'req-1')).say, /starts on it/);
    h.db.exec("UPDATE orchestration_v2_projection_runs SET status = 'completed', completed_at = '2030-01-01T00:00:00Z'");
    assert.equal((await send(session('one'), 'Continue', 'req-1')).say, `${name} has that message already.`); assert.equal(h.told.length, 1);
    assert.match((await send(session('one'), 'Continue', 'req-2')).say, /starts on it/); assert.equal(h.told.length, 2); assert.match(h.told[1].payload.commandId, /^openworld-[0-9a-f]{64}$/);
    const first = await start(h.dir('shop'), 'Hi', 'new-1'), again = await start(h.dir('shop'), 'Hi', 'new-1'), other = await start(h.dir('shop'), 'Hi', 'new-2');
    assert.ok(first.ok && first.id); assert.deepEqual([again.ok, again.id, h.told.length], [true, first.id, 4]); assert.notEqual(other.id, first.id);
  });

  test(`${name}: stop ends the turn that is going on, and nothing else`, { skip }, async (ctx) => {
    const h = await host(ctx, app); h.thread('one'); h.run('one', 'completed', -9); const key = h.run('one', 'running'); h.run('one', 'queued', -1); h.thread('idle'); h.run('idle', 'completed');
    assert.deepEqual(await h.control.stop!(session('one')), { ok: true, say: 'It is stopped. The next message in line goes on.' });
    const { commandId, ...rest } = h.told[0].payload; assert.deepEqual(rest, { type: 'run.interrupt', threadId: 'one', runId: key, ...(app === 'localide' ? { keepHelpers: true } : {}) });
    assert.equal((await h.control.stop!(session('one'))).ok, false); assert.deepEqual(await h.control.stop!(session('idle')), { ok: false, say: 'Nothing is running in that thread.' }); assert.equal(h.told.length, 1);
    h.run('idle', 'running'); h.state.answer = 'no'; assert.match((await h.control.stop!(session('idle'))).say, /did not stop it/);
  });

  test(`${name}: a new thread begins in the project of the folder, with the model you had there last, and asks first`, { skip }, async (ctx) => {
    const h = await host(ctx, app), mine = { instanceId: 'claudeAgent', model: 'mine', options: { effort: 'high' } };
    assert.match((await h.control.start!(h.dir('shop'), 'Hi')).say, /No model was used/);
    h.project('web', h.dir('shop', 'web')); h.project('none', h.dir('scratch'), 'No project'); h.thread('a', 'web'); h.run('a', 'completed', -20, { instanceId: 'codex', model: 'older' }); h.run('a', 'completed', -10, mine);
    h.thread('helper', 'web', { lineage: { relationshipToParent: 'subagent' } }); h.run('helper', 'completed', -1, { instanceId: 'codex', model: 'of a helper' });
    const text = 'Read the readme\nand say what it is', two = await Promise.all([h.control.start!(h.dir('shop', 'web'), text), h.control.start!(h.dir('shop', 'web'), text)]);
    assert.ok(two[0].ok && two[0].id); assert.deepEqual(two[0], two[1]); assert.equal(h.told.length, 1);
    const { commandId, initialMessage, ...rest } = h.told[0].payload; assert.equal(h.told[0].tag, 'orchestration.launchThread'); assert.deepEqual(initialMessage, { messageId: commandId, text, attachments: [] });
    assert.deepEqual(rest, { creationSource: 'web', projectId: 'web', title: 'Read the readme', modelSelection: mine, runtimeMode: 'approval-required', interactionMode: 'default', workspaceStrategy: { type: 'root' } });
    // Only in exactly that folder: one inside a project is not the project.
    for (const dir of [['shop-two'], ['scratch'], ['shop', 'web', 'src']]) assert.deepEqual(await h.control.start!(h.dir(...dir), 'Hi'), { ok: false, say: `${name} has no project for that folder yet. Choose Add project in ${name}, pick that folder, and ask again.` });
    assert.match((await h.control.start!(h.dir('not-there'), 'Hi')).say, /not on this computer/); assert.equal((await h.control.start!(h.dir('shop', 'web'), ' ')).ok, false); assert.equal(h.told.length, 1);
    h.thread('loose', 'none', { worktreePath: h.dir('scratch', 'today'), modelSelection: mine }); assert.equal((await h.control.start!(h.dir('scratch', 'today'), 'Hi')).ok, true);
    assert.deepEqual([h.told[1].payload.projectId, h.told[1].payload.workspaceStrategy], ['none', { type: 'existing_worktree', worktreePath: h.dir('scratch', 'today') }]);
    h.state.answer = 'lost before'; const lost = await h.control.start!(h.dir('shop', 'web'), 'Again'); assert.equal(lost.unsure, true); assert.match(lost.say, /before you ask again/); const again = await h.control.start!(h.dir('shop', 'web'), 'Again'); assert.ok(again.ok); assert.equal(h.told[2].payload.commandId, h.told[3].payload.commandId);
  });

  test(`${name}: closed, another app at its address, or a version nobody knows: nothing is sent, and it says so`, { skip }, async (ctx) => {
    const h = await host(ctx, app); h.thread('one'); rmSync(join(h.folder, 'server-runtime.json')); const off = { ok: false, say: `${name} is not running. Open it and ask again.` };
    assert.deepEqual(await h.control.send!(session('one'), 'Hi'), off); writeFileSync(join(h.folder, 'server-runtime.json'), '{"port":'); assert.deepEqual(await h.control.send!(session('one'), 'Hi'), off);
    writeFileSync(join(h.folder, 'environment-id'), 'environment-two\n'); h.open(); assert.deepEqual(await h.control.send!(session('one'), 'Hi'), off);
    // Its store is in the middle of a change. (One that is only locked can be read: no lock is needed for it.)
    const half = join(h.folder, 'statev2.sqlite-journal'); writeFileSync(half, 'half of a change'); assert.match((await h.control.send!(session('one'), 'Hi')).say, /could not read .* nothing was done/); rmSync(half);
    assert.deepEqual([h.told.length, h.calls().length], [0, 0]);
  });
  test(`${name}: a newer protocol is left alone`, { skip }, async (ctx) => {
    const h = await host(ctx, app, { protocol: 3 }); h.thread('one'); assert.match((await h.control.send!(session('one'), 'Hi')).say, /does not know yet/); assert.deepEqual([h.told.length, h.calls().length], [0, 0]);
  });

  test(`${name}: the grant is given back at the end, and is written nowhere`, { skip }, async (ctx) => {
    const h = await host(ctx, app); h.thread('one'); await h.control.send!(session('one'), 'Hi'); closeHosts(); closeHosts();
    for (let i = 0; i < 100 && h.calls().length < 2; i++) await new Promise((done) => setTimeout(done, 50));
    await new Promise((done) => setTimeout(done, 200)); assert.deepEqual(h.calls().slice(1), [`auth session revoke --base-dir ${h.base} grant-1|`]);
    assert.ok(!readFileSync(join(h.folder, 'statev2.sqlite')).includes('secret-token') && !existsSync(join(h.base, 'bin')));
    assert.equal((await h.control.send!(session('one'), 'Later')).ok, true, 'after that it asks for a new one'); assert.equal(h.calls().length, 3);
  });
  test(`${name}: a grant that is about to end is not used, and one that has ended is not given back`, { skip }, async (ctx) => {
    const h = await host(ctx, app); h.thread('one'); await h.control.send!(session('one'), 'Hi');
    ctx.mock.timers.enable({ apis: ['Date'], now: Date.now() + 14.9 * 60_000 }); h.grants('grant-2');
    assert.equal((await h.control.send!(session('one'), 'Ho')).ok, true); assert.equal(h.calls().length, 2); assert.equal(h.signed.length, 2);
    ctx.mock.timers.tick(16 * 60_000); closeHosts(); await new Promise((done) => setTimeout(done, 400)); assert.equal(h.calls().length, 2);
  });

  test(`${name}: a turn that does not end is not called stopped`, { skip }, async (ctx) => {
    const h = await host(ctx, app); h.thread('one'); const key = h.run('one', 'running'); h.state.answer = 'deaf';
    const item = (type: string, more: object) => h.db.prepare('INSERT INTO orchestration_v2_projection_turn_items VALUES (?, ?, ?, ?)').run('one', key, type, JSON.stringify(more));
    item('run_interrupt_request', { message: 'Stopped by user' }); ctx.mock.timers.enable({ apis: ['Date'], now: Date.now() });
    const stopping = h.control.stop!(session('one')); for (let i = 0; i < 1500 && !h.told.length; i++) await new Promise((done) => setTimeout(done, 20));
    assert.equal(h.told.length, 1);
    ctx.mock.timers.tick(14_000); assert.deepEqual(await stopping, { ok: false, say: `${name} was told to stop it and has not said that it ended. Look at the thread there.`, unsure: true });
    // The app writes down that the agent did not answer.
    item('run_interrupt_request', { unresponsiveAt: at(0) });
    assert.deepEqual(await h.control.stop!(session('one')), { ok: false, say: `${name} told the agent to stop, and the agent does not answer. Open the thread in ${name} and press Force stop.` });
  });

  test(`${name}: it is stopped when the turn says so or a later one goes on, and not when it cannot be found`, { skip }, async (ctx) => {
    const h = await host(ctx, app); h.state.answer = 'deaf'; ctx.mock.timers.enable({ apis: ['Date'], now: Date.now() }); let n = 0;
    /** What is said when this happens after the agent was told to stop. Then the time is up. */
    const when = async (happens: (id: string, key: string) => void) => { const id = `t-${++n}`; h.thread(id); h.run(id, 'completed', -9); const key = h.run(id, 'running'), told = h.told.length, stopping = h.control.stop!(session(id)); while (h.told.length === told) await new Promise((done) => setTimeout(done, 20)); happens(id, key); await new Promise((done) => setTimeout(done, 300)); ctx.mock.timers.tick(14_000); return stopping; };
    const sql = (text: string) => (id: string, key: string) => { h.db.exec(text.replaceAll('$id', `'${id}'`).replaceAll('$run', `'${key}'`)); }, stopped = { ok: true, say: 'It is stopped.' }, unknown = { ok: false, say: `${name} was told to stop it and has not said that it ended. Look at the thread there.`, unsure: true };
    const run = 'UPDATE orchestration_v2_projection_runs SET', gone = 'DELETE FROM orchestration_v2_projection_runs WHERE run_id = $run';
    for (const status of ['completed', 'cancelled', 'interrupted', 'failed', 'rolled_back']) assert.deepEqual(await when(sql(`${run} status = '${status}' WHERE run_id = $run`)), stopped, status);
    assert.deepEqual(await when(sql(`${run} status = 'a later word', completed_at = '2030-01-01T00:00:00Z' WHERE run_id = $run`)), stopped);
    assert.deepEqual(await when((id, key) => { sql(gone)(id, key); h.run(id, 'running', 0); }), stopped);
    // The turn is gone, the whole thread is, it was put away while the turn goes on, or it is called something that nobody knows.
    for (const text of [gone, `${gone}; DELETE FROM orchestration_v2_projection_threads WHERE thread_id = $id`, "UPDATE orchestration_v2_projection_threads SET archived_at = '2030-01-01T00:00:00Z' WHERE thread_id = $id", `${run} status = 'a later word' WHERE run_id = $run`]) assert.deepEqual(await when(sql(text)), unknown, text);
  });

  test(`${name}: what was called off goes no further, whatever step it is at`, { skip }, async (ctx) => {
    const h = await host(ctx, app), over = { ok: false, say: 'Stopped.' }; h.thread('one', 'shop', { modelSelection: { model: 'mine' } }); h.run('one', 'running');
    const all = async (off: () => string) => { for (const act of [() => h.control.send!(session('one'), 'Hi', 'off-1', off), () => h.control.start!(h.dir('shop'), 'Hi', 'off-2', off), () => h.control.stop!(session('one'), off)]) assert.deepEqual(await act(), over); assert.equal(h.told.length, 0); };
    // At once, no grant is asked for. When the app answers to its address, neither.
    await all(() => 'Stopped.'); assert.deepEqual(h.calls(), []);
    let near = false; h.state.reached = () => { near = true; }; assert.deepEqual(await h.control.send!(session('one'), 'Hi', 'off-1', () => (near ? 'Stopped.' : '')), over); assert.deepEqual(h.calls(), []);
    // While the grant is on its way, which takes the longest. It is good for the next time.
    await all(() => (h.calls().length ? 'Stopped.' : '')); assert.equal(h.signed.length, 0);
    assert.equal((await h.control.send!(session('one'), 'Hi', 'off-1')).ok, true, 'the same request, wanted after all'); assert.deepEqual([h.calls().length, h.told.length], [1, 1]);
  });

  test(`${name}: a start that was called off and asked for again meanwhile begins once`, { skip }, async (ctx) => {
    const h = await host(ctx, app); h.thread('one', 'shop', { modelSelection: { model: 'mine' } });
    const two = await Promise.all([h.control.start!(h.dir('shop'), 'Hi', 'first', () => (h.calls().length ? 'Stopped.' : '')), h.control.start!(h.dir('shop'), 'Hi', 'second')]);
    assert.deepEqual([two[0].ok, two[0], h.told.length], [true, two[1], 1]);
  });
}
