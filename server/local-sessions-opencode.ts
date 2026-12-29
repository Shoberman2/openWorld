// OpenCode's sessions on this computer, in a terminal or in its desktop app: both keep them in one store, in the folder
// ~/.local/share/opencode (XDG_DATA_HOME). Its public source says what is in there (github.com/anomalyco/opencode, read
// for 1.1.40, 1.2.0, 1.19.6 and 2.6.7). It has had three layouts, and people have all of them:
//   storage/session, storage/message, storage/part   files, before 1.2
//   opencode.db: session, message, part              1.2 up to 2.0
//   opencode.db: session_v2, session_message, session_part   2.0 and up
// The store says when a turn began and ended, and when it asks a question. That it asks for a permission is only in the
// memory of the server that runs the session, so that is asked there (`serverWord`), by OpenCode's own command. On a Mac only:
// elsewhere that command cannot be kept from starting a server.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { toolStep } from '../shared/steps.ts';
import { inStoreAt } from './app-stores.ts';
import { run } from './config.ts';
import { remembered, stampOf } from './last-lines.ts';
import { DAY, isTime, SILENT, type Reader, type Said, type SeenSession, type Words } from './session-types.ts';

const ID = /^[\w-]{8,64}$/;
/** Between two steps of a turn there are only moments. After that it is over, whatever its last step says. */
const MOMENT = 60_000;
/** These take no time once they may begin. One that is still "running" after this waits for a yes. (A search can take long by itself, so it says nothing.) */
const QUICK = 15_000, QUICK_TOOLS = /^(?:edit|multiedit|write|patch|apply_patch|read)$/;

