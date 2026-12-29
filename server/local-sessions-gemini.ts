// Google's Gemini CLI. It writes down each session itself, in ~/.gemini/tmp/<project>/chats (its public source,
// github.com/google-gemini/gemini-cli: chatRecordingService, projectRegistry, storage). What a year of versions does:
//   0.20 to 0.3x   session-<time>-<id>.json    one object, written whole each time; <project> is a sum of the folder's path
//   from 0.36      session-<time>-<id>.jsonl   a line for each message, and for what changes one; <project> is a short name, and its .project_root has the path
//   from 0.70      a tool is written down before it runs. Until then a turn whose tool runs after some words looks as if it was over,
//                  also while it asks for your approval. No file says which version wrote it, but one of these has such a tool in it,
//                  and the process that has it open was started from a package that says it (`writesAhead`).
// Helpers are in folders below that and are not looked at. An approval that is waited for is nowhere in there: only a question to
// you is (ask_user, exit_plan_mode). (Looked at with the real 0.74.1: while "Allow once" is on the screen the tool is "scheduled",
// as it is while it runs, and nothing else is written until it is done. So that reads as at work.) Nor is it said that Gemini CLI was closed in the middle of a turn: its processes tell that.
import { createHash } from 'node:crypto';
import { existsSync, closeSync, openSync, readdirSync, readFileSync, readlinkSync, readSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join } from 'node:path';
import { toolStep } from '../shared/steps.ts';
import { run } from './config.ts';
import { cached, endsWhole, linesBack, READ, remembered } from './last-lines.ts';
import { DAY, SILENT, type Said, type SeenSession, type Words } from './session-types.ts';

const home = () => join(process.env.GEMINI_CLI_HOME || homedir(), '.gemini');
const missing = (e: unknown) => ['ENOENT', 'ENOTDIR'].includes((e as NodeJS.ErrnoException).code ?? '');
/** What is in a folder. One that is there and cannot be read is not an empty one: that fails. */
const list = (dir: string) => { try { return readdirSync(dir); } catch (e) { if (missing(e)) return []; throw e; } };
const json = (file: string) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } };

/** The folder a project's sessions work in, or null. */
function folderOf(project: string): string | null {
  try { const dir = readFileSync(join(home(), 'tmp', project, '.project_root'), 'utf8').trim(); if (isAbsolute(dir)) return dir; } catch { /* Of an earlier version. */ }
  // Then its name is a sum of the path, and it is found among the folders that Gemini CLI knows.
  const places = [...Object.keys(json(join(home(), 'projects.json'))?.projects ?? {}), ...Object.keys(json(join(home(), 'trustedFolders.json')) ?? {}), homedir()];
  return places.find((dir) => createHash('sha256').update(dir).digest('hex') === project) ?? null;
}

interface Call { name?: string; args?: Record<string, unknown>; status?: string }
interface Message { id?: string; type?: string; timestamp?: string; content?: unknown; displayContent?: unknown; toolCalls?: Call[]; model?: string; rewound?: string; cut?: true }
/** What a message says. Its content is a text, or parts of which some are text. */
const textOf = (content: unknown): string => (typeof content === 'string' ? content : Array.isArray(content) ? content.map(textOf).join('') : typeof (content as { text?: unknown })?.text === 'string' ? (content as { text: string }).text : '');

