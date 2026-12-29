// What the bot goes by before it types: whether the window with a process has a session open (`typed`), and how that stands this
// very moment (`standsNow`). The apps are made-up stores. The windows are programs that sleep in a folder, and the stand-in for
// ps says which agent each of them is.
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import test, { type TestContext } from 'node:test';

const skip = process.platform === 'win32' ? 'the stand-in for ps is a shell script' : false;
const root = realpathSync(mkdtempSync(join(tmpdir(), 'openworld-apps-'))), at = (...p: string[]) => join(root, ...p), dir = (...p: string[]) => (mkdirSync(at(...p), { recursive: true }), at(...p)), before = { ...process.env };
Object.assign(process.env, { HOME: root, USERPROFILE: root, OPENWORLD_HOME: dir('ow'), OPENWORLD_LOCALIDE_DB: at('ssh', 'userdata', 'none.sqlite'), CLAUDE_CONFIG_DIR: dir('claude'), CODEX_HOME: dir('codex'), GROK_HOME: dir('grok'), COPILOT_HOME: dir('copilot'), KIMI_CODE_HOME: dir('kimi'),
  PATH: [dir('bin'), '/usr/bin', '/bin', '/usr/sbin'].join(delimiter) });
for (const key of ['OPENWORLD_LOCAL_SESSIONS', 'OPENWORLD_TERMINALS', 'OPENWORLD_T3CODE_DB', 'T3CODE_HOME', 'GEMINI_CLI_HOME', 'CURSOR_CONFIG_DIR', 'CURSOR_DATA_DIR', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME']) delete process.env[key];
const children: ChildProcess[] = [];
test.after(() => { for (const c of children) c.kill(); for (const key of Object.keys(process.env)) if (!(key in before)) delete process.env[key]; Object.assign(process.env, before); rmSync(root, { recursive: true, force: true }); });
/** Something that is there, in a folder: a window of whatever `ps` says it is. */
const window = (folder: string) => { const child = spawn('/bin/sleep', ['120'], { cwd: dir('work', folder), stdio: 'ignore' }); children.push(child); return child.pid!; };
const put = (file: string, said: unknown, minutes = 0) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, typeof said === 'string' ? said : JSON.stringify(said)); const then = (Date.now() - minutes * 60_000) / 1000; utimesSync(file, then, then); return file; };
const script = (name: string, body: string) => { writeFileSync(at('bin', name), `#!/bin/sh\n${body}\n`); chmodSync(at('bin', name), 0o755); };
script('ps', `echo "$*" >> '${at('asked')}'\ncase "$*" in *comm=*) f='$1" "$2" "$3" "$4" "$5';; *command=*) f='$1" "$6';; *) f='$1" "$4';; esac\nawk -F'|' "{print $f}" '${at('programs')}'`);
let later = 0;
/** Which programs there are: number, the one that started it, minutes since it began, and what it was started with. What was found before does not count any more. */
const programs = (...rows: [pid: number, parent: number, minutes: number, command: string][]) => {
  writeFileSync(at('programs'), rows.map(([pid, parent, minutes, command]) => [pid, parent, 'ttys001', new Date(Date.now() - minutes * 60_000).toString().replace(/^(\w+ \w+ \d+) (\d+) ([\d:]+).*/, '$1 $3 $2'), command.split(' ')[0], command].join('|')).join('\n') + '\n'); later += 20_000;
};
const clocks = (ctx: TestContext) => { const real = performance.now.bind(performance); ctx.mock.method(performance, 'now', () => real() + later); };
const id = (n: number) => `728e6f${String(n).padStart(2, '0')}-299a-41ff-aeb2-54716f07b135`, lines = (...rows: unknown[]) => rows.map((r) => JSON.stringify(r)).join('\n') + '\n', ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const { SESSION_APPS } = await import('./session-apps.ts'), { chatFolder } = await import('./local-sessions-cursor.ts'), { freshSessions, standsNow } = await import('./local-sessions.ts');
const seen = (n: number, folder = 'shop') => ({ id: id(n), dir: at('work', folder), label: '', title: '', model: null, status: 'idle' as const, startedAt: ago(60), updatedAt: Date.now() });
const typed = (app: string, n: number, pid: number, folder?: string) => SESSION_APPS[app].typed!(seen(n, folder), pid);

