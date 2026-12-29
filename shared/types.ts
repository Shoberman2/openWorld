// Contract shared by the local server (server/) and the game client (client/).
import type { StudioWork, Team } from './studio.ts';

// ---------- Places in New York City (OpenStreetMap; what is in the city is said in nyc.ts) ----------
// GET /api/geo/search?q=          -> GeoPlace[]
// GET /api/geo/reverse?lat=&lon=  -> GeoPlace
// GET /api/tiles/{v|dem|sat}/z/x/y -> map tiles (vector, terrain, imagery), cached in ~/.openworld/cache/tiles

export interface GeoPlace {
  name: string;
  label: string; // "Times Square, Manhattan"
  lat: number;
  lon: number;
  kind: string;
  /** What to look at from there. */
  look?: { lat: number; lon: number };
}

/** Building size class, derived from how "big" a repo is (commits, size, PRs, live site). */
export type Tier = 'landmark' | 'tower' | 'midrise' | 'small';

export interface Repo {
  name: string;
  owner: string;
  fullName: string;
  description: string;
  url: string;
  homepageUrl: string;
  isPrivate: boolean;
  language: string | null;
  languageColor: string | null;
  stars: number;
  diskKb: number;
  commits: number;
  prs: number;
  pushedAt: string;
  createdAt: string;
  score: number;
  tier: Tier;
  /** Served by the local server at /api/repos/:name/logo when a logo was found. */
  hasLogo: boolean;
  /** Brand color, guessed from the logo or language. */
  brandColor: string;
  /** A famous public project from the showcase (GET /api/showcase), not one of yours: look around, change nothing. */
  showcase?: boolean;
  /** A local Local IDE project with a building and activity, without a connected GitHub repo. */
  localideProject?: string;
  /** A chat project (or the General room) with its own building, without a connected GitHub repo. */
  chatProject?: string;
  /** A business in Operations with a building of its own, without a connected GitHub repo (shared/studio.ts). */
  business?: string;
  /** Its place in the plan of the city, when it has one in the middle: 0 is the first (client/src/earth/downtown.ts). Only a page gives it. */
  rank?: number;
  /** What it is called, where that is not the name of its repo or folder: by its business in Operations. Only a page gives it. */
  called?: string;
}

export interface Me {
  connected: boolean;
  /** True when at least one AI app (Claude Code, Codex, Gemini, Grok, OpenCode) is on this computer. */
  agentsReady?: boolean;
  login: string | null;
  name: string | null;
  avatarUrl: string | null;
  claudeAvailable: boolean;
  tokenSource: 'gh' | 'env' | 'config' | null;
  /** Private repos are left out of the world (Settings, or OPENWORLD_PUBLIC_ONLY=1). */
  hidePrivate?: boolean;
  hidePrivateFromEnv?: boolean;
  /** The public web demo (no GitHub, no agents, nothing saved): the page shows how to run your own. */
  demo?: boolean;
  /** "Sign in with GitHub" (device flow) is set up in this copy. */
  githubLogin?: boolean;
  /** False on a headset or another device: GitHub is connected on the computer running OpenWorld. */
  canConnect?: boolean;
  /** Settings: also show famous open-source projects next to your own (without GitHub they always show). */
  showcase?: boolean;
}

/** A desk worker: one past PR or (for repos with no PRs) one past commit. */
export interface Worker {
  id: string; // "pr-12" or "c-<sha7>"
  kind: 'pr' | 'commit';
  number: number | null;
  sha: string | null;
  title: string;
  body: string;
  author: string;
  /** True when an AI agent wrote it (bot author or Co-Authored-By: Claude/Copilot/etc). */
  isAgent: boolean;
  agentName: string | null; // "Claude", "Copilot", "Codex", "Devin"...
  state: 'merged' | 'open' | 'closed' | 'committed';
  date: string;
  additions: number;
  deletions: number;
  changedFiles: number;
  files: string[];
  url: string;
}

export interface RepoDetail {
  repo: Repo;
  readme: string; // first ~4k chars
  workers: Worker[];
  decisions: BoardDecision[];
  agents: AgentInfo[];
}

// ---------- Agent Lab's saved runs ----------
// Runs that earlier versions started. They are read from ~/.openworld/agents.json, which is never written, and only these
// fields leave the server: not what a run was asked, what it asked back, its summary or its files.

