// The line of whoever was picked: what it says, the way back to a session in its own app, and that nothing of it stays when
// private projects are hidden from another window. Without a browser: enough of a page to hold text.
import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import type { AgentInfo, LocalIdeActivity, LocalIdeRun } from '../../../shared/types.ts';
import { El, named, settle, skip } from '../page-fixture.ts';
import type { CardHooks } from './card.ts';
import { allWork, workItems } from './items.ts';
import { SavedRuns } from './savedRuns.ts';

const SECRET = /hunter2|8a02819a/, ID = '8a02819a-4187-49d2-bd92-b18cdad839c7';
const session = (more: Partial<LocalIdeRun> = {}): LocalIdeRun => ({ id: 'r', residentId: 'who', projectId: 'p', title: '', provider: 'Codex', sessionId: `codex:${ID}`, model: null, status: 'running', startedAt: '2026-12-22T10:00:00Z', finishedAt: null, ...more });
const feedOf = (run: LocalIdeRun, name = 'Shop'): LocalIdeActivity => ({ projects: [{ id: 'p', name }], active: [run], recent: [], inbox: [] });
async function card(run: LocalIdeRun, more: Partial<CardHooks> = {}, feed: () => LocalIdeActivity | null = () => feedOf(run), saved: Map<string, AgentInfo> = new Map()) {
  const { installCard } = await import('./card.ts'), place = () => feed()?.projects[0]?.name, changed: string[] = [];
  const it = installCard({ items: () => workItems(feed(), saved.values(), place), find: (by) => allWork(feed(), saved.values(), place).find((x) => (by.key ? x.key === by.key : x.id === by.id)), fresh: async () => ({ activity: feed(), unsure: [] }), latest: () => run,
    freshSaved: async () => true, kind: () => 'openai', follow() {}, changed: () => { changed.push(it?.key ?? ''); }, ...more });
  const root = it.el as unknown as El, words = () => root.all().filter((n) => n.tag === 'button' && n.own).map((n) => n.own);
  return { it, root, changed, words, press(label: string) { const b = root.all().find((n) => named(n, label)); assert.ok(b, `${label} in ${root.textContent}`); b.click(); return b; } };
}
const clipboard = (ctx: TestContext, copied: string[]) => {
  const before = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText: async (x: string) => { copied.push(x); } } } });
  ctx.after(() => { if (before) Object.defineProperty(globalThis, 'navigator', before); });
};

test('nothing of a session stays when private projects are hidden, picked or not', { skip }, async (ctx) => {
  ctx.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const copied: string[] = []; clipboard(ctx, copied);
  const run = session({ provider: 'Codex desktop', status: 'waiting' });
  const old: AgentInfo = { id: 'n1', repo: 'hunter2-saved', name: 'Agent Nova', status: 'done', startedAt: '2026-12-22T07:00:00Z', endedAt: null, openAt: null, provider: 'claude', sessionId: ID.replace(/7$/, '8'), folder: 'workspaces/hunter2-saved-agents/n1' };
  let feed: LocalIdeActivity | null = null, hidden = false, reply: (list: AgentInfo[]) => void = () => {}, reads = 0;
  const saved = new SavedRuns(new Map(), { hidden: () => hidden, ask: () => new Promise((ok) => { reads++; reply = ok; }) });
  const { it, root, press } = await card(run, { freshSaved: (still) => saved.read(still) }, () => feed, saved.runs);
  ctx.after(() => root.remove());
  const show = () => { hidden = false; feed = feedOf(run, 'hunter2-shop'); saved.runs.set('n1', old); }, hide = () => { hidden = true; feed = null; saved.forget(); it.revoke(); };
  const nothing = (said: string) => { assert.doesNotMatch(root.textContent, SECRET, said); assert.equal(root.all().filter((n) => 'back' in n.dataset || 'doing' in n.dataset || SECRET.test(String((n as { title?: string }).title ?? ''))).length, 0, said); };
  const native = 'openworld:n1', mine = `session codex:${ID}`;
  for (const key of [mine, native]) {
    show();
    assert.ok(it.open(key));
    assert.match(root.textContent, SECRET);
    // No timer has run, and none has to.
    hide();
    nothing(key);
    assert.match(root.textContent, /closed or is hidden now/);
    assert.equal(it.key, '');
    // That is said for a moment, and then the line is gone.
    ctx.mock.timers.tick(5000);
    assert.equal(root.hidden, true);
    nothing('closed by itself');
  }
  show(); it.open(mine); it.close(); nothing('closed'); hide(); assert.equal(root.hidden, true, 'and it does not come up to say so');
  // What is not there any more says so when it is picked.
  show(); assert.equal(it.open('session codex:nobody'), false); assert.match(root.textContent, /closed or is hidden now/); it.close();

  // The id of a saved run is copied when the answer to that click is the same run, and never otherwise.
  const click = async (answer: AgentInfo[], meanwhile?: () => void) => { show(); it.open(native); copied.length = 0; press('Copy session ID'); meanwhile?.(); reply(answer); await settle(); return copied.join(); };
  assert.equal(await click([old]), old.sessionId);
  // Pressed again before that is there, also on a line that was drawn anew: it is one click.
  reads = 0;
  assert.equal(await click([old], () => { press('Copy session ID'); saved.runs.set('n1', { ...old, startedAt: '2026-12-22T07:00:01Z' }); ctx.mock.timers.tick(700); press('Copy session ID'); saved.runs.set('n1', old); }), old.sessionId);
  assert.equal(reads, 1);
  for (const other of [{ provider: 'codex' }, { repo: 'hunter2-other' }, { folder: null }, { sessionId: ID }] as Partial<AgentInfo>[]) { assert.equal(await click([{ ...old, ...other }]), '', JSON.stringify(other)); assert.match(root.textContent, /has changed/); }
  assert.equal(await click([old], hide), '');
  nothing('hidden during the click');
  assert.equal(saved.runs.size, 0);
  assert.equal(await click([{ ...old, id: 'n9' }], () => it.close()), '');
  assert.deepEqual([...saved.runs.keys()], ['n1'], 'an answer for a line that was closed is not taken in');
});