test('Grok Build, Copilot CLI and Kimi Code say which process has a session, also by the small program that started it, and one that has two is not known', { skip }, async (ctx) => {
  clocks(ctx); const [small, one, two] = [window('shop'), window('shop'), window('shop')];
  /** How each of them writes down that a process has a session open. */
  const opens: Record<string, (n: number, pid: number) => string> = {
    grok: (n, pid) => put(at('grok', 'active_sessions.json'), [...(existsSync(at('grok', 'active_sessions.json')) ? JSON.parse(readFileSync(at('grok', 'active_sessions.json'), 'utf8')) : []), { session_id: id(n), pid, cwd: '/x', opened_at: new Date().toISOString() }]),
    copilot: (n, pid) => put(at('copilot', 'session-state', id(n), `inuse.${pid}.lock`), String(pid)),
    kimi: (n, pid) => put(at('kimi', 'sessions', 'wd', id(n), 'presence', `${pid}.json`), { pid }),
  };
  for (const [app, open] of Object.entries(opens)) {
    programs([one, 1, 30, `/x/bin/${app}`], [two, small, 30, `/x/bin/${app}`], [small, 1, 30, `/x/bin/${app}`]);
    assert.equal(await typed(app, 1, one), false, `${app}: nobody has said anything`);
    open(1, one); open(2, small);
    assert.deepEqual([await typed(app, 1, one), await typed(app, 2, one), await typed(app, 1, two), await typed(app, 2, two)], [true, false, false, true], app);
    // It is looked up now: that window went on to another one, and which of two is on the screen nobody says.
    const file = open(3, one); assert.deepEqual([await typed(app, 1, one), await typed(app, 3, one)], [false, false], app);
    writeFileSync(file, '{'); if (app === 'grok') assert.equal(await typed(app, 2, two), false, 'half a file');
  }
  // The number is another program's since: it began after that was written down.
  rmSync(at('copilot'), { recursive: true }); opens.copilot(1, one); utimesSync(at('copilot', 'session-state', id(1), `inuse.${one}.lock`), new Date(), new Date(Date.now() - 3_600_000)); programs([one, 1, 30, '/x/bin/copilot']); assert.equal(await typed('copilot', 1, one), false);
});

/** A program in a folder that has these files open for as long as it runs: a window with a session in it. A store (".db") is open as its app has it, with its latest changes in the file beside it. */
const holding = async (folder: string, ...files: string[]) => {
  for (const file of files) mkdirSync(dirname(file), { recursive: true });
  const child = spawn(process.execPath, ['--no-warnings', '-e', `const { DatabaseSync } = require('node:sqlite'), { openSync } = require('node:fs');
    globalThis.held = process.argv.slice(1).map((f) => { if (!f.endsWith('.db')) return openSync(f, 'a'); const db = new DatabaseSync(f); db.exec('PRAGMA journal_mode = WAL; CREATE TABLE IF NOT EXISTS t (x); INSERT INTO t VALUES (1)'); return db; });
    console.log('open'); setInterval(() => {}, 1000);`, ...files], { cwd: dir('work', folder), stdio: ['ignore', 'pipe', 'ignore'] });
  children.push(child); await new Promise((ready) => { child.stdout!.once('data', ready); }); return child.pid!;
};

