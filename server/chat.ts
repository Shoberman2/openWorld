// City chat: OpenWorld's own conversations. Any model the user has (a signed-in Claude Code, Codex or Grok, a
// vendor key, or a local model) answers in a thread; each thread is a resident who works in the building of the
// project it belongs to. Threads and projects are saved under ~/.openworld/chat and never leave this computer.
//
// Coding CLIs work in the project's own folder and keep their session, so a follow-up continues the same
// conversation. Vendor keys talk only: the whole thread is sent each turn.
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, isAbsolute, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import type { ChildProcess } from 'node:child_process';
import type { Express, Request, Response } from 'express';
import type {
  ChatAccess, ChatEngineId, ChatFolder, ChatMessage, ChatModelOption, ChatPart, ChatProject, ChatState, ChatThread,
  ChatThreadInfo, ServerMsg,
} from '../shared/types.ts';
import { HOME, logEvent, readJson, run, spawnProc, writeJson } from './config.ts';
import { loopback } from './guard.ts';
import { keyFor, keyedChatModels, providerStatuses, runner, runnerEnv } from './providers/index.ts';
import { compatConfig } from './providers/compat.ts';
import type { ParsedEvent } from './providers/common.ts';

const ROOT = join(HOME, 'chat');
const THREADS = join(ROOT, 'threads');
const SCRATCH = join(ROOT, 'scratch');
const PROJECTS = join(ROOT, 'projects.json');
mkdirSync(THREADS, { recursive: true, mode: 0o700 });
mkdirSync(SCRATCH, { recursive: true, mode: 0o700 });

/** OPENWORLD_FAKE_CHAT=1: replies are scripted (no model is called), for tests and screenshots. */
const FAKE = process.env.OPENWORLD_FAKE_CHAT === '1';
const MAX_RUNNING = 4;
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

/** What a coding CLI may run without asking when it has edit access (a headless run cannot ask, so anything else is refused). */
const SAFE_COMMANDS = ['git status', 'git diff', 'git log', 'git show', 'git branch', 'ls', 'cat', 'head', 'tail', 'wc', 'rg', 'grep', 'pwd', 'npm test', 'npm run', 'npx tsc'];
const CLAUDE_READ = ['Read', 'Glob', 'Grep', 'WebSearch', 'WebFetch', 'TodoWrite'];
const CLAUDE_EDIT = [...CLAUDE_READ, 'Edit', 'Write', 'NotebookEdit', ...SAFE_COMMANDS.map((c) => `Bash(${c}:*)`)];

interface Stored extends ChatThread {
  /** The CLI session that holds this conversation, so the next turn resumes it. */
  session?: { engine: ChatEngineId; id: string; dir: string } | null;
}

interface Turn {
  thread: Stored;
  message: ChatMessage;
  proc: ChildProcess | null;
  abort: AbortController;
  stopped: boolean;
  timer: NodeJS.Timeout | null;
}

const threads = new Map<string, Stored>();
const turns = new Map<string, Turn>();
let projects: ChatProject[] = readJson<ChatProject[]>(PROJECTS, []).filter((p) => p && typeof p.id === 'string' && typeof p.dir === 'string');
let broadcast: (msg: ServerMsg) => void = () => {};

const now = () => new Date().toISOString();
const fail = (status: number, message: string) => Object.assign(new Error(message), { status });
const threadFile = (id: string) => join(THREADS, `${id}.json`);

// ---------- store ----------

