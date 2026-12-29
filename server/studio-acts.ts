// What every AI tool does for each business, as Operations has found out (GET /api/activity there): which business a chat is for, also
// where no folder says so, and what no session on this computer shows: messages its Grok bots carried, changes that were saved, versions
// that went live. An older Operations does not have it, and then the city does without.
import { createHash } from 'node:crypto';
import { teamOf, type StudioState, type StudioWork, type Team } from '../shared/studio.ts';
import { idOf, isoOf, line, rows, textOf } from './studio-words.ts';

export interface Acts {
  /** The business a session is for: by its thread in Local IDE, or by its app and its id there ("codex:…"). */
  whose: ReadonlyMap<string, string>;
  more: StudioWork[];
}
export const NO_ACTS: Acts = { whose: new Map(), more: [] };

const STATES: Record<string, StudioState> = { running: 'running', waiting_you: 'needs_you', done: 'done', failed: 'failed', stopped: 'done' };
/** What is no session, who that is, and the team that it is a matter of. (Its own checks and its own work are in the picture of it already.) */
const KINDS: Record<string, { by: StudioWork['by']; team?: Team }> = { message: { by: 'agent' }, change: { by: 'code', team: 'engineering' }, release: { by: 'code', team: 'engineering' } };
/** Where there is more to read about it: a page on the web, and no address with a name or a password in it. */
function pageAt(link: unknown): string | null {
  if (typeof link !== 'string' || link.length > 500) return null;
  try { const url = new URL(link); return url.protocol === 'https:' && !url.username && !url.password ? url.href : null; } catch { return null; }
}

/** `known`: the businesses there are. What is of none of them is left out: the city would not know where to put it. */
export function actsOf(body: Record<string, unknown>, known: ReadonlySet<string>): Acts {
  const whose = new Map<string, string>(), more: StudioWork[] = [], told = new Set<string>();
  for (const act of rows(body.acts)) {
    const business = idOf(act.project), kind = textOf(act.kind), id = textOf(act.id), stands = textOf(act.state);
    if (!id || !business || !known.has(business)) continue;
    if (kind === 'chat' || kind === 'agent') { whose.set(id, business); continue; }
    const its = Object.hasOwn(KINDS, kind) ? KINDS[kind] : undefined, state = Object.hasOwn(STATES, stands) ? STATES[stands] : undefined, title = line(act.title, 160);
    // (The newest comes first. A site that went live ten times today is told once, as its last time.)
    if (!its || !state || !title || told.has(`${business} ${title}`)) continue;
    told.add(`${business} ${title}`);
    const link = pageAt(act.link);
    more.push({ id: `act-${createHash('sha256').update(id).digest('hex').slice(0, 16)}`, business, team: its.team ?? teamOf(title), title, state, by: its.by, who: line(act.where, 40) || null,
      since: isoOf(act.started_at), ended: isoOf(act.ended_at), note: null, thread: null, ask: null, ...(link ? { link } : {}) });
  }
  return { whose, more: more.slice(0, 200) };
}
