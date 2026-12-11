// Contract shared by the local server (server/) and the game client (client/).

export type CityId = 'nyc' | 'sf' | 'miami' | 'boston';

// ---------- Real places (OpenStreetMap) ----------
// GET /api/geo/search?q=          -> GeoPlace[]
// GET /api/geo/reverse?lat=&lon=  -> GeoPlace
// GET /api/tiles/{v|dem|sat}/z/x/y -> map tiles (vector, terrain, imagery), cached in ~/.openworld/cache/tiles

export interface GeoPlace {
  name: string;
  label: string; // "Times Square, New York, United States"
  lat: number;
  lon: number;
  countryCode: string;
  kind: string;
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
  /** A local SSHCode project with a building and activity, without a connected GitHub repo. */
  sshcodeProject?: string;
  /** A chat project (or the General room) with its own building, without a connected GitHub repo. */
  chatProject?: string;
}

export interface Me {
  connected: boolean;
  /** True when at least one coding agent (Claude Code, Codex, Gemini, Grok, OpenCode) is ready to take tasks. */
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

// ---------- Live agents (Claude Code running in a clone of the repo) ----------

export type AgentStatus = 'preparing' | 'running' | 'needs_input' | 'done' | 'error' | 'stopped';

/** What the user decided at the lobby review station. null = not reviewed yet. */
export type ReviewState = 'pending' | 'approved' | 'changes_requested' | 'discarded';

export interface AgentInfo {
  id: string;
  repo: string;
  task: string;
  name: string; // human-ish name e.g. "Agent Nova"
  status: AgentStatus;
  branch: string;
  startedAt: string;
  endedAt: string | null;
  lastAction: string;
  filesChanged: string[];
  prUrl: string | null;
  costUsd: number | null;
  /** Set while status is 'needs_input': the question the agent is blocked on. */
  question?: string | null;
  /** Agent's own final summary of what it did (last result text). */
  summary?: string | null;
  /** `git diff --stat` one-liner, e.g. "3 files changed, +40 −12". */
  diffStat?: string | null;
  /** Review lifecycle; 'pending' once a run finishes with changes. */
  review?: ReviewState | null;
  /** Schedule that started this run, if any. */
  scheduleId?: string | null;
  /** Claude Code session, so answers and change requests resume the same conversation. */
  sessionId?: string | null;
  /** Which coding agent runs this (claude | codex | gemini | grok | opencode). Older runs have none and were Claude. */
  provider?: AgentProviderId;
}

export type AgentEvent =
  | { kind: 'status'; status: AgentStatus; message?: string }
  | { kind: 'text'; text: string }
  | { kind: 'tool'; tool: string; summary: string; input?: unknown }
  | { kind: 'tool_result'; summary: string; isError: boolean }
  | { kind: 'diff'; stat: string; diff: string; files: string[] }
  | { kind: 'result'; text: string; costUsd: number | null };

// ---------- Boardroom ----------

export interface BoardMember {
  id: string; // "chair" | "cto" | "product" | "design" | "growth"
  name: string;
  role: string;
  color: string;
}

export interface BoardMessage {
  memberId: string;
  text: string;
  stance: 'for' | 'against' | 'neutral';
}

export interface BoardDecision {
  id: string;
  repo: string;
  question: string;
  messages: BoardMessage[];
  resolution: string;
  createdAt: string;
}

// ---------- WebSocket messages, server -> client ----------

export type ServerMsg =
  | { type: 'agent:update'; agent: AgentInfo }
  | { type: 'agent:event'; agentId: string; event: AgentEvent; ts: number }
  | { type: 'office:message'; message: OfficeMessage }
  | { type: 'office:typing'; on: boolean; channel: OfficeChannel }
  | { type: 'master:message'; repo: string; message: MasterMessage }
  | { type: 'master:typing'; repo: string; on: boolean }
  | { type: 'pulse:update'; pulse: RepoPulse }
  | { type: 'schedule:update'; schedule: Schedule }
  | { type: 'team:state'; state: TeamState }
  | { type: 'team:poses'; poses: Record<string, TeamPose> }
  | { type: 'team:chat'; message: TeamChatMessage }
  | { type: 'team:emote'; id: string; name: string; kind: 'wave' }
  | { type: 'team:ping'; ping: TeamPing }
  | { type: 'team:event'; kind: 'join' | 'leave'; id: string; name: string }
  | { type: 'chat:thread'; thread: ChatThreadInfo }
  | { type: 'chat:removed'; threadId: string }
  | { type: 'chat:message'; threadId: string; message: ChatMessage }
  | { type: 'chat:part'; threadId: string; messageId: string; index: number; part: ChatPart }
  /** `at` is where this text starts in the part, so a repeated or missed piece is noticed instead of garbling the reply. */
  | { type: 'chat:delta'; threadId: string; messageId: string; index: number; at: number; text: string }
  | { type: 'chat:projects'; projects: ChatProject[] };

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
  /** Agents in this repo with status preparing|running|needs_input. */
  activeAgents: number;
  /** Things waiting on the user: agent runs pending review + agents needing input + open PRs by agents. */
  needsYou: number;
  updatedAt: string;
}

