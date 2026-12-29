// The way back to a session that has no link: the window it is open in comes to the front. In a terminal that is its very
// tab or pane, found by the name of its terminal ("ttys003"). Nothing is started or typed for it, and nothing runs in it.
//
// On a Mac, Terminal, iTerm2 and Ghostty are asked by AppleScript, and the first time macOS asks you whether it may.
// tmux, WezTerm and kitty have commands of their own for this, on every system. What cannot be found that exactly is
// brought to the front as an app. The words that go into a script are given to it as arguments and are never part of it.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { oneLine } from '../shared/bot.ts';
import type { Host } from './agent-processes.ts';

export interface Seat { pid: number; tty: string | null; host: Host | null; dir: string; /** Which agent sits there (its name in session-apps.ts), where something is typed: each has a hint of its own in an empty box. */ app?: string }
/**
 * shown: that window is in front. app: its app is, the window is for you to find. denied: macOS does not let OpenWorld ask
 * that app (its app is in front all the same). unseen: it runs in tmux, and no terminal shows that now. gone: there is no such
 * window any more. cannot: there is no way to it from here.
 */
export type Brought = 'shown' | 'app' | 'denied' | 'unseen' | 'gone' | 'cannot';

/** What a program says. It is given its input and nothing else, and a minute: macOS may be asking you for leave meanwhile. `late`: it was ended after that, and may have done what it was asked. */
export type Say = (bin: string, args: string[], input?: string) => Promise<{ ok: boolean; out: string; late?: true }>;
export const say: Say = (bin, args, input) => new Promise((done) => {
  let out = '', ended = false;
  const end = (ok: boolean, late?: true) => { if (!ended) { ended = true; clearTimeout(timer); done({ ok, out: out.trim(), ...(late ? { late } : {}) }); } };
  const child = spawn(bin, args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  const timer = setTimeout(() => { child.kill('SIGKILL'); end(false, true); }, 60_000);
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  child.on('error', () => end(false));
  child.on('close', (code) => end(code === 0));
  child.stdin.on('error', () => {});
  child.stdin.end(input ?? '');
});

/**
 * Goes through the tabs of an app until one is on this terminal, and then does `then` with it. `then` has w, t and s: the window,
 * the tab, the session in it. (It is done after the search and not in the middle of it: what fails there is told, and nothing else
 * is tried.) `guess`: a window that is only found by its folder will do.
 */
const FIND = {
  Terminal: (then: string) => `on run argv
  set want to item 1 of argv
  if application id "com.apple.Terminal" is not running then return "gone"
  tell application id "com.apple.Terminal"
    set hit to missing value
    repeat with w in windows
      try
        repeat with t in tabs of w
          if tty of t is want then
            set hit to {contents of w, contents of t}
            exit repeat
          end if
        end repeat
      end try
      if hit is not missing value then exit repeat
    end repeat
    if hit is missing value then return "gone"
    set {w, t} to hit
    ${then}
    return "ok"
  end tell
end run`,
  iTerm2: (then: string) => `on run argv
  set want to item 1 of argv
  if application id "com.googlecode.iterm2" is not running then return "gone"
  tell application id "com.googlecode.iterm2"
    repeat with w in windows
      repeat with t in tabs of w
        repeat with s in sessions of t
          if tty of s is want then
            ${then}
            return "ok"
          end if
        end repeat
      end repeat
    end repeat
  end tell
  return "gone"
end run`,
  // (Ghostty says which terminal it is since 1.4. Before that only a folder that one terminal alone is in tells it.)
  Ghostty: (then: string, guess: boolean) => `on run argv
  set want to item 1 of argv
  set place to item 2 of argv
  if application id "com.mitchellh.ghostty" is not running then return "gone"
  tell application id "com.mitchellh.ghostty"
    set hit to missing value
    set told to true
    try
      repeat with one in terminals
        if tty of one is want then
          set hit to contents of one
          exit repeat
        end if
      end repeat
    on error number n
      if n is -1743 then error number n
      set told to false
    end try
    if hit is missing value then
      if told then return "gone"
      ${guess ? `set there to (every terminal whose working directory is place)
      if (count of there) is not 1 then return "app"
      set hit to item 1 of there` : 'return "app"'}
    end if
    set s to hit
    ${then}
    return "ok"
  end tell
end run`,
};
const SHOW = {
  Terminal: 'set miniaturized of w to false\n    set selected of t to true\n    set index of w to 1\n    activate',
  iTerm2: 'select w\n            select t\n            select s\n            activate',
  Ghostty: 'focus s\n    activate',
};
/** The words, then Enter. (Terminal has no way to type without an Enter at the end. The second one, alone, sends what an agent took for something pasted.) */
const TYPE = {
  Terminal: ['do script (item 3 of argv) in t', 'do script "" in t'],
  iTerm2: ['tell s to write text (item 3 of argv) newline NO', 'tell s to write text ""'],
  // (No Enter: it does not tell what else is written there.)
  Ghostty: ['input text (item 3 of argv) to s'],
};
/** What the window shows, with a "=" in front. (In Terminal "contents" is also a word of the script itself. Its history ends with what is shown.) */
const SEE: Partial<Record<keyof typeof FIND, string>> = {
  Terminal: 'set seen to history of t\n    if (count of seen) > 8000 then set seen to text -8000 thru -1 of seen\n    return "=" & seen',
  iTerm2: 'set one to contents of s\n            return "=" & (contents of one)',
};
type Scripted = keyof typeof FIND;
const scripted = (name: string): name is Scripted => name in FIND;

/** Runs a script with these arguments. macOS says -1743 when you did not allow it, or have not answered yet. */
async function script(ask: Say, text: string, ...args: string[]): Promise<'ok' | 'gone' | 'app' | 'denied' | 'failed'> {
  const { ok, out } = await ask('/usr/bin/osascript', ['-', ...args], text);
  if (ok && /^(ok|gone|app)$/.test(out)) return out as 'ok' | 'gone' | 'app';
  return /-1743|not allowed|not authori[sz]ed/i.test(out) ? 'denied' : 'failed';
}

/** The commands that come with these terminals. In a Mac app they are inside it, where no PATH leads. */
const inApp = (host: Host, ...names: string[]) => names.map((name) => host.app && join(host.app, 'Contents', 'MacOS', name)).find((file) => file && existsSync(file)) || names.at(-1)!;
const rows = (text: string): unknown[] => { try { const all: unknown = JSON.parse(text); return Array.isArray(all) ? all : []; } catch { return []; } };
export async function weztermPane(host: Host, tty: string, ask: Say = say): Promise<{ bin: string; pane: string } | null> {
  const bin = inApp(host, 'wezterm'), { ok, out } = await ask(bin, ['cli', 'list', '--format', 'json']);
  const mine = ok ? rows(out).find((x) => (x as { tty_name?: string }).tty_name === `/dev/${tty}`) as { pane_id?: number } | undefined : undefined;
  return Number.isInteger(mine?.pane_id) ? { bin, pane: String(mine!.pane_id) } : null;
}
export const kitten = (host: Host) => inApp(host, 'kitten');

export interface TmuxPane { socket: string[]; id: string; window: string; session: string }
/** The pane of tmux that has this terminal, on any of its servers that can be found. */
export async function tmuxPane(tty: string, ask: Say = say): Promise<TmuxPane | null> {
  for (const socket of tmuxSockets()) {
    const { ok, out } = await ask('tmux', [...socket, 'list-panes', '-a', '-F', '#{pane_tty} #{pane_id} #{window_id} #{session_id}']);
    const [, id, window, session] = ok ? out.split('\n').map((line) => line.split(' ')).find(([at]) => at === `/dev/${tty}`) ?? [] : [];
    if (/^%\d+$/.test(id ?? '') && /^@\d+$/.test(window ?? '') && /^\$\d+$/.test(session ?? '')) return { socket, id, window, session };
  }
  return null;
}
/** The servers of tmux that you run: each has a socket in this folder. OpenWorld may itself have been started in one that is elsewhere. */
function tmuxSockets(): string[][] {
  const own = process.env.TMUX?.split(',')[0], folder = join(process.env.TMUX_TMPDIR || '/tmp', `tmux-${process.getuid?.() ?? 0}`);
  let there: string[] = [];
  try { there = readdirSync(folder).map((name) => join(folder, name)); } catch { /* None has run since the computer was started. */ }
  return [...new Set([...own ? [own] : [], ...there])].slice(0, 12).map((socket) => ['-S', socket]);
}

/** The folder of an editor's window that this one is in, if it has such a window open. Given to `open -a`, that window comes to the front and no new one is made. */
export function editorFolder(app: string, dir: string, home = homedir()): string | null {
  const data = { 'VS Code': 'Code', 'VS Code Insiders': 'Code - Insiders', VSCodium: 'VSCodium' }[app] ?? app;
  const user = process.platform === 'darwin' ? join(home, 'Library', 'Application Support', data) : join(process.env.XDG_CONFIG_HOME || join(home, '.config'), data);
  try {
    const { windowsState } = JSON.parse(readFileSync(join(user, 'User', 'globalStorage', 'storage.json'), 'utf8')) as { windowsState?: { lastActiveWindow?: { folder?: string }; openedWindows?: { folder?: string }[] } };
    const open = [windowsState?.lastActiveWindow, ...windowsState?.openedWindows ?? []].flatMap((w) => (w?.folder?.startsWith('file:') ? [fileURLToPath(w.folder)] : []));
    return open.filter((folder) => `${resolve(dir)}${sep}`.startsWith(`${resolve(folder)}${sep}`)).sort((a, b) => b.length - a.length)[0] ?? null;
  } catch { return null; }
}

/** The app itself, to the front. It needs no leave for that. */
async function app(host: Host, ask: Say, dir?: string | null): Promise<Brought> {
  if (process.platform !== 'darwin') return 'cannot';
  const which = host.app ? ['-a', host.app] : host.name === 'iTerm2' ? ['-b', 'com.googlecode.iterm2'] : null;
  return which && (await ask('/usr/bin/open', [...which, ...(dir ? [dir] : [])])).ok ? (dir ? 'shown' : 'app') : 'cannot';
}

/** Brings the window that a session is open in to the front. `hostOf`: the app that another terminal is in (tmux shows its panes in one). */
export async function bringForward(seat: Seat, hostOf: (tty: string) => Host | null = () => null, ask: Say = say): Promise<Brought> {
  const { host, tty } = seat;
  if (!host) return 'cannot';
  if (host.kind === 'tmux') {
    const pane = tty ? await tmuxPane(tty, ask) : null;
    if (!pane) return 'gone';
    const tmux = (...words: string[]) => ask('tmux', [...pane.socket, ...words]);
    // (Closed since it was found, for one. Without it the terminal would come to the front with something else in it.)
    if (!(await tmux('select-window', '-t', pane.window)).ok || !(await tmux('select-pane', '-t', pane.id)).ok) return 'cannot';
    // It is seen in the terminal that has its session open.
    const { ok, out } = await tmux('list-clients', '-F', '#{client_activity} #{client_tty} #{session_id}');
    if (!ok) return 'cannot';
    const seen = out.split('\n').map((line) => line.split(' ')).filter(([, at]) => /^\/dev\/[\w/]+$/.test(at ?? '')).sort((a, b) => Number(b[2] === pane.session) - Number(a[2] === pane.session) || Number(b[0]) - Number(a[0]))[0];
    if (!seen) return 'unseen';
    const outer = seen[1].slice('/dev/'.length);
    if (seen[2] !== pane.session && !(await tmux('switch-client', '-c', seen[1], '-t', pane.session)).ok) return 'cannot';
    const around = hostOf(outer);
    return around && around.kind !== 'tmux' ? bringForward({ pid: 0, tty: outer, host: around, dir: seat.dir }, hostOf, ask) : 'cannot';
  }
  if (host.kind === 'editor') return app(host, ask, editorFolder(host.name, seat.dir));
  if (tty && process.platform === 'darwin' && scripted(host.name)) {
    const how = await script(ask, FIND[host.name](SHOW[host.name], true), `/dev/${tty}`, seat.dir);
    if (how === 'ok') return 'shown';
    if (how === 'gone') return 'gone';
    const front = await app(host, ask);
    return how === 'denied' && front === 'app' ? 'denied' : front;
  }
  /** Its pane is chosen. On a Mac the app has to come to the front as well. */
  const inFront = async (): Promise<Brought> => { const front = await app(host, ask); return front === 'app' || process.platform !== 'darwin' ? 'shown' : front; };
  if (tty && host.name === 'WezTerm') {
    const at = await weztermPane(host, tty, ask);
    if (at && (await ask(at.bin, ['cli', 'activate-pane', '--pane-id', at.pane])).ok) return inFront();
  }
  // (Only for those who turned its remote control on.)
  if (host.name === 'kitty' && (await ask(kitten(host), ['@', 'focus-window', '--match', `pid:${seat.pid}`])).ok) return inFront();
  return app(host, ask);
}

/** Whether there is a way to this window at all. */
export const canShow = ({ host, tty }: Seat) => !!host && (host.kind === 'tmux' || (process.platform === 'darwin' ? !!host.app || host.name === 'iTerm2' : !!tty && /^(?:WezTerm|kitty)$/.test(host.name)));

/** A new window of a terminal with this command in it. The command is ours (session-ways.ts) and is given to the script as an argument. */
const OPEN = {
  Terminal: `on run argv
  tell application id "com.apple.Terminal"
    do script (item 1 of argv)
    activate
  end tell
  return "ok"
end run`,
  iTerm2: `on run argv
  tell application id "com.googlecode.iterm2"
    set w to (create window with default profile)
    tell current session of w to write text (item 1 of argv)
    activate
  end tell
  return "ok"
end run`,
};
export type Opens = keyof typeof OPEN;
export async function openWith(app: Opens, command: string, ask: Say = say): Promise<'shown' | 'denied' | 'cannot'> {
  if (process.platform !== 'darwin') return 'cannot';
  const how = await script(ask, OPEN[app], command);
  return how === 'ok' ? 'shown' : how === 'denied' ? 'denied' : 'cannot';
}

// ---------- typing ----------

/** The pause before Enter. An agent takes letters and an Enter that come together for something pasted, and does not send it. */
const BEFORE_ENTER = 400;
/** So long an agent has to show that it took them. (In Terminal, where the words come with an Enter of their own, that is pressed once more then.) */
const TAKES = 3000;
/** The pause before the window is looked at between two pieces, how long it has to show something new, and how long all of a piece. (A busy computer draws it later, and Gemini CLI needs seconds for the letters behind the first thousand.) */
const DRAWS = 100, SHOWS = 4000, AT_MOST = 20_000;
/** The same for each letter that stands there already: with 1,600 of them Gemini CLI drew nothing for nine seconds, on a busy computer. */
const EACH = 8;
/** In a window with fewer lines than this a box can have room for one only. A draft of yours is out of sight there as soon as something stands in the line below it. (So it is in a very narrow one, where the first letters take two.) */
const LOW = 12;
/** What was seen longer ago than this is looked at again before a key is pressed. */
const FRESH = 250;
/**
 * So many letters are typed first, to see where they land, and then at a time. Each piece is seen before the next one goes in. (And of more than a thousand that come at once a terminal drops the rest: Gemini CLI got 1022 of 3050.)
 */
const FIRST = 24, PIECE = 200;
/** So many bytes at the most come at once into Terminal, where the Enter is behind them: of more the rest could be lost, and what is left would be sent. */
const AT_ONCE = 1000;
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** The sign that an agent has in front of what you write, behind spaces and the edge of a box: "❯ ", "│ > ", "  → ". (" * " is Gemini CLI when it approves everything itself.) */
const SIGN = /^[\s│┃║|]*[❯›>»→➜*](?=\s|$)/;
/** The same sign marks the choice in a question ("❯ 1. Yes"). And Gemini CLI with the keys of vim says where letters are commands. Neither is a line to write on. */
const OTHER = /^\s*(?:\d+[.)]\s|Press 'i' for INSERT)/;
/** The line that a box begins or ends with, and one that can only be its end. */
const RULE = /^\s*[─━═╌┄╭╰╮╯┌└┐┘├┤╔╚▀▄▁▔]{2}/, FOOT = /^\s*[╰└╚]/;
/** Below the box the agents have a line or two of their own, and a list of commands or files for a "/" or "@" (Gemini CLI, Kimi Code). With more than this it is an old box, and something newer stands there. */
const BELOW = 4;
/** What asks: "Go on?", "[y/N]", "(yes/no)", a choice like "1. Yes", or keys like "a allow · d deny" and "enter to confirm". ("Allow All" is how Copilot CLI is set, below its box.) */
const ASKS = /\?[\s│┃║|▌▐█❯›>_]*$|[[(]\s*y(?:es)?\s*\/\s*no?\s*[\])]|^[\s│┃║|❯›>»→➜●○*]*\d+[.)]\s|\b(?:allow(?! all\b)|deny|reject)\b|\bto (?:approve|confirm)\b/i;
/** Without spaces, edges and scroll bars: long words are broken into lines wherever the box ends. */
const bare = (text: string) => text.replace(/[\s│┃║|▌▐█░▒▓]+/g, '');
/**
 * Whether these lines are all of the words, letter for letter, and nothing else. (Where a line ends, the spaces, the edge and the scroll bar were taken off, and with
 * them maybe a "|" of yours. Within a line everything counts, also a space: "logs/old" is not "logs/ old".)
 */
