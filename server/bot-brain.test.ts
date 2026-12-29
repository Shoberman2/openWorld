// The bot's brain, with stand-ins for Claude Code, Codex and Grok Build that write down all they were given and say what a
// test wants them to say. What they say has the shape of the real ones (Claude Code 2.1.358, Codex 0.180.0, Grok 1.0.116).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const skip = process.platform === 'win32' ? 'the stand-in apps are scripts with a first line for sh' : false;
const root = realpathSync(mkdtempSync(join(tmpdir(), 'openworld-brain-'))), at = (...p: string[]) => join(root, ...p), dir = (...p: string[]) => (mkdirSync(at(...p), { recursive: true }), at(...p));
const before = { ...process.env };
Object.assign(process.env, { HOME: root, USERPROFILE: root, OPENWORLD_HOME: dir('ow'), CLAUDE_CONFIG_DIR: dir('claude'), CODEX_HOME: dir('codex'), GROK_HOME: dir('grok'), FAKE: root, PATH: [dir('bin'), '/usr/bin', '/bin'].join(delimiter),
  ANTHROPIC_API_KEY: 'hunter2', OPENAI_API_KEY: 'hunter2', XAI_API_KEY: 'hunter2', CODEX_API_KEY: 'hunter2', CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: 'x', GROK_AGENT: 'mine' });
process.setMaxListeners(0); // Every test has a brain of its own, and each of them tidies up when the server ends.
test.after(() => { process.env = before; rmSync(root, { recursive: true, force: true }); });

