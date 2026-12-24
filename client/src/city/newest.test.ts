import assert from 'node:assert/strict';
import test from 'node:test';
import { Newest } from './newest.ts';

test('a read from before hiding never counts, also when nothing was known yet', () => {
  for (const first of [null, 'sessions']) {
    let hidden = false;
    const reads = new Newest<string>(first, () => hidden);
    const slow = reads.ask();
    hidden = true;
    assert.equal(reads.take(null, reads.hide()), true);
    // It comes while hidden, and is not even heard by the click that asked for it.
    assert.equal(reads.take('late', slow), false);
    assert.equal(reads.heard('late', slow), null);
    // Asked for while hidden: whatever it says, nothing is known.
    const during = reads.ask();
    assert.equal(reads.take('leak', during), true);
    assert.equal(reads.value, null);
    // Shown again: the old one is still too old, a new one counts.
    hidden = false;
    assert.equal(reads.take('late', slow), false);
    assert.equal(reads.heard('late', slow), null);
    const next = reads.ask();
    assert.equal(reads.take('new', next), true);
    assert.deepEqual([reads.value, reads.heard('new', next), reads.current(next), reads.current(during)], ['new', 'new', true, false]);
  }
});

test('answers count in the order they were asked for', () => {
  const reads = new Newest<string>(null, () => false), a = reads.ask(), b = reads.ask();
  assert.deepEqual([reads.take('b', b), reads.take('a', a), reads.value], [true, false, 'b']);
  assert.equal(new Newest<string>('x', () => true).value, null);
});
