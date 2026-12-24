// What may be said about work that runs in another app, and the way back to it. A session is told by its project, its
// app, the kind of step it is on and how it stands: never by its title, a message, a command, a file or a folder.
// The links are an allow-list. A session with no link that is known to open exactly it is found by its id instead.
import { closedStep, plainTitle } from './steps.ts';
import type { AgentInfo, Repo, SshcodeRun } from './types.ts';

/** How work stands: at it, waiting for you, finished, or stopped by a problem. */
export type Standing = 'work' | 'ask' | 'done' | 'error';
export const STANDING: Record<Standing, string> = { work: 'Working', ask: 'Needs you', done: 'Finished', error: 'Hit a problem' };
export function standing(run: Pick<SshcodeRun, 'status' | 'finishedAt'>): Standing {
  if (run.status === 'waiting') return 'ask';
  if (/^(failed|error)$/.test(run.status)) return 'error';
  return run.finishedAt || /^(completed|cancelled|interrupted|rolled_back|stopped|done)$/.test(run.status) ? 'done' : 'work';
}

const APPS: [RegExp, string][] = [
  [/claude.*desktop/i, 'Claude desktop'], [/claude/i, 'Claude Code'], [/codex.*desktop/i, 'Codex desktop'], [/codex/i, 'Codex'], [/grok build/i, 'Grok Build'], [/grok/i, 'Grok'],
  [/cursor/i, 'Cursor'], [/opencode/i, 'OpenCode'], [/gemini/i, 'Gemini'], [/antigravity/i, 'Antigravity'],
];
/** The app by one of the names above. Anything else (a name somebody gave their own setup) is "Agent". */
export const appName = (provider: string) => APPS.find(([is]) => is.test(provider))?.[1] ?? 'Agent';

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
export const shownName = (r: Pick<Repo, 'name' | 'sshcodeProject' | 'chatProject'>) => (r.sshcodeProject || r.chatProject ? projectLabel(r.name) : r.name);

/** The step in one of a fixed set of sentences, while there is one. */
export const stepWords = (run: Pick<SshcodeRun, 'status' | 'finishedAt' | 'doing'>) => (standing(run) === 'work' ? closedStep(run.doing) || 'Working' : '');

/** One piece of work, however many runs it has had. An SSHCode thread is never taken for another app's session, whatever its id looks like. */
export const workKey = (run: Pick<SshcodeRun, 'id' | 'threadId' | 'sessionId'>) => (run.threadId ? `thread ${run.threadId}` : run.sessionId ? `session ${run.sessionId}` : `run ${run.id}`);

/**
 * A thread id as SSHCode makes them: one word whose only "%" is a ":" that was encoded for each id it was made from. Every
 * one of these has a link by the rule below. (That counts an encoded ":" as one, so the length is held here: the server
 * looks up no id over 1000 either.)
 */
export const isThreadId = (id: unknown): id is string => typeof id === 'string' && id.length <= 1000 && /^[\w-](?:[\w.:-]|%(?:25)*3A){0,999}$/.test(id);

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
/** One existing SSHCode thread and nothing after its id (the desktop app holds links to the same rule: desktop/main.cjs). */
const SSHCODE = /^sshcode:\/\/threads\/[\w-][\w.-]{5,127}\/[\w-](?:[\w.-]|%(?:25)*3A){0,999}$/;

export interface Source {
  /** Opens exactly this session in its own app. Absent when no link is known to. */
  open?: { label: string; href: string };
  /** The id to find it by, checked: safe to show and to copy. */
  id?: string;
  /** Where it is, in a sentence or two. */
  where: string;
}

/** The way back to a session: its own link, or its id and where to use it. */
export function sourceOf(run: Pick<SshcodeRun, 'threadId' | 'sessionId' | 'href' | 'provider'>): Source {
  if (run.threadId) {
    const href = run.href ?? '';
    if (isThreadId(run.threadId) && SSHCODE.test(href) && href.endsWith(`/${encodeURIComponent(run.threadId)}`)) return { open: { label: 'Open in SSHCode', href }, where: 'This opens the original thread in SSHCode.' };
    return { ...(/^[\w-][\w:.%-]{5,300}$/.test(run.threadId) ? { id: run.threadId } : {}), where: 'It runs in SSHCode. Open SSHCode and find the thread in this project.' };
  }
  const [, kind = '', id = ''] = /^(claude|codex|grok):(\w[\w-]{7,63})$/.exec(run.sessionId ?? '') ?? [];
  const app = appName(run.provider);
  // (One that starts with a hyphen would be read as an option after a command.)
  // An id is only as good as the app it is said to be from: the two have to agree.
  if (kind && !app.toLowerCase().startsWith(kind)) return { where: `Go back to ${app === 'Agent' ? 'the app it was started in' : app} to continue.` };
  const stopped = (command: string) => `Stopped? In the project folder, type ${command}, then a space and this ID on the same line, and press Enter.`;
  if (kind === 'codex' && UUID.test(id)) {
    return app === 'Codex desktop'
      ? { id, open: { label: 'Open in Codex', href: `codex://threads/${id}` }, where: `If Codex does not open it, choose the task in the Codex app. ${stopped('codex resume')}` }
      : { id, where: `Still open? Go back to that terminal. ${stopped('codex resume')}` };
  }
  if (kind === 'claude' && UUID.test(id)) {
    return { id, where: app === 'Claude desktop' ? 'It is open in the Claude desktop app. Choose it there.'
      : `Still open? Go back to that terminal. ${stopped('claude --resume')}` };
  }
  if (kind === 'grok') return { id, where: `Still open? Go back to that terminal. ${stopped('grok --resume')}` };
  return { where: `Go back to ${app === 'Agent' ? 'the app it was started in' : app} to continue.` };
}

/** How each app takes a session up again in a terminal, in the folder it worked in. */
const AGAIN: Record<AgentInfo['provider'], string> = { claude: 'claude --resume', codex: 'codex resume', gemini: 'gemini --resume', grok: 'grok --resume', opencode: 'opencode --session' };
/** The way back to a run that Agent Lab started in an earlier version: its session's id, and the folder it worked in. */
export function savedSource(run: Pick<AgentInfo, 'provider' | 'sessionId' | 'folder'>): Source {
  const began = 'Agent Lab started this in an earlier version of OpenWorld.', folder = /^workspaces\/[\w.-]{1,107}\/[\w-]{1,40}$/.test(run.folder ?? '') ? run.folder : null;
  const at = folder ? `the folder ${folder} inside OpenWorld's data folder (usually .openworld in your home folder)` : '';
  if (!/^\w[\w-]{7,63}$/.test(run.sessionId ?? '')) return { where: folder ? `${began} It has no session to go back to. Its files are in ${at}.` : `${began} It has no session to go back to, and its folder is gone.` };
  if (!folder) return { id: run.sessionId!, where: `${began} The folder it worked in is gone, so ${appName(run.provider)} may not find the session.` };
  return { id: run.sessionId!, where: `${began} To go on with it, open a terminal in ${at}. Type ${AGAIN[run.provider]}, then a space and this ID on the same line, and press Enter.` };
}
