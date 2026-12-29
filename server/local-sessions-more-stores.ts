// Four agents that keep their sessions in a SQLite store:
//   Zed's own agent   <Zed's data folder>/threads/threads.db, each thread in one compressed piece (Zed 1.34)
//   Goose             <Goose's data folder>/sessions/sessions.db (goose 1.64.0)
//   Crush             .crush/crush.db in each project, and one list of those projects (crush 1.1.0)
//   Cline             ~/.cline/data/db/sessions.db, of its command and its editor extension (cline 3.0.77)
// Read-only, and only when a store was written since the last time. None of them is a promised interface: a store that is
// there and is not as it is known here is one that could not be read.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join } from 'node:path';
import { setImmediate as others } from 'node:timers/promises';
import { promisify } from 'node:util';
import type { DatabaseSync } from 'node:sqlite';
import { toolStep } from '../shared/steps.ts';
import { bornAt, isStill } from './agent-processes.ts';
import { inStoreAt, isIn } from './app-stores.ts';
import { cached, remembered, stampOf } from './last-lines.ts';
import { goneApp, settle, type State } from './local-sessions-more-files.ts';
import { isTime, SILENT, STOPPED, type Reader, type Said, type SeenSession, type Words } from './session-types.ts';

const ID = /^[\w-]{8,64}$/;
const gone = (e: unknown) => ['ENOENT', 'ENOTDIR'].includes((e as NodeJS.ErrnoException).code ?? '');
const touched = (file: string) => { try { return statSync(file).mtimeMs; } catch (e) { if (gone(e)) return 0; throw e; } };
/** When a store was last written. While its app is open, that is in the file beside it. */
const written = (path: string) => Math.max(touched(path), touched(`${path}-wal`));
/** What it looks like: another answer when it was written, or replaced. */
const stamp = (path: string) => `${stampOf(path)} ${stampOf(`${path}-wal`)}`;

/** Something out of a store, or `none` when there is none or this Node cannot read one. */
const read = async <T>(path: string, ask: (db: DatabaseSync) => T, none: T): Promise<T> => await inStoreAt(path, (db) => ({ it: ask(db) })).then((found) => (found ? found.it : none));
/** The names of the columns a table has: a store of an earlier version has fewer. */
const columns = (db: DatabaseSync, table: string) => new Set((db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name));
const json = (text: unknown): any => { try { return JSON.parse(String(text ?? 'null')); } catch { return null; } };
const input = (text: unknown): Record<string, unknown> => { const v = typeof text === 'string' ? json(text) : text; return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; };
/** A whole number of seconds or of milliseconds since 1970, in milliseconds. 0 for one that is no time. */
const ms = (n: unknown) => { const v = Number(n) || 0, at = v > 1e11 ? v : v * 1000; return isTime(at) ? at : 0; };
const iso = (at: number) => new Date(at || 0).toISOString();

type Status = SeenSession['status'];
/** An answer in words, in an app that does not write down that a turn is over: most likely it is. */
const WORDED: State = { status: 'idle', unended: true };
const CUT: State = { status: 'idle', unended: true, cut: true };
/** You ended it, and the app says so. */
const ENDED: State = { status: 'idle', cut: true };

// ---------- Zed's own agent ----------