test('a T3 Code thread in line is Queued, and opens like any other', { skip }, async (ctx) => {
  ctx.mock.timers.enable({ apis: ['setInterval'] });
  const run = session({ id: `t3code:${ID}`, sessionId: `t3code:${ID}`, href: `t3code://threads/sample0001/${ID}`, status: 'queued', doing: 'Running the tests' });
  const { it, root } = await card(run), back = () => root.all().filter((n) => 'back' in n.dataset).map((n) => n.textContent), key = `session t3code:${ID}`;
  ctx.after(() => root.remove());
  const never = () => assert.doesNotMatch(root.textContent, /Working|Finished|Needs you|Started|Ended|tests/);
  it.open(key);
  assert.match(root.textContent, /Shop\s+Queued/); assert.match(root.textContent, /Codex in T3 Code/); never();
  // Its link is all it takes. Its id is there when there is none.
  assert.deepEqual(back(), ['Open in T3 Code']);
  assert.ok(!root.textContent.includes(ID));
  run.href = null; it.open(key);
  assert.deepEqual(back(), ['Copy session ID']); assert.match(root.textContent, /Open T3 Code and find the thread/); never();
});

test('a session in a terminal is gone to by its window, and a closed one goes on in a new one', { skip }, async (ctx) => {
  ctx.mock.timers.enable({ apis: ['setInterval', 'Date'], now: Date.now() });
  const run = session({ id: `claude:${ID}`, provider: 'Claude Code', sessionId: `claude:${ID}`, place: 'Ghostty' }), key = `session claude:${ID}`;
  const { it, root, words } = await card(run), asked: string[] = [], copied: string[] = [], before = globalThis.fetch;
  let answer: object = { ok: true, say: '' }, ok = true;
  globalThis.fetch = (async (path: string, how: RequestInit) => { asked.push(`${how.method} ${path} ${how.body}`); return { ok, json: async () => answer }; }) as unknown as typeof fetch;
  clipboard(ctx, copied);
  ctx.after(() => { globalThis.fetch = before; root.remove(); });
  const press = async (label: string) => { root.all().find((n) => named(n, label))!.click(); for (let i = 0; i < 8; i++) await Promise.resolve(); }, again = () => it.open(key);
  again();
  assert.ok(words().includes('Go to Ghostty') && !words().some((w) => /Copy|Continue/.test(w)), String(words()));
  // The id, a command and a folder are not on the page.
  assert.ok(!root.textContent.includes(ID));
  answer = { ok: true, say: 'macOS does not let OpenWorld choose a window of Ghostty.' };
  await press('Go to Ghostty');
  assert.deepEqual(asked, [`POST /api/work/show ${JSON.stringify({ key })}`]);
  assert.match(root.textContent, /macOS does not let OpenWorld choose a window of Ghostty/);
  // Asked for in the talk: the same, at once.
  asked.length = 0; it.close(); it.go(allWork(feedOf(run), [], () => 'Shop')[0]); for (let i = 0; i < 8; i++) await Promise.resolve();
  assert.deepEqual([asked.length, it.key], [1, key]);
  // Closed now: it goes on in a terminal, or by its command, which this computer copied or gives to the page.
  delete run.place; Object.assign(run, { again: 'Terminal', status: 'completed', finishedAt: '2026-12-22T11:00:00Z' });
  again(); asked.length = 0;
  assert.ok(words().includes('Continue in Terminal') && words().includes('Copy command'));
  answer = { ok: true, say: '' }; await press('Continue in Terminal');
  // Pressed again, also after the line was drawn anew: it goes on in one window, not in two.
  await press('Continue in Terminal'); again(); await press('Continue in Terminal');
  answer = { ok: true, say: 'Copied. Paste it in a terminal.' }; await press('Copy command');
  assert.deepEqual([asked.map((a) => a.split(' ')[1]), copied], [['/api/work/again', '/api/work/copy'], []]);
  ctx.mock.timers.tick(13_000);
  answer = { ok: true, say: '', text: `cd /x && claude --resume ${ID}` }; await press('Copy command');
  assert.deepEqual(copied, [`cd /x && claude --resume ${ID}`]); assert.match(root.textContent, /Copied\. Paste it in a terminal/); assert.doesNotMatch(root.textContent, /cd \/x/);
  // An answer to a line that was closed does not go to the clipboard: something else may be on it by then.
  ctx.mock.timers.tick(1000);
  let late: () => void = () => {};
  const fast = globalThis.fetch;
  globalThis.fetch = (async (...all: Parameters<typeof fetch>) => { await new Promise<void>((done) => { late = done; }); return fast(...all); }) as typeof fetch;
  await press('Copy command'); it.close(); late(); for (let i = 0; i < 20; i++) await Promise.resolve();
  assert.deepEqual([copied.length, /Copied/.test(root.textContent)], [1, false]);
  globalThis.fetch = fast; again();
  ok = false; await press('Continue in Terminal'); assert.match(root.textContent, /OpenWorld did not answer. Look whether a window opened/);
  // With no terminal that can be told to, the command is the way.
  run.again = ''; again(); assert.ok(words().includes('Copy command') && !words().some((w) => /Continue/.test(w)));
  // And where nothing is known, its id to copy, and where to go.
  delete run.again; again(); assert.ok(words().includes('Copy session ID')); assert.match(root.textContent, /Go back to the window it runs in/);
});

