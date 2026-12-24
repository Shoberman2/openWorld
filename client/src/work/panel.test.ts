// Activity, the briefing, the pulse and the wrist phone when private projects are hidden from another window: what they
// showed is gone in the same breath, not at the next turn of a timer. Without a browser: enough of a page to hold text.
import assert from 'node:assert/strict';
import * as nodeModule from 'node:module';
import { setImmediate as turn } from 'node:timers/promises';
import test from 'node:test';
import type { AgentInfo, Briefing, RepoPulse, SshcodeActivity, SshcodeRun } from '../../../shared/types.ts';
import { allWork, workItems, type WorkItem } from './items.ts';
import { SavedRuns } from './savedRuns.ts';

const hooks = (nodeModule as unknown as { registerHooks?: (h: object) => void }).registerHooks;
const skip = hooks ? false : 'this Node cannot stand in for the page';
const SECRET = /hunter2|8a02819a/;

class El extends EventTarget {
  children: El[] = []; parent: El | null = null; own = ''; html = ''; dataset: Record<string, string> = {}; attrs = new Map<string, string>(); hidden = false; className = ''; tabIndex = 0; scrollTop = 0; value = ''; type = ''; disabled = false; open = false;
  style = { setProperty() {}, cursor: '' };
  classList = { add: (c: string) => { this.className += ` ${c}`; }, remove: (c: string) => { this.className = this.className.split(' ').filter((x) => x !== c).join(' '); }, contains: (c: string) => this.className.split(' ').includes(c), toggle() {} };
  constructor(readonly tag: string) { super(); }
  get textContent(): string { return this.own + this.html + this.children.map((c) => c.textContent).join(' '); }
  set textContent(v: string) { this.children = []; this.html = ''; this.own = v; }
  get innerHTML() { return this.html; }
  set innerHTML(v: string) { this.children = []; this.own = ''; this.html = v; }
  get childElementCount() { return this.children.length; }
  get parentElement() { return this.parent; }
  get isConnected(): boolean { return this === page.body || !!this.parent?.isConnected; }
  append(...nodes: (El | string)[]) { for (const n of nodes) if (typeof n === 'string') this.own += n; else { n.remove(); n.parent = this; this.children.push(n); } }
  appendChild(n: El) { this.append(n); return n; }
  replaceChildren(...nodes: El[]) { for (const c of this.children) c.parent = null; this.children = []; this.own = this.html = ''; this.append(...nodes); }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; }
  setAttribute(k: string, v: string) { this.attrs.set(k, v); }
  getAttribute(k: string) { return this.attrs.get(k) ?? null; }
  hasAttribute(k: string) { return this.attrs.has(k); }
  removeAttribute(k: string) { this.attrs.delete(k); }
  all(): El[] { return [this, ...this.children.flatMap((c) => c.all())]; }
  contains(n: unknown) { return this.all().includes(n as El); }
  // Only what is asked for here: a class, an id or a data attribute. (What is written as HTML is held as text.)
  querySelectorAll(what: string) { const part = what.split(' ').at(-1)!, data = /^\[data-([\w-]+)\]$/.exec(part)?.[1]; return this.all().slice(1).filter((n) => (data ? data in n.dataset : part[0] === '.' ? n.classList.contains(part.slice(1)) : false)); }
  querySelector(what: string): El | null { return this.querySelectorAll(what)[0] ?? (/^\.(panel-|close|bf-toast-line)|^button$|^\[data-close\]$/.test(what) ? this.slot(what) : null); }
  private slots = new Map<string, El>();
  private slot(what: string) { if (!this.slots.has(what)) { const n = new El('div'); this.slots.set(what, n); n.parent = this; this.children.push(n); } return this.slots.get(what)!; }
  focus() { page.activeElement = this; }
  blur() { page.activeElement = page.body; }
  click() { this.dispatchEvent(new Event('click')); }
}
const ids = new Map<string, El>();
const page = { body: new El('body'), activeElement: null as El | null, hidden: false, title: 'OpenWorld', createElement: (tag: string) => new El(tag), hasFocus: () => true,
  getElementById(id: string) { if (!ids.has(id)) { const n = new El('div'); ids.set(id, n); page.body.append(n); } return ids.get(id)!; }, querySelectorAll: (what: string) => page.body.querySelectorAll(what), querySelector: (what: string) => page.body.querySelector(what), addEventListener() {} };