const dataDir = () => join(process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share'), 'opencode');
const storeFile = () => resolve(dataDir(), process.env.OPENCODE_DB || 'opencode.db');
const missing = (e: unknown) => ['ENOENT', 'ENOTDIR'].includes((e as NodeJS.ErrnoException).code ?? '');
const list = (dir: string) => { try { return readdirSync(dir); } catch (e) { if (missing(e)) return []; throw e; } };
const touched = (file: string) => { try { return statSync(file).mtimeMs; } catch { return 0; } };

/** How the last turn of a session stands, by the store. */
interface Turn {
  state: 'running' | 'waiting' | 'idle' | 'failed';
  doing?: string;
  /** Nothing says that it is over: the store has it in the middle of a turn, and it has been silent for too long. */
  cut?: true;
  /** You stopped it, and the store says so. */
  stopped?: true;
  /** When it last wrote anything. */
  at: number;
  /** The tool that is running since then: it may wait for a yes, and only the server knows. For a question it counts whether anybody is left who has it. */
  tool?: { key: string; since: number; name: string };
}
interface Kept { id: string; parent: string | null; dir: string; title: string | null; model: string | null; startedAt: number; at: number; turn: Turn }

// ---------- one turn, in any layout ----------

interface Part { type: string; name: string | null; status: string | null; command: string | null; path: string | null; began: number; at: number }
/** What is read of a part, and nothing else of it: it can hold a whole file. Both SQLite layouts have these in the same places, only a tool's name has two. */
const partOf = (data: string) => `json_extract(${data}, '$.type') AS type, coalesce(json_extract(${data}, '$.name'), json_extract(${data}, '$.tool')) AS name, json_extract(${data}, '$.state.status') AS status,
  json_extract(${data}, '$.state.input.command') AS command, coalesce(json_extract(${data}, '$.state.input.path'), json_extract(${data}, '$.state.input.filePath')) AS path, json_type(${data}, '$.state.metadata.output') IS NOT NULL AS began`;

/** OpenCode's own names for what other apps call something else. */
const CALLED: Record<string, string> = { subagent: 'task', patch: 'apply_patch', list: 'ls' };
const stepOf = (p: Part | undefined) => (p?.type === 'tool' ? toolStep(CALLED[p.name ?? ''] ?? p.name ?? '', { ...(p.command == null ? {} : { command: p.command }), path: p.path })
  : p?.type === 'text' ? 'Writing an answer' : 'Thinking it over');

/** A turn that is going on, by the parts of its latest step, the first one first. `asksFirst`: the shell of this version writes something down as soon as it may begin. */
function going(parts: Part[], at: number, step: string, asksFirst: boolean): Turn {
  const open = parts.filter((p) => p.type === 'tool' && p.status === 'running'), last = Math.max(at, ...parts.map((p) => p.at));
  const now = Date.now(), question = open.filter((p) => p.name === 'question').at(-1), waits = !!question || open.some((p) => (asksFirst && p.name === 'bash' && !p.began && p.at < now - 3000));
  const tool = question ?? open.at(-1);
  return { state: waits ? 'waiting' : 'running', at: last, doing: stepOf(parts.at(-1)), ...(tool ? { tool: { key: `${step}:${open.length}:${tool.at}`, since: tool.at, name: tool.name ?? '' } } : {}) };
}

interface Last { id: string; role: string; at: number; completed: number | null; finish: string | null; error: string | null }
/** Before 2.0 nothing says that a turn is going on. Its last message tells: it is yours, or a step that is not completed, or one after which there is another. */
function turnBefore2(m: Last | undefined, parts: () => Part[], now = Date.now()): Turn {
  if (!m) return { state: 'idle', at: 0 };
  if (m.error) return /Aborted/.test(m.error) ? { state: 'idle', at: m.at, stopped: true } : { state: 'failed', at: m.at };
  const until = (at: number): Turn => (at > now - MOMENT ? { state: 'running', at: m.at, doing: 'Thinking it over' } : { state: 'idle', at: m.at, cut: true });
  if (m.role !== 'assistant') return until(m.at);
  if (!m.completed) return going(parts(), m.at, m.id, true);
  return /^(?:tool-calls|unknown)$/.test(m.finish ?? '') ? until(m.completed) : { state: 'idle', at: m.at };
}

// ---------- the store ----------

/** Something out of the store. null: OpenCode has no database here. */
const inStore = async <T>(look: (db: DatabaseSync) => T): Promise<T | null> => (process.env.OPENCODE_DB === ':memory:' ? null : inStoreAt(storeFile(), look));
// (Times are asked for as numbers with a point, here and below: a whole one that is far too large would fail the reading of every row.)
const columns = (db: DatabaseSync, table: string) => new Set((db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name));

interface Row { id: string; parent: string | null; dir: string; title: string | null; model: string | null; startedAt: number; at: number; busy: number | null; failed: number; stopped: number }
const kept = ({ busy: _, failed: _f, stopped: _s, ...row }: Row, turn: Turn): Kept => ({ ...row, at: Math.max(row.at, turn.at), turn });

/** 2.0 and up. A turn is going on from `time_busy` until `time_idle`. Those came with 2.2: before that, `time_suspended` is there for as long as a turn is. */
function sessions2(db: DatabaseSync, after: number): Kept[] {
  const has = columns(db, 'session_v2'), col = (name: string, other = 'NULL') => (has.has(name) ? `s.${name}` : other);
  const busy = has.has('time_busy') ? `CASE WHEN s.time_busy > coalesce(${col('time_idle')}, -1) THEN s.time_busy END` : col('time_suspended');
  // One that began without a model of its own has it in what was answered.
  const answered = `SELECT json_extract(m.data, '$.model.id') FROM session_message m WHERE m.session_id = s.id AND m.type = 'assistant' ORDER BY m.seq DESC LIMIT 1`;
  const all = `SELECT s.id, ${col('parent_id')} AS parent, s.directory AS dir, ${col('title')} AS title, s.time_created * 1.0 AS startedAt,
    coalesce(CASE WHEN json_valid(${col('model')}) THEN json_extract(${col('model')}, '$.id') END, (${answered})) AS model,
    max(s.time_updated, coalesce(${col('time_idle')}, 0)) * 1.0 AS at, (${busy}) * 1.0 AS busy, coalesce(${col('idle_outcome')} = 'failed', 0) AS failed, coalesce(${col('idle_outcome')} = 'interrupted', 0) AS stopped FROM session_v2 s WHERE ${col('time_archived')} IS NULL`;
  // Work of a helper is work of the session that sent it, which can be idle meanwhile. Every turn has a claim. (Asked for
  // apart, each of the two is found by an index that OpenCode has for it. Together they would take every session there is.)
  const rows = db.prepare(`${all} AND s.id IN (SELECT s.id FROM session_v2 s WHERE ${col('parent_id')} IS NULL AND s.time_updated > ?
    UNION ALL SELECT s.id FROM session_v2 s WHERE ${has.has('time_suspended') ? 's.time_suspended' : busy} IS NOT NULL) ORDER BY s.time_updated DESC LIMIT 120`).all(after) as unknown as Row[];
  const parted = columns(db, 'session_part').size > 0;
  const step = db.prepare(`SELECT id, time_created * 1.0 AS began, time_updated * 1.0 AS at, json_extract(data, '$.time.completed') * 1.0 AS completed, json_extract(data, '$.error.type') AS error
    FROM session_message WHERE session_id = ? AND type = 'assistant' ORDER BY seq DESC LIMIT 1`);
  const parts = db.prepare(parted ? `SELECT ${partOf('data')}, time_updated * 1.0 AS at FROM session_part WHERE message_id = ? ORDER BY ordinal`
    : `SELECT ${partOf('p.value')}, coalesce(json_extract(p.value, '$.time.ran'), 0) * 1.0 AS at FROM session_message m, json_each(m.data, '$.content') p WHERE m.id = ? ORDER BY p.key`);
  const turn = (r: Row): Turn => {
    if (r.busy == null) return { state: r.failed ? 'failed' : 'idle', at: r.at, ...(r.stopped ? { stopped: true } : {}) };
    const m = step.get(r.id) as { id: string; began: number; at: number; completed: number | null; error: string | null } | undefined, at = Math.max(r.at, r.busy);
    // A step that is over and began before this turn is one of the turn before.
    if (!m || (m.completed && m.began < r.busy)) return going([], at, '', false);
    // Its server was stopped in the middle of it. The turn is left open, for the next server to go on with.
    if (m.completed && m.error === 'aborted') return { state: 'idle', at: Math.max(at, m.at), cut: true };
    return going(parts.all(m.id) as unknown as Part[], Math.max(at, m.at), m.id, false);
  };
  return withParents(rows.map((r) => kept(r, turn(r))), (id) => { const r = db.prepare(`${all} AND s.id = ?`).get(id) as unknown as Row | undefined; return r && kept(r, turn(r)); });
}

/** 1.2 up to 2.0. (A store that 2.0 took over can still have these. What is in both is told by the new one.) */
function sessions1(db: DatabaseSync, after: number, taken: boolean): Kept[] {
  const all = `SELECT s.id, s.parent_id AS parent, s.directory AS dir, s.title, NULL AS model, s.time_created * 1.0 AS startedAt, s.time_updated * 1.0 AS at, NULL AS busy, 0 AS failed, 0 AS stopped FROM session s WHERE s.time_archived IS NULL`;
  const last = db.prepare(`SELECT id, json_extract(data, '$.role') AS role, time_updated * 1.0 AS at, json_extract(data, '$.time.completed') * 1.0 AS completed, json_extract(data, '$.finish') AS finish, json_extract(data, '$.error.name') AS error,
    coalesce(json_extract(data, '$.modelID'), json_extract(data, '$.model.modelID')) AS model FROM message WHERE session_id = ? ORDER BY time_created DESC, id DESC LIMIT 1`);
  const parts = db.prepare(`SELECT ${partOf('data')}, time_updated * 1.0 AS at FROM part WHERE message_id = ? ORDER BY id`);
  const whole = (r: Row) => { const m = last.get(r.id) as unknown as (Last & { model: string | null }) | undefined; return kept({ ...r, model: m?.model ?? null }, turnBefore2(m, () => parts.all(m!.id) as unknown as Part[])); };
  const rows = db.prepare(`${all} AND s.time_updated > ? ${taken ? 'AND s.id NOT IN (SELECT id FROM session_v2)' : ''} ORDER BY s.time_updated DESC LIMIT 120`).all(after) as unknown as Row[];
  return withParents(rows.map(whole), (id) => { const r = db.prepare(`${all} AND s.id = ?`).get(id) as unknown as Row | undefined; return r && whole(r); });
}

const files = remembered<{ stamp: string; value: any }>();
/** What a file says, read again only when it has changed. While it is being written it says what it said before. */
function json(file: string): any {
  const stamp = stampOf(file), old = files.get(file);
  if (!stamp || old?.stamp === stamp) return stamp ? old!.value : undefined;
  let value: any;
  try { value = JSON.parse(readFileSync(file, 'utf8')); } catch { return old?.value; }
  files.set(file, { stamp, value });
  return value;
}
/** The files of a folder, the last one first: OpenCode's ids are in the order they were made. */
const newest = (dir: string) => list(dir).filter((f) => f.endsWith('.json')).sort().reverse().map((f) => join(dir, f));
/** The files of the parts of a message, the newest first. (What a file gives as its number is only taken for a folder when it is one.) */
const partsOf = (root: string, message: unknown) => (typeof message === 'string' && /^[\w-]+$/.test(message) ? newest(join(root, 'part', message)) : []);

/** Before 1.2: a file for every session, message and part. */
function sessions0(after: number): Kept[] {
  const root = join(dataDir(), 'storage'), at = new Map<string, string>();
  for (const project of list(join(root, 'session'))) for (const f of list(join(root, 'session', project))) if (f.endsWith('.json') && ID.test(f.slice(0, -5))) at.set(f.slice(0, -5), join(root, 'session', project, f));
  // (Only one that is in the list: what a file gives as the number of its parent can be anything, also the way to another folder.)
  const read = (id: string): Kept | undefined => {
    const its = at.get(id);
    if (!its) return;
    const s = json(its), file = newest(join(root, 'message', id))[0], m = file && json(file);
    if (typeof s?.directory !== 'string' || s.time?.archived) return;
    const parts = () => partsOf(root, m.id).reverse().flatMap((f): Part[] => {
      const p = json(f), input = p?.state?.input;
      return p ? [{ type: p.type, name: p.tool ?? null, status: p.state?.status ?? null, command: input?.command ?? null, path: input?.filePath ?? null, began: +(p.state?.metadata?.output !== undefined), at: touched(f) }] : [];
    });
    const turn = turnBefore2(m && { id: m.id, role: m.role, at: touched(file), completed: m.time?.completed ?? null, finish: m.finish ?? null, error: m.error?.name ?? null }, parts);
    return { id, parent: s.parentID ?? null, dir: s.directory, title: s.title ?? null, model: m?.modelID ?? m?.model?.modelID ?? null, startedAt: s.time?.created ?? 0, at: Math.max(s.time?.updated ?? 0, turn.at), turn };
  };
  return withParents([...at].flatMap(([id, file]) => (Math.max(touched(file), touched(join(root, 'message', id))) > after ? read(id) ?? [] : [])), read);
}

/** The sessions of this list and, for each helper in it that is at work, the one that sent it, which may not have been used itself. */
function withParents(rows: Kept[], find: (id: string) => Kept | undefined): Kept[] {
  const all = new Map(rows.map((r) => [r.id, r]));
  for (const r of rows) if (atWork(r)) for (let up = r.parent, hops = 0; up && !all.has(up) && hops < 32; hops++) { const found = find(up); if (!found) break; all.set(up, found); up = found.parent; }
  return [...all.values()];
}
const atWork = (r: Kept) => r.turn.state === 'running' || r.turn.state === 'waiting';

/** Everything in the store that was used since `after` or is at work, helpers too. */
async function readStore(after: number): Promise<Kept[]> {
  return await inStore((db) => {
    const tables = new Set((db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all() as { name: string }[]).map((t) => t.name)), two = tables.has('session_v2'), one = tables.has('session') && tables.has('message');
    if (!two && !one && tables.size) throw new Error('This is not the store of OpenCode as it is known');
    return [...(two ? sessions2(db, after) : []), ...(one ? sessions1(db, after, two) : [])];
  }) ?? sessions0(after);
}

// ---------- its server ----------

/** One command of OpenCode. Its own folder, so that nothing of a project is loaded for it. */
export const opencode = (args: string[], timeoutMs = 8000) => run('opencode', args, { cwd: homedir(), timeoutMs });
const loopback = (url: string) => { try { return ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(url).hostname); } catch { return false; } };
let known: { at: number; url: string } | null = null;
/**
 * The address of its background server, or null while none runs. This has to be known first: `opencode api` starts one when
 * there is none, and a server that starts goes on with every turn that was cut off. The file that says where it is holds
 * its password too, so it is never opened: that it is there is enough, and `service status` tells the address.
 */
