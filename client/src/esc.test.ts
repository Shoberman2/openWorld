// What is said about something that did not work.
import assert from 'node:assert/strict';
import test from 'node:test';
import { why } from './esc.ts';

test('a server that does not answer is said in plain words, and everything else as it is', () => {
  const GONE = 'OpenWorld did not answer. Try again.';
  // (In the words of Chrome, Safari, Firefox and Node, and one that took too long.)
  for (const words of ['Failed to fetch', 'Load failed', 'NetworkError when attempting to fetch resource.', 'fetch failed']) assert.equal(why(new TypeError(words)), GONE, words);
  assert.equal(why(Object.assign(new Error('The operation timed out.'), { name: 'TimeoutError' })), GONE);
  assert.equal(why(new Error('That folder is not there.')), 'That folder is not there.');
  assert.equal(why(new TypeError("Cannot read properties of undefined (reading 'x')")), "Cannot read properties of undefined (reading 'x')");
  assert.equal(why(null), '');
});
