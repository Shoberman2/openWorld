// Cursor's agents, read from stores made like those of the app (3.29.9, and the two layouts before it) and like the chats of
// its command (2026.12.23). Everything in them is made up. What somebody could have written has "hunter2" in it.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, chmodSync, closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { pathToFileURL } from 'node:url';
import { cursorData, cursorSessions, cursorWords } from './local-sessions-cursor.ts';

const { DatabaseSync: Sqlite } = await import('node:sqlite');
const id = (n: number) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
const ago = (seconds: number) => Date.now() - seconds * 1000, day = () => ago(86_400);
const put = (file: string, text: string, seconds?: number) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); if (seconds != null) utimesSync(file, ago(seconds) / 1000, ago(seconds) / 1000); return file; };
const slug = (dir: string) => dir.replace(/[^a-zA-Z0-9]/g, '-').replace(/-+/g, '-').replace(/^-+|-+$/g, '');
const uri = (dir: string) => ({ $mid: 1, fsPath: dir, external: String(pathToFileURL(dir)), path: pathToFileURL(dir).pathname, scheme: 'file' });

function home(ctx: TestContext) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'openworld-cursor-'))), before = { ...process.env }, open: DatabaseSync[] = [];
  ctx.after(() => { for (const db of open) try { db.close(); } catch { /* The test closed it. */ } for (const key of Object.keys(process.env)) if (!(key in before)) delete process.env[key]; Object.assign(process.env, before); rmSync(root, { recursive: true, force: true }); });
  Object.assign(process.env, { HOME: root, USERPROFILE: root, APPDATA: join(root, 'AppData', 'Roaming'), PATH: `${join(root, 'bin')}${delimiter}${before.PATH}` });
  // A stand-in for ps: this process, which stands in for Cursor, began long ago.
  chmodSync(put(join(root, 'bin', 'ps'), `#!/bin/sh\necho "${process.pid} Thu Jan  1 00:00:00 2026"\n`), 0o755);
  for (const key of ['XDG_CONFIG_HOME', 'VSCODE_PORTABLE', 'VSCODE_APPDATA', 'CURSOR_CONFIG_DIR', 'CURSOR_DATA_DIR']) delete process.env[key];
  const work = (name: string) => { const dir = join(root, 'work', name); mkdirSync(dir, { recursive: true }); return dir; };
  const db = (file: string, sql: string) => { mkdirSync(dirname(file), { recursive: true }); const made = new Sqlite(file); made.exec(sql); open.push(made); return made; };
  const user = join(cursorData(), 'User');
  return { root, work, user, store: join(user, 'globalStorage', 'state.vscdb'), db,
    /** Cursor is open, since then, with this process id. */
    lock: (seconds = 100, pid: number | string = process.pid) => put(join(cursorData(), 'code.lock'), String(pid), seconds),
    window: (name: string, dir: string) => put(join(user, 'workspaceStorage', name, 'workspace.json'), JSON.stringify({ folder: String(pathToFileURL(dir)) })),
    transcript: (dir: string, of: string, lines: (object | string)[], seconds: number) => put(join(root, '.cursor', 'projects', slug(dir), 'agent-transcripts', of, `${of}.jsonl`), lines.map((l) => (typeof l === 'string' ? l : `${JSON.stringify(l)}\n`)).join(''), seconds) };
}
type Home = ReturnType<typeof home>;
const KV = 'CREATE TABLE ItemTable (key TEXT UNIQUE ON CONFLICT REPLACE, value BLOB); CREATE TABLE cursorDiskKV (key TEXT UNIQUE ON CONFLICT REPLACE, value BLOB);';
const TABLE = `CREATE TABLE composerHeaders (composerId TEXT PRIMARY KEY, workspaceId TEXT, createdAt INTEGER, lastUpdatedAt INTEGER, isArchived INTEGER, isSubagent INTEGER, recency INTEGER, checkpointAt INTEGER, value TEXT);
  INSERT INTO cursorDiskKV VALUES ('composer.composerHeaders.migratedToTable', '1');`;
