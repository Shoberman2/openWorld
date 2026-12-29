import assert from 'node:assert/strict';
import test from 'node:test';
import type { LocalIdeActivity, LocalIdeRun } from '../../../shared/types.ts';
import { STANDING, standing } from '../../../shared/work.ts';
import { newsOf } from './news.ts';

// (An Local IDE thread, with requests in line: server/localide-queue.test.ts.)
const run = (id: string, status: string, more: Partial<LocalIdeRun> = {}): LocalIdeRun => ({
  id, sessionId: id, residentId: `resident ${id}`, projectId: 'shop', title: 'session', provider: 'Claude Code', model: null, status, startedAt: '2026-01-01T10:00:00.000Z',
  finishedAt: /^(completed|failed|cancelled)$/.test(status) ? '2026-01-01T11:00:00.000Z' : null, ...more,
});
const feed = (...runs: LocalIdeRun[]): LocalIdeActivity => ({ projects: [{ id: 'shop', name: 'Shop' }], active: runs.filter((r) => !r.finishedAt), recent: runs.filter((r) => r.finishedAt), inbox: [] });

test('a session of any app is told when it stops or stops to ask, once and by its own state', () => {
  const later = { startedAt: '2026-01-01T10:30:00.000Z' };
  const was = feed(run('claude:a', 'running'), run('codex:b', 'running'), run('grok:c', 'waiting'), run('t3code:d', 'running'), run('t3code:e', 'queued'), run('claude:f', 'running'), run('codex:g', 'running'), run('claude:h', 'completed'));
  const next = feed(run('claude:a', 'completed'), run('codex:b', 'waiting'), run('grok:c', 'running'), run('t3code:d', 'failed', later), run('t3code:e', 'running'), run('claude:f', 'running'), run('codex:g', 'cancelled', later), run('claude:h', 'completed'), run('claude:new', 'waiting'));
  assert.deepEqual(newsOf(was, next).map((r) => `${r.id}: ${STANDING[standing(r)]}`), ['codex:b: Needs you', 'claude:a: Finished', 't3code:d: Hit a problem', 'codex:g: Finished']);
  assert.deepEqual([newsOf(next, next), newsOf(was, was)], [[], []]);
});
