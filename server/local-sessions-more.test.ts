// The sessions of Zed, Cline, Goose, Kiro, Droid, Qwen Code, Crush and Kimi Code, read from made-up stores. The tables and the
// lines are those of the apps' own code, and for all but Zed and Kiro as the real command wrote them for a made-up model.
// Every text that somebody could have written has "hunter2" in it.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { syncBuiltinESMExports } from 'node:module';
import { appendFileSync, chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import test, { type TestContext } from 'node:test';
import zlib from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { MORE, type MoreApp } from './local-sessions-more.ts';
import { DAY } from './session-types.ts';

const ROOTS = ['FACTORY_SESSIONS_HOME', 'FACTORY_HOME_OVERRIDE', 'QWEN_HOME', 'QWEN_RUNTIME_DIR', 'KIMI_CODE_HOME', 'KIRO_HOME', 'GOOSE_PATH_ROOT', 'CRUSH_GLOBAL_DATA', 'CLINE_DIR', 'CLINE_DATA_DIR', 'CLINE_DB_DATA_DIR', 'FLATPAK_XDG_DATA_HOME'];
const zstd = (zlib as unknown as { zstdCompressSync?: (data: Buffer) => Buffer }).zstdCompressSync;
type App = MoreApp['app'];
type Kind = 'done' | 'works' | 'asks' | 'failed';
interface Home { root: string; at: (...p: string[]) => string; work: string; db: (path: string, tables: string) => DatabaseSync }
/** A stand-in for ps: this process, which stands in for an app, began long ago. */
const long = mkdtempSync(join(tmpdir(), 'openworld-ps-')); writeFileSync(join(long, 'ps'), `#!/bin/sh\ncase "$*" in *command=*) cat '${join(long, 'programs')}';; *) echo "${process.pid} Thu Jan  1 00:00:00 2026";; esac\n`);
/** What runs, as `ps` tells it. */
const running = (...commands: string[]) => writeFileSync(join(long, 'programs'), ['/sbin/launchd', ...commands].map((c) => `${c}\n`).join('')), ALL = ['/x/bin/goose session', '/x/bin/crush', '/x/bin/droid', '/Applications/Kiro.app/Contents/MacOS/Kiro']; running(...ALL);
 chmodSync(join(long, 'ps'), 0o755); test.after(() => rmSync(long, { recursive: true, force: true }));
function home(ctx: TestContext): Home {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'openworld-more-'))), before = { ...process.env }, at = (...p: string[]) => join(root, ...p), open: DatabaseSync[] = [];
  ctx.after(() => {
    for (const db of open) try { db.close(); } catch { /* Closed. */ }
    for (const key of Object.keys(process.env)) if (!(key in before)) delete process.env[key];
    Object.assign(process.env, before); rmSync(root, { recursive: true, force: true });
  });
  for (const key of ROOTS) delete process.env[key];
  Object.assign(process.env, { HOME: root, USERPROFILE: root, XDG_DATA_HOME: at('share'), LOCALAPPDATA: at('local'), APPDATA: at('roaming'), PATH: `${long}${delimiter}${before.PATH}` });
  mkdirSync(at('work', 'shop'), { recursive: true });
  return { root, at, work: at('work', 'shop'), db: (path, tables) => {
    mkdirSync(dirname(path), { recursive: true });
    const db = new DatabaseSync(path); db.exec(tables); open.push(db); return db;
  } };
}
const iso = (at: number) => new Date(at).toISOString();
const put = (file: string, lines: unknown[], at: number, end = '\n') => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, lines.map((l) => JSON.stringify(l)).join('\n') + end); utimesSync(file, at / 1000, at / 1000); };
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const COMMAND = "perl -e 'sleep 12' && git status --porcelain hunter2";

// ---------- a session of each app, of each kind ----------

/** Which kinds an app writes down. Zed's store does not say that a thread waits or failed, and Qwen Code's only that it asked you something. */
const KINDS: Record<App, Kind[]> = { zed: ['done', 'works'], cline: ['done', 'works', 'asks', 'failed'], goose: ['done', 'works', 'asks', 'failed'], kiro: ['done', 'works', 'asks', 'failed'],
  droid: ['done', 'works', 'asks', 'failed'], qwen: ['done', 'works', 'asks', 'failed'], crush: ['done', 'works', 'asks', 'failed'], kimi: ['done', 'works', 'asks', 'failed'] };
