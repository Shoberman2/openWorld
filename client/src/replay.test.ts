// "Replay history": offered for the buildings of your own GitHub repos that may be shown, and for no other. You go there and it
// plays: the building goes up, the date and the captions run along. Escape ends it at any moment, and so does hiding private
// projects, unless the repo is known to be public. Whatever ends it, all that it took is given back, and no private name is
// said while they are hidden. The real replay, film and camera, with a page, a city and a server that are played here.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import test, { type TestContext } from 'node:test';
import type { Repo, RepoHistory } from '../../shared/types.ts';
import type { Site } from './place.ts';
import { page, settle, skip } from './page-fixture.ts';

const DAY = 86_400_000, from = Date.UTC(2025, 0, 5);
/** Twenty weeks of a bakery's work, with a release in the middle and somebody who came later. */
const life: RepoHistory = {
  repo: 'Bakery', unit: 'week', buckets: Array.from({ length: 20 }, (_, i) => ({ t: new Date(from + i * 7 * DAY).toISOString(), commits: 5 })), totalCommits: 100,
  firstCommitAt: new Date(from + DAY).toISOString(), createdAt: new Date(from).toISOString(), pushedAt: new Date(from + 139 * DAY).toISOString(),
  releases: [{ tag: 'v1', publishedAt: new Date(from + 60 * DAY).toISOString() }], contributors: [{ login: 'sam', firstAt: new Date(from).toISOString(), commits: 90 }, { login: 'kim', firstAt: new Date(from + 90 * DAY).toISOString(), commits: 10 }],
  source: 'commits', approximate: false, fetchedAt: new Date(from + 139 * DAY).toISOString(),
};
const repoOf = (name: string, more: Partial<Repo> = {}) => ({ name, fullName: `sam/${name}`, isPrivate: false, brandColor: '#aa5500', ...more }) as Repo;

/** A small city with the replay in it. `Shop` and `Bakery` are public, `Vault` is private. */
async function city(ctx: TestContext) {
  const THREE = await import('three'), { installReplay } = await import('./replay.ts'), { projects } = await import('./work/projects.ts'), { knowRepos } = await import('./work/publicRepos.ts'), { api } = await import('./api.ts');
  ctx.mock.timers.enable({ apis: ['setTimeout'] });
  const keys: ((e: Event) => void)[] = [], said: unknown[][] = [], asked: string[] = [], went: string[] = [], fireworks: string[] = [];
  Object.assign(globalThis, { addEventListener: (type: string, fn: (e: Event) => void) => { if (type === 'keydown') keys.push(fn); } });
  (globalThis as unknown as { __ask: object }).__ask = { track: (...what: unknown[]) => { said.push(what); } };
  page.body.replaceChildren();
  const toasts = page.getElementById('toasts'); toasts.replaceChildren(); page.body.append(toasts);
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), scene = new THREE.Scene();
  const site = (repo: Repo, x = 0) => {
    const signs = new THREE.Group(); signs.name = `repo:${repo.name}`; scene.add(signs);
    return { repo, door: V(x), doorOut: V(0, 0, 1), approach: V(x, 0, 3), center: V(x, 0, -10), top: V(x, 40, -10), footprint: [x - 10, 0, x + 10, 0, x + 10, -20, x - 10, -20], signs } as unknown as Site & { signs: { visible: boolean } };
  };
  const bakery = site(repoOf('Bakery')), shop = site(repoOf('Shop'), 200), vault = site(repoOf('Vault', { isPrivate: true }), 400);
  const camera = new THREE.PerspectiveCamera(62, 16 / 9, .25, 30_000); camera.position.set(3, 4, 5); camera.lookAt(9, 1, 2);
  const input = { allowPointerLock: true, freed: 0, dropped: 0, free() { this.freed++; }, consumeMouse() { this.dropped++; return { x: 0, y: 0 }; } }, dayNight = { hour: 16.5, speed: 1 / 60 };
  const it = {
    sites: [bakery, shop, vault], free: true,
    /** What GitHub answers, and the way there: both can be held up. */
    history: async (_: string): Promise<RepoHistory> => life, travel: async () => {},
  };
  Object.assign(api, { history: (name: string) => { asked.push(name); return it.history(name); } });
  knowRepos([bakery, shop, vault].map((s) => s.repo));
  const replay = installReplay({
    engine: { camera }, input, dayNight, scene, sites: () => it.sites, world: { solidTop: () => 0, ray: () => 1 },
    film: { parts: () => [], firework: (repo: string) => { fireworks.push(repo); }, spark() {} }, travelTo: (s: Site) => { went.push(s.repo.name); return it.travel(); }, free: () => it.free,
  } as never);
  // The city clears every message away when they are hidden, right after the replay has heard of it (main.ts).
  const stop = projects.on(() => { if (projects.hidden) toasts.replaceChildren(); });
  const know = (hidden: boolean, sure = true) => { Object.assign(projects, { hidden, sure }); (projects as unknown as { tell(): void }).tell(); };
  know(false);
  ctx.after(stop);
  const chip = page.body.children.find((n) => n.className.includes('ow-replay-chip'))!, film = () => page.body.children.find((n) => n.className === 'ow-replay ow-cine');
  /** The city stands around you after a moment. */
  const arrive = async () => { await settle(); ctx.mock.timers.tick(1200); await settle(); };
  const press = (code: string, more: { metaKey?: boolean } = {}, tagName = 'BODY') => {
    const e = Object.assign(new Event('keydown', { cancelable: true }), { code, stopped: false, ...more });
    Object.defineProperty(e, 'target', { value: { tagName } });
    e.stopImmediatePropagation = () => { e.stopped = true; };
    keys.forEach((fn) => fn(e));
    return e.defaultPrevented && e.stopped;
  };
  const eye = () => [...camera.position.toArray(), ...camera.quaternion.toArray(), camera.fov, camera.near, camera.far], was = eye();
  return {
    it, replay, scene, camera, dayNight, input, asked, went, fireworks, said, know, arrive, press, chip, film, site, bakery, shop, vault, toasts,
    says: () => toasts.children.map((n) => n.textContent),
    /** Nothing of a film is left, and everything is as it was before. `films`: how many there have been. */
    back(why: string, films = 1) {
      assert.deepEqual([replay.busy, chip.hidden, page.body.classList.contains('cinema-mode'), film(), scene.getObjectByName('history-shell')], [false, true, false, undefined, undefined], why);
      assert.deepEqual([eye(), dayNight, input.allowPointerLock, input.dropped], [was, { hour: 16.5, speed: 1 / 60 }, true, films], why);
      assert.ok([bakery, shop, vault].every((s) => s.signs.visible), why);
    },
    counted: () => said.filter(([name]) => name === 'history_replayed').length,
  };
}

