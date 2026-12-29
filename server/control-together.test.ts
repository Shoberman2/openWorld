import assert from 'node:assert/strict';
import test from 'node:test';
import { goesOn, together } from './control-together.ts';

test('asked twice while it is under way it is done once, and called off only when nobody wants it any more', async () => {
  const once = together<string>(); let times = 0, go = () => {}, first = '', second = '';
  const act = async (off: () => string) => { times++; await new Promise<void>((done) => { go = done; }); return off() || 'done'; };
  let both = [once('a', () => first, act), once('a', () => second, act)]; first = 'Stopped.'; go();
  assert.deepEqual([await Promise.all(both), times], [['done', 'done'], 1]);
  both = [once('a', () => first, act), once('a', () => second, act)]; second = 'Hidden.'; go();
  assert.deepEqual([await Promise.all(both), times], [['Stopped.', 'Stopped.'], 2]);
  // Another one is another, and one that failed is not in the way of the next.
  const other = once('b', goesOn, act); go(); assert.equal(await other, 'done');
  await assert.rejects(once('c', goesOn, async () => { throw new Error('no'); })); const next = once('c', goesOn, act); go(); assert.equal(await next, 'done');
});
