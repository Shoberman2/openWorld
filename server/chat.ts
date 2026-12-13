// City chat: OpenWorld's own conversations. Any model the user has (a signed-in Claude Code, Codex or Grok, a
// vendor key, or a local model) answers in a thread; each thread is a resident who works in the building of the
// project it belongs to. Threads and projects are saved under ~/.openworld/chat and never leave this computer.
//
// Coding CLIs work in the project's own folder and keep their session, so a follow-up continues the same
// conversation. Vendor keys talk only: the whole thread is sent each turn.
import { randomUUID } from 'node:crypto';
import { constants as FS, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { lstat, open as openFile, readdir, stat, type FileHandle } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, isAbsolute, join, parse, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import type { ChildProcess } from 'node:child_process';
import type { Express, Request, Response } from 'express';
import type { ChatAccess, ChatEngineId, ChatFolder, ChatMessage, ChatMode, ChatModelOption, ChatModelSetting, ChatOptions, ChatPart, ChatProject, ChatState, ChatThread, ChatThreadInfo, ServerMsg, ChatTurnUsage, TourProgress } from '../shared/types.ts';
import { subject } from '../shared/subject.ts';
import { stopGroup } from './windows.ts';
import { HOME, logEvent, readJson, run, spawnProc, writeJson } from './config.ts';
import { loopback } from './guard.ts';
import { keyFor, keyedChatModels, providerStatuses, runner, runnerEnv } from './providers/index.ts';
import { compatConfig } from './providers/compat.ts';
import type { ParsedEvent } from './providers/common.ts';
import { projectFiles, searchChats } from './chat-search.ts';

const ROOT = join(HOME, 'chat');
const THREADS = join(ROOT, 'threads');
const SCRATCH = join(ROOT, 'scratch');
const PROJECTS = join(ROOT, 'projects.json');
const SETTINGS = join(ROOT, 'settings.json');
mkdirSync(THREADS, { recursive: true, mode: 0o700 });
mkdirSync(SCRATCH, { recursive: true, mode: 0o700 });

/** OPENWORLD_FAKE_CHAT=1: replies are scripted (no model is called), for tests and screenshots. */
const FAKE = process.env.OPENWORLD_FAKE_CHAT === '1';
const MAX_RUNNING = 4;
/** Messages that can wait behind a working agent, and the longest instructions kept. */
const MAX_QUEUE = 5, MAX_RULES = 8000;
const GENERAL: ChatProject = { id: 'general', name: 'General', dir: null };

const NAMES = [
  'Nova', 'Atlas', 'Juniper', 'Orion', 'Wren', 'Sable', 'Indigo', 'Rook', 'Lyra', 'Cass',
  'Milo', 'Vega', 'Quinn', 'Echo', 'Sage', 'Bodhi', 'Iris', 'Pax', 'Remy', 'Tess',
];

const HOUSE = [
  'The user is talking to you through OpenWorld, a city where every chat is an agent who works in the building of the project it belongs to.',
  'Answer the way you would in any chat: directly, in Markdown, without mentioning the city unless asked.',
  'When you changed files, end with a short plain summary of what changed.',
].join(' ');

/**
 * The Chairman: the one chat the bar and your voice talk to. He is told who he is and, fresh with every message,
 * what every other chat in the city is doing, so he can answer for the whole workforce.
 */
const CHAIR = [
  'You are the Chairman: the one agent in this city the user talks to first, from the chat bar and by voice. Your desk is in the General building.',
  'Every other chat is an agent at work in the building of its project. The list below says what each one is doing; it is fresh every time the user writes.',
  'Use it to answer for the whole workforce ("what is everyone doing?", "is the login fix done?"). You cannot write into the other chats: when work belongs in one of them, say which project it is and give the one line to send there.',
  'Your replies may be read aloud: keep them short and plain unless asked for detail.',
].join(' ');

/** Plan mode: the agent may look but not touch (its access is read-only for the turn), and is told so. */
const PLAN = 'Plan mode is on. Do not change any files and do not run commands that change anything. Read what you need, then lay out the plan as short, concrete steps and stop. The user will say when to carry it out.';
const PLAN_OVER = 'Plan mode is off now: you may carry out the work.';

/** What a coding CLI may run without asking when it has edit access (a headless run cannot ask, so anything else is refused). */
const SAFE_COMMANDS = ['git status', 'git diff', 'git log', 'git show', 'git branch', 'ls', 'cat', 'head', 'tail', 'wc', 'rg', 'grep', 'pwd', 'npm test', 'npm run', 'npx tsc'];
const CLAUDE_READ = ['Read', 'Glob', 'Grep', 'WebSearch', 'WebFetch', 'TodoWrite'];
const CLAUDE_EDIT = [...CLAUDE_READ, 'Edit', 'Write', 'NotebookEdit', ...SAFE_COMMANDS.map((c) => `Bash(${c}:*)`)];

interface Stored extends ChatThread {
  /** The CLI session that holds this conversation, so the next turn resumes it. `rules`: the instructions it was last given. */
  session?: { engine: ChatEngineId; id: string; dir: string; rules?: string } | null;
  /** The last turn was a plan: the next working turn is told it may act. */
  planned?: boolean;
}

/** One message with everything it was sent with (a queued one keeps the settings it was written under). */
interface Ask { text: string; model?: string | null; access?: ChatAccess | null; mode?: ChatMode | null; options?: ChatOptions | null; /** Sent to the Chairman (the chat the bar talks to). */ chair?: boolean }
interface Waiting extends Ask { id: string }

interface Turn {
  thread: Stored;
  message: ChatMessage;
  proc: ChildProcess | null;
  abort: AbortController;
  stopped: boolean;
  timer: NodeJS.Timeout | null;
  /** This turn is the Chairman's: he is briefed on the rest of the city. */
  chair?: boolean;
  /** When it started, and what its engine has said it took so far. */
  began: number;
  usage?: ChatTurnUsage;
}

/** What a line of an engine's output says the turn took: tokens in and out, and dollars. Null for every other line. */
function usageOf(engine: string, msg: any): ChatTurnUsage | null {
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined);
  const sum = (...v: unknown[]) => { let n = 0; for (const x of v) n += num(x) ?? 0; return n || undefined; };
  let got: ChatTurnUsage | null = null;
  if (engine === 'claude' && msg?.type === 'result') {
    const u = msg.usage ?? {};
    got = { inputTokens: sum(u.input_tokens, u.cache_read_input_tokens, u.cache_creation_input_tokens), outputTokens: num(u.output_tokens), costUsd: num(msg.total_cost_usd) };
  } else if (engine === 'codex' && msg?.type === 'turn.completed') {
    const u = msg.usage ?? {};
    got = { inputTokens: num(u.input_tokens), outputTokens: num(u.output_tokens) };
  } else if (engine === 'grok' && msg?.type === 'end') {
    got = { costUsd: num(msg.total_cost_usd ?? msg.data?.total_cost_usd) };
  } else if (engine === 'gemini' && msg?.type === 'result') {
    const u = msg.stats ?? msg.usage ?? {};
    got = { inputTokens: num(u.input_tokens ?? u.inputTokens), outputTokens: num(u.output_tokens ?? u.outputTokens) };
  }
  if (!got) return null;
  for (const k of Object.keys(got) as (keyof ChatTurnUsage)[]) if (got[k] === undefined) delete got[k];
  return Object.keys(got).length ? got : null;
}

