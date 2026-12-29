// The desktop app and an older one that is still open (desktop/copies.cjs), with programs made for the test.
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { chmodSync, constants, copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { RELEASE } from '../shared/release.ts';

interface App { pid: number | null; bundle: string | null; version: string }
const { older, holderOf, appOf, olderCopy, quit } = createRequire(import.meta.url)('../desktop/copies.cjs') as {
  older(a: string | null, b: string): boolean; holderOf(folder: string): number | null; appOf(pid: number): Promise<App | null>;
  olderCopy(of: { folder: string; port: number; version: string; serving: string | null }): Promise<App | null>; quit(pid: number, most?: number): Promise<boolean>;
};
const root = realpathSync(mkdtempSync(join(tmpdir(), 'ow-copies-'))), started: ChildProcess[] = [];
after(() => { for (const child of started) child.kill('SIGKILL'); rmSync(root, { recursive: true, force: true }); });
const here = { skip: process.platform !== 'darwin' && 'There is one copy of the app on Windows, and no app for Linux.' };

test('the version that the server says is the one of the desktop app', () => {
  for (const file of ['package.json', 'package-lock.json']) assert.equal(JSON.parse(readFileSync(new URL(`../desktop/${file}`, import.meta.url), 'utf8')).version, RELEASE, file);
  assert.ok((JSON.parse(readFileSync(new URL('../desktop/package.json', import.meta.url), 'utf8')).build.files as string[]).includes('copies.cjs'), 'the app carries this part along');
});

test('which of two versions came first', () => {
  for (const [a, b] of [['1.0.18', '1.1.0'], ['1.0.9', '1.0.10'], ['0.9', '1.0.0'], ['', '1.0.0'], [null, '1.1.0']] as const) assert.equal(older(a, b), true, `${a} before ${b}`);
  for (const [a, b] of [['1.1.0', '1.1.0'], ['1.2.0', '1.1.9'], ['2', '1.9.9'], ['1.1.0', '1.0.19']] as const) assert.equal(older(a, b), false, `${a} not before ${b}`);
});

const free = () => new Promise<number>((ok) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address() as { port: number }; s.close(() => ok(port)); }); });
/** An app of this version, open: its main program has started a second one, which serves something at a port. */
async function open(name: string, version: string, id = 'io.github.shoberman2.openworld'): Promise<{ bundle: string; main: number; server: number; port: number; ended: Promise<unknown> }> {
  const bundle = join(root, name, 'OpenWorld.app'), program = join(bundle, 'Contents/MacOS/OpenWorld'), helper = join(bundle, 'Contents/Frameworks/OpenWorld Helper.app/Contents/MacOS/OpenWorld Helper'), port = await free();
  for (const file of [program, helper]) { mkdirSync(join(file, '..'), { recursive: true }); copyFileSync(process.execPath, file, constants.COPYFILE_FICLONE); chmodSync(file, 0o755); }
  writeFileSync(join(bundle, 'Contents/Info.plist'), `<plist version="1.0"><dict>\n<key>CFBundleIdentifier</key>\n\t<string>${id}</string>\n<key>CFBundleShortVersionString</key>\n\t<string>${version}</string>\n</dict></plist>`);
  const serve = `require('node:net').createServer().listen(${port}, '127.0.0.1', () => console.log('at', process.pid)); setInterval(() => { try { process.kill(process.ppid, 0); } catch { process.exit(); } if (process.ppid === 1) process.exit(); }, 50);`;
  // (A Node that keeps a part of itself beside it, as Homebrew's does, finds that there from anywhere.)
  const env = { ...process.env, DYLD_LIBRARY_PATH: join(realpathSync(process.execPath), '../../lib') };
  const child = spawn(program, ['-e', `const c = require('node:child_process').spawn(${JSON.stringify(helper)}, ['-e', ${JSON.stringify(serve)}], { stdio: ['ignore', 'inherit', 'inherit'] }); process.on('SIGTERM', () => { c.kill(); process.exit(0); });`], { env, stdio: ['ignore', 'pipe', 'inherit'] });
  started.push(child);
  const server = await new Promise<number>((ok, no) => { child.stdout!.on('data', (d) => { const at = /at (\d+)/.exec(String(d)); if (at) ok(Number(at[1])); }); child.once('exit', () => no(new Error('the app of the test did not start'))); });
  return { bundle, main: child.pid!, server, port, ended: new Promise((ok) => child.once('exit', ok)) };
}
/** The link that says which program has the folder of the app's data. */
const heldBy = (name: string, pid: number) => { const folder = join(root, name); mkdirSync(folder, { recursive: true }); symlinkSync(`Somebodys-Mac.local-${pid}`, join(folder, 'SingletonLock')); return folder; };

