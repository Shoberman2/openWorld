import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { ChatMessage } from '../shared/types.ts';
import { projectFiles, rankProjectFiles, searchChats } from './chat-search.ts';

test('file ranking prefers filename prefixes, then filename and path matches', () => {
  const files = [
    { path: 'app/routes.ts', mtimeMs: 4 },
    { path: 'shared/myApp.ts', mtimeMs: 3 },
    { path: 'src/Application.ts', mtimeMs: 2 },
    { path: 'docs/README.md', mtimeMs: 1 },
  ];
  assert.deepEqual(rankProjectFiles(files, 'APP'), ['src/Application.ts', 'shared/myApp.ts', 'app/routes.ts']);
  assert.deepEqual(rankProjectFiles(files, ''), files.map((file) => file.path));
  assert.deepEqual(rankProjectFiles(files, 'missing'), []);
  const many = Array.from({ length: 25 }, (_, i) => ({ path: `file-${i}`, mtimeMs: i }));
  assert.deepEqual(rankProjectFiles(many, ''), many.slice(5).reverse().map((file) => file.path));
});

test('the file walk skips ignored folders, symlinks, and folders deeper than six', async () => {
  const parent = await mkdtemp(join(tmpdir(), 'ow-chat-files-'));
  try {
    const root = join(parent, 'project');
    const six = 'one/two/three/four/five/six';
    const ignored = ['.git', 'node_modules', 'dist', 'build', '.next', 'target', '.venv', 'venv',
      '__pycache__', '.cache', 'Pods', 'DerivedData', '.hidden', `${six}/seven`];
    await mkdir(join(root, six), { recursive: true });
    for (const folder of ignored) {
      await mkdir(join(root, folder), { recursive: true });
      await writeFile(join(root, folder, 'excluded.txt'), '');
    }
    await writeFile(join(root, six, 'inside.txt'), '');
    await writeFile(join(parent, 'outside.txt'), '');
    await symlink(parent, join(root, 'outside-folder'));
    await symlink(join(parent, 'outside.txt'), join(root, 'outside-file.txt'));

    const [inside, all] = await Promise.all([projectFiles(root, root, 'inside'), projectFiles(root, root, '')]);
    assert.deepEqual(inside, [`${six}/inside.txt`]);
    assert.deepEqual(all, inside);
    await writeFile(join(root, 'after-cache.txt'), '');
    assert.deepEqual(await projectFiles(root, root, 'after-cache'), []);
    assert.deepEqual(await projectFiles('missing', join(parent, 'missing'), ''), []);
    assert.deepEqual(await projectFiles('linked', join(root, 'outside-folder'), ''), []);
    assert.deepEqual(await projectFiles('general', null, ''), []);
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});

function message(id: string, ts: number, text: string): ChatMessage {
  return { id, ts, role: 'user', parts: [{ t: 'text', text }] };
}

test('chat search puts literal title matches first and orders message hits by time across chats', () => {
  const threads = [
    { id: 'one', title: 'One', updatedAt: '2026-01-02', messages: [
      message('old', 1, 'Read [A] later'),
      { id: 'tool', ts: 4, role: 'assistant' as const, parts: [{ t: 'tool' as const, state: 'ok' as const, label: '[a]' }] },
    ] },
    { id: 'two', title: 'Two [a]', updatedAt: '2026-01-01', messages: [
      message('middle', 2, '[a]'),
      message('new', 3, `${'x'.repeat(180)}\nPick [A]\tthen finish ${'y'.repeat(180)}`),
    ] },
  ];
  assert.deepEqual(searchChats(threads, 'a'), []);
  assert.deepEqual(searchChats(threads, 'a.'), []);
  const hits = searchChats(threads, ' [a] ');
  assert.deepEqual(hits.map((hit) => [hit.threadId, hit.messageId]), [
    ['two', undefined], ['two', 'new'], ['two', 'middle'], ['one', 'old'],
  ]);
  assert.equal(hits[1].role, 'user');
  assert.equal(hits[1].snippet?.length, 140);
  assert.match(hits[1].snippet!, /Pick \[A\] then finish/);
  assert.doesNotMatch(hits[1].snippet!, /[\n\t]/);
});

test('chat search scans at most 4000 messages and returns at most 30 hits', () => {
  const older = { id: 'old', title: 'Old', updatedAt: '', messages: [message('first', 0, 'match')] };
  const newer = { id: 'new', title: 'New', updatedAt: '', messages: Array.from({ length: 4000 }, (_, i) => message(String(i), i + 1, 'other')) };
  assert.deepEqual(searchChats([older, newer], 'match'), []);
  assert.equal(searchChats([older, newer], 'other').length, 30);
  assert.equal(searchChats([older, newer], 'other')[0].messageId, '3999');
});