test('Cursor and Antigravity: a window has the session whose files it has open, and one that crashed left files that nobody has', { skip }, async (ctx) => {
  clocks(ctx); const agy = (...p: string[]) => at('.gemini', 'antigravity-cli', ...p); ctx.after(() => rmSync(at('.gemini'), { recursive: true, force: true })); script('agy', 'exit 1');
  const stores: [app: string, bin: string, file: (n: number) => string][] = [['cursor', 'cursor-agent', (n) => join(chatFolder(id(n), at('work', 'shop')), 'store.db')], ['antigravity', 'agy', (n) => agy('conversations', `${id(n)}.db`)], ['antigravity', 'agy', (n) => agy('presence', `${id(n)}.lock`)]];
  for (const [app, bin, file] of stores) {
    const name = `${app} ${file(1).split('/').at(-2)}`; put(file(1), ''); put(`${file(1)}-wal`, 'left behind');
    const [two, both, none] = [await holding('shop', file(2)), await holding('shop', file(3), file(4)), window('shop')];
    programs([two, 1, 30, `/x/bin/${bin}`]); assert.deepEqual([await typed(app, 1, two), await typed(app, 2, two)], [false, true], `${name}: the only window in the folder`);
    // Another window in the folder takes nothing away from that. Of two in one window it is not known which is on the screen.
    programs([two, 1, 30, `/x/bin/${bin}`], [both, 1, 5, `/x/bin/${bin}`], [none, 1, 5, `/x/bin/${bin}`]);
    assert.deepEqual([await typed(app, 2, two), await typed(app, 2, both), await typed(app, 3, both), await typed(app, 4, both), await typed(app, 1, none), await typed(app, 2, 1)], [true, false, false, false, false, false], name);
  }
});

test('an Antigravity CLI that has no such file open: what `agy` says counts, when no other conversation of the folder can be meant', { skip }, async (ctx) => {
  clocks(ctx); const [one, two, far] = [window('shop'), window('shop'), window('cafe')]; ctx.after(() => rmSync(at('.gemini'), { recursive: true, force: true }));
  const list = (...rows: [n: number, minutes: number, state: string][]) => script('agy', `[ "$1" = --version ] && echo 1.6.4 && exit\ncat <<'X'\nSaved conversations: 1 (total 1 MB)\n\nID  SIZE  MODIFIED  STATUS  TITLE\n${rows.map(([n, minutes, state]) => `${id(n)}  81.3 MB  ${new Date(Date.now() - minutes * 60_000).toLocaleString('sv').slice(0, 16)}  ${state}  x`).join('\n')}\nX`);
  const has = (n = 1, pid = one) => typed('antigravity', n, pid);
  list([1, 5, 'active']); programs([one, 1, 30, '/x/bin/agy'], [far, 1, 30, '/x/bin/agy']); assert.deepEqual([await has(), await has(2), await has(1, far)], [true, false, false]);
  list([1, 5, 'idle']); assert.equal(await has(), false);
  // Another one was open or written since that window began: it can have gone on to that. Not to one of before, or of another folder.
  list([1, 5, 'active'], [2, 10, 'idle']); assert.equal(await has(), false); list([1, 5, 'active'], [2, 45, 'active']); assert.equal(await has(), false); list([1, 5, 'active'], [2, 45, 'idle']); assert.equal(await has(), true);
  put(at('.gemini', 'antigravity-cli', 'cache', 'last_conversations.json'), { [at('work', 'cafe')]: id(2) }); list([1, 5, 'active'], [2, 10, 'active']); assert.equal(await has(), true);
  programs([one, 1, 30, '/x/bin/agy'], [two, 1, 5, '/x/bin/agy']); assert.deepEqual([await has(), await has(1, two)], [false, false], 'two windows');
  script('agy', 'exit 1'); programs([one, 1, 30, '/x/bin/agy']); assert.equal(await has(), false);
});

const gemini = (n: number, began: number, wrote: number, ...messages: object[]) => {
  put(at('.gemini', 'tmp', 'shop', '.project_root'), at('work', 'shop'));
  return put(at('.gemini', 'tmp', 'shop', 'chats', `session-2026-12-24T05-58-${id(n).slice(0, 8)}.jsonl`), lines({ sessionId: id(n), startTime: ago(began), kind: 'main' }, ...messages), wrote);
};
const you = { id: 'm1', type: 'user', content: 'Fix it' }, says = { id: 'm3', type: 'gemini', content: 'Done', model: 'x' }, tool = (status: string) => ({ id: 'm2', type: 'gemini', content: '', model: 'x', toolCalls: [{ name: 'replace', status }] });

