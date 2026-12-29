// OpenCode's sessions, read from stores made with the tables and files of its public source (1.1.40, 1.2.0, 2.6.7; the 2.6.7
// ones look as they did in real sessions made for this). Everything in them is made up.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import test, { type TestContext } from 'node:test';
import { DAY } from './session-types.ts';

const TWO = `
  CREATE TABLE session_v2 (id text PRIMARY KEY, project_id text NOT NULL, workspace_id text, parent_id text, slug text NOT NULL, directory text NOT NULL, path text, title text, version text NOT NULL, summary_diffs text, revert text, permission text,
    agent text, model text, time_created integer NOT NULL, time_updated integer NOT NULL, time_busy integer, time_idle integer, time_viewed integer, idle_outcome text, time_compacting integer, time_archived integer, time_suspended integer,
    resume_attempts integer DEFAULT 0 NOT NULL, doorbell integer DEFAULT false NOT NULL);
  CREATE TABLE session_message (id text PRIMARY KEY, session_id text NOT NULL, type text NOT NULL, seq integer NOT NULL, time_created integer NOT NULL, time_updated integer NOT NULL, data text NOT NULL);
  CREATE TABLE session_part (message_id text NOT NULL, session_id text NOT NULL, ordinal integer NOT NULL, type text NOT NULL, call_id text, time_created integer NOT NULL, time_updated integer NOT NULL, data text NOT NULL, PRIMARY KEY (message_id, ordinal));`;
const ONE = `
  CREATE TABLE session (id text PRIMARY KEY, project_id text NOT NULL, parent_id text, slug text NOT NULL, directory text NOT NULL, title text NOT NULL, version text NOT NULL, share_url text, revert text, permission text, time_created integer NOT NULL, time_updated integer NOT NULL,
    time_compacting integer, time_archived integer);
  CREATE TABLE message (id text PRIMARY KEY, session_id text NOT NULL, time_created integer NOT NULL, time_updated integer NOT NULL, data text NOT NULL);
  CREATE TABLE part (id text PRIMARY KEY, message_id text NOT NULL, session_id text NOT NULL, time_created integer NOT NULL, time_updated integer NOT NULL, data text NOT NULL);`;

const skip = process.platform === 'win32' ? 'the stand-in app is a shell script' : false;
const ses = (n: number) => `ses_test${String(n).padStart(4, '0')}`;
const min = (minutes: number) => Date.now() - Math.round(minutes * 60_000);
const { api, canHaveTurn, opencodeSessions, opencodeWords, leftOpen, treeAtWork } = await import('./local-sessions-opencode.ts');

async function home(ctx: TestContext) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'openworld-oc-'))), before = { ...process.env };
  ctx.after(() => { for (const key of Object.keys(process.env)) if (!(key in before)) delete process.env[key]; Object.assign(process.env, before); rmSync(root, { recursive: true, force: true }); });
  const at = (...p: string[]) => join(root, ...p), dir = (...p: string[]) => (mkdirSync(at(...p), { recursive: true }), at(...p));
  Object.assign(process.env, { HOME: root, USERPROFILE: root, PATH: `${dir('bin')}${delimiter}/usr/bin${delimiter}/bin` });
  for (const key of ['XDG_DATA_HOME', 'XDG_STATE_HOME', 'OPENCODE_DB']) delete process.env[key];
  // Notes down what it was asked, and answers with the file of that name. Like the real one it does that all by itself, and
  // starts one more program only when it is asked for `api` and finds no server. (`ends`: the server ends as soon as somebody knows where it is.)
  writeFileSync(at('bin', 'opencode'), `#!/bin/sh
echo "$@" >> "$HOME/calls"
f="$HOME/answers/$1"
if [ "$1" = api ]; then
  if [ ! -f "$HOME/.local/state/opencode/service.json" ]; then /bin/sh -c 'echo serve > "$HOME/started"' || exit 1; fi
  IFS=/; set -f; set -- $3; IFS=_; f="$HOME/answers/$*"
fi
if [ -f "$f" ]; then while IFS= read -r line || [ -n "$line" ]; do printf '%s\\n' "$line"; done < "$f"; else echo "HTTP 404 Not Found" >&2; exit 1; fi
if [ "$1" = service ] && [ -f "$HOME/ends" ]; then rm -f "$HOME/.local/state/opencode/service.json"; fi
`);
  chmodSync(at('bin', 'opencode'), 0o755); dir('answers');
  /** What else runs on this computer, by what `ps` says. Another OpenCode does, if nothing else is said: then nobody knows of a turn that it is gone. */
  const ps = (...commands: string[]) => { writeFileSync(at('bin', 'ps'), `#!/bin/sh\ncat <<'X'\n${commands.join('\n')}\nX\n`); chmodSync(at('bin', 'ps'), 0o755); };
  ps('opencode');
  const data = () => dir('.local', 'share', 'opencode'), { DatabaseSync } = await import('node:sqlite');
  const make = (tables: string): DatabaseSync => { const db = new DatabaseSync(join(data(), 'opencode.db')); db.exec(`PRAGMA journal_mode = WAL;${tables}`); ctx.after(() => { try { db.close(); } catch { /* Closed. */ } }); return db; };
  /** Every file that OpenCode has here, by what is in it. (A reader has a place of its own in "-shm".) */
  const print = (from = data()): string[] => readdirSync(from).sort().flatMap((f) => (statSync(join(from, f)).isDirectory() ? print(join(from, f)) : f.endsWith('-shm') ? [f] : [`${f} ${createHash('sha256').update(readFileSync(join(from, f))).digest('hex')}`]));
  const calls = () => (existsSync(at('calls')) ? readFileSync(at('calls'), 'utf8').trim().split('\n') : []);
  /** A background server: it answers, and it can say no more than that. The file it leaves is not for reading. */
  const serve = async () => {
    const server = createServer((_, res) => { res.statusCode = 401; res.end(); });
    await new Promise<void>((done) => { server.listen(0, '127.0.0.1', done); });
    ctx.after(() => { server.close(); });
    writeFileSync(at('answers', 'service'), `http://127.0.0.1:${(server.address() as AddressInfo).port}\n`);
    writeFileSync(join(dir('.local', 'state', 'opencode'), 'service.json'), 'hunter2'); chmodSync(at('.local', 'state', 'opencode', 'service.json'), 0);
  };
  const answer = (path: string, data: unknown) => writeFileSync(at('answers', path.replaceAll('/', '_')), JSON.stringify({ data }));
  return { at, dir, make, print, calls, serve, answer, ps };
}
const read = async (after = Date.now() - DAY) => (await opencodeSessions(after)).map((s) => `${s.id.slice(-2)} ${s.status}${s.doing ? `, ${s.doing}` : ''}`).sort();
/** Reads until this is there: what the server says comes a moment after it was asked for. */
async function until(what: string): Promise<string[]> {
  let last: string[] = [];
  for (const end = Date.now() + 5000; Date.now() < end; await new Promise((r) => { setTimeout(r, 40); })) if ((last = await read()).includes(what)) return last;
  assert.fail(`"${what}" never came, but ${JSON.stringify(last)}`);
}

