// How a store of another app is opened: whatever state it is in, nothing of it is different afterwards.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs, { appendFileSync, constants, copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, truncateSync, utimesSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import test, { type TestContext } from 'node:test';
import { inStoreAt, isIn, readStore, type Sqlite } from './app-stores.ts';

const sqlite = await import('node:sqlite').catch(() => null), skip = sqlite ? false : 'this Node has no SQLite';
function home(ctx: TestContext) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'openworld-stores-'))), file = join(root, 'a store #1?.db'), open: DatabaseSync[] = [];
  ctx.after(() => { for (const db of open) try { db.close(); } catch { /* Closed. */ } rmSync(root, { recursive: true, force: true }); });
  const make = (mode: 'wal' | 'delete', path = file) => { const db = new sqlite!.DatabaseSync(path); open.push(db); db.exec(`PRAGMA journal_mode = ${mode}; CREATE TABLE t (a TEXT); INSERT INTO t VALUES ('one')`); return db; };
  /** Every file that is there, with what is in it and when it was written. (Readers have a place of their own in "-shm".) */
  const look = () => readdirSync(root).sort().map((f) => (f.endsWith('-shm') ? f : `${f} ${statSync(join(root, f)).mtimeMs} ${createHash('sha256').update(readFileSync(join(root, f))).digest('hex')}`));
  return { root, file, make, look };
}
const all = (db: DatabaseSync) => (db.prepare('SELECT a FROM t').all() as { a: string }[]).map((r) => r.a).join();

test('a store is read as it stands, and its folder is afterwards as it was before', { skip }, async (ctx) => {
  for (const mode of ['wal', 'delete'] as const) {
    const h = home(ctx), db = h.make(mode);
    // While its app has it open, with changes that are only in the file beside it.
    let before = h.look(); assert.equal(before.length, mode === 'wal' ? 3 : 1);
    assert.equal(await inStoreAt(h.file, all), 'one'); assert.deepEqual(h.look(), before, mode);
    // After it was closed: nothing is beside it, and nothing is made there.
    db.close(); before = h.look(); assert.equal(before.length, 1);
    assert.equal(await inStoreAt(h.file, all), 'one'); assert.deepEqual(h.look(), before, mode);
    // An empty file for changes has none in it. (An app leaves one behind when it is killed, and has one before it writes.)
    writeFileSync(`${h.file}-wal`, ''); before = h.look();
    assert.equal(await inStoreAt(h.file, all), 'one'); assert.deepEqual(h.look(), before, mode);
  }
  assert.equal(await inStoreAt(join(tmpdir(), 'no such store.db'), all), null);
});

test('what is put aside while a long list is sorted stays in memory, however the store is opened', { skip }, async (ctx) => {
  const h = home(ctx), db = h.make('wal'), where = (read: DatabaseSync) => read.prepare('PRAGMA temp_store').get()!.temp_store;
  assert.equal(await inStoreAt(h.file, where), 2);
  db.close(); assert.equal(await inStoreAt(h.file, where), 2);
});

test('a store behind a link has its changes beside itself, and not beside the link', { skip: skip || (process.platform === 'win32' && 'a link wants more rights there') }, async (ctx) => {
  const h = home(ctx), link = join(h.root, 'link.db'); h.make('wal'); symlinkSync(h.file, link);
  const before = h.look(); assert.equal(await inStoreAt(link, all), 'one'); assert.deepEqual(h.look(), before);
});

test('its app never has to wait: a store without a log is not locked while it is read', { skip }, async (ctx) => {
  const h = home(ctx), db = h.make('delete');
  db.exec('PRAGMA busy_timeout = 0');
  // It writes in the middle of the reading. What was read then does not count, and it is read once more.
  let looks = 0; assert.equal(await inStoreAt(h.file, (read) => { const found = all(read); if (!looks++) db.exec("INSERT INTO t VALUES ('two')"); return found; }), 'one,two'); assert.equal(looks, 2);
  // It holds the store for itself and has changed nothing yet.
  db.exec('BEGIN EXCLUSIVE'); assert.equal(await inStoreAt(h.file, all), 'one,two'); db.exec('COMMIT');
  // It writes each time.
  looks = 0; await assert.rejects(inStoreAt(h.file, (read) => { const found = all(read); db.exec(`INSERT INTO t VALUES ('more ${looks++}')`); return found; }), /being written/); assert.equal(looks, 2);
});

test('what is wrong with a store counts only when it stayed the same', { skip }, async (ctx) => {
  const h = home(ctx); h.make('delete').close();
  let looks = 0; await assert.rejects(inStoreAt(h.file, () => { looks++; throw new Error('not as it is known'); }), /not as it is known/); assert.equal(looks, 1);
  looks = 0; assert.equal(await inStoreAt(h.file, (db) => { if (!looks++) { utimesSync(h.file, new Date(), new Date(Date.now() - 5000)); throw new Error('half a page'); } return all(db); }), 'one');
  // In the middle of a change, or cut off in the middle of one. A journal that is done with can stay there, with a 0 in front.
  writeFileSync(`${h.file}-journal`, '\u00d9half'); await assert.rejects(inStoreAt(h.file, all), /being written/);
  writeFileSync(`${h.file}-journal`, '\0'.repeat(28)); assert.equal(await inStoreAt(h.file, all), 'one');
  writeFileSync(h.file, 'this is no store'.repeat(100)); await assert.rejects(inStoreAt(h.file, all));
});

test('a Node that takes no address is given a copy', { skip }, async (ctx) => {
  const h = home(ctx), db = h.make('delete'), asked: string[] = [];
  const older = { DatabaseSync: function (path: string, how: object) { asked.push(path); if (path.startsWith('file:')) throw new Error('unable to open database file'); return new sqlite!.DatabaseSync(path, how); } } as unknown as Sqlite;
  assert.equal(readStore(older, h.file, all), 'one'); assert.deepEqual(asked.map((p) => (p.startsWith('file:') ? 'address' : p === h.file ? 'itself' : 'copy')), ['address', 'copy']); db.close();
});