// ---------- Agent review + questions ----------
// GET  /api/agents/:id/diff                      -> {stat: string, diff: string, files: string[]}
// POST /api/agents/:id/review {action, note?}    -> AgentInfo
//      action 'approve' = commit+push+open PR (same as /pr), 'changes' = resume the agent with note,
//      'discard' = mark discarded and remove the worktree
// POST /api/agents/:id/answer {text}             -> AgentInfo  (resumes a needs_input agent)
// Env OPENWORLD_FAKE_AGENTS=1: agents are simulated (no claude, no clone) with a fake diff, for tests/tutorials.
// Env OPENWORLD_DRY_PR=1: "approve" never pushes; it records a fake prUrl.

export type ReviewAction = 'approve' | 'changes' | 'discard';

// ---------- Schedules: project leads that work while you're away ----------
// GET    /api/schedules                 -> Schedule[]
// POST   /api/schedules {repo, task, cadence, hour, weekday?} -> Schedule
// PATCH  /api/schedules/:id {enabled?, task?, cadence?, hour?, weekday?} -> Schedule
// DELETE /api/schedules/:id             -> {ok:true}
// POST   /api/schedules/:id/run         -> AgentInfo   (run now)

export interface Schedule {
  id: string;
  repo: string;
  task: string;
  cadence: 'daily' | 'weekly';
  hour: number; // local hour 0-23
  weekday?: number; // 0=Sun, weekly only
  enabled: boolean;
  lastRunAt: string | null;
  lastAgentId: string | null;
  nextRunAt: string | null;
  createdAt: string;
}

// ---------- Briefing: what happened while you were away (apartment desk, phone "Today") ----------
// GET /api/briefing?since=ISO   -> Briefing   (since defaults to the last time the briefing was opened)
// POST /api/briefing/seen       -> {ok:true}

export interface Briefing {
  since: string;
  finished: AgentInfo[]; // runs that ended since `since`
  needsReview: AgentInfo[]; // review === 'pending'
  needsInput: AgentInfo[]; // status === 'needs_input'
  failingCi: { repo: string; since: string | null }[];
  newPrs: (PulsePr & { repo: string })[];
  scheduled: Schedule[]; // enabled schedules, soonest first
  headline: string; // one-sentence plain summary, e.g. "3 runs finished overnight, 2 need your review."
}

// ---------- SSE streams ----------
// POST /api/talk       body TalkRequest       -> SSE events: {delta:string} ... {done:true}
// POST /api/boardroom  body BoardroomRequest  -> SSE events:
//      {type:'turn', memberId}  {type:'delta', memberId, delta}
//      {type:'message', message: BoardMessage}  {type:'resolution', text}  {type:'done', decision}
export interface TalkRequest {
  repo: string;
  workerId: string; // a Worker id, or "reception" for the lobby receptionist
  messages: { role: 'user' | 'assistant'; content: string }[];
}

export interface BoardroomRequest {
  repo: string;
  question: string;
}