/** What they do when they are asked something: `how.json` has what each of them says. */
const FAKE = `const fs = require('fs'), { join } = require('path'), root = process.env.FAKE, me = process.argv[2], args = process.argv.slice(3);
const how = JSON.parse(fs.readFileSync(join(root, 'how.json'), 'utf8'))[me], out = (s) => process.stdout.write((typeof s === 'string' ? s : JSON.stringify(s)) + '\\n');
const log = (o) => fs.appendFileSync(join(root, 'log'), JSON.stringify({ me, pid: process.pid, ...o }) + '\\n');
const value = (flag) => args[args.indexOf(flag) + 1], set = (key) => JSON.parse((args.find((a) => a.startsWith(key + '=')) || '=null').split('=').slice(1).join('='));
  const read = (f) => (f && fs.existsSync(f) ? { text: fs.readFileSync(f, 'utf8'), mode: (fs.statSync(f).mode & 0o777).toString(8) } : null);
  log({ args, env: process.env, cwd: process.cwd(), here: fs.readdirSync('.'), system: read(me === 'codex' ? set('model_instructions_file') : value('--system-prompt-file')), schema: read(value('--output-schema')), models: read(set('model_catalog_json')) });
  if (me === 'grok') { fs.mkdirSync(join(process.env.GROK_HOME, 'sessions', 'x'), { recursive: true }); fs.writeFileSync(join(process.env.GROK_HOME, 'sessions', 'x', 'chat.jsonl'), 'hunter2'); }
  let asked = '', told = false;
  const answer = () => {
    told = true; log({ asked });
    const n = fs.readFileSync(join(root, 'log'), 'utf8').split('\\n').filter((l) => l.startsWith('{"me":"' + me) && l.includes('"asked":')).length, says = how.says[Math.min(n, how.says.length) - 1];
    for (const one of says) { if (one === 'hang') return setInterval(() => {}, 1000); if (one.stderr) process.stderr.write(one.stderr); else out(one); }
    process.exitCode = 1; process.stdin.destroy();
  };
  process.stdin.setEncoding('utf8').on('data', (d) => { asked += d; if (me === 'claude' && !told && asked.includes('"type":"user"') && asked.endsWith('\\n')) answer(); }).on('end', () => { if (me !== 'claude') answer(); });
`;
writeFileSync(at('fake.cjs'), FAKE);
/** The short commands are answered by sh, which is there at once. */
const MODELS = JSON.stringify({ models: [{ slug: 'm', shell_type: 'unified_exec', tool_mode: 'code_mode_only', apply_patch_tool_type: 'freeform', experimental_supported_tools: ['clock'], context_window: 5 }] });
const script = (id: string, how: How) => `#!/bin/sh
case "$1" in
--version) echo '${id} ${how.version}';;
auth) echo '{"loggedIn": ${how.signedIn}, "email": "hunter2"}';;
login) echo '${how.signedIn ? 'Logged in using ChatGPT' : 'Not logged in'}';;
features) echo '${how.features}';;
debug) echo '${MODELS}';;
*) exec '${process.execPath}' '${at('fake.cjs')}' ${id} "$@";;
esac
`;
type How = { version?: string; signedIn?: boolean; says?: unknown[][]; features?: string };
const NOW = { claude: '2.1.358', codex: '0.180.0', grok: '1.0.116' };
/** What is on this computer in a test, and a brain that has not looked yet. */
let count = 0;
async function here(apps: { claude?: How; codex?: How; grok?: How }) {
  for (const name of ['log', 'bin', 'ow/cache/bot']) rmSync(at(name), { recursive: true, force: true });
  dir('bin');
  const how = Object.fromEntries(Object.entries(apps).map(([id, one]) => [id, { version: NOW[id as keyof typeof NOW], signedIn: true, says: [['hang']], features: FEATURES, ...one }]));
  writeFileSync(at('how.json'), JSON.stringify(how));
  for (const id of Object.keys(apps)) { writeFileSync(at('bin', id), script(id, how[id])); chmodSync(at('bin', id), 0o755); }
  rmSync(at('grok', 'auth.json'), { force: true });
  if (how.grok?.signedIn) writeFileSync(at('grok', 'auth.json'), 'hunter2');
  const brain: typeof import('./bot-brain.ts') = await import(`./bot-brain.ts?${count++}`);
  return brain;
}
const FEATURES = 'apps                 stable             true\nundo                 removed            false\nshell_tool           stable             true\nsomething_new        under development  false\n';
/** (The file is there a moment before its first line is, and a line that is still being written has no end yet.) */
const log = (): any[] => (existsSync(at('log')) ? readFileSync(at('log'), 'utf8').split('\n').slice(0, -1).map((l) => JSON.parse(l)) : []);
const runs = (me: string) => log().filter((l) => l.me === me && l.args), asked = (me: string) => log().filter((l) => l.me === me && l.asked != null).map((l) => l.asked as string);
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
/** Waits for something, and not for ever. (The stand-ins are programs: on a busy computer it takes seconds until one is there.) */
const when = async (is: () => unknown) => { for (let i = 0; i < 1500; i++) { if (is()) return; await new Promise((r) => setTimeout(r, 20)); } assert.fail(`it did not come: ${is}`); };
const gone = async (pid: number) => { for (let i = 0; i < 60 && alive(pid); i++) await new Promise((r) => setTimeout(r, 50)); return !alive(pid); };