test('what Operations does is one line with the way to its page there, and is looked at again', { skip }, async (ctx) => {
  ctx.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  let sub = 'Bakery · Asked 5 min ago', there = true; const opened: string[] = [];
  const { it, root, words, changed, press } = await card(session(), { ops: (key) => (there ? { standing: 'ask', name: 'Send 40 letters?', sub, label: 'Answer in Operations', open: () => { opened.push(key); } } : null) });
  ctx.after(() => root.remove());
  it.open('ask a1');
  assert.deepEqual([it.key, words(), changed.at(-1)], ['ask a1', ['Answer in Operations'], 'ask a1']);
  assert.match(root.textContent, /Send 40 letters\?\s+Bakery · Asked 5 min ago/);
  press('Answer in Operations'); assert.deepEqual(opened, ['ask a1']);
  sub = 'Bakery · Asked 6 min ago'; ctx.mock.timers.tick(700); assert.match(root.textContent, /6 min ago/);
  // Answered meanwhile: it is not there any more, which it says, and whoever draws the ring around that desk is told.
  there = false; ctx.mock.timers.tick(700);
  assert.deepEqual([it.key, words(), changed.at(-1)], ['', [], '']);
  assert.match(root.textContent, /That question is closed now\./);
  // It was a question, or some work, and no session.
  for (const [key, says] of [['work t1', 'That work is not in Operations any more.'], ['starts', 'These questions are closed now.'], [`session codex:${ID}x`, 'That session was closed or is hidden now.']]) {
    there = true; it.open(key); there = false; ctx.mock.timers.tick(700); assert.equal(root.all().find((x) => x.className === 'owc-name')?.textContent, says, key);
  }
  // While private projects are hidden it says no more than that.
  there = true; it.open('ask a1'); it.revoke(); assert.match(root.textContent, /closed or is hidden now/);
});

