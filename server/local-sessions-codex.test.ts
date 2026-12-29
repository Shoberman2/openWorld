import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { appendFileSync, chmodSync, closeSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test, { mock, type TestContext } from 'node:test';
import { asksYou, codexLabel, codexNow, codexSessions, codexTurn, codexWords } from './local-sessions-codex.ts';
import { lockedIn } from './agent-processes.ts';
import { DAY } from './session-types.ts';

const sqlite = await import('node:sqlite').catch(() => null), skip = sqlite ? false : 'this Node has no SQLite';
const id = (n: number) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const text = (...rows: unknown[]) => rows.map((r) => JSON.stringify(r)).join('\n') + '\n';

// The lines of a rollout, as Codex 0.180 writes them.
const event = (type: string, more = {}, at = ago(60_000)) => ({ timestamp: at, ordinal: 1, type: 'event_msg', payload: { type, ...more } });
const began = event('task_started', { turn_id: 't' }), done = event('task_complete', { turn_id: 't', last_agent_message: null }), failed = event('task_complete', { turn_id: 't', error: { message: 'hunter2', codex_error_info: 'other' } }), stopped = event('turn_aborted', { reason: 'interrupted' });
const rules = (approval_policy: unknown = 'on-request', approvals_reviewer = 'user') => ({ timestamp: ago(60_000), ordinal: 2, type: 'turn_context', payload: { turn_id: 't', approval_policy, approvals_reviewer } });
const call = (name: string, args: unknown, at = ago(10_000), call_id = 'c1') => ({ timestamp: at, type: 'response_item', payload: { type: 'function_call', id: 'f', name, arguments: JSON.stringify(args), call_id } });
const script = (input: string, at = ago(10_000), call_id = 'c1') => ({ timestamp: at, type: 'response_item', payload: { type: 'custom_tool_call', id: 'f', status: 'completed', call_id, name: 'exec', input } });
const answer = (call_id = 'c1', type = 'function_call_output') => ({ timestamp: ago(5000), type: 'response_item', payload: { type, call_id, output: 'ok' } });
const message = (type: 'UserMessage' | 'AgentMessage', words: string) => event('item_completed', { item: { type, id: 'm', content: [{ type: type === 'UserMessage' ? 'text' : 'Text', text: words }] } });
const escalated = { cmd: 'rm -rf hunter2', sandbox_permissions: 'require_escalated', justification: 'May I?' };

const COLUMNS = 'id TEXT PRIMARY KEY, rollout_path TEXT NOT NULL, created_at INTEGER, updated_at INTEGER, source TEXT NOT NULL, cwd TEXT NOT NULL, title TEXT NOT NULL, archived INTEGER NOT NULL DEFAULT 0, model TEXT, created_at_ms INTEGER, updated_at_ms INTEGER, name TEXT, originator TEXT, attached_thread_parent_id TEXT';
interface Thread { source?: string; originator?: string | null; cwd?: string; archived?: number; name?: string | null; created?: number; updated?: number; parent?: string | null }
function home(ctx: TestContext, store = 'state_5.sqlite') {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'openworld-codex-'))), before = { CODEX_HOME: process.env.CODEX_HOME, CODEX_SQLITE_HOME: process.env.CODEX_SQLITE_HOME };
  ctx.after(() => { for (const [k, v] of Object.entries(before)) if (v === undefined) delete process.env[k]; else process.env[k] = v; rmSync(root, { recursive: true, force: true }); });
  process.env.CODEX_HOME = root; delete process.env.CODEX_SQLITE_HOME;
  const db = new sqlite!.DatabaseSync(join(root, store));
  db.exec(`CREATE TABLE threads (${COLUMNS})`);
  const file = (n: number) => join(root, 'sessions', '2026', `rollout-${id(n)}.jsonl`); mkdirSync(dirname(file(1)), { recursive: true });
  return { root, db, file, add(n: number, rows: unknown[], t: Thread = {}) {
    writeFileSync(file(n), text({ timestamp: ago(60_000), ordinal: 0, type: 'session_meta', payload: { id: id(n) } }, ...rows));
    const updated = t.updated ?? Date.now(), created = t.created ?? updated - 120_000;
    db.prepare('INSERT INTO threads VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(id(n), file(n), Math.floor(created / 1000), Math.floor(updated / 1000), t.source ?? 'vscode', t.cwd ?? '/work/shop', 'hunter2 title', t.archived ?? 0, 'gpt', created, updated, t.name ?? null, t.originator === undefined ? 'Codex Desktop' : t.originator, t.parent ?? null);
    utimesSync(file(n), new Date(updated), new Date(updated));
  } };
}
const today = async () => (await codexSessions(Date.now() - DAY)).found, broken = async () => (await codexSessions(Date.now() - DAY)).broken;
const states = async () => Object.fromEntries((await today()).map((s) => [Number(s.id.slice(-2)), s.status]));

