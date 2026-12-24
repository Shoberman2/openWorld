// The work going on in the city as one short list: a session is there once, however many runs it has had, under words
// that are safe for anyone to read (shared/work.ts). Rules only: panel.ts draws them.
import type { AgentInfo, SshcodeActivity, SshcodeRun } from '../../../shared/types.ts';
import { appName, projectLabel, savedSource, sourceOf, standing, stepWords, workKey, type Source, type Standing } from '../../../shared/work.ts';

export interface WorkItem {
  /** Its agent in the city ("sshcode:<resident>", "openworld:<agent>"). */
  id: string;
  /** The same work after another turn: what an open page holds on to. */
  key: string;
  project: string;
  /** The name of its building ('' when it has none here). */
  building: string;
  app: string;
  /** The app that holds it, when that is not the one named already. */
  inside: string;
  standing: Standing;
  /** What it is doing, while it works. */
  step: string;
  at: string | null;
  /** `at` is when it ended, not when it began. */
  ended: boolean;
  source: Source;
  /** A run that Agent Lab left in an earlier version, by its id there. */
  native?: string;
  run?: SshcodeRun;
}
const RANK: Record<Standing, number> = { ask: 0, work: 1, error: 2, done: 3 };
/** Finished work that stays on the list. */
const RECENT = 12;

/** Saved runs whose session is not in the feed. One that was taken up again in a terminal is that session, and there once. */
export function notTakenUp(natives: Iterable<AgentInfo>, feed: SshcodeActivity | null): AgentInfo[] {
  const there = new Set([...feed?.active ?? [], ...feed?.recent ?? []].map((run) => run.sessionId));
  return [...natives].filter((a) => !a.sessionId || !there.has(`${a.provider}:${a.sessionId}`));
}
/** That session of a saved run in the feed, while it is there. */
export const sessionOf = (a: AgentInfo, feed: SshcodeActivity | null) => (a.sessionId ? [...feed?.active ?? [], ...feed?.recent ?? []].find((run) => run.sessionId === `${a.provider}:${a.sessionId}`) : undefined);
/** It was gone on with after its question was asked: it is at work there now, or waits for something else. What it waits for is what its session says. */
export function wentOn(a: AgentInfo, feed: SshcodeActivity | null): boolean {
  const run = sessionOf(a, feed);
  return !!run && /^(work|ask)$/.test(standing(run));
}
/** The saved runs whose question is still open. One whose session is listed as finished can be one of them. */
export const stillWaiting = (natives: Iterable<AgentInfo>, feed: SshcodeActivity | null) => [...natives].filter((a) => a.status === 'needs_input' && !wentOn(a, feed));
/** Everything a way back to a saved run is made of: another app, session, project or folder is another way back. */
export const savedIdentity = ({ native, building, project, app, source }: WorkItem) => JSON.stringify([native ?? '', building, project, app, source.id ?? '', source.open?.href ?? '', source.where]);
/** All of it, in no order. */
export function allWork(feed: SshcodeActivity | null, natives: Iterable<AgentInfo>, buildingOf: (run: SshcodeRun) => string | undefined): WorkItem[] {
  const names = new Map(feed?.projects.map((p) => [p.id, p.name]));
  const items = new Map<string, WorkItem>(), saved = [...natives];
  const asking = new Set(stillWaiting(saved, feed).map((a) => `${a.provider}:${a.sessionId}`));
  // What is going on now comes first, so it is what a session is listed as.
  for (const run of [...feed?.active ?? [], ...feed?.recent ?? []]) {
    const key = workKey(run);
    if (items.has(key)) continue;
    items.set(key, { id: `sshcode:${run.residentId}`, key, project: projectLabel(names.get(run.projectId) ?? ''), building: buildingOf(run) ?? '', app: appName(run.provider), inside: run.threadId ? 'SSHCode' : '',
      standing: run.sessionId && asking.has(run.sessionId) ? 'ask' : standing(run), step: stepWords(run), at: run.finishedAt ?? run.startedAt ?? null, ended: !!run.finishedAt, source: sourceOf(run), run });
  }
  for (const a of notTakenUp(saved, feed)) {
    items.set(`openworld:${a.id}`, { id: `openworld:${a.id}`, key: `openworld:${a.id}`, project: projectLabel(a.repo), building: a.repo, app: appName(a.provider), inside: 'Agent Lab',
      standing: a.status === 'needs_input' ? 'ask' : a.status === 'error' ? 'error' : 'done', step: '', at: a.endedAt ?? a.startedAt, ended: !!a.endedAt, native: a.id, source: savedSource(a) });
  }
  return [...items.values()];
}
/** The list: who needs you first, and only the latest of what is finished. */
export function workItems(feed: SshcodeActivity | null, natives: Iterable<AgentInfo>, buildingOf: (run: SshcodeRun) => string | undefined, scope = ''): WorkItem[] {
  let over = 0;
  return allWork(feed, natives, buildingOf).filter((x) => !scope || x.building === scope)
    .sort((a, b) => RANK[a.standing] - RANK[b.standing] || (b.at ?? '').localeCompare(a.at ?? '') || a.key.localeCompare(b.key))
    .filter((x) => RANK[x.standing] < 2 || over++ < RECENT);
}

/** One line for all of it: "2 need you, 3 working". '' when nobody is at work. */
export function summary(items: WorkItem[]): string {
  const n = (s: Standing) => items.filter((x) => x.standing === s).length, ask = n('ask'), work = n('work');
  return [ask ? `${ask} ${ask === 1 ? 'needs' : 'need'} you` : '', work ? `${work} working` : ''].filter(Boolean).join(', ');
}
/** Which of several alike it is: the end of its id, as much of it as tells it from the others. */
export function mark(item: WorkItem, all: WorkItem[]): string {
  const plain = (x: WorkItem) => (x.run?.threadId ?? x.run?.sessionId ?? x.native ?? '').replace(/[^\w-]/g, '');
  const mine = plain(item), others = all.filter((x) => x.key !== item.key && x.project === item.project && x.app === item.app).map(plain);
  if (!others.length || mine.length < 4) return '';
  const long = [4, 8, 12, 24, 36].find((n) => !others.some((id) => id.slice(-n) === mine.slice(-n)));
  return long ? mine.slice(-long) : '';
}
