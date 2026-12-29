// Copilot's sessions, from made-up stores of the real shape: the Copilot CLI's as version 1.0.129 writes them, and VS Code's
// as its objectMutationLog.ts and chatSessionStore.ts do (the same from 1.111 to 1.151). Everything somebody could have written has "hunter2" in it.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { pathToFileURL } from 'node:url';
import { chatFrom, copilotSessions, copilotWords, yamlValues } from './local-sessions-copilot.ts';

const DAY = 86_400_000, id = (n: number) => `ec33ebf9-0cba-4100-8142-c61503f6c5${String(n).padStart(2, '0')}`;
/** A process that was there and is not any more. */
const gone = spawnSync(process.execPath, ['-e', '']).pid;
const event = (type: string, data: object = {}, more: object = {}) => `${JSON.stringify({ type, data, id: 'e', timestamp: '2026-12-24T05:38:07.540Z', parentId: null, ...more })}\n`;
const START = event('session.start', { sessionId: 'x', version: 1, copilotVersion: '1.0.129', selectedModel: 'gpt-x', context: { cwd: '/hunter2' } }), ASK = event('user.message', { content: 'hunter2 asked', transformedContent: 'hunter2' });
const TURN = event('assistant.turn_start', { turnId: '0' }), END = event('assistant.turn_end', { turnId: '0' }), SHUT = event('session.shutdown', { shutdownType: 'routine' });
const say = (content: string, toolRequests: object[] = [], more = {}) => event('assistant.message', { model: 'gpt-x', content, toolRequests }, more);
const tool = (toolName: string, args: object, toolCallId = 'call-1', more = {}) => event('tool.execution_start', { toolCallId, toolName, arguments: args, model: 'gpt-x' }, more);
const CALL = say('hunter2', [{ toolCallId: 'call-1', name: 'bash', arguments: { command: 'npm test' } }]), RUN = tool('bash', { command: 'TOKEN=hunter2 npm test' }), DONE = event('tool.execution_complete', { toolCallId: 'call-1', success: true, result: { content: 'hunter2 '.repeat(5000) } });
const PERMIT = event('permission.requested', { requestId: 'p-1', permissionRequest: { kind: 'shell', fullCommandText: 'hunter2' } });

function home(ctx: TestContext) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'openworld-copilot-'))), before = { ...process.env };
  ctx.after(() => { for (const key of Object.keys(process.env)) if (!(key in before)) delete process.env[key]; Object.assign(process.env, before); rmSync(root, { recursive: true, force: true }); });
  const at = (...p: string[]) => join(root, ...p), dir = (...p: string[]) => (mkdirSync(at(...p), { recursive: true }), at(...p));
  Object.assign(process.env, { HOME: root, USERPROFILE: root, COPILOT_HOME: at('copilot'), VSCODE_APPDATA: at('apps') });
  const put = (text: string, ...p: string[]) => { dir(dirname(join(...p))); writeFileSync(at(...p), text); return at(...p); };
  /** A session of the CLI. `lock`: the process that has it open. */
  const cli = (n: number, events: string, { lock, yaml = '', client = 'github/cli', cwd = '/work/shop', minutes = 1 }: { lock?: number; yaml?: string; client?: string; cwd?: string; minutes?: number } = {}) => {
    const own = ['copilot', 'session-state', id(n)], when = new Date(Date.now() - minutes * 60_000);
    put(`id: ${id(n)}\ncwd: ${cwd}\nclient_name: ${client}\nlast_client_name: ${client}\nname: hunter2 title ${n}\nuser_named: false\ncreated_at: 2026-12-24T05:38:06.975Z\n${yaml}`, ...own, 'workspace.yaml');
    if (lock) put(String(lock), ...own, `inuse.${lock}.lock`);
    if (events) utimesSync(put(events, ...own, 'events.jsonl'), when, when);
    return at(...own, 'events.jsonl');
  };
  return { at, dir, put, cli };
}
const list = async (after = Date.now() - DAY) => (await copilotSessions(after)).sort((a, b) => a.id.localeCompare(b.id));
const told = async () => (await list()).map((s) => `${s.id.slice(-2)} ${s.label}: ${s.status}${s.doing ? `, ${s.doing}` : ''}`);
/** Every file of a store with what is in it and when it was written. */
const all = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? all(join(dir, f.name)) : [`${join(dir, f.name)} ${statSync(join(dir, f.name)).mtimeMs} ${createHash('sha256').update(readFileSync(join(dir, f.name))).digest('hex')}`]));

test('where Copilot never was there is nothing, and nothing is made', async (ctx) => {
  const h = home(ctx);
  assert.deepEqual([await list(0), await copilotWords(id(1), 5), readdirSync(h.at())], [[], [], []]);
});

