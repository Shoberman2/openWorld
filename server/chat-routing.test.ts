import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import type { Express } from 'express';
import type { ChatProject, ChatThread } from '../shared/types.ts';

test('project chats use the requested provider and Finish cancels queued work', async (ctx) => {
  const home = mkdtempSync(join(tmpdir(), 'ow-routing-'));
  const before = { ...process.env };
  process.env.OPENWORLD_HOME = home;
  process.env.OPENWORLD_FAKE_CHAT = '1';
  ctx.after(() => {
    for (const key of ['OPENWORLD_HOME', 'OPENWORLD_FAKE_CHAT']) {
      if (before[key] === undefined) delete process.env[key];
      else process.env[key] = before[key];
    }
    rmSync(home, { force: true, recursive: true });
  });
  const { registerChat } = await import('./chat.ts');
  type Route = (request: { body: object; params: { id: string }; query: object }) => Promise<unknown>;
  const routes = new Map<string, Route>();
  const app = Object.fromEntries(['use', 'get', 'post', 'patch', 'put', 'delete'].map(method =>
    [method, (path: string, handler: Route) => routes.set(method + ' ' + path, handler)]));
  const control = registerChat(app as unknown as Express, fn => fn, () => {});
  const call = <T>(route: string, id = '', body = {}) => routes.get(route)!({ params: { id }, body, query: {} }) as Promise<T>;
  try {
    const p = await call<ChatProject>('post /api/chat/projects', '', { dir: home, name: 'Orchard' });
    const create = (model?: string) => call<ChatThread>('post /api/chat/threads', '', { projectId: p.id, text: 'slow 1 first', model });
    const finish = () => call('patch /api/chat/projects/:id', p.id, { finished: true });
    const read = (id: string) => call<ChatThread>('get /api/chat/threads/:id', id);
    const send = (id: string, model?: string) => call('post /api/chat/threads/:id/messages', id, { text: 'second', model });
    await ctx.test('a missing explicit model never becomes the default', async () => {
      await assert.rejects(create('codex:unavailable'), { status: 400 });
    });
    await ctx.test('Finish during initial model lookup prevents a late start', async () => {
      const pending = create('codex:gpt-test');
      await finish();
      await assert.rejects(pending, { status: 409 });
      assert.equal((await call<{ threads: ChatThread[] }>('get /api/chat')).threads.length, 0);
    });
    await ctx.test('finish in the dispatch gap cancels all project queues', async () => {
      const t = await create('codex:gpt-test');
      await send(t.id);
      for (let i = 0; i < 200 && (await read(t.id)).status === 'running'; i++) await delay(40);
      assert.equal((await read(t.id)).status, 'idle');
      assert.equal((await read(t.id)).queue.length, 1);
      const other = await create();
      assert.equal(other.model, 'claude:sonnet');
      await send(other.id);
      await finish();
      await delay(550);
      for (const id of [t.id, other.id]) {
        const state = await read(id);
        assert.equal(state.queue.length, 0);
        assert.equal(state.status, 'idle');
        assert.equal(state.messages.filter(m => m.role === 'user').length, 1);
      }
      const finished = async () => (await call<{ projects: ChatProject[] }>('get /api/chat')).projects.find(x => x.id === p.id)?.finishedAt;
      assert.ok(await finished());
      await assert.rejects(send(t.id, 'codex:unavailable'), { status: 400 });
      assert.ok(await finished());
      await send(t.id);
      assert.equal((await read(t.id)).model, 'codex:gpt-test');
      assert.equal(await finished(), undefined);
      await assert.rejects(send(t.id, 'codex:unavailable'), { status: 400 });
      assert.equal((await read(t.id)).queue.length, 0);
    });
  } finally { control.stopAll(); }
});
