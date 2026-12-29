// Claude Code's sessions on this computer, wherever they run: in a terminal, in the Claude desktop app, in an editor, under
// another app (the Agent SDK), in the background, or closed since they were used today. Told by what Claude Code (2.1.358) keeps:
//   ~/.claude/sessions/<pid>.json          one for each session that is open: its id, folder, app, and whether it is at work or waits
//   ~/.claude/jobs/<short id>/state.json   one for each background session, open or not
//   ~/.claude/projects/<folder>/<id>.jsonl what was said in each session, also after it is closed
// and by the desktop app's own list, for the link that opens a session there. Only read. The .key files next to the sessions are
// secrets and are never opened. A Claude Code that keeps no such files is asked with its own command (`claude agents --json`).
// Sessions in the cloud (claude.ai/code) are kept by claude.ai and in no file here, so they cannot be in this list.
import { closeSync, existsSync, fstatSync, openSync, readdirSync, readFileSync, readSync, statSync } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, resolve, sep } from 'node:path';
import { toolStep } from '../shared/steps.ts';
import { bornAt, isStill, runs } from './agent-processes.ts';
import { HOME, PATHS, run } from './config.ts';
import { cached, endsWhole, linesBack, lookAt, READ, remembered } from './last-lines.ts';
import { t3SessionIds } from './local-sessions-t3.ts';
import { isTime, SILENT, type Said, type SeenSession, type Words } from './session-types.ts';
import { localideSessionIds, localideStore, t3Store } from './localide.ts';

export type ClaudeSession = SeenSession & {
  /** The process it is open in. */
  pid?: number;
  /** What Claude Code says started it: "cli", "claude-desktop", "claude-vscode" (also in Cursor and Windsurf), "sdk-ts", "sdk-py", "sdk-cli". */
  entrypoint?: string;
  /** Never set: a session in the cloud leaves nothing on this computer to find it by. */
  cloud?: boolean;
};

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
/** No more of the sessions that are closed than this, the latest first. */
const CLOSED = 20;
export const claudeHome = () => process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude');
const gone = (e: unknown) => ['ENOENT', 'ENOTDIR'].includes((e as NodeJS.ErrnoException).code ?? '');
/** What is in a folder, null when it is not there. One that is there and cannot be read is not an empty one: that fails. */
const inside = (dir: string) => { try { return readdirSync(dir); } catch (e) { if (gone(e)) return null; throw e; } };
const touched = (file: string) => { try { return statSync(file).mtimeMs; } catch { return 0; } };
const text = (value: unknown) => (typeof value === 'string' ? value : '');
const time = (value: unknown) => (isTime(value) && value > 0 ? value : Date.parse(text(value)) || 0);

/** A piece of a file. '' when it is gone. */
function piece(file: string, bytes: number, end: boolean): string {
  let fd: number | undefined;
  try {
    fd = openSync(file, READ);
    const { size } = fstatSync(fd), buffer = Buffer.alloc(Math.min(size, bytes));
    return buffer.toString('utf8', 0, readSync(fd, buffer, 0, buffer.length, end ? size - buffer.length : 0));
  } catch { return ''; } finally { if (fd != null) closeSync(fd); }
}
const parsed = (line: string): any => { try { return line ? JSON.parse(line) : undefined; } catch { return undefined; } };

/**
 * A small JSON file. While it is being written it says what it said before, and `at` is when that was written (`half`); undefined when nothing is known of it.
 * What it says by then can be of another session, which this process has gone on to. So for what is about to be done it does not count.
 */
const record = cached<{ said?: Record<string, any>; at: number; half?: true }>((file, before) => {
  const at = touched(file);
  try { const said = JSON.parse(readFileSync(file, 'utf8')); return { at, ...(said && typeof said === 'object' ? { said } : {}) }; } catch (e) { return gone(e) ? { at } : { at, ...before, half: true }; }
});
/** Half of a file, on a look that has to be of now. */
const HALF = 'half a file';

// ---------- open now ----------

