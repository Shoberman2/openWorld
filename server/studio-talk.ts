// The talk with the bot of Operations, for the one in the corner of the city (server/bot.ts): what that one does not know itself it says
// there, in the words you typed, and it has the answer with its buttons. Only a message from OpenWorld's own window gets this far
// (studio.ts). What waits and what runs there is in the picture of it that this server has anyway, so nobody is asked for that.
import type { OpsRow } from '../shared/bot.ts';
import { Unanswered, type Ops, type OpsLook } from '../shared/botMind.ts';
import type { Kind } from '../shared/botRules.ts';
import { nameKey } from '../shared/names.ts';
import { STARTS, startsTitle, STATE_RANK, type StudioFeed, type StudioPlace, type StudioState } from '../shared/studio.ts';
import { ask, SAY, type Address } from './studio-engine.ts';
import { idOf, isRow, lineOf, rows, saying, viewOf } from './studio-words.ts';

/** A talk can need an AI, and that takes as long as it takes. */
const TALK = 90_000;
/** What this app is called there. A button works on the screen it was shown on, and nowhere else. */
const APP = 'openworld';
const KINDS: Record<Kind, StudioState[]> = { all: ['needs_you', 'failed', 'running', 'queued'], ask: ['needs_you'], work: ['running'], queued: ['queued'], error: ['failed'], done: ['done'] };

/** What Operations has of this kind, what needs you first: in all, or in the business that is called this. `since`: for what is done, only since then. */
export function opsRows({ businesses, asks, work }: StudioFeed, what: Kind, about?: string, since = 0): OpsRow[] {
  const its = about ? businesses.find((b) => [b.name, b.id, b.repo?.split('/')[1] ?? ''].some((name) => nameKey(name) === nameKey(about)))?.id : null;
  if (its === undefined) return [];
  const mine = (x: { business: string | null }) => !its || x.business === its, asked = new Set(asks.flatMap((a) => a.work ?? [])), kinds = KINDS[what];
  // (Several that only start the next work of a business each are one thing to do, there as well as here.)
  const starts = its ? [] : asks.filter((a) => a.starts), one = starts.length > 1;
  const list = [
    ...(kinds.includes('needs_you') && one ? [{ key: STARTS, title: startsTitle(starts.length), state: 'needs_you' as const, at: starts.map((a) => a.askedAt).sort().at(-1)! }] : []),
    ...(kinds.includes('needs_you') ? asks.filter((a) => mine(a) && !(one && a.starts)).map((a) => ({ key: `ask ${a.id}`, title: a.title, state: 'needs_you' as const, at: a.askedAt })) : []),
    // (What waits for the answer to one of those is that question. And what is at work in a session on this computer, or was done in one, is told as that session.)
    ...work.filter((w) => mine(w) && kinds.includes(w.state) && !(w.state === 'needs_you' && (w.ask || asked.has(w.id))) && !(w.thread && (w.state === 'running' || w.state === 'done')) && !(w.state === 'done' && since && !(Date.parse(w.ended ?? '') >= since)))
      .map((w) => ({ key: `work ${w.id}`, title: w.title, state: w.state, at: w.ended ?? w.since ?? '' })),
  ];
  return list.sort((a, b) => STATE_RANK[a.state] - STATE_RANK[b.state] || b.at.localeCompare(a.at)).map(({ key, title, state }) => ({ key, title, state }));
}

export interface Talk { feed(): StudioFeed; hidden(): boolean; /** It may have changed something there. */ heard(): void; /** After so long a message that did not get through is sent again. */ resend: number[] }
/** For any page on this computer: what waits and what runs there, as the page shows it anyway. Nothing that is said goes there. */
export const lookAt = ({ feed }: Pick<Talk, 'feed'>): OpsLook => ({
  list: (what, about, since) => opsRows(feed(), what, about, since),
  names: () => feed().businesses.flatMap((b) => [b.name, b.id]),
});
/** `place`: what of Operations is in view on the page, so that "this one" means something there. */
export function opsFor(at: Address, { feed, hidden, heard, resend }: Talk, place: unknown): Ops {
  // (With no business it is in, as from the first page there: whatever is in view, you can ask about any of them. A question in view is not told:
  // there a bare yes answers that. Here a question is answered with its own buttons, which say what was read.)
  const { view } = viewOf(isRow(place) ? { ...place, ask: undefined } : {}), { project, task } = view;
  return {
    ...lookAt({ feed }),
    // (Whoever looks from another place has left this one, and that ends the buttons here.)
    async moved() { const got = await ask(at, `/api/chat?limit=1&app=${APP}-city`, undefined, undefined, () => !hidden()); return got.ok ? idOf(rows(got.body.messages).at(-1)?.id) ?? '' : null; },
    place: { ...(project ? { business: project } : {}), ...(task ? { work: task } : {}) } satisfies StudioPlace,
    async say(text, { once, signal }) {
      const still = () => !signal.aborted && !hidden(), say = () => ask(at, '/api/chat', { text, app: APP, view, request: once }, TALK, still);
      let from = performance.now(), got = await say();
      /** It went out, and nothing came back: what comes of that can still be on its way, whatever is said to the next one. */
      const lost = () => !got.ok && got.why === 'late' && !got.status;
      let unheard = lost();
      // It is just being started again, say for an update. The same number is the same message there, however often it comes. So this can be sent again, and nothing else ever is.
      // (Not when it answered, whatever it said.)
      for (const wait of resend) {
        if (got.ok || got.status || !['away', 'late'].includes(got.why) || performance.now() - from > TALK / 2 || !still()) break;
        await new Promise((ok) => { setTimeout(ok, wait); });
        // (Stopped or hidden while it waited: then `still` says no, and it does not go out once more.)
        from = performance.now(); got = await say(); unheard ||= lost();
      }
      heard();
      if (!got.ok) throw new (unheard ? Unanswered : Error)(got.why === 'late' && !got.status ? 'Operations has not answered yet. What it says will be in the talk there.' : saying(got.say, SAY[got.why]));
      const line = lineOf({ ...got.body, at: new Date().toISOString() });
      if (!line) throw new Error('Operations answered in a way that OpenWorld does not know. Look there.');
      return line;
    },
    async press(line, n, from, signal) {
      const got = await ask(at, '/api/chat/press', { id: line, n, app: APP, view: viewOf(from).view }, undefined, () => !signal.aborted && !hidden());
      heard();
      if (!got.ok) return { ok: false, ...(got.why === 'late' ? { unsure: true as const } : {}), say: saying(got.say, SAY[got.why]), left: [] };
      // Which of its other buttons still work is known there alone. (Only to look ends none.)
      const all = await ask(at, '/api/chat?limit=20', undefined, undefined, () => !hidden()), its = all.ok ? rows(all.body.messages).find((m) => m.id === line) : undefined, ok = got.body.ok !== false;
      return { ok, say: saying(got.body.message, ok ? 'Done.' : SAY.no), left: (its && lineOf(its)?.buttons) ?? [] };
    },
  };
}
