// Clips recorded in the game (an HQ's orbit, flyover or history replay), saved locally in
// ~/.openworld/clips. Like photos.ts: the browser sends the finished file, we check it is what it
// says it is, give it our own name and keep a small sidecar with what it shows. While private repos are hidden only the
// clips of repos that are known to be public are listed and sent, and it is not said where they are. The others stay
// where they are. A repo is told by GitHub's id of it, as its name can go to another one.
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import express, { type Express, type Request, type Response } from 'express';
import type { ClipInfo, ServerMsg } from '../shared/types.ts';
import { PATHS, logEvent } from './config.ts';
import { hidingPrivate, onReposChanged, publicRepos, repoById } from './github.ts';

const DIR = join(PATHS.home, 'clips');
mkdirSync(DIR, { recursive: true });
/** A 20 second 1080p clip is 15 to 40 MB; nothing we record comes near this. */
const LIMIT = '96mb';
const NAME = /^[\w-]+\.(mp4|webm)$/;
const clean = (v: unknown, max: number) => String(v ?? '').replace(/[^\p{L}\p{N} ._-]/gu, '').slice(0, max);
const shown = (file: string) => (file.startsWith(homedir()) ? `~${file.slice(homedir().length)}` : file);

/** Whether this very repo is known to be public at this moment: by GitHub's id of it, and still under that name. */
function nowPublic(id: string, name: string): boolean {
  const now = repoById(id);
  return now?.isPrivate === false && now.name.toLowerCase() === name.toLowerCase();
}

/**
 * The clips that are being filmed, or were and are not saved yet, each of a repo that was public when it began. They are
 * followed here, because a page can hear late of a change, or never: one goes with the first list that does not have its
 * repo as public, or with no list at all, and no later list brings it back. `over`: its last frame is in, and what happens
 * to the repo after that is another matter (mayShow).
 */
const takes = new Map<string, { id: string; name: string; over: boolean }>();
/** Most are given up without a word (Esc, a closed page). The oldest go first, and what they were of is unknown then. */
const TAKES = 32;
function followTakes() {
  for (const [key, take] of takes) if (!take.over && !nowPublic(take.id, take.name)) takes.delete(key);
}
/** Whether a clip that is being saved was filmed, from its first frame to its last, while this repo was public. It can be told once. */
function filmedInPublic(key: unknown, id: string, name: string): boolean {
  const take = typeof key === 'string' ? takes.get(key) : undefined;
  if (take) takes.delete(key as string);
  return !!take?.over && take.id === id && take.name.toLowerCase() === name.toLowerCase();
}

/**
 * What was written down about a clip when it was saved. `repoId`: the repo it was made of, if that was public then.
 * `altered`: its project is not called just that, so no repo is.
 */
function noted(name: string): Partial<ClipInfo> & { repoId?: string; altered?: boolean } {
  try { return JSON.parse(readFileSync(join(DIR, `${name}.json`), 'utf8')) ?? {}; } catch { return {}; /* no sidecar */ }
}

/**
 * Whether a clip may be seen at this moment. While private repos are hidden that takes a repo which is known to be public
 * now, and is the very one it was made of: a clip of a private or unknown one, one that was saved without a name or an id
 * (as all were before), and one whose sidecar is gone or makes no sense may not.
 */
function mayShow(name: string): boolean {
  if (!hidingPrivate()) return true;
  const { repo, repoId, altered } = noted(name);
  return typeof repo === 'string' && typeof repoId === 'string' && !altered && nowPublic(repoId, repo);
}

/** The clips that are being sent right now. */
const sending = new Map<Response, string>();
/** Private repos were hidden, or the list of repos is another one: a clip that is still on its way and may not be seen any more ends there. */
export function cutHiddenClips() {
  for (const [res, name] of sending) if (!mayShow(name)) res.destroy();
}

/** For the pages: which clips they may go on showing while private repos are hidden. */
export const clipRepos = (): ServerMsg => ({ type: 'clips:public', repos: publicRepos() });

function info(name: string): ClipInfo {
  const meta = noted(name);
  const file = join(DIR, name);
  return {
    name, url: `/api/clips/${name}`, path: hidingPrivate() ? '' : shown(file),
    repo: meta.repo ?? '', kind: meta.kind ?? '', aspect: meta.aspect ?? '',
    bytes: existsSync(file) ? statSync(file).size : 0,
    takenAt: name.slice(0, 19).replace(/-(\d\d)-(\d\d)$/, ':$1:$2'),
  };
}