test('no Codex here is no sessions; a store that cannot be read is not the same', { skip }, async (ctx) => {
  const h = home(ctx);
  process.env.CODEX_HOME = join(h.root, 'nowhere');
  assert.deepEqual(await today(), []);
  mkdirSync(process.env.CODEX_HOME);
  assert.deepEqual(await today(), []);
  assert.deepEqual([await codexNow(id(1)), await codexWords(id(1), 5)], [null, []]);

  process.env.CODEX_HOME = h.root;
  h.add(1, [began, done]);
  // While Codex holds it nobody waits. While it is being written it is not read.
  h.db.exec('BEGIN EXCLUSIVE'); assert.equal((await today()).length, 1); h.db.exec('COMMIT');
  writeFileSync(join(h.root, 'state_5.sqlite-journal'), 'half'); await assert.rejects(today(), /being written/); rmSync(join(h.root, 'state_5.sqlite-journal'));
  assert.equal((await today()).length, 1);
  // The store of a later version is the one that counts, also when it is broken, or has another list than the one that is known.
  writeFileSync(join(h.root, 'state_11.sqlite'), 'this is no database, and it is long enough to be looked at as one'.repeat(20));
  await assert.rejects(today());
  rmSync(join(h.root, 'state_11.sqlite'));
  const later = new sqlite!.DatabaseSync(join(h.root, 'state_12.sqlite'));
  later.exec('CREATE TABLE threads (id TEXT, folder TEXT)');
  await assert.rejects(today(), /as it is known/);
  // With only what cannot be missing it is read.
  later.exec('DROP TABLE threads; CREATE TABLE threads (id TEXT, cwd TEXT, source TEXT, rollout_path TEXT, updated_at INTEGER, something_new TEXT)');
  later.prepare('INSERT INTO threads VALUES (?,?,?,?,?,?)').run(id(1), '/work/shop', 'cli', h.file(1), Math.floor(Date.now() / 1000), 'x'); later.close();
  assert.deepEqual((await today()).map((s) => [s.label, s.title, s.model, s.status, s.dir]), [['Codex', 'Codex session', null, 'idle', '/work/shop']]);
  h.db.close();
});

