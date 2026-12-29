// Gemini CLI, by the files it keeps its sessions in. The two shapes are those that the real 0.30 and 0.74 wrote in a home of
// their own, with made-up words: one object with two spaces for each step in, and a line for each thing that happens.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import test, { type TestContext } from 'node:test';

const skip = process.platform === 'win32' ? 'the stand-in for ps is a shell script' : false;
const root = realpathSync(mkdtempSync(join(tmpdir(), 'openworld-gemini-'))), at = (...p: string[]) => join(root, ...p), dir = (...p: string[]) => (mkdirSync(at(...p), { recursive: true }), at(...p)), before = { ...process.env };
Object.assign(process.env, { HOME: root, USERPROFILE: root, OPENWORLD_HOME: dir('ow'), PATH: [dir('bin'), '/usr/bin', '/bin'].join(delimiter) }); delete process.env.GEMINI_CLI_HOME;
test.after(() => { process.env = before; rmSync(root, { recursive: true, force: true }); });
/** Which processes there are, for whoever asks. */
const ps = (...commands: string[]) => { writeFileSync(at('bin', 'ps'), `#!/bin/sh\ncat <<'X'\n${commands.map((c, i) => `${4000 + i} ${c}`).join('\n')}\nX\n`); chmodSync(at('bin', 'ps'), 0o755); };
const clear = () => { rmSync(at('.gemini'), { recursive: true, force: true }); rmSync(at('elsewhere'), { recursive: true, force: true }); };
ps();

const id = (n: number) => `728e6f${String(n).padStart(2, '0')}-299a-41ff-aeb2-54716f07b135`, now = '2026-12-24T05:58:13.200Z';
let made = 0;
type Message = Record<string, unknown>;
const message = (type: string, content: unknown, more: Message = {}): Message => ({ id: `m${++made}`, timestamp: now, type, content, ...more });
const context = () => message('user', [{ text: '<session_context>\nThis is the Gemini CLI. hunter2' }]);
const you = (text: string) => message('user', [{ text }]), says = (text: string) => message('gemini', text, { thoughts: [], model: 'gemini-made-up' });
const uses = (name: string, status: string, args: object = {}) => message('gemini', '', { thoughts: [], model: 'gemini-made-up', toolCalls: [{ id: 'c1', name, args, status, timestamp: now }] });
const gave = () => message('user', [{ functionResponse: { id: 'c1', name: 'x', response: { output: 'hunter2' } } }]);

const put = (file: string, text: string, minutes: number) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); const then = new Date(Date.now() - minutes * 60_000); utimesSync(file, then, then); return file; };
const place = (project: string, folder = at('work', project)) => { put(at('.gemini', 'tmp', project, '.project_root'), folder, 0); };
const lines = (n: number, messages: unknown[]) => [{ sessionId: id(n), projectHash: 'x', startTime: now, lastUpdated: now, kind: 'main' }, context(), { $set: { lastUpdated: now } }, ...messages].map((m) => JSON.stringify(m)).join('\n') + '\n';
/** As 0.36 and later write it. */
const later = (n: number, messages: unknown[], { minutes = 0, project = 'shop', text = lines(n, messages) } = {}) => { place(project); return put(at('.gemini', 'tmp', project, 'chats', `session-2026-12-24T05-58-${id(n).slice(0, 8)}.jsonl`), text, minutes); };
const whole = (n: number, messages: unknown[], more: object = {}) => JSON.stringify({ sessionId: id(n), projectHash: 'x', startTime: now, lastUpdated: now, messages, ...more }, null, 2);
/** As it was before that, in a folder that is called by a sum of the path. */
const early = (n: number, messages: unknown[], { minutes = 0, folder = at('work', 'cafe'), text = whole(n, messages) } = {}) => put(at('.gemini', 'tmp', createHash('sha256').update(folder).digest('hex'), 'chats', `session-2026-12-24T05-58-${id(n).slice(0, 8)}.json`), text, minutes);
const knows = (...folders: string[]) => put(at('.gemini', 'trustedFolders.json'), JSON.stringify(Object.fromEntries(folders.map((f) => [f, 'TRUST_FOLDER']))), 0);

