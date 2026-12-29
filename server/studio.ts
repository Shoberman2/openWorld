// Operations in the city: the picture of it that every page on this computer gets, and what you open or say there from OpenWorld's
// own window. (Its questions are answered in Operations itself.) It looks by itself, and tells the pages when what they show is
// different. What a page may know is in shared/studio.ts, how it is made in studio-words.ts, and the line to Operations in studio-engine.ts.
import { createHash, timingSafeEqual } from 'node:crypto';
import type { Express, Request, Response } from 'express';
import type { Ops, OpsLook } from '../shared/botMind.ts';
import { NO_STUDIO, type StudioFeed } from '../shared/studio.ts';
import type { ServerMsg } from '../shared/types.ts';
import { loopback } from './guard.ts';
import { ask, listen, SAY, studioAddress, type Address } from './studio-engine.ts';
import { actsOf, NO_ACTS, type Acts } from './studio-acts.ts';
import { openOnMac, openThere, type Open } from './studio-open.ts';
import { lookAt, opsFor } from './studio-talk.ts';
import { businessRows, feedOf, isOverview, isRow, repoName, rows, type Row } from './studio-words.ts';

/** In milliseconds: how often it looks, how close together two looks can be, how soon after a miss, how long somebody waits for the very first one, how long a line may be silent, and how long it is known where a business is, or that this could not be found out. `resend`: when a message is sent again. `acts`: how often it is asked what every AI tool did. (The tests have less time.) */
export const PACE = { every: 15_000, burst: 1000, again: 2000, first: 9000, quiet: 45_000, places: 3_600_000, unplaced: 60_000, resend: [1000, 2000, 4000], acts: 60_000 };

/** Where a business is: its folder on this computer, which no page ever gets, and its repository on GitHub. */
export interface Premises { id: string; name: string; folder: string | null; repo: string | null }
export interface Seen { feed: StudioFeed; places: Premises[]; port: number; /** Which business a session is for, where Operations knows it better than its folder says (studio-acts.ts). */ whose?: Acts['whose'] }
/** Without Operations. */
export const NOTHING: Seen = { feed: NO_STUDIO, places: [], port: 4477 };

