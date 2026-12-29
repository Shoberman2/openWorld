// The AI agents that run in a terminal on this computer, found in the list of programs that every computer keeps. It finds
// an agent that OpenWorld has no reader for, and says of any other one where its window is: its folder, its terminal and
// the app around it. A command line is looked at to tell which agent it is and which session it was told to take up again.
// Nothing of it is written down or shown. OPENWORLD_TERMINALS=0 leaves all of this out.
import { execFile } from 'node:child_process';
import { readdirSync, readFileSync, readlinkSync, statSync } from 'node:fs';
import { basename } from 'node:path';
import { agentOf, isAgent, needsPath, type AgentCli } from './agent-clis.ts';
import { lookAt, remembered } from './last-lines.ts';
import { SILENT } from './session-types.ts';

/** The app that a program runs in. */
export interface Host {
  /** As its owner calls it: "Terminal", "iTerm2", "VS Code". */
  name: string;
  kind: 'terminal' | 'editor' | 'app' | 'tmux';
  /** Where the app is, on a Mac: what `open -a` takes. */
  app?: string;
}
export interface AgentProcess {
  pid: number;
  /** Its number, and that of the small program that started it: an agent from npm is often two. */
  pids: number[];
  /** When it was started. With its number that tells it from another one that gets the same number later. */
  began: number;
  cli: AgentCli;
  dir: string;
  /** "ttys003", "pts/3". Null for one that runs in no terminal. */
  tty: string | null;
  host: Host | null;
  /** When its terminal was last written to. 0 without one. */
  wroteAt: number;
  /** The words of its command line that can be the id of a session. */
  ids: string[];
}

/** What a command says, in plain English whatever the computer speaks. (On a busy one it takes seconds. Whoever is in a hurry does not wait for it.) */
const ask = (bin: string, args: string[], timeout = 5000) => new Promise<string>((resolve, reject) => {
  execFile(bin, args, { env: { ...process.env, LC_ALL: 'C' }, timeout, maxBuffer: 32_000_000, windowsHide: true }, (error, out) => {
    // (lsof ends with 1 when one of the programs it was asked about is gone. What it says of the others counts.)
    if (error && !out) reject(error); else resolve(String(out));
  });
});

let births = { asked: -Infinity, at: new Map<number, number>() }, asking: Promise<void> | null = null;
/**
 * When each program on this computer began: one question for all of them, whoever wants to know it, asked again every ten seconds,
 * or now (`fresh`). `pids`: the ones it is about, which are there. Empty on Windows. While `ps` does not answer it is what it said last.
 */
export async function bornAt(pids: number[], fresh = false): Promise<Map<number, number>> {
  const lacks = () => pids.some((pid) => !births.at.has(pid));
  const look = (most: number) => (asking ??= ask('ps', ['-axo', 'pid=,lstart='], most).then((out) => {
    const at = new Map(out.split('\n').flatMap((line) => { const [, pid, began] = /^\s*(\d+)\s+(.+?)\s*$/.exec(line) ?? [], when = Date.parse(began); return when ? [[Number(pid), when] as const] : []; }));
    if (at.size) births = { asked: performance.now(), at };
  }, () => {}).finally(() => { asking = null; }));
  if (process.platform !== 'win32' && pids.length && (fresh || performance.now() - births.asked > 10_000 || lacks())) {
    await look(1000);
    // Something is about to be done with what is found: then it can take longer.
    if (fresh && lacks()) await look(5000);
  }
  return births.at;
}
/** Whether a program is there. (One of somebody else's may not be asked, so it is.) */
export const runs = (pid: number) => { try { return Number.isInteger(pid) && pid > 0 && process.kill(pid, 0); } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; } };
/**
 * Whether the program that an app wrote down by its number is still that one. The number alone proves nothing: after a crash or
 * a restart of the computer another program has it, and that one began after it was written down (`wroteAt`). (One that got the
 * number within the next five seconds is taken for it: numbers are given out in turn, so that takes thousands of programs.) Where it is not
 * known when it began (`born`: what `bornAt` gave, or found out last), what was left behind is believed for half an hour after the last thing that was written (`last`).
 */
export function isStill(pid: number, wroteAt: number, born = births.at, last = wroteAt): boolean {
  if (!runs(pid)) return false;
  const began = born.get(pid);
  // (A clock and a file do not tell the same second.)
  return began ? began < wroteAt + 5000 : Date.now() - Math.max(last, wroteAt) < SILENT;
}

