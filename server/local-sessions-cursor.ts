// The agents of Cursor on this computer: those of its app (the agent panel of a window, and the Agents window) and those of
// its command (`cursor-agent`). Only read. Neither is a promised interface. What is known here is from the code of the app
// (3.29.9) and of the command (2026.12.23), which read their own files the same way:
//   <data>/User/globalStorage/state.vscdb                      every agent of the app: a table of heads, and each one's messages
//   <data>/User/workspaceStorage/<id>/state.vscdb              the heads, in versions from before that table
//   <data>/code.lock                                           the process id of the Cursor that is open now
//   ~/.cursor/chats/<md5 of the folder>/<id>/                  one chat of the command: store.db, and meta.json about it
//   ~/.cursor/projects/<folder>/agent-transcripts/<id>/        what was said, of both. Its last line says when a turn is over
// The app writes how an agent stands into its store up to half a minute late, and that a new one is there up to a minute late.
// The transcript has the end of a turn at once and its beginning a second after the first answer, so that is read as well.
import { createHash } from 'node:crypto';
import { closeSync, existsSync, fstatSync, openSync, readdirSync, readFileSync, readSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { toolStep } from '../shared/steps.ts';
import { bornAt, holding, isStill } from './agent-processes.ts';
import { inStoreAt } from './app-stores.ts';
import { cached, READ, stampOf } from './last-lines.ts';
import { isTime, SILENT, STOPPED, type Reader, type Said, type SeenSession, type Words } from './session-types.ts';

const ID = /^[\w-]{8,64}$/, UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
/** How long the app can take to write down that a turn began. For that long, a transcript that goes on is believed without it. */
const LATE = 90_000;
/** No more agents than this of each kind. */
const MOST = 60;

/** The folder the app keeps its data in, by the rules of the app (it is made from VS Code, and takes that one's variables). */
export function cursorData(): string {
  const { VSCODE_PORTABLE: portable, VSCODE_APPDATA: moved, APPDATA, USERPROFILE, XDG_CONFIG_HOME } = process.env;
  if (portable) return join(portable, 'user-data');
  if (moved) return join(moved, 'Cursor');
  if (process.platform === 'win32') return join(APPDATA || join(USERPROFILE || homedir(), 'AppData', 'Roaming'), 'Cursor');
  return process.platform === 'darwin' ? join(homedir(), 'Library', 'Application Support', 'Cursor') : join(XDG_CONFIG_HOME || join(homedir(), '.config'), 'Cursor');
}
/** Where the command keeps its chats. */
const chatsHome = () => join(process.env.CURSOR_CONFIG_DIR?.trim() || (process.env.XDG_CONFIG_HOME?.trim() ? join(process.env.XDG_CONFIG_HOME, 'cursor') : join(homedir(), '.cursor')), 'chats');
/** The folder of one chat of the command. It is looked for by the folder the command was started in. */
export const chatFolder = (id: string, dir: string) => join(chatsHome(), createHash('md5').update(resolve(dir)).digest('hex'), id);

const gone = (e: unknown) => ['ENOENT', 'ENOTDIR'].includes((e as NodeJS.ErrnoException).code ?? '');
/** When a file or folder was last written. 0 when there is none; one that is there and cannot be looked at fails. */
const touched = (file: string) => { try { return statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? 0; } catch (e) { if (gone(e)) return 0; throw e; } };
const list = (dir: string) => { try { return readdirSync(dir); } catch (e) { if (gone(e)) return []; throw e; } };
const within = cached(list);
const time = (value: unknown) => (isTime(value) && value > 0 ? value : 0);
const parsed = (text: unknown): any => { try { return typeof text === 'string' ? JSON.parse(text) : null; } catch { return null; } };

// ---------- the stores ----------

/** The one with every agent of the app in it. */
const globalStore = () => join(cursorData(), 'User', 'globalStorage', 'state.vscdb');
/** When a store was last written, in itself or in the file beside it. 0 when there is none. */
const storeAt = (file: string) => { const at = touched(file); return at && Math.max(at, touched(`${file}-wal`)); };
/** What the two look like: another answer when either was written. */
const storeStamp = (file: string) => `${stampOf(file)} ${stampOf(`${file}-wal`)}`;
const hasTable = (db: DatabaseSync, name: string) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name);
const text = (row: unknown) => { const value = (row as { value?: unknown } | undefined)?.value; return typeof value === 'string' ? value : value instanceof Uint8Array ? Buffer.from(value).toString('utf8') : undefined; };