test('each state is told from the turn, and reading changes nothing', { skip }, async (ctx) => {
  const h = home(ctx), old = Date.now() - 40 * 60_000;
  h.add(1, [began, rules(), message('UserMessage', 'hunter2'), call('exec_command', { cmd: 'npm test' }), answer()]);
  h.add(2, [began, rules(), done]);
  h.add(3, [began, rules(), failed]);
  h.add(4, [began, rules(), stopped]);
  h.add(5, [began, rules(), call('exec_command', escalated)]);
  h.add(6, [began, failed, began, rules(), done]); // It failed once, and then it did not.
  h.add(7, [began, rules()], { updated: old }); // Cut off: nothing for 40 minutes.
  h.add(8, [began, rules(), call('exec_command', escalated, ago(40 * 60_000))], { updated: old }); // The same, with a question that nobody can answer any more.
  h.add(9, [began, rules(), call('exec_command', escalated, ago(40 * 60_000))], { updated: old }); // This one is still open somewhere.
  h.add(11, [began, rules(), call('exec_command', escalated, ago(40 * 60_000))], { updated: old }); // Of this one only the lock file is left: whoever had it crashed.
  h.add(12, [began, rules(), call('exec_command', escalated)]); // The same a moment ago.
  mkdirSync(join(h.root, 'thread-writer-locks')); for (const n of [9, 11, 12]) writeFileSync(join(h.root, 'thread-writer-locks', `${id(n)}.lock`), '');
  // (This process has it. On Linux it would have to be locked too, which Node cannot do.)
  const lock = openSync(join(h.root, 'thread-writer-locks', `${id(9)}.lock`), 'r'), held = process.platform === 'darwin'; ctx.after(() => closeSync(lock));
  h.add(10, []); // Begun, and nothing said yet.
  h.db.close();
  const files = () => (readdirSync(h.root, { recursive: true }) as string[]).sort().map((f) => join(h.root, f)).filter((f) => statSync(f).isFile()).map((f) => `${f} ${statSync(f).mtimeMs} ${createHash('sha256').update(readFileSync(f)).digest('hex')}`);
  const before = files();
  // (On a busy computer it takes longer to hear who has a lock than the list waits for it. Then the next look knows.)
  let told = await states(); for (let i = 0; held && told[9] !== 'waiting' && i < 160; i++) { await new Promise((later) => { setTimeout(later, 250); }); told = await states(); }
  assert.deepEqual(told, { 1: 'running', 2: 'idle', 3: 'failed', 4: 'idle', 5: 'waiting', 6: 'idle', 7: 'idle', 8: 'idle', 9: held ? 'waiting' : 'idle', 10: 'idle', 11: 'idle', 12: process.platform === 'win32' ? 'waiting' : 'idle' });
  const found = await today(), first = found.find((s) => s.id === id(1))!;
  assert.equal(first.doing, 'Running a command');
  assert.ok(found.every((s) => s.status === 'running' || s.doing === undefined));
  assert.deepEqual([first.dir, first.model, first.originator, first.label, first.href], ['/work/shop', 'gpt', 'Codex Desktop', 'Codex desktop', `codex://threads/${id(1)}`]);
  assert.deepEqual(await codexNow(id(4)), { status: 'idle', stopped: true, open: false });
  if (held) assert.deepEqual([await codexNow(id(9)), await codexNow(id(11))], [{ status: 'waiting', stopped: false, open: true }, { status: 'idle', unended: true, stopped: false, open: false }]);
  await codexWords(id(1), 5);
  assert.deepEqual(files(), before);
});

test('a turn is followed line by line, and half a line says nothing yet', { skip }, async (ctx) => {
  const h = home(ctx);
  h.add(1, [began, rules('untrusted'), message('AgentMessage', 'x'.repeat(600_000)), message('AgentMessage', 'hm')]);
  const file = h.file(1), half = JSON.stringify(done);
  assert.deepEqual(codexTurn(file), { on: true, rules: { policy: 'untrusted', reviewer: 'user' } });
  appendFileSync(file, half.slice(0, 90));
  assert.equal(codexTurn(file)?.on, true);
  assert.equal((await today())[0].doing, undefined);
  appendFileSync(file, half.slice(90) + '\n');
  assert.equal(codexTurn(file)?.end, 'done');
  // The rules of a new turn come after it began, here in a later read.
  appendFileSync(file, text(began));
  assert.deepEqual(codexTurn(file), { on: true, rules: undefined });
  appendFileSync(file, text(rules('never')));
  assert.deepEqual(codexTurn(file)?.rules, { policy: 'never', reviewer: 'user' });
  // What the turn before it left without an answer is over, and an answer that is being written is one.
  appendFileSync(file, text(call('request_user_input', {}), began, rules()));
  assert.deepEqual(await states(), { 1: 'running' });
  appendFileSync(file, text(call('request_user_input', {}, ago(0), 'c2')));
  assert.deepEqual(await states(), { 1: 'waiting' });
  appendFileSync(file, JSON.stringify(answer('c2')).slice(0, 60));
  assert.deepEqual(await states(), { 1: 'running' });
  // A file that was begun anew is read from its start.
  writeFileSync(file, text(began, stopped));
  assert.equal(codexTurn(file)?.end, 'stopped');
  h.db.close();
});

