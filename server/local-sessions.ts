// The AI sessions on this computer: Claude Code, Codex and Grok Build, in a terminal or in their own desktop apps. Only
// read, never written, and nothing leaves this computer. Sessions that SSHCode runs are left out, they are in the city
// already. Chats of the Claude, ChatGPT and Grok apps are kept by their makers
// and not on this computer, so they cannot be here.
import { createHash } from 'node:crypto';
import { closeSync, existsSync, fstatSync, openSync, readdirSync, readFileSync, readSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { nameKey } from '../shared/names.ts';
import { toolStep } from '../shared/steps.ts';
import type { SshcodeActivity, SshcodeRun } from '../shared/types.ts';
import { HOME, PATHS, run } from './config.ts';
import { grokHome } from './providers/grok.ts';
import { sshcodeSessionIds, sshcodeStore } from './sshcode.ts';

type App = 'claude' | 'codex' | 'grok';
interface Found { app: App; id: string; label: string; title: string; doing?: string; dir: string; model: string | null; status: 'running' | 'waiting' | 'idle'; startedAt: string; updatedAt: number; file: string }

const DAY = 86_400_000;
/** A turn that has not written anything for this long was cut off. */
const SILENT = 30 * 60_000;
const claudeHome = () => process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude');
const codexHome = () => process.env.CODEX_HOME || join(homedir(), '.codex');
const list = (dir: string) => { try { return readdirSync(dir); } catch { return []; } };
/** The same, but a folder that is there and cannot be read is not an empty one. */
const listOrFail = (dir: string) => { try { return readdirSync(dir); } catch (e) { if (['ENOENT', 'ENOTDIR'].includes((e as NodeJS.ErrnoException).code ?? '')) return []; throw e; } };
/** When a file was last written: 0 when there is none. One that is there and cannot be opened is not missing: that fails. */
const readable = (file: string) => {
  try { const fd = openSync(file, 'r'); try { return fstatSync(fd).mtimeMs; } finally { closeSync(fd); } }
  catch (e) { if (['ENOENT', 'ENOTDIR'].includes((e as NodeJS.ErrnoException).code ?? '')) return 0; throw e; }
};
const touched = (file: string) => { try { return statSync(file).mtimeMs; } catch { return 0; } };

/** The last lines of a file that only grows. The first one may be cut off, so it is left out. */
export function lastLines(file: string, bytes: number): string[] {
  let fd: number | undefined;
  try {
    fd = openSync(file, 'r');
    const { size } = fstatSync(fd), from = Math.max(0, size - bytes), buffer = Buffer.alloc(size - from);
    readSync(fd, buffer, 0, buffer.length, from);
    const lines = buffer.toString('utf8').split('\n');
    return from ? lines.slice(1) : lines;
  } catch { return []; } finally { if (fd != null) closeSync(fd); }
}
/** The lines of a file from the last one back to `stop`, read a piece at a time and only as far as somebody asks. */
export function* linesBack(file: string, stop = 0): Generator<string> {
  let fd: number | undefined;
  try {
    fd = openSync(file, 'r');
    // `rest`: the pieces of a line whose start has not been reached yet, the last one first.
    let at = fstatSync(fd).size, rest: Buffer[] = [];
    while (at > stop) {
      const piece = Buffer.alloc(Math.min(262_144, at - stop));
      at -= piece.length;
      readSync(fd, piece, 0, piece.length, at);
      let end = piece.length;
      for (let cut = piece.lastIndexOf(10); cut >= 0; cut = cut ? piece.lastIndexOf(10, cut - 1) : -1) {
        yield Buffer.concat([piece.subarray(cut + 1, end), ...rest.reverse()]).toString('utf8');
        rest = []; end = cut;
      }
      rest.push(piece.subarray(0, end));
    }
    yield Buffer.concat(rest.reverse()).toString('utf8');
  } catch { /* Gone, or not ours to read: it has no more lines. */ } finally { if (fd != null) closeSync(fd); }
}
const parsed = (lines: string[]) => lines.flatMap((line) => { try { return line ? [JSON.parse(line)] : []; } catch { return []; } });

/** What a file says, read again only when it has changed. */
function cached<T>(read: (file: string) => T) {
  const seen = new Map<string, { at: number; value: T }>();
  return (file: string) => {
    const at = touched(file), old = seen.get(file);
    if (old?.at === at) return old.value;
    const value = read(file);
    if (seen.size > 300) seen.clear();
    seen.set(file, { at, value });
    return value;
  };
}

/** The folder of the project another folder belongs to: the repository around it (for a worktree, the one it was made from), else itself. */
function projectRoot(dir: string): string {
  for (let at = resolve(dir); at !== dirname(at) && at !== homedir(); at = dirname(at)) {
    const git = join(at, '.git');
    if (!existsSync(git)) continue;
    try {
      const main = /^gitdir: (.+)\/\.git\/worktrees\//.exec(readFileSync(git, 'utf8'))?.[1];
      if (main) return main;
    } catch { /* A folder: this is the repository itself. */ }
    return at;
  }
  return resolve(dir);
}
const rootOf = (() => { const known = new Map<string, string>(); return (dir: string) => known.get(dir) ?? (known.set(dir, projectRoot(dir)), known.get(dir)!); })();
/** A project of these sessions: the folder it is, and a name no other one here has. */
interface Project { root: string; name: string }
/** The project of each session. It is called what its folder is called; where two would be called the same, as much of where they are as it takes to tell them apart. */
export function projectsOf(sessions: Pick<Found, 'dir'>[]): (s: Pick<Found, 'dir'>) => Project {
  const names = new Map<string, string>(), same = new Map<string, string[]>();
  for (const root of [...new Set(sessions.map((s) => rootOf(s.dir)))].sort()) {
    if (root === homedir() || root === dirname(root)) { names.set(root, 'Open Work'); continue; }
    const key = nameKey(basename(root));
    same.set(key, [...same.get(key) ?? [], root]);
  }
  for (const roots of same.values()) {
    const parts = roots.map((root) => dirname(root).split(sep).filter(Boolean));
    const called = (deep: number) => roots.map((root, i) => `${basename(root)}${deep ? ` (${parts[i].slice(-deep).join('/') || '/'})` : ''}`);
    // No more of the folder than helps: two of them side by side are numbered.
    const apart = Array.from({ length: Math.max(...parts.map((p) => p.length)) + 1 }, (_, deep) => new Set(called(deep).map(nameKey)).size);
    called(apart.indexOf(Math.max(...apart))).forEach((name, i, all) => { const twins = all.slice(0, i).filter((x) => nameKey(x) === nameKey(name)).length; names.set(roots[i], twins ? `${name} ${twins + 1}` : name); });
  }
  return (s) => { const root = rootOf(s.dir); return { root, name: names.get(root)! }; };
}
const folderId = (p: Project) => `folder:${p.name === 'Open Work' ? p.name : createHash('sha256').update(p.root).digest('hex').slice(0, 16)}`;

/** The latest step of the turn that is going on, told by its kind. `stepIn` gives `null` for the line that turn began with: what is before it is over. */
const latestStep = (stepIn: (line: any) => string | null | undefined) => cached((file) => {
  let left = 2_000_000, last = true;
  for (const line of linesBack(file)) {
    const read = parsed([line]), words = read.map(stepIn)[0];
    // The line at the end is still being written: what is going on is in there.
    if (last && line && !read.length) return undefined;
    last = false;
    if (words !== undefined) return words ?? undefined;
    if ((left -= line.length) < 0) break;
  }
  return undefined;
});

/** The line that began the turn that is going on, or false. */
type Turn = { ts?: string } | false;
/**
 * Whether the last turn in a file is still going: the latest line that says one began or ended. A turn can write many
 * megabytes, so that line is looked for from the end back as far as it takes; after that only what was added is read.
 */
const turnIn = (eventOf: (line: any) => string | undefined, began: string, ...ended: string[]) => {
  const change = new RegExp(`"(?:${[began, ...ended].join('|')})"`), seen = new Map<string, { size: number; read: number; working: Turn }>();
  return (file: string): Turn => {
    let size = 0;
    try { size = statSync(file).size; } catch { return false; }
    const old = seen.get(file), known = old && old.size <= size ? old : { size: 0, read: 0, working: false as Turn };
    if (known.size === size) return known.working;
    // A line that is still being written is read again next time.
    let working = known.working, tail: number | null = null;
    for (const line of linesBack(file, known.read)) {
      tail ??= Buffer.byteLength(line);
      // (Only a whole line counts: half of the one that ends a turn does not end it yet.)
      const said = change.test(line.slice(0, 400)) ? parsed([line])[0] : null, event = said && eventOf(said);
      if (event === began || ended.includes(event)) { working = event === began ? said : false; break; }
    }
    if (seen.size > 300) seen.clear();
    seen.set(file, { size, read: Math.max(known.read, size - (tail ?? 0)), working });
    return working;
  };
};

// ---------- Claude Code ----------

type Block = { type?: string; text?: string };

const claudeFile = (dir: string, id: string) => {
  const root = join(claudeHome(), 'projects'), usual = join(root, dir.replace(/[^a-zA-Z0-9]/g, '-'), `${id}.jsonl`);
  return existsSync(usual) ? usual : list(root).map((d) => join(root, d, `${id}.jsonl`)).find(existsSync) ?? usual;
};
const claudeStart = cached((file) => /"entrypoint":\s*"([\w-]+)"/.exec(lastLines(file, 60_000).join('\n'))?.[1] ?? '');

const claudeStep = latestStep((o) => {
  if (o.isSidechain || o.isMeta) return;
  // Something you said began this turn. (What a tool gave back comes as a message of yours too.)
  if (o.type === 'user') return Array.isArray(o.message?.content) && o.message.content.some((b: Block) => b.type === 'tool_result') ? undefined : null;
  if (o.type !== 'assistant' || !Array.isArray(o.message?.content)) return;
  const last = o.message.content.at(-1);
  return last?.type === 'tool_use' ? toolStep(String(last.name), last.input ?? {}) : last?.type === 'text' ? 'Writing an answer' : 'Thinking it over';
});

async function claudeSessions(): Promise<Found[]> {
  // The list Claude Code itself keeps for scripts: every session that is open now.
  const open = JSON.parse(await run('claude', ['agents', '--json'], { timeoutMs: 5000 })) as { sessionId?: string; cwd?: string; name?: string; kind?: string; status?: string; state?: string; startedAt?: number }[];
  return open.flatMap((s) => {
    if (!s.sessionId || !s.cwd) return [];
    const file = claudeFile(s.cwd, s.sessionId), updatedAt = touched(file) || s.startedAt || 0;
    // Work left in the background stays on that list for months.
    if (s.kind === 'background' && updatedAt < Date.now() - DAY) return [];
    const status = s.status === 'busy' || s.state === 'running' || s.state === 'working' ? 'running' : s.status === 'waiting' || s.state === 'blocked' ? 'waiting' : 'idle';
    return [{ app: 'claude' as const, id: s.sessionId, label: claudeStart(file) === 'claude-desktop' ? 'Claude desktop' : 'Claude Code', title: s.name || 'Claude Code session',
      dir: s.cwd, model: null, status, doing: status === 'running' ? claudeStep(file) : undefined, startedAt: new Date(s.startedAt ?? updatedAt).toISOString(), updatedAt, file }];
  });
}

// ---------- Codex ----------

const codexLabel = (from: string | null) => /desktop/i.test(from ?? '') ? 'Codex desktop' : 'Codex';
const codexTurn = turnIn((line) => (line.type === 'event_msg' ? line.payload?.type : undefined), 'task_started', 'task_complete', 'turn_aborted');

const codexStep = latestStep(({ type, payload: p }) => {
  if (type === 'event_msg' && p?.type === 'task_started') return null;
  const item = type === 'event_msg' && p?.type === 'item_completed' ? p.item : null;
  if (!item) return p?.type === 'function_call' || p?.type === 'custom_tool_call' ? toolStep(String(p.name)) : undefined;
  return item.type === 'CommandExecution' ? toolStep('exec', { command: item.command ?? '' }) : item.type === 'FileChange' ? toolStep('Edit', { file_path: Object.keys(item.changes ?? {})[0] })
    : item.type === 'McpToolCall' ? toolStep(String(item.tool)) : item.type === 'AgentMessage' ? 'Writing an answer' : item.type === 'Reasoning' ? 'Thinking it over' : undefined;
});

async function codexSessions(): Promise<Found[]> {
  const home = codexHome();
  const store = listOrFail(home).filter((f) => /^state_\d+\.sqlite$/.test(f)).sort((a, b) => parseInt(b.slice(6)) - parseInt(a.slice(6)))[0];
  const sqlite = store ? await import('node:sqlite').catch(() => null) : null;
  if (!sqlite) return [];
  const db = new sqlite.DatabaseSync(join(home, store), { readOnly: true, allowExtension: false });
  try {
    db.exec('PRAGMA busy_timeout = 200;');
    const rows = db.prepare(`SELECT id, cwd, coalesce(name, title) AS title, originator, model, created_at_ms AS createdAt, updated_at_ms AS updatedAt, rollout_path AS file
      FROM threads WHERE archived = 0 AND updated_at_ms > ? AND substr(source, 1, 1) <> '{' AND coalesce(originator, '') <> 'SSHCode' ORDER BY updated_at_ms DESC LIMIT 40`)
      .all(Date.now() - DAY) as unknown as { id: string; cwd: string; title: string; originator: string | null; model: string | null; createdAt: number; updatedAt: number; file: string }[];
    return rows.map((r) => {
      const updatedAt = Math.max(r.updatedAt, touched(r.file));
      const running = updatedAt > Date.now() - SILENT && codexTurn(r.file);
      return { app: 'codex' as const, id: r.id, label: codexLabel(r.originator), title: r.title || 'Codex session', dir: r.cwd, model: r.model,
        status: running ? 'running' as const : 'idle' as const, doing: running ? codexStep(r.file) : undefined, startedAt: new Date(r.createdAt).toISOString(), updatedAt, file: r.file };
    });
  } finally { db.close(); }
}

// ---------- Grok Build ----------

const grokTurn = turnIn((line) => line.type, 'turn_started', 'turn_ended');

const grokStep = latestStep((o) => {
  if (o.type === 'user' && !o.synthetic_reason) return null;
  if (o.type !== 'assistant') return;
  const call = o.tool_calls?.at(-1);
  if (!call) return 'Writing an answer';
  try { return toolStep(String(call.name), JSON.parse(call.arguments ?? '{}') ?? {}); } catch { return toolStep(String(call.name)); }
});

/** The sessions each folder had when it was last read, to name them when it cannot be. */
const grokFolders = new Map<string, string[]>();
/** `broken`: sessions that are there, or were, and could not be read this time (their file is being written, say). */
function grokSessions(): { found: Found[]; broken: string[] } {
  const root = join(grokHome(), 'sessions'), broken: string[] = [], folders = listOrFail(root);
  for (const dir of grokFolders.keys()) if (!folders.includes(dir)) grokFolders.delete(dir);
  const found = folders.flatMap((dir) => {
    let ids: string[];
    try { grokFolders.set(dir, ids = listOrFail(join(root, dir))); } catch { broken.push(...grokFolders.get(dir) ?? []); return []; }
    return ids.flatMap((id) => {
      const at = join(root, dir, id), file = join(at, 'chat_history.jsonl'), events = join(at, 'events.jsonl');
      try {
        const updatedAt = readable(file);
        if (updatedAt < Date.now() - DAY) return [];
        const s = JSON.parse(readFileSync(join(at, 'summary.json'), 'utf8'));
        const running = updatedAt > Date.now() - SILENT && !!readable(events) && grokTurn(events);
        // The turn is written down in one file and the conversation in another. Until that has something from this turn, it ends with the last one.
        const told = running && Date.parse(running.ts ?? '') <= updatedAt;
        return [{ app: 'grok' as const, id: String(s.info.id), label: 'Grok Build', title: s.generated_title || s.session_summary || 'Grok session', dir: String(s.info.cwd), model: s.current_model_id ?? null,
          status: running ? 'running' as const : 'idle' as const, doing: told ? grokStep(file) : undefined, startedAt: s.created_at, updatedAt, file }];
      } catch { broken.push(id); return []; }
    });
  });
  return { found, broken };
}

// ---------- all of them ----------

/**
 * What each app said last, and when each session in it was last really read. What cannot be read now is, for a minute
 * from then, what it was: the city does not empty because a file was busy. Being carried over does not make it newer, and
 * nothing is done with such a session (`unsure`). An answer counts by when it was asked for.
 */
const said = new Map<App, { asked: number; found: { at: number; session: Found }[] }>();
const lastKnown = (app: App) => (said.get(app)?.found ?? []).filter(({ at }) => Date.now() - at < 60_000);
const last = (app: App) => lastKnown(app).map(({ session }) => session);
/** `broken`: the ones to carry over from the last time. */
const keep = (app: App, asked: number, read: Found[], broken: string[] = []): Found[] => {
  const now = Date.now(), carried = lastKnown(app).filter(({ session }) => broken.includes(session.id) && !read.some((s) => s.id === session.id));
  if (asked >= (said.get(app)?.asked ?? 0)) said.set(app, { asked, found: [...read.map((session) => ({ at: now, session })), ...carried] });
  return [...read, ...carried.map(({ session }) => session)];
};
let asks = 0;
/** Every app, asked now. `unsure`: the apps that did not answer in time, and single sessions ("grok:<id>") that could not be read. */
function askAll(): { lists: Promise<Found[]>[]; unsure: string[] } {
  const n = ++asks, unsure: string[] = [];
  const miss = (app: App) => () => { unsure.push(app); return last(app); };
  // Claude Code answers through its own command, which can be slow or fail. The others do not wait for it.
  const claude = claudeSessions().then((found) => keep('claude', n, found));
  const inTime = Promise.race([claude, new Promise<never>((_, no) => { setTimeout(() => no(new Error('late')), 2000).unref(); })]);
  return { unsure, lists: [
    inTime.catch(miss('claude')),
    codexSessions().then((found) => keep('codex', n, found)).catch(miss('codex')),
    Promise.resolve().then(grokSessions).then(({ found, broken }) => {
      unsure.push(...broken.map((id) => `grok:${id}`));
      return keep('grok', n, found, broken);
    }).catch(miss('grok')),
  ] };
}
let latest: { at: number; found: Promise<Found[]> } | null = null;

async function gather(lists: Promise<Found[]>[]): Promise<Found[]> {
  const all = (await Promise.all(lists)).flat();
  if (!all.length) return all;
  const known = new Set(await sshcodeSessionIds().catch(() => []));
  // What SSHCode runs for itself (a search, a title) works in its own data folder, and the chats of earlier versions of
  // OpenWorld in its. The clones that Agent Lab worked in are in there too: a session in one of those is work.
  const inside = [dirname(sshcodeStore()), HOME].map((dir) => resolve(dir) + sep), clones = resolve(PATHS.workspaces) + sep;
  const internal = (dir: string) => { const at = resolve(dir) + sep; return !at.startsWith(clones) && inside.some((own) => at.startsWith(own)); };
  return all.filter((s) => /^[\w-]{8,64}$/.test(s.id) && !known.has(s.id) && !internal(s.dir)).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 60);
}
/** Every session on this computer that is open or was used today. Asked for often, looked up every few seconds. */
export function localSessions(): Promise<Found[]> {
  if (process.env.OPENWORLD_LOCAL_SESSIONS === '0') return Promise.resolve([]);
  if (latest && Date.now() - latest.at < 4500) return latest.found;
  const found = gather(askAll().lists);
  latest = { at: Date.now(), found };
  return found;
}
/** The same list, looked up now whatever was looked up before. What is named in `unsure` is as it was last known. */
export async function freshSessions(): Promise<{ found: Found[]; unsure: string[] }> {
  if (process.env.OPENWORLD_LOCAL_SESSIONS === '0') return { found: [], unsure: [] };
  const { lists, unsure } = askAll(), found = gather(lists);
  latest = { at: Date.now(), found };
  return { found: await found, unsure };
}
export const forgetLocalSessions = () => { latest = null; };
/** When one session was last read to be at work, if that is the last that is known of it, else 0. Nothing is read for this: the page asks for the list all the time. */
export const seenAtWork = (app: string, id: string): number => lastKnown(app as App).find(({ session: s }) => s.id === id && s.status === 'running')?.at ?? 0;