// ---------- folders ----------

/** A folder as the app writes it down. null: it is on another computer (over SSH, in a container). */
function pathOf(uri: any): string | null {
  try {
    if (typeof uri === 'string') return uri.startsWith('file:') ? fileURLToPath(uri) : null;
    if (uri?.scheme !== 'file' || typeof uri.path !== 'string') return null;
    if (typeof uri.fsPath === 'string' && isAbsolute(uri.fsPath)) return uri.fsPath;
    const path = process.platform === 'win32' ? uri.path.replace(/^\/(?=[A-Za-z]:)/, '').replaceAll('/', '\\') : uri.path;
    return isAbsolute(path) ? path : null;
  } catch { return null; }
}
/**
 * The first folder of a workspace that is a file with several of them in it, else the one that file is in. (People keep such a
 * file wherever they like, so it is not held to a folder. But only a small file that is called like one is looked into.)
 */
const firstFolder = cached((file) => {
  let first: unknown;
  try { const is = statSync(file); if (is.isFile() && is.size < 1_000_000 && /\.code-workspace$|[\\/]workspace\.json$/.test(file)) first = parsed(readFileSync(file, 'utf8'))?.folders?.[0]?.path; } catch { /* It is gone: where it was, then. */ }
  return typeof first === 'string' ? resolve(dirname(file), first) : dirname(file);
});
const placeOf = (folder: unknown, workspace: unknown) => { if (folder) return pathOf(folder); const file = pathOf(workspace); return file && firstFolder(file); };
/** The folder of one of the app's workspaces. undefined: it has none (a window without a folder). */
const workspace = cached((file): string | null | undefined => {
  let said: any;
  try { said = parsed(readFileSync(file, 'utf8')); } catch (e) { if (gone(e)) return undefined; throw e; }
  return said?.folder || said?.workspace ? placeOf(said.folder, said.workspace) : undefined;
});
const workspaces = () => join(cursorData(), 'User', 'workspaceStorage');
const workspaceOf = (id: string) => workspace(join(workspaces(), id, 'workspace.json'));

// ---------- the transcripts ----------

/** The name of a project's folder in ~/.cursor/projects. */
const slugOf = (dir: string) => dir.replace(/[^a-zA-Z0-9]/g, '-').replace(/-+/g, '-').replace(/^-+|-+$/g, '');
interface Written { file: string; slug: string; fresh: boolean }
/** The transcript of each session there is one of. `fresh`: a session began in that project just now. */
function transcripts(now: number): Map<string, Written> {
  const all = new Map<string, Written>(), roots = new Set([join(homedir(), '.cursor'), process.env.CURSOR_DATA_DIR?.trim() || join(homedir(), '.cursor')]);
  for (const root of roots) for (const slug of within(join(root, 'projects'))) {
    const dir = join(root, 'projects', slug, 'agent-transcripts'), fresh = touched(dir) > now - LATE;
    // (Earlier versions had no folder for each.)
    for (const name of within(dir)) { const id = name.replace(/\.jsonl$/, ''); if (ID.test(id)) all.set(id, { file: id === name ? join(dir, id, `${id}.jsonl`) : join(dir, name), slug, fresh }); }
  }
  return all;
}