/** Keeps looking at Operations. `idle`: not now, nobody may see it. `told`: it was looked at, and may be different. */
export function watchStudio(at: Address, idle: () => boolean, told: () => void, pace = PACE) {
  let seen: Seen = { ...NOTHING, port: at.port }, last: { overview: Row; waiting: Row[] } | null = null, misses = 0, half = false, stopped = false;
  let began = -Infinity, due = Infinity, timer: NodeJS.Timeout | undefined, looking: Promise<void> | null = null, again = false;
  let line: (() => void) | null = null, breaks = 0, lineFrom = -Infinity, locating = false;
  let acts: Acts = NO_ACTS, actsFrom = -Infinity, reading = false;
  const premises = new Map<string, { folder: string | null; repo: string | null; until: number }>(), clock = () => performance.now();
  /** Reads something there, unless it was hidden meanwhile. */
  const read = (path: string) => ask(at, path, undefined, undefined, () => !stopped && !idle());

  /** Looks in so long, or earlier where that was wanted already. */
  const soon = (ms: number) => {
    if (stopped || clock() + ms >= due) return;
    due = clock() + ms; clearTimeout(timer);
    (timer = setTimeout(() => { due = Infinity; if (looking) again = true; else void look(); }, ms)).unref();
  };
  /** Something changed there. Many changes at once are one look. */
  const heard = () => soon(Math.max(pace.burst / 4, began + pace.burst - clock()));
  const hangUp = () => { line?.(); line = null; };
  /** Follows what changes there. A line that breaks off again and again is tried less and less often: there still is the look every so often. */
  const follow = () => {
    const from = clock();
    line = listen(at, heard, () => { line = null; breaks = clock() - from > pace.every ? 0 : breaks + 1; lineFrom = clock() + Math.min(20 * pace.every, pace.again * 2 ** breaks); heard(); }, pace.quiet);
  };

  const show = (next: Seen) => { seen = next; told(); };
  /** The picture by the last look that got one, and by what is known of the folders now. */
  const paint = (state: StudioFeed['state']) => {
    if (!last) return show({ ...seen, feed: { ...seen.feed, state } });
    const feed = feedOf(last.overview, last.waiting, new Map([...premises].map(([id, { repo }]) => [id, repo])));
    const places = feed.businesses.map(({ id, name, repo }): Premises => ({ id, name, repo, folder: premises.get(id)?.folder ?? null }));
    // (The same list as long as it says the same: what is made of it is kept.)
    show({ feed: { ...feed, state, work: [...feed.work, ...acts.more] }, places: JSON.stringify(places) === JSON.stringify(seen.places) ? seen.places : places, port: at.port, whose: acts.whose });
  };

  async function once(): Promise<void> {
    began = clock(); due = Infinity; clearTimeout(timer);
    if (idle()) return hangUp();
    const got = await read('/api/overview');
    if (stopped) return;
    // (Hidden meanwhile: then nobody is asked for the rest.)
    if (idle()) return hangUp();
    if (!got.ok && got.why === 'off') { hangUp(); premises.clear(); misses = 0; last = null; acts = NO_ACTS; actsFrom = -Infinity; return show({ ...NOTHING, port: at.port }); }
    // One miss is none: this computer can be busy, or it is just being started again.
    if (!got.ok || !isOverview(got.body)) { half = false; if (++misses > 1 || seen.feed.state !== 'on') paint('away'); return; }
    const businesses = businessRows(got.body), waits = rows(got.body.needs_you).some((q) => q.task) || businesses.some((p) => isRow(p.work) && !!p.work.needs_you);
    // Of the work that waits for an answer, only its questions and how many there are is in there.
    const waiting = waits ? await read('/api/tasks?state=needs_you&limit=200') : null;
    if (stopped) return;
    if (idle()) return hangUp();
    // It went away in the middle of this look, or something went wrong there: then there was none, and what was known stays whole.
    const lost = !!waiting && !waiting.ok && waiting.why !== 'no', now = got.body;
    if (lost && last && !half) { half = true; misses = 1; return; }
    // (When this is the one thing that it never tells, the rest is there. And so is what waited before, unless the rest says that it does not any more.)
    const over = new Set(lost ? [now.failures, now.running, now.next, now.done_today].flatMap(rows).map((t) => t.id) : []), none = new Set(businesses.filter((p) => isRow(p.work) && p.work.needs_you === 0).map((p) => p.id));
    half = lost;
    misses = 0; last = { overview: now, waiting: waiting?.ok ? rows(waiting.body.tasks) : lost ? (last?.waiting ?? []).filter((t) => !over.has(t.id) && !none.has(t.project)) : [] };
    const ids = new Set(businesses.map((p) => p.id as string));
    for (const id of premises.keys()) if (!ids.has(id)) premises.delete(id);
    for (const p of businesses) if (typeof p.path === 'string') premises.set(p.id as string, { folder: p.path, repo: repoName(p.repo), until: Infinity });
    paint('on');
    if (!line && clock() >= lineFrom) follow();
    void locate(businesses.map((p) => p.id as string));
    void ofEveryTool(ids);
  }
  /** What every AI tool did in the last day. That is a long list, so it is read once a minute. (An older Operations says no: it is asked again as rarely.) */
  async function ofEveryTool(ids: Set<string>): Promise<void> {
    if (reading || clock() - actsFrom < pace.acts) return;
    reading = true; actsFrom = clock();
    try {
      const did = await read('/api/activity?hours=24');
      if (stopped || idle() || !last) return;
      // (No answer is no news, and neither is one that went wrong there: what was known stays. Only a Operations that does not know the question has nothing of it.)
      if (did.ok || did.status === 404) acts = did.ok ? actsOf(did.body, ids) : NO_ACTS;
      paint(seen.feed.state);
    } catch { /* A shape that nobody has thought of: it is read again in a minute. */ } finally { reading = false; }
  }
  const look = (): Promise<void> => (looking ??= once().catch(() => { /* Nothing in there is known to fail. It is looked at again. */ }).finally(() => {
    looking = null;
    if (again) { again = false; heard(); }
    soon(idle() ? pace.every : misses ? Math.min(pace.every, pace.again * 2 ** (misses - 1)) : line || seen.feed.state !== 'on' ? pace.every : Math.min(pace.every, Math.max(pace.burst / 4, lineFrom - clock())));
  }));

  /** Where each business is. That is asked for one by one, so: two at a time, the ones that matter most first, and once an hour. */
  async function locate(ids: string[]): Promise<void> {
    const missing = ids.filter((id) => (premises.get(id)?.until ?? -Infinity) <= clock());
    if (locating || !missing.length) return;
    locating = true;
    const some = async () => {
      for (let id = missing.shift(); id && !stopped && !idle(); id = missing.shift()) {
        const got = await read(`/api/projects/${encodeURIComponent(id)}`), p = got.ok && isRow(got.body.project) ? got.body.project : null, had = premises.get(id);
        // Nobody there to ask: it is taken up again with the next look that finds somebody. (One that cannot be told does not keep the others from it.)
        if (!got.ok && (got.why === 'off' || got.why === 'away')) { missing.length = 0; return; }
        premises.set(id, p ? { folder: typeof p.path === 'string' ? p.path : null, repo: repoName(p.repo), until: clock() + pace.places } : { folder: had?.folder ?? null, repo: had?.repo ?? null, until: clock() + pace.unplaced });
      }
    };
    await Promise.all([some(), some()]).catch(() => { /* As above. */ });
    locating = false;
    if (!stopped && last) paint(seen.feed.state);
  }

  let first = look();
  return {
    /** How it stands. Whoever asks right after the start waits a moment for the first look. */
    async now(): Promise<Seen> { let late: NodeJS.Timeout | undefined; await Promise.race([first, new Promise<void>((ok) => { (late = setTimeout(ok, pace.first)).unref(); })]); clearTimeout(late); return seen; },
    seen: () => seen,
    heard,
    /** It may be seen again, or may not any more. */
    turned() { first = look(); },
    stop() { stopped = true; clearTimeout(timer); hangUp(); },
  };
}