/** A session that is open in a process of this computer. */
export interface OpenClaude {
  id: string; dir: string; name: string; startedAt: number; changedAt: number; entrypoint?: string; pid?: number;
  /** All of the processes it is open in, `pid` first. */
  pids?: number[];
  /** busy, idle or waiting. Absent in the first second, and in versions that do not say. */
  status?: string;
  /** "permission prompt" (also for a plan and for what an app is asked), "input needed" (a question), "sandbox request", "dialog open"... */
  waitingFor?: string;
  /** The short id of its background job. */
  job?: string;
  /** Where Claude Code's own SendMessage reaches it. */
  inbox?: string;
}
/** A session that was left to work in the background. */
interface Job { short: string; id: string; dir: string; name: string; state: string; tempo: string; startedAt: number; changedAt: number; busyWith: number }

/** `began`: when its process began, as the file says it. `wroteAt`: when the file was last written. */
type FromFile = OpenClaude & { began: string; wroteAt: number };
/** 'none': this Claude Code keeps no such files. 'other': it does, but not as they are known. */
function openFiles(fresh: boolean): FromFile[] | 'none' | 'other' {
  const dir = join(claudeHome(), 'sessions'), files = inside(dir)?.filter((f) => /^\d+\.json$/.test(f));
  if (!files) return 'none';
  const read = files.flatMap((f) => {
    const { said: s, at: wroteAt, half } = record(join(dir, f));
    // (Its name is the number of its process. One that a crash left like that is nobody's.)
    if (half && fresh && runs(Number(s?.pid ?? parseInt(f, 10)))) throw new Error(HALF);
    return s ? [{ s, wroteAt }] : [];
  });
  const open = read.flatMap(({ s, wroteAt }) => (UUID.test(text(s.sessionId)) && isAbsolute(text(s.cwd)) && Number.isInteger(s.pid) && s.pid > 1 ? [{
    id: s.sessionId, dir: s.cwd, name: text(s.name), startedAt: time(s.startedAt), changedAt: time(s.statusUpdatedAt) || time(s.startedAt), pid: s.pid as number, began: text(s.procStart), wroteAt, entrypoint: text(s.entrypoint) || undefined,
    status: text(s.status) || undefined, waitingFor: text(s.waitingFor) || undefined, job: /^[0-9a-f]{8}$/.test(text(s.jobId)) ? s.jobId as string : undefined, inbox: text(s.messagingSocketPath) || undefined,
  }] : []));
  return read.length && !open.length ? 'other' : open;
}

/**
 * The ones whose process is still the one they were open in: a crash leaves the file behind, and the number goes to another
 * program. That can happen at any time, so it is not remembered of any that it was the right one. Where it is not known when
 * a program began (on Windows), it is open for half an hour after the last thing in its file or its transcript, also when it waits.
 */
async function alive(open: FromFile[], fresh: boolean): Promise<OpenClaude[]> {
  const born = await bornAt(open.map((s) => s.pid!).filter(runs), fresh);
  return open.filter((s) => {
    const began = born.get(s.pid!);
    // What wrote the file was there before that. And Claude Code writes down when it began: on a Mac as `ps` says it, in UTC. How it does elsewhere is not known.
    const said = process.platform === 'darwin' ? [`${s.began} UTC`, s.began].map((t) => Date.parse(t)).filter(Boolean) : [];
    return isStill(s.pid!, s.wroteAt, born, began ? 0 : touched(fileOf(s))) && (!began || !said.length || said.some((t) => Math.abs(t - began) < 5000));
  });
}

/** What `claude agents --json` prints: the way of asking that Claude Code offers to scripts. It starts a program, so it is the second choice. */
async function openByCommand(): Promise<OpenClaude[]> {
  const rows = JSON.parse(await run('claude', ['agents', '--json'], { timeoutMs: 5000 })) as Record<string, any>[];
  return rows.flatMap((s) => {
    if (!text(s.sessionId) || !text(s.cwd)) return [];
    const status = s.status ?? (s.state === 'running' || s.state === 'working' ? 'busy' : s.state === 'blocked' ? 'waiting' : 'idle');
    return [{ id: s.sessionId, dir: s.cwd, name: text(s.name), startedAt: time(s.startedAt), changedAt: 0, pid: s.pid, status, job: s.kind === 'background' ? text(s.id) || 'unknown' : undefined }];
  });
}

