// What Operations has, one line for each: a question that waits for you, or a piece of work. The operator names them in what
// it says, and whoever is picked for one of them in the city shows it (work/card.ts). Everything else about it, and the way to
// answer, is its page in Operations itself.
import { isAct, STARTS, startsTitle, TEAM_NAMES, type StudioAsk, type StudioFeed, type StudioPlace, type StudioState, type StudioWork } from '../../../shared/studio.ts';
import type { Standing } from '../../../shared/work.ts';
import { ago, at, spent } from '../design/words.ts';

export interface Line {
  key: string;
  standing: Standing;
  name: string;
  sub: string;
  when: string;
  bad?: boolean;
  /** What its button says, and where that leads: a page of Operations, or one on the web that another program made. */
  label: string;
  place?: StudioPlace;
  href?: string;
}
const STANDS: Record<StudioState, Standing> = { needs_you: 'ask', failed: 'error', running: 'work', queued: 'queued', done: 'done' };
const parts = (...words: (string | null | undefined | false)[]) => words.filter(Boolean).join(' · ');
const ANSWER = 'Answer in Operations', OPEN = 'Open in Operations';

/** One of them by its key ("ask a_1", "work t_1", or all of the questions that only start the next work of a business each). Null when it is not there (any more). */
export function lineOf(feed: StudioFeed, key: string): Line | null {
  const nameOf = (id: string | null) => (id ? feed.businesses.find((b) => b.id === id)?.name : '') || 'Operations';
  if (key === STARTS) {
    const all = feed.asks.filter((a) => a.starts);
    return all.length ? { key, standing: 'ask', name: startsTitle(all.length), sub: `${all.slice(0, 3).map((a) => nameOf(a.business)).join(', ')}${all.length > 3 ? ` and ${all.length - 3} more` : ''}`, when: '', label: ANSWER, place: { page: 'home' } } : null;
  }
  const cut = key.indexOf(' '), id = key.slice(cut + 1);
  if (key.slice(0, cut) === 'ask') { const a = feed.asks.find((x) => x.id === id); return a ? askLine(a, nameOf(a.business)) : null; }
  const w = feed.work.find((x) => x.id === id);
  return w ? workLine(w, nameOf(w.business), feed.asks.find((a) => a.id === w.ask || a.work === w.id)) : null;
}
const askLine = (a: StudioAsk, whose: string): Line =>
  ({ key: `ask ${a.id}`, standing: 'ask', name: a.title, sub: parts(whose, a.until ? `Answer by ${at(a.until)}` : `Asked ${ago(a.askedAt)}`), when: '', label: ANSWER, place: { ask: a.id } });
function workLine(w: StudioWork, whose: string, ask: StudioAsk | undefined): Line {
  const who = w.by === 'code' ? '' : w.by === 'you' ? 'On your list' : w.who ?? '', act = isAct(w);
  return {
    key: `work ${w.id}`, standing: STANDS[w.state], name: w.title, bad: w.state === 'failed' && !!w.note,
    sub: parts(whose, TEAM_NAMES[w.team], (w.state === 'running' || act) && who, w.state !== 'running' && w.note !== w.title && w.note),
    when: w.state === 'running' ? spent(w.since) : w.state === 'queued' ? '' : ago(w.ended ?? w.since),
    // (What another program did has a page on the web, and none in Operations.)
    ...(act ? { label: w.link ? (w.who === 'GitHub' ? 'See it on GitHub' : 'Open the site') : OPEN, ...(w.link ? { href: w.link } : { place: w.business ? { business: w.business } : {} }) }
      : { label: w.state === 'needs_you' ? ANSWER : OPEN, place: w.state === 'needs_you' && ask ? { ask: ask.id } : { work: w.id } }),
  };
}
