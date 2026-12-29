// The list of your repos when more than one is on its way: one from before the account changed, or older than the one that is
// in, is given to nobody, remembered by nobody, and nothing in it is looked up. While private repos are hidden it has the
// public ones. A GitHub that is played here.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import test, { after, mock } from 'node:test';

const root = mkdtempSync(join(tmpdir(), 'ow-repos-')), before = { ...process.env };
after(() => { process.env = before; mock.restoreAll(); rmSync(root, { recursive: true, force: true }); });
Object.assign(process.env, { HOME: root, USERPROFILE: root, OPENWORLD_HOME: join(root, 'ow'), GITHUB_TOKEN: 'played', PATH: root });
delete process.env.OPENWORLD_PUBLIC_ONLY;
delete process.env.OPENWORLD_NO_GITHUB;

/** What GitHub has: the name, whether it is private, and whose it is. An answer can be slow. */
let repos: [name: string, isPrivate: unknown, of?: string][] = [];
let slow: Promise<void> | null = null, lists = 0;
/** What else was asked of it: the files of a repo, to find its logo. */
const looked: string[] = [], now = new Date().toISOString();
mock.method(globalThis, 'fetch', async (url: string) => {
  if (!String(url).endsWith('/graphql')) { looked.push(String(url)); return new Response('', { status: 404 }); }
  lists++;
  const nodes = repos.map(([name, isPrivate, of = 'first']) => ({ name, isPrivate, description: of, diskUsage: 1, pushedAt: now, createdAt: now, stargazerCount: 0, homepageUrl: '', isArchived: false, url: '', owner: { login: 'sam' }, primaryLanguage: null, pullRequests: { totalCount: 0 }, defaultBranchRef: { name: `main-${of}`, target: null } }));
  await slow;
  return Response.json({ data: { viewer: { repositories: { pageInfo: { hasNextPage: false }, nodes } } } });
});
/** The list is asked for again after ten minutes. */
const clock = Date.now;
let ahead = 0;
mock.method(Date, 'now', () => clock() + ahead);
const later = () => { ahead += 11 * 60_000; };

const { isHiddenRepo, listRepos, resetToken } = await import('./github.ts'), { writeConfig } = await import('./config.ts');
const said = (list: { name: string; description: string }[]) => list.map((r) => `${r.name} ${r.description}`).sort();
/** Asks for the list, and has the answer wait. What is in it is as it was when it was asked for. */
const ask = async () => { let go = () => {}; slow = new Promise<void>((ok) => { go = ok; }); const answer = listRepos(); await wait(1); slow = null; return { answer, go }; };

test('a list from before the account changed is given to nobody, and nothing in it is looked up', async () => {
  repos = [['Early', false]];
  const early = await ask();
  resetToken();
  early.go();
  // Nobody asked for the new one yet, so there is none.
  assert.deepEqual(await early.answer, []);
  repos = [['Early', false, 'second']];
  await listRepos();
  await wait(5);
  assert.deepEqual(looked, ['https://api.github.com/repos/sam/Early/git/trees/main-second?recursive=1']);
  // The same when the new one is in already: whoever waited for the old one has the new one.
  repos = [['Shop', false]];
  resetToken();
  const old = await ask();
  resetToken();
  repos = [['Shop', false, 'second']];
  await listRepos();
  old.go();
  assert.deepEqual(said(await old.answer), ['Shop second']);
  assert.deepEqual(said(await listRepos()), ['Shop second']);
});

test('of two lists on their way the one that was asked for last counts', async (ctx) => {
  ctx.after(() => writeConfig({ hidePrivate: false }));
  repos = [['Shop', false], ['Other', false], ['Vault', true]];
  resetToken();
  writeConfig({ hidePrivate: true });
  const asked = lists;
  assert.deepEqual([said(await listRepos()), said(await listRepos()), lists - asked], [['Other first', 'Shop first'], ['Other first', 'Shop first'], 1]);
  assert.deepEqual(['Shop', 'sHOP', 'Vault', 'Nowhere'].map(isHiddenRepo), [false, false, true, true]);
  later();
  const slower = await ask();
  repos = [['Shop', true], ['Other', false], ['Vault', true]];
  await listRepos();
  slower.go();
  assert.deepEqual(said(await slower.answer), ['Other first']);
  assert.deepEqual(['Shop', 'Other'].map(isHiddenRepo), [true, false]);
  // No list at all: nobody can say.
  resetToken();
  assert.equal(isHiddenRepo('Other'), true);
  writeConfig({ hidePrivate: false });
  assert.deepEqual([isHiddenRepo('Shop'), said(await listRepos())], [false, ['Other first', 'Shop first', 'Vault first']]);
});