interface Two { dir?: string; parent?: string; title?: string | null; created?: number; updated?: number; busy?: number | null; idle?: number | null; outcome?: string | null; claim?: number | null; archived?: number; revert?: object; bell?: number }
function two(db: DatabaseSync, id: string, o: Two = {}) {
  const updated = o.updated ?? min(5), busy = o.busy === undefined ? updated - 1000 : o.busy, idle = o.idle === undefined ? updated : o.idle;
  db.prepare(`INSERT INTO session_v2 (id, project_id, parent_id, slug, directory, title, version, revert, model, time_created, time_updated, time_busy, time_idle, idle_outcome, time_archived, time_suspended, doorbell) VALUES (?, 'p', ?, 'hunter2', ?, ?, '2.6.7', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(id, o.parent ?? null, o.dir ?? '/work/shop', o.title === undefined ? 'hunter2 title' : o.title, o.revert ? JSON.stringify(o.revert) : null, '{"id":"some-model","providerID":"some"}', o.created ?? updated - 5000, updated, busy, idle, o.outcome === undefined ? (idle ? 'succeeded' : null) : o.outcome, o.archived ?? null, o.claim === undefined ? (busy && busy > (idle ?? -1) ? busy : null) : o.claim, o.bell ?? 0);
}
/** One that is at work since `minutes`. */
const works = (db: DatabaseSync, id: string, minutes = 1, o: Two = {}) => two(db, id, { updated: min(minutes), busy: min(minutes), idle: null, ...o });
let count = 0;
function message(db: DatabaseSync, id: string, type: string, data: object, at = min(0.5)) {
  const seq = ++count, key = `msg_${String(seq).padStart(6, '0')}`;
  db.prepare('INSERT INTO session_message VALUES (?, ?, ?, ?, ?, ?, ?)').run(key, id, type, seq, at, at, JSON.stringify({ time: { created: at }, ...data }));
  return key;
}
function step(db: DatabaseSync, id: string, parts: object[], at = min(0.5), over: object = {}) {
  const key = message(db, id, 'assistant', { content: [], ...over }, at);
  parts.forEach((p: any, i) => db.prepare('INSERT INTO session_part VALUES (?, ?, ?, ?, NULL, ?, ?, ?)').run(key, id, i, p.type, at, at, JSON.stringify(p)));
  return key;
}
const tool = (name: string, status: string, input: object = {}) => ({ type: 'tool', id: 'call', name, state: { status, input, metadata: {} } });
const text = (words: string) => ({ type: 'text', text: words });

test('without OpenCode there is nothing, and nothing is made or asked', { skip }, async (ctx) => {
  const h = await home(ctx);
  assert.deepEqual([await read(), await opencodeWords(ses(1), 5), await leftOpen()], [[], [], []]);
  assert.deepEqual([existsSync(h.at('.local')), h.calls()], [false, []]);
});

test('every state of a session is known from its store, and the store stays as it was', { skip }, async (ctx) => {
  const h = await home(ctx), db = h.make(TWO);
  works(db, ses(1)); step(db, ses(1), [text('hunter2'), tool('shell', 'running', { command: 'TOKEN=hunter2 npm test' })], min(0.01));
  works(db, ses(2)); step(db, ses(2), [tool('question', 'running', { questions: [{ question: 'hunter2?' }] })]);
  two(db, ses(3)); two(db, ses(4), { outcome: 'failed' }); two(db, ses(5), { outcome: 'interrupted' });
  // A new turn after one that failed, that has not written a step yet: the step before is over.
  works(db, ses(6), 1, { idle: min(3), outcome: 'failed' }); step(db, ses(6), [tool('edit', 'completed', { path: '/work/hunter2.ts' })], min(4), { time: { created: min(4), completed: min(3) } });
  // Silent for too long. And one whose server was stopped in the middle of its step.
  works(db, ses(7), 45); step(db, ses(7), [text('')], min(45));
  works(db, ses(8), 2); step(db, ses(8), [tool('shell', 'error', { command: 'sleep 9' })], min(1), { time: { created: min(2), completed: min(1) }, error: { type: 'aborted' } });
  db.prepare('UPDATE session_v2 SET model = NULL WHERE id = ?').run(ses(3)); step(db, ses(3), [text('done')], min(5), { time: { completed: 1 }, model: { id: 'default-model', providerID: 'some' } });
  // A question waits for as long as you are away, and one of last week does not.
  works(db, ses(9), 300); step(db, ses(9), [tool('question', 'running')], min(300)); works(db, ses(10), 9000); step(db, ses(10), [tool('question', 'running')], min(9000));
  // Put away, or not of today.
  two(db, ses(11), { archived: min(1) }); works(db, ses(12), 1, { archived: min(1) }); two(db, ses(13), { updated: min(1500) });
  const before = h.print();
  assert.deepEqual(await read(), ['01 running, Running the tests', '02 waiting', '03 idle', '04 failed', '05 idle', '06 running, Thinking it over', '07 idle', '08 idle', '09 waiting']);
  const all = await opencodeSessions(Date.now() - DAY), one = all.find((s) => s.id === ses(1))!;
  assert.deepEqual([one.dir, one.label, one.title, one.model, all.filter((s) => s.dir === '/work/shop').length], ['/work/shop', 'OpenCode', 'hunter2 title', 'some-model', 9]);
  assert.equal(all.find((s) => s.id === ses(3))!.model, 'default-model');
  // Stopped by you, and silent or cut off. The one that you stopped is over for sure.
  assert.deepEqual([3, 4, 5, 7].map((n) => { const s = all.find((one) => one.id === ses(n))!; return [s.unended, s.cut]; }), [[undefined, undefined], [undefined, undefined], [undefined, true], [true, true]]);
  assert.doesNotMatch(all.map((s) => `${s.doing}${s.label}${s.href}`).join(), /hunter2/);
  // Without a server there is nobody to ask, and none is started for it.
  assert.deepEqual([h.print(), h.calls()], [before, []]);
});

test('what a helper does is told of the session that sent it, however long that one is idle', { skip }, async (ctx) => {
  const h = await home(ctx), db = h.make(TWO);
  two(db, ses(1), { updated: min(2000) }); two(db, ses(2), { parent: ses(1), updated: min(3) }); works(db, ses(3), 1, { parent: ses(2) }); step(db, ses(3), [tool('question', 'running')]);
  two(db, ses(4)); works(db, ses(5), 1, { parent: ses(4) }); step(db, ses(5), [tool('grep', 'completed')], min(0.1));
  // One that is over changes nothing, and one whose sender is gone or put away is nobody's.
  two(db, ses(6), { outcome: 'failed' }); two(db, ses(7), { parent: ses(6) }); works(db, ses(8), 1, { parent: 'ses_gone0000' }); two(db, ses(9), { archived: min(1) }); works(db, ses(10), 1, { parent: ses(9) });
  assert.deepEqual(await read(), ['01 waiting', '04 running, Looking through the files', '06 failed']);
  assert.deepEqual([await treeAtWork(ses(1)), await treeAtWork(ses(6))], [[ses(1), ses(3)], [ses(6)]]);
  assert.deepEqual((await leftOpen()).sort(), [ses(3), ses(5), ses(8), ses(10)]);
});

/** Only there can the command be kept from starting a server. */
const asks = process.platform === 'darwin' && process.getuid?.() !== 0;
test('a server that ends in the moment before it is asked is not started again', { skip: skip || (!asks && 'nobody is asked here') }, async (ctx) => {
  const h = await home(ctx), db = h.make(TWO), last = '/api/session/active';
  works(db, ses(1)); step(db, ses(1), [tool('shell', 'running', { command: 'npm test' })]);
  h.answer(`/api/session/${ses(1)}/permission`, [{ id: 'per_1' }]); h.answer(last, {}); await h.serve(); writeFileSync(h.at('ends'), '');
  assert.deepEqual(await read(), ['01 running, Running the tests']);
  // (Only so many are asked about at a time, so it can take another look.)
  for (let i = 0; i < 100 && !h.calls().some((c) => c.startsWith('api')); i++) { await read(); await new Promise((r) => { setTimeout(r, 40); }); }
  await new Promise((r) => { setTimeout(r, 300); });
  assert.deepEqual([h.calls(), existsSync(h.at('started')), await read()], [['service status', `api get /api/session/${ses(1)}/permission`], false, ['01 running, Running the tests']]);
  // Somebody who wants something done may start it.
  await api('get', last); assert.ok(existsSync(h.at('started')));
});

test('where the command could start a server, nobody is asked, and nothing is stopped', { skip }, async (ctx) => {
  // (As it is on Linux. The limit is looked for once, when the reader is loaded, so this is another one of it.)
  const own = Object.getOwnPropertyDescriptor(process, 'platform')!, h = await home(ctx), db = h.make(TWO), again = './local-sessions-opencode.ts?linux';
  Object.defineProperty(process, 'platform', { ...own, value: 'linux' });
  const linux = await import(again).finally(() => Object.defineProperty(process, 'platform', own)) as typeof import('./local-sessions-opencode.ts');
  const read = async () => (await linux.opencodeSessions(Date.now() - DAY)).map((s) => s.status);
  works(db, ses(1)); step(db, ses(1), [tool('shell', 'running', { command: 'npm test' })]); await h.serve(); h.ps('/usr/bin/opencode serve --service');
  await read(); await new Promise((r) => { setTimeout(r, 300); }); assert.deepEqual([await read(), h.calls()], [['running'], []]);
  // A request can start its server again, which goes on with what was cut off: the opposite of a stop.
  await assert.rejects(linux.tellOnly(`/api/session/${ses(1)}/interrupt`), { message: 'only on a Mac' });
  assert.deepEqual([h.calls(), existsSync(h.at('started'))], [[], false]);
});

test('what can have a turn is told from the background server, which is asked, and from the questions of OpenWorld', () => {
  const service = '/Users/a/.opencode/bin/opencode serve --service', rows = (...more: string[]) => ['/sbin/launchd', service, ...more].join('\n');
  assert.deepEqual([canHaveTurn(rows(), true), canHaveTurn(rows(), false), canHaveTurn('/sbin/launchd\n', false)], [false, true, false]);
  for (const command of ['opencode', 'opencode --standalone', '/opt/homebrew/bin/opencode run fix it', 'node /x/bin/opencode serve --port 4096', '/Applications/OpenCode.app/Contents/MacOS/opencode-cli serve']) assert.equal(canHaveTurn(rows(command), true), true, command);
  for (const command of ['opencode api get /api/session/active', '/x/opencode service status', '/usr/bin/vim notes.md']) assert.equal(canHaveTurn(rows(command), true), false, command);
});

test('that a session asks for a permission is known from its server, which is never started for it', { skip: skip || (!asks && 'nobody is asked here') }, async (ctx) => {
  const h = await home(ctx), db = h.make(TWO);
  works(db, ses(1)); step(db, ses(1), [tool('shell', 'running', { command: 'npm test' })]);
  // The one that asks is the helper of another.
  two(db, ses(2)); works(db, ses(3), 1, { parent: ses(2) }); step(db, ses(3), [tool('shell', 'running', { command: 'ls' })]);
  // By its server it is still at work after an hour, or that knows nothing of it.
  works(db, ses(4), 60); step(db, ses(4), [tool('shell', 'running', { command: 'make' })], min(60));
  assert.deepEqual([await read(), h.calls()], [['01 running, Running the tests', '02 running, Looking through the files', '04 idle'], []]);
  for (const n of [1, 3, 4]) h.answer(`/api/session/${ses(n)}/permission`, n === 3 ? [{ id: 'per_1', resources: ['hunter2'] }] : []);
  h.answer('/api/session/active', { [ses(1)]: { type: 'running' }, [ses(4)]: { type: 'running' } });
  await h.serve();
  // (About one and the same tool it is not asked again at once. These are others.)
  db.exec('UPDATE session_part SET time_updated = time_updated + 1');
  await until('02 waiting');
  assert.deepEqual(await until('04 running, Building it'), ['01 running, Running the tests', '02 waiting', '04 running, Building it']);
  // Nothing but questions, and not one for each time the list is read.
  // (One that was asked about a moment ago can still be at it.)
  let asked = h.calls(); for (let same = 0, end = Date.now() + 5000; same < 4 && Date.now() < end;) { await new Promise((r) => setTimeout(r, 50)); const now = h.calls(); same = now.length === asked.length ? same + 1 : 0; asked = now; }
  for (let i = 0; i < 5; i++) await read();
  assert.deepEqual(h.calls(), asked);
  assert.ok(asked.every((c) => /^(?:service status|api get \S+)$/.test(c)), asked.join('\n'));
});

test('a tool that takes no time and is still running waits for a yes, where nobody can be asked', { skip }, async (ctx) => {
  const h = await home(ctx), db = h.make(TWO);
  works(db, ses(1)); step(db, ses(1), [tool('edit', 'running', { path: '/work/shop/map.ts' })], min(1));
  works(db, ses(2)); step(db, ses(2), [tool('edit', 'running', { path: '/work/shop/map.ts' })], min(0.05));
  works(db, ses(3)); step(db, ses(3), [tool('shell', 'running', { command: 'npm run build' })], min(1));
  // A search can take as long as it likes.
  for (const [n, name] of [[4, 'grep'], [5, 'glob'], [6, 'list']] as const) { works(db, ses(n)); step(db, ses(n), [tool(name, 'running', { path: '/work/shop' })], min(1)); }
  assert.deepEqual([(await read()).map((s) => s.replace(/, (?!Edit|Build).*/, '')), h.calls()], [['01 waiting', '02 running, Editing map.ts', '03 running, Building it', '04 running', '05 running', '06 running'], []]);
});

test('an earlier 2, with no time a turn began and its steps in one piece, is read too', { skip }, async (ctx) => {
  const h = await home(ctx), db = h.make(TWO);
  for (const column of ['time_busy', 'time_idle', 'idle_outcome', 'doorbell']) db.exec(`ALTER TABLE session_v2 DROP COLUMN ${column}`);
  db.exec('DROP TABLE session_part');
  const add = (id: string, claim: number | null) => db.prepare(`INSERT INTO session_v2 (id, project_id, slug, directory, title, version, time_created, time_updated, time_suspended) VALUES (?, 'p', 's', '/work/shop', NULL, '2.0.0', ?, ?, ?)`).run(id, min(9), min(1), claim);
  add(ses(1), min(1)); message(db, ses(1), 'user', { text: 'hunter2 asks' }); message(db, ses(1), 'assistant', { content: [text('one'), { ...tool('shell', 'running', { command: 'git status' }), time: { ran: min(0.1) } }] }, min(0.2));
  add(ses(2), null);
  assert.deepEqual(await read(), ['01 running, Looking over the changes', '02 idle']);
  assert.deepEqual((await opencodeWords(ses(1), 5)).map((w) => [w.from, w.text]), [['you', 'hunter2 asks'], ['agent', 'one']]);
  assert.equal((await opencodeSessions(0))[0].title, 'OpenCode session');
});

function one(db: DatabaseSync, id: string, last: object | null, parts: object[] = [], o: { at?: number; parent?: string; archived?: number; revert?: object } = {}) {
  const at = o.at ?? min(1), key = `msg_${id}`;
  db.prepare(`INSERT INTO session (id, project_id, parent_id, slug, directory, title, version, revert, time_created, time_updated, time_archived) VALUES (?, 'p', ?, 's', '/work/shop', 'hunter2 title', '1.2.0', ?, ?, ?, ?)`).run(id, o.parent ?? null, o.revert ? JSON.stringify(o.revert) : null, at, at, o.archived ?? null);
  if (last) db.prepare('INSERT INTO message VALUES (?, ?, ?, ?, ?)').run(key, id, at, at, JSON.stringify(last));
  parts.forEach((p, i) => db.prepare('INSERT INTO part VALUES (?, ?, ?, ?, ?, ?)').run(`prt_${id}_${i}`, key, id, at, at, JSON.stringify(p)));
}
const tool1 = (name: string, state: object) => ({ type: 'tool', callID: 'c', tool: name, state });
/** How a turn stands before 2.0, with the last message and its parts that say so. */
const BEFORE: [string, object | null, object[], number][] = [
  ['running, Running the tests', { role: 'assistant', modelID: 'm', time: { created: 1 } }, [{ type: 'step-start' }, tool1('bash', { status: 'running', input: { command: 'npm test' }, metadata: { output: '' } })], 1],
  // The shell writes something down as soon as it may begin. This one did not.
  ['waiting', { role: 'assistant', time: { created: 1 } }, [tool1('bash', { status: 'running', input: { command: 'npm test' } })], 1],
  ['waiting', { role: 'assistant', time: { created: 1 } }, [tool1('question', { status: 'running', input: {} })], 200],
  ['running, Thinking it over', { role: 'user', time: { created: 1 } }, [], 0.2],
  ['idle', { role: 'user', time: { created: 1 } }, [], 10],
  // Between two steps, and after a "no", which ends the turn there.
  ['running, Thinking it over', { role: 'assistant', time: { created: 1, completed: Date.now() - 5000 }, finish: 'tool-calls' }, [], 0.1],
  ['idle', { role: 'assistant', time: { created: 1, completed: Date.now() - 300_000 }, finish: 'tool-calls' }, [], 5],
  ['idle', { role: 'assistant', time: { created: 1, completed: Date.now() - 5000 }, finish: 'stop' }, [], 0.1],
  ['failed', { role: 'assistant', time: { created: 1, completed: 2 }, error: { name: 'APIError', data: { message: 'hunter2' } } }, [], 1],
  ['idle', { role: 'assistant', time: { created: 1, completed: 2 }, error: { name: 'MessageAbortedError' } }, [], 1],
  // Cut off.
  ['idle', { role: 'assistant', time: { created: 1 } }, [{ type: 'text', text: 'half' }], 45],
  ['idle', null, [], 1],
];
const TOLD = BEFORE.map(([state], i) => `${String(i + 1).padStart(2, '0')} ${state}`);

test('the first database is read too, also the part of it that 2 has not taken over', { skip }, async (ctx) => {
  const h = await home(ctx), db = h.make(ONE);
  BEFORE.forEach(([, last, parts, ago], i) => one(db, ses(i + 1), last, parts, { at: min(ago) }));
  one(db, ses(20), null, [], { archived: 1 });
  const before = h.print();
  assert.deepEqual([await read(), h.print()], [TOLD, before]);
  assert.deepEqual((await opencodeSessions(0)).find((s) => s.id === ses(1))!.model, 'm');
  db.exec(TWO); two(db, ses(1)); db.exec('DELETE FROM session WHERE id > \'ses_test0002\'');
  assert.deepEqual(await read(), ['01 idle', '02 waiting']);
});

const keep = (h: { dir: (...p: string[]) => string }, path: string[], name: string, data: unknown, at = Date.now()) => writeFileSync(join(h.dir('.local', 'share', 'opencode', 'storage', ...path), `${name}.json`), typeof data === 'string' ? data : JSON.stringify(data));

test('the files from before the database are read, and one that is being written is what it was', { skip }, async (ctx) => {
  const h = await home(ctx), { utimesSync } = await import('node:fs');
  BEFORE.forEach(([, last, parts, ago], i) => {
    const id = ses(i + 1), when = new Date(min(ago)), key = `msg_${id}`, old = (...p: string[]) => utimesSync(h.at('.local', 'share', 'opencode', 'storage', ...p), when, when);
    keep(h, ['session', 'p'], id, { id, projectID: 'p', directory: '/work/shop', title: 'hunter2 title', time: { created: +when, updated: +when } }); old('session', 'p', `${id}.json`);
    if (last) { keep(h, ['message', id], key, { id: key, sessionID: id, ...last }); old('message', id, `${key}.json`); }
    parts.forEach((p, n) => { keep(h, ['part', key], `prt_${n}`, p); old('part', key, `prt_${n}.json`); });
  });
  keep(h, ['session', 'p'], ses(30), '{"id":"ses_te');
  const before = h.print();
  assert.deepEqual([await read(), h.print()], [TOLD, before]);
  keep(h, ['session', 'p'], ses(1), '{"id":"ses_te');
  assert.ok((await read()).includes(TOLD[0]));
  const folder = h.at('.local', 'share', 'opencode', 'storage', 'session'); chmodSync(folder, 0);
  try { if (process.getuid?.() !== 0) await assert.rejects(read()); } finally { chmodSync(folder, 0o755); }
});

test('a file from before the database that was replaced is read anew, also by one that is as old', { skip }, async (ctx) => {
  const h = await home(ctx), { utimesSync } = await import('node:fs'), then = new Date(Date.now() - 5000), key = 'msg_1';
  keep(h, ['session', 'p'], ses(1), { id: ses(1), directory: '/work/shop', time: { created: +then, updated: +then } });
  for (const [state, more] of [['running, Thinking it over', {}], ['failed', { error: { name: 'APIError' } }]] as const) {
    keep(h, ['message', ses(1)], key, { id: key, role: 'assistant', time: { created: 1 }, ...more }); utimesSync(h.at('.local', 'share', 'opencode', 'storage', 'message', ses(1), `${key}.json`), then, then);
    assert.deepEqual(await read(), [`01 ${state}`]);
  }
});

test('a store that cannot be read is not an empty one', { skip }, async (ctx) => {
  const h = await home(ctx), db = h.make(TWO), file = h.at('.local', 'share', 'opencode', 'opencode.db');
  two(db, ses(1));
  // A later version has more in it, and that does not matter. One that keeps its sessions elsewhere is not known.
  db.exec('ALTER TABLE session_v2 ADD COLUMN mood text; CREATE TABLE session_v9 (id text)');
  assert.deepEqual(await read(), ['01 idle']);
  db.exec('PRAGMA locking_mode = EXCLUSIVE; BEGIN EXCLUSIVE; UPDATE session_v2 SET slug = 1');
  await assert.rejects(read()); db.exec('ROLLBACK; PRAGMA locking_mode = NORMAL'); db.prepare('SELECT * FROM session_v2').all();
  db.exec('ALTER TABLE session_v2 RENAME TO session_v3'); await assert.rejects(read(), /not the store of OpenCode/);
  db.close(); for (const f of readdirSync(join(file, '..'))) rmSync(join(file, '..', f));
  writeFileSync(file, 'hunter2 '.repeat(200)); await assert.rejects(read());
  writeFileSync(file, ''); assert.deepEqual(await read(), []);
});

test('a store that nobody has open gets no files beside it, and can be somewhere else', { skip }, async (ctx) => {
  const h = await home(ctx), db = h.make(TWO);
  two(db, ses(1)); message(db, ses(1), 'user', { text: 'hello' }); db.close();
  assert.deepEqual([await read(), (await opencodeWords(ses(1), 1))[0].text, readdirSync(h.at('.local', 'share', 'opencode'))], [['01 idle'], 'hello', ['opencode.db']]);
  process.env.XDG_DATA_HOME = h.dir('elsewhere'); assert.deepEqual(await read(), []);
  process.env.OPENCODE_DB = h.at('.local', 'share', 'opencode', 'opencode.db'); assert.deepEqual(await read(), ['01 idle']);
  process.env.OPENCODE_DB = ':memory:'; assert.deepEqual(await read(), []);
});

test('the last words of a session are what the two of you said, without what was undone', { skip }, async (ctx) => {
  const h = await home(ctx), db = h.make(TWO);
  two(db, ses(1)); two(db, ses(2)); message(db, ses(2), 'user', { text: 'another one' });
  message(db, ses(1), 'user', { text: 'first' }, 1000); step(db, ses(1), [{ type: 'reasoning', text: 'hunter2' }, tool('shell', 'completed', { command: 'hunter2' })]); message(db, ses(1), 'synthetic', { text: 'hunter2' });
  step(db, ses(1), [text('done'), text('and more')]); message(db, ses(1), 'idle', { outcome: 'succeeded' }); const undone = message(db, ses(1), 'user', { text: 'second' }); step(db, ses(1), [text('second answer')]);
  const said = async (n: number, limit = 10) => (await opencodeWords(ses(n), limit)).map((w) => `${w.from}: ${w.text}`);
  assert.deepEqual(await said(1), ['you: first', 'agent: done\n\nand more', 'you: second', 'agent: second answer']);
  assert.deepEqual([await said(1, 2), await said(2), await said(3), await said(1, 0), (await opencodeWords(ses(1), 9))[0].at], [['you: second', 'agent: second answer'], ['you: another one'], [], [], new Date(1000).toISOString()]);
  db.prepare('UPDATE session_v2 SET revert = ? WHERE id = ?').run(JSON.stringify({ messageID: undone }), ses(1));
  assert.deepEqual(await said(1), ['you: first', 'agent: done\n\nand more']);
  assert.deepEqual(await opencodeWords(`x' OR 1 = 1 --`, 5), []);
  // The same in the two layouts before it.
  db.exec(ONE); one(db, ses(4), { role: 'user', time: { created: 1 } }, [{ type: 'text', text: 'hunter2', synthetic: true }, { type: 'text', text: 'older' }]);
  assert.deepEqual(await said(4), ['you: older']);
  db.close(); for (const f of readdirSync(h.at('.local', 'share', 'opencode'))) rmSync(h.at('.local', 'share', 'opencode', f));
  keep(h, ['session', 'p'], ses(5), { id: ses(5), directory: '/work', revert: { messageID: 'msg_3' } });
  [['msg_1', 'user', 'oldest'], ['msg_2', 'assistant', 'answer'], ['msg_3', 'user', 'undone']].forEach(([id, role, words]) => { keep(h, ['message', ses(5)], id, { id, role, time: { created: 1000 } }); keep(h, ['part', id], 'prt_1', text(words)); });
  assert.deepEqual(await said(5), ['you: oldest', 'agent: answer']);
  // A number in a file that leads out of its folder is none.
  keep(h, ['session', 'p'], ses(6), { id: ses(6), directory: '/work' }); keep(h, ['message', ses(6)], 'msg_1', { id: '../other', role: 'user', time: { created: 1000 } }); keep(h, ['other'], 'prt_1', text('hunter2'));
  assert.deepEqual(await said(6), []);
});