const latest = (h: Home) => h.db(h.store, `PRAGMA journal_mode = WAL; ${KV} ${TABLE}`);
const keep = (db: DatabaseSync, key: string, value: unknown) => db.prepare('INSERT INTO cursorDiskKV VALUES (?, ?)').run(key, typeof value === 'string' ? value : JSON.stringify(value));
const head = (n: number, dir: string | null, seconds: number, more: object = {}) => ({ type: 'head', composerId: id(n), name: `hunter2 ${n}`, createdAt: ago(seconds + 60), lastUpdatedAt: ago(seconds), unifiedMode: 'agent', forceMode: 'edit', isArchived: false, isDraft: false,
  hasBlockingPendingActions: false, workspaceIdentifier: dir ? { id: 'w', uri: uri(dir) } : { id: 'empty-window' }, ...more });
/** One agent: its row in the table, and what is kept with its messages. */
function agent(db: DatabaseSync, h: ReturnType<typeof head>, data: Record<string, unknown> | null, columns: { archived?: number; helper?: number } = {}) {
  const at = h.lastUpdatedAt ?? null;
  db.prepare('INSERT INTO composerHeaders VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?)').run(h.composerId, 'w', h.createdAt, at, columns.archived ?? 0, columns.helper ?? 0, at ?? h.createdAt, JSON.stringify(h));
  if (data) keep(db, `composerData:${h.composerId}`, { _v: 16, composerId: h.composerId, lastUpdatedAt: at, modelConfig: { modelName: 'default' }, fullConversationHeadersOnly: [], ...data });
}
const bubble = (db: DatabaseSync, n: number, name: string, data: object) => keep(db, `bubbleId:${id(n)}:${name}`, { _v: 3, bubbleId: name, createdAt: new Date(ago(30)).toISOString(), text: '', ...data });
const said = (role: string, ...content: object[]) => ({ role, message: { content } });
const states = async () => Object.fromEntries((await cursorSessions(day())).map((s) => [Number(s.id.slice(-2)), s.status]));

test('no Cursor on this computer: no agents, and no words', async (ctx) => {
  home(ctx);
  assert.deepEqual(await cursorSessions(day()), []);
  assert.deepEqual(await cursorWords(id(1), 5), []);
});

test('every agent of the app is told by its own state, folder and link, and what was said in it is not', async (ctx) => {
  const h = home(ctx), db = latest(h), shop = h.work('shop'), tree = h.work('trees/hunter2');
  h.lock();
  agent(db, head(1, shop, 50, { unfinishedRunAt: ago(50) }), { status: 'generating', modelConfig: { modelName: 'opus' }, fullConversationHeadersOnly: [{ bubbleId: 'a', type: 1 }, { bubbleId: 'b', type: 2 }] });
  bubble(db, 1, 'a', { type: 1, text: 'hunter2' });
  bubble(db, 1, 'b', { type: 2, toolFormerData: { name: 'run_terminal_command_v2', status: 'loading', params: '{"command":"TOKEN=hunter2 npm test"}' } });
  agent(db, head(2, shop, 40, { hasBlockingPendingActions: true, unfinishedRunAt: ago(40) }), { status: 'generating', hasBlockingPendingActions: true });
  agent(db, head(3, shop, 30), { status: 'completed' });
  agent(db, head(4, shop, 20), { status: 'aborted', abortReason: 'error' });
  agent(db, head(5, shop, 20), { status: 'aborted', abortReason: 'user' });
  agent(db, head(6, null, 20), { status: 'completed' });
  agent(db, head(7, shop, 20, { agentLocation: { type: 'worktree', worktreePath: tree, environment: { id: 'w', uri: uri(tree) } } }), { status: 'completed' });
  // The list of agents has a turn that its messages do not say anything of.
  agent(db, head(8, shop, 20, { unfinishedRunAt: ago(20) }), null);
  // Not one of these is in Cursor's own list, or works on this computer.
  agent(db, head(20, shop, 20), { status: 'completed' }, { archived: 1 });
  agent(db, head(21, shop, 20), { status: 'generating' }, { helper: 1 });
  for (const [n, more] of [[22, { isDraft: true }], [23, { isEphemeral: true }], [24, { isBestOfNSubcomposer: true }], [25, { createdFromBackgroundAgent: { bcId: 'bc-1' } }], [26, { lastUpdatedAt: undefined }],
    [27, { workspaceIdentifier: { id: 'r', uri: { scheme: 'vscode-remote', authority: 'ssh-remote+x', path: '/srv' } } }], [28, { lastUpdatedAt: ago(90_000) }]] as [number, object][]) agent(db, { ...head(n, shop, 20), ...more } as ReturnType<typeof head>, null);
  const all = await cursorSessions(day()), one = (n: number) => all.find((s) => s.id === id(n))!;
  assert.deepEqual(Object.fromEntries(all.map((s) => [Number(s.id.slice(-2)), s.status])), { 1: 'running', 2: 'waiting', 3: 'idle', 4: 'failed', 5: 'idle', 6: 'idle', 7: 'idle', 8: 'running' });
  assert.deepEqual([one(1).doing, one(1).model, one(1).dir, one(1).label, one(1).title, one(3).model, one(3).doing], ['Running the tests', 'opus', shop, 'Cursor', 'hunter2 1', null, undefined]);
  assert.deepEqual([one(6).dir, one(7).dir], [homedir(), tree]);
  assert.ok(all.every((s) => s.href === `cursor://anysphere.cursor-deeplink/agent?id=${s.id}`));
  assert.ok(all.every((s) => !JSON.stringify({ ...s, title: '', dir: '' }).includes('hunter2')));
});

