import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ChatMessage } from '../../../shared/types.ts';
import { available, lastRequest } from './buildingDrop.ts';

test('a handoff only takes the latest user request, never tool output or earlier context', () => {
  const messages = [
    { role: 'user', parts: [{ t: 'text', text: 'private context' }] },
    { role: 'assistant', parts: [{ t: 'text', text: 'answer' }] },
    { role: 'user', parts: [{ t: 'text', text: 'Review the changes' }, { t: 'text', text: 'in this project.' }] },
    { role: 'assistant', parts: [{ t: 'tool', text: 'unrelated' }] },
  ] as ChatMessage[];
  assert.equal(lastRequest(messages), 'Review the changes\n\nin this project.');
  assert.equal(lastRequest([]), '');
  assert.equal(messages[0].role, 'user');
});

test('only active projects can accept a task from the map', () => {
  const p = { id: 'a', name: 'A', dir: '/work/a' };
  assert.equal(available(p), true);
  assert.equal(available({ ...p, missing: true }), false);
  assert.equal(available({ ...p, finishedAt: '2026-12-11' }), false);
  assert.equal(available({ ...p, id: 'general' }), false);
});
