// What may be said about work that runs in another app, and the way back to it. A session is told by its project, its
// app, the kind of step it is on, how it stands, and beside the city by a short title without anything private in it
// (cleanTitle in botPlain.ts): never by a message, a command, a file or a folder.
// The links are an allow-list. A session with no link that is known to open exactly it is found by the window it is in.
import { closedStep, plainTitle } from './steps.ts';
import type { AgentInfo, Repo, LocalIdeRun } from './types.ts';

/** How work stands: at it, waiting for you, in line with nothing at work in front of it, finished, or stopped by a problem. */
export type Standing = 'work' | 'ask' | 'queued' | 'done' | 'error';
export const STANDING: Record<Standing, string> = { work: 'Working', ask: 'Needs you', queued: 'Queued', done: 'Finished', error: 'Hit a problem' };
export function standing(run: Pick<LocalIdeRun, 'status' | 'finishedAt'>): Standing {
  if (run.status === 'waiting') return 'ask';
  // (A thread with one at work in front of it is told by that one: server/localide.ts, server/local-sessions-t3.ts.)
  if (run.status === 'queued' && !run.finishedAt) return 'queued';
  if (/^(failed|error)$/.test(run.status)) return 'error';
  return run.finishedAt || /^(completed|cancelled|interrupted|rolled_back|stopped|done)$/.test(run.status) ? 'done' : 'work';
}
/** It is over, and was not through: somebody stopped it, or it was cut off in the middle (its app was closed, or nothing more came). */
export const wasCut = (run: Pick<LocalIdeRun, 'status' | 'finishedAt'>) => standing(run) === 'done' && /^(cancelled|interrupted|rolled_back|stopped)$/.test(run.status);
/** How one stands, in words. One that was cut off is not called finished. */
export const standsAs = ({ standing, cut }: { standing: Standing; cut?: boolean }) => (standing === 'done' && cut ? 'Stopped' : STANDING[standing]);

/** Every app and agent by the name its sessions have here. (server/agent-clis.test.ts holds this to the agents that are found in terminals.) */
const NAMES = new Set(['Claude Code', 'Claude desktop', 'Codex', 'Codex desktop', 'Grok Build', 'Grok Bot', 'Cursor', 'Cursor CLI', 'OpenCode', 'Copilot', 'Copilot CLI', 'Gemini CLI', 'Antigravity', 'Antigravity CLI', 'Antigravity IDE',
  'Zed', 'Goose', 'Droid', 'Qwen Code', 'Crush', 'Cline', 'Cline CLI', 'Kiro', 'Kiro CLI', 'Kimi Code', 'Amp', 'Aider', 'Amazon Q', 'Kilo Code CLI', 'Mistral Vibe', 'Auggie', 'OpenHands', 'Pi', 'Oh My Pi', 'Plandex', 'gptme',
  'Warp Oz', 'Devin CLI', 'Trae Agent', 'Codebuff', 'Freebuff', 'Continue', 'Junie CLI', 'Rovo Dev', 'Forge', 'MiMo Code', 'Letta Code', 'Hermes Agent', 'Nanocoder', 'iFlow CLI', 'Every Code', 'Qoder CLI', 'CodeBuddy Code', 'Command Code', 'Deep Agents Code', 'Codewhale',
  // (What it does by itself, server/studio-city.ts. Its pages are on this computer, like those of a program of your own.)
  'Operations']);