export async function serverAt(): Promise<string | null> {
  const at = touched(join(process.env.XDG_STATE_HOME || join(homedir(), '.local', 'state'), 'opencode', 'service.json'));
  if (!at) return known = null;
  if (known?.at === at && loopback(known.url) && await fetch(new URL('/api/info', known.url), { signal: AbortSignal.timeout(500) }).then(() => true, () => false)) return known.url;
  const url = (await opencode(['service', 'status'])).trim();
  known = /^https?:\/\/\S+$/.test(url) ? { at, url } : null;
  return known?.url ?? null;
}
/** A question to that server, in its own command, for what somebody wants done: it starts one when there is none. What is only read is asked with `askOnly`. */
export async function api(method: 'get' | 'post', path: string, body?: unknown, timeoutMs?: number): Promise<any> {
  const said = await opencode(['api', method, path, ...(body === undefined ? [] : ['-d', JSON.stringify(body)])], timeoutMs);
  return said.trim() ? JSON.parse(said) : null;
}

/**
 * A question for the list. `opencode api` starts a server when it finds none (service.ts of its client: ensure), and one can
 * end between `serverAt` and the question. So the command runs without the right to begin another program, which it cannot
 * give back to itself, and then there is no moment in which it could start one. Only a Mac has such a limit: Linux counts
 * threads as well, Windows has none, and nothing holds the system's own account to it. There nobody is asked. Nor may it
 * take longer than this: after three late answers, two seconds each, the command ends a server that is only busy.
 */
