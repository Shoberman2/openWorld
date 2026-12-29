// The bot and the buttons on an agent's page as a page reaches them: the real routes, on sessions made up in the form Grok Build
// keeps them. No AI app is on the PATH, so nothing here can ask one, and no window is looked for or opened.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import express, { type Request } from 'express';
import { STOPPABLE, type BotNews, type BotReply, type BotState } from '../shared/bot.ts';
import type { Ops } from '../shared/botMind.ts';

const root = realpathSync(mkdtempSync(join(tmpdir(), 'ow-bot-'))), before = { ...process.env };
after(() => { for (const key of Object.keys(process.env)) if (!(key in before)) delete process.env[key]; Object.assign(process.env, before); rmSync(root, { recursive: true, force: true }); });
const dir = (...p: string[]) => { const d = join(root, ...p); mkdirSync(d, { recursive: true }); return d; };
Object.assign(process.env, { HOME: root, USERPROFILE: root, PATH: dir('bin'), OPENWORLD_HOME: dir('ow'), OPENWORLD_TERMINALS: '0', OPENWORLD_LOCALIDE_DB: join(root, 'none', 'statev2.sqlite'), OPENWORLD_T3CODE_DB: join(root, 'none', 't3.sqlite'),
  CLAUDE_CONFIG_DIR: dir('claude'), CODEX_HOME: dir('codex'), GROK_HOME: dir('grok') });

const ago = (seconds: number) => new Date(Date.now() - seconds * 1000).toISOString(), id = (n: number) => `01a2a6bc-83cc-7961-9296-f148c9ab10d${n}`, key = (n: number) => `session grok:${id(n)}`;
/** A session of Grok Build in a project, and what happened in it last. */
function session(n: number, title: string, project: string, ...events: object[]) {
  const cwd = dir('work', project), at = dir('grok', 'sessions', encodeURIComponent(cwd), id(n)), rows = (all: object[]) => all.map((r) => `${JSON.stringify(r)}\n`).join('');
  writeFileSync(join(at, 'summary.json'), JSON.stringify({ info: { id: id(n), cwd }, generated_title: title, created_at: ago(600) }));
  writeFileSync(join(at, 'events.jsonl'), rows([{ ts: ago(90), type: 'turn_started' }, ...events]));
  writeFileSync(join(at, 'chat_history.jsonl'), rows([{ type: 'user', content: [{ type: 'text', text: `<user_query>\n${title}\n</user_query>` }] }, { type: 'assistant', content: `The answer of ${title}.` }]));
}
session(1, 'Name a boat', 'harbor', { ts: ago(20), type: 'turn_ended', outcome: 'completed' });
session(2, 'Fix the cart', 'shop', { ts: ago(40), type: 'permission_requested', tool_name: 'run_terminal_command' });
session(3, 'Tidy the docs', 'shop');
// (A title that ends like the ones that say nothing.)
session(4, 'Add live chat', 'harbor', { ts: ago(200), type: 'turn_ended', outcome: 'completed' }); session(5, 'Grok session', 'harbor', { ts: ago(210), type: 'turn_ended', outcome: 'completed' });

