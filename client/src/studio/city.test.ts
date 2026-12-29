// Whose building is whose, and who sits where. Made-up businesses.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { StudioBusiness, StudioFeed, StudioWork } from '../../../shared/studio.ts';
import { ITSELF, NO_STUDIO } from '../../../shared/studio.ts';
import type { Repo, LocalIdeRun } from '../../../shared/types.ts';
import { allWork, type WorkItem } from '../work/items.ts';
import { buildingsOf, businessRepo, desksOf, isItself, loose, opsKey, planOf, standing } from './city.ts';

const counts = { running: 0, needs_you: 0, failed: 0, queued: 0, done: 0 };
const business = (id: string, more: Partial<StudioBusiness> = {}): StudioBusiness => ({ id, name: id[0].toUpperCase() + id.slice(1), company: 'main', tier: 'active', paused: false, about: null, hold: null, site: null, repo: null, counts, ...more });
const repo = (name: string, more: Partial<Repo> = {}) => ({ ...businessRepo(business('x')), business: undefined, name, fullName: `sam/${name}`, ...more }) as Repo;
const work = (id: string, more: Partial<StudioWork> = {}): StudioWork => ({ id, business: 'bakery', team: 'product', title: `Work ${id}`, state: 'running', by: 'agent', who: 'Claude Opus', since: null, ended: null, note: null, thread: null, ask: null, ...more });
const item = (key: string, more: Partial<WorkItem> = {}, run: Partial<LocalIdeRun> = {}): WorkItem => ({ id: `localide:${key}`, key, title: '', project: 'Shop', building: 'Shop', app: 'Codex', inside: '', standing: 'work', step: 'Working', at: '2026-12-24T10:00:00Z', ended: false, source: { where: '' }, run: { id: key, residentId: key, projectId: 'p', title: '', provider: 'Codex', model: 'gpt', status: 'running', finishedAt: null, ...run }, ...more });

test('a business stands in the building of its repo, else in that of its folder, else in the one with its name, and no two in one', () => {
  const repos = [repo('bread-site'), repo('Travel'), repo('trip-planner'), repo('Calendar', { showcase: true }), repo('notes')];
  const all = [business('bakery', { repo: 'Sam/Bread-Site' }), business('travel', { name: 'Travel Site' }), business('trips', { name: 'Travel' }), business('calendar'), business('bakery2', { repo: 'sam/bread-site' })];
  const homes = buildingsOf(all, repos, [{ id: 'p', name: 'Trip Planner', business: 'travel' }, { id: 'q', name: 'Elsewhere', business: 'bakery' }]);
  assert.deepEqual(Object.fromEntries(homes), { bakery: 'bread-site', travel: 'trip-planner', trips: 'Travel' });
  // A public project to visit is nobody's. The others get a building of their own, under a name that nothing else has.
  assert.deepEqual(['calendar', 'bakery2'].map((id) => homes.has(id)), [false, false]);
  const own = businessRepo(business('calendar', { tier: 'core', company: 'main' }), ['CALENDAR', 'notes']);
  assert.deepEqual([own.name, own.tier, own.business, own.isPrivate], ['Calendar (main)', 'landmark', 'calendar', true]);
  assert.equal(buildingsOf([business('calendar')], [...repos, own]).get('calendar'), 'Calendar (main)');
});

test('Operations itself is the headquarters, whatever repo it has', () => {
  const head = repo('General', { chatProject: 'general' }), repos = [repo('ops'), head, repo('bread-site')], all = [business('bakery', { repo: 'sam/bread-site' }), business(ITSELF, { name: 'Operations', tier: 'internal', repo: 'Sam/ops' })];
  assert.deepEqual(Object.fromEntries(buildingsOf(all, repos)), { [ITSELF]: 'General', bakery: 'bread-site' });
  assert.deepEqual(repos.filter((r) => isItself(r, { ...NO_STUDIO, businesses: all })).map((r) => r.name), ['ops']);
  assert.deepEqual(repos.filter((r) => isItself(r, NO_STUDIO)), []);
});