const ASKS = process.platform === 'darwin' && process.getuid?.() !== 0;
const askOnly = async (path: string, method: 'get' | 'post' = 'get'): Promise<any> => {
  const said = await run('/bin/bash', ['-c', 'ulimit -u 0 && exec "$0" "$@"', 'opencode', 'api', method, path], { cwd: homedir(), timeoutMs: 5000 });
  return said.trim() ? JSON.parse(said) : null;
};
/**
 * Something to be done that must not start a server either: to stop a turn. One that starts goes on with everything that was cut
 * off, the opposite of a stop, and that there was one a moment ago proves nothing. So where it cannot be prevented this is refused.
 */
export const tellOnly = async (path: string): Promise<any> => { if (!ASKS) throw new Error('only on a Mac'); return askOnly(path, 'post'); };

/**
 * Whether a program of OpenCode runs that can have a turn, by what `ps` prints. `asked`: not counting the background server, which said
 * that it has none. (The terminal can have a server of its own, and so has `opencode run` or an app that starts `opencode serve`.
 * What only has the word in it counts too: then it is not known. The questions of OpenWorld itself do not.)
 */
export const canHaveTurn = (ps: string, asked: boolean) => ps.split('\n').some((line) => /(?:^|[\s/])opencode[\w.-]*(?:\s|$)/i.test(line) && !/\s(?:api get|api post|service status)\b/.test(line) && !(asked && /\sserve\s(?:.*\s)?--service\b/.test(line)));
/** What is known of a session that is at work by the store: it asks for a permission, its turn is going on, or whatever had it is gone. */
type Word = 'asks' | 'runs' | 'gone';
interface Heard { key: string; at: number; word: Word | null; asking: boolean }
const heard = remembered<Heard>();
let looked: { at: number; ps: Promise<string> } | null = null;
/** What runs on this computer, asked once for all who want to know it at the same time. */
const programs = () => (looked && performance.now() - looked.at < 2000 ? looked : looked = { at: performance.now(), ps: run('ps', ['-axo', 'command='], { timeoutMs: 5000 }) }).ps;
/** null: it is not known. When the background server does not have it, or is not there or not asked, another OpenCode can: it is gone when there is none. */
async function ask(id: string): Promise<Word | null> {
  const server = ASKS && !!await serverAt();
  if (server) {
    if ((await askOnly(`/api/session/${id}/permission`)).data.length) return 'asks';
    if (Object.hasOwn((await askOnly('/api/session/active')).data, id)) return 'runs';
  }
  return canHaveTurn(await programs(), server) ? null : 'gone';
}
/**
 * What it said last about this very tool, and it is asked again behind that when it is time: a command takes most of a
 * second, and the list does not wait for it. The longer a tool runs, the less often. null: not known (yet).
 */
