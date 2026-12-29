// Which building a project of a session belongs to: by its name, or by the repository its owner wrote down for it.
import assert from 'node:assert/strict';
import test from 'node:test';
import '../page-fixture.ts';

test('a project is the repository of its name, else the one that was written down for it, else itself', async () => {
  const { projectKey } = await import('./activity.ts'), repos = [{ name: 'harbor-web' }, { name: 'Travel-Site' }, { name: 'bakery' }];
  assert.equal(projectKey({ name: 'travel site' }, repos), 'Travel-Site');
  assert.equal(projectKey({ name: 'Harbor App' }, repos), 'Harbor App');
  assert.equal(projectKey({ name: 'Harbor App', repo: 'harbor-web' }, repos), 'harbor-web');
  assert.equal(projectKey({ name: 'Harbor App', repo: 'somewhere-else' }, repos), 'Harbor App');
  assert.equal(projectKey({ name: 'Bakery', repo: 'harbor-web' }, repos), 'harbor-web', 'what was written down goes before a repository that only has the same name');
});
