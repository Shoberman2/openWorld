// Saying something in a session of Gemini CLI. The `gemini` here is a stand-in that prints what the real 0.74 prints first with
// --output-format stream-json, and writes down what it was given.
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import test from 'node:test';
import type { SeenSession } from './session-types.ts';

const id = '728e6f16-299a-41ff-aeb2-54716f07b135', skip = process.platform === 'win32' ? 'the stand-in app is a shell script' : false;
const root = realpathSync(mkdtempSync(join(tmpdir(), 'openworld-gemini-'))), at = (...p: string[]) => join(root, ...p), before = { ...process.env };
for (const d of ['bin', 'ow', 'work', 'tmp']) mkdirSync(at(d));
Object.assign(process.env, { HOME: root, OPENWORLD_HOME: at('ow'), TMPDIR: at('tmp'), PATH: [at('bin'), '/usr/bin', '/bin'].join(delimiter) });
test.after(() => { process.env = before; rmSync(root, { recursive: true, force: true }); });
const script = (name: string, body: string) => { writeFileSync(at('bin', name), `#!/bin/sh\n${body}\n`); chmodSync(at('bin', name), 0o755); };
const gemini = (version: string, turn: string) => { script('gemini', `[ "$1" = --version ] && echo ${version} && exit\npwd > '${at('given')}'\nfor a in "$@"; do printf '%s\\n' "$a" >> '${at('given')}'; done\n${turn}`); rmSync(at('given'), { force: true }); };
const init = `echo 'a notice'; echo '{"type":"init","timestamp":"2026-12-24T05:58:13.200Z","session_id":"${id}","model":"x"}'`;
const given = () => (existsSync(at('given')) ? readFileSync(at('given'), 'utf8').trim().split('\n') : null);
const session = (over: Partial<SeenSession> = {}): SeenSession => ({ id, dir: at('work'), label: 'Gemini CLI', title: 'x', model: null, status: 'idle', startedAt: '', updatedAt: 0, ...over });
/** The processes there are, and the folder the first of them is in. */
const open = (command: string, folder = '') => { script('ps', `echo '4001 ${command}'`); script('lsof', folder ? `printf 'p4001\\nn${folder}\\n'` : 'exit 1'); };

test('something is said in a session that is open nowhere, word for word', { skip }, async () => {
  const { geminiControl: control } = await import('./control-gemini.ts');
  open('vim gemini.md'); gemini('0.74.1', init); const text = '--yolo hunter2; $(touch x) "and" more';
  assert.equal((await control.send!(session(), text)).ok, true);
  assert.deepEqual(given(), [at('work'), '--resume', id, '--output-format', 'stream-json', `--prompt=${text}`]); assert.deepEqual([readdirSync(at('tmp')), readdirSync(at('work'))], [[], []]);
});

test('nothing is said in one that is at work, waits or may be open, nor by a version that cannot', { skip: skip || (process.platform !== 'darwin' && 'the folder of a process is asked of lsof on a Mac only') }, async () => {
  const { geminiControl: control } = await import('./control-gemini.ts');
  const say = async (over: Partial<SeenSession> = {}, text = 'go on') => { const { ok, say } = await control.send!(session(over), text); assert.equal(ok, false); assert.equal(given(), null); return say; };
  gemini('0.74.1', init); open('node /opt/homebrew/bin/gemini', at('work'));
  assert.match(await say({ status: 'running' }), /still at work/); assert.match(await say({ status: 'waiting' }), /waiting for your answer/); assert.match(await say({}, ' '), /nothing to say/); assert.match(await say(), /open in this folder/);
  open('gemini'); assert.match(await say(), /cannot be seen/);
  open('gemini', '/elsewhere'); gemini('0.1.7', init); assert.match(await say(), /too old/);
});

test('a turn that ended by itself is forgotten, and one that does not say that it began may have', { skip }, async () => {
  const { geminiControl: control, ours } = await import('./control-gemini.ts');
  gemini('0.74.1', `${init}\nn=0; while [ ! -e '${at('done')}' ] && [ $n -lt 100 ]; do sleep 0.1; n=$((n+1)); done`);
  assert.equal((await control.start!(at('work'), 'hello')).ok, true); assert.deepEqual([...ours.keys()], [id]);
  writeFileSync(at('done'), ''); for (let i = 0; i < 100 && ours.size; i++) await new Promise((done) => setTimeout(done, 50)); assert.equal(ours.size, 0);
  gemini('0.74.1', 'echo hunter2'); assert.equal((await control.start!(at('work'), 'hello')).unsure, true);
});