const zedPath = (h: Home) => join(process.platform === 'darwin' ? h.at('Library', 'Application Support', 'Zed') : process.platform === 'win32' ? h.at('local', 'Zed') : h.at('share', 'zed'), 'threads', 'threads.db');
const stores = new WeakMap<Home, Map<string, DatabaseSync>>();
const once = (h: Home, path: string, tables: string) => {
  const mine = stores.get(h) ?? new Map<string, DatabaseSync>(); stores.set(h, mine);
  const db = mine.get(path) ?? h.db(path, tables); mine.set(path, db); return db;
};
/** Makes one, and gives its id. */
const make: Record<App, (h: Home, n: number, kind: Kind, at: number) => string> = {
  // crates/agent/src/db.rs, thread.rs
  zed(h, n, kind, at) {
    const db = once(h, zedPath(h), `CREATE TABLE threads (id TEXT PRIMARY KEY, summary TEXT NOT NULL, updated_at TEXT NOT NULL, data_type TEXT NOT NULL, data BLOB NOT NULL, parent_id TEXT, folder_paths TEXT, folder_paths_order TEXT, created_at TEXT);`);
    const you = { User: { id: uuid(n), content: [{ Text: 'hunter2 please' }] } }, result = { tool_use_id: 't1', tool_name: 'terminal', is_error: false, content: [{ Text: 'hunter2' }], output: null };
    const step = { Agent: { content: [{ Thinking: { text: 'hunter2', signature: null } }, { ToolUse: { id: 't1', name: 'terminal', raw_input: '', input: { type: 'json', value: { command: COMMAND, cd: 'shop' } }, is_input_complete: true, thought_signature: null } }], tool_results: { t1: result }, reasoning_details: null } };
    const messages = kind === 'done' ? [you, step, { Agent: { content: [{ Text: 'hunter2 done' }], tool_results: {}, reasoning_details: null } }] : [you, step];
    const data = Buffer.from(JSON.stringify({ title: 'hunter2 title', messages, updated_at: iso(at), model: { provider: 'zed.dev', model: 'fake-1' }, version: '0.3.0' }));
    db.prepare('INSERT INTO threads VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?)').run(uuid(n), 'hunter2 title', iso(at).replace('Z', '000000+00:00'), 'zstd', zstd!(data), `${h.at('work', 'api')}\n${h.work}`, '1,0', iso(at - 60_000));
    return uuid(n);
  },
  // sdk/packages/shared/src/db/sqlite-db.ts, core/src/runtime/host/local-runtime-host.ts
  cline(h, n, kind, at) {
    const db = once(h, h.at('.cline', 'data', 'db', 'sessions.db'), `PRAGMA journal_mode = WAL; CREATE TABLE sessions (session_id TEXT PRIMARY KEY, source TEXT NOT NULL, pid INTEGER NOT NULL, started_at TEXT NOT NULL, ended_at TEXT, status TEXT NOT NULL,
      provider TEXT NOT NULL, model TEXT NOT NULL, cwd TEXT NOT NULL, parent_session_id TEXT, is_subagent INTEGER NOT NULL DEFAULT 0, prompt TEXT, metadata_json TEXT, messages_path TEXT, updated_at TEXT NOT NULL);`);
    const id = `1798091546${String(n).padStart(3, '0')}_yjgac`, file = h.at('.cline', 'data', 'sessions', id, `${id}.messages.json`), ts = at - 1000;
    const answer = kind === 'done' ? [{ type: 'text', text: 'hunter2 done' }] : [{ type: 'text', text: 'hunter2' }, { type: 'tool_use', id: 't1', name: 'run_commands', input: { commands: [COMMAND] } }];
    put(file, [{ version: 1, updated_at: iso(at), agent: 'lead', sessionId: id, messages: [{ role: 'user', content: [{ type: 'text', text: '<user_input mode="act">hunter2 please</user_input>' }], ts }, { role: 'assistant', content: answer, ts }] }], at);
    db.prepare('INSERT INTO sessions VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, NULL, 0, ?, ?, ?, ?)').run(id, 'cli', process.pid, iso(at - 60_000), { done: 'completed', works: 'running', asks: 'pending', failed: 'failed' }[kind], 'x', 'fake-1', h.work, 'hunter2 please', '{"title":"hunter2 title"}', file, iso(at));
    return id;
  },
  // crates/goose/src/session/session_manager.rs, crates/oi-kit-provider-types/src/conversation/message.rs
  goose(h, n, kind, at) {
    const db = once(h, process.platform === 'win32' ? h.at('roaming', 'Block', 'goose', 'data', 'sessions', 'sessions.db') : h.at('share', 'goose', 'sessions', 'sessions.db'), `PRAGMA journal_mode = WAL;
      CREATE TABLE sessions (id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', session_type TEXT NOT NULL DEFAULT 'user', working_dir TEXT NOT NULL, created_at TIMESTAMP, updated_at TIMESTAMP, model_config_json TEXT, archived_at TIMESTAMP);
      CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, message_id TEXT, session_id TEXT NOT NULL, role TEXT NOT NULL, content_json TEXT NOT NULL, created_timestamp INTEGER NOT NULL, metadata_json TEXT);`);
    const id = `20261224_${n}`, time = (t: number) => iso(t).slice(0, 19).replace('T', ' ');
    db.prepare('INSERT INTO sessions VALUES (?, ?, ?, ?, ?, ?, ?, NULL)').run(id, 'hunter2 title', 'user', h.work, time(at - 60_000), time(at), '{"model_name":"fake-1"}');
    const say = (role: string, content: object[], shown = true) => db.prepare('INSERT INTO messages (session_id, role, content_json, created_timestamp, metadata_json) VALUES (?, ?, ?, ?, ?)').run(id, role, JSON.stringify(content), Math.floor(at / 1000), JSON.stringify({ userVisible: shown, agentVisible: true }));
    say('user', [{ type: 'text', text: 'hunter2 please' }]); say('user', [{ type: 'text', text: '<turn-context>hunter2</turn-context>' }], false);
    if (kind === 'done') say('assistant', [{ type: 'text', text: 'hunter2 done' }]);
    if (kind === 'failed') say('assistant', [{ type: 'error', kind: 'other', message: 'hunter2' }]);
    if (kind === 'works' || kind === 'asks') say('assistant', [{ type: 'toolRequest', id: 't1', toolCall: { status: 'success', value: { name: 'shell', arguments: { command: COMMAND } } } }]);
    if (kind === 'asks') say('assistant', [{ type: 'actionRequired', data: { actionType: 'toolConfirmation', id: 't1', toolName: 'shell', arguments: { command: COMMAND }, prompt: null } }]);
    else if (kind === 'works') say('user', [], false);
    return id;
  },
  // The schemas in dist/extension.js of Kiro's own agent
  kiro(h, n, kind, at) {
    const id = `sess_${uuid(n)}`, dir = h.at('.kiro', 'sessions', '0123456789abcdef', id), line = (payload: object) => ({ id: 'x', timestamp: iso(at), payload });
    put(join(dir, 'session.json'), [{ schemaVersion: '1.0.0', id, title: 'hunter2 title', agentMode: 'vibe', workspacePaths: [h.work], createdAt: iso(at - 60_000), lastModifiedAt: iso(at), modelId: 'fake-1' }], at);
    const call = { type: 'tool_call', toolCallId: 't1', toolName: 'executeBash', args: { command: COMMAND }, status: 'executing', executionId: 'e', turnId: 'u' };
    put(join(dir, 'messages.jsonl'), [line({ type: 'user', content: 'hunter2 please' }), line({ type: 'turn_start', executionId: 'e', turnId: 'u' }), ...(kind === 'done' ? [line({ type: 'assistant', content: 'hunter2 done', operationType: 'Say', executionId: 'e' })] : [line(call)]),
      ...(kind === 'asks' ? [line({ type: 'pending_interaction', interactionType: 'tool_approval', toolCallId: 't1', question: 'hunter2', executionId: 'e' })] : []),
      ...(kind === 'done' || kind === 'failed' ? [line({ type: 'turn_end', stopReason: kind === 'done' ? 'end_turn' : 'error', executionId: 'e', turnId: 'u' })] : [])], at);
    return id;
  },
  droid(h, n, kind, at) {
    const file = h.at('.factory', 'sessions', '-work-shop', `${uuid(n)}.jsonl`), say = (role: string, content: object[], more = {}) => ({ type: 'message', id: 'm', timestamp: iso(at), message: { role, content, ...more } });
    put(file.replace('.jsonl', '.settings.json'), [{ model: 'fake-1', autonomyMode: 'auto-low' }], at);
    const call = kind === 'asks' ? { type: 'tool_use', id: 't1', name: 'AskUser', input: { questionnaire: 'hunter2' } } : { type: 'tool_use', id: 't1', name: 'Execute', input: { command: COMMAND, riskLevel: 'low' } };
    put(file, [{ type: 'session_start', id: uuid(n), title: 'hunter2 title', version: 2, cwd: h.work }, say('user', [{ type: 'text', text: '<system-reminder>hunter2 tools</system-reminder>' }], { visibility: 'llm_only' }), say('user', [{ type: 'text', text: 'hunter2 please' }]),
      ...(kind === 'failed' ? [say('user', [{ type: 'text', text: 'hunter2 error' }], { visibility: 'user_only' })] : [say('assistant', kind === 'done' ? [{ type: 'text', text: 'hunter2 done' }] : [call])]),
      ...(kind === 'done' || kind === 'failed' ? [{ type: 'agent_turn_outcome', turnId: 'm', reason: kind === 'done' ? 'completed' : 'model_request_rejected' }, { type: 'agent_turn_figures', turnId: 'm', figures: {} }] : [])], at);
    return uuid(n);
  },
  qwen(h, n, kind, at) {
    const file = h.at('.qwen', 'projects', '-work-shop', 'chats', `${uuid(n)}.jsonl`), line = (type: string, more: object) => ({ uuid: 'u', sessionId: uuid(n), timestamp: iso(at), type, cwd: h.work, version: '0.31.0', ...more });
    put(file.replace('.jsonl', '.title.json'), [{ version: 1, displayName: 'hunter2 title' }], at);
    const call = kind === 'asks' ? { name: 'ask_user_question', args: { questions: ['hunter2'] } } : { name: 'run_shell_command', args: { command: COMMAND, description: 'hunter2' } };
    put(file, [line('user', { message: { role: 'user', parts: [{ text: 'hunter2 please' }] } }), line('system', { subtype: 'permission_context_snapshot', message: { role: 'user', parts: [{ text: '<system-reminder>hunter2</system-reminder>' }] } }),
      ...(kind === 'failed' ? [line('system', { subtype: 'turn_result', systemPayload: { promptId: 'p', state: 'error', endedAt: at } })] : [line('assistant', { model: 'fake-1', message: { role: 'model', parts: kind === 'done' ? [{ text: 'hunter2 thought', thought: true }, { text: 'hunter2 done' }] : [{ functionCall: { id: 't1', ...call } }] } })])], at);
    return uuid(n);
  },
  // internal/db/migrations, internal/message
  crush(h, n, kind, at) {
    const data = join(h.work, '.crush'), t = Math.floor(at / 1000);
    put(h.at('share', 'crush', 'projects.json'), [{ projects: [{ path: join(h.work, 'inner'), data_dir: data, last_accessed: iso(at) }, { path: h.work, data_dir: data, last_accessed: iso(at) }] }], at);
    const db = once(h, join(data, 'crush.db'), `PRAGMA journal_mode = WAL; CREATE TABLE sessions (id TEXT PRIMARY KEY, parent_session_id TEXT, title TEXT NOT NULL, updated_at INTEGER NOT NULL, created_at INTEGER NOT NULL);
      CREATE TABLE messages (id TEXT PRIMARY KEY, session_id TEXT NOT NULL, role TEXT NOT NULL, parts TEXT NOT NULL default '[]', model TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, finished_at INTEGER);`);
    db.prepare('INSERT INTO sessions VALUES (?, NULL, ?, ?, ?)').run(uuid(n), 'hunter2 title', t, t - 60);
    const say = (role: string, parts: object[]) => db.prepare('INSERT INTO messages VALUES (?, ?, ?, ?, ?, ?, ?, NULL)').run(`${n}-${role}`, uuid(n), role, JSON.stringify(parts), 'fake-1', t, t);
    say('user', [{ type: 'text', data: { text: 'hunter2 please' } }, { type: 'finish', data: { reason: 'stop', time: 0 } }]);
    const call = { type: 'tool_call', data: { id: 't1', name: kind === 'asks' ? 'question' : 'bash', input: JSON.stringify(kind === 'asks' ? { questions: ['hunter2'] } : { command: COMMAND }), finished: true } };
    say('assistant', kind === 'done' ? [{ type: 'text', data: { text: 'hunter2 done' } }, { type: 'finish', data: { reason: 'end_turn', time: t } }] : kind === 'failed' ? [{ type: 'finish', data: { reason: 'error', time: t, message: 'hunter2' } }] : [call]);
    return uuid(n);
  },
  kimi(h, n, kind, at) {
    const id = `session_${uuid(n)}`, dir = h.at('.kimi-code', 'sessions', 'wd_shop_4f30494419fa', id), line = (type: string, more: object) => ({ type, agentId: 'main', ...more, time: at });
    put(join(dir, 'state.json'), [{ id, version: 2, cwd: h.work, archived: false, title: 'hunter2 title', createdAt: at - 60_000, updatedAt: at }], at);
    const step = (event: object) => line('context.append_loop_event', { event });
    put(join(dir, 'agents', 'main', 'wire.jsonl'), [{ type: 'metadata', protocol_version: '1.5' }, line('turn.prompt', { input: [{ type: 'text', text: 'hunter2 please' }], origin: { kind: 'user' } }),
      line('context.append_message', { message: { role: 'user', content: [{ type: 'text', text: 'hunter2 please' }], origin: { kind: 'user' } } }), line('context.append_message', { message: { role: 'user', content: [{ type: 'text', text: '<system-reminder>hunter2</system-reminder>' }], origin: { kind: 'injection' } } }),
      step({ type: 'step.begin', step: 1 }), ...(kind === 'done' ? [step({ type: 'content.part', part: { type: 'text', text: 'hunter2 done' } })] : [step({ type: 'tool.call', toolCallId: 't1', name: 'Bash', args: { command: COMMAND } })]),
      ...(kind === 'asks' ? [line('interaction.request', { id: 'approval_1', kind: 'approval', toolCallId: 't1', request: { action: 'hunter2' } })] : []), line('usage.record', { model: 'fake', usage: {} }),
      ...(kind === 'done' || kind === 'failed' ? [line('turn.ended', { turnId: 0, reason: kind === 'done' ? 'completed' : 'failed', replyModel: { provider: 'x', model: 'fake-1' } }), line('prompt.completed', { reason: 'completed' })] : [])], at);
    return id;
  },
};
const FILES: App[] = ['kiro', 'droid', 'qwen', 'kimi'];
const usable = MORE.filter((m) => m.app !== 'zed' || zstd);
const app = (name: App) => MORE.find((m) => m.app === name)!;
const after = () => Date.now() - DAY;
/** Every file under a folder, by what is in it. (The -shm file beside a store is SQLite's own, for those who read it at the same time.) */
const all = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? all(join(dir, e.name)) : e.name.endsWith('-shm') ? [] : [join(dir, e.name)]));
const sums = (dir: string) => all(dir).sort().map((f) => `${f} ${createHash('sha256').update(readFileSync(f)).digest('hex')}`);

