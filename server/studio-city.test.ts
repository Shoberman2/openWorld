// The sessions of the city and the businesses of Operations: which folder is of which business, and one agent for one piece of work.
// All of it is made up, in folders of its own.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import type { StudioFeed } from '../shared/studio.ts';
import type { LocalIdeActivity, LocalIdeRun } from '../shared/types.ts';
import { business, card, overview, question } from './studio-fixture.ts';
import { feedOf, type Row } from './studio-words.ts';

// (All of it is in the made-up home: what is beside that is in a temporary folder, and no project.)
const base = realpathSync(mkdtempSync(join(tmpdir(), 'ow-studio-city-'))), root = join(base, 'home'), before = { ...process.env };
after(() => { for (const key of Object.keys(process.env)) if (!(key in before)) delete process.env[key]; Object.assign(process.env, before); rmSync(base, { recursive: true, force: true }); });
const dir = (...p: string[]) => { const d = join(root, ...p); mkdirSync(d, { recursive: true }); return d; };
Object.assign(process.env, { HOME: dir(), USERPROFILE: root, PATH: dir('bin'), OPENWORLD_HOME: dir('ow'), OPENWORLD_TERMINALS: '0', OPENWORLD_LOCALIDE_DB: join(root, 'localide', 'statev2.sqlite'), OPENWORLD_T3CODE_DB: join(root, 'none', 't3.sqlite'),
  CLAUDE_CONFIG_DIR: dir('claude'), CODEX_HOME: dir('codex'), GROK_HOME: dir('grok') });
