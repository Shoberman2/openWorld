// The AI sessions on this computer, of every app that is here (session-apps.ts has them all), and of any other agent that
// runs in a terminal (agent-processes.ts). Only read, never written, and nothing leaves this computer. Sessions that Local IDE
// runs are left out, they are in the city already. Chats of the Claude, ChatGPT and Grok apps are kept by their makers and
// not on this computer, so they cannot be here. (A Grok Bot is, while it does something on this computer.)
import { createHash } from 'node:crypto';
import { readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, resolve, sep } from 'node:path';
import { cleanTitle } from '../shared/botPlain.ts';
import { nameKey } from '../shared/names.ts';
import type { LocalIdeActivity, LocalIdeProject, LocalIdeRun } from '../shared/types.ts';
import { isThreadId } from '../shared/work.ts';
import { agentsRunning, atWork, lastWrote, type Running } from './agent-processes.ts';
import { HOME, PATHS } from './config.ts';
import { homeOf, isCopyOf, isIn, isTemporary, realOf, type Home } from './home-of.ts';
import { claudeFile } from './local-sessions-claude.ts';
import { codexHome } from './local-sessions-codex.ts';
import { readReports, reportFile, reportOn, type Report, type ReportedApp } from './local-sessions-reported.ts';
import { t3SessionIds } from './local-sessions-t3.ts';
import { grokHome } from './providers/grok.ts';
import { SESSION_APPS, type MoreOfIt } from './session-apps.ts';
import { seatsOf, type Place } from './session-seats.ts';
import { DAY, isTime, SILENT, type SeenSession } from './session-types.ts';
import { noteTerminals, wayOf } from './session-ways.ts';
import { businessIn, foldersOf, notePlace, localideSessionIds, localideStore, t3Store, type BusinessAt } from './localide.ts';

export interface Found extends SeenSession, MoreOfIt {
  /** Whose it is: a name in session-apps.ts, or in agent-clis.ts for an agent that was only found running. */
  app: string;
  /** Where it can be seen on this computer. */
  place?: Place;
  /** Nothing but its app, its folder and its place are known: it was found among the programs that run. */
  nameless?: true;
  /** Which Antigravity its hook said it is of. */
  surface?: Report['surface'];
}

/** The most sessions there are at a time. What is going on comes first. */
const MOST = 100;
const list = (dir: string) => { try { return readdirSync(dir); } catch { return []; } };
const touched = (file: string) => { try { return statSync(file).mtimeMs; } catch { return 0; } };

/** What work without a project is with. */
const OPEN = 'Open Work';
/** Stands in front of a repository that no folder is known of. */
const GITHUB = 'https://github.com/';
/** A project of these sessions: the folder it is, and a name no other one here has. `place`: the folder that says which business it is. `ours`: Local IDE has it as a project already, by its folder. */
interface Project { root: string; name: string; place: string; ours?: LocalIdeProject }
type Spot = Omit<Project, 'name'>;
/**
 * The project of each session. It is called what its folder is called; where two would be called the same, as much of where they are as it takes to tell them apart.
 * A folder that is only there for a while is none: its work is with what it is a copy of (home-of.ts), and with "Open Work" when nobody knows that. `ssh`: the projects of Local IDE.
 */
