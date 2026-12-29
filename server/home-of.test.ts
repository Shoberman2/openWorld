// Which project a folder is of, when it is only there for a while: a worktree, a clone, a job, or a folder that is deleted already.
// All of it is made up, in a home of its own.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { pathToFileURL } from 'node:url';

const base = realpathSync(mkdtempSync(join(tmpdir(), 'ow-home-of-'))), root = join(base, 'home'), before = { ...process.env };
after(() => { for (const key of Object.keys(process.env)) if (!(key in before)) delete process.env[key]; Object.assign(process.env, before); rmSync(base, { recursive: true, force: true }); });
/** `dir`: a folder in the home. `temp`: one in the temporary folder that the home is beside. */
const made = (at: string) => { mkdirSync(at, { recursive: true }); return at; }, dir = (...p: string[]) => made(join(root, ...p)), temp = (...p: string[]) => made(join(base, 'temp', ...p));
Object.assign(process.env, { HOME: dir(), USERPROFILE: root, OPENWORLD_HOME: dir('.openworld'), OPENWORLD_LOCALIDE_DB: join(root, '.localide', 'userdata', 'statev2.sqlite'), OPENWORLD_T3CODE_DB: join(root, '.t3', 'userdata', 'statev2.sqlite') });
const { homeOf, isPassing, originOf } = await import('./home-of.ts');

const settings = (origin?: string, bare = false) => `[core]\n\tbare = ${bare}\n[remote "upstream"]\n\turl = https://github.com/else/where.git\n${origin ? `[remote "origin"]\n\turl = ${origin}\n\tfetch = +refs/heads/*:refs/remotes/origin/*\n` : ''}`;
const repo = (at: string, origin?: string) => { made(join(at, '.git')); writeFileSync(join(at, '.git', 'config'), settings(origin)); return at; };
const bare = (at: string, origin?: string) => { made(join(at, 'objects')); writeFileSync(join(at, 'HEAD'), 'ref: refs/heads/main\n'); writeFileSync(join(at, 'config'), settings(origin, true)); return at; };
/** A worktree. `git`: the folder that git keeps the repository in. */
const tree = (at: string, git: string, name = 'x') => { made(at); made(join(git, 'worktrees', name)); writeFileSync(join(at, '.git'), `gitdir: ${git}/worktrees/${name}\n`); return at; };
const gone = (at: string) => { rmSync(at, { recursive: true, force: true }); return at; };
/** What is known of a folder, in short: the folder it is of, else the repository, else what that was called, else nothing. */
const of = (at: string) => { const home = homeOf(at); return !home.passing || home.passing === 'copy' ? home.root : home.repo ?? (home.called ? `called ${home.called}` : null); };

test('a folder is only there for a while when it is temporary, kept by an app, or gone', () => {
  assert.deepEqual([dir(), dir('work', 'bakery'), dir('work', '.github'), dir('work', 'bakery', '.cache'), dir('tmp')].map(isPassing), [false, false, false, false, false]);
  assert.deepEqual([base, temp('one'), dir('.app'), dir('.app', 'jobs', 'one'), join(root, 'work', 'deleted'), join(root, 'work', 'deleted', 'src')].map(isPassing), [true, true, true, true, true, true]);
  // What it really is counts, by whichever name.
  symlinkSync(dir('.app', 'jobs'), join(root, 'jobs')); symlinkSync(dir('work', 'bakery'), join(root, '.app', 'bakery')); symlinkSync(join(root, 'nowhere'), join(root, 'broken'));
  assert.deepEqual([join(root, 'jobs', 'one'), join(root, '.app', 'bakery'), join(root, 'broken')].map(isPassing), [true, false, true]);
});

