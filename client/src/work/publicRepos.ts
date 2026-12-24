// Which of your repos everybody may see. While private projects are hidden (or nobody can say whether they are), what the
// server sends about a repo is only taken in when it is one of these, whenever it was asked for and however it came.
import type { Repo } from '../../../shared/types.ts';
import { onLive, onLiveClose } from '../api.ts';
import { projects } from './projects.ts';

const open = new Set<string>();
/** The public ones by GitHub's own id, with their name: a name alone can go to another repo, also one of another account. */
type Public = Map<string, { name: string; /** The first of the lists that had it like this, one after the other up to now. */ since: number }>;
let lists = 0;
function ids(repos: Pick<Repo, 'id' | 'name'>[], before?: Public): Public {
  const n = ++lists, now: Public = new Map();
  for (const repo of repos) {
    if (!repo.id) continue;
    const name = repo.name.toLowerCase(), was = before?.get(repo.id);
    now.set(repo.id, { name, since: was?.name === name ? was.since : n });
  }
  return now;
}
let listed = ids([]);
/** What the server said last, without being asked (null: nothing yet). Any list that was asked for can be older than that. */
let told: Public | null = null;
/** Cut off from the server: what is public may change and change back without a word of it here. */
let cut = false;
onLiveClose(() => { cut = true; });
const listeners = new Set<() => void>();
/** Runs when the server has another list of your repos, or none: a clip that was public may be so no more. */
export function onPublicRepos(fn: () => void) { listeners.add(fn); }
onLive((msg) => {
  if (msg.type !== 'clips:public') return;
  told = ids(msg.repos, cut ? undefined : told ?? listed);
  cut = false;
  listeners.forEach((fn) => fn());
});

/** The newest list of your repos. One that is not in it, or says that it is private, is not for showing. */
export function knowRepos(repos: Pick<Repo, 'id' | 'name' | 'isPrivate'>[]) {
  open.clear();
  const shown = repos.filter((repo) => repo.isPrivate === false);
  for (const repo of shown) open.add(repo.name.toLowerCase());
  listed = ids(shown, listed);
}
export const mayShow = (repo: string) => !projects.hidden || open.has(repo.toLowerCase());
/** This very repo in the server's newest word, if it is public by that. */
const known = ({ id, name }: Pick<Repo, 'id' | 'name'>) => { const it = id ? (told ?? listed).get(id) : undefined; return it?.name === name.toLowerCase() ? it : undefined; };
/** The same of this very repo and by the server's newest word, for a clip of it. */
export const mayShowClip = (repo: Pick<Repo, 'id' | 'name'>) => !projects.hidden || !!known(repo);
/**
 * Since when this very repo is public without a break, hidden or shown (0: it is not, or nobody can say). It was public all
 * the time from one moment to another when both have the same answer, and it is not 0.
 */
export const publicSince = (repo: Pick<Repo, 'id' | 'name'>) => (cut ? 0 : known(repo)?.since ?? 0);
