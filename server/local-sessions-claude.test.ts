// Claude Code's sessions, from made-up stores with the shape that Claude Code 2.1.358 and the Claude desktop app 19.56994 give theirs.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { appendFileSync, chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test, { type TestContext } from 'node:test';

const id = (n: number) => `ec33ebf9-0cba-4100-8142-c61503f6${String(n).padStart(4, '0')}`, short = (n: number) => `ec33${String(n).padStart(4, '0')}`;
const root = realpathSync(mkdtempSync(join(tmpdir(), 'openworld-claude-'))), before = { ...process.env };
/** A stand-in for ps: this process and the one above it, which stand in for Claude Code, began long ago. */
mkdirSync(join(root, 'long')); writeFileSync(join(root, 'long', 'ps'), `#!/bin/sh\nfor p in ${process.pid} ${process.ppid}; do echo "$p Thu Jan  1 00:00:00 2026"; done\n`); chmodSync(join(root, 'long', 'ps'), 0o755);
Object.assign(process.env, { HOME: root, USERPROFILE: root, OPENWORLD_HOME: join(root, 'ow'), OPENWORLD_LOCALIDE_DB: join(root, 'ssh', 'userdata', 'state.sqlite'), OPENWORLD_T3CODE_DB: join(root, 't3', 'userdata', 'statev2.sqlite'), CLAUDE_USER_DATA_DIR: join(root, 'desktop'), PATH: [join(root, 'bin'), join(root, 'long'), '/usr/bin', '/bin'].join(delimiter) });
test.after(() => { process.env = before; rmSync(root, { recursive: true, force: true }); });
const { claudeSessions, claudeWords, claudeEditorLink, claudeNow } = await import('./local-sessions-claude.ts');
const DAY = 86_400_000, skip = process.platform === 'win32' ? 'the stand-in app is a shell script, and folders are not closed this way' : false;

/** A home of its own for each test. */
let n = 0;
function home(ctx: TestContext) {
  const claude = join(root, `claude${++n}`), at = (...p: string[]) => join(claude, ...p), work = join(root, 'work', 'shop');
  process.env.CLAUDE_CONFIG_DIR = claude; mkdirSync(work, { recursive: true });
  const put = (file: string, said: unknown, minutes = 0) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, typeof said === 'string' ? said : JSON.stringify(said)); const then = (Date.now() - minutes * 60_000) / 1000; utimesSync(file, then, then); return file; };
  ctx.after(() => rmSync(join(root, 'desktop'), { recursive: true, force: true }));
  let files = 1000;
  return {
    at, put, work,
    /** The file of a session that is open. The process that runs this test stands in for its own. */
    open: (k: number, over: object = {}) => put(at('sessions', `${++files}.json`), { pid: process.pid, sessionId: id(k), cwd: work, startedAt: Date.now() - 3_600_000, procStart: '', version: '2.1.358', kind: 'interactive', entrypoint: 'cli', name: 'shop-1', status: 'idle', statusUpdatedAt: Date.now() - 60_000, ...over }),
    job: (k: number, state: string, tempo: string, minutes = 5, over: object = {}) => put(at('jobs', short(k), 'state.json'), { state, tempo, sessionId: id(k), cwd: work, name: 'Fix the boat', createdAt: new Date(Date.now() - DAY).toISOString(), updatedAt: new Date(Date.now() - minutes * 60_000).toISOString(), inFlight: { tasks: 0, queued: 0 }, ...over }, minutes),
    said: (k: number, minutes: number, lines: object[], over: { dir?: string; entrypoint?: string; end?: string } = {}) => put(at('projects', (over.dir ?? work).replace(/[^a-zA-Z0-9]/g, '-'), `${id(k)}.jsonl`),
      `${lines.map((l) => JSON.stringify({ isSidechain: false, timestamp: '2026-12-24T08:00:00.000Z', cwd: over.dir ?? work, entrypoint: over.entrypoint ?? 'cli', ...l })).join('\n')}\n${over.end ?? ''}`, minutes),
  };
}
const you = (content: unknown, over: object = {}) => ({ type: 'user', message: { role: 'user', content }, ...over });
const agent = (block: object, stop: string | null = 'end_turn', over: object = {}) => ({ type: 'assistant', message: { role: 'assistant', model: 'claude-haiku-5-5', stop_reason: stop, content: [block] }, ...over });
const words = (text: string) => ({ type: 'text', text }), edit = { type: 'tool_use', name: 'Edit', input: { file_path: '/a/boat.ts' } }, result = you([{ type: 'tool_result', content: 'hunter2' }]);
const done = [you('Fix it'), agent(words('Done'))];
const read = async () => Object.fromEntries((await claudeSessions(Date.now() - DAY)).map((s) => [Number(s.id.slice(-4)), s]));
const states = async () => Object.fromEntries(Object.entries(await read()).map(([k, s]) => [k, `${s.pid ? 'open' : 'shut'} ${s.status}${s.doing ? `: ${s.doing}` : ''}`]));

