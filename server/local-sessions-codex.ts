// The Codex sessions on this computer: the desktop app (it is called "ChatGPT" now), a terminal, `codex exec`, an editor, or
// any other app that runs Codex. Three things of Codex are read, and nothing is written or asked:
//   ~/.codex/state_<n>.sqlite     the list of threads
//   ~/.codex/sessions/…/*.jsonl   what went on in each ("rollout"): when a turn began and ended, and its latest step
//   ~/.codex/logs_<n>.sqlite      only whether an approval was given since it was asked for
// Codex writes nowhere that it waits for you. It can be told from the rest: under the rules of this turn a person decides,
// and a call that needs a decision has no answer yet (`asksYou`). Its own server knows it for certain, but whoever
// connects to that changes the name it goes by (USER_AGENT_SUFFIX, initialize_processor.rs), so it is not asked for a list.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { toolStep } from '../shared/steps.ts';
import { holding } from './agent-processes.ts';
import { isIn, readStore, sqliteHere, type Sqlite } from './app-stores.ts';
import { cached, endsWhole, growing, linesBack, lookAt } from './last-lines.ts';
import { SILENT, type Said, type SeenSession, type Words } from './session-types.ts';

/** `originator`: what the app that began it calls itself. */
export type CodexSession = SeenSession & { originator?: string };

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const codexHome = () => process.env.CODEX_HOME || join(homedir(), '.codex');
/** Its databases can be kept apart from the rest. */
const storeHome = () => process.env.CODEX_SQLITE_HOME || codexHome();

/** A line, or null when it is empty, half written, or no line of Codex. */
const parsed = (line: string): any => { try { const o = line ? JSON.parse(line) : null; return o?.payload && typeof o.payload === 'object' ? o : null; } catch { return null; } };
/** When a file was last written: 0 when there is none. One that is there and cannot be looked at is not missing: that fails. */
const touched = (file: string) => lookAt(file)?.at ?? 0;

// ---------- the turn that is going on, or the last one ----------

/** Who decides what needs a decision: a policy ("never", "on-request", "untrusted", or `{ granular }`), and a person or Codex's own reviewer. */
interface Rules { policy: unknown; reviewer: unknown }
/** `guess`: that it goes on is only taken from how much there is without a word of it. */
export interface Turn { on: boolean; guess?: true; end?: 'done' | 'failed' | 'stopped'; rules?: Rules }

const TELLING = /"(?:task_started|task_complete|turn_aborted|turn_context)"/;
/**
 * The last turn in a rollout. A turn can write many megabytes, so the line that began or ended it is looked for from the
 * end back, and after that only what was added is read. Where it is not in the last part of a very long file (`cut`), the turn
 * goes on and began before that. null: there was none yet, or there is no file. One that is there and cannot be read fails:
 * how it stands is not known then, and it is not over.
 */
export const codexTurn = growing<Turn>((lines, known, cut) => {
  let turn: Turn | null = null, rules: Rules | undefined;
  for (const line of lines) {
    const said = TELLING.test(line.slice(0, 400)) ? parsed(line) : null, p = said?.payload;
    if (said?.type === 'turn_context') rules ??= { policy: p.approval_policy, reviewer: p.approvals_reviewer };
    if (said?.type !== 'event_msg') continue;
    if (p.type === 'task_started') turn = { on: true };
    else if (p.type === 'task_complete') turn = { on: false, end: p.error ? 'failed' : 'done' };
    else if (p.type === 'turn_aborted') turn = { on: false, end: 'stopped' };
    if (turn) break;
  }
  // The rules are written after the turn began, so they can come in a later read than that.
  return turn ? { ...turn, rules } : cut ? { on: true, guess: true, rules: rules ?? known?.rules } : known && { ...known, rules: rules ?? known.rules };
});

/** The latest step of the turn that is going on, told by its kind. */
const codexStep = cached((file) => {
  let left = 2_000_000, last = true;
  for (const line of linesBack(file, 0, true)) {
    const said = parsed(line), p = said?.payload;
    // The line at the end is still being written: what is going on is in there.
    if (last && line && !said) return undefined;
    last = false;
    if (said?.type === 'event_msg' && p.type === 'task_started') return undefined; // What is before it is over.
    const item = said?.type === 'event_msg' && p.type === 'item_completed' ? p.item : null;
    const step = !item ? (p?.type === 'function_call' || p?.type === 'custom_tool_call' ? toolStep(String(p.name)) : undefined)
      : item.type === 'CommandExecution' ? toolStep('exec', { command: item.command ?? '' }) : item.type === 'FileChange' ? toolStep('Edit', { file_path: Object.keys(item.changes ?? {})[0] })
      : item.type === 'McpToolCall' ? toolStep(String(item.tool)) : item.type === 'AgentMessage' ? 'Writing an answer' : item.type === 'Reasoning' ? 'Thinking it over' : undefined;
    if (step) return step;
    if ((left -= line.length) < 0) break;
  }
  return undefined;
});