const threads = new Map<string, Stored>();
const turns = new Map<string, Turn>();
let projects: ChatProject[] = readJson<ChatProject[]>(PROJECTS, []).filter((p) => p && typeof p.id === 'string' && typeof p.dir === 'string');
/** Your standing instructions for every chat. */
const settings: { instructions: string; chairName: string; welcomed: boolean; tour: TourProgress | null } = { instructions: '', chairName: '', welcomed: false, tour: null, ...readJson<{ instructions?: string; chairName?: string; welcomed?: boolean; tour?: TourProgress | null }>(SETTINGS, {}) };
if (typeof settings.instructions !== 'string') settings.instructions = '';
/** A name for the Chairman: one short line of plain words (it is shown on the page and told to the model). */
const chairNameOf = (said: unknown) => (typeof said === 'string' ? said : '').replace(/[\u0000-\u001f\u007f<>`"\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 24).trim();
settings.chairName = chairNameOf(settings.chairName);
settings.welcomed = settings.welcomed === true;
/** Where the first-launch setup was left: a small step number and the short answers given, nothing else. */
function tourOf(said: unknown): TourProgress | null {
  const t = said as Partial<TourProgress> | null;
  if (!t || typeof t !== 'object' || !Number.isInteger(t.at) || t.at! < 0 || t.at! > 12) return null;
  const answered = Array.isArray(t.answered) ? t.answered.slice(0, 12).map((a) => (typeof a === 'string' ? a : '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)) : [];
  return { at: t.at!, answered, passed: t.passed === true };
}
settings.tour = settings.welcomed ? null : tourOf(settings.tour);
/** What waits behind each working agent (the thread itself only carries the words, for the page). */
const queues = new Map<string, Waiting[]>();
// Stop and Finish also cancel a dispatch that is still resolving its model.
const cancellations = new WeakMap<Stored, number>();
let broadcast: (msg: ServerMsg) => void = () => {};

const now = () => new Date().toISOString();
const fail = (status: number, message: string) => Object.assign(new Error(message), { status });
const threadFile = (id: string) => join(THREADS, `${id}.json`);

// ---------- store ----------

for (const file of existsSync(THREADS) ? readdirSync(THREADS) : []) {
  if (!file.endsWith('.json')) continue;
  const t = readJson<Stored | null>(join(THREADS, file), null);
  if (!t?.id || !Array.isArray(t.messages)) continue;
  // Threads from before modes, model settings and the queue existed.
  t.mode = t.mode === 'plan' ? 'plan' : 'work';
  t.options = t.options && typeof t.options === 'object' ? t.options : {};
  t.queue = [];
  // Anything that was mid-reply when the server stopped is over: its process is gone.
  if (t.status === 'running') {
    t.status = 'idle';
    t.lastAction = null;
    t.finishedAt = t.finishedAt ?? now();
    const last = t.messages.at(-1);
    if (last?.role === 'assistant') {
      last.stopped = true;
      for (const part of last.parts) if (part.t === 'tool' && part.state === 'run') part.state = 'err';
    }
  }
  threads.set(t.id, t);
}

const saveTimers = new Map<string, NodeJS.Timeout>();
function saveNow(t: Stored) {
  const pending = saveTimers.get(t.id);
  if (pending) { clearTimeout(pending); saveTimers.delete(t.id); }
  if (!threads.has(t.id)) return;
  // Write beside the file and swap it in, so a crash mid-write never leaves half a thread.
  const tmp = `${threadFile(t.id)}.tmp`;
  writeFileSync(tmp, JSON.stringify(t), { mode: 0o600 });
  renameSync(tmp, threadFile(t.id));
}
/** While a reply streams, save every couple of seconds rather than on every word. */
function saveSoon(t: Stored) {
  if (saveTimers.has(t.id)) return;
  saveTimers.set(t.id, setTimeout(() => { saveTimers.delete(t.id); saveNow(t); }, 2000));
}

function info(t: Stored): ChatThreadInfo {
  const { messages: _messages, session: _session, planned: _planned, ...rest } = t;
  return rest;
}

function textOf(m: ChatMessage) {
  return m.parts.map((p) => (p.t === 'text' ? p.text : '')).join('\n').trim();
}

function touch(t: Stored, patch: Partial<ChatThreadInfo> = {}) {
  Object.assign(t, patch, { updatedAt: now() });
  broadcast({ type: 'chat:thread', thread: info(t) });
}

function allProjects(): ChatProject[] {
  return [GENERAL, ...projects.map((p) => ({ ...p, missing: !p.dir || !existsSync(p.dir) }))];
}

function projectOf(id: string): ChatProject {
  return allProjects().find((p) => p.id === id) ?? GENERAL;
}

// ---------- models ----------

/** "gpt-6.2-sol" → "GPT-6.2 Sol", "claude-opus-5-5" → "Claude Opus 5.5". Names with a path ("org/model") stay as they are. */
export function prettyModel(id: string) {
  if (/[/:]/.test(id)) return id;
  const words = id.split('-').filter(Boolean);
  const out: string[] = [];
  for (const word of words) {
    const prev = out.at(-1);
    if (/^\d+$/.test(word) && prev && /^\d+$/.test(prev)) out[out.length - 1] = `${prev}.${word}`;
    else if (word.toLowerCase() === 'gpt') out.push('GPT');
    else out.push(/^\d/.test(word) ? word : word[0].toUpperCase() + word.slice(1));
  }
  return out.join(' ').replace(/^GPT /, 'GPT-');
}

let grokModels: { at: number; list: string[] } | null = null;
async function listGrokModels(): Promise<string[]> {
  if (grokModels && Date.now() - grokModels.at < 10 * 60_000) return grokModels.list;
  const out = await run('grok', ['models'], { timeoutMs: 15_000 }).catch(() => '');
  const rows = out.split('\n').map((l) => l.match(/^\s*[*-]\s+(\S+)(\s+\(default\))?/)).filter((m): m is RegExpMatchArray => !!m);
  const list = [...rows.filter((m) => m[2]), ...rows.filter((m) => !m[2])].map((m) => m[1]);
  grokModels = { at: Date.now(), list };
  return list;
}

const LEVEL_WORDS: Record<string, string> = { minimal: 'Minimal', low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max', ultra: 'Ultra' };
const effortSetting = (levels: string[], fallback?: string): ChatModelSetting =>
  ({ id: 'effort', label: 'Effort', choices: levels.map((id) => ({ id, label: LEVEL_WORDS[id] ?? prettyModel(id) })), ...(fallback && levels.includes(fallback) ? { fallback } : {}) });
const CLAUDE_SETTINGS = [effortSetting(['low', 'medium', 'high', 'xhigh', 'max'])];
const GROK_SETTINGS = [effortSetting(['low', 'medium', 'high'])];
const FAST: ChatModelSetting = { id: 'fast', label: 'Fast', note: 'Answers sooner on the priority tier, and uses more of your plan.' };

interface CodexModel { id: string; label: string; settings: ChatModelSetting[] }
/**
 * Codex keeps the models its login offers in a small cache file, each with the effort levels and service
 * tiers it takes; the one in config.toml leads. Models the CLI itself hides stay hidden here.
 */
function listCodexModels(): CodexModel[] {
  const home = process.env.CODEX_HOME || join(homedir(), '.codex');
  let list: CodexModel[] = [];
  let preferred = '';
  try { preferred = readFileSync(join(home, 'config.toml'), 'utf8').match(/^model\s*=\s*"([^"]+)"/m)?.[1] ?? ''; } catch { /* no config */ }
  try {
    const cache = JSON.parse(readFileSync(join(home, 'models_cache.json'), 'utf8'));
    type Cached = { slug?: string; id?: string; display_name?: string; visibility?: string; default_reasoning_level?: string; supported_reasoning_levels?: { effort?: string }[]; service_tiers?: { id?: string }[] };
    list = ((cache.models ?? []) as Cached[]).map((m) => {
      const id = String(m.slug ?? m.id ?? '');
      const levels = (m.supported_reasoning_levels ?? []).map((l) => String(l.effort ?? '')).filter(Boolean);
      const settings: ChatModelSetting[] = [];
      if (levels.length > 1) settings.push(effortSetting(levels, m.default_reasoning_level));
      if ((m.service_tiers ?? []).some((tier) => tier.id === 'priority')) settings.push(FAST);
      return { id, label: m.display_name || prettyModel(id), settings, hidden: m.visibility === 'hide' && id !== preferred };
    }).filter((m) => m.id && !m.hidden && !/review|reserve/.test(m.id));
  } catch { /* no cache yet: the CLI's own default still works */ }
  if (preferred && !list.some((m) => m.id === preferred)) list.unshift({ id: preferred, label: prettyModel(preferred), settings: [] });
  return [...list.filter((m) => m.id === preferred), ...list.filter((m) => m.id !== preferred)];
}

const option = (engine: ChatEngineId, model: string, label: string, group: string, agent: boolean, settings: ChatModelSetting[] = []): ChatModelOption =>
  ({ id: `${engine}:${model}`, engine, model, label, group, agent, settings });

let catalogCache: { at: number; value: Pick<ChatState, 'models' | 'defaultModel' | 'setupHint'> } | null = null;
let catalogRefresh: Promise<unknown> | null = null;
/** `redetect`: look again for the CLIs and who is signed in to them, rather than trust the last look (asked for by "Check again" in the first-launch setup). */
async function catalog(force = false, redetect = false): Promise<Pick<ChatState, 'models' | 'defaultModel' | 'setupHint'>> {
  if (!force && catalogCache) {
    // Sending a message never waits on re-checking which CLIs are signed in: use what we know, refresh behind it.
    if (Date.now() - catalogCache.at > 30_000 && !catalogRefresh) catalogRefresh = catalog(true).catch(() => null).finally(() => { catalogRefresh = null; });
    return catalogCache.value;
  }
  const models: ChatModelOption[] = [];
  if (FAKE) {
    models.push(option('claude', 'sonnet', 'Sonnet', 'Claude', true, CLAUDE_SETTINGS), option('codex', 'gpt-test', 'GPT Test', 'ChatGPT', true, [effortSetting(['low', 'medium', 'high'], 'medium'), FAST]), option('grok', 'grok-test', 'Grok Test', 'Grok', true, GROK_SETTINGS));
  } else {
    const ready = new Set((await providerStatuses(redetect)).filter((p) => p.ready).map((p) => p.id));
    if (ready.has('claude')) {
      for (const [id, label] of [['sonnet', 'Sonnet'], ['opus', 'Opus'], ['fable', 'Fable'], ['haiku', 'Haiku']]) models.push(option('claude', id, label, 'Claude', true, CLAUDE_SETTINGS));
    }
    if (ready.has('codex')) {
      const list = listCodexModels();
      if (list.length) for (const m of list) models.push(option('codex', m.id, m.label, 'ChatGPT', true, m.settings));
      else models.push(option('codex', '', 'Codex default', 'ChatGPT', true));
    }
    if (ready.has('grok')) {
      const list = await listGrokModels();
      if (list.length) for (const id of list) models.push(option('grok', id, prettyModel(id), 'Grok', true, GROK_SETTINGS));
      else models.push(option('grok', '', 'Grok default', 'Grok', true));
    }
    if (ready.has('gemini')) models.push(option('gemini-cli', '', 'Gemini', 'Gemini', true));
    if (ready.has('opencode')) models.push(option('opencode', '', 'OpenCode', 'OpenCode', true));
    const groupOf = { anthropic: 'Claude API', openai: 'OpenAI API', gemini: 'Gemini API', xai: 'xAI API' } as const;
    for (const keyed of keyedChatModels()) {
      const group = keyed.provider === 'compat' ? hostOf(compatConfig()?.baseUrl) : groupOf[keyed.provider];
      for (const id of keyed.models.slice(0, 24)) models.push(option(keyed.provider, id, prettyModel(id), group, false));
    }
  }
  const value = {
    models,
    defaultModel: models[0]?.id ?? null,
    setupHint: models.length ? null : 'No model is connected yet. Open Settings, then Agents and keys, and sign in to Claude Code, Codex or Grok, or paste an API key.',
  };
  catalogCache = { at: Date.now(), value };
  return value;
}

function hostOf(url?: string) {
  try { return /localhost|127\.0\.0\.1/.test(url ?? '') ? 'On this computer' : new URL(url!).host.replace(/^api\./, ''); } catch { return 'Other model'; }
}

async function resolveModel(id: string | undefined | null): Promise<ChatModelOption> {
  const { models, defaultModel } = await catalog();
  const found = models.find((m) => m.id === (id ?? defaultModel));
  if (!found && id != null) throw fail(400, 'That model is unavailable. Choose another model or reconnect it in Settings.');
  if (!found) throw fail(400, 'No model is connected yet. Add one in Settings, under Agents and keys.');
  return found;
}

// ---------- a reply, piece by piece ----------

function emitPart(turn: Turn, index: number) {
  broadcast({ type: 'chat:part', threadId: turn.thread.id, messageId: turn.message.id, index, part: turn.message.parts[index] });
  saveSoon(turn.thread);
}

/** Streamed text: joins the text the model is already writing, or starts a new paragraph after a tool. */
function appendText(turn: Turn, text: string) {
  if (!text) return;
  const parts = turn.message.parts;
  const last = parts.at(-1);
  if (last?.t === 'text') {
    const at = last.text.length;
    last.text += text;
    broadcast({ type: 'chat:delta', threadId: turn.thread.id, messageId: turn.message.id, index: parts.length - 1, at, text });
    saveSoon(turn.thread);
  } else {
    parts.push({ t: 'text', text });
    emitPart(turn, parts.length - 1);
  }
}

/** A whole block of text at once (CLIs that don't stream word by word). */
function addText(turn: Turn, text: string) {
  if (!text.trim()) return;
  turn.message.parts.push({ t: 'text', text: text.trim() });
  emitPart(turn, turn.message.parts.length - 1);
}

function startTool(turn: Turn, label: string) {
  turn.message.parts.push({ t: 'tool', label: label.slice(0, 160), state: 'run' });
  emitPart(turn, turn.message.parts.length - 1);
  if (turn.thread.lastAction !== label) touch(turn.thread, { lastAction: label.slice(0, 160) });
}

/** The oldest tool still running is the one that just reported back. */
function endTool(turn: Turn, ok: boolean) {
  const index = turn.message.parts.findIndex((p) => p.t === 'tool' && p.state === 'run');
  if (index < 0) return;
  (turn.message.parts[index] as Extract<ChatPart, { t: 'tool' }>).state = ok ? 'ok' : 'err';
  emitPart(turn, index);
}

function finishTurn(turn: Turn, error?: string) {
  const t = turn.thread;
  if (turns.get(t.id) !== turn) return;
  turns.delete(t.id);
  if (turn.timer) clearTimeout(turn.timer);
  for (const part of turn.message.parts) if (part.t === 'tool' && part.state === 'run') part.state = turn.stopped || error ? 'err' : 'ok';
  if (turn.stopped) turn.message.stopped = true;
  else if (error) turn.message.error = error.slice(0, 600);
  else if (!textOf(turn.message) && !turn.message.parts.length) turn.message.error = 'The model finished without saying anything.';
  turn.message.usage = { ...turn.usage, ms: Math.max(0, Date.now() - turn.began) };
  broadcast({ type: 'chat:message', threadId: t.id, message: turn.message });
  const said = textOf(turn.message);
  touch(t, {
    status: turn.message.error ? 'error' : 'idle',
    lastAction: null,
    finishedAt: now(),
    unread: !turn.stopped,
    preview: (said || turn.message.error || t.preview).replace(/\s+/g, ' ').slice(0, 140),
  });
  saveNow(t);
  logEvent('chat_turn', { engine: t.model.split(':')[0], ok: !turn.message.error, stopped: turn.stopped, mode: t.mode, effort: t.options.effort ?? null, fast: !!t.options.fast });
  // Whatever was sent while it worked goes next (a stop has already emptied the queue). It stays in the queue until
  // it starts: a stop, a project removed or another message sent in that moment cannot lose it or send it astray.
  const next = queues.get(t.id)?.[0];
  if (next) {
    setTimeout(() => {
      const waiting = queues.get(t.id);
      if (!threads.has(t.id) || turns.has(t.id) || waiting?.[0] !== next || projectOf(t.projectId).finishedAt) return;
      waiting.shift();
      syncQueue(t);
      const version = cancellations.get(t);
      startTurn(t, next).catch((e: Error) => {
        if (version !== cancellations.get(t)) return;
        // Could not start (too many agents working, the model is gone): the message is kept in the thread with the reason.
        const failed: ChatMessage = { id: randomUUID(), role: 'assistant', ts: Date.now(), parts: [], error: `Your queued message was not sent: "${next.text.slice(0, 200)}". ${e.message}` };
        t.messages.push(failed);
        broadcast({ type: 'chat:message', threadId: t.id, message: failed });
        touch(t, { status: 'error', unread: true });
        saveNow(t);
      });
    }, 400);
  }
}

/** The page sees the words that are waiting, not the settings they carry. */
function syncQueue(t: Stored) {
  const waiting = queues.get(t.id) ?? [];
  if (!waiting.length) queues.delete(t.id);
  t.queue = waiting.map((w) => ({ id: w.id, text: w.text }));
  touch(t);
  saveSoon(t);
}

const modeOf = (v: unknown): ChatMode | null => (v === 'plan' || v === 'work' ? v : null);
/** Only the settings the chosen model really takes, with values it offers. */
function cleanOptions(model: ChatModelOption, raw: unknown): ChatOptions {
  const out: ChatOptions = {};
  if (!raw || typeof raw !== 'object') return out;
  const given = raw as Record<string, unknown>;
  for (const setting of model.settings) {
    if (setting.id === 'effort' && typeof given.effort === 'string' && setting.choices?.some((c) => c.id === given.effort)) out.effort = given.effort;
    if (setting.id === 'fast' && given.fast === true) out.fast = true;
  }
  return out;
}

// ---------- coding CLIs ----------

type CliEngine = 'claude' | 'codex' | 'grok' | 'gemini-cli' | 'opencode';
const RUNNER_ID: Record<CliEngine, string> = { claude: 'claude', codex: 'codex', grok: 'grok', 'gemini-cli': 'gemini', opencode: 'opencode' };

/** A TOML string for a `codex -c key=value` override. */
const toml = (v: string) => JSON.stringify(v);

/**
 * `rules`: everything the agent is told besides the message (the house lines, your instructions, plan mode).
 * `note`: words put in front of the message for a CLI that has no place for rules of its own.
 */
function cliCommand(engine: CliEngine, model: string, access: ChatAccess, prompt: string, sessionId: string | null, dir: string, files: boolean,
  options: ChatOptions = {}, rules = HOUSE, note = '') {
  const effort = typeof options.effort === 'string' && /^[a-z]{2,12}$/.test(options.effort) ? options.effort : '';
  if (engine === 'claude') {
    const args = ['-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages'];
    if (model) args.push('--model', model);
    if (effort) args.push('--effort', effort);
    if (sessionId) args.push('--resume', sessionId);
    if (!files) {
      // General chat has no folder: skip project settings and MCP servers so the first word arrives in about a second.
      args.push('--setting-sources', '', '--strict-mcp-config', '--tools', 'WebSearch,WebFetch', '--allowedTools', 'WebSearch WebFetch');
    } else if (access === 'full') args.push('--dangerously-skip-permissions');
    else if (access === 'edit') args.push('--permission-mode', 'acceptEdits', '--allowedTools', CLAUDE_EDIT.join(' '));
    else args.push('--tools', CLAUDE_READ.join(','), '--allowedTools', CLAUDE_READ.join(' '));
    args.push('--append-system-prompt', rules);
    return { bin: 'claude', args, stdin: prompt as string | null };
  }
  if (engine === 'codex') {
    const flags = ['--json', '--skip-git-repo-check', ...(model ? ['-m', model] : [])];
    if (effort) flags.push('-c', `model_reasoning_effort=${toml(effort)}`);
    if (options.fast) flags.push('-c', 'service_tier="priority"');
    if (files && access === 'full') flags.push('--dangerously-bypass-approvals-and-sandbox');
    // A headless run can't be asked for approval: the sandbox is the limit, and nothing waits on a person.
    else flags.push('-c', `sandbox_mode="${files && access === 'edit' ? 'workspace-write' : 'read-only'}"`, '-c', 'approval_policy="never"');
    // Codex has no flag for rules: they go in front of the message, the first time and whenever they change.
    return sessionId
      ? { bin: 'codex', args: ['exec', 'resume', sessionId, ...flags, '-'], stdin: note ? `${note}\n\n${prompt}` : prompt }
      : { bin: 'codex', args: ['exec', ...flags, '-'], stdin: `${rules}\n\n${prompt}` };
  }
  if (engine === 'grok') {
    // A resumed Grok session keeps the rules it started with (--rules only counts on the first turn), so
    // what changed since rides in front of the message, as with Codex.
    const args = ['-p', sessionId && note ? `${note}\n\n${prompt}` : prompt, ...(sessionId ? ['--resume', sessionId] : []), '--output-format', 'streaming-json', ...(model ? ['-m', model] : [])];
    if (effort) args.push('--reasoning-effort', effort);
    if (files && access === 'full') args.push('--permission-mode', 'bypassPermissions');
    else if (files && access === 'edit') {
      args.push('--permission-mode', 'acceptEdits', ...['Read', 'Edit', 'Write', 'Grep', ...SAFE_COMMANDS.map((c) => `Bash(${c}*)`)].flatMap((r) => ['--allow', r]), '--deny', 'Bash(git push*)');
    } else args.push('--permission-mode', 'default', '--allow', 'Read', '--allow', 'Grep', '--deny', 'Edit', '--deny', 'Write', '--deny', 'Bash');
    args.push('--rules', rules, '--no-auto-update');
    return { bin: 'grok', args, stdin: null };
  }
  // Gemini CLI and OpenCode: the same commands their Agent Lab runs use (edits allowed, shell limited).
  // They take no rules either, so what there is to say beyond the house lines rides in front of the message.
  const r = runner(RUNNER_ID[engine])!;
  const extra = sessionId ? note : rules === HOUSE ? '' : rules.slice(HOUSE.length).trim();
  const cmd = r.command(extra ? `${extra}\n\n${prompt}` : prompt, sessionId, dir);
  return { bin: r.bin, args: cmd.args, stdin: cmd.stdin };
}

/** The state of every other chat, project by project, for the Chairman. */
function briefing(self: Stored) {
  const lines: string[] = [];
  for (const p of allProjects()) {
    const mine = [...threads.values()].filter((t) => t.projectId === p.id && t.id !== self.id).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 8);
    if (!mine.length) { if (p.id !== GENERAL.id) lines.push(`- ${p.name}${p.finishedAt ? ' (marked finished)' : ''}: no chats yet`); continue; }
    lines.push(`- ${p.name}${p.dir ? ` (${p.dir})` : ''}${p.finishedAt ? ' (marked finished)' : ''}:`);
    for (const t of mine) {
      const state = t.status === 'running' ? `working now (${t.lastAction || 'working'})` : t.status === 'error' ? 'hit a problem' : t.unread ? 'answered, and the user has not read it yet' : 'answered';
      lines.push(`  - "${t.title}": ${state}${t.preview ? `. Latest: ${t.preview.replace(/\s+/g, ' ').slice(0, 140)}` : ''}`);
    }
  }
  const named = settings.chairName ? ` The user has named you ${settings.chairName}: that is your name here, and you answer to it.` : '';
  return `${CHAIR}${named}\n\nThe city right now:\n${lines.join('\n') || 'No other chats yet.'}`;
}

/** Everything an agent in this project is told besides the message itself (`chair`: the Chairman's own chat, with his briefing). */
function rulesFor(project: ChatProject, plan: boolean, chair: Stored | null = null) {
  const parts = [HOUSE];
  if (chair) parts.push(briefing(chair));
  const mine = settings.instructions.trim(), here = project.instructions?.trim();
  if (mine) parts.push(`The user's standing instructions for every chat:\n${mine}`);
  if (here) parts.push(`The user's instructions for this project (${project.name}):\n${here}`);
  if (plan) parts.push(PLAN);
  return parts.join('\n\n');
}

function runCli(turn: Turn, engine: CliEngine, model: string, prompt: string, project: ChatProject) {
  const t = turn.thread;
  const files = !!project.dir && existsSync(project.dir);
  let dir = files ? project.dir! : join(SCRATCH, t.id);
  if (!files) mkdirSync(dir, { recursive: true });
  // The CLIs report real paths (/private/tmp/…): match them, so tool lines read "Editing src/app.ts".
  try { dir = realpathSync(dir); } catch { /* keep the given path */ }
  // A session belongs to one CLI and one folder; switching either starts fresh, with the thread so far as context.
  const session = t.session && t.session.engine === engine && t.session.dir === dir ? t.session.id : null;
  const r = runner(RUNNER_ID[engine])!;
  const plan = t.mode === 'plan';
  const rules = rulesFor(project, plan, turn.chair ? t : null);
  // A session that was told something else last time (new instructions, plan mode on or off) hears the difference.
  const told = session ? t.session?.rules : undefined;
  const extra = rules.slice(HOUSE.length).trim(), had = (told ?? HOUSE).slice(HOUSE.length).replace(PLAN, '').trim();
  const note = session && told !== rules
    ? [extra ? `Instructions for this conversation, as they stand now:\n${extra}` : had ? 'The earlier instructions for this conversation no longer apply.' : '', !plan && t.planned ? PLAN_OVER : ''].filter(Boolean).join('\n\n')
    : '';
  const cmd = cliCommand(engine, model, plan ? 'read' : t.access, session ? prompt : withContext(t, prompt), session, dir, files, t.options, rules, note);
  if (t.session && session) t.session.rules = rules;
  const child = spawnProc(cmd.bin, cmd.args, {
    cwd: dir,
    stdio: [cmd.stdin != null ? 'pipe' : 'ignore', 'pipe', 'pipe'],
    detached: process.platform !== 'win32',
    env: { ...runnerEnv(r), PWD: dir, ...(engine === 'grok' ? { GROK_MEMORY: '0' } : {}) },
  });
  turn.proc = child;
  const parse = r.parser(dir);
  let stderr = '';
  let lastError = '';
  let resultText = '';
  /** Text already shown word by word, so the whole block that follows isn't shown twice. */
  let streamed = '';
  child.stderr!.on('data', (d) => { stderr = (stderr + d).slice(-4000); });
  createInterface({ input: child.stdout! }).on('line', (line) => {
    let msg: any;
    try { msg = JSON.parse(line); } catch { return; }
    if (engine === 'claude') {
      // Subagents talk among themselves; only the main conversation is the reply.
      if (msg.parent_tool_use_id) return;
      if (msg.type === 'stream_event') {
        const ev = msg.event;
        if (ev?.type === 'content_block_delta' && ev.delta?.type === 'text_delta') { streamed += ev.delta.text; appendText(turn, ev.delta.text); }
        else if (ev?.type === 'content_block_delta' && ev.delta?.type === 'thinking_delta' && t.lastAction !== 'Thinking') touch(t, { lastAction: 'Thinking' });
        return;
      }
      if (msg.type === 'result' && msg.is_error) lastError = String(msg.result ?? '');
    }
    const took = usageOf(engine, msg);
    if (took) turn.usage = { ...turn.usage, ...took };
    if (engine === 'grok') {
      if (msg.type === 'text' && typeof msg.data === 'string') { streamed += msg.data; appendText(turn, msg.data); }
      else if (msg.type === 'thought' && t.lastAction !== 'Thinking') touch(t, { lastAction: 'Thinking' });
    }
    const { events, sessionId } = parse(msg);
    if (sessionId && sessionId !== t.session?.id) { t.session = { engine, id: sessionId, dir, rules }; saveSoon(t); }
    for (const ev of events as ParsedEvent[]) {
      if (ev.kind === 'text') {
        // Claude and Grok already streamed this block; the others deliver it whole.
        if (streamed.trim()) streamed = '';
        else addText(turn, ev.text);
      } else if (ev.kind === 'tool') {
        streamed = '';
        startTool(turn, ev.summary);
      } else if (ev.kind === 'tool_result') {
        if (ev.isError && ev.summary && !/^Codex is ignoring/.test(ev.summary)) lastError = ev.summary;
        endTool(turn, !ev.isError);
      } else if (ev.kind === 'result') resultText = ev.text;
    }
  });
  child.on('error', (e: NodeJS.ErrnoException) => {
    finishTurn(turn, e.code === 'ENOENT' ? `${r.label} isn't installed. ${r.installCmd}` : e.message);
  });
  child.on('close', (code) => {
    turn.proc = null;
    if (!textOf(turn.message) && resultText.trim()) addText(turn, resultText);
    if (turn.stopped) finishTurn(turn);
    // A failed run keeps whatever it managed to say, with the reason under it.
    else if (code !== 0) finishTurn(turn, lastError || lastLine(stderr) || `${r.label} stopped (${code}).`);
    else if (!textOf(turn.message) && lastError) finishTurn(turn, lastError);
    else finishTurn(turn);
  });
  if (cmd.stdin != null) child.stdin!.end(cmd.stdin);
}

const lastLine = (s: string) => s.trim().split('\n').filter(Boolean).at(-1)?.slice(0, 400) ?? '';

/** The thread so far, for a model that hasn't seen it (a new CLI session, or another model taking over). */
function withContext(t: Stored, prompt: string) {
  const earlier = t.messages.slice(0, -2).filter((m) => textOf(m)).slice(-12);
  if (!earlier.length) return prompt;
  const lines = earlier.map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${textOf(m).slice(0, 1800)}`);
  return `This conversation so far, for context:\n\n${lines.join('\n\n')}\n\nThe user's new message:\n\n${prompt}`;
}

// ---------- vendor keys (talk only) ----------

async function sse(res: globalThis.Response, onText: (text: string) => void, textOf: (ev: any) => string) {
  let buf = '';
  const decoder = new TextDecoder();
  for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
    buf += decoder.decode(chunk, { stream: true });
    let i: number;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line.startsWith('data:') || line === 'data: [DONE]') continue;
      try { const text = textOf(JSON.parse(line.slice(5))); if (text) onText(text); } catch { /* keep-alive */ }
    }
  }
}

