// Saying something in a session of Goose, Kimi Code, Qwen Code and Cline. The programs here are stand-ins that answer as the
// real ones do (Goose 1.64.0, Kimi Code 2.11.0, Qwen Code 0.31.0, Cline 3.0.77) and write down what they were given.
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import type { Control, SeenSession } from './session-types.ts';

const skip = process.platform === 'win32' ? 'the stand-in app is a shell script' : false, uuid = '728e6f16-299a-41ff-aeb2-54716f07b135', kimiId = `session_${uuid}`, gooseId = '20261224_1';
const root = realpathSync(mkdtempSync(join(tmpdir(), 'openworld-more-'))), at = (...p: string[]) => join(root, ...p), before = { ...process.env };
for (const d of ['bin', 'ow', 'work', 'tmp', 'goose/config', 'goose/data/sessions', '.cline/data/db']) mkdirSync(at(d), { recursive: true });
Object.assign(process.env, { HOME: root, OPENWORLD_HOME: at('ow'), TMPDIR: at('tmp'), PATH: [at('bin'), '/usr/bin', '/bin'].join(delimiter), KIMI_CODE_HOME: at('kimi'), QWEN_HOME: at('qwen'), GOOSE_PATH_ROOT: at('goose') });
for (const key of ['GOOSE_MODE', 'QWEN_RUNTIME_DIR', 'CLINE_DIR', 'CLINE_DATA_DIR', 'CLINE_DB_DATA_DIR', 'OPENWORLD_TERMINALS']) delete process.env[key];
test.after(() => { process.env = before; rmSync(root, { recursive: true, force: true }); });
const script = (name: string, body: string) => { writeFileSync(at('bin', name), `#!/bin/sh\n${body}\n`); chmodSync(at('bin', name), 0o755); };
const lines = (file: string) => (existsSync(at(file)) ? readFileSync(at(file), 'utf8').split('\n').filter(Boolean) : []);
/** What an agent was told by the protocol of editors, and what it was answered. */
const heard = () => lines('heard').map((l) => JSON.parse(l)), told = (method: string) => heard().filter((m) => m.method === method);
const session = (id: string, over: Partial<SeenSession> = {}): SeenSession => ({ id, dir: at('work'), label: 'x', title: 'x', model: null, status: 'idle', startedAt: '', updatedAt: Date.now(), ...over });
const until = async (is: () => unknown) => { for (let i = 0; i < 100 && !is(); i++) await new Promise((done) => setTimeout(done, 50)); assert.ok(is()); };
const control = async (app: 'goose' | 'kimi' | 'qwen' | 'cline' | 'droid' | 'crush'): Promise<Control> => ((await import('./control-more.ts')) as unknown as Record<string, Control>)[`${app}Control`];
/** The computer's own clock, also in a test that has one of its own. */
const clock = setTimeout, moment = (ms = 50) => new Promise<void>((done) => { clock(done, ms); });
/** Called off from the n-th time on that it is asked. */
const offAt = (n: number) => { let asked = 0; return () => (++asked >= n ? 'Stopped.' : ''); };

const db = new DatabaseSync(at('goose/data/sessions/sessions.db'));
db.exec(`CREATE TABLE sessions (id TEXT PRIMARY KEY, name TEXT, session_type TEXT DEFAULT 'user', working_dir TEXT, created_at TIMESTAMP, updated_at TIMESTAMP, model_config_json TEXT, archived_at TIMESTAMP);
  CREATE TABLE messages (id INTEGER PRIMARY KEY, session_id TEXT, role TEXT, content_json TEXT, created_timestamp INTEGER, metadata_json TEXT);`);