test('a rollout that was replaced is read anew, also by one that is as long or as old', { skip }, async (ctx) => {
  const h = home(ctx), at = new Date(Date.now() - 5000), long = (...rows: unknown[]) => rows.map((r) => JSON.stringify(r).padEnd(900)).join('\n') + '\n';
  h.add(1, []); h.db.close();
  const file = h.file(1);
  writeFileSync(file, long(began, rules(), call('exec_command', escalated))); assert.deepEqual(await states(), { 1: 'waiting' });
  // Written over in its place, with not a byte more or less.
  writeFileSync(file, long(began, rules(), done)); assert.deepEqual(await states(), { 1: 'idle' });
  writeFileSync(file, long(began, rules(), call('exec_command', { cmd: 'npm test' }))); utimesSync(file, at, at); assert.deepEqual((await today()).map((s) => [s.status, s.doing]), [['running', 'Running a command']]);
  // Another file under its name, as long as the first and with the same time.
  writeFileSync(`${file}.new`, long(began, rules(), failed)); utimesSync(`${file}.new`, at, at); renameSync(`${file}.new`, file);
  assert.deepEqual(await states(), { 1: 'failed' });
  // A longer one is no more of the same either: what is at its start counts too.
  writeFileSync(`${file}.new`, long(began, rules(), message('AgentMessage', 'a'), message('AgentMessage', 'b'))); renameSync(`${file}.new`, file);
  assert.deepEqual(await states(), { 1: 'running' });
});

test('a rollout that cannot be read now is not one that is over', { skip: skip || (process.platform === 'win32' || process.getuid?.() === 0) && 'whoever may read everything cannot be kept out' }, async (ctx) => {
  const h = home(ctx);
  h.add(1, [began, rules()]); h.add(2, [began, rules()]); h.add(3, [began, rules()]); h.db.close();
  assert.deepEqual([await states(), await broken()], [{ 1: 'running', 2: 'running', 3: 'running' }, []]);
  appendFileSync(h.file(1), text(failed)); chmodSync(h.file(1), 0); rmSync(h.file(3));
  // Neither is finished: both are named, and are in no state.
  assert.deepEqual([await states(), (await broken()).sort()], [{ 2: 'running' }, [id(1), id(3)]]);
  await assert.rejects(codexNow(id(1))); await assert.rejects(codexNow(id(3)));
  // One that Codex has packed was not used for a week. Nothing goes on in it.
  writeFileSync(`${h.file(3)}.zst`, ''); assert.deepEqual([await states(), await broken()], [{ 2: 'running', 3: 'idle' }, [id(1)]]);
  // Nothing of it was skipped meanwhile.
  chmodSync(h.file(1), 0o600); assert.deepEqual([await states(), await broken()], [{ 1: 'failed', 2: 'running', 3: 'idle' }, []]);
});

test('a rollout counts only where Codex keeps them, whatever its store says', { skip: skip || process.platform === 'win32' && 'a link wants more rights there' }, async (ctx) => {
  const h = home(ctx), other = join(h.root, 'elsewhere.jsonl'), at = (n: number, file: string) => h.db.prepare('UPDATE threads SET rollout_path = ? WHERE id = ?').run(file, id(n));
  for (const n of [1, 2, 3, 4, 5]) h.add(n, [began, rules(), message('AgentMessage', 'hunter2')]);
  writeFileSync(other, readFileSync(h.file(1)));
  at(1, other); rmSync(h.file(2)); symlinkSync(other, h.file(2)); at(3, join(h.root, 'sessions', '..', 'elsewhere.jsonl')); at(4, join(h.root, 'sessions'));
  assert.deepEqual([await states(), (await broken()).sort()], [{ 5: 'running' }, [1, 2, 3, 4].map(id)]);
  for (const n of [1, 2, 3, 4]) assert.deepEqual(await codexWords(id(n), 5), []);
  // The folder itself can be a link to where there is room.
  renameSync(join(h.root, 'sessions'), join(h.root, 'moved')); symlinkSync(join(h.root, 'moved'), join(h.root, 'sessions'));
  assert.equal((await states())[5], 'running'); assert.equal((await codexWords(id(5), 5)).length, 1);
  h.db.close();
});

test('which files are locked is read from what Linux says of itself', () => {
  assert.deepEqual([...lockedIn('1: FLOCK  ADVISORY  WRITE 812 08:01:131090 0 EOF\n1: -> FLOCK  ADVISORY  WRITE 813 08:01:77 0 EOF\n2: POSIX  ADVISORY  READ 9 00:1a:42 128 128\n')], [131090, 42]);
});