test('the link of the desktop app is given where it is known to open the session', { skip: process.platform !== 'darwin' || existsSync('/Applications/OpenCode.app') ? 'only where its version can be read, and is not a real one' : false }, async (ctx) => {
  const h = await home(ctx), db = h.make(TWO);
  two(db, ses(1));
  const href = async (version: string | null) => { if (version) writeFileSync(join(h.dir('Applications', 'OpenCode.app', 'Contents'), 'Info.plist'), `<plist><dict><key>CFBundleShortVersionString</key>\n<string>${version}</string></dict></plist>`); return (await opencodeSessions(0))[0].href; };
  assert.deepEqual([await href(null), await href('2.4.3'), await href('2.4.4'), await href('2.6.70'), await href('10.0.0'), await href('0.0.0-dev-1')], [null, null, `opencode://session/${ses(1)}`, `opencode://session/${ses(1)}`, `opencode://session/${ses(1)}`, null]);
});

// (The last one: what runs on this computer is remembered for two seconds.)
test('a turn is over as soon as it is known that no OpenCode is left that has it', { skip }, async (ctx) => {
  const h = await home(ctx), db = h.make(TWO);
  works(db, ses(21), 2); step(db, ses(21), [tool('shell', 'running', { command: 'npm test' })], min(2));
  // One that has a server of its own can be at work on it: then only its silence tells.
  h.ps('opencode run fix it'); assert.deepEqual(await read(), ['21 running, Running the tests']); await new Promise((r) => { setTimeout(r, 500); }); assert.deepEqual(await read(), ['21 running, Running the tests']);
  h.ps('/usr/bin/login'); db.exec('UPDATE session_part SET time_updated = time_updated + 1'); await new Promise((r) => { setTimeout(r, 2000); });
  assert.deepEqual(await until('21 idle'), ['21 idle']); assert.deepEqual(h.calls(), []);
});