/** Zed's data folder (crates/paths/src/paths.rs). The preview and nightly builds use the same one. `zed --user-data-dir` moves it, and that is not known here. */
function zedRoot(): string {
  if (process.platform === 'darwin') return join(homedir(), 'Library', 'Application Support', 'Zed');
  if (process.platform === 'win32') return join(process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'Zed');
  const xdg = process.env.XDG_DATA_HOME ?? '';
  return join(process.env.FLATPAK_XDG_DATA_HOME || (isAbsolute(xdg) ? xdg : join(homedir(), '.local', 'share')), 'zed');
}
const zedStore = () => join(zedRoot(), 'threads', 'threads.db');
/** A larger thread is not unpacked. And no more than this of one is read for a look at its last message: that takes some ten milliseconds, in which the server does nothing else. */
const ZED_MOST = 64_000_000, ZED_LOOK = 4_000_000;
type Unpack = (data: Uint8Array, options: { maxOutputLength: number }) => Promise<Buffer>;
/** Node 22.15 and up can unpack what Zed writes. An older one cannot, and then none of Zed's threads can be read. */
const unpacker = async (): Promise<Unpack | null> => { const { zstdDecompress } = (await import('node:zlib')) as unknown as { zstdDecompress?: Parameters<typeof promisify>[0] }; return zstdDecompress ? promisify(zstdDecompress) as Unpack : null; };
/** One thread, or with `end` as much of it as says how it stands. The store is open only to take it out: it is unpacked after that, beside whatever else the server does. */
async function zedThread(id: string, unpack: Unpack, end = false): Promise<any> {
  const row = await read(zedStore(), (db) => db.prepare('SELECT data_type AS kind, CASE WHEN length(data) <= ? THEN data END AS data FROM threads WHERE id = ?').get(ZED_MOST, id), undefined) as { kind: string; data: Uint8Array | null } | undefined;
  if (!row?.data || !['zstd', 'json'].includes(row.kind)) return null;
  try { const whole = row.kind === 'zstd' ? await unpack(row.data, { maxOutputLength: ZED_MOST }) : Buffer.from(row.data); return JSON.parse(end ? zedEnd(whole) : whole.toString('utf8')); } catch { return null; }
}
/**
 * A thread with only the last of its messages, when it is a long one. Zed writes its fields in one order, the messages and then
 * `updated_at` (DbThread in db.rs), and in a text a quote has a "\" in front: these words are none that somebody wrote. '' when it is not so.
 */
function zedEnd(whole: Buffer): string {
  if (whole.length <= ZED_LOOK) return whole.toString('utf8');
  const tail = whole.subarray(-ZED_LOOK), end = tail.lastIndexOf('],"updated_at":'), resumes = end - '"Resume"'.length;
  const last = end < 0 ? -1 : tail.lastIndexOf('"Resume"', end) === resumes ? resumes : Math.max(...['User', 'Agent', 'Compaction'].map((kind) => tail.lastIndexOf(`{"${kind}":`, end)));
  return last < 0 ? '' : `{"messages":[${tail.toString('utf8', last)}`;
}
/** Zed's names for its tools that shared/steps.ts knows by another. */
const ZED_TOOLS: Record<string, string> = { terminal: 'Bash', find_path: 'Glob', list_directory: 'LS', search_web: 'WebSearch', create_thread: 'Agent' };
/**
 * How a thread stands by its last message. Zed writes a message down when it is whole, and not that it waits for you or that
 * it failed. Yours at the end: the answer is on its way. The agent's with what its tools gave back: the next one is.
 */
const textIn = (piece: any): unknown => (typeof piece === 'string' ? piece : piece?.Text ?? piece?.text);
function zedState(thread: any): State {
  const last = Array.isArray(thread?.messages) ? thread.messages.at(-1) : null;
  if (last === 'Resume' || last?.User) return { status: 'running' };
  const results: any[] = Object.values(last?.Agent?.tool_results ?? {});
  if (!results.length) return last ? WORDED : { status: 'idle' };
  // (Zed gives each tool that was running this for a result, and nothing else in it. What a tool gave back can have the same words in it.)
  if (results.some((r) => r?.is_error && [r.content].flat().length === 1 && textIn([r.content].flat()[0]) === 'Tool canceled by user')) return ENDED;
  const call = (last.Agent.content ?? []).filter((c: any) => c?.ToolUse).at(-1)?.ToolUse;
  // (What a tool was given is in a wrapper since 2026, and was as it is before that.)
  const given = call?.input?.type === 'json' && 'value' in call.input ? call.input.value : call?.input;
  return { status: 'running', ...(call ? { doing: toolStep(ZED_TOOLS[call.name] ?? String(call.name), input(given)) } : {}) };
}
interface ZedRow { id: string; title: string; at: string; began: string | null; dirs: string | null; places: string | null; size: number }
/** `state` null: the thread is too large to be looked at, or is not as it is known here. */
interface ZedSays { state: State | null; model: string | null }
/** For so long after it was last written, one that says nothing is taken to be at work. It is not said to be finished before that. */
const ZED_MUTE = 120_000;
const zedSeen = remembered<{ key: string; says: Promise<ZedSays> }>();
/** What a thread says, looked up once for each time it was written, also when two ask at the same time. */
function zedSays(r: ZedRow, key: string, unpack: Unpack): Promise<ZedSays> {
  const says = zedThread(r.id, unpack, true).then((thread) => ({ state: thread && zedState(thread), model: typeof thread?.model?.model === 'string' ? thread.model.model : null }));
  zedSeen.set(r.id, { key, says });
  // (The store was busy: the next time looks again.)
  says.catch(() => { if (zedSeen.get(r.id)?.says === says) zedSeen.delete(r.id); });
  return says;
}
interface ZedListed { away: boolean; asked: number; title: string }
let zedListed = { key: '', list: new Map<string, ZedListed>() };
/**
 * What Zed's own list says of its threads, which is in another store: which were put away, which you gave a name, and when you last sent something.
 * (The thread itself has only the time of the agent's last message.) While that cannot be read, it is what it was.
 */
