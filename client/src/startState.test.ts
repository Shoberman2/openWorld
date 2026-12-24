import assert from 'node:assert/strict';
import test from 'node:test';
import { StartState } from './startState.ts';

const opening = () => { const s = new StartState(); s.show(); return s; };

test('a city that opens takes the loading screen away once', () => {
  const s = opening();
  assert.ok(s.up);
  assert.equal(s.done(), true);
  assert.equal(s.phase, 'away');
  assert.equal(s.done(), false);
});

test('a failure stays: neither finishing nor frames hide it', () => {
  const s = opening();
  assert.equal(s.fail(), true);
  assert.equal(s.done(), false);
  assert.equal(s.drawn(), false);
  assert.equal(s.lost(), false);
  assert.equal(s.phase, 'failed');
});

test('a picture lost for good during the start is still said after the start has finished', () => {
  const s = opening();
  assert.equal(s.lost(), true);
  assert.equal(s.done(), false);
  assert.equal(s.phase, 'lost');
  // Back after all: the start had finished, so the city is what is under it.
  assert.equal(s.drawn(), true);
  assert.equal(s.phase, 'away');
});

test('a picture that comes back during the start goes on with the start', () => {
  const s = opening();
  s.lost();
  s.drawn();
  assert.equal(s.phase, 'loading');
  assert.equal(s.done(), true);
});

test('a picture lost in the city covers it until whole frames are drawn', () => {
  const s = opening();
  s.done();
  assert.equal(s.fail(), false, 'an error in an open city does not cover it');
  assert.equal(s.lost(), true);
  assert.equal(s.fail(), false);
  assert.equal(s.done(), false);
  assert.equal(s.drawn(), true);
  assert.equal(s.up, false);
});

test('a question waits for its answer, also over a lost picture', () => {
  const s = opening();
  assert.equal(s.ask(), true);
  assert.equal(s.done(), false);
  s.lost();
  s.drawn();
  assert.equal(s.phase, 'asking');
  s.answered();
  assert.equal(s.done(), true);
});

test('a question that comes up while the picture is lost is asked when it is back', () => {
  const s = opening();
  s.lost();
  assert.equal(s.ask(), false);
  s.drawn();
  assert.equal(s.phase, 'asking');
});

test('an error during the start that also lost the picture is a failure', () => {
  const s = opening();
  s.lost();
  assert.equal(s.fail(), true);
  assert.equal(s.drawn(), false);
});
