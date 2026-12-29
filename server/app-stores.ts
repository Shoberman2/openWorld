// The stores of other apps: the SQLite files they keep their sessions in. Every one is opened here and nowhere else, and nothing
// of it may be changed by that. Opened the usual way, even only to be read, SQLite does change something:
//   a store that keeps its latest changes in a file beside it ("-wal") gets that file and a second one ("-shm") when its app
//   has closed it, and they stay there
//   any other store is locked while it is read, and its app has to wait with what it wants to write
// So one is only opened that way while both files are beside it, where a reader is in nobody's way and makes no new file. Else:
//   without changes beside it, as a file that does not change ("immutable"), which takes no lock and makes no file
//   with changes and no "-shm" nobody has it open: its app crashed, or it was copied here like that. Opened as it is it would get that
//   file, and as one that does not change the latest changes would be missing. So a copy of both is read, in a folder of our own that
//   is there only for as long as that takes. The same where this Node or this disk cannot open one as a file that does not change.
// What was read in one of these ways counts when nothing there really did change meanwhile.
//
// The usual way is SQLite's own for a second reader, and it is only read then: its app is not held up, and "-shm" is an index that
// whoever opens the store makes anew, also after a crash. A read takes milliseconds, so it is done right here and in no thread of its own.
import { closeSync, constants as FS, copyFileSync, mkdtempSync, openSync, readSync, realpathSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { lookAt, READ, stampOf } from './last-lines.ts';

export type Sqlite = typeof import('node:sqlite');
/** null: this Node has no SQLite. (Older ones want a flag for it.) */
export const sqliteHere = (): Promise<Sqlite | null> => import('node:sqlite').catch(() => null);

const HOW = { readOnly: true, allowExtension: false };
/** Whether there are changes in the file beside it. (An app that is open and has written nothing yet has an empty one there.) */
const changesBeside = (store: string) => !!lookAt(`${store}-wal`)?.size;
/** Whether a change is being put into the store itself right now, or was cut off in the middle of that. SQLite goes by the same byte of the journal: a 0 is one that is done with, or not begun. */
function halfWritten(store: string): boolean {
  if (!lookAt(`${store}-journal`)?.size) return false;
  try { const fd = openSync(`${store}-journal`, READ), byte = Buffer.alloc(1); try { return readSync(fd, byte, 0, 1, 0) === 1 && byte[0] !== 0; } finally { closeSync(fd); } } catch { return true; }
}
function asked<T>(db: DatabaseSync, look: (db: DatabaseSync) => T): T {
  // (What SQLite puts aside while it sorts a list stays in memory. More than 2 MB of it go to a file on the disk otherwise, and a look every few seconds wrote gigabytes in a night.)
  try { db.exec('PRAGMA busy_timeout = 200; PRAGMA temp_store = MEMORY;'); return look(db); } finally { db.close(); }
}

/** No more than this is copied, where the disk cannot do that for nothing (as those of a Mac can, and some of Linux). */
const COPIES = 64_000_000;
/** A copy of a store, with the changes beside it, in a folder of our own that nobody else may look into. null: it is too large for that. */
function copyOf(store: string): string | null {
  const files = ['', '-wal'].filter((end) => lookAt(store + end)), size = files.reduce((sum, end) => sum + lookAt(store + end)!.size, 0), dir = mkdtempSync(join(tmpdir(), 'openworld-store-'));
  try { for (const end of files) copyFileSync(store + end, join(dir, `store.db${end}`), size > COPIES ? FS.COPYFILE_FICLONE_FORCE : FS.COPYFILE_FICLONE); return dir; }
  catch (e) { rmSync(dir, { recursive: true, force: true }); if (size > COPIES) return null; throw e; }
}
/** What a store and the changes beside it look like from outside. What was found in it counts for as long as this stays the same. '': it is not there. */
export function storeStamp(file: string): string {
  try { const store = realpathSync(file); return `${stampOf(store)} ${stampOf(`${store}-wal`)}`; } catch { return ''; }
}
/**
 * Something out of a store of another app. `look` can be called twice, so it only reads and gives back what it found. It fails
 * when the store is not there, cannot be read, or was written both times.
 */
export function readStore<T>(sqlite: Sqlite, file: string, look: (db: DatabaseSync) => T): T {
  // (The files beside it are beside the store itself, wherever a link to it is.)
  const store = realpathSync(file), usual = () => asked(new sqlite.DatabaseSync(store, HOW), look), shared = () => !!lookAt(`${store}-shm`);
  const ofCopy = (tooLarge: () => T): T => { const dir = copyOf(store); if (!dir) return tooLarge(); try { return asked(new sqlite.DatabaseSync(join(dir, 'store.db'), HOW), look); } finally { rmSync(dir, { recursive: true, force: true }); } };
  const unchanged = (): T => {
    let db: DatabaseSync;
    // An older Node takes no address, and SQLite takes none of another computer. That is all that can be wrong here: what is in the store is not looked at yet.
    try { db = new sqlite.DatabaseSync(`${pathToFileURL(store).href}?immutable=1`, HOW); } catch { return ofCopy(usual); }
    return asked(db, look);
  };
  for (let again = false; ; again = true) {
    const changes = changesBeside(store);
    if (changes && shared()) return usual();
    const stamp = () => `${stampOf(store)}${changes ? stampOf(`${store}-wal`) : ''}`, before = stamp();
    const still = () => !!stampOf(store) && !halfWritten(store) && changesBeside(store) === changes && !(changes && shared()) && stamp() === before;
    if (still()) {
      let found: { it: T } | undefined, wrong: unknown;
      try { found = { it: changes ? ofCopy(() => { throw new Error('This store was left open, and is too large to be copied'); }) : unchanged() }; } catch (e) { wrong = e; }
      if (still()) { if (found) return found.it; throw wrong; }
    }
    if (again) throw new Error('This store was being written each time it was looked at');
    // Its app needs a moment to finish. (Where a program may not wait like this, it is looked at again at once.)
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20); } catch { /* Then not. */ }
  }
}
/** The same. null: there is no such store, or this Node has no SQLite. */
export async function inStoreAt<T>(file: string, look: (db: DatabaseSync) => T): Promise<T | null> {
  const sqlite = lookAt(file) ? await sqliteHere() : null;
  return sqlite && readStore(sqlite, file, look);
}

/**
 * Whether a file that a store names is a file, and in one of the folders where its app keeps such files, with every link on both
 * sides followed. A store can say anything, and nothing else on this computer is opened because of it.
 */
export function isIn(file: string, folders: string[]): boolean {
  let real: string;
  try { real = realpathSync.native(file); if (!statSync(real).isFile()) return false; } catch { return false; }
  return folders.some((folder) => { try { const way = relative(realpathSync.native(folder), real); return !!way && !/^\.\.(?:[\\/]|$)/.test(way) && !isAbsolute(way); } catch { return false; } });
}
