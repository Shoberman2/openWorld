// Which project a folder is of, by where it is and by the small files that git keeps in it. Nothing is run, and nothing large is read.
// A folder that is only there for a while (a task works in a copy of its own) is of what it is a copy of, and never a project itself.
import { closeSync, constants as FS, existsSync, fstatSync, lstatSync, opendirSync, openSync, readFileSync, realpathSync, statSync, type Dir } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { READ } from './last-lines.ts';
import { localideStore, t3Store } from './localide.ts';
import { repoAt } from './studio-words.ts';

/** A path with every link in it followed, as far as it is there. (A Mac has two names for its temporary folder, and takes "Shop" for "shop".) */
export function realOf(path: string): string {
  const whole = resolve(path);
  for (let at = whole; ; at = dirname(at)) {
    try { return join(realpathSync.native(at), relative(at, whole)); } catch { if (at === dirname(at)) return whole; }
  }
}
/** Whether a folder is another one or in it. (Both as they really are.) */
export const isIn = (dir: string, folder: string) => dir === folder || dir.startsWith(folder.endsWith(sep) ? folder : folder + sep);

// ---------- folders that are only there for a while ----------

const temporaries = () => [tmpdir(), '/tmp', '/private/tmp', '/var/folders'].map(realOf);
/** Whether a folder is in a temporary one. (Your home can be in one as well, as it is in a test. What is in your home is not temporary for that.) */
export function isTemporary(dir: string): boolean {
  const at = realOf(dir), home = realOf(homedir());
  return temporaries().some((one) => isIn(at, one) && !(isIn(at, home) && isIn(home, one)));
}
/** (One that may not be looked at is there.) */
const isGone = (dir: string) => { try { statSync(dir); return false; } catch (e) { return ['ENOENT', 'ENOTDIR'].includes((e as NodeJS.ErrnoException).code ?? ''); } };
/** A folder that is only there for a while: a temporary one, one in a folder of your home whose name begins with a dot (there the apps keep theirs), and one that is not there any more. */
export function isPassing(dir: string): boolean {
  const at = realOf(dir), home = realOf(homedir());
  return isGone(at) || isTemporary(at) || (isIn(at, home) && relative(home, at).startsWith('.'));
}

// ---------- what git says of a folder ----------