async function zedList(): Promise<Map<string, ZedListed>> {
  const stores = ['stable', 'preview', 'nightly'].map((channel) => join(zedRoot(), 'db', `0-${channel}`, 'db.sqlite'));
  try {
    const key = stores.map(stamp).join();
    if (key === zedListed.key) return zedListed.list;
    const list = new Map<string, ZedListed>();
    for (const store of stores) for (const r of await read(store, (db) => {
      const has = columns(db, 'sidebar_threads');
      return has.has('session_id') ? db.prepare(`SELECT session_id AS id, ${has.has('archived') ? 'archived' : '0'} AS away, ${has.has('interacted_at') ? 'interacted_at' : 'NULL'} AS asked,
        ${has.has('title_override') ? 'title_override' : 'NULL'} AS title FROM sidebar_threads WHERE session_id IS NOT NULL`).all() : [];
    }, []) as { id: string; away: number | null; asked: string | null; title: string | null }[]) list.set(r.id, { away: !!r.away, asked: Date.parse(r.asked ?? '') || 0, title: r.title ?? '' });
    zedListed = { key, list };
  } catch { /* Busy: the last one will do. */ }
  return zedListed.list;
}

let zedRows = { key: '', rows: [] as ZedRow[] };
/** So many of the threads that are over are looked into each time, for their model. */
const ZED_OVER = 10;
export const zedSessions: Reader = async (after) => {
  const path = zedStore(), unpack = await unpacker();
  if (!unpack || written(path) <= after) return [];
  const list = await zedList(), asked = JSON.stringify([...list].filter(([, t]) => t.asked > after && !t.away).map(([id]) => id));
  // (By the minute: `after` moves on all the time.)
  const key = `${path} ${stamp(path)} ${Math.floor(after / 60_000)} ${asked}`;
  if (zedRows.key !== key) zedRows = { key, rows: await read(path, (db) => {
    const has = columns(db, 'threads');
    // (An agent that another one called is a helper of it.)
    const or = (name: string) => (has.has(name) ? name : 'NULL');
    return db.prepare(`SELECT id, summary AS title, updated_at AS at, ${or('created_at')} AS began, ${or('folder_paths')} AS dirs, ${or('folder_paths_order')} AS places, length(data) AS size
      FROM threads WHERE (updated_at > ? OR id IN (SELECT value FROM json_each(?))) ${has.has('parent_id') ? 'AND parent_id IS NULL' : ''}
      ORDER BY updated_at DESC LIMIT 60`).all(iso(after).slice(0, 19), asked) as unknown as ZedRow[];
  }, []) };
  const found: SeenSession[] = [], now = Date.now();
  let places = ZED_OVER;
  for (const r of zedRows.rows) {
    const listed = list.get(r.id), updatedAt = Math.max(Date.parse(r.at) || 0, listed?.asked ?? 0), dir = firstPlace(r.dirs, r.places);
    if (!ID.test(r.id) || !(updatedAt > after) || !dir || listed?.away) continue;
    const old = zedSeen.get(r.id), its = `${r.at} ${r.size}`;
    let says = old?.key === its ? await old.says : null;
    // One after the other, with room for everything else in between. One that is silent for long is over whatever it says: when
    // there are many of those, the next times go on with them.
    if (!says && (updatedAt > now - SILENT || places-- > 0)) { says = await zedSays(r, its, unpack); await others(); }
    found.push({ id: r.id, dir, label: 'Zed', title: listed?.title || r.title || 'Zed thread', model: says?.model ?? null, ...settle(says?.state ?? (says && updatedAt > now - ZED_MUTE ? { status: 'running' } : WORDED), updatedAt, false),
      startedAt: iso(Date.parse(r.began ?? r.at) || updatedAt), updatedAt, href: null });
    if (found.length === 40) break;
  }
  return found;
};
/** The first folder of a window. Zed keeps them in the order of the alphabet, and beside that the place each one had. */
function firstPlace(dirs: string | null, places: string | null): string {
  const all = (dirs ?? '').split('\n').filter(Boolean), order = (places ?? '').split(',').map(Number);
  const first = all[order.length === all.length ? order.indexOf(0) : 0] ?? all[0] ?? '';
  return isAbsolute(first) ? first : '';
}
export const zedWords: Words = async (id, limit) => {
  const unpack = await unpacker();
  if (!unpack || !ID.test(id) || !(limit > 0)) return [];
  const thread = await zedThread(id, unpack), said: Said[] = [];
  for (const m of Array.isArray(thread?.messages) ? thread.messages : []) {
    const parts: any[] = (m?.User ?? m?.Agent)?.content ?? [], text = parts.map((p) => (typeof p?.Text === 'string' ? p.Text : '')).filter(Boolean).join('\n').trim();
    if (text) said.push({ from: m.User ? 'you' : 'agent', text, at: null });
  }
  return said.slice(-limit);
};