const wire = () => at('kimi/sessions/wd', kimiId, 'agents/main/wire.jsonl'), kimiSays = (o: object, first = false) => writeFileSync(wire(), `${JSON.stringify({ time: Date.now(), ...o })}\n`, { flag: first ? 'w' : 'a' });
/** The sessions as they are before each test: one in each app, whose last turn is over. */
function fresh() {
  for (const f of ['heard', 'given', 'kimi', 'qwen']) rmSync(at(f), { recursive: true, force: true });
  mkdirSync(at('kimi/sessions/wd', kimiId, 'agents/main'), { recursive: true });
  writeFileSync(at('kimi/sessions/wd', kimiId, 'state.json'), JSON.stringify({ cwd: at('work'), title: 'x' })); kimiSays({ type: 'turn.ended', reason: 'completed' }, true);
  db.exec(`DELETE FROM sessions; DELETE FROM messages; INSERT INTO sessions VALUES ('${gooseId}', 'x', 'user', '${at('work')}', datetime('now'), datetime('now'), NULL, NULL)`);
  script('ps', 'echo "1 0 vim goose.md"');
}
/** An agent that is driven as editors do. SLOW works until it is told to stop, TOOL asks for leave first. */
function agent(name: string, id: string, more = '') {
  writeFileSync(at('bin', `${name}.mjs`), `import { appendFileSync } from 'node:fs'; import { createInterface } from 'node:readline';
const say = (o) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\\n'), news = (kind) => say({ method: 'session/update', params: { sessionId: '${id}', update: { sessionUpdate: kind, content: { type: 'text', text: 'hm' } } } });
let turn; const over = (stopReason) => { say({ id: turn, result: { stopReason } }); turn = undefined; };
console.log('a notice'); appendFileSync('${at('given')}', process.argv.slice(2).join(' ') + '\\n');
createInterface({ input: process.stdin }).on('line', (l) => { const m = JSON.parse(l), p = m.params; appendFileSync('${at('heard')}', l + '\\n'); ${more}
  if (m.method === 'initialize') say({ id: m.id, result: { agentCapabilities: { loadSession: true, sessionCapabilities: { delete: {} } } } });
  else if (m.method === 'session/new') say({ id: m.id, result: { sessionId: '${id}', modes: { currentModeId: 'auto' } } });
  else if (m.method === 'session/load') { news('agent_message_chunk'); say({ id: m.id, result: { modes: { currentModeId: 'auto' } } }); }
  else if (m.method === 'session/prompt') { turn = m.id; const t = p.prompt[0].text;
    if (/TOOL/.test(t)) say({ id: 'ask', method: 'session/request_permission', params: { options: [{ optionId: 'yes', kind: 'allow_once' }, { optionId: 'always', kind: 'allow_always' }, { optionId: 'not now', kind: 'reject_once' }, { optionId: 'never', kind: 'reject_always' }] } });
    else { news('agent_message_chunk'); if (!/SLOW/.test(t)) over('end_turn'); } }
  else if (m.method === 'session/cancel') over('cancelled'); else if (m.id === 'ask') { news('tool_call'); over('end_turn'); } else if (m.id !== undefined) say({ id: m.id, result: {} });
}).on('close', () => process.exit(0));\n`);
  script(name, `exec '${process.execPath}' '${at('bin', `${name}.mjs`)}' "$@"`);
}

test('something new begins, word for word, once for one number, and a tool that asks is refused this once', { skip }, async () => {
  fresh(); agent('kimi', kimiId); const kimi = await control('kimi'), text = '--yolo hunter2; $(touch x) "and"\nTOOL';
  const [one, twin] = await Promise.all([kimi.start!(at('work'), text, 'new-1'), kimi.start!(at('work'), text, 'new-1')]); assert.deepEqual([one.ok, one.id, twin.id], [true, kimiId, kimiId]);
  assert.equal((await kimi.start!(at('work'), text, 'new-1')).id, kimiId); assert.deepEqual(lines('given'), ['acp']); assert.deepEqual(told('session/prompt').map((m) => m.params.prompt), [[{ type: 'text', text }]]);
  assert.deepEqual(heard().find((m) => m.id === 'ask')?.result, { outcome: { outcome: 'selected', optionId: 'not now' } }); assert.equal(existsSync(at('work', 'x')), false);
});

