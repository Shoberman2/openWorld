// The operator's window, the briefing, the pulse and the wrist phone when private projects are hidden from another window: what they
// showed is gone in the same breath, not at the next turn of a timer. Without a browser: enough of a page to hold text.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { AgentInfo, Briefing, RepoPulse, LocalIdeActivity, LocalIdeRun } from '../../../shared/types.ts';
import { El, live, named, page, settle, skip } from '../page-fixture.ts';
import type { WorkItem } from './items.ts';
import type { WorkHooks } from './panel.ts';
import { SavedRuns } from './savedRuns.ts';

const SECRET = /hunter2|8a02819a/;
/** The operator's window with nothing going on. */
const HOOKS: WorkHooks = { items: () => [], find: () => undefined, go() {}, pick() {}, keys: () => null, city: async () => null };
const ask = () => (globalThis as unknown as { __ask: { briefing: () => Promise<Briefing>; pulse: () => Promise<RepoPulse[]> } }).__ask;

test('the operator lets go of what was said about sessions at once, and the setup and the folders stay', { skip }, async (ctx) => {
  ctx.mock.timers.enable({ apis: ['setInterval'] });
  const { installWork } = await import('./panel.ts'), panel = installWork(HOOKS), root = panel.el as unknown as El, heading = () => root.all().find((n) => n.tag === 'h2')!.textContent;
  ctx.after(() => root.remove());
  assert.deepEqual([panel.isOpen, panel.at], [false, '']);
  panel.show('projects');
  assert.deepEqual([panel.at, heading()], ['projects', 'Projects']);
  panel.revoke();
  assert.match(root.textContent, /A project folder gets a building/);
  // There is nothing to go back to when no setup is going on.
  assert.equal(root.all().find((n) => named(n, 'Back'))!.hidden, true);
  panel.close();
  assert.deepEqual([panel.isOpen, root.textContent.includes('A project folder')], [false, false]);
});

test('Finish project is a label on the folder and on the door: work goes on under it, and the keyboard stays where it was', { skip }, async (ctx) => {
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
  const panel = installWork(HOOKS), root = panel.el as unknown as El, buttons = (label: string) => root.all().filter((n) => n.tag === 'button' && n.textContent === label);
  panel.show('projects');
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
  // Its door is open and says so while somebody is at work there. Only an empty one says that the project is finished.
  const made = page.createElement, g = new Proxy({}, { get: () => () => ({ addColorStop() {}, data: [] }), set: () => true });
  page.createElement = (tag: string) => Object.assign(made(tag), tag === 'canvas' ? { getContext: () => g, width: 0, height: 0 } : {});
  const { Offices, officeRepo } = await import('./offices.ts');
  let working = 1;
  const site = { repo: officeRepo(projects.list[1]) }, home = { repo: officeRepo(projects.list[0]) }, sites = new Map([[site.repo.name, site], [home.repo.name, home]]);
  const offices = new Offices({ scene: { add() {} }, sites: () => sites, night: () => 0, work: (s: unknown) => (s === site ? working : 0) } as never), door = site as never;
  // The headquarters is the tallest there is, and never locked.
  assert.deepEqual([home.repo.tier, offices.isHeadquarters(home as never), offices.locked(home as never), offices.doorWords(home as never)], ['landmark', true, false, 'Open · the operator is in']);
  assert.ok(offices.finished(door));
  assert.deepEqual([offices.locked(door), offices.doorWords(door)], [false, 'Open · 1 agent working']);
  working = 0;
  assert.deepEqual([offices.locked(door), offices.doorWords(door)], [true, 'Finished']);
  // Somebody in it who is only in line has the door open, and is not said to be working.
  let queued = 1;
  const line = new Offices({ scene: { add() {} }, sites: () => sites, night: () => 0, work: () => working, queued: () => queued } as never);
  working = 1; assert.deepEqual([line.locked(door), line.doorWords(door)], [false, 'Open · 1 queued']);
  working = 3; assert.equal(line.doorWords(door), 'Open · 2 agents working');
  queued = 0; assert.equal(line.doorWords(door), 'Open · 3 agents working');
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
  const run = (n: number, over: object = {}): LocalIdeRun => ({ id: `r${n}`, residentId: `w${n}`, projectId: 'p', title: '', provider: 'Codex', sessionId: `codex:session-${n}`, model: null, status: 'completed', startedAt: '2026-12-22T07:00:00Z', finishedAt: '2026-12-22T07:10:00Z', ...over });
  // What the server would say, and what main.ts does with it.
  let server = [saved(7), saved(5)], asked = 0, reads = 0;
  const said = (): Briefing => ({ since: '2026-12-22T10:00:00Z', headline: 'As the server says.', finished: [], needsInput: server.filter((a) => a.status === 'needs_input'), failingCi: [], newPrs: [] });
  const feed: LocalIdeActivity = { projects: [{ id: 'p', name: 'Shop' }], active: [], recent: [run(5), run(7)], inbox: [] };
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
  assert.deepEqual([city.itemsIn().map((x) => x.standing), city.pick('openworld:run5')?.id], [['ask', 'ask'], 'localide:w5']);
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
