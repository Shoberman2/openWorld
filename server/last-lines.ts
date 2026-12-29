// The end of a file that only grows: an app writes down each thing that is said or done in a session as one more line. And
// what was found out about a file, for as long as that is asked for.
import { closeSync, constants as FS, fstatSync, openSync, readSync, statSync } from 'node:fs';

/** No more than this of the end of a file is read in one go: nothing else is done here meanwhile. It takes some 50 milliseconds. */
export const FAR = 32_000_000;
/** How every file of an app is opened that is read a piece at a time. (A pipe that lies there under the name of a file would hold up everything until somebody writes into it.) */
export const READ = FS.O_RDONLY | (FS.O_NONBLOCK ?? 0);
/**
 * The lines of a file from the last one back to `stop`, read a piece at a time and only as far as somebody asks, and never
 * further than `FAR`. One that is gone, or not ours to read, has no lines. With `strict` that fails instead.
 */
export function* linesBack(file: string, stop = 0, strict = false): Generator<string> {
  let fd: number | undefined;
  try {
    fd = openSync(file, READ);
    // `rest`: the pieces of a line whose start has not been reached yet, the last one first.
    let at = fstatSync(fd).size, rest: Buffer[] = [];
    const end = Math.max(stop, at - FAR);
    while (at > end) {
      const piece = Buffer.alloc(Math.min(262_144, at - end));
      at -= piece.length;
      readSync(fd, piece, 0, piece.length, at);
      let to = piece.length;
      for (let cut = piece.lastIndexOf(10); cut >= 0; cut = cut ? piece.lastIndexOf(10, cut - 1) : -1) {
        yield Buffer.concat([piece.subarray(cut + 1, to), ...rest.reverse()]).toString('utf8');
        rest = []; to = cut;
      }
      rest.push(piece.subarray(0, to));
    }
    yield Buffer.concat(rest.reverse()).toString('utf8');
  } catch (e) { if (strict) throw e; } finally { if (fd != null) closeSync(fd); }
}

export interface Look { at: number; size: number; ino: number }
/** What a file looks like from outside: when it was written, how long it is, and which file it is. (One that was put in its place has another number.) null when there is none. One that is there and cannot be looked at fails. */
export function lookAt(file: string): Look | null {
  try { const { mtimeMs: at, size, ino } = statSync(file); return { at, size, ino }; }
  catch (e) { if (['ENOENT', 'ENOTDIR'].includes((e as NodeJS.ErrnoException).code ?? '')) return null; throw e; }
}
/** The same in one word, to hold against the last one. '' when there is none or it cannot be looked at: who reads it then finds out which. */
export const stampOf = (file: string) => { try { const look = lookAt(file); return look ? `${look.at} ${look.size} ${look.ino}` : ''; } catch { return ''; } };

/** What was found out about things, by their name. What nobody asked for in ten minutes is forgotten. (By a clock that only goes on: the computer's own can be set.) */
export function remembered<T>() {
  const all = new Map<string, { asked: number; value: T }>();
  return {
    get(name: string): T | undefined {
      const had = all.get(name);
      if (!had) return undefined;
      // (Only a new one makes the old ones go, so one can still be here after its time.)
      if (performance.now() - had.asked >= 600_000) { all.delete(name); return undefined; }
      // The ones that were not asked for the longest stay in front.
      all.delete(name); all.set(name, { asked: performance.now(), value: had.value });
      return had.value;
    },
    set(name: string, value: T): void {
      const now = performance.now();
      all.delete(name); all.set(name, { asked: now, value });
      for (const [old, { asked }] of all) { if (now - asked < 600_000) break; all.delete(old); }
    },
    delete(name: string): void { all.delete(name); },
    /** Only what `get` would give. */
    values: (): T[] => { const now = performance.now(); return [...all.values()].filter(({ asked }) => now - asked < 600_000).map(({ value }) => value); },
  };
}

/** What a file says, read again only when it has changed. `before`: what it said the last time. What could not be read is not kept. */
export function cached<T>(read: (file: string, before: T | undefined) => T, identify = stampOf) {
  const seen = remembered<{ stamp: string; value: T }>();
  return (file: string): T => {
    const stamp = identify(file), old = seen.get(file);
    if (stamp && old?.stamp === stamp) return old.value;
    const value = read(file, old?.value);
    seen.set(file, { stamp, value });
    return value;
  };
}

/**
 * Whether a file ends with a whole line. One that does not is being written right now, or its app was ended while it wrote: then it is
 * not known what the last thing in there was, and nobody may go by the one before it. (Apps that put a line break behind each line
 * can write it a moment later. So a last line that can be read counts as whole. And one that cannot is not, also with a line break behind it.) A file that is not there has nothing half in it.
 */
const wholeEnd = cached((file) => { for (const line of linesBack(file, 0, true)) { if (!line.trim()) continue; try { JSON.parse(line); return true; } catch { return false; } } return true; });
export const endsWhole = (file: string): boolean => !lookAt(file) || wholeEnd(file);

/** The last bytes before a place in a file: by them it is known again. */
function bytesBefore(file: string, place: number): Buffer {
  const fd = openSync(file, READ), bytes = Buffer.alloc(Math.min(place, 1024));
  try { return bytes.subarray(0, readSync(fd, bytes, 0, bytes.length, place - bytes.length)); } finally { closeSync(fd); }
}
/**
 * The same for a file that only grows and where one line says how things stand: `find` gets the lines from the end back and
 * what was known so far. After the first time that is only what was added. (One that is as long as it was and was written
 * since, a shorter one, another one in its place, and one that has something else now where it ended before are read from the
 * start. One that was written over in its place, is longer now and has the same last kilobyte there is taken for the old one.) `cut`: more was added than is read in one go, and the lines are only the last of it. null when there is no file.
 */
export function growing<T>(find: (lines: Iterable<string>, known: T | null, cut: boolean) => T | null) {
  const seen = remembered<Look & { read: number; value: T | null; end: Buffer }>();
  return (file: string): T | null => {
    const now = lookAt(file), old = seen.get(file);
    if (!now) { seen.delete(file); return null; }
    if (old && old.at === now.at && old.size === now.size && old.ino === now.ino) return old.value;
    const known = old && old.ino === now.ino && old.size < now.size && bytesBefore(file, old.size).equals(old.end) ? old : { read: 0, value: null };
    // (Looked at before the rest is read: what is changed after this is then seen the next time.)
    const end = bytesBefore(file, now.size), from = Math.max(known.read, now.size - FAR);
    let tail: number | null = null;
    // A line that is still being written is read again next time.
    const lines = function* () { for (const line of linesBack(file, from, true)) { tail ??= Buffer.byteLength(line); yield line; } };
    const value = find(lines(), known.value, from > known.read);
    seen.set(file, { ...now, read: Math.max(known.read, now.size - (tail ?? 0)), value, end });
    return value;
  };
}
