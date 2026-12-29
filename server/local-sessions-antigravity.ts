// Google's Antigravity: its command line (`agy`), its app and its IDE. Each keeps its conversations in a folder of its own
// in ~/.gemini, with the same files in it (read from agy 1.5.28 and 1.6.4, the app 2.43.1 and the IDE 2.10.0):
//   conversation_summaries.db                                  one row for each conversation: its folders, and how it stands now
//   conversations/<id>.db                                      its steps, and which of the three it was begun in
//   brain/<id>/.system_generated/logs/transcript(_full).jsonl  what was said and done, a line for each step
// None of it is a promised interface: a version that keeps them another way is one that could not be read. A turn that was
// cut off (its app was killed) still says "running" in there. `agy conversations list`, which is documented, knows better:
// it says which conversations are open. The files with a "daemon" in their path hold a key, and are never opened.
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join, relative, resolve } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { commandStep, toolStep } from '../shared/steps.ts';
import { inStoreAt } from './app-stores.ts';
import { run } from './config.ts';
import { cached, linesBack, remembered, stampOf } from './last-lines.ts';
import { isTime, SILENT, type Said, type SeenSession, type Words } from './session-types.ts';

/** `listed`: only its list tells of it, and not how it stands. It was open nowhere at that time, 0 when it was open (as in session-apps.ts). */
export type AntigravitySession = SeenSession & { listed?: { shutAt: number } };

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const CLI = 'antigravity-cli', APP = 'antigravity', IDE = 'antigravity-ide';
const LABELS: Record<string, string> = { [CLI]: 'Antigravity CLI', [APP]: 'Antigravity', [IDE]: 'Antigravity IDE' };
const home = (of: string) => join(homedir(), '.gemini', of);
const lastOnes = () => join(home(CLI), 'cache', 'last_conversations.json');
/** When a file was last written, 0 when there is none. */
const touched = (file: string) => { try { return statSync(file).mtimeMs; } catch { return 0; } };

// ---------- what `agy` itself says ----------

/** The folder of each conversation that is the last one of a folder. */
function folders(): Map<string, string> {
  const file = lastOnes();
  let text: string;
  try { if (statSync(file).size > 4_000_000) return new Map(); text = readFileSync(file, 'utf8'); }
  catch (e) { if (['ENOENT', 'ENOTDIR'].includes((e as NodeJS.ErrnoException).code ?? '')) return new Map(); throw e; }
  const of = new Map<string, string>();
  for (const [dir, id] of Object.entries(JSON.parse(text) ?? {})) if (typeof id === 'string' && UUID.test(id) && isAbsolute(dir) && !of.has(id)) of.set(id, dir);
  return of;
}

interface Listed { id: string; open: boolean; at: number }
/** The rows of `agy conversations list`: id, size, when, state, title. The title can be the first thing that was asked, so the reading stops before it. */
export function listedIn(out: string): Listed[] {
  if (/^\s*No saved conversations found\./.test(out)) return [];
  if (!/^\s*Saved conversations:/.test(out)) throw new Error('This is not the list of conversations as it is known');
  return out.split('\n').flatMap((line) => {
    const [, id, y, mo, d, h, mi, state] = /^([0-9a-f-]{36})\s+[\d.]+ [KMGT]?B\s+(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d)\s+(active|idle)\b/.exec(line) ?? [];
    return id && UUID.test(id) ? [{ id, open: state === 'active', at: new Date(+y, +mo - 1, +d, +h, +mi).getTime() }] : [];
  });
}
/** Whether this version has the list. An older one could take the words for something else, so it is not asked. */
export const hasList = (version: string) => {
  const [a, b, c] = (/(\d+)\.(\d+)\.(\d+)/.exec(version)?.slice(1) ?? [0, 0, 0]).map(Number);
  return a !== 1 ? a > 1 : b !== 5 ? b > 5 : c >= 19;
};