test('nothing was ever here', async () => {
  process.env.CLAUDE_CONFIG_DIR = join(root, 'none');
  assert.deepEqual([await claudeSessions(0), await claudeWords(id(1), 5), await claudeWords('../../etc', 5)], [[], [], []]);
});

test('each session once, as it stands, and reading changes nothing', async (ctx) => {
  const h = home(ctx);
  h.open(1, { status: 'busy' }); h.said(1, 0, [you('Fix it'), agent(words('Old')), you('Now the boat'), agent(edit, 'tool_use'), result]);
  h.open(2, { status: 'waiting', waitingFor: 'permission prompt' }); h.said(2, 1, [you('Fix it'), agent(edit, 'tool_use')]);
  h.open(3, { status: 'waiting', waitingFor: 'input needed', entrypoint: 'claude-vscode' });
  h.open(4, { status: 'waiting', waitingFor: 'dialog open' }); h.said(4, 1, done);
  h.open(5, { entrypoint: 'sdk-ts' }); h.said(5, 3, [you('Fix it'), agent(words('API Error'), 'stop_sequence', { isApiErrorMessage: true, error: 'server_error' })], { entrypoint: 'sdk-ts' });
  // Closed: through with it, cut off in the middle of a turn, and not of today.
  h.said(6, 30, [...done, { type: 'custom-title', customTitle: 'The boat' }]); h.said(7, 5, [you('Fix it'), agent(edit, 'tool_use')]); h.said(8, 1500, done);
  // Its process is gone, or the number belongs to another program now.
  h.open(9, { pid: 99_999_999, status: 'busy' }); h.said(9, 9, done);
  if (process.platform === 'darwin') { h.open(10, { status: 'busy', procStart: 'Thu Jan  1 05:30:19 2026' }); h.said(10, 9, done); }
  // Helpers are no sessions, and the keys are nobody's business.
  h.said(11, 1, [you('Look', { isSidechain: true })]); h.put(h.at('projects', 'x', 'agent-a1b2.jsonl'), 'hunter2'); h.put(h.at('projects', 'x', id(1), 'subagents', `${id(12)}.jsonl`), 'hunter2');
  chmodSync(h.put(h.at('sessions', '1001.abc.key'), 'hunter2'), 0);
  // In the background: at it, asking, ended with a question, failed, through, and left there months ago.
  h.open(20, { kind: 'bg', status: 'busy', jobId: short(20) }); h.job(20, 'done', 'active'); h.open(21, { kind: 'bg', status: 'waiting', waitingFor: 'permission prompt', jobId: short(21) }); h.job(21, 'working', 'blocked');
  h.open(22, { kind: 'bg', jobId: short(22) }); h.job(22, 'blocked', 'blocked'); h.job(23, 'failed', 'idle'); h.job(24, 'done', 'idle'); h.job(25, 'blocked', 'blocked', 90_000); h.job(26, 'working', 'active', 90);
  const bytes = () => (readdirSync(h.at(), { recursive: true }) as string[]).sort().map((f) => h.at(f)).filter((f) => statSync(f).isFile() && !f.endsWith('.key')).map((f) => `${f} ${statSync(f).mtimeMs} ${readFileSync(f, 'utf8')}`);
  const was = bytes();
  assert.deepEqual(await states(), { 1: 'open running: Editing boat.ts', 2: 'open waiting', 3: 'open waiting', 4: 'open idle', 5: 'open failed', 6: 'shut idle', 7: 'shut idle', 9: 'shut idle', ...(process.platform === 'darwin' ? { 10: 'shut idle' } : {}),
    20: 'open running', 21: 'open waiting', 22: 'open waiting', 23: 'shut failed', 24: 'shut idle', 26: 'shut idle' });
  const all = await read();
  assert.deepEqual([all[3].entrypoint, all[5].entrypoint, all[6].title, all[6].model, all[6].dir, all[1].label, all[1].href, all[24].title], ['claude-vscode', 'sdk-ts', 'The boat', 'claude-haiku-5-5', h.work, 'Claude Code', undefined, 'Fix the boat']);
  assert.ok(Math.abs(all[6].updatedAt - Date.now() + 1_800_000) < 5000); assert.equal(all[6].startedAt, '2026-12-24T08:00:00.000Z');
  assert.doesNotMatch(JSON.stringify(all), /hunter2|Now the/); assert.deepEqual(bytes(), was);
});