test('Gemini CLI does not say it: a window has the session that began with it, until another one was written after that', { skip }, async (ctx) => {
  clocks(ctx); const [small, one, two] = [window('shop'), window('shop'), window('shop')]; ctx.after(() => rmSync(at('.gemini'), { recursive: true, force: true }));
  // (The real program and the small one that started it are one window.)
  const first: Parameters<typeof programs> = [[one, small, 60, '/x/bin/gemini'], [small, 1, 60, '/x/bin/gemini']], old1 = gemini(3, 900, 70, you, says); gemini(1, 59.9, 10, you, says);
  programs(...first); assert.deepEqual([await typed('gemini', 1, one), await typed('gemini', 3, one)], [true, false]);
  // With another one in the folder it is not known of either, whatever they were started with. One in another folder changes nothing.
  programs(...first, [two, 1, 60, `/x/bin/gemini --resume ${id(3)}`]); assert.deepEqual([await typed('gemini', 1, one), await typed('gemini', 3, two), await typed('gemini', 1, two), await typed('gemini', 3, one)], [false, false, false, false]);
  programs(...first, [window('cafe'), 1, 60, '/x/bin/gemini']); assert.equal(await typed('gemini', 1, one), true); rmSync(old1);
  // Something was used in a folder that is not known: it can be this one.
  const lost = put(at('.gemini', 'tmp', 'nowhere', 'chats', `session-2026-12-24T05-58-${id(9).slice(0, 8)}.jsonl`), lines({ sessionId: id(9), startTime: ago(900), kind: 'main' }, you, says), 70); assert.equal(await typed('gemini', 1, one), true);
  utimesSync(lost, new Date(), new Date()); assert.equal(await typed('gemini', 1, one), false); rmSync(lost);
  // Another one is just begun, and half of its first line is written: it can be in this window. What was left like that before the window began counts for nothing.
  const half = put(at('.gemini', 'tmp', 'shop', 'chats', `session-2026-12-24T05-58-${id(8).slice(0, 8)}.jsonl`), `{"sessionId":"${id(8)}","proj`, 0); assert.equal(await typed('gemini', 1, one), false);
  utimesSync(half, new Date(Date.now() - 90 * 60_000), new Date(Date.now() - 90 * 60_000)); assert.equal(await typed('gemini', 1, one), true); rmSync(half);
  // One that nobody has was written since the window began. It can have gone on to that, and somebody can have written in its own one from elsewhere after that.
  rmSync(gemini(4, 30, 15, you, says)); gemini(4, 900, 15, you, says); assert.equal(await typed('gemini', 1, one), false); gemini(4, 900, 61, you, says); assert.equal(await typed('gemini', 1, one), true); rmSync(gemini(4, 900, 61, you, says));
  // A window that starts writes a summary in the session before its own, and has not taken it up for that. Taking it up writes a time.
  const old = gemini(4, 900, 61, you, says, { $set: { lastUpdated: ago(61) } }), adds = (more: object) => { appendFileSync(old, `${JSON.stringify({ $set: more })}\n`); utimesSync(old, new Date(), new Date(Date.now() - 55 * 60_000)); };
  adds({ summary: 'hunter2 "lastUpdated":"x"', memoryScratchpad: { version: 1 } }); assert.equal(await typed('gemini', 1, one), true); adds({ sessionId: id(4) }); assert.equal(await typed('gemini', 1, one), false); adds({ lastUpdated: ago(55) }); assert.equal(await typed('gemini', 1, one), false); rmSync(old);
  // The same when it was written last.
  gemini(4, 30, 5, you, says); assert.deepEqual([await typed('gemini', 1, one), await typed('gemini', 4, one)], [false, false]);
});

