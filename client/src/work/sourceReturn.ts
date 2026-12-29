// Going back to a session, by its link or by its id. What was drawn may be out of date by the time it is used: closed
// since, hidden since, or another one by now. So the feed is read once more, after the click, and only that answer
// counts. Rules only: panel.ts has the buttons.
import type { LocalIdeActivity, LocalIdeRun } from '../../../shared/types.ts';
import { sourceOf, workKey, type Source } from '../../../shared/work.ts';

/** The feed as it was read for one click. `unsure`: apps, or single sessions, that could not be read this time, so what is said of them is old. */
export interface FreshFeed { activity: LocalIdeActivity | null; unsure: string[] }
/** `failed`: it could not be read. `gone`: closed or hidden. `changed`: no longer the same session or destination. `left`: the page it was asked from is not there any more. */
export type Refused = 'failed' | 'gone' | 'changed' | 'left';
type Verdict = { ok: true; source: Source } | { ok: false; why: Refused };

/** Everything that makes it the same session with the same way back. */
export const identity = (run: LocalIdeRun): string => {
  const { open, id } = sourceOf(run);
  return JSON.stringify([workKey(run), run.threadId ?? '', run.sessionId ?? '', run.provider, run.projectId, open?.href ?? '', id ?? '']);
};

/** The session as this feed has it, by what it is and not by where it stands in a list. */
export function judge(shown: LocalIdeRun, feed: FreshFeed): Verdict {
  const app = shown.threadId ? 'localide' : /^([\w-]+):/.exec(shown.sessionId ?? '')?.[1];
  if (app && (feed.unsure.includes(app) || !shown.threadId && feed.unsure.includes(shown.sessionId!))) return { ok: false, why: 'failed' };
  const now = [...feed.activity?.active ?? [], ...feed.activity?.recent ?? []].find((run) => workKey(run) === workKey(shown));
  if (!now) return { ok: false, why: 'gone' };
  return identity(now) === identity(shown) ? { ok: true, source: sourceOf(now) } : { ok: false, why: 'changed' };
}

/** No answer in this long is no answer. */
const WAIT = 4500;
/** The second half of a double click, after the first one has been followed. */
const AGAIN = 1000;

export class SourceReturn {
  private locks = new Map<string, number>();
  constructor(private read: (shown: LocalIdeRun) => Promise<FreshFeed>, private clock: () => number = Date.now, private wait = WAIT) {}

  /** This is being checked, or was followed a moment ago. */
  busy(what: string) { return this.clock() < (this.locks.get(what) ?? 0); }

  /**
   * Check, then `use` the way back in the same breath. `what` is one action on one showing of one session: a second click
   * on it is the same click, and nothing else waits for it. `still` says whether it is what is on screen. `latest` is the
   * session as last heard of by anyone: an answer that was overtaken does not count. Null when it is being dealt with already.
   */
  async run(shown: LocalIdeRun, what: string, still: () => boolean, use: (source: Source) => void | Promise<void>, latest: () => LocalIdeRun | undefined = () => shown): Promise<Refused | 'done' | null> {
    if (this.busy(what)) return null;
    for (const [key, until] of this.locks) if (this.clock() >= until) this.locks.delete(key);
    this.locks.set(what, Infinity);
    let timer: ReturnType<typeof setTimeout> | undefined, followed = false;
    try {
      const feed = await Promise.race([this.read(shown), new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error('late')), this.wait); })]).catch(() => null);
      if (!still()) return 'left';
      const now = latest();
      if (!now) return 'gone';
      if (identity(now) !== identity(shown)) return 'changed';
      if (!feed) return 'failed';
      const verdict = judge(shown, feed);
      if (!verdict.ok) return verdict.why;
      followed = true;
      await use(verdict.source);
      return 'done';
    } finally {
      clearTimeout(timer);
      if (followed) this.locks.set(what, this.clock() + AGAIN); else this.locks.delete(what);
    }
  }
}