// ---------- what holds for every app ----------

test('an app that was never here has no sessions, and nothing is made', async (ctx) => {
  const h = home(ctx);
  for (const m of MORE) { assert.deepEqual(await m.sessions(after()), [], m.label); assert.deepEqual(await m.words(uuid(1), 5), [], m.label); }
  assert.deepEqual(all(h.root), []);
});

for (const m of usable) {
  test(`${m.label}: how each session stands, with its id, folder, title, model and step`, async (ctx) => {
    const h = home(ctx), now = Date.now(), ids = new Map(KINDS[m.app].map((kind, i) => [make[m.app](h, i + 1, kind, now - (i + 1) * 60_000), kind]));
    const old = make[m.app](h, 8, 'done', now - 2 * DAY), cut = make[m.app](h, 9, 'works', now - 45 * 60_000), before = sums(h.root), found = await m.sessions(after());
    assert.deepEqual(sums(h.root), before, 'reading changes nothing');
    assert.ok(!found.some((s) => s.id === old));
    assert.equal(found.length, ids.size + 1);
    for (const s of found) {
      const kind = ids.get(s.id), status = s.id === cut ? 'idle' : { done: 'idle', works: 'running', asks: 'waiting', failed: 'failed' }[kind!];
      assert.equal(s.status, status, `${m.label} ${kind ?? 'cut off'}`);
      assert.equal(s.doing, status === 'running' ? 'Looking over the changes' : undefined);
      assert.deepEqual([s.dir, s.label, s.title], [h.work, m.label, 'hunter2 title']);
      if (s.status === 'idle' && kind) assert.equal(s.model, 'fake-1');
      assert.match(s.id, /^[\w-]{8,64}$/); assert.ok(!s.href);
      assert.ok(Date.parse(s.startedAt) <= now + 1000 && s.updatedAt <= now + 1000 && s.updatedAt > now - DAY);
      // Nothing of what was said is anywhere but in the title, which stays here.
      assert.ok(!JSON.stringify({ ...s, title: '' }).includes('hunter2'));
    }
    assert.deepEqual(found.map((s) => s.updatedAt), found.map((s) => s.updatedAt).sort((a, b) => b - a));
    // The same when nothing changed.
    assert.deepEqual(await m.sessions(after()), found);
  });

  test(`${m.label}: what was said is read for one session, the last of it, and only what you and the agent said`, async (ctx) => {
    const h = home(ctx), id = make[m.app](h, 1, 'done', Date.now() - 60_000), other = make[m.app](h, 2, 'works', Date.now());
    const said = await m.words(id, 10);
    assert.deepEqual(said.map(({ from, text }) => [from, text]), [['you', 'hunter2 please'], ['agent', 'hunter2 done']]);
    assert.ok(said.every(({ at }) => at === null || Math.abs(Date.parse(at) - Date.now()) < 120_000));
    assert.deepEqual((await m.words(id, 1)).map(({ text }) => text), ['hunter2 done']);
    assert.equal((await m.words(other, 10))[0].text, 'hunter2 please');
    for (const bad of [uuid(77), '../../etc/passwd', '', "' OR 1=1 --"]) assert.deepEqual(await m.words(bad, 5), []);
  });

  const root = process.platform === 'win32' || process.getuid?.() === 0;
  test(`${m.label}: a store that is there and cannot be read is not an empty one`, { skip: root && 'every file can be read here' }, async (ctx) => {
    const h = home(ctx);
    make[m.app](h, 1, 'works', Date.now());
    const shut = FILES.includes(m.app) ? { kiro: h.at('.kiro', 'sessions'), droid: h.at('.factory', 'sessions'), qwen: h.at('.qwen', 'projects'), kimi: h.at('.kimi-code', 'sessions') }[m.app as 'kiro'] : all(h.root).find((f) => f.endsWith('.db'))!;
    chmodSync(shut, 0o000);
    try { await assert.rejects(m.sessions(after())); } finally { chmodSync(shut, 0o755); }
    assert.equal((await m.sessions(after())).length, 1);
  });
}