async function seen() {
  const { geminiSessions } = await import('./local-sessions-gemini.ts'), { found, broken } = await geminiSessions(Date.now() - 86_400_000);
  return { found, broken, of: (n: number) => found.find((s) => s.id === id(n)), said: found.map((s) => `${s.id.slice(6, 8)} ${s.status}${s.doing ? `, ${s.doing}` : ''}`).sort() };
}
/** The clock that only goes on, by which it is told how old an answer is, is so much later as well. */
const clocks = (ctx: TestContext, ms: number) => { const real = performance.now.bind(performance); ctx.mock.method(performance, 'now', () => real() + ms); };
const files = () => (readdirSync(at('.gemini'), { recursive: true }) as string[]).sort().filter((f) => statSync(at('.gemini', f)).isFile()).map((f) => [f, readFileSync(at('.gemini', f), 'utf8')]);

test('nothing of Gemini CLI here, or only a version that saved nothing', { skip }, async (ctx: TestContext) => {
  ctx.after(clear);
  assert.deepEqual((await seen()).found, []); put(at('.gemini', 'tmp', 'a'.repeat(64), 'logs.json'), '[]', 0); assert.deepEqual((await seen()).found, []);
});

test('each session is told by how its last turn stands, in both shapes', { skip }, async (ctx) => {
  ctx.after(clear); knows(at('work', 'cafe'));
  const turns: [string, unknown[]][] = [
    ['idle', []],
    ['running', [you('Fix it')]],
    ['running, Running the tests', [you('Fix it'), uses('run_shell_command', 'scheduled', { command: 'npm test hunter2' })]],
    ['running, Editing cart.ts', [you('Fix it'), uses('replace', 'success', { file_path: '/hunter2/cart.ts' })]],
    ['running', [you('Fix it'), uses('replace', 'success'), gave()]],
    // Before 0.70 a tool that runs is not in there: an answer with no words is one.
    ['running', [you('Fix it'), message('gemini', '')]],
    ['waiting', [you('Fix it'), uses('ask_user', 'scheduled')]],
    ['waiting', [you('Fix it'), uses('exit_plan_mode', 'awaiting_approval')]],
    ['idle', [you('Fix it'), says('Done, hunter2')]],
    ['idle', [you('Fix it'), uses('replace', 'cancelled')]],
    ['idle', [you('Fix it'), message('info', 'Request cancelled.')]],
    ['failed', [you('Fix it'), message('error', 'hunter2')]],
    // A command that was mistyped after a turn that went well, and a notice in one that goes on.
    ['idle', [you('Fix it'), says('Done'), message('error', 'Unknown command: /hunter2')]],
    ['running', [you('Fix it'), message('info', 'hunter2')]],
  ];
  turns.forEach(([, messages], i) => { later(i, messages); early(i + 50, messages); });
  const { said, of } = await seen();
  assert.deepEqual(said, [...turns.map(([how], i) => `${String(i).padStart(2, '0')} ${how}`), ...turns.map(([how], i) => `${i + 50} ${how}`)]);
  assert.deepEqual([of(8)!.dir, of(58)!.dir, of(8)!.label, of(8)!.title, of(58)!.title, of(8)!.model, of(8)!.startedAt, of(0)!.title], [at('work', 'shop'), at('work', 'cafe'), 'Gemini CLI', 'Fix it', 'Fix it', 'gemini-made-up', now, 'Gemini CLI session']);
  assert.doesNotMatch(JSON.stringify((await seen()).found.map((s) => s.doing)), /hunter2/);
});

