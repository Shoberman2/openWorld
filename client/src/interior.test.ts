// A building that you are in when private projects are hidden: what it holds of this computer's own work goes at once, from
// the walls and from its data, and no answer that comes late brings it back. The real room, without a browser: a canvas
// that keeps the words written on it.
import assert from 'node:assert/strict';
import * as nodeModule from 'node:module';
import { setImmediate as turn } from 'node:timers/promises';
import test from 'node:test';
import type { GameCtx } from './ctx.ts';
import type { AgentInfo, Repo, RepoDetail } from '../../shared/types.ts';

const hooks = (nodeModule as unknown as { registerHooks?: (h: object) => void }).registerHooks;
const words: string[] = [];
const g = new Proxy({} as Record<PropertyKey, unknown>, { set: (t, k, v) => { t[k] = v; return true; }, get: (t, k) => k in t ? t[k] : k === 'fillText' ? (s: string) => { words.push(s); } : k === 'measureText' ? (s: string) => ({ width: String(s).length * 8 })
  : k === 'getImageData' || k === 'createImageData' ? (...a: number[]) => ({ data: new Uint8ClampedArray(4 * a.at(-1)! * a.at(-2)!) }) : () => ({ addColorStop() {} }) });
class El extends EventTarget {
  style = {}; dataset = {}; classList = { add() {}, remove() {}, toggle() {}, contains: () => false }; width = 300; height = 150; innerHTML = '';
  getContext() { return g; } append() {} appendChild() {} remove() {} setAttribute() {} querySelector() { return new El(); } querySelectorAll() { return []; }
}
const settle = async () => { for (let i = 0; i < 8; i++) await turn(); };

test('hiding takes the saved runs and the decisions out of a public building that you are in', { skip: hooks ? false : 'this Node cannot stand in for the page' }, async () => {
  const el = () => new El();
  Object.assign(globalThis, { window: globalThis, document: { createElement: el, createElementNS: el, body: el(), documentElement: el(), getElementById: el, querySelector: () => null, querySelectorAll: () => [], addEventListener() {} }, HTMLElement: El, HTMLInputElement: El, HTMLCanvasElement: El, Image: El,
    matchMedia: () => ({ matches: false, addEventListener() {} }), location: { search: '', href: 'http://localhost/', pathname: '/', host: 'localhost' }, addEventListener() {}, devicePixelRatio: 1, requestAnimationFrame: () => 0 });
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => null, setItem() {}, removeItem() {} } });
  const open: ((d: RepoDetail) => void)[] = [];
  Object.assign(globalThis, { __repo: () => new Promise((ok) => { open.push(ok); }) });
  hooks!({ resolve: (name: string, at: object, next: (name: string, at: object) => unknown) => {
    const stub = /\.css$/.test(name) ? '' : /\/api\.ts$/.test(name) ? 'export const api = { repo: () => globalThis.__repo(), logoUrl: () => "" }, pulse = { all: async () => [] }, briefing = {}, providers = {}, team = {}; export const track = () => {}, onLive = () => {}, onLiveOpen = () => {}, onLiveClose = () => {}, sendLive = () => {};'
      // What is painted dot by dot is one dot here, and told.
      : /\/paint\.ts$/.test(name) ? 'export const paint = (name) => { (globalThis.__painted ??= []).push(name); return { n: 1, meters: 1, map: new Uint8ClampedArray(4), normalMap: new Uint8ClampedArray(4), roughnessMap: new Uint8ClampedArray(4) }; };'
      // Its people come from a file that is loaded in a browser.
      : /\/characters\.ts$/.test(name) ? `import { Group } from ${JSON.stringify(import.meta.resolve('three'))}; export const CLOTHES = {}, disposeNpc = () => {}, makeNpc = () => ({ root: new Group(), actions: {}, mixer: { update() {}, clipAction() {}, stopAllAction() {} }, play() {}, update() {} });` : null;
    return stub === null ? next(name, at) : { url: `data:text/javascript,${encodeURIComponent(stub)}`, format: 'module', shortCircuit: true };
  } });
  const { buildInterior, interiorReady } = await import('./interior.ts');
  const repo = { name: 'Shop', fullName: 'sam/Shop', description: 'A public shop', isPrivate: false, language: 'TypeScript', stars: 3, sizeKb: 100, tier: 'small', pushedAt: '2026-12-20T10:00:00Z', url: 'https://github.com/sam/Shop', openIssues: 0, floors: 4 } as unknown as Repo;
  const agent: AgentInfo = { id: 'run9', repo: 'Shop', name: 'Agent hunter2', status: 'needs_input', startedAt: '2026-12-22T07:00:00Z', endedAt: null, openAt: null, provider: 'claude', sessionId: null, folder: null };
  const full = (): RepoDetail => ({ repo, readme: '# Shop', workers: [], decisions: [{ id: 'd1', resolution: 'Move hunter2 to usage pricing', createdAt: '2026-10-01T10:00:00Z' }], agents: [agent] }) as unknown as RepoDetail;
  let masked = false;
  const nothing = (): unknown => new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 1 : k === Symbol.iterator ? function* () {} : k === 'then' ? undefined : nothing()), set: () => true, apply: () => nothing() });
  const ctx = new Proxy({ masked: () => masked, agents: new Map(), repos: [repo], residents: () => [] } as Record<PropertyKey, unknown>, { get: (t, k) => (k in t ? t[k] : nothing()) }) as unknown as GameCtx;
  const enter = async (answer: () => RepoDetail) => { const it = buildInterior(ctx, repo); await settle(); open.shift()!(answer()); return it; };
  const drawn = () => words.splice(0).join(' ');

  // All that is painted in it is begun at the door, by others, and waited for.
  const give: (() => void)[] = [], dot = { n: 1, meters: 1, map: [], normalMap: [], roughnessMap: [] };
  Object.assign(globalThis, { Worker: class { onmessage?: (e: unknown) => void; postMessage(list: string[]) { give.push(() => { for (const what of list) this.onmessage!({ data: { what, made: dot } }); }); } } });
  void interiorReady();
  let there = false; const going = enter(full).then((room) => { there = true; return room; });
  await settle(); assert.equal(there, false);
  for (const f of give) f();
  const it = await going;
  assert.equal((globalThis as { __painted?: string[] }).__painted, undefined, 'nothing is painted on the page');
  assert.deepEqual([it.detail.agents.length, it.detail.decisions.length], [1, 1]);
  assert.match(drawn(), /hunter2/);
  masked = true;
  it.privacy();
  assert.deepEqual([it.detail.agents, it.detail.decisions], [[], []]);
  assert.doesNotMatch(drawn(), /hunter2/);
  assert.equal(open.length, 0, 'and nothing is asked for');
  assert.equal(it.detail.readme, '# Shop', 'what is public stays');
  // Shown and hidden again before the answer: it is not taken in.
  masked = false;
  it.privacy();
  masked = true;
  it.privacy();
  open.shift()!(full());
  await settle();
  assert.deepEqual([it.detail.agents, it.detail.decisions], [[], []]);
  assert.doesNotMatch(drawn(), /hunter2/);
  masked = false;
  it.privacy();
  open.shift()!(full());
  await settle();
  assert.deepEqual([it.detail.agents.length, it.detail.decisions.length], [1, 1]);
  assert.match(drawn(), /hunter2/);
  it.dispose();
  // Hidden while the building was being opened.
  drawn();
  const late = await enter(() => { masked = true; return full(); });
  assert.deepEqual([late.detail.agents, late.detail.decisions], [[], []]);
  assert.doesNotMatch(drawn(), /hunter2/);
  late.dispose();
});
