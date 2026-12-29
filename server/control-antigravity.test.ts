// Saying something in a conversation of the Antigravity CLI. The `agy` here is a stand-in that prints what the documentation
// says it prints (docs/cli/headless, docs/cli/conversations), and writes down what it was given.
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import test from 'node:test';
import type { SeenSession } from './session-types.ts';

const id = (n: number) => `ec33ebf9-0cba-4100-8142-c61503f6c5${String(n).padStart(2, '0')}`;
const skip = process.platform === 'win32' ? 'the stand-in app is a shell script' : false;
const root = realpathSync(mkdtempSync(join(tmpdir(), 'openworld-agy-'))), at = (...p: string[]) => join(root, ...p), before = { ...process.env };
for (const d of ['bin', 'ow', 'work', 'tmp']) mkdirSync(at(d));
Object.assign(process.env, { HOME: root, OPENWORLD_HOME: at('ow'), TMPDIR: at('tmp'), PATH: [at('bin'), '/usr/bin', '/bin'].join(delimiter) });
test.after(() => { process.env = before; rmSync(root, { recursive: true, force: true }); });
/** `turn`: what it does when it is given something to say. */
const agy = (state: string, turn: string) => {
  writeFileSync(at('bin', 'agy'), `#!/bin/sh\n[ "$1" = --version ] && echo 1.6.4 && exit\n[ "$1" = conversations ] && printf 'Saved conversations: 1 (total 1 MB)\\n\\nID STATUS\\n${id(1)}  81.3 MB  2026-12-24 05:38  ${state}  x\\n' && exit\npwd > '${at('given')}'\nfor a in "$@"; do printf '%s\\n' "$a" >> '${at('given')}'; done\n${turn}\n`);
  chmodSync(at('bin', 'agy'), 0o755); rmSync(at('given'), { force: true });
};
const init = (n: number) => `echo '{"event":"init","conversation_id":"${id(n)}","init":{"cwd":"/x","permission_mode":"request-review"}}'`;
const given = () => (existsSync(at('given')) ? readFileSync(at('given'), 'utf8').trim().split('\n') : null);
const session = (over: Partial<SeenSession> = {}): SeenSession => ({ id: id(1), dir: at('work'), label: 'Antigravity CLI', title: 'x', model: null, status: 'idle', startedAt: '', updatedAt: 0, ...over });

test('something is said in a conversation that is finished and open nowhere, word for word', { skip }, async () => {
  const { antigravityControl: control } = await import('./control-antigravity.ts');
  agy('idle', init(1)); const text = '--model hunter2; $(touch x) "and" more';
  assert.equal((await control.send!(session(), text)).ok, true);
  assert.deepEqual(given(), [at('work'), '--conversation', id(1), '--output-format', 'stream-json', `--print=${text}`]);
  // Nothing of what was said stays behind.
  assert.deepEqual([readdirSync(at('tmp')), readdirSync(at('work'))], [[], []]);
});

test('nothing is said in one that is at work, waits, is open, or is not the CLI\'s', { skip }, async () => {
  const { antigravityControl: control } = await import('./control-antigravity.ts');
  agy('active', init(1)); const say = async (over: Partial<SeenSession>, text = 'go on') => { const { ok, say } = await control.send!(session(over), text); assert.equal(ok, false); return say; };
  assert.match(await say({ status: 'running' }), /still at work/); assert.match(await say({ status: 'waiting' }), /waiting for your approval/); assert.match(await say({}), /open in a terminal now/);
  assert.match(await say({ label: 'Antigravity' }), /the Antigravity app/); assert.match(await say({ label: 'Antigravity IDE' }), /the Antigravity IDE/); assert.match(await say({}, '  '), /nothing to say/);
  // One that the list does not have: it is not known where it is open.
  assert.match(await say({ id: id(2) }), /does not say/);
  assert.equal(given(), null);
  agy('idle', init(1)); assert.match(await say({ dir: at('gone') }), /folder/); assert.equal(given(), null);
});

