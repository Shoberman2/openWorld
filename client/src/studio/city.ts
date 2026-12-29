// How Operations looks as a city, in rules only: which building is whose, how tall it is, and who sits on which floor. Nothing here touches the page or the 3D world, so all of it can be tested.
import { nameKey } from '../../../shared/names.ts';
import { ITSELF, LIVELY, lively, teamOf, type StudioBusiness, type StudioFeed, type StudioState, type StudioWork, type Tier } from '../../../shared/studio.ts';
import type { Repo, LocalIdeProject, LocalIdeRun } from '../../../shared/types.ts';
import type { Standing } from '../../../shared/work.ts';
import type { DeskWork } from '../floors/index.ts';
import type { WorkItem } from '../work/items.ts';

/** The more a business matters now, the taller it stands. */
export const SIZE: Record<Tier, Repo['tier']> = { core: 'landmark', active: 'tower', internal: 'midrise', maintain: 'midrise', parked: 'small' };
/** The same five ways to stand, in the words of Operations. */
export const STATE: Record<Standing, StudioState> = { ask: 'needs_you', error: 'failed', work: 'running', queued: 'queued', done: 'done' };

/** The building of a business that has none in the city yet. */
export function businessRepo(b: StudioBusiness, taken: Iterable<string> = []): Repo {
  // (Two buildings cannot have one name: everything in the city is found by it.)
  const names = new Set([...taken].map((n) => n.toLowerCase())), name = names.has(b.name.toLowerCase()) ? `${b.name} (${b.company})` : b.name;
  return {
    name, fullName: name, owner: '', description: b.about ?? 'A business in Operations', url: '', homepageUrl: b.site ?? '',
    isPrivate: true, language: null, languageColor: null, stars: 0, diskKb: 0, commits: 0, prs: 0,
    pushedAt: '', createdAt: '', tier: SIZE[b.tier], score: 0, hasLogo: false, brandColor: '#334155', business: b.id,
  };
}

/**
 * Which building is the one of each business: by the GitHub repo that Operations has for it, then by the project folder the
 * server knows to be its own, then by its name. No building is that of two. Operations itself is in the headquarters.
 */
export function buildingsOf(businesses: readonly StudioBusiness[], repos: readonly Repo[], projects: readonly LocalIdeProject[] = []): Map<string, string> {
  const out = new Map<string, string>(), taken = new Set<string>();
  const give = (b: StudioBusiness, repo: Repo | undefined) => { if (repo && !out.has(b.id) && !taken.has(repo.name)) { out.set(b.id, repo.name); taken.add(repo.name); } };
  const own = repos.filter((r) => !r.showcase);
  for (const b of businesses) if (b.id === ITSELF) give(b, own.find((r) => r.chatProject === 'general'));
  for (const b of businesses) give(b, own.find((r) => r.business === b.id));
  for (const b of businesses) if (b.repo) give(b, own.find((r) => r.fullName.toLowerCase() === b.repo!.toLowerCase()));
  for (const b of businesses) { const mine = projects.filter((p) => p.business === b.id).map((p) => nameKey(p.name)); give(b, own.find((r) => mine.includes(nameKey(r.name)))); }
  for (const b of businesses) give(b, own.find((r) => nameKey(r.name) === nameKey(b.name)));
  return out;
}

/** The repo of Operations itself: it needs no second building beside the headquarters. */
export const isItself = (repo: Pick<Repo, 'fullName'>, feed: StudioFeed) => feed.businesses.some((b) => b.id === ITSELF && b.repo?.toLowerCase() === repo.fullName.toLowerCase());

/** So many projects have the middle of the city, when there are not as many businesses as that. And so many it has with the public ones, where there are fewer of yours. */
const MIDDLE = 12, WITH_GUESTS = 14;
/**
 * Who stands in the middle of the city, in turns, the first one first (earth/downtown.ts): the headquarters and the businesses that are
 * always in view, the more each one matters the sooner; the first projects of a city with few of those; the businesses that are set aside
 * and whatever else somebody is at work in; and what is still left goes to the public ones. Whoever has a later turn moves nobody of an
 * earlier one: so what is there every day is in the same place every day. `homes`: which building is that of which business. `busy`: the
 * names of the projects with somebody in them.
 */