// ---------- REST summary ----------
// GET  /api/me                      -> Me
// POST /api/token {token}           -> Me             (save a GitHub token when gh is not available)
// GET  /api/repos                   -> Repo[]
// GET  /api/repos/:name             -> RepoDetail
// GET  /api/repos/:name/logo        -> image bytes (404 if none)
// GET  /api/showcase                -> {on, connected, repos: Repo[]}  (famous public projects; empty when off)
// POST /api/settings/showcase {on}  -> {showcase}     (show them next to your own repos; loopback only)
// GET  /api/agents                  -> AgentInfo[]
// POST /api/agents {repo, task}     -> AgentInfo
// GET  /api/agents/:id/log          -> {events: {event:AgentEvent, ts:number}[]}
// POST /api/agents/:id/stop         -> AgentInfo
// POST /api/agents/:id/pr           -> AgentInfo (commits, pushes branch, opens PR)
// POST /api/events {name, props}    -> {ok:true}     (local-only product analytics)
// GET  /api/stats                   -> learning metrics summary

// ---------- Office / phone ----------
// The office ("HQ") is one orchestrator agent that owns every repo and dispatches worker agents.
// POST /api/office/message {channel, text, subject?} -> SSE: {type:'me', message} {type:'delta', delta}
//      {type:'message', message} (HQ's final message, with dispatched agents) {type:'error', error} {type:'done'}
// GET  /api/office/thread  -> {messages: OfficeMessage[], unread: number}
// POST /api/office/read {channel?} -> {unread}   (marks HQ messages read, optionally for one channel)

export type OfficeChannel = 'text' | 'email';

export interface OfficeDispatch {
  agentId: string;
  agentName: string;
  repo: string;
  task: string;
}

export interface OfficeMessage {
  id: string;
  from: 'me' | 'hq';
  channel: OfficeChannel;
  subject?: string;
  text: string;
  ts: string;
  /** Worker agents HQ started because of this message. */
  dispatched?: OfficeDispatch[];
  /** Repos whose project lead HQ handed this to (see masters). */
  delegated?: string[];
  /** Agents this message is about (stops, PRs, finish reports). */
  refs?: { agentId: string; action: 'stopped' | 'pr' | 'report' }[];
  read?: boolean;
}

export interface OfficeRequest {
  channel: OfficeChannel;
  text: string;
  subject?: string;
  /** Client session id, for local analytics only. */
  session?: string;
}

// ---------- Project masters (phone "Projects" app) ----------
// Every repo has a master agent: the lead for that building, reachable by text from anywhere.
// It knows the repo (README, recent PRs/commits, agents in the building), answers questions and
// dispatches worker agents into that repo. HQ sits above the masters and can delegate to them.
// GET  /api/masters                 -> {threads: MasterThreadSummary[]}  (only repos with messages)
// GET  /api/masters/:repo           -> {messages: MasterMessage[]}
// POST /api/masters/:repo/message {text} -> SSE, same events as /api/office/message
// POST /api/masters/:repo/read      -> {unread}

export interface MasterMessage {
  id: string;
  repo: string;
  /** 'hq' when HQ delegated work to this master. */
  from: 'me' | 'master' | 'hq';
  text: string;
  ts: string;
  dispatched?: OfficeDispatch[];
  refs?: { agentId: string; action: 'stopped' | 'pr' | 'report' }[];
  read?: boolean;
}

export interface MasterThreadSummary {
  repo: string;
  unread: number;
  last: MasterMessage | null;
}

// ---------- Project control (phone project page): act on a repo's PRs, issues and CI ----------
// GET  /api/projects/:repo/prs/:n                 -> PrDetail
// POST /api/projects/:repo/prs/:n/merge           -> ControlResult   (squash merge)
// POST /api/projects/:repo/prs/:n/close           -> ControlResult
// POST /api/projects/:repo/prs/:n/comment {body}  -> ControlResult
// GET  /api/projects/:repo/issues/:n              -> IssueDetail
// POST /api/projects/:repo/issues {title, body?}  -> ControlResult  (number/url of the new issue)
// POST /api/projects/:repo/issues/:n/close        -> ControlResult
// POST /api/projects/:repo/issues/:n/comment {body} -> ControlResult
// POST /api/projects/:repo/issues/:n/agent        -> AgentInfo      (an agent takes the issue as its task)
// POST /api/projects/:repo/ci/rerun               -> ControlResult  (re-runs the failed jobs of the latest failed Actions run)
// Every write refreshes that repo's pulse. Env OPENWORLD_DRY_GITHUB=1 (implied by OPENWORLD_DRY_PR=1): writes are
// logged, never sent, and answered with a fake success.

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