// ---------- whether it waits for you ----------

/** A call of the turn that is going on that has had no answer yet. What it wants to run stays in the file. */
interface Call {
  at: number;
  kind: 'question' | 'permission' | 'command' | 'wait';
  /** It says itself that it needs more than the sandbox allows. */
  escalates: boolean;
  /** Codex gives a call that runs this long an answer in between, whatever becomes of it. (Not while it waits for you.) */
  limit: number;
}
/** MAX_YIELD_TIME_MS in unified_exec/mod.rs, and the default of code mode in config/mod.rs. */
const YIELDS = 30_000;
/** (`wait` never asks by itself. Codex holds its answer back for as long as the script it waits for asks you something: wait_until_clear in code_mode/wait_handler.rs.) */
const KIND: Record<string, Call['kind']> = {
  request_user_input: 'question', request_permissions: 'permission', wait: 'wait',
  exec: 'command', exec_command: 'command', shell: 'command', shell_command: 'command', local_shell: 'command', apply_patch: 'command',
};

const openCalls = cached((file): Call[] => {
  const answered = new Set<string>(), open: Call[] = [];
  let left = 2_000_000, last = true;
  for (const line of linesBack(file, 0, true)) {
    // Something is being written right now, so it does not wait.
    if (last && line && !parsed(line)) return [];
    last = false;
    if ((left -= line.length) < 0) break;
    if (!/_call(?:_output)?"|"task_started"/.test(line.slice(0, 400))) continue;
    const said = parsed(line), p = said?.payload;
    if (said?.type === 'event_msg' && p.type === 'task_started') break;
    if (said?.type !== 'response_item' || typeof p.call_id !== 'string') continue;
    if (/_call_output$/.test(p.type)) { answered.add(p.call_id); continue; }
    const words = String(p.arguments ?? p.input ?? ''), name = p.type === 'local_shell_call' ? 'local_shell' : String(p.name);
    // In code mode a script calls the tools, so the question can be in there.
    const kind = name === 'exec' && /\brequest_user_input\s*\(/.test(words) ? 'question' : Object.hasOwn(KIND, name) ? KIND[name] : undefined;
    // (Up to 0.110 a tool of the same name waited for other agents, an hour if need be. That one says nothing of you.)
    if (!kind || answered.has(p.call_id) || (kind === 'wait' && !/"cell_id"/.test(words))) continue;
    open.push({ at: Date.parse(said.timestamp) || 0, kind, escalates: /require_escalated|with_additional_permissions/.test(words),
      limit: Math.max(YIELDS, ...[...words.matchAll(/yield_time_ms\\?["']?\s*[:=]\s*(\d{1,8})/g)].map((m) => Number(m[1]))) });
  }
  return open;
});

/** How long a call that needs a decision may go without an answer before it is said to wait: one that a rule of yours lets through is done by then. */
const SOON = 3000, SLACK = 5000;
/** Whether one of these calls waits for a person. `approved`: when you last said yes to something in this thread since then, or 0. */
export function asksYou(calls: Call[], rules: Rules | undefined, approved: (since: number) => number, now = Date.now()): boolean {
  if (calls.some((c) => c.kind === 'question')) return true;
  const { policy = 'on-request', reviewer = 'user' } = rules ?? {}, fine = (policy as { granular?: Record<string, boolean> } | null)?.granular;
  if (reviewer !== 'user' || policy === 'never') return false;
  if (calls.some((c) => c.kind === 'permission') && (!fine || fine.request_permissions)) return true;
  if (fine && !fine.sandbox_approval && !fine.rules) return false;
  return calls.some((c) => {
    if (c.kind !== 'command' && c.kind !== 'wait') return false;
    // In a folder you do not trust every command needs a yes. Elsewhere the one that says so, and one that is past its time.
    const patience = c.kind === 'command' && (policy === 'untrusted' || c.escalates) ? SOON : c.limit + SLACK;
    if (now - c.at < patience) return false;
    const yes = approved(c.at);
    // It runs since you said yes. Past its time there is another question: one script can ask more than once.
    return !yes || now - yes > c.limit + SLACK;
  });
}

/** The newest store of a kind ("state_5.sqlite"). A folder that is there and cannot be read is not an empty one. */
function newest(kind: string): string | null {
  let files: string[];
  try { files = readdirSync(storeHome()); } catch (e) { if (['ENOENT', 'ENOTDIR'].includes((e as NodeJS.ErrnoException).code ?? '')) return null; throw e; }
  const n = (f: string) => Number(new RegExp(`^${kind}_(\\d+)\\.sqlite$`).exec(f)?.[1] ?? -1), best = files.filter((f) => n(f) >= 0).sort((a, b) => n(b) - n(a))[0];
  return best ? join(storeHome(), best) : null;
}
/** When you last approved something in a thread, by Codex's own log. 0: not since then, or the log does not say. */
function approvedAt(sqlite: Sqlite, id: string, since: number): number {
  try {
    const path = newest('logs');
    return path ? readStore(sqlite, path, (db) => Number(db.prepare(`SELECT max(ts) AS at FROM logs WHERE thread_id = ? AND ts >= ? AND target = 'codex_core::session::handlers'
      AND (instr(feedback_log_body, 'operation="exec_approval"') > 0 OR instr(feedback_log_body, 'operation="patch_approval"') > 0)`).get(id, Math.floor(since / 1000))?.at ?? 0) * 1000) : 0;
  } catch { return 0; } // It is only a log: without it the call counts as not answered.
}

// ---------- the threads ----------

/** The app a session is in, by the name that app gave to Codex. */
export function codexLabel(originator: string | null): string {
  const from = (originator ?? '').trim();
  if (/desktop/i.test(from)) return 'Codex desktop'; // "Codex Desktop", "codex_work_desktop"
  if (/vs ?code/i.test(from)) return 'Codex in VS Code'; // "codex_vscode"
  if (/jetbrains|intellij/i.test(from)) return 'Codex in JetBrains';
  if (/xcode/i.test(from)) return 'Codex in Xcode';
  // The terminal ("codex-tui", "codex_cli_rs"), `codex exec`, and the ones that OpenWorld began.
  if (!from || /^(?:codex(?:[-_ ](?:tui|cli|cli_rs|exec|app_server_daemon|backend))?|openworld)$/i.test(from)) return 'Codex';
  return /^[a-z][\w .-]{1,23}$/i.test(from) ? `Codex in ${from.replace(/^codex[-_ ]/i, '')}` : 'Codex';
}

/** No more of a title is read (characters). Codex takes the whole of what it was asked for one: 300 KB at times. */
const LONGEST = 2000;
interface Row { id: string; cwd: string; title: string | null; originator: string | null; model: string | null; source: string; createdAt: number; updatedAt: number; file: string }
/** What this version calls the columns that are asked for. (Times as numbers with a point: a whole one that is far too large would fail the reading of every row.) One without those that it cannot do without is not known: that fails. */
function columnsOf(db: DatabaseSync) {
  const has = new Set(db.prepare("SELECT name FROM pragma_table_info('threads')").all().map((c) => String(c.name)));
  const time = (c: string) => has.has(`${c}_ms`) ? `${c}_ms` : has.has(c) ? `${c} * 1000` : 'NULL', or = (c: string, none: string) => has.has(c) ? c : none;
  if (!['id', 'cwd', 'rollout_path', 'source'].every((c) => has.has(c)) || time('updated_at') === 'NULL') throw new Error('This is not the list of Codex threads as it is known');
  return { updated: time('updated_at'), archived: or('archived', '0'), originator: or('originator', 'NULL'), attachedTo: or('attached_thread_parent_id', 'NULL'),
    row: `id, cwd, substr(coalesce(nullif(${or('name', 'NULL')}, ''), nullif(${or('title', 'NULL')}, '')), 1, ${LONGEST}) AS title, ${or('originator', 'NULL')} AS originator, ${or('model', 'NULL')} AS model, source,
      coalesce(${time('created_at')}, 0) * 1.0 AS createdAt, ${time('updated_at')} * 1.0 AS updatedAt, rollout_path AS file` };
}

/** Codex has a lock file for each thread that is open somewhere (rollout/src/writer_lock.rs). One that crashed leaves it behind, so that it is there is not enough: `isHeld`. */
const lockOf = (id: string) => join(codexHome(), 'thread-writer-locks', `${id}.lock`);
const hasLock = (id: string) => existsSync(lockOf(id));
/** Whether a program has the thread, and the question for these. */
const { isHeld, ask: askHolders } = holding(lockOf);

/**
 * The rollout of a thread. The store says where it is, and that counts only inside of the folders where Codex keeps them. null:
 * Codex has packed it, as it does with one that was not used for a week, so nothing goes on in it. It fails when it is not
 * there or somewhere else: then it is not known how the thread stands.
 */
function rolloutOf({ file }: Pick<Row, 'file'>): string | null {
  const kept = (at: string) => isIn(at, ['sessions', 'archived_sessions'].map((dir) => join(codexHome(), dir)));
  if (kept(file)) return file;
  if (!existsSync(file) && kept(`${file}.zst`)) return null;
  throw new Error('The rollout of this thread is not where Codex keeps them');
}

/** A turn that has written nothing for this long may be one whose Codex is gone. */
const QUIET = 15_000;
interface Standing { status: 'running' | 'waiting' | 'idle' | 'failed'; updatedAt: number; turn: Turn | null; unended?: true; cut?: true }
/** Over, and nothing in its rollout says so: it was at work, or asked you something, until its Codex was gone or silent. */
const CUT = { status: 'idle', unended: true, cut: true } as const;
/** `matters`: gets the threads for which it counts whether a program has them (`isHeld`). */
function standing(sqlite: Sqlite, r: Pick<Row, 'id' | 'file' | 'updatedAt'>, now: number, matters: Set<string>): Standing {
  const file = rolloutOf(r);
  // (How its last turn ended is in the packed file, and that is not opened.)
  if (!file) return { status: 'idle', unended: true, updatedAt: r.updatedAt, turn: null };
  const updatedAt = Math.max(r.updatedAt, touched(file)), turn = codexTurn(file), fresh = updatedAt > now - SILENT;
  if (!turn?.on) return { status: turn?.end === 'failed' ? 'failed' : 'idle', ...(turn?.end === 'stopped' ? { cut: true } : {}), ...(turn?.end !== 'failed' && !endsWhole(file) ? { unended: true } : {}), updatedAt, turn };
  const lost = turn.guess ? { status: 'idle', unended: true } as const : CUT;
  const quiet = now - updatedAt, locked = hasLock(r.id), asks = (fresh || locked) && asksYou(openCalls(file), turn.rules, (since) => approvedAt(sqlite, r.id, since), now);
  if (asks || (locked && quiet > QUIET)) {
    matters.add(r.id);
    const held = isHeld(r.id, quiet);
    // The one that had it crashed, and the turn with it.
    if (held === false) return { ...lost, updatedAt, turn };
    // While it waits nothing is written, however long that takes. Then it counts that a program still has it. Where that cannot be told, it is half an hour.
    if (asks && (held ?? fresh)) return { status: 'waiting', updatedAt, turn };
  }
  return fresh ? { status: 'running', updatedAt, turn } : { ...lost, updatedAt, turn };
}

/** A run of `codex exec` that is shorter than this was one of many that a script began: here 48 on one day, the middle one 12 seconds long. */
const WORTH_SEEING = 60_000;

const works = ({ status }: Pick<SeenSession, 'status'>) => status === 'running' || status === 'waiting';

/** `broken`: threads whose rollout is not there, or could not be read this time. */
export async function codexSessions(after: number): Promise<{ found: CodexSession[]; broken: string[] }> {
  const path = newest('state'), sqlite = path ? await sqliteHere() : null;
  if (!path || !sqlite) return { found: [], broken: [] };
  const rows = readStore(sqlite, path, (db) => {
    // Helpers have a source that says whose they are ({"subagent":…}). What Local IDE runs is in the city already.
    const c = columnsOf(db);
    // (Of the scripts more are looked at: a hundred short ones do not hide a long one.)
    return ([['<>', 40], ['=', 400]] as const).flatMap(([which, most]) => db.prepare(`SELECT ${c.row} FROM threads WHERE ${c.updated} > ? AND ${c.archived} = 0 AND ${c.attachedTo} IS NULL AND source ${which} 'exec'
      AND substr(source, 1, 1) <> '{' AND coalesce(${c.originator}, '') <> 'Local IDE' ORDER BY ${c.updated} DESC LIMIT ${most}`).all(after) as unknown as Row[]);
  });
  const matters = new Set<string>(), first = listOf(sqlite, rows, matters);
  if (!matters.size) return first;
  await askHolders([...matters]);
  return listOf(sqlite, rows, matters);
}
function listOf(sqlite: Sqlite, rows: Row[], matters: Set<string>): { found: CodexSession[]; broken: string[] } {
  const now = Date.now(), scripts = new Set<string>(), broken: string[] = [];
  const each = (r: Row): CodexSession[] => { try { return seen(r); } catch { broken.push(r.id); return []; } };
  // The app keeps a store of its own in the same home. Where it is, it opens the threads of the others as well.
  const app = existsSync(join(codexHome(), 'sqlite', 'codex.db'));
  const seen = (r: Row): CodexSession[] => {
    const script = r.source === 'exec', written = script ? Math.max(r.updatedAt, touched(r.file)) : 0, silent = written < now - SILENT;
    // Of the ones that are over, the latest of each folder (they come that way), and only one that took its time. The first look is without reading any.
    if (script && (now - r.createdAt < WORTH_SEEING || (silent && (written - r.createdAt < WORTH_SEEING || (scripts.has(r.cwd) && !hasLock(r.id)))))) return [];
    const { status, updatedAt, unended, cut } = standing(sqlite, r, now, matters), label = codexLabel(r.originator);
    if (script && !works({ status }) && (scripts.has(r.cwd) || updatedAt - r.createdAt < WORTH_SEEING)) return [];
    if (script) scripts.add(r.cwd);
    // A thread that is open somewhere else can be read in the app and not answered there, so one that waits has no link.
    const opens = UUID.test(r.id) && (label === 'Codex desktop' || (app && status !== 'waiting'));
    return [{ id: r.id, dir: r.cwd, label, title: r.title || 'Codex session', model: r.model, status, ...(unended ? { unended } : {}), ...(cut ? { cut } : {}), ...(status === 'running' ? { doing: codexStep(r.file) } : {}),
      startedAt: new Date(r.createdAt || updatedAt).toISOString(), updatedAt, href: opens ? `codex://threads/${r.id}` : null, ...(r.originator ? { originator: r.originator } : {}) }];
  };
  // Whatever is at work is there. The latest of the others take the places that are left.
  const all = rows.flatMap(each).sort((a, b) => b.updatedAt - a.updatedAt), busy = all.filter(works);
  return { found: [...busy, ...all.filter((s) => !works(s)).slice(0, Math.max(0, 40 - busy.length))].sort((a, b) => b.updatedAt - a.updatedAt), broken };
}

const rowOf = async (id: string): Promise<{ sqlite: Sqlite; row: Row } | null> => {
  const path = UUID.test(id) ? newest('state') : null, sqlite = path ? await sqliteHere() : null;
  if (!path || !sqlite) return null;
  const row = readStore(sqlite, path, (db) => db.prepare(`SELECT ${columnsOf(db).row} FROM threads WHERE id = ?`).get(id) as unknown as Row | undefined);
  return row ? { sqlite, row } : null;
};
/** How one thread stands now, for what is about to be done with it. `unended`: half a line comes after the end that it has. `open`: a program has it, or a lock file says so and nobody can tell. null: it is not there. */
export async function codexNow(id: string): Promise<{ status: Standing['status']; unended?: true; stopped: boolean; open: boolean } | null> {
  const found = await rowOf(id);
  if (!found) return null;
  await askHolders([id], true);
  const { status, unended, turn } = standing(found.sqlite, found.row, Date.now(), new Set());
  return { status, ...(unended ? { unended } : {}), stopped: turn?.end === 'stopped', open: hasLock(id) && isHeld(id) !== false };
}

/** The last things that were said in a thread. What Codex adds to a message by itself (rules, the date) is not in there. */
export const codexWords: Words = async (id, limit) => {
  const row = (await rowOf(id))?.row, said: Said[] = [];
  let file: string | null = null;
  try { file = row ? rolloutOf(row) : null; } catch { /* It is not there: then nothing is known to be said. */ }
  let left = 8_000_000;
  if (file && limit > 0) for (const line of linesBack(file)) {
    if ((left -= line.length) < 0 || said.length >= limit) break;
    if (!/"(?:UserMessage|AgentMessage|user_message|agent_message)"/.test(line.slice(0, 600))) continue;
    const o = parsed(line), p = o?.payload, item = p?.type === 'item_completed' ? p.item : null;
    if (o?.type !== 'event_msg') continue;
    // (Files of before the paginated history have the words themselves.)
    const from = item?.type === 'UserMessage' || p.type === 'user_message' ? 'you' as const : item?.type === 'AgentMessage' || p.type === 'agent_message' ? 'agent' as const : null;
    const text = item ? (Array.isArray(item.content) ? item.content : []).map((c: { text?: unknown }) => (typeof c?.text === 'string' ? c.text : '')).join('').trim() : typeof p.message === 'string' ? p.message.trim() : '';
    if (from && text) said.push({ from, text, at: typeof o.timestamp === 'string' ? o.timestamp : null });
  }
  return said.reverse();
};
