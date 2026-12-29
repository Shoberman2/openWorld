// Antigravity, by what its documentation gives: the file with the last conversation of each folder, the list its command
// prints, and what it hands to a hook (antigravity.google/docs: cli/conversations, cli/commands/resume, hooks). The `agy`
// here is a stand-in that prints the documented list and writes down what it was asked. The hook script is the real one.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';

const id = (n: number) => `ec33ebf9-0cba-4100-8142-c61503f6c5${String(n).padStart(2, '0')}`;
const HOOK = fileURLToPath(new URL('../bin/report-session.mjs', import.meta.url));
const skip = process.platform === 'win32' ? 'the stand-in app is a shell script' : false;
const pad = (n: number) => String(n).padStart(2, '0');
const clock = (minutes: number) => { const d = new Date(Date.now() - minutes * 60_000); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };

/** OPENWORLD_HOME is read once, when the server starts, so all of these share one home. */
const root = realpathSync(mkdtempSync(join(tmpdir(), 'openworld-agy-'))), at = (...p: string[]) => join(root, ...p), dir = (...p: string[]) => (mkdirSync(at(...p), { recursive: true }), at(...p));
const before = { ...process.env }, sessions = at('ow', 'sessions');
Object.assign(process.env, { HOME: root, USERPROFILE: root, OPENWORLD_HOME: dir('ow'), OPENWORLD_TERMINALS: '0', CLAUDE_CONFIG_DIR: dir('claude'), CODEX_HOME: dir('codex'), GROK_HOME: dir('grok'), PATH: [dir('bin'), '/usr/bin', '/bin'].join(delimiter) });
for (const key of ['OPENWORLD_LOCAL_SESSIONS', 'OPENWORLD_LOCALIDE_DB', 'OPENWORLD_T3CODE_DB', 'T3CODE_HOME']) delete process.env[key];
test.after(() => { process.env = before; rmSync(root, { recursive: true, force: true }); });
const script = (name: string, body: string) => { writeFileSync(at('bin', name), `#!/bin/sh\n${body}\n`); chmodSync(at('bin', name), 0o755); };
script('claude', 'echo []');
const calls = () => (existsSync(at('calls')) ? readFileSync(at('calls'), 'utf8').trim().split('\n') : []);
const agy = (version: string, out: string) => { writeFileSync(at('out'), out); script('agy', `echo "$*" >> '${at('calls')}'\n[ "$1" = --version ] && echo ${version} && exit\ncat '${at('out')}'`); rmSync(at('calls'), { force: true }); };
const lastOnes = (of: object) => writeFileSync(join(dir('.gemini', 'antigravity-cli', 'cache'), 'last_conversations.json'), JSON.stringify(of));
const list = (...rows: [string, number, string, string?][]) => `Saved conversations: ${rows.length} (total 117.1 MB)\n\nID                                    SIZE     MODIFIED          STATUS  TITLE\n${rows.map(([c, minutes, state, title = 'The password is hunter2']) => `${c}  81.3 MB  ${clock(minutes)}  ${state.padEnd(6)}  ${title}`).join('\n')}\n`;
const clear = () => { for (const f of ['.gemini', 'ow/sessions', 'calls', 'bin/agy']) rmSync(at(f), { recursive: true, force: true }); };
async function feed() {
  const { activityFeed } = await import('./activity-feed.ts'), { sourceOf, STANDING, standing } = await import('../shared/work.ts');
  const { activity, unsure } = await activityFeed(() => true, true, async () => null), runs = [...activity?.active ?? [], ...activity?.recent ?? []];
  assert.doesNotMatch(JSON.stringify(activity ?? {}), new RegExp(`hunter2|${root}`));
  return { runs, unsure, projects: activity?.projects.map((p) => p.name) ?? [], said: runs.map((r) => `${r.sessionId!.slice(-2)} ${r.provider}: ${STANDING[standing(r)]}`).sort(), where: (n: number) => sourceOf(runs.find((r) => r.sessionId!.endsWith(id(n)))!) };
}
/** What Antigravity hands to a hook, as documented, with what must not get any further. */
const payload = (n: number, event: string, over: object = {}) => ({ invocationNum: 3, initialNumSteps: 10, hookEventName: event, cwd: at('work', 'shop'), conversationId: id(n), rootConversationId: id(n), workspacePaths: [at('work', 'shop')],
  transcriptPath: at('.gemini', 'antigravity-cli', 'brain', id(n), '.system_generated', 'logs', 'transcript.jsonl'), artifactDirectoryPath: '/hunter2', modelName: 'gemini-3.6-flash-medium', lastUserInput: 'hunter2 '.repeat(20_000), ...over });
const hook = (args: string[], input: unknown = '') => { const r = spawnSync(process.execPath, [HOOK, ...args], { input: typeof input === 'string' ? input : JSON.stringify(input), encoding: 'utf8', env: process.env }); assert.equal(r.status, 0); return r; };
const reports = () => (existsSync(sessions) ? readdirSync(sessions).sort() : []);
dir('work', 'shop', '.git'); dir('work', 'cafe', '.git');