function jobs(fresh = false): Job[] {
  const dir = join(claudeHome(), 'jobs');
  return (inside(dir) ?? []).filter((d) => /^[0-9a-f]{8}$/.test(d)).flatMap((short) => {
    const file = join(dir, short, 'state.json'), { said: j, half } = record(file), broken = half && Date.now() - touched(file) >= 60_000;
    // (These stay for months. One that stays half written says nothing any more, also not what it said before that.)
    if (half && !broken && fresh) throw new Error(HALF);
    return j && !broken && UUID.test(text(j.sessionId)) && isAbsolute(text(j.cwd)) ? [{ short, id: j.sessionId, dir: j.cwd, name: text(j.name), state: text(j.state), tempo: text(j.tempo), startedAt: time(j.createdAt), changedAt: Math.max(time(j.updatedAt), touched(file)),
      busyWith: (Number(j.inFlight?.tasks) || 0) + (Number(j.inFlight?.queued) || 0) }] : [];
  });
}

// ---------- what was said ----------

/**
 * Every transcript and when it was last written. Looking at each file takes long where there are thousands, so that is done
 * once and then every five minutes on the side. In between: the folders that got a new file, and the files that were used of late.
 */
const nothingYet = (home: string) => ({ home, folders: new Map<string, number>(), files: new Map<string, { file: string; at: number }>(), all: null as Promise<void> | null, allAt: -Infinity });
let index = nothingYet('');
const transcript = (name: string) => (name.endsWith('.jsonl') && UUID.test(name.slice(0, -6)) ? name.slice(0, -6) : null);
const note = (id: string, file: string, at: number, { files } = index) => { const old = files.get(id); if (at && (!old || old.file === file || at > old.at)) files.set(id, { file, at }); };

async function lookAtAll(into: typeof index): Promise<void> {
  const root = into.home, there = new Set<string>(), folders = await readdir(root).catch((e) => { if (gone(e)) return []; throw e; });
  // Some at a time, so that the rest of OpenWorld goes on meanwhile.
  for (let i = 0; i < folders.length; i += 40) await Promise.all(folders.slice(i, i + 40).map(async (d) => {
    const dir = join(root, d), at = (await stat(dir).catch(() => null))?.mtimeMs, names = at ? await readdir(dir).catch(() => []) : [];
    await Promise.all(names.map(async (name) => { const id = transcript(name), file = join(dir, name); there.add(file); if (id) note(id, file, (await stat(file).catch(() => null))?.mtimeMs ?? 0, into); }));
    there.add(dir);
    if (at) into.folders.set(dir, at);
  }));
  // What is gone is forgotten.
  for (const [id, { file }] of into.files) if (!there.has(file) && !existsSync(file)) into.files.delete(id);
  for (const dir of into.folders.keys()) if (!there.has(dir)) into.folders.delete(dir);
}
async function lookAgain(after: number): Promise<void> {
  const root = join(claudeHome(), 'projects');
  if (index.home !== root) index = nothingYet(root);
  const own = index, first = own.allAt === -Infinity;
  if (!own.all && performance.now() - own.allAt > 5 * 60_000) {
    own.all = lookAtAll(own).then(() => { own.allAt = performance.now(); }).finally(() => { own.all = null; });
    own.all.catch(() => { /* Told to whoever waits for it below; else it is tried again. */ });
  }
  // On a busy computer the first look takes seconds. The sessions that are open do not wait for it: the closed ones are in the next answer.
  if (first) return Promise.race([own.all!, new Promise<void>((enough) => { setTimeout(enough, 1200).unref(); })]);
  for (const d of inside(root) ?? []) {
    const dir = join(root, d), at = touched(dir);
    if (!at || index.folders.get(dir) === at) continue;
    for (const name of inside(dir) ?? []) { const id = transcript(name); if (id) note(id, join(dir, name), touched(join(dir, name))); }
    index.folders.set(dir, at);
  }
  for (const [id, { file, at }] of index.files) if (at > after) { const now = touched(file); if (now) index.files.set(id, { file, at: now }); else index.files.delete(id); }
}
/** The file one session is kept in. Looked for in every folder when it is not known yet: a session can move to another one (a worktree). */
export function claudeFile(id: string): string | null {
  if (!UUID.test(id)) return null;
  const root = join(claudeHome(), 'projects'), known = index.home === root ? index.files.get(id)?.file : undefined;
  if (known && existsSync(known)) return known;
  let found: string | undefined;
  try { found = readdirSync(root).map((d) => join(root, d, `${id}.jsonl`)).find((file) => existsSync(file)); } catch { /* No transcripts here. */ }
  return found ?? null;
}
/** The same for a session that is open. One that nothing was said in yet has no file, and it is not looked for in every folder each time. */
function fileOf(s: { id: string; dir: string }): string {
  const usual = join(claudeHome(), 'projects', s.dir.replace(/[^a-zA-Z0-9]/g, '-'), `${s.id}.jsonl`), file = index.files.get(s.id)?.file ?? usual;
  note(s.id, file, touched(file));
  return file;
}