/** `asked`: when, by the clock that files go by. `since`: by one that only goes on, for how old it is. */
interface Answer { asked: number; since: number; rows: Promise<Listed[] | null> }
let latest: Answer | null = null;
/** null: there is no `agy` here that can say. */
async function ask(): Promise<Listed[] | null> {
  const version = await run('agy', ['--version'], { timeoutMs: 5000 }).catch(() => '');
  // (The oldest first: that is its only order by time. So it is asked for all of them.)
  return hasList(version) ? listedIn(await run('agy', ['conversations', 'list', '--sort', 'age', '--limit', '0'], { timeoutMs: 5000 })) : null;
}
/** The list, asked for every half minute, or now. */
function listed(now: boolean): Answer {
  if (!latest || now || performance.now() - latest.since > 30_000) latest = { asked: Date.now(), since: performance.now(), rows: ask() };
  return latest;
}
/** Whether a conversation of the CLI is open in a process now. null: nobody here can say. */
export async function openNow(id: string): Promise<boolean | null> {
  const rows = await listed(true).rows.catch(() => null);
  return rows?.find((row) => row.id === id)?.open ?? null;
}
let told: { since: number; rows: Listed[] } | null = null;
/** The same as it was lately. The command takes most of a second: nobody waits for it, its answer is there for the next look. */
function openLately(id: string): boolean | null {
  const { since, rows } = listed(false);
  rows.then((rows) => { if (rows) told = { since, rows }; }, () => {});
  return told && performance.now() - told.since < 90_000 ? told.rows.find((row) => row.id === id)?.open ?? null : null;
}

export interface Conversation extends Listed { dir: string; asked: number }
/** The last conversation of each folder that was used since `after`, as `agy` lists them. */
export async function antigravityConversations(after: number, now: boolean): Promise<Conversation[]> {
  const of = folders();
  if (!of.size) return [];
  const { asked, rows } = listed(now);
  return (await rows ?? []).flatMap((row) => (of.has(row.id) && row.at > after ? [{ ...row, dir: of.get(row.id)!, asked }] : []));
}

// ---------- its stores ----------

/** The fields of a protobuf message by their number: numbers, and bytes as they are. Only what is asked for here is known by name. */
export function fieldsIn(bytes: Uint8Array): Map<number, number | Uint8Array> {
  const fields = new Map<number, number | Uint8Array>();
  let at = 0;
  const number = () => { let value = 0, by = 1; for (;;) { const byte = bytes[at++]; if (byte === undefined) throw new Error('cut off'); value += (byte & 127) * by; if (byte < 128) return value; by *= 128; } };
  try {
    while (at < bytes.length) {
      const key = number(), kind = key & 7;
      if (kind === 0) fields.set(Math.floor(key / 8), number());
      else if (kind === 2) { const size = number(); if (at + size > bytes.length) break; fields.set(Math.floor(key / 8), bytes.subarray(at, at += size)); }
      else if (kind === 1) at += 8; else if (kind === 5) at += 4; else break;
    }
  } catch { /* What was read so far. */ }
  return fields;
}
/** CascadeTrajectorySummary: when it was made, and why its last turn ended (ExecutorTerminationReason: 1 is an error, 2 is USER_CANCELED). */
const MADE = 7, ENDED = 28, ERROR = 1, CANCELED = 2;
/** CascadeRunStatus. Any other word of it, one of a later version too, is not taken for work. */
const AT_WORK = /^CASCADE_RUN_STATUS_(?:RUNNING|BUSY|CANCELING)$/;

interface Row { id: string; title: string; dir: string | null; at: number; asked: number; made: number; busy: boolean;
  /** Its last turn is over, in the one word that says so. */
  over: boolean; waits: boolean | null; error: boolean; killed: boolean; stopped: boolean }
/** Times are kept as "2026-12-24 05:09:00.026639+00:00". One that never was is in the year 1. */
const timeOf = (at: unknown) => Math.max(0, Date.parse(String(at ?? '').replace(' ', 'T')) || 0);
/** The first folder it works in. "" when it works in none, null when that is not on this computer. */
function dirOf(uris: string): string | null {
  let all: unknown;
  try { all = JSON.parse(uris || '[]'); } catch { return null; }
  if (!Array.isArray(all)) return null;
  if (!all.length) return '';
  for (const uri of all) try { return fileURLToPath(String(uri)); } catch { /* On another computer. */ }
  return null;
}

