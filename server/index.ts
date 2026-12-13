import { createServer, type IncomingMessage } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response, type NextFunction } from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import type { BoardroomRequest, RepoDetail, ServerMsg, TalkRequest } from '../shared/types.ts';
import { PATHS, writeConfig, logEvent } from './config.ts';
import {
  getMe, listRepos, findRepo, repoWorkers, findWorker, workerDiff, ensureLogo, logoContentType,
  validateToken, resetToken, hidingPrivate,
} from './github.ts';
import { streamClaude, transcriptPrompt } from './llm.ts';
import { listAgents, startAgent, stopAgent, openPr, agentLog, setBroadcaster, agentDiff, reviewAgent, answerAgent, stopAllAgents } from './agents.ts';
import { convene, listDecisions } from './boardroom.ts';
import { searchPlaces, reverse } from './geo.ts';
import { registerOffice } from './office.ts';
import { registerMasters } from './masters.ts';
import { registerTiles } from './tiles.ts';
import { defaultCityPlace } from './defaultCity.ts';
import { registerWeather } from './weather.ts';
import { registerUsage } from './usage.ts';
import { registerPhotos } from './photos.ts';
import { registerClips } from './clips.ts';
import { registerHistory } from './history.ts';
import { httpsEnabled, startHttps } from './https.ts';
import { registerPulse } from './pulse.ts';
import { registerSchedules } from './schedules.ts';
import { registerBriefing } from './briefing.ts';
import { registerControl } from './control.ts';
import { registerProviders, providerStatuses } from './providers/index.ts';
import { onboardingStats } from './onboarding-stats.ts';
import { guardHttp, localOnly, loopback, trustedRequest } from './guard.ts';
import { registerTeam } from './team/index.ts';
import { teamStats } from './team/stats.ts';
import { registerShowcase, showcaseStats, showcaseToggle } from './showcase.ts';
import { readSshcodeActivity } from './sshcode.ts';
import { registerCityControl } from './city-control.ts';
import { registerGitHubLogin, clientId as githubClientId } from './githubLogin.ts';
import { registerChat } from './chat.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT) || 4317;
const app = express();
// Only pages from this machine may drive it (see guard.ts).
app.use(guardHttp);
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

function sse(res: Response) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();
  return (data: unknown) => res.write(`data: ${JSON.stringify(data)}\n\n`);
}

function abortOnClose(res: Response) {
  const ctrl = new AbortController();
  res.on('close', () => {
    if (!res.writableFinished) ctrl.abort();
  });
  return ctrl.signal;
}

// ---------- account ----------

// agentsReady is checked fresh each time (it changes when keys are added); the GitHub part is cached.
app.get('/api/me', h(async () => ({
  ...(await getMe()),
  agentsReady: (await providerStatuses()).some((p) => p.ready),
  hidePrivate: hidingPrivate(),
  hidePrivateFromEnv: process.env.OPENWORLD_PUBLIC_ONLY === '1',
  showcase: showcaseToggle(),
  githubLogin: !!githubClientId(),
})));

// Hide private repos (for streaming and recording): only from this computer, like keys.
app.post('/api/settings/hide-private', h(async (req, res) => {
  const a = req.socket.remoteAddress;
  if (a && a !== '127.0.0.1' && a !== '::1' && a !== '::ffff:127.0.0.1') return res.status(403).json({ error: 'Change this on the computer running OpenWorld' });
  writeConfig({ hidePrivate: !!req.body?.on });
  logEvent('hide_private', { on: !!req.body?.on });
  return { hidePrivate: hidingPrivate() };
}));

app.post('/api/token', h(async (req, res) => {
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
  const repo = await findRepo(String(req.params.name));
  const { readme, workers } = await repoWorkers(repo);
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
  const repo = await findRepo(String(req.params.name));
  const file = await ensureLogo(repo);
  if (!file) return res.status(404).json({ error: 'No logo found' });
  res.setHeader('Content-Type', logoContentType(file));
  // Logos come from repos (other people's, too) and an SVG can carry script: never let it run on our origin.
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.send(readFileSync(file));
  return undefined;
}));

// ---------- desk talk ----------