test('a folder that stays is what it was: itself, the repository around it, or the one it is a worktree of', () => {
  const bakery = repo(dir('n', 'bakery'), 'git@github.com:sam/bakery.git'), second = repo(dir('n', 'second'), bakery), kept = bare(dir('n', 'kept.git'), bakery);
  assert.deepEqual(homeOf(dir('n', 'bakery', 'src')), { ...homeOf(dir('n', 'bakery', 'src')), root: bakery, there: join(bakery, 'src'), top: bakery, repo: 'sam/bakery' });
  assert.ok(!('passing' in homeOf(bakery)));
  // (A copy that somebody keeps among their projects is one of those. So is a worktree of a repository that has no files of its own, and a folder with one repository in it.)
  assert.deepEqual([second, tree(dir('n', 'fix'), join(bakery, '.git')), tree(dir('n', 'loose'), kept), dir('n', 'plain'), dir('n', 'holds')].map((at) => homeOf(at).root), [second, bakery, join(root, 'n', 'loose'), join(root, 'n', 'plain'), join(root, 'n', 'holds')]);
  repo(dir('n', 'around', 'only')); assert.equal(homeOf(join(root, 'n', 'around')).root, join(root, 'n', 'around'));
  // A part of it that was deleted is still a part of it.
  assert.equal(homeOf(join(bakery, 'old', 'part')).root, bakery); assert.equal(homeOf(root).root, root);
});

test('a worktree is of its repository, also of one that has no files of its own', () => {
  const bakery = repo(dir('w', 'bakery')), jobs = dir('.jobs', 'travel', 'fixes'), code = bare(join(jobs, 'code.git'), 'https://github.com/sam/travel-site.git');
  const fix = tree(dir('.localide', 'worktrees', 'bakery', 't3-1'), join(bakery, '.git')); made(join(fix, 'src'));
  assert.deepEqual([fix, join(fix, 'src')].map((at) => { const { root, there, top, passing } = homeOf(at); return [root, there, top, passing]; }), [[bakery, bakery, fix, 'copy'], [bakery, join(bakery, 'src'), fix, 'copy']]);
  // The job runs in the worktree, or in the folder that is around it and has its notes.
  tree(join(jobs, 'job-1', 'repo'), code, 'repo1'); made(join(jobs, 'job-1', 'proof')); writeFileSync(join(jobs, 'job-1', 'report.json'), '{}');
  assert.deepEqual([join(jobs, 'job-1', 'repo'), join(jobs, 'job-1'), code].map(of), Array(3).fill('sam/travel-site')); assert.equal(originOf(code), 'sam/travel-site');
  // One that is kept in the folder of a project, under a name of git's own; and one that was cloned from a folder here.
  const hidden = bare(dir('w', 'shop', '.bare')); assert.equal(of(tree(temp('w', 'shop-fix'), hidden)), join(root, 'w', 'shop'));
  assert.equal(of(tree(temp('w', 'job-2', 'repo'), bare(temp('w', 'code.git'), bakery))), bakery);
  // The way there can be written from where the worktree is.
  made(temp('w', 'near')); writeFileSync(join(base, 'temp', 'w', 'near', '.git'), 'gitdir: ../../../home/w/bakery/.git/worktrees/near\n'); assert.equal(of(join(base, 'temp', 'w', 'near')), bakery);
});

test('a clone is of what it was cloned from, on GitHub or on this computer, and from there on', () => {
  const bakery = repo(dir('c', 'my bakery'), 'git@github.com:sam/bakery.git'), at = (name: string, origin?: string) => of(repo(temp('c', name), origin));
  assert.deepEqual([at('one', 'git@github.com:sam/cakes.git'), at('two', bakery), at('three', `${bakery}/.git`), at('four', pathToFileURL(bakery).href), at('five', `"${bakery}"`), at('six', join(base, 'temp', 'c', 'two')), at('seven', join(base, 'temp', 'c', 'one'))],
    ['sam/cakes', bakery, bakery, bakery, bakery, bakery, 'sam/cakes']);
  // Of somewhere else, of nothing, or of a folder that is not there or is no repository: nobody knows.
  assert.deepEqual([at('else', 'git@gitlab.com:sam/cakes.git'), at('none'), at('lost', join(root, 'c', 'lost')), at('plain', dir('c', 'my bakery', 'src'))], [null, null, null, null]);
  // Two that name each other, one that names itself, and a longer way than anybody goes: there is an end to it.
  const a = temp('c', 'a'), b = temp('c', 'b'), self = temp('c', 'self'), from = performance.now(); repo(a, b); repo(b, a); repo(self, self);
  for (let n = 0; n < 40; n++) repo(temp('c', `far-${n}`), n ? join(base, 'temp', 'c', `far-${n - 1}`) : bakery);
  assert.deepEqual([a, b, self, join(base, 'temp', 'c', 'far-39')].map(of), [null, null, null, null]); assert.equal(of(join(base, 'temp', 'c', 'far-2')), bakery); assert.ok(performance.now() - from < 1500, 'at once');
});