test('a turn that was cut off is not at work: Cursor was closed, crashed, was started again, or is silent', async (ctx) => {
  const h = home(ctx), db = latest(h), shop = h.work('shop');
  agent(db, head(1, shop, 50, { unfinishedRunAt: ago(50), hasBlockingPendingActions: true }), { status: 'generating', hasBlockingPendingActions: true });
  agent(db, head(2, shop, 50, { unfinishedRunAt: ago(50) }), { status: 'generating' });
  agent(db, head(3, shop, 45 * 60, { unfinishedRunAt: ago(45 * 60) }), { status: 'generating' });
  const over = { 1: 'idle', 2: 'idle', 3: 'idle' };
  assert.deepEqual(await states(), over);
  h.lock(100, 'hunter2'); assert.deepEqual(await states(), over);
  h.lock(100, 2 ** 30); assert.deepEqual(await states(), over);
  h.lock(5); assert.deepEqual(await states(), over);
  const why = async () => (await cursorSessions(day())).filter((s) => s.status === 'idle').map((s) => [Number(s.id.slice(-2)), s.unended, s.cut]).sort(); assert.deepEqual(await why(), [[1, true, true], [2, true, true], [3, true, true]]);
  h.lock(100); assert.deepEqual(await states(), { 1: 'waiting', 2: 'running', 3: 'idle' }); assert.deepEqual(await why(), [[3, true, true]]);
  // One that Cursor itself says is through with it, or was stopped by you. And a word that is not known.
  agent(db, head(4, shop, 50), { status: 'completed' }); agent(db, head(5, shop, 50), { status: 'aborted', abortReason: 'user' }); agent(db, head(6, shop, 50), { status: 'dreaming' }); assert.deepEqual(await why(), [[3, true, true], [4, undefined, undefined], [5, undefined, true], [6, true, undefined]]);
});

test('the transcript says that a turn began or is over before the store does', async (ctx) => {
  const h = home(ctx), db = latest(h), shop = h.work('shop'), ask = said('user', { type: 'text', text: '<user_query>\nhunter2\n</user_query>' });
  h.lock(); h.window('w', shop);
  for (const n of [1, 2, 3]) agent(db, head(n, shop, 60, { unfinishedRunAt: ago(60) }), { status: 'generating' });
  for (const n of [4, 5, 6]) agent(db, head(n, shop, 60), { status: 'completed' });
  h.transcript(shop, id(1), [ask, { type: 'turn_ended', status: 'success' }], 10);
  h.transcript(shop, id(2), [ask, { type: 'turn_ended', status: 'error', error: 'hunter2' }], 10);
  // This end is of the turn before.
  h.transcript(shop, id(3), [ask, { type: 'turn_ended', status: 'error' }], 80);
  h.transcript(shop, id(4), [ask, { type: 'turn_ended', status: 'success' }, ask, said('assistant', { type: 'text', text: 'hunter2' }, { type: 'tool_use', name: 'Read', input: { path: '/hunter2/map.ts' } })], 10);
  // Half a line: it is being written.
  h.transcript(shop, id(5), [ask, '{"role":"assistant","mess'], 10);
  // The store had the time to say so, and says that it is over.
  h.transcript(shop, id(6), [ask], 95);
  // Begun just now, so in no list yet. The other one is there, as a helper.
  h.transcript(shop, id(7), [ask], 5);
  agent(db, head(8, shop, 20), null, { helper: 1 }); h.transcript(shop, id(8), [ask], 5);
  h.transcript(join(h.root, 'unknown'), id(9), [ask], 5);
  const all = await cursorSessions(day());
  assert.deepEqual(await states(), { 1: 'idle', 2: 'failed', 3: 'running', 4: 'running', 5: 'running', 6: 'idle', 7: 'running' });
  assert.equal(all.find((s) => s.id === id(4))!.doing, 'Reading map.ts');
  assert.deepEqual([all.find((s) => s.id === id(7))!.dir, all.find((s) => s.id === id(7))!.title], [shop, 'Cursor agent']);
  // An end that was written while the rest stayed as it was.
  appendFileSync(join(h.root, '.cursor', 'projects', slug(shop), 'agent-transcripts', id(4), `${id(4)}.jsonl`), '{"type":"turn_ended","status":"success"}\n');
  assert.equal((await states())[4], 'idle');
});