test('a session is followed while it goes on', async (ctx) => {
  const h = home(ctx), file = h.said(1, 0, done), session = h.open(1, { status: 'busy' });
  h.said(2, 1, done); h.open(2, { status: 'busy' }); h.open(2, { status: 'idle' });
  // What it did before you asked again is over. Two in one folder are two, and one that is open twice is one.
  appendFileSync(file, `${JSON.stringify(you('Again'))}\n`); assert.deepEqual(await states(), { 1: 'open running', 2: 'open running: Writing an answer' });
  appendFileSync(file, `${JSON.stringify(agent({ type: 'tool_use', name: 'Bash', input: { command: 'npm test -- hunter2' } }, 'tool_use'))}\n`); assert.equal((await states())[1], 'open running: Running the tests');
  // A line that is only half there, and a session file that is.
  appendFileSync(file, '{"type":"assist'); writeFileSync(session, '{"pid":12'); assert.equal((await states())[1], 'open running');
  // What another session says to it begins a turn as well.
  h.said(1, 0, [...done, you('hunter2', { isMeta: true, origin: { kind: 'peer', body: 'Hi' } })]); assert.equal((await states())[1], 'open running');
  // Closed, and a new one in a folder that was not there before.
  rmSync(session); h.said(3, 0, done, { dir: join(root, 'work', 'cafe') });
  assert.deepEqual([(await states())[1], (await read())[3].dir], ['shut idle', join(root, 'work', 'cafe')]);
  rmSync(file); assert.equal((await read())[1], undefined);
});