test('Gemini CLI: of two that were started seconds apart nobody knows which has which, and what one that is gone began is not the other one\'s', { skip }, async (ctx) => {
  clocks(ctx); const [one, two] = [window('shop'), window('shop')], second = 1 / 60; ctx.after(() => rmSync(at('.gemini'), { recursive: true, force: true }));
  const has = async () => [await typed('gemini', 5, one), await typed('gemini', 6, one), await typed('gemini', 5, two), await typed('gemini', 6, two)], none = [false, false, false, false];
  // The second one made its session first.
  programs([one, 1, 60, '/x/bin/gemini'], [two, 1, 60 - 4 * second, '/x/bin/gemini']); gemini(5, 60 - 6 * second, 10, you, says); gemini(6, 60 - 20 * second, 12, you, says); assert.deepEqual(await has(), none);
  // One of them is gone, and both sessions can still be of the one that is left.
  programs([one, 1, 60, '/x/bin/gemini']); assert.deepEqual(await has(), none);
  // Named when it was started, it is known, while nothing else is used there. What a window was told to take up without a name is not.
  programs([one, 1, 60, `/x/bin/gemini --resume ${id(5)}`], [two, 1, 59, `/x/bin/gemini -m x --session-id=${id(6)}`]); assert.deepEqual(await has(), none);
  rmSync(gemini(6, 60, 1)); programs([one, 1, 60, `/x/bin/gemini --resume ${id(5)}`]); assert.deepEqual(await has(), [true, false, false, false]); for (const told of ['--resume latest', '-r5', '-r', '--session-file x.json']) { programs([one, 1, 60, `/x/bin/gemini ${told}`]); assert.deepEqual(await has(), none, told); }
  // Another file there that says of nobody whose it is, and was used since: it can be the one that this window has now.
  programs([one, 1, 60, `/x/bin/gemini --resume ${id(5)}`]); const odd = gemini(7, 40, 8, you, says); assert.deepEqual(await has(), none);
  put(odd, `{"sessionId":"${id(7).slice(0, 9)}\n${JSON.stringify(you)}\n`, 8); assert.deepEqual(await has(), none); rmSync(odd); assert.deepEqual(await has(), [true, false, false, false]);
  // Minutes apart: the second one began 6 and took up another one, which is written in by nobody's name. The first one can have taken up 6 since.
  programs([one, 1, 60, '/x/bin/gemini'], [two, 1, 50, '/x/bin/gemini']); gemini(6, 49.9, 12, you, says); assert.deepEqual(await has(), none);
});