for (const name of FILES) test(`${app(name).label}: a line that is still being written, a word nobody knows and a file that is no session do not count`, async (ctx) => {
  const h = home(ctx), now = Date.now(), id = make[name](h, 1, 'works', now), file = all(h.root).find((f) => f.includes(id) && f.endsWith('.jsonl'))!, only = async () => (await app(name).sessions(after()))[0];
  assert.equal((await only()).status, 'running');
  const end = { kiro: { id: 'x', timestamp: iso(now), payload: { type: 'turn_end', stopReason: 'end_turn' } }, droid: { type: 'agent_turn_outcome', reason: 'completed' }, qwen: { type: 'system', subtype: 'turn_result', systemPayload: { state: 'completed' } }, kimi: { type: 'turn.ended', reason: 'completed' } }[name as 'kiro'], line = JSON.stringify(end);
  // Half of the line that ends the turn does not end it yet.
  appendFileSync(file, line.slice(0, -5));
  assert.equal((await only()).status, 'running');
  appendFileSync(file, `${line.slice(-5)}\n`);
  assert.equal((await only()).status, 'idle');
  // What a later version may write.
  appendFileSync(file, `{"type":"something.new","payload":{"type":"something_new"}}\n[1]\nnull\nno json\n`);
  assert.equal((await only()).status, 'idle');
  put(join(dirname(file), `${uuid(5)}.jsonl`), ['no session'], now); mkdirSync(join(dirname(dirname(file)), 'sess_new-and-empty'), { recursive: true });
  assert.equal((await app(name).sessions(after())).length, 1);
});

for (const name of ['cline', 'goose', 'crush', 'zed'] as const) if (name !== 'zed' || zstd) test(`${app(name).label}: a store that is broken, or is not as it is known, could not be read`, async (ctx) => {
  const h = home(ctx);
  make[name](h, 1, 'done', Date.now());
  const path = all(h.root).find((f) => f.endsWith('.db'))!, db = stores.get(h)!.get(path)!;
  db.exec(`ALTER TABLE ${name === 'zed' ? 'threads' : 'sessions'} RENAME TO something_new`);
  await assert.rejects(app(name).sessions(after()));
  db.close();
  for (const f of all(h.root).filter((f) => f.startsWith(path))) rmSync(f);
  writeFileSync(path, 'this is no store');
  await assert.rejects(app(name).sessions(after()));
});

// ---------- what holds for one of them ----------

test('a store that its app has closed gets no other files beside it', async (ctx) => {
  const h = home(ctx);
  for (const name of ['crush', 'goose', 'cline'] as const) make[name](h, 1, 'done', Date.now());
  for (const db of stores.get(h)!.values()) db.close();
  const names = () => all(h.root).concat(readdirSync(join(h.work, '.crush'))).sort(), before = names();
  for (const name of ['crush', 'goose', 'cline'] as const) assert.equal((await app(name).sessions(after())).length, 1, name);
  assert.deepEqual(names(), before);
});

test('a store that somebody is writing to is read as it was before that', async (ctx) => {
  const h = home(ctx);
  make.goose(h, 1, 'done', Date.now());
  const [db] = stores.get(h)!.values();
  db.exec('BEGIN IMMEDIATE'); db.exec("UPDATE sessions SET name = 'half'");
  assert.equal((await app('goose').sessions(after()))[0].title, 'hunter2 title');
  db.exec('ROLLBACK');
});

test('a question that was answered is no question any more', async (ctx) => {
  const h = home(ctx), now = Date.now(), one = async (name: App) => (await app(name).sessions(after()))[0].status;
  make.goose(h, 1, 'asks', now); make.crush(h, 1, 'asks', now);
  const kiro = make.kiro(h, 1, 'asks', now), kimi = make.kimi(h, 1, 'asks', now); make.droid(h, 1, 'asks', now); make.qwen(h, 1, 'asks', now);
  for (const name of ['goose', 'crush', 'kiro', 'kimi', 'droid', 'qwen'] as const) assert.equal(await one(name), 'waiting', name);
  const [goose, crush] = [...stores.get(h)!.values()], add = (part: string, line: object) => appendFileSync(all(h.root).find((f) => f.includes(part) && f.endsWith('.jsonl'))!, `${JSON.stringify(line)}\n`);
  goose.prepare("INSERT INTO messages (session_id, role, content_json, created_timestamp, metadata_json) VALUES ('20261224_1', 'user', ?, ?, '{}')").run(JSON.stringify([{ type: 'actionRequired', data: { actionType: 'toolConfirmationResponse', id: 't1', permission: 'allow_once' } }]), Math.floor(now / 1000));
  crush.prepare("INSERT INTO messages VALUES ('r', ?, 'tool', ?, NULL, ?, ?, NULL)").run(uuid(1), JSON.stringify([{ type: 'tool_result', data: { tool_call_id: 't1', name: 'question', content: 'hunter2' } }]), Math.floor(now / 1000), Math.floor(now / 1000));
  add(kiro, { id: 'x', timestamp: iso(now), payload: { type: 'interaction_resolved', toolCallId: 't1', outcome: 'approved', executionId: 'e' } });
  add(kimi, { type: 'interaction.resolved', agentId: 'main', id: 'approval_1', response: {}, time: now });
  add(join('.factory', 'sessions'), { type: 'message', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: 'hunter2' }] } });
  add(join('.qwen', 'projects'), { type: 'tool_result', message: { role: 'user', parts: [{ functionResponse: { id: 't1' } }] }, toolCallResult: { status: 'success' } });
  for (const name of ['goose', 'crush', 'kiro', 'kimi', 'droid', 'qwen'] as const) assert.equal(await one(name), 'running', name);
});

test('a turn is over when the app that had it is gone, where the app says which one that was', async (ctx) => {
  const h = home(ctx), now = Date.now(), dead = spawnSync(process.execPath, ['-e', '']).pid, one = async (name: App) => (await app(name).sessions(after()))[0].status;
  make.cline(h, 1, 'works', now);
  const kimi = make.kimi(h, 1, 'asks', now), qwen = make.qwen(h, 1, 'works', now), dir = dirname(all(h.root).find((f) => f.includes(kimi) && f.endsWith('state.json'))!), chats = h.at('.qwen', 'projects', '-work-shop', 'chats');
  put(join(dir, 'presence', '1-a.json'), [{ version: 1, pid: process.pid }], now); put(join(chats, `${qwen}.runtime.json`), [{ schema_version: 1, pid: process.pid }], now);
  assert.deepEqual(await Promise.all((['cline', 'kimi', 'qwen'] as const).map(one)), ['running', 'waiting', 'running']);
  // Kimi Code says with that which window has it. One that OpenWorld itself talks with is in no window.
  const pid = async () => { const [s] = await app('kimi').sessions(after()) as { pid?: number; pids?: number[] }[]; return [s.pid, s.pids]; }, { drivenHere } = await import('./local-sessions-more-files.ts');
  assert.deepEqual(await pid(), [process.pid, [process.pid]]);
  drivenHere.add(process.pid); assert.deepEqual([await pid(), await one('kimi')], [[undefined, undefined], 'waiting']); drivenHere.delete(process.pid);
  put(join(dir, 'presence', '1-a.json'), [{ version: 1, pid: dead }], now + 1000); put(join(chats, `${qwen}.runtime.json`), [{ schema_version: 1, pid: dead }], now + 1000);
  [...stores.get(h)!.values()][0].prepare('UPDATE sessions SET pid = ?').run(dead);
  assert.deepEqual(await Promise.all((['cline', 'kimi', 'qwen'] as const).map(one)), ['idle', 'idle', 'idle']);
});

