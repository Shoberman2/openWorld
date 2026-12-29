// What OpenWorld asks of OpenCode's own command, and what it says about how that went. The command here is a stand-in that
// notes down what it was asked; the answers look like those of 2.6.7. With the real one this was tried by hand.
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import test, { type TestContext } from 'node:test';
import type { SeenSession } from './session-types.ts';

const skip = process.platform === 'win32' ? 'the stand-in app is a shell script' : false;
const ID = 'ses_test0001', HELPER = 'ses_test0002';
const { opencodeControl } = await import('./control-opencode.ts');
const seen = (over: Partial<SeenSession> = {}): SeenSession => ({ id: ID, dir: '/work/shop', label: 'OpenCode', title: 'hunter2 title', model: null, status: 'idle', startedAt: new Date().toISOString(), updatedAt: Date.now(), ...over });

async function home(ctx: TestContext) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'openworld-occ-'))), before = { ...process.env };
  ctx.after(() => { for (const key of Object.keys(process.env)) if (!(key in before)) delete process.env[key]; Object.assign(process.env, before); rmSync(root, { recursive: true, force: true }); });
  const at = (...p: string[]) => join(root, ...p), dir = (...p: string[]) => (mkdirSync(at(...p), { recursive: true }), at(...p));
  Object.assign(process.env, { HOME: root, USERPROFILE: root, PATH: `${dir('bin')}${delimiter}/usr/bin${delimiter}/bin` });
  for (const key of ['XDG_DATA_HOME', 'XDG_STATE_HOME', 'OPENCODE_DB']) delete process.env[key];
  // (With nothing but what the shell can do itself: a stop runs it without the right to begin another program.)
  writeFileSync(at('bin', 'opencode'), `#!/bin/sh
echo "$@" >> "$HOME/calls"
s="$*"; [ "$1" = api ] && s="$2$3"
f=; while [ -n "$s" ]; do r="\${s#?}"; c="\${s%"$r"}"; case "$c" in /|" ") c=_;; esac; f="$f$c"; s="$r"; done
f="$HOME/answers/$f"; out() { while IFS= read -r l || [ -n "$l" ]; do printf '%s\\n' "$l"; done < "$1"; }
if [ -f "$f" ]; then out "$f"; elif [ -f "$f.no" ]; then out "$f.no" >&2; exit 1; else echo "HTTP 404 Not Found" >&2; exit 1; fi
`);
  chmodSync(at('bin', 'opencode'), 0o755); dir('answers');
  const put = (name: string, words: string) => writeFileSync(at('answers', name), words), answer = (method: string, path: string, data: unknown) => put(`${method}${path.replaceAll('/', '_')}`, JSON.stringify(data));
  const calls = () => (existsSync(at('calls')) ? readFileSync(at('calls'), 'utf8').trim().split('\n') : []), posts = () => calls().filter((c) => c.startsWith('api post'));
  put('--version', 'opencode v2.6.7\n'); put('service_get_disabled', 'false\n');
  /** Its background server runs. (The address is nobody's, so it is asked for each time.) */
  const serve = () => { writeFileSync(join(dir('.local', 'state', 'opencode'), 'service.json'), 'hunter2'); chmodSync(at('.local', 'state', 'opencode', 'service.json'), 0); put('service_status', 'http://127.0.0.1:9\n'); };
  /** A session in that server that nothing is the matter with. */
  const session = (id = ID, time: object = { busy: 1, idle: 2, updated: 2 }) => { answer('get', `/api/session/${id}`, { data: { id, time } }); answer('get', `/api/session/${id}/permission`, { data: [] }); answer('get', `/api/session/${id}/form`, { data: [] }); answer('post', `/api/session/${id}/prompt`, { data: { id: 'msg_1' } }); answer('post', `/api/session/${id}/interrupt`, { interrupted: false }); };
  const active = (...ids: string[]) => answer('get', '/api/session/active', { data: Object.fromEntries(ids.map((id) => [id, { type: 'running' }])) });
  /** The store, with a helper of the session at work, or another session that was cut off. */
  const store = async (id: string, parent: string | null) => {
    const { DatabaseSync } = await import('node:sqlite'), db = new DatabaseSync(join(dir('.local', 'share', 'opencode'), 'opencode.db')), now = Date.now();
    db.exec(`CREATE TABLE IF NOT EXISTS session_v2 (id text, parent_id text, directory text, title text, model text, time_created integer, time_updated integer, time_busy integer, time_idle integer, idle_outcome text, time_archived integer, time_suspended integer);
      CREATE TABLE IF NOT EXISTS session_message (id text, session_id text, type text, seq integer, time_created integer, time_updated integer, data text); CREATE TABLE IF NOT EXISTS session_part (message_id text, ordinal integer, type text, time_updated integer, data text);`);
    db.prepare(`INSERT INTO session_v2 VALUES (?, ?, '/work/shop', NULL, NULL, ?, ?, ?, NULL, NULL, NULL, ?)`).run(id, parent, now, now, now, now); db.close();
  };
  const ends = async (id: string) => { const { DatabaseSync } = await import('node:sqlite'), db = new DatabaseSync(at('.local', 'share', 'opencode', 'opencode.db')); db.prepare('UPDATE session_v2 SET time_idle = time_busy + 1, time_suspended = NULL WHERE id = ?').run(id); db.close(); };
  return { at, dir, put, answer, calls, posts, serve, session, active, store, ends };
}
const send = (over?: Partial<SeenSession>, text = 'say "hello"') => opencodeControl.send!(seen(over), text);

