// A small Operations for the tests. It answers like the real one, about made-up businesses, and can be made to answer wrongly.
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestContext } from 'node:test';
import type { StudioFeed } from '../shared/studio.ts';
import type { Row } from './studio-words.ts';
import type { PACE } from './studio.ts';

export const KEY = 'sample-key-hunter2-0123456789abcdef';
/** Puts the key where Operations keeps it. */
export function putKey(home: string, key = KEY, mode = 0o600): string {
  const file = join(home, 'engine', 'app-key');
  mkdirSync(join(home, 'engine'), { recursive: true }); writeFileSync(file, key); chmodSync(file, mode);
  return file;
}

/** (By one clock, so that the same thing made twice is the same.) */
const HERE = Date.now(), ago = (minutes: number) => new Date(HERE - minutes * 60_000).toISOString();
export const card = (id: string, more: Row = {}): Row => ({ id, seq: 1, project: 'bakery', title: `Do ${id}`, department: 'engineering', kind: 'agent', role: 'fix', state: 'running', who: 'Claude Opus', link: null, summary: null, error: null, approval: null, waiting_for: null, created_at: ago(90), started_at: ago(60), ended_at: null, ...more });
export const question = (id: string, number: number, more: Row = {}): Row => ({ id, number, project: 'bakery', task: null, kind: 'agent.question', title: `Question ${number}?`, body: 'Yes starts it.', more: null, payload: {}, options: [{ id: 'approve', label: 'Approve' }, { id: 'hold', label: 'Not now' }], recommended: 'approve', risk: 'normal', state: 'waiting', expires_at: null, asked_at: ago(5), ...more });
export const business = (id: string, name: string, more: Row = {}): Row => ({ id, name, tier: 'active', stage: 'running', paused: 0, goal: null, about: null, bot: null, hold: null, live_url: null, repo: null, asks: 0, work: { running: 0, queued: 0, needs_you: 0, failed: 0, done: 0, last: null }, ...more });
export const overview = (projects: Row[], more: Row = {}): Row => ({ now: ago(0), paused: false, companies: [{ id: 'shops', name: 'Shops', position: 0, projects }], running: [], failures: [], next: [], needs_you: [], your_tasks: [], done_today: [], ...more });

export interface Asked { method: string; path: string; key: string | undefined; body: Row | null }
type Turn = (res: ServerResponse, asked: Asked, req: IncomingMessage) => void;
/** An answer with this in it. */
export const says = (body: unknown, status = 200, headers: Record<string, string> = {}): Turn => (res) => { res.writeHead(status, { 'content-type': 'application/json', ...headers }); res.end(typeof body === 'string' ? body : JSON.stringify(body)); };