interface Head { dir: string; startedAt: number; side: boolean }
const heads = remembered<Head>();
/** What the start of a transcript says. It does not change, so it is read once. The first thing that was asked can be long: then more is read. */
function headOf(file: string): Head {
  const known = heads.get(file);
  if (known) return known;
  let head: Head = { dir: '', startedAt: 0, side: false };
  for (const bytes of [65_536, 1_048_576]) {
    // (In what somebody wrote, these quotes have a "\" in front: only the line's own fields look like this.)
    const start = piece(file, bytes, false), dirs = [...start.matchAll(/"cwd":("(?:[^"\\]|\\.)*")/g)].flatMap((m) => { const dir = parsed(m[1]); return isAbsolute(text(dir)) ? [dir as string] : []; });
    head = { dir: dirs.find((dir) => dir.replace(/[^a-zA-Z0-9]/g, '-') === basename(dirname(file))) ?? dirs[0] ?? '', startedAt: time(/"timestamp":"([^"]+)"/.exec(start)?.[1]), side: /"isSidechain":(true|false)/.exec(start)?.[1] === 'true' };
    if (head.dir || start.length < bytes / 4) break;
  }
  if (head.dir) heads.set(file, head);
  return head;
}

/** `midway`: it goes on, and not only by an answer in words that does not say whether more comes (earlier versions write none down) or that nothing in this piece says so. `stopped`: you ended it. `endedAt`: when its last turn ended, as the transcript says it. 0: it goes on, or that is not said. */
interface Tail { entrypoint: string; model: string | null; title: string; failed: boolean; going: boolean; midway: boolean; stopped: boolean; endedAt: number }
/** What the end of a transcript says of the session: only the last piece is read, so what is not in there is not known. */
const tailOf = cached<Tail>((file) => {
  const tail: Tail = { entrypoint: '', model: null, title: '', failed: false, going: false, midway: false, stopped: false, endedAt: 0 }, lines = piece(file, 65_536, true).split('\n');
  let own = '', turn = false, answered = false, result = '';
  for (const line of lines.reverse()) {
    if (!/^\{/.test(line) || !/"(?:entrypoint|customTitle|aiTitle|model)"/.test(line)) continue;
    const o = parsed(line);
    if (!o || o.isSidechain) continue;
    tail.entrypoint ||= /^[\w-]{1,40}$/.test(text(o.entrypoint)) ? o.entrypoint : '';
    if (o.type === 'custom-title') own ||= text(o.customTitle);
    if (o.type === 'ai-title') tail.title ||= text(o.aiTitle);
    if (o.type === 'assistant' && text(o.message?.model) && o.message.model !== '<synthetic>') tail.model ??= o.message.model;
    // A run that was told which shape its answer has gives it with this tool (`claude -p --json-schema`), and is through when that is taken.
    if (turn && result && o.type === 'assistant') { if (Array.isArray(o.message?.content) && o.message.content.some((b: any) => b?.type === 'tool_use' && b.id === result && b.name === 'StructuredOutput')) { tail.going = tail.midway = false; tail.endedAt = time(o.timestamp); } result = ''; }
    // (Nor is what it wrote down of the talk so far, to go on with less of it, something that somebody said.)
    if (turn || (o.type !== 'assistant' && (o.type !== 'user' || (o.isMeta && !o.origin) || o.isCompactSummary || o.isVisibleInTranscriptOnly))) continue;
    // A command that Claude Code answered itself (/exit, /config, a line for the shell) is no turn. Its answer comes after it.
    const words = o.type === 'user' ? wordsIn(o.message?.content) : '', command = /<command-name>([^<]*)</.exec(words)?.[1];
    if (/^\s*<(?:local-command-|bash-)/.test(words)) { answered = true; continue; }
    if (command !== undefined && (answered || /^\/(?:exit|quit|clear)$/.test(command.trim()))) { answered = false; continue; }
    // The last thing that was said: an error of the service in place of an answer, an answer that ends the turn, or neither yet.
    turn = true;
    tail.failed = o.type === 'assistant' && o.isApiErrorMessage === true;
    if (o.type === 'user' && Array.isArray(o.message?.content)) result = text(o.message.content.find((b: any) => b?.type === 'tool_result')?.tool_use_id);
    // (Claude Code writes a message of its own for that, with nothing else in it. One that only begins like it is somebody's words.)
    tail.stopped = o.type === 'user' && /^\[Request interrupted by user(?: for tool use)?\]$/.test(words.trim());
    tail.going = o.type === 'user' ? !tail.stopped : !tail.failed && !['end_turn', 'stop_sequence', 'refusal'].includes(o.message?.stop_reason);
    tail.midway = tail.going && !(o.type === 'assistant' && !o.message?.stop_reason && Array.isArray(o.message?.content) && o.message.content.at(-1)?.type === 'text');
    tail.endedAt = tail.going ? 0 : time(o.timestamp);
  }
  // (The last line can be longer than the piece that was read. Then the turn goes on.)
  return { ...tail, going: turn ? tail.going : (lookAt(file)?.size ?? 0) > 65_536, title: own || tail.title };
});

type Block = { type?: string; text?: string };
const wordsIn = (content: unknown): string => (typeof content === 'string' ? content : Array.isArray(content) ? (content as Block[]).filter((b) => b?.type === 'text').map((b) => text(b.text)).join('\n') : '');

/** The step the turn that is going on is at. undefined: it has not written one yet. */
const stepOf = cached<string | undefined>((file) => {
  let left = 2_000_000, last = true;
  for (const line of linesBack(file)) {
    const o = parsed(line);
    // The line at the end is still being written: what is going on is in there.
    if (last && line && !o) return undefined;
    last = false;
    if (o && !o.isSidechain && !(o.isMeta && !o.origin)) {
      // Something that was said to it began this turn, and what is before that is over. (What a tool gave back comes as a message of yours too.)
      if (o.type === 'user' && !(Array.isArray(o.message?.content) && o.message.content.some((b: Block) => b?.type === 'tool_result'))) return undefined;
      if (o.type === 'assistant' && Array.isArray(o.message?.content)) {
        const block = o.message.content.at(-1);
        return block?.type === 'tool_use' ? toolStep(String(block.name), block.input ?? {}) : block?.type === 'text' ? 'Writing an answer' : 'Thinking it over';
      }
    }
    if ((left -= line.length) < 0) break;
  }
  return undefined;
});

/** The last messages of a session, from its transcript: text only. What tools gave back, reminders and the work of helpers are left out. */
export const claudeWords: Words = async (id, limit) => {
  const file = claudeFile(id), said: Said[] = [];
  let left = 16_000_000;
  if (file) for (const line of linesBack(file)) {
    if (said.length >= limit || (left -= line.length) < 0) break;
    if (!/"type":\s*"(?:user|assistant)"/.test(line)) continue;
    const o = parsed(line), peer = o?.origin?.kind === 'peer';
    if (!o || (o.type !== 'user' && o.type !== 'assistant') || o.isSidechain || (o.isMeta && !peer) || o.isCompactSummary || o.isVisibleInTranscriptOnly) continue;
    const words = plain(peer && text(o.origin.body) ? o.origin.body : wordsIn(o.message?.content));
    if (words) said.push({ from: o.type === 'user' ? 'you' : 'agent', text: words, at: text(o.timestamp) || null });
  }
  return said.reverse();
};
/** What a person said or read, without what Claude Code puts around it. A command they gave is told as they typed it. */
function plain(words: string): string {
  const command = /<command-name>([^<]*)<\/command-name>/.exec(words)?.[1];
  if (command) return `${command} ${/<command-args>([\s\S]*?)<\/command-args>/.exec(words)?.[1] ?? ''}`.trim();
  if (/^\s*(?:\[Request interrupted by user[^\]]*\]|<(?:local-command-\w+|bash-(?:stdout|stderr)|task-notification)>)/.test(words)) return '';
  return words.replace(/<(system-reminder|ide_\w+)>[\s\S]*?<\/\1>/g, '').replace(/<\/?bash-input>/g, '').trim();
}

// ---------- the way back ----------

/** Where the Claude desktop app keeps its own list (its code, 19.56994: userData/claude-code-sessions/<account>/<organization>/local_<id>.json). */
function desktopFolders(): string[] {
  const own = process.env.CLAUDE_USER_DATA_DIR, local = process.env.LOCALAPPDATA;
  const homes = own ? [own] : process.platform === 'darwin' ? [join(homedir(), 'Library', 'Application Support', 'Claude'), join(homedir(), 'Library', 'Application Support', 'Claude-3p')]
    : process.platform === 'win32' ? [join(process.env.APPDATA || join(homedir(), 'AppData', 'Roaming'), 'Claude'), ...(local ? [join(local, 'Claude-3p'), join(local, 'Packages', 'Claude_pzs8sxrjxfjjc', 'LocalCache', 'Roaming', 'Claude')] : [])]
      : [join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'Claude')];
  const below = (dir: string) => { try { return readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => join(dir, e.name)); } catch { return []; } };
  return homes.flatMap((home) => below(join(home, 'claude-code-sessions'))).flatMap(below);
}
interface OnDesktop { cli: string; href: string | null; title: string; archived: boolean }
const onDesktop = cached<OnDesktop | undefined>((file, before) => {
  try {
    const s = JSON.parse(readFileSync(file, 'utf8')), id = text(s.sessionId);
    return { cli: text(s.cliSessionId), title: text(s.title), archived: s.isArchived === true, href: /^local_[A-Za-z0-9-]{1,64}$/.test(id) && !s.isArchived ? `claude://code/continue?session=${id}` : null };
  } catch { return before; }
});
/** The desktop app's word on each of these sessions. The ones it used last are looked at first, and no more than it takes. */
function desktopOf(ids: Set<string>): Map<string, OnDesktop> {
  const found = new Map<string, OnDesktop>();
  if (!ids.size) return found;
  const files = desktopFolders().flatMap((dir) => { try { return readdirSync(dir).filter((f) => /^local_[\w-]+\.json$/.test(f)).map((f) => join(dir, f)); } catch { return []; } });
  for (const { file } of files.map((file) => ({ file, at: touched(file) })).sort((a, b) => b.at - a.at)) {
    const s = onDesktop(file);
    if (s && ids.has(s.cli) && !found.has(s.cli)) found.set(s.cli, s);
    if (found.size === ids.size) break;
  }
  return found;
}
/**
 * The link that opens a session in the Claude Code extension of an editor, by the name its links have ("vscode", "cursor",
 * "windsurf"). The extension takes it (2.1.301: handleUri, "/open" with a session that is a UUID). null for anything else.
 */