test('a session of the CLI stands as its last turn does', async (ctx) => {
  const h = home(ctx), lock = process.pid, asked = START + ASK + TURN;
  h.cli(1, asked, { lock }); h.cli(2, asked + CALL + RUN, { lock });
  // Between two steps of one answer, and after the last one.
  h.cli(3, asked + CALL + RUN + DONE + END, { lock }); h.cli(4, asked + CALL + RUN + DONE + END + TURN + say('hunter2') + END + event('session.usage_checkpoint'), { lock });
  // It asks for a permission, then for an answer, and has got both.
  h.cli(5, asked + CALL + RUN + PERMIT, { lock }); h.cli(6, asked + CALL + tool('ask_user', { question: 'hunter2' }), { lock });
  h.cli(7, asked + CALL + RUN + PERMIT + event('permission.completed', { requestId: 'p-1', result: { kind: 'approved' } }), { lock }); h.cli(8, asked + CALL + tool('ask_user', {}) + DONE, { lock });
  // An error ends it, an error that it got over does not. Stopped by you, and closed.
  h.cli(9, asked + END + event('session.error', { errorType: 'query', message: 'hunter2' }) + SHUT); h.cli(10, asked + event('session.error', { errorType: 'rate_limit' }) + TURN + CALL + RUN, { lock });
  h.cli(13, asked + CALL + event('session.error', { errorType: 'query' }) + RUN, { lock });
  h.cli(11, asked + CALL + RUN + event('abort', { reason: 'user_initiated' }) + END, { lock }); h.cli(12, asked + CALL + RUN + PERMIT + END + SHUT);
  assert.deepEqual(await told(), ['01 Copilot CLI: running, Thinking it over', '02 Copilot CLI: running, Running the tests', '03 Copilot CLI: running, Running the tests', '04 Copilot CLI: idle', '05 Copilot CLI: waiting', '06 Copilot CLI: waiting',
    '07 Copilot CLI: running, Running the tests', '08 Copilot CLI: running, Using a tool', '09 Copilot CLI: failed', '10 Copilot CLI: running, Running the tests', '11 Copilot CLI: idle', '12 Copilot CLI: idle', '13 Copilot CLI: running, Running the tests']);
  const [, two] = await list();
  assert.deepEqual([two.dir, two.title, two.model, two.startedAt, two.href], ['/work/shop', 'hunter2 title 2', 'gpt-x', '2026-12-24T05:38:06.975Z', null]);
  assert.doesNotMatch((await list()).map((s) => s.doing).join(), /hunter2|TOKEN/);
});

test('a turn that was cut off is over', async (ctx) => {
  const h = home(ctx), going = START + ASK + TURN + CALL + RUN;
  // Killed: its lock is still there. Without any lock, and with one, it counts for half an hour.
  h.cli(1, going, { lock: gone }); h.cli(2, going); h.cli(3, going, { minutes: 31 }); h.cli(4, going, { lock: process.pid, minutes: 31 });
  // Killed while it was asking, and opened again since. And a question can wait as long as its window is open.
  h.cli(5, going + PERMIT + event('session.resume', {}), { lock: process.pid }); h.cli(6, going + PERMIT, { lock: process.pid, minutes: 600 }); h.cli(7, going + PERMIT, { lock: gone });
  assert.deepEqual(await told(), ['01 Copilot CLI: idle', '02 Copilot CLI: running, Running the tests', '03 Copilot CLI: idle', '04 Copilot CLI: idle', '05 Copilot CLI: idle', '06 Copilot CLI: waiting', '07 Copilot CLI: idle']);
});

test('what a helper does is no step of the session, but its question is one to you', async (ctx) => {
  const h = home(ctx), by = { agentId: 'helper-1' }, main = START + ASK + TURN + say('', [{ name: 'task', arguments: {} }]) + tool('task', { prompt: 'hunter2' }, 'call-0');
  const helper = event('subagent.started', {}, by) + event('user.message', { content: 'hunter2 for the helper', source: 'agent-x' }, by) + event('assistant.turn_start', {}, by) + say('hunter2 inner', [], by) + tool('bash', { command: 'npm test' }, 'call-9', by);
  h.cli(1, main + helper, { lock: process.pid }); h.cli(2, main + helper + event('assistant.turn_end', {}, by), { lock: process.pid }); h.cli(3, main + helper + event('permission.requested', { requestId: 'p-9' }, by), { lock: process.pid });
  // One that goes on by itself after its session was closed is a helper as a whole.
  h.cli(4, event('session.start', { sessionId: 'x', detachedFromSpawningParentSessionId: id(1) }) + ASK + TURN, { lock: process.pid });
  assert.deepEqual(await told(), ['01 Copilot CLI: running, Briefing a helper', '02 Copilot CLI: running, Briefing a helper', '03 Copilot CLI: waiting']);
  assert.deepEqual((await copilotWords(id(1), 9)).map((s) => s.text), ['hunter2 asked']);
});

