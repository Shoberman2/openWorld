// Sending to, stopping and starting sessions of Claude Code. The `claude` here is a stand-in that writes down what it was
// asked and answers in the words of the real one (2.1.358), which was tried by hand with sessions made for it.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import test, { type TestContext } from 'node:test';
import type { SeenSession } from './session-types.ts';

const id = 'ec33ebf9-0cba-4100-8142-c61503f60001', short = 'ec33ebf9', skip = process.platform === 'win32' ? 'the stand-in app is a script' : false;
const root = realpathSync(mkdtempSync(join(tmpdir(), 'openworld-claude-control-'))), before = { ...process.env }, at = (...p: string[]) => join(root, ...p), work = at('work', 'hunter2');
Object.assign(process.env, { HOME: root, USERPROFILE: root, OPENWORLD_HOME: at('ow'), CLAUDE_CONFIG_DIR: at('claude'), PATH: [at('bin'), '/usr/bin', '/bin'].join(delimiter), CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: 'another', CLAUDE_CODE_USE_BEDROCK: '1' });
test.after(() => { process.env = before; rmSync(root, { recursive: true, force: true }); });
const { claudeControl, PACE } = await import('./control-claude.ts');
const { send, stop, start } = claudeControl as Required<typeof claudeControl>, session = { id } as SeenSession;