// ---------- Goose ----------

/** Goose's data folder (crates/goose/src/config/paths.rs): the same on macOS and Linux. */
function gooseRoot(): string {
  const root = process.env.GOOSE_PATH_ROOT ?? '', xdg = process.env.XDG_DATA_HOME ?? '';
  if (isAbsolute(root)) return join(root, 'data');
  return process.platform === 'win32' ? join(process.env.APPDATA || join(homedir(), 'AppData', 'Roaming'), 'Block', 'goose', 'data') : join(isAbsolute(xdg) ? xdg : join(homedir(), '.local', 'share'), 'goose');
}
const gooseStore = () => join(gooseRoot(), 'sessions', 'sessions.db');
/** SQLite's own time of day, which is that of Greenwich. */
const utc = (at: unknown) => { const text = String(at ?? ''); return Date.parse(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?:\.\d+)?$/.test(text) ? `${text.replace(' ', 'T')}Z` : text) || 0; };
const GOOSE_TOOLS: Record<string, string> = { tree: 'LS', read_image: 'Read', delegate: 'Agent' };
/** How a session stands by the messages of its last turn, the newest first. A question is written down when it is asked and again when it is answered. */
function gooseState(newestFirst: { role: string; content: string }[]): State {
  const answered = new Set<string>(), partsIn = (m?: { content: string }): any[] => { const parts = m && json(m.content); return Array.isArray(parts) ? parts : []; };
  // You ended it: Goose gives the tool that was running this for a result, and says a word itself after that.
  const [last, before] = newestFirst, ends = last?.role === 'assistant' && !partsIn(last).some((p) => p?.type === 'toolRequest') ? before : last;
  // (Its own words for it are the whole error, behind the number of that. What a tool gave back or complains of can have them in it.)
  if (partsIn(ends).some((p) => p?.type === 'toolResponse' && p.toolResult?.status === 'error' && /^(?:-?\d+: )?Interrupted by the user to make a correction\.?$/.test(String(p.toolResult.error ?? '').trim()))) return ENDED;
  let state: State | undefined;
  for (const m of newestFirst) {
    const parts: any[] = json(m.content) ?? [];
    if (!Array.isArray(parts) || !parts.length) continue;
    const is = (type: string) => parts.filter((p) => p?.type === type), asked = is('actionRequired').map((p) => p.data ?? {});
    for (const p of is('toolResponse')) answered.add(p.id);
    for (const a of asked) if (/Response$/.test(a.actionType)) answered.add(a.id);
    if (state?.status !== 'idle' && state?.status !== 'failed' && asked.some((a) => /^(?:toolConfirmation|elicitation)$/.test(a.actionType) && !answered.has(a.id))) return { status: 'waiting' };
    const calls = is('toolRequest'), call = calls.at(-1)?.toolCall?.value;
    if (m.role === 'assistant' && !asked.length) state ??= is('error').length ? { status: 'failed' } : calls.length ? { status: 'running' } : { ...WORDED };
    else state ??= { status: 'running' };
    if (state.status !== 'running') return state;
    if (call) return { ...state, doing: state.doing ?? toolStep(GOOSE_TOOLS[String(call.name).replace(/^.*__/, '')] ?? String(call.name), input(call.arguments)) };
    // Something you said began this turn.
    if (m.role === 'user' && !is('toolResponse').length && !asked.length) return state;
  }
  return state ?? { status: 'idle' };
}
/** goose://resume/<id> opens one session in Goose's desktop app (ui/desktop/src/main.ts, since 1.40). The command has the same sessions and no app to open. */
const gooseLink = (id: string) => (process.platform === 'darwin' && ['/Applications', join(homedir(), 'Applications')].some((dir) => existsSync(join(dir, 'Goose.app'))) ? `goose://resume/${id}` : null);

