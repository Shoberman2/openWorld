import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

test('the public demo takes no message and no work, and still takes the page’s events', async (ctx) => {
  const home = mkdtempSync(join(tmpdir(), 'ow-demo-')), before = { ...process.env };
  process.env.OPENWORLD_HOME = home;
  const { app } = await import('./demo.ts');
  const server = await new Promise<Server>((ok) => { const s = app.listen(0, '127.0.0.1', () => ok(s)); });
  ctx.after(async () => { await new Promise((ok) => server.close(ok)); process.env = before; rmSync(home, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const ask = (method: string, path: string) => fetch(base + path, { method, ...(method === 'GET' ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'demo_first_task', text: 'x', repo: 'react', worker: 'reception' }) }) });
  for (const path of ['/api/talk', '/api/agents', '/api/boardroom', '/api/chat/threads', '/api/office/message', '/api/masters/react/message', '/api/schedules', '/api/city/control', '/api/team/chat', '/api/team/host', '/api/providers/claude/key', '/api/local/projects', '/api/briefing/seen', '/api/projects/react/issues']) {
    assert.equal((await ask('POST', path)).status, 403, path);
  }
  for (const [method, path] of [['PUT', '/api/local/chair'], ['PATCH', '/api/local/projects/x'], ['DELETE', '/api/schedules/x']]) assert.equal((await ask(method, path)).status, 403, path);
  for (const path of ['/api/chat', '/api/office/thread', '/api/masters', '/api/schedules', '/api/city/inbox', '/api/team/chat', '/api/localide/activity']) assert.equal((await ask('GET', path)).status, 404, path);
  assert.deepEqual(await (await ask('GET', '/api/agents')).json(), []);
  assert.equal((await ask('POST', '/api/events')).status, 200);
});
