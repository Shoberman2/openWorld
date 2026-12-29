// Operations and the city are one thing: Operations runs the businesses on this computer, and the city is where you see that.
// A business is a building, its seven teams are the floors, a piece of work is somebody at a desk. Only the server asks Operations
//  (server/studio.ts, on 127.0.0.1). What is in here is all that a page ever gets of it.

/** The teams every business has, as Operations names them, from the top floor down. */
export const TEAMS = ['product', 'engineering', 'sales', 'marketing', 'finance', 'support', 'operations'] as const;
export type Team = (typeof TEAMS)[number];
export const TEAM_NAMES: Record<Team, string> = {
  product: 'Product', engineering: 'Engineering', sales: 'Sales', marketing: 'Marketing', finance: 'Finance', support: 'Support', operations: 'Operations',
};
export const isTeam = (x: unknown): x is Team => TEAMS.includes(x as Team);

/** How a piece of work stands, and the one word for it in every Operations app. */
export type StudioState = 'running' | 'needs_you' | 'failed' | 'queued' | 'done';
export const STATE_WORDS: Record<StudioState, string> = { running: 'Working', needs_you: 'Needs you', failed: 'Failed', queued: 'Next', done: 'Done' };
/** What is to be looked at first. */
export const STATE_RANK: Record<StudioState, number> = { needs_you: 0, failed: 1, running: 2, queued: 3, done: 4 };

/** Operations is one of its own businesses, under this id. In the city that one is the headquarters. */
export const ITSELF = 'local-operations';

export type Tier = 'core' | 'active' | 'internal' | 'maintain' | 'parked';
export interface StudioBusiness {
  /** "bakery" */
  id: string;
  /** "Bakery", without what Operations writes in brackets behind it. */
  name: string;
  /** The id of the company it belongs to. */
  company: string;
  /** How much it matters now: the more, the taller its building. */
  tier: Tier;
  paused: boolean;
  /** What it is, in one line. */
  about: string | null;
  /** A rule that holds something back there. */
  hold: string | null;
  /** Its public page. */
  site: string | null;
  /** "owner/name" on GitHub: which building in the city is its own. */
  repo: string | null;
  counts: Record<StudioState, number>;
}

/** One piece of work, in the words Operations has for it. Those are written for people: no path, no id and no customer is in them. */
export interface StudioWork {
  id: string;
  /** null: of Operations itself. */
  business: string | null;
  team: Team;
  title: string;
  state: StudioState;
  /** Who is on it: an AI agent, plain code, or you. */
  by: 'agent' | 'code' | 'you';
  /** The model or the app, when an agent is on it. */
  who: string | null;
  /** When it began, or was asked. */
  since: string | null;
  ended: string | null;
  /** The one thing worth knowing: what came of it, why it failed, what it waits for. */
  note: string | null;
  /** The chat it runs in, when that is one the city sees as well (LocalIdeRun.threadId): both are one agent. */
  thread: string | null;
  /** The question it waits for (StudioAsk.id). */
  ask: string | null;
  /** Only of what is no work of Operations itself (a change that was saved, a version that went live, messages a bot carried): there is no page of it there, and more about it is here. */
  link?: string;
}
/** It is something that another program did, and Operations only knows of it (server/studio-acts.ts). */
export const isAct = (work: { id: string }) => work.id.startsWith('act-');

/** A question that waits for you. It is read and answered in Operations, so a page gets no more of it than what it shows: what it is called. */
export interface StudioAsk {
  id: string;
  business: string | null;
  work: string | null;
  title: string;
  askedAt: string;
  /** It has to be answered by then. */
  until: string | null;
  /** It starts the next work of a business. Several of these are one thing to do in Operations, and count as one (`together`). */
  starts?: true;
}
/** How many things wait for you, when `n` do and `starts` of them only start the next work of a business each. */
export const together = (n: number, starts: number) => n - Math.max(0, starts - 1);
/** That one thing: its key where a question has "ask <id>", and what it asks. */
export const STARTS = 'starts all';
export const startsTitle = (n: number) => `Start the next work on ${n} businesses?`;

export interface StudioFeed {
  /** 'off': Operations is not on this computer. 'away': it is, and does not answer right now (the rest is what was last known). */
  state: 'on' | 'away' | 'off';
  /** This page may give orders for you in the talk, and open Operations signed in: it is OpenWorld's own window. Any other page only looks. */
  yours: boolean;
  businesses: StudioBusiness[];
  /** What runs, waits, failed or comes next, and what was done in the last day. */
  work: StudioWork[];
  asks: StudioAsk[];
  /** When this was so. */
  at: string;
}
export const NO_STUDIO: StudioFeed = { state: 'off', yours: false, businesses: [], work: [], asks: [], at: '' };

