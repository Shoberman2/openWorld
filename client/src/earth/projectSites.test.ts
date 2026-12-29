import assert from 'node:assert/strict';
import test from 'node:test';
import { ProjectSites, placeWanted } from './projectSites.ts';

type Repo = { name: string };
type Site = { repo: Repo };
function city(...names: string[]) {
  const sites: Site[] = names.map((name) => ({ repo: { name } })), shown = new Set<string>(names), gone: string[] = [], builds: { name: string; ready: () => void; fail: () => void }[] = [];
  const at = { ground: {} as object | null };
  const all = new ProjectSites<Repo, Site, string>(sites, {
    choose: (repos) => repos.map((repo) => ({ repo })), build: (site) => new Promise((done, no) => { builds.push({ name: site.repo.name, ready: () => done(site.repo.name), fail: () => no(new Error('no picture')) }); }),
    here: () => at.ground, show: (g) => { shown.add(g); }, hide: (g) => { shown.delete(g); }, gone: (g) => { gone.push(g); },
  });
  sites.forEach((site) => all.adopt(site, site.repo.name));
  const list = () => sites.map((s) => s.repo.name).sort();
  return { list, shown, gone, builds, at, reserved: () => all.reserved.map((s) => s.repo.name).sort(), api: { addProjectSites: all.add.bind(all), removeProjectSites: all.remove.bind(all), letGo: all.letGo.bind(all) }, settle: () => new Promise((done) => setTimeout(done, 5)) };
}
const names = (sites: Site[]) => sites.map((s) => s.repo.name);

test('a project hidden while its building was made gets none', async () => {
  const c = city('Repo');
  let wanted = new Set(['A', 'B']);
  const placing = placeWanted([{ name: 'A' }, { name: 'B' }], (r) => wanted.has(r.name), c.api);
  await c.settle();
  wanted = new Set(['B']);
  c.builds.forEach((b) => b.ready());
  assert.deepEqual(names(await placing), ['B']);
  assert.deepEqual([c.list(), [...c.shown].sort()], [['B', 'Repo'], ['B', 'Repo']]);
});

test('hidden just after it went up, it comes down again', async () => {
  const c = city('Repo');
  let wanted = true;
  // The city puts it up; before whoever asked hears of it, everything is hidden.
  const late = { ...c.api, addProjectSites: async (repos: Repo[], want: (r: Repo) => boolean) => { const got = await c.api.addProjectSites(repos, want); wanted = false; return got; } };
  const placing = placeWanted([{ name: 'A' }], () => wanted, late);
  await c.settle();
  c.builds[0].ready();
  assert.deepEqual(await placing, []);
  assert.deepEqual([c.list(), [...c.shown]], [['Repo'], ['Repo']]);
  // Shown again, it can have its building after all.
  wanted = true;
  const again = placeWanted([{ name: 'A' }], () => wanted, c.api);
  await c.settle();
  c.builds[1].ready();
  assert.deepEqual(names(await again), ['A']);
});

test('two reads that want the same building get one, and leaving the city stops it', async () => {
  const c = city();
  const first = c.api.addProjectSites([{ name: 'A' }]), second = c.api.addProjectSites([{ name: 'A' }]);
  await c.settle();
  assert.equal(c.builds.length, 1);
  c.builds[0].ready();
  assert.deepEqual([names(await first), names(await second), c.list()], [['A'], [], ['A']]);
  const away = c.api.addProjectSites([{ name: 'B' }]);
  await c.settle();
  c.at.ground = {};
  c.builds[1].ready();
  assert.deepEqual([await away, c.list()], [[], ['A']]);
});

test('buildings are taken down by name, the ones from the start too', () => {
  const c = city('Repo', 'Folder', 'Other');
  c.api.removeProjectSites(new Set(['Folder', 'Unknown']));
  assert.deepEqual([c.list(), [...c.shown].sort()], [['Other', 'Repo'], ['Other', 'Repo']]);
});

test('what is taken down for now comes back as it was, and what is hidden for sure is forgotten', async () => {
  const c = city('Repo', 'Mine', 'Other');
  c.api.removeProjectSites(new Set(['Mine', 'Other']), true);
  assert.deepEqual([c.list(), [...c.shown], c.reserved()], [['Repo'], ['Repo'], ['Mine', 'Other']]);
  assert.deepEqual(names(await c.api.addProjectSites([{ name: 'Mine' }])), ['Mine']);
  // Nothing was built for it, and only what may be shown came back.
  assert.deepEqual([c.builds.length, c.list(), c.reserved()], [0, ['Mine', 'Repo'], ['Other']]);
  c.api.removeProjectSites(new Set());
  assert.deepEqual(c.reserved(), []);
  const again = c.api.addProjectSites([{ name: 'Other' }]);
  await c.settle();
  assert.equal(c.builds.length, 1);
  c.builds[0].ready();
  assert.deepEqual(names(await again), ['Other']);
});

test('one that comes back has the size and the place in the plan that it had, and what else is known of it now', async () => {
  type Planned = { name: string; tier: string; rank?: number; about: string };
  const site = { repo: { name: 'Mine', tier: 'landmark', rank: 1, about: 'before' } as Planned }, sites = [site], shown = new Set(['Mine']);
  const all = new ProjectSites<Planned, typeof site, string>(sites, {
    choose: () => assert.fail('it has a building'), build: () => assert.fail('it has a building'), here: () => sites, show: (g) => { shown.add(g); }, hide: (g) => { shown.delete(g); },
    again(was, repo) { repo.tier = was.repo.tier; repo.rank = was.repo.rank; was.repo = repo; },
  });
  all.adopt(site, 'Mine');
  all.remove(new Set(['Mine']), true);
  assert.deepEqual([sites, all.reserved, shown.size], [[], [site], 0]);
  await all.add([{ name: 'Mine', tier: 'small', about: 'now' }]);
  assert.deepEqual([sites, sites[0] === site, all.reserved, [...shown]], [[{ repo: { name: 'Mine', tier: 'landmark', rank: 1, about: 'now' } }], true, [], ['Mine']]);
});