/** What the stand-in says to each command. Its SendMessage asks first, does it with what it is given, and tries it twice. A "stop" writes down at once that the job is stopped. The program of a background session goes on after that for as long as `lives` says (null: for ever), as the real one does. */
const APP = `#!${process.execPath}
const fs = require('node:fs'), args = process.argv.slice(2), says = JSON.parse(fs.readFileSync(${JSON.stringify(at('says.json'))}, 'utf8'));
const log = (what) => fs.appendFileSync(${JSON.stringify(at('calls'))}, JSON.stringify(what) + '\\n');
const file = ${JSON.stringify(at('claude', 'sessions', '7.json'))}, open = fs.existsSync(file) && args[0] === 'stop' ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
if (open?.kind === 'bg' && !says.stop?.[1]) { fs.rmSync(file); if (says.lives !== null) { fs.writeFileSync(file + '.new', String(says.lives ?? 0)); fs.renameSync(file + '.new', ${JSON.stringify(at('claude', 'closing'))}); } }
if (args[0] === 'stop' && !says.stop?.[1] && !says.silent) try { const job = ${JSON.stringify(at('claude', 'jobs'))} + '/' + args[1] + '/state.json'; fs.writeFileSync(job, JSON.stringify({ ...JSON.parse(fs.readFileSync(job, 'utf8')), state: 'stopped', tempo: 'idle' })); } catch {}
log({ args, cwd: process.cwd(), env: ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_USE_BEDROCK'].filter((k) => k in process.env) });
const [out = '', code = 0] = says[args.includes('-p') ? '-p' : args[0]] ?? [];
if (!args.includes('-p') || code) { process.stdout.write(out); process.exit(code); }
const tell = (o) => console.log(JSON.stringify(o)), ask = (n) => tell({ type: 'control_request', request_id: 'r' + n, request: { subtype: 'can_use_tool', tool_name: 'SendMessage', input: { to: 'x', message: 'hello', type: 'message' } } });
let n = 0;
require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const o = JSON.parse(line); log({ heard: o });
  if (o.type === 'user') return out === 'never asks' ? tell({ type: 'result' }) : ask(++n);
  if (n === 1) { fs.appendFileSync(${JSON.stringify(at('inbox'))}, JSON.stringify(o.response.response.updatedInput) + '\\n'); tell({ type: 'user', message: { content: [{ type: 'tool_result', content: [{ type: 'text', text: out || JSON.stringify({ success: true, msg_id: 'message-1' }) }] }] } }); return ask(++n); }
  tell({ type: 'result' });
}).on('close', () => process.exit(0));
`;
const STARTED = `Starting background service…\nbackgrounded · ${short} · a name\n  claude agents             list sessions\n`;
/** The program that a background session runs in. It ends by itself, some time after it was told to. */
const RUNS = `const fs = require('node:fs'); let told; setInterval(() => { if (told) return; try { const ms = Number(fs.readFileSync(${JSON.stringify(at('claude', 'closing'))}, 'utf8')); told = setTimeout(() => process.exit(), ms); } catch {} }, 10);`;
function program(ctx: TestContext): number { const child = spawn(process.execPath, ['-e', RUNS], { stdio: 'ignore' }); ctx.after(() => { child.kill('SIGKILL'); }); return child.pid!; }
const there = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
interface Here { lives?: number | null; open?: { kind?: string } & Record<string, unknown>; job?: object; entrypoint?: string; said?: string; says?: Record<string, [string, number?]> }
function here(ctx: TestContext, { lives, open, job, entrypoint = 'cli', said = '', says = {} }: Here): number {
  const clear = () => { for (const f of ['claude', 'bin', 'calls', 'inbox', 'says.json']) rmSync(at(f), { recursive: true, force: true }); };
  clear(); ctx.after(clear);
  const put = (file: string, what: string) => { mkdirSync(join(file, '..'), { recursive: true }); writeFileSync(file, what); };
  put(at('bin', 'claude'), APP); chmodSync(at('bin', 'claude'), 0o755); mkdirSync(work, { recursive: true }); mkdirSync(at('claude', 'sessions'), { recursive: true });
  put(at('says.json'), JSON.stringify({ '--resume': [STARTED], '--bg': [STARTED], stop: [`stopped ${short}\n`], lives, ...says }));
  const pid = open?.kind === 'bg' ? program(ctx) : process.pid;
  if (open) put(at('claude', 'sessions', '7.json'), JSON.stringify({ pid, sessionId: id, cwd: work, startedAt: 1, entrypoint, status: 'idle', messagingSocketPath: '/tmp/socks/7.sock', ...open }));
  if (job) put(at('claude', 'jobs', short, 'state.json'), JSON.stringify({ sessionId: id, cwd: work, state: 'done', tempo: 'idle', ...job }));
  put(at('claude', 'projects', work.replace(/[^a-zA-Z0-9]/g, '-'), `${id}.jsonl`), `${JSON.stringify({ type: 'user', cwd: work, entrypoint, message: { content: 'Hi' } })}\n${said}\n`);
  return pid;
}
const heard = () => (existsSync(at('calls')) ? readFileSync(at('calls'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []), calls = () => heard().filter((c) => c.args), commands = () => calls().map((c) => c.args);
const WORDS = '--help me: "é" $HOME `x`\nand more';
/** Nothing that is said here names a folder or what was typed. */
const says = async (answer: Promise<{ ok: boolean; say: string }>) => { const { ok, say } = await answer; assert.doesNotMatch(say, /hunter2|HOME|\/tmp/); return `${ok ? 'yes' : 'no'}: ${say}`; };

test('a closed session goes on in the background, with the words as they are', { skip }, async (ctx) => {
  here(ctx, {});
  assert.match(await says(send(session, ` ${WORDS}\n`)), /^yes: Sent\. It goes on in the background/);
  assert.deepEqual(calls(), [{ args: ['--resume', id, '--bg', '--', WORDS], cwd: work, env: ['CLAUDE_CODE_USE_BEDROCK'] }]);
});

/** What Claude Code has written down of a copy that it made. */
const COPY = 'abcdef01-0cba-4100-8142-c61503f60001';
const copied = (state = 'working') => { mkdirSync(at('claude', 'jobs', 'abcdef01'), { recursive: true }); writeFileSync(at('claude', 'jobs', 'abcdef01', 'state.json'), JSON.stringify({ sessionId: COPY, cwd: work, state, tempo: 'active' })); };
const opened = (pid: number) => writeFileSync(at('claude', 'sessions', '7.json'), JSON.stringify({ pid, sessionId: COPY, cwd: work, startedAt: 1, entrypoint: 'cli', status: 'busy', kind: 'bg', jobId: 'abcdef01' }));

test('a copy is not what was asked: it is stopped, and has your message all the same', { skip }, async (ctx) => {
  here(ctx, { says: { '--resume': [`note: session ${short} is open in another Claude Code process, so this started a copy as abcdef01. The original conversation is unchanged.\nbackgrounded · abcdef01\n`] } });
  copied();
  const { ok, unsure, say } = await send(session, 'Go on'); assert.deepEqual([ok, unsure], [false, true]);
  assert.equal(say, 'It was opened somewhere else just now, so Claude Code gave your message to a copy of it. That copy is stopped now, and may have done some of it or all of it. Type claude agents in a terminal to look at it before you send this again.');
  // It stays in the list, where you can look at it.
  assert.deepEqual(commands().slice(1), [['stop', 'abcdef01']]);
});

test('a background one that is through is put to rest and woken. One that is at work gets a message', { skip }, async (ctx) => {
  here(ctx, { open: { kind: 'bg', jobId: short }, job: { state: 'blocked', tempo: 'blocked' } });
  // (It ended with a question. That is answered like this.)
  assert.match(await says(send(session, 'Yes')), /^yes: Sent\./); assert.deepEqual(commands(), [['stop', short], ['--resume', id, '--bg', '--', 'Yes']]);
  for (const [open, job] of [[{ status: 'busy' }, {}], [{}, { inFlight: { tasks: 1 } }]]) {
    here(ctx, { open: { kind: 'bg', jobId: short, ...open }, job });
    assert.match(await says(send(session, 'Yes')), /^yes: Handed over/); assert.deepEqual(commands().map((c) => c[0]), ['-p']);
  }
});

test('one that was put to rest is woken only once its program has ended: before that Claude Code would make a copy', { skip }, async (ctx) => {
  const bg = { kind: 'bg', jobId: short }, resumed = () => commands().some((c) => c[0] === '--resume');
  let pid = here(ctx, { open: bg, job: {}, lives: 700 }), early = false;
  const watch = setInterval(() => { if (resumed() && there(pid)) early = true; }, 5), sent = await says(send(session, 'Yes'));
  clearInterval(watch);
  assert.match(sent, /^yes: Sent\./); assert.deepEqual([early, there(pid), commands()], [false, false, [['stop', short], ['--resume', id, '--bg', '--', 'Yes']]]);
  // A stop is over when it has ended, too: what is said to it right after that does not go to a copy.
  pid = here(ctx, { open: { ...bg, status: 'busy' }, job: {}, lives: 500 }); assert.match(await says(stop(session)), /^yes: Stopped/); assert.equal(there(pid), false);
  // And so is the one of a copy, before it is called stopped.
  here(ctx, { lives: 400, says: { '--resume': [`note: session ${short} is open in another Claude Code process, so this started a copy as abcdef01.\nbackgrounded · abcdef01\n`] } });
  pid = program(ctx); copied();
  // (It has only just begun: that it was stopped is written down first, and which program it is a good while after that.)
  let told = 0; const wrote = setInterval(() => { if (!told && commands().some((c) => c[0] === 'stop')) told = Date.now(); if (!told || Date.now() - told < 1200) return; clearInterval(wrote); writeFileSync(at('claude', 'closing'), '400'); opened(pid); }, 5); ctx.after(() => clearInterval(wrote));
  assert.match((await send(session, 'Go on')).say, /That copy is stopped now/); assert.deepEqual([there(pid), commands().map((c) => c[0])], [false, ['--resume', 'stop']]);
  // Nothing at all is written down of it: then nobody knows that it ended.
  Object.assign(PACE, { ends: 700, shows: 300 }); ctx.after(() => Object.assign(PACE, { ends: 5000, shows: 2000 }));
  here(ctx, { says: { '--resume': [`note: session ${short} is open in another Claude Code process, so this started a copy as abcdef01.\nbackgrounded · abcdef01\n`] } }); assert.match((await send(session, 'Go on')).say, /That copy may still be at work on it/);
  // It does not end. Then nothing was sent, and that is said.
  const STILL = 'no: Claude Code is still closing that session, so nothing was sent. Say it again in a moment.';
  pid = here(ctx, { open: bg, job: {}, lives: null }); assert.equal(await says(send(session, 'Yes')), STILL); assert.deepEqual([there(pid), resumed()], [true, false]);
  // Its record is gone by now, so it looks closed. It is not gone on with all the same, until the program has ended.
  assert.equal(await says(send(session, 'Yes')), STILL); assert.equal(resumed(), false);
  writeFileSync(at('claude', 'closing'), '0'); for (let i = 0; i < 100 && there(pid); i++) await new Promise((r) => setTimeout(r, 20));
  assert.match(await says(send(session, 'Yes')), /^yes: Sent\./); assert.equal(resumed(), true);
  // The same after a stop, which says that it is not over yet.
  pid = here(ctx, { open: { ...bg, status: 'busy' }, job: {}, lives: null }); assert.equal(await says(stop(session)), 'yes: Claude Code was told to stop it, and is still closing it.'); assert.equal(await says(send(session, 'Yes')), STILL); assert.equal(resumed(), false);
  // Nobody found out which program it was, and it is not written down as over: for a while it is taken for one that is still at it. Then it is not, or when that is written down.
  for (const [ago, state, how] of [[0, 'blocked', STILL], [31_000, 'blocked', /^yes: Sent\./], [0, 'done', /^yes: Sent\./]] as const) {
    here(ctx, { job: { state: 'working', tempo: 'active' }, says: { silent: ['yes'] } }); assert.equal(await says(stop(session)), 'yes: Claude Code was told to stop it, and is still closing it.');
    writeFileSync(at('claude', 'jobs', short, 'state.json'), JSON.stringify({ sessionId: id, cwd: work, state, tempo: 'idle' }));
    const now = Date.now; Date.now = () => now() + ago; const answer = await says(send(session, 'Yes')); Date.now = now;
    if (typeof how === 'string') assert.equal(answer, how); else assert.match(answer, how);
  }
  // Called off while it is still being closed: it is not said to be closed.
  here(ctx, { open: bg, job: {}, lives: null }); assert.equal((await send(session, 'Yes', undefined, () => (commands().length ? 'Stopped.' : ''))).say, 'Stopped. Claude Code had been told to close the session for your message by then, and is still at it. You can go on with it once it is closed.'); assert.equal(resumed(), false);
  // It has ended, and another program has its number by now. That one began later, and is not in the way. (Here the clock says that it was told to stop ten minutes ago.)
  const clock = Date.now; ctx.after(() => { Date.now = clock; }); Date.now = () => clock() - 600_000;
  pid = here(ctx, { open: bg, job: {}, lives: null }); assert.equal(await says(send(session, 'Yes')), STILL); Date.now = clock;
  assert.match(await says(send(session, 'Yes')), /^yes: Sent\./); assert.deepEqual([there(pid), resumed()], [true, true]);
});

test('an open session gets exactly your words, whatever the one that carries them makes of it', { skip }, async (ctx) => {
  here(ctx, { open: { status: 'busy' }, said: '{"type":"user","origin":{"msg_id":"message-1"}}' });
  assert.equal(await says(send(session, WORDS)), 'yes: Sent. The session has it, as a message from another session of yours.');
  const inbox = readFileSync(at('inbox'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)), [{ args, cwd, env }] = calls();
  assert.equal(inbox.length, 1); assert.deepEqual([inbox[0].to, inbox[0].message, inbox[0].content], ['uds:/tmp/socks/7.sock', WORDS, WORDS]);
  // It has one tool and none of your settings, is not kept, and never sees the words before that.
  for (const flag of ['--safe-mode', '--no-session-persistence', '--strict-mcp-config']) assert.ok(args.includes(flag));
  assert.deepEqual([args[args.indexOf('--tools') + 1], cwd, env], ['SendMessage', at('ow'), ['CLAUDE_CODE_USE_BEDROCK']]);
  const lines = heard().filter((c) => c.heard).map((c) => c.heard);
  assert.doesNotMatch(JSON.stringify([args, lines[0]]), /help me/); assert.deepEqual(lines.slice(1).map((l) => l.response.response.behavior), ['allow', 'deny']);
});

test('what did not arrive is not called sent', { skip }, async (ctx) => {
  here(ctx, { open: {}, says: { '-p': ['{"success":false,"message":"hunter2"}'] } }); assert.match(await says(send(session, 'Hi')), /^no: Claude Code could not hand it/);
  here(ctx, { open: {}, says: { '-p': ['never asks'] } }); assert.match(await says(send(session, 'Hi')), /^no: /);
  here(ctx, { open: {}, says: { '-p': ["error: unknown option '--safe-mode'", 1] } }); assert.match(await says(send(session, 'Hi')), /^no: This version of Claude Code cannot do that/);
  here(ctx, { open: { messagingSocketPath: undefined } }); assert.match(await says(send(session, 'Hi')), /^no: This session takes no messages/);
  here(ctx, { says: { '--resume': ['hunter2', 1] } }); assert.match(await says(send(session, 'Hi')), /^no: Claude Code did not take it/);
});

test('refused before anything is run', { skip }, async (ctx) => {
  const refused = async (now: Here, words: string, why: RegExp) => { here(ctx, now); assert.match(await says(send(session, words)), why); assert.deepEqual(commands(), []); };
  await refused({ open: { status: 'waiting', waitingFor: 'permission prompt' } }, 'Yes', /^no: It waits for an answer from you/);
  await refused({ open: { status: 'waiting', kind: 'bg', jobId: short }, job: { tempo: 'blocked' } }, 'Yes', /^no: It waits/);
  await refused({}, '  \n', /^no: There is nothing to send/); await refused({}, 'x'.repeat(20_001), /^no: That is too long/); await refused({}, 'a\0b', /^no: /);
  await refused({ entrypoint: 'claude-desktop' }, 'Hi', /^no: It is closed\. Open it in the Claude desktop app/);
  await refused({ entrypoint: 'sdk-ts' }, 'Hi', /^no: Another app ran this session/);
  here(ctx, {}); rmSync(work, { recursive: true }); assert.match(await says(send(session, 'Hi')), /^no: The folder it worked in is gone/);
  assert.match(await says(send({ id: 'ec33ebf9-0cba-4100-8142-c61503f69999' } as SeenSession, 'Hi')), /^no: This session is not on this computer/); assert.match(await says(send({ id: '--help' } as SeenSession, 'Hi')), /^no: /);
  here(ctx, {}); const [one, two] = await Promise.all([send(session, 'Hi'), send(session, 'Hi')]); assert.deepEqual([one.ok, two.ok, commands().length], [true, false, 1]);
});

test('only a background session can be stopped', { skip }, async (ctx) => {
  here(ctx, { open: { status: 'busy' } }); assert.match(await says(stop(session)), /^no: Only a background session can be stopped/);
  here(ctx, {}); assert.match(await says(stop(session)), /^no: It is not at work/); assert.deepEqual(commands(), []);
  here(ctx, { open: { kind: 'bg', jobId: short, status: 'idle' }, job: {} }); assert.match(await says(stop(session)), /^no: It is not at work/); assert.deepEqual(commands(), []);
  here(ctx, { open: { kind: 'bg', jobId: short, status: 'busy' }, job: {} }); assert.match(await says(stop(session)), /^yes: Stopped/); assert.deepEqual(commands(), [['stop', short]]);
});

test('a new one', { skip }, async (ctx) => {
  here(ctx, { job: {} });
  assert.deepEqual(await start(work, WORDS), { ok: true, say: 'Started. It works in the background.', id }); assert.deepEqual(calls().map(({ args, cwd }) => [args, cwd]), [[['--bg', '--', WORDS], work]]);
  here(ctx, { says: { '--bg': [`Workspace not trusted. Run \`claude\` in ${work} once and accept the trust prompt, then retry.`, 1] } }); assert.match(await says(start(work, 'Hi')), /^no: Claude Code has not been allowed to work in this folder yet/);
  assert.match(await says(start(at('nowhere'), 'Hi')), /^no: That folder is not there/); assert.match(await says(start('work', 'Hi')), /^no: That folder/); assert.match(await says(start(work, ' ')), /^no: There is nothing/);
  rmSync(at('bin'), { recursive: true }); assert.match(await says(start(work, 'Hi')), /^no: Claude Code is not installed here/);
});

test('a copy that may be at work is not said to be gone', { skip }, async (ctx) => {
  const NOTE = `note: session ${short} is open in another Claude Code process, so this started a copy as abcdef01.\nbackgrounded · abcdef01\n`, stops = [['stop', 'abcdef01'], ['stop', 'abcdef01']];
  here(ctx, { says: { '--resume': [NOTE], stop: ['hunter2', 1], rm: ['hunter2', 1] } });
  const left = await send(session, 'Go on'); assert.deepEqual([left.ok, left.unsure], [false, true]); assert.match(left.say, /gave your message to a copy of it\. That copy may still be at work on it\. Type claude agents/);
  assert.deepEqual(commands().slice(1), stops);
  here(ctx, { says: { '--resume': [NOTE], stop: ['hunter2', 1], rm: [''] } }); copied();
  assert.equal((await send(session, 'Go on')).unsure, true); assert.deepEqual(commands().slice(1), stops);
  // Claude Code stops none that has ended already. That is written down, and then it has done all of it.
  here(ctx, { says: { '--resume': [NOTE], stop: ['hunter2', 1] } }); copied('done');
  const ended = await send(session, 'Go on'); assert.deepEqual([ended.unsure, commands().slice(1)], [true, [stops[0]]]); assert.match(ended.say, /is stopped now, and may have done some of it or all of it/); assert.doesNotMatch(ended.say, /nothing was sent|try again/i);
  // What cannot be read afterwards does not undo it.
  here(ctx, { says: { '--resume': [NOTE], stop: ['hunter2', 1] } }); mkdirSync(at('claude', 'jobs'), { recursive: true });
  writeFileSync(at('says.json'), JSON.stringify({ '--resume': [NOTE], stop: ['hunter2', 1] })); const file = readFileSync(at('bin', 'claude'), 'utf8'); writeFileSync(at('bin', 'claude'), file.replace("const [out = ''", `fs.chmodSync(${JSON.stringify(at('claude', 'jobs'))}, 0);\nconst [out = ''`));
  try { assert.equal((await send(session, 'Go on')).unsure, true); assert.deepEqual(await start(work, 'Hi').then((d) => [d.ok, d.unsure]), [false, true]); } finally { chmodSync(at('claude', 'jobs'), 0o700); }
});

test('what does not say how it went is not called refused', { skip }, async (ctx) => {
  here(ctx, { says: { '--resume': ['hunter2'], '--bg': ['hunter2'] } });
  for (const { ok, unsure, say } of [await send(session, 'Hi'), await start(work, 'Hi')]) { assert.deepEqual([ok, unsure], [false, true]); assert.match(say, /has not said that it (?:has your message|began)/); }
  // One that never ran has done nothing.
  chmodSync(at('bin', 'claude'), 0o600); assert.deepEqual(await start(work, 'Hi'), { ok: false, say: 'Claude Code could not be started.' });
  here(ctx, { open: {}, says: { '-p': ['hunter2'] } }); assert.equal((await send(session, 'Hi')).unsure, true);
  here(ctx, { open: {}, says: { '-p': ['{"success":false}'] } }); assert.equal((await send(session, 'Hi')).unsure, undefined);
});

test('what was called off goes no further, and what is left of it is said', { skip }, async (ctx) => {
  const over = { ok: false, say: 'Stopped.' }, off = () => 'Stopped.', bg = { open: { kind: 'bg', jobId: short }, job: {} };
  here(ctx, {}); assert.deepEqual([await send(session, 'Hi', undefined, off), await start(work, 'Hi', undefined, off), commands()], [over, over, []]);
  here(ctx, { open: { kind: 'bg', jobId: short, status: 'busy' }, job: {} }); assert.deepEqual([await stop(session, off), await send(session, 'Hi', undefined, off), commands()], [over, over, []]);
  // Between the two steps for a background session that is through.
  here(ctx, bg); assert.deepEqual(await send(session, 'Hi', undefined, () => (commands().length ? 'Stopped.' : '')), { ok: false, say: 'Stopped. The session had been closed for your message by then. You can go on with it as before.' }); assert.deepEqual(commands(), [['stop', short]]);
  // While the one that carries it is getting ready: it is not let.
  here(ctx, { open: { status: 'busy' } }); assert.deepEqual(await send(session, 'Hi', undefined, () => (commands().length ? 'Stopped.' : '')), over);
  assert.equal(existsSync(at('inbox')) && /Hi/.test(readFileSync(at('inbox'), 'utf8')), false); assert.deepEqual(heard().filter((c) => c.heard?.response).map((c) => c.heard.response.response.behavior), ['deny']);
  here(ctx, {}); assert.equal((await send(session, 'Hi')).ok, true, 'and the next one goes');
});

test('one that is just beginning is waited for, and its first message is not lost', { skip }, async (ctx) => {
  const opens = () => writeFileSync(at('claude', 'sessions', '7.json'), JSON.stringify({ pid: process.pid, sessionId: id, cwd: work, startedAt: 1, entrypoint: 'cli', status: 'busy', messagingSocketPath: '/tmp/socks/7.sock', kind: 'bg', jobId: short }));
  // Not open yet: gone on with now, it would be a copy.
  here(ctx, { job: { state: 'working', tempo: 'active' } }); setTimeout(opens, 600);
  assert.match(await says(send(session, 'And this')), /^yes: Handed over/); assert.deepEqual(commands().map((c) => c[0]), ['-p']);
  // Open, and "idle" until its turn begins. (It was begun, or woken.)
  for (const state of ['working', 'done']) {
    here(ctx, { open: { kind: 'bg', jobId: short }, job: { state, tempo: 'active' }, said: '{"origin":{"msg_id":"message-1"}}' }); assert.match(await says(send(session, 'And this')), /^yes: Sent\. The session has it/); assert.deepEqual(commands().map((c) => c[0]), ['-p']);
    here(ctx, { open: { kind: 'bg', jobId: short }, job: { state, tempo: 'active' } }); assert.match(await says(stop(session)), /^yes: Stopped/); assert.deepEqual(commands(), [['stop', short]]);
  }
  // It never opens.
  here(ctx, { job: { state: 'working', tempo: 'active' } }); ctx.mock.timers.enable({ apis: ['setTimeout'] }); let done: object | undefined; void send(session, 'And this').then((answer) => { done = answer; });
  while (!done) { await new Promise(setImmediate); ctx.mock.timers.tick(400); }
  assert.deepEqual([done, commands()], [{ ok: false, say: 'It is only just beginning. Try again in a moment.' }, []]);
});