test('the same request begins one session, where Gemini CLI takes an id for it', { skip }, async () => {
  const { geminiControl } = await import('./control-gemini.ts'), start = geminiControl.start as (dir: string, text: string, once?: string) => ReturnType<NonNullable<typeof geminiControl.start>>;
  gemini('0.74.1', init); assert.equal((await start(at('work'), 'hello', 'new-1')).ok, true); const named = () => given()!.find((word) => word.startsWith('--session-id=')), own = named()!.slice('--session-id='.length); assert.match(own, /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
  // Asked again it is the same id, and Gemini CLI has one with it.
  gemini('0.74.1', `echo 'Error starting session: Session ID "x" already exists. Use --resume to resume it, or provide a different ID.' >&2; exit 42`);
  const again = await start(at('work'), 'hello', 'new-1'); assert.deepEqual([named(), again.ok, again.unsure, again.id], [`--session-id=${own}`, false, true, own]);
  mkdirSync(at('.gemini', 'tmp', 'shop', 'chats'), { recursive: true });
  writeFileSync(at('.gemini', 'tmp', 'shop', 'chats', `session-2026-12-24T05-58-${own.slice(0, 8)}.jsonl`), `{"sessionId":"${own}"}\n{"id":"m1","type":"user","timestamp":"2026-12-24T05:58:13.200Z","content":"hello"}\n`);
  assert.deepEqual(await start(at('work'), 'hello', 'new-1'), { ok: true, say: 'Gemini CLI began with that already.', id: own });
  gemini('0.55.0', init); assert.equal((await start(at('work'), 'hello', 'new-1')).ok, true); assert.equal(named(), undefined);
});

test('what was called off while the version was asked is not begun, and one that runs is left running', { skip }, async () => {
  const { geminiControl: control, ours } = await import('./control-gemini.ts'), over = { ok: false, say: 'Stopped.' };
  open('vim'); gemini('0.74.1', init); writeFileSync(at('bin', 'gemini'), readFileSync(at('bin', 'gemini'), 'utf8').replace('echo 0.74.1', `touch '${at('asked')}' && echo 0.74.1`));
  const off = () => (existsSync(at('asked')) ? 'Stopped.' : '');
  for (const act of [() => control.send!(session(), 'hello', undefined, off), () => control.start!(at('work'), 'hello', undefined, off)]) { rmSync(at('asked'), { force: true }); assert.deepEqual([await act(), given()], [over, null]); }
  ours.set(id, () => { throw new Error('it was told to stop'); }); assert.deepEqual(await control.stop!(session(), () => 'Stopped.'), over); ours.clear();
});

test('one that begins says its id and can be stopped, and a problem is told in our words', { skip }, async () => {
  const { geminiControl: control, takesId } = await import('./control-gemini.ts');
  assert.deepEqual(['0.1.7', '0.19.4', '0.20.0', '0.74.1', '1.0.0', ''].map(takesId), [false, false, true, true, true, false]);
  gemini('0.74.1', `trap 'echo stopped > ${at('stopped')}; exit 0' INT\n${init}\nn=0; while [ $n -lt 100 ]; do sleep 0.1; n=$((n+1)); done`);
  const begun = await control.start!(at('work'), 'hello'); assert.deepEqual([begun.ok, begun.id], [true, id]);
  assert.equal((await control.stop!(session({ status: 'running' }))).ok, true); for (let i = 0; i < 100 && !existsSync(at('stopped')); i++) await new Promise((done) => setTimeout(done, 50));
  assert.equal(existsSync(at('stopped')), true); assert.equal((await control.stop!(session())).ok, false);
  const told = async (turn: string) => { gemini('0.74.1', turn); const { ok, say } = await control.start!(at('work'), 'hello'); assert.equal(ok, false); assert.doesNotMatch(say, /hunter2/); return say; };
  assert.match(await told('echo "hunter2 set GEMINI_API_KEY" >&2; exit 41'), /not signed in/); assert.match(await told('echo hunter2 >&2; exit 1'), /ended with a problem/);
  rmSync(at('bin', 'gemini')); assert.match((await control.start!(at('work'), 'hello')).say, /not installed/);
});
