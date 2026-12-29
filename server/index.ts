import { createServer, type IncomingMessage } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response, type NextFunction } from 'express';
import { WebSocketServer } from 'ws';
import type { RepoDetail, ServerMsg } from '../shared/types.ts';
import { RELEASE } from '../shared/release.ts';
import { PATHS, writeConfig, logEvent } from './config.ts';
import {
  getMe, listRepos, forShown, repoWorkers, ensureLogo, logoContentType,
  validateToken, resetToken, hidingPrivate,
} from './github.ts';
import { listAgents } from './agents.ts';
import { listDecisions } from './boardroom.ts';
import { searchPlaces, reverse } from './geo.ts';
import { registerTiles } from './tiles.ts';
import { inNewYork } from '../shared/nyc.ts';
import { registerWeather } from './weather.ts';
import { registerUsage } from './usage.ts';
import { registerPhotos } from './photos.ts';
import { registerHistory } from './history.ts';
import { httpsEnabled, startHttps } from './https.ts';
import { registerPulse } from './pulse.ts';
import { registerBriefing } from './briefing.ts';
import { registerControl } from './control.ts';
import { registerProviders, providerStatuses } from './providers/index.ts';
import { onboardingStats } from './onboarding-stats.ts';
import { guardHttp, localOnly, loopback, trustedRequest } from './guard.ts';
import { registerTeam } from './team/index.ts';
import { teamStats } from './team/stats.ts';
import { registerShowcase, showcaseStats, showcaseToggle } from './showcase.ts';
import { registerGitHubLogin, clientId as githubClientId } from './githubLogin.ts';
import { projectsNews, registerLocalProjects } from './local-projects.ts';
import { activityFeed } from './activity-feed.ts';
import { registerWayBack } from './way-back.ts';
import { registerBot } from './bot.ts';
import { registerConnections } from './connections.ts';
import { registerStudio } from './studio.ts';
import { listenHere } from './listen.ts';
import { noteSocket, sendAll } from './live.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT) || 4317;
const app = express();
// Only pages from this machine may drive it (see guard.ts).
app.use(guardHttp);
app.use((_req, res, next) => { res.setHeader('X-OpenWorld', RELEASE); next(); });
// Photo uploads (large data URLs) parse their own body.
const json1mb = express.json({ limit: '1mb' });
app.use((req, res, next) => (req.path === '/api/photos' ? next() : json1mb(req, res, next)));

type Handler = (req: Request, res: Response) => Promise<unknown>;
const h = (fn: Handler) => (req: Request, res: Response, next: NextFunction) => {
  fn(req, res).then(
    (out) => {
      if (out !== undefined && !res.headersSent) res.json(out);
    },
    next,
  );
};

// ---------- account ----------

// agentsReady (there is an AI app on this computer) is checked again each time; the GitHub part is cached.
app.get('/api/me', h(async (req) => ({
  ...(await getMe()),
  agentsReady: (await providerStatuses()).some((p) => p.installed),
  hidePrivate: hidingPrivate(),
  hidePrivateFromEnv: process.env.OPENWORLD_PUBLIC_ONLY === '1',
  showcase: showcaseToggle(),
  githubLogin: !!githubClientId(),
  canConnect: loopback(req.socket.remoteAddress),
})));

// Hide private work (for streaming and recording): only from this computer, like keys.
app.post('/api/settings/hide-private', h(async (req, res) => {
  const a = req.socket.remoteAddress;
  if (a && a !== '127.0.0.1' && a !== '::1' && a !== '::ffff:127.0.0.1') return res.status(403).json({ error: 'Change this on the computer running OpenWorld' });
  writeConfig({ hidePrivate: !!req.body?.on });
  logEvent('hide_private', { on: !!req.body?.on });
  if (hidingPrivate()) talk.hide();
  places.tellProjects();
  studio.turned();
  return { hidePrivate: hidingPrivate() };
}));

// A token is the account every page here then uses: only from this computer, like signing in.
app.post('/api/token', h(async (req, res) => {
  if (!loopback(req.socket.remoteAddress)) return res.status(403).json({ error: 'Connect GitHub on the computer running OpenWorld' });
  const token = String(req.body?.token || '').trim();
  if (!token) return res.status(400).json({ error: 'token is required' });
  const me = await validateToken(token);
  if (!me.connected) return res.status(401).json({ error: 'That token was rejected by GitHub' });
  writeConfig({ token });
  resetToken();
  return getMe();
}));

registerGitHubLogin(app);

// ---------- repos ----------

// Famous public projects you can visit (showcase.ts). Registered first: it answers reads for its own
// buildings and passes everything else on to the routes below.
registerShowcase(app);

app.get('/api/repos', h(() => listRepos()));

app.get('/api/repos/:name', h(async (req) => {
  const { repo, readme, workers } = await forShown(String(req.params.name), async (found) => ({ repo: found, ...(await repoWorkers(found)) }));
  // What is saved on this computer is looked at last: it may have been hidden while GitHub answered.
  const detail: RepoDetail = {
    repo,
    readme,
    workers,
    decisions: listDecisions(repo.name),
    agents: listAgents(repo.name),
  };
  return detail;
}));

