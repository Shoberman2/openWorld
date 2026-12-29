// The city has no building for a folder that is only there for a while: the work in it is in the building of what it is a copy of, or
// in Open Work. From the sessions to what the page gets. All of it is made up, in a home of its own.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { after, test } from 'node:test';
import type { LocalIdeActivity, LocalIdeProject } from '../shared/types.ts';
import { business, overview } from './studio-fixture.ts';
import { feedOf } from './studio-words.ts';

const base = realpathSync(mkdtempSync(join(tmpdir(), 'ow-passing-'))), root = join(base, 'home'), before = { ...process.env };
after(() => { for (const key of Object.keys(process.env)) if (!(key in before)) delete process.env[key]; Object.assign(process.env, before); rmSync(base, { recursive: true, force: true }); });
/** `dir`: a folder in the home. `temp`: one in the temporary folder that the home is beside. */
const made = (at: string) => { mkdirSync(at, { recursive: true }); return at; }, dir = (...p: string[]) => made(join(root, ...p)), temp = (...p: string[]) => made(join(base, 'temp', ...p));
Object.assign(process.env, { HOME: dir(), USERPROFILE: root, PATH: dir('bin'), OPENWORLD_HOME: dir('.openworld'), OPENWORLD_TERMINALS: '0', OPENWORLD_LOCALIDE_DB: join(dir('.localide', 'userdata'), 'statev2.sqlite'), OPENWORLD_T3CODE_DB: join(root, '.t3', 'userdata', 'statev2.sqlite'),
  CLAUDE_CONFIG_DIR: dir('.claude'), CODEX_HOME: dir('.codex'), GROK_HOME: dir('.grok') });
const { localSessions, withLocalSessions } = await import('./local-sessions.ts'), { businessesAt, withStudio } = await import('./studio-city.ts'), { cityActivity } = await import('./activity-feed.ts'), { notePlace, readLocalIdeActivity, residentKey } = await import('./localide.ts');

const settings = (origin?: string) => `[core]\n\tbare = false\n${origin ? `[remote "origin"]\n\turl = ${origin}\n` : ''}`;
const repo = (at: string, origin?: string) => { made(join(at, '.git')); writeFileSync(join(at, '.git', 'config'), settings(origin)); return at; };
const tree = (at: string, git: string) => { made(at); writeFileSync(join(at, '.git'), `gitdir: ${git}/worktrees/${basename(at)}\n`); return at; };
/** A job as Operations keeps them: two worktrees of a repository beside it that has no files of its own. */
const job = (of: string, name: string, origin: string) => { const code = join(root, '.jobs', of, 'fixes', 'code.git'); made(join(code, 'objects')); writeFileSync(join(code, 'HEAD'), 'ref: refs/heads/main\n'); writeFileSync(join(code, 'config'), settings(origin)); const at = join(root, '.jobs', of, 'fixes', name); for (const one of ['repo', 'proof']) tree(join(at, one), code); return at; };

type Places = Parameters<typeof businessesAt>[0];
const place = (id: string, folder: string | null, repository: string | null = null, name = id) => ({ id, name, folder, repo: repository });
const session = (at: string) => ({ app: 'codex' as const, id: `at-${residentKey(at)}`, label: 'Codex', title: '', dir: at, model: null, status: 'idle' as const, startedAt: '', updatedAt: Date.now() });
const mine = (name: string, ...folders: string[]): LocalIdeProject => { const project = { id: name.toLowerCase(), name }; notePlace(project, ...folders); return project; };
/** What the page gets of sessions in these folders, and in which project each of them is. */
function city(at: string[], places: Places = [], ssh: LocalIdeProject[] = []) {
  const businessAt = businessesAt(places), activity: LocalIdeActivity = { projects: [...ssh, { id: 'open work', name: 'Open Work' }], active: [], recent: [], inbox: [] };
  const feed = feedOf(overview(places.map(({ id, name }) => business(id, name)))), all = cityActivity(withStudio(withLocalSessions(activity, at.map(session), businessAt), { feed, places, port: 4499 }, businessAt)), page = JSON.stringify(all);
  // (Nothing of where anything is on this computer.)
  assert.ok(!page.includes(base) && !/fixes|scratch|worktrees|\.git\b/.test(page), page);
  return { all, names: at.map((one) => { const run = all.recent.find((r) => r.sessionId === `codex:${session(one).id}`)!, project = all.projects.find((p) => p.id === run.projectId)!; return project.business ? `${project.name} of ${project.business}` : project.name; }) };
}