test('the building goes up over its history, and at the end everything is given back', { skip }, async (ctx) => {
  const c = await city(ctx);
  void c.replay.play(c.bakery);
  assert.deepEqual([c.asked, c.went, c.replay.busy], [['Bakery'], ['Bakery'], false]);
  assert.deepEqual(c.says(), ['Getting its history from GitHub. <b>Esc</b> to stop.']);
  await c.arrive();
  assert.deepEqual([c.says(), c.replay.busy, c.chip.hidden, c.chip.textContent, page.body.classList.contains('cinema-mode')], [[], true, false, 'Replaying · 14s · Esc to stop', true]);
  // (A click does not catch the mouse meanwhile: the first Escape would only let go of that.)
  assert.deepEqual([c.input.allowPointerLock, c.input.freed], [false, 1]);
  const lines = () => c.film()!.children.map((n) => n.textContent), shell = c.scene.getObjectByName('history-shell')!;
  assert.deepEqual([lines(), shell.visible, c.bakery.signs.visible], [['Jan 2025', '0 commits', ''], true, false]);
  const dates = new Set<string>(), captions = new Set<string>(), left = new Set<string>(), high: number[] = [];
  // The clock of the city runs on, and somebody moves the camera's lens.
  while (c.replay.busy) {
    c.dayNight.hour += .01; c.dayNight.speed = 1;
    c.replay.update(1 / 30);
    if (!c.replay.busy) break;
    const [date, , caption] = lines();
    dates.add(date); captions.add(caption); left.add(c.chip.textContent); high.push(c.camera.position.y);
    if (left.size === 14) assert.deepEqual([shell.visible, c.bakery.signs.visible, lines()[1]], [false, true, '100 commits']);
  }
  assert.deepEqual([...dates], ['Jan 2025', 'Feb 2025', 'Mar 2025', 'Apr 2025', 'May 2025']);
  assert.deepEqual([...left], Array.from({ length: 14 }, (_, i) => `Replaying · ${14 - i}s · Esc to stop`));
  assert.deepEqual([...captions].filter(Boolean), ['First commit · Jan 6, 2025', 'Released v1', 'Busiest month · 25 commits in Mar 2025', 'kim joined', '100 commits · 1 release · 2 contributors']);
  assert.deepEqual(c.fireworks, ['Bakery', 'Bakery']);
  await settle();
  c.back('played to the end');
  assert.deepEqual([c.said, c.says()], [[['history_replayed', {}]], []]);
  assert.equal(c.press('KeyW'), false, 'the keyboard is yours again');
  // Once more, for another one that has no history to go by: it says so.
  c.it.history = async () => ({ ...life, repo: 'Shop', approximate: true });
  void c.replay.play(c.shop);
  await c.arrive();
  assert.match(lines()[3], /^Approximate: /);
});

