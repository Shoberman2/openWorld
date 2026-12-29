// What can be done with Copilot's sessions, with a stand-in `copilot` that writes what version 1.0.129 writes and refuses what it refuses.
import assert from 'node:assert/strict';
import { appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import test from 'node:test';
import { copilotControl as control } from './control-copilot.ts';
import { copilotNow } from './local-sessions-copilot.ts';

const skip = process.platform === 'win32' ? 'the stand-in app is a script with a first line' : false;
const id = (n: number) => `ec33ebf9-0cba-4100-8142-c61503f6c5${String(n).padStart(2, '0')}`;
const root = realpathSync(mkdtempSync(join(tmpdir(), 'openworld-copilot-control-'))), at = (...p: string[]) => join(root, ...p), dir = (...p: string[]) => (mkdirSync(at(...p), { recursive: true }), at(...p));
const before = { ...process.env };
Object.assign(process.env, { HOME: root, USERPROFILE: root, COPILOT_HOME: dir('copilot'), VSCODE_APPDATA: at('apps'), PATH: [dir('bin'), '/usr/bin', '/bin'].join(delimiter) });
test.after(() => { process.env = before; rmSync(root, { recursive: true, force: true }); });

const COPILOT = `#!${process.execPath}
const fs = require('node:fs'), path = require('node:path'), args = process.argv.slice(2), text = fs.readFileSync(0, 'utf8');
fs.appendFileSync(${JSON.stringify(at('calls'))}, JSON.stringify({ args, text, cwd: process.cwd() }) + '\\n');
const fail = (why) => { process.stderr.write(why + '\\n'); process.exit(1); };
const [, how, id] = /^--(resume|session-id)=(.+)$/.exec(args[0]), own = path.join(process.env.COPILOT_HOME, 'session-state', id), lock = path.join(own, 'inuse.' + process.pid + '.lock');
if (text.includes('no sign-in')) fail('Error: No authentication information found.\\n  Start copilot and run the /login command in ${root}');
if (text.includes('taken')) fail('SessionInUseError: Session ' + id + ' is in use by another Copilot process.');
if (text.includes('nothing of it')) process.exit(0);
if (text.includes('silent')) return setTimeout(() => {}, 20_000);
if (text.includes('odd')) fail('hunter2 broke in ${root}');
fs.mkdirSync(own, { recursive: true });
if (how === 'session-id') fs.writeFileSync(path.join(own, 'workspace.yaml'), 'id: ' + id + '\\ncwd: ' + process.cwd() + '\\nclient_name: github/cli\\nname: hunter2\\n');
// (What comes at once is written at once: nobody sees it at work in between, however busy the computer is.)
const rows = [], write = (type, data = {}) => rows.push(JSON.stringify({ type, data, timestamp: new Date().toISOString() }) + '\\n'), put = () => fs.appendFileSync(path.join(own, 'events.jsonl'), rows.splice(0).join(''));
if (text.includes('helper')) require('node:child_process').spawn('sleep', ['2'], { stdio: ['ignore', 'ignore', 'inherit'], detached: true }).unref();
if (text.includes('dies')) { fs.writeFileSync(path.join(own, 'inuse.999999999.lock'), ''); write('user.message', { content: text }); put(); process.exit(3); }
fs.writeFileSync(lock, String(process.pid));
write(how === 'resume' ? 'session.resume' : 'session.start');
// It opens the session and closes it again, and nobody hears of the message.
if (text.includes('only opened')) { write('session.shutdown', { shutdownType: 'routine' }); put(); fs.rmSync(lock); process.exit(text.includes('badly') ? 1 : 0); }
// A turn goes on in it, and it is about something else.
if (text.includes('another turn')) { write('user.message', { content: 'something else' }); write('assistant.turn_start'); put(); fs.rmSync(lock); return setTimeout(() => process.exit(0), 900); }
write('user.message', { content: text }); write('assistant.turn_start');
const over = (code) => { write('assistant.turn_end'); if (code) write('session.error', { message: 'hunter2' }); write('session.shutdown', { shutdownType: 'routine' }); put(); fs.rmSync(lock); process.exit(code); };
if (text.includes('break quietly')) { write('session.error', { message: 'hunter2' }); over(0); } else if (text.includes('break')) over(1); else if (!text.includes('long')) { write('assistant.message', { content: 'ok', toolRequests: [] }); over(0); }
put();
process.on('SIGTERM', () => { write('abort', { reason: 'user_initiated' }); over(0); }); setTimeout(() => process.exit(3), 20_000);
`;
writeFileSync(at('bin', 'copilot'), COPILOT); chmodSync(at('bin', 'copilot'), 0o755);
const calls = () => (existsSync(at('calls')) ? readFileSync(at('calls'), 'utf8').trim().split('\n').map((line) => JSON.parse(line)) : []);
const session = (n: number, { client = 'github/cli', cwd = dir('work', 'shop'), lock = 0, events = '' } = {}) => {
  dir('copilot', 'session-state', id(n)); writeFileSync(at('copilot', 'session-state', id(n), 'workspace.yaml'), `id: ${id(n)}\ncwd: ${cwd}\nclient_name: ${client}\n`); writeFileSync(at('copilot', 'session-state', id(n), 'events.jsonl'), events);
  if (lock) writeFileSync(at('copilot', 'session-state', id(n), `inuse.${lock}.lock`), String(lock));
  return copilotNow(id(n))!.seen;
};

test('a session that is open nowhere takes a message, in its own folder and not through the list of processes', { skip }, async () => {
  const done = await control.send!(session(1), '  -p hunter2, please\n');
  assert.deepEqual(done, { ok: true, say: 'Copilot has answered your message.' });
  assert.deepEqual(calls().at(-1), { args: [`--resume=${id(1)}`, '--silent', '--no-color'], text: '-p hunter2, please', cwd: at('work', 'shop') });
  assert.equal(copilotNow(id(1))!.seen.status, 'idle');
});

test('a new session has its id at once, and one that began here can be stopped here', { skip }, async () => {
  const began = await control.start!(dir('work', 'cafe'), 'a long one');
  assert.match(began.say, /^Copilot has your message and is working on it\./); assert.match(began.id!, /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
  const seen = copilotNow(began.id!)!.seen; assert.deepEqual([seen.status, seen.dir], ['running', at('work', 'cafe')]);
  const many = calls().length; assert.deepEqual(await control.send!(seen, 'more'), { ok: false, say: 'It is still working on your last message.' }); assert.equal(calls().length, many);
  assert.deepEqual(await control.stop!(seen), { ok: true, say: 'Stopped. The session is still there.' }); assert.equal(copilotNow(began.id!)!.seen.status, 'idle');
  assert.deepEqual(await control.stop!(seen), { ok: false, say: 'This session is not working on anything.' });
  // It goes on with the next message.
  assert.equal((await control.send!(seen, 'hello again')).ok, true);
});

test('a session that is open somewhere, or is not there, is left alone', { skip }, async () => {
  const many = calls().length, asked = `${JSON.stringify({ type: 'user.message', data: { content: 'x' } })}\n${JSON.stringify({ type: 'permission.requested', data: { requestId: 'p' } })}\n`;
  const open = session(2, { lock: process.pid }), waits = session(3, { lock: process.pid, events: asked }), editor = session(4, { client: 'vscode' }), moved = session(5, { cwd: at('work', 'gone') });
  assert.equal(waits.status, 'waiting');
  const say = async (s: typeof open, text = 'hunter2') => { const done = await control.send!(s, text); assert.equal(done.ok, false); return done.say; };
  assert.deepEqual([await say(open), await say(waits), await say(editor), await say(moved), await say({ ...open, id: id(9) }), await say({ ...open, id: '../../x' }), await say(session(6), ' \n')], ['This session is open in a terminal. Go on with it there.', 'It waits for your answer in the terminal it is open in. Answer it there.',
    'This session is in VS Code. Open it there to go on with it.', 'The folder this session worked in is gone.', 'Copilot does not have this session any more.', 'Copilot does not have this session any more.', 'There is no message to send.']);
  assert.equal((await control.stop!(open)).say, 'This session is open in its own window. Press Esc there to stop it.');
  // One that cannot be read is not said to be gone.
  if (process.getuid?.() !== 0) { const file = at('copilot', 'session-state', id(2), 'events.jsonl'); appendFileSync(file, '\n'); chmodSync(file, 0); assert.deepEqual([await say(open), (await control.stop!(open)).ok], ['This session cannot be read right now, so nothing was sent.', false]); chmodSync(file, 0o600); }
  assert.deepEqual([await control.start!(at('nowhere'), 'x'), await control.start!('work', 'x'), await control.start!(at('work'), ' ')].map((d) => [d.ok, d.id]), [[false, undefined], [false, undefined], [false, undefined]]);
  assert.equal(calls().length, many);
});

test('time that passed is no sign that it began, and what cannot be read is not started', { skip }, async (ctx) => {
  const store = at('copilot', 'session-state'), many = calls().length; session(8);
  if (process.getuid?.() !== 0) {
    chmodSync(store, 0);
    try { assert.equal((await control.start!(dir('work', 'cafe'), 'a long one')).ok, false); } finally { chmodSync(store, 0o700); }
    await new Promise((done) => setTimeout(done, 300)); assert.equal(calls().length, many, 'nothing runs that nobody knows');
  }
  ctx.mock.timers.enable({ apis: ['setInterval', 'Date'], now: Date.now() });
  const begin = control.start as (dir: string, text: string, once?: string) => ReturnType<NonNullable<typeof control.start>>, sent = begin(at('work', 'cafe'), 'silent', 'new-1');
  while (calls().length === many) await new Promise((done) => setTimeout(done, 20));
  ctx.mock.timers.tick(21_000);
  const { id: began, ...done } = await sent; assert.deepEqual(done, { ok: false, say: 'Copilot was started with your message and has not said that it began. Look at the session before you send it again.', unsure: true });
  // It is still there: the same request does not start a second one, and it can be stopped.
  const again = await begin(at('work', 'cafe'), 'silent', 'new-1'); assert.deepEqual([again.ok, again.unsure, again.id, calls().length], [false, true, began, many + 1]);
  assert.equal((await control.stop!({ ...session(8), id: began! })).ok, true);
  ctx.mock.timers.reset();
  assert.deepEqual(await control.send!(session(8), 'it dies'), { ok: false, say: 'Copilot stopped before it was through. Look at the session before you send it again.', unsure: true });
});

test('a run is over when it ends, also while something it started holds on to its output', { skip }, async () => {
  const seen = session(10), sent = control.send!(seen, 'with a helper'), file = at('copilot', 'session-state', id(10), 'events.jsonl');
  for (let i = 0; i < 1500 && !readFileSync(file, 'utf8').includes('session.shutdown'); i++) await new Promise((done) => setTimeout(done, 20));
  await new Promise((done) => setTimeout(done, 300));
  assert.equal((await control.stop!(seen)).say, 'This session is not working on anything.'); assert.equal((await sent).ok, true);
});

test('one that ends well and shows nothing of the message is not said to have answered', { skip }, async () => {
  assert.deepEqual(await control.send!(session(12), 'nothing of it'), { ok: false, say: 'Copilot ended, and the session does not show your message. Look at the session before you send it again.', unsure: true });
});

test('a session that is only newer has not answered: the message has to be in it, and its turn over without a problem', { skip }, async () => {
  const lost = { ok: false, say: 'Copilot ended, and the session does not show your message. Look at the session before you send it again.', unsure: true }, broke = { ok: false, say: 'Copilot has your message, but hit a problem with it.' };
  const line = (type: string, data: object, ago = 60_000) => `${JSON.stringify({ type, data, timestamp: new Date(Date.now() - ago).toISOString() })}\n`, said = (text: string) => line('user.message', { content: text }), over = line('session.shutdown', { shutdownType: 'routine' });
  assert.deepEqual(await control.send!(session(13), 'only opened'), lost);
  // The same words of a minute ago are not this message, and neither is the problem that the turn with them had.
  assert.deepEqual(await control.send!(session(14, { events: said('only opened') + line('assistant.message', { content: 'ok' }) + over }), 'only opened'), lost);
  assert.deepEqual(await control.send!(session(15, { events: said('only opened badly') + line('session.error', {}) }), 'only opened badly'), { ok: false, say: 'Copilot did not take the message.' });
  assert.deepEqual(await control.send!(session(16), 'break quietly'), broke);
  // A turn that goes on is not this message either.
  assert.deepEqual(await control.send!(session(17), 'another turn'), lost);
});

test('the same request begins one session', { skip }, async () => {
  const begin = control.start as (dir: string, text: string, once?: string) => ReturnType<NonNullable<typeof control.start>>, many = calls().length;
  const first = await begin(dir('work', 'cafe'), 'hello', 'new-2'), again = await begin(at('work', 'cafe'), 'hello', 'new-2');
  assert.match(first.id!, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/); assert.deepEqual(again, { ok: true, say: 'Copilot began with that already.', id: first.id }); assert.equal(calls().length, many + 1);
  assert.notEqual((await begin(at('work', 'cafe'), 'hello', 'new-3')).id, first.id);
});

test('what was called off is neither begun nor stopped', { skip }, async () => {
  const off = () => 'Stopped.', over = { ok: false, say: 'Stopped.' }, many = calls().length;
  assert.deepEqual([await control.send!(session(11), 'hello', undefined, off), await control.start!(dir('work', 'cafe'), 'hello', 'off-1', off), calls().length], [over, over, many]);
  const began = await control.start!(dir('work', 'cafe'), 'a long one', 'off-1'), seen = copilotNow(began.id!)!.seen;
  assert.deepEqual([await control.stop!(seen, off), copilotNow(began.id!)!.seen.status], [over, 'running']); assert.equal((await control.stop!(seen)).ok, true);
});

test('what went wrong is said in our own words', { skip }, async () => {
  const say = async (text: string) => { const done = await control.send!(session(7), text); assert.equal(done.ok, false); assert.doesNotMatch(done.say, new RegExp(`hunter2|${root}`)); return done.say; };
  assert.deepEqual([await say('no sign-in'), await say('taken'), await say('odd'), await say('break')], ['Copilot is not signed in on this computer. Open a terminal, type copilot, then /login.', 'This session is open in another Copilot window now. Go on with it there.', 'Copilot did not take the message.', 'Copilot has your message, but hit a problem with it.']);
  rmSync(at('bin', 'copilot')); assert.equal(await say('hello'), 'The Copilot CLI is not installed on this computer.');
});