async function runApi(turn: Turn, engine: Exclude<ChatEngineId, CliEngine>, model: string, project: ChatProject) {
  const t = turn.thread;
  const rules = rulesFor(project, t.mode === 'plan', turn.chair ? t : null);
  const history = t.messages.slice(0, -1).filter((m) => textOf(m)).slice(-40).map((m) => ({ role: m.role, content: textOf(m) }));
  const signal = turn.abort.signal;
  const json = { 'content-type': 'application/json' };
  let res: globalThis.Response;
  let pick: (ev: any) => string;
  if (engine === 'anthropic') {
    res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', signal,
      headers: { ...json, 'x-api-key': keyFor('anthropic').key!, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model, max_tokens: 8192, system: rules, stream: true, messages: history }),
    });
    pick = (ev) => (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta' ? ev.delta.text : '');
  } else if (engine === 'gemini') {
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, {
      method: 'POST', signal,
      headers: { ...json, 'x-goog-api-key': keyFor('gemini').key! },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: rules }] },
        contents: history.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
      }),
    });
    pick = (ev) => (ev.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? '').join('');
  } else {
    const compat = engine === 'compat' ? compatConfig() : null;
    if (engine === 'compat' && !compat) throw new Error('No OpenAI-compatible server is set up.');
    const base = engine === 'openai' ? 'https://api.openai.com/v1' : engine === 'xai' ? 'https://api.x.ai/v1' : compat!.baseUrl;
    const key = engine === 'openai' ? keyFor('openai').key : engine === 'xai' ? keyFor('xai').key : compat!.key;
    res = await fetch(`${base}/chat/completions`, {
      method: 'POST', signal,
      headers: { ...json, ...(key ? { authorization: `Bearer ${key}` } : {}) },
      body: JSON.stringify({ model, stream: true, messages: [{ role: 'system', content: rules }, ...history] }),
    });
    pick = (ev) => ev.choices?.[0]?.delta?.content ?? '';
  }
  if (!res.ok || !res.body) {
    const body = await res.text().catch(() => '');
    let said = body;
    try { const parsed = JSON.parse(body); said = String(parsed?.error?.message ?? parsed?.error ?? parsed?.message ?? body); } catch { /* plain text */ }
    throw new Error(`The model's server answered ${res.status}. ${said.slice(0, 240)}`.trim());
  }
  await sse(res, (text) => appendText(turn, text), pick);
}