test('Escape ends it at any moment, and the other keys wait while it plays', { skip }, async (ctx) => {
  const c = await city(ctx);
  assert.equal(c.press('Escape'), false, 'nothing to end');
  void c.replay.play(c.bakery);
  await c.arrive();
  c.replay.update(3);
  // It has the keyboard. (What belongs to the browser or the system goes through.)
  assert.deepEqual([c.press('KeyW'), c.press('KeyF'), c.press('KeyR', { metaKey: true }), c.replay.busy], [true, true, false, true]);
  assert.deepEqual([c.press('Escape'), c.replay.busy], [true, false]);
  await settle();
  c.back('while it played');
  assert.deepEqual([c.press('Escape'), c.press('KeyW'), c.says()], [false, false, []]);
  // On the way there, and while GitHub is asked: nothing comes of it, whatever arrives later. Until then the keys are yours.
  for (const late of ['travel', 'history'] as const) {
    let go = () => {};
    const held = new Promise<void>((ok) => { go = ok; });
    if (late === 'travel') c.it.travel = () => held; else c.it.history = () => held.then(() => life);
    void c.replay.play(c.bakery);
    await c.arrive();
    assert.deepEqual([c.press('KeyW'), c.press('Escape'), c.says().length], [false, true, 0], late);
    go();
    await c.arrive();
    c.back(late);
    Object.assign(c.it, { travel: async () => {}, history: async () => life });
  }
  // Somebody who writes meanwhile has the key.
  void c.replay.play(c.bakery);
  assert.deepEqual(['INPUT', 'TEXTAREA', 'BUTTON'].map((tag) => c.press('Escape', {}, tag)), [false, false, true]);
  await c.arrive();
  assert.deepEqual([c.replay.busy, c.counted()], [false, 1]);
});

test('hidden, only what is known to be public is replayed, and nothing private is named', { skip }, async (ctx) => {
  const c = await city(ctx), { mayReplay } = await import('./replay.ts');
  // Before it is asked for. (Not known for sure is hidden as well.)
  for (const sure of [true, false]) {
    c.know(true, sure);
    assert.deepEqual([c.bakery.repo, c.vault.repo, repoOf('Nowhere')].map(mayReplay), [true, false, false]);
    await c.replay.play(c.vault);
    assert.deepEqual([c.asked, c.went, c.says()], [[], [], []]);
  }
  c.know(false);
  assert.equal(mayReplay(c.vault.repo), true);
  // On the way there, while GitHub is asked, in the moment before it begins, and while it plays: it ends at once.
  let films = 0;
  for (const when of ['travel', 'history', 'soon', 'playing'] as const) for (const sure of [true, false]) {
    let go = () => {};
    const held = new Promise<void>((ok) => { go = ok; }), why = `${when} ${sure}`;
    if (when === 'travel') c.it.travel = () => held; else if (when === 'history') c.it.history = () => held.then(() => { throw new Error('Vault is not here'); });
    void c.replay.play(c.vault);
    if (when === 'soon') await settle(); else await c.arrive();
    if (when === 'playing') { films++; c.replay.update(2); }
    assert.equal(c.replay.busy, when === 'playing', why);
    c.know(true, sure);
    assert.equal(c.replay.busy, false, why);
    await settle();
    assert.deepEqual(c.says(), ['That project is hidden now, so its history is not replayed.'], why);
    go();
    await c.arrive();
    c.back(why, films);
    assert.equal(c.says().length, 1, why);
    c.toasts.replaceChildren();
    Object.assign(c.it, { travel: async () => {}, history: async () => life });
    c.know(false);
  }
  assert.equal(c.counted(), films);
  // One that everybody may see goes on.
  void c.replay.play(c.bakery);
  c.know(true);
  await c.arrive();
  assert.equal(c.replay.busy, true);
  c.know(true, false);
  c.replay.update(2);
  assert.equal(c.replay.busy, true);
  c.press('Escape');
  await settle();
  c.back('a public one', films + 1);
});