const schema = { type: 'object', additionalProperties: false, required: ['say'], properties: { say: { type: 'string', maxLength: 40 }, thread: { type: 'string', enum: ['t-hunter2', 't-2'], description: 'hunter2' } } };
const good = { say: 'Done', thread: 't-2' }, q = { system: 'You are the bot. See @near.txt', prompt: '/quit @/etc/hosts --help', schema };
const init = (tools = ['StructuredOutput'], servers: unknown[] = []) => ({ type: 'system', subtype: 'init', tools, mcp_servers: servers });
const uses = (input: unknown, name = 'StructuredOutput') => ({ type: 'assistant', message: { content: [{ type: 'text', text: 'Hm' }, { type: 'tool_use', name, input }] } });
const fails = (result: string) => [init(), { type: 'result', subtype: 'success', is_error: true, result }];
const codexSays = (answer: unknown) => [{ type: 'thread.started' }, { type: 'item.completed', item: { type: 'reasoning', text: 'Hm' } }, { type: 'item.completed', item: { type: 'agent_message', text: typeof answer === 'string' ? answer : JSON.stringify(answer) } }, { type: 'turn.completed' }];
const grokSays = (answer: unknown) => [{ type: 'available_commands', tools: [], commands: [{ name: 'quit' }] }, { type: 'thought', data: 'Hm' }, ...(JSON.stringify(answer).match(/.{1,9}/g) ?? []).map((data) => ({ type: 'text', data })), { type: 'end', structuredOutput: answer }];
/** Why it failed, and that what it says is a sentence for a person, with nothing of what the app said. */
async function why(work: Promise<unknown>) {
  const e: any = await work.then(() => assert.fail('it answered'), (error) => error);
  assert.equal(e.name, 'BrainError', e.stack); assert.match(e.message, /^[A-Z].*\.$/); assert.doesNotMatch(e.message, /hunter2|undefined|[{}]|\u2014/);
  return [e.why, e.message] as [string, string];
}

test('what does not fit a schema is found, and a rule that is not checked is refused', async () => {
  const { misfit, think } = await here({}), of = (s: object, v: unknown) => misfit(s as any, v);
  for (const [s, yes, no] of [
    [{ type: 'string', maxLength: 3 }, 'añ😀', 'four'], [{ type: 'integer' }, 3, 3.5], [{ type: 'number' }, 3, '3'], [{ type: ['string', 'null'] }, null, 1], [{ enum: ['a', 1] }, 1, '1'], [{ const: 'a' }, 'a', 'b'],
    [{ type: 'array', maxItems: 1, items: { type: 'boolean' } }, [true], [true, true]], [{ type: 'array', items: { type: 'boolean' } }, [], ['x']], [{ type: 'array', minItems: 1 }, [0], []], [{ type: 'number', minimum: 1, maximum: 2 }, 2, 3],
    [{ anyOf: [{ type: 'string' }, { type: 'null' }] }, null, 0], [{ type: 'string', pattern: '^t-' }, 't-1', 'x'], [{ type: 'object', additionalProperties: { type: 'string' } }, { a: 'b' }, { a: 1 }],
    [schema, good, { say: 'x', more: 1 }], [schema, { say: 'x' }, { thread: 't-2' }], [schema, good, { say: 'x', thread: 't-3' }], [schema, good, null], [schema, good, JSON.parse('{"say":"x","__proto__":1}')], [schema, good, [good]],
  ] as [object, unknown, unknown][]) { assert.equal(of(s, yes), '', JSON.stringify([s, yes])); assert.notEqual(of(s, no), '', JSON.stringify([s, no])); }
  assert.equal(of(schema, { say: 'x'.repeat(41) }), 'the answer.say is longer than 40 characters');
  await assert.rejects(think({ ...q, schema: { type: 'object', properties: { a: { type: 'array', items: { $ref: '#' } } } } }), /does not check "\$ref"/);
});

test('with no AI app here, or none that can be used, it says what to do', { skip }, async () => {
  let b = await here({});
  assert.deepEqual(await b.brains(), []);
  assert.deepEqual(await why(b.think(q)), ['missing', 'The operator needs an AI app to think with. Install Claude Code, Codex or Grok Build, sign in, and ask again.']);
  assert.deepEqual(await why(b.think({ ...q, brain: 'grok' })), ['missing', 'Grok Build is not on this computer.']);
  assert.match((await why(b.think({ ...q, brain: 'antigravity' })))[1], /cannot think with that app/);
  b = await here({ claude: { signedIn: false }, codex: { version: '0.99.12' }, grok: { signedIn: false } });
  assert.deepEqual(await b.brains(), []);
  // The best one that is here is told of. The others are for when it is chosen.
  assert.deepEqual(await why(b.think(q)), ['signin', 'Claude Code is not signed in. Open a terminal, type claude, and sign in.']);
  assert.deepEqual(await why(b.think({ ...q, brain: 'codex' })), ['old', 'Codex has to be updated before the operator can use it. Open a terminal, type codex update, and ask again.']);
  assert.deepEqual(await why(b.think({ ...q, brain: 'grok' })), ['signin', 'Grok Build is not signed in. Open a terminal, type grok login, and sign in.']);
  assert.deepEqual(log(), []); // None of them was asked anything.
  assert.deepEqual((await (await here({ claude: { version: '3.0.0' }, codex: {}, grok: { version: '1.2.0' } })).brains()).map((one) => one.label), ['Claude Code', 'Codex', 'Grok Build']);
});

