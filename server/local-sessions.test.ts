import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import test from 'node:test';

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const lines = (...rows: unknown[]) => rows.map((r) => JSON.stringify(r)).join('\n') + '\n';
/** One by one: the home folder is only looked up in the environment as long as this is the object Node made. */
const restore = (before: NodeJS.ProcessEnv) => { for (const key of Object.keys(process.env)) if (!(key in before)) delete process.env[key]; Object.assign(process.env, before); };

test('sessions of other AI apps are found, read and left alone', { skip: process.platform === 'win32' }, async (ctx) => {
  const sqlite = await import('node:sqlite').catch(() => null);
  if (!sqlite) return ctx.skip('this Node has no SQLite');
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'openworld-sessions-'))), before = { ...process.env };
  ctx.after(() => { restore(before); rmSync(root, { recursive: true, force: true }); });
  const at = (...p: string[]) => join(root, ...p), dir = (...p: string[]) => (mkdirSync(at(...p), { recursive: true }), at(...p));
  Object.assign(process.env, { HOME: root, OPENWORLD_HOME: dir('ow'), OPENWORLD_LOCALIDE_DB: join(dir('ssh', 'userdata'), 'state.sqlite'), OPENWORLD_TERMINALS: '0', CLAUDE_CONFIG_DIR: dir('claude'), CODEX_HOME: dir('codex'), GROK_HOME: dir('grok'), PATH: `${dir('bin')}${delimiter}${before.PATH}` });

  dir('work', 'shop', '.git'); dir('work', 'shop', 'web'); dir('work', 'shop-fix');
  writeFileSync(at('work', 'shop-fix', '.git'), `gitdir: ${at('work', 'shop')}/.git/worktrees/shop-fix\n`);

  // Claude Code: its own list of what is open, and one file for each conversation.
  const chat = (n: number, cwd: string, app: string, ...more: unknown[]) => {
    const file = join(dir('claude', 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-')), `${id(n)}.jsonl`);
    writeFileSync(file, lines({ type: 'user', entrypoint: app, message: { role: 'user', content: 'Fix the cart' } }, ...more));
    return file;
  };
  chat(1, at('work', 'shop', 'web'), 'cli',
    { type: 'user', isMeta: true, message: { role: 'user', content: 'not typed by anyone' } },
    { type: 'user', message: { role: 'user', content: '<command-name>/clear</command-name>' } },
    { type: 'assistant', message: { role: 'assistant', content: [{ type: 'thinking', thinking: 'hm', text: 'secret thought' }, { type: 'text', text: 'Found it.' }, { type: 'tool_use', name: 'Edit' }] } },
    { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', content: 'file contents' }] } },
    { type: 'assistant', isSidechain: true, message: { role: 'assistant', content: [{ type: 'text', text: 'a helper talking' }] } });
  chat(2, at('work', 'shop-fix'), 'claude-desktop');
  chat(3, at('work', 'shop'), 'sdk-ts');
  const old = chat(4, at('work', 'shop'), 'cli'); utimesSync(old, new Date(0), new Date(0));
  const open = [{ sessionId: id(1), cwd: at('work', 'shop', 'web'), name: 'Fix  the cart', kind: 'interactive', status: 'busy', startedAt: 1 }, { sessionId: id(2), cwd: at('work', 'shop-fix'), name: 'Look', kind: 'interactive', status: 'idle', startedAt: 1 },
    { sessionId: id(3), cwd: at('work', 'shop'), name: 'run by Local IDE', kind: 'interactive', status: 'busy', startedAt: 1 }, { sessionId: id(4), cwd: at('work', 'shop'), name: 'left behind', kind: 'background', state: 'blocked', startedAt: 1 },
    { sessionId: '../../secret', cwd: at('work', 'shop'), name: 'bad id', kind: 'interactive', status: 'busy', startedAt: 1 }];
  writeFileSync(at('bin', 'claude'), `#!/bin/sh\n[ "$*" = "agents --json" ] && cat <<'JSON'\n${JSON.stringify(open)}\nJSON\n`); chmodSync(at('bin', 'claude'), 0o755);

  // Codex: a table of threads, and one file for each.
  const codex = new sqlite.DatabaseSync(at('codex', 'state_12.sqlite')), now = Date.now();
  codex.exec('CREATE TABLE threads (id TEXT, cwd TEXT, title TEXT, name TEXT, originator TEXT, model TEXT, source TEXT, archived INT, created_at_ms INT, updated_at_ms INT, rollout_path TEXT)');
  const say = (role: string, text: string, kind: string) => ({ type: 'response_item', payload: { type: 'message', role, content: [{ type: 'input_text', text }], internal_chat_message_metadata_passthrough: { content_item_kinds: [kind] } } });
  const turn = (type: string) => ({ type: 'event_msg', payload: { type } });
  dir('codex', 'sessions'); writeFileSync(at('codex', 'sessions', 'working.jsonl'), lines(turn('task_started'), turn('task_complete'), say('user', 'house rules', 'agents_md.instructions'), say('user', 'Add dark mode', 'user.text'), say('user', 'tick', 'user.heartbeat'), turn('task_started'), say('assistant', 'On it.', 'output')));
  writeFileSync(at('codex', 'sessions', 'done.jsonl'), lines(turn('task_started'), turn('task_complete')));
  const add = codex.prepare('INSERT INTO threads VALUES (?, ?, ?, NULL, ?, NULL, ?, 0, ?, ?, ?)');
  add.run(id(5), at('work', 'shop'), 'Add dark mode', 'Codex Desktop', 'vscode', now, now, at('codex', 'sessions', 'working.jsonl'));
  add.run(id(6), at('work', 'shop'), 'Rename it', 'codex-tui', 'cli', now, now, at('codex', 'sessions', 'done.jsonl'));
  add.run(id(7), at('work', 'shop'), 'run by Local IDE', 'Local IDE', 'vscode', now, now, at('codex', 'sessions', 'done.jsonl'));
  add.run(id(8), at('work', 'shop'), 'a helper', 'codex-tui', '{"subagent":{}}', now, now, at('codex', 'sessions', 'done.jsonl'));
  add.run(id(9), at('work', 'shop'), 'last month', 'codex-tui', 'cli', 0, 0, at('codex', 'sessions', 'done.jsonl'));
  codex.close();

  // Grok Build: a folder for each.
  const grok = (name: string, cwd: string) => {
    const g = dir('grok', 'sessions', 'x', name);
    writeFileSync(join(g, 'summary.json'), JSON.stringify({ info: { id: name, cwd }, generated_title: 'Name a boat', created_at: new Date().toISOString() }));
    writeFileSync(join(g, 'events.jsonl'), lines({ type: 'turn_started' }, { type: 'turn_ended' }));
    writeFileSync(join(g, 'chat_history.jsonl'), lines({ type: 'user', synthetic_reason: 'x', content: 'added by the app' }, { type: 'user', content: [{ type: 'text', text: '<user_query>\nName a boat\n</user_query>' }] }, { type: 'assistant', content: 'Boaty.' }));
  };
  grok('grok-session-1', at('work', 'shop')); grok('grok-session-2', at('ssh', 'userdata', 'search'));

  // Local IDE knows this one as its own.
  const ssh = new sqlite.DatabaseSync(process.env.OPENWORLD_LOCALIDE_DB!);
  ssh.exec('CREATE TABLE orchestration_v2_projection_provider_threads (payload_json TEXT)');
  ssh.prepare('INSERT INTO orchestration_v2_projection_provider_threads VALUES (?)').run(JSON.stringify({ nativeThreadRef: { nativeId: id(3) } }));
  ssh.close();

  const { localSessions, withLocalSessions, forgetLocalSessions } = await import('./local-sessions.ts');
  // Every file of the other apps, with what is in it and when it was last written.
  const apps = () => ['claude', 'codex', 'grok', 'ssh'].flatMap((app) => (readdirSync(at(app), { recursive: true }) as string[]).sort().map((f) => at(app, f)).filter((f) => statSync(f).isFile())
    .map((f) => `${f} ${statSync(f).mtimeMs} ${createHash('sha256').update(readFileSync(f)).digest('hex')}`));
  const untouched = apps();
  const found = await localSessions();
  assert.deepEqual(found.map((s) => `${s.app} ${s.id.slice(-1)} ${s.label}: ${s.status}`).sort(), ['claude 1 Claude Code: running', 'claude 2 Claude desktop: idle', 'codex 5 Codex desktop: running', 'codex 6 Codex: idle', 'grok 1 Grok Build: idle']);

  // One building for a repository, its folders and its worktrees, also when Local IDE has it under its own name.
  const alone = withLocalSessions(null, found);
  assert.deepEqual(alone.projects.map((p) => p.name), ['shop']);
  assert.match(alone.projects[0].id, /^folder:[0-9a-f]{16}$/);
  assert.deepEqual([alone.active.length, alone.recent.length], [2, 3]);
  // (Only a thread of the Codex app has a link here.)
  assert.ok([...alone.active, ...alone.recent].every((r) => r.sessionId && !r.threadId && (r.href ?? '') === (r.sessionId === `codex:${id(5)}` ? `codex://threads/${id(5)}` : '')));
  assert.ok(alone.active.every((r) => !r.finishedAt) && alone.recent.every((r) => r.finishedAt));
  const both = withLocalSessions({ projects: [{ id: 'p1', name: 'Shop' }], active: [], recent: [], inbox: [] }, found);
  assert.deepEqual([both.projects.length, both.active[0].projectId], [1, 'p1']);
  // What each is about, and nothing that was said in it: no message or folder is in what the page gets.
  assert.deepEqual([...new Set([...both.active, ...both.recent].map((r) => r.title))].filter(Boolean).sort(), ['Add dark mode', 'Fix the cart', 'Look', 'Name a boat', 'Rename it']);
  assert.doesNotMatch(JSON.stringify(both), /Found it|On it|Boaty/);
  assert.doesNotMatch(JSON.stringify(both), new RegExp(root));

  // Nothing of theirs was changed, and nothing was left beside it.
  assert.ok(untouched.length > 8);
  assert.deepEqual(apps(), untouched);

  // A run that Agent Lab began in an earlier version and that was taken up again in a terminal is work like any other. What
  // OpenWorld's old chats and its scratch folder left behind is not, and the whole thing can be switched off.
  const mine = [dir('ow', 'workspaces', 'shop-agents', 'ab12cd'), dir('ow', 'chat', 'scratch')].map((cwd, i) => ({ sessionId: id(i + 1).replace(/^0/, 'a'), cwd, name: 'hunter2', kind: 'interactive', status: 'busy', startedAt: 1 }));
  mine.forEach((s) => writeFileSync(join(dir('claude', 'projects', s.cwd.replace(/[^a-zA-Z0-9]/g, '-')), `${s.sessionId}.jsonl`), lines({ type: 'user', entrypoint: 'cli', message: { role: 'user', content: 'hunter2' } })));
  writeFileSync(at('bin', 'claude'), `#!/bin/sh\ncat <<'JSON'\n${JSON.stringify(mine)}\nJSON\n`);
  forgetLocalSessions();
  assert.deepEqual((await localSessions()).filter((s) => s.app === 'claude').map((s) => s.id), [mine[0].sessionId]);
  process.env.OPENWORLD_LOCAL_SESSIONS = '0';
  assert.deepEqual(await localSessions(), []);
});

test('a turn that writes a lot is still going, and a new one does not say what the last one did', { skip: process.platform === 'win32' }, async (ctx) => {
  const sqlite = await import('node:sqlite').catch(() => null);
  if (!sqlite) return ctx.skip('this Node has no SQLite');
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'openworld-turns-'))), before = { ...process.env };
  ctx.after(() => { restore(before); rmSync(root, { recursive: true, force: true }); });
  const at = (...p: string[]) => join(root, ...p), dir = (...p: string[]) => (mkdirSync(at(...p), { recursive: true }), at(...p));
  Object.assign(process.env, { HOME: root, OPENWORLD_HOME: dir('ow'), OPENWORLD_LOCALIDE_DB: join(dir('ssh', 'userdata'), 'state.sqlite'), OPENWORLD_TERMINALS: '0', CLAUDE_CONFIG_DIR: dir('claude'), CODEX_HOME: dir('codex'), GROK_HOME: dir('grok'), PATH: `${dir('bin')}${delimiter}${before.PATH}` });
  delete process.env.OPENWORLD_LOCAL_SESSIONS;
  dir('work', 'shop', '.git');
  const open = [{ sessionId: id(1), cwd: at('work', 'shop'), name: 'Fix the cart', kind: 'interactive', status: 'busy', startedAt: 1 }];
  writeFileSync(at('bin', 'claude'), `#!/bin/sh\ncat <<'JSON'\n${JSON.stringify(open)}\nJSON\n`); chmodSync(at('bin', 'claude'), 0o755);

  const claude = join(dir('claude', 'projects', at('work', 'shop').replace(/[^a-zA-Z0-9]/g, '-')), `${id(1)}.jsonl`), codex = join(dir('codex', 'sessions'), 'one.jsonl');
  const grok = (f: string) => join(dir('grok', 'sessions', 'x', 'grok-session-1'), f);
  const ago = (seconds: number) => new Date(Date.now() - seconds * 1000).toISOString();
  const event = (payload: object) => ({ type: 'event_msg', payload }), edit = event({ type: 'item_completed', item: { type: 'FileChange', changes: { '/a/old.ts': {} } } });
  // What a tool gave back: more than a megabyte in one line, and the words that end a turn quoted in it.
  const long = 'é'.repeat(700_000) + JSON.stringify(event({ type: 'task_complete' }));
  writeFileSync(claude, lines({ type: 'user', message: { content: 'Fix it' } }, { type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Edit', input: { file_path: '/a/old.ts' } }] } }, { type: 'user', message: { content: [{ type: 'tool_result', content: 'ok' }] } }));
  writeFileSync(codex, lines(event({ type: 'task_started' }), edit, event({ type: 'item_completed', item: { type: 'Other', output: long } })));
  writeFileSync(grok('summary.json'), JSON.stringify({ info: { id: 'grok-session-1', cwd: at('work', 'shop') }, generated_title: 'Name a boat', created_at: new Date().toISOString() }));
  writeFileSync(grok('events.jsonl'), lines({ type: 'turn_ended', ts: ago(9) }, { type: 'turn_started', ts: ago(8) }, { type: 'tool', output: long }));
  writeFileSync(grok('chat_history.jsonl'), lines({ type: 'user', content: 'Name a boat' }, { type: 'assistant', tool_calls: [{ name: 'read_file', arguments: '{"target_file":"/a/old.ts"}' }] }));
  const db = new sqlite.DatabaseSync(at('codex', 'state_1.sqlite'));
  db.exec('CREATE TABLE threads (id TEXT, cwd TEXT, title TEXT, name TEXT, originator TEXT, model TEXT, source TEXT, archived INT, created_at_ms INT, updated_at_ms INT, rollout_path TEXT)');
  db.prepare("INSERT INTO threads VALUES (?, ?, 'Add dark mode', NULL, 'codex-tui', NULL, 'cli', 0, ?, ?, ?)").run(id(5), at('work', 'shop'), Date.now(), Date.now(), codex); db.close();

  const { localSessions, forgetLocalSessions } = await import('./local-sessions.ts'), { linesBack } = await import('./last-lines.ts');
  const now = async () => { forgetLocalSessions(); return Object.fromEntries((await localSessions()).map((s) => [s.app, `${s.status}: ${s.doing}`])); };
  assert.deepEqual([...linesBack(codex)], readFileSync(codex, 'utf8').split('\n').reverse());
  assert.deepEqual(await now(), { claude: 'running: Editing old.ts', codex: 'running: Editing old.ts', grok: 'running: Reading old.ts' });

  // Much more of the same turn. Then its end, written in two goes.
  appendFileSync(codex, lines(event({ type: 'item_completed', item: { type: 'Other', output: long } }))); appendFileSync(grok('events.jsonl'), lines({ type: 'tool', output: long }));
  assert.match(Object.values(await now()).join(), /running.*running.*running/);
  // (A line that only mentions the end of a turn does not end it either.)
  const end = lines(event({ type: 'task_complete' })), cut = end.indexOf('complete"') + 9;
  appendFileSync(codex, lines({ type: 'response_item', payload: { type: 'task_complete' } }) + end.slice(0, cut)); assert.match((await now()).codex, /running/);
  appendFileSync(codex, end.slice(cut)); appendFileSync(grok('events.jsonl'), lines({ type: 'turn_ended' }));
  assert.deepEqual(await now(), { claude: 'running: Editing old.ts', codex: 'idle: undefined', grok: 'idle: undefined' });

  // The next request, before it has done anything.
  await new Promise((done) => setTimeout(done, 20));
  appendFileSync(claude, lines({ type: 'user', message: { content: 'Now the header' } })); appendFileSync(codex, lines(event({ type: 'task_started' })));
  // (Grok Build writes the turn down first and the conversation after it.)
  appendFileSync(grok('events.jsonl'), lines({ type: 'turn_started', ts: new Date().toISOString() }));
  assert.deepEqual(await now(), { claude: 'running: undefined', codex: 'running: undefined', grok: 'running: undefined' });
  await new Promise((done) => setTimeout(done, 20));
  const asked = lines({ type: 'user', content: 'Another' });
  appendFileSync(grok('chat_history.jsonl'), asked.slice(0, 20)); assert.equal((await now()).grok, 'running: undefined');
  await new Promise((done) => setTimeout(done, 20));
  appendFileSync(grok('chat_history.jsonl'), asked.slice(20)); assert.equal((await now()).grok, 'running: undefined');
  await new Promise((done) => setTimeout(done, 20));
  appendFileSync(grok('chat_history.jsonl'), lines({ type: 'assistant', tool_calls: [{ name: 'run_terminal_cmd', arguments: '{"command":"npm test"}' }] })); assert.equal((await now()).grok, 'running: Running the tests');
});

test('projects are told apart by their folder, and found again under the name Local IDE gives them', async (ctx) => {
  const { withLocalSessions } = await import('./local-sessions.ts');
  // (In a home of its own: a folder that is only in a temporary one is no project.)
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'openworld-projects-'))), before = { ...process.env }; Object.assign(process.env, { HOME: root, USERPROFILE: root });
  ctx.after(() => { restore(before); rmSync(root, { recursive: true, force: true }); });
  const session = (n: number, ...path: string[]) => { mkdirSync(join(root, ...path, '.git'), { recursive: true });
    return { app: 'codex' as const, id: id(n), label: 'Codex', title: `Task ${n}`, dir: join(root, ...path), model: null, status: 'idle' as const, startedAt: '', updatedAt: n, file: '' }; };
  const all = [session(1, 'acme', 'apps', 'web'), session(2, 'globex', 'apps', 'web'), session(3, 'shop-api'), session(4, '日本'), session(5, '한국'), session(6, 'acme', 'apps', 'web')];
  const ssh = { projects: [{ id: 'p1', name: 'Shop API' }, { id: 'p2', name: 'Web' }], active: [], recent: [], inbox: [] };
  const { projects, recent } = withLocalSessions(ssh, all);
  assert.deepEqual(projects.map((p) => p.name), ['Shop API', 'Web', 'web (acme/apps)', 'web (globex/apps)', '日本', '한국']);
  assert.equal(recent.find((r) => r.sessionId === `codex:${id(3)}`)!.projectId, 'p1');
  assert.equal(recent.filter((r) => r.projectId === projects[2].id).length, 2);
  assert.equal(new Set(projects.map((p) => p.id)).size, 6);
  assert.doesNotMatch(JSON.stringify(projects), new RegExp(root));
  // The file of a worktree is one short line. What is larger, or is no plain file, is not read.
  const large = join(root, 'large'); mkdirSync(large); writeFileSync(join(large, '.git'), `gitdir: ${join(root, 'acme')}/.git/worktrees/x\n${'x'.repeat(20_000)}`); assert.deepEqual(withLocalSessions(null, [{ ...session(9, 'none'), dir: large }]).projects.map((p) => p.name), ['large']);
  // One that did not finish is told apart from one that did.
  assert.deepEqual(withLocalSessions(null, [{ ...all[0], cut: true as const, unended: true as const }, { ...all[1], unended: true as const }, { ...all[2], cut: true as const }]).recent.map((r) => r.status).sort(), ['completed', 'interrupted', 'interrupted']);
  // Only one of them is here: it is the one Local IDE has.
  assert.equal(withLocalSessions(ssh, all.slice(0, 1)).recent[0].projectId, 'p2');
  // Local IDE has two of that name: nobody can say which one it is.
  const two = withLocalSessions({ ...ssh, projects: [...ssh.projects, { id: 'p3', name: 'WEB' }] }, all.slice(0, 1));
  assert.match(two.recent[0].projectId, /^folder:/);
  // Folders that differ in a dash only are two projects as well.
  const near = withLocalSessions(null, [session(7, 'work', 'shop-x'), session(8, 'work', 'shopx')]).projects;
  assert.deepEqual(near.map((p) => p.name), ['shop-x', 'shopx 2']); assert.equal(new Set(near.map((p) => p.id)).size, 2);
});