test('an older app that is open is found by the folder it holds and by the port it serves at, and quits when it is asked to', here, async () => {
  const old = await open('Old Preview', '1.0.18'), folder = heldBy('data', old.main), nobody = join(root, 'empty');
  assert.equal(holderOf(folder), old.main);
  assert.deepEqual(await appOf(old.server), { pid: old.main, bundle: old.bundle, version: '1.0.18' }, 'its server is a part of it');
  const found = { pid: old.main, bundle: old.bundle, version: '1.0.18' };
  assert.deepEqual(await olderCopy({ folder, port: old.port, version: '1.1.0', serving: '' }), found);
  assert.deepEqual(await olderCopy({ folder: nobody, port: old.port, version: '1.1.0', serving: '' }), found, 'also when its folder is another one');
  // The same version, or a newer one: its window comes to the front, as it does with every app that is opened twice.
  for (const version of ['1.0.18', '1.0.2']) assert.equal(await olderCopy({ folder, port: old.port, version, serving: '1.0.18' }), null);
  // Nothing of OpenWorld is there, or one that is not older.
  assert.equal(await olderCopy({ folder: nobody, port: old.port, version: '1.1.0', serving: null }), null);
  assert.equal(await olderCopy({ folder: nobody, port: old.port, version: '1.1.0', serving: '1.1.0' }), null);
  assert.equal(await quit(old.main), true);
  await old.ended;
  assert.equal(holderOf(folder), null, 'a link that was left behind holds nothing');
});

/** A program that serves something at a port: `file` in a folder with a package of this name. */
async function serve(name: string, file: string, port: number, host = '127.0.0.1') {
  const folder = join(root, `at ${port} ${name} ${file.replaceAll('/', ' ')}`), at = join(folder, file);
  mkdirSync(join(at, '..'), { recursive: true }); writeFileSync(join(folder, 'package.json'), JSON.stringify({ name, type: 'commonjs' }));
  writeFileSync(at, `require('node:net').createServer().listen(${port}, '${host}', () => console.log('up'))`);
  const child = spawn(process.execPath, [file], { cwd: folder, stdio: ['ignore', 'pipe', 'inherit'] });
  started.push(child);
  await new Promise((ok, no) => { child.stdout!.once('data', ok); child.once('exit', () => no(new Error('the program of the test did not start'))); });
  return child;
}

test('one that was started in a terminal is its server alone, and no other app is ever taken for OpenWorld', here, async () => {
  // Another program at the same port of another kind of address does not hide it, whichever of the two is told first.
  const port = await free(), before = await serve('another', 'server/index.js', port, '::1'), server = await serve('openworld-hq', 'server/index.js', port), after_ = await free(), own = await serve('openworld-hq', 'server/index.js', after_);
  assert.deepEqual(await olderCopy({ folder: root, port, version: '1.1.0', serving: '' }), { pid: server.pid, bundle: null, version: '' });
  await serve('another', 'server/index.js', after_, '::1');
  assert.equal((await olderCopy({ folder: root, port: after_, version: '1.1.0', serving: '' }))?.pid, own.pid); assert.notEqual(before.pid, own.pid);
  const other = await open('Another', '0.1.0', 'com.example.another');
  assert.equal(await appOf(other.main), null);
  assert.equal(await olderCopy({ folder: heldBy('theirs', other.main), port, version: '1.1.0', serving: null }), null);
  other.ended.catch(() => {});
});