for (const file of existsSync(THREADS) ? readdirSync(THREADS) : []) {
  if (!file.endsWith('.json')) continue;
  const t = readJson<Stored | null>(join(THREADS, file), null);
  if (!t?.id || !Array.isArray(t.messages)) continue;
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
  const { messages: _messages, session: _session, ...rest } = t;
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

/** Codex keeps the models its login offers in a small cache file; the one in config.toml leads. */
function listCodexModels(): string[] {
  const home = process.env.CODEX_HOME || join(homedir(), '.codex');
  let list: string[] = [];
  try {
    const cache = JSON.parse(readFileSync(join(home, 'models_cache.json'), 'utf8'));
    list = (cache.models ?? []).map((m: { slug?: string; id?: string }) => String(m.slug ?? m.id ?? ''))
      .filter((id: string) => id && !/review|reserve/.test(id));
  } catch { /* no cache yet: the CLI's own default still works */ }
  let preferred = '';
  try { preferred = readFileSync(join(home, 'config.toml'), 'utf8').match(/^model\s*=\s*"([^"]+)"/m)?.[1] ?? ''; } catch { /* no config */ }
  return [...new Set([preferred, ...list])].filter(Boolean);
}

const option = (engine: ChatEngineId, model: string, label: string, group: string, agent: boolean): ChatModelOption =>
  ({ id: `${engine}:${model}`, engine, model, label, group, agent });

let catalogCache: { at: number; value: Pick<ChatState, 'models' | 'defaultModel' | 'setupHint'> } | null = null;
let catalogRefresh: Promise<unknown> | null = null;
async function catalog(force = false): Promise<Pick<ChatState, 'models' | 'defaultModel' | 'setupHint'>> {
  if (!force && catalogCache) {
    // Sending a message never waits on re-checking which CLIs are signed in: use what we know, refresh behind it.
    if (Date.now() - catalogCache.at > 30_000 && !catalogRefresh) catalogRefresh = catalog(true).catch(() => null).finally(() => { catalogRefresh = null; });
    return catalogCache.value;
  }
  const models: ChatModelOption[] = [];
  if (FAKE) {
    models.push(option('claude', 'sonnet', 'Sonnet', 'Claude', true), option('codex', 'gpt-test', 'GPT Test', 'ChatGPT', true), option('grok', 'grok-test', 'Grok Test', 'Grok', true));
  } else {
    const ready = new Set((await providerStatuses()).filter((p) => p.ready).map((p) => p.id));
    if (ready.has('claude')) {
      for (const [id, label] of [['sonnet', 'Sonnet'], ['opus', 'Opus'], ['fable', 'Fable'], ['haiku', 'Haiku']]) models.push(option('claude', id, label, 'Claude', true));
    }
    if (ready.has('codex')) {
      const list = listCodexModels();
      if (list.length) for (const id of list) models.push(option('codex', id, prettyModel(id), 'ChatGPT', true));
      else models.push(option('codex', '', 'Codex default', 'ChatGPT', true));
    }
    if (ready.has('grok')) {
      const list = await listGrokModels();
      if (list.length) for (const id of list) models.push(option('grok', id, prettyModel(id), 'Grok', true));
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
  const found = models.find((m) => m.id === id) ?? models.find((m) => m.id === defaultModel);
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
  logEvent('chat_turn', { engine: t.model.split(':')[0], ok: !turn.message.error, stopped: turn.stopped });
}

// ---------- coding CLIs ----------

type CliEngine = 'claude' | 'codex' | 'grok' | 'gemini-cli' | 'opencode';
const RUNNER_ID: Record<CliEngine, string> = { claude: 'claude', codex: 'codex', grok: 'grok', 'gemini-cli': 'gemini', opencode: 'opencode' };

function cliCommand(engine: CliEngine, model: string, access: ChatAccess, prompt: string, sessionId: string | null, dir: string, files: boolean) {
  if (engine === 'claude') {
    const args = ['-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages'];
    if (model) args.push('--model', model);
    if (sessionId) args.push('--resume', sessionId);
    if (!files) {
      // General chat has no folder: skip project settings and MCP servers so the first word arrives in about a second.
      args.push('--setting-sources', '', '--strict-mcp-config', '--tools', 'WebSearch,WebFetch', '--allowedTools', 'WebSearch WebFetch');
    } else if (access === 'full') args.push('--dangerously-skip-permissions');
    else if (access === 'edit') args.push('--permission-mode', 'acceptEdits', '--allowedTools', CLAUDE_EDIT.join(' '));
    else args.push('--tools', CLAUDE_READ.join(','), '--allowedTools', CLAUDE_READ.join(' '));
    args.push('--append-system-prompt', HOUSE);
    return { bin: 'claude', args, stdin: prompt as string | null };
  }
  if (engine === 'codex') {
    const flags = ['--json', '--skip-git-repo-check', ...(model ? ['-m', model] : [])];
    if (files && access === 'full') flags.push('--dangerously-bypass-approvals-and-sandbox');
    // A headless run can't be asked for approval: the sandbox is the limit, and nothing waits on a person.
    else flags.push('-c', `sandbox_mode="${files && access === 'edit' ? 'workspace-write' : 'read-only'}"`, '-c', 'approval_policy="never"');
    return sessionId
      ? { bin: 'codex', args: ['exec', 'resume', sessionId, ...flags, '-'], stdin: prompt }
      : { bin: 'codex', args: ['exec', ...flags, '-'], stdin: `${HOUSE}\n\n${prompt}` };
  }
  if (engine === 'grok') {
    const args = ['-p', prompt, ...(sessionId ? ['--resume', sessionId] : []), '--output-format', 'streaming-json', ...(model ? ['-m', model] : [])];
    if (files && access === 'full') args.push('--permission-mode', 'bypassPermissions');
    else if (files && access === 'edit') {
      args.push('--permission-mode', 'acceptEdits', ...['Read', 'Edit', 'Write', 'Grep', ...SAFE_COMMANDS.map((c) => `Bash(${c}*)`)].flatMap((r) => ['--allow', r]), '--deny', 'Bash(git push*)');
    } else args.push('--permission-mode', 'default', '--allow', 'Read', '--allow', 'Grep', '--deny', 'Edit', '--deny', 'Write', '--deny', 'Bash');
    args.push('--rules', HOUSE, '--no-auto-update');
    return { bin: 'grok', args, stdin: null };
  }
  // Gemini CLI and OpenCode: the same commands their Agent Lab runs use (edits allowed, shell limited).
  const r = runner(RUNNER_ID[engine])!;
  const cmd = r.command(prompt, sessionId, dir);
  return { bin: r.bin, args: cmd.args, stdin: cmd.stdin };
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
  const cmd = cliCommand(engine, model, t.access, session ? prompt : withContext(t, prompt), session, dir, files);
  const child = spawnProc(cmd.bin, cmd.args, {
    cwd: dir,
    stdio: [cmd.stdin != null ? 'pipe' : 'ignore', 'pipe', 'pipe'],
    detached: true,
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
    if (engine === 'grok') {
      if (msg.type === 'text' && typeof msg.data === 'string') { streamed += msg.data; appendText(turn, msg.data); }
      else if (msg.type === 'thought' && t.lastAction !== 'Thinking') touch(t, { lastAction: 'Thinking' });
    }
    const { events, sessionId } = parse(msg);
    if (sessionId && sessionId !== t.session?.id) { t.session = { engine, id: sessionId, dir }; saveSoon(t); }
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

async function runApi(turn: Turn, engine: Exclude<ChatEngineId, CliEngine>, model: string) {
  const t = turn.thread;
  const history = t.messages.slice(0, -1).filter((m) => textOf(m)).slice(-40).map((m) => ({ role: m.role, content: textOf(m) }));
  const signal = turn.abort.signal;
  const json = { 'content-type': 'application/json' };
  let res: globalThis.Response;
  let pick: (ev: any) => string;
  if (engine === 'anthropic') {
    res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', signal,
      headers: { ...json, 'x-api-key': keyFor('anthropic').key!, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model, max_tokens: 8192, system: HOUSE, stream: true, messages: history }),
    });
    pick = (ev) => (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta' ? ev.delta.text : '');
  } else if (engine === 'gemini') {
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, {
      method: 'POST', signal,
      headers: { ...json, 'x-goog-api-key': keyFor('gemini').key! },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: HOUSE }] },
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
      body: JSON.stringify({ model, stream: true, messages: [{ role: 'system', content: HOUSE }, ...history] }),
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
  const reply = `Here is what I found for **${prompt.split('\n')[0].slice(0, 60)}**.\n\n- The entry point reads the config once at startup.\n- Dates are parsed in \`src/dates.ts\`.\n\nI changed one file and the tests pass. (${label}, scripted reply.)`;
  const words = reply.match(/\S+\s*/g) ?? [reply];
  const steps: (() => void)[] = [
    () => touch(turn.thread, { lastAction: 'Thinking' }),
    () => startTool(turn, 'Reading README.md'),
    () => endTool(turn, true),
    () => startTool(turn, 'Editing src/dates.ts'),
    () => endTool(turn, true),
    ...words.map((w) => () => appendText(turn, w)),
  ];
  // "slow" stretches the steps out; "slow 60" makes the whole turn last about a minute (to watch a commute).
  const pace = prompt.match(/\bslow(?:ly)?(?:\s+(\d{1,3}))?\b/i);
  const slow = pace ? (pace[1] ? (Number(pace[1]) * 1000) / 5 : 2400) : 0;
  let i = 0;
  const next = () => {
    if (turn.stopped) { finishTurn(turn); return; }
    if (i >= steps.length) { finishTurn(turn); return; }
    steps[i++]();
    turn.timer = setTimeout(next, i <= 5 ? (slow || 320) : 28);
  };
  turn.timer = setTimeout(next, 250);
}

// ---------- turns ----------

async function startTurn(t: Stored, text: string, modelId?: string | null, access?: ChatAccess | null) {
  text = text.trim();
  if (!text) throw fail(400, 'Type a message first.');
  if (turns.has(t.id)) throw fail(409, `${t.agent} is still working on the last message. Stop it first, or wait.`);
  if (turns.size >= MAX_RUNNING) throw fail(429, `${MAX_RUNNING} agents are already working. Wait for one to finish, or stop one.`);
  const model = await resolveModel(modelId ?? t.model);
  const project = projectOf(t.projectId);
  if (access === 'read' || access === 'edit' || access === 'full') t.access = access;
  t.model = model.id;
  const userMessage: ChatMessage = { id: randomUUID(), role: 'user', ts: Date.now(), parts: [{ t: 'text', text }] };
  const reply: ChatMessage = { id: randomUUID(), role: 'assistant', ts: Date.now() + 1, parts: [], model: `${model.group} ${model.label}`.replace(/^(Claude|Grok|Gemini|OpenCode) \1/, '$1') };
  t.messages.push(userMessage, reply);
  if (t.messages.length === 2) t.title = text.split('\n')[0].replace(/\s+/g, ' ').slice(0, 60) || 'New chat';
  const turn: Turn = { thread: t, message: reply, proc: null, abort: new AbortController(), stopped: false, timer: null };
  turns.set(t.id, turn);
  broadcast({ type: 'chat:message', threadId: t.id, message: userMessage });
  broadcast({ type: 'chat:message', threadId: t.id, message: reply });
  touch(t, { status: 'running', lastAction: 'Reading your message', startedAt: now(), finishedAt: null, unread: false, preview: text.replace(/\s+/g, ' ').slice(0, 140) });
  saveNow(t);
  try {
    if (FAKE) runFake(turn, text, model.label);
    else if (model.agent) runCli(turn, model.engine as CliEngine, model.model, text, project);
    else void runApi(turn, model.engine as Exclude<ChatEngineId, CliEngine>, model.model).then(
      () => finishTurn(turn),
      (e: Error) => finishTurn(turn, turn.stopped || e.name === 'AbortError' ? undefined : e.message),
    );
  } catch (e) {
    finishTurn(turn, (e as Error).message);
  }
  return t;
}

function stopTurn(id: string) {
  const turn = turns.get(id);
  if (!turn) return;
  turn.stopped = true;
  turn.abort.abort();
  if (turn.proc?.pid) {
    try { process.kill(-turn.proc.pid, 'SIGTERM'); } catch { turn.proc.kill('SIGTERM'); }
    // A CLI that ignores the request still gets closed out, so the thread never hangs on "working".
    setTimeout(() => { if (turns.get(id) === turn) finishTurn(turn); }, 2500);
  } else finishTurn(turn);
}

function newThread(projectId: string, model: string): Stored {
  const used = new Set([...threads.values()].map((x) => x.agent));
  const agent = NAMES.find((n) => !used.has(n)) ?? `${NAMES[threads.size % NAMES.length]} ${Math.floor(threads.size / NAMES.length) + 1}`;
  const t: Stored = {
    id: randomUUID(), title: 'New chat', projectId, agent, model, access: 'edit', status: 'idle', lastAction: null,
    createdAt: now(), updatedAt: now(), startedAt: null, finishedAt: null, unread: false, preview: '', messages: [], session: null,
  };
  threads.set(t.id, t);
  return t;
}

// ---------- folders that look like projects ----------

const SKIP_DIRS = new Set(['Library', 'Applications', 'Movies', 'Music', 'Pictures', 'Public', 'node_modules', 'Downloads']);
const MARKERS = ['.git', 'package.json', 'pyproject.toml', 'Cargo.toml', 'go.mod', 'Package.swift'];

function projectFolders(): ChatFolder[] {
  const home = homedir();
  const added = new Set(projects.map((p) => p.dir));
  const found = new Map<string, number>();
  const look = (parent: string, deeper: boolean) => {
    let names: string[] = [];
    try { names = readdirSync(parent); } catch { return; }
    for (const name of names) {
      if (name.startsWith('.') || SKIP_DIRS.has(name)) continue;
      const dir = join(parent, name);
      try {
        if (!statSync(dir).isDirectory()) continue;
        const marker = MARKERS.find((m) => existsSync(join(dir, m)));
        if (marker) found.set(dir, statSync(join(dir, marker)).mtimeMs);
        else if (deeper) look(dir, false);
      } catch { /* unreadable: skip */ }
    }
  };
  look(home, true);
  return [...found.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40)
    .map(([dir]) => ({ dir, name: basename(dir), added: added.has(dir) }));
}

function addProject(rawDir: string, rawName?: string): ChatProject {
  let dir = rawDir.trim();
  if (dir === '~' || dir.startsWith('~/')) dir = join(homedir(), dir.slice(1));
  if (!dir || !isAbsolute(dir)) throw fail(400, 'Give the full path of a folder on this computer.');
  dir = resolve(dir);
  let isDir = false;
  try { isDir = statSync(dir).isDirectory(); } catch { /* missing */ }
  if (!isDir) throw fail(400, `There is no folder at ${dir}.`);
  if (dir === '/' || dir === homedir()) throw fail(400, 'Pick one project folder, not your whole computer.');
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
    const c = await catalog(req.query.fresh === '1');
    return {
      projects: allProjects(),
      threads: [...threads.values()].map(info).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      ...c,
    };
  }));

  app.get('/api/chat/threads/:id', h(async (req): Promise<ChatThread> => {
    const { session: _session, ...t } = thread(req);
    return t;
  }));

  app.post('/api/chat/threads', h(async (req) => {
    const text = String(req.body?.text ?? '').slice(0, 60_000);
    if (!text.trim()) throw fail(400, 'Type a message first.');
    const model = await resolveModel(req.body?.model ? String(req.body.model) : null);
    const project = projectOf(String(req.body?.projectId ?? 'general'));
    const t = newThread(project.id, model.id);
    try {
      await startTurn(t, text, model.id, accessOf(req.body?.access));
    } catch (e) {
      threads.delete(t.id);
      throw e;
    }
    const { session: _session, ...out } = t;
    return out;
  }));

  app.post('/api/chat/threads/:id/messages', h(async (req) => {
    const t = thread(req);
    await startTurn(t, String(req.body?.text ?? '').slice(0, 60_000), req.body?.model ? String(req.body.model) : null, accessOf(req.body?.access));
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
    rmSync(threadFile(t.id), { force: true });
    rmSync(join(SCRATCH, t.id), { recursive: true, force: true });
    broadcast({ type: 'chat:removed', threadId: t.id });
    return { ok: true };
  }));

  app.get('/api/chat/folders', h(async () => projectFolders()));

  app.post('/api/chat/projects', h(async (req) => addProject(String(req.body?.dir ?? ''), req.body?.name ? String(req.body.name) : undefined)));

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