/** The folders a Codex session that began then can be in: one for each day, by the clock of this computer. */
const codexDays = (began: string) => [-1, 0, 1].map((d) => new Date(Date.parse(began) + d * DAY)).map((d) => join(codexHome(), 'sessions', String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')));
/** The files one session is kept in, the last written first. None: it has none, or not one that is read here. */
export function sessionFiles(app: string, id: string, began: string): string[] {
  if (process.env.OPENWORLD_LOCAL_SESSIONS === '0' || !/^[\w-]{8,64}$/.test(id)) return [];
  const root = join(grokHome(), 'sessions');
  const files = app === 'claude' ? [claudeFile('', id)] : app === 'codex' ? codexDays(began).flatMap((dir) => list(dir).filter((f) => f.endsWith(`${id}.jsonl`)).map((f) => join(dir, f)))
    : app === 'grok' ? list(root).map((dir) => join(root, dir, id, 'chat_history.jsonl')) : [];
  return files.map((file) => ({ file, at: touched(file) })).filter(({ at }) => at).sort((a, b) => b.at - a.at).map(({ file }) => file);
}

const publicRun = (s: Found, projectId: string): SshcodeRun => ({
  id: `${s.app}:${s.id}`, sessionId: `${s.app}:${s.id}`, residentId: createHash('sha256').update(`${s.app}:${s.id}`).digest('hex').slice(0, 16), projectId,
  // The city needs to know where it runs, not what was asked: a title made of someone's words stays here.
  title: `${s.label} session`, doing: s.doing, provider: s.label, model: s.model, startedAt: s.startedAt,
  status: s.status === 'idle' ? 'completed' : s.status, finishedAt: s.status === 'idle' ? new Date(s.updatedAt).toISOString() : null,
});

/** The city's list of work with these sessions in it. A project SSHCode has too stays one building. */
export function withLocalSessions(activity: SshcodeActivity | null, sessions: Found[]): SshcodeActivity {
  const base = activity ?? { projects: [], active: [], recent: [], inbox: [] };
  const projects = [...base.projects], active = [...base.active], recent = [...base.recent], projectFor = projectsOf(sessions);
  for (const s of sessions) {
    const here = projectFor(s), id = folderId(here), known = base.projects.filter((p) => nameKey(p.name) === nameKey(here.name));
    // SSHCode has it under this name too, and only once.
    let project = known.length === 1 ? known[0] : projects.find((p) => p.id === id);
    if (!project) projects.push(project = { id, name: here.name });
    (s.status === 'idle' ? recent : active).push(publicRun(s, project.id));
  }
  recent.sort((a, b) => (b.finishedAt ?? '').localeCompare(a.finishedAt ?? ''));
  return { ...base, projects, active, recent: recent.slice(0, 160) };
}