test('helpers of a session, and what was put away, are left out', async (ctx) => {
  const h = home(ctx), now = Date.now();
  for (const n of [1, 2, 3]) for (const m of usable) make[m.app](h, n, 'done', now);
  const change = (file: string, more: object) => { const [first, ...rest] = readFileSync(file, 'utf8').split('\n'); writeFileSync(file, [JSON.stringify({ ...JSON.parse(first), ...more }), ...rest].join('\n')); }, of = (id: string, end: string) => all(h.root).find((f) => f.includes(id) && f.endsWith(end))!;
  change(h.at('.factory', 'sessions', '-work-shop', `${uuid(1)}.jsonl`), { callingSessionId: uuid(3) }); change(h.at('.factory', 'sessions', '-work-shop', `${uuid(2)}.settings.json`), { archivedAt: iso(now) });
  change(of(`session_${uuid(1)}`, 'state.json'), { custom: { child_session_kind: 'child' } }); change(of(`session_${uuid(2)}`, 'state.json'), { archived: true });
  change(of(`sess_${uuid(1)}`, 'session.json'), { createdReason: 'subagent' }); change(of(`sess_${uuid(2)}`, 'session.json'), { executionTarget: { kind: 'cloud-sandbox' } });
  const db = (part: string) => [...stores.get(h)!].find(([path]) => path.includes(part))![1];
  db('goose').exec("UPDATE sessions SET session_type = 'sub_agent' WHERE id = '20261224_1'; UPDATE sessions SET archived_at = '2026-12-24 05:00:00' WHERE id = '20261224_2'");
  db('.crush').exec(`UPDATE sessions SET parent_session_id = 'x' WHERE id <> '${uuid(3)}'`); db('.cline').exec("UPDATE sessions SET is_subagent = 1 WHERE session_id NOT LIKE '%003_yjgac'");
  if (zstd) {
    db('threads.db').exec(`UPDATE threads SET parent_id = 'x' WHERE id = '${uuid(1)}'`);
    h.db(join(dirname(dirname(zedPath(h))), 'db', '0-stable', 'db.sqlite'), `CREATE TABLE sidebar_threads (thread_id BLOB PRIMARY KEY, session_id TEXT, archived INTEGER DEFAULT 0); INSERT INTO sidebar_threads VALUES (x'01', '${uuid(2)}', 1)`);
  }
  for (const m of usable.filter(({ app: name }) => name !== 'qwen')) assert.deepEqual((await m.sessions(after())).map((s) => /3(?:_yjgac)?$/.test(s.id)), [true], m.label);
});

test('Zed: the answer to what you just sent is on its way, also in a thread of last week, under the name you gave it', { skip: !zstd && 'this Node cannot unpack a thread' }, async (ctx) => {
  const h = home(ctx), id = make.zed(h, 1, 'works', Date.now() - 7 * DAY), [db] = stores.get(h)!.values();
  assert.deepEqual(await app('zed').sessions(after()), []);
  h.db(join(dirname(dirname(zedPath(h))), 'db', '0-stable', 'db.sqlite'), `CREATE TABLE sidebar_threads (thread_id BLOB PRIMARY KEY, session_id TEXT, archived INTEGER DEFAULT 0, interacted_at TEXT, title_override TEXT); INSERT INTO sidebar_threads VALUES (x'01', '${id}', 0, '${iso(Date.now())}', 'hunter2 name')`);
  const [s] = await app('zed').sessions(after());
  assert.deepEqual([s.id, s.status, s.title], [id, 'running', 'hunter2 name']);
  // One you stopped is over: Zed answers its open steps itself. And a thread that cannot be unpacked is there all the same.
  const stopped = { User: { id, content: [] } }, agent = { Agent: { content: [{ ToolUse: { id: 't', name: 'grep', input: {} } }], tool_results: { t: { is_error: true, content: [{ Text: 'Tool canceled by user' }] } } } };
  db.prepare('UPDATE threads SET data = ?').run(zstd!(Buffer.from(JSON.stringify({ messages: [stopped, agent] }))));
  assert.equal((await app('zed').sessions(after()))[0].status, 'idle');
  // (How that one stands is not known: it is not said to be finished for the first two minutes.)
  db.prepare('UPDATE threads SET data = ?').run(Buffer.from('no thread'));
  assert.equal((await app('zed').sessions(after()))[0].status, 'running');
});

/** Notes down each thread that is unpacked, which goes on as it does. */
function unpacked(ctx: TestContext) {
  const own = zlib as unknown as { zstdDecompress: (...given: unknown[]) => void }, real = own.zstdDecompress, seen = { times: 0 };
  own.zstdDecompress = (...given) => { seen.times++; real(...given); }; syncBuiltinESMExports();
  ctx.after(() => { own.zstdDecompress = real; syncBuiltinESMExports(); });
  return seen;
}
const unpacks = { skip: !zstd && 'this Node cannot unpack a thread' };

test('Zed: many threads are looked into one after the other, with room for the rest of the server, and each only once', unpacks, async (ctx) => {
  const h = home(ctx), now = Date.now(), count = unpacked(ctx);
  for (let n = 1; n <= 45; n++) make.zed(h, n, 'works', now - n * 1000);
  let turns = 0, over = false; const next = () => { turns++; if (!over) setImmediate(next); }; setImmediate(next);
  const both = await Promise.all([app('zed').sessions(after()), app('zed').sessions(after())]); over = true;
  assert.ok(turns >= 40, `other work had ${turns} turns`);
  // Two that ask at the same time share the look, and there are never more than forty in the list.
  assert.deepEqual([both.map((s) => s.length), count.times, both[0][39].status], [[40, 40], 40, 'running']);
  await app('zed').sessions(after()); assert.equal(count.times, 40);
  const [db] = stores.get(h)!.values(); db.prepare('UPDATE threads SET updated_at = ? WHERE id = ?').run(iso(now + 1000), uuid(3));
  assert.equal((await app('zed').sessions(after()))[0].id, uuid(3)); assert.equal(count.times, 41);
});

test('Zed: of a long thread only the end is read, and it says the same', unpacks, async (ctx) => {
  const h = home(ctx), now = Date.now(), [db] = [1, 2, 3, 4].map((n) => (make.zed(h, n, 'done', now - n * 1000), stores.get(h)!.get(zedPath(h))!));
  // (What somebody wrote can look like the thread's own words. In there a quote has a "\\" in front.)
  const words = '"messages":[{"User":{"id":"x"}},"Resume"],"updated_at":"hunter2"', you = { User: { id: 'u', content: [{ Text: words }] } }, long = { Agent: { content: [{ Text: 'hunter2 '.repeat(700_000) }], tool_results: {}, reasoning_details: null } };
  const result = { t1: { is_error: false, content: [{ Text: words }], output: { messages: ['Resume'], at: 1 } } }, step = { Agent: { content: [{ Text: words }, { ToolUse: { id: 't1', name: 'terminal', input: { type: 'json', value: { command: 'npm test' } } } }], tool_results: result, reasoning_details: null } };
  const put = (n: number, ...messages: unknown[]) => db.prepare('UPDATE threads SET data = ? WHERE id = ?').run(zstd!(Buffer.from(JSON.stringify({ title: 'x', messages, updated_at: iso(now), detailed_summary: null, model: { provider: 'zed.dev', model: 'fake-2' }, version: '0.3.0' }))), uuid(n));
  const whole = JSON.parse; let most = 0; ctx.after(() => { JSON.parse = whole; });
  put(1, you, long, step); put(2, you, long, 'Resume'); put(3, step, long, { Agent: { content: [{ Text: words }], tool_results: {}, reasoning_details: null } }); put(4, you, step, long);
  JSON.parse = (text, ...more) => { most = Math.max(most, text.length); return whole(text, ...more); };
  const found = await app('zed').sessions(after()); JSON.parse = whole;
  assert.deepEqual(found.map((s) => [s.status, s.doing, s.model]), [['running', 'Running the tests', 'fake-2'], ['running', undefined, 'fake-2'], ['idle', undefined, 'fake-2'], ['running', undefined, null]]);
  // Nothing says how the last of them stands, so it goes by its time: two minutes after the last change it is over.
  db.prepare('UPDATE threads SET updated_at = ? WHERE id = ?').run(iso(now - 130_000), uuid(4)); assert.equal((await app('zed').sessions(after())).find((s) => s.id === uuid(4))!.status, 'idle');
  assert.ok(most <= 4_000_000, `${most} characters in one go`);
  assert.equal((await app('zed').words(uuid(4), 1))[0].text.length, 'hunter2 '.repeat(700_000).trim().length);
});