const settle = async () => { for (let i = 0; i < 8; i++) await turn(); };

const live = { on: [] as ((m: unknown) => void)[] };
if (hooks) {
  Object.assign(globalThis, { window: globalThis, document: page, HTMLElement: El, HTMLInputElement: class extends El {}, CSS: { escape: (x: string) => x }, matchMedia: () => ({ matches: false }), __live: live, __ask: {} });
  Object.assign(globalThis, { location: { search: '', href: 'http://localhost/' }, addEventListener() {} });
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => null, setItem() {}, removeItem() {} } });
  hooks({ resolve(name: string, at: object, next: (name: string, at: object) => unknown) {
    const stub = /\.css$/.test(name) ? '' : /\/api\.ts$/.test(name) ? `export const track = () => {}; export const onLive = (f) => { globalThis.__live.on.push(f); }; export const onLiveOpen = () => {}; export const onLiveClose = () => {};
      export const briefing = { get: () => globalThis.__ask.briefing(), seen: async () => {} }; export const pulse = { all: () => globalThis.__ask.pulse() }; export const api = {};`
      : /\/(prefs)\.ts$/.test(name) ? 'export const prefs = { chatTheme: "light" }; export const onPrefs = () => {}; export const setPref = () => {};'
      : /\/city\/signals\.ts$/.test(name) ? 'export const windowTexture = () => null;' : /\/city\/entrance\.ts$/.test(name) ? 'export const setEntranceLocks = () => {};' : /\/city\/worklight\.ts$/.test(name) ? 'export const officeLit = () => false;'
      : /\/loading\.ts$/.test(name) ? 'export const loading = { afterwards() {} };' : /\/keymap\.ts$/.test(name) ? 'export const keymap = { label: () => "E" }, kbd = () => "E";' : /\/download\.ts$/.test(name) ? 'export const showDownloads = () => {};' : /\/demo\.ts$/.test(name) ? 'export const DEMO = false, REPO_URL = "";' : null;
    return stub === null ? next(name, at) : { url: `data:text/javascript,${encodeURIComponent(stub)}`, format: 'module', shortCircuit: true };
  } });
}
const ask = () => (globalThis as unknown as { __ask: { briefing: () => Promise<Briefing>; pulse: () => Promise<RepoPulse[]> } }).__ask;