export const claudeEditorLink = (scheme: string, id: string): string | null => (/^[a-z][a-z0-9-]{1,30}$/.test(scheme) && UUID.test(id) ? `${scheme}://anthropic.claude-code/open?session=${id}` : null);

// ---------- the list ----------

let others: { at: number; ids: Promise<Set<string>> } | null = null;
/** The sessions Local IDE and T3 Code run. They are in the city already, and would take the places of the closed ones that are not. */
const elsewhere = () => {
  if (!others || performance.now() - others.at > 30_000) others = { at: performance.now(), ids: Promise.all([localideSessionIds(), t3SessionIds()]).then((all) => new Set(all.flat())) };
  return others.ids;
};
/** Whether a folder is one of the data folders of Local IDE, T3 Code or OpenWorld: what works in there is no work of yours. (As in local-sessions.ts, gather.) */
const internal = (dir: string) => {
  const at = resolve(dir) + sep;
  return !at.startsWith(resolve(PATHS.workspaces) + sep) && [dirname(localideStore()), dirname(t3Store()), HOME].some((own) => at.startsWith(resolve(own) + sep));
};

/** The sessions that are open now, and the background ones, as they are at this moment. `fresh`: no answer from before will do. A file that is being written then is whole a moment later, or it is not known what is open. */
async function now(fresh: boolean, tries = 5): Promise<{ open: OpenClaude[]; jobs: Job[] }> {
  let files: ReturnType<typeof openFiles>, left: Job[];
  try { files = openFiles(fresh); left = jobs(fresh); } catch (e) { if ((e as Error).message !== HALF || !tries) throw e; await new Promise((later) => { setTimeout(later, 30); }); return now(fresh, tries - 1); }
  // (Without those files and without the command there is no Claude Code here any more that could have one open.)
  const all: OpenClaude[] = Array.isArray(files) ? await alive(files, fresh) : await openByCommand().catch((e) => { if (files === 'none' && /ENOENT|Could not find claude/.test(String(e))) return []; throw e; });
  // One session can be open twice. The one that is at something counts, then the latest. The others are its processes too.
  const rank = (s: OpenClaude) => (s.status === 'waiting' ? 2 : s.status === 'busy' ? 1 : 0), one = new Map<string, OpenClaude>();
  for (const s of all.sort((a, b) => rank(b) - rank(a) || b.changedAt - a.changedAt)) {
    const first = one.get(s.id) ?? { ...s, pids: [] };
    if (s.pid && !first.pids!.includes(s.pid)) first.pids!.push(s.pid);
    one.set(s.id, first);
  }
  return { open: [...one.values()], jobs: left };
}
/**
 * How a session stands. Claude Code says itself whether it is at work or waits, for a permission, a plan or a question alike.
 * A dialog somebody opened (/config) is called waiting too, but it asks nothing. A background session that is not at work
 * can have ended with a question: its job says so.
 *
 * What it says of itself stays as long as its process does, also when that got stuck. So when the transcript has the end of a turn that
 * came after that was written, and nothing since for a minute, the transcript counts (and it is not certain: `unended`).
 */
