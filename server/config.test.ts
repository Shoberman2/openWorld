// What OpenWorld saves for you is there whole, or as it was.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs, { chmodSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { writeWhole } from './config.ts';

const place = (t: TestContext) => {
  const dir = mkdtempSync(join(tmpdir(), 'ow-whole-')), at = (name: string) => join(dir, name);
  t.after(() => { chmodSync(dir, 0o700); rmSync(dir, { recursive: true, force: true }); });
  return { dir, at, read: (name: string) => readFileSync(at(name), 'utf8'), mode: (name: string) => statSync(at(name)).mode & 0o777 };
};

test('a file is written whole, goes where a link leads to, and stays as private as it was', (t) => {
  const { dir, at, read, mode } = place(t);
  writeWhole(at('new.json'), 'one', { mode: 0o600, safe: true });
  assert.deepEqual([read('new.json'), readdirSync(dir)], ['one', ['new.json']], 'and nothing is left beside it');
  if (process.platform === 'win32') return;
  assert.equal(mode('new.json'), 0o600);
  chmodSync(at('new.json'), 0o640);
  writeWhole(at('new.json'), 'two');
  assert.equal(mode('new.json'), 0o640);
  writeWhole(at('new.json'), 'three', { mode: 0o600 });
  assert.equal(mode('new.json'), 0o600);
  for (const [link, to] of [['link.json', 'new.json'], ['early.json', 'later.json']]) {
    symlinkSync(to, at(link));
    writeWhole(at(link), link);
    assert.deepEqual([lstatSync(at(link)).isSymbolicLink(), read(to)], [true, link]);
  }
  // Nothing can be made in this folder: what is there is written over.
  writeFileSync(at('old.json'), 'was');
  chmodSync(dir, 0o500);
  writeWhole(at('old.json'), 'five');
  assert.equal(read('old.json'), 'five');
  // One that everybody could read is private before the keys go in.
  const write = fs.writeFileSync, modes: number[] = [];
  t.after(() => { fs.writeFileSync = write; syncBuiltinESMExports(); });
  chmodSync(at('old.json'), 0o644);
  fs.writeFileSync = ((path: string, ...more: [string]) => { if (path.endsWith('old.json')) modes.push(statSync(path).mode & 0o777); write(path, ...more); }) as typeof write;
  syncBuiltinESMExports();
  writeWhole(at('old.json'), 'keys', { mode: 0o600 });
  assert.deepEqual([modes, read('old.json')], [[0o600], 'keys']);
});

test('what cannot be saved leaves the old one as it is', (t) => {
  const { dir, at, read } = place(t);
  writeFileSync(at('keys.json'), 'mine');
  // (A name with a folder in the way stands for a disk that fails.)
  spawnSync('mkdir', [at(`keys.json.${process.pid}.new`)]);
  assert.throws(() => writeWhole(at('keys.json'), 'half'));
  assert.equal(read('keys.json'), 'mine');
  assert.ok(readdirSync(dir).includes('keys.json'));
});

/** OpenWorld is started with this folder as its own, and saves this. */
const start = (home: string, patch: object) => spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', `const { writeConfig } = await import(${JSON.stringify(new URL('./config.ts', import.meta.url).href)}); writeConfig(${JSON.stringify(patch)});`], { env: { ...process.env, OPENWORLD_HOME: home }, encoding: 'utf8' });

test('a mistake in config.json costs nobody a key, and what a stopped program left is cleared away', (t) => {
  const { dir, at, read, mode } = place(t), broken = '{ "token": "a", }', change = (patch: object) => start(dir, patch);
  writeFileSync(at('config.json'), broken);
  writeFileSync(at('config.json.123.new'), broken);
  utimesSync(at('config.json.123.new'), 1, 1);
  writeFileSync(at('config.json.124.new'), 'right now');
  writeFileSync(at('notes.2.new'), 'somebody’s own');
  utimesSync(at('notes.2.new'), 1, 1);
  assert.match(change({ hidePrivate: true }).stderr, /has a mistake in it/);
  const kept = readdirSync(dir).filter((name) => name.endsWith('.unread'));
  assert.deepEqual([JSON.parse(read('config.json')), kept.length, read(kept[0]), readdirSync(dir).filter((name) => name.endsWith('.new'))], [{ hidePrivate: true }, 1, broken, ['config.json.124.new', 'notes.2.new']]);
  if (process.platform !== 'win32') assert.deepEqual([mode('config.json'), mode(kept[0])], [0o600, 0o600]);
  // One without a mistake keeps all it has.
  assert.equal(change({ showShowcase: true }).stderr, '');
  assert.deepEqual(JSON.parse(read('config.json')), { hidePrivate: true, showShowcase: true });
});

test('a folder that is a link itself, or that may not be listed, is as good as any other', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, (t) => {
  const { dir, at, read } = place(t);
  // ~/.openworld leads to dots/home, and config.json in it to dots/keys, where there is nothing yet.
  for (const name of ['dots', 'dots/home', 'dots/keys', 'keys']) mkdirSync(at(name));
  symlinkSync('dots/home', at('mine')); symlinkSync('../keys/ow', at('dots/home/config.json'));
  assert.equal(start(at('mine'), { token: 'a' }).stderr, '');
  assert.deepEqual([JSON.parse(read('dots/keys/ow')), readdirSync(at('keys')), lstatSync(at('dots/home/config.json')).isSymbolicLink()], [{ token: 'a' }, [], true]);
  // What a stopped program left lies beside it, there too.
  for (const name of ['ow.123.new', 'other.123.new']) { writeFileSync(at(`dots/keys/${name}`), 'x'); utimesSync(at(`dots/keys/${name}`), 1, 1); }
  chmodSync(at('dots/home'), 0o300);
  const is = start(at('mine'), { hidePrivate: true });
  chmodSync(at('dots/home'), 0o700);
  // One that leads to another name right beside it.
  writeFileSync(at('here'), '{}'); symlinkSync('here', at('config.json'));
  writeFileSync(at('here.123.new'), 'x'); utimesSync(at('here.123.new'), 1, 1);
  assert.equal(start(dir, { token: 'b' }).stderr, '');
  assert.deepEqual([JSON.parse(read('here')), readdirSync(dir).filter((name) => name.startsWith('here'))], [{ token: 'b' }, ['here']]);
  assert.deepEqual([is.stderr, is.status, JSON.parse(read('dots/keys/ow')), readdirSync(at('dots/keys')).sort()], ['', 0, { token: 'a', hidePrivate: true }, ['other.123.new', 'ow']]);
});