test('Zed: threads that are over do not hold up the list, and their models come with the next times', unpacks, async (ctx) => {
  const h = home(ctx), now = Date.now(), count = unpacked(ctx), read = async () => { const found = await app('zed').sessions(after()), of = (status: string) => found.filter((s) => s.status === status); return [of('running').length, of('idle').length, found.filter((s) => s.model).length, count.times]; };
  // Twelve of now, which are always looked into, and twenty-five that are over: ten of those each time.
  for (let n = 1; n <= 37; n++) make.zed(h, n, 'works', now - (n <= 12 ? 1000 * n : 60_000 * (60 + n)));
  assert.deepEqual([await read(), await read(), await read(), await read()], [[12, 25, 22, 22], [12, 25, 32, 32], [12, 25, 37, 37], [12, 25, 37, 37]]);
});

test('Cline: a file of what was said that was replaced is read anew, also by one that is as old', async (ctx) => {
  const h = home(ctx), now = Date.now(), id = make.cline(h, 1, 'works', now), file = h.at('.cline', 'data', 'sessions', id, `${id}.messages.json`), doing = async () => (await app('cline').sessions(after()))[0].doing;
  assert.equal(await doing(), 'Looking over the changes');
  put(file, [{ messages: [{ role: 'assistant', content: [{ type: 'tool_use', id: 't', name: 'run_commands', input: { commands: ['npm test'] } }] }] }], now); assert.equal(await doing(), 'Running the tests');
});

test('Crush: each project has a store, and one that is broken leaves the others', async (ctx) => {
  const h = home(ctx), id = make.crush(h, 1, 'works', Date.now()), broken = h.at('work', 'api', '.crush');
  mkdirSync(broken, { recursive: true }); writeFileSync(join(broken, 'crush.db'), 'this is no store');
  put(h.at('share', 'crush', 'projects.json'), [{ projects: [{ path: dirname(broken), data_dir: broken }, { path: h.work, data_dir: join(h.work, '.crush') }, { path: h.at('gone'), data_dir: h.at('gone', '.crush') }, { path: 7 }] }], Date.now());
  assert.deepEqual((await app('crush').sessions(after())).map((s) => s.id), [id]);
  assert.equal((await app('crush').words(id, 5))[0].text, 'hunter2 please');
});

test('the environment variable of each app moves its folder', async (ctx) => {
  const h = home(ctx), now = Date.now();
  const moved: [App, string, string, string][] = [['droid', 'FACTORY_HOME_OVERRIDE', '.factory', ''], ['droid', 'FACTORY_SESSIONS_HOME', '.factory', ''], ['qwen', 'QWEN_HOME', '.qwen', '.qwen'], ['qwen', 'QWEN_RUNTIME_DIR', '.qwen', '.qwen'],
    ['kimi', 'KIMI_CODE_HOME', '.kimi-code', '.kimi-code'], ['kiro', 'KIRO_HOME', '.kiro', '.kiro'], ['cline', 'CLINE_DIR', '.cline', '.cline'], ['cline', 'CLINE_DATA_DIR', '.cline', join('.cline', 'data')]];
  for (const [i, [name, key, folder, value]] of moved.entries()) {
    const real = process.env.HOME!, away = h.at(`away-${i}`);
    mkdirSync(away); make[name]({ ...h, at: (...p) => (p[0] === folder ? join(away, ...p) : h.at(...p)) }, 1, 'done', now);
    assert.equal(statSync(join(away, folder)).isDirectory(), true);
    assert.deepEqual(await app(name).sessions(after()), [], key);
    process.env[key] = join(away, value);
    assert.equal((await app(name).sessions(after())).length, 1, key);
    delete process.env[key]; assert.equal(process.env.HOME, real);
  }
});

test('Zed: its two stores get no files beside them once it is closed', unpacks, async (ctx) => {
  const h = home(ctx), id = make.zed(h, 1, 'done', Date.now()), [db] = stores.get(h)!.values(), list = h.db(join(dirname(dirname(zedPath(h))), 'db', '0-stable', 'db.sqlite'), `CREATE TABLE sidebar_threads (thread_id BLOB PRIMARY KEY, session_id TEXT, archived INTEGER DEFAULT 0, title_override TEXT); INSERT INTO sidebar_threads VALUES (x'01', '${id}', 0, 'its name')`);
  for (const one of [db, list]) { one.exec('PRAGMA journal_mode = WAL'); one.close(); }
  const names = () => (readdirSync(h.root, { recursive: true }) as string[]).sort(), before = names();
  assert.equal((await app('zed').sessions(after()))[0].title, 'its name'); await app('zed').words(id, 5); assert.deepEqual(names(), before);
});

test('Cline: a file its store names somewhere else is not read', async (ctx) => {
  const h = home(ctx), id = make.cline(h, 1, 'works', Date.now()), [db] = stores.get(h)!.values(), own = h.at('.cline', 'data', 'sessions', id, `${id}.messages.json`), other = h.at('work', 'x.messages.json');
  assert.equal((await app('cline').words(id, 5)).length, 2);
  writeFileSync(other, readFileSync(own)); utimesSync(other, new Date(), new Date(Date.now() + 3_600_000)); db.prepare('UPDATE sessions SET messages_path = ?').run(other);
  const [s] = await app('cline').sessions(after()); assert.deepEqual([s.status, s.doing, s.updatedAt < Date.now() + 60_000, await app('cline').words(id, 5)], ['running', undefined, true, []]);
});

test('Cline, Kimi Code, Qwen Code: a number that another program has now keeps nothing at work', { skip: process.platform === 'win32' && 'the stand-in for ps is a shell script' }, async (ctx) => {
  const h = home(ctx), then = Date.now() - 10 * 60_000, one = async (name: App) => (await app(name).sessions(after()))[0].status, path = process.env.PATH, real = performance.now.bind(performance); let later = 0;
  ctx.mock.method(performance, 'now', () => real() + later); make.cline(h, 1, 'asks', then); [...stores.get(h)!.values()][0].prepare('UPDATE sessions SET updated_at = ?').run(iso(then));
  const kimi = make.kimi(h, 1, 'asks', then), qwen = make.qwen(h, 1, 'works', then), dir = dirname(all(h.root).find((f) => f.includes(kimi) && f.endsWith('state.json'))!);
  put(join(dir, 'presence', '1-a.json'), [{ version: 1, pid: process.pid }], then); put(join(h.at('.qwen', 'projects', '-work-shop', 'chats'), `${qwen}.runtime.json`), [{ schema_version: 1, pid: process.pid }], then);
  const how = () => Promise.all((['cline', 'kimi', 'qwen'] as const).map(one)); assert.deepEqual(await how(), ['waiting', 'waiting', 'running']);
  mkdirSync(h.at('bin')); writeFileSync(h.at('bin', 'ps'), `#!/bin/sh\necho "${process.pid} ${new Date(Date.now() - 60_000).toString().replace(/^(\w+ \w+ \d+) (\d+) ([\d:]+).*/, '$1 $3 $2')}"\n`); chmodSync(h.at('bin', 'ps'), 0o755);
  process.env.PATH = `${h.at('bin')}${delimiter}${path}`; later = 11_000; assert.deepEqual(await how(), ['idle', 'idle', 'idle']);
  for (const name of ['cline', 'kimi', 'qwen'] as const) { const [s] = await app(name).sessions(after()); assert.deepEqual([s.unended, s.cut], [true, true], name); }
  assert.equal((await app('kimi').sessions(after()) as { pid?: number }[])[0].pid, undefined);
});

for (const name of FILES) test(`${app(name).label}: when what was read does not reach the beginning and says nothing of it, the turn goes on`, async (ctx) => {
  const h = home(ctx), now = Date.now(), id = make[name](h, 1, 'works', now), file = all(h.root).find((f) => f.includes(id) && f.endsWith('.jsonl'))!, one = async () => { const [s] = await app(name).sessions(after()); return [s?.status, s?.unended]; };
  // The end of a turn can be one line that is longer than that. Which one it is cannot be told.
  appendFileSync(file, `${JSON.stringify({ type: 'something.new', payload: { type: 'something_new' }, text: 'hunter2 '.repeat(270_000) })}\n`); assert.deepEqual(await one(), ['running', undefined]);
  // When it is silent for long it counts as over, and nothing says so.
  const old = new Date(now - 45 * 60_000), cut = async () => (await app(name).sessions(after()))[0].cut; utimesSync(file, old, old); assert.deepEqual([await one(), await cut()], [['idle', true], undefined]);
  // An end that the app writes down is one, until half a line comes after it.
  rmSync(file); make[name](h, 1, 'done', now); const whole = readFileSync(file, 'utf8'); if (name === 'qwen') appendFileSync(file, `${JSON.stringify({ type: 'system', subtype: 'turn_result', systemPayload: { state: 'done' } })}\n`);
  assert.deepEqual([await one(), await cut()], [['idle', undefined], undefined]); appendFileSync(file, '{"type":"us'); assert.deepEqual([await one(), await cut()], [['idle', true], undefined]);
  // Nothing in it is known here: a later version, say.
  writeFileSync(file, `${name === 'qwen' ? JSON.stringify({ type: 'something.old', cwd: h.work }) : whole.split('\n')[0]}\n{"type":"something.new"}\n`); assert.deepEqual((await one())[1], true);
});