test('a message goes to the session in the server that has it', { skip }, async (ctx) => {
  const h = await home(ctx); h.serve(); h.session(); h.active();
  assert.deepEqual(await send(), { ok: true, say: 'Sent to OpenCode, and it is at work on it.' });
  assert.deepEqual(h.posts(), [`api post /api/session/${ID}/prompt -d {"text":"say \\"hello\\""}`]);
  h.active(ID); assert.deepEqual(await send({ status: 'running' }), { ok: true, say: 'Sent. OpenCode reads it before its next step.' });
});

test('nothing is said in a session that waits for you, nor in one that is out of reach', { skip }, async (ctx) => {
  const h = await home(ctx); h.serve(); h.session(); h.active(ID);
  const refused = async (why: RegExp, over?: Partial<SeenSession>, text?: string) => { const done = await send(over, text); assert.equal(done.ok, false); assert.match(done.say, why); assert.deepEqual(h.posts(), []); };
  h.answer('get', `/api/session/${ID}/permission`, { data: [{ id: 'per_1' }] }); await refused(/waits for your answer/, { status: 'running' });
  h.session(); h.answer('get', `/api/session/${ID}/form`, { data: [{ id: 'frm_1' }] }); await refused(/waits for your answer/);
  // It is a helper of it that asks.
  h.session(); h.session(HELPER); h.answer('get', `/api/session/${HELPER}/permission`, { data: [{ id: 'per_1' }] }); await h.store(ID, null); await h.store(HELPER, ID); await refused(/waits for your answer/);
  // At work, and not in this server.
  h.session(HELPER); h.session(ID, { busy: Date.now(), idle: 1, updated: Date.now() }); h.active(); await refused(/an OpenCode of its own.*Write to it there/, { status: 'running' });
  h.session(); await refused(/nothing to send/, {}, '  \n'); await refused(/too long/, {}, 'x'.repeat(40_000)); await refused(/older OpenCode/, { id: 'msg-of-something-else' });
  h.put(`get_api_session_${ID}.x`, ''); rmSync(h.at('answers', `get_api_session_${ID}`)); await refused(/does not have this session any more\. Nothing was sent/);
});

test('a server is only started for a message when nothing else begins with it', { skip }, async (ctx) => {
  const h = await home(ctx); h.session(); h.active();
  assert.deepEqual(await send(), { ok: true, say: 'Sent to OpenCode, and it is at work on it. Its background server was started for this.' });
  // At work without that server: it has one of its own.
  assert.match((await send({ status: 'running' })).say, /an OpenCode of its own/);
  await h.store(ID, null); assert.equal((await send()).ok, true);
  await h.store('ses_test0009', null); assert.match((await send()).say, /goes on with another session that was in the middle of something/);
  h.put('service_get_disabled', 'true\n'); assert.match((await send()).say, /turned off/);
  h.put('--version', '1.2.0\n'); assert.match((await send()).say, /only be used in its own window/);
  rmSync(h.at('bin', 'opencode')); assert.match((await send()).say, /does not answer on this computer/);
  assert.equal(h.posts().length, 2);
});