test('a Claude Code that does not answer holds nobody else up', { skip: process.platform === 'win32' }, async (ctx) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'openworld-slow-'))), before = { ...process.env };
  ctx.after(() => { restore(before); rmSync(root, { recursive: true, force: true }); });
  const at = (...p: string[]) => join(root, ...p), dir = (...p: string[]) => (mkdirSync(at(...p), { recursive: true }), at(...p));
  Object.assign(process.env, { HOME: root, OPENWORLD_HOME: dir('ow'), OPENWORLD_LOCALIDE_DB: at('ssh', 'userdata', 'none.sqlite'), OPENWORLD_TERMINALS: '0', CLAUDE_CONFIG_DIR: dir('claude'), CODEX_HOME: dir('codex'), GROK_HOME: dir('grok'), PATH: `${dir('bin')}${delimiter}${before.PATH}` });
  delete process.env.OPENWORLD_LOCAL_SESSIONS;
  const g = dir('grok', 'sessions', 'x', 'grok-session-1');
  writeFileSync(join(g, 'summary.json'), JSON.stringify({ info: { id: 'grok-session-1', cwd: dir('boats') }, generated_title: 'Name a boat', created_at: new Date().toISOString() }));
  writeFileSync(join(g, 'chat_history.jsonl'), lines({ type: 'user', content: 'Name a boat' }));
  const claude = (script: string) => { writeFileSync(at('bin', 'claude'), `#!/bin/sh\n${script}\n`); chmodSync(at('bin', 'claude'), 0o755); };
  const { freshSessions, localSessions, forgetLocalSessions } = await import('./local-sessions.ts');
  const fresh = async () => { const { found, unsure } = await freshSessions(); return `${found.map((s) => s.app).sort()} unsure ${unsure}`; };
  const now = async () => { forgetLocalSessions(); return (await localSessions()).map((s) => s.app).sort().join(); };
  claude(`echo '${JSON.stringify([{ sessionId: id(1), cwd: at('boats'), name: 'Paint it', kind: 'interactive', status: 'busy', startedAt: 1 }])}'`);
  assert.equal(await now(), 'claude,grok');
  claude('exec sleep 4');
  const asked = Date.now(); assert.equal(await now(), 'claude,grok'); assert.ok(Date.now() - asked < 3500);
  // It fails, then says that nothing is open.
  claude('echo oops; exit 1'); assert.equal(await now(), 'claude,grok');
  // Asked afresh, it is said that Claude Code did not answer. A list from a moment ago is not used again.
  assert.equal(await fresh(), 'claude,grok unsure claude');
  claude('echo []'); assert.equal((await localSessions()).length, 2); assert.equal(await fresh(), 'grok unsure ');
  assert.equal(await now(), 'grok');
});

