// The line to Operations: who gets the key, what counts as an answer, and how it is heard that something changed.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test, type TestContext } from 'node:test';
import { ask, hasKey, listen, SAY, studioAddress, WAIT } from './studio-engine.ts';
import { engine, KEY, nap, putKey, says, until } from './studio-fixture.ts';

const root = mkdtempSync(join(tmpdir(), 'ow-studio-line-'));
after(() => rmSync(root, { recursive: true, force: true }));
let homes = 0;
const home = (key?: string, mode?: number) => { const at = join(root, `home-${++homes}`); mkdirSync(at); if (key !== undefined) putKey(at, key, mode); return at; };
const open = async (ctx: TestContext, answers: Parameters<typeof engine>[0] = {}) => { const it = await engine(answers); ctx.after(() => it.stop()); return it; };
const posix = { skip: process.platform === 'win32' };

test('it is where the Mac app looks for it, unless a test says otherwise', () => {
  assert.equal(studioAddress({}).port, 4477);
  assert.match(studioAddress({}).home, /[\\/]\.local-operations$/);
  assert.deepEqual(studioAddress({ OPENWORLD_STUDIO_HOME: '/x', OPENWORLD_STUDIO_PORT: '4490' }), { home: '/x', port: 4490 });
  for (const port of ['', '0', '-1', '70000', '4477.5', 'x']) assert.equal(studioAddress({ OPENWORLD_STUDIO_PORT: port }).port, 4477, port);
});

test('without a key that only you can read, nobody is ever asked', posix, async (ctx) => {
  const it = await open(ctx, { 'GET /api/overview': says({ fine: true }) }), linked = home(), folder = home();
  mkdirSync(join(linked, 'engine')); symlinkSync(join(home(KEY), 'engine', 'app-key'), join(linked, 'engine', 'app-key'));
  mkdirSync(join(folder, 'engine', 'app-key'), { recursive: true });
  const without = { 'no folder': join(root, 'none'), 'no key': home(), 'a link to one': linked, 'a folder': folder, 'one that others can read': home(KEY, 0o640), 'one that everybody can write': home(KEY, 0o602), 'an empty one': home(''), 'only a line': home('\n'), 'a large file': home('k'.repeat(5000)), 'two words': home('two words') };
  for (const [what, at] of Object.entries(without)) {
    const where = { home: at, port: it.port }, before = it.asked.length;
    assert.deepEqual(await ask(where, '/api/overview'), { ok: false, why: 'off', say: SAY.off }, what);
    assert.deepEqual(await ask(where, '/api/do/answer', { which: 'a' }), { ok: false, why: 'off', say: SAY.off }, what);
    await new Promise<void>((over) => listen(where, () => assert.fail('nothing can be heard'), over));
    // (What stands in a file of the right kind is only known when it is read, so for two of these who is there was asked. The key was not sent, and nothing else was asked.)
    assert.equal(hasKey(at), ['only a line', 'two words'].includes(what), what);
    if (hasKey(at)) assert.deepEqual(it.asked.splice(before).map((a) => [a.path, a.key]), Array(3).fill(['/health', undefined]), what); else assert.equal(it.asked.length, before, what);
  }
  assert.deepEqual(await ask({ home: home(`${KEY}\n`), port: it.port }, '/api/overview'), { ok: true, body: { fine: true } });
});