test('the last conversation of each folder is found, and never said to be at work', { skip }, async (ctx: TestContext) => {
  ctx.after(clear);
  // Nobody uses it here: it is not even asked.
  agy('1.5.28', list([id(1), 5, 'active'])); assert.deepEqual([(await feed()).runs.length, calls()], [0, []]);
  lastOnes({ [at('work', 'shop')]: id(1), [at('work', 'cafe')]: id(2), [at('work', 'old')]: id(3), relative: id(5), [at('x')]: 'not an id', [at('y')]: 7 });
  agy('1.5.28', list([id(3), 3000, 'idle'], [id(4), 9, 'active', '(untitled)'], [id(2), 8, 'idle'], [id(1), 5, 'active'], ['not-an-id-not-an-id-not-an-id-not-an', 5, 'active']));
  const { runs, said, unsure, projects, where } = await feed();
  // (4 is in no folder that is known: a helper, say. 3 is not of today.)
  assert.deepEqual([said, unsure, projects.sort()], [['01 Antigravity CLI: Finished', '02 Antigravity CLI: Finished'], [], ['cafe', 'shop']]);
  assert.ok(Math.abs(Date.parse(runs.find((r) => r.sessionId!.endsWith(id(1)))!.finishedAt!) - Date.now() + 300_000) < 61_000);
  assert.deepEqual([where(1).id, where(1).open], [id(1), undefined]); assert.match(where(1).where, /^Go back to the window it runs in/);
  assert.deepEqual(calls(), ['--version', 'conversations list --sort age --limit 0']);
});

test('an agy that has no such list is not asked for it', { skip }, async (ctx) => {
  ctx.after(clear);
  const { hasList, listedIn } = await import('./local-sessions-antigravity.ts');
  assert.deepEqual(['1.5.19', '1.5.28', '1.6.0', '2.0.0', '1.5.18', '1.4.99', '0.9.30', 'soon', ''].map(hasList), [true, true, true, true, false, false, false, false, false]);
  lastOnes({ [at('work', 'shop')]: id(1) }); agy('1.5.18', list([id(1), 5, 'active']));
  assert.deepEqual([(await feed()).said, calls()], [[], ['--version']]);
  rmSync(at('bin', 'agy')); const none = await feed(); assert.deepEqual([none.said, none.unsure], [[], []]);
  assert.deepEqual(listedIn('No saved conversations found.\n'), []);
  assert.throws(() => listedIn('hunter2')); assert.throws(() => listedIn(''));
});

test('a list that cannot be had takes nothing away for a minute, and says which sessions it is unsure of', { skip }, async (ctx) => {
  ctx.after(clear);
  lastOnes({ [at('work', 'shop')]: id(1) }); agy('1.5.28', list([id(1), 5, 'active'])); assert.equal((await feed()).said.length, 1);
  hook(['antigravity', 'working'], payload(9, 'PreInvocation', { transcriptPath: at('.gemini', 'antigravity-ide', 'brain', 'x') }));
  agy('1.5.28', 'something else');
  const { said, unsure } = await feed();
  // What the hook of the IDE said is not in doubt.
  assert.deepEqual([said, unsure], [['01 Antigravity CLI: Finished', '09 Antigravity IDE: Working'], [`antigravity:${id(1)}`]]);
  lastOnes({}); assert.deepEqual((await feed()).said, ['09 Antigravity IDE: Working']);
});

test('a hook tells who is at work, and nothing that was said', { skip }, async (ctx) => {
  ctx.after(clear);
  const from = (n: number, where: string, event = 'PreInvocation') => payload(n, event, { transcriptPath: at('.gemini', where, 'brain', id(n), 'x') });
  assert.equal(hook(['antigravity', 'working'], from(1, 'antigravity-cli')).stdout, '{}\n');
  hook(['antigravity', 'working'], from(2, 'antigravity-ide')); hook(['antigravity', 'working'], from(3, 'antigravity')); hook(['antigravity', 'waiting'], { ...from(4, 'antigravity'), transcriptPath: undefined });
  // A helper is not somebody of its own.
  hook(['antigravity', 'working'], payload(5, 'PreInvocation', { rootConversationId: id(1) }));
  const one = await feed();
  assert.deepEqual(one.said, ['01 Antigravity CLI: Working', '02 Antigravity IDE: Working', '03 Antigravity: Working', '04 Antigravity: Needs you']);
  assert.deepEqual([one.projects, one.unsure, one.runs[0].model], [['shop'], [], 'gemini-3.6-flash-medium']);
  assert.match(one.where(1).where, /^Go back to the window it runs in/); assert.match(one.where(2).where, /^Open the Antigravity IDE and choose/); assert.match(one.where(3).where, /^Open Antigravity and choose/);
  // What is on the disk, all of it.
  assert.deepEqual([reports().length, statSync(sessions).mode & 0o777], [4, 0o700]);
  for (const f of reports()) { const text = readFileSync(join(sessions, f), 'utf8'); assert.doesNotMatch(text, /hunter2|transcript|brain/); assert.ok(Object.keys(JSON.parse(text)).every((k) => ['v', 'app', 'id', 'dir', 'state', 'at', 'since', 'model', 'surface'].includes(k))); assert.equal(statSync(join(sessions, f)).mode & 0o777, 0o600); }
  // The turn goes on, ends (that word lets Antigravity stop), and the session is closed.
  const began = one.runs.find((r) => r.sessionId!.endsWith(id(1)))!.startedAt;
  hook(['antigravity', 'working'], from(1, 'antigravity-cli')); assert.equal((await feed()).runs.find((r) => r.sessionId!.endsWith(id(1)))!.startedAt, began);
  assert.equal(JSON.parse(hook(['antigravity', 'idle'], from(1, 'antigravity-cli', 'Stop')).stdout).decision, 'stop');
  hook(['antigravity', 'closed'], from(2, 'antigravity-ide'));
  assert.deepEqual((await feed()).said, ['01 Antigravity CLI: Finished', '03 Antigravity: Working', '04 Antigravity: Needs you']);
});

test('the list and the hook tell of one conversation, and one that was closed is not at work', { skip }, async (ctx) => {
  ctx.after(clear);
  lastOnes({ [at('work', 'shop')]: id(1) }); agy('1.5.28', list([id(1), 0, 'active'])); hook(['antigravity', 'working'], payload(1, 'PreInvocation'));
  assert.deepEqual((await feed()).said, ['01 Antigravity CLI: Working']);
  agy('1.5.28', list([id(1), 0, 'idle'])); assert.deepEqual((await feed()).said, ['01 Antigravity CLI: Finished']);
});