test('a Codex or Grok that cannot be read keeps what it said last, and nothing is done with that', { skip: process.platform === 'win32' }, async (ctx) => {
  const sqlite = await import('node:sqlite').catch(() => null);
  if (!sqlite) return ctx.skip('this Node has no SQLite');
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'openworld-unsure-'))), before = { ...process.env };
  ctx.after(() => { restore(before); rmSync(root, { recursive: true, force: true }); });
  const at = (...p: string[]) => join(root, ...p), dir = (...p: string[]) => (mkdirSync(at(...p), { recursive: true }), at(...p));
  Object.assign(process.env, { HOME: root, OPENWORLD_HOME: dir('ow'), OPENWORLD_LOCALIDE_DB: at('ssh', 'userdata', 'none.sqlite'), OPENWORLD_TERMINALS: '0', CLAUDE_CONFIG_DIR: dir('claude'), CODEX_HOME: dir('codex'), GROK_HOME: dir('grok'), PATH: `${dir('bin')}${delimiter}${before.PATH}` });
  delete process.env.OPENWORLD_LOCAL_SESSIONS;
  writeFileSync(at('bin', 'claude'), '#!/bin/sh\necho []\n'); chmodSync(at('bin', 'claude'), 0o755);
  const store = at('codex', 'state_1.sqlite'), db = new sqlite.DatabaseSync(store);
  db.exec('CREATE TABLE threads (id TEXT, cwd TEXT, title TEXT, name TEXT, originator TEXT, model TEXT, source TEXT, archived INT, created_at_ms INT, updated_at_ms INT, rollout_path TEXT)');
  db.prepare("INSERT INTO threads VALUES (?, ?, 'x', NULL, 'codex-tui', NULL, 'cli', 0, ?, ?, ?)").run(id(1), dir('boats'), Date.now(), Date.now(), join(dir('codex', 'sessions'), 'one.jsonl'));
  writeFileSync(at('codex', 'sessions', 'one.jsonl'), '');
  db.close();
  const summary = (name: string) => at('grok', 'sessions', 'x', name, 'summary.json');
  const write = (name: string) => writeFileSync(summary(name), JSON.stringify({ info: { id: name, cwd: at('boats') }, created_at: new Date().toISOString() }));
  for (const name of ['grok-unsure-1', 'grok-unsure-2']) { dir('grok', 'sessions', 'x', name); write(name); writeFileSync(at('grok', 'sessions', 'x', name, 'chat_history.jsonl'), lines({ type: 'user', content: 'x' })); }

  const { freshSessions, localSessions, forgetLocalSessions } = await import('./local-sessions.ts');
  const { activityFeed } = await import('./activity-feed.ts');
  const names = (found: { app: string; id: string }[]) => found.map((s) => `${s.app}:${s.id.slice(-1)}`).sort().join();
  const all = 'codex:1,grok:1,grok:2';
  const check = async (unsure: string[]) => {
    const fresh = await freshSessions();
    assert.deepEqual([names(fresh.found), fresh.unsure], [all, unsure]);
    // What everybody else sees does not lose them either: from that read, and from one of their own.
    assert.equal(names(await localSessions()), all);
    forgetLocalSessions();
    assert.equal(names(await localSessions()), all);
    // Hidden wins over what is remembered.
    assert.deepEqual(await activityFeed(() => false, true, async () => null), { available: false });
    let looks = 0;
    assert.deepEqual(await activityFeed(() => looks++ < 1, true, async () => null), { available: false });
  };
  await check([]);
  const good = readFileSync(store);
  writeFileSync(store, 'not a database, for a moment, while it is written');
  await check(['codex']);
  writeFileSync(store, good);
  writeFileSync(summary('grok-unsure-1'), '{"info":');
  await check(['grok:grok-unsure-1']);
  write('grok-unsure-1');
  if (process.getuid?.() !== 0) {
    chmodSync(at('grok', 'sessions'), 0o000);
    try { await check(['grok']); } finally { chmodSync(at('grok', 'sessions'), 0o755); }
  }
  if (process.getuid?.() !== 0) {
    // Further in: the folder the sessions are in, and a file of one of them.
    chmodSync(at('grok', 'sessions', 'x'), 0o000);
    try { await check(['grok:grok-unsure-1', 'grok:grok-unsure-2']); } finally { chmodSync(at('grok', 'sessions', 'x'), 0o755); }
    chmodSync(at('grok', 'sessions', 'x', 'grok-unsure-2', 'chat_history.jsonl'), 0o000);
    try { await check(['grok:grok-unsure-2']); } finally { chmodSync(at('grok', 'sessions', 'x', 'grok-unsure-2', 'chat_history.jsonl'), 0o644); }
  }
  // It keeps failing while the others are read: a minute after it was last read it is gone, however often it was asked for.
  await check([]);
  const { mock } = await import('node:test');
  const start = Date.now(), from = performance.now();
  mock.timers.enable({ apis: ['Date'], now: start }); const clock = mock.method(performance, 'now', () => from + Date.now() - start);
  try {
    writeFileSync(summary('grok-unsure-1'), '{"info":');
    writeFileSync(store, 'not a database');
    for (const seconds of [20, 40, 59]) {
      mock.timers.setTime(start + seconds * 1000);
      const { found, unsure } = await freshSessions();
      assert.deepEqual([names(found), unsure.sort()], [all, ['codex', 'grok:grok-unsure-1']], `${seconds}`);
    }
    for (const seconds of [61, 80, 119]) {
      mock.timers.setTime(start + seconds * 1000);
      const { found, unsure } = await freshSessions();
      assert.deepEqual([names(found), unsure.sort()], ['grok:2', ['codex', 'grok:grok-unsure-1']], `${seconds}`);
    }
    writeFileSync(store, good);
    write('grok-unsure-1');
    assert.equal(names((await freshSessions()).found), all);
  } finally { mock.timers.reset(); clock.mock.restore(); }
  // Really gone is gone.
  rmSync(at('grok', 'sessions', 'x', 'grok-unsure-1'), { recursive: true });
  assert.equal(names((await freshSessions()).found), 'codex:1,grok:2');
});