function standing(s: OpenClaude | undefined, job: Job | undefined, file: string): SeenSession['status'] {
  if (isStale(s, file)) return tailOf(file).failed ? 'failed' : 'idle';
  if (s?.status === 'waiting' && s.waitingFor !== 'dialog open') return 'waiting';
  if (s?.status === 'busy') return 'running';
  // A background one that was just begun, or woken, is open and "idle" for a second or two before its turn begins.
  if (s && s.status !== 'waiting' && job?.tempo === 'active' && job.changedAt > Date.now() - 30_000) return 'running';
  if (job && (job.state === 'blocked' || job.tempo === 'blocked')) return 'waiting';
  // It has just been started, or it is of a version that does not say.
  if (s && !s.status && touched(file) > Date.now() - SILENT && tailOf(file).going) return 'running';
  if (!s && job && job.tempo === 'active' && job.changedAt > Date.now() - 30_000) return 'running';
  return job?.state === 'failed' || tailOf(file).failed ? 'failed' : 'idle';
}
function isStale(s: OpenClaude | undefined, file: string): boolean {
  if ((s?.status !== 'busy' && s?.status !== 'waiting') || !s.changedAt) return false;
  const { endedAt } = tailOf(file);
  return endedAt > s.changedAt + 1000 && Date.now() - endedAt > 60_000;
}
/** What is not known of one that counts as over: whether it is, and whether it was at work until its process was gone or silent. */
function overBy(s: OpenClaude | undefined, job: Job | undefined, file: string): Pick<SeenSession, 'unended' | 'cut'> {
  const { going, midway, stopped } = tailOf(file), left = !s && job?.tempo === 'active', says = !!s?.status;
  // (Claude Code says itself that it is idle. And a dialog that somebody opened is on the screen. With half a last line it is not known what comes after the end that is there.)
  const unended = says ? s!.status !== 'idle' : going || left;
  return { ...(unended || !endsWhole(file) ? { unended: true } : {}), ...(stopped || (!says && (midway || left)) ? { cut: true } : {}) };
}
const labelOf = (entrypoint: string) => (/^claude-desktop/.test(entrypoint) ? 'Claude desktop' : 'Claude Code');