test('a conversation stays what its hook once said it is, when a later word of it does not say', { skip }, async (ctx) => {
  ctx.after(clear);
  const from = (n: number, where: string) => payload(n, 'PreInvocation', { transcriptPath: at('.gemini', where, 'brain', id(n), 'x') }), silent = (n: number, event = 'Stop') => payload(n, event, { transcriptPath: undefined });
  const saved = () => reports().map((f) => JSON.parse(readFileSync(join(sessions, f), 'utf8')));
  // Of the CLI, and then another conversation is the last one of that folder: the list does not say what the first is any more.
  lastOnes({ [at('work', 'shop')]: id(1) }); agy('1.5.28', list([id(1), 1, 'active']));
  hook(['antigravity', 'working'], from(1, 'antigravity-cli')); assert.deepEqual((await feed()).said, ['01 Antigravity CLI: Working']);
  lastOnes({ [at('work', 'shop')]: id(2) }); agy('1.5.28', list([id(1), 1, 'idle'], [id(2), 0, 'active']));
  hook(['antigravity', 'idle'], silent(1));
  const ended = await feed(); assert.deepEqual(ended.said, ['01 Antigravity CLI: Finished', '02 Antigravity CLI: Finished']);
  assert.match(ended.where(1).where, /^Go back to the window it runs in/); assert.equal(ended.where(1).id, id(1));
  // The same for the other two, for as many words as it takes, and through a path that names none of the three.
  hook(['antigravity', 'working'], from(3, 'antigravity-ide')); hook(['antigravity', 'working'], from(4, 'antigravity'));
  for (const n of [3, 4]) { hook(['antigravity', 'working'], silent(n, 'PreInvocation')); hook(['antigravity', 'waiting'], payload(n, 'Notification', { transcriptPath: '/hunter2/elsewhere/x' })); }
  const wait = await feed(); assert.deepEqual(wait.said.slice(2), ['03 Antigravity IDE: Needs you', '04 Antigravity: Needs you']);
  assert.match(wait.where(3).where, /^Open the Antigravity IDE/); assert.deepEqual(saved().map((r) => r.surface).sort(), ['app', 'cli', 'ide']);
  // What it says now counts for more than what it said before.
  hook(['antigravity', 'working'], from(4, 'antigravity-ide')); assert.ok((await feed()).said.includes('04 Antigravity IDE: Working'));
  // Only that one word is kept: no path, and nothing that was said.
  for (const r of saved()) assert.deepEqual([Object.keys(r).filter((k) => !['v', 'app', 'id', 'dir', 'state', 'at', 'since', 'model', 'surface'].includes(k)), /hunter2|transcript|brain/.test(JSON.stringify(r))], [[], false]);
  // One that was closed starts again, with nothing known of it.
  hook(['antigravity', 'closed'], silent(4)); hook(['antigravity', 'working'], silent(4, 'PreInvocation')); assert.ok((await feed()).said.includes('04 Antigravity: Working'));
});

test('a conversation that never said which Antigravity it is of is not given one', { skip }, async (ctx) => {
  ctx.after(clear);
  const { reportFile } = await import('./local-sessions-reported.ts'), silent = (n: number) => payload(n, 'Stop', { transcriptPath: undefined }), now = new Date().toISOString();
  const put = (app: string, of: string, data: unknown) => writeFileSync(join(dir('ow', 'sessions'), reportFile(app, of)), typeof data === 'string' ? data : JSON.stringify(data));
  const kept = (app: string, of: string) => JSON.parse(readFileSync(join(sessions, reportFile(app, of)), 'utf8'));
  const old = (app: string, of: string, more = {}) => put(app, of, { v: 1, app, id: of, dir: at('work', 'shop'), state: 'working', at: now, since: now, ...more });
  hook(['antigravity', 'working'], silent(1)); hook(['antigravity', 'idle'], silent(1));
  // A file of an earlier version, half a file, a word that is none of the three, and the file of another conversation.
  old('antigravity', id(2)); put('antigravity', id(3), '{"v":1,'); old('antigravity', id(4), { surface: 'hunter2' }); put('antigravity', id(5), 'null'); old('antigravity', id(6), { id: id(7), surface: 'cli' });
  for (const n of [2, 3, 4, 5, 6]) hook(['antigravity', 'idle'], silent(n));
  const { said, where } = await feed();
  assert.deepEqual(said, [1, 2, 3, 4, 5, 6].map((n) => `0${n} Antigravity: Finished`)); assert.match(where(1).where, /^Open Antigravity and choose/);
  for (const n of [1, 2, 3, 4, 5, 6]) assert.equal('surface' in kept('antigravity', id(n)), false, String(n));
  // No other app has them.
  old('gemini', 'gemini-session-1', { surface: 'cli' }); hook(['gemini', 'idle'], { session_id: 'gemini-session-1', cwd: at('work', 'shop') });
  assert.equal('surface' in kept('gemini', 'gemini-session-1'), false);
});