test('what is told of a failure has nothing of the message in it', { skip }, async (ctx) => {
  const h = await home(ctx); h.serve(); h.session(); h.active(); rmSync(h.at('answers', `post_api_session_${ID}_prompt`));
  h.put(`post_api_session_${ID}_prompt.no`, '{"message":"hunter2"}\nHTTP 409 Conflict\n');
  assert.deepEqual(await send({}, 'hunter2'), { ok: false, say: 'OpenCode did not take the message (it answered 409).' });
  h.put(`post_api_session_${ID}_prompt.no`, ''); const lost = await send({}, 'hunter2');
  assert.match(lost.say, /may or may not have arrived/); assert.doesNotMatch(lost.say, /hunter2/);
});

test('a stop reaches the helpers too, and starts nothing', { skip: skip || (process.platform !== 'darwin' && 'OpenCode is only stopped from here on a Mac') }, async (ctx) => {
  const h = await home(ctx), stop = (status: SeenSession['status'], id = ID) => opencodeControl.stop!(seen({ status, id }));
  h.session();
  assert.deepEqual([await stop('idle'), h.calls()], [{ ok: false, say: 'It is not at work.' }, []]);
  assert.match((await stop('running')).say, /an OpenCode of its own.*Stop it there/); assert.match((await stop('running', 'older-session')).say, /older OpenCode/);
  h.serve(); assert.deepEqual([await stop('idle'), h.posts()], [{ ok: false, say: 'It is not at work.' }, [`api post /api/session/${ID}/interrupt`]]);
  h.session(HELPER); await h.store(ID, null); await h.store(HELPER, ID); h.answer('post', `/api/session/${HELPER}/interrupt`, { interrupted: true });
  // Only the helper has stopped: that is not the session, which is still at work by the store.
  assert.deepEqual(await stop('waiting'), { ok: false, say: 'Only a helper of it was stopped. The session itself is still at work. Stop it in OpenCode.' });
  await h.ends(ID); await h.ends(HELPER); await h.store('ses_test0003', ID); h.answer('post', '/api/session/ses_test0003/interrupt', { interrupted: true }); setTimeout(() => { void h.ends('ses_test0003'); }, 300);
  assert.deepEqual(await stop('running'), { ok: true, say: 'Its helper was stopped. The session itself was not at work.' });
  h.answer('post', `/api/session/${ID}/interrupt`, { interrupted: true }); assert.deepEqual(await stop('running'), { ok: true, say: 'Stopped. The session is still there.' });
  await h.store('ses_test0004', ID); h.put('post_api_session_ses_test0004_interrupt.no', 'HTTP 500 Internal Server Error\n');
  assert.deepEqual(await stop('running'), { ok: true, say: 'Stopped. The session is still there. A helper of it did not answer and may still be at work. Look in OpenCode.' });
  h.session(); assert.match((await stop('running')).say, /did not answer, so it may still be at work/);
  await h.ends('ses_test0004'); rmSync(h.at('answers', `post_api_session_${ID}_interrupt`)); assert.match((await stop('running')).say, /does not have this session any more/);
  h.put(`post_api_session_${ID}_interrupt.no`, 'only on a Mac\n'); assert.deepEqual(await stop('running'), { ok: false, say: 'OpenCode can only be stopped from here on a Mac. Stop it in its own window.' });
});