/** The end of a file, from the beginning of a line on. */
function tail(file: string, bytes: number): { lines: string[]; whole: boolean } {
  const fd = openSync(file, READ);
  try {
    const { size } = fstatSync(fd), from = Math.max(0, size - bytes), buffer = Buffer.alloc(size - from);
    readSync(fd, buffer, 0, buffer.length, from);
    const lines = buffer.toString('utf8').split('\n');
    return { lines: from ? lines.slice(1) : lines, whole: !from };
  } finally { closeSync(fd); }
}
/** `guess`: its last line is longer than what is read, so nothing of it is known. */
interface Turn { at: number; over: boolean; failed: boolean; stopped: boolean; guess?: true; last: any }
/** How the last turn in a transcript stands: its last line says that it is over, or it goes on. null: there is no transcript. */
const turnOf = cached((file): Turn | null => {
  const at = touched(file);
  try {
    for (let bytes = 65_536; at; bytes *= 8) {
      const { lines, whole } = tail(file, bytes), line = lines.filter((x) => x.trim()).at(-1);
      if (line === undefined && !whole && bytes < 8_000_000) continue;
      // (One that is cut off is being written: the turn goes on.)
      const last = parsed(line);
      return line === undefined && whole ? null : { at, over: last?.type === 'turn_ended', failed: last?.type === 'turn_ended' && last.status === 'error', stopped: last?.type === 'turn_ended' && STOPPED.test(last.status ?? ''), ...(line === undefined ? { guess: true } : {}), last };
    }
  } catch (e) { if (!gone(e)) throw e; }
  return null;
});

/** Cursor's names for its tools that shared/steps.ts has another word for. */
const TOOLS: Record<string, string> = { ripgrepsearch: 'grep', ripgreprawsearch: 'grep', grepsearch: 'grep', globfilesearch: 'glob', semanticsearch: 'search', semanticsearchfull: 'search', searchsymbols: 'search', gotodefinition: 'search',
  deletefile: 'edit', delete: 'edit', editnotebook: 'edit', reapply: 'edit', createplan: 'updateplan', todoread: 'todowrite', awaittask: 'task' };
function stepOf(tool: unknown, input: any): string {
  const name = String(tool).replace(/_v\d+$/, ''), of = input && typeof input === 'object' ? input : {};
  const path = [of.path, of.target_file, of.file_path, of.targetFile, of.relativeWorkspacePath, of.target_notebook].find((x) => typeof x === 'string');
  return toolStep(TOOLS[name.toLowerCase().replace(/[^a-z]/g, '')] ?? name, { path, ...(typeof of.command === 'string' ? { command: of.command } : {}) });
}
/** The step in the last line of a transcript. */
function stepIn(last: any): string | undefined {
  if (last?.role !== 'assistant' || !Array.isArray(last.message?.content)) return undefined;
  const part = last.message.content.at(-1);
  return part?.type === 'tool_use' ? stepOf(part.name, part.input) : part?.type === 'text' ? 'Writing an answer' : undefined;
}

// ---------- the app ----------

/** What the list of agents says of one, and what is kept with its messages (`d…`), which is written more often. */
interface Agent { id: string; dir: string; title: string; created: number; asked: number; checked: number; unfinished: boolean; asks: boolean; status?: string; why?: string; model: string | null; doing?: string }

/** One agent of the list, or null for what Cursor leaves out of it itself, a helper of another agent, one in the cloud, and one nothing was asked of yet. */
function agentOf(h: any, home?: string | null): Agent | null {
  if (typeof h?.composerId !== 'string' || !ID.test(h.composerId) || /^(?:task|bc)-/.test(h.composerId) || !time(h.lastUpdatedAt)) return null;
  if (h.isArchived || h.isDraft || h.isEphemeral || h.isBestOfNSubcomposer || h.createdFromBackgroundAgent || h.subagentInfo) return null;
  const at = h.workspaceIdentifier, tree = h.agentLocation?.type === 'worktree' && typeof h.agentLocation.worktreePath === 'string' ? h.agentLocation.worktreePath : '';
  const place = at?.uri || at?.configPath ? placeOf(at.uri, at.configPath) : home !== undefined ? home : typeof at?.id === 'string' && /^[\w-]+$/.test(at.id) ? workspaceOf(at.id) : undefined;
  if (place === null) return null;
  return { id: h.composerId, dir: isAbsolute(tree) && existsSync(tree) ? tree : place ?? homedir(), title: typeof h.name === 'string' && h.name.trim() ? h.name : 'Cursor agent',
    created: time(h.createdAt) || h.lastUpdatedAt, asked: h.lastUpdatedAt,
    checked: time(h.conversationCheckpointLastUpdatedAt), unfinished: !!time(h.unfinishedRunAt), asks: h.hasBlockingPendingActions === true, model: null };
}
const latestOf = (agents: (Agent | null)[], after: number) => {
  const byId = new Map<string, Agent>();
  for (const a of agents) if (a && Math.max(a.asked, a.checked) > after && a.asked >= (byId.get(a.id)?.asked ?? 0)) byId.set(a.id, { ...a });
  return [...byId.values()].sort((a, b) => b.asked - a.asked).slice(0, MOST);
};
const headsIn = (said: string | undefined, home?: string | null) => { const all = parsed(said)?.allComposers; return Array.isArray(all) ? all.map((h) => agentOf(h, home)) : null; };

