// The project buildings that come and go while the city is open. Making one takes a moment, and what may be shown can
// change in that moment: so what is wanted is asked again when it is ready, just before it is put up.
interface Named { repo: { name: string } }

export class ProjectSites<R extends { name: string }, S extends Named & { repo: R }, G> {
  private built = new Map<S, G>();
  private aside = new Map<string, { site: S; group: G }>();
  private line: Promise<unknown> = Promise.resolve();
  /** `sites` is everybody's list: it is changed in place. `here`: the ground they stand on now, or null when it is not on show. */
  constructor(private sites: S[], private o: { choose(repos: R[]): S[]; build(site: S): Promise<G>; here(): unknown; show(group: G): void; hide(group: G): void; /** It is not on show, and never will be again. */ gone?(group: G): void; /** One comes back to the building it had: what is known of it now goes there. */ again?(site: S, repo: R): void }) {}

  /** The ones taken down for now. Their buildings are not for another project meanwhile. */
  get reserved() { return [...this.aside.values()].map(({ site }) => site); }
  /** One that was there from the start. */
  adopt(site: S, group: G) { this.built.set(site, group); }

  /** One call at a time, so no project gets two buildings and no building two projects. */
  add(repos: R[], wanted: (repo: R) => boolean = () => true): Promise<S[]> {
    const turn = this.line.then(() => this.place(repos, wanted));
    this.line = turn.catch(() => null);
    return turn;
  }
  private async place(repos: R[], wanted: (repo: R) => boolean): Promise<S[]> {
    const here = this.o.here(), known = new Set(this.sites.map((site) => site.repo.name));
    const missing = repos.filter((repo) => !known.has(repo.name) && wanted(repo));
    if (!here || !missing.length) return [];
    // What was only set aside goes back as it was, but with the rest: until this is over, nobody else knows it is there.
    const waiting = new Map(missing.flatMap((repo) => { const was = this.aside.get(repo.name); return was ? [[repo, was] as const] : []; }));
    const fresh = missing.filter((repo) => !waiting.has(repo)), chosen = fresh.length ? this.o.choose(fresh) : [];
    const groups = await Promise.all(chosen.map((site) => this.o.build(site)));
    if (this.o.here() !== here) { for (const group of groups) this.o.gone?.(group); return []; }
    const up: S[] = [];
    const put = (site: S, group: G) => { this.put(site, group); up.push(site); };
    for (const [repo, was] of waiting) {
      // Hidden for sure meanwhile, its place is not kept any more.
      if (!wanted(repo) || this.aside.get(repo.name) !== was) continue;
      this.aside.delete(repo.name);
      if (this.o.again) this.o.again(was.site, repo); else was.site.repo = repo;
      put(was.site, was.group);
    }
    chosen.forEach((site, i) => { if (wanted(site.repo)) put(site, groups[i]); else this.o.gone?.(groups[i]); });
    return up;
  }
  private put(site: S, group: G) {
    this.o.show(group);
    this.built.set(site, group);
    this.sites.push(site);
  }
  /** These will not come back: their buildings are free again. */
  letGo(names: Iterable<string>) {
    for (const name of names) { const was = this.aside.get(name); if (was) { this.aside.delete(name); this.o.gone?.(was.group); } }
  }
  /** `keep`: only for now. Otherwise nothing is kept of any that is down, these and the ones from before. */
  remove(names: Set<string>, keep = false) {
    for (let i = this.sites.length - 1; i >= 0; i--) {
      const site = this.sites[i];
      if (!names.has(site.repo.name)) continue;
      this.sites.splice(i, 1);
      const group = this.built.get(site);
      if (group) this.o.hide(group);
      if (group && keep) this.aside.set(site.repo.name, { site, group }); else if (group) this.o.gone?.(group);
      this.built.delete(site);
    }
    if (keep) return;
    for (const { group } of this.aside.values()) this.o.gone?.(group);
    this.aside.clear();
  }
}

/** Put up what is missing and still wanted. What stopped being wanted at the last moment is taken down again. */
export async function placeWanted<R extends { name: string }, S extends Named & { repo: R }>(
  repos: R[], wanted: (repo: R) => boolean, city: { addProjectSites(repos: R[], wanted: (repo: R) => boolean): Promise<S[]>; removeProjectSites(names: Set<string>): void },
): Promise<S[]> {
  const got = await city.addProjectSites(repos, wanted), kept = got.filter((site) => wanted(site.repo));
  if (kept.length < got.length) city.removeProjectSites(new Set(got.filter((site) => !kept.includes(site)).map((site) => site.repo.name)));
  return kept;
}