/** Its conversations that are at work, or were used since `after`. Not its helpers: they are part of what somebody else does. */
async function rowsOf(of: string, after: number): Promise<Row[] | null> {
  return inStoreAt(join(home(of), 'conversation_summaries.db'), (db) => {
    const has = new Set((db.prepare("SELECT name FROM pragma_table_info('conversation_summaries')").all() as { name: string }[]).map((c) => c.name));
    for (const name of ['conversation_id', 'workspace_uris', 'status', 'last_modified_time']) if (!has.has(name)) throw new Error('Antigravity keeps its conversations in a way that is not known here');
    // Columns came with the versions: has_waiting_steps with 1.6. (Its non_top_level is no helper: a run of `agy -p` has it.)
    const col = (name: string, otherwise: string) => (has.has(name) ? name : `${otherwise} AS ${name}`), only = (name: string, rule: string) => (has.has(name) ? ` AND ${name} ${rule}` : '');
    const rows = db.prepare(`SELECT conversation_id, workspace_uris, status, last_modified_time, ${col('title', "''")}, ${col('preview', "''")}, ${col('last_user_input_time', "''")}, ${col('killed', '0')},
        ${col('has_waiting_steps', 'NULL')}, ${col('not_fully_idle', '0')}, ${col('app_data_dir', "''")}, ${col('raw_summary', 'NULL')} FROM conversation_summaries
      WHERE (last_modified_time > ? OR status LIKE 'CASCADE_RUN_STATUS_%ING' OR status = 'CASCADE_RUN_STATUS_BUSY')${only('parent_conversation_id', "= ''")}${only('nesting_depth', '= 0')}
      ORDER BY last_modified_time DESC LIMIT 60`).all(new Date(after - 86_400_000).toISOString().replace('T', ' ').slice(0, 19)) as unknown as (Record<string, string> & { killed: number; not_fully_idle: number | null; has_waiting_steps: number | null; raw_summary: Uint8Array | null })[];
    return rows.flatMap((r) => {
      // One that was taken over from another of the three is told by that one.
      if (!UUID.test(r.conversation_id) || (r.app_data_dir !== of && r.app_data_dir in LABELS && existsSync(home(r.app_data_dir)))) return [];
      const more = r.raw_summary ? fieldsIn(r.raw_summary) : new Map(), when = more.get(MADE), made = when instanceof Uint8Array ? Number(fieldsIn(when).get(1) ?? 0) * 1000 : 0;
      return [{ id: r.conversation_id, title: r.title || r.preview, dir: dirOf(r.workspace_uris), at: timeOf(r.last_modified_time), asked: timeOf(r.last_user_input_time), made: isTime(made) ? made : 0,
        busy: AT_WORK.test(r.status) && !r.killed, over: (r.status === 'CASCADE_RUN_STATUS_IDLE' && !r.has_waiting_steps && !r.not_fully_idle) || !!r.killed, waits: r.has_waiting_steps == null ? null : !!r.has_waiting_steps, error: more.get(ENDED) === ERROR, killed: !!r.killed, stopped: !!r.killed || more.get(ENDED) === CANCELED }];
    });
  });
}
/** The same rows while nothing was written. (What is at work is looked at each time: its steps are in files of their own.) */
const known = new Map<string, { key: string; rows: Row[] }>();
async function rows(of: string, after: number): Promise<Row[] | null> {
  // (By the minute: `after` moves on all the time.)
  const store = join(home(of), 'conversation_summaries.db'), key = [stampOf(store), stampOf(`${store}-wal`), Math.floor(after / 60_000)].join(' '), old = known.get(of);
  if (old?.key === key) return old.rows;
  const read = await rowsOf(of, after);
  if (read) known.set(of, { key, rows: read });
  return read;
}