/** The heads a window keeps for itself, in versions from before the table. null: this one has no such list. */
const oldHeads = new Map<string, { stamp: string; heads: (Agent | null)[] | null }>(), windowStore = (id: string) => join(workspaces(), id, 'state.vscdb');
async function headsOfWindow(id: string, after: number): Promise<(Agent | null)[] | null> {
  const file = windowStore(id), at = storeAt(file), stamp = storeStamp(file), old = oldHeads.get(file);
  // (What nobody asks for any more is not kept.)
  if (!at || at < after) { oldHeads.delete(file); return []; }
  if (old?.stamp === stamp) return old.heads;
  const found = await inStoreAt(file, (db) => ({ heads: hasTable(db, 'ItemTable') ? headsIn(text(db.prepare("SELECT value FROM ItemTable WHERE key = 'composer.composerData'").get()), workspaceOf(id)) : null }));
  if (!found) return [];
  oldHeads.set(file, { stamp, heads: found.heads });
  return found.heads;
}

/** What is asked of the messages of an agent, without reading them. */
const KEPT = `SELECT json_extract(value, '$.status') AS status, json_extract(value, '$.abortReason') AS why, json_extract(value, '$.hasBlockingPendingActions') AS asks, json_extract(value, '$.lastUpdatedAt') AS asked,
  json_extract(value, '$.conversationCheckpointLastUpdatedAt') AS checked, json_extract(value, '$.modelConfig.modelName') AS model, json_extract(value, '$.fullConversationHeadersOnly[#-1].bubbleId') AS last,
  json_extract(value, '$.headerLog.chunkCount') AS chunks FROM cursorDiskKV WHERE key = ?`;
const chunkKey = (id: string, n: number) => `composerConvHeaders:${id}:${String(n).padStart(6, '0')}`;

/** The step an agent of the app is on: its last message. */
function doingOf(db: DatabaseSync, id: string, last: unknown, chunks: unknown): string | undefined {
  if (!last && time(chunks)) last = (db.prepare("SELECT json_extract(value, '$[#-1].bubbleId') AS last FROM cursorDiskKV WHERE key = ?").get(chunkKey(id, Number(chunks) - 1)) as { last?: string } | undefined)?.last;
  if (typeof last !== 'string') return undefined;
  const b = db.prepare(`SELECT json_extract(value, '$.type') AS type, json_extract(value, '$.toolFormerData.name') AS tool, json_extract(value, '$.toolFormerData.params') AS params, json_extract(value, '$.toolFormerData.rawArgs') AS args,
    length(json_extract(value, '$.text')) AS said, json_type(value, '$.thinking') AS thinks FROM cursorDiskKV WHERE key = ?`).get(`bubbleId:${id}:${last}`) as Record<string, any> | undefined;
  if (!b || b.type !== 2) return undefined;
  return b.tool ? stepOf(b.tool, { ...parsed(b.args), ...parsed(b.params) }) : b.said ? 'Writing an answer' : b.thinks ? 'Thinking it over' : undefined;
}

/** `there`: the ids of all that are in the table, what Cursor leaves out of its list too. */
interface Kept { agents: Agent[]; there: Set<string>;
  /** It is a version with the table: those also write transcripts that say when a turn is over, and take a link to one agent. */
  table: boolean }
const NONE: Kept = { agents: [], there: new Set(), table: false };
/**
 * What was kept with each agent when that was last read. SQLite goes through all of it for that, and it can be long. So one that was
 * not at work, and whose entry is as long as it was, is as it was: that much SQLite knows without reading it. (A turn that begins
 * makes it longer. To be sure, each is read again after a minute or three, by a clock that only goes on.)
 */
