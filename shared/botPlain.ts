// What the bot says when plain code knows the answer: how everything stands, and lists of it. The app says it from its server
// (server/bot.ts), the web demo in the page.
import type { Kind, Thread } from './botRules.ts';
import type { StudioState } from './studio.ts';
import { plainTitle } from './steps.ts';
import type { Standing } from './work.ts';

/** The most threads one answer shows. */
export const LISTED = 8;
/** The answer to pick under a list that was longer than that. */
export const REST = 'Show the rest';
/** What there is to ask, as answers to pick. */
export const QUICK = ['Who needs me?', 'What is going on?', 'What finished today?'];
export const HELP = 'Ask me who needs you or what is going on. I can open a thread, tell you what it said last, pass a message to it, stop it, or start something new in a project. I know the city too: the map, the time of day, the weather.';

export const HELP_OPS = 'Ask me what needs you, what is running or what failed, in any business. I can start work, pause a business and answer from what Operations knows. I can open a session on this computer, tell you what it said last, pass a message to it or stop it. And I know the city: the map, the time of day, the weather.';

/** What an app calls a session that has no title: "Codex session", "Zed thread", "New chat". That says nothing. ("Add live chat" does.) */
const NAMELESS = /^(?:(?:new|untitled|unnamed|operations|ops|studio|local|localide|t3|claude|code|desktop|codex|chatgpt|cursor|cli|github|copilot|vs|gemini|antigravity|ide|grok|build|opencode|zed|cline|goose|kiro|droid|factory|qwen|crush|kimi|agent|ai) ){1,3}(?:session|thread|chat|conversation)$/i;
/** A title that can be read at a glance, without what should not be read over your shoulder. '' when there is nothing of it to show. */
export function cleanTitle(title: string): string {
  const line = plainTitle(title.split('\n').find((l) => l.trim()) ?? '').replace(/[*_`#>]+/g, '').replace(/\s+/g, ' ').trim();
  if (line.length <= 64) return NAMELESS.test(line) ? '' : line;
  // A whole prompt was taken for a title: its first sentence, or as many whole words as fit.
  const first = /^.{12,64}?[.!?:](?=\s)/.exec(line)?.[0];
  return first ? first.replace(/[.:]$/, '') : `${line.slice(0, 62).replace(/\s+\S*$/, '')}…`;
}
/** The same, and what to call it when there is none. */
export const shortTitle = (t: Pick<Thread, 'title' | 'app' | 'project'>): string => cleanTitle(t.title) || `${t.app} in ${t.project}`;
/** Whose agent it is, and in which app. */
export const where = (t: Thread) => `${t.app}${t.inside ? ` in ${t.inside}` : ''}`;
const count = (n: number, one: string, many: string) => (n === 1 ? `One ${one}` : `${n} ${many}`);
export const TOLD: Record<Standing, [string, string]> = { ask: ['needs you', 'need you'], work: ['is working', 'are working'], queued: ['is in line', 'are in line'], error: ['hit a problem', 'hit a problem'], done: ['is finished', 'are finished'] };

const ORDER: Record<Standing, number> = { ask: 0, error: 1, work: 2, queued: 3, done: 4 };
/** Who needs you first, then what went wrong, then the rest, the newest first. */
export const byNeed = (a: Thread, b: Thread) => ORDER[a.standing] - ORDER[b.standing] || b.at - a.at;

/** What Operations has stands as a thread does. */
const STANDS: Record<StudioState, Standing> = { needs_you: 'ask', failed: 'error', running: 'work', queued: 'queued', done: 'done' };
/** One or many of them, in a sentence. */
const COUNTED: Record<Standing, [string, string]> = { ...TOLD, error: ['failed', 'failed'] };
/** How it all stands, in a sentence. */
export function summary(all: readonly { standing: Standing }[]) {
  const n = (s: Standing) => all.filter((t) => t.standing === s).length;
  const parts = (['ask', 'error', 'work', 'queued'] as const).filter(n).map((s, i) => { const one = n(s) === 1; return `${one ? (i ? 'one' : 'One') : n(s)} ${COUNTED[s][one ? 0 : 1]}`; });
  return parts.length ? `${parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0]}.` : 'Nobody is at work.';
}
/** `since`: for what is finished, only since then (midnight, when somebody asks what finished today). `ops`: what Operations has of this kind, and `busy`: how much is at work there. */
export function list(all: Thread[], what: Kind, scope = '', since = 0, ops: readonly { state?: StudioState }[] = [], busy = 0): { text: string; threads: Thread[] } {
  const among = scope ? all.filter((t) => t.project === scope || [t.app, t.inside].some((a) => a.toLowerCase() === scope)) : all, at = scope ? ` in ${scope}` : '';
  const hit = (what === 'all' ? among.filter((t) => t.standing !== 'done') : among.filter((t) => t.standing === what && !(what === 'done' && (t.cut || t.at < since)))).sort(byNeed);
  // (What Operations has of it is counted with the rest: whoever asks who needs them wants one number.)
  const theirs = ops.map((r) => ({ standing: STANDS[r.state ?? 'done'] })), n = hit.length + theirs.length;
  if (what === 'done' && since) return { text: `${n ? n === 1 ? 'One' : n : 'Nothing'} finished today${at}.`, threads: hit };
  if (what === 'all') return { text: `${summary([...among, ...theirs]).replace(/\.$/, '')}${at}.`, threads: hit };
  if (n) return { text: `${count(n, COUNTED[what][0], COUNTED[what][1])}${at}.`, threads: hit };
  const none = { ask: 'Nobody needs you', work: 'Nobody is working', queued: 'Nobody is in line', error: 'Nothing went wrong', done: 'Nothing was finished lately' }[what];
  const rest = what === 'ask' || what === 'error' ? among.filter((t) => t.standing === 'work').length + busy : 0;
  return { text: `${none}${at}.${rest ? ` ${count(rest, 'is working', 'are working')}.` : ''}`, threads: [] };
}