/** A shell, or what keeps one: it is no app itself, and what it was told to start has a line of its own. (Agents run shells all day, with any words in them.) */
const SHELL = /^(?:\S*\/)?-?(?:(?:ba|z|fi|da|k|c|tc)?sh|tmux|screen)(?::|\s|$)/;
/** Whether a word was in the list of programs, and when that was asked. */
const mentions = remembered<{ asked: number; found: Promise<boolean | null> }>();
/**
 * Whether an app surely does not run: no program on this computer has its name (`word`) in its path or in what it was started with, by a look not older than ten seconds. Any mention
 * but a shell's is enough for a no, also a folder that is called like that: then it is only not known. false too where there is no such list. (The words are looked at and not kept.)
 */
export async function runsNowhere(word: RegExp): Promise<boolean> {
  if (process.platform === 'win32' || process.env.OPENWORLD_TERMINALS === '0') return false;
  let had = mentions.get(word.source);
  if (!had || performance.now() - had.asked > 10_000) mentions.set(word.source, had = { asked: performance.now(), found: ask('ps', ['-axww', '-o', 'command='], 1000).then((out) => (out.trim() ? out.split('\n').some((line) => word.test(line) && !SHELL.test(line.trim())) : null), () => null) });
  return await had.found === false;
}

export interface Program { pid: number; ppid: number; tty: string | null; began: number; path: string }
/** The rows of `ps -axo pid=,ppid=,tty=,lstart=,comm=`. */
export function programsIn(out: string): Map<number, Program> {
  const all = new Map<number, Program>();
  for (const line of out.split('\n')) {
    const [, pid, ppid, tty, began, path] = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(\w{3}\s+\w{3}\s+\d+\s+[\d:]{8}\s+\d{4})\s+(.+?)\s*$/.exec(line) ?? [];
    if (pid && Date.parse(began)) all.set(+pid, { pid: +pid, ppid: +ppid, tty: /^\?+$|^-$/.test(tty) ? null : tty, began: Date.parse(began), path });
  }
  return all;
}

/** Terminals and editors by the name of their app, or on Linux by that of their program. The rest are apps like any other. */
const HOSTS: [RegExp, string, Host['kind']][] = [
  [/^terminal$|^gnome-terminal/i, 'Terminal', 'terminal'], [/^iterm/i, 'iTerm2', 'terminal'], [/^ghostty$/i, 'Ghostty', 'terminal'], [/^wezterm/i, 'WezTerm', 'terminal'], [/^kitty$/i, 'kitty', 'terminal'],
  [/^alacritty$/i, 'Alacritty', 'terminal'], [/^warp(preview)?$/i, 'Warp', 'terminal'], [/^(hyper|tabby|rio|wave|kaku|cmux|konsole|foot|ptyxis|tilix|terminator|xterm|contour)$/i, '', 'terminal'],
  [/^visual studio code$|^code$/i, 'VS Code', 'editor'], [/^visual studio code - insiders$|^code-insiders$/i, 'VS Code Insiders', 'editor'], [/^(vscodium|codium)$/i, 'VSCodium', 'editor'],
  [/^(cursor|windsurf|zed|antigravity|kiro|trae|void|nova|fleet)$/i, '', 'editor'], [/^antigravity ide$/i, 'Antigravity IDE', 'editor'], [/^zed preview$/i, 'Zed Preview', 'editor'],
  [/^(intellij idea|pycharm|webstorm|phpstorm|goland|clion|rider|rubymine|rustrover|datagrip|android studio)/i, '', 'editor'], [/^xcode/i, 'Xcode', 'editor'],
];
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export function hostNamed(name: string, app?: string): Host {
  const [, called, kind] = HOSTS.find(([is]) => is.test(name)) ?? [null, '', 'app' as const];
  return { name: called || (app ? name : capital(name)), kind, ...(app ? { app } : {}) };
}
/** The app that a program was started in: the nearest one above it that has windows. Null when there is none (a server, a login over the network). */
export function hostOf(pid: number, all: Map<number, Program>): Host | null {
  let at = all.get(all.get(pid)?.ppid ?? 0);
  // (No tree is this deep. It ends when two programs say they started each other.)
  for (let n = 0; at && at.pid > 1 && n < 60; at = all.get(at.ppid), n++) {
    const name = basename(at.path), app = /^(\/.+?\.app)\/Contents\//.exec(at.path)?.[1];
    // iTerm2 keeps its shells in a helper of its own, so that they go on when it is started again.
    if (/^iTermServer/.test(name)) return { name: 'iTerm2', kind: 'terminal' };
    if (/^tmux(:|$)/.test(name)) return { name: 'tmux', kind: 'tmux' };
    // (An agent can be an app bundle itself. It is not what it runs in.)
    if (app && !agentOf([at.path])) return hostNamed(basename(app, '.app'), app);
    if (!app && process.platform === 'linux' && HOSTS.some(([is]) => is.test(name))) return hostNamed(name);
  }
  return null;
}