export interface ControlResult {
  ok: true;
  message: string;
  number?: number;
  url?: string;
  /** True when OPENWORLD_DRY_GITHUB kept the write from reaching GitHub. */
  dry?: boolean;
}

// ---------- Agent providers + your own keys (Settings → Agents & keys) ----------
// Keys live only on this machine, in ~/.openworld/config.json (mode 0600). The API never returns a key, only its last 4.
// GET    /api/providers                      -> ProvidersState
// POST   /api/providers/:id/key {key}        -> ProvidersState   (validated with a cheap API call; loopback only)
// DELETE /api/providers/:id/key              -> ProvidersState   (loopback only)
// POST   /api/providers/default {provider}   -> ProvidersState   (default agent for new tasks)
// POST   /api/providers/chat {provider, model} -> ProvidersState (who voices HQ, the leads and the desks)
// POST /api/agents accepts an optional {provider}.

export type AgentProviderId = 'claude' | 'codex' | 'gemini' | 'grok' | 'opencode';

export interface ProviderStatus {
  id: AgentProviderId;
  label: string; // "Claude Code"
  vendor: string; // "Anthropic"
  /** CLI found on PATH (and new enough). */
  installed: boolean;
  version: string | null;
  /** Signed in through the CLI's own login (no key needed). */
  signedIn: boolean;
  /** A key is stored in config (or set by env). */
  key: { set: boolean; last4: string | null; fromEnv: boolean };
  /** Can take a task right now. */
  ready: boolean;
  /** What to do when not ready, e.g. "Install Codex CLI: npm i -g @openai/codex". */
  hint: string | null;
  installCmd: string;
  keyUrl: string; // where to create a key
  keyPrefix: string; // "sk-ant-", "sk-", "AIza", "xai-"; "" when it borrows the other keys (OpenCode)
}

export interface ProvidersState {
  providers: ProviderStatus[];
  defaultProvider: AgentProviderId | null;
  chat: { provider: ChatProviderId | null; model: string | null; models: string[]; options: ChatProviderId[] };
  /** Any OpenAI-compatible endpoint (OpenRouter, Ollama, LM Studio, Groq…), or null when none is set up. */
  compat: CompatStatus | null;
  /** Keys can only be changed from this computer (not from a headset on the network). */
  canEdit: boolean;
}

export type ChatProviderId = 'anthropic' | 'claude-cli' | 'codex-cli' | 'openai' | 'gemini' | 'xai' | 'grok-cli' | 'compat';

export interface CompatStatus {
  preset: string | null; // "openrouter", "ollama"… or null for a custom URL
  baseUrl: string;
  model: string;
  key: { set: boolean; last4: string | null };
  fromEnv: boolean;
}

// POST   /api/providers/compat/test {preset?, baseUrl, key?, model?} -> CompatTest (loopback only)
// POST   /api/providers/compat      {preset?, baseUrl, key?, model}  -> ProvidersState (tested first; loopback only)
// DELETE /api/providers/compat                                       -> ProvidersState
export interface CompatTest { ok: boolean; message: string; models: string[] }

// ---------- Building history (the "Replay history" film at an HQ) ----------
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

// ---------- Clips (photo mode / an HQ's "Record clip") ----------
// POST /api/clips?repo=&kind=&aspect=&seconds=  body: the video bytes (video/mp4 or video/webm) -> ClipInfo
// GET  /api/clips                               -> ClipInfo[]   (newest first)
// GET  /api/clips/:name                         -> the video
export interface ClipInfo {
  name: string;
  url: string;
  /** Where it is on this computer, e.g. "~/.openworld/clips/2026-…-orbit.mp4". */
  path: string;
  repo: string;
  kind: string;
  aspect: string;
  bytes: number;
  takenAt: string;
}

