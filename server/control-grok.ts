// Saying something in a session of Grok Build, beginning one, and stopping what was begun here. It is all done with the
// `grok` command as its own guide has it (~/.grok/docs/user-guide/14-headless-mode.md): one run without a window, in the
// folder of the session. No permission mode is passed, ever, so the settings of whoever's computer it is decide: a run that
// has no window cannot ask, and what would need a yes is left undone.
import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync, rmSync, statSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { idFor } from './control-antigravity.ts';
import { goesOn } from './control-together.ts';
import { READ } from './last-lines.ts';
import { grokHome } from './providers/grok.ts';
import { SILENT, type Control, type Done, type Off, type SeenSession } from './session-types.ts';

const ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/**
 * How long to wait for a turn to begin (Grok starts its MCP servers first), and then for the first word of its model. That the limit
 * of a plan is reached is only told then: a turn that just began is not at work yet (1.0.116), however long ago that was.
 */
const BEGINS = 30_000;
/** A run that is asked to stop ends its background work first: up to 10 seconds, its guide says. */
const STOPS = 15_000;
/** How much of the end of a file is looked at for the last turn. A long answer has thousands of small events. */
const LOOK = 4_000_000;

const no = (say: string): Done => ({ ok: false, say }), unsure = (say: string): Done => ({ ok: false, say, unsure: true });
const errno = (e: unknown) => (e as NodeJS.ErrnoException).code ?? '';
const pause = (ms: number) => new Promise((done) => { setTimeout(done, ms); });

/** One window of Grok Build that is open in a terminal, and the session in it. */
export interface GrokWindow { id: string; pid: number; dir: string; /** When the process began: with it, a later process of that number is not taken for it. */ began: number | null; openedAt: string | null }

/** Whether a process is there. One that belongs to somebody else is. */
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch (e) { return errno(e) === 'EPERM'; } };

/**
 * The windows that are open now, as Grok itself keeps them (active_sessions.json). A window that was killed leaves its row
 * until the next one opens, so its process has to be there. Runs without a window are never in it. It throws when the list
 * is there and cannot be read.
 */
export function grokWindows(home = grokHome()): GrokWindow[] {
  let text: string;
  try { text = readFileSync(join(home, 'active_sessions.json'), 'utf8'); } catch (e) { if (errno(e) === 'ENOENT') return []; throw e; }
  const rows: unknown = JSON.parse(text);
  if (!Array.isArray(rows)) throw new Error('active_sessions.json is not a list');
  return rows.flatMap((r) => (r && typeof r.session_id === 'string' && Number.isInteger(r.pid) && r.pid > 0 && alive(r.pid)
    ? [{ id: r.session_id, pid: r.pid, dir: String(r.cwd ?? ''), began: Number.isFinite(r.pid_start) ? Math.floor(r.pid_start / 1000) : null, openedAt: typeof r.opened_at === 'string' ? r.opened_at : null }] : []));
}

/** The folder where Grok keeps a session, below the one it works in. */
function folderOf(id: string): string | null {
  const root = join(grokHome(), 'sessions');
  let dirs: string[];
  try { dirs = readdirSync(root); } catch (e) { if (errno(e) === 'ENOENT') return null; throw e; }
  return dirs.map((dir) => join(root, dir, id)).find((at) => existsSync(join(at, 'summary.json')) || existsSync(join(at, 'events.jsonl'))) ?? null;
}
const sizeOf = (file: string) => statSync(file, { throwIfNoEntry: false })?.size ?? 0;

/** What was written to a file from here on. Half a line at its end is left for the next time. */
function linesFrom(file: string, from: number): string[] {
  let fd: number;
  try { fd = openSync(file, READ); } catch { return []; }
  try {
    const size = sizeOf(file), start = Math.max(from, size - LOOK), part = Buffer.alloc(Math.max(0, size - start));
    const text = part.toString('utf8', 0, readSync(fd, part, 0, part.length, start));
    return text.slice(0, text.lastIndexOf('\n') + 1).split('\n').slice(start > from ? 1 : 0);
  } finally { closeSync(fd); }
}
/** The last event of a turn: it began, it ended, or it ended with a problem. (`"type":"turn_…"` as a string of its own: no words of anybody are in this file.) */
function lastTurn(file: string, from = 0): 'began' | 'ended' | 'failed' | null {
  for (const line of linesFrom(file, from).reverse()) {
    if (!line.includes('"turn_')) continue;
    try { const { type, outcome } = JSON.parse(line); if (type === 'turn_started') return 'began'; if (type === 'turn_ended') return outcome === 'error' ? 'failed' : 'ended'; } catch { /* A broken line says nothing. */ }
  }
  return null;
}