test('what was known of a file says nothing of another one in its place', async (ctx) => {
  const h = home(ctx), lock = process.pid, then = new Date(Date.now() - 5000), put = (events: string) => { const file = h.cli(1, events, { lock }); utimesSync(file, then, then); };
  // As old as the one before it.
  put(START + ASK + TURN + CALL + RUN); assert.deepEqual(await told(), ['01 Copilot CLI: running, Running the tests']);
  put(START + ASK + TURN + CALL + RUN + SHUT); assert.deepEqual(await told(), ['01 Copilot CLI: idle']);
  // It was a helper. That is gone, and somebody began this one.
  const helper = event('session.start', { sessionId: 'x', detachedFromSpawningParentSessionId: id(1) }) + ASK + TURN;
  h.cli(2, helper, { lock }); assert.equal((await told()).length, 1);
  rmSync(h.at('copilot', 'session-state', id(2)), { recursive: true }); await told(); h.cli(2, START + ASK + TURN, { lock }); assert.deepEqual((await told())[1], '02 Copilot CLI: running, Thinking it over');
  // Its first line is still being written.
  h.cli(3, helper.slice(0, 40), { lock }); await told(); h.cli(3, helper, { lock }); assert.equal((await told()).length, 2);
});

test('half a line, and kinds of events of a later version, change nothing', async (ctx) => {
  const h = home(ctx), lock = process.pid, going = START + ASK + TURN + CALL + RUN;
  const file = h.cli(1, going + SHUT.slice(0, 40), { lock }); h.cli(2, going + event('session.thought_v9', { anything: { type: 'abort' } }) + 'not a line at all\n\n', { lock });
  // Another order of the same words, and no word that is known.
  h.cli(3, going + `${JSON.stringify({ id: 'e', timestamp: 'x', type: 'abort', data: {} })}\n`, { lock }); h.cli(4, event('v9.begin') + event('v9.work'), { lock });
  assert.deepEqual(await told(), ['01 Copilot CLI: running, Running the tests', '02 Copilot CLI: running, Running the tests', '03 Copilot CLI: idle', '04 Copilot CLI: idle']);
  appendFileSync(file, SHUT.slice(40)); assert.equal((await told())[0], '01 Copilot CLI: idle');
});

test('two sessions in one folder are two, old ones are left out, and one that is open is not', async (ctx) => {
  const h = home(ctx), over = START + ASK + TURN + say('ok') + END;
  h.cli(1, over); h.cli(2, over); h.cli(3, over + SHUT, { minutes: 3000 }); h.cli(4, over, { minutes: 3000, lock: process.pid }); h.cli(5, '', { lock: process.pid });
  h.cli(6, over, { cwd: 'not/a/full/path' }); h.put('', 'copilot', 'session-state', '.session-operation-locks', `${id(1)}.lock`); h.put(over, 'copilot', 'session-state', id(8), 'events.jsonl');
  assert.deepEqual((await list()).map((s) => [s.id.slice(-2), s.dir, s.status]), [1, 2, 4, 5].map((n) => [`0${n}`, '/work/shop', 'idle']));
});

test('the name and the folder are read as they were written', () => {
  const of = yamlValues("id: x\ncwd: '/work/it''s a: \"shop\" #1'\nname: |-\n  hunter2: first\n\n  then second\nuser_named: false\nplain: long and\n  folded\nquoted: \"a \\\"b\\\" \\u00e9\"\nempty:\nlast: 1");
  assert.deepEqual(of, { id: 'x', cwd: '/work/it\'s a: "shop" #1', name: 'hunter2: first then second', user_named: 'false', plain: 'long and folded', quoted: 'a "b" é', empty: '', last: '1' });
});

