// What the card over a building says, from above: whose building it is, what waits for you there, and one thing that is being
// done. It is there to be read at leisure, so it goes on saying what it says for as long as that is true, whatever else begins
// or ends in the building meanwhile. Rules and words only: main.ts puts it over the roof, and labels.ts keeps it there.
import { standsAt, standWords, type StudioState } from '../../../shared/studio.ts';
import { esc } from '../esc.ts';
import type { Counts, DeskWork } from '../floors/people.ts';

export interface CardLine {
  state: StudioState;
  text: string;
  /** It says how things stand there ("2 need you"), not what is being done. */
  sum?: true;
  /** What that is about. */
  about?: string;
  /** So many others stand the same. */
  more?: number;
}
export interface Card {
  /** Its one dot. '' when nothing is going on there. */
  state: StudioState | '';
  /** Nothing in it: the building has a small tag, and no card. */
  lines: CardLine[];
  /** For the small tag of a building where nothing is going on now: "3 next", "Finished". */
  words: string;
  /** What it speaks of, by its keys. It goes on with that while it is still so. */
  of: { ask: string; run: string };
}
export interface CardFacts {
  name: string;
  /** Everybody in the building, as the view of its floors has them. Nobody while their titles are not to be shown. */
  work: readonly DeskWork[];
  counts: Counts;
  /** What the card said last. */
  was?: Card;
  finished?: boolean;
  /** Until when a question has to be answered, where it has to be. */
  until?(w: DeskWork): string | null | undefined;
}

/** A title without the name that stands over it: "Publish this for Bakery? Show the prices" is "Publish this? Show the prices" on the card of Bakery. */
export function brief(title: string, name: string): string {
  const own = name.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), text = title.replace(/\s+/g, ' ').trim();
  return (own && text.replace(new RegExp(`,? (?:for|in|on|at|of) ${own}(?: \\([^()]*\\))?(?=[?:.,]|$)`, 'i'), '').trim()) || text;
}

/** What an app calls work that nobody gave a name says nothing of it. */
const NAMELESS = /^(?:sub ?-?agent|agent|task|session|untitled|no title|new (?:chat|thread|session|conversation))$/i;
/** Two names of one thing, however each is written: "Bread Shop", "bread-shop" and "BreadShop". */
const alike = (a: string, b: string) => { const [p, q] = [a, b].map((s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')); return p !== '' && p === q; };
const when = (iso: string | null | undefined) => (iso && +new Date(iso)) || 0;
/** The question that has to be answered first, then the one that has waited longest. */
function firstAsk(asks: readonly DeskWork[], until: CardFacts['until']) {
  const by = (w: DeskWork) => when(until?.(w)) || Infinity, since = (w: DeskWork) => when(w.since) || Infinity;
  return [...asks].sort((a, b) => (by(a) - by(b) || 0) || (since(a) - since(b) || 0) || (a.key < b.key ? -1 : 1))[0];
}
/** What began or ended last. */
const latest = (some: readonly DeskWork[]) => [...some].sort((a, b) => when(b.ended ?? b.since) - when(a.ended ?? a.since) || (a.key < b.key ? -1 : 1))[0];

export function cardOf({ name, work, counts: n, was, finished = false, until }: CardFacts): Card {
  // (A session nobody knows a title of is called what its project is: that says nothing here either.)
  const says = (w: DeskWork | undefined) => { const text = w ? brief(w.title, name) : ''; return alike(text, name) || NAMELESS.test(text) ? '' : text; };
  const told = (state: StudioState) => work.filter((w) => w.state === state && says(w));
  const keep = (some: DeskWork[], key: string | undefined, next: () => DeskWork | undefined) => some.find((w) => w.key === key) ?? next();
  const asks = told('needs_you'), runs = told('running'), failed = told('failed');
  const ask = keep(asks, was?.of.ask, () => firstAsk(asks, until)), run = keep(runs, was?.of.run, () => latest(runs));
  const state = standsAt(n), lines: CardLine[] = [];
  if (n.needs_you + n.failed) {
    const alone = n.needs_you + n.failed === 1, about = n.running ? '' : says(n.needs_you ? ask : latest(failed));
    lines.push({ state: n.needs_you ? 'needs_you' : 'failed', sum: true, text: !alone ? standWords({ needs_you: n.needs_you, failed: n.failed }) : n.needs_you ? 'Needs you' : 'Failed', ...(about ? { about } : {}) });
  }
  if (n.running) lines.push(run ? { state: 'running', text: says(run), ...(n.running > 1 ? { more: n.running - 1 } : {}) } : { state: 'running', sum: true, text: n.running > 1 ? `${n.running} working` : 'Working' });
  return { state, lines, words: state ? '' : n.queued ? `${n.queued} next` : finished ? 'Finished' : '', of: { ask: ask?.key ?? '', run: run?.key ?? '' } };
}

const dot = (state: StudioState | '') => (state ? `<i class="so-dot ${state}"></i>` : '');
/** The card in full. `mark`: the mark of the project, as HTML (marks.ts). */
export const cardHtml = (mark: string, name: string, card: Card) => `<span class="wl-head">${mark}<b>${esc(name)}</b></span>${card.lines.map((l) =>
  `<span class="wl-line${l.sum ? ' sum' : ''}">${dot(l.state)}<span>${esc(l.text)}</span>${l.more ? `<em>+${l.more}</em>` : ''}</span>${l.about ? `<span class="wl-about">${esc(l.about)}</span>` : ''}`).join('')}`;
/** Whose building it is and its dot: where there is no room for more, or no more to say. */
export const tagHtml = (mark: string, name: string, card: Card, words = false) => `${mark}<b>${esc(name)}</b>${dot(card.state)}${words && card.words ? `<small>${esc(card.words)}</small>` : ''}`;