test('Activity lets go of every session at once', { skip }, async (ctx) => {
  ctx.mock.timers.enable({ apis: ['setInterval'] });
  const { installWork } = await import('./panel.ts');
  const ID = '8a02819a-4187-49d2-bd92-b18cdad839c7', copied: string[] = [];
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText: async (x: string) => { copied.push(x); } } } });
  const run: SshcodeRun = { id: 'r', residentId: 'who', projectId: 'p', title: '', provider: 'Codex desktop', sessionId: `codex:${ID}`, model: null, status: 'waiting', startedAt: '2026-12-22T10:00:00Z', finishedAt: null };
  const old: AgentInfo = { id: 'n1', repo: 'hunter2-saved', name: 'Agent Nova', status: 'done', startedAt: '2026-12-22T07:00:00Z', endedAt: null, openAt: null, provider: 'claude', sessionId: ID.replace(/7$/, '8'), folder: 'workspaces/hunter2-saved-agents/n1' };
  let feed: SshcodeActivity | null, hidden: boolean, reply: (list: AgentInfo[]) => void = () => {};
  const saved = new SavedRuns(new Map(), { hidden: () => hidden, ask: () => new Promise((ok) => { reply = ok; }) });
  const place = () => 'hunter2-shop';
  const panel = installWork({ items: (b) => workItems(feed, saved.runs.values(), place, b), find: (by) => allWork(feed, saved.runs.values(), place).find((x: WorkItem) => (by.key ? x.key === by.key : x.id === by.id)), fresh: async () => ({ activity: feed, unsure: [] }), latest: () => run,
    resident: () => null, look: () => ({ color: '#fff', kind: 'x' }), follow() {}, arrival() {}, enter() {}, home() {}, freshSaved: (still) => saved.read(still), settings() {}, keys: () => null });
  const root = panel.el as unknown as El, press = (label: string) => { const b = root.all().find((n) => n.tag === 'button' && n.textContent === label); assert.ok(b, `${label} in ${root.textContent}`); b.click(); return b; };
  const show = () => { hidden = false; feed = { projects: [{ id: 'p', name: 'hunter2-shop' }], active: [run], recent: [], inbox: [] }; saved.runs.set('n1', old); };
  const hide = () => { hidden = true; feed = null; saved.forget(); panel.revoke(); };
  const nothing = (said: string) => { assert.doesNotMatch(root.textContent, SECRET, said); assert.equal(root.all().filter((n) => 'back' in n.dataset || 'key' in n.dataset).length, 0, said); };

  for (const [what, open] of Object.entries({ 'one session': () => panel.open({ agent: 'sshcode:who' }), 'a saved run': () => panel.open({ agent: 'openworld:n1' }), 'the list': () => panel.open(), 'one building': () => { saved.runs.set('n2', { ...old, id: 'n2', repo: 'hunter2-shop' }); panel.open({ building: 'hunter2-shop' }); } })) {
    show();
    open();
    assert.match(root.textContent, SECRET, what);
    assert.equal(root.children[0].children[1].children[0].textContent === 'Activity', what === 'the list', what);
    // No timer has run, and none has to.
    hide();
    nothing(what);
    assert.ok(panel.isOpen, 'it stays open');
    assert.equal(root.children[0].children[1].children[0].textContent, 'Activity', what);
    assert.equal(root.textContent.includes('closed or is hidden now'), /session|run/.test(what), what);
    panel.close();
  }
  // Closed, its heading does not keep a name either.
  show();
  panel.open({ agent: 'sshcode:who' });
  panel.close();
  nothing('closed');
  hide();
  nothing('hidden while closed');
  assert.ok(!panel.isOpen);

  // The id of a saved run is copied when the answer to that click is the same run, and never otherwise.
  const click = async (answer: AgentInfo[], meanwhile?: () => void) => { show(); panel.open({ agent: 'openworld:n1' }); copied.length = 0; press('Copy session ID'); meanwhile?.(); reply(answer); await settle(); return copied.join(); };
  assert.equal(await click([old]), old.sessionId);
  for (const other of [{ provider: 'codex' }, { repo: 'hunter2-other' }, { folder: null }, { sessionId: ID }] as Partial<AgentInfo>[]) { assert.equal(await click([{ ...old, ...other }]), '', JSON.stringify(other)); assert.match(root.textContent, /has changed/); }
  assert.equal(await click([old], hide), '');
  nothing('hidden during the click');
  assert.equal(saved.runs.size, 0);
  assert.equal(await click([{ ...old, id: 'n9' }], () => press('Back')), '');
  assert.deepEqual([...saved.runs.keys()], ['n1'], 'an answer for a page that was left is not taken in');
  // The project list and the setup have their own rules: they are not closed.
  show();
  panel.open();
  press('Projects');
  hide();
  assert.match(root.textContent, /A project folder gets a building/);
  root.remove();
});