test('the last words of a session, without what no person said', async (ctx) => {
  const h = home(ctx);
  // It was begun in an earlier file, which it names, and repeats the end of that.
  const file = h.cli(1, event('session.journal_link', { version: 1, sessionId: 'x', previousFile: '0001.jsonl' }) + event('user.message', { content: 'first' }, { checkpoint: true }) + event('user.message', { content: 'from a skill', source: 'skill-pdf' })
    + event('user.message', { content: 'third' }) + say('  ') + say('fourth') + END + ASK.slice(0, 60));
  writeFileSync(join(dirname(file), '0001.jsonl'), START + event('user.message', { content: 'first' }) + say('second'));
  const words = async (limit: number, n = 1) => (await copilotWords(id(n), limit)).map((s) => `${s.from}: ${s.text}`);
  assert.deepEqual([await words(9), await words(3), await words(0)], [['you: first', 'agent: second', 'you: third', 'agent: fourth'], ['agent: second', 'you: third', 'agent: fourth'], []]);
  assert.equal((await copilotWords(id(1), 1))[0].at, '2026-12-24T05:38:07.540Z');
  h.cli(2, event('session.journal_link', { previousFile: '../../../../hunter2.jsonl' }) + ASK); assert.deepEqual(await words(9, 2), ['you: hunter2 asked']);
  assert.deepEqual(await copilotWords('../../etc/passwd', 5), []);
});

// ---------- VS Code ----------

const line = (change: object) => `${JSON.stringify(change)}\n`;
const chat = (requests: object[] = [], more = {}) => line({ kind: 0, v: { version: 3, creationDate: 1, initialLocation: 'panel', sessionId: 'x', requests, pendingRequests: [], ...more } });
const request = (value: number, more = {}) => ({ requestId: 'request_1', timestamp: Date.now() - 120_000, message: { text: 'hunter2 asked', parts: [] }, modelId: 'copilot/gpt-x', response: [], modelState: { value }, ...more });
const asks = (...v: object[]) => line({ kind: 2, k: ['requests'], v }), state = (n: number, value: number) => line({ kind: 1, k: ['requests', n, 'modelState'], v: { value, ...(value && value < 4 ? { completedAt: Date.now() - 60_000 } : {}) } });
const piece = (n: number, ...v: object[]) => line({ kind: 2, k: ['requests', n, 'response'], v }), result = (n: number, code?: string) => line({ kind: 1, k: ['requests', n, 'result'], v: { errorDetails: { code, message: 'hunter2' } } });
function editor(h: ReturnType<typeof home>, name = 'Code', pid: number | null = process.pid) {
  if (pid) h.put(String(pid), 'apps', name, 'code.lock');
  const user = ['apps', name, 'User'];
  return {
    user, workspace: (of: string, place: object) => h.put(JSON.stringify(place), ...user, 'workspaceStorage', of, 'workspace.json'),
    chat: (of: string, n: number, text: string, minutes = 1, kind = 'jsonl') => { const when = new Date(Date.now() - minutes * 60_000), file = h.put(text, ...user, 'workspaceStorage', of, 'chatSessions', `${id(n)}.${kind}`); utimesSync(file, when, when); return file; },
  };
}
const folder = (path: string) => ({ folder: pathToFileURL(path).href });
async function index(file: string, entries: object) {
  const { DatabaseSync } = await import('node:sqlite'), db = new DatabaseSync(file);
  db.exec('CREATE TABLE ItemTable (key TEXT UNIQUE ON CONFLICT REPLACE, value BLOB)');
  db.prepare('INSERT INTO ItemTable VALUES (?, ?)').run('chat.ChatSessionStore.index', JSON.stringify({ version: 1, entries })); db.close();
}

test('a chat in VS Code stands as its last request does, and has a link to itself', async (ctx) => {
  const h = home(ctx), code = editor(h), place = h.dir('work', 'my shop #1');
  code.workspace('w1', folder(place));
  code.chat('w1', 1, chat() + asks(request(0)) + piece(0, { value: 'hunter2' })); code.chat('w1', 2, chat() + asks(request(0)) + state(0, 4)); code.chat('w1', 3, chat() + asks(request(0)) + state(0, 4) + state(0, 0) + state(0, 1));
  code.chat('w1', 4, chat() + asks(request(0)) + state(0, 3)); code.chat('w1', 5, chat() + asks(request(0)) + result(0) + state(0, 1)); code.chat('w1', 6, chat() + asks(request(0)) + result(0, 'canceled') + state(0, 1)); code.chat('w1', 7, chat() + asks(request(0)) + state(0, 2));
  // Nothing was asked yet, or it was taken back. The next one is at work, though the one before it failed.
  code.chat('w1', 8, chat() + line({ kind: 1, k: ['inputState', 'inputText'], v: 'hunter2' })); code.chat('w1', 9, chat() + asks(request(1)) + line({ kind: 2, k: ['requests'], i: 0 })); code.chat('w1', 10, chat([request(3)]) + asks(request(0)));
  await index(h.at(...code.user, 'workspaceStorage', 'w1', 'state.vscdb'), { [id(1)]: { sessionId: id(1), title: 'hunter2 title', timing: { created: Date.parse('2026-12-24T01:00:00Z') } }, 'copilotcli:/hunter2-other': { isExternal: true, title: 'x' } });
  assert.deepEqual(await told(), ['01 Copilot: running', '02 Copilot: waiting', '03 Copilot: idle', '04 Copilot: failed', '05 Copilot: failed', '06 Copilot: idle', '07 Copilot: idle', '10 Copilot: running']);
  const [one, two] = await list(), link = new URL(one.href!);
  assert.deepEqual([one.dir, one.title, one.model, one.startedAt, two.title], [place, 'hunter2 title', 'gpt-x', '2026-12-24T01:00:00.000Z', 'Copilot chat']);
  assert.deepEqual([link.protocol, link.host, decodeURIComponent(link.pathname), link.searchParams.get('session')], ['vscode:', 'file', process.platform === 'win32' ? `/${place.replaceAll('\\', '/')}` : place, `vscode-chat-session://local/${Buffer.from(id(1)).toString('base64url')}`]);
});