export function projectsOf(sessions: Pick<Found, 'dir'>[], businessAt: BusinessAt = () => null, ssh: LocalIdeProject[] = []): (s: Pick<Found, 'dir'>) => Project {
  const names = new Map<string, string>(), same = new Map<string, string[]>(), dirs = [...new Set(sessions.map((s) => s.dir))].sort(), real = new Map<string, string>();
  const whole = (dir: string) => { let at = real.get(dir); if (at === undefined) real.set(dir, at = realOf(dir)); return at; };
  const theirs = ssh.flatMap((project) => foldersOf(project).map((dir) => ({ project, dir })));
  /** The folders that are known to be of a project: those Local IDE has, and the ones that sessions work in, or in copies of. */
  const known = [...new Set([...theirs.map(({ dir }) => dir), ...dirs.map((dir) => homeOf(dir)).filter((home) => home.passing !== 'loose').map((home) => home.root)])];
  /** The only one of some folders. (The same one can be there by two names.) */
  const onlyOne = (folders: string[]): string | null => (new Set(folders.map(whole)).size === 1 ? folders[0] : null);
  /** The folder that is known of a repository on GitHub, in the same business: of several the one that is called like it. Where none says what it was cloned from, its name has to do. */
  const cloned = (home: Home, repo: string, business: string | undefined): string | null => {
    const all = known.filter((one) => businessAt(one)?.id === business), its = all.filter((one) => isCopyOf(home, one)), like = (one: string) => nameKey(basename(homeOf(one).root)) === nameKey(basename(repo));
    for (const some of [its, its.filter(like), all.filter((one) => !homeOf(one).repo && like(one))]) { const one = onlyOne(some.map((dir) => homeOf(dir).root)); if (one) return one; }
    return null;
  };
  /** Repositories on GitHub that no folder is known of, by their names in small letters. */
  const afar = new Map<string, string>();
  const copied = (dir: string, home: Home): Spot => {
    const [inside] = theirs.filter((one) => isIn(whole(dir), whole(one.dir)) && !isIn(whole(homedir()), whole(one.dir))).sort((a, b) => whole(b.dir).length - whole(a.dir).length);
    const having = inside && { root: inside.dir, place: inside.dir, ours: inside.project };
    // Local IDE has this very copy as a project: then it is that one.
    if (having && isIn(whole(inside.dir), whole(home.top))) return having;
    const business = businessAt(dir), root = business?.part ?? (home.passing === 'copy' ? home.root : home.repo ? cloned(home, home.repo, business?.id) : onlyOne([...known, ...businessAt.folders ?? []].filter((one) => isCopyOf(home, one))));
    if (root) {
      const its = new Set(theirs.filter((one) => whole(one.dir) === whole(root)).map(({ project }) => project));
      return { root, place: root, ...(its.size === 1 ? { ours: [...its][0] } : {}) };
    }
    if (!home.repo) return having ?? { root: homedir(), place: homedir() };
    const key = home.repo.toLowerCase();
    if (!afar.has(key)) afar.set(key, home.repo);
    return { root: `${GITHUB}${key}`, place: dir };
  };
  const spots = new Map(dirs.map((dir): [string, Spot] => {
    const home = homeOf(dir);
    if (home.passing) return [dir, copied(dir, home)];
    // (A business is a project of its own, also when it is only one folder of a larger repository.)
    const root = businessAt(dir)?.part ?? home.root;
    return [dir, { root, place: root }];
  }));
  for (const root of [...new Set([...spots.values()].filter((spot) => !spot.ours).map((spot) => spot.root))].sort()) {
    if (root.startsWith(GITHUB)) continue;
    if (root === homedir() || root === dirname(root)) { names.set(root, OPEN); continue; }
    const key = nameKey(basename(root));
    same.set(key, [...same.get(key) ?? [], root]);
  }
  for (const roots of same.values()) {
    const parts = roots.map((root) => dirname(root).split(sep).filter(Boolean));
    const called = (deep: number) => roots.map((root, i) => `${basename(root)}${deep ? ` (${parts[i].slice(-deep).join('/') || '/'})` : ''}`);
    // No more of the folder than helps: two of them side by side are numbered.
    const apart = Array.from({ length: Math.max(...parts.map((p) => p.length)) + 1 }, (_, deep) => new Set(called(deep).map(nameKey)).size);
    called(apart.indexOf(Math.max(...apart))).forEach((name, i, all) => { const twins = all.slice(0, i).filter((x) => nameKey(x) === nameKey(name)).length; names.set(roots[i], twins ? `${name} ${twins + 1}` : name); });
  }
  // One that is only on GitHub is called like it is there, and with whose it is where that name is taken. (No folder is called something else for it.)
  const taken = [...names.values(), ...[...afar.values()].map((repo) => basename(repo))].map(nameKey);
  for (const [key, repo] of afar) { const [owner, name] = repo.split('/'); names.set(`${GITHUB}${key}`, taken.filter((one) => one === nameKey(name)).length > 1 ? `${name} (${owner})` : name); }
  return (s) => { const spot = spots.get(s.dir)!; return { ...spot, name: names.get(spot.root) ?? basename(spot.root) }; };
}
const folderId = (p: Project) => `folder:${p.name === OPEN ? p.name : createHash('sha256').update(p.root).digest('hex').slice(0, 16)}`;
/** The list without the projects that were only made of a folder and have nobody in them any more: each would be an empty building. */
export function withoutEmpty(activity: LocalIdeActivity): LocalIdeActivity {
  const used = new Set([...activity.active, ...activity.recent].map((run) => run.projectId));
  return { ...activity, projects: activity.projects.filter((p) => used.has(p.id) || !/^folder:(?:[\da-f]{16}|Open Work)$/.test(p.id)) };
}