// ---------- scripted replies (OPENWORLD_FAKE_CHAT=1) ----------

function runFake(turn: Turn, prompt: string, label: string) {
  const plan = turn.thread.mode === 'plan';
  const reply = plan
    ? `Here is the plan for **${prompt.split('\n')[0].slice(0, 60)}**.\n\n- Read how the config is loaded at startup.\n- Move the date parsing into \`src/dates.ts\`.\n- Run the tests.\n\nNothing was changed. Say go and I will do it. (${label}, scripted reply.)`
    : `Here is what I found for **${prompt.split('\n')[0].slice(0, 60)}**.\n\n- The entry point reads the config once at startup.\n- Dates are parsed in \`src/dates.ts\`.\n\nI changed one file and the tests pass. (${label}, scripted reply.)`;
  const words = reply.match(/\S+\s*/g) ?? [reply];
  const steps: (() => void)[] = [
    () => touch(turn.thread, { lastAction: 'Thinking' }),
    () => startTool(turn, 'Reading README.md'),
    () => endTool(turn, true),
    () => startTool(turn, plan ? 'Reading src/dates.ts' : 'Editing src/dates.ts'),
    () => endTool(turn, true),
    ...words.map((w) => () => appendText(turn, w)),
  ];
  // "slow" stretches the steps out; "slow 60" makes the whole turn last about a minute (to watch a commute).
  const pace = prompt.match(/\bslow(?:ly)?(?:\s+(\d{1,3}))?\b/i);
  const slow = pace ? (pace[1] ? (Number(pace[1]) * 1000) / 5 : 2400) : 0;
  let i = 0;
  const next = () => {
    if (turn.stopped) { finishTurn(turn); return; }
    if (i >= steps.length) { turn.usage = { inputTokens: 12400 + prompt.length * 7, outputTokens: 310, costUsd: 0.0421 }; finishTurn(turn); return; }
    steps[i++]();
    turn.timer = setTimeout(next, i <= 5 ? (slow || 320) : 28);
  };
  turn.timer = setTimeout(next, 250);
}