test('a session goes on, and nothing is sent while it is at work, waits, or is open in another window', { skip }, async () => {
  fresh(); agent('kimi', kimiId); const kimi = await control('kimi'), say = async (text = 'more') => { const done = await kimi.send!(session(kimiId), text); return done.ok ? 'ok' : done.say; };
  assert.equal(await say('go on SLOW'), 'ok'); assert.deepEqual(told('session/load').map((m) => m.params), [{ sessionId: kimiId, cwd: at('work'), mcpServers: [] }]);
  assert.match(await say(), /at work on it/); assert.equal((await kimi.stop!(session(kimiId), () => 'Stopped.')).ok, false); assert.equal(told('session/cancel').length, 0);
  assert.equal((await kimi.stop!(session(kimiId))).ok, true); assert.equal(told('session/cancel').length, 1); assert.equal((await kimi.stop!(session(kimiId))).ok, false);
  kimiSays({ type: 'turn.prompt' }); assert.match(await say(), /at work on it/);
  kimiSays({ type: 'interaction.request', id: 'q', kind: 'approval' }); assert.match(await say(), /waits for your answer/); kimiSays({ type: 'turn.ended' });
  mkdirSync(at('kimi/sessions/wd', kimiId, 'presence')); writeFileSync(at('kimi/sessions/wd', kimiId, 'presence', 'a.json'), JSON.stringify({ pid: process.pid })); assert.match(await say(), /open in another Kimi Code/);
  writeFileSync(at('kimi/sessions/wd', kimiId, 'presence', 'a.json'), '{'); assert.match(await say(), /cannot be seen/);
  assert.equal(told('session/prompt').length, 1);
  // One that crashed left its number behind, and another program has that now: this one, which began long after it was written down.
  const left = at('kimi/sessions/wd', kimiId, 'presence', 'a.json'); writeFileSync(left, JSON.stringify({ pid: process.pid })); utimesSync(left, new Date(0), new Date(Date.now() - 86_400_000));
  // (Who cannot say when it began does not know that it is another one.)
  assert.match(await say(), /open in another Kimi Code/); assert.equal(told('session/prompt').length, 1);
  script('ps', `echo "${process.pid} ${new Date(Date.now() - 60_000).toString().replace(/^(\w+ \w+ \d+) (\d+) ([\d:]+).*/, '$1 $3 $2')}"`);
  assert.equal(await say(), 'ok'); assert.equal(told('session/prompt').length, 2); assert.match((await kimi.send!(session('session_not-there'), 'more')).say!, /does not have this session/);
});

test('what is called off reaches no model, and leaves no empty session', { skip }, async () => {
  fresh(); agent('kimi', kimiId); const kimi = await control('kimi');
  assert.deepEqual(await kimi.start!(at('work'), 'hello', 'off-1', offAt(1)), { ok: false, say: 'Stopped.' }); assert.deepEqual(lines('given'), []);
  assert.equal((await kimi.start!(at('work'), 'hello', 'off-1', offAt(3))).say, 'Stopped.'); assert.deepEqual(told('session/delete').map((m) => m.params), [{ sessionId: kimiId }]);
  assert.equal((await kimi.send!(session(kimiId), 'hello', 'off-2', offAt(3))).say, 'Stopped.'); assert.equal(told('session/delete').length, 1); assert.equal(told('session/prompt').length, 0);
  // The same number, wanted after all.
  assert.equal((await kimi.start!(at('work'), 'hello', 'off-1')).ok, true); assert.equal(told('session/prompt').length, 1);
});

test('Goose asks in an old session what it was told to ask since, and one that its app may have is left alone', { skip }, async () => {
  fresh(); agent('goose', gooseId); const goose = await control('goose'), modes = () => told('session/set_mode').map((m) => m.params.modeId), send = async () => { rmSync(at('heard'), { force: true }); return goose.send!(session(gooseId), 'more'); };
  assert.equal((await send()).ok, true); assert.deepEqual(modes(), []);
  writeFileSync(at('goose/config/config.yaml'), 'GOOSE_PROVIDER: x\nGOOSE_MODE: smart_approve\n'); assert.equal((await send()).ok, true); assert.deepEqual(modes(), ['smart_approve']);
  process.env.GOOSE_MODE = 'approve'; assert.equal((await send()).ok, true); assert.deepEqual(modes(), ['approve']);
  // One that is not known here: it is to ask, whatever that would have been.
  process.env.GOOSE_MODE = 'later'; assert.equal((await send()).ok, true); assert.deepEqual(modes(), ['approve']); delete process.env.GOOSE_MODE;
  for (const row of ['77 1 /Applications/Goose.app/Contents/Resources/bin/goosed agent', '77 1 /opt/homebrew/bin/goose acp']) { script('ps', `echo '${row}'`); assert.match((await send()).say!, /open in its app or an editor/); assert.equal(heard().length, 0); }
  script('ps', 'exit 1'); assert.match((await send()).say!, /cannot be seen/);
});

