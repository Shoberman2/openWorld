import assert from 'node:assert/strict';
import { appendFileSync, chmodSync, cpSync, mkdirSync, mkdtempSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { after, test } from 'node:test';

const root = mkdtempSync(join(tmpdir(), 'ow-grok-')), before = process.env.GROK_HOME;
after(() => { if (before === undefined) delete process.env.GROK_HOME; else process.env.GROK_HOME = before; rmSync(root, { recursive: true, force: true }); });
process.env.GROK_HOME = root;
// A stand-in for ps: this process, which stands in for a window of Grok, began long ago.
const path = process.env.PATH; mkdirSync(join(root, 'bin')); writeFileSync(join(root, 'bin', 'ps'), `#!/bin/sh\necho "${process.pid} Thu Jan  1 00:00:00 2026"\n`); chmodSync(join(root, 'bin', 'ps'), 0o755);
process.env.PATH = `${join(root, 'bin')}${delimiter}${path}`; after(() => { process.env.PATH = path; });
const { grokSessions, grokWords } = await import('./local-sessions-grok.ts');

const ID = '01a2a6bc-83cc-7961-9296-f148c9ab10d9', at = (file: string) => join(root, 'sessions', '%2Fw%2Fharbor', ID, file), ago = (seconds: number) => new Date(Date.now() - seconds * 1000).toISOString();
mkdirSync(at('.'), { recursive: true });
writeFileSync(at('summary.json'), JSON.stringify({ info: { id: ID, cwd: '/w/harbor' }, generated_title: 'Name a boat', created_at: ago(600), current_model_id: 'grok-4.7' }));
const events = (...rows: object[]) => writeFileSync(at('events.jsonl'), rows.map((r) => `${JSON.stringify(r)}\n`).join('')), add = (...rows: object[]) => appendFileSync(at('events.jsonl'), rows.map((r) => `${JSON.stringify(r)}\n`).join(''));
const said = (...rows: object[]) => writeFileSync(at('chat_history.jsonl'), rows.map((r) => `${JSON.stringify(r)}\n`).join(''));
const event = (type: string, seconds: number, more: object = {}) => ({ ts: ago(seconds), type, ...more }), asks = (seconds: number, tool = 'run_terminal_command') => event('permission_requested', seconds, { tool_name: tool }), allowed = (seconds: number, tool = 'run_terminal_command') => event('permission_resolved', seconds, { tool_name: tool, decision: 'allow', wait_ms: 0 });
const now = async () => { const { found: [s], broken } = await grokSessions(Date.now() - 86_400_000); assert.deepEqual(broken, []); return s && [s.status, s.doing]; };

// As Grok Build 1.0.116 writes them.
test('a session says that it waits for leave, for an answer, that it works, and how it ended', async () => {
  said({ type: 'user', content: [{ type: 'text', text: '<user_query>\nName a boat\n</user_query>' }] }, { type: 'assistant', content: '', tool_calls: [{ id: 'c', name: 'run_terminal_command', arguments: '{"command":"npm test"}' }] });
  events(event('turn_started', 60), event('loop_started', 60), event('phase_changed', 59, { phase: 'streaming_text' }), event('tool_started', 40, { tool_name: 'run_terminal_command' }), event('phase_changed', 40, { phase: 'permission_prompt' }), asks(40));
  assert.deepEqual(await now(), ['waiting', undefined]);
  add(allowed(1), event('phase_changed', 1, { phase: 'tool_execution' }));
  assert.deepEqual(await now(), ['running', 'Running the tests']);
  // Two at a time: one was given leave, and the other still waits. What settles comes before what it settles, from the end back.
  add(asks(30, 'web_fetch'), asks(30), allowed(20));
  assert.equal((await now())[0], 'waiting');
  add(allowed(1, 'web_fetch'));
  assert.equal((await now())[0], 'running');
  // It has just asked: in auto-review it answers that itself in some seconds.
  add(asks(2)); assert.equal((await now())[0], 'running'); add(allowed(1));
  // A question of its own, and a plan.
  for (const tool of ['ask_user_question', 'exit_plan_mode']) {
    add(event('tool_started', 30, { tool_name: tool })); assert.equal((await now())[0], 'waiting', tool);
    add(event('tool_completed', 1, { tool_name: tool, outcome: 'success' })); assert.equal((await now())[0], 'running', tool);
  }
  // Over, in one of three ways. What was asked before that is over too.
  add(asks(20), event('turn_ended', 1, { outcome: 'cancelled' })); assert.deepEqual(await now(), ['idle', undefined]);
  add(event('turn_started', 1)); assert.equal((await now())[0], 'running');
  add(event('turn_ended', 1, { outcome: 'error' })); assert.deepEqual(await now(), ['failed', undefined]);
  add(event('turn_started', 1), event('turn_ended', 1, { outcome: 'completed' })); assert.deepEqual(await now(), ['idle', undefined]);
});

test('a file that was put in the place of another is read anew, also when it is as long and as old', async () => {
  const long = (...rows: object[]) => rows.map((r) => `${JSON.stringify(r).padEnd(300)}\n`).join(''), then = new Date(Date.now() - 5000), write = (file: string, text: string) => { writeFileSync(at(`${file}.new`), text); utimesSync(at(`${file}.new`), then, then); renameSync(at(`${file}.new`), at(file)); };
  const uses = (name: string, args: string) => long({ type: 'user', content: 'Go' }, { type: 'assistant', content: '', tool_calls: [{ name, arguments: args }] });
  write('chat_history.jsonl', uses('run_terminal_command', '{"command":"npm test"}')); write('events.jsonl', long(event('turn_started', 60), asks(40)));
  const size = statSync(at('events.jsonl')).size;
  assert.equal((await now())[0], 'waiting');
  write('events.jsonl', long(event('turn_started', 60), event('loop_started', 40))); assert.deepEqual(await now(), ['running', 'Running the tests']);
  write('chat_history.jsonl', uses('run_terminal_command', '{"command":"git push"}')); assert.deepEqual(await now(), ['running', 'Pushing the changes']);
  write('events.jsonl', long(event('turn_started', 60), event('turn_ended', 40, { outcome: 'error' }))); assert.deepEqual(await now(), ['failed', undefined]);
  // Written over in its place.
  writeFileSync(at('events.jsonl'), long(event('turn_started', 60), event('turn_ended', 40, { outcome: 'completed' }))); assert.deepEqual(await now(), ['idle', undefined]);
  assert.equal(statSync(at('events.jsonl')).size, size);
});

test('one that was cut off is not at work for ever, and one that waits is while its window is there', async () => {
  const old = new Date(Date.now() - 40 * 60_000), age = () => { for (const file of ['events.jsonl', 'chat_history.jsonl']) utimesSync(at(file), old, old); };
  events(event('turn_started', 2500)); age();
  assert.equal((await now())[0], 'idle');
  events(event('turn_started', 2500), asks(2450)); age();
  assert.equal((await now())[0], 'idle');
  // (This process stands in for its window.)
  writeFileSync(join(root, 'active_sessions.json'), JSON.stringify([{ session_id: ID, pid: process.pid, cwd: '/w/harbor', opened_at: ago(2600) }]));
  assert.equal((await now())[0], 'waiting');
  assert.equal((await grokSessions(0)).found[0].pid, process.pid);
  writeFileSync(join(root, 'active_sessions.json'), '[{"session_id":');
  assert.equal((await now())[0], 'idle');
});

test('what was said is yours and its own, and not what the app added', async () => {
  said({ type: 'system', content: 'rules' }, { type: 'user', synthetic_reason: 'system_reminder', content: [{ type: 'text', text: 'added by the app' }] }, { type: 'user', content: [{ type: 'text', text: '<user_query>\nName a boat\n</user_query>' }] },
    { type: 'reasoning', summary: 'hm' }, { type: 'assistant', content: '', tool_calls: [{ name: 'grep' }] }, { type: 'tool_result', content: 'files' }, { type: 'assistant', content: 'Boaty.' });
  assert.deepEqual(await grokWords(ID, 5), [{ from: 'you', text: 'Name a boat', at: null }, { from: 'agent', text: 'Boaty.', at: null }]);
  assert.deepEqual((await grokWords(ID, 1)).map((s) => s.text), ['Boaty.']);
  assert.deepEqual([await grokWords('../../x', 5), await grokWords('00000000-0000-4000-8000-000000000000', 5)], [[], []]);
});

test('a very long turn goes on, and a window whose number another program has now keeps nothing waiting', async (ctx) => {
  const real = performance.now.bind(performance); ctx.mock.method(performance, 'now', () => real() + 60_000);
  events(event('turn_ended', 900, { outcome: 'completed' }), event('turn_started', 800)); const much = `${JSON.stringify({ type: 'streaming', text: 'x'.repeat(1_000_000) })}\n`; for (let i = 0; i < 33; i++) appendFileSync(at('events.jsonl'), much);
  assert.equal((await now())[0], 'running');
  // Silent for long: nothing says that it is over, and nothing that it was cut off.
  const then = new Date(Date.now() - 40 * 60_000), how = async () => { const [s] = (await grokSessions(0)).found; return [s.status, s.unended, s.cut]; }; for (const file of ['events.jsonl', 'chat_history.jsonl']) utimesSync(at(file), then, then); assert.deepEqual(await how(), ['idle', true, undefined]);
  add(event('turn_ended', 1, { outcome: 'error' })); assert.equal((await now())[0], 'failed');
  if (process.platform === 'win32') return;
  const old = new Date(Date.now() - 40 * 60_000), window = (more: object) => writeFileSync(join(root, 'active_sessions.json'), JSON.stringify([{ session_id: ID, pid: process.pid, cwd: '/w/harbor', opened_at: ago(2600), ...more }]));
  events(event('turn_started', 2500), asks(2450)); for (const file of ['events.jsonl', 'chat_history.jsonl']) utimesSync(at(file), old, old);
  window({}); assert.equal((await now())[0], 'waiting');
  window({ pid_start: Date.parse('2025-12-01T00:00:00Z') * 1000 }); assert.deepEqual([(await now())[0], (await grokSessions(0)).found[0].pid], ['idle', undefined]);
});

test('one that counts as over only because it is silent, or that says nothing of its turns, says so, and Grok says which sessions a process has', async () => {
  const old = new Date(Date.now() - 40 * 60_000), age = () => { for (const file of ['events.jsonl', 'chat_history.jsonl']) utimesSync(at(file), old, old); }, unended = async () => { const { found: [s] } = await grokSessions(0); return [s.status, s.unended]; };
  rmSync(join(root, 'active_sessions.json'), { force: true }); const { grokIn } = await import('./local-sessions-grok.ts');
  said({ type: 'user', content: 'Go' }); events(event('turn_started', 2500)); assert.deepEqual(await unended(), ['running', undefined]); age(); assert.deepEqual(await unended(), ['idle', true]);
  events(event('turn_started', 2500), asks(2450)); age(); assert.deepEqual(await unended(), ['idle', true]);
  // Half a last line, in the one file or the other: what comes after the end is not known.
  const over = [event('turn_started', 2500), event('turn_ended', 2400, { outcome: 'completed' })];
  events(...over); assert.deepEqual(await unended(), ['idle', undefined]); appendFileSync(at('events.jsonl'), '{"ts":"2026'); assert.deepEqual(await unended(), ['idle', true]);
  events(...over); appendFileSync(at('chat_history.jsonl'), '{"type":"us'); assert.deepEqual(await unended(), ['idle', true]); said({ type: 'user', content: 'Go' }); assert.deepEqual(await unended(), ['idle', undefined]);
  const cut = async () => (await grokSessions(Date.now() - 86_400_000)).found[0].cut; assert.equal(await cut(), undefined); events(event('turn_started', 2500)); age(); assert.equal(await cut(), true);
  for (const outcome of ['completed', 'cancelled']) { events(event('turn_started', 2500), event('turn_ended', 2400, { outcome })); assert.deepEqual(await unended(), ['idle', undefined]); assert.equal(await cut(), outcome === 'cancelled' ? true : undefined); }
  // Nothing was asked yet, and something was, in a version that writes down no turns.
  events(event('session_opened', 9)); said({ type: 'system', content: 'rules' }, { type: 'user', synthetic_reason: 'x', content: 'added' }); assert.deepEqual(await unended(), ['idle', undefined]);
  said({ type: 'system', content: 'rules' }, { type: 'user', content: 'Go' }); assert.deepEqual(await unended(), ['idle', true]);
  writeFileSync(join(root, 'active_sessions.json'), JSON.stringify([{ session_id: ID, pid: process.pid, opened_at: ago(60) }])); assert.deepEqual([await grokIn([process.pid]), await grokIn([1])], [[ID], []]);
});

test('a folder with the summary of another session is not that session', async () => {
  const copy = '01a2a6bc-83cc-7961-9296-f148c9ab10d0', own = join(root, 'sessions', '%2Fw%2Fharbor', copy); events(event('turn_started', 5)); said({ type: 'user', content: 'Go' }); cpSync(at('.'), own, { recursive: true });
  const { found, broken } = await grokSessions(0); assert.deepEqual([found.map((s) => s.id), broken], [[ID], []]); rmSync(own, { recursive: true });
});