// ---------- turns ----------

/** New work in a finished project opens it again. */
function reopen(projectId: string) {
  const project = projects.find((p) => p.id === projectId);
  if (!project?.finishedAt) return;
  delete project.finishedAt;
  writeJson(PROJECTS, projects);
  broadcast({ type: 'chat:projects', projects: allProjects() });
  logEvent('chat_project_reopened', { by: 'message' });
}

async function startTurn(t: Stored, ask: Ask) {
  const text = ask.text.trim();
  if (!text) throw fail(400, 'Type a message first.');
  const version = cancellations.get(t);
  const model = await resolveModel(ask.model ?? t.model);
  if (version !== cancellations.get(t)) throw fail(409, 'This chat was stopped before the message could start.');
  const project = projectOf(t.projectId);
  if (project.missing) throw fail(409, `The folder for ${project.name} is unavailable. Restore it before continuing this project.`);
  reopen(t.projectId);
  if (turns.has(t.id)) {
    // Still working: the message waits its turn, with the settings it was written under.
    const waiting = queues.get(t.id) ?? [];
    if (waiting.length >= MAX_QUEUE) throw fail(429, `${MAX_QUEUE} messages are already waiting in this chat. Let some of them through first.`);
    waiting.push({ ...ask, model: model.id, text, id: randomUUID() });
    queues.set(t.id, waiting);
    syncQueue(t);
    return t;
  }
  if (turns.size >= MAX_RUNNING) throw fail(429, `${MAX_RUNNING} agents are already working. Wait for one to finish, or stop one.`);
  const access = ask.access;
  if (access === 'read' || access === 'edit' || access === 'full') t.access = access;
  if (ask.mode) t.mode = ask.mode;
  // Settings belong to a model: a change of model keeps only what the new one takes.
  t.options = cleanOptions(model, ask.options ?? t.options);
  t.model = model.id;
  const userMessage: ChatMessage = { id: randomUUID(), role: 'user', ts: Date.now(), parts: [{ t: 'text', text }] };
  const reply: ChatMessage = { id: randomUUID(), role: 'assistant', ts: Date.now() + 1, parts: [], model: `${model.group} ${model.label}`.replace(/^(Claude|Grok|Gemini|OpenCode) \1/, '$1') };
  t.messages.push(userMessage, reply);
  // A chat is called by the subject of the first thing it was asked.
  if (t.messages.length === 2) t.title = subject(text);
  const turn: Turn = { thread: t, message: reply, proc: null, abort: new AbortController(), stopped: false, timer: null, chair: !!ask.chair, began: Date.now() };
  turns.set(t.id, turn);
  broadcast({ type: 'chat:message', threadId: t.id, message: userMessage });
  broadcast({ type: 'chat:message', threadId: t.id, message: reply });
  touch(t, { status: 'running', lastAction: 'Reading your message', startedAt: now(), finishedAt: null, unread: false, preview: text.replace(/\s+/g, ' ').slice(0, 140) });
  saveNow(t);
  try {
    if (FAKE) {
      const told = rulesFor(project, false) !== HOUSE;
      runFake(turn, text, [model.label, t.options.effort ? `${t.options.effort} effort` : '', t.options.fast ? 'fast' : '', told ? 'with your instructions' : '', ask.chair ? `as ${settings.chairName || 'the Chairman'}, briefed on ${Math.max(0, threads.size - 1)} other chats` : ''].filter(Boolean).join(', '));
    } else if (model.agent) runCli(turn, model.engine as CliEngine, model.model, text, project);
    else void runApi(turn, model.engine as Exclude<ChatEngineId, CliEngine>, model.model, project).then(
      () => finishTurn(turn),
      (e: Error) => finishTurn(turn, turn.stopped || e.name === 'AbortError' ? undefined : e.message),
    );
  } catch (e) {
    finishTurn(turn, (e as Error).message);
  }
  t.planned = t.mode === 'plan';
  return t;
}

