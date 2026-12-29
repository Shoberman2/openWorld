// Going on with a chat of Cursor's command, with a stand-in for that command: it was read here, and never run.
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { cursorControl } from './control-cursor.ts';
import { chatFolder } from './local-sessions-cursor.ts';
import type { SeenSession } from './session-types.ts';

const skip = process.platform === 'win32' ? 'the stand-in command is a shell script' : false, ID = '00000000-0000-4000-8000-000000000001';
/** `id`: a chat of its own, for a test that leaves a run behind which is still ending. */
function chat(ctx: TestContext, script: string | null, id = ID) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'openworld-cursor-send-'))), before = { ...process.env };
  ctx.after(() => { for (const key of Object.keys(process.env)) if (!(key in before)) delete process.env[key]; Object.assign(process.env, before); rmSync(root, { recursive: true, force: true }); });
  for (const dir of ['bin', 'shop', 'tmp']) mkdirSync(join(root, dir));
  for (const key of ['XDG_CONFIG_HOME', 'CURSOR_CONFIG_DIR']) delete process.env[key];
  Object.assign(process.env, { HOME: root, TMPDIR: join(root, 'tmp'), PATH: `${join(root, 'bin')}${delimiter}/usr/bin${delimiter}/bin` });
  if (script != null) { writeFileSync(join(root, 'bin', 'cursor-agent'), `#!/bin/sh\n${script}\n`); chmodSync(join(root, 'bin', 'cursor-agent'), 0o755); }
  const dir = join(root, 'shop'), folder = chatFolder(id, dir);
  mkdirSync(folder, { recursive: true }); writeFileSync(join(folder, 'store.db'), '');
  const session: SeenSession = { id, dir, label: 'Cursor CLI', title: 'x', model: null, status: 'idle', startedAt: new Date().toISOString(), updatedAt: Date.now() };
  return { root, folder, session, send: (text: string, over: Partial<SeenSession> = {}) => cursorControl.send!({ ...session, ...over }, text) };
}

test('a message goes in by the standard input, in the folder of the chat, and never on the command line', { skip }, async (ctx) => {
  const h = chat(ctx, `printf "%s\\n" "$PWD" "$@" > "$HOME/args"; cat > "$HOME/said"; t="$HOME/.cursor/projects/shop/agent-transcripts/${ID}"; mkdir -p "$t"; cat "$HOME/line" >> "$t/${ID}.jsonl"`);
  writeFileSync(join(h.root, 'line'), said('user', '--force "hunter2" $(touch owned)\nand more'));
  assert.deepEqual(await h.send('--force "hunter2" $(touch owned)\nand more\n'), { ok: true, say: 'Cursor CLI has answered.' });
  assert.deepEqual(readFileSync(join(h.root, 'args'), 'utf8').trim().split('\n'), [h.session.dir, '-p', '--resume', ID]);
  assert.equal(readFileSync(join(h.root, 'said'), 'utf8'), '--force "hunter2" $(touch owned)\nand more');
  assert.deepEqual(readdirSync(h.session.dir), []);
  assert.deepEqual(readdirSync(join(h.root, 'tmp')).filter((f) => f.startsWith('openworld-')), []);
});

test('nothing is sent to an agent of the app, to one at work, to one that waits, or to one that a terminal has open', { skip }, async (ctx) => {
  const h = chat(ctx, 'touch "$HOME/ran"');
  for (const over of [{ label: 'Cursor' }, { status: 'running' }, { status: 'waiting' }, { status: 'queued' }, { id: '00000000-0000-4000-8000-000000000002' }, { id: '--force-everything' }, { dir: join(h.root, 'bin') }] as Partial<SeenSession>[]) assert.equal((await h.send('hello', over)).ok, false, JSON.stringify(over));
  assert.equal((await h.send('  ')).ok, false);
  writeFileSync(join(h.folder, 'store.db-wal'), '');
  assert.match((await h.send('hello')).say, /open in a terminal/);
  assert.equal(existsSync(join(h.root, 'ran')), false);
});

test('what went wrong is said in a sentence that says what to do, and not in the words of the command', { skip }, async (ctx) => {
  const h = chat(ctx, 'cat > /dev/null; cat "$HOME/error" >&2; exit 1');
  for (const [error, told] of [["Error: Authentication required. Please run 'agent login' first", /not signed in/], ['Workspace Trust Required\n /hunter2/shop', /does not trust this folder/], ['Chat x is still running', /open in a terminal/], ['hunter2', /could not go on/]] as [string, RegExp][]) {
    writeFileSync(join(h.root, 'error'), error);
    const { ok, say } = await h.send('hello');
    assert.equal(ok, false); assert.match(say, told); assert.doesNotMatch(say, /hunter2/);
  }
});

test('without the command there is a sentence that says so', { skip }, async (ctx) => {
  assert.match((await chat(ctx, null).send('hello')).say, /not installed/);
});