test('the layouts before the table: one list for all windows, and before that one in each window', async (ctx) => {
  const h = home(ctx), shop = h.work('shop'), site = h.work('site'), db = h.db(h.store, KV);
  h.lock(); h.window('aaaa', shop); h.window('bbbb', site);
  const bare = (n: number, seconds: number) => ({ ...head(n, shop, seconds), workspaceIdentifier: undefined });
  const inWindow = (name: string, heads: object[]) => h.db(join(h.user, 'workspaceStorage', name, 'state.vscdb'), KV).prepare('INSERT INTO ItemTable VALUES (?, ?)').run('composer.composerData', JSON.stringify({ allComposers: heads, selectedComposerIds: [] }));
  inWindow('aaaa', [bare(1, 50), bare(2, 40)]); inWindow('bbbb', [bare(3, 30)]);
  keep(db, `composerData:${id(1)}`, { status: 'generating', lastUpdatedAt: ago(50), fullConversationHeadersOnly: [] });
  keep(db, `composerData:${id(3)}`, { status: 'aborted', abortReason: 'error' });
  const all = await cursorSessions(day());
  assert.deepEqual(all.map((s) => [Number(s.id.slice(-2)), s.status, s.dir, s.href]).sort(), [[1, 'running', shop, null], [2, 'idle', shop, null], [3, 'failed', site, null]]);
  db.prepare('INSERT INTO ItemTable VALUES (?, ?)').run('composer.composerHeaders', JSON.stringify({ allComposers: [head(4, site, 20), head(3, site, 10)] }));
  assert.deepEqual(Object.keys(await states()), ['1', '2', '3', '4']);
  // The table is there now, and one window was not opened since.
  db.exec(TABLE); agent(db, head(5, shop, 5), { status: 'completed' });
  assert.deepEqual(Object.keys(await states()), ['1', '2', '3', '5']);
});

test('what was known of a window that is gone is forgotten', async (ctx) => {
  const h = home(ctx), shop = h.work('shop'), db = latest(h), { setFlagsFromString } = await import('node:v8'), { runInNewContext } = await import('node:vm');
  setFlagsFromString('--expose-gc'); const gc = runInNewContext('gc') as () => void, used = () => { gc(); return process.memoryUsage().heapUsed / 1e6; };
  h.lock(); h.window('aaaa', shop); agent(db, head(1, shop, 5), { status: 'completed' });
  // (Its list has a title that weighs thirty megabytes.)
  h.db(join(h.user, 'workspaceStorage', 'aaaa', 'state.vscdb'), KV).prepare("INSERT INTO ItemTable SELECT 'composer.composerData', json_object('allComposers', json_array(json_set(?, '$.name', replace(hex(zeroblob(15000000)), '0', 'x'))))").run(JSON.stringify(head(2, shop, 50)));
  assert.deepEqual(Object.keys(await states()), ['1', '2']);
  const full = used(); rmSync(join(h.user, 'workspaceStorage', 'aaaa'), { recursive: true }); agent(db, head(3, shop, 4), { status: 'completed' });
  assert.deepEqual(Object.keys(await states()), ['1', '3']);
  const left = used(); assert.ok(full - left > 25, `${full.toFixed()} MB, then ${left.toFixed()} MB`);
});

test('a transcript that was replaced is read anew, also by one that is as old', async (ctx) => {
  const h = home(ctx), shop = h.work('shop'), db = latest(h), then = new Date(ago(5)); h.lock(); agent(db, head(1, shop, 20), { status: 'generating' });
  for (const [status, lines] of [['running', [said('user', { type: 'text', text: 'hunter2' })]], ['failed', [said('user', { type: 'text', text: 'hunter2' }), { type: 'turn_ended', status: 'error' }]]] as [string, object[]][]) {
    const file = h.transcript(shop, id(1), lines, 5); utimesSync(file, then, then); assert.deepEqual(await states(), { 1: status });
  }
});

