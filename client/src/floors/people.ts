// Who works in a building and what is said of them: the floor and the desk each one has, what is looked at first, and the
// words for it. Nothing in here draws anything (people.test.ts holds all of it).
import { isTeam, STATE_RANK, standWords, TEAMS, teamOf, type StudioState, type Team } from '../../../shared/studio.ts';

/** One piece of work in the building, whoever told the city about it. */
export interface DeskWork {
  key: string;
  team: Team;
  state: StudioState;
  title: string;
  /** "Claude Code", "Opus 5.6", "Operations", "You". */
  who: string;
  /** For the color and the mark of its robot: what botAccent(provider, model) in city/bot.ts takes. */
  provider: string;
  model: string | null;
  since: string | null;
  ended: string | null;
  /** What it is doing, what came of it, why it failed. */
  note: string;
}

/** The desks a floor has room for. */
export const DESKS = 4;
/** What you do yourself has no robot: your chair is empty until you come. */
export const isYou = (w: Pick<DeskWork, 'who'>) => w.who === 'You';
/** Somebody is on the floor for it. What comes next only lies on a desk, and what is done is a number. */
export const isThere = (state: StudioState) => state === 'running' || state === 'needs_you' || state === 'failed';

/** Everybody once, and each on a floor there is. Told twice, what is more urgent counts. */
export function everyone(work: readonly DeskWork[]): DeskWork[] {
  const all = new Map<string, DeskWork>();
  for (const w of work) {
    const had = all.get(w.key);
    if (had && STATE_RANK[had.state] <= STATE_RANK[w.state]) continue;
    all.set(w.key, isTeam(w.team) ? w : { ...w, team: teamOf(w.title) });
  }
  return [...all.values()];
}

const time = (iso: string | null) => (iso && +new Date(iso)) || 0;
/** Who has waited or worked longest is first, so that somebody new comes in at the end. What is over: the latest first. */
const byTime = (a: DeskWork, b: DeskWork) => (a.state !== b.state ? 0
  : a.state === 'done' || a.state === 'failed' ? time(b.ended ?? b.since) - time(a.ended ?? a.since)
    : (time(a.since) || Infinity) - (time(b.since) || Infinity) || 0);
export const inOrder = (work: readonly DeskWork[]) => [...work].sort((a, b) => STATE_RANK[a.state] - STATE_RANK[b.state] || byTime(a, b));

/** Who is on a floor now: what is done is a number, and nobody any more. */
export const present = (floor: readonly DeskWork[]) => floor.filter((w) => w.state !== 'done');
/** Who is to be looked at first. */
export const loud = (w: DeskWork) => w.state === 'needs_you' || w.state === 'failed';
/** Who needs you now, or failed, and did not before. They have a desk before the others, also after having had a turn. */
export const called = (before: readonly DeskWork[], now: readonly DeskWork[]) => now.filter((w) => loud(w) && before.find((x) => x.key === w.key)?.state !== w.state).map((w) => w.key);
const NOBODY: ReadonlySet<string> = new Set();
/**
 * Who sits at which desk of a floor. Who needs you and what failed get one first. Whoever sits there already stays at that
 * desk (`before`: the keys as they sat), so nobody changes places because somebody else came or went.
 * Where there are more people than desks they take turns: who has `had` one makes room for the others, as long as there are
 * any. `first`: somebody who is to be seen in any case.
 */
export function seating(floor: readonly DeskWork[], before: readonly (string | null)[] = [], had = NOBODY, first: string | null = null): (DeskWork | null)[] {
  const here = present(floor), turn = here.filter((w) => !had.has(w.key)), sat = (w: DeskWork) => (before.includes(w.key) ? 0 : 1), rank = (w: DeskWork) => (w.key === first ? -1 : STATE_RANK[w.state]);
  const chosen = inOrder(turn.length ? here.filter((w) => turn.includes(w) || w.key === first) : here)
    .sort((a, b) => rank(a) - rank(b) || sat(a) - sat(b)).slice(0, DESKS);
  const desks: (DeskWork | null)[] = Array.from({ length: DESKS }, (_, i) => chosen.find((w) => w.key === before[i]) ?? null);
  for (const w of chosen) if (!desks.includes(w)) desks[desks.indexOf(null)] = w;
  return desks;
}

export type Counts = Record<StudioState, number>;
export function counts(work: readonly DeskWork[]): Counts {
  const n: Counts = { running: 0, needs_you: 0, failed: 0, queued: 0, done: 0 };
  for (const w of work) n[w.state]++;
  return n;
}
/** The one dot of a floor: what is to be looked at first. '' when nobody is there. */
export const dotOf = (n: Counts): StudioState | '' => (n.needs_you ? 'needs_you' : n.failed ? 'failed' : n.running ? 'running' : n.queued ? 'queued' : '');

/** What stands on a floor: "2 working", "1 failed", "Needs you". Also those there is no desk for. '' when nothing is there. */
export function floorWords(floor: readonly DeskWork[]): string {
  const n = counts(floor);
  return [n.needs_you === 1 && floor.length - n.done === 1 ? 'Needs you' : standWords(n), n.queued ? `${n.queued} next` : '', n.done ? `${n.done} done` : ''].filter(Boolean).join(', ');
}
/** The same in one or two words, where there is no room for more: only what is to be looked at first. */
export function shortWords(floor: readonly DeskWork[]): string {
  const n = counts(floor);
  return n.needs_you ? (n.needs_you === 1 ? 'Needs you' : `${n.needs_you} need you`) : n.failed ? `${n.failed} failed`
    : n.running ? `${n.running} working` : n.queued ? `${n.queued} next` : n.done ? `${n.done} done` : '';
}
/** What is said aloud when something changes, of the whole building. */
export const buildingWords = (work: readonly DeskWork[]) => standWords(counts(work)) || 'Nobody is at work';

/** The seven floors from the top down, each with who is on it. */
export const byFloor = (work: readonly DeskWork[]) => TEAMS.map((team) => work.filter((w) => w.team === team));

/** Cut between two words, with nothing hanging on its end: no comma, and no "of" that something should follow. */
export function clip(text: string, max: number): string {
  const s = text.replace(/\s+/g, ' ').trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1).replace(/\s+\S*$/, ''), full = cut.replace(/([\s,.;:·]+(a|an|the|of|and|or|to|in|on|at|for|with|by|from|that|which))*[\s,.;:·]*$/i, '');
  return `${full || cut}…`;
}
/** A note as it is read beside others: not too long, and without the full stop of a sentence that stands alone. */
export const plain = (note: string, max = 150) => clip(note, max).replace(/\.$/, '');
/** What a long rule comes down to: its first sentence, in one line where there is room for one. (One ends before a capital letter: "e.g. typos" goes on. And what is short is said whole, or "waits for Dr. Smith" could end in the middle.) */
export const gist = (text: string) => { const all = text.trim(); return plain(all.length > 56 && /^.{12,}?[.!?](?=\s+\p{Lu})/su.exec(all)?.[0] || all, 110); };
