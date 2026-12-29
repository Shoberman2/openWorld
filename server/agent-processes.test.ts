import assert from 'node:assert/strict';
import { chmodSync, closeSync, mkdtempSync, openSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { AGENT_CLIS, type AgentCli } from './agent-clis.ts';
import { agentsRunning, atWork, filesOpenIn, hostOf, lastWrote, programsIn, sessionsIn, wordsOf, type AgentProcess } from './agent-processes.ts';

// As `ps -axo pid=,ppid=,tty=,lstart=,comm=` writes it on a Mac.
const PS = `    1     0 ??       Tue Dec 22 15:29:38 2026     /sbin/launchd
  820     1 ??       Tue Dec 22 16:23:01 2026     /System/Applications/Utilities/Terminal.app/Contents/MacOS/Terminal
  900   820 ttys001  Thu Dec  3 09:00:00 2026     login
  901   900 ttys001  Thu Dec  3 09:00:01 2026     -zsh
  902   901 ttys001  Thu Dec  3 09:00:02 2026     /Users/me/.local/bin/claude
  903   902 ??       Thu Dec  3 09:00:03 2026     /Users/me/.local/share/claude/claude.app/Contents/MacOS/claude
 1000     1 ??       Tue Dec 22 16:23:01 2026     /Applications/Visual Studio Code.app/Contents/MacOS/Electron
 1001  1000 ??       Tue Dec 22 16:23:02 2026     /Applications/Visual Studio Code.app/Contents/Frameworks/Code Helper (Plugin).app/Contents/MacOS/Code Helper (Plugin)
 1002  1001 ttys004  Tue Dec 22 16:24:00 2026     /bin/zsh
 1003  1002 ttys004  Tue Dec 22 16:24:01 2026     node
 1100     1 ??       Tue Dec 22 16:23:01 2026     /Users/me/Library/Application Support/iTerm2/iTermServer-3.6.2
 1101  1100 ttys005  Tue Dec 22 16:24:00 2026     -zsh
 1200     1 ??       Tue Dec 22 16:23:01 2026     tmux
 1201  1200 ttys006  Tue Dec 22 16:24:00 2026     -zsh
 1300     1 ??       Tue Dec 22 16:23:01 2026     /Applications/Conductor.app/Contents/MacOS/Conductor
 1301  1300 ??       Tue Dec 22 16:24:00 2026     /Users/me/.local/bin/claude
 1400     1 ??       Tue Dec 22 16:24:00 2026     /usr/sbin/sshd
 1401  1400 ttys009  Tue Dec 22 16:24:00 2026     -zsh
not a row at all
 1500     1 ttys010  Thu Foo 99 99:99:99 2026     -zsh
`;

test('the list of programs is read as a Mac writes it', () => {
  const all = programsIn(PS);
  assert.equal(all.size, 18);
  assert.deepEqual(all.get(902), { pid: 902, ppid: 901, tty: 'ttys001', began: new Date(2026, 11, 3, 9, 0, 2).getTime(), path: '/Users/me/.local/bin/claude' });
  assert.equal(all.get(820)!.tty, null);
  assert.equal(all.get(1001)!.path, '/Applications/Visual Studio Code.app/Contents/Frameworks/Code Helper (Plugin).app/Contents/MacOS/Code Helper (Plugin)');
});

test('the app around a program is the one it was started in', () => {
  const all = programsIn(PS), of = (pid: number) => hostOf(pid, all);
  assert.deepEqual(of(902), { name: 'Terminal', kind: 'terminal', app: '/System/Applications/Utilities/Terminal.app' });
  assert.deepEqual(of(1003), { name: 'VS Code', kind: 'editor', app: '/Applications/Visual Studio Code.app' });
  assert.deepEqual(of(1101), { name: 'iTerm2', kind: 'terminal' });
  assert.deepEqual(of(1201), { name: 'tmux', kind: 'tmux' });
  assert.deepEqual(of(1301), { name: 'Conductor', kind: 'app', app: '/Applications/Conductor.app' });
  // Over the network there is no window here, and nobody asked for is nobody.
  assert.equal(of(1401), null);
  assert.equal(of(4242), null);
  // Two that say they started each other do not hold it up.
  all.set(1, { ...all.get(1)!, pid: 77, ppid: 78 }).set(77, { pid: 77, ppid: 78, tty: null, began: 0, path: 'a' }).set(78, { pid: 78, ppid: 77, tty: null, began: 0, path: 'b' });
  assert.equal(of(77), null);
});

test('a command line is cut into the program and its first words, also when its path has spaces', () => {
  assert.deepEqual(wordsOf('/Applications/My App.app/Contents/MacOS/x --one two', '/Applications/My App.app/Contents/MacOS/x'), ['/Applications/My App.app/Contents/MacOS/x', '--one', 'two']);
  assert.deepEqual(wordsOf('node /usr/local/bin/gemini -p hi', '/usr/local/bin/node'), ['/usr/local/bin/node', '/usr/local/bin/gemini', '-p', 'hi']);
  assert.deepEqual(wordsOf('claude', '/Users/me/.local/bin/claude'), ['/Users/me/.local/bin/claude']);
  // What tells that it is a server is behind all of its settings.
  assert.ok(wordsOf(`codex ${'-c a=b '.repeat(20)}app-server`, '/x/codex').includes('app-server'));
});

test('an agent and the small program that started it are one, and what an agent starts is its work', () => {
  const cli = (id: string) => AGENT_CLIS.find((c) => c.id === id)!;
  // pid, the one it was started by, terminal, seconds after the first, and which agent it is. null: an agent, but no session (a server).
  const rows: [number, number, string | null, number, AgentCli | null | undefined][] = [
    [10, 1, 'ttys001', 0, undefined], [11, 10, 'ttys001', 1, cli('copilot')], [12, 11, 'ttys001', 2, cli('copilot')],
    // It runs a check that starts another agent, and much later itself once more.
    [13, 12, 'ttys001', 3, undefined], [14, 13, 'ttys001', 4, cli('crush')], [15, 12, 'ttys001', 600, cli('copilot')],
    // One that another app runs without a window, and an agent that this one starts in a terminal of its own.
    [20, 1, null, 0, null], [21, 20, 'ttys002', 9, cli('goose')],
    [30, 1, 'ttys003', 0, undefined], [31, 30, 'ttys003', 5, cli('claude')], [32, 30, 'ttys003', 6, cli('codex')],
  ];
  const all = new Map(rows.map(([pid, ppid, tty, at]) => [pid, { pid, ppid, tty, began: at * 1000, path: 'x' }]));
  const found = sessionsIn(new Map(rows.flatMap(([pid, , , , of]) => (of === undefined ? [] : [[pid, of] as const]))), all);
  assert.deepEqual(found.map(({ of, cli, pids }) => [of.pid, cli.id, pids]), [[12, 'copilot', [12, 11]], [31, 'claude', [31]], [32, 'codex', [32]]]);
});

test('one that writes to its terminal from look to look is at work, and one keystroke is not that', () => {
  const p = (wroteAt: number): AgentProcess => ({ pid: 5, pids: [5], ids: [], began: 1, cli: { id: 'x', name: 'X', bins: ['x'] }, dir: '/x', tty: 'ttys001', host: null, wroteAt });
  let now = 1_000_000;
  const look = (ago: number) => atWork(p(now - ago), now, now);
  assert.equal(look(100), false);
  now += 4500; assert.equal(look(9000), false);
  now += 4500; assert.equal(look(200), false);
  now += 4500; assert.equal(look(300), true);
  // Asked again at once, it says the same.
  now += 200; assert.equal(look(500), true);
  now += 4500; assert.equal(look(4000), false);
  // A long time without a look: what was seen before that does not count.
  now += 4500; look(100); now += 60_000; assert.equal(look(100), false);
  // The clock was set back since: a time that is far ahead says nothing, however often it is seen. Some seconds are no matter.
  now += 60_000; for (let i = 0; i < 4; i++, now += 4500) assert.equal(look(-3_600_000), false);
  assert.deepEqual([lastWrote(p(now + 3_600_000), now), lastWrote(p(now + 4000), now)], [0, now + 4000]);
});

test('two who ask at the same moment what runs now get one answer, and one who asks later gets a new one', { skip: process.platform === 'win32' && 'there is no such list' }, async (ctx) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'openworld-ps-'))), path = process.env.PATH; ctx.after(() => { process.env.PATH = path; rmSync(root, { recursive: true, force: true }); });
  writeFileSync(join(root, 'ps'), `#!/bin/sh\necho x >> '${join(root, 'asked')}'\nsleep 0.2\necho '1 0 ?? Tue Dec 22 15:29:38 2026 /sbin/launchd'\n`); chmodSync(join(root, 'ps'), 0o755); process.env.PATH = `${root}${delimiter}${path}`;
  let later = 0; const real = performance.now.bind(performance); ctx.mock.method(performance, 'now', () => real() + later);
  const one = agentsRunning(true), two = agentsRunning(true); assert.equal(one, two);
  // It began too long ago to say how it is now, also while it has no answer yet. And one that has its answer is not of now.
  later = 260; const three = agentsRunning(true); assert.notEqual(three, one); await Promise.all([one, three]); assert.notEqual(agentsRunning(true), three); await agentsRunning();
  // What was asked for the list a moment before is not shared with somebody who wants to know it now.
  later += 10_000; const list = agentsRunning(), now = agentsRunning(true); assert.notEqual(now, list); await Promise.all([list, now]);
  assert.equal(readFileSync(join(root, 'asked'), 'utf8').trim().split('\n').length, 5);
});

test('the files that a program has open are told by the system, and nothing is known when one of them is gone', { skip: process.platform === 'win32' && 'nobody says it there' }, async (ctx) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'openworld-open-'))), file = join(root, 'store.db'), fd = openSync(file, 'w'); ctx.after(() => rmSync(root, { recursive: true, force: true }));
  assert.ok((await filesOpenIn([process.pid]))!.includes(file)); closeSync(fd); assert.ok(!(await filesOpenIn([process.pid]))!.includes(file));
  assert.deepEqual([await filesOpenIn([process.pid, 2 ** 30]), await filesOpenIn([])], [null, null]);
});
