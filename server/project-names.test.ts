// Names somebody wrote down for projects whose folder or repository is called something else.
import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { projectNames } from './project-names.ts';

test('a project is called what was written down for its folder, and has the repository named there', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'ow-names-')), file = join(dir, 'project-names.json');
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  assert.equal(projectNames(file).size, 0, 'nobody has to have that file');
  writeFileSync(file, JSON.stringify({ 'harbor-app': 'Harbor App', travel: { name: 'Travel Site', repo: 'travel-web' }, Bakery: { repo: 'bread' }, empty: '  ', odd: 7, none: null }));
  assert.deepEqual([...projectNames(file)], [['harborapp', { name: 'Harbor App' }], ['travel', { name: 'Travel Site', repo: 'travel-web' }], ['bakery', { repo: 'bread' }], ['travelsite', { repo: 'travel-web' }]]);
  // Written again, it is read again. What is no list of names says nothing, and that is said once.
  const told = t.mock.method(console, 'warn', () => {}), bads = ['[1, 2]', '"x"', '{ not', 'null', `{ "a": "${'x'.repeat(1e6)}" }`];
  for (const [i, bad] of bads.entries()) { writeFileSync(file, bad); utimesSync(file, 100 + i, 100 + i); for (let k = 0; k < 3; k++) assert.equal(projectNames(file).size, 0, bad.slice(0, 20)); }
  assert.equal(told.mock.callCount(), bads.length);
  writeFileSync(file, JSON.stringify({ travel: 'Travels' })); utimesSync(file, 200, 200);
  assert.deepEqual(projectNames(file).get('travel'), { name: 'Travels' });
  // One that may not be read right now is what it was, that is said once as well, and it is read as soon as it can be.
  if (process.platform === 'win32' || process.getuid?.() === 0) return;
  writeFileSync(file, JSON.stringify({ travel: 'Trips' })); utimesSync(file, 300, 300); chmodSync(file, 0);
  for (let k = 0; k < 3; k++) assert.deepEqual(projectNames(file).get('travel'), { name: 'Travels' });
  assert.equal(told.mock.callCount(), bads.length + 1);
  chmodSync(file, 0o600);
  assert.deepEqual(projectNames(file).get('travel'), { name: 'Trips' });
  // The same where its folder may not be entered.
  chmodSync(dir, 0);
  for (let k = 0; k < 3; k++) assert.deepEqual(projectNames(file).get('travel'), { name: 'Trips' });
  assert.equal(told.mock.callCount(), bads.length + 2);
  chmodSync(dir, 0o700); rmSync(file);
  assert.equal(projectNames(file).size, 0);
});
