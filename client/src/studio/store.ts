// What Operations knows, in the page: the businesses, their work and the questions that wait for you. OpenWorld's own server
// has it from Operations (server/studio.ts) and says when something changed. While private projects are hidden there is nothing
// of it here. Without Operations it is empty, and the city is what it always was.
import { NO_STUDIO, type StudioFeed, type StudioPlace } from '../../../shared/studio.ts';
import { onLive, onLiveOpen } from '../api.ts';
import { DEMO } from '../demo.ts';
import { setStudio } from '../work/chairName.ts';
import { projects } from '../work/projects.ts';

export interface Did { ok: boolean; say: string }
async function ask<T>(path: string, body?: object): Promise<T> {
  // (What the browser says when nothing comes back is for nobody to read.)
  const res = await fetch(path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(100_000) } : { cache: 'no-store', signal: AbortSignal.timeout(12_000) }).catch(() => null);
  const said = await res?.json().catch(() => null) as (T & { error?: string }) | null | undefined;
  if (!res?.ok || !said) throw new Error(said?.error || 'OpenWorld did not answer. Try again.');
  return said;
}

class Studio {
  feed: StudioFeed = NO_STUDIO;
  private listeners = new Set<() => void>();
  /** Reads are numbered: an answer that was asked for before the one on show is too late to count. */
  private asked = 0;
  private shown = 0;
  /** Operations is on this computer (it may be away for a moment). */
  get here() { return this.feed.state !== 'off'; }
  get on() { return this.feed.state === 'on'; }
  /** It was asked, and has answered: only then does "not here" mean that. */
  get told() { return this.shown > 0; }
  /** This window may give orders for you in the talk, and open Operations signed in. */
  get yours() { return this.on && this.feed.yours; }

  onChange(fn: () => void) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  /** The first read, and from then on whenever there is news. The plan of the city is made by what it says, so it is waited for: where there is no Operations, or none that is awake, the answer comes at once. */
  async start() {
    if (DEMO) return;
    onLive((news) => { if ((news.type as string) === 'studio:changed') void this.read(); });
    onLiveOpen(() => { void this.read(); });
    let turn = projects.turn;
    projects.on(() => { if (turn === projects.turn && !projects.hidden) return; turn = projects.turn; if (projects.hidden) this.forget(); else void this.read(); });
    // (News can be lost with the connection that brings it.)
    setInterval(() => { if (!document.hidden) void this.read(); }, 60_000);
    await Promise.race([this.read(), new Promise((ok) => { setTimeout(ok, 10_000); })]);
  }
  async read() {
    if (DEMO || projects.hidden) return;
    const n = ++this.asked;
    let feed: StudioFeed;
    try { feed = await ask<StudioFeed>('/api/studio'); } catch { return; /* What was last known stays. */ }
    if (n < this.shown || projects.hidden) return;
    this.shown = n;
    this.take(feed);
  }
  /** Private projects are hidden: nothing of it stays, and no answer from before that comes in. */
  forget() { this.shown = ++this.asked; this.take(NO_STUDIO); }
  private take(feed: StudioFeed) {
    const same = JSON.stringify({ ...feed, at: '' }) === JSON.stringify({ ...this.feed, at: '' });
    this.feed = feed;
    setStudio(this.here);
    if (!same) for (const fn of this.listeners) fn();
  }

  /** Bring it up in Operations itself, signed in. What came of it is always said, and never thrown. */
  open(place: StudioPlace, app: 'ops' | 'mail' = 'ops') { return ask<Did>('/api/studio/open', { place, app }).catch((e: Error): Did => ({ ok: false, say: e.message })); }
}
export const studio = new Studio();