test('what was taken back, removed or written again counts as it is now', { skip }, async (ctx) => {
  ctx.after(clear);
  const lost = you('Fix it'), first = you('First'), answer = says('Done');
  // It takes a message back itself when the request fails; the problem is told after that, when somebody is there to see it.
  later(1, [lost, { $rewindTo: lost.id }]); later(2, [lost, { $rewindTo: lost.id }, message('error', 'hunter2')]); later(3, [first, answer, lost, { $patch: { removeIds: [lost.id] } }]);
  later(4, [you('old'), { $set: { messages: [first, answer] } }]); later(5, [first, answer, { $set: { summary: 'Fixing "the" till' } }]);
  // The same message with its tool, and then with what came of it.
  const call = uses('run_shell_command', 'scheduled', { command: 'git push' }); later(6, [first, { ...call, toolCalls: undefined }, call, { ...call, toolCalls: [{ name: 'run_shell_command', status: 'success', args: { command: 'git push' } }] }]);
  const { said, of } = await seen(); assert.deepEqual(said, ['01 idle', '02 failed', '03 idle', '04 idle', '05 idle', '06 running, Pushing the changes']); assert.equal(of(5)!.title, 'Fixing "the" till');
  const { geminiWords } = await import('./local-sessions-gemini.ts'), words = async (n: number, limit = 9) => (await geminiWords(id(n), limit)).map((s) => `${s.from}: ${s.text}`);
  assert.deepEqual([await words(1), await words(3), await words(4), await words(5, 1)], [[], ['you: First', 'agent: Done'], ['you: First', 'agent: Done'], ['agent: Done']]);
});

test('half a line or half a file is one that is being written: it is what it was', { skip }, async (ctx) => {
  ctx.after(clear); knows(at('work', 'cafe'));
  later(1, [], { text: `${lines(1, [you('Fix it'), uses('replace', 'scheduled')])}{"id":"m9","type":"gem` }); const messages = [you('Fix it'), says('Done')]; early(2, messages);
  assert.deepEqual((await seen()).said, ['01 running, Editing the files', '02 idle']);
  early(2, [], { text: whole(2, messages).slice(0, -30), minutes: 1 }); early(3, [], { text: whole(3, messages).slice(0, -30) });
  assert.deepEqual((await seen()).said, ['01 running, Editing the files', '02 idle']);
  // What comes after an end that is told like that is not known, so nobody may type by it. That ends with the line.
  const over = [you('Fix it'), message('info', 'Request cancelled.')], half = '{"id":"m9","type":"us', now = async (n: number) => { const s = (await seen()).of(n)!; return [s.status, s.unended, s.cut]; };
  later(4, [], { text: lines(4, over) }); assert.deepEqual(await now(4), ['idle', undefined, true]); later(4, [], { text: lines(4, over) + half, minutes: 1 }); assert.deepEqual(await now(4), ['idle', true, true]);
  later(4, [], { text: `${lines(4, over)}${half}er","content":"More"}\n`, minutes: 2 }); assert.deepEqual(await now(4), ['running', undefined, undefined]);
});

test('a turn that was cut off is over, and one that is quiet while Gemini CLI is open is not', { skip }, async (ctx) => {
  ctx.after(() => { clear(); ps(); });
  const { geminiIn, openIn } = await import('./local-sessions-gemini.ts');
  assert.deepEqual(geminiIn(' 12 node /opt/homebrew/bin/gemini --resume x\n 13 /usr/bin/vim gemini.md\n 14 gemini\n 15 node /x/node_modules/@google/gemini-cli/dist/index.js\n 16 node bundle/gemini.js\n 17 node server.js talk about gemini and more words gemini\n'), [12, 14, 15, 16]);
  later(1, [you('Fix it')], { minutes: 5 }); later(2, [you('Fix it'), uses('ask_user', 'scheduled')], { minutes: 5 }); later(3, [you('Fix it')], { minutes: 0 });
  // Nobody has answered yet whether it is open. Then: nowhere.
  assert.deepEqual((await seen()).said, ['01 running', '02 waiting', '03 running']);
  for (let i = 0; i < 200 && (await seen()).said[0] !== '01 idle'; i++) await new Promise((done) => setTimeout(done, 50));
  assert.deepEqual((await seen()).said, ['01 idle', '02 idle', '03 running']); assert.equal(await openIn(dir('work', 'shop')), false);
  // A process whose folder cannot be seen: half an hour ends a turn, and a question stays.
  ps('gemini'); assert.equal(await openIn(dir('work', 'far')), null); ctx.mock.timers.enable({ apis: ['Date'], now: Date.now() + 40_000 }); clocks(ctx, 40_000);
  later(4, [you('Fix it')], { minutes: 50, project: 'far' }); later(5, [you('Fix it')], { minutes: 5, project: 'far' }); later(6, [you('Fix it'), uses('ask_user', 'scheduled')], { minutes: 50, project: 'far' });
  // (What the last look found counts until the next one has its answer.)
  for (let i = 0; i < 200 && (await seen()).said[4] !== '05 running'; i++) await new Promise((done) => setTimeout(done, 50));
  assert.deepEqual((await seen()).said.slice(3), ['04 idle', '05 running', '06 waiting']);
});