/**
 * The program and its first words. The path can have spaces in it, so it is taken off first. (What makes a program a server
 * and no session can stand behind a long row of settings, so these are many.)
 */
export function wordsOf(command: string, path: string): string[] {
  const rest = command.startsWith(path) ? command.slice(path.length) : command.replace(/^\S+/, '');
  return [path, ...rest.trim().split(/\s+/).filter(Boolean).slice(0, 60)];
}

const nameOf = (p: Program) => `${p.pid} ${p.began}`;
/** One fact of a program that does not change while it runs, asked once: `d` is what lsof calls it, `link` what Linux does. */
function askedOnce(d: 'cwd' | 'txt', link: 'cwd' | 'exe') {
  const known = remembered<string>();
  return async (those: Program[]) => {
    const missing = those.filter((p) => !known.get(nameOf(p)));
    if (process.platform === 'linux') {
      for (const p of missing) try { known.set(nameOf(p), readlinkSync(`/proc/${p.pid}/${link}`)); } catch { /* It is gone, or somebody else's. */ }
    } else if (missing.length) {
      const byPid = new Map(missing.map((p) => [p.pid, p]));
      let of: Program | undefined;
      for (const line of (await ask('/usr/sbin/lsof', ['-a', '-w', '-d', d, '-Fpn', '-p', missing.map((p) => p.pid).join(',')])).split('\n')) {
        if (line[0] === 'p') of = byPid.get(+line.slice(1));
        // (Of the files a program is made of, itself comes first.)
        else if (line[0] === 'n' && line[1] === '/' && of && !known.get(nameOf(of))) known.set(nameOf(of), line.slice(1));
      }
    }
    return (p: Program) => known.get(nameOf(p));
  };
}
/** The folder each of these programs works in: an agent stays where it was started. */
const foldersOf = askedOnce('cwd', 'cwd');
/** Where each of them really is, when all that is known is the word somebody typed. */
const filesOf = askedOnce('txt', 'exe');
const written = (tty: string | null) => { try { return tty ? statSync(`/dev/${tty}`).mtimeMs : 0; } catch { return 0; } };

/**
 * The files that these programs have open now, by their full path with every link followed: the system says it, not an app. null: that
 * cannot be known here (Windows), or it did not answer. What it may not say of one of them is an error too: then nothing is known.
 */
export async function filesOpenIn(pids: number[]): Promise<string[] | null> {
  if (!pids.length || process.platform === 'win32') return null;
  try {
    if (process.platform === 'linux') return pids.flatMap((pid) => readdirSync(`/proc/${pid}/fd`).flatMap((fd) => { try { return [readlinkSync(`/proc/${pid}/fd/${fd}`)]; } catch { return []; /* Closed meanwhile. */ } }));
    const said = (await ask('/usr/sbin/lsof', ['-w', '-a', '-p', pids.join(','), '-Fn'])).split('\n'), there = new Set(said.flatMap((line) => (line[0] === 'p' ? [Number(line.slice(1))] : [])));
    return pids.every((pid) => there.has(pid)) ? said.flatMap((line) => (line[0] === 'n' && line[1] === '/' ? [line.slice(1)] : [])) : null;
  } catch { return null; }
}