test('a store that cannot be read, or is laid out in another way, is not an empty one', async (ctx) => {
  const h = home(ctx), shop = h.work('shop');
  put(h.store, 'hunter2 is no store at all, however long it is made to be');
  await assert.rejects(cursorSessions(day()));
  rmSync(h.store);
  const newer = h.db(h.store, `${KV} CREATE TABLE composerHeaders (id TEXT, body TEXT); INSERT INTO cursorDiskKV VALUES ('composer.composerHeaders.migratedToTable', '1');`);
  await assert.rejects(cursorSessions(day()));
  newer.close(); rmSync(h.store);
  const other = h.db(h.store, KV); h.window('aaaa', shop); h.db(join(h.user, 'workspaceStorage', 'aaaa', 'state.vscdb'), KV);
  assert.deepEqual(await cursorSessions(day()), []);
  keep(other, `composerData:${id(1)}`, { status: 'generating' });
  await assert.rejects(cursorSessions(day()), /not known here/);
  // It is being written.
  put(`${h.store}-journal`, 'half');
  await assert.rejects(cursorSessions(day()), /being written/);
  rmSync(`${h.store}-journal`);
});

test('one row or message that is broken takes nothing else with it', async (ctx) => {
  const h = home(ctx), db = latest(h), shop = h.work('shop');
  h.lock();
  agent(db, head(1, shop, 50), null); keep(db, `composerData:${id(1)}`, '{"status":"gener');
  agent(db, head(2, shop, 40, { unfinishedRunAt: ago(40) }), { status: 'generating', fullConversationHeadersOnly: [{ bubbleId: 'b', type: 2 }] }); keep(db, `bubbleId:${id(2)}:b`, '{"type":2,"te');
  db.prepare('INSERT INTO composerHeaders VALUES (?, ?, ?, ?, 0, 0, ?, NULL, ?)').run(id(3), 'w', ago(9), ago(9), ago(9), '{"composerId":');
  const all = await cursorSessions(day());
  assert.deepEqual(all.map((s) => [Number(s.id.slice(-2)), s.status, s.doing]).sort(), [[1, 'idle', undefined], [2, 'running', undefined]]);
  assert.deepEqual(await cursorWords(id(1), 5), []);
});

test('a read leaves every file as it was, and none beside them', async (ctx) => {
  const h = home(ctx), db = latest(h), shop = h.work('shop');
  const look = () => (readdirSync(h.root, { recursive: true }) as string[]).filter((f) => statSync(join(h.root, f)).isFile()).sort().map((f) => `${f} ${f.endsWith('-shm') ? '' : createHash('sha256').update(readFileSync(join(h.root, f))).digest('hex')}`);
  agent(db, head(1, shop, 50), { status: 'completed', fullConversationHeadersOnly: [{ bubbleId: 'a', type: 1 }] }); bubble(db, 1, 'a', { type: 1, text: 'hunter2' });
  // While Cursor has it open and writes.
  let before = look();
  assert.ok(existsSync(`${h.store}-wal`));
  assert.equal((await cursorSessions(day())).length, 1); assert.equal((await cursorWords(id(1), 5)).length, 1);
  assert.deepEqual(look(), before);
  // After it was closed: SQLite would leave two files behind.
  db.close(); utimesSync(h.store, Date.now() / 1000, Date.now() / 1000);
  before = look();
  assert.ok(!existsSync(`${h.store}-wal`));
  assert.equal((await cursorSessions(day())).length, 1); assert.equal((await cursorWords(id(1), 5)).length, 1);
  assert.deepEqual(look(), before);
});