/** Its command, its desktop app and the server that is in there. (Not by who has its store open: all sessions are in one, and what keeps it open can let go of it.) */
const GOOSE = /\bgoosed?\b/i;
/** How each session stood, for as long as the store and the changes beside it are the same: many long messages are read for that. */
let gooseKnown = { of: '', states: new Map<string, State>() };
export const gooseSessions: Reader = async (after) => {
  const path = gooseStore(), of = `${path} ${stamp(path)}`;
  if (written(path) <= after) return [];
  if (gooseKnown.of !== of) gooseKnown = { of, states: new Map() };
  const { states } = gooseKnown, stateOf = (id: string, find: () => State) => { const state = states.get(id) ?? find(); states.set(id, state); return state; };
  const rows = await read(path, (db) => {
    const has = columns(db, 'sessions'), or = (name: string, otherwise: string) => (has.has(name) ? name : otherwise);
    const rows = db.prepare(`SELECT id, working_dir AS dir, ${or('name', "''")} AS title, ${or('model_config_json', 'NULL')} AS model, created_at AS began, updated_at AS at FROM sessions
      WHERE updated_at > ? AND ${or('session_type', "'user'")} NOT IN ('sub_agent', 'hidden') AND ${or('archived_at', 'NULL')} IS NULL ORDER BY updated_at DESC LIMIT 40`)
      .all(iso(after).slice(0, 19).replace('T', ' ')) as { id: string; dir: string; title: string; model: string | null; began: string; at: string }[];
    // (What is neither for you nor for the model is a note of Goose's own.)
    const shown = columns(db, 'messages').has('metadata_json') ? "coalesce(json_extract(metadata_json, '$.userVisible'), 1) <> 0" : '1';
    const last = db.prepare(`SELECT role, content_json AS content FROM messages WHERE session_id = ? AND ${shown} ORDER BY created_timestamp DESC, id DESC LIMIT 40`);
    return rows.flatMap((r) => {
      const at = utc(r.at);
      return ID.test(r.id) && at > after && isAbsolute(r.dir ?? '') ? [{ ...r, at, state: stateOf(r.id, () => gooseState(last.all(r.id) as { role: string; content: string }[])) }] : [];
    });
  }, []), isGone = await goneApp(GOOSE, rows);
  return rows.map(({ id, dir, title, at, began, state, ...r }): SeenSession => {
    const model = json(r.model)?.model_name;
    return { id, dir, label: 'Goose', title: title || 'Goose session', model: typeof model === 'string' ? model : null, ...settle(state, at, isGone(at)), startedAt: iso(utc(began) || at), updatedAt: at, href: gooseLink(id) };
  });
};
export const gooseWords: Words = async (id, limit) => (!ID.test(id) || !(limit > 0) ? [] : read(gooseStore(), (db) => {
  const said: Said[] = [], rows = db.prepare('SELECT role, content_json AS content, metadata_json AS meta, created_timestamp * 1.0 AS at FROM messages WHERE session_id = ? ORDER BY created_timestamp DESC, id DESC LIMIT 400');
  for (const r of rows.iterate(id) as Iterable<{ role: string; content: string; meta: string | null; at: number }>) {
    const text = json(r.meta)?.userVisible === false ? '' : ((json(r.content) ?? []) as any[]).filter((p) => p?.type === 'text').map((p) => p.text).join('\n').trim();
    if (text && said.push({ from: r.role === 'user' ? 'you' : 'agent', text, at: iso(ms(r.at)) }) >= limit) break;
  }
  return said.reverse();
}, []));