const { businessesAt, isCard, withStudio } = await import('./studio-city.ts'), { originOf } = await import('./home-of.ts'), { foldersOf, notePlace, residentKey, readLocalIdeActivity } = await import('./localide.ts');
const { activityFeed } = await import('./activity-feed.ts'), { reportFile } = await import('./local-sessions-reported.ts'), { localSessions } = await import('./local-sessions.ts'), { sourceOf, standing, workKey } = await import('../shared/work.ts');
type Places = Parameters<typeof businessesAt>[0];
const place = (id: string, folder: string | null, repo: string | null = null, name = id) => ({ id, name, folder, repo }), of = (places: Places, at: string) => businessesAt(places)(at)?.id ?? null;
/** A repository, or a worktree of one. */
const repo = (at: string, origin?: string) => { mkdirSync(join(at, '.git'), { recursive: true }); writeFileSync(join(at, '.git', 'config'), `[core]\n\tbare = false\n[remote "upstream"]\n\turl = https://github.com/else/where.git\n${origin ? `[remote "origin"]\n\turl = ${origin}\n\tfetch = +refs/heads/*:refs/remotes/origin/*\n` : ''}[branch "main"]\n\tremote = origin\n`); return at; };
const tree = (at: string, main: string, name: string) => { mkdirSync(at, { recursive: true }); mkdirSync(join(main, '.git', 'worktrees', name), { recursive: true }); writeFileSync(join(at, '.git'), `gitdir: ${main}/.git/worktrees/${name}\n`); return at; };

test('a folder is of the innermost business around it, and never of one that is only called like it', () => {
  const shops = dir('a', 'shops'), bakery = dir('a', 'shops', 'bakery'), places = [place('shops', shops), place('bakery', `${bakery}/`), place('cake', dir('a', 'cake')), place('none', null), place('odd', 'bakery')];
  assert.deepEqual([shops, bakery, dir('a', 'shops', 'bakery', 'src', 'deep'), join(bakery, 'not', 'there')].map((at) => of(places, at)), ['shops', 'bakery', 'bakery', 'bakery']);
  // Next to it, or with more letters: that is another folder.
  assert.deepEqual([dir('a', 'shops', 'bakery-two'), dir('a', 'bakery'), dir('a', 'cakes'), dir('a', 'Bakery Shop'), dir('a')].map((at) => of(places, at)), ['shops', null, null, null, null]);
  // The same place by another name.
  symlinkSync(bakery, join(root, 'a', 'link')); assert.equal(of(places, join(root, 'a', 'link', 'src')), 'bakery');
  assert.equal(of([place('bakery', join(root, 'a', 'link'))], join(bakery, 'src')), 'bakery');
  // Two that name one folder: the one that matters more, which stands first.
  assert.equal(of([place('first', bakery), place('second', bakery)], bakery), 'first');
  // Your home, or what it is in, would be everything.
  for (const at of [process.env.HOME!, base, '/']) assert.equal(of([place('all', at)], dir('notes')), null, at);
  assert.equal(of([place('notes', dir('notes'))], dir('notes', 'x')), 'notes');
});

test('a worktree is of the business of its repository, wherever it is kept', () => {
  const bakery = repo(dir('b', 'bakery')), other = dir('b', 'other'), places = [place('bakery', bakery), place('other', other)];
  assert.deepEqual([tree(join(root, 'b', 'trees', 'fix'), bakery, 'fix'), dir('b', 'trees', 'fix', 'src'), tree(join(other, 'trees', 'cake'), bakery, 'cake')].map((at) => of(places, at)), ['bakery', 'bakery', 'bakery']);
  // One that no business has is of whoever keeps it.
  const alone = repo(dir('b', 'alone')); assert.deepEqual([of(places, tree(join(other, 'trees', 'alone'), alone, 'x')), of(places, tree(join(root, 'b', 'trees', 'alone'), alone, 'y'))], ['other', null]);
  // A business that is one folder of a larger repository: that folder in every copy of it, and no other one.
  const whole = repo(dir('b', 'whole')), part = dir('b', 'whole', 'apps', 'calendar'), copy = tree(join(root, 'b', 'trees', 'whole'), whole, 'z'), parts = [place('calendar', part)]; mkdirSync(join(copy, 'apps', 'calendar', 'src'), { recursive: true });
  assert.deepEqual([part, join(copy, 'apps', 'calendar', 'src')].map((at) => businessesAt(parts)(at)), Array(2).fill({ id: 'calendar', part })); assert.deepEqual([whole, copy, dir('b', 'whole', 'apps', 'other')].map((at) => of(parts, at)), [null, null, null]);
  assert.deepEqual(businessesAt(places)(bakery), { id: 'bakery', part: null });
});

test('a copy that no folder tells of is known by its repository on GitHub, when only one business has that', () => {
  const places = [place('travel', null, 'Sam/Travel-Site'), place('bakery', dir('c', 'bakery'), 'sam/bakery'), place('one', null, 'sam/both'), place('two', null, 'sam/both')];
  const at = (name: string, origin?: string) => of(places, repo(dir('c', name), origin));
  assert.deepEqual([at('x1', 'git@github.com:sam/travel-site.git'), at('x2', 'https://github.com/Sam/Travel-Site'), at('x3', 'https://sam:hunter2@github.com/sam/travel-site.git')], ['travel', 'travel', 'travel']);
  assert.equal(of(places, dir('c', 'x1', 'src', 'deep')), 'travel'); assert.equal(of(places, tree(join(root, 'c', 'trees', 'x1'), join(root, 'c', 'x1'), 'x1')), 'travel');
  assert.deepEqual([at('travel-site'), at('y1', 'git@github.com:other/travel-site.git'), at('y2', 'git@gitlab.com:sam/travel-site.git'), at('y3', 'git@github.com:sam/travel-site-2.git'), at('y4', 'git@github.com:sam/both.git'), at('y5', '../travel-site')], [null, null, null, null, null, null]);
  // Where it is says more than what it is a copy of.
  assert.equal(of(places, repo(dir('c', 'bakery', 'vendor', 'travel'), 'git@github.com:sam/travel-site.git')), 'bakery');
  // Only the plain settings of git are read, and no large or linked ones.
  const linked = dir('c', 'linked', '.git'); symlinkSync(join(root, 'c', 'x1', '.git', 'config'), join(linked, 'config')); const large = repo(dir('c', 'large'), 'git@github.com:sam/travel-site.git'); writeFileSync(join(large, '.git', 'config'), `${'#'.repeat(70_000)}\n[remote "origin"]\n\turl = git@github.com:sam/travel-site.git\n`);
  assert.deepEqual([join(root, 'c', 'linked'), large, dir('c', 'nothing')].map(originOf), [null, null, null]);
  const blank = repo(dir('c', 'blank')), from = performance.now(); writeFileSync(join(blank, '.git', 'config'), `[remote "origin"]${'\n '.repeat(30_000)}`); assert.equal(originOf(blank), null); assert.ok(performance.now() - from < 1500, 'at once');
});

// ---------- the city's list ----------

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const run = (id: string, more: Partial<LocalIdeRun> = {}): LocalIdeRun => ({ id, threadId: `thread-${id}`, residentId: residentKey(`thread-${id}`), projectId: 'shop', title: 'The password is hunter2', provider: 'Claude Code', model: null, status: 'running', startedAt: ago(30), finishedAt: null, ...more });
const over = (id: string, minutes: number, more: Partial<LocalIdeRun> = {}) => run(id, { status: 'completed', finishedAt: ago(minutes), ...more });
const day = (more: Row = {}, waiting: Row[] = []) => feedOf(overview([business('bakery', 'Bakery'), business('calendar', 'Calendar'), business('local-operations', 'Operations')], more), waiting);
const seen = (feed: StudioFeed, places: Places = []) => ({ feed, places, port: 4499 }), link = (id: string) => `localide://threads/sample0001/thread-${id}`;
const list = (more: Partial<LocalIdeActivity> = {}): LocalIdeActivity => ({ projects: [{ id: 'shop', name: 'Shop' }], active: [], recent: [], inbox: [], ...more });
const brief = (runs: LocalIdeRun[]) => runs.map((r) => [r.id, r.projectId, r.status, r.studio?.id ?? null]);

test('one agent for one piece of work: its session says what it is, and stands where it works', () => {
  const feed = day({ running: [card('t_run', { link: link('one'), department: 'marketing' }), card('t_own', { link: link('three'), project: null })], failures: [card('t_bad', { state: 'failed', error: 'x', link: link('bad'), ended_at: ago(5) })], done_today: [card('t_done', { state: 'done', link: link('done'), ended_at: ago(6) })] }, [card('t_ask', { state: 'needs_you', project: 'calendar', link: link('ask') })]);
  const was = list({ active: [run('one'), run('two'), run('three')], recent: [over('ask', 1), over('bad', 5), over('done', 6), over('old', 7)] }), all = withStudio(was, seen(feed), businessesAt([]));
  // (It asked something and ended its turn: then it still waits. And one that did not get it done has failed.)
  assert.deepEqual(brief(all.active), [['one', 'business:bakery', 'running', 't_run'], ['two', 'shop', 'running', null], ['three', 'shop', 'running', 't_own'], ['ask', 'business:calendar', 'waiting', 't_ask']]);
  assert.deepEqual(brief(all.recent), [['bad', 'business:bakery', 'failed', 't_bad'], ['done', 'business:bakery', 'completed', 't_done'], ['old', 'shop', 'completed', null]]);
  assert.deepEqual(all.active[0].studio, { id: 't_run', team: 'marketing', title: 'Do t_run', by: 'agent' }); assert.equal(all.active[3].finishedAt, null);
  assert.deepEqual(all.projects, [{ id: 'shop', name: 'Shop' }, { id: 'business:bakery', name: 'Bakery', business: 'bakery' }, { id: 'business:calendar', name: 'Calendar', business: 'calendar' }]);
  // What was given stays what it was: it is kept for a minute, and for others.
  assert.deepEqual(brief(was.active), [['one', 'shop', 'running', null], ['two', 'shop', 'running', null], ['three', 'shop', 'running', null]]); assert.equal(was.recent[0].status, 'completed');
});

test('a session that went on, and its helpers, are not taken for what waits', () => {
  const feed = day({}, [card('t_ask', { state: 'needs_you', link: link('one') })]);
  // It is at work again while its question is still there. The turn before that is over, and says nothing any more.
  const again = withStudio(list({ active: [run('one')], recent: [over('one', 5, { id: 'before' })] }), seen(feed), businessesAt([]));
  assert.deepEqual([brief(again.active), brief(again.recent)], [[['one', 'business:bakery', 'running', 't_ask']], [['before', 'business:bakery', 'completed', 't_ask']]]);
  // A helper has the thread of the one that asked it, when its own is gone: it is another agent.
  const helped = withStudio(list({ active: [run('helper', { threadId: 'thread-one', parentResidentId: residentKey('thread-one') })] }), seen(feed), businessesAt([]));
  assert.deepEqual(brief(helped.active), [['helper', 'shop', 'running', null], ['studio:t_ask', 'business:bakery', 'waiting', 't_ask']]);
  // It is where the one is that asked it, and so is whoever it asked itself. Nobody goes along with a stranger, or round in a circle.
  const by = (id: string) => ({ parentResidentId: residentKey(`thread-${id}`) }), all = withStudio(list({ active: [run('deep', by('first')), run('first', by('one')), run('one'), run('else', by('two')), run('a', by('b')), run('b', by('a'))], recent: [over('late', 3, by('one'))] }), seen(feed), businessesAt([]));
  assert.deepEqual([brief(all.active), brief(all.recent)], [[['deep', 'business:bakery', 'running', null], ['first', 'business:bakery', 'running', null], ['one', 'business:bakery', 'running', 't_ask'], ['else', 'shop', 'running', null], ['a', 'shop', 'running', null], ['b', 'shop', 'running', null]], [['late', 'business:bakery', 'completed', null]]]);
  // A chat that Operations only knows the business of takes its helpers along as well. One that works in the folder of a business stays in that building.
  const cal = { id: 'cal', name: 'Calendar' }, folder = dir('c', 'days'), known = [place('calendar', folder)]; notePlace(cal, folder);
  const about = withStudio(list({ projects: [{ id: 'shop', name: 'Shop' }, cal], active: [run('chat'), run('aide', by('chat')), run('elsewhere', { ...by('chat'), projectId: 'cal' })] }), { ...seen(day(), known), whose: new Map([['thread-chat', 'bakery'], ['thread-elsewhere', 'bakery']]) }, businessesAt(known));
  assert.deepEqual(brief(about.active), [['chat', 'business:bakery', 'running', null], ['aide', 'business:bakery', 'running', null], ['elsewhere', 'cal', 'running', null]]);
});

test('what no session is known of stands there by itself, and what is only next does not', () => {
  const feed = day({
    running: [card('t_code', { kind: 'code', role: null, department: 'finance', project: null }), card('t_far', { link: link('gone') })], next: [card('t_next', { state: 'queued' })], done_today: [card('t_done', { state: 'done', ended_at: ago(3) })],
    failures: [card('t_bad', { state: 'failed', ended_at: ago(60) }), card('t_old', { state: 'failed', ended_at: ago(25 * 60) }), card('t_when', { state: 'failed' })], your_tasks: [card('t_mine', { kind: 'person', state: 'queued', project: 'calendar' })],
    needs_you: [question('a_1', 7, { task: 't_ask' }), question('a_2', 8, { title: 'Change the budget?' }), question('a_3', 9, { task: 't_far', project: 'calendar' })],
  }, [card('t_ask', { state: 'needs_you', approval: 'a_1' })]);
  const { projects, active, recent } = withStudio(list(), seen(feed), businessesAt([]));
  // (A question that some work waits for is told by that work. Any other one waits by itself, for you.)
  assert.deepEqual(brief(active), [['studio:t_ask', 'business:bakery', 'waiting', 't_ask'], ['studio:t_mine', 'business:calendar', 'waiting', 't_mine'], ['studio:t_code', 'business:local-operations', 'running', 't_code'], ['studio:t_far', 'business:bakery', 'running', 't_far'], ['studio:a_2', 'business:bakery', 'waiting', 'a_2'], ['studio:a_3', 'business:calendar', 'waiting', 'a_3']]);
  assert.deepEqual(brief(recent), [['studio:t_bad', 'business:bakery', 'failed', 't_bad']]);
  assert.deepEqual(active.slice(2, 5).map((r) => r.studio), [{ id: 't_code', team: 'finance', title: 'Do t_code', by: 'code' }, { id: 't_far', team: 'engineering', title: 'Do t_far', by: 'agent' }, { id: 'a_2', team: 'finance', title: 'Change the budget?', by: 'you' }]);
  assert.deepEqual(projects.map((p) => p.name), ['Shop', 'Bakery', 'Calendar', 'Operations']);
  // Each is somebody of its own, says how it stands like all others, and leads to its page in Operations.
  const all = [...active, ...recent]; assert.equal(new Set(all.map((r) => r.residentId)).size, all.length); assert.equal(new Set(all.map(workKey)).size, all.length);
  assert.deepEqual([standing(active[0]), standing(active[2]), standing(recent[0])], ['ask', 'work', 'error']); assert.deepEqual([active[0], active[4]].map((r) => sourceOf(r)), ['?work=t_ask', '?ask=a_2'].map((at) => ({ open: { label: 'Open in Operations', href: `http://127.0.0.1:4499/${at}` }, where: 'Go back to Operations to continue.' })));
  // Operations is no business of its own there: then what is of none stands with it by its name.
  const alone = withStudio(list(), seen(feedOf(overview([], { running: [card('t_1')] }))), businessesAt([])); assert.deepEqual([alone.projects.at(-1), alone.active[0].projectId], [{ id: 'business:', name: 'Operations' }, 'business:']);
});

test('while it does not answer nothing is made up, and without it nothing is different', () => {
  const at = dir('d', 'bakery'), shop = { id: 'shop', name: 'Shop' }; notePlace(shop, at);
  const was = list({ projects: [shop], active: [run('one')] }), places = [place('bakery', at)], feed = day({ running: [card('t_1', { link: link('one') }), card('t_2')], needs_you: [question('a_1', 7)] }), away = withStudio(was, seen({ ...feed, state: 'away' }, places), businessesAt(places));
  // Which project is which business is still so, and who is at what.
  assert.deepEqual([away.projects, brief(away.active), foldersOf(away.projects[0])], [[{ id: 'shop', name: 'Shop', business: 'bakery' }], [['one', 'shop', 'running', 't_1']], [at]]);
  assert.equal(withStudio(was, seen({ ...feed, state: 'off' }, places), businessesAt(places)), was);
});

test('a business has one building: the project that is its folder, before one that is only in it', () => {
  const at = dir('e', 'bakery'), inside = { id: 'tools', name: 'Tools' }, whole = { id: 'cakes', name: 'Cakes' }, places = [place('bakery', at)]; notePlace(inside, dir('e', 'bakery', 'tools')); notePlace(whole, at);
  const all = withStudio(list({ projects: [inside, whole] }), seen(day({ running: [card('t_1')] }), places), businessesAt(places));
  assert.deepEqual([all.projects.map((p) => [p.id, p.business]), all.active[0].projectId], [[['tools', 'bakery'], ['cakes', 'bakery']], 'cakes']);
  // One name for two folders that are two businesses is neither of them.
  const both = { id: 'both', name: 'Both' }; notePlace(both, at, dir('e', 'calendar')); const two = [place('bakery', at), place('calendar', join(root, 'e', 'calendar'))];
  assert.equal(withStudio(list({ projects: [both] }), seen(day(), two), businessesAt(two)).projects[0].business, undefined);
});

// ---------- all of it together ----------

test('from the stores of the apps to the page: every session finds its business, and a job is there once', async (ctx) => {
  const sqlite = await import('node:sqlite').catch(() => null);
  if (!sqlite) return ctx.skip('this Node has no SQLite');
  const bakery = repo(dir('work', 'hunter2-shops', 'bakery')), calendar = dir('work', 'mono', 'apps', 'calendar'), scratch = dir('localide', 'scratch'), travel = repo(dir('localide', 'scratch', 'one', 'travel-site'), 'git@github.com:sam/travel-site.git'), like = dir('else', 'bakery'); repo(dir('work', 'mono'));
  const fix = tree(join(root, 'localide', 'trees', 'fix'), bakery, 'fix'), db = new sqlite.DatabaseSync(process.env.OPENWORLD_LOCALIDE_DB!), now = new Date().toISOString();
  db.exec(`CREATE TABLE projection_projects (project_id TEXT, title TEXT, workspace_root TEXT, deleted_at TEXT);
    CREATE TABLE orchestration_v2_projection_threads (thread_id TEXT, title TEXT, project_id TEXT, payload_json TEXT, archived_at TEXT, deleted_at TEXT);
    CREATE TABLE orchestration_v2_projection_runs (run_id TEXT, thread_id TEXT, ordinal INT, provider TEXT, provider_instance_id TEXT, payload_json TEXT, requested_at TEXT, completed_at TEXT, status TEXT);
    CREATE TABLE orchestration_v2_projection_subagents (subagent_id TEXT, thread_id TEXT, child_thread_id TEXT, provider TEXT, provider_instance_id TEXT, payload_json TEXT, started_at TEXT, completed_at TEXT, status TEXT);
    CREATE TABLE orchestration_v2_projection_runtime_requests (runtime_request_id TEXT, thread_id TEXT, node_id TEXT, kind TEXT, status TEXT, created_at TEXT, resolved_at TEXT);
    CREATE TABLE orchestration_v2_projection_turn_items (turn_item_id TEXT, thread_id TEXT, run_id TEXT, node_id TEXT, ordinal INT, type TEXT, status TEXT, payload_json TEXT);`);
  ctx.after(() => db.close());
  const project = db.prepare('INSERT INTO projection_projects VALUES (?, ?, ?, NULL)'); project.run('p1', 'Cakes', bakery); project.run('p2', 'No project', scratch); project.run('p3', 'Bakery', like);
  const thread = (id: string, of: string, worktreePath: string | null) => { db.prepare("INSERT INTO orchestration_v2_projection_threads VALUES (?, 'The password is hunter2', ?, ?, NULL, NULL)").run(id, of, JSON.stringify({ worktreePath })); db.prepare("INSERT INTO orchestration_v2_projection_runs VALUES (?, ?, 1, 'claudeAgent', NULL, '{}', ?, NULL, 'running')").run(`run-${id}`, id, now); };
  thread('thread-cakes', 'p1', fix); thread('thread-travel', 'p2', join(scratch, 'one')); thread('thread-like', 'p3', null);
  // A session in a terminal, in the part of a repository that is a business. And two jobs somebody wrote down: one is of Operations itself.
  const id = '01a2a6bc-83cc-7961-9296-f148c9ab10d1', at = dir('grok', 'sessions', encodeURIComponent(calendar), id); writeFileSync(join(at, 'summary.json'), JSON.stringify({ info: { id, cwd: calendar }, generated_title: 'The password is hunter2', created_at: now }));
  writeFileSync(join(at, 'events.jsonl'), `${JSON.stringify({ ts: now, type: 'turn_started' })}\n`); writeFileSync(join(at, 'chat_history.jsonl'), '');
  for (const [job, name] of [['job-studio-01', 'Operations'], ['job-build-01', 'Nightly Build']]) writeFileSync(join(dir('ow', 'sessions'), reportFile('other', job)), JSON.stringify({ v: 1, app: 'other', id: job, dir: bakery, state: 'working', at: now, since: now, name, title: 'The password is hunter2' }));
  assert.deepEqual((await localSessions()).filter(isCard).map((s) => s.id), ['job-studio-01']);

  const places = [place('bakery', bakery, null, 'Bakery'), place('calendar', calendar, null, 'Calendar'), place('travel', null, 'sam/travel-site', 'Travel Site')], ops = feedOf(overview([business('bakery', 'Bakery'), business('calendar', 'Calendar'), business('travel', 'Travel Site')], { running: [card('t_cakes', { link: 'localide://threads/sample0001/thread-cakes' }), card('t_job', { kind: 'code', role: null })] }));
  const city = async (state: StudioFeed['state']) => { const feed = await activityFeed(() => true, true, undefined, async () => (state === 'off' ? { feed: { ...ops, state }, places: [], port: 4499 } : { feed: { ...ops, state }, places, port: 4499 })); assert.deepEqual(feed.unsure, []); assert.doesNotMatch(JSON.stringify(feed), /hunter2/); return feed.activity!; };
  const told = ({ projects, active }: LocalIdeActivity) => active.map((r) => { const p = projects.find((one) => one.id === r.projectId)!; return [r.threadId ?? r.sessionId?.replace(/:.*/, '') ?? r.id, p.name, p.business ?? null, r.studio?.id ?? null]; }).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  // (A project is called what Local IDE calls it, or its folder. By its business both of them are the same building.)
  assert.deepEqual(told(await city('on')), [['grok', 'calendar', 'calendar', null], ['other', 'bakery', 'bakery', null], ['studio:t_job', 'Cakes', 'bakery', 't_job'], ['thread-cakes', 'Cakes', 'bakery', 't_cakes'], ['thread-like', 'Bakery', null, null], ['thread-travel', 'travel site', 'travel', null]]);
  // Away: what it does by itself is in the job it wrote down. Off: as if there were none.
  assert.deepEqual(told(await city('away')).map((r) => [r[0], r[2]]), [['grok', 'calendar'], ['other', 'bakery'], ['other', 'bakery'], ['thread-cakes', 'bakery'], ['thread-like', null], ['thread-travel', 'travel']]);
  const off = await city('off'); assert.deepEqual([off.projects.some((p) => 'business' in p), off.active.length, off.active.some((r) => r.studio)], [false, 6, false]);
  // (Then two folders of one name are one project, as ever, and the folder in the repository is part of that.)
  assert.deepEqual(told(off).map((r) => [r[0], r[1]]), [['grok', 'mono'], ['other', 'Bakery'], ['other', 'Bakery'], ['thread-cakes', 'Cakes'], ['thread-like', 'Bakery'], ['thread-travel', 'travel site']]);
  // Where things are is known in here only.
  const read = (await readLocalIdeActivity(undefined, Date.now(), new Map()))!; assert.deepEqual(Object.fromEntries(read.projects.map((p) => [p.name, foldersOf(p)])), { Cakes: [bakery], Bakery: [like], 'Open Work': [], 'travel site': [travel] });
  assert.deepEqual(Object.fromEntries(read.active.map((r) => [r.threadId, foldersOf(r)])), { 'thread-cakes': [fix], 'thread-travel': [join(scratch, 'one')], 'thread-like': [like] }); assert.doesNotMatch(JSON.stringify(read), /hunter2-shops|scratch|trees/);
});
