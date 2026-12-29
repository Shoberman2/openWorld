import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { chmodSync, closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { delimiter, join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { WebSocketServer } from 'ws';
import { codexControl } from './control-codex.ts';
import type { Done, SeenSession } from './session-types.ts';

const sqlite = await import('node:sqlite').catch(() => null), skip = process.platform === 'win32' ? 'a Unix socket' : sqlite ? false : 'this Node has no SQLite';
const ID = '00000000-0000-4000-8000-000000000001', { stop } = codexControl as Required<typeof codexControl>;
const { send, start } = codexControl as { send(s: SeenSession, text: string, once?: string): Promise<Done>; start(dir: string, text: string, once?: string): Promise<Done & { id?: string }> };
const session = (label = 'Codex desktop'): SeenSession => ({ id: ID, dir: '/work/shop', label, title: 't', model: null, status: 'idle', startedAt: '', updatedAt: 0 });
const line = (type: string, payload: object) => JSON.stringify({ timestamp: new Date(Date.now() - 10_000).toISOString(), type, payload }) + '\n';
const BEGAN = line('event_msg', { type: 'task_started' }), DONE = line('event_msg', { type: 'task_complete' }), STOPPED = line('event_msg', { type: 'turn_aborted' });
const ASKS = BEGAN + line('response_item', { type: 'function_call', name: 'request_user_input', call_id: 'c', arguments: '{}' });

/** What the server says when its answer never comes: the connection is gone. */
const LOST = Symbol('lost');

/** A home of Codex with one thread, a `codex` command that notes what it was asked, and, when wanted, a shared server. */
function codex(ctx: TestContext, rollout: string) {
  // (Not in the usual place for these: the name of a socket has room for about a hundred letters.)
  const root = realpathSync(mkdtempSync('/tmp/owc-')), before = { CODEX_HOME: process.env.CODEX_HOME, PATH: process.env.PATH }, notes = join(root, 'asked'), closers: (() => void)[] = [];
  ctx.after(() => { closers.forEach((close) => close()); for (const [k, v] of Object.entries(before)) if (v === undefined) delete process.env[k]; else process.env[k] = v; rmSync(root, { recursive: true, force: true }); });
  mkdirSync(join(root, 'bin')); mkdirSync(join(root, 'app-server-control')); mkdirSync(join(root, 'sessions'));
  Object.assign(process.env, { CODEX_HOME: root, PATH: `${join(root, 'bin')}${delimiter}${before.PATH}` });
  writeFileSync(join(root, 'bin', 'codex'), `#!/bin/sh\nprintf '%s\\n' "$*" >> '${notes}'\n`); chmodSync(join(root, 'bin', 'codex'), 0o755);
  writeFileSync(join(root, 'sessions', 'r.jsonl'), rollout);
  const db = new sqlite!.DatabaseSync(join(root, 'state_5.sqlite'));
  db.exec('CREATE TABLE threads (id TEXT, cwd TEXT, source TEXT, rollout_path TEXT, updated_at INTEGER)');
  db.prepare('INSERT INTO threads VALUES (?,?,?,?,?)').run(ID, '/work/shop', 'vscode', join(root, 'sessions', 'r.jsonl'), Math.floor(Date.now() / 1000)); db.close();
  return { root, commands: () => (existsSync(notes) ? readFileSync(notes, 'utf8').trim().split('\n') : []),
    /** A program has the thread. (A lock file that nobody holds is a leftover: on a Mac it counts that somebody has it open, on Linux that it is locked.) */
    async open() {
      const lock = join(root, 'thread-writer-locks', `${ID}.lock`); mkdirSync(join(root, 'thread-writer-locks'), { recursive: true }); writeFileSync(lock, '');
      if (process.platform !== 'linux') { const fd = openSync(lock, 'r'); closers.push(() => closeSync(fd)); return; }
      const holder = spawn('sh', ['-c', 'exec 9<"$0"; flock 9; echo held; exec sleep 60', lock], { stdio: ['ignore', 'pipe', 'ignore'] }); closers.push(() => { holder.kill(); });
      await once(holder.stdout, 'data');
    },
    /** `answers`: what it says to a method, by what it was asked so far. An Error is a no. */
    async server(answers: Record<string, (asked: string[]) => unknown>) {
      const asked: string[] = [], params: Record<string, any> = {}, http = createServer(), ws = new WebSocketServer({ server: http });
      ws.on('connection', (c) => c.on('message', (data) => {
        const m = JSON.parse(String(data)); if (m.id == null) return;
        if (m.method !== 'initialize') asked.push(m.method); params[m.method] = m.params;
        // What it tells and asks everybody comes in between.
        c.send(JSON.stringify({ method: 'thread/status/changed', params: {} })); c.send(JSON.stringify({ id: m.id, method: 'item/commandExecution/requestApproval', params: {} }));
        const said = m.method === 'initialize' ? {} : answers[m.method]?.(asked) ?? new Error(`unknown variant ${m.method}`);
        if (said === LOST) return c.terminate();
        c.send(JSON.stringify(said instanceof Error ? { id: m.id, error: { code: -32600, message: said.message } } : { id: m.id, result: said }));
      }));
      await new Promise<void>((up) => http.listen(join(root, 'app-server-control', 'app-server-control.sock'), up));
      closers.push(() => { ws.clients.forEach((c) => c.terminate()); http.close(); });
      return { asked, params };
    } };
}
const stands = (type: string, ...activeFlags: string[]) => ({ thread: { id: ID, status: type === 'active' ? { type, activeFlags } : { type } } });

test('a message begins a turn, waits in line, or is not sent, by what the session is doing', { skip }, async (ctx) => {
  const c = codex(ctx, BEGAN + DONE); let now: unknown = stands('idle');
  const s = await c.server({ 'thread/read': () => now, 'turn/start': () => ({}), 'thread/queue/add': () => ({}) });
  assert.deepEqual(await send(session(), '  Fix the cart  '), { ok: true, say: 'Codex has it and is at work.' });
  assert.deepEqual([s.asked, s.params['turn/start']], [['thread/read', 'turn/start'], { threadId: ID, input: [{ type: 'text', text: 'Fix the cart', text_elements: [] }] }]);
  assert.equal(s.params.initialize.clientInfo.name, 'openworld');
  now = stands('active');
  assert.match((await send(session(), 'And the header')).say, /^It is in line\./);
  assert.equal(s.asked.at(-1), 'thread/queue/add');
  now = stands('active', 'waitingOnApproval');
  assert.deepEqual([(await send(session(), 'yes')).ok, s.asked.at(-1)], [false, 'thread/read']);
  assert.equal((await send(session(), '  ')).ok, false);
  assert.equal((await send({ ...session(), id: '00000000-0000-4000-8000-000000000002' }, 'hi')).ok, false);
  assert.deepEqual(c.commands(), []);
});

test('nothing is sent to a session whose own file says that it waits', { skip }, async (ctx) => {
  const c = codex(ctx, ASKS), s = await c.server({ 'thread/read': () => stands('idle'), 'turn/start': () => ({}) });
  assert.match((await send(session(), 'hello')).say, /waits for an answer/);
  assert.deepEqual([s.asked, c.commands()], [[], []]);
});

test('a session that another program has open is written to through the line of Codex', { skip }, async (ctx) => {
  const c = codex(ctx, BEGAN + DONE); await c.open();
  assert.match((await send(session(), '--message; rm -rf "x" $HOME')).say, /within about ten seconds/);
  assert.deepEqual(c.commands(), [`queue --thread=${ID} --message=--message; rm -rf "x" $HOME`]);
  // The shared server runs and does not have it: Codex says whether somebody else does.
  const s = await c.server({ 'thread/read': () => stands('notLoaded'), 'thread/resume': () => new Error(`thread ${ID} already has an active writer`) });
  assert.equal((await send(session(), 'again')).ok, true);
  assert.deepEqual([s.asked, c.commands().length], [['thread/read', 'thread/resume'], 2]);
  // After a stop Codex would leave it in line, so it is not put there.
  writeFileSync(join(c.root, 'sessions', 'r.jsonl'), BEGAN + STOPPED);
  assert.match((await send(session(), 'more')).say, /was stopped.*Codex desktop/);
  assert.equal(c.commands().length, 2);
});

test('a session that is open nowhere is opened in the shared server first', { skip }, async (ctx) => {
  const c = codex(ctx, BEGAN + STOPPED), s = await c.server({ 'thread/read': (asked) => stands(asked.includes('thread/resume') ? 'idle' : 'notLoaded'), 'thread/resume': () => ({}), 'turn/start': () => ({}) });
  assert.equal((await send(session('Codex'), 'go on')).ok, true);
  assert.deepEqual(s.asked, ['thread/read', 'thread/resume', 'thread/read', 'turn/start']);
  assert.deepEqual(s.params['thread/resume'], { threadId: ID, excludeTurns: true });
});

test('only what runs in the shared server is stopped, and it says when it has', { skip }, async (ctx) => {
  const c = codex(ctx, BEGAN);
  assert.deepEqual(await stop(session('Codex in VS Code')), { ok: false, say: 'Only Codex in VS Code can stop this one. Stop it there.' });
  let turn = 'inProgress', at = 'active', line: unknown[] = [];
  const s = await c.server({ 'thread/read': (asked) => stands(asked.includes('turn/interrupt') ? 'idle' : at), 'thread/turns/list': () => ({ data: [{ id: 'turn-9', status: turn }] }), 'turn/interrupt': () => ({}), 'thread/queue/list': () => ({ data: line }) });
  assert.deepEqual(await stop(session()), { ok: true, say: 'It has stopped.' });
  assert.deepEqual(s.params['turn/interrupt'], { threadId: ID, turnId: 'turn-9' });
  s.asked.length = 0; line = [{}];
  assert.match((await stop(session())).say, /^It has stopped\. What was in line/);
  s.asked.length = 0; turn = 'completed';
  assert.match((await stop(session())).say, /^Nothing was going on/);
  at = 'notLoaded';
  assert.equal((await stop(session())).ok, false);
  // One that cannot be found is not one in which nothing goes on.
  assert.deepEqual(await stop({ ...session(), id: ID.replace(/1$/, '2') }), { ok: false, say: 'That Codex session is not there any more.' });
  assert.ok(!s.asked.includes('turn/interrupt'));
  assert.deepEqual(c.commands(), []);
});

test('a new session begins in a folder that is there', { skip }, async (ctx) => {
  const c = codex(ctx, ''), s = await c.server({ 'thread/start': () => ({ thread: { id: ID } }), 'turn/start': () => ({}) });
  assert.deepEqual(await start(c.root, 'Name a boat'), { ok: true, say: 'A new Codex session is at work in that folder.', id: ID });
  assert.deepEqual([s.params['thread/start'], s.params['turn/start'].threadId], [{ cwd: c.root, threadSource: 'user' }, ID]);
  for (const [dir, words] of [[join(c.root, 'nowhere'), 'x'], ['shop', 'x'], [c.root, ' ']]) assert.equal((await start(dir, words)).ok, false);
  assert.equal(s.asked.length, 2);
});

test('without the shared server it is started the way Codex has for it, and no command is said to be no command', { skip }, async (ctx) => {
  const c = codex(ctx, BEGAN + DONE);
  writeFileSync(join(c.root, 'app-server-control', 'app-server-control.sock'), ''); // Left over from one that is gone.
  assert.equal((await start(c.root, 'x')).ok, false);
  assert.deepEqual(c.commands(), ['app-server daemon start']);
  process.env.PATH = join(c.root, 'nowhere');
  assert.match((await start(c.root, 'x')).say, /command is not on this computer/);
});

test('a request whose answer was lost is looked for before it is sent again, and arrives once', { skip }, async (ctx) => {
  const c = codex(ctx, BEGAN + DONE), turns: object[] = [], line: object[] = []; let at = 'idle', arrives = true, lose = true, silent = false;
  const s = await c.server({ 'thread/read': () => stands(at), 'thread/queue/list': () => ({ data: line }), 'thread/turns/list': () => (silent ? LOST : { data: turns }),
    'turn/start': () => { if (arrives) turns.unshift({ id: 't', status: 'inProgress', items: [{ type: 'userMessage', clientId: s.params['turn/start'].clientUserMessageId }] }); return lose ? LOST : {}; },
    'thread/queue/add': () => { line.push({ id: 'q', clientUserMessageId: s.params['thread/queue/add'].clientUserMessageId }); return lose ? LOST : {}; } });
  const times = (method: string) => s.asked.filter((one) => one === method).length, unsure = { ok: false, say: 'Codex has not said that it has your message. Look at the session before you send it again.', unsure: true };
  assert.deepEqual(await send(session(), 'Fix the cart', 'req-1'), unsure);
  assert.equal(s.params['turn/start'].clientUserMessageId, 'openworld-req-1');
  assert.deepEqual([await send(session(), 'Fix the cart', 'req-1'), times('turn/start')], [{ ok: true, say: 'Codex has that message already.' }, 1]);
  // The same words of another request are another message. This one waits in line.
  at = 'active'; assert.deepEqual(await send(session(), 'Fix the cart', 'req-2'), unsure);
  assert.deepEqual([(await send(session(), 'Fix the cart', 'req-2')).ok, times('thread/queue/add')], [true, 1]);
  // It never got there: it goes again, under the same id. While Codex does not say whether it did, it does not.
  at = 'idle'; arrives = false; assert.deepEqual(await send(session(), 'And the header', 'req-3'), unsure);
  silent = true; assert.deepEqual([await send(session(), 'And the header', 'req-3'), times('turn/start')], [unsure, 2]);
  silent = lose = false; assert.deepEqual([(await send(session(), 'And the header', 'req-3')).say, times('turn/start'), s.params['turn/start'].clientUserMessageId], ['Codex has it and is at work.', 3, 'openworld-req-3']);
  // Twice at the same time.
  const both = await Promise.all([send(session(), 'Now', 'req-4'), send(session(), 'Now', 'req-4')]); assert.deepEqual([both[0], times('turn/start')], [both[1], 4]);
});

test('a session that may have begun is not begun a second time', { skip }, async (ctx) => {
  const c = codex(ctx, ''), turns: object[] = []; let arrives = true, lose = true, next = 0;
  const s = await c.server({ 'thread/start': () => ({ thread: { id: `thread-${++next}` } }), 'thread/queue/list': () => ({ data: [] }), 'thread/turns/list': () => ({ data: turns }),
    'turn/start': () => { if (arrives) turns.push({ items: [{ clientId: s.params['turn/start'].clientUserMessageId }] }); return lose ? LOST : {}; } });
  const begun = await start(c.root, 'Name a boat', 'new-1'); assert.deepEqual([begun.ok, begun.unsure, begun.id], [false, true, 'thread-1']);
  assert.deepEqual(await start(c.root, 'Name a boat', 'new-1'), { ok: true, say: 'Codex began with that already.', id: 'thread-1' });
  arrives = false; assert.equal((await start(c.root, 'Name a cat', 'new-2')).unsure, true);
  lose = false; assert.deepEqual([(await start(c.root, 'Name a cat', 'new-2')).id, s.params['turn/start'].threadId], ['thread-2', 'thread-2']);
  assert.deepEqual([next, s.asked.filter((one) => one === 'turn/start').length], [2, 3]);
});

test('an answer that was lost before anything was handed over is not called unsure', { skip }, async (ctx) => {
  const c = codex(ctx, BEGAN + DONE); await c.server({ 'thread/read': () => LOST });
  assert.deepEqual(await send(session(), 'hello'), { ok: false, say: 'Codex did not answer, so nothing was sent. Try again.' });
});

test('a command that was cut off may have left the message in line, and your own words are not taken for its error', { skip }, async (ctx) => {
  const c = codex(ctx, BEGAN + DONE); await c.open();
  writeFileSync(join(c.root, 'bin', 'codex'), '#!/bin/sh\nexit 1\n');
  assert.match((await send(session(), 'It says: command not found, ENOENT')).say, /^Codex did not take it/);
  writeFileSync(join(c.root, 'bin', 'codex'), `#!/bin/sh\necho $$ > '${join(c.root, 'pid.new')}'; mv '${join(c.root, 'pid.new')}' '${join(c.root, 'pid')}'; exec sleep 30\n`);
  ctx.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const sent = send(session(), 'hello');
  for (let i = 0; i < 1500 && !existsSync(join(c.root, 'pid')); i++) await new Promise((done) => setTimeout(done, 20));
  ctx.mock.timers.tick(20_000); process.kill(Number(readFileSync(join(c.root, 'pid'), 'utf8')));
  assert.equal((await sent).unsure, true);
});

test('what was called off goes no further, whatever step it is at', { skip }, async (ctx) => {
  const c = codex(ctx, BEGAN + DONE), over = { ok: false, say: 'Stopped.' }; let at = 'idle', deletes = true;
  const control = codexControl as Required<typeof codexControl>;
  // Before there is a server: none is started for it. Nor is it left in line for another program.
  assert.deepEqual([await control.send(session(), 'hello', 'off-1', () => 'Stopped.'), await control.start(c.root, 'hello', 'off-2', () => 'Stopped.'), c.commands()], [over, over, []]);
  c.open(); assert.deepEqual([await control.send(session(), 'hello', undefined, () => 'Stopped.'), c.commands()], [over, []]); rmSync(join(c.root, 'thread-writer-locks'), { recursive: true });
  const s = await c.server({ 'thread/read': (asked) => stands(at === 'notLoaded' && asked.includes('thread/resume') ? 'idle' : at), 'thread/resume': () => ({}), 'turn/start': () => ({}), 'thread/queue/add': () => ({}), 'turn/interrupt': () => ({}), 'thread/turns/list': () => ({ data: [{ id: 'turn-9', status: 'inProgress' }] }),
    'thread/start': () => ({ thread: { id: 'thread-1' } }), 'thread/delete': () => (deletes ? {} : new Error('no')) });
  const after = async (step: string, act: (off: () => string) => Promise<object>) => { s.asked.length = 0; const done = await act(() => (s.asked.includes(step) ? 'Stopped.' : '')); return [done, s.asked.at(-1)]; };
  const say = (off: () => string) => control.send(session(), 'hello', undefined, off);
  assert.deepEqual(await after('thread/read', say), [over, 'thread/read']);
  at = 'active'; assert.deepEqual(await after('thread/read', say), [over, 'thread/read']);
  at = 'notLoaded'; assert.deepEqual(await after('thread/read', say), [over, 'thread/read']); assert.deepEqual(await after('thread/resume', say), [over, 'thread/read']); assert.ok(!s.asked.includes('turn/start'));
  at = 'active'; assert.deepEqual(await after('thread/turns/list', (off) => control.stop(session(), off)), [over, 'thread/turns/list']);
  // A session that was made for it goes again. When it cannot, that is said.
  assert.deepEqual(await after('thread/start', (off) => control.start(c.root, 'hello', 'off-3', off)), [over, 'thread/delete']); assert.deepEqual(s.params['thread/delete'], { threadId: 'thread-1' });
  deletes = false; assert.deepEqual(await after('thread/start', (off) => control.start(c.root, 'hello', 'off-4', off)), [{ ok: false, say: 'Stopped. A new session without a message in it was left in Codex.' }, 'thread/delete']);
});

test('the same request, called off by the first who asked and wanted by the second, is done', { skip }, async (ctx) => {
  const c = codex(ctx, BEGAN + DONE), s = await c.server({ 'thread/read': () => stands('idle'), 'thread/queue/list': () => ({ data: [] }), 'thread/turns/list': () => ({ data: [] }), 'turn/start': () => ({}) }), control = codexControl as Required<typeof codexControl>;
  const two = await Promise.all([control.send(session(), 'hello', 'two-1', () => 'Stopped.'), control.send(session(), 'hello', 'two-1')]);
  assert.deepEqual([two.map((d) => d.ok), s.asked.filter((one) => one === 'turn/start').length], [[true, true], 1]);
});
