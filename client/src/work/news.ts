// What there is to tell of the work when nobody looks at the city (tellNews in main.ts). Rules only.
import type { LocalIdeActivity, LocalIdeRun } from '../../../shared/types.ts';
import { standing } from '../../../shared/work.ts';

/** Who stopped, or stopped to ask, since the last look. */
export function newsOf(was: LocalIdeActivity, next: LocalIdeActivity): LocalIdeRun[] {
  const before = new Map(was.active.map((run) => [run.id, run]));
  return [...next.active, ...next.recent].flatMap((entry) => {
    const old = before.get(entry.id);
    if (!old) return [];
    // An Local IDE thread goes by its last request in line and stands by the run in front of that, with that run's time
    // (server/localide.ts). If the request was cancelled and that run is over too, the news is how the run ended.
    const front = entry.status === 'cancelled' && entry.startedAt !== old.startedAt
      ? next.recent.find((run) => run.threadId && run.residentId === old.residentId && run.startedAt === old.startedAt) : undefined;
    const run = front ?? entry, how = standing(run);
    return old.status === run.status || how === 'work' || how === 'queued' ? [] : [run];
  });
}