test('a copy is in the building of the project it was made from', () => {
  const bakery = repo(dir('a', 'bakery'), 'git@github.com:sam/bakery.git'), at = [tree(join(root, '.localide', 'worktrees', 'bakery', 't3-1'), join(bakery, '.git')), repo(temp('a', 'review20', 'wt'), bakery), repo(temp('a', 'live7', 'bk'), 'https://github.com/sam/bakery'), job('bakery', 'k7tp-1', 'https://github.com/sam/bakery.git')];
  // With the project itself among them, and without: every one of them is of one project, which is there once.
  const all = city([bakery, ...at]); assert.deepEqual(all.names, Array(5).fill('bakery')); assert.equal(all.all.projects.length, 2);
  // (Of one that is only on GitHub no folder is known. It is called like it is there.)
  assert.deepEqual([city([at[0]]).names, city([at[2]]).names, city([at[3], join(at[3], 'repo')]).names], [['bakery'], ['bakery'], ['bakery', 'bakery']]);
  // Local IDE has it by its folder, under another name. The copies are there, however they were made.
  assert.deepEqual(city(at, [], [mine('Cakes', bakery)]).names, Array(4).fill('Cakes'));
  // One that was deleted has only its path left: that says what the folder of its repository is called.
  const old = join(root, '.localide', 'worktrees', 'bakery', 't3-9'); assert.deepEqual(city([old], [], [mine('Cakes', bakery)]).names, ['Cakes']); assert.deepEqual(city([bakery, old]).names, ['bakery', 'bakery']);
  // Two are called that: nobody can say which one it was.
  assert.deepEqual(city([bakery, old], [], [mine('Other', dir('a', 'else', 'bakery'))]).names, ['bakery', 'Open Work']);
});

test('two copies of one repository are one project, and two repositories of one name are two', () => {
  const one = repo(temp('b', 'x1', 'wt'), 'git@github.com:sam/travel-site.git'), two = repo(temp('b', 'x2', 'repo'), 'https://github.com/Sam/Travel-Site.git'), else_ = repo(temp('b', 'x3', 'travel'), 'git@github.com:alex/travel-site.git');
  const { all, names } = city([one, two]); assert.deepEqual([names, all.projects.length], [['travel-site', 'travel-site'], 2]);
  // (Local IDE has a project of that name, which nothing says more of.)
  assert.deepEqual(city([one, two], [], [mine('Travel Site')]).names, ['Travel Site', 'Travel Site']);
  assert.deepEqual(city([one, else_]).names, ['travel-site (sam)', 'travel-site (alex)']);
  // Of two folders with one origin it is the one that is called like the repository. A folder keeps its name, whoever else has it.
  const main = repo(dir('b', 'travel-site'), 'git@github.com:sam/travel-site.git'), next = repo(dir('b', 'travel-next'), 'git@github.com:sam/travel-site.git');
  assert.deepEqual(city([main, next, one, else_]).names, ['travel-site', 'travel-next', 'travel-site', 'travel-site (alex)']);
});

test('a copy is of the business that has its repository, wherever it is kept', () => {
  const bakery = repo(dir('c', 'bakery')), cake = dir('.cake'), places = [place('bakery', bakery, null, 'Bakery'), place('travel', null, 'sam/travel-site', 'Travel Site'), place('cake', cake, null, 'Cake')];
  const travel = job('travel', 'xk1-1', 'https://github.com/sam/travel-site.git');
  assert.deepEqual(city([travel, join(travel, 'repo'), repo(temp('c', 'wt'), bakery), join(root, '.localide', 'worktrees', 'bakery', 't3-7')], places).names, ['travel-site of travel', 'travel-site of travel', 'bakery of bakery', 'bakery of bakery']);
  // Kept in the folder of another business, it is not of that one. What nobody knows more of is of whoever keeps it, as that one's own work is.
  assert.deepEqual(city([repo(join(cake, 'jobs', 'one'), 'git@github.com:sam/travel-site.git'), repo(join(cake, 'jobs', 'two'), 'git@github.com:alex/boats.git'), dir('.cake', 'jobs', 'three'), cake], places).names, ['travel-site of travel', 'boats', '.cake of cake', '.cake of cake']);
  // A business with a folder has its copies there, and a part of a repository is that part in every copy.
  const mono = repo(dir('c', 'mono')), part = dir('c', 'mono', 'apps', 'calendar'), copy = tree(temp('c', 'mono-fix'), join(mono, '.git')), more = [place('calendar', part, null, 'Calendar')];
  assert.deepEqual(city([part, made(join(copy, 'apps', 'calendar')), copy], more).names, ['calendar of calendar', 'calendar of calendar', 'mono']);
});