test('Finish project is a label in the list and on the door: work goes on under it, and the keyboard stays where it was', { skip }, async (ctx) => {
  ctx.mock.timers.enable({ apis: ['setInterval'] });
  const { projects } = await import('./projects.ts'), { installWork } = await import('./panel.ts');
  const asked: string[] = [];
  let release: (() => void) | null = null;
  ctx.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    asked.push(`${init.method} ${url} ${init.body}`);
    if (release === null) await new Promise<void>((ok) => { release = ok; });
    const id = url.split('/').at(-1)!;
    return new Response(JSON.stringify({ id, name: `hunter2-${id}`, dir: `/home/sam/hunter2-${id}`, ...(JSON.parse(String(init.body)).finished ? { finishedAt: '2026-12-23T10:00:00.000Z' } : {}) }));
  });
  Object.assign(projects as unknown as { sure: boolean }, { sure: true });
  projects.hidden = false;
  projects.list = [{ id: 'general', name: 'General', dir: null }, ...['a', 'b'].map((id) => ({ id, name: `hunter2-${id}`, dir: `/home/sam/hunter2-${id}` }))];
  const run: SshcodeRun = { id: 'r', residentId: 'who', projectId: 'p', title: '', provider: 'Codex', sessionId: 'codex:8a02819a-4187-49d2-bd92-b18cdad839c7', model: null, status: 'running', startedAt: '2026-12-22T10:00:00Z', finishedAt: null };
  const feed: SshcodeActivity = { projects: [{ id: 'p', name: 'hunter2-a' }], active: [run], recent: [], inbox: [] }, place = () => 'hunter2-a';
  const panel = installWork({ items: (b) => workItems(feed, [], place, b), find: (by) => allWork(feed, [], place).find((x) => (by.key ? x.key === by.key : x.id === by.id)), fresh: async () => ({ activity: feed, unsure: [] }), latest: () => run,
    resident: () => null, look: () => ({ color: '#fff', kind: 'x' }), follow() {}, arrival() {}, enter() {}, home() {}, freshSaved: async () => true, settings() {}, keys: () => null });
  const root = panel.el as unknown as El, buttons = (label: string) => root.all().filter((n) => n.tag === 'button' && n.textContent === label);
  panel.open();
  buttons('Projects')[0].click();
  assert.deepEqual([buttons('Finish project').length, buttons('Reopen project').length, buttons('Remove').length], [2, 0, 2]);
  assert.match(root.textContent, /Finished is a label in OpenWorld\. Sessions in the project go on/);
  const second = buttons('Finish project')[1];
  second.click();
  await settle();
  release!();
  await settle();
  assert.deepEqual(asked, ['PATCH /api/local/projects/b {"finished":true}'], 'one request, about the label alone');
  assert.deepEqual([buttons('Finish project').length, buttons('Reopen project').length], [1, 1]);
  assert.equal(buttons('Reopen project')[0].dataset.key, second.dataset.key);
  assert.match(root.textContent, /Finished · /);
  buttons('Finish project')[0].click();
  await settle();
  // Its session is still at work, on the list, with the way back to it.
  panel.open({ building: 'hunter2-a' });
  assert.match(root.textContent, /Working/);
  assert.ok(root.textContent.includes('8a02819a-4187-49d2-bd92-b18cdad839c7'));
  // And its door is open and says so. Only an empty one says that the project is finished.
  const made = page.createElement, g = new Proxy({}, { get: () => () => ({ addColorStop() {}, data: [] }), set: () => true });
  page.createElement = (tag: string) => Object.assign(made(tag), tag === 'canvas' ? { getContext: () => g, width: 0, height: 0 } : {});
  const { Offices, officeRepo } = await import('./offices.ts');
  let working = 1;
  const site = { repo: officeRepo(projects.list[1]) }, home = { repo: officeRepo(projects.list[0]) }, sites = new Map([[site.repo.name, site], [home.repo.name, home]]);
  const offices = new Offices({ scene: { add() {} }, sites: () => sites, night: () => 0, work: (s: unknown) => (s === site ? working : 0) } as never), door = site as never;
  assert.ok(offices.finished(door));
  assert.deepEqual([offices.locked(door), offices.doorWords(door)], [false, 'Open · 1 agent working']);
  working = 0;
  assert.deepEqual([offices.locked(door), offices.doorWords(door)], [true, 'Finished']);
  page.createElement = made;
  root.remove();
});