// ---------- Crush ----------

/** The list of the projects Crush was used in (internal/projects/projects.go), which says where each one's store is. */
function crushProjects(): Map<string, string> {
  const share = process.env.XDG_DATA_HOME || (process.platform === 'win32' ? process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local') : join(homedir(), '.local', 'share'));
  const root = process.env.CRUSH_GLOBAL_DATA || join(share, 'crush');
  let text: string;
  try { text = readFileSync(join(root, 'projects.json'), 'utf8'); } catch (e) { if (gone(e)) return new Map(); throw e; }
  const stores = new Map<string, string>();
  // The last one used comes first. A folder inside a project shares its store: the project is the folder that has it.
  for (const p of JSON.parse(text)?.projects ?? []) {
    if (typeof p?.path !== 'string' || typeof p.data_dir !== 'string' || !isAbsolute(p.path) || !isAbsolute(p.data_dir)) continue;
    const store = join(p.data_dir, 'crush.db');
    if (!stores.has(store)) stores.set(store, basename(p.data_dir) === '.crush' ? dirname(p.data_dir) : p.path);
  }
  return stores;
}
const CRUSH_TOOLS: Record<string, string> = { sourcegraph: 'Grep', agentic_fetch: 'WebFetch', todos: 'TodoWrite', terminal: 'Bash' };
const partsOf = (text: unknown): { type?: string; data?: any }[] => { const parts = json(text); return Array.isArray(parts) ? parts : []; };
/** How a session stands: an answer that is whole says why it ended, one that is not is being written. */
function crushState(answer: { parts: string } | undefined, asked: { parts: string } | undefined, asksLater: boolean, answered: (call: string) => boolean): State {
  // (A command that you ran yourself has no answer coming.)
  if (asksLater || !answer) return { status: asked && !partsOf(asked.parts).some((p) => p.type === 'shell_command') ? 'running' : 'idle' };
  const parts = partsOf(answer.parts), why = parts.filter((p) => p.type === 'finish').at(-1)?.data?.reason, last = parts.filter((p) => p.type !== 'finish').at(-1);
  const calls = parts.filter((p) => p.type === 'tool_call');
  if (why && why !== 'tool_use') return why === 'error' ? { status: 'failed' } : STOPPED.test(String(why)) ? ENDED : { status: 'idle' };
  if (calls.some((c) => c.data?.name === 'question' && c.data.finished && !answered(String(c.data.id)))) return { status: 'waiting' };
  const call = calls.at(-1)?.data;
  return { status: 'running', doing: call ? toolStep(CRUSH_TOOLS[call.name] ?? String(call.name), input(call.input)) : last?.type === 'text' ? 'Writing an answer' : 'Thinking it over' };
}
const CRUSH = /\bcrush\b/i;
export const crushSessions: Reader = async (after) => {
  const used = [...crushProjects()].filter(([path]) => { try { return written(path) > after; } catch { return true; } }).slice(0, 40);
  const lists = await Promise.allSettled(used.map(([path, dir]) => read(path, (db) => {
    // (Times as numbers with a point: a whole one that is far too large would fail the reading of every row.)
    const rows = db.prepare(`SELECT s.id, s.title, s.created_at * 1.0 AS began, max(s.updated_at, coalesce((SELECT max(m.updated_at) FROM messages m WHERE m.session_id = s.id), 0)) * 1.0 AS at
      FROM sessions s WHERE s.parent_session_id IS NULL ORDER BY s.updated_at DESC LIMIT 20`).all() as { id: string; title: string; began: number; at: number }[];
    const last = db.prepare('SELECT rowid AS n, created_at * 1.0 AS at, parts, model FROM messages WHERE session_id = ? AND role = ? ORDER BY created_at DESC, rowid DESC LIMIT 1');
    const results = db.prepare("SELECT parts FROM messages WHERE session_id = ? AND role = 'tool' ORDER BY created_at DESC, rowid DESC LIMIT 20");
    return rows.flatMap((r) => {
      const updatedAt = ms(r.at);
      if (!ID.test(r.id) || !(updatedAt > after)) return [];
      const [answer, asked] = ['assistant', 'user'].map((role) => last.get(r.id, role) as { n: number; at: number; parts: string; model: string | null } | undefined);
      const later = !!asked && !!answer && (asked.at > answer.at || (asked.at === answer.at && asked.n > answer.n));
      const state = crushState(answer, asked, later, (call) => (results.all(r.id) as { parts: string }[]).some((m) => partsOf(m.parts).some((p) => p.data?.tool_call_id === call)));
      return [{ state, at: updatedAt, s: { id: r.id, dir, label: 'Crush', title: r.title || 'Crush session', model: answer?.model || null, startedAt: iso(ms(r.began) || updatedAt), updatedAt, href: null } }];
    });
  }, [])));
  const found = lists.flatMap((l) => (l.status === 'fulfilled' ? l.value : [])), broken = lists.find((l) => l.status === 'rejected');
  // One project that cannot be read now leaves the others.
  if (broken && !lists.some((l) => l.status === 'fulfilled')) throw (broken as PromiseRejectedResult).reason;
  const isGone = await goneApp(CRUSH, found);
  return found.map(({ s, state, at }): SeenSession => ({ ...s, ...settle(state, at, isGone(at)) })).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 40);
};
export const crushWords: Words = async (id, limit) => {
  if (!ID.test(id) || !(limit > 0)) return [];
  for (const [path] of crushProjects()) {
    const said = await read(path, (db) => {
      const out: Said[] = [], rows = db.prepare("SELECT role, parts, created_at * 1.0 AS at FROM messages WHERE session_id = ? AND role IN ('user', 'assistant') ORDER BY created_at DESC, rowid DESC LIMIT 400");
      for (const r of rows.iterate(id) as Iterable<{ role: string; parts: string; at: number }>) {
        const text = partsOf(r.parts).filter((p) => p.type === 'text' && !p.data?.hidden).map((p) => p.data?.text ?? '').join('\n').trim();
        if (text && out.push({ from: r.role === 'user' ? 'you' : 'agent', text, at: iso(ms(r.at)) }) >= limit) break;
      }
      return out.reverse();
    }, []).catch(() => []);
    if (said.length) return said;
  }
  return [];
};