const chat = (h: Home, dir: string, n: number, more: object = {}, open = true, seconds = 10) => {
  const folder = join(h.root, '.cursor', 'chats', createHash('md5').update(dir).digest('hex'), id(n));
  put(join(folder, 'store.db'), 'not looked into', seconds); if (open) put(join(folder, 'store.db-wal'), '', seconds);
  put(join(folder, 'meta.json'), JSON.stringify({ schemaVersion: 1, createdAtMs: ago(600), hasConversation: true, title: `hunter2 ${n}`, updatedAtMs: ago(500), cwd: dir, ...more }));
};
test('the chats of the command: at work while the transcript goes on and a terminal has it open', async (ctx) => {
  const h = home(ctx), shop = h.work('shop'), ask = said('user', { type: 'text', text: '<user_query>\nhunter2\n</user_query>' });
  const shell = said('assistant', { type: 'text', text: 'hunter2' }, { type: 'tool_use', name: 'Shell', input: { command: 'git push hunter2' } });
  chat(h, shop, 1); h.transcript(shop, id(1), [ask, shell], 10);
  chat(h, shop, 2); h.transcript(shop, id(2), [ask, shell, { type: 'turn_ended', status: 'success' }], 10);
  chat(h, shop, 3); h.transcript(shop, id(3), [ask, { type: 'turn_ended', status: 'error', error: 'hunter2' }], 10);
  chat(h, shop, 4, {}, false); h.transcript(shop, id(4), [ask, shell], 10);
  chat(h, shop, 5, {}, true, 45 * 60); h.transcript(shop, id(5), [ask, shell], 45 * 60);
  chat(h, shop, 6);
  chat(h, shop, 20, { hasConversation: false }); chat(h, shop, 21, { isSubagent: true }); chat(h, shop, 22, { cwd: undefined }); chat(h, shop, 23, {}, true, 90_000);
  const all = await cursorSessions(day()), one = all.find((s) => s.id === id(1))!;
  assert.deepEqual(await states(), { 1: 'running', 2: 'idle', 3: 'failed', 4: 'idle', 5: 'idle', 6: 'idle' });
  assert.deepEqual([one.label, one.doing, one.dir, one.href, one.title], ['Cursor CLI', 'Pushing the changes', shop, null, 'hunter2 1']);
  // Other folders, by the variables of the command.
  process.env.CURSOR_CONFIG_DIR = join(h.root, 'elsewhere');
  assert.deepEqual(await cursorSessions(day()), []);
});

test('an agent that is in the app and in the command is one, as the one that was used last says', async (ctx) => {
  const h = home(ctx), db = latest(h), shop = h.work('shop');
  h.lock();
  for (const [n, inApp, inCommand] of [[1, 50, 5], [2, 5, 50]]) { agent(db, head(n, shop, inApp), { status: 'completed' }); chat(h, shop, n, {}, true, inCommand); }
  assert.deepEqual((await cursorSessions(day())).map((s) => [Number(s.id.slice(-2)), s.label, !!s.href]).sort(), [[1, 'Cursor CLI', true], [2, 'Cursor', true]]);
});

test('the last words of an agent, from each layout and from a transcript, the oldest first', async (ctx) => {
  const h = home(ctx), db = latest(h), shop = h.work('shop');
  const heads = ['a', 'b', 'c', 'd'].map((bubbleId, i) => ({ bubbleId, type: i % 2 ? 2 : 1 }));
  keep(db, `composerData:${id(1)}`, { fullConversationHeadersOnly: heads });
  // The latest layout has the list of messages in pieces.
  keep(db, `composerData:${id(2)}`, { headerLog: { chunkSize: 2, chunkCount: 2, count: 4 } });
  keep(db, `composerConvHeaders:${id(2)}:000000`, heads.slice(0, 2)); keep(db, `composerConvHeaders:${id(2)}:000001`, heads.slice(2));
  for (const n of [1, 2]) heads.forEach((x, i) => bubble(db, n, x.bubbleId, { type: x.type, text: i === 1 ? '' : `word ${x.bubbleId}` }));
  keep(db, `composerData:${id(3)}`, { conversation: [{ type: 1, text: 'word a', bubbleId: 'a' }, { type: 2, text: 'word d', bubbleId: 'd' }] });
  for (const n of [1, 2]) assert.deepEqual((await cursorWords(id(n), 9)).map((w) => [w.from, w.text, !!w.at]), [['you', 'word a', true], ['you', 'word c', true], ['agent', 'word d', true]]);
  assert.deepEqual((await cursorWords(id(2), 1)).map((w) => w.text), ['word d']);
  assert.deepEqual((await cursorWords(id(3), 9)).map((w) => [w.from, w.text, w.at]), [['you', 'word a', null], ['agent', 'word d', null]]);
  h.transcript(shop, id(4), [said('user', { type: 'text', text: '<timestamp>now</timestamp>\n<user_query>\nword a\n</user_query>' }), said('assistant', { type: 'text', text: 'word b\n\n[REDACTED]' }, { type: 'tool_use', name: 'Read', input: {} }),
    said('user', { type: 'text', text: '<system_notification>x</system_notification>' }), { type: 'turn_ended', status: 'success' }], 10);
  assert.deepEqual((await cursorWords(id(4), 9)).map((w) => [w.from, w.text]), [['you', 'word a'], ['agent', 'word b']]);
  assert.deepEqual([await cursorWords('../../etc', 9), await cursorWords(id(9), 9), await cursorWords(id(1), 0)], [[], [], []]);
});