test('a clock that is set back freezes nothing, and one that is set ahead forgets nothing', { skip: process.platform === 'win32' }, async (ctx) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'openworld-clock-'))), before = { ...process.env };
  ctx.after(() => { restore(before); rmSync(root, { recursive: true, force: true }); });
  const at = (...p: string[]) => join(root, ...p), dir = (...p: string[]) => (mkdirSync(at(...p), { recursive: true }), at(...p));
  Object.assign(process.env, { HOME: root, OPENWORLD_HOME: dir('ow'), OPENWORLD_LOCALIDE_DB: at('ssh', 'userdata', 'none.sqlite'), OPENWORLD_TERMINALS: '0', CLAUDE_CONFIG_DIR: at('claude'), CODEX_HOME: dir('codex'), GROK_HOME: dir('grok'), PATH: `${dir('bin')}${delimiter}${before.PATH}` });
  delete process.env.OPENWORLD_LOCAL_SESSIONS;
  const { localSessions, seenAtWork, forgetLocalSessions } = await import('./local-sessions.ts'), real = performance.now.bind(performance); let later = 100_000;
  ctx.mock.method(performance, 'now', () => real() + later); forgetLocalSessions();
  const grok = (name: string, turn: string) => { const g = dir('grok', 'sessions', 'x', name); writeFileSync(join(g, 'summary.json'), JSON.stringify({ info: { id: name, cwd: root }, created_at: new Date().toISOString() })); writeFileSync(join(g, 'events.jsonl'), lines({ type: turn })); writeFileSync(join(g, 'chat_history.jsonl'), lines({ type: 'user', content: 'x' })); };
  const names = async () => (await localSessions()).map((s) => s.id).sort();
  grok('grok-clock-1', 'turn_started'); assert.deepEqual(await names(), ['grok-clock-1']); assert.ok(Math.abs(seenAtWork('grok', 'grok-clock-1') - Date.now()) < 5000);
  ctx.mock.timers.enable({ apis: ['Date'], now: Date.now() - 3_600_000 }); grok('grok-clock-2', 'turn_ended');
  // It is the same answer for some seconds, and then it is looked up again.
  assert.deepEqual(await names(), ['grok-clock-1']); later += 5000; assert.deepEqual(await names(), ['grok-clock-1', 'grok-clock-2']);
  // What cannot be read is what it was for a minute, whatever the clock says meanwhile.
  writeFileSync(at('grok', 'sessions', 'x', 'grok-clock-2', 'summary.json'), '{'); ctx.mock.timers.setTime(Date.now() + 7_200_000); later += 5000; assert.deepEqual(await names(), ['grok-clock-1', 'grok-clock-2']);
  later += 61_000; assert.deepEqual(await names(), ['grok-clock-1']);
});