test('a session of Goose never asks less than it did, and with a mode that nobody knows nothing is sent', { skip }, async () => {
  const goose = await control('goose'), config = at('goose/config/config.yaml');
  /** What is set in a session with this mode, when Goose was told that one. null: nothing was sent. */
  const sets = async (its: string, mode: string) => {
    fresh(); agent('goose', gooseId, `if (m.method === 'session/load') return say({ id: m.id, result: { modes: { currentModeId: '${its}' } } });`); writeFileSync(config, `GOOSE_MODE: ${mode}\n`);
    const { ok, say } = await goose.send!(session(gooseId), 'more'), modes = heard().filter((m) => m.method === 'session/set_mode').map((m) => m.params.modeId); assert.equal(told('session/prompt').length, ok ? 1 : 0);
    if (!ok) { assert.match(say, /^Goose has a setting .* that OpenWorld does not know, so nothing was sent\./); assert.deepEqual(modes, []); }
    return ok ? modes : null;
  };
  // A mode that is not known here: it is to ask at least for everything, and one that does that already, or does nothing at all, stays as it is.
  assert.deepEqual([await sets('auto', 'later'), await sets('approve', 'later'), await sets('chat', 'later')], [['approve'], [], []]);
  assert.deepEqual([await sets('chat', 'approve'), await sets('approve', 'smart_approve'), await sets('approve', 'chat')], [[], [], ['chat']]);
  // The session's own is not known: only the strictest one is surely no less strict.
  assert.deepEqual([await sets('later', 'later'), await sets('later', 'auto'), await sets('later', 'chat')], [null, null, ['chat']]);
  // Settings that are there and cannot be read can say anything.
  if (process.getuid?.() !== 0) { fresh(); agent('goose', gooseId); writeFileSync(config, 'GOOSE_MODE: chat\n'); chmodSync(config, 0); try { assert.equal((await goose.send!(session(gooseId), 'more')).ok, true); assert.deepEqual(told('session/set_mode').map((m) => m.params.modeId), ['approve']); } finally { chmodSync(config, 0o600); } }
  rmSync(config);
});

test('what Goose was told is read as YAML has it, and what cannot be understood is not taken for "asks nothing"', { skip }, async () => {
  const { modeIn } = await import('./control-more.ts');
  for (const plain of ['GOOSE_MODE: approve', '"GOOSE_MODE": approve', "'GOOSE_MODE': approve", 'GOOSE_MODE : approve', '"GOOSE_MODE"  :   "approve"  # as I like it', "GOOSE_MODE: 'approve'\r\nGOOSE_MODEL: x", '# GOOSE_MODE: auto\nA: b\nGOOSE_MODE: approve\n\n# more\nB: c']) assert.equal(modeIn(plain), 'approve', plain);
  for (const none of ['', 'GOOSE_MODEL: x', '# GOOSE_MODE: approve', 'MY_GOOSE_MODE: approve']) assert.equal(modeIn(none), undefined, none);
  for (const odd of ['GOOSE_MODE: &mine auto', 'GOOSE_MODE: *mine', 'all: &all\n  GOOSE_MODE: auto\n<<: *all', '{GOOSE_MODE: auto}', 'GOOSE_MODE:', 'GOOSE_MODE:\n  auto', 'GOOSE_MODE: >\n  auto', 'GOOSE_MODE: auto\n  and more', 'GOOSE_MODE: !!str auto', `GOOSE_MODE: "auto'`, 'GOOSE_MODE: auto\nGOOSE_MODE: chat']) assert.equal(modeIn(odd), '', odd);
  // All the way: a key in quotes counts, and what is not understood is to ask for everything.
  const goose = await control('goose'), sets = async (yaml: string) => { fresh(); agent('goose', gooseId); writeFileSync(at('goose/config/config.yaml'), yaml); try { assert.equal((await goose.send!(session(gooseId), 'more')).ok, true); } finally { rmSync(at('goose/config/config.yaml')); } return told('session/set_mode').map((m) => m.params.modeId); };
  assert.deepEqual([await sets('"GOOSE_MODE": smart_approve\n'), await sets('GOOSE_MODE:\n  auto\n'), await sets('GOOSE_PROVIDER: x\n')], [['smart_approve'], ['approve'], []]);
});

