// The command that prints what the city sees, once. It is run as Operations runs it: in a program of its own, with a made-up home.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { reportFile } from './local-sessions-reported.ts';

const root = realpathSync(mkdtempSync(join(tmpdir(), 'ow-sessions-'))), home = join(root, 'home');
after(() => rmSync(root, { recursive: true, force: true }));
const dir = (...p: string[]) => { const d = join(home, ...p); mkdirSync(d, { recursive: true }); return d; }, ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
/** Every file and folder there is, with when it was written. */
const all = (at = home): string[] => readdirSync(at, { withFileTypes: true, recursive: true }).map((e) => { const p = join(e.parentPath, e.name); return `${relative(home, p)} ${e.isDirectory() ? '/' : `${statSync(p).size} ${statSync(p).mtimeMs}`}`; }).sort();
const run = (args: string[] = [], env: Record<string, string> = {}) => {
  // (Without a word of what is on this computer: only what is in this home can be found.)
  const from = performance.now(), it = spawnSync(process.execPath, ['--no-warnings', '--import', 'tsx', fileURLToPath(new URL('./sessions.ts', import.meta.url)), ...args], { env: { HOME: home, USERPROFILE: home, PATH: dir('bin'), OPENWORLD_TERMINALS: '0', ...env }, encoding: 'utf8', timeout: 30_000 });
  return { ...it, took: performance.now() - from, said: () => JSON.parse(it.stdout) as { v: number; at: string; hidden?: boolean; unread?: string[]; sessions: Record<string, unknown>[] } };
};
const HOW = { skip: process.platform === 'win32' };

test('with nothing on this computer it says so, and leaves nothing behind', HOW, () => {
  dir(); const before = all().length + 1, { status, stdout, stderr, said, took } = run();
  assert.deepEqual([status, stderr, stdout.split('\n').length], [0, '', 2]); const { at, ...rest } = said(); assert.deepEqual(rest, { v: 1, sessions: [] }); assert.ok(Math.abs(Date.parse(at) - Date.now()) < 60_000);
  // (The folder for its programs is the test's own.)
  assert.deepEqual(all(), ['bin /']); assert.equal(before, 1); assert.ok(took < 12_000, `${Math.round(took)} ms`);
});

test('it says what it is', HOW, () => { for (const word of ['--help', '-h']) { const { status, stdout, stderr } = run([word]); assert.deepEqual([status, stderr], [0, '']); assert.match(stdout, /^Prints the AI sessions on this computer/); assert.match(stdout, /starts no server and writes no file/); } });