// ---------- Teammates (server/team, client/src/team) ----------
// People on the same team see each other in the world. Each player's own server holds one outbound
// connection to a small team relay (presence and chat only) and bridges it to the page: `team:*`
// messages on /ws, and these routes. Settings routes are loopback only, like keys.
// GET  /api/team                      -> TeamState  (invites only when asked from this computer)
// GET  /api/team/chat                 -> {messages: TeamChatMessage[]}
// POST /api/team/host {name?, port?}  -> TeamState  (start a relay inside this server and join it)
// POST /api/team/join {invite, name?} -> TeamState
// POST /api/team/leave                -> TeamState
// POST /api/team/settings {name?, shareLocation?, shareWork?, sharePrivate?} -> TeamState
// POST /api/team/chat {text}          -> {ok:true}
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
  agents: { name: string; task: string; status: string }[];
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

export interface TeamChatMessage { id: string; from: string; name: string; text: string; ts: number; mine: boolean }
export interface TeamPing { from: string; name: string; lat: number; lon: number; alt: number; label: string; ts: number; mine: boolean }

/** Page -> its own server, over /ws. */
export type ClientMsg = { type: 'team:pose'; pose: TeamPoseReport };

export interface SshcodeProject {
  id: string;
  name: string;
}

export interface SshcodeRun {
  id: string;
  threadId?: string;
  controlRunId?: string;
  href?: string | null;
  parentResidentId?: string;
  startedAt?: string;
  /** Stable across prompts in the same SSHCode thread. */
  residentId: string;
  projectId: string;
  title: string;
  provider: string;
  model: string | null;
  status: string;
  finishedAt: string | null;
}

export interface SshcodeActivity {
  projects: SshcodeProject[];
  active: SshcodeRun[];
  recent: SshcodeRun[];
  inbox: SshcodeInboxItem[];
}

export interface CityQuestion {
  id: string;
  text: string;
  choices: string[];
  freeText: boolean;
}

export interface SshcodeInboxItem {
  id: string;
  threadId: string;
  projectId: string;
  title: string;
  kind: 'question' | 'approval';
  createdAt: string;
  questions: CityQuestion[];
  prompt?: string;
  decisions?: ('accept' | 'decline')[];
  href: string | null;
}

export interface CityControlCatalog {
  projects: { id: string; name: string }[];
  models: { instanceId: string; model: string }[];
}

export interface CityTranscriptEntry {
  role: 'user' | 'assistant';
  text: string;
}

// ---------- City chat: OpenWorld's own conversations, with any model, saved on this computer ----------
// GET    /api/chat                         -> ChatState
// GET    /api/chat/search?q=               -> {hits: ChatSearchHit[]}
// GET    /api/chat/projects/:id/files?q=   -> {files: string[]}
// GET    /api/chat/threads/:id             -> ChatThread
// POST   /api/chat/threads {projectId, model?, access?, mode?, options?, text}  -> ChatThread   (starts the first turn)
// POST   /api/chat/threads/:id/messages {text, model?, access?, mode?, options?} -> ChatThreadInfo
//        (while the agent is still working, the message waits in the thread's queue and is sent when it finishes)
// DELETE /api/chat/threads/:id/queue/:qid  -> ChatThreadInfo   (take a waiting message back)
// POST   /api/chat/threads/:id/stop        -> ChatThreadInfo   (also drops what was waiting)
// PATCH  /api/chat/threads/:id {title?, model?, access?, mode?, options?, read?} -> ChatThreadInfo
// DELETE /api/chat/threads/:id             -> {ok}
// GET    /api/chat/folders                 -> ChatFolder[]   (folders on this computer that look like projects)
// POST   /api/chat/projects {dir, name?}   -> ChatProject
// PATCH  /api/chat/projects/:id {instructions} -> ChatProject
// DELETE /api/chat/projects/:id            -> {ok}
// PUT    /api/chat/instructions {text}     -> {instructions}   (what every agent is told, in every chat)
// Live: chat:thread, chat:message, chat:part, chat:delta, chat:removed, chat:projects over /ws.

/** Who answers: a signed-in coding CLI (works in the project's folder) or a vendor API key (talks only). */
export type ChatEngineId = 'claude' | 'codex' | 'grok' | 'gemini-cli' | 'opencode' | 'anthropic' | 'openai' | 'gemini' | 'xai' | 'compat';

/** What the model may do in the project's folder: look, edit files and run safe commands, or anything. */
export type ChatAccess = 'read' | 'edit' | 'full';

/** Whether the agent does the work, or only lays out a plan and changes nothing until you say go. */
export type ChatMode = 'work' | 'plan';