/** 'needs_input': it ended with a question for you. */
export type AgentStatus = 'needs_input' | 'done' | 'error' | 'stopped';

export interface AgentInfo {
  id: string;
  repo: string;
  name: string; // "Agent Nova"
  status: AgentStatus;
  startedAt: string;
  endedAt: string | null;
  /** 'needs_input': the time at which its question was found to be still open. */
  openAt: string | null;
  /** The app that ran it. */
  provider: AgentProviderId;
  /** Its session in that app. */
  sessionId: string | null;
  /** Its folder, inside the folder OpenWorld keeps its data in ("workspaces/Calendar-agents/ab12cd"). null when it is gone. */
  folder: string | null;
}

// ---------- Boardroom ----------

/** What the board of an earlier version decided. What it was asked, and what was said, stays in its file. */
export interface BoardDecision {
  id: string;
  resolution: string;
  /** null when the record does not say. */
  createdAt: string | null;
}

// ---------- WebSocket messages, server -> client ----------

export type ServerMsg =
  | { type: 'pulse:update'; pulse: RepoPulse }
  | { type: 'team:state'; state: TeamState }
  | { type: 'team:poses'; poses: Record<string, TeamPose> }
  | { type: 'team:emote'; id: string; name: string; kind: 'wave' }
  | { type: 'team:ping'; ping: TeamPing }
  | { type: 'team:event'; kind: 'join' | 'leave'; id: string; name: string }
  | { type: 'chat:projects'; projects: ChatProject[]; hidden: boolean }
  /** The talk with the bot is not what it was: a page that shows it reads it again (GET /api/bot). Only for pages on this computer. */
  | { type: 'bot:changed' }
  /** What Operations is doing is not what it was: a page that shows it reads it again (GET /api/studio). Only for pages on this computer. */
  | { type: 'studio:changed' };

// ---------- Work pulse: the live state of each repo, drawn onto its building ----------
// GET /api/pulse            -> RepoPulse[]   (refreshed in the background ~every 2 min; WS pulse:update on change)
// GET /api/pulse/:repo      -> RepoPulse

export type CiState = 'passing' | 'failing' | 'pending' | 'none';

export interface PulsePr {
  number: number;
  title: string;
  author: string;
  isAgent: boolean;
  url: string;
  createdAt: string;
  isDraft: boolean;
}

export interface PulseIssue {
  number: number;
  title: string;
  url: string;
  labels: string[];
  createdAt: string;
}

export interface PulseCommit {
  sha: string;
  message: string;
  author: string;
  date: string;
}

export interface RepoPulse {
  repo: string;
  ci: CiState;
  /** When the default branch entered its current CI state (best effort). */
  ciSince: string | null;
  openPrs: PulsePr[];
  openIssues: PulseIssue[];
  recentCommits: PulseCommit[]; // last ~10 on the default branch
  lastRelease: { tag: string; publishedAt: string } | null;
  pushedAt: string;
  /** No push in 30+ days. */
  stale: boolean;
  /** Saved agent runs in this repo with status needs_input. */
  activeAgents: number;
  /** Things waiting on the user: saved agent runs that ended with a question + open PRs by agents. */
  needsYou: number;
  updatedAt: string;
}

// ---------- Briefing: what happened while you were away (apartment desk, phone "Today") ----------
// GET /api/briefing?since=ISO   -> Briefing   (since defaults to the last time the briefing was opened)
// POST /api/briefing/seen       -> {ok:true}

export interface Briefing {
  since: string;
  finished: AgentInfo[]; // runs that ended since `since`
  needsInput: AgentInfo[]; // status === 'needs_input'
  failingCi: { repo: string; since: string | null }[];
  newPrs: (PulsePr & { repo: string })[];
  headline: string; // one-sentence plain summary, e.g. "3 runs finished overnight, and 1 agent has a question."
}

// ---------- REST summary ----------
// GET  /api/me                      -> Me
// POST /api/token {token}           -> Me             (save a GitHub token when gh is not available; loopback only)
// GET  /api/repos                   -> Repo[]
// GET  /api/repos/:name             -> RepoDetail
// GET  /api/repos/:name/logo        -> image bytes (404 if none)
// GET  /api/showcase                -> {on, connected, repos: Repo[]}  (famous public projects; empty when off)
// POST /api/settings/showcase {on}  -> {showcase}     (show them next to your own repos; loopback only)
// GET  /api/agents                  -> AgentInfo[]
// POST /api/events {name, props}    -> {ok:true}     (local-only product analytics)
// GET  /api/stats                   -> learning metrics summary