test('a number that went to another program is not that session any more, whenever that happens', { skip }, async (ctx) => {
  const h = home(ctx), log = join(root, 'asked'), pids = [process.pid, process.ppid], start = Date.now(), clock = (ms: number) => { ctx.mock.timers.setTime(start + ms); }, from = performance.now() + 20_000;
  // A stand-in for ps: it says when each of the two began, and notes down what it was asked.
  const began = (...minutes: number[]) => { h.put(join(root, 'bin', 'ps'), `#!/bin/sh\necho "$@" >> '${log}'\n${pids.map((pid, i) => `echo '${pid} ${new Date(start - minutes[i] * 60_000).toString().replace(/ GMT.*/, '').replace(/^(\w+ \w+ \d+) (\d+) (.*)$/, '$1 $3 $2')}'`).join('\n')}\n`); chmodSync(join(root, 'bin', 'ps'), 0o755); };
  ctx.after(() => { rmSync(join(root, 'bin'), { recursive: true, force: true }); rmSync(log, { force: true }); });
  const asked = () => readFileSync(log, 'utf8').trim().split('\n').length;
  // (How long ago it was asked is told by a clock of its own.)
  ctx.mock.timers.enable({ apis: ['Date'], now: start }); ctx.mock.method(performance, 'now', () => from + Date.now() - start); began(600, 600);
  for (const k of [1, 2]) { h.said(k, 5, done); h.put(h.at('sessions', `${k}.json`), { pid: pids[k - 1], sessionId: id(k), cwd: h.work, startedAt: start - 3_600_000, procStart: '', status: 'busy', statusUpdatedAt: start - 300_000 }, 5); }
  // One question for all of them, and not one each time.
  assert.deepEqual([await states(), asked()], [{ 1: 'open running: Writing an answer', 2: 'open running: Writing an answer' }, 1]);
  clock(5000); await states(); assert.equal(asked(), 1);
  // The first one crashed, and its number was given away since. Before anything is done with a session that is asked at once.
  began(1, 600); assert.equal((await claudeNow(id(1))).open, undefined); assert.equal((await claudeNow(id(2))).open?.id, id(2));
  began(600, 600); clock(16_000); assert.equal((await states())[1], 'open running: Writing an answer');
  began(1, 600); clock(27_000); assert.deepEqual(await states(), { 1: 'shut idle', 2: 'open running: Writing an answer' });
});

test('one that is open in two processes is one, and has both', async (ctx) => {
  const h = home(ctx);
  h.open(1, { status: 'idle' }); h.open(1, { status: 'busy', pid: process.ppid }); h.said(1, 0, [you('Fix it'), agent(edit, 'tool_use')]); h.open(2);
  const all = await read(); assert.deepEqual([all[1].status, all[1].pid, all[1].pids, all[2].pids], ['running', process.ppid, [process.ppid, process.pid], undefined]);
});

test('a transcript that was replaced is read anew, also by one that is as old', async (ctx) => {
  const h = home(ctx), then = new Date(Date.now() - 60_000), put = (lines: object[]) => { const file = h.said(1, 1, lines); utimesSync(file, then, then); return file; };
  h.open(1, { status: undefined }); put([you('Fix it'), agent(edit, 'tool_use')]); assert.deepEqual(await states(), { 1: 'open running: Editing boat.ts' });
  put([you('Fix it'), agent({ type: 'tool_use', name: 'Bash', input: { command: 'npm test' } }, 'tool_use')]); assert.deepEqual(await states(), { 1: 'open running: Running the tests' });
  put(done); assert.deepEqual(await states(), { 1: 'open idle' });
});

test('a version that does not say how a session stands: its transcript does', async (ctx) => {
  const h = home(ctx);
  h.open(1, { status: undefined }); h.said(1, 1, [you('Fix it'), agent(edit, 'tool_use')]); h.open(2, { status: undefined }); h.said(2, 1, done);
  h.open(3, { status: undefined }); h.said(3, 45, [you('Fix it'), agent(edit, 'tool_use')]); h.open(4, { status: undefined }); h.said(4, 1, [you('Fix it'), you([words('[Request interrupted by user]')])]);
  assert.deepEqual(await states(), { 1: 'open running: Editing boat.ts', 2: 'open idle', 3: 'open idle', 4: 'open idle' });
});

