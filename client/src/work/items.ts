// The work going on in the city as one short list: a session is there once, however many runs it has had, under words
// that are safe for anyone to read (shared/work.ts). Rules only: panel.ts draws them.
import type { AgentInfo, LocalIdeActivity, LocalIdeRun } from '../../../shared/types.ts';
import { opsKey } from '../studio/city.ts';
import { appName, holderOf, projectLabel, savedSource, sourceOf, standing, stepWords, wasCut, workKey, type Source, type Standing } from '../../../shared/work.ts';

export interface WorkItem {
  /** Its agent in the city ("localide:<resident>", "openworld:<agent>"). */
  id: string;
  /** The same work after another turn: what an open page holds on to. */
  key: string;
  /** What it is about, in a few words. '' when nobody knows, or when it may hold something private. */
  title: string;
  project: string;
  /** The name of its building ('' when it has none here). */
  building: string;
  app: string;
  /** The app that holds it, when that is not the one named already. */
  inside: string;
  standing: Standing;
  /** It is over, and was not through. */
  cut?: boolean;
  /** What it is doing, while it works. */
  step: string;
  at: string | null;
  /** `at` is when it ended, not when it began. */
  ended: boolean;
  source: Source;
  /** No session: it stands for something that Operations does by itself or waits for, and this is that, as its own pages know it ("work t_1", "ask a_1"). */
  ops?: string;
  /** A run that Agent Lab left in an earlier version, by its id there. */
  native?: string;
  run?: LocalIdeRun;
}
const RANK: Record<Standing, number> = { ask: 0, work: 1, queued: 2, error: 3, done: 4 };
/** Finished work that stays on the list. */
const RECENT = 12;

/** Saved runs whose session is not in the feed. One that was taken up again in a terminal is that session, and there once. */
export function notTakenUp(natives: Iterable<AgentInfo>, feed: LocalIdeActivity | null): AgentInfo[] {
  const there = new Set([...feed?.active ?? [], ...feed?.recent ?? []].map((run) => run.sessionId));
  return [...natives].filter((a) => !a.sessionId || !there.has(`${a.provider}:${a.sessionId}`));
}
/** That session of a saved run in the feed, while it is there. */
export const sessionOf = (a: AgentInfo, feed: LocalIdeActivity | null) => (a.sessionId ? [...feed?.active ?? [], ...feed?.recent ?? []].find((run) => run.sessionId === `${a.provider}:${a.sessionId}`) : undefined);
/** It was gone on with after its question was asked: it is at work there now, or waits for something else. What it waits for is what its session says. */
export function wentOn(a: AgentInfo, feed: LocalIdeActivity | null): boolean {
  const run = sessionOf(a, feed);
  return !!run && /^(work|ask)$/.test(standing(run));
}
/** The saved runs whose question is still open. One whose session is listed as finished can be one of them. */
export const stillWaiting = (natives: Iterable<AgentInfo>, feed: LocalIdeActivity | null) => [...natives].filter((a) => a.status === 'needs_input' && !wentOn(a, feed));
/** Everything a way back to a saved run is made of: another app, session, project or folder is another way back. */
export const savedIdentity = ({ native, building, project, app, source }: WorkItem) => JSON.stringify([native ?? '', building, project, app, source.id ?? '', source.open?.href ?? '', source.where]);
/** All of it, in no order. */
export function allWork(feed: LocalIdeActivity | null, natives: Iterable<AgentInfo>, buildingOf: (run: LocalIdeRun) => string | undefined): WorkItem[] {
  const names = new Map(feed?.projects.map((p) => [p.id, p.name]));
  const items = new Map<string, WorkItem>(), saved = [...natives];
  const asking = new Set(stillWaiting(saved, feed).map((a) => `${a.provider}:${a.sessionId}`));
  // What is going on now comes first, so it is what a session is listed as.
  for (const run of [...feed?.active ?? [], ...feed?.recent ?? []]) {
    const key = workKey(run), ops = opsKey(run);
    if (items.has(key)) continue;
    items.set(key, { id: `localide:${run.residentId}`, key, title: run.studio?.title || run.title, ...(ops ? { ops } : {}), project: projectLabel(names.get(run.projectId) ?? ''), building: buildingOf(run) ?? '', app: appName(run.provider), inside: holderOf(run),
      standing: run.sessionId && asking.has(run.sessionId) ? 'ask' : standing(run), ...(wasCut(run) ? { cut: true } : {}), step: stepWords(run), at: run.finishedAt ?? run.startedAt ?? null, ended: !!run.finishedAt, source: sourceOf(run), run });
  }
  for (const a of notTakenUp(saved, feed)) {
    items.set(`openworld:${a.id}`, { id: `openworld:${a.id}`, key: `openworld:${a.id}`, title: '', project: projectLabel(a.repo), building: a.repo, app: appName(a.provider), inside: 'Agent Lab',
      standing: a.status === 'needs_input' ? 'ask' : a.status === 'error' ? 'error' : 'done', step: '', at: a.endedAt ?? a.startedAt, ended: !!a.endedAt, native: a.id, source: savedSource(a) });
  }
  return [...items.values()];
}
/** The list: who needs you first, and only the latest of what is finished. */
export function workItems(feed: LocalIdeActivity | null, natives: Iterable<AgentInfo>, buildingOf: (run: LocalIdeRun) => string | undefined, scope = ''): WorkItem[] {
  let over = 0;
  return allWork(feed, natives, buildingOf).filter((x) => !scope || x.building === scope)
    .sort((a, b) => RANK[a.standing] - RANK[b.standing] || (b.at ?? '').localeCompare(a.at ?? '') || a.key.localeCompare(b.key))
    .filter((x) => RANK[x.standing] < RANK.error || over++ < RECENT);
}

/** One line for all of it: "2 need you, 3 working, 1 queued". '' when there is none of that. */
export function summary(items: readonly Pick<WorkItem, 'standing'>[]): string {
  const n = (s: Standing) => items.filter((x) => x.standing === s).length, ask = n('ask'), failed = n('error'), work = n('work'), queued = n('queued');
  return [ask ? `${ask} ${ask === 1 ? 'needs' : 'need'} you` : '', failed ? `${failed} failed` : '', work ? `${work} working` : '', queued ? `${queued} queued` : ''].filter(Boolean).join(', ');
}
/** Which of several alike it is: the end of its id, as much of it as tells it from the others. */
export function mark(item: WorkItem, all: WorkItem[]): string {
  const plain = (x: WorkItem) => (x.run?.threadId ?? x.run?.sessionId ?? x.native ?? '').replace(/[^\w-]/g, '');
  const mine = plain(item), others = all.filter((x) => x.key !== item.key && x.project === item.project && x.app === item.app).map(plain);
  if (!others.length || mine.length < 4) return '';
  const long = [4, 8, 12, 24, 36].find((n) => !others.some((id) => id.slice(-n) === mine.slice(-n)));
  return long ? mine.slice(-long) : '';
}
/** What has to stand beside its title to tell it from the rest: nothing, unless another there has the very same one. */
export const twin = (item: WorkItem, all: WorkItem[]): string => (!item.title || all.some((x) => x.key !== item.key && x.title === item.title && x.project === item.project && x.app === item.app) ? mark(item, all) : '');