function serverWord(id: string, tool: { key: string; since: number }): Word | null {
  const now = performance.now(), old = heard.get(id), same = old?.key === tool.key ? old : null, age = Date.now() - tool.since;
  if (age < 3000 || age > 7 * DAY) return null;
  if (!old?.asking && (!same || now - same.at > Math.min(30_000, Math.max(4000, age / 4))) && heard.values().filter((h) => h.asking).length < 3) {
    const next: Heard = { key: tool.key, at: now, word: same?.word ?? null, asking: true };
    heard.set(id, next);
    void ask(id).catch(() => null).then((word) => { next.word = word; next.at = performance.now(); next.asking = false; });
  }
  return same?.word ?? null;
}

/** How a session stands now, with what the server says of it. It was cut off when no OpenCode has it any more (`gone`), or when it has been silent for too long (`cut`). */
function stands({ id, turn }: Kept, now: number): Kept['turn']['state'] | 'gone' | 'cut' {
  if (turn.state === 'idle' || turn.state === 'failed') return turn.cut ? 'cut' : turn.state;
  const silent = turn.at < now - SILENT;
  // A tool that runs, or a turn that says nothing any more: both can be waiting for you.
  const word = id.startsWith('ses_') && (turn.tool || silent) ? serverWord(id, turn.tool ?? { key: `${turn.at}`, since: turn.at }) : null;
  if (word === 'asks') return 'waiting';
  // Nobody is left that could go on with it.
  if (word === 'gone') return 'gone';
  // A question stays open for as long as you are away.
  if (turn.state === 'waiting') return turn.at < now - (word ? 7 * DAY : DAY) ? 'cut' : 'waiting';
  if (word === 'runs') return 'running';
  if (!word && turn.tool && QUICK_TOOLS.test(turn.tool.name) && turn.tool.since < now - QUICK && turn.at > now - DAY) return 'waiting';
  return silent ? 'cut' : 'running';
}