test('what nobody knows more of is in Open Work, and never a project that is called like the folder', () => {
  const at = [dir('.localide', 'scratch', 'chat'), temp('d', 'try'), repo(temp('d', 'new')), repo(temp('d', 'else'), 'git@gitlab.com:sam/cakes.git'), join(base, 'temp', 'd', 'deleted'), join(root, 'd', 'deleted'), join(root, '.localide', 'worktrees', 'so', 't3-1')], loop = [temp('d', 'left'), temp('d', 'right')];
  repo(loop[0], loop[1]); repo(loop[1], loop[0]);
  const { all, names } = city([...at, ...loop]); assert.deepEqual(names, Array(9).fill('Open Work')); assert.deepEqual(all.projects, [{ id: 'open work', name: 'Open Work' }]);
  // Without Local IDE there is one as well. And a folder that Local IDE has as a project is that, also there.
  assert.deepEqual(withLocalSessions(null, at.map(session)).projects, [{ id: 'folder:Open Work', name: 'Open Work' }]);
  assert.deepEqual(city([temp('d', 'try'), temp('d', 'try', 'src'), at[0]], [], [mine('Trial', temp('d', 'try'))]).names, ['Trial', 'Trial', 'Open Work']);
});

test('a folder in the home keeps its own building, with the same id and name', () => {
  const plain = dir('e', 'notes'), shop = repo(dir('e', 'shop')), again = repo(dir('e', 'shop-copy'), shop), far = repo(dir('e', 'far', 'shop'), 'git@github.com:sam/shop.git'), id = (at: string) => `folder:${createHash('sha256').update(at).digest('hex').slice(0, 16)}`;
  const { all, names } = city([plain, shop, again, repo(temp('e', 'wt'), shop)]); assert.deepEqual(names, ['notes', 'shop', 'shop-copy', 'shop']);
  assert.deepEqual(all.projects.map((p) => p.id), ['open work', id(plain), id(shop), id(again)]);
  assert.deepEqual(city([shop, far]).names, ['shop (e)', 'shop (far)']);
});

test('a project of a folder that everybody was moved out of is not there, and one that Local IDE has is', () => {
  const at = dir('f', 'notes'), other = dir('f', 'plans'), places = [place('bakery', null, null, 'Bakery')], businessAt = businessesAt(places), feed = feedOf(overview([business('bakery', 'Bakery')]));
  const was = withLocalSessions({ projects: [mine('Shop', dir('f', 'shop'))], active: [], recent: [], inbox: [] }, [session(at), session(other)], businessAt);
  assert.deepEqual(was.projects.map((p) => p.name), ['Shop', 'notes', 'plans']);
  // Operations knows whose work the first one is.
  const all = withStudio(was, { feed, places, port: 4499, whose: new Map([[`codex:${session(at).id}`, 'bakery']]) }, businessAt);
  assert.deepEqual(all.projects.map((p) => p.name), ['Shop', 'plans', 'Bakery']); assert.ok([...all.active, ...all.recent].every((run) => all.projects.some((p) => p.id === run.projectId)));
  // The list has an end. What nobody of is in it any more has no building either.
  const many = withLocalSessions(null, [...Array.from({ length: 160 }, (_, n) => ({ ...session(other), id: `many-${1000 + n}` })), { ...session(at), updatedAt: Date.now() - 60_000 }]); assert.deepEqual([many.recent.length, many.projects.map((p) => p.name)], [160, ['plans']]);
});

