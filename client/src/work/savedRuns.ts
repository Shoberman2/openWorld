// The runs that Agent Lab left in earlier versions, as this page knows them. They are read more than once (at the start, for
// a click, when private projects are shown again), and an answer can come late: after a newer one, after hiding, or for a
// page that is not open any more. Only one that still counts is taken in, and until then nothing changes.
import type { AgentInfo, LocalIdeActivity } from '../../../shared/types.ts';
import { standing } from '../../../shared/work.ts';
import { stillWaiting, wentOn } from './items.ts';

export class SavedRuns {
  private asked = 0;
  private taken = 0;
  /** What was asked for up to here says nothing any more. */
  private gone = 0;
  /** The reads that are on their way, and will be taken in when they come. */
  private coming = new Set<number>();
  /** The sessions that were used while this page looked, whether or not a saved run of theirs was known by then. */
  private used = new Set<string>();
  /** When each session ended ('': it left the feed), and the last read that was asked for before that was known here: only a later one can tell what the end left. */
  private ends = new Map<string, { at: string; read: number }>();
  /** Who waits by the last briefing, and the last read that was asked for before it came. It stands until a later read is in. */
  private said: { told: AgentInfo[]; read: number } | null = null;
  /** `runs`: everybody's list, changed in place. `hidden`: none of it may be shown now. */
  constructor(readonly runs: Map<string, AgentInfo>, private o: { hidden(): boolean; ask(): Promise<AgentInfo[]> }) { if (o.hidden()) runs.clear(); }

  /** Hidden: they go now, and so does every answer that is still on its way. */
  forget() { this.gone = this.asked; this.runs.clear(); this.coming.clear(); this.used.clear(); this.ends.clear(); this.said = null; }
  /** Ask again. `still`: whether what it was asked for is still there. False when the answer does not count; it throws when there was none. */
  async read(still?: () => boolean, wait = 4500): Promise<boolean> {
    // Not asked for while it could not be shown.
    if (this.o.hidden()) return false;
    const n = ++this.asked;
    // (One that is for a click may be left out, so nothing waits for it.)
    if (!still) this.coming.add(n);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const now = await Promise.race([this.o.ask(), new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error('late')), wait); })]).finally(() => { clearTimeout(timer); this.coming.delete(n); });
    if (n <= this.gone || this.o.hidden() || still?.() === false) return false;
    // A newer answer is in already: that one is what is known.
    if (n < this.taken) return true;
    this.taken = n;
    if (this.said && n > this.said.read) this.said = null;
    this.runs.clear();
    for (const a of now) this.runs.set(a.id, a);
    return true;
  }
  /** Whether what a session's end left is known, or will be when the answer that is on its way comes. */
  private told = (end: { read: number }) => this.taken > end.read || [...this.coming].some((n) => n > end.read);
  /** Takes down which sessions are used, and which ended. */
  private watch(feed: LocalIdeActivity) {
    const there = new Set<string>();
    const ended = (id: string, at: string) => {
      const known = this.ends.get(id);
      if (known?.at === at) return;
      // Another end than the one that was known: it was used in between.
      if (known) this.used.add(id);
      this.ends.set(id, { at, read: this.asked });
    };
    // What is going on now comes first, and then the latest. The rest of a session is from before that.
    for (const run of [...feed.active, ...feed.recent]) {
      if (!run.sessionId || there.has(run.sessionId)) continue;
      there.add(run.sessionId);
      if (/^(work|ask)$/.test(standing(run))) { this.used.add(run.sessionId); this.ends.delete(run.sessionId); } else ended(run.sessionId, run.finishedAt ?? '');
    }
    // One that leaves the feed while it is used has ended too. (One that had ended before is only listed no more.)
    for (const id of this.used) if (!there.has(id) && !this.ends.has(id)) ended(id, '');
  }
  /**
   * What the feed says of their sessions. One that was gone on with does not wait here any more, also not when its session
   * leaves the feed again (Claude Code's do when they are closed). The saved record stays as it is. True when the session of
   * one of them was used and ended, and they were not asked for since: whether a question is open then, the same one or
   * another, is for the server to say, which can look into the session.
   */
  follow(feed: LocalIdeActivity | null): boolean {
    if (!feed) return this.disputed(feed);
    this.watch(feed);
    let due = false;
    for (const [id, a] of this.runs) {
      const waits = a.status === 'needs_input', session = `${a.provider}:${a.sessionId}`, end = this.ends.get(session);
      if (waits && wentOn(a, feed)) this.runs.set(id, { ...a, status: 'stopped', openAt: null });
      // (One that is done, or failed, has no question.)
      else if (end && (waits || a.status === 'stopped') && (this.used.has(session) || (waits && end.at > (a.openAt ?? ''))) && !this.told(end)) due = true;
    }
    return due || this.disputed(feed);
  }
  /**
   * What is known here and what the last briefing said differ, either way, and no read is on its way that could settle it. One
   * whose session is at work, or asks something in its own app, is as its session is.
   */
  private disputed(feed: LocalIdeActivity | null): boolean {
    if (!this.said || this.coming.size) return false;
    const { told } = this.said, here = stillWaiting(this.runs.values(), feed), among = (list: AgentInfo[], a: AgentInfo) => list.some((x) => x.id === a.id);
    return here.some((a) => !among(told, a)) || told.some((a) => !among(here, a) && !wentOn(a, feed));
  }
  /**
   * The same, whichever of the two came last, the feed or the saved runs. What has to be asked for is asked for here, once
   * for each time a session ended, and `changed` is told when the answer to that counts.
   */
  catchUp(feed: () => LocalIdeActivity | null, changed: () => void) { if (this.follow(feed())) this.again(feed, changed); }
  /**
   * A briefing says who waits. Which of the two is newer cannot be told: something can have been learned here while it was on
   * its way, and a read that is on its way now can be older than it. So what is known here stays, and is held against it
   * until a read that was asked for after it is in: one is asked for where they differ, and again if that fails.
   */
  heard(told: AgentInfo[], feed: () => LocalIdeActivity | null, changed: () => void) {
    if (this.o.hidden()) return;
    this.said = { told, read: this.asked };
    this.catchUp(feed, changed);
  }
  private again(feed: () => LocalIdeActivity | null, changed: () => void) {
    void this.read().then((counts) => {
      if (!counts) return;
      // Another one may have ended by now, which this answer does not know.
      this.catchUp(feed, changed);
      changed();
    // No answer: the next look at the sessions asks again, unless a later read has told by then.
    }, () => {});
  }
}