function stopTurn(id: string) {
  const turn = turns.get(id);
  // Stop means stop: nothing that was waiting gets sent behind it.
  const t = threads.get(id);
  if (t) cancellations.set(t, (cancellations.get(t) ?? 0) + 1);
  if (t && queues.has(id)) { queues.delete(id); syncQueue(t); }
  if (!turn) return;
  turn.stopped = true;
  turn.abort.abort();
  if (turn.proc?.pid) {
    stopGroup(turn.proc);
    // A CLI that ignores the request still gets closed out, so the thread never hangs on "working".
    setTimeout(() => { if (turns.get(id) === turn) finishTurn(turn); }, 2500);
  } else finishTurn(turn);
}

function newThread(projectId: string, model: string): Stored {
  const used = new Set([...threads.values()].map((x) => x.agent));
  const agent = NAMES.find((n) => !used.has(n)) ?? `${NAMES[threads.size % NAMES.length]} ${Math.floor(threads.size / NAMES.length) + 1}`;
  const t: Stored = {
    id: randomUUID(), title: 'New chat', projectId, agent, model, access: 'edit', mode: 'work', options: {}, queue: [], status: 'idle', lastAction: null,
    createdAt: now(), updatedAt: now(), startedAt: null, finishedAt: null, unread: false, preview: '', messages: [], session: null,
  };
  threads.set(t.id, t);
  return t;
}

