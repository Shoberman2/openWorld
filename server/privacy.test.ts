// Hide Private at the moment an answer is given. The real server with a GitHub that is played here: one public and one
// private repo, saved pulses, runs and board decisions of both, and answers that are still on their way when it is
// switched on. What is hidden is given out nowhere, stays in its files, and is back when it is shown again.
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';
import { WebSocket } from 'ws';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const freePort = () => new Promise<number>((ok, no) => { const s = createServer(); s.once('error', no); s.listen(0, '127.0.0.1', () => { const { port } = s.address() as { port: number }; s.close(() => ok(port)); }); });

/** GitHub as far as the server asks. What is asked about the private repo waits until a file says it may go on. */
const github = `import { existsSync, writeFileSync } from 'node:fs';
const now = new Date().toISOString(), dir = process.env.PLAY;
const held = async (what) => { writeFileSync(dir + '/asked-' + what, ''); for (let i = 0; i < 800 && !existsSync(dir + '/go-' + what); i++) await new Promise((r) => setTimeout(r, 10)); };
const node = (name, isPrivate) => ({ name, isPrivate, description: 'hunter2 words of ' + name, diskUsage: 1, pushedAt: now, createdAt: now, stargazerCount: 0, homepageUrl: '', isArchived: false, url: 'https://github.com/sam/' + name, owner: { login: 'sam' }, primaryLanguage: null, pullRequests: { totalCount: 0 }, defaultBranchRef: null });
const live = (n) => ({ pullRequests: { totalCount: 1, nodes: [{ number: 7, title: 'hunter2 title ' + n, url: 'https://github.com/x', isDraft: false, createdAt: now, headRefName: 'x', body: '', author: { login: 'sam' }, commits: { nodes: [] } }] }, issues: { totalCount: 0, nodes: [] }, releases: { nodes: [] }, pushedAt: now, defaultBranchRef: null });
globalThis.fetch = async (url, init) => {
  const u = new URL(url), body = init?.body ? JSON.parse(init.body) : {};
  if (u.pathname === '/user') return Response.json({ login: 'sam', name: 'Sam', avatar_url: null });
  if (u.pathname === '/graphql') {
    if (body.query.includes('repositories(')) return Response.json({ data: { viewer: { repositories: { pageInfo: { hasNextPage: false }, nodes: [node('Shop', false), node('Vault', true)] } } } });
    if (body.variables?.n) { await held('pr'); return Response.json({ errors: [{ message: 'hunter2 went wrong in Vault' }] }); }
    if (body.variables?.name) { if (body.variables.name === 'Vault') await held('detail'); return Response.json({ data: { repository: { pullRequests: { nodes: [] }, defaultBranchRef: null } } }); }
    if (body.query.includes('Vault')) { await held('pulse'); const data = {}; for (const [, k, n] of body.query.matchAll(/(r\\d+): repository\\(owner: "sam", name: "(\\w+)"\\)/g)) data[k] = live(n); return Response.json({ data }); }
    return Response.json({ data: {} });
  }
  if (u.pathname.endsWith('/readme')) return new Response('hunter2 readme of ' + u.pathname);
  return new Response('', { status: 404 });
};
`;