/** The same by what Local IDE, T3 Code and earlier versions call them ("claudeAgent"). */
const APPS: [RegExp, string][] = [
  [/claude.*desktop/i, 'Claude desktop'], [/claude/i, 'Claude Code'], [/codex.*desktop/i, 'Codex desktop'], [/codex/i, 'Codex'], [/grok build/i, 'Grok Build'], [/grok/i, 'Grok'],
  [/cursor/i, 'Cursor'], [/opencode/i, 'OpenCode'], [/copilot/i, 'Copilot'], [/gemini/i, 'Gemini'], [/antigravity.*cli/i, 'Antigravity CLI'], [/antigravity.*ide/i, 'Antigravity IDE'], [/antigravity/i, 'Antigravity'],
];
/** A program of your own that tells of its jobs (bin/report-session.mjs) goes by the name it gave itself: "told:Nightly Build". */
const TOLD = /^told:([\p{L}\p{N}][\p{L}\p{N} .&+'-]{0,23})$/u;
export const isToldName = (name: string) => TOLD.test(`told:${name}`);
/** The app by one of the names above. Anything else (a name somebody gave their own setup) is "Agent". */
export const appName = (provider: string) => (NAMES.has(provider) ? provider : TOLD.exec(provider)?.[1] ?? APPS.find(([is]) => is.test(provider))?.[1] ?? 'Agent');

/** A project by its name alone. Two of the same name say which folder they are in, by one folder and not a path. */
export function projectLabel(name: string): string {
  const short = name.replace(/\s*\(([^()]*)\)(?=\s*\d*$)/, (whole, inside: string) => {
    if (!/[\\/]/.test(inside)) return whole;
    const first = inside.split(/[\\/]/).find(Boolean);
    return first ? ` (${first})` : '';
  }).replace(/\s+/g, ' ').trim();
  if (/[\\/]/.test(short) || !plainTitle(short)) return 'A project';
  return short.length > 40 ? `${short.slice(0, 39).trimEnd()}…` : short;
}

/** A building's name as it is said over the city, on the map, at its door and in its rooms: a project of this computer never by its folder. (Its own name stays what it is found by.) */
export const shownName = (r: Pick<Repo, 'name' | 'localideProject' | 'chatProject'>) => (r.localideProject || r.chatProject ? projectLabel(r.name) : r.name);

/** The step in one of a fixed set of sentences, while there is one. */
export const stepWords = (run: Pick<LocalIdeRun, 'status' | 'finishedAt' | 'doing'>) => (standing(run) === 'work' ? closedStep(run.doing) || 'Working' : '');

/** One piece of work, however many runs it has had. An Local IDE thread is never taken for another app's session, whatever its id looks like. */
export const workKey = (run: Pick<LocalIdeRun, 'id' | 'threadId' | 'sessionId'>) => (run.threadId ? `thread ${run.threadId}` : run.sessionId ? `session ${run.sessionId}` : `run ${run.id}`);

/**
 * A thread id as Local IDE makes them: one word whose only "%" is a ":" that was encoded for each id it was made from. Every
 * one of these has a link by the rule below. (That counts an encoded ":" as one, so the length is held here: the server
 * looks up no id over 1000 either.)
 */
export const isThreadId = (id: unknown): id is string => typeof id === 'string' && id.length <= 1000 && /^[\w-](?:[\w.:-]|%(?:25)*3A){0,999}$/.test(id);

/** One existing Local IDE thread and nothing after its id (the desktop app holds links to the same rule: desktop/main.cjs). */
const LOCALIDE = /^localide:\/\/threads\/[\w-][\w.-]{5,127}\/[\w-](?:[\w.-]|%(?:25)*3A){0,999}$/;

/** The same for T3 Code, which Local IDE is made from: its app takes the same links under a name of its own. */
const T3CODE = /^t3code:\/\/threads\/[\w-][\w.-]{5,127}\/[\w-](?:[\w.-]|%(?:25)*3A){0,999}$/;
/** The link to a T3 Code thread. Null for an id that no link can lead to. */
export function t3ThreadUrl(environment: string | null, thread: string) {
  const href = `t3code://threads/${environment}/${encodeURIComponent(thread)}`;
  return environment && isThreadId(thread) && T3CODE.test(href) ? href : null;
}
/** The app a session is kept in, when that is not the one its agent runs on. */
export const holderOf = (run: Pick<LocalIdeRun, 'threadId' | 'sessionId'>) => (run.threadId ? 'Local IDE' : run.sessionId?.startsWith('t3code:') ? 'T3 Code' : '');

export interface Source {
  /** Opens exactly this session in its own app. Absent when no link is known to. */
  open?: { label: string; href: string };
  /** The app or terminal it is in. The server brings its window to the front (server/session-ways.ts). */
  show?: string;
  /** It is closed, and can be gone on with in a new window of this terminal, or with a command where that is ''. */
  again?: string;
  /** The id to find it by, checked: safe to show and to copy. */
  id?: string;
  /** Where it is, in a sentence, for when nothing of that leads there. */
  where: string;
}

/**
 * The link of each app that opens one existing session, and nothing but that: other links of these apps can begin something
 * new, or bring a prompt, a rule or a server along. What stands in the brackets is the id of the session it opens, and that
 * has to be the whole id of the one it is offered for. The desktop app follows the same ones (desktop/main.cjs).
 */
const LINKS: Record<string, [is: RegExp, app: string]> = {
  codex: [/^codex:\/\/threads\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/, 'Codex'],
  // (Its app has an id of its own for each session, so this one cannot be held against the session's.)
  claude: [/^claude:\/\/code\/continue\?session=(local_[A-Za-z0-9-]{8,64})$/, 'Claude'],
  cursor: [/^cursor:\/\/anysphere\.cursor-deeplink\/agent\?id=([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/, 'Cursor'],
  opencode: [/^opencode:\/\/session\/(ses_\w[\w-]{0,59})$/, 'OpenCode'],
  antigravity: [/^antigravity-ide:\/\/google\.google-antigravity\/open-conversation\?cascadeId=([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/, 'Antigravity IDE'],
  goose: [/^goose:\/\/resume\/(\w[\w-]{7,63})$/, 'Goose'],
};
/** A page of a program on this computer, and no other. It opens in the browser. */
export const LOCAL_LINK = /^http:\/\/(?:localhost|127\.0\.0\.1):\d{2,5}(?:\/[\w\-./~?=&%#:+,]{0,300})?$/;
/** The apps that keep their sessions in a window of their own, as you would look for them. */
const OWN: Record<string, string> = { 'Claude desktop': 'the Claude app', 'Codex desktop': 'the Codex app', 'Antigravity IDE': 'the Antigravity IDE', Copilot: 'VS Code', Antigravity: 'Antigravity', Cursor: 'Cursor', Zed: 'Zed' };
/** What an app or a terminal is called, and nothing else. */
const isName = (name: unknown): name is string => typeof name === 'string' && /^[\p{L}\p{N}][\p{L}\p{N} .&+'()-]{0,39}$/u.test(name);

/** The way back to a session: its own link, the window it is in, or the terminal it can go on in. */
export function sourceOf(run: Pick<LocalIdeRun, 'threadId' | 'sessionId' | 'href' | 'provider' | 'place' | 'again'>): Source {
  if (run.threadId) {
    const href = run.href ?? '';
    if (isThreadId(run.threadId) && LOCALIDE.test(href) && href.endsWith(`/${encodeURIComponent(run.threadId)}`)) return { open: { label: 'Open in Local IDE', href }, where: 'Open Local IDE and find the thread in this project.' };
    return { ...(/^[\w-][\w:.%-]{5,300}$/.test(run.threadId) ? { id: run.threadId } : {}), where: 'It runs in Local IDE. Open Local IDE and find the thread in this project.' };
  }
  if (holderOf(run)) {
    const thread = run.sessionId!.slice('t3code:'.length), href = run.href ?? '', opens = isThreadId(thread) && T3CODE.test(href) && href.endsWith(`/${encodeURIComponent(thread)}`);
    return { ...(/^[\w-][\w:.%-]{5,300}$/.test(thread) ? { id: thread } : {}), ...(opens ? { open: { label: 'Open in T3 Code', href } } : {}),
      where: opens ? 'Open T3 Code and find the thread in this project.' : 'It runs in T3 Code. Open T3 Code and find the thread in this project.' };
  }
  const [, kind = '', id = ''] = /^([a-z][a-z-]{1,19}):(\w[\w-]{7,63})$/.exec(run.sessionId ?? '') ?? [], app = appName(run.provider);
  // An id is only as good as the app it is said to be from: the two have to agree. (An agent that is only known by its process has none.)
  const own = !!kind && app.toLowerCase().startsWith(kind) && !/^t\d+-[0-9a-z]+$/.test(id), href = run.href ?? '';
  if (TOLD.test(run.provider) || run.provider === 'Operations') return { ...(LOCAL_LINK.test(href) ? { open: { label: `Open in ${app}`, href } } : {}), where: `Go back to ${app} to continue.` };
  const [is, holder] = LINKS[kind] ?? [], to = own ? is?.exec(href)?.[1] : undefined, opens = !!to && (kind === 'claude' || to === id), place = isName(run.place) ? run.place : undefined;
  return {
    ...(opens ? { open: { label: `Open in ${place ?? holder}`, href } } : place ? { show: place } : {}),
    ...(own && (run.again === '' || isName(run.again)) ? { again: run.again } : {}),
    // (One that starts with a hyphen would be read as an option after a command.)
    ...(own ? { id } : {}),
    where: OWN[app] && own ? `Open ${OWN[app]} and choose it there.` : app === 'Agent' || !own ? `Go back to ${app === 'Agent' ? 'the app it was started in' : app} to continue.` : 'Go back to the window it runs in to continue.',
  };
}

/** How a run that Agent Lab started in an earlier version is taken up again in a terminal, in the folder it worked in. */
const AGAIN: Record<AgentInfo['provider'], string> = { claude: 'claude --resume', codex: 'codex resume', gemini: 'gemini --resume', grok: 'grok --resume', opencode: 'opencode --session' };
/** The way back to such a run: its session's id, and the folder it worked in. */
export function savedSource(run: Pick<AgentInfo, 'provider' | 'sessionId' | 'folder'>): Source {
  const began = 'Agent Lab started this in an earlier version of OpenWorld.', folder = /^workspaces\/[\w.-]{1,107}\/[\w-]{1,40}$/.test(run.folder ?? '') ? run.folder : null;
  const at = folder ? `the folder ${folder} inside OpenWorld's data folder (usually .openworld in your home folder)` : '';
  if (!/^\w[\w-]{7,63}$/.test(run.sessionId ?? '')) return { where: folder ? `${began} It has no session to go back to. Its files are in ${at}.` : `${began} It has no session to go back to, and its folder is gone.` };
  if (!folder) return { id: run.sessionId!, where: `${began} The folder it worked in is gone, so ${appName(run.provider)} may not find the session.` };
  return { id: run.sessionId!, where: `${began} To go on with it, open a terminal in ${at}. Type ${AGAIN[run.provider]}, then a space and this ID on the same line, and press Enter.` };
}