test('a chat that was at work when VS Code closed is over', async (ctx) => {
  const h = home(ctx);
  for (const [name, pid] of [['Code', gone], ['Code - Insiders', null], ['VSCodium', process.pid]] as [string, number | null][]) { const code = editor(h, name, pid); code.workspace('w', folder('/work/shop')); code.chat('w', name.length, chat([request(0)])); code.chat('w', name.length + 20, chat([request(4)])); }
  editor(h, 'VSCodium').chat('w', 50, chat([request(0)]), 31);
  assert.deepEqual((await list()).map((s) => `${s.id.slice(-2)} ${s.status} ${s.href!.split(':')[0]}`), ['04 idle vscode', '08 running vscodium', '15 idle vscode-insiders', '24 idle vscode', '28 waiting vscodium', '35 idle vscode-insiders', '50 idle vscodium']);
  assert.ok((await list()).every((s) => (s.status === 'idle' ? s.unended && s.cut : !s.unended && !s.cut)));
});

test('a chat without a folder of its own is told, and one that moved along is told once', async (ctx) => {
  const h = home(ctx), code = editor(h), done = chat([request(1)]), untitled = h.at('apps', 'Code', 'Workspaces', '17', 'workspace.json');
  h.put(done, ...code.user, 'globalStorage', 'emptyWindowChatSessions', `${id(1)}.jsonl`);
  code.workspace('far', { folder: 'vscode-remote://ssh-remote%2Bhunter2/srv/shop' }); code.chat('far', 2, done); code.workspace('several', { workspace: pathToFileURL(h.at('work', 'all.code-workspace')).href }); code.chat('several', 3, done);
  code.workspace('untitled', { workspace: pathToFileURL(untitled).href }); code.chat('untitled', 4, done); code.chat('nothing', 5, done);
  code.workspace('old', folder('/work/old')); code.workspace('new', folder('/work/new')); code.chat('old', 6, chat([request(1, { modelState: { value: 1, completedAt: Date.now() - 9e6 } })]), 9); code.chat('new', 6, done); code.chat('new', 7, chat([request(1)]), 3000);
  // Kept in the older way: the whole chat in one piece. Of two, the newer way counts.
  code.chat('new', 8, JSON.stringify({ version: 3, requests: [request(1)] }), 1, 'json'); code.chat('new', 9, JSON.stringify({ version: 3, requests: [request(3)] }), 1, 'json'); code.chat('new', 9, done);
  assert.deepEqual((await list()).map((s) => [s.id.slice(-2), s.dir, s.status, s.href?.split('?')[0] ?? null]), [['01', h.at(), 'idle', null], ['02', h.at(), 'idle', null], ['03', h.at('work'), 'idle', `vscode://file${pathToFileURL(h.at('work', 'all.code-workspace')).pathname}`],
    ['04', h.at(), 'idle', `vscode://file${pathToFileURL(untitled).pathname}`], ['05', h.at(), 'idle', null], ['06', '/work/new', 'idle', 'vscode://file/work/new'], ['08', '/work/new', 'idle', 'vscode://file/work/new'], ['09', '/work/new', 'idle', 'vscode://file/work/new']]);
});