test('on a busy computer the programs that run are looked up late: then they count for the next look, and nothing is done with what they would tell', { skip: process.platform === 'win32' && 'the stand-in for ps is a shell script' }, async (ctx) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'openworld-busy-'))), before = { ...process.env };
  const at = (...p: string[]) => join(root, ...p), dir = (...p: string[]) => (mkdirSync(at(...p), { recursive: true }), at(...p));
  // Something that is there, for the folder that it works in. The stand-in says that it is an agent.
  const child = spawn('/bin/sleep', ['60'], { cwd: dir('work', 'shop'), stdio: 'ignore' });
  ctx.after(() => { child.kill(); restore(before); rmSync(root, { recursive: true, force: true }); });
  Object.assign(process.env, { HOME: root, OPENWORLD_HOME: dir('ow'), OPENWORLD_LOCALIDE_DB: at('ssh', 'userdata', 'none.sqlite'), CLAUDE_CONFIG_DIR: at('claude'), CODEX_HOME: dir('codex'), GROK_HOME: dir('grok'), PATH: `${dir('bin')}${delimiter}${before.PATH}` });
  delete process.env.OPENWORLD_LOCAL_SESSIONS; delete process.env.OPENWORLD_TERMINALS;
  const began = 'Thu Dec 24 04:00:00 2026', takes = (seconds: number) => writeFileSync(at('takes'), `${seconds}`);
  writeFileSync(at('bin', 'ps'), `#!/bin/sh\necho "$*" >> '${at('asked')}'\nsleep $(cat '${at('takes')}')\ncase "$*" in *comm=*) echo "${child.pid} 1 ?? ${began} /x/bin/aider";; *command=*) echo "${child.pid} /x/bin/aider";; *) echo "${child.pid} ${began}";; esac\n`);
  chmodSync(at('bin', 'ps'), 0o755);
  const { freshSessions, isUnsure } = await import('./local-sessions.ts'), { agentsRunning } = await import('./agent-processes.ts');
  // (After whatever the tests before this one have made of the time.)
  const real = performance.now.bind(performance); ctx.mock.method(performance, 'now', () => real() + 10_000_000);
  const look = async (most: number) => { const { found, unsure } = await freshSessions(most), [one] = found; return [found.map((s) => s.app), isUnsure(unsure, one ? `${one.app}:${one.id}` : 'aider:t1-1'), ...['codex', 'claude', 'zed'].map((app) => isUnsure(unsure, `${app}:${id(1)}`))]; };
  // Where a session of Codex is open is told by the programs. Claude Code says it itself, and Zed has a window of its own.
  takes(0.5); assert.deepEqual(await look(100), [[], true, true, false, false]);
  // Whoever asks meanwhile waits for the same look: a second one would only make it busier.
  const same = agentsRunning(); assert.equal(agentsRunning(), same); assert.equal((await same).agents.length, 1); assert.equal(readFileSync(at('asked'), 'utf8').split('comm=').length, 2);
  // The next one is late as well. What the last one found is there, and not sure.
  assert.deepEqual(await look(100), [['aider'], true, true, false, false]); await agentsRunning();
  // Somebody who has pressed something waits longer.
  assert.deepEqual(await look(5000), [['aider'], false, false, false, false]);
});