app.post('/api/talk', h(async (req, res) => {
  const body = req.body as TalkRequest;
  const repo = await findRepo(String(body.repo));
  const messages = Array.isArray(body.messages) ? body.messages.slice(-20) : [];
  const { readme, workers } = await repoWorkers(repo);
  let system: string;
  let opener: string;
  let fallback: string;

  if (body.workerId === 'reception') {
    const agents = listAgents(repo.name);
    system = [
      `You are Morgan, the receptionist in the lobby of the "${repo.name}" building in an open-world city game where every GitHub repo is a building.`,
      `You know this project well and greet visitors warmly. Speak in first person, concise (<=120 words unless asked for detail), no markdown headings.`,
      `Direct visitors around the office: the desks on the work floor are staffed by the people and AI agents behind past pull requests and commits (walk up and press E to talk to them); the glass Agent Lab is where you can hire new AI agents to work on the code and watch them live; the Boardroom at the back is where the board debates big decisions.`,
      ``,
      `Project: ${repo.fullName}${repo.description ? ` — ${repo.description}` : ''}`,
      `Stats: ${repo.commits} commits, ${repo.prs} pull requests, ${repo.stars} stars, main language ${repo.language ?? 'unknown'}, last push ${repo.pushedAt}${repo.homepageUrl ? `, live at ${repo.homepageUrl}` : ''}.`,
      readme ? `README excerpt:\n${readme.slice(0, 3000)}` : 'There is no README.',
      workers.length ? `People at the desks (most recent first):\n${workers.slice(0, 15).map((w) => `- ${w.agentName ? `${w.agentName} (AI agent)` : w.author}: ${w.title} [${w.state}, ${w.date.slice(0, 10)}]`).join('\n')}` : 'No one is at the desks yet.',
      agents.length ? `Agents hired in the Agent Lab:\n${agents.slice(0, 6).map((a) => `- ${a.name}: "${a.task.slice(0, 80)}" (${a.status})`).join('\n')}` : '',
    ].join('\n');
    opener = 'A visitor just walked up to your reception desk. Greet them and give a short, vivid overview of what this project is, what has been happening lately, and where they might want to go first.';
    fallback = `Welcome to ${repo.name}! ${repo.description || 'This is one of your projects.'} We have ${repo.commits} commits and ${repo.prs} pull requests on record. The desks behind me are staffed by the people and agents behind recent changes — walk up and press E to chat. Hire new agents in the Agent Lab, or take big decisions to the Boardroom at the back.`;
  } else {
    const w = await findWorker(repo, String(body.workerId));
    const diff = await workerDiff(repo, w);
    const who = w.agentName ? `${w.agentName}, an AI coding agent` : w.author;
    system = [
      `You are ${who}, a worker at a desk inside the "${repo.name}" building in an open-world city game where every GitHub repo is a building.`,
      `You made this change and you're proud of it. Speak in first person, warm and concise (<=120 words unless asked for detail), like a colleague explaining their work at their desk. Explain what changed and why, and what risks or follow-ups remain. No markdown headings. If asked something the diff doesn't show, say so honestly.`,
      ``,
      `Your ${w.kind === 'pr' ? `pull request #${w.number}` : `commit ${w.sha?.slice(0, 7)}`}: "${w.title}" (${w.state}, ${w.date.slice(0, 10)}, +${w.additions}/-${w.deletions}, ${w.changedFiles} files)`,
      w.body && w.body !== w.title ? `Description:\n${w.body}` : '',
      w.files.length ? `Files: ${w.files.join(', ')}` : '',
      diff ? `The diff:\n${diff}` : 'The diff is unavailable.',
      repo.description ? `About the project: ${repo.description}` : '',
    ].filter(Boolean).join('\n');
    opener = 'A visitor just walked up to your desk. Greet them briefly and summarize the change you made: what it does, why, and anything still worth watching.';
    fallback = `Hi! I'm ${who}. I ${w.kind === 'pr' ? `opened PR #${w.number}` : 'committed'} "${w.title}" — that touched ${w.changedFiles || w.files.length} files (+${w.additions}/-${w.deletions}). ${w.body && w.body !== w.title ? w.body.slice(0, 300) : ''}`;
  }

  logEvent('desk_talk', { repo: repo.name, worker: body.workerId, turn: messages.length });
  const send = sse(res);
  const signal = abortOnClose(res);
  try {
    await streamClaude({
      system,
      prompt: transcriptPrompt(messages, opener),
      fallback,
      signal,
      onDelta: (delta) => send({ delta }),
    });
    send({ done: true });
  } catch (e: any) {
    send({ error: e.message });
  }
  res.end();
  return undefined;
}));

// ---------- agents ----------

const cityControl = registerCityControl(app);
app.get('/api/agents', h(async () => listAgents()));
app.get('/api/sshcode/activity', h(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!loopback(req.socket.remoteAddress) || hidingPrivate()) return { available: false };
  try {
    const activity = await readSshcodeActivity();
    return activity ? { available: true, activity } : { available: false };
  } catch {
    return res.status(503).json({ error: 'SSHCode activity is temporarily unavailable' });
  }
}));
app.post('/api/agents', h(async (req) => {
  const repo = await findRepo(String(req.body?.repo));
  return startAgent(repo, String(req.body?.task || ''), req.body?.provider ? String(req.body.provider) : null);
}));
app.get('/api/agents/:id/log', h(async (req) => agentLog(String(req.params.id))));
app.post('/api/agents/:id/stop', h(async (req) => stopAgent(String(req.params.id))));
app.post('/api/agents/:id/pr', h(async (req) => openPr(String(req.params.id))));