export function planOf(repos: readonly Repo[], homes: ReadonlyMap<string, string>, businesses: readonly StudioBusiness[], busy: ReadonlySet<string>): Repo[][] {
  const of = new Map(businesses.flatMap((b) => { const name = homes.get(b.id); return name ? [[name, b] as const] : []; })), own = repos.filter((r) => !r.showcase), tiers: Tier[] = ['core', 'active', 'internal', 'maintain', 'parked'];
  const first = (r: Repo) => { const b = of.get(r.name); return r.chatProject === 'general' ? 0 : b ? 1 + tiers.indexOf(b.tier) : 9; }, best = (a: Repo, b: Repo) => b.score - a.score || a.name.localeCompare(b.name);
  const always = (r: Repo) => { const b = of.get(r.name); return r.chatProject === 'general' || !!b && LIVELY.has(b.tier); }, known = own.filter((r) => first(r) < 9).sort((a, b) => first(a) - first(b) || a.name.localeCompare(b.name));
  // (One that is set aside and has a project of yours for its building stands where that stands anyway: that somebody begins to work in it moves nobody.)
  const yours = known.filter(always), quiet = known.filter((r) => !always(r)), others = own.filter((r) => first(r) === 9 || quiet.includes(r) && !r.business).sort(best), few = others.slice(0, Math.max(0, MIDDLE - yours.length));
  const more = [...quiet.filter((r) => !few.includes(r)), ...others.slice(few.length).filter((r) => busy.has(r.name) && !quiet.includes(r))], all = yours.length + few.length + more.length;
  return [yours, few, more, all < MIDDLE ? repos.filter((r) => r.showcase).sort(best).slice(0, WITH_GUESTS - all) : []];
}

/** The businesses that are always in the city: what is parked stands there when it already has a building, or when something happens in it. */
export const standing = (feed: StudioFeed) => feed.businesses.filter(lively);

/** What a run stands for in Operations, by the link the server gave it (server/studio-city.ts). '' for a session. */
export function opsKey(run: Pick<LocalIdeRun, 'id' | 'href'> | undefined): string {
  const [, kind, id] = run?.id.startsWith('studio:') ? /[?&](work|ask)=([^&#]+)/.exec(run.href ?? '') ?? [] : [];
  return kind ? `${kind} ${decodeURIComponent(id)}` : '';
}
/** The work of Operations that no session in the city stands for: a session it knows is there once, as that. */
export const loose = (works: readonly StudioWork[], items: readonly WorkItem[]) => {
  const seen = new Set(items.flatMap((x) => [x.run?.studio?.id, x.run?.threadId].filter((id): id is string => !!id)));
  return works.filter((w) => !seen.has(w.id) && !(w.thread && seen.has(w.thread)));
};

/** Who does a piece of work, by name. What is on your own list is yours. */
const doer = (w: StudioWork) => (w.by === 'code' ? 'Plain code' : w.by === 'you' ? 'You' : w.who ?? 'AI agent');
/** Everybody in one building, for the view of its floors: the sessions the city sees, and the work that Operations has there. */
export function desksOf(items: readonly WorkItem[], works: readonly StudioWork[]): DeskWork[] {
  const byId = new Map(works.map((w) => [w.id, w])), byThread = new Map(works.flatMap((w) => (w.thread ? [[w.thread, w] as const] : [])));
  const desks = items.map((x): DeskWork => {
    const its = x.run?.studio, known = (its && byId.get(its.id)) || (x.run?.threadId && byThread.get(x.run.threadId)) || null;
    return {
      key: x.key, team: known?.team ?? its?.team ?? teamOf(x.title), state: STATE[x.standing], title: known?.title ?? (x.title || x.project), who: known && x.ops ? doer(known) : x.inside ? `${x.app} in ${x.inside}` : x.app,
      provider: x.run?.provider ?? x.app, model: x.run?.model ?? null, since: x.ended ? null : x.at, ended: x.ended ? x.at : null, note: x.step && x.step !== 'Working' ? x.step : known?.note ?? '',
    };
  });
  for (const w of loose(works, items)) desks.push({
    key: `studio ${w.id}`, team: w.team, state: w.state, title: w.title, who: doer(w),
    provider: w.by === 'agent' ? w.who ?? '' : '', model: null, since: w.since, ended: w.ended, note: w.note ?? '',
  });
  return desks;
}