// ---------- what apps tell of themselves ----------

const TELLS: Record<ReportedApp, string> = { antigravity: 'Antigravity', gemini: 'Gemini CLI', cursor: 'Cursor', opencode: 'OpenCode', other: 'Agent' };
function reportedSessions(): { found: Found[]; broken: string[] } {
  const { found, broken } = readReports();
  return { broken, found: found.map(told) };
}
const told = (r: Report): Found => ({ app: r.app, id: r.id, label: r.name ? `told:${r.name}` : r.surface === 'cli' ? 'Antigravity CLI' : r.surface === 'ide' ? 'Antigravity IDE' : TELLS[r.app], title: r.title, dir: r.dir, model: r.model, ...(r.link ? { href: r.link } : {}),
    status: r.state === 'waiting' || r.state === 'failed' ? r.state : r.state === 'working' && r.at > Date.now() - SILENT ? 'running' as const : 'idle' as const, ...(r.state === 'working' && r.at <= Date.now() - SILENT ? { unended: true as const, cut: true as const } : {}), startedAt: new Date(r.since).toISOString(), updatedAt: r.at, surface: r.surface });
const keyOf = (s: Pick<Found, 'app' | 'id'>) => `${s.app}:${s.id}`;
/**
 * A session that an app's own files have and its hook tells of is one, and stands as the files say. Only that one waits for your
 * approval is not in the files of every app: there the hook knows, when it was said after the last thing in them. (Such a file can
 * look as if the turn was over. But in an app that is open nowhere nobody waits.) And where the files do not say that a turn is
 * over, the hook can. When they say that it is over (`ends`), what the hook said before that end does not count. When it said something else
 * after it, it is not known how it stands: a turn can have begun that they do not have yet (it is at work for the two minutes after the hook
 * said so). How the one before that ended says nothing of it. (That it waits, said in the two seconds after an end, is of the turn that ended: a hook takes
 * a moment to say it. Unless the hook says that this turn began after that end.)
 *
 * A version of Antigravity that only lists its conversations stands as the hook said, unless it was closed since. The list is
 * the CLI's: that one was closed says nothing of one that is open in the app or the IDE.
 */
export function withReports(found: Found[], told: Found[]): Found[] {
  const by = new Map(told.map((s) => [keyOf(s), s])), both = found.map((s): Found => {
    const r = by.get(keyOf(s));
    by.delete(keyOf(s));
    if (!r) return s;
    const { unended, cut, ...known } = s, ended = r.status === 'idle' && !r.unended && r.updatedAt >= s.updatedAt, ends = (s.status === 'idle' && !unended) || s.status === 'failed';
    if (!s.listed) {
      if (r.status === 'waiting' && s.status !== 'waiting' && !s.shut && (ends ? r.updatedAt > s.updatedAt + 2000 || Date.parse(r.startedAt) > s.updatedAt : r.updatedAt >= s.updatedAt - 2000)) return { ...known, status: 'waiting', doing: undefined };
      if ((s.status === 'idle' || s.status === 'failed') && r.updatedAt > s.updatedAt && (r.status !== 'idle' || r.unended)) {
        if (r.status === 'running' && !s.shut && Date.now() - r.updatedAt < 120_000) return { ...known, status: 'running', doing: undefined };
        return { ...known, unended: true, ...((cut && (!ends || r.status === 'waiting')) || r.cut || (s.shut && r.status !== 'failed') ? { cut: true } : {}) };
      }
      return unended && ended ? known : s;
    }
    const { unended: _, ...its } = r, closed = (!r.surface || r.surface === 'cli') && s.listed.shutAt > r.updatedAt, status = closed ? 'idle' : r.status;
    return { ...its, label: r.surface ? r.label : s.label, status, ...(status === 'idle' && !ended ? { unended: true } : {}), ...(closed && (r.status === 'running' || r.status === 'waiting') ? { cut: true } : {}), updatedAt: Math.max(r.updatedAt, s.updatedAt) };
  });
  return [...both, ...by.values()];
}