/** The files that are locked by some program, by their number, in what Linux says of itself (/proc/locks): "1: FLOCK  ADVISORY  WRITE 812 08:01:131090 0 EOF". One that only waits for a lock has a "->" in front. */
export const lockedIn = (locks: string) => new Set([...locks.matchAll(/^\d+: (?!->).* [0-9a-f]+:[0-9a-f]+:(\d+) /gm)].map((m) => Number(m[1])));
/** Which of these files a program has open (on a Mac) or locked (on Linux) now, by their numbers. null: that cannot be told here. */
const heldNow = (files: string[]) => new Promise<Set<number> | null>((tell) => {
  if (process.platform === 'linux') { try { tell(lockedIn(readFileSync('/proc/locks', 'utf8'))); } catch { tell(null); } }
  // (It ends with 1 when nobody has one of them open.)
  else if (process.platform === 'darwin') execFile('/usr/sbin/lsof', ['-w', '-Fi', '--', ...files], { timeout: 5000 }, (e, out) => tell(!e || e.code === 1 ? new Set([...out.matchAll(/^i(\d+)$/gm)].map((m) => Number(m[1]))) : null));
  else tell(null);
});
/**
 * Whether a program still has a session, by a file that an app keeps open for as long as it does (`fileOf`). An app that crashed leaves
 * that file behind, so that it is there is not enough. The system says it, whichever program that is: also one that is in no list of
 * windows, as a single answer for a script is.
 */
export function holding(fileOf: (id: string) => string) {
  const holders = remembered<{ asked: number; held: boolean | null }>();
  let asking: Promise<void> | null = null;
  return {
    /** As it was found out last. null: there is no such file, or it is not known. `quiet`: for how long nothing was written. (What was found out before that says nothing: somebody has it again.) */
    isHeld(id: string, quiet = Infinity): boolean | null { const had = lookAt(fileOf(id)) ? holders.get(id) : undefined; return had && performance.now() - had.asked <= quiet ? had.held : null; },
    /** Finds that out for these, at most every ten seconds. The list does not wait long for it: what comes later is for the next one. `fresh`: something is about to be done with it. */
    async ask(ids: string[], fresh = false): Promise<void> {
      // (What was found out before says nothing of now: until this has its answer, it is not known.)
      if (fresh) { while (asking) await asking; for (const id of ids) holders.delete(id); }
      const at = performance.now(), files = ids.filter((id) => fresh || !(at - (holders.get(id)?.asked ?? -Infinity) < 10_000)).flatMap((id) => { const ino = lookAt(fileOf(id))?.ino; return ino ? [{ id, ino }] : []; });
      if (files.length) asking ??= heldNow(files.map(({ id }) => fileOf(id))).then((held) => { for (const { id, ino } of files) holders.set(id, { asked: at, held: held && held.has(ino) }); }).finally(() => { asking = null; });
      if (asking && (fresh || ids.some((id) => !holders.get(id)))) await Promise.race([asking, new Promise<void>((enough) => { setTimeout(enough, fresh ? 5000 : 1000).unref(); })]);
    },
  };
}

export interface Running {
  agents: AgentProcess[];
  hostOf(pid: number): Host | null;
  ttyOf(pid: number): string | null;
  /** The app whose window a terminal is in. */
  hostAt(tty: string): Host | null;
}
/** The words that each of these programs was started with. */
async function commandsOf(those: Program[]): Promise<Map<number, string[]>> {
  const words = new Map<number, string[]>(), byPid = new Map(those.map((p) => [p.pid, p]));
  if (!those.length) return words;
  for (const line of (await ask('ps', ['-ww', '-o', 'pid=,command=', '-p', those.map((p) => p.pid).join(',')])).split('\n')) {
    const [, pid, command] = /^\s*(\d+)\s+(.+)$/.exec(line) ?? [], p = byPid.get(+pid);
    if (p) words.set(p.pid, wordsOf(command, p.path));
  }
  return words;
}

/**
 * Of the agents that were found, the ones that are a session of their own. What an agent started is its work. But an agent
 * from npm is a small program that starts the real one at once, in the same terminal: then the real one counts, and once.
 */
export function sessionsIn(which: Map<number, AgentCli | null>, all: Map<number, Program>): { of: Program; cli: AgentCli; pids: number[] }[] {
  const found = new Map<number, { of: Program; cli: AgentCli; pids: number[] }>();
  for (const [pid, cli] of [...which].sort(([a], [b]) => (all.get(a)!.began - all.get(b)!.began) || a - b)) {
    const p = all.get(pid)!;
    let up = all.get(p.ppid), n = 0;
    while (up && up.pid > 1 && !which.has(up.pid) && n++ < 60) up = all.get(up.ppid);
    if (!cli) continue;
    if (!up || up.pid <= 1 || !which.has(up.pid)) { found.set(pid, { of: p, cli, pids: [pid] }); continue; }
    const before = found.get(up.pid);
    if (before?.cli === cli && up.tty && up.tty === p.tty && p.began - up.began < 10_000) { found.delete(up.pid); found.set(pid, { of: p, cli, pids: [pid, ...before.pids] }); }
  }
  return [...found.values()];
}

