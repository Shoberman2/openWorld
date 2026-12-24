import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import type { Express } from 'express';

test('what agents were told in an earlier version stays in its file', async (ctx) => {
  const home = mkdtempSync(join(tmpdir(), 'ow-rules-')), before = process.env.OPENWORLD_HOME, file = join(home, 'chat', 'projects.json');
  ctx.after(() => { if (before === undefined) delete process.env.OPENWORLD_HOME; else process.env.OPENWORLD_HOME = before; rmSync(home, { recursive: true, force: true }); });
  process.env.OPENWORLD_HOME = home;
  for (const dir of ['chat', 'one', 'two']) mkdirSync(join(home, dir));
  writeFileSync(file, JSON.stringify([{ id: 'one', name: 'One', dir: join(home, 'one'), instructions: 'hunter2 rule' }]));
  const { registerLocalProjects } = await import('./local-projects.ts');
  type Route = (...args: any[]) => Promise<any>;
  const routes = new Map<string, Route>(), uses: [string, Route][] = [], sent: { type: string }[] = [];
  const app = { use: (path: string, fn: Route) => { uses.push([path, fn]); }, ...Object.fromEntries(['get', 'post', 'patch', 'put', 'delete'].map((m) => [m, (path: string, fn: Route) => routes.set(`${m} ${path}`, fn)])) };
  const local = registerLocalProjects(app as unknown as Express, (fn) => fn, (msg) => { sent.push(msg); });
  const call = (route: string, id = '', body = {}) => routes.get(route)!({ params: { id }, body, query: {} });
  const kept = () => (JSON.parse(readFileSync(file, 'utf8')) as { id: string; instructions?: string }[]).find((p) => p.id === 'one')?.instructions;
  const clean = (what: unknown) => assert.doesNotMatch(JSON.stringify(what), /hunter2|instructions/);

  const places = await call('get /api/local/projects');
  clean(places);
  // The setup and the project list still know which folder it is.
  assert.equal(places.projects.find((p: { id: string }) => p.id === 'one').dir, join(home, 'one'));
  clean(await call('post /api/local/projects', '', { dir: join(home, 'one') }));
  clean(await call('post /api/local/projects', '', { dir: join(home, 'two') }));
  // The list was saved again, and what it had is still in it. There is no way to change that: a project has a label to change, and no more.
  assert.equal(kept(), 'hunter2 rule');
  assert.deepEqual([...routes.keys()].sort(), ['delete /api/local/projects/:id', 'get /api/local/folders', 'get /api/local/projects', 'patch /api/local/projects/:id', 'post /api/local/projects', 'put /api/local/chair']);
  assert.equal(sent.filter((m) => m.type === 'chat:projects').length, 1);
  clean(sent);

  // Hidden: there is General, and nothing that names a project or a folder. The files are left alone.
  const hidden = process.env.OPENWORLD_PUBLIC_ONLY, saved = readFileSync(file, 'utf8');
  ctx.after(() => { if (hidden === undefined) delete process.env.OPENWORLD_PUBLIC_ONLY; else process.env.OPENWORLD_PUBLIC_ONLY = hidden; });
  process.env.OPENWORLD_PUBLIC_ONLY = '1';
  sent.length = 0;
  local.tellProjects();
  const quiet = await call('get /api/local/projects');
  assert.deepEqual([quiet.hidden, quiet.projects.map((p: { id: string }) => p.id)], [true, ['general']]);
  assert.deepEqual(sent.map((m) => [m.type, (m as unknown as { hidden: boolean }).hidden]), [['chat:projects', true]]);
  await assert.rejects(call('get /api/local/folders'), { status: 403 });
  assert.doesNotMatch(JSON.stringify([quiet, sent]), new RegExp(`${home}|"One"|"two"`));
  assert.equal(readFileSync(file, 'utf8'), saved);
  // A folder given by its path is saved, and neither the answer, the news of it nor an error says which.
  mkdirSync(join(home, 'three'));
  sent.length = 0;
  const three = await call('post /api/local/projects', '', { dir: join(home, 'three') });
  assert.deepEqual([three.hidden, three.dir, three.name, three.made], [true, null, 'Private project', true]);
  assert.deepEqual(await call('post /api/local/projects', '', { dir: join(home, 'three') }), { ...three, made: false });
  await assert.rejects(call('post /api/local/projects', '', { dir: join(home, 'missing') }), (e: Error & { status: number }) => e.status === 400 && !e.message.includes('missing') && !e.message.includes(home));
  assert.doesNotMatch(JSON.stringify([three, sent]), new RegExp(`${home}|three`));
  assert.match(readFileSync(file, 'utf8'), /three/);
  delete process.env.OPENWORLD_PUBLIC_ONLY;
  assert.equal((await call('get /api/local/projects')).projects.length, 4);
  await assert.rejects(call('post /api/local/projects', '', { dir: join(home, 'missing') }), /missing/);

  // Taken out of the city: its record stays as it was, word for word, and only where it stood is written down.
  const before2 = readFileSync(file, 'utf8'), placement = join(home, 'chat', 'placement.json');
  sent.length = 0;
  assert.deepEqual(await call('delete /api/local/projects/:id', 'one'), { ok: true });
  const ids = async () => (await call('get /api/local/projects')).projects.map((p: { id: string }) => p.id);
  assert.ok(!(await ids()).includes('one'));
  assert.deepEqual(sent.map((m) => (m as unknown as { projects: { id: string }[] }).projects.some((p) => p.id === 'one')), [false]);
  assert.equal(readFileSync(file, 'utf8'), before2);
  assert.deepEqual(JSON.parse(readFileSync(placement, 'utf8')), { removed: ['one'] });
  await assert.rejects(call('delete /api/local/projects/:id', 'one'), { status: 404 });
  // Another project does not get its name, and saving that one keeps the record of the first.
  mkdirSync(join(home, 'more', 'One'), { recursive: true });
  assert.equal((await call('post /api/local/projects', '', { dir: join(home, 'more', 'One') })).name, 'One 2');
  assert.equal(kept(), 'hunter2 rule');
  // The server starts again: it is still out, and everything about it still there.
  const again = join(home, 'again.mjs'), at = (name: string) => JSON.stringify(new URL(name, import.meta.url).href);
  writeFileSync(again, `import { registerLocalProjects } from ${at('./local-projects.ts')};
const routes = new Map(), app = { use() {} };
for (const m of ['get', 'post', 'patch', 'put', 'delete']) app[m] = (path, fn) => routes.set(m + ' ' + path, fn);
registerLocalProjects(app, (fn) => fn, () => {});
const list = async () => (await routes.get('get /api/local/projects')()).projects.map((p) => p.id), first = await list();
const back = await routes.get('post /api/local/projects')({ body: { dir: ${JSON.stringify(join(home, 'one'))} } });
console.log(JSON.stringify({ first, back, second: await list(), twice: (await routes.get('post /api/local/projects')({ body: { dir: ${JSON.stringify(join(home, 'one'))} } })).made }));`);
  const run = spawnSync(process.execPath, ['--import', 'tsx', again], { cwd: dirname(dirname(fileURLToPath(import.meta.url))), env: { ...process.env, OPENWORLD_HOME: home }, encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  const next = JSON.parse(run.stdout.trim().split('\n').at(-1)!);
  assert.ok(!next.first.includes('one') && next.first.length === 4, run.stdout);
  // Added once more it is the project it was: its id, its name, what its agents were told, and so the chats that name it.
  assert.deepEqual([next.back.id, next.back.name, next.back.made, next.second.includes('one'), next.twice], ['one', 'One', true, true, false]);
  assert.equal(kept(), 'hunter2 rule');
  assert.deepEqual(JSON.parse(readFileSync(placement, 'utf8')), { removed: [] });
  clean(next);

  const headers = new Map<string, string>();
  for (const [path, fn] of uses) if (path === '/api/local') fn({ socket: { remoteAddress: '127.0.0.1' } }, { setHeader: (k: string, v: string) => { headers.set(k, v); } }, () => {});
  assert.equal(headers.get('Cache-Control'), 'no-store');
});