const { registerBot } = await import('./bot.ts'), { PATIENCE } = await import('../shared/botMind.ts'), { goOnOnce, registerWayBack } = await import('./way-back.ts'), { guardHttp } = await import('./guard.ts');
let hidden = false, from: string | null = null, changes = 0;
/** Operations, for whoever sends the key of the window. */
const theirs: string[] = [], ops = (req: Request, place: unknown = {}): Ops | null => (req.headers['x-openworld-window'] !== 'window' || hidden ? null : {
  place: place as Ops['place'], async moved() { theirs.push('moved'); return 'c_1'; }, names: () => ['Bakery'], list: () => [{ key: 'ask a_1', title: 'Buy flour?', state: 'needs_you' }],
  async say(text, { once }) { theirs.push(`${once} ${text} ${JSON.stringify(place)}`); return { id: 'c_1', from: 'studio', at: null, text: 'Shall I pause it?', did: [], work: [], open: null, buttons: [{ n: 0, label: 'Pause it' }] }; },
  async press(line, n, at) { theirs.push(`${line} ${n} ${JSON.stringify(at)}`); return { ok: true, say: 'It is paused.', left: [] }; },
});
const app = express();
app.use(guardHttp, express.json());
/** (A plain order goes out at once here, but where that is looked at.) */
const patience = { ...PATIENCE, moment: 0 };
registerWayBack(app, () => hidden); registerBot(app, () => hidden, () => { changes++; }, patience, ops);
app.use((_req, res) => { res.status(404).json({ error: 'Not found' }); });
const server = app.listen(0, '127.0.0.1');
await new Promise((ok) => server.once('listening', ok));
after(() => new Promise((ok) => { server.closeAllConnections(); server.close(ok); }));
// (Another computer cannot be had in a test: its address is put on the connection.)
server.on('connection', (socket) => { if (from) Object.defineProperty(socket, 'remoteAddress', { value: from }); });