test('a time that is none costs only the session that has it', async (ctx) => {
  const h = home(ctx), now = Date.now(); for (const name of ['crush', 'goose', 'kimi'] as const) { make[name](h, 1, 'done', now); make[name](h, 2, 'done', now - 1000); }
  const crush = [...stores.get(h)!].find(([path]) => path.includes('.crush'))![1], goose = [...stores.get(h)!].find(([path]) => path.includes('goose'))![1], count = async (name: App) => (await app(name).sessions(after())).length;
  // (More than SQLite's reader gives as a number, and more than a date can be made of.)
  for (const none of ['9000000000000000000', '8700000000000000']) { crush.exec(`UPDATE sessions SET created_at = ${none} WHERE id = '${uuid(2)}'`); assert.equal(await count('crush'), 2, none); crush.exec(`UPDATE sessions SET updated_at = ${none} WHERE id = '${uuid(2)}'`); assert.equal(await count('crush'), 1, none); crush.exec(`UPDATE sessions SET updated_at = ${Math.floor(now / 1000)}`); }
  goose.exec("UPDATE messages SET created_timestamp = 9000000000000000000 WHERE session_id = '20261224_2'"); assert.deepEqual((await app('goose').words('20261224_2', 5)).map((w) => w.text), ['hunter2 please', 'hunter2 done']);
  const state = all(h.root).find((f) => f.includes(`session_${uuid(2)}`) && f.endsWith('state.json'))!; writeFileSync(state, JSON.stringify({ ...JSON.parse(readFileSync(state, 'utf8')), createdAt: 1e17 })); assert.equal(await count('kimi'), 2);
});

for (const name of ['cline', 'goose', 'crush'] as const) test(`${app(name).label}: a turn that was silent for long did not finish, and nothing says that it is over`, async (ctx) => {
  const h = home(ctx), old = Date.now() - 45 * 60_000, ids = [make[name](h, 1, 'works', old), make[name](h, 2, 'done', old)];
  const all = await app(name).sessions(after()), [one, two] = ids.map((id) => all.find((s) => s.id === id)!); assert.deepEqual([one.status, one.unended, one.cut, two.status, two.cut], ['idle', true, true, 'idle', undefined]);
});

for (const name of ['kimi', 'droid', 'qwen', 'kiro'] as const) test(`${app(name).label}: a turn that you stopped did not finish, and is over`, async (ctx) => {
  const h = home(ctx), now = Date.now(), how = async (id: string) => { const s = (await app(name).sessions(after())).find((one) => one.id === id)!; return [s.status, s.unended, s.cut]; }, one = make[name](h, 1, 'done', now), two = make[name](h, 2, 'works', now), file = all(h.root).find((f) => f.includes(two) && f.endsWith('.jsonl'))!;
  const ends = { kimi: [{ type: 'turn.cancel', agentId: 'main', time: now }, { type: 'turn.ended', agentId: 'main', turnId: 0, reason: 'cancelled', time: now }], droid: [{ type: 'agent_turn_outcome', turnId: 'm', reason: 'cancelled' }],
    qwen: [{ uuid: 'u', sessionId: uuid(2), timestamp: iso(now), type: 'system', cwd: h.work, subtype: 'turn_result', systemPayload: { state: 'cancelled' } }], kiro: [{ id: 'x', timestamp: iso(now), payload: { type: 'turn_end', stopReason: 'cancelled', executionId: 'e', turnId: 'u' } }] }[name];
  appendFileSync(file, ends.map((l) => `${JSON.stringify(l)}\n`).join('')); assert.deepEqual([(await how(one))[2], await how(two)], [undefined, ['idle', undefined, true]]);
});

test('Cline, Goose, Crush and Zed: a turn that you stopped did not finish, and is over', { skip: !zstd && 'this Node cannot unpack a thread' }, async (ctx) => {
  const h = home(ctx), now = Date.now(), how = async (name: App, id: string) => { const s = (await app(name).sessions(after())).find((one) => one.id === id)!; return [s.status, s.unended, s.cut]; }, db = (part: string) => [...stores.get(h)!].find(([path]) => path.includes(part))![1], stopped = ['idle', undefined, true];
  const cline = make.cline(h, 1, 'works', now); db('sessions.db').prepare("UPDATE sessions SET status = 'cancelled' WHERE session_id = ?").run(cline); assert.deepEqual(await how('cline', cline), stopped);
  const crush = make.crush(h, 1, 'works', now); db('crush.db').prepare("UPDATE messages SET parts = ? WHERE role = 'assistant'").run(JSON.stringify([{ type: 'finish', data: { reason: 'canceled', time: 1 } }])); assert.deepEqual(await how('crush', crush), stopped);
  const goose = make.goose(h, 1, 'works', now), store = [...stores.get(h)!].find(([path]) => path.includes('goose'))![1], say = (role: string, content: object[]) => store.prepare("INSERT INTO messages (session_id, role, content_json, created_timestamp, metadata_json) VALUES (?, ?, ?, ?, '{\"userVisible\":true}')").run(goose, role, JSON.stringify(content), Math.floor(now / 1000));
  say('user', [{ type: 'toolResponse', id: 't1', toolResult: { status: 'error', error: 'Interrupted by the user to make a correction' } }]); assert.deepEqual(await how('goose', goose), stopped); say('assistant', [{ type: 'text', text: 'hunter2 what now' }]); assert.deepEqual(await how('goose', goose), stopped);
  // The next turn is another one.
  say('user', [{ type: 'text', text: 'More' }]); say('assistant', [{ type: 'text', text: 'Done' }]); assert.deepEqual((await how('goose', goose))[2], undefined);
  const zed = make.zed(h, 1, 'works', now), threads = [...stores.get(h)!].find(([path]) => path.includes('threads'))![1], result = { tool_use_id: 't1', tool_name: 'terminal', is_error: true, content: [{ Text: 'Tool canceled by user' }], output: null };
  const step = { Agent: { content: [{ ToolUse: { id: 't1', name: 'terminal', raw_input: '', input: { type: 'json', value: { command: COMMAND } }, is_input_complete: true } }], tool_results: { t1: result } } };
  threads.prepare('UPDATE threads SET data = ?').run(zstd!(Buffer.from(JSON.stringify({ title: 'x', messages: [{ User: { id: uuid(1), content: [{ Text: 'hunter2' }] } }, step], updated_at: iso(now), version: '0.3.0' })))); assert.deepEqual(await how('zed', zed), stopped);
});

test('Goose: its many long messages are read again only when its store was written since', async (ctx) => {
  const h = home(ctx), id = make.goose(h, 1, 'works', Date.now()), [path, db] = [...stores.get(h)!].find(([path]) => path.includes('goose'))!, how = async () => (await app('goose').sessions(after())).find((s) => s.id === id)!.status, then = new Date(Math.floor(Date.now() / 1000) * 1000 - 5000);
  db.close(); utimesSync(path, then, then); assert.equal(await how(), 'running');
  writeFileSync(path, Buffer.from(readFileSync(path, 'latin1').replace('"type":"toolRequest"', '"type":"toolRequesX"'), 'latin1')); utimesSync(path, then, then); assert.equal(await how(), 'running');
  utimesSync(path, new Date(), new Date()); assert.equal(await how(), 'idle');
});