test('the ones that are closed: twenty of them, and none that is in the city already', async (ctx) => {
  const h = home(ctx), db = process.env.OPENWORLD_LOCALIDE_DB!;
  for (let k = 1; k <= 30; k++) h.said(k, k, done);
  mkdirSync(dirname(db), { recursive: true }); const store = new DatabaseSync(db);
  store.exec('CREATE TABLE orchestration_v2_projection_provider_threads (payload_json TEXT)'); store.prepare('INSERT INTO orchestration_v2_projection_provider_threads VALUES (?)').run(JSON.stringify({ nativeThreadRef: { nativeId: id(90) } })); store.close();
  h.said(90, 0, done); h.said(91, 0, done, { dir: join(root, 'ow', 'chat') });
  // The answer from the store is kept for half a minute.
  const real = performance.now.bind(performance); ctx.mock.method(performance, 'now', () => real() + 120_000);
  assert.deepEqual(Object.keys(await read()).map(Number), Array.from({ length: 20 }, (_, i) => i + 1));
});

test('a first message that is very long does not hide the folder, and its words are not taken for one', async (ctx) => {
  const h = home(ctx);
  const line = { type: 'user', message: { content: `"cwd":"/hunter2" ${'x'.repeat(200_000)}` }, cwd: h.work, timestamp: '2026-12-24T08:00:00.000Z' };
  h.put(h.at('projects', h.work.replace(/[^a-zA-Z0-9]/g, '-'), `${id(1)}.jsonl`), `${JSON.stringify(line)}\n${JSON.stringify({ ...agent(words('Ok')), cwd: '/elsewhere' })}\n`);
  assert.equal((await read())[1].dir, h.work);
});

test('the desktop app: its link leads to its own session', async (ctx) => {
  const h = home(ctx), put = (k: number, over: object = {}) => h.put(join(root, 'desktop', 'claude-code-sessions', 'account', 'org', `local_${id(k + 100)}.json`), { sessionId: `local_${id(k + 100)}`, cliSessionId: id(k), title: 'Boats', isArchived: false, ...over });
  for (const k of [1, 2, 3, 4]) h.said(k, k, done, { entrypoint: 'claude-desktop' });
  h.open(4, { entrypoint: 'claude-desktop' });
  put(1); put(2, { isArchived: true }); put(3, { sessionId: 'local_x&source=y' }); put(4, { isArchived: true }); h.put(join(root, 'desktop', 'claude-code-sessions', 'account', 'org', 'local_half.json'), '{"sess');
  h.said(5, 5, done); put(5);
  const all = await read();
  // Put away there is done with here, unless it is still open.
  assert.deepEqual(Object.entries(all).map(([k, s]) => [k, s.label, s.title, s.href]), [['1', 'Claude desktop', 'Boats', `claude://code/continue?session=local_${id(101)}`], ['3', 'Claude desktop', 'Boats', undefined], ['4', 'Claude desktop', 'Boats', undefined], ['5', 'Claude Code', 'Claude Code session', undefined]]);
  assert.equal(claudeEditorLink('cursor', id(1)), `cursor://anthropic.claude-code/open?session=${id(1)}`);
  assert.deepEqual([claudeEditorLink('javascript:', id(1)), claudeEditorLink('vscode', 'x&prompt=hunter2')], [null, null]);
});