test('a question of an OpenCode that is gone waits for nobody, and one that was just asked does', { skip }, async (ctx) => {
  // (What runs on this computer was looked up a moment ago, by the test before this one.)
  const real = performance.now.bind(performance); let later = 40_000; ctx.mock.method(performance, 'now', () => real() + later);
  const h = await home(ctx), db = h.make(TWO), ask = (n: number, minutes: number) => { works(db, ses(n), minutes); step(db, ses(n), [tool('question', 'running'), tool('shell', 'running', { command: 'ls' })], min(minutes)); };
  ask(31, 1.5); ask(32, 0.01); two(db, ses(33)); works(db, ses(34), 2, { parent: ses(33) }); step(db, ses(34), [tool('question', 'running')], min(2));
  // Somebody can still have it, or it is not known yet.
  assert.deepEqual(await read(), ['31 waiting', '32 waiting', '33 waiting']); await new Promise((r) => { setTimeout(r, 300); }); assert.deepEqual(await read(), ['31 waiting', '32 waiting', '33 waiting']);
  h.ps('/usr/bin/login'); later += 40_000; await until('31 idle'); assert.deepEqual(await until('33 idle'), ['31 idle', '32 waiting', '33 idle']);
  // (Its hook, if it has one, may have said last that it waits. That counts for nothing then.)
  assert.deepEqual((await opencodeSessions(0)).filter((s) => s.shut || s.unended || s.cut).map((s) => [s.id, s.shut, s.unended, s.cut]), [[ses(31), true, true, true]]);
});