test('no store of another app is opened anywhere else', () => {
  const here = import.meta.dirname, files = readdirSync(here).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts') && f !== 'app-stores.ts');
  assert.deepEqual(files.filter((f) => /new (?:\w+!?\.)?DatabaseSync\(|import\('node:sqlite'\)/.test(readFileSync(join(here, f), 'utf8'))), []);
});

test('a file that a store names counts only in the folders of its app, whatever leads there', { skip: process.platform === 'win32' && 'a link wants more rights there' }, (ctx) => {
  const { root } = home(ctx), at = (...p: string[]) => join(root, ...p); mkdirSync(at('app', 'sessions', 'a'), { recursive: true }); mkdirSync(at('app', 'sessions-not'));
  for (const file of [at('app', 'sessions', 'a', 'x.jsonl'), at('app', 'sessions-not', 'x.jsonl'), at('x.jsonl')]) appendFileSync(file, '{}');
  symlinkSync(at('x.jsonl'), at('app', 'sessions', 'out.jsonl')); symlinkSync(at('app', 'sessions'), at('linked'));
  const inside = (...p: string[]) => isIn(at(...p), [at('nowhere'), at('app', 'sessions')]);
  assert.deepEqual([inside('app', 'sessions', 'a', 'x.jsonl'), inside('linked', 'a', 'x.jsonl'), isIn(at('app', 'sessions', 'a', 'x.jsonl'), [at('linked')])], [true, true, true]);
  assert.deepEqual([inside('app', 'sessions-not', 'x.jsonl'), inside('x.jsonl'), inside('app', 'sessions', 'out.jsonl'), inside('app', 'sessions', '..', '..', 'x.jsonl'), inside('app', 'sessions', 'a'), inside('app', 'sessions', 'gone.jsonl'), isIn('', [root])], [false, false, false, false, false, false, false]);
});

/** A store with its changes beside it and nothing that says that somebody has it open, as a crash leaves it. In a folder of its own, with one for what is put away for a while. */
function leftOpen(ctx: TestContext) {
  const h = home(ctx), left = join(h.root, 'left'), temp = join(h.root, 'temp'), store = join(left, 'a.db'), was = process.env.TMPDIR; mkdirSync(left); mkdirSync(temp); h.make('wal');
  for (const end of ['', '-wal']) copyFileSync(h.file + end, store + end);
  process.env.TMPDIR = temp; ctx.after(() => { if (was === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = was; });
  return { ...h, store, temp, there: () => readdirSync(left).sort().map((f) => `${f} ${statSync(join(left, f)).mtimeMs} ${createHash('sha256').update(readFileSync(join(left, f))).digest('hex')}`) };
}
const noTemp = process.platform === 'win32' && 'the place for such files has another name there';

test('a store that was left open by a crash is read from a copy, with its latest changes, and gets no file beside it', { skip: skip || noTemp }, async (ctx) => {
  const h = leftOpen(ctx), before = h.there(); let during: [string, number][] = [];
  const look = (db: DatabaseSync) => { during = readdirSync(h.temp).map((f) => [f.replace(/-[^-]*$/, ''), statSync(join(h.temp, f)).mode & 0o777]); return all(db); };
  assert.equal(await inStoreAt(h.store, look), 'one'); assert.deepEqual(during, [['openworld-store', 0o700]]); assert.deepEqual([h.there(), readdirSync(h.temp)], [before, []]);
  // Also when what is in there is not as it is known.
  await assert.rejects(inStoreAt(h.store, () => { throw new Error('not as it is known'); }), /not as it is known/); assert.deepEqual([h.there(), readdirSync(h.temp)], [before, []]);
});

test('where a Node takes no address, a store is copied too, and one that is too large for that is opened the usual way or not at all', { skip: skip || noTemp }, async (ctx) => {
  const h = leftOpen(ctx), asked: string[] = [], older = { DatabaseSync: function (path: string, how: object) { asked.push(path); if (path.startsWith('file:')) throw new Error('unable to open database file'); return new sqlite!.DatabaseSync(path, how); } } as unknown as Sqlite;
  const quiet = join(h.root, 'quiet.db'); h.make('delete', quiet).close(); const where = () => asked.splice(0).map((p) => (p.startsWith('file:') ? 'address' : p === quiet ? 'itself' : p.startsWith(realpathSync(h.temp)) || p.startsWith(h.temp) ? 'copy' : p));
  assert.equal(readStore(older, quiet, all), 'one'); assert.deepEqual([where(), readdirSync(h.temp)], [['address', 'copy'], []]);
  // A disk that cannot copy for nothing.
  const real = fs.copyFileSync; ctx.after(() => { fs.copyFileSync = real; syncBuiltinESMExports(); }); let forced = 0;
  fs.copyFileSync = ((from: string, to: string, how: number) => { if (how === constants.COPYFILE_FICLONE_FORCE) { forced++; throw Object.assign(new Error('not here'), { code: 'ENOTSUP' }); } real(from, to, how); }) as typeof real; syncBuiltinESMExports();
  for (const file of [quiet, h.store]) truncateSync(file, 65_000_000);
  assert.equal(readStore(older, quiet, all), 'one'); assert.deepEqual([where(), forced], [['address', 'itself'], 1]);
  assert.throws(() => readStore(sqlite!, h.store, all), /too large to be copied/); assert.deepEqual([readdirSync(h.temp), readdirSync(join(h.root, 'left')).sort()], [[], ['a.db', 'a.db-wal']]);
});
