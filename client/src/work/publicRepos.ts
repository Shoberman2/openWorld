// Which of your repos everybody may see. While private projects are hidden (or nobody can say whether they are), what the
// server sends about a repo is only taken in when it is one of these, whenever it was asked for and however it came.
import type { Repo } from '../../../shared/types.ts';
import { projects } from './projects.ts';

const open = new Set<string>();
/** The newest list of your repos. One that is not in it, or says that it is private, is not for showing. */
export function knowRepos(repos: Pick<Repo, 'name' | 'isPrivate'>[]) {
  open.clear();
  for (const repo of repos) if (repo.isPrivate === false) open.add(repo.name.toLowerCase());
}
export const mayShow = (repo: string) => !projects.hidden || open.has(repo.toLowerCase());