test('one that begins says its id, and can be stopped; what was begun elsewhere cannot', { skip }, async () => {
  const { antigravityControl: control } = await import('./control-antigravity.ts');
  agy('idle', `trap 'echo stopped > ${at('stopped')}; exit 0' INT\n${init(3)}\nn=0; while [ $n -lt 100 ]; do sleep 0.1; n=$((n+1)); done`);
  const begun = await control.start!(at('work'), 'hello'); assert.deepEqual([begun.ok, begun.id], [true, id(3)]);
  assert.equal((await control.stop!(session({ id: id(4), status: 'running' }))).ok, false); assert.equal(existsSync(at('stopped')), false);
  assert.equal((await control.stop!(session({ id: id(3), status: 'running' }))).ok, true);
  for (let i = 0; i < 100 && !existsSync(at('stopped')); i++) await new Promise((done) => setTimeout(done, 50));
  assert.equal(existsSync(at('stopped')), true); assert.equal((await control.stop!(session({ id: id(3) }))).ok, false);
});

const LONG = (name: string) => `trap 'exit 0' INT\nn=0; while [ ! -e '${at(name)}' ] && [ $n -lt 100 ]; do sleep 0.1; n=$((n+1)); done`;
const until = async (is: () => boolean) => { for (let i = 0; i < 200 && !is(); i++) await new Promise((done) => setTimeout(done, 50)); assert.ok(is()); };
test('a turn that ended by itself is forgotten, and only that one', { skip }, async () => {
  const { antigravityControl: control, ours } = await import('./control-antigravity.ts'); ours.clear();
  agy('idle', `${init(5)}\n${LONG('one')}`); assert.equal((await control.send!(session({ id: id(1) }), 'hello')).ok, true); const [first] = ours.values();
  assert.deepEqual([...ours.keys()], [id(5)]);
  // Another turn of the same conversation has begun when the first one ends.
  agy('idle', `${init(5)}\n${LONG('two')}`); assert.equal((await control.send!(session({ id: id(1) }), 'hello')).ok, true); const [second] = ours.values(); assert.notEqual(first, second);
  writeFileSync(at('one'), ''); await until(() => !first()); assert.deepEqual([...ours.values()], [second]);
  writeFileSync(at('two'), ''); await until(() => ours.size === 0);
});

test('one that does not say that it began may have, and can be stopped', { skip }, async (ctx) => {
  const { antigravityControl: control, ours } = await import('./control-antigravity.ts');
  agy('idle', LONG('never')); ctx.mock.timers.enable({ apis: ['setInterval', 'Date'], now: Date.now() });
  const sent = control.send!(session(), 'hello'); await until(() => given()?.at(-1) === '--print=hello'); ctx.mock.timers.tick(46_000);
  const { ok, unsure, say } = await sent; assert.deepEqual([ok, unsure], [false, true]); assert.match(say, /did not say that it began\. Look at the conversation/);
  assert.equal((await control.stop!(session({ status: 'running' }))).ok, true); await until(() => ours.size === 0);
});

test('what was called off is not begun, and one that runs is left running', { skip }, async () => {
  const { antigravityControl: control, ours } = await import('./control-antigravity.ts'), off = () => 'Stopped.', over = { ok: false, say: 'Stopped.' }; agy('idle', init(1));
  assert.deepEqual([await control.send!(session(), 'hello', undefined, off), await control.start!(at('work'), 'hello', undefined, off), given()], [over, over, null]);
  ours.set(id(1), () => { throw new Error('it was told to stop'); }); assert.deepEqual(await control.stop!(session(), off), over); ours.clear();
});

test('a problem is told in a sentence of ours, never in its own words', { skip }, async () => {
  const { antigravityControl: control } = await import('./control-antigravity.ts');
  const told = async (turn: string) => { agy('idle', turn); const { ok, say, id } = await control.start!(at('work'), 'hello'); assert.deepEqual([ok, id], [false, undefined]); assert.doesNotMatch(say, /hunter2/); return say; };
  assert.match(await told('echo "hunter2: please sign in" >&2; exit 1'), /not signed in/); assert.match(await told('echo hunter2 >&2; exit 3'), /ended with a problem/); assert.match(await told('echo hunter2'), /did not say that it began/);
  rmSync(at('bin', 'agy')); assert.match((await control.start!(at('work'), 'hello')).say, /not installed/);
});