/** The messages of a session from the last one back. One that was changed is there again as it was before: the first of an id is the one that counts. `cut` comes last where there is more than these bytes. */
function* messagesBack(file: string, bytes: number): Generator<Message> {
  let left = bytes;
  const gone = new Set<string>();
  if (file.endsWith('.jsonl')) {
    for (const text of linesBack(file)) {
      if ((left -= text.length) < 0) { yield { cut: true }; return; }
      let line: any;
      try { line = JSON.parse(text); } catch { continue; /* Empty, or being written. */ }
      if (typeof line?.$rewindTo === 'string') yield { rewound: line.$rewindTo };
      // Everything before this was written again in here.
      else if (Array.isArray(line?.$set?.messages)) { yield* line.$set.messages.slice().reverse(); return; }
      else if (Array.isArray(line?.$patch?.removeIds)) line.$patch.removeIds.forEach((id: string) => gone.add(id));
      else if (typeof line?.id === 'string' && typeof line.type === 'string' && !gone.has(line.id)) yield line;
    }
    return;
  }
  // One object, two spaces for each step in: a message begins and ends in the fifth column. (No text has a line break of its own in JSON.)
  let part: string[] | null = null;
  for (const text of linesBack(file)) {
    if ((left -= text.length) < 0) { yield { cut: true }; return; }
    if (/^ {4}\},?$/.test(text)) part = [];
    part?.push(text);
    if (text !== '    {' || !part) continue;
    try { yield JSON.parse(part.reverse().join('\n').replace(/,$/, '')); } catch { /* Not a message. */ }
    part = null;
  }
}

/** Its tools by the names that shared/steps.ts knows. */
const TOOLS: Record<string, string> = { run_shell_command: 'shell', replace: 'edit', read_many_files: 'read', list_directory: 'ls', grep_search: 'grep', search_file_content: 'grep', google_web_search: 'websearch', web_fetch: 'webfetch',
  write_todos: 'todowrite', enter_plan_mode: 'enterplanmode', exit_plan_mode: 'updateplan', invoke_agent: 'agent', codebase_investigator: 'agent' };
export const geminiStep = ({ name = '', args = {} }: Call) => toolStep(TOOLS[name] ?? (name.startsWith('tracker_') ? 'todowrite' : name), { ...args, path: args.file_path ?? args.absolute_path });
const over = (call: Call) => /^(?:success|error|cancelled)$/.test(call.status ?? '');

/** What Gemini CLI puts in front of a session itself. */
const ITS_OWN = /^\s*<(?:session|hook)_context>/;
/** `worded`: it is over by an answer in words, and nothing else. `stopped`: you ended it. `guess`: that it goes on is only taken from how much there is without a word of it. */
interface Standing { stopped?: true; guess?: true; status: 'running' | 'waiting' | 'idle' | 'failed'; doing?: string; model: string | null; worded?: boolean }
/** How the last turn stands, by the latest messages. */
export function standingIn(messages: Iterable<Message>): Standing {
  let status: Standing['status'] | undefined, doing: string | undefined, problem = false, worded = false, stopped = false, guess = false;
  const how = (model: string | null): Standing => ({ status: status ?? 'idle', doing, model, ...(worded ? { worded } : {}), ...(stopped ? { stopped } : {}), ...(guess ? { guess } : {}) });
  for (const m of messages) {
    if (m.type === 'gemini' && m.model && status) return how(m.model);
    if (status) continue;
    // (What says it is further back than was read, so the turn is a long one. As with `cut` in last-lines.ts.)
    if (m.cut) { status = problem ? 'failed' : 'running'; guess = !problem; }
    // It takes your message back itself when a request fails or is cancelled. And after going back to an earlier one it is your turn.
    else if (m.rewound) status = problem ? 'failed' : 'idle';
    else if (m.type === 'info' && /^Request cancelled\.?$/.test(textOf(m.content).trim())) { status = 'idle'; stopped = true; }
    // (A mistyped command is an error too. It ends a turn only when there is one.)
    else if (m.type === 'error') problem = true;
    // (What a tool gave back is a message of yours too, with no text. What Gemini CLI says of the folder at the start asks nothing.)
    else if (m.type === 'user') { if (!ITS_OWN.test(textOf(m.content))) status = problem ? 'failed' : 'running'; }
    else if (m.type === 'gemini') {
      const calls = m.toolCalls ?? [], open = calls.filter((c) => !over(c));
      // An answer in words ends a turn. One with no words and no tool is a tool that is not written down yet.
      if (calls.length ? calls.every((c) => c.status === 'cancelled') : textOf(m.content).trim()) { status = 'idle'; worded = !calls.length; stopped = !worded; }
      else if (problem) status = 'failed';
      else if (open.some((c) => c.name === 'ask_user' || c.name === 'exit_plan_mode')) status = 'waiting';
      else { status = 'running'; const call = open[0] ?? calls.at(-1); doing = call && geminiStep(call); }
      if (m.model) return how(m.model);
    }
  }
  return how(null);
}