test('a very long rollout is read from its end only, and a turn that is not in there goes on', { skip }, async (ctx) => {
  const h = home(ctx), file = h.file(1), much = JSON.stringify(message('AgentMessage', 'x'.repeat(1_000_000))) + '\n';
  h.add(1, [began, rules('never'), done, began, rules('never')]); h.db.close();
  for (let i = 0; i < 34; i++) appendFileSync(file, much);
  const read = mock.method(Buffer, 'alloc'), bytes = () => read.mock.calls.reduce((all, c) => all + Number(c.arguments[0]), 0); ctx.after(() => read.mock.restore());
  assert.equal(codexTurn(file)?.on, true); assert.ok(bytes() < 33_000_000, `${bytes()} bytes`);
  // What is added is read on from there.
  read.mock.resetCalls(); appendFileSync(file, text(done)); assert.equal(codexTurn(file)?.end, 'done'); assert.ok(bytes() < 2_000_000, `${bytes()} bytes`);
});

test('a rollout that was written anew in its place, and is longer now, is read from its start', { skip }, async (ctx) => {
  const h = home(ctx), file = h.file(1); h.add(1, [began, rules()]); h.db.close();
  assert.equal(codexTurn(file)?.on, true); const { ino, size } = statSync(file);
  // The end of the turn is before the place where the file ended the last time.
  writeFileSync(file, text(began, done, message('AgentMessage', 'x'.repeat(size)))); assert.equal(statSync(file).ino, ino);
  assert.equal(codexTurn(file)?.end, 'done');
});

test('it waits only where a person decides, and only while there is no answer', { skip }, async (ctx) => {
  const h = home(ctx), open = (r: ReturnType<typeof rules>, ...calls: unknown[]) => [began, r, ...calls], long = ago(50_000);
  const granular = (sandbox_approval: boolean) => ({ granular: { sandbox_approval, rules: false, mcp_elicitations: true } });
  const cases: [string, unknown[]][] = [
    ['waiting', open(rules('untrusted'), script('await tools.exec_command({cmd:"npm test"})'))], // In a folder you do not trust every command asks.
    ['waiting', open(rules(), script('await tools.exec_command({cmd:"npm test", sandbox_permissions:"require_escalated"})'))],
    ['running', open(rules(), script('await tools.exec_command({cmd:"npm test"})'))], // It is only at work.
    ['running', open(rules(), call('exec_command', escalated, ago(1000)))], // Too early to tell: a rule of yours may let it through.
    ['running', open(rules('on-request', 'auto_review'), call('exec_command', escalated))], // Codex's own reviewer decides.
    ['running', open(rules('never'), call('exec_command', escalated, long))],
    ['running', open(rules(granular(false)), script('x', long))],
    ['waiting', open(rules(granular(true)), call('exec_command', escalated))],
    ['waiting', open(rules(), call('exec_command', { cmd: 'npm test' }, long))], // Past the time by which Codex gives any command an answer.
    ['running', open(rules(), script('// @exec: {"yield_time_ms": 120000}', long))], // This one was given more time.
    ['running', open(rules(), call('wait', { ids: ['a-helper'], timeout_ms: 600_000 }, long))], // It waits for a helper, not for you (up to 0.110).
    ['running', open(rules('untrusted'), call('wait', { cell_id: '1' }))], // It waits for a script, and its time is not over.
    ['running', open(rules(), call('wait', { cell_id: '1', yield_time_ms: 120_000 }, long))],
    ['waiting', open(rules(), call('wait', { cell_id: '1' }, long))], // Codex holds the answer back past its time: what the script does asks you something.
    ['running', open(rules(), call('wait_agent', { targets: ['a-helper'], timeout_ms: 600_000 }, long))],
    ['running', open(rules(), call('mcp__shop__order', {}, long))], // Not known: a tool of somebody else can take as long as it likes.
    ['waiting', open(rules('never'), call('request_user_input', { questions: [] }, ago(0)))], // A question is always yours.
    ['running', open(rules(), call('exec_command', escalated), answer())],
    ['waiting', open(rules(), call('exec_command', escalated), call('exec_command', { cmd: 'ls' }, ago(10_000), 'c2'), answer('c2'))], // One of two is done.
  ];
  cases.forEach(([, rows], i) => h.add(i + 1, rows));
  h.db.close();
  const found = await states();
  assert.deepEqual(cases.map((_, i) => `${i + 1} ${found[i + 1]}`), cases.map(([s], i) => `${i + 1} ${s}`));

  // Codex's log says that you said yes: it runs now. The same yes to another thread, or from before, is none.
  const log = new sqlite!.DatabaseSync(join(h.root, 'logs_2.sqlite')), now = Math.floor(Date.now() / 1000);
  log.exec('CREATE TABLE logs (id INTEGER PRIMARY KEY, ts INTEGER, target TEXT, thread_id TEXT, feedback_log_body TEXT)');
  const note = (thread: string, ts: number) => log.prepare('INSERT INTO logs (ts, target, thread_id, feedback_log_body) VALUES (?,?,?,?)').run(ts, 'codex_core::session::handlers', thread, 'Submission operation="exec_approval" op=ExecApproval');
  note(id(1), now - 300); note(id(99), now);
  assert.equal((await states())[1], 'waiting');
  note(id(1), now - 2);
  assert.equal((await states())[1], 'running');
  log.close();
  // One script can ask twice: when the first command would long be done, it is the next question.
  const asked = [{ at: Date.now() - 90_000, kind: 'command' as const, escalates: true, limit: 30_000 }];
  assert.deepEqual([asksYou(asked, undefined, () => Date.now() - 20_000), asksYou(asked, undefined, () => Date.now() - 40_000)], [false, true]);
});