const conversationFile = (of: string, id: string) => join(home(of), 'conversations', `${id}.db`);
/** Something out of the store of one conversation. undefined when that cannot be read now. */
async function inConversation<T>(of: string, id: string, look: (db: DatabaseSync) => T): Promise<T | undefined> {
  try { return (await inStoreAt(conversationFile(of, id), look)) ?? undefined; } catch { return undefined; }
}
/**
 * The conversation that a file is of, or null: its store, or the file that `agy` keeps locked in "presence" for as long as a process has the
 * conversation open (its own words for that are in the program, 1.6.4: presence.LockPath, tryLockExclusive; by that it knows itself what is
 * open elsewhere). `file`: a full path with every link followed, as the system tells it of a program that has it open.
 */
export function conversationOf(file: string): string | null {
  for (const of of [CLI, APP, IDE]) try {
    const id = /^(?:conversations[\\/]([0-9a-f-]{36})\.db(?:-wal|-shm)?|presence[\\/][^\\/]*?([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})[^\\/]*)$/.exec(relative(realpathSync(home(of)), file))?.slice(1).find(Boolean);
    if (id && UUID.test(id)) return id;
  } catch { /* It has none. */ }
  return null;
}
/**
 * Whether a conversation of the CLI is open, and is the only one that a process which began at `began` can have in this folder, by what
 * `agy` says now. No other one of the folder is open or was written since then: the process could have gone on to that one. One
 * whose folder is not known counts as one of this folder.
 */
export async function onlyOpen(id: string, dir: string, began: number): Promise<boolean> {
  const all = await listed(true).rows.catch(() => null), last = folders();
  if (!began || !all?.some((row) => row.id === id && row.open)) return false;
  const stored = new Map((existsSync(join(home(CLI), 'conversation_summaries.db')) ? await rowsOf(CLI, began) ?? [] : []).map((r) => [r.id, r]));
  const here = (other: string) => { const at = stored.get(other)?.dir, its = at === '' ? homedir() : at ?? last.get(other); return !its || resolve(its) === resolve(dir); };
  // (The list tells the time by the minute.)
  return !all.some((row) => row.id !== id && (row.open || Math.max(row.at + 60_000, stored.get(row.id)?.at ?? 0) >= began) && here(row.id));
}
/** Whether one of its latest steps waits for you (CortexStepStatus 9), for versions that do not say so in the row. Looked up again when the store of the conversation was written. */
const waiting = remembered<{ stamp: string; waits: boolean | undefined }>();
async function waitsIn(of: string, id: string): Promise<boolean | undefined> {
  const file = conversationFile(of, id), stamp = `${stampOf(file)} ${stampOf(`${file}-wal`)}`, old = waiting.get(file);
  if (old?.stamp === stamp) return old.waits;
  const waits = await stepWaits(of, id);
  if (waits !== undefined) waiting.set(file, { stamp, waits });
  return waits;
}
const stepWaits = (of: string, id: string) => inConversation(of, id, (db) => (db.prepare('SELECT status FROM steps ORDER BY idx DESC LIMIT 8').all() as { status: number }[]).some((s) => s.status === 9));
/** Begun in the editor (CortexTrajectorySource 22, "VSCODE"). The app and the IDE keep theirs in one folder. That never changes, so it is asked once. */
const sources = remembered<number>();
async function fromEditor(id: string): Promise<boolean> {
  const source = sources.get(id) ?? await inConversation(APP, id, (db) => (db.prepare('SELECT source FROM trajectory_meta LIMIT 1').get() as { source: number } | undefined)?.source);
  if (source !== undefined) sources.set(id, source);
  return source === 22;
}

// ---------- what is said and done in one ----------

interface Line { source?: string; type?: string; status?: string; created_at?: string; model?: string; content?: string; tool_calls?: { name?: string; args?: Record<string, unknown> }[] }
const transcript = (of: string, id: string, whole = '') => join(home(of), 'brain', id, '.system_generated', 'logs', `transcript${whole}.jsonl`);
/** Its lines from the last one back. Half a line is one that is being written. */
function* stepsBack(file: string, bytes: number): Generator<Line> {
  let left = bytes;
  for (const text of linesBack(file)) {
    if ((left -= text.length) < 0) return;
    try { const line = JSON.parse(text); if (line && typeof line === 'object') yield line; } catch { /* Empty, or half. */ }
  }
}

