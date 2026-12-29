// What a sentence to the bot asks for, as far as plain rules can tell. Most of what people ask it ("who needs me", "open the
// login one", "tell the Harbor agent to add a test") needs no AI: this answers at once, works offline and sends nothing
// anywhere. It is read in two steps. `read` finds what is most likely meant. `isPlain` then lets only short orders through that can
// mean nothing else, and those are done at once. Everything else is `unsure`: what it would do is shown first. A sentence that
// this does not know goes to the AI (server/bot.ts), and what that would do is always shown first.
import type { Standing } from './work.ts';

/** A thread as the bot knows it. `key`: what the page knows it by (workKey in work.ts). */
export interface Thread {
  key: string;
  title: string;
  /** Whose agent it is ("Claude Code"), and the app that holds it ("Local IDE") when that is another one. */
  app: string;
  inside: string;
  project: string;
  /** The folder it works in, when that is known. */
  dir: string | null;
  /** It is open in a terminal, and a message is typed there: as one line. */
  typed?: true;
  standing: Standing;
  /** It is over, and was not through. */
  cut?: boolean;
  step: string;
  model: string | null;
  /** When something last happened in it. */
  at: number;
}

export type Kind = Standing | 'all';
/** What is done with one thread, once it is known which. `guess`: that is the "it" that an AI spoke of, so it stays one. */
export type Then = { do: 'open' | 'said'; guess?: true } | { do: 'stop'; unsure?: true } | { do: 'send'; text: string; unsure?: true };
export type Wish =
  /** `about`: only these, by the words that were said ("in Harbor App"). `today`: only what happened since midnight. */
  | { do: 'list'; what: Kind; about?: string; today?: true }
  | { do: 'open' | 'said'; thread: string; guess?: true }
  | { do: 'stop'; threads: string[]; unsure?: true }
  | { do: 'send'; thread: string; text: string; unsure?: true }
  | { do: 'start'; app: string; project: string; text: string; unsure?: true }
  /** More than one fits: which one? */
  | { do: 'which'; threads: string[]; then: Then }
  /** The list of the last answer goes on. */
  | { do: 'rest' }
  | { do: 'help' } | { do: 'hello' } | { do: 'thanks' };
export const onto = (then: Then, thread: string): Wish => { if (then.do !== 'stop') return { ...then, thread }; const { do: stop, ...more } = then; return { do: stop, threads: [thread], ...more }; };

