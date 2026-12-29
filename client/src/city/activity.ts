import { nameKey } from '../../../shared/names.ts';
import type { Repo, LocalIdeActivity, LocalIdeProject } from '../../../shared/types.ts';
import { DEMO } from '../demo.ts';
import { demoFeed } from '../work/demoFeed.ts';
import type { FreshFeed } from '../work/sourceReturn.ts';

async function readFeed(url: string): Promise<FreshFeed> {
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(4000) });
  if (!response.ok) throw new Error('Local IDE feed unavailable');
  const feed = await response.json() as { available: boolean; activity?: LocalIdeActivity; unsure?: string[] };
  return { activity: feed.available ? feed.activity ?? null : null, unsure: feed.unsure ?? [] };
}
export const fetchLocalIdeActivity = async () => (DEMO ? demoFeed.read(Date.now() / 1000) : (await readFeed('/api/localide/activity')).activity);
/** The same, asked now and looked up now: what is done with a session goes by this and not by the last look around. */
export const fetchFreshActivity = async (): Promise<FreshFeed> => (DEMO ? { activity: demoFeed.read(Date.now() / 1000), unsure: [] } : readFeed('/api/localide/activity?fresh=1'));

/** The repository a project is, by what its owner wrote down (`repo`) or by its name, and else its own name. */
export function projectKey(project: Pick<LocalIdeProject, 'name' | 'repo'>, repos: Pick<Repo, 'name'>[]) {
  for (const name of [project.repo, project.name]) { const repo = name && repos.find((r) => nameKey(name) === nameKey(r.name)); if (repo) return repo.name; }
  return project.name;
}

export function activityRepo(project: LocalIdeProject): Repo {
  return {
    name: project.name, fullName: project.name, owner: '', description: project.id.startsWith('folder:') ? 'Project folder' : 'Local IDE project', url: '', homepageUrl: '',
    isPrivate: true, language: null, languageColor: null, stars: 0, diskKb: 0, commits: 0, prs: 0,
    pushedAt: '', createdAt: '', tier: 'small', score: 0, hasLogo: false, brandColor: '#88654f', localideProject: project.id,
  };
}