// ---------- folders that look like projects ----------

const SKIP_DIRS = new Set(['Library', 'Applications', 'Movies', 'Music', 'Pictures', 'Public', 'node_modules', 'Downloads']);
const MARKERS = ['.git', 'package.json', 'pyproject.toml', 'Cargo.toml', 'go.mod', 'Package.swift'];

/**
 * The folders under the home folder that look like projects, newest first. Nothing here holds the server up: macOS
 * may stop to ask the person whether the app can look in Desktop or Documents, and that question can stay up for as
 * long as they are away. So every step waits its turn off the main thread, one at a time, and a second request joins
 * the look that is already under way instead of starting another.
 */
let looking: Promise<{ dir: string; repo: string | null }[]> | null = null;
async function lookForFolders(): Promise<{ dir: string; repo: string | null }[]> {
  const found = new Map<string, number>();
  const look = async (parent: string, deeper: boolean): Promise<void> => {
    let names: string[] = [];
    try { names = await readdir(parent); } catch { return; }
    for (const name of names) {
      if (name.startsWith('.') || SKIP_DIRS.has(name)) continue;
      const dir = join(parent, name);
      try {
        if (!(await stat(dir)).isDirectory()) continue;
        let marked = false;
        for (const m of MARKERS) {
          const at = await stat(join(dir, m)).catch(() => null);
          if (at) { found.set(dir, at.mtimeMs); marked = true; break; }
        }
        if (!marked && deeper) await look(dir, false);
      } catch { /* unreadable: skip */ }
    }
  };
  await look(homedir(), true);
  const out: { dir: string; repo: string | null }[] = [];
  for (const [dir] of [...found.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40)) out.push({ dir, repo: await originName(dir) });
  return out;
}
async function projectFolders(): Promise<ChatFolder[]> {
  looking ??= lookForFolders().finally(() => { looking = null; });
  const list = await looking;
  const added = new Set(projects.map((p) => p.dir));
  return list.map(({ dir, repo }) => ({ dir, name: basename(dir), added: added.has(dir), ...(repo ? { repo } : {}) }));
}

