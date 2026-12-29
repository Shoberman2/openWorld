// Sessions that an app tells of itself, because its owner added OpenWorld's hook to it (bin/report-session.mjs). This is for
// apps that offer no other way to see their sessions, and for programs of your own: a nightly build, a scheduler, a queue of
// jobs. Nothing is here until somebody sets that up. Each session is one small file in ~/.openworld/sessions that says which
// app, which id, which folder and how it stands. A program of your own ("other") can give itself a name, and each job a
// title, a line on how it went and a link on this computer. A file with a field that is not known here is not used at all.
import { createHash } from 'node:crypto';
import { closeSync, constants as FS, fstatSync, lstatSync, openSync, readdirSync, readFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { isToldName, LOCAL_LINK } from '../shared/work.ts';
import { HOME } from './config.ts';
import { READ } from './last-lines.ts';
import type { Said } from './session-types.ts';

const DAY = 86_400_000;
export const REPORTED = ['antigravity', 'gemini', 'cursor', 'opencode', 'other'] as const;
export type ReportedApp = (typeof REPORTED)[number];
const STATES = ['working', 'waiting', 'idle', 'failed'] as const;
export interface Report {
  app: ReportedApp;
  id: string;
  dir: string;
  state: (typeof STATES)[number];
  /** When this was said, and when the turn it is about began. */
  at: number;
  since: number;
  model: string | null;
  /** Which Antigravity it is of. */
  surface: 'app' | 'cli' | 'ide' | null;
  /** Of a program of your own: what it is called, what this job is, how it stands or why it failed, and where to look at it. */
  name: string | null;
  title: string;
  note: string;
  link: string | null;
}
const FIELDS = new Set(['v', 'app', 'id', 'dir', 'state', 'at', 'since', 'model', 'surface']);
/** Only a program of your own says these. */
const ITS_OWN = new Set(['name', 'title', 'note', 'link']);
/** Words of a program, as one line of at most so many letters. */
const line = (said: unknown, most: number) => (typeof said === 'string' ? said.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, most) : '');

/** What a file says, or null when it is not one of these, or older than a day. */
export function reportOf(said: unknown, now = Date.now()): Report | null {
  if (!said || typeof said !== 'object' || Array.isArray(said) || Object.keys(said).some((key) => !FIELDS.has(key) && !((said as { app?: unknown }).app === 'other' && ITS_OWN.has(key)))) return null;
  const r = said as Record<string, unknown>, at = Date.parse(String(r.at)), since = Date.parse(String(r.since ?? r.at));
  if (r.v !== 1 || !REPORTED.includes(r.app as ReportedApp) || !STATES.includes(r.state as Report['state'])) return null;
  if (typeof r.id !== 'string' || !/^\w[\w-]{7,63}$/.test(r.id) || typeof r.dir !== 'string' || !isAbsolute(r.dir) || /[\u0000-\u001f\u007f]/.test(r.dir)) return null;
  // (A clock that is a minute ahead is not a session of tomorrow.)
  if (!(at > now - DAY && at < now + 60_000) || !(since <= at)) return null;
  const own = r.app === 'other';
  return { app: r.app as ReportedApp, id: r.id, dir: r.dir, state: r.state as Report['state'], at, since,
    name: own && typeof r.name === 'string' && isToldName(r.name) ? r.name : null, title: own ? line(r.title, 200) : '', note: own ? line(r.note, 600) : '', link: own && typeof r.link === 'string' && LOCAL_LINK.test(r.link) ? r.link : null,
    model: typeof r.model === 'string' && /^[\w.:/ -]{1,80}$/.test(r.model) ? r.model : null, surface: r.app === 'antigravity' && ['app', 'cli', 'ide'].includes(r.surface as string) ? r.surface as Report['surface'] : null };
}
/** The file of a session: its app, and a sum of its id. */
export const reportFile = (app: string, id: string) => `${app}-${createHash('sha256').update(id).digest('hex').slice(0, 32)}.json`;

/** What one file says: a report, null for one that is none or older than a day, or 'unread' while it cannot be read. It fails when there is no such file. */
function readOne(dir: string, name: string): { said: unknown; report: Report | null } | 'unread' {
  // A plain small file, and nothing a link leads to.
  const fd = openSync(join(dir, name), READ | (FS.O_NOFOLLOW ?? 0));
  try {
    const info = fstatSync(fd);
    if (!info.isFile() || info.size > 4096) return { said: undefined, report: null };
    let said: unknown;
    try { said = JSON.parse(readFileSync(fd, 'utf8')); } catch { return 'unread'; }
    const report = reportOf(said);
    return { said, report: report && name === reportFile(report.app, report.id) ? report : null };
  } finally { closeSync(fd); }
}
const reports = () => join(HOME, 'sessions');
/** What its hook said last of one session, by the name of its file, however many others there are. null: nothing, or not today. 'unknown': there is something, and it cannot be read or is not one that is known here. */
export function reportOn(app: string, id: string, dir = reports()): Report | null | 'unknown' {
  try {
    const one = readOne(dir, reportFile(app, id));
    if (one === 'unread' || one.report) return one === 'unread' ? 'unknown' : one.report;
    // (One that would have been fine when it was written is only old.)
    const at = Date.parse(String((one.said as { at?: unknown } | null | undefined)?.at)), then = at <= Date.now() - DAY ? reportOf(one.said, at) : null;
    return then && then.app === app && then.id === id ? null : 'unknown';
  } catch (e) { return ['ENOENT', 'ENOTDIR'].includes((e as NodeJS.ErrnoException).code ?? '') ? null : 'unknown'; }
}

/** No more of them are read than this. */
const MOST = 500;
/** `broken`: files that are there and could not be read this time: one that is being written is no JSON yet. */
export function readReports(dir = reports()): { found: Report[]; broken: string[] } {
  let names: string[];
  try { names = readdirSync(dir); } catch (e) { if (['ENOENT', 'ENOTDIR'].includes((e as NodeJS.ErrnoException).code ?? '')) return { found: [], broken: [] }; throw e; }
  const found: Report[] = [], broken: string[] = [];
  names = names.filter((n) => /^[a-z]+-[0-9a-f]{32}\.json$/.test(n));
  if (names.length > MOST) {
    const at = (name: string) => { try { return lstatSync(join(dir, name)).mtimeMs; } catch { return 0; } };
    names = names.map((name) => ({ name, at: at(name) })).sort((a, b) => b.at - a.at).slice(0, MOST).map(({ name }) => name);
  }
  for (const name of names) {
    try {
      const one = readOne(dir, name);
      if (one === 'unread') broken.push(name); else if (one.report) found.push(one.report);
    } catch (e) { if (!['ENOENT', 'ELOOP'].includes((e as NodeJS.ErrnoException).code ?? '')) broken.push(name); }
  }
  return { found, broken };
}
/** What a program said last of one of its jobs: there is no talk to read. */
export function reportedWords(id: string): Said[] {
  const it = readReports().found.find((r) => r.app === 'other' && r.id === id);
  return it?.note ? [{ from: 'agent', text: it.note, at: new Date(it.at).toISOString() }] : [];
}
