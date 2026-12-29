import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { test } from 'node:test';
import { localideStore } from './localide.ts';

// scripts/test.mjs promises this. Run the tests with `npm test`, not file by file with your own settings.
test('tests see an empty home and none of this computer\'s settings', () => {
  assert.match(homedir(), /openworld-test-/);
  assert.ok(localideStore().startsWith(homedir()) && !existsSync(localideStore()));
  const pointsElsewhere = Object.keys(process.env).filter((name) => /(_HOME|_DIR|_DB|_TOKEN|_KEY)$/.test(name));
  assert.deepEqual(pointsElsewhere, []);
});