// ---------- One PR or issue in detail (read only) ----------
// GET  /api/projects/:repo/prs/:n                 -> PrDetail
// GET  /api/projects/:repo/issues/:n              -> IssueDetail

export interface PrDetail {
  number: number;
  title: string;
  body: string;
  author: string;
  isAgent: boolean;
  url: string;
  isDraft: boolean;
  createdAt: string;
  headRef: string;
  baseRef: string;
  additions: number;
  deletions: number;
  changedFiles: number;
  files: { path: string; additions: number; deletions: number }[];
  ci: CiState;
  /** GitHub's mergeability: false = conflicts, null = still computing. */
  mergeable: boolean | null;
  reviewDecision: 'APPROVED' | 'CHANGES_REQUESTED' | 'REVIEW_REQUIRED' | null;
  comments: number;
}

export interface IssueDetail {
  number: number;
  title: string;
  body: string;
  author: string;
  url: string;
  labels: string[];
  createdAt: string;
  comments: number;
}

// ---------- AI apps on this computer, and keys saved by earlier versions (Settings) ----------
// OpenWorld uses no key. Saved ones live only on this machine, in ~/.openworld/config.json (mode 0600), until they are
// removed. The API never returns a key, only its last 4.
// GET    /api/providers                      -> ProvidersState
// DELETE /api/providers/:id/key              -> ProvidersState   (loopback only)
// DELETE /api/providers/compat               -> ProvidersState   (loopback only)

export type AgentProviderId = 'claude' | 'codex' | 'gemini' | 'grok' | 'opencode';

export interface ProviderStatus {
  id: AgentProviderId;
  label: string; // "Claude Code"
  vendor: string; // "Anthropic"
  /** Its command was found on PATH. */
  installed: boolean;
  version: string | null;
  /** Signed in through the CLI's own login (no key needed). */
  signedIn: boolean;
  /** The key there is for its vendor: the one in the environment, else a saved one. */
  key: { set: boolean; last4: string | null; fromEnv: boolean };
  /** The key an earlier version saved, whether or not the environment has one too: this is what can be removed. */
  saved: { set: boolean; last4: string | null };
}

/** One app with agents on this computer. `sessions`: those in the city now; of these `working` are at work and `asks` need you. */
export interface Connection { name: string; sessions: number; working: number; asks: number; /** It is here, and could not be read just now. */ unread?: true }
export interface Connections {
  apps: Connection[];
  /** The AI app the bot thinks with. Null: none is signed in. */
  bot: string | null;
  /** Private projects are hidden: nothing is said of the apps. */
  hidden: boolean;
}

export interface ProvidersState {
  providers: ProviderStatus[];
  /** The one that was picked in an earlier version, else the first one here: the Chairman wears its colors. */
  defaultProvider: AgentProviderId | null;
  /** The OpenAI-compatible endpoint there is: the one in the environment, else a saved one. */
  compat: CompatStatus | null;
  /** The one an earlier version saved, whether or not the environment has one too: this is what can be removed. */
  savedCompat: CompatStatus | null;
  /** Keys can only be removed from this computer (not from a headset on the network). */
  canEdit: boolean;
}

export interface CompatStatus {
  preset: string | null; // "openrouter", "ollama"… or null for a custom URL
  baseUrl: string;
  model: string;
  key: { set: boolean; last4: string | null };
  fromEnv: boolean;
}

// ---------- Building history ("Replay history" in a building that is opened up) ----------
// GET /api/repos/:name/history -> RepoHistory   (cached on disk; GitHub's stats can take a few seconds the first time)
export interface RepoHistory {
  repo: string;
  /** How wide each bucket is: weeks for a repo up to three years old, calendar months beyond that. */
  unit: 'week' | 'month';
  /** Commits per bucket, oldest first, covering the repo's whole life (`t` is the bucket's first day, ISO). */
  buckets: { t: string; commits: number }[];
  totalCommits: number;
  /** Date of the very first commit, when GitHub could tell us. */
  firstCommitAt: string | null;
  createdAt: string;
  pushedAt: string;
  releases: { tag: string; publishedAt: string }[];
  /** When each contributor's first commit landed (to the bucket), oldest first. Empty when unknown. */
  contributors: { login: string; firstAt: string; commits: number }[];
  /** 'commits' (counted from the commit log) and 'stats' (GitHub's contributor stats, coarser) are real; 'estimate' is even growth between createdAt and pushedAt. */
  source: 'stats' | 'commits' | 'estimate';
  /** True for 'estimate': the curve is a guess and must be labelled as one. */
  approximate: boolean;
  fetchedAt: string;
}

