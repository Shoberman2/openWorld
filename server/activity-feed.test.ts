import assert from 'node:assert/strict';
import test from 'node:test';

test('work hidden while it is being read is not given out', async (ctx) => {
  const before = process.env.OPENWORLD_LOCAL_SESSIONS;
  process.env.OPENWORLD_LOCAL_SESSIONS = '0';
  ctx.after(() => { if (before === undefined) delete process.env.OPENWORLD_LOCAL_SESSIONS; else process.env.OPENWORLD_LOCAL_SESSIONS = before; });
  const { activityFeed } = await import('./activity-feed.ts');
  const activity = { projects: [{ id: 'p', name: 'Shop' }], active: [], recent: [], inbox: [] };
  let shown = true, reads = 0;
  assert.equal((await activityFeed(() => shown, false, async () => activity)).available, true);
  assert.deepEqual(await activityFeed(() => shown, true, async () => { shown = false; return activity; }), { available: false });
  assert.deepEqual(await activityFeed(() => shown, true, async () => { reads++; return activity; }), { available: false });
  assert.equal(reads, 0);
});

test('while Local IDE cannot be read, its work is what it was for a minute, and no other app waits for it', async (ctx) => {
  const before = process.env.OPENWORLD_LOCAL_SESSIONS;
  process.env.OPENWORLD_LOCAL_SESSIONS = '0';
  ctx.after(() => { if (before === undefined) delete process.env.OPENWORLD_LOCAL_SESSIONS; else process.env.OPENWORLD_LOCAL_SESSIONS = before; });
  const { activityFeed, localideWork } = await import('./activity-feed.ts');
  const activity = { projects: [{ id: 'p', name: 'Shop' }], active: [], recent: [], inbox: [] }, locked = async () => { throw new Error('locked'); };
  assert.deepEqual((await activityFeed(() => true, true, async () => activity)).unsure, []);
  // What is done with a session is refused meanwhile: that is named here.
  assert.deepEqual(await activityFeed(() => true, true, locked), { available: true, activity, unsure: ['localide'] });
  assert.deepEqual(await localideWork(locked), { activity, missed: true });
  // It is told by a clock that only goes on: the computer's own can be set back or forth.
  for (const hours of [-1, 1]) { ctx.mock.timers.enable({ apis: ['Date'], now: Date.now() + hours * 3_600_000 }); assert.deepEqual((await localideWork(locked)).activity, activity); ctx.mock.timers.reset(); }
  const real = performance.now.bind(performance); ctx.mock.method(performance, 'now', () => real() + 61_000);
  assert.deepEqual(await activityFeed(() => true, true, locked), { available: false, unsure: ['localide'] });
  // An answer that was asked for earlier does not take the place of a newer one.
  let give = (_: unknown) => { /* Set below. */ };
  const slow = localideWork(() => new Promise((ok) => { give = ok as typeof give; }));
  await localideWork(async () => activity);
  give(null);
  await slow;
  assert.deepEqual((await localideWork(locked)).activity, activity);
});

test('a link reaches the page only when it opens exactly that session', async () => {
  const { cityActivity } = await import('./activity-feed.ts'), id = '8a02819a-4187-49d2-bd92-b18cdad839c7';
  const run = (more: object) => ({ id: 'r', residentId: 'x', projectId: 'p', title: '', provider: 'Codex', model: null, status: 'running', finishedAt: null, startedAt: 'now', ...more });
  const href = (more: object) => cityActivity({ projects: [], active: [run(more)] as never, recent: [], inbox: [] }).active[0].href;
  assert.equal(href({ threadId: id, href: `localide://threads/sample0001/${id}` }), `localide://threads/sample0001/${id}`);
  assert.equal(href({ sessionId: `codex:${id}`, provider: 'Codex desktop', href: `codex://threads/${id}` }), `codex://threads/${id}`);
  for (const more of [{ threadId: id, href: `localide://threads/.local/${id}` }, { threadId: id, href: `localide://new?prompt=x/${id}` }, { sessionId: `codex:${id}`, provider: 'Codex desktop', href: `codex://threads/${id}?prompt=x` },
    { sessionId: 'goose:abcdefgh', provider: 'Goose', href: 'goose://resume/run-abcdefgh' }]) assert.equal(href(more), null, more.href);
});

