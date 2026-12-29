import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

test('an Local IDE agent at work says its latest step, never the command', async (ctx) => {
  const sqlite = await import('node:sqlite').catch(() => null);
  if (!sqlite) return ctx.skip('this Node has no SQLite');
  const dir = mkdtempSync(join(tmpdir(), 'openworld-steps-')), file = join(dir, 'statev2.sqlite');
  ctx.after(() => rmSync(dir, { recursive: true, force: true }));
  const db = new sqlite.DatabaseSync(file), now = new Date().toISOString();
  db.exec(`CREATE TABLE projection_projects (project_id TEXT, title TEXT, workspace_root TEXT, deleted_at TEXT);
    CREATE TABLE orchestration_v2_projection_threads (thread_id TEXT, title TEXT, project_id TEXT, payload_json TEXT, archived_at TEXT, deleted_at TEXT);
    CREATE TABLE orchestration_v2_projection_runs (run_id TEXT, thread_id TEXT, ordinal INT, provider TEXT, provider_instance_id TEXT, payload_json TEXT, requested_at TEXT, completed_at TEXT, status TEXT);
    CREATE TABLE orchestration_v2_projection_subagents (subagent_id TEXT, thread_id TEXT, child_thread_id TEXT, provider TEXT, provider_instance_id TEXT, payload_json TEXT, started_at TEXT, completed_at TEXT, status TEXT);
    CREATE TABLE orchestration_v2_projection_runtime_requests (runtime_request_id TEXT, thread_id TEXT, node_id TEXT, kind TEXT, status TEXT, created_at TEXT, resolved_at TEXT);
    CREATE TABLE orchestration_v2_projection_turn_items (turn_item_id TEXT, thread_id TEXT, run_id TEXT, node_id TEXT, ordinal INT, type TEXT, status TEXT, payload_json TEXT);
    INSERT INTO projection_projects VALUES ('p', 'Shop', '/tmp/shop', NULL);`);
  const steps: [string, string, unknown][] = [
    ['tests', 'command_execution', { input: 'TOKEN=hunter2 npm test' }], ['edit', 'file_change', { fileName: '/Users/me/secret/cart.ts' }], ['tool', 'dynamic_tool', { toolName: 'Read', input: { file_path: '/a/b.ts' } }],
    ['web', 'web_search', { patterns: ['hunter2'] }], ['talk', 'assistant_message', { text: 'hunter2' }], ['odd', 'something_new', {}]];
  for (const [id, type, payload] of steps) {
    db.prepare("INSERT INTO orchestration_v2_projection_threads VALUES (?, ?, 'p', '{}', NULL, NULL)").run(id, id);
    db.prepare("INSERT INTO orchestration_v2_projection_runs VALUES (?, ?, 1, 'codex', NULL, '{}', ?, NULL, 'running')").run(`run-${id}`, id, now);
    const item = db.prepare("INSERT INTO orchestration_v2_projection_turn_items VALUES (?, ?, ?, 'n', ?, ?, 'completed', ?)");
    item.run(`${id}-1`, id, `run-${id}`, 1, 'command_execution', JSON.stringify({ input: 'ls' }));
    item.run(`${id}-2`, id, `run-${id}`, 2, type, JSON.stringify(payload));
  }
  db.prepare("INSERT INTO orchestration_v2_projection_threads VALUES ('new', 'new', 'p', '{}', NULL, NULL)").run();
  // Its second request, which has not done anything yet: what the first one did is over.
  db.prepare("INSERT INTO orchestration_v2_projection_runs VALUES ('run-old', 'new', 1, 'codex', NULL, '{}', ?, ?, 'completed')").run(now, now);
  db.prepare("INSERT INTO orchestration_v2_projection_turn_items VALUES ('new-1', 'new', 'run-old', 'n', 1, 'file_change', 'completed', '{\"fileName\":\"old.ts\"}')").run();
  db.prepare("INSERT INTO orchestration_v2_projection_runs VALUES ('run-new', 'new', 2, 'codex', NULL, '{}', ?, NULL, 'running')").run(now);
  // A helper without a thread of its own does not say what the one who asked it is doing.
  db.prepare("INSERT INTO orchestration_v2_projection_subagents VALUES ('helper', 'edit', NULL, 'codex', NULL, '{\"title\":\"helper\"}', ?, NULL, 'running')").run(now);
  db.close();
  const { readLocalIdeActivity } = await import('./localide.ts');
  const activity = await readLocalIdeActivity(file, Date.now(), new Map());
  assert.deepEqual(Object.fromEntries(activity!.active.map((run) => [run.title, run.doing])), {
    tests: 'Running the tests', edit: 'Editing cart.ts', tool: 'Reading b.ts', web: 'Searching the web', talk: 'Writing an answer', odd: 'Thinking it over', new: undefined, helper: undefined });
  assert.doesNotMatch(JSON.stringify(activity), /hunter2|secret/);
});