test('the words of a chat in VS Code are put together from its lines', async (ctx) => {
  const h = home(ctx), code = editor(h);
  const text = chat() + asks(request(0)) + piece(0, { value: 'one ' }, { kind: 'thinking', value: 'not this' }) + line({ kind: 2, k: ['requests', 0, 'response'], v: [{ value: 'One, ' }, { kind: 'toolInvocationSerialized', toolId: 'x' }, { kind: 'markdownContent', content: { value: 'two.' } }], i: 0 }) + state(0, 1)
    + asks(request(0, { message: { text: 'and then?' } })) + line({ kind: 3, k: ['customTitle'] }) + line({ kind: 1, k: ['__proto__', 'hunter2'], v: 1 }) + '{"kind":1,"k":["requests",1,"modelSt';
  code.chat('w', 1, text);
  assert.deepEqual((await copilotWords(id(1), 9)).map((s) => `${s.from}: ${s.text}`), ['you: hunter2 asked', 'agent: One, two.', 'you: and then?']);
  assert.deepEqual((await copilotWords(id(1), 1)).map((s) => s.text), ['and then?']); assert.equal(chatFrom(text).requests.length, 2); assert.equal(({} as any).hunter2, undefined);
});

test('a session of the CLI that VS Code ran is opened there', async (ctx) => {
  const h = home(ctx), over = START + ASK + TURN + say('ok') + END;
  h.cli(1, over, { client: 'vscode' }); h.cli(2, over, { client: 'vscode' });
  assert.deepEqual((await list()).map((s) => [s.label, s.href]), [['Copilot', null], ['Copilot', null]]);
  editor(h).workspace('w', folder('/work/shop'));
  const link = (scheme: string, n: number) => `vscode://file/work/shop?session=${encodeURIComponent(`${scheme}:/${id(n)}`)}`, links = async () => (await list()).map((s) => s.href);
  assert.deepEqual(await links(), [link('copilotcli', 1), link('copilotcli', 2)]);
  // Those of its agent host have another address, and where there is one, it is not known whether the others still have theirs.
  h.put('', 'apps', 'Code', 'agentSessionData', id(2), 'session.db'); assert.deepEqual(await links(), [null, link('agent-host-copilotcli', 2)]);
  // Which of two it was is not known.
  h.dir('apps', 'VSCodium', 'User'); assert.deepEqual(await links(), [null, null]);
});

test('a store that cannot be read is not an empty one, and one broken session does not hide the others', { skip: process.platform === 'win32' || process.getuid?.() === 0 ? 'root reads everything' : false }, async (ctx) => {
  const h = home(ctx), over = START + ASK + TURN + say('ok') + END, broken = h.cli(1, over); h.cli(2, over);
  chmodSync(broken, 0); assert.deepEqual(await told(), ['02 Copilot CLI: idle']); chmodSync(broken, 0o600); assert.equal((await told()).length, 2);
  const store = h.at('copilot', 'session-state'); chmodSync(store, 0); await assert.rejects(list()); chmodSync(store, 0o700);
  // VS Code holds its list of titles: it is read all the same. While it is being written or is none, the chats are still there.
  const code = editor(h); code.workspace('w', folder('/work/shop')); code.chat('w', 3, chat([request(1)])); const db = h.at(...code.user, 'workspaceStorage', 'w', 'state.vscdb');
  await index(db, { [id(3)]: { title: 'hunter2 title' } }); const { DatabaseSync } = await import('node:sqlite'), busy = new DatabaseSync(db); busy.exec('BEGIN EXCLUSIVE');
  writeFileSync(`${db}-journal`, 'half'); assert.equal((await list())[2].title, 'Copilot chat'); rmSync(`${db}-journal`); assert.equal((await list())[2].title, 'hunter2 title'); busy.exec('ROLLBACK'); busy.close();
  writeFileSync(db, 'hunter2'); assert.deepEqual([(await list())[2].title, (await list())[2].status], ['Copilot chat', 'idle']);
});

test('reading leaves both stores byte for byte as they were, and the second look is quick', async (ctx) => {
  const h = home(ctx), code = editor(h), long = START + ASK + TURN + (CALL + RUN + DONE + END + TURN).repeat(6);
  for (let n = 1; n < 20; n++) h.cli(n, long, n % 3 ? {} : { lock: process.pid });
  for (let n = 20; n < 40; n++) { code.workspace(`w${n % 4}`, folder(`/work/${n % 4}`)); code.chat(`w${n % 4}`, n, chat([request(1, { response: [{ value: 'hunter2 '.repeat(5000) }] })]) + asks(request(0))); }
  for (let n = 0; n < 4; n++) await index(h.at(...code.user, 'workspaceStorage', `w${n}`, 'state.vscdb'), {});
  const before = all(h.at()); assert.equal((await list()).length, 39); await copilotWords(id(1), 5); await copilotWords(id(21), 5);
  let quickest = Infinity; for (let i = 0; i < 5; i++) { const from = performance.now(); await copilotSessions(Date.now() - DAY); quickest = Math.min(quickest, performance.now() - from); }
  assert.deepEqual(all(h.at()), before); ctx.diagnostic(`39 sessions, again: ${quickest.toFixed(1)} ms`); assert.ok(quickest < 150, `${quickest} ms`);
});