let mine: ReturnType<typeof watchStudio> | null = null;
/** How Operations stands, for the city's list of work. Without a server (a test, a command) there is none. */
export const studioNow = async (): Promise<Seen> => (mine ? mine.now() : NOTHING);

// ---------- what a page can ask ----------

const HIDDEN = 'Private projects are hidden.', NOT_THIS_WINDOW = 'Only the window of the OpenWorld app opens Operations for you. Open it yourself, or use that window.';
const sum = (words: string) => createHash('sha256').update(words).digest();
/**
 * Whether a page is OpenWorld's own window. The desktop app makes a new key each time it starts, and its window alone sends it
 * along. It is taken out of the environment here, so that no agent that is started from this server gets it.
 */
function windowRule(env: NodeJS.ProcessEnv): (req: Request) => boolean {
  const key = env.OPENWORLD_WINDOW_KEY ? sum(env.OPENWORLD_WINDOW_KEY) : null;
  delete env.OPENWORLD_WINDOW_KEY;
  return (req) => { const said = req.headers['x-openworld-window']; return !!key && typeof said === 'string' && timingSafeEqual(sum(said), key); };
}

interface Reply { status?: number; body: object }
/** `error` is for whoever looks at how a request went, and `say` for whoever shows what came of it. */
const no = (say: string, status?: number): Reply => ({ status, body: { ok: false, say, error: say } });

/** `hidden`: private projects are, so there is nothing of it. `send`: news for the pages on this computer (live.ts). */
export function registerStudio(app: Express, hidden: () => boolean, send: (msg: ServerMsg) => void, at = studioAddress(), pace = PACE, open: Open = openOnMac) {
  const isWindow = windowRule(process.env), quiet = (feed: StudioFeed) => JSON.stringify({ ...feed, at: '' });
  let told = quiet(NO_STUDIO);
  /** (Only when a page would get something else now. The time of the last look is no news.) */
  const tell = () => { const now = quiet(hidden() ? NO_STUDIO : studio.seen().feed); if (now !== told) { told = now; send({ type: 'studio:changed' }); } };
  const studio = mine = watchStudio(at, hidden, () => tell(), pace);

  type Act = (req: Request, res: Response) => Promise<Reply>;
  /**
   * Only this computer hears of it, and to `act` for you takes OpenWorld's own window. While private projects are hidden there is `nothing`,
   * also when they are hidden while the answer is made: then what was done is done, and it only says whether it was.
   */
  const own = (yours: boolean, nothing: Reply, act: Act) => (req: Request, res: Response) => {
    const reply = ({ status = 200, body }: Reply) => { if (!res.headersSent) res.status(status).json(body); };
    res.setHeader('Cache-Control', 'no-store');
    if (!loopback(req.socket.remoteAddress)) return reply(no('Look at this on the computer that runs OpenWorld.', 403));
    if (yours && !isWindow(req)) return reply(no(NOT_THIS_WINDOW, 403));
    if (hidden()) return reply(nothing);
    // (What went wrong in here is not told on: it can have anything in it.)
    act(req, res).catch(() => no(SAY.no, 500)).then((got) => reply(!hidden() ? got : yours && (got.body as { ok?: unknown }).ok === true ? { body: { ok: true, say: HIDDEN } } : nothing));
  };
  const HUSH = no(HIDDEN, 403);

  app.get('/api/studio', own(false, { body: NO_STUDIO }, async (req) => { const { feed } = await studio.now(); return { body: { ...feed, yours: feed.state !== 'off' && isWindow(req) } }; }));

  app.post('/api/studio/open', own(true, HUSH, async (req) => ({ body: await openThere(at, isRow(req.body) ? req.body.place : null, isRow(req.body) ? req.body.app : null, open, () => !hidden()) })));

  return {
    /** Operations for one message of the talk in the corner (bot.ts). Only one from OpenWorld's own window may be passed on to it. Null when it is not there. */
    operations(req: Request, place?: unknown): Ops | OpsLook | null {
      if (hidden() || studio.seen().feed.state !== 'on' || !loopback(req.socket.remoteAddress)) return null;
      const feed = () => studio.seen().feed;
      return isWindow(req) ? opsFor(at, { feed, hidden, heard: studio.heard, resend: pace.resend }, place) : lookAt({ feed });
    },
    /** Private projects were hidden, or are shown again. */
    turned() { tell(); studio.turned(); },
    stop() { studio.stop(); if (mine === studio) mine = null; },
  };
}