test('the city is never given a title with something private in it, a question, a command or a prompt', async (ctx) => {
  const before = process.env.OPENWORLD_LOCAL_SESSIONS;
  process.env.OPENWORLD_LOCAL_SESSIONS = '0';
  ctx.after(() => { if (before === undefined) delete process.env.OPENWORLD_LOCAL_SESSIONS; else process.env.OPENWORLD_LOCAL_SESSIONS = before; });
  const { activityFeed } = await import('./activity-feed.ts');
  // (With a field no page needs: what the city gets is named field by field.)
  const run = { id: 'r', threadId: 't', controlRunId: 'r', href: 'localide://threads/sample0001/t', residentId: 'x', projectId: 'p', title: 'My password is hunter2', doing: 'Editing hunter2.ts', provider: 'Codex', model: 'm', status: 'waiting', finishedAt: null };
  const activity = { projects: [{ id: 'p', name: 'Shop' }], active: [run], recent: [{ ...run, id: 'q', doing: undefined, later: 'hunter2' }],
    inbox: [{ id: 'i', threadId: 't', projectId: 'p', kind: 'approval' as const, title: 'hunter2 title', createdAt: 'now', prompt: 'hunter2', decisions: ['accept' as const], href: null, questions: [{ id: 'a', text: 'hunter2?', choices: ['hunter2'], freeText: true }] }] };
  for (const fresh of [false, true]) {
    const feed = await activityFeed(() => true, fresh, async () => activity);
    assert.doesNotMatch(JSON.stringify(feed), /hunter2/);
    // What the city works with is all there: who, where, how it stands, the way back, and that somebody waits.
    const { title, doing, controlRunId, ...rest } = run;
    assert.deepEqual(JSON.parse(JSON.stringify(feed.activity!.active)), [{ ...rest, title: '', doing: 'Editing the files' }]);
    assert.deepEqual(feed.activity!.inbox, [{ id: 'i', threadId: 't', projectId: 'p', kind: 'approval' }]);
  }
});

test('a model that is a file on this computer is told by its last part, for every app', async () => {
  const { cityActivity } = await import('./activity-feed.ts'), of = (model: unknown, provider = 'Goose') => cityActivity({ projects: [], active: [{ id: 'r', residentId: 'x', projectId: 'p', title: '', provider, model, status: 'running', finishedAt: null }] as never, recent: [], inbox: [] }).active[0].model;
  const told = { '/work/team/private': 'private', '/work/team/private/': 'private', 'C:\\models\\x.gguf': 'x.gguf', 'c:/models/x.gguf': 'x.gguf', '\\\\server\\share\\x': 'x', '~/x': 'x', '~me/models/x': 'x', './x': 'x', '../../x': 'x', 'file:///work/x': 'x', 'ollama:/work/team/x': 'x', 'local//work/team/x': 'x', '$HOME/models/x': 'x', 'work/team/x.gguf': 'x.gguf',
    'anthropic/claude-x': 'anthropic/claude-x', 'accounts/some/models/x-1': 'x-1', 'gpt-6.3-astra': 'gpt-6.3-astra', 'qwen3:8b': 'qwen3:8b', 'claude-opus-5-6[1m]': 'claude-opus-5-6[1m]' };
  for (const [model, name] of Object.entries(told)) for (const app of ['Goose', 'told:Nightly Build', 'Claude Code']) assert.equal(of(model, app), name, model);
  assert.deepEqual([of(null), of(undefined), of(7), of('/')], [null, null, null, null]);
});

