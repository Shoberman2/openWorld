// Every AI app whose sessions OpenWorld can see: how they are listed, how what was said in one is read, and what can be done
// with one. To add an app, write its reader (session-types.ts has what it gives) and add a line here. An agent that is not
// here is still found while it runs in a terminal (agent-processes.ts), by its name and its folder alone.
import { resolve } from 'node:path';
import { agentsRunning, filesOpenIn, type AgentProcess } from './agent-processes.ts';
import { antigravityControl } from './control-antigravity.ts';
import { claudeControl } from './control-claude.ts';
import { codexControl } from './control-codex.ts';
import { copilotControl } from './control-copilot.ts';
import { cursorControl } from './control-cursor.ts';
import { geminiControl } from './control-gemini.ts';
import { grokControl } from './control-grok.ts';
import { clineControl, crushControl, droidControl, gooseControl, kimiControl, qwenControl } from './control-more.ts';
import { opencodeControl } from './control-opencode.ts';
import { hostControl } from './control-localide.ts';
import { antigravityConversations, antigravitySessions, antigravityStored, antigravityWords, conversationOf, onlyOpen } from './local-sessions-antigravity.ts';
import { claudeSessions, claudeWords } from './local-sessions-claude.ts';
import { codexSessions, codexWords } from './local-sessions-codex.ts';
import { copilotIn, copilotSessions, copilotWords } from './local-sessions-copilot.ts';
import { chatOf, cursorSessions, cursorWords } from './local-sessions-cursor.ts';
import { geminiHas, geminiSessions, geminiWords } from './local-sessions-gemini.ts';
import { grokIn, grokSessions, grokWords } from './local-sessions-grok.ts';
import { grokbotSessions, grokbotWords } from './local-sessions-grokbot.ts';
import { MORE } from './local-sessions-more.ts';
import { kimiIn } from './local-sessions-more-files.ts';
import { opencodeSessions, opencodeWords } from './local-sessions-opencode.ts';
import { t3Threads } from './local-sessions-t3.ts';
import { SILENT, type Control, type SeenSession, type Words } from './session-types.ts';
import { hostWords } from './localide-words.ts';

/** What some readers know besides. */
export interface MoreOfIt {
  /** The process it is open in, where its app says so. */
  pid?: number;
  /** The run it stands by, and the one that is in line behind that. Only T3 Code has those. */
  run?: string;
  inLine?: string;
  /** Its app only says that it exists, not how it stands, and that it was open nowhere at this time. */
  listed?: { shutAt: number };
}
type Seen = SeenSession & MoreOfIt;
export interface SessionApp {
  /** `broken`: the ids of those that are there and could not be read this time. `now`: no answer from before will do. */
  read(after: number, now: boolean): Promise<Seen[] | { found: Seen[]; broken: string[] }>;
  words: Words;
  /** Missing: nothing can be done with its sessions from outside. */
  control?: Control;
  /** Its command in a terminal, by its name in agent-clis.ts. */
  cli?: string;
  /** It says itself which process has a session open. One without a process is closed. 'newer': an earlier version does not say it, so one without a process can be open all the same, and where that is said is a guess. */
  tellsPid?: true | 'newer';
  /**
   * What is open in a terminal can only be told something by typing it there. Whether the window with this process really has this
   * session open, by what the app itself keeps and looked up now: a place that was found by its folder alone is a guess. false also
   * where that is not known.
   */
  typed?: (s: Seen, pid: number) => Promise<boolean>;
}

const antigravity: SessionApp['read'] = async (after, now) => (antigravityStored() ? antigravitySessions(after)
  // A version without such a store: `agy` lists the last conversation of each folder, and how it stands is only known from its hook.
  : (await antigravityConversations(after, now)).map((c) => ({ id: c.id, dir: c.dir, label: 'Antigravity CLI', title: 'Antigravity conversation', model: null, status: 'idle' as const, unended: true as const,
    startedAt: new Date(c.at).toISOString(), updatedAt: c.at, listed: { shutAt: c.open ? 0 : c.asked } })));