// ---------- all of them ----------

/**
 * What each app said last, and when each session in it was last really read. What cannot be read now is, for a minute
 * from then, what it was: the city does not empty because a file was busy. Being carried over does not make it newer, and
 * nothing is done with such a session (`unsure`). An answer counts by when it was asked for. (`reported`: what the hooks told.)
 */
const said = new Map<string, { asked: number; found: { at: number; session: Found }[] }>();
// (How old an answer is, here and below, is told by a clock that only goes on. The computer's own can be set, and then nothing would be looked up again for as long.)
const lastKnown = (app: string) => (said.get(app)?.found ?? []).filter(({ at }) => performance.now() - at < 60_000);
const last = (app: string) => lastKnown(app).map(({ session }) => session);
/** `broken`: the ones to carry over from the last time. */
const keep = (app: string, asked: number, read: Found[], broken: string[] = []): Found[] => {
  const now = performance.now(), carried = lastKnown(app).filter(({ session }) => broken.includes(session.id) && !read.some((s) => s.id === session.id));
  if (asked >= (said.get(app)?.asked ?? 0)) said.set(app, { asked, found: [...read.map((session) => ({ at: now, session })), ...carried] });
  return [...read, ...carried.map(({ session }) => session)];
};
/** Some apps answer through their own commands, or have a large store. The others do not wait for them. (What comes later than that is there for the next look.) */
const inTime = <T>(answer: Promise<T>, most: number) => Promise.race([answer, new Promise<never>((_, no) => { setTimeout(() => no(new Error('late')), most).unref(); })]);
/** For so long the city's list waits for an app, and somebody who has pressed something: nothing is done with a session that could not be looked up, and a busy computer takes seconds for it. */
const LIST = 2000;
export const PRESSED = 6000;

const STATUS = new Set<unknown>(['running', 'waiting', 'queued', 'idle', 'failed']);
/** Whether a session has what everything here goes by. What an app keeps can be cut short or be of a later version, and one odd row is left out and takes nobody with it. */
const isWhole = (s: SeenSession | null | undefined): boolean => typeof s?.id === 'string' && typeof s.dir === 'string' && isAbsolute(s.dir) && STATUS.has(s.status) && isTime(s.updatedAt) && typeof s.startedAt === 'string' && isTime(Date.parse(s.startedAt));
/** (A title or a model that is no text is none.) */
const plain = <S extends SeenSession>(s: S): S => ({ ...s, title: typeof s.title === 'string' ? s.title : '', model: typeof s.model === 'string' ? s.model : null });