test('a turn that nothing is heard of for six hours is ended and forgotten, and one that says something goes on', { skip }, async (ctx) => {
  // (It says something every time that it finds this file.)
  const kimi = await control('kimi'), there = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } }, hours = 60 * 60_000, timers = () => process.getActiveResourcesInfo().filter((one) => one === 'Timeout').length;
  fresh(); agent('kimi', kimiId, `if (m.method === 'session/prompt') { appendFileSync('${at('pid')}', String(process.pid)); setInterval(async () => { const fs = await import('node:fs'); if (fs.existsSync('${at('speak')}')) { fs.rmSync('${at('speak')}'); news('usage_update'); } }, 20); }`);
  const speaks = async () => { writeFileSync(at('speak'), ''); await until(() => !existsSync(at('speak'))); await moment(150); };
  ctx.mock.timers.enable({ apis: ['setInterval'] });
  assert.equal((await kimi.send!(session(kimiId), 'go on SLOW')).ok, true); const pid = Number(readFileSync(at('pid'), 'utf8'));
  ctx.mock.timers.tick(5.9 * hours); await speaks(); ctx.mock.timers.tick(5.9 * hours); await moment(); assert.match((await kimi.send!(session(kimiId), 'more')).say!, /at work on it/); assert.ok(there(pid));
  ctx.mock.timers.tick(0.1 * hours); await until(() => !there(pid)); ctx.mock.timers.reset(); rmSync(at('pid'));
  assert.equal((await kimi.stop!(session(kimiId))).ok, false, 'nothing of it is left'); assert.equal(told('session/cancel').length, 0);
  // The look at it does not keep OpenWorld from ending.
  const before = timers(); assert.equal((await kimi.send!(session(kimiId), 'again SLOW')).ok, true); assert.ok(timers() <= before); assert.equal((await kimi.stop!(session(kimiId))).ok, true); rmSync(at('pid'));
});

const answers = (stopReason: string) => `if (m.method === 'session/prompt') return say({ id: m.id, result: { stopReason: '${stopReason}' } });`;
test('how a turn ended is told as it is: stopped, refused, or with the message in the session', { skip }, async () => {
  const kimi = await control('kimi'), send = async (how: string) => { fresh(); agent('kimi', kimiId, how); return kimi.send!(session(kimiId), 'more'); };
  assert.deepEqual(await send(answers('cancelled')), { ok: false, say: 'It was stopped.' });
  assert.deepEqual(await send(answers('refusal')), { ok: false, say: 'Kimi Code refused your message. It is not part of the session.' });
  // Also when something was heard before that, in the same breath.
  assert.equal((await send(`if (m.method === 'session/prompt') { news('agent_message_chunk'); return say({ id: m.id, result: { stopReason: 'refusal' } }); }`)).ok, false);
  for (const end of ['end_turn', 'max_tokens', 'max_turn_requests']) assert.equal((await send(answers(end))).ok, true, end);
  const later = await send(answers('a_later_word')); assert.deepEqual([later.ok, later.unsure], [false, true]);
  // One that is stopped from here before it said anything.
  fresh(); agent('kimi', kimiId, "if (m.method === 'session/prompt') { turn = m.id; return; }"); const sent = kimi.send!(session(kimiId), 'more'); await until(() => told('session/prompt').length);
  assert.deepEqual([await kimi.stop!(session(kimiId)), await sent], [{ ok: true, say: 'Stopped. The session is still there.' }, { ok: true, say: 'It was stopped.' }]);
});