test('a program that only passes the port on is never the one to quit', here, async () => {
  // Say `ssh -L 4317:…` to another computer: an old OpenWorld answers there, and what holds the port here is ssh.
  const nobody = { pid: null, bundle: null, version: '1.0.18' }, look = (port: number) => olderCopy({ folder: root, port, version: '1.1.0', serving: '1.0.18' });
  for (const [name, file] of [['someones-tunnel', 'server/index.js'], ['openworld-hq', 'pass-on.js'], ['openworld-hq', 'server/index-old.js']]) { const port = await free(); await serve(name, file, port); assert.deepEqual(await look(port), nobody, `${name} ${file}`); }
  const app = await open('Tunnels', '3.0.0', 'com.example.tunnels');
  assert.deepEqual(await look(app.port), nobody);
  assert.deepEqual(await look(await free()), nobody, 'nor when nobody can tell who it is');
});

test('it looks again before it quits the one that you were asked about, and nothing is quit that you were not asked about', async () => {
  // (The function of the app itself, from its main.cjs, with everything around it made up. Each look finds the next one of these.)
  const its = /^async function roomForThis\(\) \{\n[\s\S]*?^\}$/m.exec(readFileSync(new URL('../desktop/main.cjs', import.meta.url), 'utf8'))![0], names = ['PORT', 'probe', 'olderCopy', 'older', 'quit', 'app', 'dialog', 'path', 'os'];
  const room = async (finds: (App | null)[], picks: number[]) => {
    const did: string[] = [], left = [...finds];
    const run = new Function(...names, `let beside = false; ${its} return roomForThis().then((go) => ({ go, beside }));`) as (...with_: unknown[]) => Promise<{ go: boolean; beside: boolean }>;
    const { go, beside } = await run(4317, async () => (left[0] ? 'openworld' : 'free'), async () => left.shift() ?? null, older, async (pid: number) => { did.push(`quit ${pid}`); return true; },
      { getPath: () => '/tmp', getVersion: () => '1.1.0', whenReady: async () => { /* It is. */ } }, { showMessageBoxSync: (o: { buttons: string[] }) => { did.push(`asks ${o.buttons[0]}`); return picks.shift() ?? 1; }, showErrorBox: (title: string) => { did.push(title); } }, { dirname: () => '/Applications' }, { homedir: () => '/Users/sam' });
    return [go, beside, ...did];
  };
  const old = (pid: number | null): App => ({ pid, bundle: pid ? '/Applications/OpenWorld.app' : null, version: '1.0.18' });
  assert.deepEqual(await room([null], []), [true, false]);
  assert.deepEqual(await room([old(5), old(5), null], [0]), [true, false, 'asks Quit the old one', 'quit 5']);
  assert.deepEqual(await room([old(5)], [1]), [false, false, 'asks Quit the old one'], 'you said no');
  // It ended while you read that: whatever has its number by now is some other program. And another one can be there instead: you are asked about that.
  assert.deepEqual(await room([old(5), null, null], [0]), [true, false, 'asks Quit the old one']);
  assert.deepEqual(await room([old(5), old(7), old(7), old(7), null], [0, 0]), [true, false, 'asks Quit the old one', 'asks Quit the old one', 'quit 7']);
  assert.deepEqual(await room([old(5), old(7), old(7)], [0, 1]), [false, false, 'asks Quit the old one', 'asks Quit the old one']);
  // One that cannot be quit from here: this one opens beside it, or not at all.
  assert.deepEqual([await room([old(null)], [0]), await room([old(null)], [1])], [[true, true, 'asks Open beside it'], [false, false, 'asks Open beside it']]);
});

test('one that does not quit is not forced to', here, async () => {
  const child = spawn(process.execPath, ['-e', `process.on('SIGTERM', () => {}); setInterval(() => {}, 1000); console.log('up')`], { stdio: ['ignore', 'pipe', 'inherit'] });
  started.push(child);
  await new Promise((ok) => child.stdout!.once('data', ok));
  assert.equal(await quit(child.pid!, 600), false);
  assert.equal(child.exitCode, null);
  assert.equal(child.signalCode, null);
});
