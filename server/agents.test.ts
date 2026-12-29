import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

test('runs an earlier version saved are read, a few fields of each, and never written', async (ctx) => {
  const home = mkdtempSync(join(tmpdir(), 'ow-runs-')), before = { ...process.env }, file = join(home, 'agents.json');
  ctx.after(() => { process.env = before; rmSync(home, { recursive: true, force: true }); });
  Object.assign(process.env, { HOME: home, USERPROFILE: home, OPENWORLD_HOME: home, OPENWORLD_NO_GITHUB: '1' });
  for (const key of ['OPENWORLD_LOCAL_SESSIONS', 'CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'GROK_HOME']) delete process.env[key];
  process.env.OPENWORLD_TERMINALS = '0';
  delete process.env.OPENWORLD_PUBLIC_ONLY;
  const { listAgents, savedRun } = await import('./agents.ts');
  const DAY = 86_400_000, now = Date.now(), at = (days: number) => new Date(now - days * DAY).toISOString();
  const run = (over: object = {}) => ({ id: 'ab12cd', repo: 'Calendar', name: 'Agent Nova', status: 'done', startedAt: at(1), endedAt: at(0.5), provider: 'codex', sessionId: '8a02819a-4187-49d2-bd92-b18cdad839c7', task: 'hunter2', question: 'hunter2?', summary: 'hunter2', branch: 'agent/hunter2', lastAction: 'hunter2', filesChanged: ['hunter2.ts'], ...over });

  assert.deepEqual(savedRun(run(), now), { id: 'ab12cd', repo: 'Calendar', name: 'Agent Nova', status: 'done', startedAt: at(1), endedAt: at(0.5), openAt: null, provider: 'codex', sessionId: '8a02819a-4187-49d2-bd92-b18cdad839c7', folder: null });
  // Whatever was at work ended with the version that ran it. A question is said to be waiting for a week.
  assert.deepEqual(['running', 'preparing', 'stopped', 'later', undefined].map((status) => savedRun(run({ status }), now)?.status), Array(5).fill('stopped'));
  assert.deepEqual([1, 6.9, 7.1, 300].map((days) => savedRun(run({ status: 'needs_input', startedAt: at(days) }), now)?.status), ['needs_input', 'needs_input', 'stopped', 'stopped']);
  // The oldest runs do not say which app they were.
  assert.equal(savedRun(run({ provider: undefined }), now)?.provider, 'claude');
  // What does not look as it should is left out, and none of it is shown.
  for (const bad of [null, 'x', {}, run({ id: '../x' }), run({ repo: 'a/b' }), run({ startedAt: 'never' })]) assert.equal(savedRun(bad, now), null);
  const odd = savedRun(run({ name: 'hunter2 <b>', sessionId: '--hunter2 x', repo: '..' }), now);
  assert.deepEqual([odd?.name, odd?.sessionId, odd?.folder], ['Agent', null, null]);
  assert.doesNotMatch(JSON.stringify([savedRun(run(), now), odd]), /hunter2/);

  // From the file: the latest first, with the folder while it is there.
  assert.deepEqual(listAgents(), []);
  mkdirSync(join(home, 'workspaces', 'Calendar-agents', 'ab12cd'), { recursive: true });
  writeFileSync(file, JSON.stringify([run(), run({ id: 'later', repo: 'Shop', startedAt: at(0.1), status: 'running' }), 'broken']));
  const was = [readFileSync(file, 'utf8'), statSync(file).mtimeMs];
  assert.deepEqual(listAgents().map((a) => [a.id, a.folder]), [['later', null], ['ab12cd', 'workspaces/Calendar-agents/ab12cd']]);
  assert.deepEqual(listAgents('calendar').map((a) => a.id), ['ab12cd']);
  // While private projects are hidden there are none, whichever project they are of.
  process.env.OPENWORLD_PUBLIC_ONLY = '1';
  assert.deepEqual(listAgents(), []);
  assert.deepEqual([readFileSync(file, 'utf8'), statSync(file).mtimeMs], was);
  delete process.env.OPENWORLD_PUBLIC_ONLY;

  // One that waits says since when that is known. What its session tells of the time after its question decides (session-turns.test.ts).
  const waiting = run({ status: 'needs_input', endedAt: null }), ask = (answered: boolean | null, said = 0) => savedRun(waiting, now, now - DAY, () => ({ answered, at: said }));
  assert.deepEqual([ask(false)?.status, ask(false)?.openAt, ask(false)?.endedAt], ['needs_input', new Date(now).toISOString(), null]);
  assert.deepEqual([ask(true)?.status, ask(true)?.openAt], ['stopped', null]);
  // Not to be seen: it waits, unless something was said in there after all of this was saved. A session that says when that was is believed, and one that shows the question too.
  assert.deepEqual([ask(null), ask(null, now - 2 * DAY), ask(null, now - DAY + 5_000), ask(null, now - DAY + 60_000), ask(false, now)].map((a) => a?.status), ['needs_input', 'needs_input', 'needs_input', 'stopped', 'needs_input']);
  // At work now it does not wait, whatever else is known. Where nothing else is known it is remembered of that run as it was saved, and not of another.
  const how = (seen: number, answered: boolean | null = null, over = {}, saved = now - DAY) => savedRun({ ...waiting, sessionId: 'session-at-work', ...over }, now, saved, () => ({ answered, at: 0 }), () => seen)?.status;
  assert.deepEqual([how(0), how(now - DAY + 5_000), how(now, false), how(0, false)], ['needs_input', 'needs_input', 'stopped', 'needs_input']);
  assert.deepEqual([how(now), how(0), how(0, null, {}, now), how(0, null, { question: 'Another?' }), how(0, null, { id: 'ffffff' }), how(0, false)], ['stopped', 'stopped', 'stopped', 'needs_input', 'needs_input', 'needs_input']);
});
