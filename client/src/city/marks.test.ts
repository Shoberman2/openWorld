// What a building says of its project, in letters.
import assert from 'node:assert/strict';
import test from 'node:test';
import { skip } from '../page-fixture.ts';

test('the sign on a building has the name of its business only where the building goes with it', { skip }, async () => {
  const { projectInitials, signName } = await import('./marks.ts');
  // (Private work is hidden: a folder of this computer and a business leave the city, and the building of a repo stays.)
  assert.equal(signName({ name: 'bread-folder', called: 'Bakery', localideProject: 'p1' }), 'Bakery');
  assert.equal(signName({ name: 'Bakery (main)', called: 'Bakery', business: 'bakery' }), 'Bakery');
  assert.equal(signName({ name: 'bread-site', called: 'Bakery' }), 'bread-site');
  assert.equal(signName({ name: 'bread-folder', localideProject: 'p1' }), 'bread-folder');
  assert.deepEqual(['Bakery', 'bread-site', 'TravelSite'].map(projectInitials), ['BA', 'BS', 'TS']);
});