/** Whether the model has begun to answer. */
const answers = (file: string, from: number) => linesFrom(file, from).some((line) => line.includes('"first_token"'));

/** The runs that were begun here and still go on, by their session. */
const runs = new Map<string, ChildProcess>();
/**
 * How long the events of a session were when a run of ours ended. A run that is stopped writes no end of its turn, so without
 * this it would look as if it went on for the next half hour. After that it is over for everybody, and forgotten here (`at`).
 */
const endedAt = new Map<string, { size: number; at: number }>();
function ended(id: string, size: number) {
  for (const [old, { at }] of endedAt) if (at < Date.now() - SILENT) endedAt.delete(old);
  endedAt.set(id, { size, at: Date.now() });
}
/** Whether the turn that a session seems to be in is one that ended here. `events`: its events.jsonl. */
export const grokRunIsOver = (id: string, events: string) => endedAt.get(id)?.size === sizeOf(events) && !runs.has(id);

/** Whether something is going on in it, as its own file tells it now. `said`: what the list says, which can be seconds old: it counts where the file says nothing. */
function atWork(id: string, folder: string, said: boolean) {
  if (runs.has(id)) return true;
  const events = join(folder, 'events.jsonl');
  if (grokRunIsOver(id, events)) return false;
  const turn = lastTurn(events);
  return turn ? turn === 'began' && (statSync(events, { throwIfNoEntry: false })?.mtimeMs ?? 0) > Date.now() - SILENT : said;
}

/** Its own installer puts it in its own folder, which an app that was not started in a terminal does not have on its PATH. */
function program(): string | null {
  const file = process.platform === 'win32' ? 'grok.exe' : 'grok';
  return [join(grokHome(), 'bin'), ...(process.env.PATH ?? '').split(delimiter).filter(Boolean), join(homedir(), '.local', 'bin')].map((dir) => join(dir, file)).find((at) => existsSync(at)) ?? null;
}
const isFolder = (dir: string) => !!dir && !!statSync(dir, { throwIfNoEntry: false })?.isDirectory();

/** Why a run ended before its turn began, or right after. null: it is not known. What Grok wrote can hold a path or a title, so it is only told by its kind. */
function reason(wrote: string): string | null {
  if (/not (?:logged|signed) in|sign ?in|log ?in|unauthori[sz]ed|authenticat|\b401\b/i.test(wrote)) return 'Grok Build is not signed in. Run "grok login" in a terminal.';
  if (/another grok|already open|in use/i.test(wrote)) return 'That session is open in another Grok window. Say it there.';
  if (/usage limit|rate limit|quota|credits|\b429\b/i.test(wrote)) return 'Grok Build says that the limit of your plan is reached.';
  if (/disabled headless/i.test(wrote)) return 'Your team does not allow Grok Build to run without its window.';
  return null;
}

/** One run without a window. It answers once the turn has begun, and the run goes on, also when OpenWorld is closed. */
async function begin(id: string, dir: string, args: string[], text: string, off: Off): Promise<Done> {
  const bin = program(), called = off();
  if (called) return no(called);
  if (!bin) return no('Grok Build is not installed on this computer.');
  const known = folderOf(id), from = known ? sizeOf(join(known, 'events.jsonl')) : 0;
  // A file and no pipe: a pipe breaks when OpenWorld is closed, and the run with it.
  const errors = join(tmpdir(), `openworld-grok-${randomUUID()}`), fd = openSync(errors, 'wx+', 0o600);
  let failed = false, child: ChildProcess;
  try {
    // The words go in by the standard input: an argument can be read by every process on the computer.
    child = spawn(bin, ['-p', '-', ...args], { cwd: dir, detached: true, windowsHide: true, stdio: ['pipe', 'ignore', fd] });
  } catch { closeSync(fd); rmSync(errors, { force: true }); return no('Grok Build could not be started.'); }
  runs.set(id, child);
  const over = new Promise<void>((done) => {
    const end = () => {
      if (runs.get(id) === child) {
        runs.delete(id);
        try { const folder = folderOf(id); if (folder) ended(id, sizeOf(join(folder, 'events.jsonl'))); } catch { /* Its files cannot be read now. Then the list goes by what they say later. */ }
      }
      done();
    };
    child.once('exit', end);
    child.once('error', () => { failed = true; end(); });
  });
  child.stdin!.on('error', () => { /* It ended before it read them: its exit tells. */ });
  child.stdin!.end(text);
  child.unref();
  // (It runs already: a folder that cannot be read just now is looked at again.)
  const where = () => { try { return known ?? folderOf(id); } catch { return null; } };
  try {
    for (let until = Date.now() + BEGINS, began = false; Date.now() < until;) {
      const gone = runs.get(id) !== child, folder = where(), turn = folder && lastTurn(join(folder, 'events.jsonl'), from), why = () => reason(readFileSync(errors, 'utf8').slice(-4000));
      if (turn === 'ended') return { ok: true, say: 'Grok Build has answered.' };
      // (It says why as it ends, a moment after the turn did.)
      if (turn === 'failed') { for (const end = Date.now() + STOPS; runs.get(id) === child && Date.now() < end;) await Promise.race([over, pause(150)]); return no(why() ?? 'Grok Build has your message, but hit a problem with it. Look at the session.'); }
      if (failed) return no('Grok Build could not be started.');
      if (gone) return no(why() ?? (turn ? 'Grok Build stopped before it was through. Look at the session.' : 'Grok Build did not take it up. Try it in a terminal to see why.'));
      if (turn && !began) { began = true; until = Date.now() + BEGINS; }
      await Promise.race([over, pause(150)]);
      if (began && folder && answers(join(folder, 'events.jsonl'), from)) return { ok: true, say: 'Grok Build is working on it. It cannot ask you anything this way, so it leaves out what needs your approval.' };
    }
    return unsure('Grok Build was started with it and has not said that it began. Look at the session before you send it again.');
  } finally { closeSync(fd); try { rmSync(errors, { force: true }); } catch { /* Windows keeps it while the run has it open. */ } }
}