test('files of another version: the command is asked, and what cannot be read is not "none"', { skip }, async (ctx) => {
  const h = home(ctx), command = (body: string) => { h.put(join(root, 'bin', 'claude'), `#!/bin/sh\n${body}\n`); chmodSync(join(root, 'bin', 'claude'), 0o755); };
  ctx.after(() => rmSync(join(root, 'bin'), { recursive: true, force: true }));
  h.put(h.at('sessions', '5.json'), { version: '9.0.0', session: { id: id(1) } }); h.said(1, 1, [you('Fix it'), agent(edit, 'tool_use')]);
  await assert.rejects(claudeSessions(0));
  command(`[ "$*" = "agents --json" ] && echo '${JSON.stringify([{ pid: 5, sessionId: id(1), cwd: h.work, kind: 'interactive', status: 'busy', startedAt: 1 }, { id: short(2), sessionId: id(2), cwd: h.work, kind: 'background', state: 'blocked', startedAt: Date.now() }, { cwd: 'x' }])}'`);
  assert.deepEqual(await states(), { 1: 'open running: Editing boat.ts', 2: 'shut waiting' });
  // The same where it keeps no such files at all.
  rmSync(h.at('sessions'), { recursive: true }); assert.equal((await states())[1], 'open running: Editing boat.ts');
  command('echo hunter2; exit 1'); await assert.rejects(claudeSessions(0));
  mkdirSync(h.at('sessions')); assert.deepEqual(await states(), { 1: 'shut idle' });
  if (process.getuid?.() === 0) return;
  chmodSync(h.at('sessions'), 0); await assert.rejects(claudeSessions(0)); chmodSync(h.at('sessions'), 0o700);
});

test('what was said, and nothing else', async (ctx) => {
  const h = home(ctx);
  h.said(1, 1, [you('First'), agent(words('One')), agent({ type: 'thinking', thinking: 'hunter2' }, null), agent(edit, 'tool_use'), result, you('hunter2', { isSidechain: true }), you('hunter2', { isMeta: true }), you('hunter2', { isCompactSummary: true }),
    you('<command-message>review</command-message>\n<command-name>/review</command-name>\n<command-args>the boat</command-args>'), you('<local-command-stdout>hunter2</local-command-stdout>'), you([words('<system-reminder>hunter2</system-reminder>'), words('Second'), { type: 'image' }]),
    you('<cross-session-message>hunter2</cross-session-message>', { isMeta: true, origin: { kind: 'peer', body: 'From next door' } }), you([words('[Request interrupted by user]')]), agent(words('Two'))], { end: '{"type":"user","mess' });
  const all = await claudeWords(id(1), 20);
  assert.deepEqual(all.map((s) => `${s.from}: ${s.text}`), ['you: First', 'agent: One', 'you: /review the boat', 'you: Second', 'you: From next door', 'agent: Two']);
  assert.deepEqual([all[0].at, (await claudeWords(id(1), 2)).map((s) => s.text), await claudeWords(id(9), 5)], ['2026-12-24T08:00:00.000Z', ['From next door', 'Two'], []]);
  assert.deepEqual([(await claudeNow(id(1))).status, (await claudeNow(id(1))).dir], ['idle', h.work]);
});

test('where nobody says when a program began, what was left behind is believed for half an hour after the last thing in it', { skip }, async (ctx) => {
  const h = home(ctx), real = performance.now.bind(performance); ctx.mock.method(performance, 'now', () => real() + 300_000);
  // (As on Windows, where there is no ps. What it said before is not of these.)
  const other = spawn('sleep', ['30']), pid = other.pid!; ctx.after(() => { other.kill(); rmSync(join(root, 'bin'), { recursive: true, force: true }); });
  mkdirSync(join(root, 'bin'), { recursive: true }); writeFileSync(join(root, 'bin', 'ps'), '#!/bin/sh\nexit 1\n'); chmodSync(join(root, 'bin', 'ps'), 0o755);
  const open = (k: number, file: number, said: number, status: string) => { h.said(k, said, [you('Fix it'), agent(edit, 'tool_use')]); h.put(h.at('sessions', `${900 + k}.json`), { pid, sessionId: id(k), cwd: h.work, startedAt: Date.now() - 9e6, status, waitingFor: 'permission prompt', statusUpdatedAt: Date.now() - file * 60_000 }, file); };
  open(1, 5, 5, 'busy'); open(2, 90, 5, 'busy'); open(3, 90, 80, 'busy'); open(4, 90, 80, 'waiting');
  assert.deepEqual(await states(), { 1: 'open running: Editing boat.ts', 2: 'open running: Editing boat.ts', 3: 'shut idle', 4: 'shut idle' });
});