test('whose sessions these are: people\'s, by the app they are in', { skip }, async (ctx) => {
  const h = home(ctx), minute = 60_000, now = Date.now();
  h.add(1, [began, done], { originator: 'codex-tui', source: 'cli', name: 'its own name' });
  h.add(2, [began, rules(), call('exec_command', escalated)], { originator: 'codex-tui' });
  h.add(3, [began, done], { originator: 'Local IDE' });
  h.add(4, [began, done], { source: '{"subagent":{"other":"guardian"}}' });
  h.add(5, [began, done], { archived: 1 });
  h.add(6, [began, done], { parent: id(1) });
  h.add(7, [began, done], { updated: now - 2 * DAY });
  // A script that runs Codex again and again, and one long run in the same folder and another in its own.
  for (let n = 20; n < 65; n++) h.add(n, [began, done], { source: 'exec', originator: 'codex_exec', created: now - 12_000 });
  h.add(8, [began, done], { source: 'exec', originator: 'codex_exec', created: now - 9 * minute, updated: now - 5 * minute });
  h.add(9, [began, done], { source: 'exec', originator: 'codex_exec', created: now - 5 * minute, updated: now - minute });
  h.add(10, [began, rules()], { source: 'exec', originator: 'codex_exec', created: now - 5 * minute, cwd: '/work/site' });
  const found = await today(), there = async () => (await today()).map((s) => Number(s.id.slice(-2))).sort((a, b) => a - b);
  assert.deepEqual(await there(), [1, 2, 9, 10]);
  const [one, two] = [1, 2].map((n) => found.find((s) => s.id === id(n))!);
  assert.deepEqual([one.title, one.label, one.dir, two.dir], ['its own name', 'Codex', '/work/shop', '/work/shop']);
  // A whole prompt was taken for a title: only the beginning of it is read.
  h.db.prepare('UPDATE threads SET name = ? WHERE id = ?').run(`Bake the bread ${'x'.repeat(300_000)}`, id(1));
  assert.match((await today()).find((s) => s.id === id(1))!.title, /^Bake the bread x{1985}$/);
  // Of those that are over only the latest of a folder is there. Whatever is at work is there too, however many that are.
  for (const n of [11, 12, 13]) h.add(n, [began, rules()], { source: 'exec', originator: 'codex_exec', created: now - 20 * minute, updated: now - n * minute });
  h.add(14, [began, rules()], { source: 'exec', originator: 'codex_exec', created: now - 90 * minute, updated: now - 40 * minute });
  h.add(15, [began, rules(), done], { source: 'exec', originator: 'codex_exec', created: now - 90 * minute, updated: now - 15 * minute });
  assert.deepEqual(await there(), [1, 2, 9, 10, 11, 12, 13]);
  for (let n = 66; n < 100; n++) h.add(n, [began, done], { source: 'cli' });
  const most = await there(); assert.deepEqual([most.length, [2, 10, 11, 12, 13].filter((n) => most.includes(n))], [40, [2, 10, 11, 12, 13]]);
  h.db.close();
  // Without the desktop app no link opens a session of the terminal. With it one does, but it cannot be answered there.
  assert.deepEqual([one.href, two.href], [null, null]);
  mkdirSync(join(h.root, 'sqlite')); writeFileSync(join(h.root, 'sqlite', 'codex.db'), '');
  const linked = await today();
  assert.deepEqual([1, 2].map((n) => linked.find((s) => s.id === id(n))!.href), [`codex://threads/${id(1)}`, null]);
  assert.deepEqual(['Codex Desktop', 'codex_work_desktop', 'codex_vscode', 'JetBrains', 'Xcode', 'codex_exec', 'codex_cli_rs', 'openworld', null, 'T3 Code', 'zed', '/Users/me/secret', 'a name that goes on and on and on'].map(codexLabel),
    ['Codex desktop', 'Codex desktop', 'Codex in VS Code', 'Codex in JetBrains', 'Codex in Xcode', 'Codex', 'Codex', 'Codex', 'Codex', 'Codex in T3 Code', 'Codex in zed', 'Codex', 'Codex']);
});