app.get('/api/repos/:name/logo', h(async (req, res) => {
  const file = await forShown(String(req.params.name), ensureLogo);
  if (!file) return res.status(404).json({ error: 'No logo found' });
  res.setHeader('Content-Type', logoContentType(file));
  // Logos come from repos (other people's, too) and an SVG can carry script: never let it run on our origin.
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.send(readFileSync(file));
  return undefined;
}));

// ---------- agents ----------

// What earlier versions of Agent Lab left on this computer (agents.ts). Read only.
app.get('/api/agents', h(async () => listAgents()));
app.get('/api/localide/activity', h(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!loopback(req.socket.remoteAddress)) return { available: false };
  try {
    return await activityFeed(() => !hidingPrivate(), req.query.fresh === '1');
  } catch {
    return res.status(503).json({ error: 'Local IDE activity is temporarily unavailable' });
  }
}));

// The way back to a session: its window comes to the front, or it goes on in a terminal.
registerWayBack(app, hidingPrivate);
// The bot in the corner, that you ask about your agents and that tells them something for you.
const talk = registerBot(app, hidingPrivate, () => broadcastAll({ type: 'bot:changed' }), undefined, (req, place) => studio.operations(req, place));
// What Settings says of the apps that were found.
registerConnections(app, hidingPrivate);
// Operations, when it runs the businesses of this computer: what is done there, what waits for you, and the talk with it.
const studio = registerStudio(app, hidingPrivate, (msg) => broadcastAll(msg));

// ---------- places in the city ----------

app.get('/api/geo/search', h(async (req) => searchPlaces(String(req.query.q ?? '').slice(0, 200))));
app.get('/api/geo/reverse', h(async (req, res) => {
  const lat = Number(req.query.lat), lon = Number(req.query.lon);
  if (!inNewYork({ lat, lon })) return res.status(400).json({ error: 'lat and lon in New York City are required' });
  return (await reverse(Math.round(lat * 1e4) / 1e4, Math.round(lon * 1e4) / 1e4)) ?? res.status(404).json({ error: 'nothing there' });
}));

// ---------- local analytics ----------

app.post('/api/events', h(async (req) => {
  const name = String(req.body?.name || '').slice(0, 64);
  if (name) logEvent(name, typeof req.body?.props === 'object' && req.body.props ? req.body.props : {});
  return { ok: true };
}));

app.get('/api/stats', h(async () => {
  const lines = existsSync(PATHS.events) ? readFileSync(PATHS.events, 'utf8').split('\n').filter(Boolean) : [];
  const byDay: Record<string, Record<string, number>> = {};
  const totals: Record<string, number> = {};
  const phoneSessions = new Set<string>();
  const dispatchSessions = new Set<string>();
  const earthSessions = new Set<string>();
  const exploredSessions = new Set<string>();
  const enteredSessions = new Set<string>(), clipStarted = new Set<string>(), clipSaved = new Set<string>(), clipDownloaded = new Set<string>();
  for (const line of lines) {
    try {
      const e = JSON.parse(line);
      if (e.props?.automated) continue;
      if (e.name === 'session_start' && e.props?.city === 'world' && e.props?.session) earthSessions.add(e.props.session);
      if ((e.name === 'explore_far' || e.name === 'explore_teleport') && e.props?.session) exploredSessions.add(e.props.session);
      if (e.name === 'phone_opened' && e.props?.session) phoneSessions.add(e.props.session);
      if (e.name === 'office_dispatch' && e.props?.session) dispatchSessions.add(e.props.session);
      if (e.name === 'building_entered' && e.props?.session) enteredSessions.add(e.props.session);
      if (e.name === 'clip_started' && e.props?.session) clipStarted.add(e.props.session);
      if (e.name === 'clip_saved' && e.props?.session) clipSaved.add(e.props.session);
      if (e.name === 'clip_downloaded' && e.props?.session) clipDownloaded.add(e.props.session);
      const day = String(e.ts).slice(0, 10);
      (byDay[day] ||= {})[e.name] = (byDay[day][e.name] || 0) + 1;
      totals[e.name] = (totals[e.name] || 0) + 1;
    } catch {
      /* skip bad line */
    }
  }
  const sessions = totals.session_start || 0;
  return {
    sessions,
    totals,
    // Learning metric for the phone: share of game sessions where HQ dispatched at least one agent.
    phone: {
      sessionsOpened: phoneSessions.size,
      sessionsDispatched: dispatchSessions.size,
      dispatchShare: sessions ? Math.round((dispatchSessions.size / sessions) * 1000) / 1000 : 0,
    },
    // Learning metric for the streaming world: share of sessions that leave the home district
    // (fly or walk 2 km+ away, or drop in somewhere else from the map).
    explore: {
      earthSessions: earthSessions.size,
      exploredSessions: exploredSessions.size,
      exploreShare: earthSessions.size ? Math.round((exploredSessions.size / earthSessions.size) * 1000) / 1000 : 0,
    },
    // Learning metric for the growth loop: of the sessions that walked into one of their own buildings
    // (so a repo is connected), the share that also exported a clip (saved or downloaded). Pass mark: 0.2.
    // (Clips are not recorded any more: this counts what a log already holds.)
    clips: (() => {
      const exported = [...enteredSessions].filter((s) => clipSaved.has(s) || clipDownloaded.has(s)).length;
      return {
        enteredSessions: enteredSessions.size,
        startedSessions: clipStarted.size,
        savedSessions: clipSaved.size,
        downloadedSessions: clipDownloaded.size,
        enteredAndExported: exported,
        clipShare: enteredSessions.size ? Math.round((exported / enteredSessions.size) * 1000) / 1000 : 0,
      };
    })(),
    // Learning metric for the public city: of the sessions with no GitHub, how many walk into a famous
    // project's building, and how many go on to connect their own.
    showcase: showcaseStats(),
    // Learning metric for teammates: of the sessions connected to a team, the share with 2+ people online at once.
    team: teamStats(),
    // Learning metric for the first launch: of the Chairman's setups begun, the share answered through to his name
    // (pass mark 0.6) and the share that added a project (pass mark 0.5), with where the rest were left.
    onboarding: onboardingStats(lines),
    byDay,
    perSession: sessions
      ? Object.fromEntries(Object.entries(totals).map(([k, v]) => [k, Math.round((v / sessions) * 100) / 100]))
      : {},
  };
}));