/** Every session that is open now, and the ones used since `after`: of those that are closed, the 20 latest. */
export async function claudeSessions(after: number, fresh = false): Promise<ClaudeSession[]> {
  if (!existsSync(claudeHome())) return [];
  const [{ open, jobs: left }] = await Promise.all([now(fresh), lookAgain(after)]);
  const jobOf = new Map(left.map((j) => [j.id, j])), seen = new Set<string>(), out: ClaudeSession[] = [];
  const add = (id: string, dir: string, file: string, s?: OpenClaude, job?: Job) => {
    const tail = tailOf(file), status = standing(s, job, file), entrypoint = s?.entrypoint || tail.entrypoint, updatedAt = Math.max(touched(file), s?.changedAt ?? 0, job?.changedAt ?? 0) || s?.startedAt || Date.now();
    // Work left in the background stays on its list for months.
    if ((job || s?.job) && updatedAt < after) return;
    const doing = status === 'running' ? stepOf(file) : undefined, startedAt = (job?.startedAt || s?.startedAt || headOf(file).startedAt) || updatedAt;
    out.push({ id, dir, label: labelOf(entrypoint), title: tail.title || s?.name || job?.name || 'Claude Code session', model: tail.model, status, ...(status === 'idle' ? overBy(s, job, file) : {}), ...(doing ? { doing } : {}), startedAt: new Date(startedAt).toISOString(), updatedAt,
      ...(s?.pid ? { pid: s.pid } : {}), ...(s?.pids && s.pids.length > 1 ? { pids: s.pids } : {}), ...(entrypoint ? { entrypoint } : {}) });
  };
  for (const s of open) { seen.add(s.id); add(s.id, s.dir, fileOf(s), s, jobOf.get(s.id)); }
  for (const j of left) if (!seen.has(j.id)) { seen.add(j.id); add(j.id, j.dir, fileOf(j), undefined, j); }
  const closed = [...index.files].filter(([id, { at }]) => at > after && !seen.has(id)).sort(([, a], [, b]) => b.at - a.at);
  if (closed.length) {
    const known = await elsewhere();
    let places = CLOSED;
    for (const [id, { file }] of closed) {
      if (!places) break;
      if (known.has(id)) continue;
      const head = headOf(file);
      if (!head.dir || head.side || internal(head.dir)) continue;
      add(id, head.dir, file); places--;
    }
  }
  const desktop = desktopOf(new Set(out.filter((s) => s.label === 'Claude desktop').map((s) => s.id)));
  return out.flatMap((s) => {
    const there = desktop.get(s.id);
    // One that was put away in the app is done with, unless it is still open.
    return !there ? [s] : there.archived && !s.pid ? [] : [{ ...s, title: there.title || s.title, ...(there.href ? { href: there.href } : {}) }];
  }).sort((a, b) => b.updatedAt - a.updatedAt);
}

/** One session as it is at this moment, for whoever wants to do something with it (control-claude.ts). */
export async function claudeNow(id: string): Promise<{ open?: OpenClaude; job?: Job; file: string | null; dir: string; entrypoint: string; status: SeenSession['status'] }> {
  const all = await now(true), open = all.open.find((s) => s.id === id), job = all.jobs.find((j) => j.id === id), file = claudeFile(id);
  return { open, job, file, dir: (file ? headOf(file).dir : '') || job?.dir || open?.dir || '', entrypoint: open?.entrypoint || (file ? tailOf(file).entrypoint : ''), status: standing(open, job, file ?? '') };
}
/** The session of a background job, by the short id that Claude Code prints when it starts one. */
export const claudeJob = (short: string): string | undefined => jobs().find((j) => j.short === short)?.id;
/** Whether a transcript has these words near its end (the id of a message that was handed over). */
export const claudeHas = (file: string, words: string) => piece(file, 262_144, true).includes(words);