function isAll(lines: string[], words: string): boolean {
  let rest = words.trim();
  for (const line of lines) {
    if (!rest.startsWith(line)) rest = rest.replace(/^[\s│┃║|▌▐█░▒▓]+/, '');
    if (!rest.startsWith(line)) return false;
    rest = rest.slice(line.length);
  }
  return !bare(rest);
}
/**
 * The lines in the box where you write to an agent, as its window shows it: the last line that has its sign, right below the edge
 * of a box, and the lines below that until the box ends (what is wrapped has no sign). null: there is no such line, or a question has
 * taken its place or stands below it. (The sign alone is not enough: what you said before has it too, and stays in sight above a question.
 * So can the box itself.) Of what is longer than the box it shows the end, and has its sign in front of that.
 */
function boxOf(screen: string): string[] | null {
  const lines = screen.split(/\r?\n/), at = lines.reduce((last, line, i) => (SIGN.test(line) && RULE.test(lines[i - 1] ?? '') && !FOOT.test(lines[i - 1]) ? i : last), -1), first = lines[at]?.replace(SIGN, ''), below = lines.slice(at + 1);
  const end = below.findIndex((line) => RULE.test(line)), under = below.slice(end + 1).filter((line) => line.trim());
  if (first === undefined || end < 0 || OTHER.test(first) || under.length > BELOW || under.some((line) => RULE.test(line) || ASKS.test(line))) return null;
  return [first, ...below.slice(0, end)].map((line) => line.replace(/^[\s│┃║|▌▐█░▒▓]+|[\s│┃║|▌▐█░▒▓]+$/g, '')).filter(Boolean);
}
/** What stands in it, all together. */
export const written = (screen: string | null) => boxOf(screen ?? '')?.map(bare).join('') ?? null;
/**
 * What an agent draws into its empty box. Seen in Gemini CLI 0.74.1 and Antigravity CLI 1.6.4 (three of its four are read in its program), read in the
 * program of Grok Build 1.0.116, and known of Cursor CLI, which was not here to look at. Copilot CLI 1.0.129 and Kimi Code 2.11.0 draw nothing.
 */