registerTiles(app);
registerWeather(app);
registerUsage(app);
registerPhotos(app);
registerHistory(app);
// ---- pulse ----
registerPulse(app, (msg) => broadcastAll(msg));
// ---- briefing ----
registerBriefing(app);
// ---- one PR or issue in detail ----
registerControl(app);

// ---- AI apps on this computer, and saved keys ----
registerProviders(app, h);

// ---- your project folders, the Chairman's name and the setup ----
const places = registerLocalProjects(app, h, (msg) => broadcastAll(msg));

// ---- teammates: presence through a team relay (never the main server's port) ----
const team = registerTeam(app, h, (msg) => broadcastAll(msg));

app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

// ---------- static client (production) ----------

const dist = join(ROOT, 'client', 'dist');
if (existsSync(dist)) {
  app.use(express.static(dist));
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api') || req.path === '/ws') return next();
    res.sendFile(join(dist, 'index.html'));
  });
}

app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  const status = typeof err?.status === 'number' ? err.status : 500;
  if (res.headersSent) {
    res.end();
    return;
  }
  res.status(status).json({ error: err?.message || 'Server error' });
});

// ---------- http + websocket ----------

const server = createServer(app);
server.on('connection', localOnly);
const sockets = [new WebSocketServer({ server, path: '/ws', verifyClient: ({ req }: { req: IncomingMessage }) => trustedRequest(req) })];
sockets[0].on('connection', (client, req) => noteSocket(client, req, projectsNews()));
function broadcastAll(msg: ServerMsg) {
  for (const wss of sockets) sendAll(wss.clients, msg);
}
// The page reports its own robot over /ws; the team bridge listens on every game socket.
team.attach(() => sockets);
// OPENWORLD_HTTPS=1: also serve over HTTPS on the LAN, for VR headsets (WebXR needs a secure context).
if (httpsEnabled()) {
  startHttps(app, Number(process.env.HTTPS_PORT) || PORT + 1, (srv, allowed) => {
    const wss = new WebSocketServer({ server: srv, path: '/ws', verifyClient: ({ req }: { req: IncomingMessage }) => allowed(req) && trustedRequest(req) });
    wss.on('connection', (client, req) => noteSocket(client, req, projectsNews()));
    sockets.push(wss);
  });
}

if (!await listenHere(server, PORT)) {
  console.error(`Port ${PORT} is taken. OpenWorld may be running already: http://localhost:${PORT}. To run this one beside it, set PORT to another number.`);
  process.exit(1);
}
console.log(`OpenWorld server on http://localhost:${PORT}`);
// warm the repo cache (and kick off logo discovery) so the city loads fast
listRepos().catch((e) => console.warn('GitHub not ready:', e.message));

// A stray rejection in a background job (a pulse refresh) shouldn't take the whole server down.
process.on('unhandledRejection', (e) => console.warn('Unhandled:', e instanceof Error ? e.message : e));
function shutdown() {
  process.exit(0);
}
for (const sig of ['SIGINT', 'SIGTERM'] as const) process.once(sig, shutdown);
// Windows terminates a killed utility process without delivering SIGTERM.
if (process.platform === 'win32') {
  const parent = (process as NodeJS.Process & { parentPort?: NodeJS.EventEmitter }).parentPort;
  parent?.on('message', ({ data }) => { if (data === 'shutdown') shutdown(); });
}