/** `answers`: what it says to a path ("GET /api/overview", without what is behind the "?"), anew for each request. */
export async function engine(answers: Record<string, Turn>) {
  const asked: Asked[] = [], lines = new Set<ServerResponse>();
  let server: Server, port = 0, id = 0;
  const all: Record<string, Turn> = {
    'GET /health': says({ ok: true, name: 'local-operations', started: ago(5) }),
    'GET /api/events': (res) => { res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8' }); res.write('event: hello\ndata: {"ok":true}\n\n'); lines.add(res); res.on('close', () => lines.delete(res)); },
    ...answers,
  };
  const take = (req: IncomingMessage, res: ServerResponse) => {
    let text = '';
    req.on('data', (part) => { text += part; }); req.on('end', () => {
      const one: Asked = { method: req.method!, path: req.url!, key: req.headers.authorization, body: text ? JSON.parse(text) as Row : null }, path = `${req.method} ${req.url!.split('?')[0]}`;
      asked.push(one);
      if (path !== 'GET /health' && one.key !== `Bearer ${KEY}`) return says({ error: 'Sign in first' }, 401)(res, one, req);
      return (all[path] ?? says({ error: 'Not found' }, 404))(res, one, req);
    });
  };
  const it = {
    asked, answers: all,
    get port() { return port; },
    /** The paths that were asked for with this in it, in order. */
    paths: (part = '') => asked.map((a) => `${a.method} ${a.path}`).filter((p) => p.includes(part)),
    /** How many follow what changes. */
    get followers() { return lines.size; },
    change() { for (const res of lines) res.write(`id: ${++id}\nevent: change\ndata: {"kind":"task","id":"t_1"}\n\n`); },
    hangUp() { for (const res of lines) res.end(); },
    async start() { server = createServer(take).listen(port, '127.0.0.1'); await new Promise<void>((ok, no) => { server.once('listening', ok); server.once('error', no); }); port = (server.address() as AddressInfo).port; },
    async stop() { const gone = new Promise((ok) => server.close(ok)); server.closeAllConnections(); await gone; },
  };
  await it.start();
  return it;
}
export const nap = (ms: number) => new Promise<void>((ok) => { setTimeout(ok, ms); });
/** Waits for something to be so, and not longer than it takes. */
export async function until(so: () => unknown, what: string, most = 10_000): Promise<void> { for (const end = Date.now() + most; !await so();) { if (Date.now() > end) throw new Error(`This did not happen: ${what}`); await nap(5); } }

// ---------- the routes of this server, with that beside them ----------

/** The key of OpenWorld's own window, and a look much more often than there is time for otherwise. */
export const WINDOW = 'window-hunter2-abcdefghijklmnopqrstuvwxyz', QUICK: typeof PACE = { every: 250, burst: 60, again: 30, first: 10_000, quiet: 3000, places: 3_600_000, unplaced: 60, resend: [20, 40, 80], acts: 3_600_000 };
/** What an answer is that did not do it. */
export const no = (say: string) => ({ ok: false, say, error: say });
/** What there is unless a test says otherwise: two businesses, and one piece of work of each kind. */
export const day = (more: Row = {}) => overview([business('bakery', 'Bakery (Corner Shop)', { tier: 'core', work: { running: 1, queued: 0, needs_you: 1, failed: 1, done: 0 } }), business('calendar', 'Calendar')], {
  running: [card('t_run', { link: 'localide://threads/sample0001/thread-1' })], failures: [card('t_bad', { state: 'failed', error: 'The oven is off' })],
  needs_you: [question('a_1', 7, { task: 't_wait' }), question('a_see', 8, { payload: { pictures: { before: 'f_1' } } })], ...more });
/** Something that every page would see: the bakery is paused. */
export const halted = () => day({ companies: [{ id: 'shops', name: 'Shops', projects: [business('bakery', 'Bakery', { paused: 1 })] }] });
export const isHalted = (feed: StudioFeed) => feed.businesses[0]?.paused === true;
const WAITING = { tasks: [card('t_wait', { state: 'needs_you', approval: 'a_1', waiting_for: 'Waiting for your yes' })] };

/** A server with these routes and a Operations beside it. `key`: whether there is one yet. `window`: what the desktop app gave it. */
export async function open(ctx: TestContext, { key = true, window = WINDOW as string | null, pace = {} as Partial<typeof PACE>, answers = {} as Record<string, Turn> } = {}) {
  const { default: express } = await import('express'), { registerStudio, studioNow } = await import('./studio.ts');
  const state = { overview: day() as Row, tasks: WAITING as Row, hidden: false, from: null as string | null, told: [] as string[] }, home = mkdtempSync(join(tmpdir(), 'ow-studio-')), app = express(), said: string[] = [], opened: string[][] = [];
  const ops = await engine({ 'GET /api/overview': (...all) => says(state.overview)(...all), 'GET /api/tasks': (...all) => says(state.tasks)(...all),
    'GET /api/projects/bakery': says({ project: { id: 'bakery', path: '/work/hunter2-folder', repo: 'sam/bakery' }, path: ['not', 'a', 'folder'] }), 'GET /api/projects/calendar': says({ project: { id: 'calendar', path: null, repo: null } }), ...answers });
  if (key) putKey(home);
  if (window) process.env.OPENWORLD_WINDOW_KEY = window; else delete process.env.OPENWORLD_WINDOW_KEY;
  app.use(express.json());
  const studio = registerStudio(app, () => state.hidden, (msg) => { state.told.push(msg.type); }, { home, port: ops.port }, { ...QUICK, ...pace }, async (args) => { opened.push(args); return true; }), server = app.listen(0, '127.0.0.1');
  await new Promise((ok) => server.once('listening', ok));
  // (`from`: a request that comes from somewhere else.)
  server.on('connection', (socket) => { if (state.from) Object.defineProperty(socket, 'remoteAddress', { value: state.from }); });
  ctx.after(async () => { studio.stop(); server.closeAllConnections(); server.close(); await ops.stop(); rmSync(home, { recursive: true, force: true }); });
  const go = async (path: string, body?: object, headers: Record<string, string> = { 'x-openworld-window': WINDOW }) => {
    const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`, { method: body ? 'POST' : 'GET', headers: { connection: 'close', ...headers, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) }), text = await res.text();
    said.push(text, JSON.stringify([...res.headers]));
    return { status: res.status, cache: res.headers.get('cache-control'), body: JSON.parse(text) };
  };
  const feed = async (): Promise<StudioFeed> => (await go('/api/studio')).body, is = (how: StudioFeed['state']) => until(async () => (await studioNow()).feed.state === how, `it is ${how}`);
  return { ops, state, home, studio, go, feed, is, /** Every answer of this server, with its headers. */ said, /** What it had this computer open. */ opened };
}