// ---------- Cline ----------

/** Cline's data folder (sdk/packages/shared/src/storage/paths.ts), the same on every system. */
const clineData = () => process.env.CLINE_DATA_DIR?.trim() || join(process.env.CLINE_DIR?.trim() || join(homedir(), '.cline'), 'data');
const clineStore = () => join(process.env.CLINE_DB_DATA_DIR?.trim() || join(clineData(), 'db'), 'sessions.db');
const CLINE_TOOLS: Record<string, string> = { run_commands: 'Bash', read_files: 'Read', search_codebase: 'Grep', editor: 'Edit', apply_patch: 'ApplyPatch', fetch_web_content: 'WebFetch', spawn_agent: 'Agent' };
/** Where it keeps what was said (resolveSessionDataDir there). The store says which file it is, and one that is anywhere else is not read. */
const clineFiles = () => [process.env.CLINE_SESSION_DATA_DIR?.trim() || join(clineData(), 'sessions')];
/** What was said in a session, which is a file of its own that is written anew each time. A large one is not read for the list. */
function clineMessages(file: string | null, most: number): any[] {
  try {
    if (!file || !isAbsolute(file) || !file.endsWith('.messages.json') || !isIn(file, clineFiles()) || statSync(file).size > most) return [];
    const said = JSON.parse(readFileSync(file, 'utf8'));
    return Array.isArray(said?.messages) ? said.messages : [];
  } catch { return []; }
}
const clineStep = cached((file): string => {
  const last = clineMessages(file, 4_000_000).filter((m) => m?.role === 'assistant').at(-1), part = Array.isArray(last?.content) ? last.content.at(-1) : null;
  // (Its command takes several at once: the last one is the one to tell of.)
  const asked = input(part?.input), commands = Array.isArray(asked.commands) ? asked.commands.at(-1) : undefined, command = typeof commands === 'string' ? commands : commands?.command;
  return part?.type === 'tool_use' ? toolStep(CLINE_TOOLS[part.name] ?? String(part.name), command ? { command } : asked) : part?.type === 'text' ? 'Writing an answer' : 'Thinking it over';
});
interface ClineRow { id: string; pid: number; status: string; model: string; dir: string; prompt: string | null; title: string | null; file: string | null; began: string; at: string }
export const clineSessions: Reader = async (after) => {
  const path = clineStore();
  if (written(path) <= after) return [];
  const rows = await read(path, (db) => db.prepare(`SELECT session_id AS id, pid, status, model, cwd AS dir, prompt, json_extract(metadata_json, '$.title') AS title, messages_path AS file, started_at AS began, updated_at AS at
    FROM sessions WHERE is_subagent = 0 AND parent_session_id IS NULL ORDER BY updated_at DESC LIMIT 40`).all() as unknown as ClineRow[], []), born = await bornAt(rows.filter((r) => /^(?:running|pending)$/.test(r.status)).map((r) => r.pid));
  return rows.flatMap((r): SeenSession[] => {
    const file = r.file && isIn(r.file, clineFiles()) ? r.file : null, updatedAt = Math.max(Date.parse(r.at) || 0, file ? touched(file) : 0);
    if (!ID.test(r.id) || !(updatedAt > after) || !isAbsolute(r.dir ?? '')) return [];
    // Cline itself takes a session for dead when the process that had it is gone. "pending" is only written while it asks you. (Another program can have that number since.)
    const open = isStill(r.pid, updatedAt, born), left = !open && /^(?:running|pending)$/.test(r.status), status: Status = r.status === 'failed' ? 'failed' : open && r.status === 'running' ? 'running' : open && r.status === 'pending' ? 'waiting' : 'idle';
    return [{ id: r.id, dir: r.dir, label: 'Cline', title: r.title || r.prompt || 'Cline session', model: r.model || null,
      ...settle(left ? CUT : STOPPED.test(r.status) ? ENDED : { status, doing: status === 'running' && file ? clineStep(file) : undefined }, updatedAt, false), startedAt: iso(Date.parse(r.began) || updatedAt), updatedAt, href: null }];
  });
};
export const clineWords: Words = async (id, limit) => {
  if (!ID.test(id) || !(limit > 0)) return [];
  const file = await read(clineStore(), (db) => (db.prepare('SELECT messages_path AS file FROM sessions WHERE session_id = ?').get(id) as { file: string | null } | undefined)?.file ?? null, null);
  const said = clineMessages(file, 64_000_000).flatMap((m): Said[] => {
    const text = (typeof m?.content === 'string' ? m.content : (Array.isArray(m?.content) ? m.content : []).filter((p: any) => p?.type === 'text').map((p: any) => p.text).join('\n')).trim();
    // What you said is in a wrapper of Cline's. What it tells the agent itself in your name is not something you said.
    const yours = /^<user_input\b[^>]*>([\s\S]*)<\/user_input>/.exec(text)?.[1]?.trim() ?? (/^(?:\[SYSTEM\]|<)/.test(text) ? '' : text), words = m.role === 'user' ? yours : text;
    return words ? [{ from: m.role === 'user' ? 'you' : 'agent', text: words, at: m.ts ? iso(ms(m.ts)) : null }] : [];
  });
  return said.slice(-limit);
};
