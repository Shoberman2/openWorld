// The way back to a session that is not Local IDE's: to the window it is open in, or the command that takes it up again in a
// terminal. Both are asked for by its key, are looked up now, and happen on this computer. The page gets the name of an app
// and no more; the folder is only in the command, which it asks for when you press "Copy command".
import type { Done } from '../shared/bot.ts';
import type { LocalIdeRun } from '../shared/types.ts';
import { AGENT_CLIS } from './agent-clis.ts';
import { agentsRunning } from './agent-processes.ts';
import { bringForward, canShow, openWith, say, tmuxPane, type Opens } from './bring-back.ts';
import { SESSION_APPS } from './session-apps.ts';
import { hasWindow, type Place } from './session-seats.ts';
import type { SeenSession } from './session-types.ts';

export type Kept = SeenSession & { app: string; place?: Place };

/**
 * A word of a command line, whatever is in it. PowerShell looks for "$" and backticks in double quotes and for nothing in single ones. It
 * takes the curly ones for single quotes too, and two of them for one that is in the word.
 */
const quoted = (word: string) => (process.platform === 'win32' ? `'${word.replace(/['\u2018-\u201b]/g, '$&$&')}'` : /^[\w@%+=:,./-]+$/.test(word) ? word : `'${word.replaceAll("'", "'\\''")}'`);
/** What takes a session up again in a terminal, in its folder. Null when it is kept in an app of its own, or its command has no way to. */
export function commandFor(s: Pick<Kept, 'app' | 'id' | 'dir' | 'label'>): string | null {
  const cli = hasWindow(s.label) ? undefined : AGENT_CLIS.find((c) => c.id === SESSION_APPS[s.app]?.cli), args = cli?.resume?.(s.id);
  // (A line break in the name of a folder would send what is before it.)
  if (!cli || !args || /[\u0000-\u001f\u007f]/.test(s.dir)) return null;
  const line = [cli.bins[0], ...args].map(quoted).join(' ');
  // PowerShell 5 has no "&&", and a word in quotes is only run after a "&". What else a folder can be called ("[1]") is a pattern to a plain "cd".
  return process.platform === 'win32' ? `Set-Location -LiteralPath ${quoted(s.dir)}; if ($?) { & ${line} }` : `cd ${quoted(s.dir)} && ${line}`;
}

/** The terminal that a command opens in here: the one your agents run in. '' where none can be told to. */
let mine: Opens = 'Terminal';
export const terminal = (): string => (process.platform === 'darwin' ? mine : '');
export function noteTerminals(hosts: (string | undefined)[]) {
  const last = hosts.find((name) => name === 'Terminal' || name === 'iTerm2');
  if (last) mine = last as Opens;
}

/**
 * What the page may know of the way back: the app or terminal whose window comes to the front, a link with no folder in it, and
 * the terminal that it can go on in. One that is open in a terminal is only there: a link would open it somewhere else.
 */
export function wayOf(s: Kept): Pick<LocalIdeRun, 'href' | 'place' | 'again'> {
  const { place, href } = s, open = !!place?.seat.pid;
  return {
    ...(href && !place?.link && !(open && place!.seat.tty) ? { href } : {}),
    ...(place && canShow(place.seat) ? { place: place.seat.host!.name } : {}),
    ...(!open && s.status !== 'running' && s.status !== 'waiting' && commandFor(s) ? { again: terminal() } : {}),
  };
}

const no = (say: string): Done => ({ ok: false, say });
/** macOS asks once whether OpenWorld may ask a terminal which of its windows it is. */
const DENIED = (app: string) => `macOS does not let OpenWorld choose a window of ${app}. Allow it in System Settings, under Privacy & Security, Automation.`;
/** What runs in tmux goes on when its window is closed. It is seen again in a new one. */
async function attach(tty: string): Promise<Done> {
  const pane = await tmuxPane(tty), app = terminal() as Opens;
  if (!pane) return no('Its window in tmux is closed.');
  const command = ['tmux', ...pane.socket, 'attach', '-t', pane.session].map(quoted).join(' '), how = app ? await openWith(app, command) : 'cannot';
  return how === 'shown' ? { ok: true, say: '' } : how === 'denied' ? no(DENIED(app)) : no(`It runs in tmux, and no window shows it now. Type ${command} in a terminal to see it.`);
}
/** Brings the window of a session to the front. */
export async function show(s: Kept): Promise<Done> {
  const { place } = s;
  if (!place || !canShow(place.seat)) return no('It is not open in a window that OpenWorld can bring to the front.');
  const app = place.seat.host!.name;
  if (place.link) return (await say('/usr/bin/open', [place.link])).ok ? { ok: true, say: '' } : no(`${app} did not open it.`);
  const { hostAt } = await agentsRunning();
  switch (await bringForward(place.seat, hostAt)) {
    case 'shown': return { ok: true, say: '' };
    case 'app': return { ok: true, say: place.seat.tty ? `${app} is in front. It does not say which of its windows this is.` : `${app} is in front. Choose the session there.` };
    case 'denied': return { ok: true, say: DENIED(app) };
    case 'unseen': return attach(place.seat.tty!);
    case 'gone': return no(`Its window in ${app} is closed.`);
    default: return no(`OpenWorld cannot bring ${app} to the front here.`);
  }
}
/** Takes a session that is closed up again, in a new window of your terminal. */
export async function goOn(s: Kept): Promise<Done> {
  const command = commandFor(s), app = terminal() as Opens;
  // (One that is at work or waits has a window somewhere, also when that was not found: a second one would write in the same session.)
  if (s.place?.seat.pid || s.status === 'running' || s.status === 'waiting') return no('It is open already.');
  if (!command || !app) return no('It cannot be gone on with from here.');
  const how = await openWith(app, command);
  return how === 'shown' ? { ok: true, say: '' } : no(how === 'denied' ? DENIED(app) : `${app} did not open a window.`);
}