test('an agent of a Cursor that crashed is not at work because another program has its number', { skip: process.platform === 'win32' && 'the stand-in for ps is a shell script' }, async (ctx) => {
  const h = home(ctx), db = latest(h), shop = h.work('shop'), real = performance.now.bind(performance); ctx.mock.method(performance, 'now', () => real() + 11_000);
  agent(db, head(1, shop, 50, { unfinishedRunAt: ago(50) }), { status: 'generating' }); h.lock(3600);
  put(join(h.root, 'bin', 'ps'), `#!/bin/sh\necho "${process.pid} ${new Date(ago(600)).toString().replace(/^(\w+ \w+ \d+) (\d+) ([\d:]+).*/, '$1 $3 $2')}"\n`);
  assert.deepEqual(await states(), { 1: 'idle' });
});

test('a file with the folders of a workspace is only looked into when it is one', { skip: process.platform === 'win32' && 'there are no pipes in folders there', timeout: 20_000 }, async (ctx) => {
  const h = home(ctx), db = latest(h), shop = h.work('shop'), at = (name: string) => join(h.root, 'work', name), of = (n: number, name: string) => agent(db, head(n, null, 50, { workspaceIdentifier: { id: 'w', configPath: uri(at(name)) } }), { status: 'completed' });
  const said = JSON.stringify({ folders: [{ path: 'shop' }] }); put(at('two.code-workspace'), said); put(at('secret.json'), said); assert.equal(spawnSync('mkfifo', [at('pipe.code-workspace')]).status, 0);
  of(1, 'two.code-workspace'); of(2, 'secret.json'); of(3, 'pipe.code-workspace');
  assert.deepEqual(Object.fromEntries((await cursorSessions(day())).map((s) => [Number(s.id.slice(-2)), s.dir])), { 1: shop, 2: join(h.root, 'work'), 3: join(h.root, 'work') });
});

test('a chat of the command whose transcript does not say that its turn is over says so, and one that is closed too', async (ctx) => {
  const h = home(ctx), shop = h.work('shop'), ask = said('user', { type: 'text', text: 'hunter2' }), end = { type: 'turn_ended', status: 'success' };
  chat(h, shop, 1); h.transcript(shop, id(1), [ask, end], 10); chat(h, shop, 2, {}, false); h.transcript(shop, id(2), [ask], 10); chat(h, shop, 3, {}, true, 45 * 60); h.transcript(shop, id(3), [ask], 45 * 60); chat(h, shop, 4); chat(h, shop, 5); h.transcript(shop, id(5), [ask], 10);
  // (Its last words are an answer: that one most likely finished.)
  chat(h, shop, 6, {}, false); h.transcript(shop, id(6), [ask, said('assistant', { type: 'text', text: 'hunter2' })], 10); assert.deepEqual((await cursorSessions(day())).filter((s) => s.cut).map((s) => Number(s.id.slice(-2))).sort(), [2, 3]); chat(h, shop, 6, { hasConversation: false }, false);
  // (On Linux it is this file that tells whether somebody has the chat.)
  put(join(h.root, '.cursor', 'chats', createHash('md5').update(shop).digest('hex'), id(3), 'store.db-shm'), '', 45 * 60);
  // (The system can take a while to say who has a file open, and nobody waits long for it: then the next look knows.)
  for (let i = 0; i < 200 && !(await cursorSessions(day())).find((s) => s.id === id(3))?.shut; i++) await new Promise((later) => { setTimeout(later, 50); });
  assert.deepEqual(Object.fromEntries((await cursorSessions(day())).map((s) => [Number(s.id.slice(-2)), [s.status, s.unended, s.shut]])), { 1: ['idle', undefined, undefined], 2: ['idle', true, true], 3: ['idle', true, true], 4: ['idle', true, undefined], 5: ['running', undefined, undefined] });
});

