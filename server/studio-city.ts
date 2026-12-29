// The sessions of the city and the businesses of Operations: which project is which business, which agent is at which piece of
// work, and the work that no session is known of. They are brought together by folders, repositories and ids. A name that is
// like another one says nothing.
import { homedir } from 'node:os';
import { dirname, isAbsolute, sep } from 'node:path';
import { isAct, ITSELF, studioLink, teamOf, type StudioAsk, type StudioWork } from '../shared/studio.ts';
import type { LocalIdeActivity, LocalIdeProject, LocalIdeRun } from '../shared/types.ts';
import { homeOf, isIn, realOf } from './home-of.ts';
import { withoutEmpty, type Found } from './local-sessions.ts';
import { DAY } from './session-types.ts';
import { businessIn, foldersOf, notePlace, residentKey, type BusinessAt } from './localide.ts';
import type { Premises, Seen } from './studio.ts';

/** What Operations is called here, and what it called itself in the files it wrote for OpenWorld before there was a line to it. */
export const STUDIO = 'Operations';
/** A job that it wrote down like that (local-sessions-reported.ts). */
export const isCard = (s: Pick<Found, 'app' | 'label'>) => s.app === 'other' && s.label === `told:${STUDIO}`;

// ---------- which business a folder is of ----------

const made = new WeakMap<Premises[], BusinessAt>();
/**
 * Which business a folder is of: the one whose folder it is or is in, the innermost one first. A worktree is the repository it was made
 * from, wherever it is. Where no folder says it, the repository on GitHub does. (`places` has the business that matters most first: that one
 * has a folder that two of them name. A repository that two of them have says nothing.) A copy that is only there for a while is of what it
 * is a copy of before it is of whoever keeps it.
 */
export function businessesAt(places: Premises[]): BusinessAt {
  const had = made.get(places);
  if (had) return had;
  const home = realOf(homedir()), folders = new Map<string, string>(), repos = new Map<string, string | null>();
  for (const { id, folder, repo } of places) {
    const at = folder && isAbsolute(folder) ? realOf(folder) : null;
    // (The home folder, or what it is in, is no business: everything would be in it.)
    if (at && at !== dirname(at) && !`${home}${sep}`.startsWith(`${at}${sep}`) && !folders.has(at)) folders.set(at, id);
    if (repo) { const key = repo.toLowerCase(); repos.set(key, repos.has(key) ? null : id); }
  }
  /** The innermost folder of a business around this one. */
  const around = (dir: string): string | null => { for (let at = dir; ; at = dirname(at)) { if (folders.has(at)) return at; if (at === dirname(at)) return null; } };
  const look = (dir: string): ReturnType<BusinessAt> => {
    const { root, there, top, repo, passing } = homeOf(dir), main = realOf(root), here = around(realOf(dir)), id = repo && repos.get(repo.toLowerCase());
    // A copy that is only kept in the folder of another business is not of that one.
    const own = here && !realOf(top).startsWith(here + sep) ? here : passing === 'loose' ? null : around(realOf(there));
    // (Where no folder of a project is known that it is of, that is the one of the business.)
    const of = (at: string) => ({ id: folders.get(at)!, part: passing === 'loose' || at.startsWith(main + sep) || (passing && !isIn(main, at)) ? at : null });
    if (own) return of(own);
    // One that is only there for a while is of the business that has its repository, and else only of whoever keeps it when nobody knows what it is of.
    if (passing && id) return { id, part: (passing === 'loose' && [...folders].find(([, one]) => one === id)?.[0]) || null };
    if (here && !(passing && (repo || passing === 'copy'))) return of(here);
    return id ? { id, part: null } : null;
  };
  // A folder can become a repository, or get another one: what was found out counts for ten minutes. (No more of them are kept than there can be sessions of.)
  const known = new Map<string, { at: number; is: ReturnType<BusinessAt> }>();
  const businessAt: BusinessAt = (dir) => {
    if (!folders.size && !repos.size) return null;
    const last = known.get(dir);
    if (last && performance.now() - last.at < 600_000) return last.is;
    if (known.size >= 500) known.clear();
    const is = look(dir);
    known.set(dir, { at: performance.now(), is });
    return is;
  };
  businessAt.folders = [...folders.keys()];
  made.set(places, businessAt);
  return businessAt;
}

// ---------- the city's list of work ----------

const STATUS = { running: 'running', needs_you: 'waiting', failed: 'failed' } as const;
/** What stands for a piece of work, or a question, that no session is known of. Its title is only in `studio`, where the page expects one. */
const runOf = (id: string, projectId: string, status: string, studio: LocalIdeRun['studio'], href: string, { since, ended, who }: { since: string | null; ended?: string | null; who?: string | null }): LocalIdeRun => ({
  id: `studio:${id}`, residentId: residentKey(`studio:${id}`), projectId, title: `${STUDIO} session`, provider: STUDIO, model: who ?? null, status, startedAt: since ?? undefined, finishedAt: ended ?? null, href, studio,
});

/**
 * The list with what Operations knows in it. While it does not answer, that is only which project is which business and which agent is at
 * which piece of work, as it was: what it does by itself is in the files it wrote (`isCard`), then.
 */
