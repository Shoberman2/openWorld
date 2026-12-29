import assert from 'node:assert/strict';
import test from 'node:test';
import type { IncomingMessage } from 'node:http';
import type { ServerMsg } from '../shared/types.ts';
import { noteSocket, sendAll } from './live.ts';

test('the folders of this computer are sent to pages on this computer only: others hear whether they are hidden', () => {
  const first = { type: 'chat:projects' as const, projects: [{ id: 'b', name: 'hunter2-first', dir: '/home/sam/hunter2-first' }], hidden: true };
  const page = (from: string | null | undefined) => {
    const got: ServerMsg[] = [], client = { readyState: 1 as const, send: (data: unknown) => { got.push(JSON.parse(String(data))); }, got };
    if (from !== null) noteSocket(client, { socket: { remoteAddress: from } } as IncomingMessage, first);
    return client;
  };
  // Here, here, a headset, one that is already gone, and one nobody noted.
  const pages = [page('127.0.0.1'), page('::1'), page('192.168.1.20'), page(undefined), page(null)];
  const none = { type: 'chat:projects', projects: [] }, mine = { type: 'chat:projects' as const, projects: [{ id: 'a', name: 'hunter2', dir: '/home/sam/hunter2' }], hidden: false };
  // Everybody is told as soon as it connects, and whoever is not here only whether they are hidden.
  assert.deepEqual(pages.map((p) => p.got), [[first], [first], [{ ...none, hidden: true }], [{ ...none, hidden: true }], []]);
  for (const p of pages) p.got.length = 0;
  sendAll(pages as never, mine);
  sendAll(pages as never, { type: 'team:event', kind: 'join', id: 'a', name: 'A' } as ServerMsg);
  assert.deepEqual(pages.map((p) => p.got.length), [2, 2, 2, 2, 2]);
  assert.deepEqual(pages.map((p) => p.got[0]), [mine, mine, ...Array(3).fill({ ...none, hidden: false })]);
  // Nobody else can talk to the bot, so nobody else hears of that.
  sendAll(pages as never, { type: 'bot:changed' });
  assert.deepEqual(pages.map((p) => p.got.length), [3, 3, 2, 2, 2]);
  // And nobody else sees what Operations does here.
  sendAll(pages as never, { type: 'studio:changed' });
  assert.deepEqual(pages.map((p) => p.got.length), [4, 4, 2, 2, 2]);
});
