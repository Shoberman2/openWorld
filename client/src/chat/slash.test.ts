import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchSlash, rankCommands } from './slash.ts';

test('matches only a leading slash followed by letters before the caret', () => {
  assert.deepEqual(matchSlash('/', 1), { query: '' });
  assert.deepEqual(matchSlash('/MODEL later', 6), { query: 'model' });
  assert.deepEqual(matchSlash('/project', 4), { query: 'pro' });
  for (const text of ['', ' /plan', 'word /plan', '/search ', '/new\n', '/new2', '//new']) {
    assert.equal(matchSlash(text, text.length), null);
  }
  assert.equal(matchSlash('/new', 0), null);
});

test('ranks exact names, prefixes, substrings and descriptions in that order', () => {
  const commands = [
    { name: 'work', description: 'Use the plan' },
    { name: 'replan', description: '' },
    { name: 'plans', description: '' },
    { name: 'plan', description: '' },
    { name: 'new', description: '' },
  ];
  assert.deepEqual(rankCommands('PLAN', commands).map((c) => c.name), ['plan', 'plans', 'replan', 'work']);
  assert.deepEqual(rankCommands('', commands), commands);
  assert.deepEqual(rankCommands('missing', commands), []);
});
