import assert from 'node:assert/strict';
import test from 'node:test';
import type { LocalIdeRun } from '../../../shared/types.ts';
import type { Source } from '../../../shared/work.ts';
import { SourceReturn, judge, type FreshFeed } from './sourceReturn.ts';

const A = '8a02819a-4187-49d2-bd92-b18cdad839c7', B = '09852d70-9b77-4c38-b446-be37cad856e8';
const run = (over: Partial<LocalIdeRun>): LocalIdeRun => ({ id: 'r', residentId: 'w', projectId: 'p1', title: '', provider: 'Codex', model: null, status: 'running', finishedAt: null, ...over });
const thread = run({ threadId: A, href: `localide://threads/sample0001/${A}` }), claude = run({ sessionId: `claude:${A}`, provider: 'Claude Code' }), codex = run({ sessionId: `codex:${A}`, provider: 'Codex desktop' }), t3 = run({ sessionId: `t3code:${A}`, href: `t3code://threads/sample0001/${A}` });
const feed = (...active: LocalIdeRun[]): FreshFeed => ({ activity: { projects: [], active, recent: [], inbox: [] }, unsure: [] });
const later = <T>() => { let give!: (v: T) => void, fail!: (e: Error) => void; const promise = new Promise<T>((yes, no) => { give = yes; fail = no; }); return { promise, give, fail }; };

test('a session still there is used by its own way back, also after another turn', async () => {
  for (const shown of [thread, claude, codex, t3]) {
    const used: Source[] = [], back = new SourceReturn(async () => feed({ ...shown, id: 'next turn', status: 'waiting', doing: 'Reading x' }));
    assert.equal(await back.run(shown, '1', () => true, (s) => { used.push(s); }), 'done');
    assert.equal(used.length, 1);
    assert.ok(used[0].open || used[0].id);
  }
});

test('hidden, closed, unread or no longer the same: nothing is used', async () => {
  const cases: [string, LocalIdeRun, () => Promise<FreshFeed>][] = [
    ['gone', claude, async () => ({ activity: null, unsure: [] })],
    ['gone', claude, async () => feed(codex, thread)],
    ['failed', claude, async () => { throw new Error('down'); }],
    ['failed', claude, async () => ({ ...feed(claude), unsure: ['claude'] })],
    ['failed', claude, async () => ({ activity: null, unsure: ['claude'] })],
    ['changed', thread, async () => feed({ ...thread, href: `localide://threads/sample0002/${A}` })],
    ['changed', thread, async () => feed({ ...thread, href: `localide://threads/sample0001/${B}` })],
    ['changed', thread, async () => feed({ ...thread, provider: 'Claude Code' })],
    ['changed', thread, async () => feed({ ...thread, projectId: 'p2' })],
    ['changed', codex, async () => feed({ ...codex, provider: 'Codex' })],
    // The same id in Local IDE is not this thread of T3 Code.
    ['gone', t3, async () => feed(thread)],
    ['failed', t3, async () => ({ ...feed(t3), unsure: ['t3code'] })],
    ['changed', t3, async () => feed({ ...t3, href: `t3code://threads/sample0002/${A}` })],
  ];
  for (const [why, shown, read] of cases) assert.equal(await new SourceReturn(read).run(shown, '1', () => true, () => assert.fail(why)), why);
  // An app that did not answer says nothing about the others.
  assert.equal(judge(codex, { ...feed(codex), unsure: ['claude'] }).ok, true);
  assert.equal(judge(thread, { ...feed(thread), unsure: ['claude'] }).ok, true);
});

test('each click reads for itself, after the click', async () => {
  let reads = 0, time = 0;
  const back = new SourceReturn(async () => { reads++; return feed(claude); }, () => time);
  await back.run(claude, '1', () => true, () => {});
  time += 5000;
  await back.run(claude, '1', () => true, () => {});
  assert.equal(reads, 2);
});