test("VS Code's lists of titles get no files beside them", async (ctx) => {
  const h = home(ctx), code = editor(h); code.workspace('w', folder('/work/shop')); code.chat('w', 1, chat([request(1)]));
  const db = h.at(...code.user, 'workspaceStorage', 'w', 'state.vscdb'), { DatabaseSync } = await import('node:sqlite'); await index(db, { [id(1)]: { title: 'hunter2 title' } });
  const own = new DatabaseSync(db); own.exec('PRAGMA journal_mode = WAL'); own.close(); const before = all(h.at());
  assert.equal((await list())[0].title, 'hunter2 title'); assert.deepEqual(all(h.at()), before);
});

test('a number that another program has now keeps no session open, and where nobody can say so it is half an hour', { skip: process.platform === 'win32' && 'the stand-in for ps is a shell script' }, async (ctx) => {
  const h = home(ctx), path = process.env.PATH, real = performance.now.bind(performance); let later = 0; ctx.mock.method(performance, 'now', () => real() + later);
  const ps = (text: string) => { chmodSync(h.put(`#!/bin/sh\n${text}\n`, 'bin', 'ps'), 0o755); later += 11_000; }; process.env.PATH = `${h.at('bin')}${delimiter}${path}`;
  const asked = START + ASK + TURN + CALL + PERMIT, lock = (n: number, minutes: number) => { const when = new Date(Date.now() - minutes * 60_000); utimesSync(h.at('copilot', 'session-state', id(n), `inuse.${process.pid}.lock`), when, when); };
  h.cli(1, asked, { lock: process.pid, minutes: 90 }); lock(1, 120); h.cli(2, asked, { lock: process.pid, minutes: 5 }); lock(2, 120);
  const code = editor(h, 'Code', process.pid); code.workspace('w', folder('/work/shop')); code.chat('w', 3, chat() + asks(request(0)) + state(0, 4), 90); const at = new Date(Date.now() - 120 * 60_000); utimesSync(h.at('apps', 'Code', 'code.lock'), at, at);
  const how = async () => (await list()).map((s) => s.status);
  ps(`echo "${process.pid} Thu Jan  1 00:00:00 2026"`); assert.deepEqual(await how(), ['waiting', 'waiting', 'waiting']);
  ps(`echo "${process.pid} ${new Date(Date.now() - 60_000).toString().replace(/^(\w+ \w+ \d+) (\d+) ([\d:]+).*/, '$1 $3 $2')}"`); assert.deepEqual(await how(), ['idle', 'idle', 'idle']);
});

test('one that counts as over only because it is silent, was killed, or writes what is not known here, says so', async (ctx) => {
  const h = home(ctx), going = START + ASK + TURN + CALL + RUN, lock = process.pid;
  h.cli(1, going, { minutes: 31 }); h.cli(2, going, { lock, minutes: 31 }); h.cli(3, going + PERMIT, { lock: gone }); h.cli(4, event('v9.begin') + event('v9.work'), { lock });
  // Through with it, stopped by you, opened again after that, and nothing asked yet.
  h.cli(5, START + ASK + TURN + say('ok') + END, { lock }); h.cli(6, going + event('abort'), { lock }); h.cli(7, going + PERMIT + event('session.resume'), { lock }); h.cli(8, START, { lock }); h.cli(9, '', { lock }); h.cli(10, going, { lock });
  assert.deepEqual((await list()).map((s) => [Number(s.id.slice(-2)), s.status, s.unended]), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => [n, n === 10 ? 'running' : 'idle', n < 5 ? true : undefined]));
  assert.deepEqual((await list()).filter((s) => s.cut).map((s) => Number(s.id.slice(-2))), [1, 2, 3, 6, 7]);
  // The last line is only half there: what comes after the end that the others tell of is not known.
  const file = h.cli(5, START + ASK + TURN + say('ok') + END + ASK.slice(0, 40), { lock }), now = async () => { const s = (await list()).find((s) => s.id === id(5))!; return [s.status, s.unended, s.cut]; };
  assert.deepEqual(await now(), ['idle', true, undefined]); appendFileSync(file, ASK.slice(40)); assert.deepEqual(await now(), ['running', undefined, undefined]);
});