const lately = new Map<string, { size: number; until: number; d: Record<string, any> }>();
let known: Kept & { file: string; stamp: string; after: number } | null = null;
/** The agents of the app that were used since `after`, as its store has them. */
async function agents(after: number): Promise<Kept> {
  const file = globalStore(), at = storeAt(file), stamp = storeStamp(file);
  // Not written since then: nothing in it is newer.
  if (!at || at < after) return NONE;
  if (known?.file === file && known.stamp === stamp && known.after <= after) return known;
  // Each window had a list of its own once, then there was one for all of them, and now there is the table. A window that was not
  // opened since still has its list, so Cursor reads that too (and an agent that is in both is as the newer one says).
  const each: ((Agent | null)[] | null)[] = [], windows = within(workspaces()), theirs = new Set(windows.map(windowStore));
  for (const of of oldHeads.keys()) if (!theirs.has(of)) oldHeads.delete(of);
  for (const id of windows) each.push(await headsOfWindow(id, after));
  if (known?.file !== file) lately.clear();
  for (const [of, { until }] of lately) if (until < performance.now()) lately.delete(of);
  /** What was read of each agent just now. It counts when the store was the same all the time. */
  const now = new Map<string, { size: number; until: number; d: Record<string, any> }>();
  const found = await inStoreAt(file, (db): Kept => {
    now.clear();
    const kept = hasTable(db, 'cursorDiskKV'), isTable = hasTable(db, 'composerHeaders') && kept && text(db.prepare("SELECT value FROM cursorDiskKV WHERE key = 'composer.composerHeaders.migratedToTable'").get()) === '1';
    let one: (Agent | null)[] | null, there: string[] = [];
    if (isTable) {
      there = (db.prepare('SELECT composerId AS id FROM composerHeaders WHERE max(recency, coalesce(checkpointAt, 0)) > ?').all(after) as { id: string }[]).map(({ id }) => id);
      one = (db.prepare(`SELECT value FROM composerHeaders WHERE isArchived = 0 AND isSubagent = 0 AND max(recency, coalesce(checkpointAt, 0)) > ?
        ORDER BY recency DESC LIMIT ${MOST * 2}`).all(after) as object[]).map((row) => agentOf(parsed(text(row))));
    } else {
      one = hasTable(db, 'ItemTable') ? headsIn(text(db.prepare("SELECT value FROM ItemTable WHERE key = 'composer.composerHeaders'").get())) : null;
      // There are agents in here, and no list of them where one is known to be: that is another layout, not an empty one.
      const some = () => kept && db.prepare("SELECT 1 FROM cursorDiskKV WHERE key > 'composerData:' AND key < 'composerData;' LIMIT 1").get();
      if (!one && each.length && each.every((heads) => !heads) && some()) throw new Error('Cursor keeps its agents in a way that is not known here');
    }
    const inTable = new Set(there), found = [...each.flatMap((heads) => heads ?? []).filter((a) => a && !inTable.has(a.id)), ...one ?? []];
    const all = latestOf(found, after), read = kept ? db.prepare(KEPT) : null, long = kept ? db.prepare('SELECT octet_length(value) AS size FROM cursorDiskKV WHERE key = ?') : null;
    for (const a of all) {
      let d: Record<string, any> | undefined;
      // (One that cannot be read says nothing. The others do.)
      try {
        const key = `composerData:${a.id}`, size = (long?.get(key) as { size: number | null } | undefined)?.size ?? 0, old = lately.get(a.id);
        d = old?.size === size ? old.d : read?.get(key) as typeof d;
        if (d && d !== old?.d && d.status !== 'generating' && !d.asks) now.set(a.id, { size, until: performance.now() + 60_000 * (1 + 2 * Math.random()), d });
      } catch { continue; }
      if (!d) continue;
      a.status = d.status ?? undefined; a.why = d.why ?? undefined; a.asks = d.asks == null ? a.asks : !!d.asks;
      a.asked = Math.max(a.asked, time(d.asked)); a.checked = Math.max(a.checked, time(d.checked));
      a.model = typeof d.model === 'string' && d.model !== 'default' ? d.model : null;
      if (d.status === 'generating' || a.unfinished) try { a.doing = doingOf(db, a.id, d.last, d.chunks); } catch { /* Half of a message: no step. */ }
    }
    return { agents: all, there: inTable, table: isTable };
  });
  if (!found) return NONE;
  for (const [of, read] of now) lately.set(of, read);
  known = { file, stamp, after, ...found };
  return known;
}