// ---------- Teammates (server/team, client/src/team) ----------
// People on the same team see each other in the world. Each player's own server holds one outbound
// connection to a small team relay (presence only) and bridges it to the page: `team:*`
// messages on /ws, and these routes. Settings routes are loopback only, like keys.
// GET  /api/team                      -> TeamState  (invites only when asked from this computer)
// POST /api/team/host {name?, port?}  -> TeamState  (start a relay inside this server and join it)
// POST /api/team/join {invite, name?} -> TeamState
// POST /api/team/leave                -> TeamState
// POST /api/team/settings {name?, shareLocation?, shareWork?, sharePrivate?} -> TeamState
// POST /api/team/emote {kind:'wave'}  -> {ok:true}
// POST /api/team/ping {lat, lon, alt, label} -> {ok:true}   (a "come here" marker for everyone)
// The page reports its own robot over /ws: {type:'team:pose', pose: TeamPoseReport}.

export type TeamStatus = 'off' | 'connecting' | 'online' | 'error';

/** Where a robot is and how it's moving. Positions are lat/lon/altitude: every player's scene has its own origin. */
export interface TeamPose {
  lat?: number; lon?: number;
  /** Meters above sea level, and above the ground under them. */
  alt?: number; agl?: number;
  /** Robot rotation, Euler YXZ (x, y, z). */
  rot: [number, number, number];
  /** Robot animation state, ground speed, vehicle id, thrusters, lean, wingsuit, pedal cadence. */
  st: string; sp: number; veh: string; rk: number; lx: number; lz: number; wg: number; cad: number;
  /** Inside a project HQ (x/y/z are in that interior's own space) or another building. */
  in?: 'hq' | 'room';
  x?: number; y?: number; z?: number;
}

/** What the page tells its own server about the player, ~10 times a second. */
export interface TeamPoseReport extends TeamPose {
  /** "Midtown, New York". */
  place?: string;
  /** The project HQ the player is in (its repo name here), and the floor ("Work floor"). */
  repo?: string; room?: string;
  /** Any other building they're inside. */
  title?: string;
  /** Full name of a public showcase project the player is visiting (it isn't one of their repos). */
  pub?: string;
}

export interface TeamWork {
  /** Project name, or "A private project" when it's private and you don't have it too. */
  repo: string;
  private: boolean;
  branch: string | null;
  file: string | null;
  agents: { name: string; status: string }[];
  agentCount: number;
}

export interface TeamMember {
  id: string;
  name: string;
  /** Their suit color in your world. */
  color: string;
  online: boolean;
  /** Connected, but their game isn't open. */
  idle: boolean;
  lastSeen: string;
  place: string | null;
  lat: number | null; lon: number | null;
  vehicle: string;
  /** localRepo: your own repo of the same name, when you have it (you can meet inside). fullName: set for public projects. */
  inside: { kind: 'hq' | 'room'; label: string; localRepo: string | null; fullName: string | null; room: string | null } | null;
  work: TeamWork | null;
}

export interface TeamState {
  status: TeamStatus;
  error: string | null;
  /** On a team (connected or trying to be). */
  configured: boolean;
  /** This computer runs the team's relay. */
  hosting: boolean;
  /** "host:4319", never the code. */
  relay: string | null;
  me: { id: string; name: string } | null;
  members: TeamMember[];
  cap: number;
  shareLocation: boolean;
  shareWork: boolean;
  sharePrivate: boolean;
  /** Hide-private mode is on: private details are never shared, whatever the toggle says. */
  hidePrivate: boolean;
  /** Team settings can only be changed from this computer. */
  canEdit: boolean;
  /** Pasteable invites (relay address + team code). Empty unless asked from this computer. */
  invites: { label: string; url: string }[];
}