test('the briefing and the pulse forget at once, and an answer from before that is not shown', { skip }, async () => {
  const b = (headline: string): Briefing => ({ since: '2026-12-22T10:00:00Z', headline, finished: [], needsInput: [], failingCi: [], newPrs: [] });
  const open: ((x: Briefing) => void)[] = [];
  ask().briefing = () => new Promise((ok) => { open.push(ok); });
  const { currentBriefing, loadBriefing, openBriefingPanel, renewBriefing, maybePromptBriefing } = await import('../ui/briefing.ts');
  const { dropWorkToasts } = await import('../ui/panel.ts');
  const { projects } = await import('./projects.ts'), { knowRepos } = await import('./publicRepos.ts');
  knowRepos([{ name: 'Shop', isPrivate: false }, { name: 'hunter2', isPrivate: true }]);
  const text = () => page.body.textContent, may = (hidden: boolean, sure = true) => { projects.hidden = hidden; Object.assign(projects as unknown as { sure: boolean }, { sure }); (projects as unknown as { tell(): void }).tell(); };
  may(false);
  const first = loadBriefing();
  open[0](b('hunter2 is red'));
  await first;
  openBriefingPanel({ travelTo() {}, openAgent() {} });
  assert.match(text(), /hunter2 is red/);
  renewBriefing();
  assert.equal(currentBriefing(), null);
  assert.doesNotMatch(text(), SECRET);
  // The one that was on its way when it was opened, then the new one. Whoever waited for the old one gets the new one.
  open[1](b('hunter2 late'));
  await settle();
  assert.deepEqual([currentBriefing(), SECRET.test(text())], [null, false]);
  open[2](b('All quiet'));
  await settle();
  assert.equal(currentBriefing()?.headline, 'All quiet');
  assert.match(text(), /All quiet/);
  // The daily nudge goes with the rest.
  const nudge = maybePromptBriefing({ travelTo() {}, openAgent() {} });
  open[3]({ ...b('hunter2 needs you'), failingCi: [{ repo: 'hunter2', since: null }] });
  await nudge;
  const toasts = () => page.getElementById('toasts').textContent;
  assert.match(toasts(), SECRET);
  dropWorkToasts();
  assert.doesNotMatch(toasts(), SECRET);

  // Cut off from the news while the server still answers: gone, and not asked for, whoever wants it.
  const mine = { ...b('hunter2 needs you'), needsInput: [{ id: 'run9', repo: 'hunter2', name: 'Agent Nova', status: 'needs_input', startedAt: '2026-12-22T07:00:00Z', endedAt: null, openAt: null, provider: 'claude', sessionId: null, folder: null } satisfies AgentInfo] };
  renewBriefing();
  open[4](mine);
  await settle();
  assert.match(text(), SECRET);
  const under = loadBriefing();
  renewBriefing();
  may(true, false);
  renewBriefing();
  open[5](mine);
  open[6]?.(mine);
  let got: Briefing | null = null;
  void loadBriefing().then((x) => { got = x; });
  void under.catch(() => {});
  await settle();
  const asked = open.length;
  assert.deepEqual([currentBriefing(), got, SECRET.test(text()), open.length], [null, null, false, asked]);
  // Known again, and still hidden: whoever waited gets one, the open page too. Of an answer from another moment only what is
  // public is taken in, with a first line that is made of that.
  const pr = (repo: string) => ({ number: 7, title: `${repo} title`, author: 'sam', createdAt: '2026-12-22T11:00:00Z', url: 'https://github.com/x', isAgent: false, repo }) as unknown as Briefing['newPrs'][number];
  const mixed = { ...mine, failingCi: ['Shop', 'hunter2', 'New'].map((repo) => ({ repo, since: null })), newPrs: ['hunter2', 'Shop'].map(pr) };
  may(true);
  await settle();
  assert.equal(open.length, asked + 1);
  open[asked](mixed);
  await settle();
  assert.deepEqual([(got as Briefing | null)?.headline, currentBriefing()?.newPrs.map((x) => x.repo), currentBriefing()?.failingCi.map((x) => x.repo)], ['CI is red on Shop, and 1 new PR opened.', ['Shop'], ['Shop']]);
  assert.match(text(), /CI is red on Shop/);
  assert.doesNotMatch(text(), SECRET);
  // Nothing in its lists, and a name in its first line.
  renewBriefing();
  open.at(-1)!(b('hunter2 is red'));
  await settle();
  assert.equal(currentBriefing()?.headline, 'All quiet. Nothing is waiting on you.');
  assert.doesNotMatch(text(), SECRET);
  // Shown and hidden again before anything came: the answers cross, and each has it all.
  renewBriefing();
  may(false);
  renewBriefing();
  may(true);
  renewBriefing();
  for (const answer of open.slice(-3).reverse()) answer(mixed);
  await settle();
  assert.deepEqual([currentBriefing()?.needsInput.length, currentBriefing()?.headline, SECRET.test(text())], [0, 'CI is red on Shop, and 1 new PR opened.', false]);
  // Shown again: all of it is back, in the words of the server.
  may(false);
  renewBriefing();
  open.at(-1)!(mixed);
  await settle();
  assert.deepEqual([currentBriefing(), SECRET.test(text())], [mixed, true]);

  const p = (repo: string): RepoPulse => ({ repo, ci: 'failing', ciSince: null, openPrs: [], openIssues: [], recentCommits: [], lastRelease: null, pushedAt: '', stale: false, activeAgents: 2, needsYou: 2, updatedAt: '' });
  const lists: ((x: RepoPulse[]) => void)[] = [];
  ask().pulse = () => new Promise((ok) => { lists.push(ok); });
  const { pulse } = await import('../pulse.ts');
  pulse.start();
  lists[0]([p('Shop'), p('hunter2')]);
  await settle();
  const told: unknown[] = [];
  may(true);
  pulse.onChange((next) => { const now = pulse.get(next.repo); told.push([next.repo, now?.activeAgents]); });
  pulse.load();
  pulse.forget((repo) => repo === 'Shop');
  // Whoever draws one is told in the same breath. The public one stays, without what is counted of this computer.
  assert.deepEqual(told, [['Shop', 0], ['hunter2', undefined]]);
  lists[1]([p('hunter2')]);
  await settle();
  assert.deepEqual(pulse.all().map((x) => [x.repo, x.ci, x.needsYou]), [['Shop', 'failing', 0]]);
  // What comes in while they are hidden has no such numbers here, whoever sent it.
  const counts = () => pulse.all().map((x) => [x.repo, x.activeAgents, x.needsYou]);
  live.on.forEach((fn) => fn({ type: 'pulse:update', pulse: { ...p('Shop'), openPrs: [{ number: 1, title: 'x', isAgent: true }] } }));
  assert.deepEqual(counts(), [['Shop', 0, 1]]);
  // News of a private one, or one that nobody knows, is not taken in, and nobody is told: by the socket or in a list.
  told.length = 0;
  for (const repo of ['hunter2', 'New', 'HUNTER2']) live.on.forEach((fn) => fn({ type: 'pulse:update', pulse: p(repo) }));
  pulse.load();
  lists[2]([p('hunter2'), p('Shop')]);
  await settle();
  assert.deepEqual([counts(), told], [[['Shop', 0, 0]], [['Shop', 0]]]);
  // Hidden, shown and hidden again: a list from between is not taken in, whenever it comes.
  const flip = (hidden: boolean) => { projects.turn++; may(hidden); if (hidden) pulse.forget((repo) => repo === 'Shop'); pulse.load(); };
  flip(false);
  flip(true);
  lists[3]([p('hunter2'), { ...p('Shop'), ci: 'passing' }]);
  await settle();
  assert.deepEqual(pulse.all().map((x) => [x.repo, x.ci]), [['Shop', 'failing']]);
  lists.splice(0);
  flip(false);
  lists[0]([p('Shop'), p('hunter2')]);
  await settle();
  assert.deepEqual(counts(), [['Shop', 2, 2], ['hunter2', 2, 2]]);
  // Cut off: the buildings keep their news and lose those numbers, and nothing is asked until it is known what may be shown.
  pulse.load();
  may(true, false);
  pulse.forget(() => true);
  pulse.load();
  lists[1]([p('Shop')]);
  live.on.forEach((fn) => fn({ type: 'pulse:update', pulse: { ...p('hunter2'), ci: 'passing' } }));
  await settle();
  assert.deepEqual([counts(), pulse.get('hunter2')?.ci, lists.length], [[['Shop', 0, 0], ['hunter2', 0, 0]], 'failing', 2]);
  may(false);
  pulse.load();
  lists[2]([p('Shop'), p('hunter2')]);
  await settle();
  assert.deepEqual(counts(), [['Shop', 2, 2], ['hunter2', 2, 2]]);
});