test('how one session stands is asked of its own app and its hook alone, and is what the list would say', { skip }, async (ctx) => {
  clocks(ctx); programs([window('cafe'), 1, 30, '/x/bin/nobody']); ctx.after(() => rmSync(at('.gemini'), { recursive: true, force: true }));
  const grok = (n: number, minutes: number, ...events: string[]) => { const own = at('grok', 'sessions', 'x', id(n)); put(join(own, 'summary.json'), { info: { id: id(n), cwd: at('work', 'shop') }, created_at: ago(90) }); put(join(own, 'chat_history.jsonl'), lines({ type: 'user', content: 'x' }), minutes); return put(join(own, 'events.jsonl'), lines(...events.map((type) => ({ type, ts: ago(minutes) }))), minutes); };
  rmSync(at('grok', 'active_sessions.json'), { force: true });
  grok(1, 1, 'turn_started'); grok(2, 5, 'turn_started', 'turn_ended'); grok(3, 45, 'turn_started');
  gemini(4, 50, 3, you, tool('scheduled'), tool('success'), says);
  const hook = (app: string, n: number, state: string, minutes: number, then = ago(minutes)) => put(at('ow', 'sessions', `${app}-${createHash('sha256').update(id(n)).digest('hex').slice(0, 32)}.json`), { v: 1, app, id: id(n), dir: at('work', 'shop'), state, at: then, since: then });
  hook('gemini', 4, 'waiting', 2); hook('other', 5, 'working', 40); hook('antigravity', 6, 'idle', 4);
  const want = { 1: { status: 'running' }, 2: { status: 'idle' }, 3: { status: 'idle', unended: true }, 4: { status: 'waiting' }, 5: { status: 'idle', unended: true }, 6: { status: 'idle' } }, app = (n: number) => (n < 4 ? 'grok' : ['gemini', 'other', 'antigravity'][n - 4]);
  const { found } = await freshSessions(6000), listed = (n: number) => { const s = found.find((one) => one.id === id(n))!; return { status: s.status, ...(s.unended ? { unended: true } : {}) }; };
  writeFileSync(at('asked'), ''); script('claude', `echo asked >> '${at('asked')}'; echo []`);
  // (What only a hook tells of, in an app that has files of its own, is not enough to type by.)
  for (const [n, how] of Object.entries(want)) assert.deepEqual([listed(+n), await standsNow(app(+n), id(+n))], [how, +n === 6 ? { ...how, unended: true } : how], n);
  assert.doesNotMatch(readFileSync(at('asked'), 'utf8'), /asked|comm=/, 'no other app, and not the programs that run');
  // It is this very moment, whatever the list said, and also when its files seem older than they were.
  grok(2, 0, 'turn_started', 'turn_ended', 'turn_started'); assert.deepEqual(await standsNow('grok', id(2)), { status: 'running' });
  grok(1, 20, 'turn_started', 'turn_ended'); assert.deepEqual(await standsNow('grok', id(1)), { status: 'idle' });
  // Its file says that it is over, and its hook said something else after that. Or what the hook says is being written.
  gemini(4, 50, 3, you, tool('scheduled'), tool('success'), says); hook('gemini', 4, 'idle', 1); assert.deepEqual(await standsNow('gemini', id(4)), { status: 'idle' });
  hook('gemini', 4, 'failed', 2); assert.deepEqual(await standsNow('gemini', id(4)), { status: 'idle', unended: true }); hook('gemini', 4, 'working', 2.5); assert.deepEqual(await standsNow('gemini', id(4)), { status: 'idle', unended: true });
  hook('gemini', 4, 'working', 1); assert.deepEqual(await standsNow('gemini', id(4)), { status: 'running' }); hook('gemini', 4, 'working', 9); assert.deepEqual(await standsNow('gemini', id(4)), { status: 'idle' });
  writeFileSync(hook('gemini', 4, 'idle', 1), '{"v":1,"app":'); assert.equal(await standsNow('gemini', id(4)), null);
  // Of very many that are told of it is the one that is asked for, also when it is an old one. (What has a field that nobody knows, or is too large, is not known.)
  const file = hook('gemini', 4, 'idle', 1), one = JSON.parse(readFileSync(file, 'utf8')); writeFileSync(file, JSON.stringify({ ...one, password: 'x' })); assert.equal(await standsNow('gemini', id(4)), null); writeFileSync(file, JSON.stringify({ ...one, title: 'x'.repeat(70_000) })); assert.equal(await standsNow('gemini', id(4)), null);
  gemini(4, 50, 30, you, tool('scheduled'), tool('success'), says); hook('gemini', 4, 'waiting', 20); const others = Array.from({ length: 510 }, (_, n) => hook('other', 1000 + n, 'idle', 1)); assert.deepEqual(await standsNow('gemini', id(4)), { status: 'waiting' }); for (const other of others) rmSync(other);
  // Not there, not to be read, or everything is switched off.
  writeFileSync(at('grok', 'sessions', 'x', id(3), 'summary.json'), '{'); assert.deepEqual([await standsNow('grok', id(9)), await standsNow('nobody', id(1)), await standsNow('grok', id(3))], [null, null, null]);
  process.env.OPENWORLD_LOCAL_SESSIONS = '0'; ctx.after(() => { delete process.env.OPENWORLD_LOCAL_SESSIONS; }); assert.equal(await standsNow('grok', id(1)), null);
});