test('the last words of a thread, and only what was said in it', { skip }, async (ctx) => {
  const h = home(ctx), injected = { timestamp: ago(9000), type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'house rules' }] } };
  h.add(1, [began, injected, message('UserMessage', 'Add dark mode'), message('AgentMessage', 'On it.'), event('item_completed', { item: { type: 'Reasoning', content: [{ text: 'hm' }] } }), message('AgentMessage', 'Done.'), done]);
  appendFileSync(h.file(1), JSON.stringify(message('AgentMessage', 'half')).slice(0, 150));
  h.add(2, [began, event('user_message', { message: 'As it was before' }), event('agent_message', { message: 'Yes.' }), done]);
  h.db.close();
  assert.deepEqual((await codexWords(id(1), 9)).map((s) => [s.from, s.text]), [['you', 'Add dark mode'], ['agent', 'On it.'], ['agent', 'Done.']]);
  assert.deepEqual((await codexWords(id(1), 1)).map((s) => s.text), ['Done.']);
  assert.ok(Date.parse((await codexWords(id(1), 1))[0].at!));
  assert.deepEqual((await codexWords(id(2), 9)).map((s) => [s.from, s.text]), [['you', 'As it was before'], ['agent', 'Yes.']]);
  assert.deepEqual([await codexWords(id(1), 0), await codexWords(id(3), 9), await codexWords('../../secret', 9)], [[], [], []]);
});

test('the stores of a Codex that was closed get no files beside them', { skip }, async (ctx) => {
  const h = home(ctx), log = new sqlite!.DatabaseSync(join(h.root, 'logs_2.sqlite')), names = () => (readdirSync(h.root, { recursive: true }) as string[]).sort();
  for (const db of [h.db, log]) db.exec('PRAGMA journal_mode = WAL');
  log.exec('CREATE TABLE logs (id INTEGER PRIMARY KEY, ts INTEGER, target TEXT, thread_id TEXT, feedback_log_body TEXT)'); log.close();
  h.add(1, [began, rules(), call('exec_command', escalated)]); h.db.close();
  const before = names(); assert.ok(!before.some((f) => /-(?:wal|shm)$/.test(f)));
  // (One that asks for something: then the log is looked into as well.)
  assert.deepEqual(await states(), { 1: 'waiting' }); await codexNow(id(1)); await codexWords(id(1), 5);
  assert.deepEqual(names(), before);
});

