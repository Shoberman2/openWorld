// The clip that was just made, when private repos are hidden: one that is not known to be of a public repo plays nowhere, has
// no address and cannot be downloaded, whether it was open already or comes later, and also when its repo is public no more
// or another repo has its name. It is saved all the same and counted once, and it is back when they are shown. Where it is
// kept is not said meanwhile. One that was given up while it was made ready leaves the next one alone. What it is of counts
// only if that was public all the while it was filmed, and only as the server saved it. The choices on the sheet are the
// ones that may be shown. The real studio with a page and a recorder that are played here, and a server that is played or
// (at the end) the real one.
import assert from 'node:assert/strict';
import { once as heard } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, request, type IncomingMessage } from 'node:http';
import * as nodeModule from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { duplexPair } from 'node:stream';
import { setImmediate as turn } from 'node:timers/promises';
import test from 'node:test';
import type { ClipInfo, ServerMsg } from '../../shared/types.ts';

const hooks = (nodeModule as unknown as { registerHooks?: (h: object) => void }).registerHooks;
const settle = async () => { for (let i = 0; i < 8; i++) await turn(); };

/** The line that says where a clip is kept: it can change by itself. */
const KEPT = /(data-kept>)(.*?)(<\/p>)/;
/** As much of an element as the sheet needs: its HTML as text, and what is asked for in it for as long as that text stays. */
class El extends EventTarget {
  html = ''; textContent = ''; className = ''; dataset: Record<string, string> = {}; style = {}; href = ''; download = ''; width = 0; height = 0; src = ''; log: string[] = [];
  private parts = new Map<string, El>();
  classList = { add() {}, remove() {}, toggle() {}, contains: () => false };
  append() {}
  get innerHTML() { return this.html; }
  set innerHTML(v: string) { this.html = v; this.parts.clear(); }
  querySelector(what: string): El | null {
    const mark = what === 'video' ? '<video' : what[0] === '#' ? `id="${what.slice(1)}"` : what.slice(1, -1);
    if (!this.html.includes(mark)) return null;
    if (!this.parts.has(what)) this.parts.set(what, Object.assign(new El(), { src: /src="([^"]*)"/.exec(this.html)?.[1] ?? '', html: what === '[data-kept]' ? KEPT.exec(this.html)![2] : '' }));
    return this.parts.get(what)!;
  }
  querySelectorAll(what: string): El[] {
    if (what === '[data-seg]') return [...this.html.matchAll(/data-seg="(\w+)">(.*?)<\/div>/g)].map(([, seg, inner]) => { const key = `seg ${seg}`, el = this.parts.get(key) ?? Object.assign(new El(), { html: inner, dataset: { seg } }); this.parts.set(key, el); return el; });
    return [...this.html.matchAll(/data-v="([^"]*)"/g)].map(([, v]) => { const el = this.parts.get(v) ?? Object.assign(new El(), { dataset: { v } }); this.parts.set(v, el); return el; });
  }
  click() { this.log.push('click'); if (this.download) saved.push(`${this.download} ${urls.get(this.href)?.size ?? 'gone'}`); this.dispatchEvent(new Event('click')); }
  pause() { this.log.push('pause'); }
  load() { this.log.push('load'); }
  removeAttribute(k: string) { this.log.push(`-${k}`); }
  getContext() {
    return new Proxy({}, { set: () => true, get(_, k) {
      if (k === 'measureText') return () => ({ width: 1 });
      return () => ({ addColorStop() {} });
    } });
  }
  captureStream() { return { getTracks: () => [] }; }
}
const urls = new Map<string, Blob>(), saved: string[] = [], made: El[] = [];
const said: { live: ((msg: ServerMsg) => void)[]; cut: (() => void)[]; film?: Uint8Array<ArrayBuffer>; past?: Promise<object>; begin?: (of: Record<string, string>) => Promise<unknown>; end?: (take: string) => Promise<unknown>; save?: (blob: Blob, meta: Record<string, string>) => Promise<ClipInfo>; histories: string[]; tracked: [string, object][]; posts: { meta: { repo: string; repoId: string; take: string }; ok(c: ClipInfo): void; no(e: Error): void }[]; toasts: string[] } = { live: [], cut: [], histories: [], tracked: [], posts: [], toasts: [] };

test('a clip that was made goes from the page while private repos are hidden, and comes back', { skip: hooks ? false : 'this Node cannot stand in for the page' }, async (ctx) => {
  const body = new El();
  Object.assign(globalThis, { window: globalThis, addEventListener() {}, document: { body, createElement: () => { const el = new El(); made.push(el); return el; } }, __said: said,
    MediaRecorder: class { static isTypeSupported() { return true; } state = 'inactive'; stream = { getTracks: () => [] }; ondataavailable = (_: object) => {}; onstop = () => {}; start() { this.state = 'recording'; } stop() { this.state = 'inactive'; this.ondataavailable({ data: new Blob([said.film ?? 'film']) }); this.onstop(); } } });
  let n = 0;
  ctx.mock.method(URL, 'createObjectURL', (blob: Blob) => { const url = `blob:${++n}`; urls.set(url, blob); return url; });
  ctx.mock.method(URL, 'revokeObjectURL', (url: string) => { urls.delete(url); });
  hooks!({ resolve(name: string, at: object, next: (name: string, at: object) => unknown) {
    const stub = /\.css$/.test(name) ? '' : /\/api\.ts$/.test(name) ? `export const track = (name, props) => { globalThis.__said.tracked.push([name, props]); }; export const onLive = (fn) => { globalThis.__said.live.push(fn); }, onLiveOpen = () => {}, onLiveClose = (fn) => { globalThis.__said.cut.push(fn); };
        export const api = { me: async () => ({ hidePrivate: false }), history: async (name) => { globalThis.__said.histories.push(name); return (await globalThis.__said.past) ?? {}; }, beginTake: (of) => globalThis.__said.begin?.(of) ?? Promise.resolve({ take: 'take' }), endTake: (take) => globalThis.__said.end?.(take) ?? Promise.resolve({ public: true }), saveClip: (blob, meta) => globalThis.__said.save?.(blob, meta) ?? new Promise((ok, no) => { globalThis.__said.posts.push({ meta, ok, no }); }) };`
      : /\/demo\.ts$/.test(name) ? 'export const DEMO = false;' : /\/ui\/panel\.ts$/.test(name) ? 'export const toast = (html) => { globalThis.__said.toasts.push(html); }, workToast = (html) => { globalThis.__said.toasts.push(`(goes when hidden) ${html}`); };' : /\/interact\.ts$/.test(name) ? `export { esc } from ${JSON.stringify(new URL('./esc.ts', import.meta.url).href)};`
      : /\/history\.ts$/.test(name) ? 'export class HistoryReplay { update() {} dispose() {} } export const replaySeconds = () => 13;' : null;
    return stub === null ? next(name, at) : { url: `data:text/javascript,${encodeURIComponent(stub)}`, format: 'module', shortCircuit: true };
  } });
  const THREE = await import('three'), { installClipStudio } = await import('./clip.ts'), { projects } = await import('./work/projects.ts'), { knowRepos } = await import('./work/publicRepos.ts');
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), site = (name: string, isPrivate: boolean, id = `R_${name}`) => ({ repo: { id, name, isPrivate, commits: 1, prs: 0, stars: 0 }, door: V(), doorOut: V(0, 0, 1), center: V(0, 0, -8), top: V(0, 12, 0) });
  const [shop, vault] = [site('Shop', false), site('Vault', true)];
  let sites = [vault, shop], here = true, travel = async () => {};
  const studio = installClipStudio({ engine: { camera: new THREE.PerspectiveCamera(), renderer: { xr: {}, domElement: { width: 1920, height: 1080 } }, composer: { passes: [] } }, input: { free() {}, consumeMouse() {}, onPress() {} }, scene: new THREE.Scene(), dayNight: {}, sites: () => sites, sitesHere: () => here, player: () => V(),
    world: { solidTop: () => 0, ray: () => 1 }, film: { parts: () => [] }, travelTo: () => travel(), indoors: () => false, atDoor: () => null } as never);
  const sheet = made[0], shown = () => ({ video: sheet.querySelector('video'), download: !!sheet.querySelector('[data-download]') });
  knowRepos([shop.repo, vault.repo]);
  const know = (hidden: boolean, sure = true) => { sites = hidden && sure ? [shop] : [vault, shop]; Object.assign(projects, { hidden, sure }); (projects as unknown as { tell(): void }).tell(); };
  /** Films a building to its end. `during`: what happens while it runs. */
  const film = async (repo: string, o: { name?: 'hide'; during?: () => void } = {}) => {
    studio.close();
    studio.open(repo, 'orbit');
    await settle();
    if (o.name) sheet.querySelectorAll('[data-seg]').find((s) => s.dataset.seg === 'name')!.querySelectorAll('button').find((b) => b.dataset.v === o.name)!.click();
    sheet.querySelector('[data-record]')!.click();
    await settle();
    studio.afterRender();
    o.during?.();
    studio.update(60);
    await settle();
    return said.posts.at(-1)!;
  };
  const info = (over: Partial<ClipInfo> = {}): ClipInfo => ({ name: 'x.mp4', url: '/api/clips/x.mp4', path: '~/.openworld/clips/x.mp4', repo: 'Vault', kind: 'orbit', aspect: '16:9', bytes: 4, takenAt: '', ...over }), masked = info({ name: '', url: '', path: '', repo: '', hidden: true });
  const counted = (name: string) => said.tracked.filter(([x]) => x === name).length;
  const nothing = (why: string) => { assert.deepEqual(shown(), { video: null, download: false }, why); assert.equal(urls.size, 0, why); assert.doesNotMatch(sheet.html, /Vault|blob:|\.mp4|<button (?!class="ow-clip-x")/, why); };
  know(false);

  // Shown: it plays, can be kept, and other news does not start it over.
  const post = await film('Vault');
  // (Which repo a private one is, is not written down.)
  assert.deepEqual([post.meta.repo, post.meta.repoId], ['Vault', '']);
  post.ok(info());
  await settle();
  const { video, download } = shown();
  assert.deepEqual([urls.has(video!.src), download, counted('clip_saved')], [true, true, 1]);
  assert.match(sheet.html, /Saved to <code>~\/\.openworld\/clips\/x\.mp4</);
  know(false);
  assert.equal(shown().video, video);
  // Hidden while it is open: it stops, its address is no good, and nothing is left to press.
  know(true);
  nothing('open already');
  assert.deepEqual(video!.log, ['pause', '-src', 'load']);
  assert.match(sheet.html, /Saved on this computer\.\s+It is not shown while private projects are hidden/);
  // Cut off, nobody can say. Then it is known again that they are shown: there it is, from another address.
  know(true, false);
  nothing('not known');
  know(false);
  assert.ok(urls.has(shown().video!.src) && shown().video!.src !== video!.src);
  sheet.querySelector('[data-download]')!.click();
  assert.deepEqual([saved.splice(0), counted('clip_downloaded'), counted('clip_saved')], [['openworld-Vault-orbit.mp4 4'], 1, 1]);

  // Hidden while it is filmed: saved without its name, and never on the page until they are shown.
  const across = await film('Vault', { during: () => know(true) });
  assert.equal(across.meta.repo, '');
  nothing('saving');
  assert.match(sheet.html, /Saving…/);
  across.ok(masked);
  await settle();
  nothing('saved');
  assert.deepEqual([counted('clip_saved'), n], [2, 2], 'counted once, and no address was made for it');
  know(false);
  assert.match(sheet.html, /<video[\s\S]*Saved on this computer\./);
  assert.ok(shown().download);

  // Hidden somewhere else, and the answer to saving it is the first that this page hears of it.
  const first = await film('Vault');
  assert.ok(shown().video);
  first.ok(masked);
  await settle();
  assert.equal(projects.hidden, true);
  nothing('told by the answer');
  know(false);

  // The name was to stay out of it: it does in what is saved, and then nobody can tell what it is of.
  const unnamed = await film('Vault', { name: 'hide' });
  assert.equal(unnamed.meta.repo, '');
  know(true);
  nothing('saved without a name');
  // It could not be saved. The page has the only one, and gives it back when it may.
  unnamed.no(new Error('disk /home/sam/Vault'));
  await settle();
  nothing('not saved');
  assert.match(sheet.html, /Couldn't keep a copy on this computer\. Leave this open/);
  know(false);
  assert.match(sheet.html, /Download it instead/);
  assert.ok(shown().video);

  // One of a public repo stays as it is, unless the server knows better by now.
  know(true);
  const open = await film('Shop');
  open.ok(info({ repo: 'Shop' }));
  await settle();
  const plays = shown().video;
  know(true, false);
  know(false);
  know(true);
  assert.ok(plays && shown().video === plays && shown().download);
  const gone = await film('Shop');
  gone.ok(masked);
  await settle();
  nothing('private on GitHub since');
  assert.deepEqual([counted('clip_started'), counted('clip_saved')], [6, 5]);

  // Hidden on the way to the building: its name goes from the sheet at once, also while nobody can say, and is back when shown.
  know(false);
  const label = () => /<p class="ow-clip-note">([^<]*)</.exec(sheet.html)?.[1], timers = globalThis.setTimeout;
  /** Sets out to film a building from afar. What comes back ends the journey: there, or not. */
  const setOut = async (repo: string, kind: 'orbit' | 'history' = 'orbit') => {
    let end = { there() {}, lost(_: Error) {} };
    here = false;
    travel = () => new Promise<void>((ok, no) => { end = { there() { here = true; ok(); }, lost: no }; });
    studio.close();
    studio.open(repo, kind);
    await settle();
    sheet.querySelector('[data-record]')!.click();
    await settle();
    return end;
  };
  const way = await setOut('Vault');
  assert.equal(label(), 'Going to Vault…');
  for (const sure of [false, true]) {
    know(true, sure);
    assert.equal(label(), 'Going to the building…');
    assert.doesNotMatch(sheet.html, /Vault/);
    know(false);
    assert.equal(label(), 'Going to Vault…');
  }
  // It goes on all the same: filmed to its end, saved once, and covered.
  know(true);
  const before = said.posts.length;
  /** Nobody waits here for an answer that does not come. */
  let hurry = false;
  ctx.mock.method(globalThis, 'setTimeout', ((fn: () => void, ms?: number) => timers(fn, ms === 1200 || (hurry && ms === 4000) ? 0 : ms)) as typeof setTimeout);
  way.there();
  while (!studio.busy) await new Promise((ok) => { timers(ok, 1); });
  assert.doesNotMatch(sheet.html, /Vault/);
  studio.afterRender();
  studio.update(60);
  await settle();
  assert.equal(said.posts.length, before + 1);
  assert.equal(said.posts.at(-1)!.meta.repo, '');
  nothing('hidden on the way');
  said.posts.at(-1)!.ok(masked);
  await settle();
  nothing('hidden on the way, and saved');
  assert.deepEqual([counted('clip_started'), counted('clip_saved')], [7, 6]);
  // A public one is named on the way as before.
  const road = await setOut('Shop');
  assert.equal(label(), 'Going to Shop…');
  road.lost(new Error('no road to Shop'));
  await settle();
  assert.deepEqual(said.toasts.splice(0), ["Couldn't make the clip."], 'what went wrong can have a folder in it');
  // It goes wrong late: neither the message nor the sheet after it names a private one, and other buildings can be filmed.
  for (const sure of [false, true]) {
    know(false);
    const lost = await setOut('Vault');
    know(true, sure);
    lost.lost(new Error('no road to Vault'));
    await settle();
    assert.deepEqual(said.toasts.splice(0), ["Couldn't make the clip."]);
    assert.doesNotMatch(sheet.html, /Vault/);
    assert.equal(/value="Shop" selected/.test(sheet.html), sure);
  }
  // Shown, it says what went wrong and goes back to the choices, as before.
  know(false);
  const told = await setOut('Vault');
  told.lost(new Error('no road to Vault'));
  await settle();
  assert.deepEqual(said.toasts.splice(0), ["(goes when hidden) Couldn't make the clip: no road to Vault"]);
  assert.match(sheet.html, /value="Vault" selected/);

  // One of a public repo is on the sheet when they are hidden: it plays on, and where it is kept is said no more, until they are shown.
  const text = () => sheet.html.replace(KEPT, (_, a, _b, c) => a + sheet.querySelector('[data-kept]')!.innerHTML + c);
  here = true;
  const shopClip = await film('Shop');
  assert.deepEqual([shopClip.meta.repo, shopClip.meta.repoId], ['Shop', 'R_Shop']);
  shopClip.ok(info({ repo: 'Shop', path: '~/hunter2/clips/x.mp4' }));
  await settle();
  const on = shown().video!;
  assert.match(text(), /Saved to <code>~\/hunter2\/clips\/x\.mp4</);
  for (const sure of [false, true]) {
    know(true, sure);
    assert.deepEqual([shown().video === on, shown().download, on.log], [true, true, []]);
    assert.match(text(), /data-kept>Saved on this computer\.</);
    assert.doesNotMatch(text(), /hunter2|\.mp4/);
    know(false);
    assert.match(text(), /Saved to <code>~\/hunter2\/clips\/x\.mp4</);
  }
  // The same when it could not be kept, before they are hidden and after.
  for (const first of [true, false]) {
    know(false);
    const lost = await film('Shop');
    if (!first) know(true);
    lost.no(new Error("EACCES: permission denied, open '/home/hunter2/clips/x.mp4'"));
    await settle();
    if (first) { assert.match(text(), /hunter2/); know(true); }
    assert.match(text(), /data-kept>Couldn't keep a copy on this computer\. Download it instead\.</);
    assert.doesNotMatch(text(), /hunter2/);
    assert.ok(shown().video && shown().download);
    know(false);
    assert.match(text(), /this computer \(EACCES[^<]*hunter2/);
  }

  // The server has another list of repos, and they are hidden all along. What it says without being asked counts from then on.
  const hear = (...repos: { id: string; name: string }[]) => said.live.forEach((fn) => fn({ type: 'clips:public', repos }));
  const SHOP = { id: 'R_Shop', name: 'Shop' }, OTHER = { id: 'R_Other', name: 'Other' };
  know(true);
  hear(SHOP, OTHER);
  const turning = await film('Shop');
  turning.ok(info({ repo: 'Shop', path: '' }));
  await settle();
  const once = shown().video!;
  hear(SHOP);
  assert.ok(once && shown().video === once, 'other news does not start it over');
  // It is private now, nobody can say (another account), or it is another repo with that name, or that one has another name.
  for (const list of [[OTHER], [], [{ id: 'R_2', name: 'Shop' }], [{ id: 'R_Shop', name: 'Store' }]]) {
    const was = shown().video!;
    hear(...list);
    nothing(JSON.stringify(list));
    assert.doesNotMatch(sheet.html, /Shop/);
    assert.deepEqual(was.log, ['pause', '-src', 'load']);
    // A list that was asked for before that changes nothing.
    knowRepos([shop.repo, vault.repo]);
    know(true);
    nothing('an older list');
    hear(SHOP, OTHER);
    assert.ok(shown().video && shown().download);
  }
  // On the way to it, or while it is saved: the answer does not bring it back.
  const toShop = await setOut('Shop');
  assert.equal(label(), 'Going to Shop…');
  hear(OTHER);
  assert.equal(label(), 'Going to the building…');
  hear(SHOP);
  assert.equal(label(), 'Going to Shop…');
  studio.close();
  toShop.there();
  await settle();
  here = true;
  const slowly = await film('Shop');
  hear();
  slowly.ok(info({ repo: 'Shop', path: '~/hunter2/clips/x.mp4' }));
  await settle();
  nothing('saved too late');
  assert.doesNotMatch(sheet.html, /Shop|hunter2/);
  know(false);
  assert.ok(shown().video);
  // Another account has a public one of the same name: a clip of the private one has nothing to do with it.
  const own = await film('Vault');
  own.ok(info());
  await settle();
  know(true);
  hear({ id: 'R_4', name: 'Vault' });
  nothing('the same name');
  hear(SHOP);
  know(false);

  // Given up on the way, by closing the sheet or by opening it for another one. However that journey ends, it is over: it
  // asks for no history, says nothing, and what is open by then stays as it is.
  const started = counted('clip_started'), posts = said.posts.length;
  for (const kind of ['orbit', 'history'] as const) for (const closed of [true, false]) for (const end of ['there', 'lost'] as const) for (const film of [true, false]) {
    const why = `${kind} ${closed} ${end} ${film}`, older = await setOut('Vault', kind);
    assert.equal(label(), 'Going to Vault…', why);
    if (closed) studio.close();
    studio.open('Shop', 'orbit');
    await settle();
    const newer = film ? await (async () => { let there = () => {}; travel = () => new Promise<void>((ok) => { there = ok; }); sheet.querySelector('[data-record]')!.click(); await settle(); return () => there(); })() : null;
    const open = sheet.html;
    if (end === 'there') { here = true; older.there(); } else older.lost(new Error('no road to Vault'));
    await new Promise((ok) => { timers(ok, 5); });
    await settle();
    assert.deepEqual([sheet.html, said.toasts, said.histories, studio.busy], [open, [], [], false], why);
    assert.match(open, film ? /Going to Shop…/ : /value="Shop" selected/, why);
    // The newer one goes on to its end.
    if (newer) {
      here = true;
      newer();
      while (!studio.busy) await new Promise((ok) => { timers(ok, 1); });
      studio.afterRender();
      studio.update(60);
      await settle();
      assert.equal(said.posts.at(-1)!.meta.repo, 'Shop', why);
      assert.ok(shown().video, why);
    }
  }
  assert.deepEqual([counted('clip_started') - started, said.posts.length - posts], [8, 8], 'only what was filmed is counted');

  // A clip is of a repo when that was public from the first step to the last frame, and as the server had it, not the
  // building: not if it was private (or nobody could say, or it had another name) for a moment, also when it is public again
  // before the end, hidden or shown. It is filmed and saved all the same, once.
  const breaks: Record<string, () => void> = { private: () => hear(OTHER), 'nobody can say': () => hear(), 'another one of that name': () => hear({ id: 'R_2', name: 'Shop' }), 'another name': () => hear({ id: 'R_Shop', name: 'Store' }), 'cut off': () => said.cut.forEach((fn) => fn()) };
  const steps = ['start', 'way', 'history', 'film'] as const, news = said.tracked.length;
  const until = async (met: () => boolean) => { for (let i = 0; !met(); i++) { assert.ok(i < 2000, 'it does not come'); await new Promise((ok) => { timers(ok, 1); }); } };
  /** Films the shop, with something that happens at one of the steps to it. */
  const through = async (at: (typeof steps)[number] | null, happens: () => void | Promise<void>) => {
    let there = () => {}, ready = (_: object) => {};
    studio.close();
    here = at !== 'way';
    travel = () => new Promise<void>((ok) => { there = () => { here = true; ok(); }; });
    said.past = at === 'history' ? new Promise((ok) => { ready = ok; }) : undefined;
    studio.open('Shop', at === 'history' ? 'history' : 'orbit');
    await settle();
    sheet.querySelector('[data-record]')!.click();
    if (at === 'start' || at === 'way') await happens();
    there();
    await settle();
    if (at === 'history') await happens();
    ready({});
    await until(() => studio.busy);
    studio.afterRender();
    if (at === 'film') await happens();
    assert.equal(studio.busy, true, 'nothing stops it');
    studio.update(60);
    await settle();
    said.past = undefined;
    return said.posts.at(-1)!;
  };
  let films = 0;
  for (const hidden of [false, true]) for (const at of steps) for (const [why, broken] of Object.entries(breaks)) {
    const what = `${why}, ${at}, ${hidden}`;
    know(hidden);
    hear(SHOP, OTHER);
    const it = await through(at, () => { broken(); hear(SHOP, OTHER); });
    films++;
    assert.deepEqual([it.meta.repo, it.meta.repoId], ['Shop', ''], what);
    if (hidden) nothing(what); else assert.ok(shown().video, what);
    it.ok(hidden ? { ...masked, unclassified: true } : info({ repo: 'Shop', unclassified: true }));
    await settle();
    // It stays so, whatever is heard of the repo later.
    know(true);
    nothing(what);
    for (const list of [[], [SHOP], [SHOP, OTHER]]) { hear(...list); nothing(what); }
    // And it is all there when shown.
    know(false);
    assert.ok(urls.has(shown().video!.src) && shown().download, what);
  }
  // Private by the newest word before it begins, while the building is still the one of a public repo.
  hear(OTHER);
  const stale = await through(null, () => {});
  films++;
  hear(SHOP, OTHER);
  assert.deepEqual([shop.repo.isPrivate, stale.meta.repoId], [false, '']);
  know(true);
  nothing('private before it began');
  stale.ok(masked);
  await settle();
  hear(SHOP, OTHER);
  nothing('private before it began, and saved');
  // Public all the while, and other news on the way: it is of the shop, and plays on.
  for (const hidden of [false, true]) for (const at of steps) {
    know(hidden);
    hear(SHOP, OTHER);
    const it = await through(at, () => { hear(SHOP); hear(SHOP, OTHER); });
    films++;
    assert.deepEqual([it.meta.repo, it.meta.repoId], ['Shop', 'R_Shop'], at);
    it.ok(info({ repo: 'Shop', path: '' }));
    await settle();
    const { video, download } = shown();
    know(true);
    hear(SHOP);
    assert.ok(video && download && shown().video === video && urls.has(video.src), at);
    sheet.querySelector('[data-download]')!.click();
    assert.deepEqual(saved.splice(0), [`openworld-Shop-${at === 'history' ? 'history' : 'orbit'}.mp4 4`]);
  }

  // It is saved while the news of the repo changes. Until the answer nobody knows as what: it is covered from the first such
  // news on. Then it is as the server has it.
  const back = () => { hear(); hear(SHOP, OTHER); };
  const saving = async (hidden: boolean, happens?: () => void) => { know(hidden); hear(SHOP, OTHER); const it = await through(null, () => {}); films++; assert.equal(it.meta.repoId, 'R_Shop'); happens?.(); return it; };
  for (const hidden of [false, true]) {
    // Of no known repo: for good. (Shown, the page has no other word of it than this.)
    for (const happens of [undefined, back]) {
      const it = await saving(hidden, happens);
      know(true);
      if (happens) nothing('not known yet'); else assert.ok(shown().video);
      it.ok(hidden ? { ...masked, unclassified: true } : info({ repo: 'Shop', unclassified: true }));
      await settle();
      nothing('saved as unknown');
      back();
      nothing('saved as unknown, and public again');
    }
    // Of this one: it is there at once.
    const it = await saving(hidden, back);
    know(true);
    nothing('not known yet');
    it.ok(info({ repo: 'Shop', path: '' }));
    await settle();
    assert.ok(shown().video && shown().download);
    // It could not be saved, or the answer was lost. With such news before that nobody can say, and without it stays.
    for (const happens of [undefined, back]) {
      const it = await saving(hidden, happens);
      it.no(new Error('gone'));
      await settle();
      films--;
      know(true);
      if (happens) nothing('no answer'); else assert.ok(shown().video);
      back();
      if (happens) nothing('no answer, and public again'); else assert.ok(shown().video);
    }
  }
  // There was no list of repos for a moment when it was saved: it is hidden for now. The next list that has the same repo
  // brings it back, and no other does.
  const now = await saving(true, () => hear());
  nothing('no list');
  now.ok(masked);
  await settle();
  nothing('hidden for now');
  for (const list of [[], [OTHER], [{ id: 'R_2', name: 'Shop' }], [{ id: 'R_Shop', name: 'Store' }]]) { hear(...list); nothing('another list'); }
  hear(SHOP, OTHER);
  assert.ok(shown().video && shown().download);
  // That list came before the answer: nobody can say which of them is newer, so it takes one more.
  const sooner = await saving(true, back);
  sooner.ok(masked);
  await settle();
  nothing('which is newer?');
  hear(SHOP, OTHER);
  assert.ok(shown().video && shown().download);
  const counts = ['clip_started', 'clip_saved'].map((name) => said.tracked.slice(news).filter(([x]) => x === name).length);
  assert.deepEqual(counts, [films + 4, films], 'each one once, and four could not be saved');

  // What this page hears can be late: the server says itself whether the repo was public all the while. It is asked before
  // the first frame and after the last one. Anything but a proper yes, in time, is a no: saved all the same, once, and of no
  // known repo. No news is heard here in all of this.
  hear(SHOP, OTHER);
  const never = () => new Promise<never>(() => {}), lost = () => Promise.reject(new Error('no road to /home/hunter2'));
  const badBegins: (() => Promise<unknown>)[] = [async () => ({ take: '' }), async () => ({}), async () => null, async () => ({ take: 7 }), async () => ({ take: ['take'] }), lost, never];
  const badEnds: (() => Promise<unknown>)[] = [async () => ({ public: false }), async () => ({}), async () => null, async () => 'true', async () => ({ public: 'true' }), async () => ({ public: 1 }), lost, never];
  const tally = () => [counted('clip_started'), counted('clip_saved'), said.posts.length];
  hurry = true;
  for (const hidden of [false, true]) for (const [begin, end] of [...badBegins.map((b) => [b, undefined] as const), ...badEnds.map((e) => [undefined, e] as const)]) {
    know(hidden);
    Object.assign(said, { begin, end });
    const what = `${hidden} ${begin ?? ''} ${end ?? ''}`, was = tally();
    await through(null, () => {});
    await until(() => said.posts.length > was[2]);
    const it = said.posts.at(-1)!;
    assert.deepEqual([it.meta.repo, it.meta.repoId, it.meta.take], ['Shop', '', ''], what);
    if (hidden) nothing(what); else assert.ok(shown().video && shown().download, what);
    know(true);
    nothing(what);
    it.ok({ ...masked, unclassified: true });
    await settle();
    hear(SHOP, OTHER);
    nothing(what);
    assert.doesNotMatch(sheet.html, /checking|hunter2/);
    assert.deepEqual(tally(), was.map((n) => n + 1), what);
    know(false);
    assert.ok(urls.has(shown().video!.src) && shown().download, what);
  }
  hurry = false;
  // Not a frame is filmed before the first answer. Closed or given up until then, nothing is.
  let answer = (_: unknown) => {}, asks: unknown[] = [];
  const asking = (of: unknown) => { asks.push(of); return new Promise<unknown>((ok) => { answer = ok; }); };
  Object.assign(said, { begin: asking, end: undefined });
  for (const next of ['film', 'close', 'other'] as const) {
    asks = [];
    know(true);
    const was = tally();
    studio.close();
    studio.open('Shop', 'orbit');
    await settle();
    sheet.querySelector('[data-record]')!.click();
    await settle();
    assert.deepEqual([asks, studio.busy, label()], [[{ repo: 'Shop', repoId: 'R_Shop' }], false, 'Getting ready…']);
    if (next === 'close') studio.close();
    if (next === 'other') { studio.open('Other', 'orbit'); await settle(); }
    const open = sheet.html;
    answer({ take: 'mine' });
    await settle();
    assert.equal(studio.busy, next === 'film', next);
    if (next !== 'film') { assert.deepEqual([sheet.html, tally()], [open, was]); continue; }
    said.end = asking;
    studio.afterRender();
    studio.update(60);
    await settle();
    // Nor is it seen or saved before the second one.
    assert.deepEqual([asks[1], said.posts.length], ['mine', was[2]]);
    nothing('nobody knows yet');
    assert.match(sheet.html, /Saving…\s+OpenWorld is checking whether it may be shown\./);
    answer({ public: true });
    await settle();
    assert.deepEqual([said.posts.length, said.posts.at(-1)!.meta.repoId, said.posts.at(-1)!.meta.take], [was[2] + 1, 'R_Shop', 'mine']);
    assert.ok(shown().video && shown().download);
    said.posts.at(-1)!.ok(info({ repo: 'Shop', path: '' }));
    await settle();
    assert.deepEqual(tally(), was.map((n) => n + 1));
    said.end = undefined;
  }
  // Shown, it plays meanwhile, and is not started over. It goes when they are hidden, and is saved also when it was closed.
  said.begin = undefined;
  for (const [yes, then] of [[true, 'stay'], [false, 'stay'], [true, 'hide'], [false, 'hide'], [true, 'close']] as const) {
    know(false);
    said.end = asking;
    const was = tally(), what = `${yes} ${then}`;
    await through(null, () => {});
    const { video } = shown();
    assert.ok(video && urls.has(video.src) && shown().download, what);
    if (then === 'hide') { know(true); nothing(what); }
    if (then === 'close') studio.close();
    assert.equal(said.posts.length, was[2], what);
    answer({ public: yes });
    await settle();
    assert.deepEqual([said.posts.length, said.posts.at(-1)!.meta.repoId], [was[2] + 1, yes ? 'R_Shop' : ''], what);
    if (then === 'stay') assert.equal(shown().video, video, what);
    if (then === 'hide' && !yes) nothing(what);
    if (then === 'hide' && yes) assert.ok(shown().video && shown().download, what);
    said.posts.at(-1)!.ok(info({ repo: 'Shop', path: '', ...(yes ? {} : { unclassified: true }) }));
    await settle();
    know(true);
    if (then === 'close') assert.equal(urls.size, 0); else if (yes) assert.ok(shown().video, what); else nothing(what);
    assert.deepEqual(tally(), was.map((n) => n + 1), what);
  }
  // Nobody is asked about a private one, one that keeps its name out of it, or a film that is only watched.
  asks = [];
  Object.assign(said, { begin: asking, end: asking });
  know(false);
  for (const name of [undefined, 'hide'] as const) assert.equal((await film('Vault', { name })).meta.take, '');
  studio.replay('Shop');
  await settle();
  studio.update(60);
  await settle();
  assert.deepEqual(asks, []);
  Object.assign(said, { begin: undefined, end: undefined });
  // An answer to saving it that makes no sense does not say as what it was saved.
  for (const odd of [{}, null, { name: 7, url: '/api/clips/x.mp4' }]) {
    know(true);
    const was = tally(), it = await through(null, () => {});
    it.ok(odd as unknown as ClipInfo);
    await settle();
    nothing(JSON.stringify(odd));
    assert.match(sheet.html, /Saved on this computer\./);
    assert.deepEqual(tally(), was.map((n) => n + 1));
    know(false);
    assert.ok(shown().video && shown().download);
  }

  // The choices: while they are hidden only the ones of repos that are known to be public, at once, whatever is still in the
  // city. The one that was chosen is not replaced by another, and is chosen again when it is back.
  const other = site('Other', false), local = { ...site('Local', true), repo: { ...site('Local', true).repo, id: undefined } }, city = [vault, shop, other, local] as typeof sites;
  const may = (hidden: boolean, sure = true) => { know(hidden, sure); sites = city; (projects as unknown as { tell(): void }).tell(); };
  const choices = () => ({ names: [...sheet.html.matchAll(/<option value="([^"]+)"/g)].map(([, name]) => name), chosen: /<option value="([^"]*)" selected/.exec(sheet.html)?.[1] ?? null, record: /data-record >/.test(sheet.html) });
  const pick = (name: string) => { const select = Object.assign(sheet.querySelector('#ow-clip-repo')!, { value: name }); select.dispatchEvent(new Event('change')); };
  const all = ['Vault', 'Shop', 'Other', 'Local'], begun = counted('clip_started');
  hear(SHOP, OTHER);
  may(false);
  studio.close();
  studio.open('Vault', 'orbit');
  await settle();
  sheet.querySelectorAll('[data-seg]').find((s) => s.dataset.seg === 'name')!.querySelectorAll('button').find((b) => b.dataset.v === 'hide')!.click();
  assert.deepEqual(choices(), { names: all, chosen: 'Vault', record: true });
  // (A click on the sheet from before counts for nothing.)
  const old = sheet.querySelector('[data-record]')!;
  for (const sure of [false, true]) {
    may(true, sure);
    assert.deepEqual(choices(), { names: ['Shop', 'Other'], chosen: '', record: false });
    assert.doesNotMatch(sheet.html, /Vault|Local/);
    old.click();
    studio.recheck();
    assert.deepEqual(choices(), { names: ['Shop', 'Other'], chosen: '', record: false });
    may(false);
    assert.deepEqual(choices(), { names: all, chosen: 'Vault', record: true });
    assert.match(sheet.html, /aria-checked="true" data-v="hide"/, 'as it was left');
  }
  may(true);
  pick('Shop');
  assert.deepEqual(choices(), { names: ['Shop', 'Other'], chosen: 'Shop', record: true });
  const select = sheet.querySelector('#ow-clip-repo');
  hear(OTHER, SHOP, { id: 'R_9', name: 'Elsewhere' });
  assert.equal(sheet.querySelector('#ow-clip-repo'), select, 'other news leaves it alone');
  for (const [list, names] of [[[OTHER], ['Other']], [[{ id: 'R_2', name: 'Shop' }, OTHER], ['Other']], [[{ id: 'R_2', name: 'Shop' }, { id: 'R_3', name: 'Other' }, { id: 'R_4', name: 'Vault' }], []], [[], []]] as [typeof SHOP[], string[]][]) {
    hear(...list);
    assert.deepEqual(choices(), { names, chosen: names.length ? '' : null, record: false });
    assert.doesNotMatch(sheet.html, /Shop|Vault/);
    // Also when it is asked for by its name.
    studio.open('Shop', 'orbit');
    await settle();
    assert.deepEqual(choices(), { names, chosen: names.length ? '' : null, record: false });
    assert.doesNotMatch(sheet.html, /Shop|Vault/);
    if (!names.length) assert.match(sheet.html, /None of these projects is known to be public/);
    hear(SHOP, OTHER);
    assert.deepEqual(choices(), { names: ['Shop', 'Other'], chosen: 'Shop', record: true });
  }
  // A building of another repo with that name is not what was chosen. And one that went without a word is not filmed.
  sites = [site('Shop', false, 'R_2'), other];
  hear({ id: 'R_2', name: 'Shop' }, OTHER);
  assert.deepEqual(choices(), { names: ['Shop', 'Other'], chosen: '', record: false });
  pick('Other');
  sites = [];
  sheet.querySelector('[data-record]')!.click();
  await settle();
  assert.deepEqual([choices(), studio.busy, counted('clip_started') - begun], [{ names: [], chosen: null, record: false }, false, 0]);

  // The same with the real server: its list of repos, what it says of that, what it saves and what it gives out.
  const root = mkdtempSync(join(tmpdir(), 'ow-clip-')), env = { ...process.env }, home = join(root, 'home'), clock = Date.now;
  ctx.after(() => { process.env = env; rmSync(root, { recursive: true, force: true }); });
  Object.assign(process.env, { HOME: root, USERPROFILE: root, OPENWORLD_HOME: home, GITHUB_TOKEN: 'played', PATH: root });
  delete process.env.OPENWORLD_PUBLIC_ONLY;
  delete process.env.OPENWORLD_NO_GITHUB;
  let isPrivate = false, shopIs: [name: string, id: string] = ['Shop', 'R_Shop'], ahead = 0;
  ctx.mock.method(Date, 'now', () => clock() + ahead);
  ctx.mock.method(globalThis, 'fetch', async (url: string) => (String(url).endsWith('/graphql') ? Response.json({ data: { viewer: { repositories: { pageInfo: { hasNextPage: false }, nodes: [[...shopIs, isPrivate], ['Vault', 'R_Vault', true]].map(([name, id, isPrivate]) => ({ id, name, isPrivate, pushedAt: new Date().toISOString(), createdAt: new Date().toISOString(), stargazerCount: 0, owner: { login: 'sam' }, pullRequests: { totalCount: 0 } })) } } } }) : new Response('', { status: 404 })));
  const { default: express } = await import('express'), { registerClips, cutHiddenClips } = await import('../../server/clips.ts'), { listRepos, resetToken } = await import('../../server/github.ts'), { writeConfig } = await import('../../server/config.ts');
  const app = express(), server = createServer(app);
  /** The news of the repos, for as long as the page does not get it. */
  let held: ServerMsg[] | null = null;
  const deliver = (msg: ServerMsg) => said.live.forEach((fn) => fn(msg));
  registerClips(app, (msg) => { if (held) held.push(msg); else deliver(msg); });
  const ask = async (path: string, method = 'GET', body?: Buffer) => {
    const [near, far] = duplexPair();
    server.emit('connection', far);
    const req = request({ path, method, headers: { host: 'localhost', connection: 'close', ...(body ? { 'content-type': 'video/mp4', 'content-length': body.length } : {}) }, createConnection: () => near as never });
    req.end(body);
    const [res] = await heard(req, 'response') as [IncomingMessage], parts: Buffer[] = [];
    for await (const part of res) parts.push(part as Buffer);
    return { status: res.statusCode, body: Buffer.concat(parts) };
  };
  /** The list of repos is read again, as it is every ten minutes. */
  const reread = async (now: boolean) => { isPrivate = now; ahead += 11 * 60_000; await listRepos(); };
  const hide = (on: boolean) => { writeConfig({ hidePrivate: on }); cutHiddenClips(); know(on); };
  const bytes = Buffer.alloc(3072, 7);
  bytes.write('ftyp', 4);
  said.film = new Uint8Array(bytes);
  let gate: Promise<void> | undefined, takes = 0, reached = 0;
  const answers: ClipInfo[] = [];
  const word = async (path: string) => { const r = await ask(path, 'POST'); assert.equal(r.status, 200); return JSON.parse(String(r.body)) as unknown; };
  said.begin = async (of) => { const r = await word(`/api/clip-takes?${new URLSearchParams(of)}`); takes++; return r; };
  said.end = (take) => word(`/api/clip-takes/${take}/end`);
  said.save = async (blob, meta) => { reached++; await gate; const r = await ask(`/api/clips?${new URLSearchParams(meta)}`, 'POST', Buffer.from(await blob.arrayBuffer())); assert.equal(r.status, 200); answers.push(JSON.parse(String(r.body)) as ClipInfo); return answers.at(-1)!; };
  const files = async () => JSON.parse(String((await ask('/api/clips')).body)) as ClipInfo[];
  let kept = 0;
  const events = counted('clip_saved');
  /** Films the shop and has it saved. `late`: what happens between the last frame and that. */
  const real = async (at: (typeof steps)[number] | null, happens: () => void | Promise<void>, late?: () => void | Promise<void>) => {
    let go = () => {};
    gate = late && new Promise((ok) => { go = ok; });
    await through(at, happens);
    // It is only sent when the server has said whether its repo was public all the while.
    await until(() => reached > kept);
    await late?.();
    go();
    await until(() => answers.length > kept);
    kept++;
    await settle();
    return answers.at(-1)!;
  };
  /** Hidden, the page and the server agree on it. Shown, all is there. */
  const agree = async (there: boolean, why: string) => {
    hide(false);
    assert.ok(shown().video && shown().download, why);
    const [clip, ...more] = await files();
    // (The list stops at sixty.)
    assert.deepEqual([more.length, (await ask(clip.url)).body.equals(bytes)], [Math.min(kept, 60) - 1, true], why);
    hide(true);
    if (there) assert.ok(shown().video && shown().download, why); else nothing(why);
    assert.deepEqual([(await files()).some((c) => c.name === clip.name), (await ask(clip.url)).status], [there, there ? 200 : 404], why);
  };
  hide(false);
  await reread(false);
  await real(null, () => {});
  await agree(true, 'public all the while');
  sheet.querySelector('[data-download]')!.click();
  assert.deepEqual(saved.splice(0), ['openworld-Shop-orbit.mp4 3072']);
  hide(false);
  await reread(true);
  await real(null, () => {});
  await reread(false);
  await agree(false, 'private when it began');
  for (const hidden of [false, true]) for (const at of steps) {
    hide(hidden);
    await real(at, async () => { await reread(true); await reread(false); });
    await agree(false, `private for a moment, ${at}`);
  }
  for (const hidden of [false, true]) {
    hide(hidden);
    const told = await real(null, () => {}, () => reread(true));
    assert.deepEqual([told.hidden, told.unclassified], [hidden || undefined, true]);
    await reread(false);
    await agree(false, 'private when it was saved');
    // No list when it was saved, and then the same one.
    hide(hidden);
    const later = await real(null, () => {}, () => resetToken());
    assert.deepEqual([later.hidden, later.unclassified], [hidden || undefined, undefined]);
    if (hidden) nothing('no list');
    await reread(false);
    await agree(true, 'no list when it was saved');
  }
  // The same with the news held back until it is saved, or longer: the page has nothing to go by but the server's word.
  const same = () => { isPrivate = false; shopIs = ['Shop', 'R_Shop']; };
  const release = () => { const all = held!; held = null; all.forEach(deliver); return all.length; };
  const turns: Record<string, () => Promise<void>> = {
    'nobody can say': async () => resetToken(),
    private: () => reread(true),
    'another one of that name': () => { shopIs = ['Shop', 'R_2']; return reread(false); },
    'another name': () => { shopIs = ['Store', 'R_Shop']; return reread(false); },
  };
  const again = () => { same(); return reread(false); };
  for (const hidden of [false, true]) for (const at of ['way', 'history', 'film'] as const) for (const [why, broken] of Object.entries(turns)) for (const early of [true, false]) {
    hide(hidden);
    await again();
    held = [];
    const what = `${why}, ${at}, ${hidden}, back ${early ? 'before' : 'after'} its end`, first = takes;
    const told = await real(at, async () => { await until(() => takes > first); await broken(); if (early) await again(); });
    assert.equal(told.unclassified, true, what);
    if (hidden) nothing(what);
    if (!early) await again();
    if (hidden) nothing(what);
    assert.ok(release() > 0);
    await agree(false, what);
  }
  // It was over before it began, or is not over yet: the page is behind in both.
  for (const hidden of [false, true]) for (const [why, broken] of Object.entries(turns)) for (const back of ['before', 'while', 'after'] as const) {
    hide(hidden);
    await again();
    held = [];
    const what = `${why} before it began, ${hidden}, back ${back}`;
    await broken();
    if (back === 'before') await again();
    await real(back === 'while' ? 'film' : null, () => again());
    if (back === 'after') await again();
    release();
    await agree(back === 'before', what);
  }
  // Public to the last frame, and what happens on the way to the server is another matter: it is back with the same repo.
  for (const hidden of [false, true]) for (const [why, broken] of Object.entries(turns)) {
    hide(hidden);
    await again();
    held = [];
    const told = await real(null, () => {}, broken), known = why !== 'private';
    assert.equal(told.unclassified, known ? undefined : true, why);
    release();
    if (hidden) nothing(why);
    await agree(false, why);
    await again();
    await agree(known, `${why}, and back`);
  }
  assert.deepEqual([counted('clip_saved') - events, readFileSync(join(home, 'events.jsonl'), 'utf8').match(/clip_file_saved/g)?.length], [kept, kept]);

  assert.doesNotMatch(JSON.stringify(said.tracked), /R_|Shop|Vault|hunter2/);
  studio.close();
  assert.equal(urls.size, 0);
});
