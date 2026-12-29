import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { grokControl, grokRunIsOver, grokWindows } from './control-grok.ts';
import type { SeenSession } from './session-types.ts';

const ID = '01a2a68b-722d-7662-96c1-58259afdef9d';
const skip = process.platform === 'win32' && 'the stand-in for grok is a script';
const session = (dir: string, more: Partial<SeenSession> = {}): SeenSession => ({ id: ID, dir, label: 'Grok Build', title: 'x', model: null, status: 'idle', startedAt: '2026-12-24T05:34:47Z', updatedAt: Date.now(), ...more });

/**
 * A home of Grok of our own, with a stand-in for `grok` that writes down how it was started and does what the real one does
 * to its files (1.0.116): a turn that ends writes turn_ended, one that is stopped by a signal does not.
 */
function home(t: TestContext, does: 'answers' | 'works' | 'limit' | 'breaks' | 'thinks' | 'signed out' | 'fails' | 'stubborn' | 'silent' = 'answers') {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'ow-grok-'))), grok = join(root, '.grok'), dir = join(root, 'my project'), before = { ...process.env };
  mkdirSync(join(grok, 'bin'), { recursive: true });
  mkdirSync(dir);
  process.env.GROK_HOME = grok;
  process.env.TMPDIR = join(root, 'tmp');
  mkdirSync(process.env.TMPDIR);
  writeFileSync(join(grok, 'bin', 'grok'), `#!${process.execPath}
const fs = require('node:fs'), path = require('node:path'), home = process.env.GROK_HOME, args = process.argv.slice(2);
const text = fs.readFileSync(0, 'utf8'), id = args.map((a) => /^--(?:resume|session-id)=(.*)$/.exec(a)?.[1]).find(Boolean);
fs.appendFileSync(path.join(home, 'started.jsonl'), JSON.stringify({ args, text, cwd: process.cwd(), pid: process.pid }) + '\\n');
const does = ${JSON.stringify(does)};
if (does === 'signed out') { console.error('Error: Not signed in. Token abc123 for ' + process.cwd()); process.exit(1); }
if (does === 'silent') return setTimeout(() => {}, 20000);
if (does === 'fails') { console.error('Error: cannot read ' + process.cwd()); process.exit(1); }
const at = path.join(home, 'sessions', encodeURIComponent(process.cwd()), id), events = path.join(at, 'events.jsonl');
fs.mkdirSync(at, { recursive: true });
fs.appendFileSync(events, JSON.stringify({ ts: new Date().toISOString(), type: 'turn_started', session_id: id, yolo_mode: false }) + '\\n');
const end = () => fs.appendFileSync(events, JSON.stringify({ ts: new Date().toISOString(), type: 'turn_ended', outcome: 'completed' }) + '\\n');
// (The turn begins, and then the service says no: 1.0.116, with the free limit used up.)
if (does === 'limit' || does === 'breaks') return setTimeout(() => { fs.appendFileSync(events, JSON.stringify({ ts: new Date().toISOString(), type: 'turn_ended', outcome: 'error' }) + '\\n'); setTimeout(() => { console.error(does === 'limit' ? 'Error: You\u2019ve reached your free Grok Build usage limit for now. https://x' : 'Error: hunter2'); process.exit(1); }, 300); }, 500);
if (does !== 'thinks') fs.appendFileSync(events, JSON.stringify({ ts: new Date().toISOString(), type: 'first_token' }) + '\\n');
if (does === 'answers') setTimeout(end, 200); else { process.on('SIGINT', () => process.exit(130)); setTimeout(end, 20000); }
`);
  chmodSync(join(grok, 'bin', 'grok'), 0o755);
  const at = join(grok, 'sessions', encodeURIComponent(dir), ID), events = join(at, 'events.jsonl');
  mkdirSync(at, { recursive: true });
  writeFileSync(join(at, 'summary.json'), JSON.stringify({ info: { id: ID, cwd: dir } }));
  writeFileSync(events, '{"ts":"2026-12-24T05:34:47Z","type":"turn_started"}\n{"ts":"2026-12-24T05:34:52Z","type":"turn_ended","outcome":"completed"}\n');
  const started = (): { args: string[]; text: string; cwd: string; pid: number }[] => (existsSync(join(grok, 'started.jsonl')) ? readFileSync(join(grok, 'started.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []);
  t.after(async () => {
    // (Every test has the same session: what is known of its run is of this home, and over with it.)
    await grokControl.stop!(session(dir));
    for (const { pid } of started()) try { process.kill(pid, 'SIGKILL'); } catch { /* It ended. */ }
    for (const key of Object.keys(process.env)) if (!(key in before)) delete process.env[key];
    Object.assign(process.env, before);
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  return { root, grok, dir, at, events, started, windows: (rows: unknown) => writeFileSync(join(grok, 'active_sessions.json'), typeof rows === 'string' ? rows : JSON.stringify(rows)) };
}
const until = async (is: () => boolean) => { for (let i = 0; i < 100 && !is(); i++) await new Promise((r) => { setTimeout(r, 50); }); assert.ok(is()); };

test('something is said in a session: in its folder, by the standard input, with no word on permissions', { skip }, async (t) => {
  const g = home(t), text = '--always-approve is what I say, "in quotes"\nand on two lines';
  const done = await grokControl.send!(session(g.dir), text);
  assert.equal(done.ok, true, done.say);
  const [run] = g.started();
  assert.deepEqual(run.args, ['-p', '-', `--resume=${ID}`]);
  assert.deepEqual([run.text, run.cwd], [text, g.dir]);
  await until(() => readFileSync(g.events, 'utf8').trimEnd().split('\n').length === 5 && grokRunIsOver(ID, g.events));
  // Nothing of what Grok wrote stays behind, and the next thing can be said.
  assert.deepEqual(readdirSync(join(g.root, 'tmp')), []);
  assert.equal((await grokControl.send!(session(g.dir), 'and this')).ok, true);
});

test('one that is open in a window is left alone, and one whose window was killed is not', { skip }, async (t) => {
  const g = home(t), row = { session_id: ID, pid: process.pid, pid_start: 1798090515008675, cwd: g.dir, opened_at: '2026-12-24T05:35:22.346594Z' };
  g.windows([row]);
  assert.deepEqual(grokWindows(), [{ id: ID, pid: process.pid, dir: g.dir, began: 1798090515008, openedAt: row.opened_at }]);
  const done = await grokControl.send!(session(g.dir), 'hello');
  assert.deepEqual([done.ok, /open in a terminal/.test(done.say), g.started().length], [false, true, 0]);
  g.windows([{ ...row, pid: 2 ** 30 }, { ...row, session_id: 'another' }, null, { pid: 'x' }]);
  assert.deepEqual(grokWindows().map((w) => w.id), ['another']);
  assert.equal((await grokControl.send!(session(g.dir), 'hello')).ok, true);
});

test('no list of windows is none, and a list that cannot be read is no answer', { skip }, async (t) => {
  const g = home(t);
  assert.deepEqual(grokWindows(), []);
  for (const broken of ['[{"session_id": "01a', '{}', '']) {
    g.windows(broken);
    assert.throws(() => grokWindows(), broken);
    assert.equal((await grokControl.send!(session(g.dir), 'hello')).ok, false, broken);
  }
  assert.equal(g.started().length, 0);
});

test('one that is at work or waits is not spoken to', { skip }, async (t) => {
  const g = home(t);
  assert.equal((await grokControl.send!(session(g.dir, { status: 'waiting' }), 'hello')).ok, false);
  const ended = readFileSync(g.events);
  rmSync(g.events);
  assert.equal((await grokControl.send!(session(g.dir, { status: 'running' }), 'hello')).ok, false);
  writeFileSync(g.events, ended);
  // Its own file knows better than a list that is seconds old, also with half a line at its end.
  appendFileSync(g.events, '{"ts":"2026-12-24T05:40:00Z","type":"turn_started"}\n{"ts":"2026-12-24T05:40:01Z","type":"phase_changed"}\n{"ts":"2026-12-24T05:4');
  const done = await grokControl.send!(session(g.dir), 'hello');
  assert.deepEqual([done.ok, /still working/.test(done.say), g.started().length], [false, true, 0]);
  // A turn that has been silent for more than half an hour was cut off.
  utimesSync(g.events, new Date(Date.now() - 31 * 60_000), new Date(Date.now() - 31 * 60_000));
  assert.equal((await grokControl.send!(session(g.dir), 'hello')).ok, true);
  await until(() => grokRunIsOver(ID, g.events));
  assert.equal((await grokControl.send!(session(g.dir, { status: 'running' }), 'it ended by now')).ok, true);
});

test('what is no session, is gone, or has nothing to say never starts Grok', { skip }, async (t) => {
  const g = home(t);
  for (const id of ['--always-approve', '../../etc', 'latest', '']) assert.equal((await grokControl.send!(session(g.dir, { id }), 'hello')).ok, false, id);
  assert.equal((await grokControl.send!(session(g.dir, { id: ID.replace('0', '1') }), 'hello')).ok, false);
  assert.equal((await grokControl.send!(session(join(g.root, 'gone')), 'hello')).ok, false);
  assert.equal((await grokControl.send!(session(g.dir), ' \n ')).ok, false);
  assert.equal((await grokControl.start!(join(g.root, 'gone'), 'hello')).ok, false);
  assert.equal((await grokControl.start!(join(g.dir, 'file.txt'), 'hello')).ok, false);
  assert.equal(g.started().length, 0);
});

test('a session is begun in a folder, and its id is known at once', { skip }, async (t) => {
  const g = home(t), done = await grokControl.start!(g.dir, 'Say ok');
  assert.equal(done.ok, true, done.say);
  assert.match(done.id!, /^[0-9a-f-]{36}$/);
  assert.deepEqual([g.started()[0].args, g.started()[0].cwd], [['-p', '-', `--session-id=${done.id}`], g.dir]);
  assert.ok(existsSync(join(g.grok, 'sessions', encodeURIComponent(g.dir), done.id!, 'events.jsonl')));
});

test('why it did not begin is told in our words, and nothing of what Grok wrote', { skip }, async (t) => {
  await t.test('signed out', async (t) => {
    const g = home(t, 'signed out'), done = await grokControl.start!(g.dir, 'hello');
    assert.deepEqual([done.ok, done.id, /grok login/.test(done.say), done.say.includes(g.dir) || done.say.includes('abc123')], [false, undefined, true, false]);
  });
  await t.test('another reason', async (t) => {
    const g = home(t, 'fails'), done = await grokControl.send!(session(g.dir), 'hello');
    assert.deepEqual([done.ok, done.say.includes(g.dir)], [false, false]);
    assert.deepEqual(readdirSync(join(g.root, 'tmp')), []);
  });
  await t.test('not installed', async (t) => {
    const g = home(t);
    rmSync(join(g.grok, 'bin', 'grok'));
    process.env.PATH = join(g.root, 'tmp');
    process.env.HOME = g.root;
    assert.match((await grokControl.start!(g.dir, 'hello')).say, /not installed/);
  });
});

test('what was begun here can be stopped, and then spoken to again at once; what was not, cannot', { skip }, async (t) => {
  const g = home(t, 'works');
  assert.equal((await grokControl.stop!(session(g.dir))).ok, false);
  assert.equal((await grokControl.send!(session(g.dir), 'a long one')).ok, true);
  assert.equal(grokRunIsOver(ID, g.events), false);
  assert.match((await grokControl.send!(session(g.dir), 'another')).say, /still working/);
  const done = await grokControl.stop!(session(g.dir, { status: 'running' }));
  assert.deepEqual(done.ok, true, done.say);
  // The file says that a turn began, and no more. It is over all the same, also for a list that was read before.
  assert.match(readFileSync(g.events, 'utf8').trimEnd().split('\n').at(-1)!, /first_token/);
  assert.equal(grokRunIsOver(ID, g.events), true);
  assert.equal((await grokControl.send!(session(g.dir, { status: 'running' }), 'go on')).ok, true);
  await grokControl.stop!(session(g.dir));
  // Somebody goes on with it in a window: that turn is not ours.
  appendFileSync(g.events, '{"ts":"2026-12-24T06:00:00Z","type":"turn_started"}\n');
  assert.equal(grokRunIsOver(ID, g.events), false);
});

const begin = grokControl.start as (dir: string, text: string, once?: string) => ReturnType<NonNullable<typeof grokControl.start>>;
test('time that passed is no sign that it began, and the same request does not start a second one', { skip }, async (t) => {
  const g = home(t, 'silent');
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() });
  let done: Awaited<ReturnType<typeof begin>> | undefined; void begin(g.dir, 'Say ok', 'new-1').then((answer) => { done = answer; });
  while (!done) { await new Promise(setImmediate); t.mock.timers.tick(500); }
  t.mock.timers.reset();
  assert.deepEqual([done.ok, done.unsure, done.say], [false, true, 'Grok Build was started with it and has not said that it began. Look at the session before you send it again.']);
  const again = await begin(g.dir, 'Say ok', 'new-1'); assert.deepEqual([again.ok, again.unsure, again.id], [false, true, done.id]);
  assert.equal((await grokControl.stop!(session(g.dir, { id: done.id }))).ok, true);
  assert.ok(g.started().length <= 1);
});

test('the same request begins one session, and one whose files cannot be read when it ends takes nothing down with it', { skip }, async (t) => {
  const g = home(t, 'works'), first = await begin(g.dir, 'Say ok', 'new-2'), again = await begin(g.dir, 'Say ok', 'new-2');
  assert.equal(first.ok, true, first.say); assert.deepEqual(again, { ok: true, say: 'Grok Build began with that already.', id: first.id });
  assert.deepEqual(g.started().map(({ args }) => args), [['-p', '-', `--session-id=${first.id}`]]);
  chmodSync(join(g.grok, 'sessions'), 0);
  try { assert.equal((await grokControl.stop!(session(g.dir, { id: first.id }))).ok, true); } finally { chmodSync(join(g.grok, 'sessions'), 0o700); }
});

test('what was called off is neither begun nor stopped', { skip }, async (t) => {
  const g = home(t, 'works'), off = () => 'Stopped.', over = { ok: false, say: 'Stopped.' };
  assert.deepEqual([await grokControl.send!(session(g.dir), 'hello', undefined, off), await grokControl.start!(g.dir, 'hello', undefined, off), g.started().length], [over, over, 0]);
  assert.equal((await grokControl.send!(session(g.dir), 'a long one')).ok, true);
  assert.deepEqual([await grokControl.stop!(session(g.dir), off), grokRunIsOver(ID, g.events)], [over, false]);
});

test('a run that ended is remembered for as long as it could look unfinished, and no longer', { skip }, async (t) => {
  const g = home(t, 'works'), other = ID.replace('0', '1'), at = join(g.grok, 'sessions', encodeURIComponent(g.dir), other);
  mkdirSync(at); writeFileSync(join(at, 'summary.json'), '{}'); writeFileSync(join(at, 'events.jsonl'), '{"ts":"2026-12-24T05:34:52Z","type":"turn_ended"}\n');
  /** One that is stopped so many minutes from now. */
  const run = async (id: string, minutes: number) => { assert.equal((await grokControl.send!(session(g.dir, { id }), 'a long one')).ok, true); t.mock.timers.enable({ apis: ['Date'], now: Date.now() + minutes * 60_000 }); assert.equal((await grokControl.stop!(session(g.dir, { id }))).ok, true); t.mock.timers.reset(); };
  await run(ID, 0); await run(other, 29); assert.equal(grokRunIsOver(ID, g.events), true);
  await run(other, 31); assert.deepEqual([grokRunIsOver(ID, g.events), grokRunIsOver(other, join(at, 'events.jsonl'))], [false, true]);
});

test('a turn that begins and is refused right away is not said to be at work', { skip }, async (t) => {
  await t.test('the limit', async (t) => {
    const g = home(t, 'limit'); assert.deepEqual(await grokControl.send!(session(g.dir), 'hello'), { ok: false, say: 'Grok Build says that the limit of your plan is reached.' });
    const first = await grokControl.start!(g.dir, 'hello', 'limit-1'); assert.match(first.say, /limit of your plan/);
    const again = await grokControl.start!(g.dir, 'hello', 'limit-1'); assert.deepEqual([again.ok, again.say, g.started().length], [false, 'Grok Build has that already, and hit a problem with it. Look at the session.', 2]);
  });
  await t.test('a model that takes its time', async (t) => {
    const g = home(t, 'thinks'); let done: { ok: boolean; say: string } | undefined; void grokControl.send!(session(g.dir), 'hello').then((answer) => { done = answer; });
    await until(() => readFileSync(g.events, 'utf8').trimEnd().split('\n').length === 3); await new Promise((r) => { setTimeout(r, 400); }); assert.equal(done, undefined);
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() }); while (!done) { await new Promise(setImmediate); t.mock.timers.tick(500); }
    t.mock.timers.reset(); assert.deepEqual(done, { ok: false, say: 'Grok Build was started with it and has not said that it began. Look at the session before you send it again.', unsure: true });
  });
  await t.test('one that takes its time over something new', async (t) => {
    const g = home(t, 'thinks'); let done: Awaited<ReturnType<typeof begin>> | undefined; void begin(g.dir, 'hello', 'thinks-1').then((answer) => { done = answer; }); await until(() => g.started().length === 1); await new Promise((r) => { setTimeout(r, 400); });
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() }); while (!done) { await new Promise(setImmediate); t.mock.timers.tick(500); } t.mock.timers.reset();
    // Asked for once more, it is no surer, and does not run twice. With the first word of its model it is.
    const again = await begin(g.dir, 'hello', 'thinks-1'); assert.deepEqual([done.unsure, again.ok, again.unsure, again.id, g.started().length], [true, false, true, done.id, 1]);
    appendFileSync(join(g.grok, 'sessions', encodeURIComponent(g.dir), done.id!, 'events.jsonl'), '{"type":"first_token"}\n'); assert.deepEqual(await begin(g.dir, 'hello', 'thinks-1'), { ok: true, say: 'Grok Build began with that already.', id: done.id });
    await grokControl.stop!(session(g.dir, { id: done.id }));
  });
  await t.test('something else', async (t) => { const g = home(t, 'breaks'); assert.deepEqual(await grokControl.send!(session(g.dir), 'hello'), { ok: false, say: 'Grok Build has your message, but hit a problem with it. Look at the session.' }); });
});