const isFolder = (path: string) => { try { return lstatSync(path).isDirectory(); } catch { return false; } };
/** A repository without files of its own to work on ("code.git"): only worktrees of it have those. */
const isBare = (dir: string) => !existsSync(join(dir, '.git')) && isFolder(join(dir, 'objects')) && existsSync(join(dir, 'HEAD'));
/** The address that a repository was cloned from, by git's own settings. '' for none. */
function addressOf(root: string): string {
  let fd: number | null = null;
  try {
    // Only a plain file in a plain folder, and no large one.
    const git = join(root, '.git'), at = isFolder(git) ? git : isBare(root) ? root : null;
    if (!at) return '';
    fd = openSync(join(at, 'config'), READ | (FS.O_NOFOLLOW ?? 0));
    const facts = fstatSync(fd), text = facts.isFile() && facts.size <= 65_536 ? readFileSync(fd, 'utf8') : '';
    return (/^[^\S\n]*url[^\S\n]*=(.*)$/m.exec(/\[remote "origin"\]([^[]*)/.exec(text)?.[1] ?? '')?.[1] ?? '').trim().replace(/^"(.*)"$/, '$1');
  } catch { return ''; } finally { if (fd !== null) closeSync(fd); }
}
/** The repository on GitHub that a folder was cloned from ("owner/name"). null: it is none, or of somewhere else. */
export const originOf = (root: string): string | null => repoAt(addressOf(root));
/** The folder on this computer that an address is, or null. */
function folderAt(address: string, root: string): string | null {
  try {
    const at = /^file:/i.test(address) ? fileURLToPath(address) : isAbsolute(address) || /^\.{1,2}[\\/]/.test(address) ? resolve(root, address) : null;
    return at && basename(at) === '.git' ? dirname(at) : at;
  } catch { return null; }
}
/** The repository a folder is, or the one it is a worktree of. `bare`: also when that one has no files of its own. null: it is none. */
function repositoryAt(at: string, bare: boolean): string | null {
  const git = join(at, '.git');
  if (!existsSync(git)) return bare && isBare(at) ? at : null;
  try {
    // (A folder: this is the repository itself. The file of a worktree has one line.)
    const look = statSync(git); if (!look.isFile() || look.size > 10_000) return at;
    const link = readFileSync(git, 'utf8'), main = /^gitdir: (.+)\/\.git\/worktrees\//.exec(link)?.[1] ?? (bare ? /^gitdir: (.+)\/worktrees\/[^/\s]+\s*$/.exec(link)?.[1] : undefined);
    if (main) return resolve(at, main);
  } catch { /* It cannot be read: then this is the repository itself. */ }
  return at;
}
/** So many things are looked at in a folder. One with more in it is none that was made for a task. */
const MOST = 300;
/** The one repository directly in a folder. (Several worktrees of it are one: a job has one to work in and one to check it in.) null: there is none, or it is not the only one. */
function onlyOneIn(dir: string): string | null {
  // (What is in the temporary folder itself is everybody's.)
  if (temporaries().includes(realOf(dir))) return null;
  let all: Dir | undefined, found: string | null = null, root = '';
  try {
    all = opendirSync(dir);
    for (let one = all.readSync(), n = 1; one; one = all.readSync(), n++) {
      if (n > MOST) return null;
      if (!one.isDirectory() || one.name.startsWith('.') || !existsSync(join(dir, one.name, '.git'))) continue;
      const at = join(dir, one.name), its = realOf(repositoryAt(at, true) ?? at);
      if (found && its !== root) return null;
      found ??= at; root = its;
    }
    return found;
  } catch { return null; } finally { all?.closeSync(); }
}
/** "shop" for ".localide/worktrees/shop/<task>": Local IDE and T3 Code call that folder like the one of the repository. It says so when the worktree is deleted, too. */
function calledIn(dir: string): string | undefined {
  for (const store of [localideStore(), t3Store()]) {
    const [name, task] = relative(realOf(join(dirname(dirname(store)), 'worktrees')), realOf(dir)).split(sep);
    if (task && name !== '..') return name;
  }
}

// ---------- the project of a folder ----------

export interface Home {
  /** The folder of the project: the repository around it (for a worktree, the one it was made from), else itself. */
  root: string;
  /** The folder that was asked for, as it is called in there. */
  there: string;
  /** The copy it really is in: another one than `root` only for a worktree, and for a copy that is only there for a while. */
  top: string;
  /** The repository of it on GitHub. */
  repo: string | null;
  /** It is only there for a while. 'copy': of the folder `root`. 'loose': no folder is known that it is of. Then `repo` can say it, or `called`: what that folder was called. */
  passing?: 'copy' | 'loose';
  called?: string;
}
/** From a copy to what it was copied from, and on from there, it is so many steps at most: two copies can name each other. */
const STEPS = 6;
function look(dir: string): Home {
  const here = resolve(dir);
  let top = here;
  while (top !== dirname(top) && top !== homedir() && !existsSync(join(top, '.git'))) top = dirname(top);
  const inOne = top !== dirname(top) && top !== homedir();
  if (!inOne) top = here;
  const as = (root: string): Home => ({ root, there: inOne ? join(root, relative(top, here)) : root, top, repo: originOf(root) });
  if (!isPassing(top)) return as((inOne && repositoryAt(top, false)) || top);

  const only = inOne || isBare(here) ? null : onlyOneIn(here);
  let last = only ?? top, root = repositoryAt(last, true);
  for (let left = STEPS; root && left; left--) {
    // (One that is kept as "shop/.bare" is called like the folder it is in.)
    if (!isPassing(root)) return { ...as(isBare(root) && basename(root).startsWith('.') ? dirname(root) : root), repo: originOf(root), passing: 'copy' };
    const address = addressOf(root), repo = repoAt(address);
    if (repo) return { root, there: here, top, repo, passing: 'loose' };
    last = folderAt(address, root) ?? root;
    root = last === root ? null : repositoryAt(last, true);
  }
  return { root: top, there: here, top, repo: null, passing: 'loose', called: calledIn(last) ?? calledIn(here) };
}
/** Whether it is known what a folder is a copy of. */
const isKnown = ({ passing, repo, root, top }: Home) => passing === 'copy' || (passing ? !!repo : root !== top);
/**
 * The project of a folder, looked up once in ten minutes: a folder can become a repository. No more of them are kept than there can be
 * sessions of. A copy is deleted when its task is done, and its session is told of for a day: what was known of it is still so.
 */
export const homeOf = (() => {
  const known = new Map<string, Home & { at: number }>();
  return (dir: string, now = performance.now()): Home => {
    const had = known.get(dir);
    if (had && now - had.at < 600_000) return had;
    known.delete(dir);
    if (known.size >= 500) for (const old of [...known.keys()].slice(0, 100)) known.delete(old);
    const is = look(dir), home = { ...(had && isKnown(had) && !isKnown(is) && isGone(dir) ? had : is), at: now };
    known.set(dir, home);
    return home;
  };
})();
/** Whether a folder that is known is what a copy is of: that very folder, one of the same repository on GitHub, or one that is called like it was. */
export const isCopyOf = (home: Home, dir: string): boolean => (home.passing === 'copy' ? realOf(dir) === realOf(home.root)
  : home.repo ? homeOf(dir).repo?.toLowerCase() === home.repo.toLowerCase() : !!home.called && basename(dir) === home.called);