// ---------- the link ----------

/** Since 2.4.4 the desktop app opens one session by a link (its changelog, #67779). Which version is here can be read on a Mac only. */
const SINCE = [2, 4, 4];
const plists = new Map<string, { at: number; opens: boolean }>();
function desktopOpens(): boolean {
  if (process.platform !== 'darwin') return false;
  return ['/Applications', join(homedir(), 'Applications')].some((dir) => {
    const file = join(dir, 'OpenCode.app', 'Contents', 'Info.plist'), at = touched(file), old = plists.get(file);
    if (!at || old?.at === at) return !!at && old!.opens;
    let opens = false;
    try {
      const v = /<key>CFBundleShortVersionString<\/key>\s*<string>(\d+)\.(\d+)\.(\d+)/.exec(readFileSync(file, 'utf8'))?.slice(1).map(Number), i = v ? SINCE.findIndex((n, k) => v[k] !== n) : -1;
      opens = !!v && (i < 0 || v[i] > SINCE[i]);
    } catch { /* It cannot be read: then it is not known. */ }
    plists.set(file, { at, opens });
    return opens;
  });
}
/** The rule by which the app takes such an id. */
const linkTo = (id: string) => (/^ses_\w[\w-]{0,250}$/.test(id) ? `opencode://session/${id}` : null);