const clock = (ctx: TestContext) => { let later = 0; const real = performance.now.bind(performance); ctx.mock.method(performance, 'now', () => real() + later); return () => { later += 11_000; }; };
for (const [name, runs] of [['goose', '/Applications/Goose.app/Contents/Resources/bin/goosed agent'], ['crush', '/opt/bin/crush --yolo'], ['droid', '/x/.local/bin/droid'], ['kiro', '/x/bin/kiro-cli chat']] as const) test(`${app(name).label}: nobody waits for you in an app that does not run, and where that is not known a question stays open`, { skip: process.platform === 'win32' && 'there is no such list of programs there' }, async (ctx) => {
  const h = home(ctx), now = Date.now(), next = clock(ctx), ids = [make[name](h, 1, 'asks', now - 5 * 60_000), make[name](h, 2, 'asks', now - 31 * 60_000), make[name](h, 3, 'works', now - 5 * 60_000), make[name](h, 4, 'asks', now), make[name](h, 5, 'done', now - 5 * 60_000)];
  const how = async () => { next(); const all = await app(name).sessions(after()); return ids.map((id) => { const s = all.find((one) => one.id === id)!; return [s.status, s.unended, s.cut, s.shut]; }); }; ctx.after(() => running(...ALL));
  const shut = ['idle', true, true, true], asks = ['waiting', undefined, undefined, undefined], works = ['running', undefined, undefined, undefined];
  running('/usr/bin/vim', runs); const there = (await how()).slice(0, 4); assert.deepEqual(there, [asks, asks, works, asks]);
  // (What wrote something a moment ago is not asked about.)
  running('/usr/bin/vim', '/x/bin/android-studio', '/x/bin/mongoose-server', `/bin/zsh -c ${runs}`, `tmux new-session ${runs}`, `-bash ${runs}`); assert.deepEqual((await how()).slice(0, 4), [shut, shut, shut, asks]);
  // No list of programs.
  process.env.OPENWORLD_TERMINALS = '0'; assert.deepEqual((await how()).slice(0, 4), [asks, asks, works, asks]); assert.equal((await how())[4][3], undefined);
});

test('Qwen Code and Kimi Code: a question of one that does not say which program has it stays open', async (ctx) => {
  const h = home(ctx), now = Date.now(); for (const name of ['qwen', 'kimi'] as const) { make[name](h, 1, 'asks', now - 5 * 60_000); make[name](h, 2, 'asks', now - 31 * 60_000); assert.deepEqual((await app(name).sessions(after())).sort((a, b) => b.updatedAt - a.updatedAt).map((s) => [s.status, s.unended, s.cut, s.shut]), [['waiting', undefined, undefined, undefined], ['waiting', undefined, undefined, undefined]], name); }
});

test('Droid: a copy of a session under another name is no second one, and its name is told nobody', async (ctx) => {
  const h = home(ctx), now = Date.now(), one = make.droid(h, 1, 'done', now), file = all(h.root).find((f) => f.endsWith(`${one}.jsonl`))!, text = readFileSync(file, 'utf8');
  writeFileSync(file.replace(one, 'Client Job - January'), text); writeFileSync(file.replace(one, 'client-job-january'), text); writeFileSync(file.replace(one, 'Client Job - May'), text.slice(0, 40));
  const { found, broken } = await app('droid').read!(after()); assert.deepEqual([found.map((s) => s.id), broken], [[one], []]);
});

test('of a whole folder of sessions that was copied there is one of each, the one that was used last', async (ctx) => {
  const h = home(ctx), now = Date.now(), one = make.droid(h, 1, 'done', now), file = all(h.root).find((f) => f.endsWith(`${one}.jsonl`))!, copy = join(dirname(dirname(file)), '-work-copy', `${one}.jsonl`);
  mkdirSync(dirname(copy), { recursive: true }); writeFileSync(copy, readFileSync(file, 'utf8')); const old = (now - 3600_000) / 1000; utimesSync(copy, old, old);
  const { freshSessions, isMet } = await import('./local-sessions.ts'), { found, unsure } = await freshSessions(), its = found.filter((s) => s.app === 'droid');
  assert.deepEqual([its.map((s) => s.id), its[0].updatedAt > now - 60_000, unsure.filter((u) => u.startsWith('droid'))], [[one], true, []]);
  // What cannot be read is named by its file. A page is told of it only when it can know that one.
  const text = readFileSync(file, 'utf8'); writeFileSync(file, text.slice(0, 40)); for (const name of ['client-job-january', 't12-january']) writeFileSync(file.replace(one, name), text.slice(0, 40)); rmSync(copy);
  const now2 = (await freshSessions()).unsure.filter((u) => u.startsWith('droid:')); assert.deepEqual([now2.sort(), now2.filter(isMet)], [[`droid:${one}`, 'droid:client-job-january', 'droid:t12-january'].sort(), [`droid:${one}`]]);
});

test('Kimi Code, Kiro and Droid: a session whose own file is cut off is there and could not be read', async (ctx) => {
  const h = home(ctx), now = Date.now();
  for (const [name, own] of [['kimi', 'state.json'], ['kiro', 'session.json'], ['droid', '.jsonl']] as const) {
    const ids = [make[name](h, 1, 'done', now), make[name](h, 2, 'done', now)], file = all(h.root).find((f) => f.includes(ids[0]) && f.endsWith(own))!, text = readFileSync(file, 'utf8'); writeFileSync(file, text.slice(0, 40));
    const { found, broken } = await app(name).read!(after()); assert.deepEqual([found.map((s) => s.id), broken], [[ids[1]], [ids[0]]], name); assert.deepEqual((await app(name).sessions(after())).map((s) => s.id), [ids[1]]);
    writeFileSync(file, text); assert.deepEqual((await app(name).read!(after())).broken, []);
  }
});

test('Goose and Zed: words that a tool gave back, or complained with, are not the app saying that you stopped it', { skip: !zstd && 'this Node cannot unpack a thread' }, async (ctx) => {
  const h = home(ctx), now = Date.now(), how = async (name: App) => (await app(name).sessions(after()))[0].cut, goose = make.goose(h, 1, 'works', now), store = [...stores.get(h)!].find(([path]) => path.includes('goose'))![1], quote = 'Interrupted by the user to make a correction';
  const gives = (toolResult: object) => { store.exec("DELETE FROM messages WHERE role = 'user' AND content_json LIKE '%toolResponse%'"); store.prepare("INSERT INTO messages (session_id, role, content_json, created_timestamp, metadata_json) VALUES (?, 'user', ?, ?, '{\"userVisible\":true}')").run(goose, JSON.stringify([{ type: 'toolResponse', id: 't1', toolResult }]), Math.floor(now / 1000)); };
  gives({ status: 'success', value: { content: [{ type: 'text', text: quote }] } }); assert.equal(await how('goose'), undefined); gives({ status: 'error', error: `grep found: ${quote}` }); assert.equal(await how('goose'), undefined);
  gives({ status: 'error', error: `-32603: ${quote}` }); assert.equal(await how('goose'), true);
  make.zed(h, 1, 'works', now); const threads = [...stores.get(h)!].find(([path]) => path.includes('threads'))![1];
  const zed = (is_error: boolean, ...content: object[]) => threads.prepare('UPDATE threads SET data = ?, updated_at = ?').run(zstd!(Buffer.from(JSON.stringify({ title: 'x', messages: [{ User: { id: uuid(1), content: [{ Text: 'hunter2' }] } }, { Agent: { content: [{ ToolUse: { id: 't1', name: 'terminal', input: { type: 'json', value: { command: COMMAND } } } }], tool_results: { t1: { tool_use_id: 't1', is_error, content } } } }], updated_at: iso(now), version: '0.3.0' }))), iso(now - threads.prepare('SELECT 1').all().length - content.length * 7 - Number(is_error)));
  zed(true, { Text: 'the log says: Tool canceled by user' }); assert.equal(await how('zed'), undefined); zed(true, { Text: 'Tool canceled by user' }); assert.equal(await how('zed'), true); zed(false, { Text: 'Tool canceled by user' }); assert.equal(await how('zed'), undefined);
});