/**
 * When the Cursor that is open now was started. 0: none is, or it went away without saying so and another program has its number.
 * `last`: when its store was last written, for where nobody can say when a program began.
 */
async function openSince(last: number): Promise<number> {
  const file = join(cursorData(), 'code.lock');
  try { const pid = Number(readFileSync(file, 'utf8').trim()), at = statSync(file).mtimeMs; return isStill(pid, at, await bornAt([pid]), last) ? at : 0; } catch { return 0; }
}
/**
 * How an agent of the app stands. "generating" is left in the store when Cursor is stopped in the middle of it, and stays there
 * until somebody opens that agent again: it counts only for a turn that began in the Cursor that is open now.
 */
function standing(a: Agent, turn: Turn | null, opened: number, now: number, table: boolean): Pick<SeenSession, 'status' | 'unended' | 'cut'> {
  // (An agent that goes on by itself writes more after that line, before the transcript does.)
  if (turn?.over && turn.at >= Math.max(a.asked, a.status === 'generating' ? a.checked : 0)) return turn.failed ? { status: 'failed' } : { status: 'idle', ...(turn.stopped ? { cut: true } : {}) };
  const working = a.status ? a.status === 'generating' : a.unfinished;
  const wrote = Math.max(a.asked, a.checked, turn?.at ?? 0);
  if (opened && a.asked >= opened) {
    if (a.asks) return { status: 'waiting' };
    if (working && wrote > now - SILENT) return { status: 'running' };
  }
  // The turn has begun, and the store does not have it yet.
  if (opened && table && turn && !turn.over && turn.at >= opened && turn.at > now - LATE) return { status: 'running' };
  if (a.status === 'aborted' && a.why === 'error') return { status: 'failed' };
  if (working || a.asks) return { status: 'idle', unended: true, cut: true };
  // (Its transcript goes on after what the store says, also when that is only a moment later, or the store has none of the words for one that is over.)
  if (!/^(?:completed|aborted)$/.test(a.status ?? '') || (table && turn && !turn.over && turn.at > Math.max(a.asked, a.checked))) return { status: 'idle', unended: true };
  return { status: 'idle', ...(a.status === 'aborted' ? { cut: true } : {}) };
}
/** Opens one agent in the Agents window. (Cursor asks nothing first: the link is one of its own. Versions before the table do not know it.) */
const hrefOf = (id: string) => (UUID.test(id) ? `cursor://anysphere.cursor-deeplink/agent?id=${id}` : null);

async function appSessions(after: number, now: number, written: Map<string, Written>, ofCommand: Set<string>): Promise<SeenSession[]> {
  const { agents: all, there, table } = await agents(after), opened = await openSince(storeAt(globalStore()));
  const found = all.map((a): SeenSession => {
    const at = written.get(a.id), turn = at ? turnOf(at.file) : null, how = standing(a, turn, opened, now, table), { status } = how;
    return { id: a.id, dir: a.dir, label: 'Cursor', title: a.title, model: a.model, ...how, doing: status === 'running' ? a.doing ?? stepIn(turn?.last) : undefined,
      startedAt: new Date(a.created).toISOString(), updatedAt: Math.max(a.asked, a.checked, turn?.at ?? 0), href: table ? hrefOf(a.id) : null, ...(opened ? {} : { shut: true }) };
  });
  if (!opened || !table) return found;
  // One that was just begun is in no list for up to a minute. Its transcript is there, under the name of the project's folder.
  const fresh = [...written].filter(([id, w]) => w.fresh && UUID.test(id) && !there.has(id) && !ofCommand.has(id));
  if (!fresh.length) return found;
  const dirs = new Map([...within(workspaces()).map(workspaceOf), ...all.map((a) => a.dir)].flatMap((dir) => (dir ? [[slugOf(dir), dir]] : [])));
  for (const [id, w] of fresh) {
    const dir = dirs.get(w.slug), turn = turnOf(w.file);
    if (dir && turn && turn.at >= opened && turn.at > now - LATE) found.push({ id, dir, label: 'Cursor', title: 'Cursor agent', model: null,
      status: turn.failed ? 'failed' : turn.over ? 'idle' : 'running', ...(turn.stopped && !turn.failed ? { cut: true } : {}), doing: turn.over ? undefined : stepIn(turn.last), startedAt: new Date(turn.at).toISOString(), updatedAt: turn.at, href: hrefOf(id) });
  }
  return found;
}