test('what a hook says of its conversation counts for more than the list of the CLI, which is used when it does not say', { skip }, async (ctx) => {
  ctx.after(clear);
  lastOnes(Object.fromEntries([1, 2, 3, 4].map((n) => [at('work', `folder-${n}`), id(n)])));
  const tell = (n: number, where?: string) => hook(['antigravity', 'working'], payload(n, 'PreInvocation', { transcriptPath: where && at('.gemini', where, 'brain', id(n), 'x') }));
  tell(1, 'antigravity-ide'); tell(2, 'antigravity'); tell(3, 'antigravity-cli'); tell(4);
  const all = (state: string) => agy('1.5.28', list(...[1, 2, 3, 4].map((n) => [id(n), 0, state] as [string, number, string])));
  all('active'); const open = await feed();
  assert.deepEqual(open.said, ['01 Antigravity IDE: Working', '02 Antigravity: Working', '03 Antigravity CLI: Working', '04 Antigravity CLI: Working']);
  assert.match(open.where(1).where, /^Open the Antigravity IDE/); assert.match(open.where(2).where, /^Open Antigravity and/); assert.match(open.where(4).where, /^Go back to the window it runs in/);
  // Not open in the CLI: that ends what is of the CLI, and says nothing of what is at work in the IDE or the app.
  all('idle'); assert.deepEqual((await feed()).said, ['01 Antigravity IDE: Working', '02 Antigravity: Working', '03 Antigravity CLI: Finished', '04 Antigravity CLI: Finished']);
});

test('any other app can be told of by hand, by its known names only', { skip }, async (ctx) => {
  ctx.after(clear);
  hook(['gemini', 'working'], { session_id: 'gemini-session-1', cwd: at('work', 'cafe'), hook_event_name: 'BeforeAgent', prompt: 'hunter2', transcript_path: '/hunter2' });
  hook(['cursor', 'working'], { conversation_id: 'cursor-session-1', workspace_roots: [at('work', 'cafe')], user_email: 'hunter2@example.com', model: 'x;hunter2' });
  hook(['opencode', 'waiting', '--id', 'ses_opencode1', '--dir', at('work', 'shop')]); hook(['other', 'idle', '--id', 'my-own-tool-1', '--dir', at('work', 'shop'), '--model', 'local/qwen']);
  const { runs, said } = await feed(), { sourceOf } = await import('../shared/work.ts'), where = Object.fromEntries(runs.map((r) => [r.sessionId!.split(':')[0], sourceOf(r)]));
  assert.deepEqual(said, ['-1 Agent: Finished', '-1 Cursor: Working', '-1 Gemini CLI: Working', 'e1 OpenCode: Needs you']);
  assert.deepEqual([where.gemini.id, where.opencode.id, where.cursor.id], ['gemini-session-1', 'ses_opencode1', 'cursor-session-1']);
  assert.deepEqual(where.other, { where: 'Go back to the app it was started in to continue.' });
  // Wrong words, no id, half a payload: nothing is written, and the app that called goes on.
  const kept = reports();
  for (const [args, input] of [[[]], [['hunter2', 'working', '--id', 'some-session']], [['gemini', 'hunter2', '--id', 'some-session']], [['gemini', 'working']], [['gemini', 'working'], '{"session_id":'], [['gemini', 'working'], 'null'], [['gemini', 'working'], { session_id: '../../hunter2' }], [['gemini', 'working', '--id', '--dir', '/x']]] as [string[], unknown?][]) assert.equal(hook(args, input).stdout, '{}\n', JSON.stringify([args, input]));
  assert.deepEqual(reports(), kept);
});

test('a report with anything more in it is not used, nor one that is old, a link or not where it belongs', { skip }, async (ctx) => {
  ctx.after(clear);
  const { reportOf, reportFile } = await import('./local-sessions-reported.ts'), now = Date.now(), iso = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
  const good = { v: 1, app: 'gemini', id: 'gemini-session-1', dir: at('work', 'shop'), state: 'working', at: iso(1), since: iso(2) };
  assert.equal(reportOf(good, now)?.state, 'working');
  for (const bad of [{ title: 'x' }, { prompt: 'x' }, { v: 2 }, { app: 'claude' }, { app: 'toString' }, { state: 'running' }, { id: 'a b' }, { id: '--help-me' }, { id: 5 }, { dir: 'work' }, { dir: '/a\nb' }, { dir: null }, { at: iso(1500), since: iso(1500) }, { at: iso(-5) }, { at: 'soon' }, { since: iso(0) }]) assert.equal(reportOf({ ...good, ...bad }, now), null, JSON.stringify(bad));
  for (const bad of [null, [], 'x', 3]) assert.equal(reportOf(bad, now), null);
  assert.equal(reportOf({ ...good, model: 'a;b' }, now)!.model, null);
  dir('ow', 'sessions');
  const put = (name: string, data: unknown) => writeFileSync(join(sessions, name), typeof data === 'string' ? data : JSON.stringify(data)), name = (of: string) => reportFile('gemini', of);
  put(name('gemini-session-1'), good); put(name('gemini-session-2'), good); put(name('gemini-session-3'), '{"v":1,'); put(name('gemini-session-4'), JSON.stringify({ ...good, id: 'gemini-session-4' }) + ' '.repeat(5000)); put('notes.json', good);
  put('elsewhere', { ...good, id: 'gemini-session-5' }); symlinkSync(join(sessions, 'elsewhere'), join(sessions, name('gemini-session-5')));
  // At work half an hour ago, and nothing since.
  put(name('gemini-session-6'), { ...good, id: 'gemini-session-6', at: iso(31), since: iso(40) });
  assert.deepEqual((await feed()).said, ['-1 Gemini CLI: Working', '-6 Gemini CLI: Finished']);
  // The next report clears away what is days old, and nothing that is not its own.
  for (const f of ['notes.json', name('gemini-session-3')]) utimesSync(join(sessions, f), new Date(0), new Date(0));
  hook(['gemini', 'idle', '--id', 'gemini-session-1', '--dir', at('work', 'shop')]);
  assert.deepEqual([existsSync(join(sessions, 'notes.json')), existsSync(join(sessions, name('gemini-session-3')))], [true, false]);
});