/** What the command does when it has the message: it writes it into the transcript of the chat. */
const takes = (id: string) => `cat > /dev/null; t="$HOME/.cursor/projects/shop/agent-transcripts/${id}"; mkdir -p "$t"; printf '%s\\n' '{"role":"user","message":{"content":[{"type":"text","text":"<user_query> hello </user_query>"}]}}' >> "$t/${id}.jsonl"`;
const GOES_ON = 'while [ ! -e "$HOME/stop" ] && [ -d "$HOME" ]; do sleep 0.1; done';

test('a long answer is not waited for, and a second message is not sent into it', { skip }, async (ctx) => {
  const h = chat(ctx, `${takes(ID)}; ${GOES_ON}`), first = h.send('hello');
  assert.match((await h.send('again')).say, /open in a terminal/);
  assert.deepEqual(await first, { ok: true, say: 'Cursor CLI has your message and is at work on it.' });
  writeFileSync(join(h.root, 'stop'), '');
});

test('time that passed is no sign that it began, and one that fails later was not called sent', { skip }, async (ctx) => {
  const id = ID.replace(/1$/, '3'), h = chat(ctx, `cat > /dev/null; ${GOES_ON}; exit 1`, id);
  // (Said before, in the same words: that is not this message.)
  const at = join(h.root, '.cursor', 'projects', 'shop', 'agent-transcripts', id); mkdirSync(at, { recursive: true });
  writeFileSync(join(at, `${id}.jsonl`), '{"role":"user","message":{"content":[{"type":"text","text":"hello"}]}}\n{"type":"turn_ended","status":"success"}\n');
  ctx.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  let done: unknown; void h.send('hello').then((answer) => { done = answer; });
  while (!done) { await new Promise(setImmediate); ctx.mock.timers.tick(500); }
  assert.deepEqual(done, { ok: false, say: 'Cursor CLI has not said that it began. Look at the chat before you send it again.', unsure: true });
  writeFileSync(join(h.root, 'stop'), '');
});

test('one that ends with a problem after it took the message says that it has it', { skip }, async (ctx) => {
  const id = ID.replace(/1$/, '4');
  assert.deepEqual(await chat(ctx, `${takes(id)}; exit 1`, id).send('hello'), { ok: false, say: 'Cursor CLI has your message, but hit a problem with it. Open the chat in a terminal to see why.' });
});

const said = (role: string, text: string) => `${JSON.stringify({ role, message: { content: [{ type: 'text', text }] } })}\n`;
test('the same words said before are no sign of this message, also when the chat goes on; one more of them is', { skip }, async (ctx) => {
  const id = ID.replace(/1$/, '5'), h = chat(ctx, `cat > /dev/null; printf '%s\\n' '{"role":"assistant","message":{"content":[{"type":"text","text":"More of the last answer"}]}}' >> "$HOME/.cursor/projects/shop/agent-transcripts/${id}/${id}.jsonl"; exit 1`, id);
  const at = join(h.root, '.cursor', 'projects', 'shop', 'agent-transcripts', id); mkdirSync(at, { recursive: true }); writeFileSync(join(at, `${id}.jsonl`), said('user', 'hello') + said('assistant', 'Hi') + said('user', 'hello'));
  assert.deepEqual(await h.send('hello'), { ok: false, say: 'Cursor CLI could not go on with this chat. Open it in a terminal to see why.' });
  writeFileSync(join(h.root, 'bin', 'cursor-agent'), `#!/bin/sh\n${takes(id)}; exit 1\n`);
  assert.match((await h.send('hello')).say, /^Cursor CLI has your message, but hit a problem/);
});

test('what was called off is not begun, and is not in the way of the next message', { skip }, async (ctx) => {
  const id = ID.replace(/1$/, '6'), h = chat(ctx, `touch "$HOME/ran"; ${takes(id)}`, id);
  assert.deepEqual(await cursorControl.send!(h.session, 'hello', undefined, () => 'Stopped.'), { ok: false, say: 'Stopped.' });
  assert.deepEqual([existsSync(join(h.root, 'ran')), readdirSync(join(h.root, 'tmp')).filter((f) => f.startsWith('openworld-'))], [false, []]);
  assert.equal((await h.send('hello')).ok, true); assert.equal(existsSync(join(h.root, 'ran')), true);
});

test('one that ends well and shows nothing of the message is not said to have answered; a moment later is soon enough', { skip }, async (ctx) => {
  const id = ID.replace(/1$/, '7'), h = chat(ctx, 'cat > /dev/null', id);
  assert.deepEqual(await h.send('hello'), { ok: false, say: 'Cursor CLI ended, and your message is not in the chat. Look at the chat before you send it again.', unsure: true });
  writeFileSync(join(h.root, 'bin', 'cursor-agent'), `#!/bin/sh\ncat > /dev/null; (sleep 0.5; ${takes(id).replace('cat > /dev/null; ', '')}) > /dev/null 2>&1 &\n`);
  assert.deepEqual(await h.send('hello'), { ok: true, say: 'Cursor CLI has answered.' });
});