export interface TeamPing { from: string; name: string; lat: number; lon: number; alt: number; label: string; ts: number; mine: boolean }

/** Page -> its own server, over /ws. */
export type ClientMsg = { type: 'team:pose'; pose: TeamPoseReport };

export interface LocalIdeProject {
  id: string;
  name: string;
  /** The business of Operations that it is (StudioBusiness.id), by its folder or its repository, and never by its name. */
  business?: string;
  /** Its repository on GitHub, where that has another name and its owner wrote it down (server/project-names.ts). */
  repo?: string;
}

export interface LocalIdeRun {
  id: string;
  threadId?: string;
  /** A session of another app on this computer (server/local-sessions.ts), "<app>:<its id there>": it is seen here, and answered only there. */
  sessionId?: string;
  href?: string | null;
  /** The app or the terminal it is open in or kept in ("Terminal", "Cursor"), when OpenWorld can bring that to the front. */
  place?: string;
  /** It is closed, and a command takes it up again: in a new window of this terminal, or '' where that has to be typed. */
  again?: string;
  parentResidentId?: string;
  startedAt?: string;
  /** Stable across prompts in the same Local IDE thread. */
  residentId: string;
  projectId: string;
  /** What it is about, in the few words its app has for it. For a page: short, and '' when it says nothing or may hold something private. */
  title: string;
  /** Its latest step in plain words, while it works (shared/steps.ts). */
  doing?: string;
  provider: string;
  model: string | null;
  status: string;
  finishedAt: string | null;
  /** The piece of work of Operations (StudioWork) that this is: its session, or, where it has none, what Operations does by itself or waits for. */
  studio?: { id: string; team: Team; title: string; by: StudioWork['by']; /** A question that only starts the next work of a business (StudioAsk.starts). */ starts?: true };
}

export interface LocalIdeActivity {
  projects: LocalIdeProject[];
  active: LocalIdeRun[];
  recent: LocalIdeRun[];
  /** Who is waiting for you, and for which kind of answer. What was asked is not in here. */
  inbox: LocalIdeWaiting[];
}

export interface LocalIdeWaiting {
  id: string;
  threadId: string;
  projectId: string;
  kind: 'question' | 'approval';
}

// ---------- Your projects (/api/local) ----------
// These answer pages on this computer only. No answer has more of a saved project than ChatProject says.
// GET    /api/local/projects               -> {projects, hidden, chairName, welcomed, tour}   (hidden: private projects are, so only General is listed)
// PUT    /api/local/chair {name?, welcomed?, how?, tour?} -> {chairName, welcomed, tour}
// GET    /api/local/folders                -> ChatFolder[]   (folders on this computer that look like projects)
// POST   /api/local/projects {dir, name?}  -> ChatProject   (while hidden: its id, and neither name nor folder)
// DELETE /api/local/projects/:id           -> {ok}
// Live: chat:projects over /ws. (The names are from the versions that had chats.)

export interface ChatProject {
  id: string;
  name: string;
  /** Its folder. null for General (no files). */
  dir: string | null;
  /** The folder has gone since it was added. */
  missing?: boolean;
  /** When it was marked finished, in an earlier version. */
  finishedAt?: string;
  /** An answer given while private projects are hidden: it was saved, and this is not its name. */
  hidden?: boolean;
  /** In the answer to adding a folder: it is a project since now, and was not one before. */
  made?: boolean;
}

/** `repo`: the name of the repository the folder was cloned from, when it has one (the name its building carries in the city). */
export interface ChatFolder { dir: string; name: string; added: boolean; repo?: string }

/** How far the Chairman's first-launch setup got. */
export interface TourProgress {
  /** The step it is on (an index into the steps of client/src/chat/welcomeFlow.ts). */
  at: number;
  /** What was answered at each step before it, in the words on the button ('' for a step never shown). */
  answered: string[];
  /** The setup was passed up at the first step: only his name is still asked. */
  passed: boolean;
}

export interface UsageWindow { label: string; usedPercent: number; resetsAt?: string; windowMins?: number }
export interface ProviderUsage { provider: 'claude' | 'codex' | 'grok' | 'opencode'; name: string; plan?: string; windows: UsageWindow[]; checkedAt: string; note?: string }
export interface UsageReport { providers: ProviderUsage[] }