test('one of each session, with its folder and its title, how it stands and where it is', HOW, async (ctx) => {
  const sqlite = await import('node:sqlite').catch(() => null);
  if (!sqlite) return ctx.skip('this Node has no SQLite');
  const bakery = dir('work', 'bakery'); mkdirSync(join(bakery, '.git')); writeFileSync(join(bakery, '.git', 'config'), '[remote "origin"]\n\turl = git@github.com:sam/bakery.git\n'); const calendar = dir('work', 'calendar');
  const db = new sqlite.DatabaseSync(join(dir('.localide', 'userdata'), 'statev2.sqlite')); writeFileSync(join(dir('.localide', 'userdata'), 'environment-id'), 'sample0001\n');
  db.exec(`CREATE TABLE projection_projects (project_id TEXT, title TEXT, workspace_root TEXT, deleted_at TEXT);
    CREATE TABLE orchestration_v2_projection_threads (thread_id TEXT, title TEXT, project_id TEXT, payload_json TEXT, archived_at TEXT, deleted_at TEXT);
    CREATE TABLE orchestration_v2_projection_runs (run_id TEXT, thread_id TEXT, ordinal INT, provider TEXT, provider_instance_id TEXT, payload_json TEXT, requested_at TEXT, completed_at TEXT, status TEXT);
    CREATE TABLE orchestration_v2_projection_subagents (subagent_id TEXT, thread_id TEXT, child_thread_id TEXT, provider TEXT, provider_instance_id TEXT, payload_json TEXT, started_at TEXT, completed_at TEXT, status TEXT);
    CREATE TABLE orchestration_v2_projection_runtime_requests (runtime_request_id TEXT, thread_id TEXT, node_id TEXT, kind TEXT, status TEXT, created_at TEXT, resolved_at TEXT);
    CREATE TABLE orchestration_v2_projection_turn_items (turn_item_id TEXT, thread_id TEXT, run_id TEXT, node_id TEXT, ordinal INT, type TEXT, status TEXT, payload_json TEXT);`);
  db.prepare("INSERT INTO projection_projects VALUES ('p', 'Cakes', ?, NULL)").run(bakery);
  const thread = (id: string, title: string, status: string, ended: string | null, child: string | null = null) => {
    db.prepare("INSERT INTO orchestration_v2_projection_threads VALUES (?, ?, 'p', ?, NULL, NULL)").run(id, title, JSON.stringify(child ? { lineage: { relationshipToParent: 'subagent', parentThreadId: child } } : {}));
    db.prepare("INSERT INTO orchestration_v2_projection_runs VALUES (?, ?, 1, 'claudeAgent', NULL, ?, ?, ?, ?)").run(`run-${id}`, id, JSON.stringify({ modelSelection: { model: 'claude-opus-5-6' } }), ago(ended ? 30 : 1), ended, status);
  };
  thread('thread-0001', 'Fix the oven', 'waiting', null); thread('thread-0002', 'Bake the bread', 'failed', ago(5)); thread('thread-0003', 'Old bread', 'completed', ago(25 * 60)); db.close();
  // One in a terminal, a job of your own program, and one of Operations: that one knows its own.
  const id = '01a2a6bc-83cc-7961-9296-f148c9ab10d1', at = dir('.grok', 'sessions', encodeURIComponent(calendar), id); writeFileSync(join(at, 'summary.json'), JSON.stringify({ info: { id, cwd: calendar }, generated_title: 'Plan the week', created_at: ago(20) }));
  writeFileSync(join(at, 'events.jsonl'), `${JSON.stringify({ ts: ago(2), type: 'turn_started' })}\n`); writeFileSync(join(at, 'chat_history.jsonl'), '');
  for (const [job, name, title] of [['job-studio-01', 'Operations', 'Read the money'], ['job-build-01', 'Nightly Build', 'Build the site']]) writeFileSync(join(dir('.openworld', 'sessions'), reportFile('other', job)), JSON.stringify({ v: 1, app: 'other', id: job, dir: calendar, state: 'working', at: ago(1), since: ago(3), name, title }));
  const was = all(), { status, stderr, said } = run(), { sessions, ...rest } = said();
  assert.deepEqual([status, stderr, rest.v, rest.hidden, rest.unread], [0, '', 1, undefined, undefined]); assert.deepEqual(all(), was, 'nothing was written');
  const of = (title: string) => sessions.find((s) => s.title === title)!;
  assert.deepEqual(sessions.map((s) => s.title).sort(), ['Bake the bread', 'Build the site', 'Fix the oven', 'Plan the week']);
  assert.deepEqual(of('Fix the oven'), { app: 'Claude Code', model: 'claude-opus-5-6', project: 'Cakes', folder: bakery, repo: 'sam/bakery', title: 'Fix the oven', doing: null, state: 'needs_you', since: of('Fix the oven').since, ended: null, inside: 'Local IDE', link: 'localide://threads/sample0001/thread-0001', id: 'thread-0001', parent: null });
  assert.deepEqual([of('Bake the bread').state, !!of('Bake the bread').ended], ['failed', true]);
  assert.deepEqual([of('Plan the week')].map((s) => [s.app, s.project, s.folder, s.repo, s.state, s.inside, s.id]), [['Grok Build', 'calendar', calendar, null, 'working', null, `grok:${id}`]]);
  assert.deepEqual([of('Build the site')].map((s) => [s.app, s.state, s.folder]), [['Nightly Build', 'working', calendar]]);
  // Hidden in OpenWorld is hidden here: by its setting, and by its environment.
  writeFileSync(join(home, '.openworld', 'config.json'), JSON.stringify({ hidePrivate: true })); const hidden = run(); assert.equal(hidden.status, 0); assert.deepEqual({ ...hidden.said(), at: '' }, { v: 1, at: '', hidden: true, sessions: [] });
  rmSync(join(home, '.openworld', 'config.json')); assert.deepEqual(run([], { OPENWORLD_PUBLIC_ONLY: '1' }).said().sessions, []);
  // A store that cannot be read is named, and nothing is said of what is in it.
  writeFileSync(join(dir('.codex'), 'state_9.sqlite'), 'no store'.repeat(200)); const odd = run(); assert.equal(odd.status, 0); assert.deepEqual([odd.said().unread, odd.said().sessions.length], [['Codex'], 4]);
  assert.equal(readFileSync(join(home, '.codex', 'state_9.sqlite'), 'utf8').length, 1600);
});