test('coming back and being built at once: hidden again meanwhile, neither stays', async () => {
  const c = city('Mine');
  c.api.removeProjectSites(new Set(['Mine']), true);
  let shown = true;
  const placing = placeWanted([{ name: 'Mine' }, { name: 'New' }], () => shown, c.api);
  await c.settle();
  assert.deepEqual([c.list(), [...c.shown], c.reserved()], [[], [], ['Mine']]);
  shown = false;
  c.api.removeProjectSites(new Set());
  c.builds[0].ready();
  assert.deepEqual([await placing, c.list(), [...c.shown]], [[], [], []]);
});

test('one that comes back waits for the new one beside it, and nothing is up that the city has not been told of', async () => {
  // The city takes down what it was told of, and nothing else (as main.ts does).
  const told = new Set<string>(['Repo', 'Mine']);
  const c = city('Repo', 'Mine');
  let shown = true;
  const hide = (sure: boolean) => { shown = false; const gone = [...told].filter((n) => n !== 'Repo'); c.api.removeProjectSites(new Set(gone), !sure); gone.forEach((n) => told.delete(n)); if (sure) c.api.removeProjectSites(new Set()); };
  const place = () => placeWanted([{ name: 'Mine' }, { name: 'New' }], () => shown, c.api).then((up) => { up.forEach((s) => told.add(s.repo.name)); return names(up); });
  const seen = () => [c.list(), [...c.shown].sort(), [...told].sort()];
  const only = [['Repo'], ['Repo'], ['Repo']], all = Array.from({ length: 3 }, () => ['Mine', 'New', 'Repo']);
  hide(false);

  // The new one fails: neither is up, and the one that waits keeps its place.
  shown = true;
  const failing = place();
  await c.settle();
  assert.deepEqual(seen(), only);
  c.builds[0].fail();
  await assert.rejects(failing, /no picture/);
  assert.deepEqual([seen(), c.reserved()], [only, ['Mine']]);

  // Hidden while the new one is slow, first for now and then for sure. It ends well or badly: nothing is up.
  for (const end of ['ready', 'fail'] as const) for (const sure of [false, true]) {
    shown = true;
    const slow = place(), n = c.builds.length;
    slow.catch(() => null);
    await c.settle();
    hide(sure);
    for (const b of c.builds.slice(n)) b[end]();
    await slow.catch(() => []);
    assert.deepEqual(seen(), only, `${end} ${sure}`);
    // Later it all works again.
    shown = true;
    const later = place(), from = c.builds.length;
    await c.settle();
    for (const b of c.builds.slice(from)) b.ready();
    assert.deepEqual((await later).sort(), ['Mine', 'New']);
    assert.deepEqual(seen(), all);
    hide(false);
    c.api.removeProjectSites(new Set());
    // (Mine alone was set aside: New is to be made again.)
    shown = true;
    const again = place(), then = c.builds.length;
    await c.settle();
    for (const b of c.builds.slice(then)) b.ready();
    await again;
    c.api.removeProjectSites(new Set(['New']));
    told.delete('New');
    hide(false);
  }

  // Hidden for sure and shown again while it waits: its old place is not used. Away from the city, nothing goes up.
  shown = true;
  const turned = place(), n = c.builds.length;
  await c.settle();
  hide(true);
  shown = true;
  for (const b of c.builds.slice(n)) b.ready();
  assert.deepEqual(await turned, ['New']);
  hide(false);
  shown = true;
  const away = placeWanted([{ name: 'New' }, { name: 'Other' }], () => shown, c.api), m = c.builds.length;
  await c.settle();
  c.at.ground = {};
  for (const b of c.builds.slice(m)) b.ready();
  assert.deepEqual([await away, seen(), c.reserved()], [[], only, ['New']]);
});

test('one that will not come back leaves its building, and the others keep theirs', () => {
  const c = city('A', 'B', 'C');
  c.api.removeProjectSites(new Set(['A', 'B']), true);
  c.api.letGo(['A', 'C', 'nobody']);
  assert.deepEqual([c.gone, c.reserved(), c.list()], [['A'], ['B'], ['C']]);
});

test('what is never shown again is let go of, once, and what is only put aside is not', async () => {
  const c = city('A', 'B', 'C');
  c.api.removeProjectSites(new Set(['A']), true);
  assert.deepEqual(c.gone, []);
  c.api.removeProjectSites(new Set(['B']));
  assert.deepEqual(c.gone.sort(), ['A', 'B'], 'for good now, and with it the one from before');
  // One that is built for nobody: hidden meanwhile, or you are in another city by then.
  let wanted = true;
  const placing = c.api.addProjectSites([{ name: 'D' }], () => wanted);
  await c.settle(); wanted = false; c.builds[0].ready(); await placing;
  const away = c.api.addProjectSites([{ name: 'E' }]);
  await c.settle(); c.at.ground = {}; c.builds[1].ready(); await away;
  assert.deepEqual([c.gone.sort(), c.list()], [['A', 'B', 'D', 'E'], ['C']]);
});
