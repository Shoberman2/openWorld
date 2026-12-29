// Your projects: the folders you gave a building, the Chairman's name and how far the first setup got. All of it is saved
// under ~/.openworld/chat, where the versions that had chats put it, and never leaves this computer. The chats those
// versions saved (threads/), and what their agents were told, stay in their files: nothing here reads or changes them.
import { randomUUID } from 'node:crypto';
import { constants as FS, existsSync, mkdirSync, realpathSync, statSync } from 'node:fs';
import { lstat, open as openFile, readdir, stat, type FileHandle } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, parse, resolve } from 'node:path';
import type { Express, Request, Response } from 'express';
import type { ChatFolder, ChatProject, ServerMsg, TourProgress } from '../shared/types.ts';
import { HOME, logEvent, readJson, writeJson } from './config.ts';
import { hidingPrivate } from './github.ts';
import { loopback } from './guard.ts';

const PROJECTS = join(HOME, 'chat', 'projects.json');
const SETTINGS = join(HOME, 'chat', 'settings.json');
/** Which saved projects have no building now. Taking one out of the city is written here, and never in the project's own record. */
const PLACEMENT = join(HOME, 'chat', 'placement.json');
const GENERAL: ChatProject = { id: 'general', name: 'General', dir: null };

/** A project in its file. It can have more than this server knows of, and keeps it. */
type Saved = ChatProject & { instructions?: string };
const projects: Saved[] = [];
/** What is in the same file and is not a project as this server knows them. */
const others: unknown[] = [];
{
  const saved = readJson<unknown>(PROJECTS, []);
  for (const p of Array.isArray(saved) ? saved : []) if (p && typeof p.id === 'string' && typeof p.dir === 'string') projects.push(p); else others.push(p);
}
const save = (file: string, data: unknown) => { mkdirSync(dirname(file), { recursive: true, mode: 0o700 }); writeJson(file, data); };
const saveProjects = () => save(PROJECTS, [...projects, ...others]);
const removed = new Set<string>();
{
  const saved = readJson<{ removed?: unknown } | null>(PLACEMENT, null)?.removed;
  for (const id of Array.isArray(saved) ? saved : []) if (typeof id === 'string') removed.add(id);
}
const savePlacement = () => save(PLACEMENT, { removed: [...removed] });
/** The ones that have a building. */
const placed = () => projects.filter((p) => !removed.has(p.id));