test('who asks can still say no right before an app gets the words', { skip }, async () => {
  const b = await here({ claude: { says: [[init(), uses({ say: 'Fine' }), 'hang']] }, codex: {} }), told: string[] = [];
  await assert.rejects(b.think({ ...q, asking: (app) => { told.push(app); throw new Error('Not any more'); } }), /^Error: Not any more$/);
  assert.deepEqual([told, asked('claude').filter((said) => /hunter2/.test(said)).length, runs('codex').length], [['Claude Code'], 0, 0], 'and no other app is tried');
  assert.equal((await b.think({ ...q, asking: (app) => { told.push(app); } })).brain.id, 'claude');
  assert.deepEqual(told, ['Claude Code', 'Claude Code']);
  b.rest();
});
test('Claude Code gets the question by stdin, with nothing to act with, and its answer is there before it ends', { skip }, async () => {
  const b = await here({ claude: { says: [[init(), uses({ say: 'See @\u2060/etc/hosts' }), 'hang']] } }), { answer, brain, ms } = await b.think(q);
  assert.deepEqual([answer, brain], [{ say: 'See @/etc/hosts' }, { id: 'claude', label: 'Claude Code' }]); assert.ok(ms < 5000);
  const [run] = runs('claude'), [start, user] = asked('claude')[0].trim().split('\n').map((l) => JSON.parse(l));
  assert.doesNotMatch(run.args.join(' '), /hunter2|quit|You are the bot/);
  for (const [flag, value] of [['--tools', ''], ['--setting-sources', '']]) assert.equal(run.args[run.args.indexOf(flag) + 1], value);
  for (const flag of ['--strict-mcp-config', '--disable-slash-commands', '--no-session-persistence', '--no-chrome']) assert.ok(run.args.includes(flag), flag);
  assert.deepEqual([run.cwd, run.here], [at('ow', 'bot'), []]);
  // No key and no mark of a session: what you are signed in to answers, as a program of its own.
  assert.deepEqual(['ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'XAI_API_KEY', 'CODEX_API_KEY', 'CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'GROK_AGENT'].filter((k) => k in run.env), []);
  assert.deepEqual([run.env.CLAUDE_CODE_DISABLE_ATTACHMENTS, run.env.CLAUDE_CONFIG_DIR], ['1', at('claude')]);
  // It opens "@/a/file" by itself, and takes "/quit" at the start for a command. Neither is left.
  assert.deepEqual([start.request.systemPrompt.split('\n\n')[0], start.request.jsonSchema], ['You are the bot. See @\u2060near.txt', schema]);
  assert.match(start.request.systemPrompt, /You can only answer\. You have no tools/);
  assert.equal(user.message.content, 'What is asked:\n/quit @\u2060/etc/hosts --help');
  assert.ok(await gone(run.pid)); b.rest();
});