/** Every session that was read well since the server began. What cannot be read is named by its file, and a file that somebody put there can have any name: a page is told only of the ones it can know. */
const met = new Set<string>();
export const isMet = (key: string) => met.has(key);
/** One of each. (Somebody copied a folder of them: the one that was used last is it.) */
const once = (sessions: SeenSession[]) => { const all = new Map<string, SeenSession>(); for (const s of sessions) { const other = all.get(s.id); if (!other || other.updatedAt < s.updatedAt) all.set(s.id, s); } return [...all.values()]; };
interface Asked { found: Promise<Found[]>[]; told: Promise<Found[]>; running: Promise<Running>; unsure: string[]; unread: string[] }
let asks = 0;
/** Every app, asked now. `unsure`: the apps that did not answer in time, single sessions ("grok:<id>") that could not be read, and `PROGRAMS`. `unread`: the apps whose own files did not answer, or have sessions of which none could be read, also where a hook tells of its sessions all the same. `now`: no answer from before will do. */
function askAll(now: boolean, most = LIST): Asked {
  const n = ++asks, unsure: string[] = [], unread: string[] = [], at = performance.now();
  const missEach = (sessions: Found[]) => { unsure.push(...sessions.map(keyOf)); return sessions; };
  return {
    unsure, unread,
    found: Object.entries(SESSION_APPS).map(([app, { read }]) => inTime(Promise.resolve().then(() => read(Date.now() - DAY, now)).then((got) => {
      const { found, broken } = Array.isArray(got) ? { found: got, broken: [] } : got, whole = once(found.filter(isWhole));
      for (const { id } of whole) met.add(`${app}:${id}`);
      if (!whole.length && (found.length || broken.length)) unread.push(app);
      return { broken, found: keep(app, n, whole.map((s) => ({ ...plain(s), app })), broken) };
    }), most).then(({ found, broken }) => { unsure.push(...broken.map((id) => `${app}:${id}`)); return found; }, () => {
      unread.push(app);
      // Antigravity has sessions that only its hook told of: those are known all the same.
      if (app === 'antigravity') return missEach(last(app));
      unsure.push(app);
      return last(app);
    })),
    told: Promise.resolve().then(reportedSessions).then(({ found, broken }) => {
      for (const s of found) met.add(keyOf(s));
      const lost = last('reported').filter((s) => broken.includes(reportFile(s.app, s.id)));
      unsure.push(...lost.map(keyOf));
      return keep('reported', n, found, lost.map((s) => s.id));
    }).catch(() => missEach(last('reported'))),
    running: inTime(agentsRunning(now).then((running) => { for (const p of running.agents) met.add(`${p.cli.id}:${nameless(p)}`); if (!programs || programs.at <= at) programs = { at, running }; return running; }), most).catch(() => {
      unsure.push(PROGRAMS);
      if (!programs || performance.now() - programs.at > 60_000) return NOBODY;
      unsure.push(...programs.running.agents.map((p) => `${p.cli.id}:${nameless(p)}`));
      return programs.running;
    }),
  };
}
/** Stands in `unsure` when the programs that run could not be looked up now. */
const PROGRAMS = 'programs';
/** Whether it is not known how a session ("app:id") stands now. Of an app that does not say itself where a session is open, the programs that run have to tell it. */
export function isUnsure(unsure: string[], key: string): boolean {
  const app = key.slice(0, key.indexOf(':')), known = SESSION_APPS[app];
  return unsure.includes(app) || unsure.includes(key) || (unsure.includes(PROGRAMS) && (!known || (!!known.cli && known.tellsPid !== true)));
}
const NOBODY: Running = { agents: [], hostOf: () => null, ttyOf: () => null, hostAt: () => null };
let programs: { at: number; running: Running } | null = null;
/** What an agent is called here that says nothing of its session: its process, and when that began. */
const nameless = (p: { pid: number; began: number }) => `t${p.pid}-${p.began.toString(36)}`;

// What Local IDE and T3 Code run for themselves (a search, a title) works in their own data folders, and the bot and the chats of earlier
// versions of OpenWorld in its. The clones that Agent Lab worked in are in there too: a session in one of those is work.
// For the title of a chat Local IDE asks a model in a temporary folder of its own, which is gone again a moment later.
const internal = (dir: string) => {
  const at = resolve(dir) + sep;
  if (/^t3code-[a-z]+-title-\w+$/i.test(basename(dir)) && isTemporary(dir)) return true;
  return !at.startsWith(resolve(PATHS.workspaces) + sep) && [dirname(localideStore()), dirname(t3Store()), HOME].some((own) => at.startsWith(resolve(own) + sep));
};
const live = (s: Found) => Number(s.status !== 'idle' && s.status !== 'failed');