// ---------- what others ask for ----------

const FIRST: Record<Turn['state'], number> = { waiting: 0, running: 1, failed: 2, idle: 2 };
export const opencodeSessions: Reader = async (after) => {
  // (One whose time is none is left out.)
  const now = Date.now(), all = (await readStore(after)).filter((r) => isTime(r.at) && isTime(r.startedAt || r.at)), byId = new Map(all.map((r) => [r.id, r])), opens = desktopOpens();
  const seen = new Map<string, SeenSession>();
  // Sessions that nobody sent come first, then what their helpers do is told as theirs.
  for (const r of all) if (!r.parent && ID.test(r.id)) {
    const how = stands(r, now), cut = how === 'gone' || how === 'cut', status = cut ? 'idle' : how;
    seen.set(r.id, { id: r.id, dir: r.dir ? resolve(r.dir) : homedir(), label: 'OpenCode', title: r.title || 'OpenCode session', model: r.model, status, doing: status === 'running' ? r.turn.doing : undefined,
      startedAt: new Date(r.startedAt || r.at).toISOString(), updatedAt: r.at, href: opens ? linkTo(r.id) : null, ...(cut ? { unended: true, cut } : how === 'idle' && r.turn.stopped ? { cut: true } : {}), ...(how === 'gone' ? { shut: true } : {}) });
  }
  for (const r of all) if (r.parent && atWork(r)) {
    let up: Kept | undefined = r;
    for (let hops = 0; up?.parent && hops < 32; hops++) up = byId.get(up.parent);
    const root = up && seen.get(up.id), status = root && stands(r, now);
    if (!root || status === 'idle' || status === 'gone' || status === 'cut' || !status) continue;
    delete root.shut; delete root.unended; delete root.cut;
    if (FIRST[status] < FIRST[root.status as Turn['state']]) { root.status = status; root.doing = status === 'running' ? r.turn.doing : undefined; }
    root.updatedAt = Math.max(root.updatedAt, r.at);
  }
  return [...seen.values()].filter((s) => s.updatedAt > after || s.status === 'running' || s.status === 'waiting').sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 40);
};

/** The session itself and every helper under it that is at work by the store: what there is to stop, or to be asked by. */
export async function treeAtWork(id: string): Promise<string[]> {
  const all = await readStore(Date.now() - DAY), byId = new Map(all.map((r) => [r.id, r]));
  const under = (r: Kept) => { for (let up: Kept | undefined = r, hops = 0; up?.parent && hops < 32; hops++) { if (up.parent === id) return true; up = byId.get(up.parent); } return false; };
  return [id, ...all.filter((r) => r.id !== id && atWork(r) && under(r)).map((r) => r.id)];
}

/** The turns a server goes on with as soon as it starts: those that were cut off, and those another one has. Nobody asked for that who only sends a word to one session. */
export async function leftOpen(): Promise<string[]> {
  return await inStore((db) => {
    const has = columns(db, 'session_v2'), open = ['time_suspended IS NOT NULL', 'doorbell = 1'].filter((is) => has.has(is.split(' ')[0]));
    return open.length ? (db.prepare(`SELECT id FROM session_v2 WHERE ${open.join(' OR ')}`).all() as { id: string }[]).map((r) => r.id) : [];
  }) ?? [];
}