/** A name for the Chairman: one short line of plain words (it is shown on the page). */
const chairNameOf = (said: unknown) => (typeof said === 'string' ? said : '').replace(/[\u0000-\u001f\u007f<>`"\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 24).trim();
/** Where the first-launch setup was left: a small step number and the short answers given, nothing else. */
function tourOf(said: unknown): TourProgress | null {
  const t = said as Partial<TourProgress> | null;
  if (!t || typeof t !== 'object' || !Number.isInteger(t.at) || t.at! < 0 || t.at! > 12) return null;
  const answered = Array.isArray(t.answered) ? t.answered.slice(0, 12).map((a) => (typeof a === 'string' ? a : '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)) : [];
  return { at: t.at!, answered, passed: t.passed === true };
}
/** The settings file as it is, with these three put right. The rest of it is an earlier version's, and kept. */
const settings: { chairName: string; welcomed: boolean; tour: TourProgress | null } = { chairName: '', welcomed: false, tour: null, ...readJson<object>(SETTINGS, {}) };
settings.chairName = chairNameOf(settings.chairName);
settings.welcomed = settings.welcomed === true;
settings.tour = settings.welcomed ? null : tourOf(settings.tour);

let broadcast: (msg: ServerMsg) => void = () => {};
const fail = (status: number, message: string) => Object.assign(new Error(message), { status });

function allProjects(): Saved[] {
  return [GENERAL, ...placed().map((p) => ({ ...p, missing: !p.dir || !existsSync(p.dir) }))];
}
/** A project as the city gets it: its fields by name, so what else is in the file stays there. */
const cityProject = ({ id, name, dir, missing, finishedAt }: Saved): ChatProject => ({ id, name, dir, ...(missing === undefined ? {} : { missing }), ...(finishedAt ? { finishedAt } : {}) });
/** The projects you added, with their folders, for the bot (bot.ts). */
export const ownFolders = () => placed().flatMap(({ name, dir }) => (dir ? [{ name, dir }] : []));
/** What you called the Chairman. '' when you did not. */
export const chairName = () => settings.chairName;
/** While private projects are hidden there is General, and none of yours. */
const cityProjects = () => (hidingPrivate() ? [GENERAL] : allProjects().map(cityProject));
/** One project, in answer to adding it: saved, and not named while private projects are hidden. */
const shownProject = (p: Saved): ChatProject => (hidingPrivate() ? { id: p.id, name: 'Private project', dir: null, hidden: true, ...(p.finishedAt ? { finishedAt: p.finishedAt } : {}) } : cityProject(p));
/** Which projects there are, and whether they may be shown: said whenever that changes, and to every page as it connects. */
export const projectsNews = () => ({ type: 'chat:projects' as const, projects: cityProjects(), hidden: hidingPrivate() });
const tellProjects = () => broadcast(projectsNews());

// ---------- folders that look like projects ----------

const SKIP_DIRS = new Set(['Library', 'Applications', 'Movies', 'Music', 'Pictures', 'Public', 'node_modules', 'Downloads']);
const MARKERS = ['.git', 'package.json', 'pyproject.toml', 'Cargo.toml', 'go.mod', 'Package.swift'];

/**
 * The folders under the home folder that look like projects, newest first. Nothing here holds the server up: macOS
 * may stop to ask the person whether the app can look in Desktop or Documents, and that question can stay up for as
 * long as they are away. So every step waits its turn off the main thread, one at a time, and a second request joins
 * the look that is already under way instead of starting another.
 */
let looking: Promise<{ dir: string; repo: string | null }[]> | null = null;
async function lookForFolders(): Promise<{ dir: string; repo: string | null }[]> {
  const found = new Map<string, number>();
  const look = async (parent: string, deeper: boolean): Promise<void> => {
    let names: string[] = [];
    try { names = await readdir(parent); } catch { return; }
    for (const name of names) {
      if (name.startsWith('.') || SKIP_DIRS.has(name)) continue;
      const dir = join(parent, name);
      try {
        if (!(await stat(dir)).isDirectory()) continue;
        let marked = false;
        for (const m of MARKERS) {
          const at = await stat(join(dir, m)).catch(() => null);
          if (at) { found.set(dir, at.mtimeMs); marked = true; break; }
        }
        if (!marked && deeper) await look(dir, false);
      } catch { /* unreadable: skip */ }
    }
  };
  await look(homedir(), true);
  const out: { dir: string; repo: string | null }[] = [];
  for (const [dir] of [...found.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40)) out.push({ dir, repo: await originName(dir) });
  return out;
}
async function projectFolders(): Promise<ChatFolder[]> {
  looking ??= lookForFolders().finally(() => { looking = null; });
  const list = await looking;
  const added = new Set(placed().map((p) => p.dir));
  return list.map(({ dir, repo }) => ({ dir, name: basename(dir), added: added.has(dir), ...(repo ? { repo } : {}) }));
}

/** The repository a folder was cloned from, by name ("openWorld"), read from its own git settings. Nothing is run. */
async function originName(dir: string): Promise<string | null> {
  let file: FileHandle | null = null;
  try {
    // Only a plain file in a plain folder is read, and 64 KB of it at most: never through a link, never a pipe or a device.
    const git = join(dir, '.git'), path = join(git, 'config');
    if (!(await lstat(git)).isDirectory() || !(await lstat(path)).isFile()) return null;
    file = await openFile(path, FS.O_RDONLY | (FS.O_NOFOLLOW ?? 0) | (FS.O_NONBLOCK ?? 0));
    const info = await file.stat();
    if (!info.isFile() || info.size > 65536) return null;
    const bytes = Buffer.alloc(info.size);
    const text = bytes.toString('utf8', 0, (await file.read(bytes, 0, bytes.length, 0)).bytesRead);
    const origin = /\[remote "origin"\]([^[]*)/.exec(text)?.[1] ?? '';
    const url = /^\s*url\s*=\s*(\S+)\s*$/m.exec(origin)?.[1] ?? '';
    const name = url.replace(/[/\\]+$/, '').split(/[/:\\]/).pop()?.replace(/\.git$/i, '') ?? '';
    return /^[\w.-]{1,48}$/.test(name) ? name : null;
  } catch { return null; }
  finally { await file?.close().catch(() => null); }
}

/** `made`: it had no building before. One that was taken out comes back as the project it was, with all that is saved of it. */
function addProject(rawDir: string, rawName?: string): { project: Saved; made: boolean } {
  let dir = rawDir.trim();
  if (process.platform === 'win32') dir = dir.replace(/^"(.+)"$/, '$1').replace(/^~\\/, '~/');
  if (dir === '~' || dir.startsWith('~/')) dir = join(homedir(), dir.slice(1));
  if (!dir || !isAbsolute(dir)) throw fail(400, 'Give the full path of a folder on this computer.');
  dir = resolve(dir);
  let isDir = false;
  try { isDir = statSync(dir).isDirectory(); } catch { /* missing */ }
  if (!isDir) throw fail(400, hidingPrivate() ? 'There is no folder at that path.' : `There is no folder at ${dir}.`);
  if (process.platform === 'win32') {
    dir = realpathSync.native(dir);
    if (dir.toLowerCase() === homedir().toLowerCase()) throw fail(400, 'Pick one project folder, not your whole computer.');
  }
  if (dir === parse(dir).root || dir === homedir()) throw fail(400, 'Pick one project folder, not your whole computer.');
  const existing = placed().find((p) => p.dir === dir) ?? projects.find((p) => p.dir === dir);
  if (existing) {
    const made = removed.delete(existing.id);
    if (made) { savePlacement(); tellAdded(); }
    return { project: existing, made };
  }
  const taken = new Set([GENERAL, ...projects].map((p) => p.name.toLowerCase()));
  let name = (rawName?.trim() || basename(dir)).slice(0, 48);
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${(rawName?.trim() || basename(dir)).slice(0, 44)} ${n}`;
  const project: Saved = { id: randomUUID().slice(0, 8), name, dir };
  projects.push(project);
  saveProjects();
  tellAdded();
  return { project, made: true };
}
function tellAdded() {
  tellProjects();
  logEvent('chat_project_added', {});
}

// ---------- routes ----------

type Handler = (fn: (req: Request, res: Response) => Promise<unknown>) => any;

export function registerLocalProjects(app: Express, h: Handler, send: (msg: ServerMsg) => void) {
  broadcast = send;
  app.use('/api/local', (req: Request, res: Response, next: () => void) => {
    // Your folders and names are read again each time, and kept by no cache.
    res.setHeader('Cache-Control', 'no-store');
    // They are for pages on this computer.
    if (loopback(req.socket.remoteAddress)) return next();
    res.status(403).json({ error: 'This is only available on the computer running OpenWorld.' });
  });

  // What the city itself needs to know: your projects, the Chairman's name, and how far the setup got.
  app.get('/api/local/projects', h(async () => ({ projects: cityProjects(), hidden: hidingPrivate(), chairName: settings.chairName, welcomed: settings.welcomed, tour: settings.tour })));

  app.get('/api/local/folders', h(async () => {
    const shown = () => { if (hidingPrivate()) throw fail(403, 'Private projects are hidden. Show them in Settings to look for folders.'); };
    shown();
    const found = await projectFolders();
    shown();
    return found;
  }));

  app.post('/api/local/projects', h(async (req) => {
    try {
      const { project, made } = addProject(String(req.body?.dir ?? ''), req.body?.name ? String(req.body.name) : undefined);
      return { ...shownProject(project), made };
    }
    catch (e) {
      // What the computer itself says can have the path in it.
      if (hidingPrivate() && typeof (e as { status?: unknown }).status !== 'number') throw fail(500, 'The folder could not be added.');
      throw e;
    }
  }));

  // The Chairman's name, and whether his tour at the first launch is behind you.
  app.put('/api/local/chair', h(async (req) => {
    if (typeof req.body?.name === 'string') {
      settings.chairName = chairNameOf(req.body.name);
      logEvent('chat_chair_named', { named: !!settings.chairName, length: settings.chairName.length });
    }
    if (typeof req.body?.welcomed === 'boolean' && req.body.welcomed !== settings.welcomed) {
      settings.welcomed = req.body.welcomed;
      logEvent('chat_tour', { done: settings.welcomed, how: typeof req.body?.how === 'string' ? req.body.how.slice(0, 16) : null });
    }
    // How far the setup got (null starts it over). Once it is over there is nothing left to go back to.
    if (req.body && 'tour' in req.body) settings.tour = tourOf(req.body.tour);
    if (settings.welcomed) settings.tour = null;
    save(SETTINGS, settings);
    return { chairName: settings.chairName, welcomed: settings.welcomed, tour: settings.tour };
  }));

  app.delete('/api/local/projects/:id', h(async (req) => {
    const id = String(req.params.id);
    if (!placed().some((p) => p.id === id)) throw fail(404, 'That project is not in OpenWorld.');
    // Only its place in the city goes. The folder, the project's record and any chat an earlier version saved are not touched.
    removed.add(id);
    savePlacement();
    tellProjects();
    return { ok: true };
  }));

  // The one label a project has: finished, or not. It is a word on its building and in the list, and nothing else: whoever
  // is at work in the folder goes on, is shown and can be gone back to as before.
  app.patch('/api/local/projects/:id', h(async (req) => {
    const project = placed().find((p) => p.id === String(req.params.id)), body = req.body as Record<string, unknown> | null;
    if (!project) throw fail(404, 'That project is not in OpenWorld.');
    if (!body || typeof body.finished !== 'boolean' || Object.keys(body).length !== 1) throw fail(400, 'A project can only be marked finished or reopened here.');
    if (body.finished !== !!project.finishedAt) {
      if (body.finished) project.finishedAt = new Date().toISOString(); else delete project.finishedAt;
      saveProjects();
      tellProjects();
      logEvent(body.finished ? 'chat_project_finished' : 'chat_project_reopened', body.finished ? {} : { by: 'button' });
    }
    return shownProject({ ...project, missing: !existsSync(project.dir!) });
  }));

  return {
    /** Say again which projects there are: hiding or showing private ones changes that. */
    tellProjects,
  };
}
