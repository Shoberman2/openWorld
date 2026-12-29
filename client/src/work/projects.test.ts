// The projects of this computer, as the page hears of them: with a server and a live socket that answer when they are told to.
import assert from 'node:assert/strict';
import * as nodeModule from 'node:module';
import { setImmediate as turn } from 'node:timers/promises';
import test from 'node:test';
import type { ChatFolder, ChatProject, ServerMsg } from '../../../shared/types.ts';

const hooks = (nodeModule as unknown as { registerHooks?: (h: object) => void }).registerHooks;
const DIR = '/home/sam/hunter2-client', MINE: ChatProject = { id: 'mine', name: 'hunter2-client', dir: DIR }, GENERAL: ChatProject = { id: 'general', name: 'General', dir: null };
const SECRET = /hunter2/;

test('your projects', { skip: hooks ? false : 'this Node cannot stand in for the page' }, async (ctx) => {
  const live = { on: (_: ServerMsg) => {}, open: () => {}, close: () => {} };
  // No time passes unless it is said to: what waits for an answer is asked again only then.
  ctx.mock.timers.enable({ apis: ['setTimeout'] });
  const wait = async (ms: number) => { ctx.mock.timers.tick(ms); await settle(); };
  Object.assign(globalThis, { __live: live });
  hooks!({ resolve(name: string, at: object, next: (name: string, at: object) => unknown) {
    const stub = /\/api\.ts$/.test(name) ? 'export const onLive = (f) => { globalThis.__live.on = f; }; export const onLiveOpen = (f) => { globalThis.__live.open = f; }; export const onLiveClose = (f) => { globalThis.__live.close = f; };'
      : /\/demo\.ts$/.test(name) ? 'export const DEMO = false;' : /chairName\.ts$/.test(name) ? 'export const setChairName = () => {};' : '';
    return stub ? { url: `data:text/javascript,${encodeURIComponent(stub)}`, format: 'module', shortCircuit: true } : next(name, at);
  } });
  const { Projects } = await import('./projects.ts');
  const { FolderPage, SAVED } = await import('./folderPage.ts');

  type Call = { what: string; answer(body: unknown, status?: number): Promise<void>; fail(): Promise<void> };
  let calls: Call[] = [];
  const settle = async () => { for (let i = 0; i < 8; i++) await turn(); };
  ctx.mock.method(globalThis, 'fetch', (url: string, init: RequestInit) => new Promise((yes, no) => {
    calls.push({ what: `${init.method} ${url}`, answer: async (body, status = 200) => { yes(new Response(JSON.stringify(body), { status })); await settle(); }, fail: async () => { no(new Error('down')); await settle(); } });
  }));
  const next = (what: string) => { const i = calls.findIndex((c) => c.what === what); assert.ok(i >= 0, `${what} in ${calls.map((c) => c.what)}`); return calls.splice(i, 1)[0]; };
  const READ = 'GET /api/local/projects', ADD = 'POST /api/local/projects', FIND = 'GET /api/local/folders';
  const places = (hidden = false) => ({ projects: hidden ? [GENERAL] : [GENERAL, MINE], hidden, chairName: '', welcomed: true, tour: null });
  const say = (hidden: boolean, list = hidden ? [GENERAL] : [GENERAL, MINE]) => live.on({ type: 'chat:projects', projects: list, hidden });
  const found: ChatFolder[] = [{ dir: '/home/sam/hunter2-other', name: 'hunter2-other', added: false }];
  const start = async (hidden = false) => {
    calls = [];
    const p = new Projects(), page = new FolderPage(p, () => {});
    let seen = p.turn;
    p.on(() => { if (p.turn !== seen) { seen = p.turn; page.forget(); } });
    void p.start();
    await next(READ).answer(places(hidden));
    const clean = () => assert.doesNotMatch(JSON.stringify([p.list, page.folders, page.note]), SECRET);
    return { p, page, clean };
  };

  await ctx.test('told by another part of the page that they are hidden, they go at once, and the list is asked for', async () => {
    const { p, clean } = await start();
    let told = 0;
    p.on(() => { told++; });
    p.hiddenElsewhere();
    clean();
    assert.deepEqual([p.hidden, p.unsure, told], [true, false, 1]);
    // It has the last word: they were shown again since, say.
    await next(READ).answer(places());
    assert.deepEqual([p.hidden, p.list.length], [false, 2]);
  });

  await ctx.test('what was found and said goes when they are hidden, and is not back by itself', async () => {
    const { p, page, clean } = await start();
    void page.find();
    await next(FIND).answer(found);
    assert.equal(page.folders?.length, 1);
    void page.add('/home/sam/hunter2-typo');
    await next(ADD).answer({ error: 'There is no folder at /home/sam/hunter2-typo.' }, 400);
    assert.match(page.note!.text, SECRET);
    say(true);
    clean();
    say(false);
    assert.deepEqual([page.folders, page.note, p.list.length], [null, null, 2]);
  });

  await ctx.test('answers that come after hiding show nothing, also once shown again', async () => {
    for (const again of [false, true]) {
      const { p, page, clean } = await start();
      void page.find();
      const good = page.add(DIR), bad = page.add('/home/sam/hunter2-typo');
      const [look, add, typo] = [next(FIND), next(ADD), next(ADD)];
      say(true);
      if (again) say(false, [GENERAL]);
      await look.answer(found);
      clean();
      await add.answer(MINE);
      clean();
      assert.deepEqual([(await good)?.hidden, page.note], [true, { text: SAVED, bad: false }]);
      await typo.answer({ error: 'There is no folder at /home/sam/hunter2-typo.' }, 400);
      clean();
      assert.equal(await bad, null);
      assert.equal(p.list.length, 1);
      // Shown again, the list is asked for once more and has it.
      if (again) { await calls.filter((c) => c.what === READ).at(-1)!.answer(places()); assert.equal(p.list.length, 2); }
    }
  });

  await ctx.test('added while hidden: saved, not listed; listed once shown', async () => {
    const { p, page, clean } = await start(true);
    void page.add(DIR);
    await next(ADD).answer({ id: 'mine', name: 'Private project', dir: null, hidden: true });
    assert.deepEqual([page.note, p.list], [{ text: SAVED, bad: false }, [GENERAL]]);
    clean();
    say(false);
    assert.deepEqual(p.list.map((x) => x.id), ['general', 'mine']);
  });

  await ctx.test('whether it is new comes with the answer, and is not kept in the list', async () => {
    const { p } = await start(true);
    for (const made of [true, false]) {
      const add = p.add(DIR);
      await next(ADD).answer({ id: 'mine', name: 'Private project', dir: null, hidden: true, made });
      assert.equal((await add).made, made);
    }
    say(false, [GENERAL]);
    const add = p.add(DIR);
    await next(ADD).answer({ ...MINE, made: true });
    assert.equal((await add).made, true);
    assert.deepEqual(p.list, [GENERAL, MINE]);
  });

  await ctx.test('an answer can be the first word of it', async () => {
    const { p, page, clean } = await start();
    void page.find();
    await next(FIND).answer({ error: 'Private projects are hidden.' }, 403);
    assert.equal(p.hidden, true);
    assert.equal(page.note?.text, 'Private projects are hidden. Show them in Settings to look for folders.');
    clean();
    const other = await start();
    void other.page.add(DIR);
    await next(ADD).answer({ id: 'mine', name: 'Private project', dir: null, hidden: true });
    assert.equal(other.p.hidden, true);
    other.clean();
  });

  await ctx.test('each time the socket opens the list is read, and only the last read counts', async () => {
    const { p, clean } = await start();
    live.open();
    const old = next(READ);
    // Cut off, hidden, back again.
    live.open();
    await next(READ).answer(places(true));
    clean();
    await old.answer(places());
    clean();
    assert.equal(p.hidden, true);
    // The other way about: the old one comes first.
    live.open();
    const slow = next(READ);
    live.open();
    await slow.answer(places());
    clean();
    // Said over the socket while a read was on its way: what was said stands.
    const last = next(READ);
    say(true);
    await last.answer(places());
    clean();
  });

  await ctx.test('a read that fails after a reconnect is tried again', async () => {
    const { p } = await start();
    live.open();
    await next(READ).fail();
    await wait(2000);
    await next(READ).answer(places(true));
    assert.equal(p.hidden, true);
  });

  await ctx.test('a slow read does not undo what was said in the setup', async () => {
    const { p } = await start();
    live.open();
    const slow = next(READ);
    void p.saveChair({ name: 'Atlas', welcomed: true });
    await slow.answer({ ...places(), welcomed: false });
    assert.deepEqual([p.welcomed, p.chairName], [true, 'Atlas']);
  });

  await ctx.test('adding one again while hidden never puts a stand-in name in the list', async () => {
    const { p } = await start(true);
    void p.add(DIR);
    say(false);
    await next(ADD).answer({ id: 'mine', name: 'Private project', dir: null, hidden: true, made: false });
    assert.equal(p.list.find((x) => x.id === 'mine')?.name, MINE.name);
  });

  await ctx.test('a quick answer after connecting changes nothing on the way', async () => {
    const { p } = await start();
    const lists: number[] = [], turn = p.turn;
    p.on(() => { lists.push(p.list.length); });
    for (let i = 0; i < 2; i++) {
      live.open();
      await wait(300);
      await next(READ).answer(places());
      await wait(1000);
    }
    assert.deepEqual([lists, p.turn, p.hidden, p.unsure], [[2, 2], turn, false, false]);
  });

  await ctx.test('cut off for a moment only, nothing is taken away: the server says how it stands with the new connection', async () => {
    const { p } = await start(), turn = p.turn, shown: boolean[] = [];
    p.on(() => { shown.push(p.hidden); });
    live.close();
    await wait(50);
    live.open();
    say(false);
    // The answer to what is asked besides takes its time on a busy computer.
    await wait(5000);
    await next(READ).answer(places());
    assert.deepEqual([p.turn, p.hidden, p.unsure, p.list.length, shown.includes(true)], [turn, false, false, 2, false]);
    // And when they were hidden meanwhile, they go with that same word.
    live.close();
    live.open();
    say(true);
    assert.deepEqual([p.hidden, p.unsure, p.list.length], [true, false, 1]);
  });

  await ctx.test('cut off, nothing private stays until the server says it may', async () => {
    const { p, clean } = await start();
    live.close();
    await wait(400);
    clean();
    assert.deepEqual([p.hidden, p.unsure], [true, true]);
    // Hidden by another window meanwhile. The answer is slow, then fails four times.
    live.open();
    for (let i = 0; i < 4; i++) {
      await wait(1000);
      clean();
      await next(READ).fail();
      clean();
      await wait(10_000);
    }
    await next(READ).answer(places(true));
    assert.deepEqual([p.hidden, p.unsure], [true, false]);
    say(false);
    assert.deepEqual([p.list.length, p.unsure], [2, false]);
  });

  await ctx.test('it comes back when a later answer says so', async () => {
    const { p, clean } = await start();
    live.close();
    await wait(400);
    live.open();
    await next(READ).fail();
    clean();
    await wait(10_000);
    await next(READ).answer(places());
    assert.deepEqual([p.list.length, p.hidden, p.unsure], [2, false, false]);
    // While it is cut off, an old "shown" does not count, and "hidden" does.
    live.open();
    const old = next(READ);
    live.close();
    await wait(400);
    await old.answer(places());
    clean();
    assert.equal(p.unsure, true);
  });

  await ctx.test('an answer that is not whole is no answer', async () => {
    for (const bad of [{}, null, { projects: [GENERAL, MINE] }, { ...places(), hidden: 'no' }, { ...places(), hidden: undefined }, { ...places(), projects: null }, { ...places(), projects: [{ name: 'x' }] }, { ...places(), chairName: 7 }]) {
      const { p, clean } = await start();
      live.open();
      await next(READ).answer(bad);
      clean();
      assert.deepEqual([p.hidden, p.unsure], [true, true], JSON.stringify(bad));
    }
    const { p, clean } = await start();
    live.on({ type: 'chat:projects', projects: [MINE] } as never);
    clean();
    await next(READ).answer(places());
    assert.equal(p.list.length, 2);
  });

  await ctx.test('at the start: nothing is shown before it is known, whichever answer comes first', async () => {
    const begin = () => { calls = []; const p = new Projects(); const done = p.start(); assert.equal(p.start(), done); assert.deepEqual([p.hidden, p.list.length], [true, 1]); return p; };
    // Hidden, but a second read was on its way, and that one fails.
    let p = begin();
    const [first] = calls;
    live.open();
    await first.answer(places(true));
    assert.deepEqual([p.hidden, p.unsure], [true, false]);
    await calls.at(-1)!.fail();
    assert.deepEqual([p.hidden, p.list.length], [true, 1]);
    // Shown, but asked again since: only the second answer counts.
    p = begin();
    const [early] = calls;
    live.open();
    await early.answer(places());
    assert.equal(p.hidden, true);
    await calls.at(-1)!.answer(places());
    assert.deepEqual([p.hidden, p.list.length], [false, 2]);
    // It fails at first and is there later.
    p = begin();
    await calls[0].fail();
    assert.deepEqual([p.hidden, p.unsure], [true, true]);
    await wait(2000);
    await calls.at(-1)!.answer(places());
    assert.deepEqual([p.hidden, p.list.length], [false, 2]);
    // On another computer it is not asked again and again.
    begin();
    await calls[0].answer({ error: 'Only on the computer running OpenWorld.' }, 403);
    await wait(60_000);
    assert.equal(calls.length, 1);
  });

  await ctx.test('a masked answer to a change is a word on it too', async () => {
    const { p, clean } = await start();
    void p.add(DIR);
    await next(ADD).answer({ id: 'mine', name: 'Private project', dir: null, hidden: true, made: false });
    clean();
    assert.deepEqual([p.hidden, p.unsure], [true, false]);
    const other = await start();
    const bad = other.page.add(DIR);
    await next(ADD).answer({ ok: true });
    assert.equal(await bad, null);
    other.clean();
    assert.equal(other.p.unsure, true);
  });

  await ctx.test('while it is not known, no folder is looked for or named, and adding one still works', async () => {
    const LOST = 'There is no folder at /home/sam/hunter2-typo.';
    // Asked before the doubt, in the first moments of it, or once everything is down. The project list fails; the rest of the server answers.
    for (const when of ['before', 'early', 'down'] as const) {
      const { p, page, clean } = await start();
      const doubt = async () => { live.close(); live.open(); await wait(when === 'down' ? 400 : 100); };
      if (when !== 'before') await doubt();
      const look = page.find(), bad = page.add('/home/sam/hunter2-typo'), good = p.add(DIR);
      if (when === 'before') await doubt();
      const asked = calls.some((c) => c.what === FIND);
      assert.equal(asked, when === 'before', when);
      if (asked) await next(FIND).answer(found);
      await look;
      const bare = () => assert.doesNotMatch(JSON.stringify([page.folders, page.note]), SECRET, when);
      bare();
      await next(ADD).answer({ error: LOST }, 400);
      assert.equal(await bad, null);
      assert.equal(page.note?.text, 'The folder could not be added.');
      await next(ADD).answer({ ...MINE, made: true });
      assert.deepEqual(await good, { id: 'mine', name: 'Private project', dir: null, hidden: true, made: true });
      for (const c of calls.filter((x) => x.what === READ)) await c.fail();
      clean();
      assert.equal(p.unsure, true);
    }
  });

  await ctx.test('an answer from before a cut is not shown, also when all is well again by then', async () => {
    const { p, page } = await start();
    void page.find();
    const bad = page.add('/home/sam/hunter2-typo'), good = p.add(DIR), turn = p.turn;
    const [look, typo, add] = [next(FIND), next(ADD), next(ADD)];
    live.close();
    live.open();
    await next(READ).answer(places());
    assert.deepEqual([p.hidden, p.unsure, p.turn], [false, false, turn]);
    await look.answer(found);
    await typo.answer({ error: 'There is no folder at /home/sam/hunter2-typo.' }, 400);
    await bad;
    assert.doesNotMatch(JSON.stringify([page.folders, page.note]), SECRET);
    await add.answer({ ...MINE, made: true });
    assert.deepEqual([(await good).hidden, (await good).made], [true, true]);
    // Asked again now, it is all there.
    void page.find();
    await next(FIND).answer(found);
    assert.equal(page.folders?.length, 1);
    void page.add('/home/sam/hunter2-typo');
    await next(ADD).answer({ error: 'There is no folder at /home/sam/hunter2-typo.' }, 400);
    assert.match(page.note!.text, SECRET);
  });

  await ctx.test('while hidden, a reason that names nothing is still given', async () => {
    const { page } = await start(true);
    for (const [error, says] of [['There is no folder at that path.', 'There is no folder at that path.'], [`EACCES: ${DIR}`, 'The folder could not be added.']]) {
      const add = page.add(DIR);
      await next(ADD).answer({ error }, 400);
      await add;
      assert.equal(page.note?.text, says);
    }
  });

  await ctx.test('a folder added during a doubt is not named when all is well again before the answer', async () => {
    const { p, page } = await start();
    const turn = p.turn;
    live.open();
    await wait(100);
    // Still on screen, and not known to be allowed.
    assert.deepEqual([p.hidden, p.unsure], [false, true]);
    const good = p.add(DIR), bad = page.add('/home/sam/hunter2-typo');
    const [add, typo] = [next(ADD), next(ADD)];
    await next(READ).answer(places());
    assert.deepEqual([p.hidden, p.unsure, p.turn], [false, false, turn]);
    await add.answer({ ...MINE, made: true });
    assert.deepEqual(await good, { id: 'mine', name: 'Private project', dir: null, hidden: true, made: true });
    await typo.answer({ error: 'There is no folder at /home/sam/hunter2-typo.' }, 400);
    assert.equal(await bad, null);
    assert.equal(page.note?.text, 'The folder could not be added.');
  });

  await ctx.test('a late "hidden" for a folder search does not undo a newer word', async () => {
    const no = { error: 'Private projects are hidden.' };
    // A newer read, or a newer message, says that they may be shown.
    for (const how of ['read', 'message'] as const) {
      const { p, page } = await start();
      void page.find();
      const look = next(FIND);
      if (how === 'read') { live.open(); await next(READ).answer(places()); } else say(false);
      await look.answer(no, 403);
      // Which came first is not known here: the server is asked, and nothing goes meanwhile.
      assert.deepEqual([p.hidden, p.unsure, p.list.length, page.folders], [false, true, 2, null], how);
      await next(READ).answer(places());
      await wait(1000);
      assert.deepEqual([p.hidden, p.unsure, p.list.length], [false, false, 2], how);
    }
    // While the server is being asked, it takes them down. That question is as old as the search: it is asked again.
    const { p, page, clean } = await start();
    void page.find();
    const look = next(FIND);
    live.open();
    await look.answer(no, 403);
    clean();
    assert.deepEqual([p.hidden, p.unsure], [true, true]);
    await next(READ).answer(places());
    clean();
    await next(READ).answer(places());
    assert.deepEqual([p.hidden, p.unsure, p.list.length], [false, false, 2]);
  });

  const MASKED = { id: 'mine', name: 'Private project', dir: null, hidden: true };
  /** A folder that is new, and one that had its building already. */
  const changes = [['new', { ...MASKED, made: true }], ['there', { ...MASKED, made: false }]] as const;

  await ctx.test('a late masked answer to a change is checked against a newer word, and neither hides for good nor leaves names up', async () => {
    for (const [what, masked] of changes) for (const how of ['read', 'message'] as const) for (const then of ['shown', 'hidden', 'slow', 'fails'] as const) {
      const { p, clean } = await start(), said = `${what} ${how} ${then}`;
      const done = p.add(DIR), late = next(ADD);
      if (how === 'read') { live.open(); await next(READ).answer(places()); } else say(false);
      assert.deepEqual([p.hidden, p.unsure], [false, false]);
      await late.answer(masked);
      // The change itself is reported as it was: saved, new, and not named.
      assert.deepEqual(await done, masked);
      assert.deepEqual([p.hidden, p.unsure, p.list.some((x) => x.name === MASKED.name)], [false, true, false], said);
      const read = next(READ);
      assert.equal(calls.length, 0, said);
      if (then === 'slow') { await wait(400); clean(); }
      if (then === 'fails') { await read.fail(); clean(); await wait(10_000); await next(READ).answer(places()); }
      else await read.answer(places(then === 'hidden'));
      if (then === 'hidden') clean();
      assert.deepEqual([p.hidden, p.unsure, p.list.length], then === 'hidden' ? [true, false, 1] : [false, false, 2], said);
    }
  });

  await ctx.test('a masked answer with no newer word hides at once, and what the server says after that counts', async () => {
    for (const [what, masked] of changes) {
      const now = await start();
      void now.p.add(DIR);
      await next(ADD).answer(masked);
      now.clean();
      assert.deepEqual([now.p.hidden, now.p.unsure, calls.length], [true, false, 0], what);
      say(false);
      assert.deepEqual([now.p.hidden, now.p.list.length], [false, 2], what);
      // While the server is being asked: they go, and only what is asked from then on brings them back.
      const { p, clean } = await start();
      void p.add(DIR);
      const late = next(ADD);
      live.open();
      await late.answer(masked);
      clean();
      assert.deepEqual([p.hidden, p.unsure], [true, true], what);
      await next(READ).answer(places());
      clean();
      await next(READ).answer(places());
      assert.deepEqual([p.hidden, p.unsure, p.list.length], [false, false, 2], what);
      // Hidden by a newer word: it stays that way, and nothing is asked.
      const shut = await start();
      void shut.p.add(DIR);
      const old = next(ADD);
      say(true);
      await old.answer(masked);
      shut.clean();
      assert.deepEqual([shut.p.hidden, shut.p.unsure, calls.length], [true, false, 0], what);
    }
  });

  await ctx.test('a read on its way when a change is answered "hidden" does not undo that, whichever was asked first', async () => {
    for (const order of ['read first', 'change first'] as const) for (const [what, masked] of changes) for (const old of ['shown', 'fails'] as const) for (const first of [true, false]) for (const then of ['shown', 'hidden', 'fails'] as const) {
      const { p, clean } = await start(), said = `${order}, ${what}: old ${old} ${first ? 'before' : 'after'} new ${then}`;
      let done: Promise<unknown> | undefined;
      if (order === 'change first') done = p.add(DIR);
      live.open();
      await wait(100);
      const before = next(READ);
      done ??= p.add(DIR);
      await next(ADD).answer(masked);
      clean();
      assert.deepEqual(await done, masked);
      assert.deepEqual([p.hidden, p.unsure], [true, true], said);
      // One new question, asked after the answer.
      const fresh = next(READ), late = () => (old === 'shown' ? before.answer(places()) : before.fail());
      assert.equal(calls.length, 0, said);
      if (first) { await late(); clean(); assert.deepEqual([p.unsure, calls.length], [true, 0], said); }
      if (then === 'fails') await fresh.fail(); else await fresh.answer(places(then === 'hidden'));
      const now = () => [p.hidden, p.unsure, p.list.length], is = { shown: [false, false, 2], hidden: [true, false, 1], fails: [true, true, 1] }[then];
      assert.deepEqual(now(), is, said);
      if (!first) { await late(); assert.deepEqual(now(), is, said); }
      // Not for good: it is asked again until it is known, and what the server says itself always counts.
      if (then === 'fails') { await wait(10_000); await next(READ).answer(places()); assert.deepEqual(now(), [false, false, 2], said); }
      if (then === 'hidden') { say(false); assert.deepEqual(now(), [false, false, 2], said); }
      await wait(60_000);
      assert.equal(calls.length, 0, said);
    }
  });

  await ctx.test('the same when it is cut off by then: only what is asked after reconnecting counts', async () => {
    for (const [what, masked] of changes) {
      const { p, clean } = await start();
      live.open();
      const before = next(READ);
      void p.add(DIR);
      live.close();
      await next(ADD).answer(masked);
      clean();
      assert.equal(calls.length, 0, what);
      live.open();
      await before.answer(places());
      clean();
      await next(READ).answer(places());
      assert.deepEqual([p.hidden, p.unsure, p.list.length], [false, false, 2], what);
    }
  });

  await ctx.test('the same when nothing was in doubt: they go, and what is asked after that decides', async () => {
    for (const [what, masked] of changes) {
      const { p, clean } = await start();
      // An add that is overtaken by a doubt asks for the list once that is settled.
      const early = p.add(DIR), first = next(ADD);
      live.open();
      await next(READ).answer(places());
      void p.add(DIR);
      await first.answer({ ...MINE, made: false });
      await early;
      assert.deepEqual([p.hidden, p.unsure], [false, false]);
      const before = next(READ);
      await next(ADD).answer(masked);
      clean();
      await before.answer(places());
      clean();
      await next(READ).answer(places());
      assert.deepEqual([p.hidden, p.unsure, p.list.length], [false, false, 2], what);
    }
  });

  await ctx.test('several masked answers at once: each makes the reads before it out of date, in any order', async () => {
    for (const reverse of [false, true]) {
      const { p, clean } = await start();
      const add = p.add(DIR);
      live.open();
      const again = p.add(DIR), sent = [next(ADD), next(ADD)];
      const reads = [next(READ)], late = [() => sent[0].answer({ ...MASKED, made: true }), () => sent[1].answer({ ...MASKED, made: false })];
      for (const answer of reverse ? late.reverse() : late) { await answer(); clean(); reads.push(next(READ)); assert.ok(!calls.some((c) => c.what === READ)); }
      await add;
      await again;
      // The older ones come last to first, or first to last.
      const newest = reads.pop()!;
      for (const read of reverse ? reads.reverse() : reads) { await read.answer(places()); clean(); assert.equal(p.unsure, true); }
      await newest.answer(places());
      assert.deepEqual([p.hidden, p.unsure, p.list.length], [false, false, 2]);
    }
    // Hidden for certain by an earlier read, with a later one still on its way: that one is out of date as well.
    const { p, clean } = await start();
    void p.add(DIR);
    live.open();
    const one = next(READ);
    live.open();
    const two = next(READ);
    await one.answer(places(true));
    assert.deepEqual([p.hidden, p.unsure], [true, false]);
    await next(ADD).answer({ ...MASKED, made: false });
    await two.answer(places());
    clean();
    await next(READ).answer(places());
    assert.deepEqual([p.hidden, p.unsure, p.list.length], [false, false, 2]);
  });

  await ctx.test('a second masked answer after a newer word keeps the first one\'s deadline: shown at 399 ms, gone at 400', async () => {
    for (const reverse of [false, true]) for (const word of ['read', 'message'] as const) for (const then of ['late', 'shown', 'hidden', 'stale'] as const) {
      const { p, clean } = await start(), said = `${reverse ? 'last first' : 'first first'}, ${word}, ${then}`;
      const add = p.add(DIR), again = p.add(DIR), sent = [next(ADD), next(ADD)], [one, two] = reverse ? sent.reverse() : sent;
      if (word === 'read') { live.open(); await next(READ).answer(places()); } else say(false);
      assert.deepEqual([p.hidden, p.unsure], [false, false], said);
      let told = 0;
      p.on(() => { told++; });
      await one.answer({ ...MASKED, made: true });
      const first = next(READ);
      await wait(100);
      await two.answer({ ...MASKED, made: false });
      const second = next(READ), shown = () => [p.hidden, p.unsure, p.list.length];
      assert.deepEqual(await Promise.all([add, again]).then((all) => all.map((x) => x.name)), [MASKED.name, MASKED.name]);
      assert.deepEqual([shown(), told], [[false, true, 2], 0], said);
      // What was asked before the second of them does not settle it.
      if (then === 'stale') { await first.answer(places()); assert.deepEqual(shown(), [false, true, 2], said); }
      // A "hidden" that is certain needs no deadline.
      if (then === 'hidden') { await first.answer(places(true)); clean(); assert.deepEqual(shown(), [true, false, 1], said); continue; }
      await wait(299);
      assert.deepEqual([shown(), told], [[false, true, 2], 0], `${said} at 399 ms`);
      if (then === 'shown') { await second.answer(places()); await wait(5000); assert.deepEqual(shown(), [false, false, 2], said); continue; }
      await wait(1);
      clean();
      assert.deepEqual([shown(), told], [[true, true, 1], 1], `${said} at 400 ms`);
      await second.answer(places());
      assert.deepEqual(shown(), [false, false, 2], said);
      assert.equal(calls.length, 0, said);
    }
  });

  await ctx.test('a page on another computer is told by the server whether they are hidden, and being refused the folders does not change that', async () => {
    const { p } = await start();
    live.on({ type: 'chat:projects', projects: [], hidden: false });
    const looked = p.folders().catch((e: Error) => e.message);
    await next('GET /api/local/folders').answer({ error: 'This is only available on the computer running OpenWorld.' }, 403);
    assert.match(String(await looked), /only available/);
    assert.deepEqual([p.hidden, p.unsure, p.list.map((x) => x.id)], [false, false, ['general']]);
    live.on({ type: 'chat:projects', projects: [], hidden: true });
    assert.deepEqual([p.hidden, p.unsure], [true, false]);
  });

  await ctx.test('finished is a label that comes back with the answer, and names nothing once they are hidden', async () => {
    const LABEL = 'PATCH /api/local/projects/mine', done = { ...MINE, finishedAt: '2026-12-23T10:00:00.000Z' };
    const { p, page, clean } = await start(), mine = () => p.list.find((x) => x.id === 'mine');
    void page.finish('mine', true);
    await next(LABEL).answer(done);
    assert.deepEqual([mine()?.finishedAt, p.list.length, calls.length, page.note], [done.finishedAt, 2, 0, null]);
    void page.finish('mine', false);
    await next(LABEL).answer(MINE);
    assert.equal(mine()?.finishedAt, undefined);
    // It did not work: said on the page, and the label stays what it was.
    void page.finish('mine', true);
    await next(LABEL).answer({ error: 'That project is not in OpenWorld.' }, 404);
    assert.deepEqual([page.note, mine()?.finishedAt], [{ text: 'That project is not in OpenWorld.', bad: true }, undefined]);
    // Hidden while it was asked: whatever comes, nothing is named, and the reason is not told either.
    for (const how of ['shown answer', 'masked answer', 'an error'] as const) {
      const now = await start();
      void now.page.finish('mine', true);
      const late = next(LABEL);
      say(true);
      if (how === 'an error') await late.answer({ error: `ENOENT ${DIR}` }, 500); else await late.answer(how === 'masked answer' ? { ...MASKED, id: 'mine' } : done);
      now.clean();
      assert.deepEqual([now.p.hidden, now.p.list.length, now.page.note], [true, 1, null], how);
    }
    // A masked answer is the first word of it: they go at once.
    const first = p.finish('mine', true);
    await next(LABEL).answer({ ...MASKED, id: 'mine' });
    await first;
    clean();
    assert.deepEqual([p.hidden, p.unsure], [true, false]);
  });
});