const said = (role: string, text: string, at: unknown): Said => ({ from: role === 'user' ? 'you' : 'agent', text, at: isTime(at) ? new Date(at).toISOString() : null });
/** What is said in each message, the last one first, until there are enough. What was undone, and what OpenCode put in itself, was not said. */
function lastSaid<M extends { role: string; at: unknown }>(messages: Iterable<M>, textOf: (m: M) => string, limit: number): Said[] {
  const out: Said[] = [];
  let looked = 0;
  for (const m of messages) {
    if (out.length >= limit || ++looked > 1000) break;
    const text = textOf(m).trim();
    if (text) out.push(said(m.role, text, m.at));
  }
  return out.reverse();
}
const joined = (rows: unknown[]) => (rows as { text: unknown }[]).flatMap(({ text }) => (typeof text === 'string' && text.trim() ? [text] : [])).join('\n\n');

export const opencodeWords: Words = async (id, limit) => {
  if (!ID.test(id) || !(limit > 0)) return [];
  const found = await inStore((db) => {
    const two = columns(db, 'session_v2'), one = columns(db, 'session');
    if (two.size && db.prepare('SELECT 1 FROM session_v2 WHERE id = ?').get(id)) {
      const parts = columns(db, 'session_part').size ? db.prepare(`SELECT json_extract(data, '$.text') AS text FROM session_part WHERE message_id = ? AND type = 'text' ORDER BY ordinal`) : null;
      const inline = db.prepare(`SELECT json_extract(p.value, '$.text') AS text FROM session_message m, json_each(m.data, '$.content') p WHERE m.id = ? AND json_extract(p.value, '$.type') = 'text' ORDER BY p.key`);
      const undone = two.has('revert') ? `(SELECT u.seq FROM session_v2 s JOIN session_message u ON u.id = json_extract(s.revert, '$.messageID') WHERE s.id = m.session_id)` : 'NULL';
      const messages = db.prepare(`SELECT m.id, m.type AS role, m.time_created * 1.0 AS at, CASE WHEN m.type = 'user' THEN json_extract(m.data, '$.text') END AS text FROM session_message m
        WHERE m.session_id = ? AND m.type IN ('user', 'assistant') AND m.seq < coalesce(${undone}, 9e15) ORDER BY m.seq DESC`).iterate(id) as Iterable<{ id: string; role: string; at: number; text: string | null }>;
      return lastSaid(messages, (m) => (m.role === 'user' ? m.text ?? '' : joined(parts?.all(m.id) ?? []) || joined(inline.all(m.id))), limit);
    }
    if (!one.size) return [];
    const parts = db.prepare(`SELECT json_extract(data, '$.text') AS text FROM part WHERE message_id = ? AND json_extract(data, '$.type') = 'text'
      AND NOT coalesce(json_extract(data, '$.synthetic'), 0) AND NOT coalesce(json_extract(data, '$.ignored'), 0) ORDER BY id`);
    const messages = db.prepare(`SELECT m.id, json_extract(m.data, '$.role') AS role, m.time_created * 1.0 AS at FROM message m JOIN session s ON s.id = m.session_id
      WHERE m.session_id = ? AND ${one.has('revert') ? `(s.revert IS NULL OR m.id < json_extract(s.revert, '$.messageID'))` : '1'} ORDER BY m.time_created DESC, m.id DESC`).iterate(id) as Iterable<{ id: string; role: string; at: number }>;
    return lastSaid(messages, (m) => joined(parts.all(m.id)), limit);
  });
  if (!found) {
    const root = join(dataDir(), 'storage'), session = list(join(root, 'session')).map((project) => json(join(root, 'session', project, `${id}.json`))).find(Boolean), undone = session?.revert?.messageID;
    const messages = function* () { for (const file of newest(join(root, 'message', id))) { const m = json(file); if (m?.id && !(undone && m.id >= undone)) yield { id: String(m.id), role: String(m.role), at: m.time?.created }; } };
    return lastSaid(messages(), (m) => joined(partsOf(root, m.id).reverse().map(json).filter((p) => p?.type === 'text' && !p.synthetic && !p.ignored)), limit);
  }
  return found;
};