test('a turn whose lock nobody holds any more is over after some seconds, also when it waits for nothing', { skip: skip || process.platform !== 'darwin' && 'only a Mac says who has a file open' }, async (ctx) => {
  const h = home(ctx), quiet = Date.now() - 20_000, lock = (n: number) => join(h.root, 'thread-writer-locks', `${id(n)}.lock`); mkdirSync(join(h.root, 'thread-writer-locks'));
  h.add(1, [began, rules()], { updated: quiet }); h.add(2, [began, rules()], { updated: quiet }); h.add(3, [began, rules()]); h.add(4, [began, rules()], { updated: quiet }); h.db.close();
  for (const n of [1, 2, 3]) writeFileSync(lock(n), ''); const held = openSync(lock(2), 'r'); ctx.after(() => closeSync(held));
  // 2 is held, 3 has just written something, and 4 is of a Codex that makes no locks.
  let told = await states(); for (let i = 0; told[1] !== 'idle' && i < 40; i++) { await new Promise((later) => { setTimeout(later, 250); }); told = await states(); }
  assert.deepEqual(told, { 1: 'idle', 2: 'running', 3: 'running', 4: 'running' }); assert.deepEqual((await today()).filter((s) => s.unended || s.cut).map((s) => [s.id, s.unended, s.cut]), [[id(1), true, true]]);
  // Somebody goes on with it: what was found out before that says nothing of now.
  appendFileSync(h.file(1), text(began, rules())); assert.equal((await states())[1], 'running');
});

test('a time that is none costs only the thread that has it, and a packed rollout counts only where Codex keeps them', { skip }, async (ctx) => {
  const h = home(ctx); for (const n of [1, 2, 3, 4]) h.add(n, [began, done]);
  h.db.exec(`UPDATE threads SET created_at_ms = 9000000000000000000 WHERE id = '${id(2)}'`); assert.deepEqual([await states(), await broken()], [{ 1: 'idle', 3: 'idle', 4: 'idle' }, [id(2)]]);
  h.db.exec(`UPDATE threads SET created_at_ms = 8700000000000000 WHERE id = '${id(2)}'`); assert.deepEqual(await broken(), [id(2)]);
  h.db.prepare('UPDATE threads SET rollout_path = ? WHERE id = ?').run(join(h.root, 'elsewhere.jsonl'), id(3)); writeFileSync(join(h.root, 'elsewhere.jsonl.zst'), ''); rmSync(h.file(4)); writeFileSync(`${h.file(4)}.zst`, '');
  assert.deepEqual([await states(), (await broken()).sort()], [{ 1: 'idle', 4: 'idle' }, [id(2), id(3)]]); h.db.close();
});

test('a thread that counts as over without a word of it says so, and one whose turn did not end says that too', { skip }, async (ctx) => {
  const h = home(ctx), old = Date.now() - 40 * 60_000; for (const [n, ...rows] of [[1, began, rules()], [2, began, done], [3, began, stopped], [4, began, failed], [5]] as [number, ...object[]][]) h.add(n, rows, { updated: old });
  // Codex has packed this one, and what is in there is not looked at.
  h.add(6, [began, done], { updated: old }); renameSync(h.file(6), `${h.file(6)}.zst`); h.db.close();
  assert.deepEqual(Object.fromEntries((await today()).map((s) => [Number(s.id.slice(-2)), [s.status, s.unended, s.cut]])),
    { 1: ['idle', true, true], 2: ['idle', undefined, undefined], 3: ['idle', undefined, true], 4: ['failed', undefined, undefined], 5: ['idle', undefined, undefined], 6: ['idle', true, undefined] });
});

test('half a line after the end of a turn, or after a stop: it is not known what comes after it', { skip }, async (ctx) => {
  const h = home(ctx), how = async () => Object.fromEntries((await today()).map((s) => [Number(s.id.slice(-2)), [s.status, s.unended, s.cut]])); h.add(1, [began, rules(), stopped]); h.add(2, [began, rules(), done]);
  for (const n of [1, 2]) writeFileSync(h.file(n), readFileSync(h.file(n), 'utf8').trimEnd() + '\n'); assert.deepEqual([await how(), (await codexNow(id(1)))!.unended], [{ 1: ['idle', undefined, true], 2: ['idle', undefined, undefined] }, undefined]);
  for (const n of [1, 2]) appendFileSync(h.file(n), '{"timestamp":"2026-12-24T05:'); assert.deepEqual([await how(), (await codexNow(id(1)))!.unended, (await codexNow(id(2)))!.unended], [{ 1: ['idle', true, true], 2: ['idle', true, undefined] }, true, true]); h.db.close();
});