export function withStudio(activity: LocalIdeActivity, { feed, places, port, whose }: Seen, businessAt: BusinessAt, now = Date.now()): LocalIdeActivity {
  if (feed.state === 'off') return activity;
  const names = new Map(feed.businesses.map((b) => [b.id, b.name])), projects = activity.projects.map((p): LocalIdeProject => {
    const business = businessIn(p, businessAt), known = business && names.has(business) ? { ...p, business } : p;
    if (known !== p) notePlace(known, ...foldersOf(p));
    return known;
  });
  const chosen = new Map<string, string>();
  /** The project of a business, made where there is none. What is of no business is with Operations itself. */
  const projectOf = (business: string | null): string => {
    const id = business && names.has(business) ? business : names.has(ITSELF) ? ITSELF : '', had = chosen.get(id);
    if (had) return had;
    // (Of several projects in one business the one that is its whole folder stands for it.)
    const here = projects.filter((p) => id && p.business === id), folder = here.length > 1 && places.find((p) => p.id === id)?.folder, whole = folder && here.find((p) => foldersOf(p).some((dir) => realOf(dir) === realOf(folder)));
    let project = whole || here[0];
    if (!project) projects.push(project = { id: `business:${id}`, name: names.get(id) ?? STUDIO, ...(id ? { business: id } : {}) });
    chosen.set(id, project.id);
    return project.id;
  };

  const byThread = new Map<string, StudioWork>(), met = new Set<string>();
  for (const w of feed.work) if (w.thread && !byThread.has(w.thread)) byThread.set(w.thread, w);
  /** The work that a session is of. (A helper that it asked can have its thread as well, when its own is gone.) */
  const workOf = (run: LocalIdeRun) => (run.threadId && run.parentResidentId !== residentKey(run.threadId) ? byThread.get(run.threadId) : undefined);
  /** An agent is in the building of the business it works for, whichever chat it was started from, and whoever it asked for help is there with it. */
  const moved = new Map<string, string>(), askers = new Map<string, string | undefined>();
  /** A chat about a business that no folder says it is of: Operations knows that by what it was about. (Where its folder is one of a business, that counts.) */
  const about = new Map<string, string>(), placed = new Set(projects.filter((p) => p.business).map((p) => p.id));
  for (const run of [...activity.active, ...activity.recent]) {
    const business = workOf(run)?.business, of = whose?.get(run.threadId ?? '') ?? whose?.get(run.sessionId ?? '');
    if (business) moved.set(run.residentId, projectOf(business));
    if (of && names.has(of)) about.set(run.residentId, projectOf(of));
    askers.set(run.residentId, run.parentResidentId);
  }
  const stands = (run: LocalIdeRun): LocalIdeRun => {
    for (let who: string | undefined = run.residentId, left = 9; who && left; who = askers.get(who), left--) {
      const projectId = moved.get(who) ?? (placed.has(run.projectId) ? undefined : about.get(who));
      if (projectId) return { ...run, projectId };
    }
    return run;
  };
  const at = (run: LocalIdeRun, w: StudioWork): LocalIdeRun => { met.add(w.id); return { ...stands(run), studio: { id: w.id, team: w.team, title: w.title, by: w.by } }; };
  const active = activity.active.map((run) => { const w = workOf(run); return w ? at(run, w) : stands(run); }), recent: LocalIdeRun[] = [];
  for (const run of activity.recent) {
    const w = workOf(run), first = w && !met.has(w.id);
    if (!w) recent.push(stands(run));
    // It asked you something and ended its turn: then it still waits. And one that did not get it done has failed, however its turn ended.
    else if (first && w.state === 'needs_you') active.push({ ...at(run, w), status: 'waiting', finishedAt: null, doing: undefined });
    else recent.push(first && w.state === 'failed' ? { ...at(run, w), status: 'failed' } : at(run, w));
  }

  if (feed.state === 'on') {
    const lately = (w: StudioWork) => w.state === 'running' || w.state === 'needs_you' || (w.state === 'failed' && Date.parse(w.ended ?? '') >= now - DAY);
    for (const w of feed.work) if (!met.has(w.id) && !isAct(w) && lately(w)) {
      (w.state === 'failed' ? recent : active).push(runOf(w.id, projectOf(w.business), STATUS[w.state as keyof typeof STATUS], { id: w.id, team: w.team, title: w.title, by: w.by }, studioLink({ work: w.id }, port), w));
    }
    // A question that a piece of work waits for is told by that. Any other one waits by itself, for you.
    const told = new Set(feed.work.filter((w) => w.state === 'needs_you').map((w) => w.ask));
    const asks = (a: StudioAsk) => runOf(a.id, projectOf(a.business), 'waiting', { id: a.id, team: teamOf(a.title), title: a.title, by: 'you', ...(a.starts ? { starts: true as const } : {}) }, studioLink({ ask: a.id }, port), { since: a.askedAt || null });
    active.push(...feed.asks.filter((a) => !told.has(a.id)).map(asks));
  }
  recent.sort((a, b) => (b.finishedAt ?? '').localeCompare(a.finishedAt ?? ''));
  return withoutEmpty({ ...activity, projects, active, recent: recent.slice(0, 160) });
}