test('a report that cannot be read is what it was, for a minute, and hidden or switched off is off', { skip: skip || (process.getuid?.() === 0 && 'root reads everything') }, async (ctx) => {
  ctx.after(clear);
  const { reportFile } = await import('./local-sessions-reported.ts'), { activityFeed } = await import('./activity-feed.ts');
  for (const n of [1, 2]) hook(['antigravity', 'working'], payload(n, 'PreInvocation'));
  const all = ['01 Antigravity CLI: Working', '02 Antigravity CLI: Working']; assert.deepEqual((await feed()).said, all);
  const file = join(sessions, reportFile('antigravity', id(2)));
  chmodSync(file, 0); let now = await feed(); chmodSync(file, 0o600); assert.deepEqual([now.said, now.unsure], [all, [`antigravity:${id(2)}`]]);
  chmodSync(sessions, 0); now = await feed(); chmodSync(sessions, 0o700); assert.deepEqual([now.said, now.unsure!.sort()], [all, [1, 2].map((n) => `antigravity:${id(n)}`)]);
  assert.deepEqual(await activityFeed(() => false, true, async () => null), { available: false });
  let looks = 0; assert.deepEqual(await activityFeed(() => looks++ < 1, true, async () => null), { available: false });
  process.env.OPENWORLD_LOCAL_SESSIONS = '0'; ctx.after(() => { delete process.env.OPENWORLD_LOCAL_SESSIONS; });
  assert.deepEqual((await feed()).said, []);
});

test('where the app has a store and the CLI has none, what the hook says of one in the list of the CLI counts too', { skip }, async (ctx) => {
  ctx.after(clear);
  const { antigravitySessions, openNow } = await import('./local-sessions-antigravity.ts');
  await store('antigravity', [{ n: 11, minutes: 4 }]); lastOnes({ [at('work', 'shop')]: id(1) });
  agy('1.5.28', list([id(1), 0, 'active'])); assert.equal(await openNow(id(1)), true); hook(['antigravity', 'working'], payload(1, 'PreInvocation'));
  assert.deepEqual((await feed()).said, ['01 Antigravity CLI: Working', '11 Antigravity: Finished']);
  // Closed since then.
  agy('1.5.28', list([id(1), 0, 'idle'])); const asked = Date.now(); assert.equal(await openNow(id(1)), false); assert.deepEqual((await feed()).said, ['01 Antigravity CLI: Finished', '11 Antigravity: Finished']);
  const found = await antigravitySessions(Date.now() - 86_400_000); assert.deepEqual(found.map((s) => [s.id === id(1), (s.listed?.shutAt ?? -1) >= asked]).sort(), [[false, false], [true, true]]);
});

// ---------- its own stores: what the CLI, the app and the IDE write down ----------

/** A number, and a field of a protobuf message, as Antigravity writes them. */
const number = (n: number): number[] => (n < 128 ? [n] : [(n % 128) | 128, ...number(Math.floor(n / 128))]);
const field = (at: number, value: number | number[]) => (typeof value === 'number' ? [...number(at * 8), ...number(value)] : [...number(at * 8 + 2), ...number(value.length), ...value]);
const stamp = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString().replace('T', ' ').replace('Z', '026+00:00');
interface Made { n: number; status?: string; minutes?: number; uris?: string[]; waits?: number; parent?: string; reason?: number; of?: string; source?: number; steps?: [number, number][]; title?: string; headless?: number }
const OLD = 'conversation_id text PRIMARY KEY, title text, preview text, last_modified_time datetime, workspace_uris text, status text, parent_conversation_id text, nesting_depth integer, killed numeric, last_user_input_time datetime, app_data_dir text, raw_summary blob';
/** `later`: with the columns of 1.6. `wal`: as it is while Antigravity is open. Gives back what closes it. */
async function store(of: string, made: Made[], { later = true, wal = false, columns = '' }: { later?: boolean; wal?: boolean; columns?: string } = {}) {
  columns ||= later ? `${OLD}, has_waiting_steps NUMERIC, non_top_level NUMERIC` : OLD;
  const { DatabaseSync } = await import('node:sqlite'), db = new DatabaseSync(join(dir('.gemini', of), 'conversation_summaries.db'));
  if (wal) db.exec('PRAGMA journal_mode = WAL; PRAGMA wal_autocheckpoint = 0;');
  db.exec(`CREATE TABLE conversation_summaries (${columns})`);
  for (const m of made) {
    const row: Record<string, unknown> = { conversation_id: id(m.n), title: m.title ?? 'The password is hunter2', preview: '', last_modified_time: m.minutes === undefined ? '0001-01-01 00:00:00+00:00' : stamp(m.minutes), workspace_uris: JSON.stringify(m.uris ?? [`file://${at('work', 'shop')}`]),
      status: `CASCADE_RUN_STATUS_${m.status ?? 'IDLE'}`, parent_conversation_id: m.parent ?? '', nesting_depth: m.parent ? 1 : 0, killed: 0, last_user_input_time: stamp(m.minutes ?? 0), app_data_dir: m.of ?? of, raw_summary: Uint8Array.from([...field(1, [104, 105]), ...field(7, field(1, 1_798_000_000)), ...(m.reason ? field(28, m.reason) : [])]), has_waiting_steps: m.waits ?? 0, non_top_level: m.headless ?? 0 };
    const names = Object.keys(row).filter((k) => new RegExp(`\\b${k} `).test(columns));
    db.prepare(`INSERT INTO conversation_summaries (${names}) VALUES (${names.map(() => '?')})`).run(...names.map((k) => row[k]) as string[]);
    const one = new DatabaseSync(join(dir('.gemini', of, 'conversations'), `${id(m.n)}.db`));
    one.exec('CREATE TABLE trajectory_meta (trajectory_id text, cascade_id text, trajectory_type integer, source integer); CREATE TABLE steps (idx integer PRIMARY KEY, step_type integer, status integer)');
    one.prepare('INSERT INTO trajectory_meta VALUES (?, ?, 4, ?)').run(id(m.n), id(m.n), m.source ?? 17);
    (m.steps ?? [[14, 3]]).forEach(([type, status], i) => one.prepare('INSERT INTO steps VALUES (?, ?, ?)').run(i, type, status)); one.close();
    const file = at('.gemini', of, 'conversations', `${id(m.n)}.db`), then = new Date(Date.now() - (m.minutes ?? 0) * 60_000); utimesSync(file, then, then);
  }
  if (!wal) db.close();
  return db;
}
const step = (type: string, more: object = {}) => JSON.stringify({ step_index: 0, source: type === 'USER_INPUT' ? 'USER_EXPLICIT' : 'MODEL', type, status: 'DONE', created_at: '2026-12-24T05:38:13Z', ...more });
const asked = (text: string) => step('USER_INPUT', { content: `<USER_REQUEST>\n${text}\n</USER_REQUEST>\n<ADDITIONAL_METADATA>\nThe current local time is: hunter2.\n</ADDITIONAL_METADATA>` });
const uses = (name: string, args: object) => step('PLANNER_RESPONSE', { model: 'gemini-4-neon-high', tool_calls: [{ name, args }] });
const log = (of: string, n: number, minutes: number, text: string, whole = '') => { const file = join(dir('.gemini', of, 'brain', id(n), '.system_generated', 'logs'), `transcript${whole}.jsonl`), then = new Date(Date.now() - minutes * 60_000); writeFileSync(file, text); utimesSync(file, then, then); };
async function seen(hours = 24) {
  const { antigravitySessions } = await import('./local-sessions-antigravity.ts'), found = await antigravitySessions(Date.now() - hours * 3_600_000);
  return { found, of: (n: number) => found.find((s) => s.id === id(n)), said: found.map((s) => `${s.id.slice(-2)} ${s.label}: ${s.status}${s.doing ? `, ${s.doing}` : ''}`).sort() };
}
const files = (of: string) => (readdirSync(at('.gemini', of), { recursive: true }) as string[]).sort().filter((f) => statSync(at('.gemini', of, f)).isFile()).map((f) => [f, /-shm$/.test(f) ? '' : readFileSync(at('.gemini', of, f)).toString('base64')]);