async function gather(asked: Asked): Promise<Found[]> {
  const [lists, told, running, known] = await Promise.all([Promise.all(asked.found), asked.told, asked.running,
    Promise.all([localideSessionIds(), t3SessionIds()]).then((ids) => new Set(ids.flat()))]);
  const every = withReports(lists.flat(), told).filter((s) => (s.app === 't3code' ? isThreadId(s.id) : /^[\w-]{8,64}$/.test(s.id))).sort((a, b) => live(b) - live(a) || b.updatedAt - a.updatedAt);
  // What Local IDE and T3 Code run is in the city by them. It takes its seat all the same, or its process would be somebody else.
  const theirs = new Set(every.filter((s) => known.has(s.id) || internal(s.dir))), all = every.filter((s) => !theirs.has(s)), { places, alone } = seatsOf(every, running, theirs);
  noteTerminals(running.agents.map((p) => p.host?.name));
  const more = alone.filter((p) => !internal(p.dir)).map((p): Found => ({ app: p.cli.id, id: nameless(p), dir: p.dir, label: p.cli.name, title: '', model: null, status: atWork(p) ? 'running' : 'idle', startedAt: new Date(p.began).toISOString(),
    updatedAt: Math.max(p.began, lastWrote(p)), nameless: true, place: { seat: { pid: p.pid, tty: p.tty, host: p.host, dir: p.dir }, sure: true } }));
  return [...more, ...all.map((s) => { const place = places.get(s); return place ? { ...s, place } : s; })].slice(0, MOST).sort((a, b) => b.updatedAt - a.updatedAt);
}
let latest: { at: number; found: Promise<Found[]> } | null = null;
/** Every session on this computer that is open or was used today. Asked for often, looked up every few seconds. */
export function localSessions(): Promise<Found[]> {
  if (process.env.OPENWORLD_LOCAL_SESSIONS === '0') return Promise.resolve([]);
  if (latest && performance.now() - latest.at < 4500) return latest.found;
  const found = gather(askAll(false));
  latest = { at: performance.now(), found };
  return found;
}
/** The same list, looked up now whatever was looked up before. What is named in `unsure` is as it was last known (`isUnsure`). `unread`: the apps that could not be read (askAll). `most`: how long each may take. */
export async function freshSessions(most = LIST): Promise<{ found: Found[]; unsure: string[]; unread: string[] }> {
  if (process.env.OPENWORLD_LOCAL_SESSIONS === '0') return { found: [], unsure: [], unread: [] };
  const asked = askAll(true, most), found = gather(asked);
  latest = { at: performance.now(), found };
  return { found: await found, unsure: asked.unsure, unread: asked.unread };
}
export const forgetLocalSessions = () => { latest = null; };
/**
 * How one session stands this very moment, by its own app and its hook alone (as in `withReports`). Only that reader is asked, and
 * for what was used since shortly before the last change that is known of it. (Two files of one session do not have the same time.
 * One that is not found like that is looked for among all of today.) null: it is not there, or could not be read.
 */
export async function standsNow(app: string, id: string): Promise<Pick<Found, 'status' | 'unended'> | null> {
  if (process.env.OPENWORLD_LOCAL_SESSIONS === '0') return null;
  const day = Date.now() - DAY, had = said.get(app)?.found.find(({ session }) => session.id === id)?.session, read = SESSION_APPS[app]?.read;
  const look = async (after: number): Promise<Found[]> => {
    const got = await read!(after, true), { found, broken } = Array.isArray(got) ? { found: got, broken: [] as string[] } : got;
    if (broken.includes(id)) throw new Error('It could not be read');
    return found.filter((s) => s?.id === id && isWhole(s)).map((s) => ({ ...plain(s), app }));
  };
  try {
    const own = async () => { if (!read) return []; const near = had && had.updatedAt - 60_000 > day ? await look(had.updatedAt - 60_000) : []; return near.length ? near : look(day); };
    const mine = await inTime(own(), PRESSED), report = reportOn(app, id);
    // (What its hook said is there and cannot be read: then it is not known how it stands.)
    if (report === 'unknown') return null;
    const [s] = withReports(mine, report ? [told(report)] : []);
    // (Its own app has a store here, or files, and this one is not in them: then a hook alone does not say enough to type by.)
    return s ? { status: s.status, ...(s.unended || (app in SESSION_APPS && !mine.length && s.status === 'idle') ? { unended: true } : {}) } : null;
  } catch { return null; }
}
/** When one session was last read to be at work, if that is the last that is known of it, else 0. Nothing is read for this: the page asks for the list all the time. */
export const seenAtWork = (app: string, id: string): number => { const seen = [...lastKnown(app), ...lastKnown('reported')].find(({ session: s }) => s.app === app && s.id === id && s.status === 'running'); return seen ? Date.now() - (performance.now() - seen.at) : 0; };