test('an agent that does not answer a stop is ended, and its turn is in nobody\'s way after that', { skip }, async (ctx) => {
  const kimi = await control('kimi'), deaf = (more = '') => `if (m.method === 'session/cancel') { appendFileSync('${at('pid')}', String(process.pid)); ${more} return; }`;
  /** `clocks`: how far the clock goes, one step after the other. */
  const stop = async (...clocks: number[]) => { ctx.mock.timers.enable({ apis: ['setTimeout'] }); try { const over = kimi.stop!(session(kimiId)); for (const ms of clocks) { ctx.mock.timers.tick(ms); await moment(); } return await over; } finally { ctx.mock.timers.reset(); } };
  // It ends when nobody talks with it any more.
  fresh(); agent('kimi', kimiId, deaf()); assert.equal((await kimi.send!(session(kimiId), 'go on SLOW')).ok, true);
  assert.deepEqual(await stop(10_000), { ok: true, say: 'Stopped. The session is still there.' }); assert.throws(() => process.kill(+readFileSync(at('pid'), 'utf8'), 0));
  assert.equal((await kimi.send!(session(kimiId), 'again SLOW')).ok, true, 'nothing of it is left'); assert.equal((await kimi.stop!(session(kimiId), () => 'Stopped.')).ok, false);
  await stop(10_000); rmSync(at('pid'));
  // It does not end for anything.
  fresh(); agent('kimi', kimiId, deaf("process.exit = () => {}; process.on('SIGTERM', () => {}); setInterval(() => {}, 1000);")); assert.equal((await kimi.send!(session(kimiId), 'go on SLOW')).ok, true);
  const stopping = stop(0, 10_000, 8000, 2000), left = await stopping, pid = +readFileSync(at('pid'), 'utf8');
  try {
    assert.deepEqual(left, { ok: false, say: 'Kimi Code was told to stop and does not answer. It may still be at work, so look at the session.', unsure: true });
    assert.match((await kimi.stop!(session(kimiId))).say, /Only what was begun from here/);
    // From here on it is a Kimi Code that has the session open, like any other.
    mkdirSync(at('kimi/sessions/wd', kimiId, 'presence')); writeFileSync(at('kimi/sessions/wd', kimiId, 'presence', 'a.json'), JSON.stringify({ pid })); assert.match((await kimi.send!(session(kimiId), 'more')).say, /open in another Kimi Code/);
  } finally { process.kill(pid, 'SIGKILL'); rmSync(at('pid')); }
});

test('called off by one of two that asked for the same thing, it is done for the other', { skip }, async () => {
  fresh(); agent('kimi', kimiId); const kimi = await control('kimi'); let over = ''; const both = (once: string, second: () => string) => Promise.all([kimi.start!(at('work'), 'hello', once, () => over), kimi.start!(at('work'), 'hello', once, second)]);
  const two = both('two-1', () => ''); over = 'Stopped.'; assert.deepEqual((await two).map((d) => [d.ok, d.id]), [[true, kimiId], [true, kimiId]]); assert.equal(told('session/prompt').length, 1);
  assert.equal((await kimi.start!(at('work'), 'hello', 'two-1')).id, kimiId); assert.equal(told('session/prompt').length, 1, 'what was done is known by its number');
  assert.deepEqual((await both('two-2', () => over)).map((d) => d.say), ['Stopped.', 'Stopped.']); assert.equal(told('session/prompt').length, 1);
});

test('the same words said a moment ago are no sign of this message, one more of them is', { skip }, async () => {
  const kimi = await control('kimi'), says = `appendFileSync('${wire()}', JSON.stringify({ type: 'context.append_message', time: Date.now(), message: { role: 'user', content: [{ type: 'text', text: 'Continue' }] } }) + '\\n' + JSON.stringify({ type: 'turn.ended', time: Date.now() }) + '\\n');`;
  const send = async (atPrompt: string) => { fresh(); agent('kimi', kimiId, `if (m.method === 'session/load') { ${says} } if (m.method === 'session/prompt') { ${atPrompt} process.exit(1); }`); return kimi.send!(session(kimiId), 'Continue'); };
  const lost = await send(''); assert.deepEqual([lost.ok, lost.unsure], [false, true]);
  assert.deepEqual(await send(says), { ok: false, say: 'Kimi Code has your message, but hit a problem with it. Look at the session.' });
});