test('only a process that can have a session keeps it open', async () => {
  const { openStill } = await import('./local-sessions-gemini.ts'), T0 = Date.parse(now), min = (n: number) => T0 + n * 60_000;
  const one = { id: id(1), began: min(60), at: min(90) }, p = (began: number, more: object = {}) => ({ command: 'node /opt/homebrew/bin/gemini', began: min(began), dir: '/w/shop', ...more }), open = (there: ReturnType<typeof p>[] | null, ...others: typeof one[]) => openStill(one, [one, ...others], there, '/w/shop');
  assert.deepEqual({
    none: open([]), elsewhere: open([p(59.9, { dir: '/w/cafe' })]), later: open([p(91)]), its: open([p(59.9)]), told: open([p(80, { command: `gemini --resume ${id(1)}` })]),
    // Another terminal in the folder, with a session of its own: at work in that since this one began, or not. It can have gone on to this one then.
    another: open([p(10)], { id: id(2), began: min(10.1), at: min(95) }), before: open([p(10)], { id: id(2), began: min(10.1), at: min(50) }), unknown: open([p(10)]),
    // Two that began almost at once, and one of them is gone.
    twin: open([p(60.2)], { id: id(2), began: min(60.3), at: min(95) }),
    nobody: open(null), hidden: open([p(59.9, { dir: null as unknown as string })]), ageless: open([p(NaN)]),
  }, { none: false, elsewhere: false, later: false, its: true, told: true, another: false, before: null, unknown: null, twin: false, nobody: null, hidden: null, ageless: null });
});