/** The folders a Codex session that began then can be in: one for each day, by the clock of this computer. */
const codexDays = (began: string) => [-1, 0, 1].map((d) => new Date(Date.parse(began) + d * DAY)).map((d) => join(codexHome(), 'sessions', String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')));
/** The files one session is kept in, the last written first. None: it has none, or not one that is read here. */
export function sessionFiles(app: string, id: string, began: string): string[] {
  if (process.env.OPENWORLD_LOCAL_SESSIONS === '0' || !/^[\w-]{8,64}$/.test(id)) return [];
  const root = join(grokHome(), 'sessions'), claude = app === 'claude' ? claudeFile(id) : null;
  const files = claude ? [claude] : app === 'codex' ? codexDays(began).flatMap((dir) => list(dir).filter((f) => f.endsWith(`${id}.jsonl`)).map((f) => join(dir, f)))
    : app === 'grok' ? list(root).map((dir) => join(root, dir, id, 'chat_history.jsonl')) : [];
  return files.map((file) => ({ file, at: touched(file) })).filter(({ at }) => at).sort((a, b) => b.at - a.at).map(({ file }) => file);
}

const over = (s: Found) => s.status === 'idle' || s.status === 'failed';
const publicRun = (s: Found, projectId: string): LocalIdeRun => ({
  id: keyOf(s), sessionId: keyOf(s), residentId: createHash('sha256').update(keyOf(s)).digest('hex').slice(0, 16), projectId,
  // (Short, and without anything private: what was asked can be in it.)
  title: cleanTitle(s.title), doing: s.doing, provider: s.label, model: s.model, startedAt: s.startedAt,
  status: s.status === 'idle' ? (s.cut ? 'interrupted' : 'completed') : s.status, finishedAt: over(s) ? new Date(s.updatedAt).toISOString() : null, ...wayOf(s),
});

/** The city's list of work with these sessions in it. A project Local IDE has too stays one building. (Unless Operations knows better: what is called the same and is another business, or none, is another project.) */
export function withLocalSessions(activity: LocalIdeActivity | null, sessions: Found[], businessAt: BusinessAt = () => null): LocalIdeActivity {
  const base = activity ?? { projects: [], active: [], recent: [], inbox: [] };
  const projects = [...base.projects], active = [...base.active], recent = [...base.recent], projectFor = projectsOf(sessions, businessAt, base.projects);
  // A store that was copied from one app to the other has the same runs in both. They are Local IDE's here. (It names a thread by the run that is in line.)
  const there = new Set([...active, ...recent].map((r) => r.id));
  for (const s of sessions) {
    if ([s.run, s.inLine].some((run) => run && there.has(run))) continue;
    const here = projectFor(s), id = folderId(here), business = businessAt(here.place)?.id, known = base.projects.filter((p) => nameKey(p.name) === nameKey(here.name) && businessIn(p, businessAt) === business);
    // Local IDE has it under this name too, and only once.
    let project = here.ours ?? (known.length === 1 ? known[0] : projects.find((p) => p.id === id));
    if (!project) { projects.push(project = { id, name: here.name }); notePlace(project, here.place); }
    const run = publicRun(s, project.id);
    notePlace(run, s.dir);
    (over(s) ? recent : active).push(run);
  }
  recent.sort((a, b) => (b.finishedAt ?? '').localeCompare(a.finishedAt ?? ''));
  return withoutEmpty({ ...base, projects, active, recent: recent.slice(0, 160) });
}
