// "Finished" is a label on a project, and nothing else. A session that is at work in it goes on, stays on the list and can
// be gone back to; what the project's record holds stays in it; and hidden, neither the answer nor the news names it.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import test from 'node:test';
import type { Express } from 'express';
import type { ChatProject, ServerMsg } from '../shared/types.ts';

test('a label never touches the work in a project', { skip: process.platform === 'win32' ? 'the stand-in app is a shell script' : false }, async (ctx) => {
  const root = mkdtempSync(join(tmpdir(), 'ow-label-')), before = { ...process.env }, home = join(root, 'ow'), shop = join(root, 'shop'), bin = join(root, 'bin'), ID = '8a02819a-4187-49d2-bd92-b18cdad839c7';
  for (const dir of [join(home, 'chat'), shop, bin, join(root, '.claude', 'projects', 'x')]) mkdirSync(dir, { recursive: true });
  // The session: a program that runs, the file it writes, and the app that says it is open.
  const working = spawn('sleep', ['60'], { cwd: shop, stdio: 'ignore' }), transcript = join(root, '.claude', 'projects', 'x', `${ID}.jsonl`);
  ctx.after(() => { working.kill('SIGKILL'); process.env = before; rmSync(root, { recursive: true, force: true }); });
  writeFileSync(transcript, '{"entrypoint":"cli"}\n');
  writeFileSync(join(bin, 'claude'), `#!/bin/sh\necho "$*" >> '${join(root, 'calls')}'\necho '${JSON.stringify([{ sessionId: ID, cwd: shop, name: 'hunter2', status: 'busy', startedAt: Date.now() }])}'\n`);
  chmodSync(join(bin, 'claude'), 0o755);
  Object.assign(process.env, { HOME: root, OPENWORLD_HOME: home, OPENWORLD_NO_GITHUB: '1', OPENWORLD_LOCALIDE_DB: join(root, 'other', 'none.sqlite'), PATH: `${bin}${delimiter}${process.env.PATH}` });
  for (const key of ['OPENWORLD_PUBLIC_ONLY', 'OPENWORLD_LOCAL_SESSIONS', 'CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'GROK_HOME']) delete process.env[key];
  process.env.OPENWORLD_TERMINALS = '0';
  const file = join(home, 'chat', 'projects.json'), events = join(home, 'events.jsonl'), old = '2026-10-01T10:00:00.000Z';
  const records = [{ id: 'shop', name: 'Shop', dir: shop, instructions: 'hunter2 rule', later: { kept: true } }, { id: 'done', name: 'Done', dir: root, finishedAt: old, instructions: 'hunter2 too' }, { note: 'not a project' }];
  writeFileSync(file, JSON.stringify(records));
  mkdirSync(join(home, 'chat', 'threads'));
  writeFileSync(join(home, 'chat', 'threads', 't1.json'), '{"projectId":"shop","status":"running"}');

  const { registerLocalProjects } = await import('./local-projects.ts'), { activityFeed } = await import('./activity-feed.ts');
  type Route = (req: object) => Promise<any>;
  const routes = new Map<string, Route>(), sent: ServerMsg[] = [], add = (m: string) => (path: string, fn: Route) => routes.set(`${m} ${path}`, fn);
  registerLocalProjects({ use() {}, get: add('get'), post: add('post'), put: add('put'), patch: add('patch'), delete: add('delete') } as unknown as Express, (fn) => fn, (msg) => { sent.push(msg); });
  const label = (id: string, body: unknown): Promise<ChatProject> => routes.get('patch /api/local/projects/:id')!({ params: { id }, body });
  const read = () => JSON.parse(readFileSync(file, 'utf8')), names = () => { try { return readFileSync(events, 'utf8').trim().split('\n').map((l) => { const { name, props } = JSON.parse(l); return [name, props]; }); } catch { return []; } };
  const feed = async () => { const { activity, unsure } = await activityFeed(() => true, true); return JSON.stringify([activity, unsure]); };
  const rest = () => [readFileSync(transcript, 'utf8'), statSync(transcript).mtimeMs, readFileSync(join(home, 'chat', 'threads', 't1.json'), 'utf8'), readdirSync(shop).join(), working.exitCode, working.signalCode];

  const live = await feed(), was = rest();
  assert.match(live, new RegExp(`"active":\\[\\{[^\\]]*claude:${ID}`));

  // Finished, and open again. One event each, and none for saying what it says already.
  const done = await label('shop', { finished: true });
  assert.deepEqual([Object.keys(done).sort(), done.id, done.missing], [['dir', 'finishedAt', 'id', 'missing', 'name'], 'shop', false]);
  assert.deepEqual(read(), [{ ...records[0], finishedAt: done.finishedAt }, records[1], records[2]]);
  assert.deepEqual([await feed(), rest()], [live, was], 'its session is as it was, on the list and with its way back');
  assert.equal((await label('shop', { finished: true })).finishedAt, done.finishedAt);
  const list = (await routes.get('get /api/local/projects')!({})).projects as ChatProject[];
  assert.deepEqual(list.map((p) => [p.id, p.finishedAt]), [['general', undefined], ['shop', done.finishedAt], ['done', old]]);
  assert.equal((await label('shop', { finished: false })).finishedAt, undefined);
  assert.deepEqual(read(), records, 'and all of its record is back as it was');
  assert.deepEqual([await feed(), rest()], [live, was]);
  // A label from an earlier version keeps its date until it is taken off.
  assert.equal((await label('done', { finished: true })).finishedAt, old);
  assert.deepEqual(names(), [['chat_project_finished', {}], ['chat_project_reopened', { by: 'button' }]]);
  assert.deepEqual(sent.map((m) => m.type === 'chat:projects' && m.projects.find((p) => p.id === 'shop')?.finishedAt), [done.finishedAt, undefined]);
  assert.doesNotMatch(JSON.stringify([done, list, sent]), /hunter2|instructions|later/);

  // Nothing else can be said with it.
  sent.length = 0;
  for (const body of [null, {}, { finished: 'yes' }, { finished: 1 }, { finished: null }, { name: 'x' }, { finished: true, name: 'x' }, { finished: true, instructions: 'x' }, { finished: true, finishedAt: old }, { finished: true, dir: root }]) await assert.rejects(label('shop', body), { status: 400 }, JSON.stringify(body));
  for (const id of ['general', 'nobody', '../shop']) await assert.rejects(label(id, { finished: true }), { status: 404 }, id);
  assert.deepEqual([read(), sent, names().length], [records, [], 2]);

  // Hidden when it arrives: it counts, and says no name and no folder.
  process.env.OPENWORLD_PUBLIC_ONLY = '1';
  const masked = await label('shop', { finished: true });
  assert.deepEqual(masked, { id: 'shop', name: 'Private project', dir: null, hidden: true, finishedAt: read()[0].finishedAt });
  assert.doesNotMatch(JSON.stringify([masked, sent]), /Shop|Done|ow-label|hunter2/);
  delete process.env.OPENWORLD_PUBLIC_ONLY;
  // Taken out of the city, it has no label to change; back in it, the one it had.
  await routes.get('delete /api/local/projects/:id')!({ params: { id: 'shop' } });
  await assert.rejects(label('shop', { finished: false }), { status: 404 });
  assert.equal((await routes.get('post /api/local/projects')!({ body: { dir: shop } })).finishedAt, masked.finishedAt);
  assert.deepEqual([await feed(), rest()], [live, was]);
  // The app was only ever asked which sessions are open.
  assert.deepEqual([...new Set(readFileSync(join(root, 'calls'), 'utf8').trim().split('\n'))], ['agents --json']);
});
