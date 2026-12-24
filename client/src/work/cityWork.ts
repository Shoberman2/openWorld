// Everything that is at work in the city, as main.ts asks for it: the sessions in the feed and the runs that Agent Lab left,
// each piece of work once. All of it is worked out from the whole of both, so that what one of them knows about a session (a
// question that is still open, say) is not lost on the way to the other.
import type { AgentInfo, SshcodeActivity, SshcodeRun } from '../../../shared/types.ts';
import { standing, workKey } from '../../../shared/work.ts';
import { allWork, notTakenUp, sessionOf, stillWaiting, workItems, type WorkItem } from './items.ts';

export interface CityWorkSource {
  feed(): SshcodeActivity | null;
  /** Every saved run that is known here. */
  saved(): Iterable<AgentInfo>;
  /** None of those may be shown now. */
  hidden(): boolean;
  buildingOf(run: SshcodeRun): string | undefined;
}

export function cityWork(o: CityWorkSource) {
  const saved = () => (o.hidden() ? [] : [...o.saved()]);
  const runOf = (id: string) => [...o.feed()?.active ?? [], ...o.feed()?.recent ?? []].find((r) => `sshcode:${r.residentId}` === id);
  /** The saved runs whose question is still open. */
  const waitingRuns = () => stillWaiting(saved(), o.feed());
  /** One piece of work, also when it is too long finished for the list. */
  const findWork = ({ key, id }: { key?: string; id?: string }) => allWork(o.feed(), saved(), o.buildingOf).find((x) => (key ? x.key === key : x.id === id));
  const standingOf = (a: AgentInfo) => { const run = sessionOf(a, o.feed()); return run && standing(run); };
  return {
    runOf, waitingRuns, findWork,
    /** The saved runs that are not in the feed: each of these is somebody of its own in the city. */
    savedRuns: () => notTakenUp(saved(), o.feed()),
    itemsIn: (building = ''): WorkItem[] => workItems(o.feed(), saved(), o.buildingOf, building),
    /** Who stands for a saved run in the city: the agent of its session while that is in the feed. */
    agentOf(a: AgentInfo): string { const run = sessionOf(a, o.feed()); return run ? `sshcode:${run.residentId}` : `openworld:${a.id}`; },
    /** A finished session that ended with a question which is still open. */
    asks: (run: SshcodeRun) => !!run.sessionId && waitingRuns().some((a) => `${a.provider}:${a.sessionId}` === run.sessionId),
    /** Whether a run that is said to wait (in the briefing, say) does: not while its session is at work, and not when it is known here that it went on. */
    waits(a: AgentInfo): boolean {
      const now = standingOf(a);
      if (now === 'work' || now === 'ask') return now === 'ask';
      return (saved().find((x) => x.id === a.id) ?? a).status === 'needs_input';
    },
    /** How many need you right now, and how many are working. */
    attention: () => (o.feed()?.active.filter((run) => run.status === 'waiting').length ?? 0) + waitingRuns().length,
    workingNow: () => o.feed()?.active.filter((run) => run.status !== 'waiting').length ?? 0,
    /** The work of an agent that was picked, or of a saved run by its id ("openworld:<id>"). */
    pick(id: string): WorkItem | undefined {
      // A helper that has no session of its own is found in the one it works for, and a saved run that is listed as a session in that.
      const run = runOf(id), old = saved().find((a) => `openworld:${a.id}` === id);
      return findWork({ id }) ?? (run ? findWork({ key: workKey(run) }) : old?.sessionId ? findWork({ key: `session ${old.provider}:${old.sessionId}` }) : undefined);
    },
  };
}