test('an app that is called by a place on this computer is told by its last part, under the name it had', async () => {
  const { cityActivity } = await import('./activity-feed.ts'), { appName } = await import('../shared/work.ts');
  const of = (provider: string) => cityActivity({ projects: [], active: [{ id: 'r', residentId: 'x', projectId: 'p', title: '', provider, model: null, status: 'running', finishedAt: null }] as never, recent: [], inbox: [] }).active[0];
  const told = { '/work/local/runner': 'runner', '~/bin/my-agent': 'my-agent', '/work/claude/runner': 'Claude Code', '/work/hunter/claude-dev': 'claude-dev', '/': 'Agent', 'Claude Code': 'Claude Code', 'told:Nightly Build': 'told:Nightly Build', 'Codex in Xcode': 'Codex in Xcode', 'team/agent': 'team/agent' };
  // A path can also be a piece of the name that somebody gave it.
  const places = { 'Local (/Users/alex/work/models)': 'Local (models)', 'Local (/Users/alex/my work/models/)': 'Local (models)', 'Local ~/work/models': 'Local models', 'Local (C:\\Users\\alex\\models)': 'Local (models)', 'Local C:\\Users\\alex\\models': 'Local models', 'Local [file:///Users/alex/models]': 'Local [models]',
    'Local "/Users/alex/a b/models" two': 'Local "models" two', 'Local /Users/alex/models fast': 'Local models fast', 'Local ($HOME/alex/models)': 'Local (models)', 'Local: ../alex/models': 'Local: models', 'Mine (/Users/alex/work (old)/models)': 'Mine (models)', 'clients/alpha': 'clients/alpha', 'Mine (clients/alpha)': 'Mine (clients/alpha)', 'a / b': 'a / b',
    // Whatever is in front of it, two slashes make it a place.
    'Local-/srv/alex/models/custom': 'custom', 'Local-/Users/alex/work/models': 'models', 'Local,/home/alex/models': 'models', 'x/private/tmp/alex/models': 'models', 'My Local=/data/alex/models': 'My models', 'Local-/srv/my alex stuff/work/models': 'models', 'Local-\\srv\\alex\\models': 'models', 'Local-/custom': 'custom', 'Local-C:\\Users\\alex\\models': 'models', 'Local-/mnt/alex/models fast': 'models fast', 'Mine_/opt/alex/models': 'models', 'One (Local-/srv/alex/models) two': 'One (models) two' };
  for (const [name, said] of Object.entries(places)) { const run = of(name), model = cityActivity({ projects: [], active: [{ id: 'r', residentId: 'x', projectId: 'p', title: '', provider: 'Goose', model: name, status: 'running', finishedAt: null }] as never, recent: [], inbox: [] }).active[0].model; assert.equal(model, said); assert.equal(run.provider, said); assert.doesNotMatch(JSON.stringify(run), /alex|old/); }
  for (const [provider, name] of Object.entries(told)) { const run = of(provider); assert.equal(run.provider, name); assert.equal(appName(run.provider), appName(provider)); }
});

test('a session is told by what it is about, short and plain', async () => {
  const { cityActivity } = await import('./activity-feed.ts');
  const of = (title: string) => cityActivity({ projects: [], active: [{ id: 'r', residentId: 'x', projectId: 'p', title, provider: 'Codex', model: null, status: 'running', finishedAt: null }] as never, recent: [], inbox: [] }).active[0].title;
  const told: Record<string, string> = {
    'Fix the date picker': 'Fix the date picker', '## Fix the **date picker**\nand then the rest': 'Fix the date picker',
    // What says nothing is nothing.
    'Codex session': '', 'Claude Code session': '', 'Zed thread': '', 'Antigravity conversation': '', '': '',
    // Nothing private, and no command.
    'Set API_KEY=abc123 in production': '', 'git push --force origin main': '', 'Look at /Users/alex/work/shop/cart.ts': '', 'Write to alex@example.com': 'Write to an email address',
    // A whole prompt was taken for a title.
    'Please make the booking page faster. It takes four seconds on a phone, and I want it under one second everywhere.': 'Please make the booking page faster',
  };
  for (const [title, said] of Object.entries(told)) assert.equal(of(title), said, title);
});