test('nothing of Antigravity here: there are none, and nobody is asked', { skip }, async (ctx) => {
  ctx.after(clear); agy('1.6.4', list());
  assert.deepEqual([(await seen()).found, calls()], [[], []]);
  // The app was here once and left an empty folder.
  dir('.gemini', 'antigravity', 'conversations'); assert.deepEqual((await seen()).found, []);
});

test('each of the three is told by its name, with how every conversation stands, and without a hook', { skip }, async (ctx) => {
  ctx.after(clear);
  await store('antigravity-cli', [{ n: 1, status: 'RUNNING' }, { n: 2, status: 'RUNNING', minutes: 1, waits: 1 }, { n: 3, minutes: 9 }, { n: 4, minutes: 8, reason: 1 }, { n: 5, minutes: 7, reason: 2 }, { n: 6, minutes: 6, headless: 1 }, { n: 7, minutes: 3000 }]);
  await store('antigravity', [{ n: 11, status: 'BUSY', minutes: 3, source: 18 }, { n: 12, minutes: 4, source: 22 }]);
  await store('antigravity-ide', [{ n: 21, status: 'CANCELING', minutes: 1 }]);
  log('antigravity-cli', 1, 0, [asked('hunter2'), uses('run_command', { CommandLine: '"npm test"' })].join('\n') + '\n');
  log('antigravity', 11, 3, [asked('hunter2'), uses('view_file', { AbsolutePath: `"${at('work', 'shop', 'cart.ts')}"` })].join('\n') + '\n');
  const { said, of } = await seen();
  assert.deepEqual(said, ['01 Antigravity CLI: running, Running the tests', '02 Antigravity CLI: waiting', '03 Antigravity CLI: idle', '04 Antigravity CLI: failed', '05 Antigravity CLI: idle', '06 Antigravity CLI: idle',
    '11 Antigravity: running, Reading cart.ts', '12 Antigravity IDE: idle', '21 Antigravity IDE: running']);
  // Its last turn ended because you stopped it, and no other one did.
  assert.deepEqual([3, 4, 5, 6].map((n) => [of(n)!.unended, of(n)!.cut]), [[undefined, undefined], [undefined, undefined], [undefined, true], [undefined, undefined]]);
  assert.deepEqual([of(1)!.dir, of(1)!.model, of(1)!.startedAt, of(1)!.title], [at('work', 'shop'), 'gemini-4-neon-high', new Date(1_798_000_000_000).toISOString(), 'The password is hunter2']);
  // Only the editor's extension has a link to one conversation, and only for the folder it keeps them in now.
  assert.deepEqual([1, 11, 12, 21].map((n) => of(n)!.href), [null, null, `antigravity-ide://google.google-antigravity/open-conversation?cascadeId=${id(12)}`, null]);
});

test('a store of 1.5 says in its steps that it waits, and an answer ends that', { skip }, async (ctx) => {
  ctx.after(clear);
  await store('antigravity-cli', [{ n: 1, status: 'RUNNING', steps: [[14, 3], [15, 3], [132, 9]] }, { n: 2, status: 'RUNNING', steps: [[14, 3], [132, 2]] }, { n: 3, minutes: 5, steps: [[132, 9]] }], { later: false });
  assert.deepEqual((await seen()).said, ['01 Antigravity CLI: waiting', '02 Antigravity CLI: running', '03 Antigravity CLI: waiting']);
});