// ---- review ----
app.get('/api/agents/:id/diff', h(async (req) => agentDiff(String(req.params.id))));
app.post('/api/agents/:id/review', h(async (req) => {
  const id = String(req.params.id);
  const action = String(req.body?.action);
  if (action !== 'approve' && action !== 'changes' && action !== 'discard') throw Object.assign(new Error('action must be approve, changes or discard'), { status: 400 });
  const repo = listAgents().find((a) => a.id === id)?.repo;
  const fullName = repo ? (await findRepo(repo).catch(() => null))?.fullName : undefined;
  return reviewAgent(id, action, String(req.body?.note ?? '').slice(0, 4000), fullName);
}));
app.post('/api/agents/:id/answer', h(async (req) => answerAgent(String(req.params.id), String(req.body?.text ?? '').slice(0, 4000))));
// ---- /review ----

// ---------- real places ----------

app.get('/api/geo/search', h(async (req) => searchPlaces(String(req.query.q ?? '').slice(0, 200))));
app.get('/api/geo/reverse', h(async (req, res) => {
  const lat = Number(req.query.lat), lon = Number(req.query.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 85 || Math.abs(lon) > 180) return res.status(400).json({ error: 'lat and lon are required' });
  return defaultCityPlace(lat, lon) ?? (await reverse(Math.round(lat * 1e4) / 1e4, Math.round(lon * 1e4) / 1e4)) ?? res.status(404).json({ error: 'nothing there' });
}));

// ---------- boardroom ----------

app.post('/api/boardroom', h(async (req, res) => {
  const body = req.body as BoardroomRequest;
  const question = String(body.question || '').trim();
  if (!question) return res.status(400).json({ error: 'question is required' });
  const repo = await findRepo(String(body.repo));
  const send = sse(res);
  const signal = abortOnClose(res);
  try {
    await convene(repo, question, send, signal);
  } catch (e: any) {
    send({ type: 'error', error: e.message });
  }
  res.end();
  return undefined;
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
    // Learning metric for the streaming world: share of Earth sessions that leave the home district
    // (fly or walk 2 km+ away, or drop in somewhere else from the map).
    explore: {
      earthSessions: earthSessions.size,
      exploredSessions: exploredSessions.size,
      exploreShare: earthSessions.size ? Math.round((exploredSessions.size / earthSessions.size) * 1000) / 1000 : 0,
    },
    // Learning metric for the growth loop: of the sessions that walked into one of their own buildings
    // (so a repo is connected), the share that also exported a clip (saved or downloaded). Pass mark: 0.2.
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

registerOffice(app, (msg) => broadcastAll(msg));
registerMasters(app, (msg) => broadcastAll(msg));
registerTiles(app);
registerWeather(app);
registerUsage(app);
registerPhotos(app);
registerClips(app);
registerHistory(app);
// ---- pulse ----
registerPulse(app, (msg) => broadcastAll(msg));
// ---- schedules & briefing ----
registerSchedules(app, (msg) => broadcastAll(msg));
registerBriefing(app);
// ---- project control ----
registerControl(app);

// ---- agents & keys ----
registerProviders(app, h);

// ---- city chat: your own conversations with any model ----
const chat = registerChat(app, h, (msg) => broadcastAll(msg));

// ---- teammates: presence and chat through a team relay (never the main server's port) ----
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
function broadcastAll(msg: ServerMsg) {
  const data = JSON.stringify(msg);
  for (const wss of sockets) for (const client of wss.clients) if (client.readyState === WebSocket.OPEN) client.send(data);
}
setBroadcaster(broadcastAll);
// The page reports its own robot over /ws; the team bridge listens on every game socket.
team.attach(() => sockets);
// OPENWORLD_HTTPS=1: also serve over HTTPS on the LAN, for VR headsets (WebXR needs a secure context).
if (httpsEnabled()) {
  startHttps(app, Number(process.env.HTTPS_PORT) || PORT + 1, (srv, allowed) =>
    sockets.push(new WebSocketServer({ server: srv, path: '/ws', verifyClient: ({ req }: { req: IncomingMessage }) => allowed(req) && trustedRequest(req) })));
}

server.listen(PORT, () => {
  console.log(`OpenWorld server on http://localhost:${PORT}`);
  // warm the repo cache (and kick off logo discovery) so the city loads fast
  listRepos().catch((e) => console.warn('GitHub not ready:', e.message));
});

// A stray rejection in a background job (a report, a schedule tick) shouldn't take the whole server down.
process.on('unhandledRejection', (e) => console.warn('Unhandled:', e instanceof Error ? e.message : e));
function shutdown() {
  stopAllAgents();
  chat.stopAll();
  void cityControl.close().finally(() => process.exit(0));
}
for (const sig of ['SIGINT', 'SIGTERM'] as const) process.once(sig, shutdown);
// Windows terminates a killed utility process without delivering SIGTERM.
if (process.platform === 'win32') {
  const parent = (process as NodeJS.Process & { parentPort?: NodeJS.EventEmitter }).parentPort;
  parent?.on('message', ({ data }) => { if (data === 'shutdown') shutdown(); });
}