/** Its tools by the names that shared/steps.ts knows. */
const TOOLS: Record<string, string> = { view_file: 'read', read_file: 'read', write_to_file: 'write', write_file: 'write', edit_file: 'edit', replace_file_content: 'edit',
  multi_replace_file_content: 'edit', list_dir: 'ls', find_by_name: 'glob', grep_search: 'grep', search_web: 'websearch', read_url_content: 'webfetch', invoke_subagent: 'agent', browser_subagent: 'browser' };
export function antigravityStep(name: string, args: Record<string, unknown> = {}): string {
  // An argument is written down as JSON inside of the JSON: "\"npm test\"".
  const plain = (...keys: string[]) => { const value = keys.map((k) => args[k]).find((v) => typeof v === 'string') as string | undefined; try { return value && String(JSON.parse(value)); } catch { return value; } };
  if (name === 'run_command') return commandStep(plain('CommandLine') ?? '');
  return toolStep(TOOLS[name] ?? name, { path: plain('Path', 'AbsolutePath', 'TargetFile') });
}
// Linux can reuse an inode immediately after unlink. A replacement can have the
// same length and restored mtime. Allow a filesystem clock tick before caching.
function transcriptStamp(file: string): string {
  try {
    const { dev, ino, size, mtimeMs, ctimeMs } = statSync(file);
    if (Date.now() - ctimeMs < 1000) return '';
    return [dev, ino, size, mtimeMs, ctimeMs].join(' ');
  } catch { return ''; }
}

/** The latest step of the current turn and the model that took it. */
const latestIn = cached((file): { doing?: string; model: string | null } => {
  let doing: string | null | undefined, model: string | null = null;
  for (const line of stepsBack(file, 1_000_000)) {
    // Something you said began this turn: what is before it is over.
    if (line.type === 'USER_INPUT') doing ??= null;
    if (line.type !== 'PLANNER_RESPONSE') continue;
    const call = line.tool_calls?.at(-1);
    if (doing === undefined) doing = call?.name ? antigravityStep(call.name, call.args ?? {}) : 'Writing an answer';
    if (line.model) { model = line.model; break; }
  }
  return { doing: doing ?? undefined, model };
}, transcriptStamp);

// ---------- all of it ----------

/**
 * How one stands that says it is at work. What wrote something in the last minute is. After that it is asked whether it is
 * open at all; where nobody can say (the app and the IDE have no such list), half an hour of silence is the end of a turn. One
 * that waits for you writes nothing while it does. `shut`: it is over because it is open nowhere.
 */
async function standingOf(of: string, r: Row, at: number): Promise<'running' | 'waiting' | 'idle' | 'shut'> {
  const quiet = Date.now() - at, open = quiet > 60_000 && of === CLI ? openLately(r.id) : null;
  if (open === false) return 'shut';
  if (r.waits ?? await waitsIn(of, r.id)) return 'waiting';
  return open || quiet < SILENT ? 'running' : 'idle';
}