test('what Local IDE asks a model for a title is no work of yours', async () => {
  const id = (n: number) => `01a2a6bc-83cc-7961-9296-f148c9ab10d${n}`, now = new Date().toISOString(), shop = dir('g', 'shop'), folders = [join(base, 'temp', 't3code-claude-title-1aB2cD'), join(root, 'g', 't3code-claude-title-1aB2cD'), temp('g', 'try'), shop];
  folders.forEach((cwd, n) => { const at = dir('.grok', 'sessions', encodeURIComponent(cwd), id(n)); writeFileSync(join(at, 'summary.json'), JSON.stringify({ info: { id: id(n), cwd }, generated_title: 'x', created_at: now })); writeFileSync(join(at, 'events.jsonl'), `${JSON.stringify({ ts: now, type: 'turn_started' })}\n`); writeFileSync(join(at, 'chat_history.jsonl'), ''); });
  // (A folder of that name in your home is one of yours.)
  assert.deepEqual((await localSessions()).map((s) => s.id).sort(), [id(1), id(2), id(3)]);
});

test('the copy that a chat of Local IDE made is like the project it is a copy of', async (ctx) => {
  const sqlite = await import('node:sqlite').catch(() => null);
  if (!sqlite) return ctx.skip('this Node has no SQLite');
  const scratch = dir('.localide', 'scratch'), bakery = repo(dir('h', 'bakery'), 'git@github.com:sam/bakery.git'), db = new sqlite.DatabaseSync(process.env.OPENWORLD_LOCALIDE_DB!), now = new Date().toISOString();
  ctx.after(() => db.close());
  db.exec(`CREATE TABLE projection_projects (project_id TEXT, title TEXT, workspace_root TEXT, deleted_at TEXT);
    CREATE TABLE orchestration_v2_projection_threads (thread_id TEXT, title TEXT, project_id TEXT, payload_json TEXT, archived_at TEXT, deleted_at TEXT);
    CREATE TABLE orchestration_v2_projection_runs (run_id TEXT, thread_id TEXT, ordinal INT, provider TEXT, provider_instance_id TEXT, payload_json TEXT, requested_at TEXT, completed_at TEXT, status TEXT);
    CREATE TABLE orchestration_v2_projection_subagents (subagent_id TEXT, thread_id TEXT, child_thread_id TEXT, provider TEXT, provider_instance_id TEXT, payload_json TEXT, started_at TEXT, completed_at TEXT, status TEXT);
    CREATE TABLE orchestration_v2_projection_runtime_requests (runtime_request_id TEXT, thread_id TEXT, node_id TEXT, kind TEXT, status TEXT, created_at TEXT, resolved_at TEXT);
    CREATE TABLE orchestration_v2_projection_turn_items (turn_item_id TEXT, thread_id TEXT, run_id TEXT, node_id TEXT, ordinal INT, type TEXT, status TEXT, payload_json TEXT);`);
  const project = db.prepare('INSERT INTO projection_projects VALUES (?, ?, ?, NULL)'); project.run('p1', 'Cakes', bakery); project.run('p2', 'No project', scratch);
  const thread = (id: string, make: (at: string) => void) => { make(join(scratch, id)); db.prepare("INSERT INTO orchestration_v2_projection_threads VALUES (?, 'x', 'p2', ?, NULL, NULL)").run(id, JSON.stringify({ worktreePath: join(scratch, id) })); db.prepare("INSERT INTO orchestration_v2_projection_runs VALUES (?, ?, 1, 'claudeAgent', NULL, '{}', ?, NULL, 'running')").run(`run-${id}`, id, now); };
  thread('chat-tree', (at) => { tree(join(at, 'bk-homes'), join(bakery, '.git')); }); thread('chat-clone', (at) => { repo(join(at, 'bk-live7'), 'https://github.com/sam/bakery'); }); thread('chat-far', (at) => { repo(join(at, 'wt'), 'git@github.com:sam/travel-site.git'); });
  thread('chat-two', (at) => { tree(join(at, 'bk-one'), join(bakery, '.git')); tree(join(at, 'bk-two'), join(bakery, '.git')); });
  thread('chat-new', (at) => { repo(join(at, 'try')); }); thread('chat-none', made);
  const { active, projects } = (await readLocalIdeActivity(undefined, Date.now(), new Map()))!;
  assert.deepEqual(Object.fromEntries(active.map((run) => [run.threadId, projects.find((p) => p.id === run.projectId)!.name])), { 'chat-tree': 'Cakes', 'chat-clone': 'Cakes', 'chat-two': 'Cakes', 'chat-far': 'travel site', 'chat-new': 'Open Work', 'chat-none': 'Open Work' });
  assert.deepEqual(projects.map((p) => p.name).sort(), ['Cakes', 'Open Work', 'travel site']);
});