/** The repository a folder was cloned from, by name ("openWorld"), read from its own git settings. Nothing is run. */
async function originName(dir: string): Promise<string | null> {
  let file: FileHandle | null = null;
  try {
    // Only a plain file in a plain folder is read, and 64 KB of it at most: never through a link, never a pipe or a device.
    const git = join(dir, '.git'), path = join(git, 'config');
    if (!(await lstat(git)).isDirectory() || !(await lstat(path)).isFile()) return null;
    file = await openFile(path, FS.O_RDONLY | (FS.O_NOFOLLOW ?? 0) | (FS.O_NONBLOCK ?? 0));
    const info = await file.stat();
    if (!info.isFile() || info.size > 65536) return null;
    const bytes = Buffer.alloc(info.size);
    const text = bytes.toString('utf8', 0, (await file.read(bytes, 0, bytes.length, 0)).bytesRead);
    const origin = /\[remote "origin"\]([^[]*)/.exec(text)?.[1] ?? '';
    const url = /^\s*url\s*=\s*(\S+)\s*$/m.exec(origin)?.[1] ?? '';
    const name = url.replace(/[/\\]+$/, '').split(/[/:\\]/).pop()?.replace(/\.git$/i, '') ?? '';
    return /^[\w.-]{1,48}$/.test(name) ? name : null;
  } catch { return null; }
  finally { await file?.close().catch(() => null); }
}

function addProject(rawDir: string, rawName?: string): ChatProject {
  let dir = rawDir.trim();
  if (process.platform === 'win32') dir = dir.replace(/^"(.+)"$/, '$1').replace(/^~\\/, '~/');
  if (dir === '~' || dir.startsWith('~/')) dir = join(homedir(), dir.slice(1));
  if (!dir || !isAbsolute(dir)) throw fail(400, 'Give the full path of a folder on this computer.');
  dir = resolve(dir);
  let isDir = false;
  try { isDir = statSync(dir).isDirectory(); } catch { /* missing */ }
  if (!isDir) throw fail(400, `There is no folder at ${dir}.`);
  if (process.platform === 'win32') {
    dir = realpathSync.native(dir);
    if (dir.toLowerCase() === homedir().toLowerCase()) throw fail(400, 'Pick one project folder, not your whole computer.');
  }
  if (dir === parse(dir).root || dir === homedir()) throw fail(400, 'Pick one project folder, not your whole computer.');
  const existing = projects.find((p) => p.dir === dir);
  if (existing) return existing;
  const taken = new Set(allProjects().map((p) => p.name.toLowerCase()));
  let name = (rawName?.trim() || basename(dir)).slice(0, 48);
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${(rawName?.trim() || basename(dir)).slice(0, 44)} ${n}`;
  const project: ChatProject = { id: randomUUID().slice(0, 8), name, dir };
  projects.push(project);
  writeJson(PROJECTS, projects);
  broadcast({ type: 'chat:projects', projects: allProjects() });
  logEvent('chat_project_added', {});
  return project;
}

// ---------- routes ----------

type Handler = (fn: (req: Request, res: Response) => Promise<unknown>) => any;

export function registerChat(app: Express, h: Handler, send: (msg: ServerMsg) => void) {
  broadcast = send;
  // Chats can edit files and run commands on this computer: only pages on this computer may use them.
  app.use('/api/chat', (req, res, next) => {
    if (loopback(req.socket.remoteAddress)) return next();
    res.status(403).json({ error: 'Chat is only available on the computer running OpenWorld.' });
  });
  const thread = (req: Request) => {
    const t = threads.get(String(req.params.id));
    if (!t) throw fail(404, 'That chat no longer exists.');
    return t;
  };
  const accessOf = (v: unknown): ChatAccess | null => (v === 'read' || v === 'edit' || v === 'full' ? v : null);

  app.get('/api/chat', h(async (req): Promise<ChatState> => {
    const fresh = req.query.fresh === '1';
    const c = await catalog(fresh, fresh);
    return {
      projects: allProjects(),
      threads: [...threads.values()].map(info).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      ...c,
      instructions: settings.instructions,
      chairName: settings.chairName,
      welcomed: settings.welcomed,
      tour: settings.tour,
    };
  }));
  app.get('/api/chat/search', h(async (req) => ({
    hits: searchChats(threads.values(), typeof req.query.q === 'string' ? req.query.q : ''),
  })));
  const askOf = (req: Request): Ask => ({
    text: String(req.body?.text ?? '').slice(0, 60_000),
    model: req.body?.model ? String(req.body.model) : null,
    access: accessOf(req.body?.access),
    mode: modeOf(req.body?.mode),
    options: req.body?.options && typeof req.body.options === 'object' ? req.body.options as ChatOptions : null,
    chair: req.body?.chair === true,
  });

  app.get('/api/chat/threads/:id', h(async (req): Promise<ChatThread> => {
    const { session: _session, planned: _planned, ...t } = thread(req);
    return t;
  }));

  app.post('/api/chat/threads', h(async (req) => {
    const ask = askOf(req);
    if (!ask.text.trim()) throw fail(400, 'Type a message first.');
    const projectId = String(req.body?.projectId ?? 'general');
    const project = allProjects().find((item) => item.id === projectId);
    if (!project) throw fail(404, 'That project is no longer available. Choose a project and try again.');
    const model = await resolveModel(ask.model);
    // The catalog can take time to load. Don't start a chat in a removed
    // project or undo a Finish that arrived while it was loading.
    const latest = allProjects().find((item) => item.id === projectId);
    if (!latest || latest.finishedAt !== project.finishedAt) throw fail(409, 'This project changed before the message could start. Check the project and try again.');
    const t = newThread(project.id, model.id);
    try {
      await startTurn(t, { ...ask, model: model.id });
    } catch (e) {
      threads.delete(t.id);
      throw e;
    }
    const { session: _session, planned: _planned, ...out } = t;
    return out;
  }));

  app.post('/api/chat/threads/:id/messages', h(async (req) => {
    const t = thread(req);
    await startTurn(t, askOf(req));
    return info(t);
  }));

  app.delete('/api/chat/threads/:id/queue/:qid', h(async (req) => {
    const t = thread(req);
    const waiting = queues.get(t.id) ?? [];
    const left = waiting.filter((w) => w.id !== String(req.params.qid));
    if (left.length !== waiting.length) { queues.set(t.id, left); syncQueue(t); }
    return info(t);
  }));

  app.post('/api/chat/threads/:id/stop', h(async (req) => {
    const t = thread(req);
    stopTurn(t.id);
    return info(t);
  }));

  app.patch('/api/chat/threads/:id', h(async (req) => {
    const t = thread(req);
    const patch: Partial<ChatThreadInfo> = {};
    if (typeof req.body?.title === 'string' && req.body.title.trim()) patch.title = req.body.title.trim().slice(0, 80);
    if (typeof req.body?.model === 'string') patch.model = (await resolveModel(req.body.model)).id;
    const access = accessOf(req.body?.access);
    if (access) patch.access = access;
    const mode = modeOf(req.body?.mode);
    if (mode) patch.mode = mode;
    if (patch.model || (req.body?.options && typeof req.body.options === 'object')) {
      patch.options = cleanOptions(await resolveModel(patch.model ?? t.model), req.body?.options ?? t.options);
    }
    if (req.body?.read === true) patch.unread = false;
    if (Object.keys(patch).length) {
      // Reading a thread doesn't make it newer.
      const stamp = t.updatedAt;
      touch(t, patch);
      if (Object.keys(patch).every((k) => k === 'unread')) { t.updatedAt = stamp; broadcast({ type: 'chat:thread', thread: info(t) }); }
      saveNow(t);
    }
    return info(t);
  }));

  app.delete('/api/chat/threads/:id', h(async (req) => {
    const t = thread(req);
    stopTurn(t.id);
    threads.delete(t.id);
    const pending = saveTimers.get(t.id);
    if (pending) { clearTimeout(pending); saveTimers.delete(t.id); }
    queues.delete(t.id);
    rmSync(threadFile(t.id), { force: true });
    rmSync(join(SCRATCH, t.id), { recursive: true, force: true });
    broadcast({ type: 'chat:removed', threadId: t.id });
    return { ok: true };
  }));

  app.get('/api/chat/folders', h(async () => projectFolders()));

  app.get('/api/chat/projects/:id/files', h(async (req) => {
    const id = String(req.params.id);
    const project = id === GENERAL.id ? GENERAL : projects.find((p) => p.id === id);
    if (!project) throw fail(404, 'That project is not in OpenWorld.');
    return { files: await projectFiles(id, project.dir, typeof req.query.q === 'string' ? req.query.q : '') };
  }));

  app.post('/api/chat/projects', h(async (req) => addProject(String(req.body?.dir ?? ''), req.body?.name ? String(req.body.name) : undefined)));

  app.patch('/api/chat/projects/:id', h(async (req) => {
    const project = projects.find((p) => p.id === String(req.params.id));
    if (!project) throw fail(404, 'That project is not in OpenWorld.');
    if (typeof req.body?.instructions === 'string') {
      const text = req.body.instructions.trim().slice(0, MAX_RULES);
      if (text) project.instructions = text; else delete project.instructions;
      writeJson(PROJECTS, projects);
      broadcast({ type: 'chat:projects', projects: allProjects() });
      logEvent('chat_instructions_saved', { scope: 'project', length: text.length });
    }
    if (typeof req.body?.finished === 'boolean' && req.body.finished !== !!project.finishedAt) {
      // Finished: whoever is still working there stops, and everyone goes home. The chats stay.
      if (req.body.finished) {
        let stopped = 0, chats = 0;
        for (const t of threads.values()) {
          if (t.projectId !== project.id) continue;
          chats++;
          if (turns.has(t.id)) stopped++;
          stopTurn(t.id);
        }
        project.finishedAt = new Date().toISOString();
        logEvent('chat_project_finished', { chats, stopped });
      } else {
        delete project.finishedAt;
        logEvent('chat_project_reopened', { by: 'button' });
      }
      writeJson(PROJECTS, projects);
      broadcast({ type: 'chat:projects', projects: allProjects() });
    }
    return allProjects().find((p) => p.id === project.id)!;
  }));

  app.put('/api/chat/instructions', h(async (req) => {
    settings.instructions = String(req.body?.text ?? '').trim().slice(0, MAX_RULES);
    writeJson(SETTINGS, settings);
    logEvent('chat_instructions_saved', { scope: 'all', length: settings.instructions.length });
    return { instructions: settings.instructions };
  }));

  // The Chairman's name, and whether his tour at the first launch is behind you.
  app.put('/api/chat/chair', h(async (req) => {
    if (typeof req.body?.name === 'string') {
      settings.chairName = chairNameOf(req.body.name);
      logEvent('chat_chair_named', { named: !!settings.chairName, length: settings.chairName.length });
    }
    if (typeof req.body?.welcomed === 'boolean' && req.body.welcomed !== settings.welcomed) {
      settings.welcomed = req.body.welcomed;
      logEvent('chat_tour', { done: settings.welcomed, how: typeof req.body?.how === 'string' ? req.body.how.slice(0, 16) : null });
    }
    // How far the setup got (null starts it over). Once it is over there is nothing left to go back to.
    if (req.body && 'tour' in req.body) settings.tour = tourOf(req.body.tour);
    if (settings.welcomed) settings.tour = null;
    writeJson(SETTINGS, settings);
    return { chairName: settings.chairName, welcomed: settings.welcomed, tour: settings.tour };
  }));

  app.delete('/api/chat/projects/:id', h(async (req) => {
    const id = String(req.params.id);
    if (!projects.some((p) => p.id === id)) throw fail(404, 'That project is not in OpenWorld.');
    // Its chats stay readable under General; nothing in the folder itself is touched.
    for (const t of threads.values()) if (t.projectId === id) { stopTurn(t.id); t.projectId = GENERAL.id; t.session = null; touch(t); saveNow(t); }
    projects = projects.filter((p) => p.id !== id);
    writeJson(PROJECTS, projects);
    broadcast({ type: 'chat:projects', projects: allProjects() });
    return { ok: true };
  }));

  return {
    /** CLIs run in their own process groups, so they'd outlive the server: stop them with it. */
    stopAll() {
      for (const id of [...turns.keys()]) stopTurn(id);
      for (const t of threads.values()) if (saveTimers.has(t.id)) saveNow(t);
    },
  };
}