test('the middle of the city: the headquarters, the businesses by how much they matter, then where somebody is at work, and the rest only where there is room', () => {
  const all = [business('travel', { repo: 'sam/travel' }), business('bakery', { tier: 'core', repo: 'sam/bread-site' }), business('garden', { tier: 'maintain' }), business('atlas', { repo: 'sam/atlas' }), business(ITSELF, { tier: 'internal' })];
  const head = repo('General', { chatProject: 'general' }), idle = Array.from({ length: 20 }, (_, i) => repo(`idle-${String(i).padStart(2, '0')}`, { score: i })), visit = repo('react', { showcase: true, score: 999 });
  const repos = [visit, ...idle, repo('travel'), repo('late-night'), repo('bread-site'), head, repo('atlas')], own = businessRepo(all[2]), homes = buildingsOf(all, [...repos, own]);
  const names = (turns: Repo[][]) => turns.map((some) => some.map((r) => r.name)), plan = names(planOf([...repos, own], homes, all, new Set(['late-night', 'idle-18'])));
  // In turns: what is there every day comes first, and has its place whatever else there is to do, also in a business that is set aside. (A public project is nobody's work: it has a place there only where few are yours.)
  assert.deepEqual(plan, [['General', 'bread-site', 'atlas', 'travel'], ['idle-19', 'idle-18', 'idle-17', 'idle-16', 'idle-15', 'idle-14', 'idle-13', 'idle-12'], ['Garden', 'late-night'], []]);
  // Every business and everybody at work has a place, however many there are.
  const many = Array.from({ length: 30 }, (_, i) => business(`b${i}`)), full = many.map((b) => businessRepo(b));
  assert.deepEqual(planOf([...idle, ...full], buildingsOf(many, full), many, new Set(['idle-03'])).map((some) => some.length), [30, 0, 1, 0]);
  // Without Operations it is your first projects.
  assert.deepEqual(planOf(idle, new Map(), [], new Set())[1].slice(0, 2).map((r) => r.name), ['idle-19', 'idle-18']);
  // And with hardly any of yours, the public ones fill what is left of it, the best known first.
  const famous = Array.from({ length: 20 }, (_, i) => repo(`famous-${10 + i}`, { showcase: true, score: i }));
  assert.deepEqual(names(planOf([...famous, ...idle.slice(0, 2)], new Map(), [], new Set())).map((some) => some.slice(0, 2)), [[], ['idle-01', 'idle-00'], [], ['famous-29', 'famous-28']]);
  assert.equal(planOf([...famous, ...idle.slice(0, 2)], new Map(), [], new Set()).flat().length, 14);
});

test('what is parked stays out of the city until something happens there', () => {
  const feed: StudioFeed = { ...NO_STUDIO, state: 'on', businesses: [
    business('travel', { counts: { ...counts, running: 1, failed: 1 } }), business('bakery', { counts: { ...counts, needs_you: 2, running: 1 } }), business('old', { tier: 'parked' }), business('woken', { tier: 'parked', counts: { ...counts, queued: 1 } }), business('kept', { tier: 'maintain' }) ] };
  assert.deepEqual(standing(feed).map((b) => b.id), ['travel', 'bakery', 'woken']);
});

test('work that begins in a business that is set aside moves nobody: its own repo stays in the turn it had', () => {
  const repos = (zoo: number) => [repo('General', { chatProject: 'general' }), ...Array.from({ length: 14 }, (_, i) => repo(`repo-${10 + i}`, { score: 50 - i })), repo('zoo', { score: zoo })];
  const day = (busy: boolean, zoo: number, named = 'sam/zoo') => {
    const feed: StudioFeed = { ...NO_STUDIO, state: 'on', businesses: [business('bakery'), business('zoo', { tier: 'parked', repo: named, counts: { ...counts, running: busy ? 1 : 0 } })] };
    const up = standing(feed), all = repos(zoo), homes = buildingsOf(up, all), fresh = up.filter((b) => !homes.has(b.id)).map((b) => businessRepo(b));
    for (const r of fresh) homes.set(r.business!, r.name);
    return planOf([...all, ...fresh], homes, up, new Set()).map((some) => some.map((r) => r.name));
  };
  assert.ok(day(false, 47.5)[1].includes('zoo'));
  assert.deepEqual(day(true, 47.5), day(false, 47.5));
  // One that had no place there comes after all of them.
  assert.deepEqual(day(true, 1), [...day(false, 1).slice(0, 2), ['zoo'], []]);
});