test('what Operations calls a piece of work is told, and still nothing somebody wrote in a session', async (ctx) => {
  const before = process.env.OPENWORLD_LOCAL_SESSIONS;
  process.env.OPENWORLD_LOCAL_SESSIONS = '0';
  ctx.after(() => { if (before === undefined) delete process.env.OPENWORLD_LOCAL_SESSIONS; else process.env.OPENWORLD_LOCAL_SESSIONS = before; });
  const { activityFeed } = await import('./activity-feed.ts'), { NOTHING } = await import('./studio.ts'), { NO_STUDIO } = await import('../shared/studio.ts');
  const run = { id: 'r', threadId: 'thread-1', residentId: 'x', projectId: 'p', title: 'The password is hunter2', provider: 'Codex', model: null, status: 'running', finishedAt: null }, activity = { projects: [{ id: 'p', name: 'Shop' }], active: [run], recent: [], inbox: [] };
  // (With a field no page needs, in everything that Operations says.)
  const more = { later: 'hunter2' }, work = { id: 't_1', business: 'bakery', team: 'sales' as const, title: 'Bake a cake', state: 'running' as const, by: 'agent' as const, who: 'Claude Opus', since: null, ended: null, note: 'hunter2', thread: 'thread-1', ask: null, ...more };
  const bakery = { id: 'bakery', name: 'Bakery', company: 'shops', tier: 'core' as const, stage: 'running', paused: false, about: 'hunter2', goal: null, bot: null, hold: null, site: null, repo: null, counts: { running: 1, needs_you: 0, failed: 0, queued: 0, done: 0 }, ...more };
  const ops = async () => ({ feed: { ...NO_STUDIO, state: 'on' as const, businesses: [bakery], work: [work, { ...work, id: 't_2', thread: null, title: 'Read the money' }] }, places: [{ id: 'bakery', name: 'Bakery', folder: '/work/hunter2', repo: null }], port: 4477 });
  const feed = await activityFeed(() => true, false, async () => activity, ops); assert.doesNotMatch(JSON.stringify(feed), /hunter2/);
  assert.deepEqual(feed.activity!.projects, [{ id: 'p', name: 'Shop' }, { id: 'business:bakery', name: 'Bakery', business: 'bakery' }]);
  assert.deepEqual(feed.activity!.active.map((r) => [r.title, r.provider, r.model, r.studio, r.href]), [['', 'Codex', null, { id: 't_1', team: 'sales', title: 'Bake a cake', by: 'agent' }, null], ['', 'Operations', 'Claude Opus', { id: 't_2', team: 'sales', title: 'Read the money', by: 'agent' }, 'http://127.0.0.1:4477/?work=t_2']]);
  // (Named one by one here as well, whoever put them there.)
  const { cityActivity } = await import('./activity-feed.ts'), [odd] = cityActivity({ projects: [{ id: 'p', name: 'Shop', business: 'bakery', ...more }], active: [{ ...run, studio: { id: 't_1', team: 'sales', title: 'Bake', by: 'agent', ...more } }], recent: [], inbox: [] } as never).active; assert.deepEqual(odd.studio, { id: 't_1', team: 'sales', title: 'Bake', by: 'agent' });
  // Whether a question only starts the next work is told too: the page counts all of those as one.
  const starts = { id: 'a_1', business: 'bakery', work: null, title: 'Start 2 pieces of work for Bakery?', askedAt: '2026-12-24T10:00:00Z', until: null }, asking = async () => { const o = await ops(); return { ...o, feed: { ...o.feed, work: [], asks: [{ ...starts, starts: true as const }, { ...starts, id: 'a_2' }] } }; };
  assert.deepEqual((await activityFeed(() => true, false, async () => null, asking)).activity!.active.map((r) => [r.studio?.id, r.studio?.starts ?? false, r.status]), [['a_1', true, 'waiting'], ['a_2', false, 'waiting']]);
  // What it does by itself is there without any app as well. Without it, all is as it was.
  assert.deepEqual((await activityFeed(() => true, false, async () => null, ops)).activity!.active.map((r) => r.studio?.id), ['t_1', 't_2']);
  assert.deepEqual(await activityFeed(() => true, false, async () => activity, async () => NOTHING), await activityFeed(() => true, false, async () => activity));
  // Hidden while it is asked: then it is hidden.
  let shown = true; assert.deepEqual(await activityFeed(() => shown, false, async () => activity, async () => { shown = false; return ops(); }), { available: false });
});