test('of a store of 1.5 only the latest ones are looked into, and of the others it is not known whether they wait', { skip }, async (ctx) => {
  ctx.after(clear); await store('antigravity-cli', [1, 2, 3, 4, 5, 6, 7].map((n) => ({ n, minutes: n, reason: n === 5 || n === 7 ? 2 : 4 })), { later: false });
  const unended = async () => { const { of } = await seen(); return [1, 2, 3, 4, 5, 6, 7].map((n) => of(n)!.unended); };
  assert.deepEqual(await unended(), [undefined, undefined, undefined, undefined, undefined, true, true]);
  // One that cannot be looked into.
  rmSync(at('.gemini', 'antigravity-cli', 'conversations', `${id(2)}.db`)); assert.deepEqual(await unended(), [undefined, true, undefined, undefined, undefined, true, true]);
});

test('a turn that was cut off is not at work, and one that is open and quiet is', { skip }, async (ctx) => {
  ctx.after(clear);
  const { openNow } = await import('./local-sessions-antigravity.ts'), quiet = (n: number, minutes: number) => ({ n, status: 'RUNNING', minutes });
  await store('antigravity-cli', [quiet(1, 5), quiet(2, 50), { ...quiet(3, 5), waits: 1 }, { ...quiet(4, 90), waits: 1 }, quiet(5, 5), quiet(6, 50)]); await store('antigravity', [quiet(11, 5), quiet(13, 50)]);
  agy('1.6.4', list([id(1), 5, 'idle'], [id(2), 50, 'active'], [id(3), 5, 'idle'], [id(4), 90, 'active'])); assert.equal(await openNow(id(2)), true);
  for (let i = 0; i < 200 && (await seen()).said[0] !== '01 Antigravity CLI: idle'; i++) await new Promise((done) => setTimeout(done, 50));
  // 5 and 6 are not in the list, and the app has none: half an hour of silence is the end there.
  assert.deepEqual((await seen()).said, ['01 Antigravity CLI: idle', '02 Antigravity CLI: running', '03 Antigravity CLI: idle', '04 Antigravity CLI: waiting', '05 Antigravity CLI: running', '06 Antigravity CLI: idle', '11 Antigravity: running', '13 Antigravity: idle']);
});

test('a transcript that was replaced is read anew, also by one that is as old', { skip }, async (ctx) => {
  ctx.after(clear);
  await store('antigravity-cli', [{ n: 1, status: 'RUNNING' }]); const then = new Date(Date.now() - 5000), file = at('.gemini', 'antigravity-cli', 'brain', id(1), '.system_generated', 'logs', 'transcript.jsonl');
  for (const [command, doing] of [['npm test', 'Running the tests'], ['git push', 'Pushing the changes']]) {
    rmSync(file, { force: true }); log('antigravity-cli', 1, 0, uses('run_command', { CommandLine: `"${command}"` })); utimesSync(file, then, then);
    assert.deepEqual((await seen()).said, [`01 Antigravity CLI: running, ${doing}`]);
  }
});

test('two in one folder are two, a helper is nobody, and one that works on another computer is not here', { skip }, async (ctx) => {
  ctx.after(clear);
  await store('antigravity-cli', [{ n: 1, minutes: 1 }, { n: 2, minutes: 2 }, { n: 3, minutes: 1, parent: id(1) }, { n: 4, minutes: 1, uris: ['vscode-remote://ssh/hunter2'] }, { n: 5, minutes: 1, uris: [] }, { n: 6, minutes: 1, of: 'antigravity' }, { n: 7, minutes: 1, uris: [`file://${at('work')}/a%20b`, `file://${at('work', 'cafe')}`] }]);
  await store('antigravity', [{ n: 6, minutes: 1 }]);
  const { said, of } = await seen();
  assert.deepEqual(said, ['01 Antigravity CLI: idle', '02 Antigravity CLI: idle', '05 Antigravity CLI: idle', '06 Antigravity: idle', '07 Antigravity CLI: idle']);
  assert.deepEqual([of(1)!.dir === of(2)!.dir, of(5)!.dir, of(7)!.dir], [true, root, at('work', 'a b')]);
});

test('half a line, a tool nobody knows and a new state are taken for no more than they say', { skip }, async (ctx) => {
  ctx.after(clear);
  const { antigravityStep } = await import('./local-sessions-antigravity.ts');
  await store('antigravity-cli', [{ n: 1, status: 'RUNNING' }, { n: 2, status: 'RUNNING' }, { n: 3, status: 'DREAMING', minutes: 1 }, { n: 4, status: 'RUNNING' }]);
  log('antigravity-cli', 1, 0, `${asked('x')}\n${uses('run_command', { CommandLine: '"git push hunter2"' })}\n{"step_index":3,"type":"PLANNER_RESP`);
  log('antigravity-cli', 2, 0, `${uses('run_command', { CommandLine: '"npm test"' })}\n${asked('something new')}\n`); log('antigravity-cli', 4, 0, `${asked('x')}\n${step('PLANNER_RESPONSE', { content: 'hunter2' })}\n`);
  assert.deepEqual((await seen()).said, ['01 Antigravity CLI: running, Pushing the changes', '02 Antigravity CLI: running', '03 Antigravity CLI: idle', '04 Antigravity CLI: running, Writing an answer']);
  assert.deepEqual([['hunter2_tool', {}], ['search_web', { query: '"hunter2"' }], ['edit_file', { Path: '"/a/hunter.ts"' }], ['run_command', {}], ['run_command', { CommandLine: 'npm test' }]].map(([name, args]) => antigravityStep(name as string, args as Record<string, unknown>)),
    ['Using a tool', 'Searching the web', 'Editing hunter.ts', 'Running a command', 'Running the tests']);
});