test('one look finds the processes of all folders, and a session that crashed is not kept by another one there', { skip: skip || (process.platform !== 'darwin' && 'the folder of a process is asked of lsof on a Mac only') }, async (ctx) => {
  const start = Date.now() + 200_000, asked = at('asked'), when = (minutes: number) => new Date(start - minutes * 60_000), count = () => readFileSync(asked, 'utf8').trim().split('\n').sort();
  ctx.after(() => { clear(); ps(); rmSync(at('bin', 'lsof')); rmSync(asked); }); ctx.mock.timers.enable({ apis: ['Date'], now: start }); clocks(ctx, 200_000);
  const quiet = (n: number, project: string, began: number, wrote: number, ...messages: unknown[]) => { const file = later(n, [], { project, text: lines(n, messages.length ? messages : [you('Fix it'), uses('run_shell_command', 'scheduled', { command: 'npm test' })]).replace(now, when(began).toISOString()) }); utimesSync(file, when(wrote), when(wrote)); };
  // [its folder, how long ago it began]. The time as `ps` prints it: "Thu Dec 24 02:00:00 2026".
  const runs = (...those: [string, number, number?][]) => {
    const rows = (of: (dir: string, began: number, parent?: number) => string) => those.map(([dir, began, parent], i) => `${4000 + i} ${of(dir, began, parent)}`).join('\n'), script = (name: string, body: string) => { writeFileSync(at('bin', name), `#!/bin/sh\necho ${name} >> '${asked}'\n${body}\n`); chmodSync(at('bin', name), 0o755); };
    script('ps', `case "$*" in *lstart*) cat <<'X'\n${rows((_, began, parent = 1) => `${parent} ` + when(began).toString().replace(/^(\w+ \w+ \d+) (\d+) ([\d:]+).*/, '$1 $3 $2'))}\nX\n;; *) cat <<'X'\n${rows(() => 'gemini')}\nX\n;; esac`);
    script('lsof', `printf '${those.map(([dir], i) => `p${4000 + i}\\nfcwd\\nn${at('work', dir)}\\n`).join('')}'`);
  };
  runs(['shop', 120], ['cafe', 10], ['yard', 200], ['dock', 200], ['quay', 200], ['gate', 200, 4006], ['gate', 200]);
  quiet(1, 'shop', 119.9, 50);                                                             // It runs one long thing, in a process of its own.
  quiet(2, 'cafe', 100, 20); quiet(3, 'cafe', 9.9, 5, you('Hi'), says('Hello'));           // It crashed, and there is a new one in the folder.
  quiet(4, 'yard', 60, 20); quiet(5, 'yard', 199.9, 2, you('Hi'), says('Hello'));          // It crashed, and an older one goes on beside it.
  quiet(6, 'dock', 60, 40); quiet(7, 'quay', 60, 10);                                      // The one that is there can have it, or not: then half an hour is the end.
  // Its question is of a window that crashed. The other window there is two processes, and the one that only started the real one has no session.
  quiet(8, 'gate', 60, 20, you('Fix it'), uses('ask_user', 'scheduled')); quiet(9, 'gate', 199.9, 2, you('Hi'), says('Hello'));
  await seen(); for (let i = 0; i < 200 && (await seen()).said[1] !== '02 idle'; i++) await new Promise((done) => setTimeout(done, 50));
  const { said, found: all } = await seen(); assert.deepEqual(said, ['01 running, Running the tests', '02 idle', '03 idle', '04 idle', '05 idle', '06 idle', '07 running, Running the tests', '08 idle', '09 idle']);
  assert.deepEqual(['02', '08', '09'].map((n) => { const s = all.find((s) => s.id.slice(6, 8) === n)!; return [s.unended, s.cut, s.shut]; }), [[true, true, true], [true, true, true], [true, undefined, undefined]]);
  assert.deepEqual(count(), ['lsof', 'ps', 'ps']);
});

test('a file that was put in the place of another is read anew, also when it is as long and as old', { skip }, async (ctx) => {
  ctx.after(clear); const then = new Date(Date.now() - 5000), put = (...messages: unknown[]) => { const file = later(1, [], { text: lines(1, messages).padEnd(4000) }); renameSync(file, `${file}.x`); writeFileSync(file, readFileSync(`${file}.x`)); rmSync(`${file}.x`); utimesSync(file, then, then); };
  put(you('Fix it')); assert.deepEqual((await seen()).said, ['01 running']);
  put(you('Fix it'), says('Done')); assert.deepEqual((await seen()).said, ['01 idle']);
});

test('two in one folder are two, a helper is nobody, and one of a folder that is not known is left out', { skip }, async (ctx) => {
  ctx.after(clear);
  later(1, [says('x')], { minutes: 1 }); later(2, [says('x')], { minutes: 2 }); later(3, [says('x')], { minutes: 3000 }); early(4, [says('x')], { folder: '/hunter2' }); early(5, [says('x')], { folder: root });
  // Helpers: in a folder below, and with their kind in a file of an earlier version. And something else that is called like a session.
  put(at('.gemini', 'tmp', 'shop', 'chats', id(1), `${id(6)}.jsonl`), lines(6, [you('x')]), 0); early(7, [], { folder: root, text: whole(7, [you('x')], { kind: 'subagent' }) }); later(8, [], { text: '{"version":9,"sessions":[]}\n' });
  const { said, of } = await seen(); assert.deepEqual([said, of(1)!.dir === of(2)!.dir, of(5)!.dir], [['01 idle', '02 idle', '05 idle'], true, root]);
  // One of an earlier version that was gone on with is in a new file. Its old one stays, and is not a second one.
  early(5, [you('x')], { folder: root, minutes: 9 }); put(join(dirname(early(5, [you('x')], { folder: root, minutes: 9 })), `session-2026-12-24T05-58-${id(5).slice(0, 8)}.jsonl`), lines(5, [you('x'), says('y')]), 0);
  assert.deepEqual((await seen()).said, ['01 idle', '02 idle', '05 idle']);
});