test('that nothing opened is said three seconds later, and not over something newer', { skip }, async (ctx) => {
  ctx.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: Date.now() });
  const run = session({ id: `t3code:${ID}`, sessionId: `t3code:${ID}`, href: `t3code://threads/sample0001/${ID}` }), key = `session t3code:${ID}`;
  let down = false;
  const { it, root, press } = await card(run, { fresh: async () => { if (down) throw new Error('no answer'); return { activity: feedOf(run), unsure: [] }; } });
  ctx.after(() => root.remove());
  const open = async () => { press('Open in T3 Code'); await settle(); }, says = () => /Nothing opened|could not check/.exec(root.textContent)?.[0] ?? '';
  it.open(key); await open();
  ctx.mock.timers.tick(2900); assert.equal(says(), '');
  ctx.mock.timers.tick(100); assert.equal(says(), 'Nothing opened');
  // Pressed again, that is not true any more. A second later it cannot be looked up: that is said, and it stays.
  await open(); assert.equal(says(), '');
  ctx.mock.timers.tick(1100); down = true; await open(); assert.equal(says(), 'could not check');
  ctx.mock.timers.tick(10_000); assert.equal(says(), 'could not check');
  // It opens after all: what was said before goes.
  down = false; await open(); assert.equal(says(), '');
});

test('what another button said stays when the link goes through after it', { skip }, async (ctx) => {
  ctx.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: Date.now() });
  const run = session({ id: `codex:${ID}`, status: 'completed', finishedAt: '2026-12-22T11:00:00Z', href: `codex://threads/${ID}`, again: 'Terminal' }), before = globalThis.fetch;
  let answer = () => {};
  const { it, root, press } = await card(run, { fresh: () => new Promise((ok) => { answer = () => ok({ activity: feedOf(run), unsure: [] }); }) });
  globalThis.fetch = (async () => { throw new Error('no answer'); }) as unknown as typeof fetch;
  ctx.after(() => { globalThis.fetch = before; root.remove(); });
  const says = () => /Nothing opened|Look whether a window opened/.exec(root.textContent)?.[0] ?? '', mine = 'Look whether a window opened';
  // (Counted when it is pressed: one that is only put there opens nothing.)
  let links = 0; const tap = El.prototype.click; El.prototype.click = function () { if (this.tag === 'a') links++; tap.call(this); }; ctx.after(() => { El.prototype.click = tap; });
  it.open(`session codex:${ID}`);
  for (const [how, ask] of [['pressed', () => { press('Open in Codex'); }], ['asked for in the talk', () => it.go(allWork(feedOf(run), [], () => 'Shop')[0])]] as const) {
    ask(); press('Continue in Terminal'); await settle(); assert.equal(says(), mine, how);
    // The link is followed now, and after three seconds this window is still in front.
    const were = links; answer(); await settle(); assert.deepEqual([says(), links - were], [mine, 1], how);
    ctx.mock.timers.tick(5000); assert.equal(says(), mine, how);
  }
  // With nothing else pressed meanwhile it goes, and the hint comes.
  press('Open in Codex'); await settle(); answer(); await settle(); assert.equal(says(), '');
  ctx.mock.timers.tick(3000); assert.equal(says(), 'Nothing opened');
});

test('the hint of an earlier press does not stay when it is pressed again', { skip }, async (ctx) => {
  ctx.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: Date.now() });
  const run = session({ id: `t3code:${ID}`, sessionId: `t3code:${ID}`, href: `t3code://threads/sample0001/${ID}` });
  let answer = () => {};
  const { it, root, press } = await card(run, { fresh: () => new Promise((ok) => { answer = () => ok({ activity: feedOf(run), unsure: [] }); }) });
  ctx.after(() => root.remove());
  const says = () => /Nothing opened/.exec(root.textContent)?.[0] ?? '';
  it.open(`session t3code:${ID}`);
  press('Open in T3 Code'); answer(); await settle();
  // Pressed again after 2.5 s: the three seconds of the first are over while this one is still being looked up.
  ctx.mock.timers.tick(2500); press('Open in T3 Code'); ctx.mock.timers.tick(1000); await settle(); assert.equal(says(), '');
  answer(); await settle(); assert.equal(says(), '');
  ctx.mock.timers.tick(2900); assert.equal(says(), '');
  ctx.mock.timers.tick(100); assert.equal(says(), 'Nothing opened');
});

test('the project of a session is called on its line what the card over its building calls it', { skip }, async (ctx) => {
  ctx.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  let known = '';
  const { it, root } = await card(session({ title: 'Fix the date picker' }), { called: (item) => known || item.project }, () => feedOf(session({ title: 'Fix the date picker' }), 'bakery-web'));
  ctx.after(() => root.remove());
  it.open(`session codex:${ID}`);
  assert.match(root.textContent, /Fix the date picker/);
  assert.match(root.textContent, /bakery-web/);
  known = 'Bakery'; it.update();
  assert.match(root.textContent, /· Bakery ·/);
  assert.doesNotMatch(root.textContent, /bakery-web/);
});