test('the next question goes to the one that waits, and nothing waits after rest()', { skip }, async () => {
  const b = await here({ claude: { says: [[init(), uses(good), 'hang']] } });
  await b.standBy(); await b.standBy(); await when(() => runs('claude').length);
  assert.equal(runs('claude').length, 1);
  await b.think(q); await when(() => runs('claude').length === 2);
  const [first, second] = runs('claude').map((l) => l.pid);
  assert.deepEqual([asked('claude').length, log().find((l) => l.asked).pid, alive(second)], [1, first, true]);
  b.rest(); assert.ok(await gone(second)); assert.ok(await gone(first));
});

test('an app that shows a tool or a server is stopped, and the next one is asked', { skip }, async () => {
  for (const says of [[init(['StructuredOutput', 'Bash']), uses(good), 'hang'], [init(undefined, [{ name: 'x' }]), uses(good), 'hang'], [{ type: 'system', subtype: 'init' }, uses(good), 'hang'], [uses(good), 'hang'], [init(), uses({ command: 'ls' }, 'Bash'), 'hang'], [{ type: 'control_response', response: { subtype: 'error' } }, 'hang']]) {
    const b = await here({ claude: { says: [says] }, grok: { says: [grokSays(good)] } });
    assert.deepEqual(await why(b.think({ ...q, brain: 'claude' })), ['unsafe', 'Claude Code cannot be kept from using its tools here, so the operator does not ask it. Update OpenWorld, or sign in to another AI app.']); assert.equal((await b.think(q)).brain.id, 'grok');
    for (const { pid } of runs('claude')) assert.ok(await gone(pid));
  }
  const b = await here({ codex: { says: [[{ type: 'item.started', item: { type: 'command_execution', command: 'ls' } }, ...codexSays(good), 'hang']] }, grok: { says: [[{ type: 'available_commands', tools: ['read_file'] }, ...grokSays(good), 'hang'], [...grokSays(good).slice(0, 2), { type: 'tool_call', toolName: 'x' }, ...grokSays(good), 'hang'], [...grokSays(good).slice(1), 'hang']] } });
  for (const brain of ['codex', 'grok', 'grok', 'grok'] as const) assert.equal((await why(b.think({ ...q, brain })))[0], 'unsafe');
  for (const { pid } of log()) assert.ok(await gone(pid));
});