const ask = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
  const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`, { method, headers: { connection: 'close', ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers }, ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }) });
  return { status: res.status, headers: res.headers, text: await res.text() };
};
const state = async () => JSON.parse((await ask('GET', '/api/bot')).text) as BotState;
const say = async (text: string) => { const news = (await ask('POST', '/api/bot', { text })).text.trim().split('\n').map((l) => JSON.parse(l) as BotNews); return { news, reply: news.flatMap((n) => ('reply' in n ? [n.reply] : []))[0] as BotReply | undefined, error: news.flatMap((n) => ('error' in n ? [n.error] : []))[0] }; };
const way = async (what: string, body: unknown) => { const { status, text } = await ask('POST', `/api/work/${what}`, body); return [status, JSON.parse(text).say ?? JSON.parse(text).error]; };

test('it knows the sessions by their titles, and answers for itself what it can', async () => {
  const { headers } = await ask('GET', '/api/bot');
  assert.equal(headers.get('cache-control'), 'no-store');
  assert.deepEqual(await state(), { lines: [], busy: null, hidden: false });
  let { reply } = await say('What is going on?');
  assert.equal(reply!.line.text, 'One needs you and one is working.');
  assert.deepEqual(reply!.line.threads, [{ key: key(2), title: 'Fix the cart' }, { key: key(3), title: 'Tidy the docs' }]);
  assert.equal(reply!.line.by, undefined);
  ({ reply } = await say('What did the boat one say?'));
  assert.equal(reply!.line.text, 'The answer of Name a boat.');
  // A title that ends like one that says nothing is a title all the same. One that says nothing is not told.
  ({ reply } = await say('What did the live chat one say?')); assert.deepEqual([reply!.line.text, reply!.line.threads], ['The answer of Add live chat.', [{ key: key(4), title: 'Add live chat' }]]);
  ({ reply } = await say('Open the grok session in harbor')); assert.ok(!JSON.stringify(reply!.line).includes('"Grok session"'), JSON.stringify(reply!.line));
  // No folder is told, and there is no AI app here to ask.
  ({ reply } = await say('Which of them should I look at first, and why is that?'));
  assert.match(reply!.line.text, /AI app/);
  assert.doesNotMatch(JSON.stringify(await state()), new RegExp(root.replaceAll('/', '\\/')));
});

test('it does not answer an approval, and types into nothing that is at work', async () => {
  let { reply } = await say('Tell the cart one: yes, go on');
  assert.deepEqual(reply!.line.did, [{ ok: false, say: 'Fix the cart waits for your answer. Open it: I do not answer that for you.' }]);
  // What a page has can be older than what goes on: it is looked at again before anything is done.
  session(3, 'Tidy the docs', 'shop', { ts: ago(40), type: 'permission_requested', tool_name: 'run_terminal_command' });
  await new Promise((ok) => setTimeout(ok, 50));
  ({ reply } = await say('Tell the docs one: add a table'));
  assert.equal(reply!.line.did![0].ok, false);
  assert.match(reply!.line.did![0].say, /waits for your answer/);
});

test('the talk is kept for you alone, and is gone when you clear it', async () => {
  const file = join(root, 'ow', 'bot.json'), kept = () => JSON.parse(readFileSync(file, 'utf8')).lines as unknown[];
  if (process.platform !== 'win32') assert.equal((statSync(file).mode & 0o777).toString(8), '600');
  assert.ok(kept().length >= 8);
  // How often it answers is counted. What was said is not in there.
  const log = readFileSync(join(root, 'ow', 'events.jsonl'), 'utf8');
  assert.match(log, /"bot_answered"/);
  assert.doesNotMatch(log, /cart|boat|docs/i);
  assert.equal((await ask('DELETE', '/api/bot')).status, 200);
  assert.deepEqual([(await state()).lines, kept()], [[], []]);
});

test('something else that is said before an order goes out makes a question of it', async () => {
  const id = 'a-number-of-the-page-0', stop = async (more: object) => JSON.parse((await ask('POST', '/api/bot/stop', { id, ...more })).text);
  patience.moment = 3000;
  try {
    const going = ask('POST', '/api/bot', { id, text: 'Tell the boat one to push' });
    for (let i = 0; i < 200 && !(await state()).busy?.startsWith(STOPPABLE); i++) await new Promise((ok) => setTimeout(ok, 10));
    assert.deepEqual([await stop({ hold: true }), await stop({ hold: true })], [{ ok: true }, { ok: false }]);
    const line = (await going).text.trim().split('\n').filter(Boolean).map((l) => JSON.parse(l) as BotNews).flatMap((n) => ('reply' in n ? [n.reply.line] : []))[0];
    assert.deepEqual([line.text, /: push$/.test(line.ask?.text ?? ''), line.did], ['I held this back. Shall it go out all the same?', true, undefined]);
    await ask('POST', '/api/bot/answer', { id: line.ask!.id, yes: false });
    assert.equal((await state()).lines.at(-1)!.did![0].say, 'Left as it was.');
  } finally { patience.moment = 0; }
  await ask('DELETE', '/api/bot');
});

test('a message has the number the page gave it: sent once more, it is answered again and not done again', async () => {
  const id = 'a-number-of-the-page-1', send = async () => (await ask('POST', '/api/bot', { id, text: 'Tell the cart one: yes, go on' })).text.trim().split('\n').filter(Boolean).map((l) => JSON.parse(l) as BotNews), was = changes;
  const [first, second] = await Promise.all([send(), send()]), later = await send(), reply = (news: BotNews[]) => news.find((n) => 'reply' in n);
  assert.ok(reply(first));
  assert.deepEqual([reply(second), later], [reply(first), [reply(first)]]);
  const { lines, busy } = await state();
  assert.deepEqual([lines.map((l) => l.from), lines[0].id, busy], [['you', 'bot'], id, null]);
  await new Promise((ok) => setTimeout(ok, 100));
  assert.ok(changes > was && changes < was + 10, 'other windows hear of it, and not of every step');
  // Nothing is going on, so there is nothing to stop. A number that is none is not taken for one.
  assert.deepEqual(JSON.parse((await ask('POST', '/api/bot/stop', { id })).text), { ok: false });
  await ask('POST', '/api/bot', { id: '../x', text: 'thanks' });
  assert.match((await state()).lines[2].id, /^[0-9a-f-]{36}$/);
  await ask('DELETE', '/api/bot');
});

test('a closed session goes on in one new window: pressed again while that opens it is the same one', async () => {
  let time = 0, opened = 0, open = (_: { ok: boolean; say: string }) => { /* Set below. */ };
  const go = (key = 'a') => goOnOnce(key, () => { opened++; return new Promise((ok) => { open = ok; }); }, () => time);
  const first = go(), second = go();
  time = 60_000; // (macOS may ask first, and waits for you.)
  assert.equal(go(), first);
  open({ ok: true, say: 'It goes on in a new window.' });
  assert.deepEqual([await second, opened], [{ ok: true, say: 'It goes on in a new window.' }, 1]);
  time += 14_000; void go();
  assert.equal(opened, 1);
  void go('b'); assert.equal(opened, 2, 'another session does not wait for it');
  time += 2000; const again = go();
  assert.equal(opened, 3);
  // It did not open: then it can be tried again at once.
  open({ ok: false, say: 'No.' }); await again; await new Promise((ok) => setImmediate(ok));
  void go(); assert.equal(opened, 4);
});

test('the numbers of the messages are in its file, and a name that was picked comes with the number of its question', async () => {
  const file = join(root, 'ow', 'bot.json'), kept = () => JSON.parse(readFileSync(file, 'utf8')) as { seen: string[]; lines: unknown[] };
  await ask('POST', '/api/bot', { id: 'a-number-of-the-page-2', text: 'thanks' });
  assert.ok(kept().seen.includes('a-number-of-the-page-2'));
  await ask('DELETE', '/api/bot');
  assert.deepEqual([kept().lines, kept().seen.includes('a-number-of-the-page-2')], [[], true]);
  // (All three are of Grok Build.)
  const which = (await say('open the grok one')).reply!.line, picked = async (text: string, of: unknown) => ((await ask('POST', '/api/bot', { text, of })).text.trim().split('\n').filter(Boolean).map((l) => JSON.parse(l) as BotNews).find((n) => 'reply' in n) as { reply: BotReply }).reply.line;
  assert.deepEqual([which.which, which.replies?.includes('Fix the cart')], [true, true]);
  assert.equal((await picked('Fix the cart', which.id)).open, key(2));
  assert.equal((await picked('Fix the cart', which.id)).text, 'That question is too old. Ask me again.');
  await ask('DELETE', '/api/bot');
});

test('nothing to say, too much of it, or a question that is over', async () => {
  assert.equal((await ask('POST', '/api/bot', { text: '  ' })).status, 400);
  assert.equal((await ask('POST', '/api/bot', { text: 'x'.repeat(8001) })).status, 400);
  assert.equal((await ask('POST', '/api/bot/answer', { id: 'made-up', yes: true })).status, 404);
  assert.deepEqual((await state()).lines, []);
});

test('the buttons on an agent’s page do three things, and only to a session that is there', async () => {
  assert.equal((await ask('POST', '/api/work/run', { key: key(1) })).status, 404);
  assert.equal((await ask('POST', '/api/work/constructor', { key: key(1) })).status, 404);
  for (const what of ['show', 'again', 'copy']) for (const body of [{}, { key: 'session grok:made-up' }, { key: '/etc' }]) assert.deepEqual(await way(what, body), [200, 'That session was closed or is hidden now.'], what);
  assert.deepEqual(await way('show', { key: key(1) }), [200, 'It is not open in a window that OpenWorld can bring to the front.']);
  // One that waits has a window, though that was not found: it is not opened a second time.
  assert.deepEqual(await way('again', { key: key(2) }), [200, 'It is open already.']);
});

test('from the window of OpenWorld it is the bot of Operations as well: what it does not know goes there, and a button is pressed there', async () => {
  const window = { 'x-openworld-window': 'window' }, send = async (body: object, headers: Record<string, string> = window) => (await ask('POST', '/api/bot', body, headers)).text.trim().split('\n').map((l) => JSON.parse(l) as BotNews).flatMap((n) => ('reply' in n ? [n.reply.line] : []))[0];
  theirs.length = 0;
  const line = await send({ text: 'pause the bakery', id: 'message-ops-1', place: { business: 'bakery' } });
  assert.deepEqual([line.text, line.by, line.ops], ['Shall I pause it?', 'Operations', { line: 'c_1', place: { business: 'bakery' }, buttons: [{ n: 0, label: 'Pause it' }] }]);
  const press = async (n: number, headers: Record<string, string> = window) => { const { status, text } = await ask('POST', '/api/bot/press', { id: line.id, n }, headers); return [status, JSON.parse(text).line?.did ?? JSON.parse(text).error]; };
  assert.deepEqual(await press(0, {}), [403, 'Operations cannot be reached from here right now.']);
  assert.deepEqual(await press(4), [404, 'That button has ended. Ask again.']);
  assert.deepEqual([await press(0), await press(0)], [[200, [{ ok: true, say: 'It is paused.' }]], [404, 'That button has ended. Ask again.']]);
  assert.deepEqual(theirs, ['moved', 'message-ops-1 pause the bakery {"business":"bakery"}', 'c_1 0 {"business":"bakery"}']);
  // A yes goes with what was on the screen: my last line, and whether something stood below that. Without both it presses nothing.
  theirs.length = 0; let offer = await send({ text: 'pause the bakery', id: 'message-ops-2' });
  for (const more of [() => ({}), () => ({ after: line.id }), () => ({ after: offer.id, beyond: true })]) { offer = await send({ text: 'yes', ...more() }); assert.equal(offer.text, 'Press the button if you mean this.', String(more)); }
  assert.deepEqual((await send({ text: 'yes', after: offer.id, beyond: false })).did, [{ ok: true, say: 'It is paused.' }]); assert.deepEqual(theirs, ['moved', 'message-ops-2 pause the bakery {}', 'c_1 0 {}']);
  // What waits there is told with what waits here. From any other page nothing goes there.
  const all = await send({ text: 'Who needs me?' });
  assert.match(all.text, /^(?:One needs|\d+ need) you\.$/); assert.deepEqual(all.ops?.rows, [{ key: 'ask a_1', title: 'Buy flour?', state: 'needs_you' }]);
  theirs.length = 0; const other = await send({ text: 'pause the bakery' }, {}); assert.equal(other.ops, undefined); assert.deepEqual(theirs, []);
  assert.deepEqual((await ask('DELETE', '/api/bot')).status, 200);
});

test('while private projects are hidden it sees nothing, says nothing and does nothing', async () => {
  await say('Who needs me?');
  hidden = true;
  assert.deepEqual(await state(), { lines: [], busy: null, hidden: true });
  const { news, error } = await say('Who needs me?');
  assert.match(error!, /^Private projects are hidden/);
  assert.equal(news.length, 1);
  for (const what of ['show', 'again', 'copy']) assert.deepEqual(await way(what, { key: key(1) }), [200, 'Private projects are hidden.']);
  hidden = false;
  assert.equal((await state()).lines.length, 2);
});

test('another computer, another website and a form of one cannot reach it', async () => {
  const all: [string, string, unknown?][] = [['GET', '/api/bot'], ['POST', '/api/bot', { text: 'Who needs me?' }], ['POST', '/api/bot/answer', { id: 'x', yes: true }], ['POST', '/api/bot/stop', {}], ['DELETE', '/api/bot'], ['POST', '/api/work/show', { key: key(1) }], ['POST', '/api/work/again', { key: key(1) }], ['POST', '/api/work/copy', { key: key(1) }]];
  const lines = (await state()).lines;
  from = '192.168.1.9';
  for (const [method, path, body] of all) { const { status, text } = await ask(method, path, body); assert.deepEqual([status, /cart|boat|docs/i.test(text)], [403, false], `${method} ${path}`); }
  from = null;
  for (const [method, path, body] of all) assert.equal((await ask(method, path, body, { origin: 'https://example.com' })).status, 403, `${method} ${path}`);
  // A page can post a form elsewhere without asking. Its words are not read.
  assert.equal((await ask('POST', '/api/bot', '{"text":"Who needs me?"}', { 'content-type': 'text/plain' })).status, 400);
  assert.deepEqual((await state()).lines, lines);
});