test('hidden is hidden when the answer is given, whenever it was asked for', { timeout: 120_000 }, async (ctx) => {
  const root = mkdtempSync(join(tmpdir(), 'ow-hide-')), home = join(root, 'ow'), play = join(root, 'play');
  const put = (path: string, data: unknown) => { const file = join(home, path); mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(data)); };
  let proc: ChildProcess | null = null;
  ctx.after(() => { if (proc?.exitCode === null) proc.kill('SIGKILL'); rmSync(root, { recursive: true, force: true, maxRetries: 5 }); });
  mkdirSync(play);
  const now = new Date().toISOString();
  const pulse = (repo: string) => ({ repo, ci: 'failing', ciSince: now, openPrs: [{ number: 1, title: `hunter2 change in ${repo}`, url: 'https://github.com/x', author: 'sam', isAgent: false, isDraft: false, createdAt: now }], openIssues: [], recentCommits: [], lastRelease: null, pushedAt: now, stale: false, activeAgents: 0, needsYou: 0, updatedAt: now });
  const names = ['Shop', 'Vault', 'Nowhere'];
  put('pulse.json', names.map(pulse));
  const run = (id: string, repo: string) => ({ id, repo, name: 'Agent Nova', status: 'needs_input', startedAt: now, endedAt: null, provider: 'gemini', sessionId: `session-of-${id}`, task: 'secret9', question: 'secret9?' });
  put('agents.json', [run('runshop', 'Shop'), run('runvault', 'Vault')]);
  const decided = (repo: string) => [
    { id: 'd1', repo, question: 'secret9 question?', messages: [{ memberId: 'cto', text: 'secret9 words', stance: 'for' }], resolution: `Ship ${repo} on Friday`, createdAt: '2026-10-01T10:00:00.000Z', later: 'secret9' },
    { id: 'd2', repo, question: 'secret9 open?', messages: [], resolution: null, createdAt: now }, null, 'secret9', { decision: 'secret9', topic: 'secret9', when: now }, { resolution: 'Keep it small', createdAt: 'some day' }];
  for (const repo of ['Shop', 'Vault']) put(`boardroom/${repo}.json`, decided(repo));
  // Clips that an earlier version recorded, and what was counted of that.
  for (const repo of ['Shop', 'Vault']) { put(`clips/${repo}-orbit.mp4`, 'film'); put(`clips/${repo}-orbit.mp4.json`, { repo, kind: 'orbit' }); }
  const did = (name: string, session: string) => JSON.stringify({ ts: now, name, props: { session } });
  writeFileSync(join(home, 'events.jsonl'), `${[did('building_entered', 'a'), did('clip_started', 'a'), did('clip_saved', 'a'), did('building_entered', 'b'), did('clip_started', 'b'), did('clip_downloaded', 'c')].join('\n')}\n`);
  const kept = ['agents.json', 'boardroom/Shop.json', 'boardroom/Vault.json', ...['Shop', 'Vault'].flatMap((repo) => [`clips/${repo}-orbit.mp4`, `clips/${repo}-orbit.mp4.json`])], files = () => kept.map((f) => readFileSync(join(home, f), 'utf8')), before = files();
  writeFileSync(join(root, 'github.mjs'), github);

  const port = await freePort(), base = `http://127.0.0.1:${port}`;
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: root, USERPROFILE: root, OPENWORLD_HOME: home, GITHUB_TOKEN: 'played', OPENWORLD_LOCAL_SESSIONS: '0', OPENWORLD_LOCALIDE_DB: join(root, 'none.sqlite'), PORT: String(port), PATH: root, PLAY: play };
  for (const key of ['OPENWORLD_HTTPS', 'OPENWORLD_PUBLIC_ONLY', 'OPENWORLD_NO_GITHUB', 'NODE_TEST_CONTEXT']) delete env[key];
  proc = spawn(process.execPath, ['--import', 'tsx', '--import', pathToFileURL(join(root, 'github.mjs')).href, join(ROOT, 'server', 'index.ts')], { cwd: ROOT, env, stdio: 'ignore' });
  const get = async (path: string) => { const res = await fetch(base + path), text = await res.text(); return { status: res.status, text, json: () => JSON.parse(text) }; };
  for (let i = 0; !(await fetch(`${base}/api/repos`).then((r) => r.ok, () => false)); i++) { assert.ok(proc.exitCode === null && i < 600, 'the server did not start'); await wait(100); }
  const hide = async (on: boolean) => { const res = await fetch(`${base}/api/settings/hide-private`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ on }) }); assert.equal((await res.json() as { hidePrivate: boolean }).hidePrivate, on); };
  const reached = async (what: string) => { for (let i = 0; i < 800 && !existsSync(join(play, `asked-${what}`)); i++) await wait(10); assert.ok(existsSync(join(play, `asked-${what}`)), what); };
  const go = (what: string) => writeFileSync(join(play, `go-${what}`), '');

  const heard: string[] = [], ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  ws.on('message', (data) => heard.push(String(data)));
  await new Promise((ok, no) => { ws.once('open', ok); ws.once('error', no); });

  // Shown: all of it, and of the board only what was decided and when.
  const pulses = async () => (await get('/api/pulse')).json().map((p: { repo: string }) => p.repo).sort();
  assert.deepEqual(await pulses(), [...names].sort());
  assert.equal((await get('/api/pulse/nowhere')).json().repo, 'Nowhere');
  assert.deepEqual((await get('/api/pulse/Shop')).json().activeAgents, 1);
  const briefing = (await get('/api/briefing')).json();
  assert.deepEqual([briefing.failingCi.length, briefing.newPrs.length, briefing.needsInput.length], [3, 3, 2]);
  // Clips are not recorded any more. The old ones stay in their folder and are not given out, and what a log holds of them still counts.
  for (const path of ['/api/clips', '/api/clips/Shop-orbit.mp4', '/api/clips/Vault-orbit.mp4']) assert.equal((await get(path)).status, 404, path);
  assert.deepEqual((await get('/api/stats')).json().clips, { enteredSessions: 2, startedSessions: 2, savedSessions: 1, downloadedSessions: 1, enteredAndExported: 1, clipShare: 0.5 });
  const board = [{ id: 'd1', resolution: 'Ship Shop on Friday', createdAt: '2026-10-01T10:00:00.000Z' }, { id: 'saved-5', resolution: 'Keep it small', createdAt: null }];
  const shop = await get('/api/repos/Shop');
  assert.deepEqual(shop.json().decisions, board);
  assert.deepEqual(shop.json().agents.map((a: { id: string }) => a.id), ['runshop']);
  assert.doesNotMatch(shop.text, /secret9/);

  // Hidden while GitHub is being asked about the private one: a page about it, one of its pull requests, and the pulse.
  const detail = get('/api/repos/Vault'), pr = get('/api/projects/Vault/prs/7');
  await Promise.all(['detail', 'pr', 'pulse'].map(reached));
  heard.length = 0;
  await hide(true);
  ['detail', 'pr', 'pulse'].forEach(go);
  const none = { status: 404, error: 'That project is not here.' };
  for (const late of [await detail, await pr]) assert.deepEqual({ status: late.status, error: late.json().error }, none);
  for (let i = 0; i < 300 && !heard.some((m) => m.includes('pulse:update')); i++) await wait(20);
  assert.ok(heard.some((m) => m.includes('hunter2 title Shop')), 'the public one is still told');
  assert.ok(!heard.some((m) => /Vault|Nowhere/.test(m)), heard.join());
  assert.deepEqual(await pulses(), ['Shop']);
  // What is not here and what is hidden are answered alike, and neither answer says a name.
  for (const name of ['Vault', 'Nowhere']) for (const path of [`/api/repos/${name}`, `/api/repos/${name}/logo`, `/api/repos/${name}/history`, `/api/projects/${name}/prs/1`, `/api/projects/${name}/issues/1`, `/api/pulse/${name}`]) {
    const { status, text } = await get(path);
    assert.equal(status, 404, path);
    assert.doesNotMatch(text, /Vault|Nowhere|hunter2/, path);
  }
  // On the public one what is on GitHub stays. What was done on this computer goes with the rest.
  const open = await get('/api/repos/Shop');
  assert.deepEqual([open.status, open.json().repo.name, open.json().decisions, open.json().agents], [200, 'Shop', [], []]);
  assert.match(open.json().readme, /readme/);
  assert.deepEqual([(await get('/api/repos/Shop/history')).json().repo, (await get('/api/repos/Vault/history')).status], ['Shop', 404]);
  const quiet = (await get('/api/briefing')).json();
  assert.deepEqual([quiet.failingCi.length, quiet.needsInput.length, quiet.finished.length, quiet.newPrs.every((p: { repo: string }) => p.repo === 'Shop')], [quiet.failingCi.length, 0, 0, true]);
  assert.equal((await get('/api/pulse/Shop')).json().activeAgents, 0);
  assert.deepEqual((await get('/api/agents')).json(), []);
  for (const path of ['/api/repos', '/api/pulse', '/api/briefing', '/api/agents', '/api/local/projects', '/api/team', '/api/localide/activity?fresh=1']) assert.doesNotMatch((await get(path)).text, /Vault|Nowhere|runshop|session-of|secret9/, path);

  // Shown again: it is all still there, also what came in while it was hidden, and no record was written.
  await hide(false);
  assert.deepEqual(await pulses(), [...names].sort());
  assert.match((await get('/api/pulse/Vault')).text, /hunter2 title Vault/);
  assert.deepEqual((await get('/api/repos/Shop')).json().decisions, board);
  assert.equal((await get('/api/repos/Vault')).json().decisions[0].resolution, 'Ship Vault on Friday');
  assert.deepEqual((await get('/api/briefing')).json().needsInput.length, 2);
  assert.deepEqual((JSON.parse(readFileSync(join(home, 'pulse.json'), 'utf8')) as { repo: string }[]).map((p) => p.repo).sort(), [...names].sort());
  assert.deepEqual(files(), before);
  ws.close();
});