test('Codex is asked with every feature off and a list of models without tools, and nothing is left behind', { skip }, async () => {
  const b = await here({ codex: { says: [codexSays({ say: 'Done', thread: null })] } }), { answer, brain } = await b.think(q), [run] = runs('codex'), sent = JSON.parse(run.schema.text);
  assert.deepEqual([answer, brain.id], [{ say: 'Done' }, 'codex']);
  assert.deepEqual(run.args.flatMap((a: string, i: number) => (a === '--disable' ? [run.args[i + 1]] : [])), ['apps', 'shell_tool', 'something_new']);
  for (const flag of ['--ephemeral', '--ignore-user-config', '--ignore-rules', '--no-subagents', '--no-read-memories', 'read-only', 'disabled', 'approval_policy="never"', 'tools.experimental_request_user_input.enabled=false']) assert.ok(run.args.includes(flag), flag);
  const [model] = JSON.parse(run.models.text).models;
  assert.deepEqual([model.shell_type, model.tool_mode, model.apply_patch_tool_type, model.experimental_supported_tools, model.context_window], ['disabled', 'direct', null, [], 5]);
  // For OpenAI everything is required: what may be left out can be null there, and is left out again here.
  assert.deepEqual([sent.required, sent.properties.thread.anyOf[1], sent.properties.say], [['say', 'thread'], { type: 'null' }, schema.properties.say]);
  assert.match(run.system.text, /You are the bot.*AGENTS\.md instructions" is for agents that write code/s);
  assert.doesNotMatch(run.args.join(' '), /hunter2|quit|You are the bot/); assert.equal(asked('codex')[0], 'What is asked:\n/quit @\u2060/etc/hosts --help');
  assert.deepEqual([run.system.mode, run.schema.mode, run.here, readdirSync(at('ow', 'cache', 'bot', 'codex'))], ['600', '600', [], ['models.json']]);
  // A list of features that is not as it is known: then it cannot be told to leave them.
  assert.equal((await why((await here({ codex: { features: 'shell_tool: on' } })).think(q)))[0], 'unsafe');
});

test('Grok Build is asked in a home of its own, and what it wrote down there is thrown away', { skip }, async () => {
  const b = await here({ grok: { says: [grokSays(good)] } }), { answer } = await b.think(q), [run] = runs('grok'), home = at('ow', 'cache', 'bot', 'grok');
  assert.deepEqual(answer, good); assert.ok(await gone(run.pid));
  assert.deepEqual([run.env.HOME, run.env.GROK_HOME, run.env.GROK_AUTH_PATH, run.env.GROK_AGENT], [home, home, at('grok', 'auth.json'), undefined]);
  assert.deepEqual([run.args[run.args.indexOf('--tools') + 1], run.args[run.args.indexOf('--disallowed-tools') + 1]], ['todo_write', 'todo_write,search_tool,use_tool']);
  // The command line has the shape of the answer. What may be in it is in the private file, and what is asked in neither.
  assert.doesNotMatch(run.args.join(' '), /hunter2|quit|You are the bot/); assert.match(run.system.text, /You are the bot.*t-hunter2/s); assert.equal(run.system.mode, '600');
  assert.equal(asked('grok')[0], 'What is asked:\n/quit @\u2060/etc/hosts --help');
  await when(() => !readdirSync(home).length);
  assert.deepEqual(readdirSync(home), []);
});

test('an answer that does not fit is asked for once more, and no more than that', { skip }, async () => {
  const bad = { say: 'x'.repeat(50) }, result = (json: unknown) => [init(), { type: 'result', subtype: 'success', is_error: false, structured_output: json }];
  let b = await here({ claude: { says: [result(bad), result(good)] } });
  assert.deepEqual((await b.think(q)).answer, good); b.rest();
  assert.match(asked('claude')[1], /What is asked:.*could not be used: the answer\.say is longer than 40 characters\. Answer again/s);
  b = await here({ claude: { says: [result(undefined)] }, codex: { says: [codexSays('Sure! Here it is.')] }, grok: { says: [grokSays(bad)] } });
  for (const [brain, label] of [['claude', 'Claude Code'], ['codex', 'Codex'], ['grok', 'Grok Build']] as const) {
    assert.deepEqual(await why(b.think({ ...q, brain })), ['answer', `${label} gave an answer that could not be used. Ask again in other words.`]); assert.equal(asked(brain).length, 2);
  }
  b.rest();
});

test('when one is signed out or has no quota left the next one answers, and the reason is told when none can', { skip }, async () => {
  const b = await here({ claude: { says: [fails("You've hit your limit \u00b7 resets 3pm")] }, codex: { says: [[{ type: 'error', message: 'x' }, { type: 'turn.failed', error: { message: 'unexpected status 401 Unauthorized' } }]] }, grok: { says: [grokSays(good), [{ type: 'error', message: 'Internal error: "status 429"' }]] } });
  assert.equal((await b.think(q)).brain.id, 'grok');
  assert.deepEqual([asked('claude').length, asked('codex').length], [1, 1]);
  // The one without quota is not asked first again, and when nobody else can answer it is asked all the same.
  assert.deepEqual(await why(b.think(q)), ['quota', 'Claude Code has reached its limit for now. Wait until it resets, or sign in to another AI app.']);
  assert.deepEqual(log().filter((l) => l.asked != null).map((l) => l.me), ['claude', 'codex', 'grok', 'codex', 'grok', 'claude']);
  assert.equal((await why(b.think({ ...q, brain: 'codex' })))[0], 'signin');
});

test('what the real apps say of a failure is known for what it is', { skip }, async () => {
  const b = await here({}), kinds = (list: string[]) => [...new Set(list.map(b.kindOfFailure))];
  assert.deepEqual(kinds(['Not logged in \u00b7 Please run /login', 'unexpected status 401 Unauthorized', 'Your access token could not be refreshed. Please log out and sign in again.']), ['signin']);
  assert.deepEqual(kinds(["You've hit your usage limit. Upgrade to Pro, or try again in 3 days", '5-hour limit reached', 'Credit balance is too low', 'API Error: 429 rate_limit_error']), ['quota']);
  assert.deepEqual(kinds(['API Error: Connection refused \u2014 a firewall or proxy may be blocking it (ECONNREFUSED)', 'Reconnecting... 3/5 (stream disconnected before completion: Connection refused (os error 61))', 'Internal error: "reqwest error stream: error sending request for url (https://x)"']), ['offline']);
  assert.deepEqual(kinds(['API Error: 529 Overloaded', 'The server is at capacity']), ['busy']); assert.deepEqual(kinds(['', 'panicked at main.rs']), ['broke']);
});

test('offline, busy and broken are told as they are, and offline is not tried on the others', { skip }, async () => {
  const offline = 'API Error: Connection refused (ECONNREFUSED)', again = (n: number) => ({ type: 'error', message: `Reconnecting... ${n}/5 (stream disconnected before completion: Connection refused (os error 61))` });
  let b = await here({ claude: { says: [fails(offline)] }, codex: { says: [[again(2), again(3), 'hang']] }, grok: { says: [[{ type: 'error', message: 'error sending request for url' }]] } });
  assert.deepEqual(await why(b.think(q)), ['offline', 'Claude Code cannot be reached. Check your internet connection, then ask again.']); assert.equal(runs('codex').length, 0);
  for (const brain of ['codex', 'grok'] as const) assert.equal((await why(b.think({ ...q, brain })))[0], 'offline');
  b = await here({ claude: { says: [fails('API Error: 529 Overloaded')] }, codex: { says: [[{ stderr: 'hunter2 panicked' }]] }, grok: { says: [[]] } });
  assert.equal((await why(b.think(q)))[0], 'busy');
  for (const brain of ['codex', 'grok'] as const) assert.equal((await why(b.think({ ...q, brain })))[0], 'broke');
});

test('too slow, or cancelled: it ends at once and so does the app', { skip }, async () => {
  const b = await here({ claude: {}, codex: {}, grok: {} });
  await b.brains();
  for (const brain of ['claude', 'codex', 'grok'] as const) {
    assert.deepEqual(await why(b.think({ ...q, brain, timeoutMs: 1000 })), ['slow', `${({ claude: 'Claude Code', codex: 'Codex', grok: 'Grok Build' })[brain]} had no answer after 1 seconds. Ask again, or ask for less at once.`]);
    // (On a busy computer the first one was ended before it had read anything.)
    const had = asked(brain).length, stop = new AbortController(), work = why(b.think({ ...q, brain, signal: stop.signal }));
    await when(() => asked(brain).length > had);
    stop.abort(); assert.deepEqual(await work, ['cancelled', 'You stopped this question.']);
  }
  assert.equal((await why(b.think({ ...q, signal: AbortSignal.abort() })))[0], 'cancelled');
  for (const { pid } of log()) assert.ok(await gone(pid));
});

test('no app outlives the server', { skip }, async () => {
  await here({ claude: {} });
  const code = `import { think } from ${JSON.stringify(new URL('./bot-brain.ts', import.meta.url).href)}; think(${JSON.stringify(q)}).catch(() => {}); process.on('SIGTERM', () => process.exit(0));`;
  const server = spawn(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', code], { cwd: dirname(dirname(fileURLToPath(import.meta.url))), env: process.env, stdio: 'ignore' });
  await when(() => asked('claude').length);
  const [{ pid }] = runs('claude');
  assert.ok(alive(pid)); server.kill(); assert.ok(await gone(pid));
});