test('a transcript that goes on after a stop is another turn, also a second later, and one that is stopped in its first minute was', async (ctx) => {
  const h = home(ctx), db = latest(h), shop = h.work('shop'), ask = said('user', { type: 'text', text: 'hunter2' }), how = async () => Object.fromEntries((await cursorSessions(day())).map((s) => [Number(s.id.slice(-2)), [s.status, s.unended, s.cut]])); h.lock(); h.window('w', shop);
  agent(db, head(1, shop, 200), { status: 'aborted', abortReason: 'user' }); h.transcript(shop, id(1), [ask], 199); agent(db, head(2, shop, 200), { status: 'aborted', abortReason: 'user' }); h.transcript(shop, id(2), [ask], 201); agent(db, head(3, shop, 200), { status: 'completed' }); h.transcript(shop, id(3), [ask], 199);
  h.transcript(shop, id(4), [ask, { type: 'turn_ended', status: 'aborted' }], 5);
  assert.deepEqual(await how(), { 1: ['idle', true, undefined], 2: ['idle', undefined, true], 3: ['idle', true, undefined], 4: ['idle', undefined, true] });
});

test('a chat of the command that a crash left open is not at work, and one that a program has is', { skip: process.platform === 'win32' && 'nothing there says who has a file open' }, async (ctx) => {
  const h = home(ctx), shop = h.work('shop'), lines = [said('user', { type: 'text', text: 'hunter2' }), said('assistant', { type: 'tool_use', name: 'Shell', input: { command: 'git push' } })];
  const store = (n: number, name: string) => join(h.root, '.cursor', 'chats', createHash('md5').update(shop).digest('hex'), id(n), name), how = async (n: number) => { const s = (await cursorSessions(day())).find((one) => one.id === id(n))!; return [s.status, s.unended, s.cut, s.shut]; };
  for (const n of [1, 2]) { chat(h, shop, n, {}, true, 60); put(store(n, 'store.db-shm'), '', 60); h.transcript(shop, id(n), lines, n === 1 ? 60 : 5); }
  // (The system can take a while to say who has a file open, and nobody waits long for it: then the next look knows.)
  const until = async (n: number, at: number, is: string | true) => { for (let i = 0; i < 200 && (await how(n))[at] !== is; i++) await new Promise((later) => { setTimeout(later, 50); }); };
  // Also one that has no transcript, or whose turn was over: what its hook said last nobody can answer any more.
  for (const n of [3, 4]) { chat(h, shop, n, {}, true, 60); put(store(n, 'store.db-shm'), '', 60); } h.transcript(shop, id(4), [...lines, { type: 'turn_ended', status: 'success' }], 60); await until(3, 3, true); assert.deepEqual([await how(3), await how(4)], [['idle', true, undefined, true], ['idle', undefined, undefined, true]]);
  // One that wrote a moment ago is not asked about.
  await until(1, 3, true);
  assert.deepEqual([await how(1), await how(2)], [['idle', true, true, true], ['running', undefined, undefined, undefined]]);
  if (process.platform !== 'darwin') return; // (On Linux it is a lock that counts, and only SQLite holds that.)
  const file = openSync(store(1, 'store.db'), 'r'); ctx.after(() => closeSync(file)); const real = performance.now.bind(performance); ctx.mock.method(performance, 'now', () => real() + 11_000);
  // (What was found out before counts until the system has answered.)
  await until(1, 0, 'running');
  assert.deepEqual(await how(1), ['running', undefined, undefined, undefined]);
});

test('a time that is none costs only the agent that has it', async (ctx) => {
  const h = home(ctx), db = latest(h), shop = h.work('shop'); h.lock();
  agent(db, head(1, shop, 50), { status: 'completed' }); agent(db, head(2, shop, 40, { createdAt: 1e20 }), { status: 'completed' }); agent(db, { ...head(3, shop, 30), lastUpdatedAt: 8.7e15 }, { status: 'completed' }); chat(h, shop, 4, { createdAtMs: 1e17 });
  keep(db, `composerData:${id(9)}`, { conversation: [{ type: 1, text: 'word', createdAt: 1e20 }] });
  assert.deepEqual(await states(), { 1: 'idle', 2: 'idle', 4: 'idle' }); assert.deepEqual((await cursorWords(id(9), 5)).map((w) => [w.text, w.at]), [['word', null]]);
});