const HINTS: Record<string, string[]> = {
  gemini: ['Type your message or @path/to/file', "Press 'Esc' for NORMAL mode."],
  antigravity: ['Auto mode: edits & safe commands auto-approved', 'Accept-edits mode: file edits auto-approved', 'Plan mode: research & plan only', 'Best-of-N mode: parallel arms, /model to pick models'].map((mode) => `${mode} (shift+tab to cycle)`),
  grok: ['Build anything'], cursor: ['Plan, search, build anything', 'Add a follow-up'],
};
/** Whether nothing is written there: nothing at all, or a whole hint of that agent. One that a narrow window cut off has to show that ("…"). How a hint begins can be a draft of yours as well. */
const isEmpty = (box: string, app = '') => !box || (HINTS[app] ?? []).map(bare).some((hint) => hint === box || (box.length > 12 && box.endsWith('…') && hint.startsWith(box.slice(0, -1))));
/**
 * How words stand in that box: alone and all of them, only the end of them (it has no room for more), beside something else, or not at all.
 * `last`: the piece of them that was typed since the box was seen the last time. Their end has to have all of that and something of what was there before.
 * (Words that repeat themselves can look like that while half of them is not drawn yet. Then it shows how they begin.)
 */
export function standing(screen: string | null, words: string, last = words): 'alone' | 'end' | 'beside' | null {
  const lines = boxOf(screen ?? ''), box = lines?.map(bare).join('') ?? null, mine = bare(words), piece = bare(last);
  if (!lines || box === null || !mine) return null;
  if (isAll(lines, words)) return 'alone';
  if (box.length > piece.length && mine.endsWith(box) && !mine.startsWith(box)) return 'end';
  return box.includes(piece) && !mine.includes(box) ? 'beside' : null;
}
/** Whether there is something in the box that is not of these words. */
const isMixed = (screen: string | null, words: string, app?: string) => { const box = written(screen); return !!box && !isEmpty(box, app) && !bare(words).includes(box); };
/** Whether the box can be seen and has nothing of these words any more, neither how they begin nor how they end. */
const isRid = (screen: string | null, words: string, app?: string) => { const box = written(screen), mine = bare(words); return box !== null && box !== mine && (isEmpty(box, app) || !(mine.includes(box) || box.includes(mine.slice(0, FIRST)) || box.includes(mine.slice(-FIRST)))); };
/** The next piece of words, up to behind a space where there is one. (There the list of files that an "@" opens is closed again.) */
function pieceOf(words: string, most: number): string {
  const all = [...words], start = all.slice(0, most).join(''), cut = start.lastIndexOf(' ');
  return all.length <= most ? words : cut > 0 ? start.slice(0, cut + 1) : start;
}
/** How a session stands at this moment. idle: its last turn is over, and it is open in that window. running: it is at work there. asks: it waits for you. other: anything else, and also when nobody wants this any more. */
export type Stands = 'idle' | 'running' | 'asks' | 'other';
export type Look = () => Promise<Stands> | Stands;
/**
 * Types into the terminal of a session and presses Enter, as you would. Its app is asked right before each of the two, and the window is
 * looked at as well: a letter or an Enter can be the answer to a question, and Enter would send what you had begun to write there. `off`: whether
 * nobody wants this any more, asked in the very moment before each of them.
 *   sent      The words are there, and Enter was pressed.
 *   not       It is not idle any more, or nobody wants this any more. Nothing was typed.
 *   nowhere   The window shows no line to write on, or cannot be read. Nothing was typed.
 *   taken     Something is written there already, in Terminal, where the words cannot come without an Enter. Nothing was typed.
 *   long      They are too long for Terminal, which can only be given all of them at once. Nothing was typed.
 *   held      The words are there, and it is not idle any more. Enter was not pressed. (Only in Terminal the words had one of their own.)
 *   begun     How they begin is there. Then it was not idle any more, nobody wanted this any more, or something else was written there. Enter was not pressed.
 *   beside    The words are there, beside something else that is written there. Enter was not pressed.
 *   left      The words are there, in Ghostty, which does not tell what else is. Enter was not pressed.
 *   partly    The words are there, and the box has only room for their end. Nobody can say what stands above that, so Enter was not pressed.
 *   unseen    The window does not show the words on the line to write on. They, or how they begin, were typed. Enter was not pressed.
 *   typed     The words are there, and Enter did not get through, or did not send them. A second try would write them twice.
 *   unknown   Nobody can say whether the words are there, or what came of Enter.
 *   denied, gone, cannot   macOS does not allow it, that window is closed, or there is no way to type into it. Nothing was typed.
 */