test('its own folder can be elsewhere, one that cannot be read is not an empty one, and reading changes nothing', { skip: skip || (process.getuid?.() === 0 && 'root reads everything') }, async (ctx) => {
  ctx.after(() => { chmodSync(at('.gemini', 'tmp', 'shop', 'chats'), 0o700); delete process.env.GEMINI_CLI_HOME; clear(); });
  const { geminiWords } = await import('./local-sessions-gemini.ts');
  later(1, [you('Fix it'), says('Done')]); knows(at('work', 'cafe')); early(2, [you('Fix it')]); const was = files();
  assert.equal((await seen()).found.length, 2); await geminiWords(id(1), 3); await geminiWords(id(2), 3); assert.deepEqual(files(), was);
  process.env.GEMINI_CLI_HOME = dir('elsewhere'); assert.deepEqual((await seen()).found, []); delete process.env.GEMINI_CLI_HOME;
  chmodSync(at('.gemini', 'tmp', 'shop', 'chats'), 0); await assert.rejects(seen);
});

test('what was said is read from both shapes, without what a tool gave or Gemini CLI put in front', { skip }, async (ctx) => {
  ctx.after(clear); knows(at('work', 'cafe'));
  const { geminiWords } = await import('./local-sessions-gemini.ts'), call = uses('replace', 'success');
  const talk = [you('Fix the till'), call, { ...call }, gave(), says('It is\nfixed.'), message('user', [{ text: 'And @door.ts hunter2 (all of it)' }], { displayContent: [{ text: 'And @door.ts' }] }), message('info', 'hunter2')];
  later(1, talk); early(2, talk);
  for (const n of [1, 2]) { const said = await geminiWords(id(n), 9); assert.deepEqual(said.map((s) => [s.from, s.text]), [['you', 'Fix the till'], ['agent', 'It is\nfixed.'], ['you', 'And @door.ts']]); assert.equal(said[0].at, now); assert.equal((await geminiWords(id(n), 2)).length, 2); }
  assert.deepEqual([await geminiWords(id(3), 9), await geminiWords('../../x', 9)], [[], []]);
});

test('one process keeps one session, and one session is kept by one process', async () => {
  const { openStill } = await import('./local-sessions-gemini.ts'), T0 = Date.parse(now), at = (seconds: number) => T0 + seconds * 1000;
  const p = (began: number, command = 'gemini') => ({ command, began: at(began), dir: '/w/shop' }), s = (n: number, began: number, wrote: number) => ({ id: id(n), began: at(began), at: at(wrote) });
  const open = (all: ReturnType<typeof s>[], ...there: ReturnType<typeof p>[]) => all.map((one) => openStill(one, all, there, '/w/shop'));
  // Two that were started a second apart, and both sessions begin after both of them.
  const twins = [s(1, 2, 90), s(2, 3, 95)]; assert.deepEqual([open(twins, p(0), p(1)), open(twins, p(1), p(0))], [[true, true], [true, true]]);
  // One of them is gone. The one that is there has one of the two for sure, and can have gone on to the one that was written after it.
  assert.deepEqual(open(twins, p(0)), [true, null]); assert.deepEqual(open([s(1, 2, 95), s(2, 3, 90)], p(0)), [true, false]);
  // The second was told which one to take up. Then the first has what is left.
  assert.deepEqual(open([s(1, 2, 90), s(3, -900, 95)], p(0), p(1, `gemini --resume ${id(3)}`)), [true, true]);
  // One that has none of its own can have gone on to any of several. (The last one that was written can have been in a window that is closed by now.)
  assert.deepEqual(open([s(4, 1000, 2000), s(5, 1500, 2500)], p(0)), [null, null]); assert.deepEqual(open([s(4, 1000, 2000), s(5, 1500, 2500)], p(0), p(-500)), [null, null]);
});

