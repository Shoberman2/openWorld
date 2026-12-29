// Where each session can be seen on this computer: the tab of a terminal, the window of an editor, or the app it is kept in.
// Some apps say which process has a session open. For the others it is the agent of that app that runs in the same folder.
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { hostNamed, type AgentProcess, type Host, type Running } from './agent-processes.ts';
import type { Seat } from './bring-back.ts';
import { SESSION_APPS } from './session-apps.ts';
import type { SeenSession } from './session-types.ts';

export interface Place {
  seat: Seat;
  /** Its app says that it is open there, or nothing here speaks for another one. The second is still a guess, by the folder: before anything is typed the app is asked (`typed` in session-apps.ts). */
  sure: boolean;
  /** The app's own link to it, where that has a folder in it. It is opened from here, and the page never gets it. */
  link?: string;
}

/** The apps with windows of their own, by what their sessions are called here. `id`: more than one app has that name. */
const WINDOWS: Record<string, { apps: string[]; id?: string }> = {
  'Claude desktop': { apps: ['Claude'] },
  // (OpenAI's app for both is called ChatGPT since 2026. An older app has that name too.)
  'Codex desktop': { apps: ['Codex', 'ChatGPT'], id: 'com.openai.codex' },
  'Codex in VS Code': { apps: ['Visual Studio Code', 'Visual Studio Code - Insiders', 'VSCodium'] },
  Copilot: { apps: ['Visual Studio Code', 'Visual Studio Code - Insiders', 'VSCodium'] },
  Cursor: { apps: ['Cursor'] }, Antigravity: { apps: ['Antigravity'] }, 'Antigravity IDE': { apps: ['Antigravity IDE'] }, Zed: { apps: ['Zed', 'Zed Preview'] }, 'Grok Bot': { apps: ['Grok Bot'] },
};
/** The same for a link that opens a folder in an editor. */
const EDITORS: Record<string, string> = { vscode: 'Visual Studio Code', 'vscode-insiders': 'Visual Studio Code - Insiders', vscodium: 'VSCodium', 'vscodium-insiders': 'VSCodium - Insiders' };
/** Whether a session is kept in a window of its own app, and not in a terminal. */
export const hasWindow = (label: string) => label in WINDOWS;

const ids = new Map<string, boolean>();
/** An app that is installed here, on a Mac. */
function installed(name: string, id?: string): Host | null {
  if (process.platform !== 'darwin') return null;
  const app = ['/Applications', join(homedir(), 'Applications')].map((dir) => join(dir, `${name}.app`)).find((at) => existsSync(at));
  if (!app) return null;
  // (What an app is called for the system is a plain word in this file, in either of the two ways it is written.)
  if (id && !ids.has(app)) { let is = false; try { is = readFileSync(join(app, 'Contents', 'Info.plist')).includes(id); } catch { /* Then it is not known to be that one. */ } ids.set(app, is); }
  return id && !ids.get(app) ? null : hostNamed(name, app);
}
const windowOf = (label: string): Host | null => { for (const name of WINDOWS[label]?.apps ?? []) { const host = installed(name, WINDOWS[label].id); if (host) return host; } return null; };

/** The apps with a window of their own that are installed here, by what their sessions are called. (That VS Code is here says nothing of Copilot or Codex in it.) */
export const appsHere = (): string[] => Object.keys(WINDOWS).filter((label) => !WINDOWS[label].apps.includes('Visual Studio Code') && windowOf(label));

type Sitting = Pick<SeenSession, 'id' | 'dir' | 'label' | 'startedAt' | 'updatedAt' | 'href' | 'pids'> & { app: string; pid?: number };
/** A clock and a file do not tell the same second. */
const SLACK = 2000;
/**
 * The place of each session that has one, and the agents that run and belong to none of these sessions. `theirs`: the ones another
 * app runs. They have a seat so that their process is nobody else. No terminal is ever theirs, so what runs in one is not.
 */
export function seatsOf<S extends Sitting>(sessions: S[], running: Running, theirs: ReadonlySet<S> = new Set()): { places: Map<S, Place>; alone: AgentProcess[] } {
  const places = new Map<S, Place>(), free = new Set(running.agents);
  const sit = (s: S, p: AgentProcess, sure: boolean) => { free.delete(p); places.set(s, { seat: { pid: p.pid, tty: p.tty, host: p.host, dir: p.dir }, sure }); };
  for (const s of sessions) {
    // All of its processes are this session. It is seen in the first of them that is anywhere, which is the one its app goes by.
    for (const pid of s.pid ? new Set([s.pid, ...s.pids ?? []]) : []) {
      const p = running.agents.find((a) => a.pids.includes(pid)), host = p ? null : running.hostOf(pid);
      if (places.has(s)) { if (p) free.delete(p); }
      else if (p) sit(s, p, true);
      else if (host) places.set(s, { seat: { pid, tty: running.ttyOf(pid), host, dir: s.dir }, sure: true });
    }
  }

  const cliOf = ({ app, label }: S) => (hasWindow(label) || SESSION_APPS[app]?.tellsPid === true ? undefined : SESSION_APPS[app]?.cli), key = (cli: string, dir: string) => `${cli}\n${resolve(dir)}`;
  const inOne = new Map<string, AgentProcess[]>();
  for (const p of free) { const at = key(p.cli.id, p.dir); inOne.set(at, [...inOne.get(at) ?? [], p]); }
  for (const [at, those] of inOne) {
    const here = sessions.filter((s) => !places.has(s) && cliOf(s) && key(cliOf(s)!, s.dir) === at);
    for (const p of those.sort((a, b) => b.began - a.began)) {
      // What was used since it was started, or what it was told to take up. Of several agents in one folder, each has what began under it.
      const used = here.filter((s) => !places.has(s) && !(theirs.has(s) && p.tty) && (s.updatedAt >= p.began - SLACK || p.ids.includes(s.id)));
      const rank = (s: S) => (those.length === 1 ? 0 : Date.parse(s.startedAt) >= p.began - SLACK ? 2 : p.ids.includes(s.id) ? 1 : 0);
      const best = used.sort((a, b) => rank(b) - rank(a) || b.updatedAt - a.updatedAt)[0];
      if (best) sit(best, p, those.length === 1 && used.length === 1 && !SESSION_APPS[best.app]?.tellsPid);
    }
  }
  // One that was told to work in another folder is not a session of its own beside the one it has. Which that is, is not known.
  const alone = [...free].filter((p) => !sessions.some((s) => !places.has(s) && !(theirs.has(s) && p.tty) && cliOf(s) === p.cli.id && s.updatedAt >= p.began - SLACK));

  for (const s of sessions) {
    if (places.has(s)) continue;
    const scheme = /^([a-z-]+):\/\/file\//.exec(s.href ?? '')?.[1], host = scheme ? installed(EDITORS[scheme] ?? '') : windowOf(s.label) ?? (/^codex:/.test(s.href ?? '') ? windowOf('Codex desktop') : null);
    if (host) places.set(s, { seat: { pid: 0, tty: null, host, dir: s.dir }, sure: false, ...(scheme ? { link: s.href! } : {}) });
  }
  return { places, alone };
}