/** One line of the Operations bot, as the server has it for the talk in the city (shared/botMind.ts). */
export interface StudioLine {
  id: string;
  from: 'you' | 'studio';
  at: string | null;
  text: string;
  /** What it did. */
  did: string[];
  /** What it does only when you press this: `n` goes back with the number of the line. `say`: an answer to pick, in your words. */
  buttons: { n: number; label: string; say?: string; open?: StudioPlace }[];
  work: { id: string; title: string }[];
  /** Where it takes you. */
  open: StudioPlace | null;
  /** It offers something, and not all of its words can be shown here as they were said. So there is no button for that. */
  there?: true;
}
/** Something Operations can show, and the city as well. */
export interface StudioPlace { business?: string; work?: string; ask?: string; page?: string }

// ---------- REST, for pages on this computer only. Nothing of it while private projects are hidden. ----------
// GET  /api/studio                      -> StudioFeed
// From OpenWorld's own window only (StudioFeed.yours), else 403:
// POST /api/studio/open {place, app: 'ops' | 'mail'}  -> { ok, say }     (a page of Operations itself, signed in)
// POST /api/bot, /api/bot/press                       the talk (shared/bot.ts): from this window it is passed on to Operations
// Live: {type:'studio:changed'} over /ws. The page reads it again then.

/** The page of a piece of work, of a question or of a business in Operations itself. */
export const studioLink = ({ business, work, ask }: StudioPlace, port = 4477) =>
  `http://127.0.0.1:${port}/${work ? `?work=${encodeURIComponent(work)}` : ask ? `?ask=${encodeURIComponent(ask)}` : business ? `p/${encodeURIComponent(business)}` : ''}`;

/** "Bakery (Bread Finder)" is "Bakery". */
export const niceName = (name: string) => name.replace(/\s*\([^()]*\)\s*$/, '').trim() || name;
/** The ones that are always in view. The others are parked: they come into view when something happens there. */
export const LIVELY: ReadonlySet<Tier> = new Set<Tier>(['core', 'active', 'internal']);
export const lively = (b: StudioBusiness) => LIVELY.has(b.tier) || b.counts.running + b.counts.needs_you + b.counts.failed + b.counts.queued > 0;
/** The one dot of a business: what needs you comes first, then what failed, then what runs. '' when it is quiet there. */
export const standsAt = (n: Partial<Record<StudioState, number>>): StudioState | '' => (n.needs_you ? 'needs_you' : n.failed ? 'failed' : n.running ? 'running' : '');
/** "2 need you, 1 failed, 3 working". '' when there is none of that. */
export function standWords(n: Partial<Record<StudioState, number>>): string {
  const { needs_you: ask = 0, failed = 0, running = 0 } = n;
  return [ask ? `${ask} ${ask === 1 ? 'needs' : 'need'} you` : '', failed ? `${failed} failed` : '', running ? `${running} working` : ''].filter(Boolean).join(', ');
}

/**
 * The team a session most likely belongs to, by the words of its title. Only where nobody said: Operations names the team of its
 * own work. A coding agent with a title that says nothing of it is in Engineering.
 */
export function teamOf(title: string): Team {
  const words = title.toLowerCase().replace(/[_-]+/g, ' ');
  return (GUESS.find(([, kind]) => kind.test(words))?.[0]) ?? 'engineering';
}
const GUESS: [Team, RegExp][] = [
  ['finance', /\b(?:finances?|invoices?|budgets?|billing|bookkeeping|revenue|payroll|costs?|taxes|stripe payouts?)\b/],
  ['support', /\b(?:support tickets?|customer (?:issues?|problems?|questions?)|complaints?|refunds?|help ?desk)\b/],
  ['sales', /\b(?:sales|leads?|crm|outreach|prospects?|cold (?:calls?|emails?)|pipeline|demo calls?|booked calls?|campaign (?:recipients?|check))\b/],
  ['marketing', /\b(?:marketing|social|linkedin|instagram|tiktok|seo|newsletter|ads?|launch post|brand|copywriting|blog|tweets?|x post|landing copy)\b/],
  ['engineering', /\b(?:code|bugs?|tests?|ci|fix(?:es|ed|ing)?|build|debug|deploy|refactor|pr|pull request|implement(?:ation)?|api|server|crash|release)\b/],
  ['product', /\b(?:design|redesign|mockups?|prototype|user research|interviews?|roadmap|spec|wireframes?|onboarding flow|ux|ui)\b/],
  ['operations', /\b(?:operations|audit|schedul(?:e|es|ing)|automations?|workflows?|ops|handoffs?|backups?|clean ?up|report)\b/],
];