test('a double click follows once, while it is checked and just after', async () => {
  let used = 0, time = 0;
  const answer = later<FreshFeed>(), back = new SourceReturn(() => answer.promise, () => time), go = () => back.run(thread, '1', () => true, () => { used++; });
  const first = go();
  assert.equal(await go(), null);
  assert.equal(back.busy('1'), true);
  answer.give(feed(thread));
  assert.equal(await first, 'done');
  time += 300;
  assert.equal(await go(), null);
  assert.equal(used, 1);
  time += 1000;
  assert.equal(await go(), 'done');
});

test('closed and opened again, the first click is over and the second is its own', async () => {
  let visit = 1, used = '';
  const answers = [later<FreshFeed>(), later<FreshFeed>()], left = [...answers], back = new SourceReturn(() => left.shift()!.promise);
  const click = (at: number) => back.run(thread, String(at), () => visit === at, () => { used += at; });
  const first = click(1);
  visit = 3;
  const second = click(3);
  answers[0].give(feed(thread));
  assert.equal(await first, 'left');
  assert.equal(back.busy('3'), true, 'the end of the first does not free the second');
  answers[1].give(feed(thread));
  assert.equal(await second, 'done');
  assert.equal(used, '3');
});

test('no answer in time is a failure, a late one does nothing, and it can be tried again', async () => {
  const slow = later<FreshFeed>(), back = new SourceReturn(() => slow.promise, Date.now, 20);
  assert.equal(await back.run(claude, '1', () => true, () => assert.fail()), 'failed');
  slow.give(feed(claude));
  await slow.promise;
  assert.equal(back.busy('1'), false);
});

test('an answer that a newer read has overtaken is not used', async () => {
  // Asked first, answered last: it still has the session as it was drawn.
  for (const over of [{ provider: 'Claude Code' }, { projectId: 'p2' }, { href: `localide://threads/sample0002/${A}` }]) {
    let newest: LocalIdeRun | undefined = thread;
    const answer = later<FreshFeed>(), back = new SourceReturn(() => answer.promise);
    const click = back.run(thread, '1', () => true, () => assert.fail('used'), () => newest);
    newest = { ...thread, ...over };
    answer.give(feed(thread));
    assert.equal(await click, 'changed', JSON.stringify(over));
    // Looked at again, it is the new one that is checked and used.
    const next = new SourceReturn(async () => feed(newest!)), used: Source[] = [];
    assert.equal(await next.run(newest, '2', () => true, (s) => { used.push(s); }, () => newest), 'done');
    assert.equal(used[0].open?.href, newest.href);
  }
  assert.equal(await new SourceReturn(async () => feed(thread)).run(thread, '1', () => true, () => assert.fail(), () => undefined), 'gone');
});

test('a double click is one click on one thing: another thing does not wait for it', async () => {
  const used: string[] = [], back = new SourceReturn(async (shown) => feed(shown), () => 0);
  const go = (run: LocalIdeRun, what: string) => back.run(run, what, () => true, () => { used.push(what); });
  assert.deepEqual(await Promise.all([go(thread, 'open'), go(thread, 'open'), go(codex, 'open codex'), go(thread, 'copy')]), ['done', null, 'done', 'done']);
  assert.equal(await go(thread, 'open'), null);
  assert.deepEqual(used.sort(), ['copy', 'open', 'open codex']);
});

test('a thread of Local IDE is not gone to while Local IDE itself could not be read', () => {
  assert.deepEqual(judge(thread, { ...feed(thread), unsure: ['localide'] }), { ok: false, why: 'failed' });
  assert.equal(judge(thread, { ...feed(thread), unsure: ['grok'] }).ok, true);
  assert.equal(judge(claude, { ...feed(claude), unsure: ['localide'] }).ok, true);
});

test('one session that could not be read says nothing about the others of its app', () => {
  const grok = (id: string) => run({ sessionId: `grok:${id}`, provider: 'Grok Build' });
  const both = { ...feed(grok('session-1'), grok('session-2')), unsure: ['grok:session-1'] };
  assert.deepEqual(judge(grok('session-1'), both), { ok: false, why: 'failed' });
  assert.equal(judge(grok('session-2'), both).ok, true);
});