// ---------- the command ----------

const meta = cached((file) => { try { return parsed(readFileSync(file, 'utf8')); } catch (e) { if (gone(e)) return null; throw e; } });
/** Chats that were not used for long, and until when they are not looked at again: there can be thousands, so not all at once. */
const asleep = new Map<string, { until: number; at: number }>();
/** Whether a chat is open in a terminal. The command keeps this file while it has the chat open, and takes it away when it ends well. (One that crashed leaves it behind.) */
export const chatIsOpen = (folder: string) => existsSync(join(folder, 'store.db-wal'));
/** The chat whose store a file is, or null. `file`: a full path with every link followed, as the system tells it of a program that has it open. */
export function chatOf(file: string): string | null {
  let root: string;
  try { root = realpathSync(chatsHome()); } catch { return null; }
  return /^[0-9a-f]{32}[\\/]([\w-]{8,64})[\\/]store\.db(?:-wal|-shm)?$/.exec(relative(root, file))?.[1] ?? null;
}

/**
 * Whether a program still has the store of a chat, by its folder. SQLite holds a lock on the file with the end "-shm" for as long as a store
 * is open, which is what Linux tells. (Not the programs that run in the folder: a single answer for a script is no window, and works all the same.)
 */
const { isHeld, ask: askHolders } = holding((folder) => join(folder, process.platform === 'linux' ? 'store.db-shm' : 'store.db'));
/** One that has written nothing for this long may be one whose Cursor CLI is gone. (Also when its turn is over, or it has no transcript: what its hook said long ago would count as long as it seems to be open.) */
const QUIET = 15_000;

/** `matters`: gets the folders of the chats for which it counts whether a program has them. */
function commandSessions(after: number, now: number, written: Map<string, Written>, matters: Set<string>): SeenSession[] {
  const root = chatsHome(), found: SeenSession[] = [];
  for (const [chat, { until }] of asleep) if (until < performance.now()) asleep.delete(chat);
  for (const hash of within(root)) for (const id of within(join(root, hash))) {
    const chat = `${hash}/${id}`;
    if ((asleep.get(chat)?.at ?? Infinity) <= after || !ID.test(id)) continue;
    const folder = join(root, hash, id), store = join(folder, 'store.db'), at = Math.max(touched(store), touched(`${store}-wal`));
    if (at <= after) { asleep.set(chat, { until: performance.now() + 20_000 * (1 + 2 * Math.random()), at }); continue; }
    const said = meta(join(folder, 'meta.json'));
    // One without words, a helper, and one that does not say where it works (written before the command kept that).
    if (!said || said.hasConversation !== true || said.isSubagent || typeof said.cwd !== 'string' || !isAbsolute(said.cwd)) continue;
    const w = written.get(id), turn = w ? turnOf(w.file) : null, updatedAt = Math.max(at, turn?.at ?? 0);
    const quiet = now - updatedAt, left = chatIsOpen(folder), asks = left && quiet > QUIET; if (asks) matters.add(folder);
    const open = left && !(asks && isHeld(folder, quiet) === false), status = turn?.over ? turn.failed ? 'failed' : 'idle' : turn && open && updatedAt > now - SILENT ? 'running' : 'idle';
    // (It was at a step, or had not begun its answer. Of one that ends in an answer in words it is only not said that it is over.)
    const cut = status === 'idle' && !!turn && (turn.over ? turn.stopped : !turn.guess && stepIn(turn.last) !== 'Writing an answer');
    // (There are words in every one of these, so one whose transcript does not say that the turn is over, or that has none, can still be in it.)
    found.push({ id, dir: said.cwd, label: 'Cursor CLI', title: typeof said.title === 'string' && said.title ? said.title : 'Cursor CLI chat', model: null, status, ...(status === 'idle' && !turn?.over ? { unended: true } : {}), ...(cut ? { cut } : {}), ...(open ? {} : { shut: true }), doing: status === 'running' ? stepIn(turn!.last) : undefined,
      startedAt: new Date(time(said.createdAtMs) || at).toISOString(), updatedAt, href: null });
  }
  return found.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MOST);
}