/** The first bytes of a file, or its last ones. */
function piece(file: string, bytes: number, end = false): string {
  const fd = openSync(file, READ);
  try { const buffer = Buffer.alloc(bytes), from = end ? Math.max(0, statSync(file).size - bytes) : 0; return buffer.toString('utf8', 0, readSync(fd, buffer, 0, bytes, from)); } finally { closeSync(fd); }
}
const unquoted = (text: string | undefined) => { try { return text ? String(JSON.parse(text)) : ''; } catch { return ''; } };
/** That, and a command of its own, are not what you asked. */
const isYours = (text: string) => !!text && !ITS_OWN.test(text) && !/^\s*[/?]/.test(text);

/** A tool that was written down before it ran: of a version that does that. (In what somebody wrote, these quotes have a "\" in front.) */
const AHEAD = /"status":"(?:validating|scheduled|awaiting_approval|executing)"/;
const HALF = 'half a file';
/** `half`: its last line, or all of it, is not written to the end: what it says is from before that. */
interface Known extends Standing { id: string; startedAt: string; title: string; unended?: true; half?: true }
/** Whether the first line is there to its end. (One longer than what is read of it is looked into as it is.) */
const isLine = (head: string) => { const end = head.indexOf('\n'); if (end < 0) return head.length >= 65_536; try { JSON.parse(head.slice(0, end)); return true; } catch { return false; } };
/** What a file says of its session. null: it is not one. */
function read(file: string): Known | null {
  const head = piece(file, 65_536), lines = file.endsWith('.jsonl'), end = piece(file, 65_536, true);
  // One that is written whole has its end last, and the first line of the others says whose it is. Without that, it is being written now, or was cut off.
  if (lines ? !isLine(head) : !/\n\}\s*$/.test(end)) throw new Error(HALF);
  const says = (key: string) => unquoted(new RegExp(`^${lines ? '\\{(?:.*?,)??' : ' {2}'}"${key}": ?("(?:[^"\\\\]|\\\\.)*")`, 'm').exec(head)?.[1]);
  const id = says('sessionId'), startedAt = says('startTime');
  if (!/^[\w-]{8,64}$/.test(id) || !Date.parse(startedAt) || (lines ? /^\{[^\n]*"kind":"subagent"/ : /^ {2}"kind": "subagent"/m).test(lines ? head : end)) return null;
  // It gives an old session a title of its own. Until then it is what you asked first.
  const named = unquoted([...end.matchAll(lines ? /^\{"\$set":\{"summary":("(?:[^"\\]|\\.)*")/gm : /^ {2}"summary": ("(?:[^"\\]|\\.)*")/gm)].at(-1)?.[1]);
  const { worded, ...how } = standingIn(messagesBack(file, 2_000_000));
  return { id, startedAt, title: named || firstAsked(head, lines), ...how, ...(worded && !(lines && (AHEAD.test(head) || AHEAD.test(end))) ? { unended: true } : {}), ...(lines && !endsWhole(file) ? { half: true } : {}) };
}
function firstAsked(head: string, lines: boolean): string {
  const found = lines ? head.split('\n').flatMap((line) => { try { const m = JSON.parse(line); return m.type === 'user' ? [textOf(m.displayContent ?? m.content)] : []; } catch { return []; } })
    : [...head.matchAll(/^ {4}\{\n[\s\S]*?^ {4}\}/gm)].flatMap(([text]) => { try { const m = JSON.parse(text); return m.type === 'user' ? [textOf(m.displayContent ?? m.content)] : []; } catch { return []; } });
  return found.find(isYours)?.trim().slice(0, 200) ?? '';
}

const seen = remembered<{ key: string; says: Known | null }>();
/** The same, read again only when it has changed. While it is being written, it is what it was. One that cannot be read fails, also with HALF when nothing is known of it yet. */
function known(file: string, key: string): Known | null {
  const old = seen.get(file);
  if (old?.key === key) return old.says;
  let says: Known | null;
  try { says = read(file); } catch (e) { if (missing(e)) return null; if ((e as Error).message === HALF && old?.says) return { ...old.says, half: true }; throw e; }
  seen.set(file, { key, says });
  return says;
}

/** What a command runs: its first word, or for a script the first one after node and its options. (A folder can have a space in its name.) */
const runIn = (command: string) => command.replace(/^\S*\b(?:node|bun)(?:\.exe)?\s+(?:-\S+\s+)*/, '').split(/\s+/)[0];
/** The processes of Gemini CLI in what `ps` prints: a script or a program by that name, not something that only has the word in it. */
export const geminiIn = (ps: string) => ps.split('\n').flatMap((line) => {
  const [, pid, command] = /^\s*(\d+)\s+(.*)$/.exec(line) ?? [], what = runIn(command ?? '');
  return /(?:^|\/)gemini(?:\.js)?$/.test(what) || /\/(?:gemini-cli\/|bin\/gemini(?:\s|$))/.test(command ?? '') ? [Number(pid)] : [];
});
/** `began`: NaN where that is not said. `dir`: null where its folder cannot be seen. */
interface Process { pid?: number; command: string; began: number; dir: string | null }
/** Every window of Gemini CLI that is open, by one look for all folders. null: that cannot be known here. */
async function look(): Promise<Process[] | null> {
  if (process.platform === 'win32') return null;
  try {
    const ps = await run('ps', ['-axo', 'pid=,command='], { timeoutMs: 5000 }), all = geminiIn(ps), dirs = new Map<number, string>();
    if (!all.length) return [];
    // (In plain English, whatever the computer speaks.)
    const born = await run('env', ['LC_ALL=C', 'ps', '-o', 'pid=,ppid=,lstart=', '-p', all.join(',')], { timeoutMs: 5000 }).catch(() => '');
    const about = new Map([...born.matchAll(/^\s*(\d+)\s+(?:(\d+)\s+)?(\w{3} .*?)\s*$/gm)].map(([, pid, parent, began]) => [Number(pid), { parent: Number(parent), began: Date.parse(began) }]));
    // Gemini CLI starts itself once more, with more memory, and the small program of npm starts it too: one window is two or three
    // processes. The last one has the session, and the ones that only started another one of them are no window of their own.
    const starts = new Set([...about.values()].map(({ parent }) => parent)), pids = all.filter((pid) => !starts.has(pid));
    if (process.platform === 'linux') for (const pid of pids) try { dirs.set(pid, readlinkSync(`/proc/${pid}/cwd`)); } catch { /* Somebody else's. */ }
    else { let of = 0; for (const line of (await run('lsof', ['-a', '-p', pids.join(','), '-d', 'cwd', '-Fpn'], { timeoutMs: 5000 })).split('\n')) if (line[0] === 'p') of = Number(line.slice(1)); else if (line[0] === 'n') dirs.set(of, line.slice(1)); }
    const command = (pid: number) => new RegExp(`^\\s*${pid}\\s+(.*?)\\s*$`, 'm').exec(ps)?.[1] ?? '';
    return pids.map((pid) => ({ pid, command: command(pid), began: about.get(pid)?.began ?? NaN, dir: dirs.get(pid) ?? null }));
  } catch { return null; }
}
const real = (dir: string) => { try { return realpathSync(dir); } catch { return dir; } };
/** Whether the Gemini CLI of this process writes a tool down before it runs (from 0.70 on), as the package says that it was started from. One that was put there after it began is not the one that runs. */
export function writesAhead({ command, began }: Pick<Process, 'command' | 'began'>): boolean {
  try {
    const what = runIn(command);
    for (let at = isAbsolute(what) ? dirname(realpathSync(what)) : ''; at && at !== dirname(at); at = dirname(at)) {
      const file = join(at, 'package.json');
      if (!existsSync(file)) continue;
      const { name, version } = JSON.parse(readFileSync(file, 'utf8')) as { name?: string; version?: string }, [, major, minor] = /^(\d+)\.(\d+)\./.exec(version ?? '') ?? [];
      if (name === '@google/gemini-cli') return (Number(major) > 0 || Number(minor) >= 70) && statSync(file).ctimeMs < began + 1000;
    }
  } catch { /* It is not known, then. */ }
  return false;
}
/** Whether Gemini CLI is open in this folder, with whatever session. null: that cannot be known here. */
export async function openIn(dir: string): Promise<boolean | null> {
  const there = await look();
  if (!there?.length) return there && false;
  try { const here = realpathSync(dir); return there.some((p) => p.dir === here) ? true : there.some((p) => !p.dir) ? null : false; } catch { return null; }
}
/** `asked`: when, by the clock that files go by. `since`: by one that only goes on, for how old it is. */
let told: { asked: number; since: number; there: Process[] | null } | null = null, looking = false;
/** What the last look found, when that was `after` this: nobody waits for one, its answer is there for the next time. */
function lately(after: number): Process[] | null {
  const asked = Date.now(), since = performance.now();
  if (!looking && (!told || since - told.since > 30_000)) { looking = true; void look().then((there) => { told = { asked, since, there }; looking = false; }); }
  return told && told.asked > after && since - told.since < 90_000 ? told.there : null;
}

/** A clock and a file do not tell the same second. And how long Gemini CLI can take from its start to its first session. */
const SLACK = 2000, FIRST = 60_000;
/** `on`: its turn goes on, or it asks you something, as its file says. */
interface Session { id: string; began: number; at: number; on?: boolean }
/**
 * The session that each process of a folder has. Gemini CLI does not say it, but it can be told: the one it was started with, or
 * the one that began with it. One process has one session, and one session has one process: of two that were started almost at
 * once, the first has the one that began first, and the second the next one. (One that was started to go on with an earlier session began none.)
 */
function ownedBy(all: Session[], there: Process[]): Map<Process, Session> {
  const has = new Map<Process, Session>(), left = new Set(all), give = (p: Process, s?: Session) => { if (s) { has.set(p, s); left.delete(s); } };
  for (const p of there) give(p, [...left].find((s) => p.command.includes(s.id)));
  for (const p of there.filter((p) => !has.has(p) && p.began && toldTo(p.command) === undefined).sort((a, b) => a.began - b.began)) give(p, [...left].filter((s) => s.began > p.began - SLACK && s.began < p.began + FIRST).sort((a, b) => a.began - b.began)[0]);
  return has;
}
/** The session a process was told to have when it was started: its id, null for one that the command line does not name ("latest", "5", a file), undefined for none. */
function toldTo(command: string): string | null | undefined {
  const [, how, which = ''] = /\s(--resume|-r|--session-id|--session-file)(?:[\s=]+(\S+)|\d+)?(?=\s|$)/.exec(command) ?? [];
  return !how ? undefined : how !== '--session-file' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(which) ? which : null;
}
/**
 * Whether a session is still open. true: a process of its own is there. false: there is none that could have it. null: there
 * is one that could (it can have gone on to another session), or nobody knows. (Also when another session was written since that nobody
 * has: that can have been a window that is closed by now.)
 */
export function openStill(s: Session, all: Session[], there: Process[] | null, dir: string): boolean | null {
  if (!there) return null;
  const here = there.filter((p) => !p.dir || p.dir === dir), owned = ownedBy(all, here.filter((p) => p.dir));
  // One that began after the last thing this session wrote does not have it. Nor does one that wrote in its own session after the last
  // thing in this one, or whose own turn is not over: that has to end before another session can be gone on with. (It can be an older one:
  // /resume in a window. The real 0.74.1 writes in the file of that one as soon as it is taken up, before anything is said in it.)
  const before = here.filter((p) => !(p.began > s.at + SLACK)), could = (p: Process, o: Session) => { const own = owned.get(p); return !own || (!own.on && own.at <= o.at); };
  if ([...owned.values()].some((o) => o.id === s.id)) return before.some((p) => owned.get(p)?.id === s.id);
  return before.some((p) => could(p, s)) ? null : false;
}

const isSession = (name: string) => /^session-.*\.jsonl?$/.test(name);

/**
 * When somebody last wrote in a session, where that is not when its file was written: a Gemini CLI that starts writes a summary in the
 * session before its own, which it has not taken up for that (generateSummary in 0.74.1). Such a line has no time in it, and the one
 * before it has. (Taking a session up with /resume writes a time.)
 */
const wroteLast = cached((file): number | undefined => {
  let summed = false;
  for (const line of linesBack(file)) {
    if (!line.trim()) continue;
    const at = Date.parse(/"lastUpdated":"([^"]+)"\}\}$/.exec(line)?.[1] ?? '');
    if (at || !/^\{"\$set":\{"(?:summary|memoryScratchpad)":/.test(line)) return (summed && at) || undefined;
    summed = true;
  }
});

/**
 * The sessions of a project, and the folder they work in. null: it has none. Where that folder is not known (`dir` null) they cannot stand
 * anywhere in the city. All of today's are in it, whatever `after` says: which process has one is told by all of them.
 */
function inProject(project: string, after: number, fails: (e: unknown, at: number, id?: string) => void) {
  const chats = join(home(), 'tmp', project, 'chats'), since = Math.min(after, Date.now() - DAY);
  const files = list(chats).filter(isSession).flatMap((name) => { const file = join(chats, name); try { const { mtimeMs, size, ino } = statSync(file); return mtimeMs > since ? [{ file, at: Math.min(mtimeMs, wroteLast(file) ?? mtimeMs), key: `${mtimeMs} ${size} ${ino}` }] : []; } catch (e) { if (missing(e)) return []; throw e; } });
  const dir = files.length ? folderOf(project) : null;
  return !files.length ? null : { dir, all: files.flatMap(({ file, at, key }) => {
    try { const s = known(file, key); return s ? [{ s, id: s.id, began: Date.parse(s.startedAt), at, on: s.status === 'running' || s.status === 'waiting' }] : []; }
    catch (e) { fails(e, at, seen.get(file)?.says?.id); return []; }
  }) };
}

/** `now`: something is about to be done with one, so its process is asked too. `broken`: sessions that are there and cannot be read this time. */
export async function geminiSessions(after: number, now = false): Promise<{ found: SeenSession[]; broken: string[] }> {
  const found = new Map<string, SeenSession>(), broken: string[] = [];
  let failed: unknown, there: Process[] | null | undefined;
  const windows = new Map<string, Sure | null>(), windowIn = (dir: string) => { if (!windows.has(dir)) windows.set(dir, sureIn(dir, there ?? [])); return windows.get(dir); };
  for (const project of list(join(home(), 'tmp'))) {
    // (One that is only just begun is not there yet.)
    const its = inProject(project, after, (e, _at, id) => { if ((e as Error).message !== HALF) failed ??= e; if (id) broken.push(id); });
    // (Of a folder that is not known.)
    if (!its?.dir) continue;
    for (const { s, ...one } of its.all) {
      const { id, at, on } = one, other = found.get(id);
      // (A session of an earlier version that was gone on with is in a new file, and its old one stays.)
      if (at <= after || (other && other.updatedAt >= at)) continue;
      // Where only an answer in words says that it is over, that is so in a window of a version that would have written down a tool first.
      let unended = s.unended;
      if (unended && now) { there ??= await look(); const sure = windowIn(real(its.dir)); if (sure?.id === id && writesAhead(sure.window)) unended = undefined; }
      // One that is quiet for a minute is over when no Gemini CLI there can have it any more. Where that is not known, half an hour ends a turn. A question stays open.
      const quiet = Date.now() - at, open = on && quiet > 60_000 ? openStill(one, its.all, lately(at), real(its.dir)) : null;
      const cutOff = on && (open === false || (open === null && s.status === 'running' && quiet > SILENT)), status = cutOff ? 'idle' : s.status;
      found.set(id, { id, dir: its.dir, label: 'Gemini CLI', title: s.title || 'Gemini CLI session', model: s.model, status, doing: status === 'running' ? s.doing : undefined, startedAt: new Date(s.startedAt).toISOString(), updatedAt: at, href: null,
        ...(cutOff || (status === 'idle' && (unended || s.half)) ? { unended: true } : {}), ...((cutOff && !s.guess) || (status === 'idle' && s.stopped) ? { cut: true } : {}), ...(open === false ? { shut: true } : {}) });
    }
  }
  // One file that cannot be read leaves the others. When none can, that is an error.
  if (failed && !found.size && !broken.length) throw failed;
  return { found: [...found.values()].sort((a, b) => b.updatedAt - a.updatedAt), broken };
}

interface Sure { window: Process; id: string }
/**
 * The window in a folder and the session that it has for certain, or null. Gemini CLI says nowhere which window has which one, and in every window another one
 * can be taken up (/resume) or begun (/clear) at any time. That is written in at once, but not by which window. So where two of them run in one folder
 * it is not known, whatever they began with. It is when only this one runs there, it was started with the session (its command line names it, or
 * the session began with it), and no other session of the folder was used since. `there`: every Gemini CLI that runs. `dir`: without links.
 */
function sureIn(dir: string, there: Process[]): Sure | null {
  const [me, other] = there.filter((p) => !p.dir || p.dir === dir), told = me && toldTo(me.command);
  if (!me?.dir || !me.began || other || told === null) return null;
  // (An earlier version kept the sessions of the same folder in another project. What cannot be read, or is of a folder that is not known, can be one of this folder.)
  let unknown = false;
  const its = list(join(home(), 'tmp')).flatMap((project) => {
    let broken = false;
    const one = inProject(project, me.began - FIRST, (_, at) => { broken ||= at >= me.began - SLACK; }), here = !!one && (!one.dir || real(one.dir) === dir);
    unknown ||= here && (broken || (!one.dir && one.all.some((s) => s.at >= me.began - SLACK)));
    return here ? one.all : [];
  }), id = its.find((s) => (told ? s.id === told : s.began > me.began - SLACK && s.began < me.began + FIRST))?.id;
  return unknown || !id || its.some((s) => s.id !== id && !(s.at < me.began - SLACK)) ? null : { window: me, id };
}
/** Whether this window has the session open, for certain, by a look made now. `windows`: the numbers of each Gemini CLI that runs, the real one first and then the small program that started it, which would count as two. */
export async function geminiHas(id: string, pid: number, windows: number[][]): Promise<boolean> {
  const there = (await look())?.filter((p) => !windows.some((w) => w.indexOf(p.pid!) > 0)), dir = there?.find((p) => p.pid === pid)?.dir;
  const sure = dir ? sureIn(dir, there!) : null;
  return sure?.window.pid === pid && sure.id === id;
}

export const geminiWords: Words = async (id, limit) => {
  if (!/^[\w-]{8,64}$/.test(id)) return [];
  const root = join(home(), 'tmp'), ends = [`-${id.slice(0, 8)}.json`, `-${id.slice(0, 8)}.jsonl`];
  const files = list(root).flatMap((project) => list(join(root, project, 'chats')).filter((name) => isSession(name) && ends.some((end) => name.endsWith(end))).map((name) => join(root, project, 'chats', name)))
    .map((file) => ({ file, at: statSync(file).mtimeMs })).sort((a, b) => b.at - a.at);
  const file = files.find(({ file }) => new RegExp(`"sessionId": ?"${id}"`).test(piece(file, 4096)))?.file, said: Said[] = [], had = new Set<string>();
  if (!file) return [];
  let back: string | undefined;
  for (const m of messagesBack(file, 8_000_000)) {
    if (said.length >= limit) break;
    // Taken back, up to and with that message.
    if (m.rewound) { back ??= m.rewound; continue; }
    const again = had.has(m.id!), taken = back !== undefined;
    had.add(m.id!);
    if (m.id === back) back = undefined;
    if (again || taken || (m.type !== 'user' && m.type !== 'gemini')) continue;
    const text = textOf(m.displayContent ?? m.content).trim();
    if (text && (m.type === 'gemini' || isYours(text))) said.push({ from: m.type === 'user' ? 'you' : 'agent', text, at: m.timestamp ?? null });
  }
  return said.reverse();
};