test('a session that Operations knows is one agent, on the floor it says', () => {
  const works = [work('t1', { thread: 'thread:a', team: 'sales', title: 'Find ten bakeries' }), work('t2', { team: 'finance' }), work('t3', { by: 'code', state: 'done', ended: '2026-12-24T11:00:00Z', note: 'All fine' }), work('t4', { by: 'you', state: 'needs_you' })];
  const items = [item('one', { title: 'raw words' }, { threadId: 'thread:a' }), item('two', { title: 'whatever' }, { studio: { id: 't2', team: 'sales', title: 'Its work', by: 'agent' } }), item('three', { title: 'Fix the login test', standing: 'error', ended: true })];
  assert.deepEqual(loose(works, items).map((w) => w.id), ['t3', 't4']);
  const desks = desksOf(items, works);
  assert.deepEqual(desks.map((d) => [d.key, d.team, d.state, d.title, d.who]), [
    ['one', 'sales', 'running', 'Find ten bakeries', 'Codex'], ['two', 'finance', 'running', 'Work t2', 'Codex'], ['three', 'engineering', 'failed', 'Fix the login test', 'Codex'],
    ['studio t3', 'product', 'done', 'Work t3', 'Plain code'], ['studio t4', 'product', 'needs_you', 'Work t4', 'You'] ]);
  assert.deepEqual(desks.map((d) => [d.since, d.ended]).slice(1, 4), [['2026-12-24T10:00:00Z', null], [null, '2026-12-24T10:00:00Z'], [null, '2026-12-24T11:00:00Z']]);
  // What Operations does without a session of its own here is told by who does it, and what is on your list is yours.
  const own = [item('four', { ops: 'work t2', app: 'Operations' }, { studio: { id: 't2', team: 'finance', title: 'Its work', by: 'agent' } }), item('five', { ops: 'work t4', app: 'Operations', standing: 'ask' }, { studio: { id: 't4', team: 'product', title: 'Yours', by: 'you' } }), item('six', { ops: 'ask a1', app: 'Operations', standing: 'ask' }, { studio: { id: 'a1', team: 'sales', title: 'Send it?', by: 'you' } })];
  assert.deepEqual(desksOf(own, works).slice(0, 3).map((d) => d.who), ['Claude Opus', 'You', 'Operations']);
});

test('what stands for something in Operations is known by its link, and no session is taken for one', () => {
  const run = (id: string, href: string | null) => ({ id, href });
  assert.equal(opsKey(run('studio:t_1', 'http://127.0.0.1:4477/?work=t_1')), 'work t_1');
  assert.equal(opsKey(run('studio:a%1', 'http://127.0.0.1:4477/?ask=a%251')), 'ask a%1');
  for (const [id, href] of [['studio:t_1', null], ['studio:t_1', 'http://127.0.0.1:4477/p/leaf'], ['run-1', 'http://localhost:8080/?work=t_1']] as const) assert.equal(opsKey(run(id, href)), '');
  assert.equal(opsKey(undefined), '');
  // It is listed under what Operations calls it. What a session of Operations' own work is called there comes before its own title.
  const feed = { projects: [{ id: 'p', name: 'Leaf', business: 'leaf' }], inbox: [], recent: [], active: [
    { id: 'studio:t_1', residentId: 'r1', projectId: 'p', title: '', provider: 'Operations', model: 'Claude Opus', status: 'running', finishedAt: null, href: 'http://127.0.0.1:4477/?work=t_1', studio: { id: 't_1', team: 'sales' as const, title: 'Find ten bakeries', by: 'agent' as const } },
    { id: 'x', threadId: 'thread-1', residentId: 'r2', projectId: 'p', title: 'You are the agent for', provider: 'Claude Code', model: null, status: 'running', finishedAt: null, studio: { id: 't_2', team: 'engineering' as const, title: 'Fix the form', by: 'agent' as const } }] };
  assert.deepEqual(allWork(feed, [], () => 'Leaf').map((x) => [x.title, x.ops ?? '', x.app]), [['Find ten bakeries', 'work t_1', 'Operations'], ['Fix the form', '', 'Claude Code']]);
});