test('a process whose own session is at work or asks something has not gone on to another one', async () => {
  const { openStill } = await import('./local-sessions-gemini.ts'), T0 = Date.parse(now), at = (seconds: number) => T0 + seconds * 1000, p = { command: 'gemini', began: at(0), dir: '/w/shop' };
  // Two that ask, and one process: it has the one that began with it, which was last written before the other one began.
  const own = { id: id(1), began: at(1), at: at(50), on: true }, other = { id: id(2), began: at(1000), at: at(2000), on: true };
  assert.deepEqual([openStill(own, [own, other], [p], '/w/shop'), openStill(other, [own, other], [p], '/w/shop')], [true, false]);
  assert.equal(openStill(other, [{ ...own, on: false }, other], [p], '/w/shop'), null);
  // One that was started to go on with an earlier session, whichever that is, did not begin the one that is new. (That was in a window that is closed by now.)
  for (const told of ['--resume latest', '--resume', '-r 5', `--resume ${id(9)}`, '--session-file x.json']) {
    const old = { id: id(3), began: at(-9000), at: at(20), on: true }, short = { id: id(4), began: at(30), at: at(40), on: false };
    assert.deepEqual([openStill(old, [old, short], [{ ...p, command: `gemini ${told}` }], '/w/shop'), openStill(short, [old, short], [{ ...p, command: `gemini ${told}` }], '/w/shop')], [null, null], told);
  }
});

test('a last message that is longer than what is read is one of a turn that goes on', { skip }, async (ctx) => {
  ctx.after(clear); knows(at('work', 'cafe'));
  const long = message('info', 'hunter2 '.repeat(300_000)); later(1, [you('Fix it'), long]); early(2, [you('Fix it'), long]); later(3, [message('info', 'hunter2')]);
  assert.deepEqual((await seen()).said, ['01 running', '02 running', '03 idle']);
  // Silent for long: nothing says that it is over, and nothing that it was cut off.
  later(1, [you('Fix it'), long], { minutes: 45 }); const one = (await seen()).of(1)!; assert.deepEqual([one.status, one.unended, one.cut], ['idle', true, undefined]);
});

test('one that counts as over without an end in its file says so, and an answer in words is one only in a version that writes down its tools first', { skip }, async (ctx) => {
  ctx.after(clear); knows(at('work', 'cafe')); ps('gemini'); const call = uses('replace', 'scheduled');
  later(1, [you('Fix it')], { minutes: 45 }); later(2, [you('Fix it'), call, { ...call, toolCalls: [{ name: 'replace', status: 'success' }] }, says('Done')]); later(3, [you('Fix it'), uses('replace', 'success'), says('I will "status":"scheduled" it')]); early(4, [you('Fix it'), says('Done')]);
  later(5, [you('Fix it'), message('info', 'Request cancelled.')]); later(6, []); later(7, [you('Fix it')]);
  assert.deepEqual((await seen()).found.map((s) => [s.id.slice(6, 8), s.status, s.unended]).sort(), [['01', 'idle', true], ['02', 'idle', undefined], ['03', 'idle', true], ['04', 'idle', true], ['05', 'idle', undefined], ['06', 'idle', undefined], ['07', 'running', undefined]]);
});