/** Every number of the window with this process: an agent from npm has a second one, of the small program that started it. */
const numbersOf = async (pid: number) => (await agentsRunning()).agents.find((p) => p.pid === pid)?.pids ?? [pid];
/** Of an app that says which sessions a process has open: this one, and no other beside it. (Of two it is not known which is on the screen.) */
const has = (openIn: (pids: number[]) => Promise<string[]>): SessionApp['typed'] => async (s, pid) => { try { const ids = new Set(await openIn(await numbersOf(pid))); return ids.size === 1 && ids.has(s.id); } catch { return false; } };
/**
 * Of an app that keeps the store of a session open for as long as it has the session: by the files that this process has open now. A
 * session that crashed leaves files behind that look as if it was open, but no program has those. `sessionOf`: the session that a file is of.
 * `none`: what tells it where the process has no such file open at all, by the window. Without that it is not known then.
 */
const holds = (sessionOf: (file: string) => string | null, none?: (s: Seen, window: AgentProcess) => Promise<boolean>): SessionApp['typed'] => async (s, pid) => {
  try {
    const { agents } = await agentsRunning(), window = agents.find((p) => p.pid === pid), files = window && await filesOpenIn(window.pids);
    if (!files) return false;
    const ids = new Set(files.flatMap((file) => sessionOf(file) ?? []));
    if (ids.size) return ids.size === 1 && ids.has(s.id);
    return !!none && agents.filter((p) => p.cli.id === window.cli.id && resolve(p.dir) === resolve(s.dir)).length === 1 && resolve(window.dir) === resolve(s.dir) && await none(s, window);
  } catch { return false; }
};
const geminiTyped: SessionApp['typed'] = async (s, pid) => { try { return await geminiHas(s.id, pid, (await agentsRunning()).agents.filter((p) => p.cli.id === 'gemini').map((p) => p.pids)); } catch { return false; } };

/** What can be done with the ones of local-sessions-more.ts. Not Zed and Kiro: nothing there was proven to be safe from outside. */
const MORE_CONTROL: Partial<Record<(typeof MORE)[number]['app'], Pick<SessionApp, 'control' | 'tellsPid' | 'typed'>>> = {
  goose: { control: gooseControl }, kimi: { control: kimiControl, tellsPid: 'newer', typed: has(kimiIn) }, qwen: { control: qwenControl }, cline: { control: clineControl }, droid: { control: droidControl }, crush: { control: crushControl },
};

export const SESSION_APPS: Record<string, SessionApp> = {
  claude: { read: claudeSessions, words: claudeWords, control: claudeControl, cli: 'claude', tellsPid: true },
  codex: { read: codexSessions, words: codexWords, control: codexControl, cli: 'codex' },
  grok: { read: grokSessions, words: grokWords, control: grokControl, cli: 'grok', tellsPid: true, typed: has(grokIn) },
  cursor: { read: cursorSessions, words: cursorWords, control: cursorControl, cli: 'cursor', typed: holds(chatOf) },
  copilot: { read: copilotSessions, words: copilotWords, control: copilotControl, cli: 'copilot', typed: has(copilotIn) },
  opencode: { read: opencodeSessions, words: opencodeWords, control: opencodeControl, cli: 'opencode' },
  antigravity: { read: antigravity, words: antigravityWords, control: antigravityControl, cli: 'antigravity', typed: holds(conversationOf, (s, window) => onlyOpen(s.id, s.dir, window.began)) },
  gemini: { read: geminiSessions, words: geminiWords, control: geminiControl, cli: 'gemini', typed: geminiTyped },
  grokbot: { read: (after) => grokbotSessions(after), words: grokbotWords },
  t3code: { read: async () => (await t3Threads(SILENT)).map(({ provider, ...t }) => ({ ...t, label: provider, title: 'T3 Code thread' })), words: hostWords('t3code'), control: hostControl('t3code') },
  ...Object.fromEntries(MORE.map(({ app, sessions, read = sessions, words }): [string, SessionApp] => [app, { read, words, ...(app === 'zed' ? {} : { cli: app }), ...MORE_CONTROL[app] }])),
};