test('the briefing on show follows its agents: one at work leaves it, one that asks again comes into it, and no other is asked for', { skip }, async () => {
  const { projects } = await import('./projects.ts'), { cityWork } = await import('./cityWork.ts');
  const { currentBriefing, maybePromptBriefing, openBriefingPanel, renewBriefing, settleBriefing, waiting } = await import('../ui/briefing.ts');
  Object.assign(projects as unknown as { sure: boolean }, { sure: true });
  projects.hidden = false;
  const saved = (n: number, waits = true): AgentInfo => ({ id: `run${n}`, repo: 'Shop', name: 'Agent Nova', status: waits ? 'needs_input' : 'stopped', startedAt: `2026-12-22T07:00:0${n}Z`, endedAt: null, openAt: waits ? '2026-12-22T10:00:00.000Z' : null, provider: 'codex', sessionId: `session-${n}`, folder: null });
  const run = (n: number, over: object = {}): SshcodeRun => ({ id: `r${n}`, residentId: `w${n}`, projectId: 'p', title: '', provider: 'Codex', sessionId: `codex:session-${n}`, model: null, status: 'completed', startedAt: '2026-12-22T07:00:00Z', finishedAt: '2026-12-22T07:10:00Z', ...over });
  // What the server would say, and what main.ts does with it.
  let server = [saved(7), saved(5)], asked = 0, reads = 0;
  const said = (): Briefing => ({ since: '2026-12-22T10:00:00Z', headline: 'As the server says.', finished: [], needsInput: server.filter((a) => a.status === 'needs_input'), failingCi: [], newPrs: [] });
  const feed: SshcodeActivity = { projects: [{ id: 'p', name: 'Shop' }], active: [], recent: [run(5), run(7)], inbox: [] };
  // An answer is what the server had when it was asked, however late it comes. `slow`: they wait here until they are let go.
  let slow: (() => void)[] | null = null;
  const answer = <T>(now: T) => (slow ? new Promise<T>((ok) => { slow!.push(() => ok(now)); }) : Promise.resolve(now));
  const runs = new SavedRuns(new Map(server.map((a) => [a.id, a])), { hidden: () => projects.hidden, ask: () => { reads++; return answer(server); } });
  const city = cityWork({ feed: () => (projects.hidden ? null : feed), saved: () => runs.runs.values(), hidden: () => projects.hidden, buildingOf: () => 'Shop' });
  const changed = () => settleBriefing(), news = async () => { runs.catchUp(() => feed, changed); settleBriefing(); await settle(); };
  const at = (n: number) => { feed.active = [run(n, { status: 'running', finishedAt: null })]; feed.recent = feed.recent.filter((r) => r.id !== `r${n}`); return news(); };
  const ends = (n: number, finishedAt: string) => { feed.active = []; feed.recent = [run(n, { finishedAt }), ...feed.recent.filter((r) => r.id !== `r${n}`)]; return news(); };
  ask().briefing = () => { asked++; return answer(said()); };
  settleBriefing({ waits: city.waits, waiting: city.waitingRuns, heard: (told) => runs.heard(told, () => feed, changed) });
  renewBriefing();
  await settle();
  await news();
  assert.deepEqual([currentBriefing()?.headline, reads], ['As the server says.', 0], 'both ended before they were last found to wait: nothing is left out');
  const panel = openBriefingPanel({ travelTo() {}, openAgent() {} }), body = () => (panel.body as unknown as El).textContent;
  // (The note is once a day.)
  await maybePromptBriefing({ travelTo() {}, openAgent() {} });
  await settle();
  const toasts = page.getElementById('toasts'), before = asked, buttons = () => [...body().matchAll(/data-agent="(\w+)"/g)].map((m) => m[1]).join();
  assert.deepEqual([buttons(), toasts.children.length], ['run7,run5', 1]);
  await at(5);
  assert.deepEqual([buttons(), waiting(currentBriefing()!), currentBriefing()?.headline, reads], ['run7', 1, '1 agent has a question.', 0]);
  assert.match(body(), /1 agent has a question/);
  assert.match(toasts.textContent, /1 agent has a question/);
  // It finished what it was at: asked about once, and it does not come back for its old question.
  server = [saved(7), saved(5, false)];
  await ends(5, '2026-12-22T11:00:00Z');
  await news();
  assert.deepEqual([buttons(), reads], ['run7', 1]);
  // At work once more, and it ends with a question: into the open page, its first line, its count and its note.
  await at(5);
  server = [saved(7), saved(5)];
  await ends(5, '2026-12-22T12:00:00Z');
  await news();
  assert.deepEqual([buttons(), waiting(currentBriefing()!), currentBriefing()?.headline, reads, asked], ['run7,run5', 2, '2 agents have questions.', 2, before]);
  assert.match(toasts.textContent, /2 agents have questions/);
  assert.deepEqual([city.itemsIn().map((x) => x.standing), city.pick('openworld:run5')?.id], [['ask', 'ask'], 'sshcode:w5']);
  // Both at work: nothing is left to read, and the note goes.
  await at(5);
  await at(7);
  feed.active.push(run(5, { status: 'running', finishedAt: null }));
  await news();
  assert.deepEqual([buttons(), currentBriefing()?.headline, toasts.children.length, reads, asked], ['', 'All quiet. Nothing is waiting on you.', 0, 3, before]);

  // An answer that is behind says that one waits which is at work: left out, and no reason to read.
  renewBriefing();
  await settle();
  assert.deepEqual([buttons(), reads], ['', 3]);
  // It says that one waits which went on, as far as is known here: read once, and then it is there.
  server = [saved(7, false), saved(5, false)];
  feed.recent = [run(7, { finishedAt: '2026-12-22T13:00:00Z' })];
  await ends(5, '2026-12-22T13:00:00Z');
  assert.deepEqual([buttons(), reads], ['', 4]);
  server = [saved(7), saved(5)];
  renewBriefing();
  await settle();
  assert.deepEqual([buttons(), reads], ['run7,run5', 5]);
  // Both are answered in a way that the feed does not show. A fresh briefing has nobody: read once, and they are gone everywhere.
  server = [saved(7, false), saved(5, false)];
  renewBriefing();
  await settle();
  for (let i = 0; i < 3; i++) await news();
  assert.deepEqual([buttons(), currentBriefing()?.headline, city.waitingRuns().length, reads], ['', 'All quiet. Nothing is waiting on you.', 0, 6]);
  // One that has nobody and was asked for before one asked again, which the page has learned since: that one stays on show.
  slow = [];
  renewBriefing();
  const [behind] = slow;
  slow = null;
  server = [saved(7, false), saved(5)];
  await runs.read();
  await news();
  behind();
  await settle();
  await news();
  assert.deepEqual([buttons(), currentBriefing()?.headline, reads], ['run5', '1 agent has a question.', 8]);
  // A read of the saved runs is on its way when one asks, and a newer briefing says so first: it is not lost with that read.
  await at(7);
  server = [saved(7, false), saved(5)];
  slow = [];
  await ends(7, '2026-12-22T14:00:00Z');
  const [older] = slow;
  slow = null;
  server = [saved(7), saved(5)];
  renewBriefing();
  await settle();
  assert.deepEqual([buttons(), reads], ['run5', 9]);
  older();
  await settle();
  await news();
  assert.deepEqual([buttons(), currentBriefing()?.headline, reads], ['run7,run5', '2 agents have questions.', 10]);
  // Hidden: none of it, whatever comes in or is learned, and nothing is read.
  server = [saved(7), saved(5)];
  projects.hidden = true;
  runs.forget();
  renewBriefing();
  await settle();
  await news();
  assert.deepEqual([buttons(), currentBriefing()?.needsInput, currentBriefing()?.headline, reads], ['', [], 'All quiet. Nothing is waiting on you.', 10]);
  projects.hidden = false;
  panel.close();
  settleBriefing({ waits: () => true, waiting: () => [], heard() {} });
});