/** The agents of the Cursor app and of `cursor-agent`. One that is in both is one: where it was used last says how it stands. */
export const cursorSessions: Reader = async (after) => {
  const now = Date.now(), written = transcripts(now), matters = new Set<string>(), first = commandSessions(after, now, written, matters);
  if (matters.size) await askHolders([...matters]);
  const command = matters.size ? commandSessions(after, now, written, matters) : first, app = await appSessions(after, now, written, new Set(command.map((s) => s.id)));
  const byId = new Map(app.map((s) => [s.id, s]));
  for (const s of command) {
    const other = byId.get(s.id);
    byId.set(s.id, !other ? s : other.updatedAt > s.updatedAt ? other : { ...s, model: other.model, href: other.href });
  }
  return [...byId.values()].filter((s) => s.updatedAt > after);
};

// ---------- what was said ----------

const when = (value: unknown) => { const at = typeof value === 'number' ? value : Date.parse(String(value ?? '')); return isTime(at) && at > 0 ? new Date(at).toISOString() : null; };
/** The last messages the app keeps of an agent. null: it has none by that id. */
async function wordsOfApp(id: string, limit: number): Promise<Said[] | null> {
  return inStoreAt(globalStore(), (db) => {
    if (!hasTable(db, 'cursorDiskKV')) return null;
    const get = db.prepare('SELECT value FROM cursorDiskKV WHERE key = ?'), kept = parsed(text(get.get(`composerData:${id}`))), said: Said[] = [];
    if (!kept) return null;
    // The oldest layout has the messages in here, later ones their ids, and the latest pieces of a list of their ids.
    const pieces = time(kept.headerLog?.chunkCount), piece = (n: number) => parsed(text(get.get(chunkKey(id, n))));
    for (let n = pieces || 1; n > 0 && said.length < limit; n--) {
      const heads = pieces ? piece(n - 1) : kept.fullConversationHeadersOnly?.length ? kept.fullConversationHeadersOnly : kept.conversation;
      for (let i = (Array.isArray(heads) ? heads.length : 0) - 1; i >= 0 && said.length < limit; i--) {
        const b = typeof heads[i]?.text === 'string' ? heads[i] : parsed(text(get.get(`bubbleId:${id}:${heads[i]?.bubbleId}`)));
        if (typeof b?.text === 'string' && b.text.trim()) said.unshift({ from: b.type === 1 ? 'you' : 'agent', text: b.text.trim(), at: when(b.createdAt) });
      }
    }
    return said;
  });
}
/** The same from a transcript. What somebody asked is in a tag of its own there, between things the app added. */
function wordsOfTranscript(file: string, limit: number): Said[] {
  const said: Said[] = [];
  let lines: string[];
  try { lines = tail(file, 4_000_000).lines; } catch (e) { if (gone(e)) return []; throw e; }
  for (let i = lines.length - 1; i >= 0 && said.length < limit; i--) {
    const o = parsed(lines[i]), parts = Array.isArray(o?.message?.content) ? o.message.content : [];
    if (o?.role !== 'user' && o?.role !== 'assistant') continue;
    const all = parts.flatMap((p: any) => (p?.type === 'text' && typeof p.text === 'string' ? [p.text] : [])).join('\n\n');
    const asked = [...all.matchAll(/<user_query>([\s\S]*?)<\/user_query>/g)].map((m) => m[1].trim()).join('\n\n');
    const words = o.role === 'user' ? asked || (/^\s*</.test(all) ? '' : all.trim()) : all.replaceAll('[REDACTED]', '').trim();
    if (words) said.unshift({ from: o.role === 'user' ? 'you' : 'agent', text: words, at: null });
  }
  return said;
}
export const cursorWords: Words = async (id, limit) => {
  if (!ID.test(id) || limit < 1) return [];
  const inApp = await wordsOfApp(id, limit), written = inApp?.length ? undefined : transcripts(Date.now()).get(id);
  return inApp?.length ? inApp : written ? wordsOfTranscript(written.file, limit) : [];
};