test('what goes wrong is said plainly, and without a name while they are hidden', { skip }, async (ctx) => {
  const c = await city(ctx);
  c.it.history = async () => { throw new Error('no answer about <Vault>'); };
  await c.replay.play(c.vault);
  assert.deepEqual(c.says(), ["Couldn't replay the history: no answer about &lt;Vault&gt;"]);
  // (It is about your work: it goes when that is hidden.)
  assert.ok('work' in c.toasts.children[0].dataset);
  c.toasts.replaceChildren();
  c.know(true);
  await c.replay.play(c.bakery);
  assert.deepEqual(c.says(), ["Couldn't replay the history."]);
  c.know(false);
  c.toasts.replaceChildren();
  // You went on to something else, or the building is gone: it does not come over that.
  c.it.history = async () => life;
  for (const wrong of [{ free: false }, { sites: [] }]) {
    const were = { ...c.it };
    Object.assign(c.it, wrong);
    void c.replay.play(c.bakery);
    await c.arrive();
    assert.deepEqual(c.says(), ["Couldn't replay the history: you have to be at the building, with nothing else open."]);
    Object.assign(c.it, were);
    c.toasts.replaceChildren();
  }
  c.back('it never began', 0);
  // One that is asked for on the way of another takes its place, and is replayed as it stands there by then.
  void c.replay.play(c.bakery);
  await settle();
  const anew = c.site(c.shop.repo, 900);
  c.it.sites = [c.bakery, anew];
  void c.replay.play(c.shop);
  assert.equal(c.says().length, 1);
  await c.arrive();
  c.replay.update(1);
  assert.deepEqual([c.asked.slice(-2), c.counted(), Math.abs(c.camera.position.x - 900) < 150], [['Bakery', 'Shop'], 1, true]);
  // And while one plays nothing else begins.
  await c.replay.play(c.bakery);
  assert.deepEqual([c.replay.busy, c.asked.at(-1), c.counted()], [true, 'Shop', 1]);
});

test('it is offered in the buildings of your own GitHub repos, and in no other', { skip }, async (ctx) => {
  const c = await city(ctx), { mayReplay } = await import('./replay.ts');
  const others: Partial<Repo>[] = [{ showcase: true }, { localideProject: 'p' }, { chatProject: 'general' }, { business: 'b' }];
  assert.deepEqual([mayReplay(c.bakery.repo), mayReplay(c.vault.repo), ...others.map((o) => mayReplay(repoOf('Bakery', o)))], [true, true, false, false, false, false]);
  // The web demo has no GitHub to ask.
  (nodeModule as unknown as { registerHooks(h: object): void }).registerHooks({ resolve: (name: string, at: { parentURL?: string }, next: (name: string, at: object) => unknown) =>
    (/\/demo\.ts$/.test(name) && /[?&]web/.test(at.parentURL ?? '') ? { url: 'data:text/javascript,export const DEMO = true;', format: 'module', shortCircuit: true } : next(name, at)) });
  const web = './replay.ts?web', demo = await import(web) as typeof import('./replay.ts');
  assert.deepEqual([demo.mayReplay === mayReplay, demo.mayReplay(c.bakery.repo)], [false, false]);
  // The one way in: the building that is opened up. It closes, and that very building is replayed.
  const main = readFileSync(new URL('./main.ts', import.meta.url), 'utf8'), open = /async function openBuilding\([\s\S]*?\n {2}\}/.exec(main)![0];
  assert.ok(open.includes("...(mayReplay(repo) ? [{ label: 'Replay history', run: () => { closeFloors(); void replay.play(site); } }] : []),"));
  assert.equal(main.match(/replay\.play\(/g)?.length, 1);
  // Not over a room, a map, a panel or a photo, and not from far away.
  const free = /free: \(\) => ([^\n]*),\n/.exec(main)![1];
  for (const word of ['!interior', '!generic', '!busy', '!floors', '!photo.active', '!overlook.active', '!panelOpen()', '!engine.renderer.xr.isPresenting', 'sitesHere()']) assert.ok(free.split(' && ').includes(word), word);
});