test('a time that is none costs only the session that has it, and a last line that is very long is one of a turn that goes on', async (ctx) => {
  const h = home(ctx), long = you([{ type: 'tool_result', content: 'hunter2 '.repeat(10_000) }]);
  h.open(1); h.said(1, 1, done); h.open(2, { startedAt: 1e20, statusUpdatedAt: 1e20 }); h.said(2, 1, done); h.job(3, 'done', 'idle', 5, { createdAt: 1e17 });
  // Of a version that does not say how it stands.
  h.open(4, { status: undefined }); h.said(4, 1, [...done, you('More'), agent(edit, 'tool_use'), long]); h.open(5, { status: undefined }); h.said(5, 1, done);
  const all = await states(); assert.deepEqual([Object.keys(all), all[4]?.split(':')[0], all[5]], [['1', '2', '3', '4', '5'], 'open running', 'open idle']);
});

test('one that counts as over without a word of it says so, and one whose process went away in the middle of a turn', async (ctx) => {
  const h = home(ctx), how = async () => Object.fromEntries(Object.entries(await read()).map(([k, s]) => [k, [s.status, s.unended, s.cut]])), asks = [you('Fix it'), agent(edit, 'tool_use')];
  h.said(1, 5, done); h.said(2, 5, asks); h.said(3, 5, [...done, you('More')]); h.said(4, 5, [you('Fix it'), you([words('[Request interrupted by user]')])]);
  // Earlier versions write no reason: an answer in words most likely ended it. What Claude Code answered itself is no turn.
  h.said(5, 5, [you('Fix it'), agent(words('Done'), null)]); h.said(6, 5, [...done, you('<command-name>/exit</command-name>'), you('<local-command-stdout>Bye!</local-command-stdout>')]); h.said(7, 5, [...done, you('<command-name>/exit</command-name>\n<command-args></command-args>')]);
  h.open(8); h.said(8, 5, asks); h.open(9, { status: undefined }); h.said(9, 45, asks); h.open(10, { status: 'waiting', waitingFor: 'dialog open' }); h.said(10, 5, done);
  h.said(11, 5, [...asks, you('<command-name>/fix</command-name>')]);
  // A script's run hands its answer over with a tool of its own, and is through then. Any other tool goes on.
  const gives = (name: string) => [you('Fix it'), agent({ type: 'tool_use', id: 't1', name, input: {} }, 'tool_use'), you([{ type: 'tool_result', tool_use_id: 't1', content: 'ok' }])]; h.said(12, 5, gives('StructuredOutput')); h.said(13, 5, gives('Bash'));
  // The talk so far, written down to go on with less of it, by a command.
  h.said(14, 5, [...done, you('This session is being continued', { isCompactSummary: true, isVisibleInTranscriptOnly: true }), you('<command-name>/compact</command-name>'), you('<local-command-stdout>Compacted</local-command-stdout>')]);
  // Nobody says anything in the last piece of it: then it is not known, and that it did not finish is not either.
  h.said(15, 5, [...asks, { type: 'attachment', attachment: 'x'.repeat(70_000) }]);
  assert.deepEqual(await how(), { 1: ['idle', undefined, undefined], 2: ['idle', true, true], 3: ['idle', true, true], 4: ['idle', undefined, true], 5: ['idle', true, undefined], 6: ['idle', undefined, undefined], 7: ['idle', undefined, undefined],
    8: ['idle', undefined, undefined], 9: ['idle', true, true], 10: ['idle', true, undefined], 11: ['idle', true, true], 12: ['idle', undefined, undefined], 13: ['idle', true, true], 14: ['idle', undefined, undefined], 15: ['idle', true, undefined] });
});