export const grokControl: Control = {
  async send(session: SeenSession, text: string, _once, off = goesOn) {
    const { id, dir } = session;
    if (!ID.test(id)) return no('That is not a session of Grok Build.');
    if (!text.trim()) return no('There is nothing to say.');
    if (session.status === 'waiting') return no('It waits for your answer. Give it in its own window.');
    const folder = folderOf(id);
    if (!folder) return no('That session of Grok Build is not there any more.');
    if (!isFolder(dir)) return no('The folder that session works in is not there any more.');
    // Grok takes it all the same, and then the window and the session tell two stories: what is said here never shows there.
    let open: boolean;
    try { open = grokWindows().some((w) => w.id === id); } catch { return no('Grok Build does not tell which sessions are open right now. Try again in a moment.'); }
    if (open) return no('That session is open in a terminal. Say it there.');
    if (atWork(id, folder, session.status === 'running')) return no('It is still working. Wait until it is done.');
    return begin(id, dir, [`--resume=${id}`], text, off);
  },

  async start(dir: string, text: string, once?: string, off = goesOn) {
    if (!text.trim()) return no('There is nothing to do.');
    if (!isFolder(dir)) return no('That folder is not there.');
    const id = idFor(once);
    let there: string | null = null;
    if (once) {
      try { there = folderOf(id); } catch { return no('Grok Build\'s sessions cannot be read right now, so nothing was begun.'); }
      const events = there && join(there, 'events.jsonl'), turn = events && lastTurn(events), quiet = turn === 'began' && !answers(events!, 0);
      if (turn && !quiet) return { ...(turn === 'failed' ? no('Grok Build has that already, and hit a problem with it. Look at the session.') : { ok: true, say: 'Grok Build began with that already.' }), id };
      if (quiet || runs.has(id)) return { ...unsure('Grok Build was started with that and has not said that it began. Wait a moment, then look at the session.'), id };
    }
    // (It makes a session only once. One that is there and never had a turn is gone on with.)
    const done = await begin(id, dir, [`--${there ? 'resume' : 'session-id'}=${id}`], text, off);
    return done.ok || done.unsure ? { ...done, id } : done;
  },

  /** Only a run that was begun here: Grok has no command that stops a turn in one of its windows. */
  async stop(session: SeenSession, off = goesOn) {
    const child = runs.get(session.id);
    if (!child) return no('OpenWorld can only stop what it began in Grok Build itself. Press Ctrl+C in the window of that session.');
    const called = off();
    if (called) return no(called);
    const over = new Promise<boolean>((done) => { child.once('exit', () => done(true)); });
    // As Ctrl+C does. What was done up to its last step stays, and so does the session.
    if (child.exitCode === null && child.signalCode === null && !child.kill('SIGINT')) return no('It could not be stopped.');
    let timer: NodeJS.Timeout | undefined;
    const ended = child.exitCode !== null || child.signalCode !== null || await Promise.race([over, new Promise<boolean>((done) => { timer = setTimeout(() => done(false), STOPS); })]);
    clearTimeout(timer);
    return ended ? { ok: true, say: 'Stopped. The session is still there.' } : no('It was asked to stop and has not ended yet.');
  },
};