test('a problem is told in our words, and never as nothing sent when it may have arrived', { skip }, async () => {
  const kimi = await control('kimi'), begin = async (more: string) => { fresh(); agent('kimi', kimiId, more); const done = await kimi.start!(at('work'), 'hello'); assert.equal(done.ok, false); assert.doesNotMatch(done.say!, /hunter2/); return done; };
  const fail = (method: string, message: string) => `if (m.method === '${method}') return say({ id: m.id, error: { code: -32000, message: '${message}' } });`;
  assert.match((await begin(fail('session/new', 'Authentication required: hunter2'))).say!, /not signed in/); assert.match((await begin(fail('session/new', 'hunter2'))).say!, /nothing was sent/);
  assert.equal((await begin(fail('session/prompt', 'hunter2'))).unsure, true); assert.equal((await begin(`if (m.method === 'session/prompt') process.exit(1);`)).unsure, true);
  rmSync(at('bin', 'kimi')); const none = await kimi.start!(at('work'), 'hello'); assert.deepEqual([none.ok, /not installed/.test(none.say!)], [false, true]); assert.match((await kimi.start!(at('gone'), 'hello')).say!, /not there any more/);
});

/** A program that has one run without a window: it writes down what it is given. */
const once = (name: string, body: string) => { rmSync(at('given'), { force: true }); script(name, `for a in "$@"; do printf '%s\\n' "$a" >> '${at('given')}'; done\n${body}`); };
const chat = (id: string) => at('qwen/projects/work/chats', `${id}.jsonl`), qwenLine = (type: string, text: string) => JSON.stringify({ type, cwd: at('work'), timestamp: new Date().toISOString(), message: { parts: [{ text }] } });
const init = (id: string) => `echo '{"type":"system","subtype":"init","session_id":"${id}"}'`;

test('Qwen Code: one run in the session, or in one with an id of its own', { skip }, async () => {
  fresh(); mkdirSync(at('qwen/projects/work/chats'), { recursive: true }); writeFileSync(chat(uuid), `${qwenLine('user', 'before')}\n${qwenLine('assistant', 'ok')}\n`); const qwen = await control('qwen');
  once('qwen', `trap 'exit 0' INT\n${init(uuid)}\necho '${qwenLine('user', '-go on')}' >> '${chat(uuid)}'\nn=0; while [ $n -lt 100 ]; do sleep 0.1; n=$((n+1)); done`);
  assert.equal((await qwen.send!(session(uuid), '-go on')).ok, true); assert.deepEqual(lines('given'), [`--resume=${uuid}`, '--output-format', 'stream-json', '--prompt=-go on']);
  assert.match((await qwen.send!(session(uuid), 'more')).say!, /at work on it/); assert.equal((await qwen.stop!(session(uuid))).ok, true); assert.equal((await qwen.stop!(session(uuid))).ok, false);
  writeFileSync(chat(uuid), `${qwenLine('assistant', 'ok')}\n`, { flag: 'a' }); writeFileSync(chat(uuid).replace('.jsonl', '.runtime.json'), JSON.stringify({ pid: process.pid })); assert.match((await qwen.send!(session(uuid), 'more')).say!, /open in another Qwen Code/);
  // It ended well and shows nothing of the message.
  once('qwen', 'exit 0'); const lost = await qwen.start!(at('work'), 'hello', 'new-2'); assert.deepEqual([lost.ok, lost.unsure], [false, true]); const own = lost.id!; assert.equal(lines('given')[0], `--session-id=${own}`);
  once('qwen', 'echo "Session x already exists" >&2; exit 1'); const { qwenControl } = (await import(`./control-more.ts?${'after-a-restart'}`)) as { qwenControl: Control };
  writeFileSync(chat(own), `${qwenLine('user', 'hello')}\n`); assert.deepEqual([(await qwenControl.start!(at('work'), 'hello', 'new-2')).id, lines('given')[0]], [own, `--session-id=${own}`]);
  once('qwen', 'echo "hunter2 api key" >&2; exit 1'); assert.match((await qwen.start!(at('work'), 'hello')).say!, /not signed in/);
  // The same words were said a moment ago, and it ends without a trace of this message. Then it does take it.
  const before = () => writeFileSync(chat(uuid), `${qwenLine('user', 'Continue')}\n${qwenLine('assistant', 'ok')}\n`); rmSync(chat(uuid).replace('.jsonl', '.runtime.json'));
  before(); once('qwen', 'exit 0'); const again = await qwen.send!(session(uuid), 'Continue'); assert.deepEqual([again.ok, again.unsure], [false, true]);
  before(); once('qwen', `sleep 0.1; echo '${JSON.stringify({ type: 'user', cwd: at('work'), message: { parts: [{ text: 'Continue' }] } }).replace(/}$/, '')},"timestamp":"'$(date -u +%Y-%m-%dT%H:%M:%SZ)'"}' >> '${chat(uuid)}'`); assert.equal((await qwen.send!(session(uuid), 'Continue')).ok, true);
});