test('a time that is none costs only the session that has it', { skip }, async (ctx) => {
  const h = await home(ctx), db = h.make(`${TWO}${ONE}`); for (const n of [1, 2, 3]) two(db, ses(n)); one(db, ses(4), null); one(db, ses(5), null); message(db, ses(1), 'user', { text: 'word' });
  for (const none of ['9000000000000000000', '8700000000000000']) { db.exec(`UPDATE session_v2 SET time_created = ${none} WHERE id = '${ses(2)}'; UPDATE session_v2 SET time_updated = ${none} WHERE id = '${ses(3)}'; UPDATE session SET time_updated = ${none} WHERE id = '${ses(5)}'`); assert.deepEqual(await read(), ['01 idle', '04 idle'], none); }
  db.exec('UPDATE session_message SET time_created = 9000000000000000000'); assert.deepEqual(await opencodeWords(ses(1), 1), [{ from: 'you', text: 'word', at: null }]);
});

test('before the database: the number of a parent is only taken for one of the list, and never for the way to another folder', { skip: skip || (process.getuid?.() === 0 && 'root reads everything') }, async (ctx) => {
  const h = await home(ctx), now = Date.now(), session = (id: string, more: object) => ({ id, directory: '/work/shop', title: 'x', time: { created: now, updated: now }, ...more });
  keep(h, ['session', 'p'], ses(1), session(ses(1), { parentID: '../../other' })); keep(h, ['message', ses(1)], 'msg_1', { id: 'msg_1', role: 'assistant', time: { created: now } });
  // (Looking into that one is an error. A helper whose sender is not there is nobody's.)
  const other = h.dir('.local', 'share', 'opencode', 'other'); chmodSync(other, 0); try { assert.deepEqual(await read(), []); } finally { chmodSync(other, 0o755); }
});