export function registerClips(app: Express, tell: (msg: ServerMsg) => void = () => {}) {
  onReposChanged(() => { followTakes(); cutHiddenClips(); tell(clipRepos()); });
  // Asked for again each time, and kept by no cache: what may be seen now may be hidden later.
  app.use('/api/clips', (_req: Request, res: Response, next: () => void) => { res.setHeader('Cache-Control', 'no-store'); next(); });

  // Before the first frame and after the last one. The answer is a plain no for a private repo and for one that is not known
  // alike, and for a take that is gone, over already or never was.
  app.post('/api/clip-takes', (req: Request, res: Response) => {
    const id = String(req.query.repoId ?? ''), name = String(req.query.repo ?? ''), take = nowPublic(id, name) ? randomUUID() : '';
    if (take) {
      if (takes.size >= TAKES) takes.delete(takes.keys().next().value!);
      takes.set(take, { id, name, over: false });
    }
    res.json({ take });
  });
  app.post('/api/clip-takes/:take/end', (req: Request, res: Response) => {
    const take = takes.get(String(req.params.take)), was = !!take && !take.over;
    if (take) take.over = true;
    res.json({ public: was });
  });

  app.post('/api/clips', express.raw({ type: ['video/mp4', 'video/webm'], limit: LIMIT }), (req: Request, res: Response) => {
    const body = req.body as Buffer;
    if (!Buffer.isBuffer(body) || body.length < 1024) { res.status(400).json({ error: 'expected a video' }); return; }
    // Trust the bytes, not the header: MP4 says "ftyp" at byte 4, WebM starts with the EBML magic.
    const mp4 = body.subarray(4, 8).toString('latin1') === 'ftyp';
    const webm = body.readUInt32BE(0) === 0x1a45dfa3;
    if (!mp4 && !webm) { res.status(400).json({ error: 'expected an MP4 or WebM video' }); return; }
    const kind = clean(req.query.kind, 16).replace(/[^a-z]/g, '') || 'clip';
    const aspect = req.query.aspect === '9:16' ? '9:16' : '16:9';
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const name = `${stamp}-${kind}.${mp4 ? 'mp4' : 'webm'}`;
    writeFileSync(join(DIR, name), body);
    const said = String(req.query.repo ?? ''), repo = clean(said, 100);
    // The page says which repo it filmed: one that has the name by now can be another. It is written down when that was public
    // all the while by what was seen here, also if there is no list of repos at this moment. Whoever saves one without a take
    // (it was not filmed by this page) has only what is known now. Never one that is private as far as is known here.
    const id = String(req.query.repoId ?? ''), known = repoById(id);
    const wasPublic = req.query.take === undefined ? !!known : filmedInPublic(req.query.take, id, said);
    const repoId = /^[\w=+/-]{1,200}$/.test(id) && wasPublic && (!known || known.isPrivate === false) ? id : '';
    writeFileSync(join(DIR, `${name}.json`), JSON.stringify({ repo, ...(repoId ? { repoId } : {}), kind, aspect, seconds: Math.min(120, Number(req.query.seconds) || 0), ...(repo === said ? {} : { altered: true }) }));
    logEvent('clip_file_saved', { kind, aspect, bytes: body.length });
    // For the page that has it open: whether it can ever be told what it is of. It does not say why not.
    const unclassified = repoId && repo && repo === said ? {} : { unclassified: true } as const;
    // Hidden, by now or all along: it is saved, and that is all that is said of it.
    res.json({ ...(mayShow(name) ? info(name) : { name: '', url: '', path: '', repo: '', kind, aspect, bytes: body.length, takenAt: '', hidden: true }), ...unclassified } satisfies ClipInfo);
  });

  app.get('/api/clips', (_req: Request, res: Response) => {
    const all = readdirSync(DIR).filter((f) => NAME.test(f)).sort().reverse();
    res.json((hidingPrivate() ? all.filter(mayShow) : all).slice(0, 60).map(info));
  });

  app.get('/api/clips/:name', (req: Request, res: Response) => {
    const name = String(req.params.name);
    // One that is hidden is answered like one that is not there, whoever had the link before.
    if (!NAME.test(name) || !existsSync(join(DIR, name)) || !mayShow(name)) { res.status(404).end(); return; }
    sending.set(res, name);
    res.once('close', () => sending.delete(res));
    // sendFile answers Range requests, so the preview can seek.
    res.sendFile(name, { root: DIR, headers: { 'Content-Type': name.endsWith('.mp4') ? 'video/mp4' : 'video/webm' } });
  });

  // What went wrong can have the folder in it, and that can have a private name: while they are hidden only that it did is said.
  app.use('/api/clips', (err: { status?: unknown } | null, _req: Request, res: Response, next: (err: unknown) => void) => {
    if (!hidingPrivate() || res.headersSent) { next(err); return; }
    res.status(typeof err?.status === 'number' ? err.status : 500).json({ error: 'That did not work.' });
  });
}