/** Without the name in front that it was called by: "Operator, who needs me?" (With nothing between the two it can be a word of what is said: "Operator precedence is wrong".) */
export const uncalled = (said: string) => said.replace(/^\W*(?:(?:hey|hi|ok|okay|hello|so|and|please)[ ,]+)*(?:the\s+)?(?:operator|chairman|operations)\s*[,.:;!?]+\s+(?=\S)/i, '');
/** What only Operations can do or answer, whoever hears it: "pause Harbor App", "approve question 9". */
export const toOps = (said: string) => /^\W*(?:(?:please|can you|could you|ok|okay|and|now)\s+)*(?:pause|resume|approve|unpause)\b/i.test(said) || /\bquestion\s+(?:number\s+|no\.?\s+|#\s*)?\d+\b/i.test(said);
/**
 * Beside Operations: whether a sentence is for that, and not for a session on this computer. That is everything the rules here do not
 * know, and some of what they would take for a session because it is called by the same name as the business it works in:
 * "pause Harbor App", "what does Harbor App need", "start the review for Harbor App", "tell me more about question 9".
 * `names`: what the businesses are called there. (The folder of "Corner Bakery" can be called "bakery".) A word of one that was said in full is not from
 * the title of a session. ("The menu one" is that session, also when there is a business "Menu Maker".)
 */
export function forOps(wish: Wish | null, said: string, threads: Thread[], names: readonly string[] = []): boolean {
  const spoken = new Set(words(said).map(stem)), theirs = new Set(names.map((name) => words(name).map(stem)).filter((name) => name.every((w) => spoken.has(w))).flat());
  /** Whether this word is from the title of that session, and not only from the name of the project it works in. */
  const own = (t: Thread | undefined, w: string) => { const its = words(t?.project ?? '').map(stem); return !!t && w.length > 2 && !FILLER.has(w) && !its.includes(stem(w)) && words(t.title).some((x) => stem(x) === stem(w)); };
  const named = (key: string) => words(said).some((w) => !theirs.has(stem(w)) && own(threads.find((t) => t.key === key), w));
  // Whoever is told something by their own name is a session here, whatever it is about: "tell Login the answer to question 2 is yes". Operations numbers its questions as well.
  const to = /^\W*(?:(?:please|can you|could you|ok|okay|and|now|hey)\s+)*(?:tell|ask|answer|message|remind|reply to|say to)\s+(?:the\s+)?(?!(?:questions?|why|how|when|where|whether|if)\b)([\p{L}\p{N}]+)/iu.exec(said)?.[1]?.toLowerCase();
  if (wish?.do === 'send' || (to && threads.some((t) => own(t, to)))) return false;
  if (wish?.do === 'stop' && wish.threads.length && wish.threads.every(named)) return false;
  if (!wish || toOps(said)) return true;
  if (wish.do === 'start') return !wish.app;
  if (wish.do === 'stop') return !wish.threads.length;
  if (wish.do !== 'said') return false;
  const its = words(threads.find((t) => t.key === wish.thread)?.project ?? '').map(stem);
  // (Of a session that is spoken of by its own title, or as "it", what it said is wanted.)
  return words(said).some((w) => its.includes(stem(w))) && !named(wish.thread);
}

export interface Around {
  threads: Thread[];
  projects: string[];
  /** The apps that something new can begin in, as they are called. */
  starters: string[];
  /** The threads that the last answer was about: what "it" is. */
  about: string[];
  /** An AI wrote that answer. It can have named the wrong one, so what is wanted of "it" is shown first. */
  guess?: boolean;
  /** That answer was a list, and there was more of it than was shown. */
  rest?: boolean;
}

// ---------- which thread is meant ----------

const FILLER = new Set(('a an the one ones that this those these is are was were be been being which who whose what with about on in at of for from by into my our your its it me us we i you '
  + 'and or also thread threads agent agents guy session sessions chat chats task tasks job jobs run runs project projects app work working currently right now please just already still recently there here doing does do did has have had').split(' '));
/** 'cut': it is over and was not through. That is not finished, whoever asks. */
const STATE: [RegExp, Standing | 'cut'][] = [
  [/^(?:waiting|waits|stuck|blocked|asking|asks|paused|needs|needing)$/, 'ask'], [/^(?:running|busy|active)$/, 'work'], [/^(?:queued)$/, 'queued'],
  [/^(?:finished|done|completed|idle|ended)$/, 'done'], [/^(?:failed|failing|broken|crashed|errored)$/, 'error'], [/^(?:stopped|interrupted|cancell?ed)$/, 'cut'],
];
const stands = (t: Thread, how: Standing | 'cut') => (t.standing === 'done' && t.cut ? how === 'cut' : t.standing === how);
const words = (s: string) => s.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
/** "fixing", "fixes" and "fixed" are "fix", and "pages" is "page". Only what is compared loses its ending, never what is said. */
const stem = (w: string) => { const s = w.length > 4 ? w.replace(/^(..+?)(?:ing|ed)$|^(..+?(?:[sxz]|ch|sh))es$|^(..+[^s])s$/, '$1$2$3').replace(/([^aeiou])\1$/, '$1') : w; return s.length > 4 ? s.replace(/e$/, '') : s; };
const same = (a: string, b: string) => a === b || stem(a) === stem(b);
/** Not the same word, and most likely meant by it. */
const like = (a: string, b: string) => {
  // The start of a longer word is enough from four letters on ("auth" for "authentication"). Not the other way: "codex" is not "code".
  if (stem(a).length >= 4 && stem(b).startsWith(stem(a))) return true;
  // One slip in a word of five or more: "orchad" is Orchard, and "gmial" is Gmail.
  if (Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 5) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i) || a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
};
const near = (a: string, b: string) => same(a, b) || like(a, b);
/** Everything a thread can be called by. "TideApp" is "tideapp" and "tide app" as well. */
const namesOf = (t: Thread) => {
  const said = [t.title, t.project, t.app, t.inside, t.model ?? ''].join(' ');
  return [...new Set([...words(said), ...said.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean), t.project.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')])].filter(Boolean);
};
type Is = (a: string, b: string) => boolean;
/** Who is called what, made once for a list of threads, and every word is looked for once: a long message asks for a thousand of them. */
const lists = new WeakMap<Thread[], { titles: Map<string, Thread[]>; names: Map<string, Thread[]>; found: Map<Is, Map<string, Set<Thread>>> }>();
function namesIn(threads: Thread[]) {
  let its = lists.get(threads);
  if (!its) {
    lists.set(threads, its = { titles: new Map(), names: new Map(), found: new Map() });
    const put = (all: Map<string, Thread[]>, name: string, t: Thread) => { const there = all.get(name); if (there) there.push(t); else all.set(name, [t]); };
    for (const t of threads) { put(its.titles, t.title.toLowerCase().trim(), t); for (const name of namesOf(t)) put(its.names, name, t); }
  }
  const { titles, names, found } = its;
  const has = (w: string, is: Is) => {
    const known = found.get(is) ?? new Map<string, Set<Thread>>(), those = known.get(w) ?? new Set([...names].flatMap(([name, all]) => (is(w, name) ? all : [])));
    found.set(is, known); known.set(w, those);
    return those;
  };
  return {
    exactly: (title: string) => titles.get(title) ?? [],
    /** The ones that have every one of these words in what they are called. */
    by(want: string[], is: Is): Thread[] { let left = threads; for (const w of want) { if (!left.length) break; const those = has(w, is); left = left.filter((t) => those.has(t)); } return left; },
  };
}

/** These are no part of a name: "tell login not to push" is not for "Login" in "Field Notes". */
const TURNS = /\b(?:not|never|no|none|nobody|nothing|without|except|unless|if|but|until|when|instead|dont|cannot)\b|n['’]t\b/i;
const IT = /^(?:it|that|this|them|(?:that|this|the) (?:one|thread|agent|session)|him|her)$/;
/** What a thread is called when it is not called by a name: "the one that failed". */
const NOUNS = 'ones?|threads?|agents?|guy|sessions?|chats?|tasks?|jobs?', NOUN = new RegExp(`\\b(?:${NOUNS})\\b`, 'i');

/**
 * The threads these words fit, all of the words. `named`: at least one of them was a name, and not only how it stands or "it".
 * `every`: also the ones that are over, where others are not. `sure`: nothing was guessed for it. (Guessed is a word that is only like
 * one of a name, the name of an app without "the one" or "agent", which can be anyone of that app, and an "it" that an AI spoke of.)
 */
export function fits(said: string, around: Pick<Around, 'threads' | 'about' | 'guess'>): { threads: Thread[]; every: Thread[]; named: boolean; sure: boolean; guess?: true } {
  // ("The one that's done": what is behind that quote is no part of a name.)
  const plain = said.toLowerCase().replace(/\b(that|who|what|it|he|she|they)['’](?:s|re|ve|d|ll)\b/g, '$1').replace(/[“”"'’]/g, ' ').trim(), none = (named: boolean) => ({ threads: [], every: [], named, sure: false });
  if (IT.test(plain)) { const those = around.threads.filter((t) => around.about.includes(t.key)); return { threads: those, every: those, named: false, sure: !around.guess, ...(around.guess ? { guess: true } : {}) }; }
  const all = words(plain).filter((w) => !FILLER.has(w)), want: string[] = [];
  let state: Standing | 'cut' | null = null;
  for (const w of all) { const is = STATE.find(([how]) => how.test(w))?.[1]; if (is) state = is; else want.push(w); }
  if (!want.length && !state) return none(false);
  // Written just as its title is, it is that one.
  const its = namesIn(around.threads), exact = its.exactly(plain);
  if (!exact.length && TURNS.test(said)) return none(want.length > 0);
  // The ones that are called just that come before the ones that are called something like it.
  const just = exact.length ? exact : its.by(want, same), found = (just.length ? just : its.by(want, near)).filter((t) => !state || stands(t, state));
  // What is going on now is what people speak of. What is over counts when nothing else fits.
  const now = found.filter((t) => t.standing !== 'done' && t.standing !== 'error');
  const app = want.length > 0 && !exact.length && !NOUN.test(plain) && found.every((t) => { const own = words([t.title, t.project].join(' ')); return !want.some((w) => own.some((n) => same(w, n))); });
  return { threads: !state && now.length ? now : found, every: found, named: want.length > 0, sure: just.length > 0 && !app };
}
/** Whether words say which thread somebody means. How one stands is not enough for that: "stop asking me" is not for the one that asks. */
const points = (said: string) => IT.test(said.toLowerCase().trim()) || NOUN.test(said) || !words(said).filter((w) => !FILLER.has(w)).every((w) => STATE.some(([how]) => how.test(w)));
/** Whether what follows a "that" goes on saying who is meant: "the one that just failed", "the login one that is at work". ("Tell login that the tests failed" is a message.) */
const goesOn = (what: string) => /^(?:(?:just|already|still|also|only|always|never|not|now|recently|currently|\w+ly)\s+)*(?:is|are|was|were|has|had|does|did|(?:is|was|has|did|does)n't|broke|went|ran|got|hit|came|took|fell|hung|froze|stuck|sent|wrote|made|began|needs|wants|\w+(?:s|ed|ing))\b/i.test(what);
/** What begins like this is a sentence of its own. */
const OWN = /^(?:the|an?|this|that|these|those|my|your|our|its|their|his|her|it|i|we|you|they|he|she|there|all|no|some|any|every|nothing|everything|\d+)\b/i;
/**
 * The same where a message for it follows. "Tell me what Login has to say" asks this bot something, and what somebody writes who says
 * "tell login the page has to load" does not begin after that "to".
 */
function isWhom(said: string, those: Thread[]): boolean {
  if (/^(?:me|us)\b/i.test(said) || !points(said)) return false;
  if (IT.test(said.toLowerCase().trim()) || those.every((t) => ` ${words(t.title).join(' ')} `.includes(` ${words(said).join(' ')} `))) return true;
  // ("The one that is at work", "the agent for login": there these words belong to the name.)
  const rest = said.replace(new RegExp(`\\b(${NOUNS}|the),? (?:which|who|whose|that|for|about)\\b`, 'gi'), '$1');
  return !/\b(?:me|us|i|we|you|he|she|they|it|what|which|who|whose|how|why|whether|where)\b/i.test(rest) && !/\b(?:has|have|had|is|are|was|were|be|been|being|do|does|did|needs?|needing|a|an|the|and|or|of|in|on|at|from|by|into|with|for|about)$/i.test(rest)
    // ("Ask login for work to do" asks login for something.)
    && !/ (?:for|about) /i.test(rest);
}

// ---------- what is asked ----------

const POLITE = /^(?:(?:please|can you|could you|would you|will you|i want you to|i want to|i'd like you to|i would like you to|i need you to|go ahead and|let's|just|now|ok|okay|hey|hi|yo|so|and|then)[ ,]+)+/i;
const TAIL = /(?:[ ,]+(?:please|now|right now|for me|thanks|thank you|asap))+[.!?]*$/i;
const less = (s: string, what: RegExp) => { for (let was = ''; was !== s;) { was = s; s = s.replace(what, ''); } return s; };
/**
 * The same words on one line, with plain quotes: that is what the rules read. `at`: where each character of it was in what was
 * typed, so that a message goes on exactly as it was written, with its own spaces, lines and quotes. `breaks`: where a line of it began.
 */
function laid(typed: string): { line: string; at: number[]; breaks: number[] } {
  let line = '';
  const at: number[] = [], breaks: number[] = [];
  for (let i = 0; i < typed.length; i++) {
    const c = typed[i], gap = /\s/.test(c);
    if (gap && /[\n\r]/.test(c) && line && breaks.at(-1) !== line.trimEnd().length + 1) breaks.push(line.trimEnd().length + 1);
    if (gap && (!line || line.endsWith(' '))) continue;
    line += gap ? ' ' : /[‘’]/.test(c) ? "'" : /[“”]/.test(c) ? '"' : c;
    at.push(i);
  }
  return line.endsWith(' ') ? { line: line.slice(0, -1), at: at.slice(0, -1), breaks } : { line, at, breaks };
}

const ANYONE = "(?:who|what|which(?: ones?| agents?| threads?| sessions?)?|anyone|anybody|anything|(?:is|does|do) (?:anyone|anybody|anything|someone|somebody)|(?:is|are) there (?:anyone|anything|any(?: agents?| threads?)?)(?: that| who)?)(?:'s| is| are)?(?: currently| still)?";
const AGENTS = '(?:everyone|everybody|they|all of them|(?:all )?(?:my |the |our )?(?:agents?|threads?|sessions?))';
const LISTS: [RegExp, Kind][] = [
  [new RegExp(`^${ANYONE} (?:needs?|needing|waiting(?: for| on)?|stuck|blocked(?: on)?|asking(?: for)?)(?: (?:me|my (?:input|answers?|approval|attention|help)|(?:an? )?(?:input|answers?|approval)|to be approved))?$`), 'ask'],
  [/^(?:who|what) (?:do|should) i (?:need to |have to )?(?:answer|approve|look at|unblock)(?: first| next)?$/, 'ask'],
  [new RegExp(`^${ANYONE} (?:working|at work|busy|running|active)$`), 'work'],
  [new RegExp(`^${ANYONE} (?:queued|in line|next in line)$`), 'queued'],
  [new RegExp(`^(?:${ANYONE} (?:fail(?:ed|ing|s)?|broken|broke|crash(?:ed|ing)?|wrong|stopped by a problem)|(?:are there )?any (?:failures|errors|problems)|(?:did |has )?anything (?:fail(?:ed)?|break|broken|go(?:ne)? wrong)|what went wrong|where are the (?:failures|errors))$`), 'error'],
  [new RegExp(`^(?:${ANYONE} (?:finished|done|complete[d]?|ready)|what(?:'s| has| did)? ?${AGENTS}? ?(?:got(?:ten)? |get |been )?(?:finish(?:ed)?|done|completed))(?: today| lately| recently| so far)?$`), 'done'],
  [new RegExp(`^(?:status|update|overview|rundown|(?:give me |show me )?(?:a |an |the )?(?:status|update|overview|rundown|summary)(?: of (?:everything|${AGENTS}))?|what(?:'s| is) (?:going on|happening|up|new|the status|running(?: right)?)|what(?:'s| is| are) ${AGENTS} (?:doing|working on|up to)|how(?:'s| is| are) (?:it|everything|things|${AGENTS}) (?:going|doing|looking)|(?:what|which) (?:workflows?|agents?|threads?) (?:are|is) (?:being run|running|going on)|(?:show|list)(?: me)? (?:everything|everyone|${AGENTS}))$`), 'all'],
];

/** (What is "opened" without an "a" is there already: "open Codex in Orchard to see it".) */
const START = /^(?:(?:start|launch|begin|spin up|kick off)\s+(?:me\s+)?|(?:create|open|make)\s+(?:me\s+)?(?=(?:an?|another|new)\s))(?:an?\s+|another\s+)?(?:new\s+)?(.+?)\s+(?:in|on|for|inside)\s+(.+?)(\s+project)?\s*(?:\s(?:to|that|and have it|and tell it to|which should)\s+|[:,]\s*)(.+)$/i;
const NEW = /^(?:(?:agents?|threads?|sessions?|chats?|tasks?|ones?)\s*)?$/i;

/** The app that was named, or '' when any will do. Null: a name that is none of them. */
function starter(said: string, starters: string[]): string | null {
  const bare = said.replace(/\b(?:agent|thread|session|chat|task|one)s?\b/gi, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  if (NEW.test(said.trim()) || !bare) return '';
  const hits = starters.filter((s) => words(bare).every((w) => words(s).some((n) => same(w, n))));
  return hits.find((s) => s.toLowerCase() === bare) ?? (hits.length === 1 ? hits[0] : null);
}
/** The one project that is called that, with its "the" or without. `sure`: it is not only called something like it. */
const projectOf = (said: string, projects: string[]): { name: string; sure: boolean } | null => {
  const key = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''), short = said.replace(/^the\s+/i, ''), exact = projects.filter((p) => key(p) === key(said) || key(p) === key(short));
  if (exact.length) return exact.length === 1 ? { name: exact[0], sure: true } : null;
  const want = words(short), by = (is: (a: string, b: string) => boolean) => projects.filter((p) => { const has = words(p); return want.length > 0 && want.every((w) => w.length > 2 && has.some((n) => is(w, n))); });
  const just = by(same), those = just.length ? just : by(near);
  return those.length === 1 ? { name: those[0], sure: just.length > 0 } : null;
};

const OPEN = /^(?:open|show(?: me)?|go to|take me to|bring (?:me to|up)|pull up|jump to|switch to|find|where is|where's)\s+(.+)$/i;
/** Whether a command for the city was asked for: a word of it was said that is more than "show" or "make it", not in a question, and nothing was said against it. */
export const wasSaid = (command: string, said: string) => {
  const line = less(laid(said).line, POLITE), all = words(line);
  return !/^(?:is|are|was|were|do|does|did|has|have|had)\b|\b(?:who|what|when|where|why|how|which|not|no|never|without|stop|dont)\b|n't\b/i.test(line) && words(command).some((w) => !FILLER.has(w) && !/^(?:make|show|open|go|take|turn|set|view)$/.test(w) && all.some((s) => near(s, w)));
};

const VERBS = 'tell|ask|message|remind|ping|stop|cancel|halt|pause|kill|abort|interrupt';
/** Not in front of these: there it is a thing that is called like that ("the stop button", "the error message on the login page"). */
const THING = '(?!(?:buttons?|icons?|links?|keys?|signs?|signals?|states?|flows?|handlers?|events?|codes?|commands?|functions?|methods?|tokens?|requests?|dialogs?|boxes|box|screens?|pages?|on|in|at|of|for|from|is|are|was|were|when|where|that|which|with|without|and|or|to|as|by)\\b)';
/**
 * Where something for somebody else can begin in a message: "push, and tell the Gmail one to wait", "push and Gmail to wait". And
 * without anything in between: "push tell gmail to wait", as it is said aloud.
 */
const NEXT = new RegExp(`(?:[.;!?,]|\\s[-–—]|\\b(?:and|then|also|plus|but|or))\\s+(?:(?:and|then|also|please|but)\\s+)*(?=\\S)|\\s(?=(?:${VERBS})\\s${THING})`, 'gi');
const ORDER = /^(?:tell|ask|message|remind|ping|let|have|get|say to|reply to|send(?: a message)?(?: to)?|stop|cancel|halt|pause|kill|abort|interrupt|open|show(?: me)?|find|(?:go|switch|jump)(?: over| back)? to|take me to|bring (?:me to|up)|pull up)\s+(\S.*)$/i;
/** Somebody else is to be told something, also when nobody here is called that ("and tell Payments to deploy"). Not "and tell me when", and not "and ask the user to sign in", which is a part of most work. */
const OTHER = /^(?:tell|ask|message|remind|ping|notify)\s+(?!(?:me|us|it|them|him|her|(?:the |a |an |your |its |their |our |any |every |each |all )*(?:users?|people|person|browsers?|servers?|clients?|apis?|compiler|readers?|visitors?|customers?|callers?|models?|databases?|backend|frontend|apps?|sites?|pages?|system|admins?|maintainers?|authors?|git|npm|node|docker))\b)\S.{0,80}?(?::|,?\s(?:(?:not )?to|that|about|if|whether))\s/i;
/** Several at once, or one more: "and the others to wait", "and another in Harbor to test it", "and stop everything". */
const OTHERS = /^(?:everyone|everybody|all (?:of them|(?:the |my )?(?:others?|agents|threads|sessions))|the (?:others?|rest)|both|(?:another|one)(?: one| agent)? (?:in|on|for))\b/i;
const ALL = /^(?:tell|ask|message|remind|ping|stop|cancel|halt|pause|kill|abort|interrupt)\s+(?:every(?:one|body|thing)|all|them|the (?:others?|rest)|both)\b/i;

const SOME = '(?:\\d+|one|two|three|four|five|six|seven|eight|nine|ten|few)';
/** What goes on with a list that was cut off: "show me the rest", "more", "and the other seven?", "who else?". Without such a list it can mean anything. */
const REST = new RegExp(`^(?:(?:and|ok|okay|now|so) )?(?:(?:show|list|give|tell|name|read)(?: me)? |(?:what|who|how) about |(?:i )?(?:want|let me|see)(?: to)?(?: see)? )?`
  + `(?:(?:all )?(?:of )?the (?:rest|(?:remaining|others?)(?: ones| ${SOME})?)(?: of (?:them|it|the list))?|(?:(?:some|any|a|the) )?(?:${SOME} )?more(?: of them)?|(?:the )?next(?: ones| ${SOME})?|all(?: of them)?|everyone|everything|(?:who|what|anyone|anything) else)$`);

/** What a sentence most likely asks for. `part`: it is only looked at whether the end of one is an order by itself. */
function read(said: string, around: Around, part = false): Wish | null {
  const { line, at, breaks } = laid(said);
  /** What was asked, without the "please" in front of it. A message in it keeps its end: "now" can be a part of that. */
  const whole = less(line, POLITE), text = less(whole, TAIL);
  /** "Stop the login one?" may only ask something. "Can you stop the login one?" asks for it. */
  const maybe: { unsure?: true } = /\?["')]*$/.test(line) && !/\b(?:please|(?:can|could|would|will) you)\b/i.test(line.slice(0, line.length - whole.length)) ? { unsure: true } : {};
  /** The last so many characters of it, as they were typed. */
  const typed = (length: number) => said.slice(at[at.length - length]).trimEnd();
  const bare = text.replace(/[.!?]+$/, '').trim(), low = bare.toLowerCase();
  if (!low) return /^(?:hey|hi|yo|hello)\b/i.test(said.trim()) ? { do: 'hello' } : null;
  if (/^(?:hi|hey|yo|hello|good (?:morning|afternoon|evening)|hey there|hi there)$/.test(low)) return { do: 'hello' };
  if (/^(?:thanks?(?: you)?(?: so much)?|thx|ty|great|cool|nice|perfect|awesome|got it|good)$/.test(low)) return { do: 'thanks' };
  if (/^(?:help|what can (?:you|i) (?:do|say|ask)(?: here)?|what do you do|commands)$/.test(low)) return { do: 'help' };

  if (around.rest && !part && REST.test(low)) return { do: 'rest' };
  // A list of them, of everything or of one project or app.
  const list = (s: string) => (s.length < 200 ? LISTS.find(([is]) => is.test(s))?.[1] : undefined);
  const what = list(low), today = / today\b/.test(low) ? { today: true as const } : {};
  if (what) return { do: 'list', what, ...today };
  for (const cut of low.slice(0, 200).matchAll(/ (?:in|on|for|at|from)(?= )/g)) {
    const within = list(low.slice(0, cut.index)), of = low.slice(cut.index + cut[0].length + 1);
    const about = within && (projectOf(of, around.projects)?.name ?? (around.threads.some((t) => [t.app, t.inside].some((a) => a.toLowerCase() === of)) ? of : null));
    if (within && about) return { do: 'list', what: within, about, ...today };
  }

  /** As many as can still be told apart in a list. `sure`: that it is this one. (Of several you pick it yourself.) */
  const pick = (hit: Thread[], then: Then, sure = true): Wish | null => (hit.length === 1 ? onto(sure || then.do !== 'send' && then.do !== 'stop' ? then : { ...then, unsure: true }, hit[0].key) : hit.length > 1 && hit.length <= 8 ? { do: 'which', threads: hit.map((t) => t.key), then } : null);
  const one = (to: string, then: { do: 'open' | 'said' }) => { const { threads, guess } = fits(to, around); return pick(threads, guess ? { ...then, guess } : then); };

  // Stop. "Stop" alone is for whatever was just spoken of, and never for all of them.
  const stop = /^(?:stop|cancel|interrupt|halt|pause|kill|abort)(?:\s+(.+))?$/i.exec(bare);
  if (stop) {
    const to = stop[1] ?? 'it';
    if (/^(?:everything|everyone|all|all of (?:them|it)|(?:all )?(?:the |my )?(?:agents|threads|sessions|work)(?: that are (?:running|working))?)$/i.test(to)) return { do: 'stop', threads: around.threads.filter((t) => t.standing === 'work').map((t) => t.key), ...maybe };
    // "Stop asking me about Login" is said to this bot, and "stop login from pushing" is no stop. (But "Billing" can be a name.) "Stop working on Login" is most likely one.
    const doing = /^\w+ing\b/i.exec(to)?.[0].toLowerCase(), does = !!doing && !around.threads.some((t) => words(`${t.title} ${t.project}`).includes(doing)), it = does ? /^(?:working on|running)\s+(\S.*)$/i.exec(to)?.[1] ?? '' : to;
    if (!points(it) || /\bfrom\s+\w+ing\b/i.test(it)) return null;
    const { every, sure } = fits(it, around), on = every.filter((t) => t.standing !== 'done' && t.standing !== 'error');
    return pick(on.length ? on : every, { do: 'stop', ...maybe }, sure && !does);
  }

  /** Whether a part of a message is for somebody else. Then it takes more than rules to say which. */
  const two = (text: string) => {
    if (part) return false;
    const is = (name: string) => points(name) && fits(name.replace(/\b(?:not|never)\b/gi, ' '), { threads: around.threads, about: [] }).threads.length > 0, before = line.length - text.length;
    const starts = [...[...text.matchAll(NEXT)].map((m) => ({ from: m.index + m[0].length, anew: /^[.;!?]/.test(m[0]) })), ...breaks.filter((n) => n > before).map((n) => ({ from: n - before, anew: true }))];
    return starts.some(({ from, anew }) => {
      // (Up to the end of that sentence, and no more of it than says who is meant.)
      const next = Math.min(from + 300, ...breaks.map((n) => n - before - 1).filter((n) => n > from)), rest = /^.*?(?:[.;!?](?=\s|$)|$)/.exec(text.slice(from, next))![0], name = /^(.{1,80}?)(?::|,?\s(?:to|should|must))(?:\s|$)/i.exec(rest)?.[1], after = ORDER.exec(rest)?.[1].split(' ', 5) ?? [];
      if (name && (OTHERS.test(name) || is(name)) || ALL.test(rest) || OTHER.test(rest) || after.some((_, n) => is(after.slice(0, n + 1).join(' ')))) return true;
      const wish = START.test(rest) || anew ? read(rest, { ...around, about: [] }, true) : null;
      return !!wish && ('thread' in wish || 'threads' in wish || wish.do === 'start' || wish.do === 'list');
    });
  };

  // Something new, in a project that is known. (Before "open", which it can begin with.)
  const start = START.exec(whole);
  if (start) {
    // ("In the Shop project" is in Shop, unless there is one that is called "Shop Project".)
    const [, what, where, itself, task] = start, app = starter(what, around.starters), long = itself ? projectOf(where + itself, around.projects) : null, short = projectOf(where, around.projects);
    const project = long && short && long.name !== short.name && long.name !== where + itself ? { ...long, sure: false } : long ?? short;
    if (app !== null && project) return two(task) ? null : { do: 'start', app, project: project.name, text: typed(task.length), ...(project.sure ? {} : { unsure: true }), ...maybe };
  }

  /** A message is all that is typed after the name, word for word. The one it is for can be over: most are told what is next when they are done. */
  const message = ({ every, sure }: Pick<ReturnType<typeof fits>, 'every' | 'sure'>, text: string, unsure = false): Wish | null => (two(text) ? null : pick(every, { do: 'send', text: typed(text.length), ...(unsure ? { unsure: true } : {}) }, sure));
  // It begins after the first "to" that is not a part of the title ("Upgrade to Node 24"). (To "get" something to load is not always to tell somebody.)
  const send = /^(tell|ask|message|remind|ping|let|get|say to|send(?: a message)? to|reply to|answer)\s+(.+)$/i.exec(whole);
  if (send) {
    const [, how, rest] = send, get = /^get$/i.test(how), by = get ? /to/i : /^let$/i.test(how) ? /know/i : /./, cuts = [...rest.matchAll(/\s*(?::|,?\s(?:to|that|know(?: that)?))\s+/gi)].filter(({ 0: c, index }) => by.test(c) && index < 200);
    for (const [n, cut] of cuts.entries()) {
      const to = rest.slice(0, cut.index), what = rest.slice(cut.index + cut[0].length), whom = fits(to, around);
      const across = `${words(to).at(-1)} ${words(cut[0]).join(' ')} ${words(what)[0]}`, that = /that/i.test(cut[0]) && !/know/i.test(cut[0]);
      // "Tell the one that just failed to retry": the message begins after the next "to". And of "the one that failed to build to retry" nobody can say after which.
      const later = cuts.slice(n + 1).some(([c]) => /to|:/i.test(c)), nameless = words(to).every((w) => FILLER.has(w));
      // ("Tell Login that tests failed to load": a whole name ends right there, and everything behind it is the message. Not "Login that failed", and not "the login one that".)
      const whole = whom.every.length > 0 && whom.every.every((t) => isName(to, t) || isAll(to, t)) && !ONE.test(to) && !STATE.some(([how]) => how.test(/^(?:(?:just|already|still|now|currently|is|are|was|were|has|had|been) )*(\w*)/i.exec(what)![1].toLowerCase()));
      if (that && !(whole && later) && goesOn(what)) { if (later) continue; if (nameless || !/\s/.test(what)) return null; }
      if (/\b(?:that|who|which|whose)\b/i.test(to) && later && !IT.test(to.toLowerCase())) return null;
      if (!what || !whom.every.length || whom.every.some((t) => ` ${words(t.title).join(' ')} `.includes(` ${across} `))) continue;
      // ("Let login know when gmail is done" is not for login now.)
      if (!isWhom(to, whom.every) || /know/i.test(cut[0]) && /^(?:what|which|who|whose|how|why|when|whenever|where|whether|if|once|as soon as|after|before|until|about|of)\b/i.test(what)) return null;
      // It is this "to", also when more than one fits what is before it: a later one is a part of the message.
      return message(whom, what, get || that && nameless && !OWN.test(what));
    }
    return null;
  }

  // The last thing one of them said.
  const last = /^(?:what (?:did|does|has|is|was) (.+?) (?:say|said|write|written|need|want|waiting for|asking(?: for)?|answer(?:ed)?|the last thing .+ said)|(?:show|read)(?: me)? (?:the )?(?:last|latest) (?:message|words|answer|reply) (?:from|of|in) (.+))$/i.exec(bare);
  if (last) return one(last[1] ?? last[2], { do: 'said' });

  const open = OPEN.exec(bare);
  if (open) return one(open[1], { do: 'open' });

  // "Have the login one push": it begins after the name. Where the name ends can be unclear ("have login fix the header"), and then it is not for these rules.
  if (/^have /i.test(whole)) {
    const all = whole.split(' ').slice(1), upTo = (n: number) => fits(all.slice(0, n).join(' '), around);
    let n = 1;
    while (n < Math.min(all.length, 20) && !upTo(n).threads.length && !upTo(n).named) n++;
    while (/^(?:one|thread|agent|guy|session|chat)$/i.test(all[n] ?? '')) n++;
    return n < all.length && points(all.slice(0, n).join(' ')) && !fits(all[n], around).threads.length ? message(upTo(n), all.slice(n).join(' '), true) : null;
  }
  // "Login: push". (Not "Note: the login page is broken".)
  const called = /^([^:]{2,80}):\s+(.+)$/.exec(whole);
  if (called) return points(called[1]) && !/^(?:notes?|fyi|btw|to ?do|p\.? ?s\.?|reminder|question|idea|bug|issue|problem|warning|heads up|update|also)$/i.test(called[1]) ? message(fits(called[1], around), called[2], true) : null;

  // Only its name, or a pick among the ones that were asked about.
  const picked = words(bare).length <= 12 ? fits(bare, around) : null;
  if (picked?.named && picked.threads.length === 1 && (picked.threads[0].title.toLowerCase() === low || around.about.length > 1 && around.about.includes(picked.threads[0].key))) return { do: 'open', thread: picked.threads[0].key };
  return null;
}

// ---------- what is done at once ----------

/** Words that say how something stands, or that go on after a name: "Login tests failed to deploy", "the login one that broke". No name that is taken at once has them in it. */
const GOES_ON = /^(?:is|are|was|were|be|been|being|has|have|had|do|does|did|can|could|will|would|should|must|that|who|which|whose|what|when|where|why|how|if|to|not|never|no|and|or|but|just|already|still|now)$/;
/** "The login one", "the Harbor agent". */
const ONE = new RegExp(`\\s(?:${NOUNS})$`, 'i');
/** The ones of these that can be stopped by that. ("The build job" can be the build itself.) */
const AGENT = /\s(?:ones?|threads?|agents?|sessions?|chats?|guy)$/i;
/**
 * Whether this can be nothing but a name of this thread: words of its title or of its project, one after the other as they stand there. ("Signup notifications" is no
 * name of "Fix notifications" in Signup.) `loose`: they are only like them. That is enough where you pick the one yourself after that.
 */
function isName(said: string, t: Thread, loose = false): boolean {
  const all = words(said.replace(/^the\s+/i, '').replace(ONE, '')), names = [t.title, t.project].map(words);
  return all.some((w) => !FILLER.has(w)) && !all.some((w) => GOES_ON.test(w) || STATE.some(([how]) => how.test(w))) && (names.some((its) => ` ${its.join(' ')} `.includes(` ${all.join(' ')} `)) || loose && all.every((w) => names.flat().some((n) => near(w, n))));
}
/** What stands in a title before its first mark: "Prices page" in "Prices page: the table of plans". */
const front = (title: string) => title.split(/[:(|–—]| - /)[0];
/**
 * Whether a name is over where it ends: one word of it, all of it or its end, or with a "one" or "agent" behind it. Other parts of several words can go on with what
 * is said of something else: "Tell Login tests take forever to run", where one is called "Login tests take forever on CI". And so can any that begins with all
 * of what another one is called ("Login"), or its own project, with two words or more behind that: there can be somebody and what they do.
 */
function isClosed(said: string, t: Thread, others: Thread[]): boolean {
  const all = words(said.replace(/^the\s+/i, '')).join(' '), called = (x: Thread) => [x.title, x.project, front(x.title)].map((name) => words(name).join(' ')).filter(Boolean);
  if (ONE.test(` ${said}`) || !all.includes(' ')) return true;
  return called(t).some((name) => ` ${name}`.endsWith(` ${all}`)) && !others.some((x) => called(x).some((name) => all.startsWith(`${name} `) && (x.key !== t.key || all.slice(name.length + 1).includes(' '))));
}
/** Every word is one of what this thread is called by, or says nothing by itself: "the Login agent in Shop". */
const isAll = (said: string, t: Thread) => { const its = namesOf(t); return !STATE.some(([how]) => words(said).some((w) => how.test(w))) && words(said).every((w) => FILLER.has(w) || its.some((n) => near(w, n))); };
/**
 * Words that go on with a "to". Behind a name they begin what is said, also when they are in a title: "Tell Login tests fail to deploy", "Login page unable to load",
 * "Login redirect to the start is broken", "time to push".
 */
const GOES_TO = new RegExp(`^(?:${[
  'afford|agree|aim|appear|appl(?:y|ies|ied)|arrang|ask|attempt|begin|began|begun|begg?|call|car(?:e|ed)|ceas|choos|chos|claim|clos|com|came|connect|continu|contribut|convert|cop(?:y|ies|ied)|dar|decid|declin|default|deliver|demand|deploy|deserv',
  'elect|expect|export|fail|forg[eo]t|forward|get|got|go|goes|gone|went|hand|happen|hat(?:e|ed)|help|hesitat|hop(?:e|ed|ing)|import|inten[dt]|kept|keep|lead|led|learn|left|lik(?:e|ed)|link|listen|log|long|look|lov(?:e|ed)|manag|map|mean|meant|merg|migrat|mov|need|neglect|offer|open|opt|ought',
  'pass|plan|point|post|prefer|prepar|pretend|proceed|promis|publish|push|react|redirect|refer|refus|regret|relat|releas|rememb|reply|repli|report|request|requir|resolv|respon[ds]|return|revert|roll|rout|sav|schedul|seek|seem|send|sent|set|ship|start|stick|stop|stream|strugg|subscrib|suppos|switch|sync',
  'talk|tend|threaten|tr(?:y|ies|ied)|turn|upload|updat|upgrad|us(?:e|ed)|volunteer|vot|vow|wait|want|warn|wish|work|writ|wrote|allow|caus|chang|enabl|forc|forbid|instruct|invit|order|permit|told|tell|urg',
  'able|unable|about|access|according|afraid|anxious|answer|apt|back|bad|best|better|bound|careful|certain|chance|close|connection|content|dangerous|decision|determined|difficult|down|due|eager|easy|effort|eligible|enough|equal|failure|fast|fine|first|fit|free|fun|glad|gonna|good|great',
  'happy|hard|hesitant|impossible|in|inability|ability|inclined|keen|key|last|late|liable|likely|lucky|migration|necessary|new|next|nice|off|ok|okay|on|out|over|permission|possible|proud|quick|ready|reason|reluctant|response|right|safe|similar|simple|slow|solution|sorry|sure|thanks|time|tough|unlikely|unsafe|unwilling|up|way|welcome|willing|wrong',
].join('|')})(?:e?s|e?d|ing|e)?$`, 'i');
/** What an agent is told to do begins with one of these. Anything else behind a "to" can be a place or a name: "Tell it to Login, please", "back to the header". */
const DOES = new RegExp(`^(?:(?:please|also|just|now|then|first|only|simply|quickly|briefly|carefully|really|not|re|double)[ -]+)*(?:${[
  'add|adjust|align|analy[sz]e|answer|append|apply|approve|archive|ask|assign|attach|audit|automate|avoid|be|begin|block|book|bring|browse|build|bump|bundle|buy|calculate|call|cancel|capture|cent(?:er|re)|change|check|choose|clarify|clean|clear|click|clone|close|collapse|collect|colou?r|combine|come|commit|compare|compile|complete|compress',
  'compute|configure|confirm|connect|consider|continue|convert|copy|correct|count|cover|crawl|create|crop|cut|debug|decide|decrease|define|delete|deploy|describe|design|detect|determine|develop|disable|discard|discuss|display|do|document|download|draft|draw|drop|duplicate|edit|e-?mail|enable|end|enlarge|ensure|enter|estimate|evaluate|examine|exclude|execute|exit|expand|explain|explore|export|expose|extend|extract',
  'fetch|figure|fill|filter|finali[sz]e|find|finish|fix|flag|focus|follow|force|forget|format|freeze|gather|generate|get|give|go|group|handle|have|help|hide|highlight|hold|hook|identify|ignore|implement|import|improve|include|increase|index|inform|initiali[sz]e|insert|inspect|install|integrate|introduce|investigate|invite|issue|join|jump|keep|kill|land|launch|lay|learn|leave|let|limit|link|lint|list|listen|load|locate|lock|log|look|lower',
  'maintain|make|manage|map|mark|match|measure|merge|message|migrate|minify|minimi[sz]e|mirror|mock|modify|monitor|move|mute|name|navigate|normali[sz]e|note|notify|open|optimi[sz]e|order|organi[sz]e|outline|output|override|package|paint|parse|pass|paste|patch|pause|perform|persist|pick|pin|ping|place|plan|play|point|polish|populate|post|prefer|prefix|prepare|present|preserve|preview|print|prioriti[sz]e|proceed|process|produce|profile|prompt|proofread|propose|protect|prototype|prove|provide|prune|publish|pull|purge|push|put',
  'query|quit|quote|raise|rank|read|rebase|reboot|rebuild|recheck|recommend|reconsider|record|recover|redeploy|redesign|redirect|redo|reduce|refactor|refer|refine|refresh|register|reindex|reinstall|release|reload|remember|remind|remove|rename|render|reopen|reorder|repair|repeat|rephrase|replace|reply|report|reproduce|request|rerun|research|reset|resend|resi[sz]e|resolve|respond|restart|restore|restructure|resume|retest|retry|return|reuse|revert|review|revise|rework|rewrite|roll|rotate|round|run',
  'save|scaffold|scale|scan|schedule|scrape|scroll|search|secure|see|seed|select|send|separate|serve|set|setup|share|ship|shorten|show|shrink|sign|simplify|skip|sleep|slow|solve|sort|speed|spell|spin|split|stage|standardi[sz]e|start|stash|stay|step|stick|stop|store|strip|structure|study|style|submit|subscribe|suggest|summari[sz]e|support|suppress|surface|swap|switch|sync|tag|take|talk|target|tell|test|think|throw|tidy|tighten|time|toggle|touch|track|transform|translate|treat|trigger|trim|try|tune|turn|type',
  'unblock|undo|unify|uninstall|unlock|unzip|update|upgrade|upload|use|validate|verify|view|visit|vote|wait|wake|walk|warn|wash|watch|widen|wipe|wire|work|wrap|write|zip|zoom',
  'benchmark|break|carry|catch|comment|cycle|deal|dig|escape|experiment|feed|fork|grab|guess|hit|inline|iterate|lead|lighten|look|loop|mention|mind|nest|pack|pair|pay|peek|poll|pop|press|probe|reach|regroup|rely|reply|rest|reverse|sample|say|score|shift|sketch|slice|spot|squash|sum|swipe|tackle|teach|tweak|uncomment|unpin|unpublish|vary|weigh',
  'npm|npx|pnpm|yarn|bun|deno|node|python3?|pip|uv|git|gh|cargo|docker|kubectl|pytest|curl|brew|vercel',
].join('|')})\\b`, 'i');
/** What takes back what was said before it, at the end: "deploy, cancel that", "deploy not now", "push no wait". (Not "stop and wait".) */
const BACK = new RegExp(`\\S[\\s,]+(?!(?<=\\b(?:and|then)\\s)wait\\b)(?:${[
  '(?:cancel|stop|abort|undo|scratch|strike|skip|ignore|forget|disregard|delete|drop|leave|kill|halt|scrap|withdraw|revoke|belay|pause)(?:\\s+(?:that|this|it|all(?: of (?:that|it))?|everything|(?:the |my )?last (?:one|part|bit|message|thing)|what i (?:just )?said))?',
  '(?:no|nope|nah|wait|hold (?:on|off|up|it|that)|hang on|never ?mind|nvm|not (?:now|yet|today|really|that|this|him|her|it|quite|sure)(?: one)?|(?:just )?kidding|jk|joking|oh no|oops|whoops|my (?:bad|mistake)|(?:the )?wrong (?:one|thread|agent|chat|session|project|person)|maybe|perhaps|or not|if you (?:can|want|like)|later|some other time|another time|tomorrow|make (?:that|it) \\S+(?: \\S+)?)',
].join('|')})[.!?\\s]*$`, 'i');
/** One more order in a message ("and stop the Payments one", "and Payments to deploy"), or something that takes this one back ("but don't send it until I say so", ", wait, no"). Known by its words alone, whoever there is. */
const MORE = new RegExp([
  `(?:[.;!?,:]|\\b(?:and|then|also|plus|or|while))\\s+(?:(?:and|then|also|please|now|just|first)\\s+)*(?:${VERBS}|notify|let|say|send|reply|answer|start|launch|begin|spin up|kick off|open|show|switch|go|jump|take|bring|pull up|have|get|every(?:one|body|thing)|all|both|(?:the )?(?:others?|rest)|another|one)\\b`,
  `\\s(?:${VERBS})\\s${THING}`,
  '(?:,|\\b(?:and|then|or))\\s+\\S+(?:\\s\\S+)?\\s(?:to|should|must)\\s(?!(?:the|an?|my|your|our|its|their|this|that|these|those|it|them|me|us|be)\\b)',
  "\\b(?:but|instead|actually|unless|until|till|never ?mind|hold on|hang on|not yet|second thoughts?|i mean|or rather|sorry|oops)\\b", '\\S\\s+(?:scratch|forget|ignore|disregard|strike)\\b', '\\b(?:take|took) (?:it|that|this|all of (?:it|that)) (?:all )?back\\b(?!\\s+(?:to|into|in|from)\\b)',
  '\\b(?:or|yet|maybe|perhaps|hold (?:on|off|up|it|that)|not (?:right |just )?(?:now|yet)|cancel (?:that|it|this)|too (?:risky|early|late|soon))\\b', "\\b(?:when|once|after|before|if) (?:i|you|we)\\b", "\\b(?:do not|don't|dont|never)\\b", ",\\s*(?:wait|no|nope|not|stop)\\b", '\\b(?:wait|no),? (?:no|wait)\\b',
].join('|'), 'i');
/** Words of courtesy at the end, and ones like "too". "Tell it to Login as well" is for Login. */
const COURTESY = /(?:[ ,]+(?:please|too|also|as well|instead|now|right now|again|then|thanks|thank you|asap|for me|right away|immediately|first))+[.!?]*$/i;
/** Without brackets and quotes: "deploy (cancel that)". */
const unwrapped = (line: string) => line.replace(/[()[\]"]+/g, ' ').replace(/\s+/g, ' ').trim();
/** Whether a message is one thing for one agent: one sentence in one line, not long, with nothing in it that can be for somebody else or takes it back. */
function isOne(typed: string): boolean {
  const { line } = laid(typed), open = unwrapped(line);
  return typed.length <= 300 && !/[\n\r]/.test(typed) && !/[.!?;:…]["')\]]*\s+\S|[—–]|\s--?\s/.test(line) && ![MORE, BACK].some((is) => [line, open, less(open, COURTESY)].some((s) => is.test(s)));
}
/** Whether somebody else is named at its end: "push, and Gmail", "push or the roles one", "push, not Gmail". ("And push" is a part of it, also when a thread is called "Push notifications".) */
const forMore = (typed: string, all: Thread[]) => { const end = /[\s,](?:(?:and|or|also|plus|rather|not|no|nor|like)\s+)+((?:the\s+)?\S+(?:\s\S+){0,3})$/i.exec(less(unwrapped(laid(typed).line), COURTESY).replace(/[.!?']+$/, ''))?.[1]; return !!end && !DOES.test(end) && all.some((t) => isName(end, t)); };
/**
 * Whether a sentence is a short order that can mean nothing but this. Only that is done at once: "tell (or ask, message, remind, ping) NAME to X", "tell NAME: X",
 * "tell NAME that the ...", "let NAME know X", "reply to NAME: X", "stop the NAME one" and "start APP in PROJECT to X". A name as it stands in the title, or "it", and X
 * behind a "to" begins with something an agent does.
 */
function isPlain(said: string, around: Around, wish: Wish): boolean {
  const { line } = laid(said), whole = less(line, POLITE), bare = less(whole, TAIL).replace(/[.!?]+$/, '').trim(), then = wish.do === 'which' ? wish.then : wish;
  const those = around.threads.filter((t) => ('threads' in wish ? wish.threads : 'thread' in wish ? [wish.thread] : []).includes(t.key));
  /** "It" is what was just spoken of. (Of several that fit you pick it yourself.) */
  const isIt = (name: string) => /^(?:it|him|her|them|(?:this|that) one)$/i.test(name), who = (name: string) => isIt(name) || those.length > 0 && those.every((t) => isName(name, t, wish.do === 'which'));
  // "Tell Login to deploy?" only asks. "Can you tell Login to deploy?" does not, and "Ask Login: is it done?" asks that one.
  if (/\?["')]*$/.test(whole) && !/^ask\b/i.test(whole) && !/\b(?:please|(?:can|could|would|will) you)\b/i.test(line.slice(0, line.length - whole.length))) return !['send', 'stop', 'start'].includes(then.do);
  // ("Stop notifications" and "stop Login" can be about the thing itself. Several at once are always asked about, and of several that fit you pick it yourself.)
  if (then.do === 'stop') { const to = /^\w+\s+(.+)$/.exec(bare)?.[1] ?? ''; return wish.do === 'which' || those.length !== 1 || (to.toLowerCase() === 'it' || AGENT.test(` ${to}`) && who(to)); }
  if (then.do === 'send') {
    const head = whole.slice(0, whole.length - laid(then.text).line.length);
    // (What follows a "that" can go on with the name: "login that broke", "the one that I stopped to retry". Not when a sentence of its own begins there.)
    const says = /^tell\s+(.+?)\sthat\s+$/i.exec(head)?.[1], own = !!says && !ONE.test(` ${says}`) && OWN.test(then.text) && !/\sto\s/i.test(then.text) ? says : undefined;
    const orders = /^(?:tell|ask|message|remind|ping)\s+(.+?)\sto\s+$/i.exec(head)?.[1], order = orders && DOES.test(laid(then.text).line) && !(!isIt(orders) && !ONE.test(` ${orders}`) && (GOES_TO.test(words(orders).at(-1) ?? '') || wish.do !== 'which' && !those.every((t) => isClosed(orders, t, around.threads)))) ? orders : undefined;
    const named = own ?? order ?? (/^(?:tell|ask|message|remind|ping)\s+(.+?):\s+$/i.exec(head) ?? /^let\s+(.+?)\sknow(?: that)?:?\s+$/i.exec(head) ?? /^(?:(?:say|send(?: a message)?|reply) to|answer)\s+(.+?):\s+$/i.exec(head))?.[1];
    // ("Tell it to Login, please" is for Login. "Tell it to push" is an order, also where one is called "Push notifications".)
    const said = less(then.text, COURTESY), name = words(said.replace(/^the\s+/i, '').replace(ONE, '')).join(' '), names = [...around.projects, ...around.starters, ...around.threads.flatMap((t) => [t.title, t.app, t.inside])];
    const other = !!named && isIt(named) && (names.some((one) => words(one).join(' ') === name) || (!DOES.test(said) || name.includes(' ')) && around.threads.some((t) => isName(said, t)));
    return !!named && !other && who(named) && isOne(then.text) && !forMore(then.text, around.threads);
  }
  if (wish.do === 'start') {
    const head = whole.slice(0, whole.length - laid(wish.text).line.length), [, , said = '', itself = ''] = START.exec(whole) ?? [], where = said.replace(/^the\s+/i, ''), key = (s: string) => words(s).join('');
    // ("In Shop Project" is not Shop where there is a Shop Project API.)
    return (/:\s+$/.test(head) || /\sto\s+$/i.test(head) && DOES.test(laid(wish.text).line)) && [said, said + itself, where, where + itself].some((s) => key(s) === key(wish.project)) && !(itself && around.projects.some((p) => p !== wish.project && words(where + itself).every((w) => words(p).includes(w)))) && isOne(wish.text) && !forMore(wish.text, around.threads);
  }
  return true;
}
/** What a sentence to the bot asks for. Null: these rules do not know. */
export function wishOf(said: string, around: Around): Wish | null {
  const wish = read(said, around);
  if (!wish || isPlain(said, around, wish)) return wish;
  return wish.do === 'which' ? { ...wish, then: { ...wish.then, unsure: true } as Then } : { ...wish, unsure: true } as Wish;
}