/** So many of the latest rows that say nothing of a step that waits are looked into. Of the others it is not known whether they wait. */
const LATEST = 5;
/** Whether any of the three has a store that says how its conversations stand. Before agy had one there was only its list. */
export const antigravityStored = () => [CLI, APP, IDE].some((of) => existsSync(join(home(of), 'conversation_summaries.db')));
async function sessionsOf(of: string, after: number): Promise<AntigravitySession[]> {
  if (!existsSync(join(home(of), 'conversation_summaries.db'))) return of === CLI ? fromList(after) : [];
  const found = await rows(of, after);
  // (No SQLite in this version of Node.)
  if (!found) return of === CLI ? fromList(after) : [];
  const sessions = await Promise.all(found.map(async (r, i): Promise<SeenSession | null> => {
    const file = conversationFile(of, r.id), log = transcript(of, r.id);
    // Its row is not written with every step of a turn. Its files are.
    const updatedAt = r.busy ? Math.max(r.at, touched(file), touched(`${file}-wal`), touched(log)) : r.at;
    if (updatedAt <= after || r.dir === null) return null;
    const editor = of === IDE || (of === APP && await fromEditor(r.id));
    // A step that waits is one that waits for you, whatever the row says besides: agy 1.6.4 has "Step is WAITING for user approval" for that
    // state, and counts such a row among the ones at work without looking at its status (has_waiting_steps = 1 OR (killed = 0 AND ...)).
    // (A version whose rows do not say it can have one that is idle there and waits all the same. Its steps tell, and only the latest ones are looked into. undefined: it is not known.)
    const waits = r.killed || (r.waits == null && r.busy) ? false : r.waits ?? (i < LATEST ? await waitsIn(of, r.id) : undefined), goes = r.busy || (!!waits && !(r.stopped && r.over)), how = goes ? await standingOf(of, r, updatedAt) : r.error ? 'failed' : 'idle', status = how === 'shut' ? 'idle' : how, { doing, model } = latestIn(log);
    return { id: r.id, dir: r.dir || homedir(), label: editor ? LABELS[IDE] : LABELS[of], title: r.title || 'Antigravity conversation', model, status, ...(status === 'idle' && (goes || !r.over || (r.waits == null && waits !== false)) ? { unended: true } : {}), ...(status === 'idle' && (goes || r.stopped) ? { cut: true } : {}), ...(how === 'shut' ? { shut: true } : {}), doing: status === 'running' ? doing : undefined,
      startedAt: new Date(r.made || r.asked || updatedAt).toISOString(), updatedAt,
      // Its extension (google.google-antigravity 1.14) opens this one conversation. It looks in the folder it shares with the app, and not in the IDE's old one.
      href: editor && of === APP ? `antigravity-ide://google.google-antigravity/open-conversation?cascadeId=${r.id}` : null };
  }));
  return sessions.filter((s) => s !== null);
}
/** A version that has no such store yet: only the last conversation of each folder, and how it stands only its hook can say. */
const fromList = async (after: number): Promise<AntigravitySession[]> => (await antigravityConversations(after, false)).map((c) => ({ id: c.id, dir: c.dir, label: LABELS[CLI], title: 'Antigravity conversation',
  model: null, status: 'idle', unended: true, startedAt: new Date(c.at).toISOString(), updatedAt: c.at, href: null, listed: { shutAt: c.open ? 0 : c.asked } }));

export const antigravitySessions = async (after: number): Promise<AntigravitySession[]> => {
  const seen = new Set<string>();
  return (await Promise.all([CLI, APP, IDE].map((of) => sessionsOf(of, after)))).flat().filter((s) => !seen.has(s.id) && seen.add(s.id)).sort((a, b) => b.updatedAt - a.updatedAt);
};

/** What you typed, without what Antigravity adds to it (the time, the files that are open, a changed setting). */
const typed = (text: string) => (/<USER_REQUEST>\n?([\s\S]*?)(?:\n?<\/USER_REQUEST>|$)/.exec(text)?.[1] ?? text.replace(/<([A-Z_]+)>[\s\S]*?<\/\1>/g, '')).trim();
export const antigravityWords: Words = async (id, limit) => {
  if (!UUID.test(id)) return [];
  // (The shorter of the two files cuts off what is long.)
  const file = [CLI, APP, IDE].flatMap((of) => [transcript(of, id, '_full'), transcript(of, id)]).find((f) => touched(f)), said: Said[] = [];
  if (!file) return [];
  for (const line of stepsBack(file, 8_000_000)) {
    if (said.length >= limit) break;
    const from = line.type === 'USER_INPUT' && line.source === 'USER_EXPLICIT' ? 'you' : line.type === 'PLANNER_RESPONSE' ? 'agent' : null;
    const text = from && typeof line.content === 'string' ? (from === 'you' ? typed(line.content) : line.content.trim()) : '';
    if (from && text) said.push({ from, text, at: line.created_at ?? null });
  }
  return said.reverse();
};
