import type { ClientMsg, ProvidersState, AgentInfo, Me, Repo, RepoDetail, ServerMsg, Briefing, RepoPulse, PrDetail, IssueDetail, RepoHistory, ClipInfo } from '../../shared/types.ts';
import { DEMO } from './demo.ts';

const unavailable = (): Promise<never> => Promise.reject(new Error('GitHub connections require the installed app.'));

async function json<T>(res: Response): Promise<T> {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error || `${res.status} ${res.statusText}`);
  return body as T;
}

export const api = {
  me: () => fetch('/api/me').then((r) => json<Me>(r)),
  saveToken: (token: string) =>
    DEMO ? unavailable() : fetch('/api/token', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token }) }).then((r) => json<Me>(r)),
  /** Start "Sign in with GitHub": a code to type at github.com/login/device. */
  githubLogin: () =>
    DEMO ? unavailable() : fetch('/api/github/login', { method: 'POST' }).then((r) => json<{ id: string; userCode: string; verificationUri: string; interval: number; expiresIn: number }>(r)),
  githubLoginPoll: (id: string) =>
    DEMO ? unavailable() : fetch('/api/github/login/poll', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id }) }).then((r) => json<{ status: 'pending' | 'done' | 'denied' | 'expired'; interval?: number; me?: Me }>(r)),
  /** Leave private repos out of the world (for streaming and recording). */
  setHidePrivate: (on: boolean) =>
    fetch('/api/settings/hide-private', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ on }) }).then((r) => json<{ hidePrivate: boolean }>(r)),
  repos: () => fetch('/api/repos').then((r) => json<Repo[]>(r)),
  /** Famous public projects to visit: on without GitHub, or when switched on in Settings. Empty when off. */
  showcase: () => fetch('/api/showcase', DEMO ? { signal: AbortSignal.timeout(15_000) } : undefined).then((r) => json<{ on: boolean; connected: boolean; repos: Repo[] }>(r)),
  setShowcase: (on: boolean) =>
    fetch('/api/settings/showcase', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ on }) }).then((r) => json<{ showcase: boolean }>(r)),
  repo: (name: string) => fetch(`/api/repos/${encodeURIComponent(name)}`).then((r) => json<RepoDetail>(r)),
  /** The repo's whole life (commits per week or month, releases, contributors), for the history replay. */
  history: (name: string) => fetch(`/api/repos/${encodeURIComponent(name)}/history`).then((r) => json<RepoHistory>(r)),
  /** A clip of this repo is about to be filmed: the server itself follows whether it stays public. `take`: empty when it is not, or nobody can say. */
  beginTake: (of: { repo: string; repoId: string }) => fetch(`/api/clip-takes?${new URLSearchParams(of)}`, { method: 'POST' }).then((r) => json<{ take: string }>(r)),
  /** Its last frame is in: whether the repo was public all the while. */
  endTake: (take: string) => fetch(`/api/clip-takes/${encodeURIComponent(take)}/end`, { method: 'POST' }).then((r) => json<{ public: boolean }>(r)),
  /** Keep a recorded clip in ~/.openworld/clips. `take`: the one it was filmed in, when the server said yes to it. */
  saveClip: (blob: Blob, meta: { repo: string; repoId: string; take: string; kind: string; aspect: string; seconds: number }) =>
    fetch(`/api/clips?${new URLSearchParams({ ...meta, seconds: String(meta.seconds) })}`, { method: 'POST', headers: { 'content-type': blob.type.split(';')[0] }, body: blob }).then((r) => json<ClipInfo>(r)),
  logoUrl: (name: string) => `/api/repos/${encodeURIComponent(name)}/logo`,
  /** Agent Lab runs that an earlier version saved here: which project, which app and how it ended. */
  agents: () => (DEMO ? Promise.resolve<AgentInfo[]>([]) : fetch('/api/agents').then((r) => json<AgentInfo[]>(r))),
};

// ---------- WebSocket: live updates ----------
type Listener = (msg: ServerMsg) => void;
const listeners = new Set<Listener>();
let ws: WebSocket | null = null;

export function connectLive() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  ws = new WebSocket(`${proto}://${location.host}/ws`);
  ws.onmessage = (e) => {
    try {
      const msg = JSON.parse(e.data) as ServerMsg;
      listeners.forEach((l) => l(msg));
    } catch { /* ignore */ }
  };
  ws.onopen = () => openListeners.forEach((l) => l());
  ws.onclose = () => { closeListeners.forEach((l) => l()); setTimeout(connectLive, 2000); };
}

const openListeners = new Set<() => void>();
/** Runs each time the live socket connects (also after a drop), so a view can catch up on what it missed. */
export function onLiveOpen(l: () => void) {
  openListeners.add(l);
  return () => openListeners.delete(l);
}

const closeListeners = new Set<() => void>();
/** Runs when the live socket drops, and each time it could not come back: from then on nothing is heard. */
export function onLiveClose(l: () => void) {
  closeListeners.add(l);
  return () => closeListeners.delete(l);
}

/** Tell our own server something over the live socket (teammates: where the robot is). Dropped while it reconnects. */
export function sendLive(msg: ClientMsg) {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
}

export function onLive(l: Listener) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Hand the page a live message that did not come over the socket (the web demo has no socket). */
export function emitLive(msg: ServerMsg) {
  listeners.forEach((l) => l(msg));
}

// ---------- Local-only product analytics (written to ~/.openworld/events.jsonl) ----------
const sessionId = Math.random().toString(36).slice(2, 10);
export const getSessionId = () => sessionId;
/** `leaving`: the page is going away, and the browser is asked to send it all the same. */
export function track(name: string, props: Record<string, unknown> = {}, leaving = false) {
  fetch('/api/events', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    // Headless test runs are tagged so they don't count toward the learning metrics.
    body: JSON.stringify({ name, props: { ...props, session: sessionId, ...(navigator.webdriver ? { automated: true } : {}) } }),
    keepalive: leaving,
  }).catch(() => {});
}

// ---------- Morning briefing ----------
export const briefing = {
  get: (since?: string) => fetch(`/api/briefing${since ? `?since=${encodeURIComponent(since)}` : ''}`).then((r) => json<Briefing>(r)),
  seen: () => fetch('/api/briefing/seen', { method: 'POST' }).then((r) => json<{ ok: true }>(r)),
};

// ---------- Work pulse (CI, PRs, issues, commits, releases per repo) ----------
export const pulse = {
  all: () => fetch('/api/pulse').then((r) => json<RepoPulse[]>(r)),
  repo: (name: string) => fetch(`/api/pulse/${encodeURIComponent(name)}`).then((r) => json<RepoPulse>(r)),
};

// ---------- One pull request or issue, to read ----------
const repoUrl = (repo: string) => `/api/projects/${encodeURIComponent(repo)}`;
export const projects = {
  pr: (repo: string, n: number) => fetch(`${repoUrl(repo)}/prs/${n}`).then((r) => json<PrDetail>(r)),
  issue: (repo: string, n: number) => fetch(`${repoUrl(repo)}/issues/${n}`).then((r) => json<IssueDetail>(r)),
};

// ---------- AI apps here, and the keys earlier versions saved (Settings): only the last 4 characters come back ----------
export const providers = {
  state: () => fetch('/api/providers').then((r) => json<ProvidersState>(r)),
  removeKey: (id: string) => fetch(`/api/providers/${encodeURIComponent(id)}/key`, { method: 'DELETE' }).then((r) => json<ProvidersState>(r)),
  removeCompat: () => fetch('/api/providers/compat', { method: 'DELETE' }).then((r) => json<ProvidersState>(r)),
};