/** Settings a model takes beyond its name: how hard it thinks (`effort`), and a faster service tier (`fast`). */
export type ChatOptions = { effort?: string; fast?: boolean };

/** One such setting, as a model offers it: a pick among levels, or a switch. */
export interface ChatModelSetting {
  id: 'effort' | 'fast';
  label: string; // "Effort"
  /** Levels to pick from, lowest first. Absent for a switch. */
  choices?: { id: string; label: string }[];
  /** What the model uses when nothing is picked. */
  fallback?: string;
  /** One line on what a switch does. */
  note?: string;
}

export interface ChatModelOption {
  /** `${engine}:${model}`; the model part is empty for "whatever that CLI is set to". */
  id: string;
  engine: ChatEngineId;
  model: string;
  label: string; // "Opus"
  group: string; // "Claude"
  /** Reads and edits files and runs commands in the project's folder (a coding CLI), not just talk. */
  agent: boolean;
  /** What can be set on this model. Empty when it has nothing to set. */
  settings: ChatModelSetting[];
}

export interface ChatProject {
  id: string;
  name: string;
  /** The folder its agents work in. null for General (no files). */
  dir: string | null;
  /** The folder has gone since it was added. */
  missing?: boolean;
  /** What every agent in this project is told, on top of the instructions for every chat. */
  instructions?: string;
  /** When you marked the project finished. Its chats are kept; a new message reopens it. */
  finishedAt?: string;
}

/** `repo`: the name of the repository the folder was cloned from, when it has one (the name its building carries in the city). */
export interface ChatFolder { dir: string; name: string; added: boolean; repo?: string }

export type ChatPart =
  | { t: 'text'; text: string }
  | { t: 'tool'; label: string; state: 'run' | 'ok' | 'err' };

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  ts: number;
  parts: ChatPart[];
  /** Assistant messages: the model that wrote it, as shown ("Claude Opus"). */
  model?: string;
  error?: string;
  stopped?: boolean;
  /** Assistant messages: what the turn took, as far as its engine said. */
  usage?: ChatTurnUsage;
}

/** What one turn took: how long, and the tokens and dollars its engine reported (a plan may already cover the dollars). */
export interface ChatTurnUsage { ms?: number; inputTokens?: number; outputTokens?: number; costUsd?: number }

export type ChatStatus = 'idle' | 'running' | 'error';

export interface ChatThreadInfo {
  id: string;
  title: string;
  projectId: string;
  /** The resident who works this thread in the city ("Nova"). */
  agent: string;
  /** ChatModelOption.id for the next turn. */
  model: string;
  access: ChatAccess;
  mode: ChatMode;
  /** The model settings for the next turn. */
  options: ChatOptions;
  /** Messages sent while the agent was still working: each is sent when the turn before it ends. */
  queue: { id: string; text: string }[];
  status: ChatStatus;
  /** What it is doing right now ("Editing src/app.ts"), while running. */
  lastAction: string | null;
  createdAt: string;
  updatedAt: string;
  /** When the current (or last) turn started and ended. */
  startedAt: string | null;
  finishedAt: string | null;
  /** A reply arrived that hasn't been opened yet. */
  unread: boolean;
  preview: string;
}

export interface ChatThread extends ChatThreadInfo {
  messages: ChatMessage[];
}

export interface ChatSearchHit {
  threadId: string;
  title: string;
  messageId?: string;
  role?: ChatMessage['role'];
  snippet?: string;
}

export interface ChatState {
  projects: ChatProject[];
  threads: ChatThreadInfo[];
  models: ChatModelOption[];
  /** Model for a brand-new chat. null when nothing is set up yet. */
  defaultModel: string | null;
  /** What to do when no model is ready, in plain words. */
  setupHint: string | null;
  /** What every agent is told, in every chat (your own standing instructions). */
  instructions: string;
  /** The name you gave the Chairman ('' until he has one: he is "the Chairman"). */
  chairName: string;
  /** The Chairman has shown you around: his tour at the first launch is over, or was passed up. */
  welcomed: boolean;
  /** Where that tour was left, so it goes on from there after a restart or a move to another city. null: not begun, or over. */
  tour: TourProgress | null;
}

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