export async function typeInto(seat: Seat, text: string, look: Look, off: () => unknown = () => false, ask: Say = say, wait = pause): Promise<'sent' | 'not' | 'nowhere' | 'taken' | 'long' | 'held' | 'begun' | 'beside' | 'left' | 'partly' | 'unseen' | 'typed' | 'unknown' | 'denied' | 'gone' | 'cannot'> {
  // (Behind an "@name" these agents have a list of files open, and there Enter takes one of them. A space closes it.)
  const { host, tty } = seat, words = oneLine(text).replace(/(?<=^|\s)@\S*$/, '$& ');
  if (!host || !tty || !words) return 'cannot';
  if (host.name === 'Terminal' && Buffer.byteLength(words) > AT_ONCE) return 'long';
  type Got = 'yes' | 'unknown' | 'denied' | 'gone' | 'cannot';
  type See = () => Promise<string | null>;
  /** Waits until the window shows what it is to show, and looks at it every so many milliseconds. `there`: how many letters stand in it. null: it never did, or nobody wants this any more. */
  const until = async <T>(see: See, every: number, there: number, shows: (screen: string | null) => T | null): Promise<T | null> => {
    const most = SHOWS + there * EACH, whole = AT_MOST + there * EACH, end = Date.now() + whole;
    let old: string | null = null;
    // (To look can take longer than to wait.)
    for (let left = most, all = whole; left > 0 && all > 0 && Date.now() < end && !off(); left -= every, all -= every) {
      await wait(every);
      const screen = await see(), found = shows(screen), box = written(screen);
      if (found !== null) return found;
      if (box !== old) { old = box; left = most; }
    }
    return null;
  };
  /** How it stands and what its window shows, asked together. The window comes last: a draft or a question that came meanwhile stands there. */
  const atOnce = async (see: See) => {
    const [stands, seen] = await Promise.all([look(), see().then((screen) => ({ screen, at: Date.now() }))]);
    return { stands, screen: Date.now() - seen.at > FRESH ? await see() : seen.screen };
  };
  /** What came of Enter. It took the words when it is at work, or when its box can be seen without them. When it asks something by now, that is a turn of its own, unless they still stand there. (A list that is open there can take an Enter for itself, and behind a question that its app says nothing of nobody knows.) */
  const cameOf = async (see: See) => {
    let screen: string | null = null;
    for (let left = TAKES; left > 0; left -= BEFORE_ENTER) {
      await wait(BEFORE_ENTER);
      screen = await see();
      const now = isRid(screen, words, seat.app) ? 'running' : await look();
      if (now === 'running' || now === 'asks' && !standing(screen, words)) return 'sent';
    }
    return standing(screen, words) ? 'typed' : 'unknown';
  };
  /** Terminal: the words have an Enter behind them, so all is looked at before. */
  const withEnter = async (letters: (what: string) => Promise<Got>, enter: () => Promise<Got>, see: See) => {
    const { stands, screen } = await atOnce(see), box = written(screen);
    if (box === null) return 'nowhere';
    if (!isEmpty(box, seat.app)) return 'taken';
    if (stands !== 'idle' || off()) return 'not';
    const got = await letters(words);
    if (got !== 'yes') return got;
    let now: Awaited<ReturnType<Look>> = 'idle';
    for (let left = TAKES; left > 0 && now === 'idle'; left -= BEFORE_ENTER) { await wait(BEFORE_ENTER); now = await look(); }
    if (now !== 'idle') return now === 'running' ? 'sent' : 'held';
    // It took them for something pasted, when they still stand there. When they do not, it may have sent them and be through already.
    const then = await atOnce(see);
    if (then.stands !== 'idle' || off()) return then.stands === 'running' ? 'sent' : 'held';
    if (standing(then.screen, words) !== 'alone') return 'unknown';
    return await enter() === 'yes' ? cameOf(see) : 'typed';
  };
  /** Its place is known by now. `see`: what the window shows. null: that one never tells (Ghostty). */
  const both = async (letters: (what: string) => Promise<Got>, enter: () => Promise<Got>, see: See | null): ReturnType<typeof typeInto> => {
    if (see && host.name === 'Terminal') return withEnter(letters, enter, see);
    // (Before the first letter: in a question that waits for one key, that would be the answer.)
    const first = see && await see(), had = written(first);
    if (see && had === null) return 'nowhere';
    if (await look() !== 'idle' || off()) return 'not';
    // (`lines`: so many the first letters took.)
    let piece = pieceOf(words, FIRST), typed = piece, lines = 0;
    const got = await letters(piece);
    if (got !== 'yes') return got;
    const every = () => (typed === words ? BEFORE_ENTER : DRAWS), stopped = () => (typed === words ? 'held' : 'begun'), stands = see && await until(see, every(), 0, (screen) => { lines = boxOf(screen ?? '')?.length ?? 0; return standing(screen, typed); });
    // (Nothing more is typed into what is not known.)
    if (see && !stands) return off() ? stopped() : 'unseen';
    while (typed !== words) {
      if (!see) await wait(DRAWS);
      if (await look() !== 'idle' || off()) return 'begun';
      piece = pieceOf(words.slice(typed.length), PIECE);
      if (await letters(piece) !== 'yes') return 'unknown';
      typed += piece;
      // Beside a draft of yours all of it is typed, as long as there is a box to write in.
      const now = !see ? 'alone' : await until(see, every(), typed.length, (screen) => (stands === 'alone' ? standing(screen, typed, piece) : written(screen) === null ? null : 'alone'));
      if (!now && off()) return stopped();
      if (now !== 'alone' && now !== 'end') return !now && !isMixed(await see!(), typed, seat.app) ? 'unseen' : typed === words ? 'beside' : 'begun';
    }
    if (!see) return 'left';
    if (stands === 'beside') return 'beside';
    // Once more: all of the words have to be in sight, and nothing else. Of a part that is not, nobody can say that nothing was written or taken away there.
    const now = await atOnce(see), how = standing(now.screen, words, piece);
    if (now.stands !== 'idle') return 'held';
    if (how === 'end') return 'partly';
    if (how !== 'alone') return isMixed(now.screen, words, seat.app) ? 'beside' : 'unseen';
    if (!isEmpty(had!, seat.app) && (lines > 1 || first!.split('\n').length < LOW)) return 'beside';
    if (off()) return 'held';
    return await enter() === 'yes' ? cameOf(see) : 'typed';
  };
  const shown = async (bin: string, args: string[]) => { const { ok, out } = await ask(bin, args); return ok ? out : null; };
  /** Of a command: it did it, it refused, or it was still at it when it was ended. */
  const did = ({ ok, late }: { ok: boolean; late?: true }): Got => (ok ? 'yes' : late ? 'unknown' : 'cannot');
  if (host.kind === 'tmux') {
    const pane = await tmuxPane(tty, ask);
    if (!pane) return 'gone';
    const keys = async (...what: string[]) => did(await ask('tmux', [...pane.socket, 'send-keys', '-t', pane.id, ...what]));
    return both((what) => keys('-l', '--', what), () => keys('Enter'), () => shown('tmux', [...pane.socket, 'capture-pane', '-p', '-t', pane.id]));
  }
  if (process.platform === 'darwin' && scripted(host.name)) {
    const [letters, enter = ''] = TYPE[host.name], show = SEE[host.name], run = async (then: string, ...more: string[]): Promise<Got> => {
      const how = await script(ask, FIND[host.name as Scripted](then, false), `/dev/${tty}`, seat.dir, ...more);
      return how === 'ok' ? 'yes' : how === 'app' ? 'cannot' : how === 'failed' ? 'unknown' : how;
    };
    // (Only found, the first time. macOS may ask you then whether OpenWorld may do this, and a lot can happen until you answer.)
    const there = await run('');
    const see = async () => { const { ok, out } = await ask('/usr/bin/osascript', ['-', `/dev/${tty}`, seat.dir], FIND[host.name as Scripted](show!, false)); return ok && out.startsWith('=') ? out.slice(1) : null; };
    return there === 'yes' ? both((what) => run(letters, what), () => run(enter), show ? see : null) : there === 'unknown' ? 'cannot' : there;
  }
  if (host.name === 'WezTerm') {
    const at = await weztermPane(host, tty, ask);
    if (!at) return 'gone';
    const put = async (what: string) => did(await ask(at.bin, ['cli', 'send-text', '--pane-id', at.pane, '--no-paste'], what));
    return both(put, () => put('\r'), () => shown(at.bin, ['cli', 'get-text', '--pane-id', at.pane]));
  }
  if (host.name === 'kitty') {
    const put = async (what: string) => did(await ask(kitten(host), ['@', 'send-text', '--match', `pid:${seat.pid}`, '--stdin'], what));
    return both(put, () => put('\r'), () => shown(kitten(host), ['@', 'get-text', '--match', `pid:${seat.pid}`]));
  }
  return 'cannot';
}
/** Whether that can be done at all in this window. */
export const canType = (host: Host | null) => !!host && (host.kind === 'tmux' || ['WezTerm', 'kitty'].includes(host.name) || (process.platform === 'darwin' && scripted(host.name)));
/** Every script there is, for the test that has macOS read them. */
export const SCRIPTS = [...(Object.keys(FIND) as Scripted[]).flatMap((name) => [[SHOW[name], true] as const, ...['', ...TYPE[name], ...SEE[name] ? [SEE[name]] : []].map((then) => [then, false] as const)].map(([then, guess]) => ({ name: name as string, text: FIND[name](then, guess) }))), ...(Object.keys(OPEN) as Opens[]).map((name) => ({ name: name as string, text: OPEN[name] }))];