test('the version of a window is told by the package that it was started from, if that was there before it', { skip }, async (ctx) => {
  const { geminiSessions, writesAhead } = await import('./local-sessions-gemini.ts');
  ctx.after(() => { clear(); ps(); rmSync(at('bin', 'lsof'), { force: true }); rmSync(at('lib'), { recursive: true }); rmSync(at('bin', 'gemini')); });
  const pack = (version: string, name = '@google/gemini-cli') => { mkdirSync(at('lib', 'gemini-cli', 'bundle'), { recursive: true }); writeFileSync(at('lib', 'gemini-cli', 'bundle', 'gemini.js'), ''); writeFileSync(at('lib', 'gemini-cli', 'package.json'), JSON.stringify({ name, version })); };
  pack('0.74.1'); symlinkSync(at('lib', 'gemini-cli', 'bundle', 'gemini.js'), at('bin', 'gemini'));
  const command = `/opt/node --no-warnings ${at('bin', 'gemini')} --yolo`, soon = Date.now() + 2000;
  const is = (version: string, began = soon, name?: string) => { pack(version, name); return writesAhead({ command, began }); };
  assert.deepEqual([is('0.74.1'), is('0.70.0'), is('1.2.0'), is('0.69.9'), is('0.74.1-nightly.2'), is('0.74.1', Date.now() - 60_000), is('0.74.1', NaN), is('0.74.1', soon, 'another')], [true, true, true, false, true, false, false, false]);
  assert.deepEqual([writesAhead({ command: 'gemini', began: soon }), writesAhead({ command: '/nowhere/gemini', began: soon })], [false, false]);
  if (process.platform !== 'darwin') return; // (The folder of a process is asked of lsof on a Mac only.)
  // An answer in words, and nothing else in the file. It is over when somebody asks right now, and in such a window.
  later(1, [you('Hi'), says('Hello')]); pack('0.74.1');
  const began = new Date(Date.parse(now) - 1000), print = (what: string) => { writeFileSync(at('bin', 'ps'), `#!/bin/sh\ncase "$*" in *lstart*) echo '4000 ${began.toString().replace(/^(\w+ \w+ \d+) (\d+) ([\d:]+).*/, '$1 $3 $2')}';; *) echo '4000 ${what}';; esac\n`); chmodSync(at('bin', 'ps'), 0o755); };
  writeFileSync(at('bin', 'lsof'), `#!/bin/sh\nprintf 'p4000\\nfcwd\\nn${at('work', 'shop')}\\n'\n`); chmodSync(at('bin', 'lsof'), 0o755); mkdirSync(at('work', 'shop'), { recursive: true });
  const unended = async (now: boolean) => (await geminiSessions(0, now)).found.find((s) => s.id === id(1))!.unended;
  print(command); // (Its package is newer than it: made just now.)
  assert.equal(await unended(true), true);
  ctx.mock.method(Date, 'parse', (() => { const parse = Date.parse.bind(Date); return (text: string) => (/^\w{3} \w{3}/.test(text) ? soon : parse(text)); })());
  later(1, [], { text: lines(1, [you('Hi'), says('Hello')]).replaceAll(now, new Date(soon).toISOString()) });
  assert.deepEqual([await unended(false), await unended(true)], [true, undefined]);
  // Of a window that was told to take up the latest one it is not known that it has this one, so its version says nothing here. Nor with another session that was used since.
  const other = later(2, [you('Hi'), says('Hello')], { minutes: -1 }); assert.equal(await unended(true), true); rmSync(other); assert.equal((await geminiSessions(0, true)).found.find((s) => s.id === id(1))!.unended, undefined);
  print(`${command} --resume latest`); assert.equal(await unended(true), true);
  print('/nowhere/gemini');
  assert.equal(await unended(true), true);
});

test('one file that cannot be read is named and leaves the others, and it is not what it was', { skip: skip || (process.getuid?.() === 0 && 'root reads everything') }, async (ctx) => {
  ctx.after(clear); const file = later(1, [you('Fix it'), says('Done')]); later(2, [you('Fix it')]); assert.deepEqual((await seen()).said, ['01 idle', '02 running']);
  writeFileSync(file, lines(1, [you('Fix it'), says('Done'), you('More')])); chmodSync(file, 0); const { said, broken } = await seen(); assert.deepEqual([said, broken], [['02 running'], [id(1)]]);
  chmodSync(file, 0o600); assert.deepEqual((await seen()).said, ['01 running', '02 running']);
});

test('a summary that the next window writes in a session is nothing that somebody did there', { skip }, async (ctx) => {
  ctx.after(clear); knows(at('work', 'cafe')); const wrote = new Date(Date.now() - 45 * 60_000).toISOString(), talk = lines(1, [you('Fix it')]), more = (o: object) => `${JSON.stringify({ $set: o })}\n`;
  later(1, [], { text: talk + more({ lastUpdated: wrote }) + more({ summary: 'hunter2', memoryScratchpad: {} }) }); const one = (await seen()).of(1)!; assert.deepEqual([one.status, one.unended, one.updatedAt], ['idle', true, Date.parse(wrote)]);
  later(2, [], { text: lines(2, [you('Fix it')]) + more({ lastUpdated: wrote }) }); assert.equal((await seen()).of(2)!.status, 'running');
});