test('what a helper asks is an open question whatever the session around it said after that, until you say something or it is closed', async (ctx) => {
  const h = home(ctx), lock = process.pid, helper = { agentId: 'h-1' }, asks = event('permission.requested', { requestId: 'p-2', permissionRequest: { kind: 'shell', fullCommandText: 'hunter2' } }, helper), turn = START + ASK + TURN;
  h.cli(1, turn + asks + say('hunter2 goes on') + END, { lock }); h.cli(2, turn + tool('ask_user', { question: 'hunter2' }, 'call-9', helper) + CALL + RUN, { lock });
  // It was answered. You went on with something else. It was stopped, closed, and opened again.
  h.cli(3, turn + asks + say('ok') + event('permission.completed', { requestId: 'p-2' }, helper) + END, { lock }); h.cli(4, turn + asks + ASK + TURN + say('ok') + END, { lock });
  h.cli(5, turn + asks + event('abort'), { lock }); h.cli(6, turn + asks + say('ok') + END + SHUT); h.cli(7, turn + asks + say('ok') + END + event('session.resume'), { lock });
  // Its process is gone: nobody waits, and it did not finish.
  h.cli(8, turn + asks + say('ok') + END, { lock: gone });
  assert.deepEqual((await list()).map((s) => [Number(s.id.slice(-2)), s.status, s.unended, s.cut]), [[1, 'waiting', undefined, undefined], [2, 'waiting', undefined, undefined], [3, 'idle', undefined, undefined], [4, 'idle', undefined, undefined],
    [5, 'idle', undefined, true], [6, 'idle', undefined, undefined], [7, 'idle', undefined, undefined], [8, 'idle', true, true]]);
});

test('what you stopped did not finish, and is over: in the CLI and in VS Code', async (ctx) => {
  const h = home(ctx), code = editor(h), lock = process.pid, turn = START + ASK + TURN; code.workspace('w1', folder(h.dir('work', 'shop')));
  h.cli(1, turn + CALL + RUN + event('abort', { reason: 'user_initiated' }), { lock }); h.cli(2, turn + say('ok') + END + SHUT);
  code.chat('w1', 3, chat() + asks(request(0)) + state(0, 2)); code.chat('w1', 4, chat() + asks(request(0)) + result(0, 'canceled') + state(0, 1)); code.chat('w1', 5, chat() + asks(request(0)) + state(0, 1));
  assert.deepEqual((await list()).map((s) => [Number(s.id.slice(-2)), s.status, s.unended, s.cut]), [[1, 'idle', undefined, true], [2, 'idle', undefined, undefined], [3, 'idle', undefined, true], [4, 'idle', undefined, true], [5, 'idle', undefined, undefined]]);
});

test('a turn that is only taken from how much there is goes on, and when it is silent nobody says that it was stopped', async (ctx) => {
  const h = home(ctx), much = event('something.new', { text: 'x'.repeat(4_100_000) }), lock = process.pid; h.cli(1, START + ASK + TURN + much, { lock }); h.cli(2, START + ASK + TURN + much, { lock, minutes: 31 });
  assert.deepEqual((await list()).map((s) => [s.status, s.unended, s.cut]), [['running', undefined, undefined], ['idle', true, undefined]]);
});

test('what a helper asked can be further back than is read: then nobody knows that nothing is open', async (ctx) => {
  const h = home(ctx), lock = process.pid, asks = event('permission.requested', { requestId: 'p-2' }, { agentId: 'h-1' }), much = (n: number) => event('tool.execution_complete', { toolCallId: 'c-9', success: true, result: { content: 'x'.repeat(n) } }), ends = say('ok') + END;
  h.cli(1, START + ASK + TURN + asks + much(4_100_000) + ends, { lock }); h.cli(2, START + ASK + TURN + asks + much(1000) + ends, { lock });
  // The last thing you said is near enough, or it was stopped or closed after all that. And one whose file does not begin with its beginning.
  h.cli(3, START + much(4_100_000) + ASK + TURN + ends, { lock }); h.cli(4, START + ASK + TURN + much(4_100_000) + event('abort'), { lock }); h.cli(5, event('session.journal_link', { previousFile: 'x.jsonl' }) + TURN + ends, { lock });
  assert.deepEqual((await list()).map((s) => [s.status, s.unended, s.cut]), [['idle', true, undefined], ['waiting', undefined, undefined], ['idle', undefined, undefined], ['idle', undefined, true], ['idle', true, undefined]]);
});

test('half a line after a stop in VS Code: it is not known what comes after it', async (ctx) => {
  const h = home(ctx), code = editor(h); code.workspace('w1', folder(h.dir('work', 'shop'))); const how = async () => { const [s] = await list(); return [s.status, s.unended, s.cut]; }, text = chat() + asks(request(0)) + state(0, 2);
  code.chat('w1', 1, text); assert.deepEqual(await how(), ['idle', undefined, true]); code.chat('w1', 1, `${text}{"kind":2,"k":["requ`); assert.deepEqual(await how(), ['idle', true, true]);
});
