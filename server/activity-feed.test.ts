import assert from 'node:assert/strict';
import test from 'node:test';

test('work hidden while it is being read is not given out', async (ctx) => {
  const before = process.env.OPENWORLD_LOCAL_SESSIONS;
  process.env.OPENWORLD_LOCAL_SESSIONS = '0';
  ctx.after(() => { if (before === undefined) delete process.env.OPENWORLD_LOCAL_SESSIONS; else process.env.OPENWORLD_LOCAL_SESSIONS = before; });
  const { activityFeed } = await import('./activity-feed.ts');
  const activity = { projects: [{ id: 'p', name: 'Shop' }], active: [], recent: [], inbox: [] };
  let shown = true, reads = 0;
  assert.equal((await activityFeed(() => shown, false, async () => activity)).available, true);
  assert.deepEqual(await activityFeed(() => shown, true, async () => { shown = false; return activity; }), { available: false });
  assert.deepEqual(await activityFeed(() => shown, true, async () => { reads++; return activity; }), { available: false });
  assert.equal(reads, 0);
  await assert.rejects(activityFeed(() => true, true, async () => { throw new Error('locked'); }));
});

test('the city is never given a title, a question, a command or a prompt', async (ctx) => {
  const before = process.env.OPENWORLD_LOCAL_SESSIONS;
  process.env.OPENWORLD_LOCAL_SESSIONS = '0';
  ctx.after(() => { if (before === undefined) delete process.env.OPENWORLD_LOCAL_SESSIONS; else process.env.OPENWORLD_LOCAL_SESSIONS = before; });
  const { activityFeed } = await import('./activity-feed.ts');
  // (With a field no page needs: what the city gets is named field by field.)
  const run = { id: 'r', threadId: 't', controlRunId: 'r', href: 'sshcode://threads/sample0001/t', residentId: 'x', projectId: 'p', title: 'hunter2 title', doing: 'Editing hunter2.ts', provider: 'Codex', model: 'm', status: 'waiting', finishedAt: null };
  const activity = { projects: [{ id: 'p', name: 'Shop' }], active: [run], recent: [{ ...run, id: 'q', doing: undefined, later: 'hunter2' }],
    inbox: [{ id: 'i', threadId: 't', projectId: 'p', kind: 'approval' as const, title: 'hunter2 title', createdAt: 'now', prompt: 'hunter2', decisions: ['accept' as const], href: null, questions: [{ id: 'a', text: 'hunter2?', choices: ['hunter2'], freeText: true }] }] };
  for (const fresh of [false, true]) {
    const feed = await activityFeed(() => true, fresh, async () => activity);
    assert.doesNotMatch(JSON.stringify(feed), /hunter2/);
    // What the city works with is all there: who, where, how it stands, the way back, and that somebody waits.
    const { title, doing, controlRunId, ...rest } = run;
    assert.deepEqual(JSON.parse(JSON.stringify(feed.activity!.active)), [{ ...rest, title: 'Codex session', doing: 'Editing the files' }]);
    assert.deepEqual(feed.activity!.inbox, [{ id: 'i', threadId: 't', projectId: 'p', kind: 'approval' }]);
  }
});