test('a folder around one repository is of that, and nobody looks through a large one', () => {
  const bakery = repo(dir('o', 'bakery')), chat = dir('.localide', 'scratch', 'chat'); assert.equal(of(chat), null);
  const one = dir('.localide', 'scratch', 'one'); repo(join(one, 'try'), bakery); made(join(one, 'notes')); made(join(one, '.cache', '.git')); assert.equal(of(one), bakery); assert.equal(of(join(one, 'notes')), null);
  const two = dir('.localide', 'scratch', 'two'); repo(join(two, 'a'), bakery); repo(join(two, 'b'), bakery); assert.equal(of(two), null);
  // Two worktrees of one repository are one: so are the repository and a worktree of it.
  const both = dir('.localide', 'scratch', 'both'); for (const name of ['repo', 'proof']) tree(join(both, name), join(bakery, '.git'), name); assert.equal(of(both), bakery);
  const main = dir('.localide', 'scratch', 'main'); repo(join(main, 'bk'), bakery); tree(join(main, 'bk-fix'), join(main, 'bk', '.git')); assert.equal(of(main), bakery);
  const large = dir('.localide', 'scratch', 'large'); repo(join(large, 'try'), bakery); for (let n = 0; n < 320; n++) writeFileSync(join(large, `note-${n}`), ''); assert.equal(of(large), null);
  // The temporary folder itself is everybody's.
  const old = process.env.TMPDIR; try { process.env.TMPDIR = temp('o'); repo(temp('o', 'try'), bakery); assert.deepEqual([temp('o'), temp('o', 'try')].map(of), [null, bakery]); } finally { if (old === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = old; }
});

test('a deleted worktree says by its path what its repository was called, and one that was known stays that', () => {
  const trees = join(root, '.localide', 'worktrees'), other = join(root, '.t3', 'worktrees');
  assert.deepEqual([join(trees, 'shop', 't3-1'), join(trees, 'shop', 't3-1', 'src', 'deep'), join(other, 'shop', 'fix'), join(trees, 'shop'), join(root, '.else', 'worktrees', 'shop', 'x')].map(of), ['called shop', 'called shop', 'called shop', null, null]);
  // A clone of one, too.
  assert.equal(of(repo(temp('d', 'clone'), join(trees, 'shop', 't3-2'))), 'called shop');
  // It is looked up again after ten minutes. What was a copy is still one of the same when it is deleted by then, and a folder that stayed until then is no project any more.
  const now = performance.now(), later = now + 700_000, bakery = repo(dir('d', 'bakery')), fix = tree(temp('d', 'fix'), join(bakery, '.git')), near = tree(dir('d', 'near'), join(bakery, '.git')), shop = repo(dir('d', 'shop'), 'git@github.com:sam/shop.git');
  assert.deepEqual([fix, near, shop].map((at) => homeOf(at, now).root), [bakery, bakery, shop]); [fix, near, shop].forEach(gone);
  assert.deepEqual([homeOf(fix, later).root, homeOf(near, later).root, homeOf(shop, later).passing, homeOf(shop, later).repo], [bakery, bakery, 'loose', null]);
});