test('the phone on your wrist is drawn again at once, also while it is put away', { skip }, async () => {
  const words: string[] = [], g = new Proxy({}, { get: (_, k) => (k === 'fillText' ? (t: string) => { words.push(t); } : k === 'measureText' ? (t: string) => ({ width: t.length * 8 }) : () => ({ addColorStop() {} })), set: () => true });
  const made = page.createElement;
  page.createElement = (tag: string) => Object.assign(made(tag), tag === 'canvas' ? { getContext: () => g, width: 0, height: 0 } : {});
  const { WristPhone } = await import('../xr/wristPhone.ts');
  let list = [{ key: 'k', id: 'i', project: 'hunter2', app: 'Codex', inside: '', standing: 'ask', step: '' }] as unknown as WorkItem[];
  const phone = new WristPhone({ source: { items: () => list }, status: () => ({ place: 'Street', time: '10:00' }), vehicles: [], vehicle: () => '', ride() {}, skipTime() {}, exitVr() {} });
  const drawn = () => words.splice(0).join(' ');
  phone.visible = true;
  phone.update(0.1);
  assert.match(drawn(), SECRET);
  list = [];
  phone.update(0.1);
  assert.equal(drawn(), '', 'by itself it is drawn once a second');
  phone.redraw();
  const now = drawn();
  assert.match(now, /Nobody is at work/);
  assert.doesNotMatch(now, SECRET);
  phone.visible = false;
  phone.redraw();
  assert.match(drawn(), /Nobody is at work/);
  page.createElement = made;
});