test('Cline: something new begins and asks for nothing by itself, a session goes on in its window only', { skip }, async () => {
  const cline = await control('cline'), store = new DatabaseSync(at('.cline/data/db/sessions.db'));
  store.exec('CREATE TABLE sessions (session_id TEXT PRIMARY KEY, pid INTEGER, started_at TEXT, updated_at TEXT, status TEXT, model TEXT, cwd TEXT, prompt TEXT, metadata_json TEXT, messages_path TEXT, is_subagent INTEGER DEFAULT 0, parent_session_id TEXT)');
  const row = (id: string, prompt: string) => store.prepare("INSERT INTO sessions VALUES (?, ?, ?, ?, 'running', 'x', ?, ?, '{}', NULL, 0, NULL)").run(id, process.pid, new Date().toISOString(), new Date().toISOString(), at('work'), prompt);
  once('cline', `trap 'exit 0' INT\necho '{"hookEventName":"agent_start"}'\nn=0; while [ $n -lt 100 ]; do sleep 0.1; n=$((n+1)); done`); row('somebody-else', 'other words');
  const soon = cline.start!(at('work'), 'hello'); await until(() => lines('given').length); row('the-new-one', 'hello'); const done = await soon; assert.deepEqual(done, { ok: true, say: 'Cline is at work on it. What needs your approval is left out. It cannot ask you anything from here either.', id: 'the-new-one' });
  assert.deepEqual(lines('given'), ['--json', '--auto-approve', 'false', '--', 'hello ']); assert.equal((await cline.send!(session('the-new-one'), 'more')).ok, false); assert.equal((await cline.stop!(session('the-new-one'))).ok, true);
  once('cline', 'echo "/hunter2 is not a trusted folder."; exit 1'); const { say } = await cline.start!(at('work'), 'hello you'); assert.match(say!, /does not trust this folder/); assert.doesNotMatch(say!, /hunter2/); store.close();
  // Its store cannot be read: then the new session could not be told from one that somebody else began, so none is begun.
  mkdirSync(at('broken')); writeFileSync(at('broken/sessions.db'), 'this is no store, and longer than the hundred letters that the first page of one has to have in front of what is in it'.repeat(9)); process.env.CLINE_DB_DATA_DIR = at('broken'); once('cline', 'exit 0');
  try { assert.deepEqual([await cline.start!(at('work'), 'hello'), lines('given')], [{ ok: false, say: 'Cline could not be read just now, so nothing was sent.' }, []]); } finally { delete process.env.CLINE_DB_DATA_DIR; }
});

test('Droid and Crush approve by themselves without a window: nothing runs', { skip }, async () => {
  for (const app of ['droid', 'crush'] as const) { once(app, 'exit 0'); const { send, start, stop } = await control(app), { ok, say } = await send!(session(uuid), 'more'); assert.deepEqual([ok, /when it has no window, so nothing is sent/.test(say!), start, stop, lines('given')], [false, true, undefined, undefined, []]); }
});