test('the key goes to Operations, and to nobody who only has its port', async (ctx) => {
  const elsewhere = await open(ctx, { 'GET /api/overview': says({ caught: true }) }), it = await open(ctx, { 'GET /api/overview': says({ fine: true }) }), at = { home: home(KEY), port: it.port };
  assert.deepEqual(await ask(at, '/api/overview'), { ok: true, body: { fine: true } });
  assert.deepEqual(it.asked.splice(0).map((a) => [a.path, a.key]), [['/health', undefined], ['/api/overview', `Bearer ${KEY}`]]);
  // Another program has the port now, or somebody who sends you to one that says it is.
  for (const health of [says({ ok: true, name: 'other' }), says('local-operations'), says({ ok: true, name: 'local-operations' }, 500), says([{ name: 'local-operations' }]), says('', 302, { location: `http://127.0.0.1:${elsewhere.port}/health` }), says({ name: 'local-operations', more: 'x'.repeat(20_000) })]) {
    it.answers['GET /health'] = health;
    assert.deepEqual(await ask(at, '/api/overview'), { ok: false, why: 'away', say: SAY.away });
    await new Promise<void>((over) => listen(at, () => assert.fail('nothing can be heard'), over));
    assert.deepEqual(it.asked.splice(0).map((a) => [a.path, a.key]), [['/health', undefined], ['/health', undefined]]);
  }
  // And whoever says that it is, and then sends you on: the key does not go along.
  it.answers['GET /health'] = says({ name: 'local-operations' });
  for (const status of [301, 302, 303, 307, 308]) {
    it.answers['GET /api/overview'] = says('', status, { location: `http://127.0.0.1:${elsewhere.port}/api/overview` });
    assert.deepEqual(await ask(at, '/api/overview'), { ok: false, why: 'away', say: SAY.away });
  }
  assert.deepEqual(elsewhere.asked, []);
});

test('the key is in nothing that comes back, and nothing is logged', async (ctx) => {
  const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((how) => ctx.mock.method(console, how, () => { /* Only counted. */ })), at = home(KEY);
  const back = (status: number) => says({ [KEY]: KEY, error: `Not with "Bearer ${KEY}"`, deep: [{ x: `${KEY}${KEY}` }] }, status), it = await open(ctx);
  const said: unknown[] = [];
  for (const status of [200, 400, 401, 403, 404, 409, 500]) { it.answers['GET /api/x'] = back(status); said.push(await ask({ home: at, port: it.port }, '/api/x')); }
  for (const odd of ['', 'x', '[1]', 'null', `{"${KEY}`]) { it.answers['GET /api/x'] = says(odd); said.push(await ask({ home: at, port: it.port }, '/api/x')); }
  assert.equal(it.asked.filter((a) => a.key).length, 12);
  assert.doesNotMatch(JSON.stringify(said), /hunter2/);
  assert.deepEqual(logs.map((l) => l.mock.callCount()), [0, 0, 0, 0, 0]);
  const words = said as { ok: boolean; why?: string; say?: string }[];
  assert.deepEqual(words.map((a) => a.why ?? 'ok'), ['ok', 'no', 'away', 'no', 'no', 'no', 'late', 'late', 'late', 'late', 'late', 'late'], 'what broke there may have been done');
  assert.equal(words[1].say, 'Not with "Bearer "');
});

test('an answer that is too slow, too large, or cut off is none', async (ctx) => {
  const before = { ...WAIT }; Object.assign(WAIT, { read: 150, act: 150 }); ctx.after(() => { Object.assign(WAIT, before); });
  const it = await open(ctx), at = { home: home(KEY), port: it.port }, late = { ok: false, why: 'late', say: SAY.late };
  const answers = {
    never: () => { /* Not a word. */ },
    'word by word': (res) => { res.writeHead(200, { 'content-type': 'application/json' }); const more = setInterval(() => res.write(' '), 20); res.on('close', () => clearInterval(more)); },
    'cut off': (res) => { res.writeHead(200, { 'content-type': 'application/json', 'content-length': '100' }); res.write('{"half":'); setTimeout(() => res.destroy(), 10); },
    'gone at once': (res) => { res.destroy(); },
  } satisfies Parameters<typeof engine>[0];
  for (const [what, answer] of Object.entries(answers)) {
    it.answers['GET /api/x'] = answer; it.answers['POST /api/x'] = answer; it.asked.length = 0;
    const from = performance.now();
    assert.deepEqual([await ask(at, '/api/x'), await ask(at, '/api/x', { do: 'it' })], [late, late], what);
    assert.ok(performance.now() - from < 4000, `${what}: it is not waited for`);
    // What is to be done is said once, whatever became of it.
    assert.deepEqual(it.paths('/api/x'), ['GET /api/x', 'POST /api/x'], what);
  }
  // Far more than there can be to say: that is not read to its end.
  WAIT.read = 5000;
  let sent = 0;
  it.answers['GET /api/x'] = (res) => { res.writeHead(200, { 'content-type': 'application/json' }); const more = () => { if (!res.destroyed && sent < 400) { sent++; res.write(' '.repeat(1_000_000), more); } else res.end(); }; more(); };
  assert.deepEqual(await ask(at, '/api/x'), late);
  assert.ok(sent < 100, `it stopped after ${sent} of 400 million letters`);
  // Slow to say who it is, or nobody there at all.
  it.answers['GET /health'] = answers.never; WAIT.health = 150;
  assert.deepEqual(await ask(at, '/api/x'), { ok: false, why: 'away', say: SAY.away });
  assert.deepEqual(await ask({ home: at.home, port: 1 }, '/api/x'), { ok: false, why: 'away', say: SAY.away });
});