test('what was called off goes no further, and a session that was made for it goes again', { skip }, async (ctx) => {
  const h = await home(ctx), work = h.dir('work'), over = { ok: false, say: 'Stopped.' }; h.session(); h.active();
  const after = async (step: string, act: (off: () => string) => Promise<object>) => { rmSync(h.at('calls'), { force: true }); const done = await act(() => (!step || h.calls().some((c) => c.startsWith(step)) ? 'Stopped.' : '')); return [done, h.calls().filter((c) => /^api (?:post|delete)/.test(c)).map((c) => c.split(' ').slice(1, 3).join(' '))]; };
  const say = (off: () => string) => opencodeControl.send!(seen(), 'hello', 'off-1', off), begin = (off: () => string) => opencodeControl.start!(work, 'hello', 'off-2', off);
  // No server is started for it either: that is what the first question would do.
  assert.deepEqual(await after('service get', say), [over, []]); assert.ok(!h.calls().some((c) => c.startsWith('api')));
  h.serve(); assert.deepEqual(await after('api get /api/session/active', say), [over, []]);
  h.answer('post', `/api/session/${ID}/interrupt`, { interrupted: true }); assert.deepEqual(await after('', (off) => opencodeControl.stop!(seen({ status: 'running' }), off)), [over, []]);
  assert.deepEqual(await after('', begin), [over, []]);
  const made = (created: number) => h.answer('post', '/api/session', { data: { id: ID, time: { created } } }); made(Date.now() + 60_000);
  const LEFT = { ok: false, say: 'Stopped. The session that was begun for it is still in OpenCode.' };
  assert.deepEqual(await after('api post /api/session', begin), [LEFT, ['post /api/session', `delete /api/session/${ID}`]]);
  h.put(`delete_api_session_${ID}`, ''); assert.deepEqual(await after('api post /api/session', begin), [over, ['post /api/session', `delete /api/session/${ID}`]]);
  // One that was there before can have the message already: it is not taken away.
  made(Date.now() - 60_000); assert.deepEqual(await after('api post /api/session', begin), [LEFT, ['post /api/session']]);
});

test('a new session begins in the folder it is told, and is named also when the message did not arrive', { skip }, async (ctx) => {
  const h = await home(ctx), work = h.dir('work'); h.serve(); h.session(); h.answer('post', '/api/session', { data: { id: ID } });
  assert.deepEqual(await opencodeControl.start!(work, 'hello'), { ok: true, id: ID, say: 'OpenCode began a new session.' });
  assert.deepEqual(h.posts(), [`api post /api/session -d ${JSON.stringify({ location: { directory: work } })}`, `api post /api/session/${ID}/prompt -d {"text":"hello"}`]);
  for (const [dir, text] of [[join(work, 'none'), 'x'], ['work', 'x'], [work, ' ']]) assert.equal((await opencodeControl.start!(dir, text)).ok, false);
  assert.equal(h.posts().length, 2);
  rmSync(h.at('answers', `post_api_session_${ID}_prompt`)); const half = await opencodeControl.start!(work, 'hello'); assert.deepEqual([half.ok, half.id], [false, ID]);
  rmSync(h.at('answers', 'post_api_session')); assert.deepEqual(await opencodeControl.start!(work, 'hello'), { ok: false, say: 'OpenCode did not begin a session.' });
});

test('the same request has the same ids, so OpenCode does it once, and no answer is not a no', { skip }, async (ctx) => {
  const h = await home(ctx), work = h.dir('work'); h.serve(); h.session(); h.active(); h.answer('post', '/api/session', { data: { id: ID } });
  const { send, start } = opencodeControl as { send(s: SeenSession, text: string, once?: string): Promise<{ ok: boolean; unsure?: true }>; start(dir: string, text: string, once?: string): Promise<{ ok: boolean }> };
  const idsOf = () => h.posts().splice(0).map((post) => JSON.parse(post.slice(post.indexOf(' -d ') + 4)).id as string);
  for (const once of ['req-1', 'req-1', 'req-2']) assert.equal((await send(seen(), 'hello', once)).ok, true);
  const [one, again, other] = idsOf(); assert.match(one, /^msg_\w{32}$/); assert.equal(again, one); assert.notEqual(other, one);
  for (let i = 0; i < 2; i++) assert.equal((await start(work, 'hello', 'new-1')).ok, true);
  const [session, message, ...second] = idsOf().slice(3); assert.match(session, /^ses_\w{32}$/); assert.match(message, /^msg_/); assert.deepEqual(second, [session, message]);
  rmSync(h.at('answers', `post_api_session_${ID}_prompt`)); h.put(`post_api_session_${ID}_prompt.no`, ''); assert.equal((await send(seen(), 'hello')).unsure, true);
  h.put(`post_api_session_${ID}_prompt.no`, 'HTTP 409 Conflict\n'); assert.equal((await send(seen(), 'hello')).unsure, undefined);
});