async function look(): Promise<Running> {
  const all = programsIn(await ask('ps', ['-axo', 'pid=,ppid=,tty=,lstart=,comm=']));
  // Its command line is asked of what runs in a terminal, and of anything else that has the name of an agent.
  const maybe = [...all.values()].filter((p) => p.pid !== process.pid && (p.tty || agentOf([p.path]))), words = await commandsOf(maybe);
  const typed = maybe.filter((p) => needsPath(words.get(p.pid) ?? [])), fileOf = typed.length ? await filesOf(typed) : () => undefined;
  /** Every agent, and which one where it is a session. */
  const which = new Map<number, AgentCli | null>();
  for (const p of maybe) {
    const said = words.get(p.pid), file = said && fileOf(p), argv = file ? [file, ...said] : said;
    if (argv && isAgent(argv)) which.set(p.pid, agentOf(argv));
  }
  const found = sessionsIn(which, all), dirOf = await foldersOf(found.map(({ of }) => of));
  return {
    agents: found.flatMap(({ of: p, cli, pids }) => {
      const dir = dirOf(p), ids = pids.flatMap((pid) => words.get(pid)?.slice(1).flatMap((word) => word.split('=')) ?? []).filter((word) => /^\w[\w-]{7,63}$/.test(word));
      return dir ? [{ pid: p.pid, pids, began: p.began, cli, dir, tty: p.tty, host: hostOf(p.pid, all), wroteAt: written(p.tty), ids }] : [];
    }),
    hostOf: (pid) => hostOf(pid, all), ttyOf: (pid) => all.get(pid)?.tty ?? null,
    hostAt: (tty) => { for (const p of all.values()) if (p.tty === tty) return hostOf(p.pid, all); return null; },
  };
}

let latest: { at: number; running: Promise<Running>; done: boolean; now: boolean } | null = null;
/** Every agent that runs in a terminal now, or was started by an app. `now`: not what was found a moment ago. Windows keeps no such list that is quick to read: there it is empty. */
export function agentsRunning(now = false): Promise<Running> {
  if (process.platform === 'win32' || process.env.OPENWORLD_LOCAL_SESSIONS === '0' || process.env.OPENWORLD_TERMINALS === '0') return Promise.resolve({ agents: [], hostOf: () => null, ttyOf: () => null, hostAt: () => null });
  // (A look can take longer than that on a busy computer. A second one would only make it busier.)
  // Two who ask at the same moment for how it is now get one answer: it was begun for the other one just before.
  const age = latest ? performance.now() - latest.at : Infinity;
  if (latest && (now ? !latest.done && latest.now && age < 250 : !latest.done || age < 3000)) return latest.running;
  const mine: NonNullable<typeof latest> = { at: performance.now(), running: look(), done: false, now }, end = () => { mine.done = true; };
  mine.running.then(end, end);
  latest = mine;
  return mine.running;
}

/** When the terminal of an agent was last written to. A time that is more than some seconds ahead says nothing: the clock was set back since. */
export const lastWrote = (p: AgentProcess, now = Date.now()) => (p.wroteAt > now + 5000 ? 0 : p.wroteAt);
/** Whether an agent that says nothing of itself is at work. One that is writes to its terminal all the time: a clock, a spinner, its words. */
const busy = remembered<{ looks: number; at: number }>();
/** `now` is held against the clock that files go by, `at` against the last look. */
export function atWork(p: AgentProcess, now = Date.now(), at = performance.now()): boolean {
  const key = `${p.pid} ${p.began}`, before = busy.get(key);
  if (before && at - before.at < 1500) return before.looks > 1;
  // (You typing something writes to it as well. That does not last from one look to the next.)
  const looks = lastWrote(p, now) > now - 3000 ? (before && at - before.at < 20_000 ? before.looks : 0) + 1 : 0;
  busy.set(key, { looks, at });
  return looks > 1;
}