test('a change is heard, "still here" is not, and a line that is over is said to be over once', async (ctx) => {
  let line: import('node:http').ServerResponse | undefined;
  const it = await open(ctx, { 'GET /api/events': (res) => { res.writeHead(200, { 'content-type': 'text/event-stream' }); line = res; } }), at = { home: home(KEY), port: it.port };
  let heard = 0, over = 0;
  const follow = async (quiet?: number) => { line = undefined; heard = over = 0; const hangUp = listen(at, () => { heard++; }, () => { over++; }, quiet); await until(() => line, 'the line is open'); return hangUp; }, say = async (text: string) => { line!.write(text); await nap(30); }, news = async (n: number) => { await until(() => heard >= n, `the ${n}th change is heard`); assert.equal(heard, n); };
  let hangUp = await follow();
  assert.equal(it.asked.at(-1)!.key, `Bearer ${KEY}`);
  await say(': still here\n\n'); assert.equal(heard, 0);
  await say('id: 7\nevent: change\ndata: {"kind":"task"}\n\n'); await news(1);
  // In pieces, and many at once.
  await say('id: 8\nevent: change\nda'); assert.equal(heard, 1); await say('ta: {}\n'); await news(2);
  await say('\ndata: {}\n\ndata: {}\n\n'); await news(3);
  // A line without an end is no news, and what comes after it still is.
  await say('x'.repeat(300_000)); await say('data: not the beginning of a line\n'); assert.equal(heard, 3); await say('data: {}\n\n'); await news(4);
  line!.destroy(); await until(() => over, 'it is over'); await nap(30); assert.equal(over, 1);
  // Whoever hangs up is not told that it is over.
  hangUp = await follow(); hangUp(); await until(() => line!.destroyed, 'it hung up'); await nap(30); assert.deepEqual([heard, over], [0, 0]);
  // Not a word for too long: that is over as well. A word keeps it.
  await follow(900); for (let i = 0; i < 4; i++) { await nap(300); line!.write(': still here\n\n'); } assert.equal(over, 0); await until(() => over, 'silence is the end'); await until(() => line!.destroyed, 'it hung up');
  // When there is no key just then, it is over as well, and not before whoever called has what hangs up.
  let told = false; await new Promise<void>((done) => { const end = listen({ home: home(), port: it.port }, () => assert.fail('no news'), () => { told = true; assert.equal(typeof end, 'function'); done(); }); assert.equal(told, false); });
  // Something that is no line.
  for (const odd of [says({ ok: true }), says('', 500, { 'content-type': 'text/event-stream' }), says('', 302, { location: '/x', 'content-type': 'text/event-stream' })]) { it.answers['GET /api/events'] = odd; await new Promise<void>((done) => listen(at, () => assert.fail('no news'), done)); }
});

test('the key is read again each time, so a new one works and an old one is not kept', posix, async (ctx) => {
  const it = await open(ctx, { 'GET /api/x': says({ fine: true }) }), at = { home: home('an-old-one'), port: it.port };
  assert.equal((await ask(at, '/api/x')).ok, false);
  putKey(at.home); assert.equal((await ask(at, '/api/x')).ok, true);
  renameSync(join(at.home, 'engine', 'app-key'), join(at.home, 'engine', 'gone')); it.asked.length = 0;
  assert.equal((await ask(at, '/api/x') as { why: string }).why, 'off'); assert.deepEqual(it.asked, []);
});