test('a store that is kept another way, is broken or is being written was not read, and says so', { skip }, async (ctx) => {
  ctx.after(clear);
  await store('antigravity-cli', [{ n: 1, minutes: 1 }], { columns: OLD.replace('status text, ', '') }); await assert.rejects(seen, /not known here/);
  clear(); writeFileSync(join(dir('.gemini', 'antigravity'), 'conversation_summaries.db'), 'hunter2 '.repeat(999)); await assert.rejects(seen);
  clear(); await store('antigravity-cli', [{ n: 1, minutes: 1 }]);
  const journal = at('.gemini', 'antigravity-cli', 'conversation_summaries.db-journal'); writeFileSync(journal, 'half');
  await assert.rejects(seen, /being written/); rmSync(journal);
  assert.deepEqual((await seen()).said, ['01 Antigravity CLI: idle']);
});

test('reading leaves everything as it was, also while Antigravity has it open', { skip }, async (ctx) => {
  ctx.after(clear);
  const { antigravityWords } = await import('./local-sessions-antigravity.ts');
  for (const wal of [false, true]) {
    const db = await store('antigravity-cli', [{ n: 1, status: 'RUNNING', minutes: 1 }, { n: 2, minutes: 5 }], { wal }); log('antigravity-cli', 1, 0, asked('x'));
    const was = files('antigravity-cli'); assert.equal(was.some(([f]) => /summaries\.db-wal$/.test(f)), wal);
    assert.equal((await seen()).found.length, 2); await antigravityWords(id(1), 5);
    assert.deepEqual(files('antigravity-cli'), was);
    if (wal) { db.exec("UPDATE conversation_summaries SET status = 'CASCADE_RUN_STATUS_IDLE'"); assert.deepEqual((await seen()).said.map((s) => s.slice(-4)), ['idle', 'idle']); db.close(); }
    clear();
  }
});

test('what was said in one is read without what Antigravity adds to it', { skip }, async (ctx) => {
  ctx.after(clear);
  const { antigravityWords } = await import('./local-sessions-antigravity.ts');
  const lines = [asked('Fix the till'), uses('run_command', { CommandLine: '"ls"' }), step('GENERIC', { content: 'a tool said this' }), step('PLANNER_RESPONSE', { content: ' It is fixed. ' }), step('SYSTEM_MESSAGE', { source: 'SYSTEM', content: 'x' }), step('USER_INPUT', { content: '<USER_REQUEST>\nAnd the door' })];
  log('antigravity', 1, 0, `${lines.join('\n')}\n{"half`); const said = await antigravityWords(id(1), 10);
  assert.deepEqual(said.map((s) => [s.from, s.text]), [['you', 'Fix the till'], ['agent', 'It is fixed.'], ['you', 'And the door']]); assert.equal(said[0].at, '2026-12-24T05:38:13Z');
  assert.deepEqual((await antigravityWords(id(1), 1)).map((s) => s.text), ['And the door']);
  // The file that has all of it comes first.
  log('antigravity', 1, 0, asked('All of it'), '_full'); assert.deepEqual((await antigravityWords(id(1), 9)).map((s) => s.text), ['All of it']);
  assert.deepEqual([await antigravityWords(id(2), 9), await antigravityWords('../../hunter2', 9)], [[], []]);
});

test('one that counts as over without the word for it says so, and a time that is none costs nobody anything', { skip }, async (ctx) => {
  ctx.after(clear);
  const { openNow } = await import('./local-sessions-antigravity.ts');
  const db = await store('antigravity-cli', [{ n: 1, minutes: 5 }, { n: 2, status: 'RUNNING', minutes: 50 }, { n: 3, status: 'RUNNING', minutes: 5 }, { n: 4, status: 'DREAMING', minutes: 5 }, { n: 5, minutes: 5, waits: 1 }, { n: 6, minutes: 5, reason: 1 }, { n: 7, minutes: 5, waits: 1 }], { wal: true }); ctx.after(() => db.close());
  // (When it was made, in seconds: more of them than there are in any calendar.)
  db.prepare('UPDATE conversation_summaries SET raw_summary = ? WHERE conversation_id = ?').run(Uint8Array.from(field(7, field(1, 9_000_000_000_000_000))), id(1));
  agy('1.6.4', list([id(3), 5, 'idle'], [id(7), 5, 'idle'])); assert.equal(await openNow(id(3)), false); await seen(); await new Promise((done) => setTimeout(done, 50));
  // A step that waits is one that waits for you, also when the row says that it is idle (5), as long as somebody has it open (7).
  assert.deepEqual((await seen()).found.map((s) => [Number(s.id.slice(-2)), s.status, s.unended, s.cut, s.shut]).sort(), [[1, 'idle', undefined, undefined, undefined], [2, 'idle', true, true, undefined], [3, 'idle', true, true, true], [4, 'idle', true, undefined, undefined],
    [5, 'waiting', undefined, undefined, undefined], [6, 'failed', undefined, undefined, undefined], [7, 'idle', true, true, true]]);
  // Something of it still goes on beside it, as it says itself.
  db.exec(`ALTER TABLE conversation_summaries ADD COLUMN not_fully_idle NUMERIC DEFAULT 0; UPDATE conversation_summaries SET not_fully_idle = 1 WHERE conversation_id = '${id(1)}'`); assert.equal((await seen()).found.find((s) => s.id === id(1))!.unended, true);
  // A version that only lists them says nothing of how they stand.
  clear(); lastOnes({ [at('work', 'shop')]: id(1) }); agy('1.5.28', list([id(1), 5, 'active']));
  const { SESSION_APPS } = await import('./session-apps.ts'), found = await SESSION_APPS.antigravity.read(Date.now() - 86_400_000, true); assert.deepEqual((found as { status: string; unended?: true }[]).map((s) => [s.status, s.unended]), [['idle', true]]);
  await store('antigravity', []); assert.deepEqual((await seen()).found.map((s) => [s.status, s.unended]), [['idle', true]]);
});