test('a status that got stuck counts for less than an end in the transcript that came long after it', async (ctx) => {
  const h = home(ctx), at = (minutes: number) => ({ timestamp: new Date(Date.now() - minutes * 60_000).toISOString() }), wrote = (minutes: number) => ({ statusUpdatedAt: Date.now() - minutes * 60_000 });
  const ends = (minutes: number) => [you('Fix it', at(20)), agent(words('Done'), 'end_turn', at(minutes))];
  h.open(1, { status: 'busy', ...wrote(20) }); h.said(1, 5, ends(5)); h.open(2, { status: 'waiting', waitingFor: 'permission prompt', ...wrote(20) }); h.said(2, 5, ends(5));
  // It ended a moment ago, or before that was written, or goes on.
  // (A few seconds between the two are enough. What was written in the same moment is not after it.)
  h.open(6, { status: 'busy', ...wrote(5.2) }); h.said(6, 5, ends(5));
  h.open(3, { status: 'busy', ...wrote(20) }); h.said(3, 0, ends(0.2)); h.open(4, { status: 'busy', ...wrote(5.01) }); h.said(4, 5, ends(5)); h.open(5, { status: 'busy', ...wrote(20) }); h.said(5, 5, [...ends(6), you('More', at(5))]);
  assert.deepEqual(Object.fromEntries(Object.entries(await read()).map(([k, s]) => [k, [s.status, s.unended]])), { 1: ['idle', true], 2: ['idle', true], 3: ['running', undefined], 4: ['running', undefined], 5: ['running', undefined], 6: ['idle', true] });
});

test('half a last line says that something comes after the end, also in one that Claude Code calls idle', async (ctx) => {
  const h = home(ctx), how = async () => Object.fromEntries(Object.entries(await read()).map(([k, s]) => [k, [s.status, s.unended, s.cut]]));
  h.open(1); h.said(1, 5, done); h.open(2); h.said(2, 5, done, { end: '{"type":"us' }); h.said(3, 5, done, { end: '{"type":"us\n' }); h.open(4); h.said(4, 5, [you('Fix it'), you([words('[Request interrupted by user]')])]);
  // Somebody who quotes it asks something.
  h.said(5, 5, [you('Fix it'), you([words('[Request interrupted by user for tool use]')])]); h.said(6, 5, [...done, you('[Request interrupted by user] is what I see. Why?')]);
  assert.deepEqual(await how(), { 1: ['idle', undefined, undefined], 2: ['idle', true, undefined], 3: ['idle', true, undefined], 4: ['idle', undefined, true], 5: ['idle', undefined, true], 6: ['idle', true, true] });
});

test('a file of an open session that is being written says nothing of now, and is whole a moment later or not known', async (ctx) => {
  const h = home(ctx), file = h.at('sessions', `${process.pid}.json`), whole = (n: number) => JSON.stringify({ pid: process.pid, sessionId: id(n), cwd: h.work, startedAt: Date.now() - 3_600_000, procStart: '', version: '2.1.358', kind: 'interactive', entrypoint: 'cli', status: 'idle', statusUpdatedAt: Date.now() - 60_000 });
  h.said(1, 5, done); h.said(2, 5, done); h.put(file, whole(1)); assert.equal((await claudeNow(id(1))).open?.id, id(1));
  // The process has gone on to another session, and half of that is written.
  h.put(file, whole(2).slice(0, 60)); await assert.rejects(claudeNow(id(1)), /half a file/); await assert.rejects(claudeSessions(Date.now() - DAY, true), /half a file/); assert.equal((await states())[1], 'open idle');
  const asked = claudeNow(id(1)); setTimeout(() => h.put(file, whole(2)), 40); assert.equal((await asked).open, undefined); assert.equal((await claudeNow(id(2))).open?.id, id(2));
  // One that a crash left like that holds nobody up.
  h.put(file, JSON.stringify({ ...JSON.parse(whole(2)), pid: 99_999_999 })); await claudeNow(id(1)); h.put(file, '{"pid":999'); assert.equal((await claudeNow(id(1))).open, undefined);
});
