// The chat's server, inside the page, for the public web demo. The website has no computer behind it (no
// models, no folders, nothing saved), so everything the chat asks of /api/chat is answered here instead, by
// the rules of server/chat.ts: chats, projects, the queue, Stop, and replies that arrive piece by piece
// over the same live messages. The replies themselves are scripted (demoScript.ts) and say so. What a
// visitor does is kept for the tab only (sessionStorage), so a move to another city keeps their chats and
// a new visit starts clean. Nothing in this file runs in the app: only `DEMO` builds call it.
import type { ChatAccess, ChatFolder, ChatMessage, ChatMode, ChatOptions, ChatPart, ChatProject, ChatSearchHit, ChatState, ChatThread, ChatThreadInfo, ProviderUsage, ServerMsg, UsageReport } from '../../../shared/types.ts';
import { subject } from '../../../shared/subject.ts';
import { emitLive } from '../api.ts';
import { DEMO_FILES, DEMO_FOLDERS, DEMO_MODELS, DEMO_PROJECTS, SAMPLES, sampleAsked, scriptFor, type DemoSample, type Other, type Step } from './demoScript.ts';

const KEY = 'ow.demo.chat.v1';
const NAMES = ['Nova', 'Atlas', 'Juniper', 'Orion', 'Wren', 'Sable', 'Indigo', 'Rook', 'Lyra', 'Cass', 'Milo', 'Vega', 'Quinn', 'Echo', 'Sage', 'Bodhi', 'Iris', 'Pax', 'Remy', 'Tess'];
const GENERAL: ChatProject = { id: 'general', name: 'General', dir: null };
const MAX_RUNNING = 4, MAX_QUEUE = 5, MAX_RULES = 8000;

/** A chat as it is kept: `planned` (its last reply was a plan) and `done` (the scripts it has run) never leave this file. */
interface Stored extends ChatThread { planned?: boolean; done?: string[] }
interface Ask { id: string; text: string; model: string | null; access: ChatAccess | null; mode: ChatMode | null; options: ChatOptions | null; chair: boolean }
interface Turn { thread: Stored; message: ChatMessage; stopped: boolean; timer: number | null; began: number; tools: number; planned: boolean; script: string }
interface Saved { threads: Stored[]; projects: ChatProject[]; instructions: string; chairName: string; asked: string[]; turns: number }
interface World { s: Saved; turns: Map<string, Turn>; queues: Map<string, Ask[]>; saver: number | null }

class Refused extends Error { constructor(readonly status: number, message: string) { super(message); } }
const fail = (status: number, message: string) => new Refused(status, message);
const now = () => new Date().toISOString();
const uid = () => (typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`);
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const fresh = (): Saved => ({ threads: [], projects: copy(DEMO_PROJECTS), instructions: '', chairName: '', asked: [], turns: 0 });

let world: World | null = null;
/** The demo's chats, read back from the tab the first time they are asked for. */
function W(): World {
  if (world) return world;
  let s = fresh();
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEY) || 'null') as Saved | null;
    if (kept && Array.isArray(kept.threads) && Array.isArray(kept.projects)) s = { ...s, ...kept, asked: Array.isArray(kept.asked) ? kept.asked : [] };
  } catch { /* nothing kept, or it cannot be read: start clean */ }
  // Whatever was mid-reply when the page went away is over.
  for (const t of s.threads) {
    t.queue = [];
    if (t.status !== 'running') continue;
    t.status = 'idle';
    t.lastAction = null;
    t.finishedAt = t.finishedAt ?? now();
    const last = t.messages.at(-1);
    if (last?.role === 'assistant') {
      last.stopped = true;
      for (const part of last.parts) if (part.t === 'tool' && part.state === 'run') part.state = 'err';
    }
  }
  world = { s, turns: new Map(), queues: new Map(), saver: null };
  return world;
}

function save() {
  const w = W();
  if (w.saver) { clearTimeout(w.saver); w.saver = null; }
  try { sessionStorage.setItem(KEY, JSON.stringify(w.s)); } catch { /* private mode, or full: the chats live until the page goes */ }
}
/** While a reply streams, keep it every couple of seconds rather than on every word. */
function saveSoon() {
  const w = W();
  w.saver ??= window.setTimeout(() => { w.saver = null; save(); }, 2000);
}

/** The page gets its own copy of everything, as it would over the wire: it changes what it is handed. */
const send = (msg: ServerMsg) => emitLive(copy(msg));
function info(t: Stored): ChatThreadInfo {
  const { messages: _messages, planned: _planned, done: _done, ...rest } = t;
  return rest;
}
const whole = (t: Stored): ChatThread => ({ ...info(t), messages: t.messages });
const textOf = (m: ChatMessage) => m.parts.map((p) => (p.t === 'text' ? p.text : '')).join('\n').trim();
function touch(t: Stored, patch: Partial<ChatThreadInfo> = {}) {
  Object.assign(t, patch, { updatedAt: now() });
  send({ type: 'chat:thread', thread: info(t) });
}
const allProjects = (): ChatProject[] => [GENERAL, ...W().s.projects];
const projectOf = (id: string) => allProjects().find((p) => p.id === id) ?? GENERAL;
function modelOf(id: string | null | undefined) {
  const model = id == null ? DEMO_MODELS[0] : DEMO_MODELS.find((m) => m.id === id);
  if (!model) throw fail(400, 'That model is unavailable. Choose another model.');
  return model;
}
/** Only the settings the chosen model takes, with values it offers. */
function cleanOptions(modelId: string, raw: unknown): ChatOptions {
  const model = modelOf(modelId), said = (raw && typeof raw === 'object' ? raw : {}) as ChatOptions, out: ChatOptions = {};
  const effort = model.settings.find((x) => x.id === 'effort');
  if (effort?.choices?.some((c) => c.id === said.effort)) out.effort = said.effort;
  if (said.fast === true && model.settings.some((x) => x.id === 'fast')) out.fast = true;
  return out;
}

// ---------- a reply, piece by piece ----------

function emitPart(turn: Turn, index: number) {
  send({ type: 'chat:part', threadId: turn.thread.id, messageId: turn.message.id, index, part: turn.message.parts[index] });
  saveSoon();
}
function appendText(turn: Turn, text: string) {
  const parts = turn.message.parts, last = parts.at(-1);
  if (last?.t === 'text') {
    const at = last.text.length;
    last.text += text;
    send({ type: 'chat:delta', threadId: turn.thread.id, messageId: turn.message.id, index: parts.length - 1, at, text });
    saveSoon();
  } else {
    parts.push({ t: 'text', text });
    emitPart(turn, parts.length - 1);
  }
}
function startTool(turn: Turn, label: string) {
  turn.message.parts.push({ t: 'tool', label, state: 'run' });
  turn.tools++;
  emitPart(turn, turn.message.parts.length - 1);
  touch(turn.thread, { lastAction: label });
}
function endTool(turn: Turn) {
  const index = turn.message.parts.findIndex((p) => p.t === 'tool' && p.state === 'run');
  if (index < 0) return;
  (turn.message.parts[index] as Extract<ChatPart, { t: 'tool' }>).state = 'ok';
  emitPart(turn, index);
}

function finishTurn(turn: Turn) {
  const w = W(), t = turn.thread;
  if (w.turns.get(t.id) !== turn) return;
  w.turns.delete(t.id);
  if (turn.timer) clearTimeout(turn.timer);
  for (const part of turn.message.parts) if (part.t === 'tool' && part.state === 'run') part.state = turn.stopped ? 'err' : 'ok';
  if (turn.stopped) turn.message.stopped = true;
  const said = textOf(turn.message);
  // What the reply took: the time is real; the tokens are the size of the scripted reply, as a sample.
  turn.message.usage = { ms: Math.max(0, Date.now() - turn.began), inputTokens: 6200 + turn.tools * 2300, outputTokens: Math.round(said.length / 3.6) };
  if (!turn.stopped) { t.planned = turn.planned; t.done = [...(t.done ?? []), turn.script]; w.s.turns++; }
  send({ type: 'chat:message', threadId: t.id, message: turn.message });
  touch(t, { status: 'idle', lastAction: null, finishedAt: now(), unread: !turn.stopped, preview: (said || t.preview).replace(/\s+/g, ' ').slice(0, 140) });
  save();
  // Whatever was sent while it worked goes next (a stop has already emptied the queue).
  const next = w.queues.get(t.id)?.[0];
  if (next) {
    window.setTimeout(() => {
      const waiting = w.queues.get(t.id);
      if (!w.s.threads.includes(t) || w.turns.has(t.id) || waiting?.[0] !== next || projectOf(t.projectId).finishedAt) return;
      waiting.shift();
      syncQueue(t);
      try { startTurn(t, next); } catch (e) {
        const failed: ChatMessage = { id: uid(), role: 'assistant', ts: Date.now(), parts: [], error: `Your queued message was not sent: "${next.text.slice(0, 200)}". ${(e as Error).message}` };
        t.messages.push(failed);
        send({ type: 'chat:message', threadId: t.id, message: failed });
        touch(t, { status: 'error', unread: true });
        save();
      }
    }, 400);
  }
}

function syncQueue(t: Stored) {
  const w = W(), waiting = w.queues.get(t.id) ?? [];
  if (!waiting.length) w.queues.delete(t.id);
  t.queue = waiting.map((q) => ({ id: q.id, text: q.text }));
  touch(t);
  saveSoon();
}

/** Play a script: each step holds the floor for its time, and words arrive a few at a time. */
function play(turn: Turn, steps: Step[]) {
  let i = 0, words: string[] | null = null;
  const next = () => {
    if (turn.stopped) { finishTurn(turn); return; }
    if (words?.length) { appendText(turn, words.shift()!); turn.timer = window.setTimeout(next, 34); return; }
    words = null;
    endTool(turn);
    const step = steps[i++];
    if (!step) { finishTurn(turn); return; }
    if ('say' in step) {
      // Words after a step, or after the words before it, start a new paragraph.
      const lead = turn.message.parts.at(-1)?.t === 'text' ? '\n\n' : '';
      words = (lead + step.say).match(/\s*\S+/g) ?? [];
      turn.timer = window.setTimeout(next, 120);
      return;
    }
    if ('tool' in step) startTool(turn, step.tool); else touch(turn.thread, { lastAction: step.note });
    turn.timer = window.setTimeout(next, step.ms);
  };
  turn.timer = window.setTimeout(next, 450);
}

function startTurn(t: Stored, ask: Ask) {
  const w = W(), text = ask.text.trim();
  if (!text) throw fail(400, 'Type a message first.');
  const project = projectOf(t.projectId);
  const model = modelOf(ask.model ?? t.model);
  // New work in a finished project opens it again.
  if (project.finishedAt) { delete project.finishedAt; send({ type: 'chat:projects', projects: allProjects() }); }
  if (w.turns.has(t.id)) {
    const waiting = w.queues.get(t.id) ?? [];
    if (waiting.length >= MAX_QUEUE) throw fail(429, `${MAX_QUEUE} messages are already waiting in this chat. Let some of them through first.`);
    waiting.push({ ...ask, model: model.id, text, id: uid() });
    w.queues.set(t.id, waiting);
    syncQueue(t);
    return;
  }
  if (w.turns.size >= MAX_RUNNING) throw fail(429, `${MAX_RUNNING} agents are already working. Wait for one to finish, or stop one.`);
  if (ask.access) t.access = ask.access;
  if (ask.mode) t.mode = ask.mode;
  t.options = cleanOptions(model.id, ask.options ?? t.options);
  t.model = model.id;
  const label = `${model.group} ${model.label}`.replace(/^(\w+) \1$/, '$1');
  const userMessage: ChatMessage = { id: uid(), role: 'user', ts: Date.now(), parts: [{ t: 'text', text }] };
  // Every reply says what it is, where the app says which model wrote it.
  const reply: ChatMessage = { id: uid(), role: 'assistant', ts: Date.now() + 1, parts: [], model: `${label} · scripted` };
  t.messages.push(userMessage, reply);
  if (t.messages.length === 2) t.title = subject(text);
  const sample = sampleAsked(text);
  if (sample && !w.s.asked.includes(sample.id)) w.s.asked.push(sample.id);
  const others: Other[] = ask.chair ? w.s.threads.filter((x) => x !== t && x.messages.length).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((x) => ({ agent: x.agent, title: x.title, project: projectOf(x.projectId).name, status: x.status, doing: x.lastAction })) : [];
  const script = scriptFor({
    text, chair: ask.chair, projectId: project.id, projectName: project.name, hasFolder: !!project.dir, access: t.access, mode: t.mode, model: label,
    planned: !!t.planned, done: t.done ?? [], others,
  });
  const turn: Turn = { thread: t, message: reply, stopped: false, timer: null, began: Date.now(), tools: 0, planned: !!script.planned, script: script.id };
  w.turns.set(t.id, turn);
  send({ type: 'chat:message', threadId: t.id, message: userMessage });
  send({ type: 'chat:message', threadId: t.id, message: reply });
  touch(t, { status: 'running', lastAction: 'Reading your message', startedAt: now(), finishedAt: null, unread: false, preview: text.replace(/\s+/g, ' ').slice(0, 140) });
  save();
  play(turn, script.steps);
}

function stopTurn(id: string) {
  const w = W(), turn = w.turns.get(id), t = w.s.threads.find((x) => x.id === id);
  // Stop means stop: nothing that was waiting gets sent behind it.
  if (t && w.queues.has(id)) { w.queues.delete(id); syncQueue(t); }
  if (!turn) return;
  turn.stopped = true;
  finishTurn(turn);
}

function newThread(projectId: string, model: string): Stored {
  const w = W(), used = new Set(w.s.threads.map((x) => x.agent));
  const agent = NAMES.find((n) => !used.has(n)) ?? `${NAMES[w.s.threads.length % NAMES.length]} ${Math.floor(w.s.threads.length / NAMES.length) + 1}`;
  const t: Stored = {
    id: uid(), title: 'New chat', projectId, agent, model, access: 'edit', mode: 'work', options: {}, queue: [], status: 'idle', lastAction: null,
    createdAt: now(), updatedAt: now(), startedAt: null, finishedAt: null, unread: false, preview: '', messages: [],
  };
  w.s.threads.push(t);
  return t;
}

// ---------- the rest of what the chat asks for ----------

function search(query: string): ChatSearchHit[] {
  const needle = query.trim().toLowerCase();
  if (needle.length < 2) return [];
  const threads = [...W().s.threads].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const hits: ChatSearchHit[] = threads.filter((t) => t.title.toLowerCase().includes(needle)).map((t) => ({ threadId: t.id, title: t.title }));
  for (const t of threads) {
    for (const m of [...t.messages].reverse()) {
      const text = m.parts.map((p) => (p.t === 'text' ? p.text : '')).join(' ').replace(/\s/g, ' ');
      const at = text.toLowerCase().indexOf(needle);
      if (at < 0) continue;
      const from = Math.max(0, at - 40), to = Math.min(text.length, at + needle.length + 60);
      hits.push({ threadId: t.id, title: t.title, messageId: m.id, role: m.role, snippet: `${from ? '…' : ''}${text.slice(from, to).trim()}${to < text.length ? '…' : ''}` });
      if (hits.length >= 30) return hits;
    }
  }
  return hits;
}

function files(projectId: string, query: string): string[] {
  const project = projectOf(projectId);
  if (!project.dir) return [];
  const list = DEMO_FILES[project.id] ?? ['README.md'], needle = query.toLowerCase();
  const rank = (path: string) => {
    const name = path.split('/').pop()!.toLowerCase();
    return name.startsWith(needle) ? 0 : name.includes(needle) ? 1 : path.toLowerCase().includes(needle) ? 2 : 3;
  };
  return list.map((path) => ({ path, rank: rank(path) })).filter((x) => x.rank < 3).sort((a, b) => a.rank - b.rank || a.path.localeCompare(b.path)).map((x) => x.path).slice(0, 20);
}

function folders(): ChatFolder[] {
  const mine = W().s.projects;
  return DEMO_FOLDERS.map((f) => ({ ...f, added: mine.some((p) => p.dir === f.dir) }));
}

function addProject(rawDir: string, rawName?: string): ChatProject {
  const w = W();
  let dir = rawDir.trim().replace(/\/+$/, '');
  if (dir.startsWith('~/')) dir = `/Users/you/${dir.slice(2)}`;
  const folder = DEMO_FOLDERS.find((f) => f.dir === dir);
  if (!folder) throw fail(400, 'This preview only has its sample folders. In the app, any folder on your computer can be a project.');
  const existing = w.s.projects.find((p) => p.dir === dir);
  if (existing) return existing;
  const taken = new Set(allProjects().map((p) => p.name.toLowerCase())), base = (rawName?.trim() || folder.name).slice(0, 48);
  let name = base;
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base.slice(0, 44)} ${n}`;
  const project: ChatProject = { id: uid().slice(0, 8), name, dir };
  w.s.projects.push(project);
  save();
  send({ type: 'chat:projects', projects: allProjects() });
  return project;
}

/** Sample plan usage: it moves a little with every reply, so the meters can be seen at work. The plan is named "Sample". */
function usage(): UsageReport {
  const at = Date.now(), n = W().s.turns;
  const provider = (id: 'claude' | 'codex', name: string, session: number, weekly: number): ProviderUsage => ({
    provider: id, name, plan: 'Sample', checkedAt: new Date(at).toISOString(),
    windows: [
      { label: '5 hours', usedPercent: Math.min(96, session + n * 2), windowMins: 300, resetsAt: new Date(at + 3 * 3_600_000).toISOString() },
      { label: 'Week', usedPercent: Math.min(96, weekly + n), windowMins: 10_080, resetsAt: new Date(at + 3 * 86_400_000).toISOString() },
    ],
  });
  return { providers: [provider('claude', 'Claude', 34, 61), provider('codex', 'Codex', 12, 40)] };
}

const chairNameOf = (said: unknown) => (typeof said === 'string' ? said : '').replace(/[\u0000-\u001f\u007f<>`"\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 24).trim();
const accessOf = (v: unknown): ChatAccess | null => (v === 'read' || v === 'edit' || v === 'full' ? v : null);
const modeOf = (v: unknown): ChatMode | null => (v === 'plan' || v === 'work' ? v : null);

function route(method: string, path: string[], query: URLSearchParams, body: Record<string, unknown>): unknown {
  const w = W(), [a, b, c, d, e] = path;
  if (a === 'usage' && method === 'GET') return usage();
  if (a !== 'chat') throw fail(404, 'Not in the web demo.');
  const thread = () => {
    const t = w.s.threads.find((x) => x.id === c);
    if (!t) throw fail(404, 'That chat no longer exists.');
    return t;
  };
  const askOf = (): Ask => ({
    id: uid(), text: String(body.text ?? '').slice(0, 60_000), model: body.model ? String(body.model) : null, access: accessOf(body.access), mode: modeOf(body.mode),
    options: body.options && typeof body.options === 'object' ? body.options as ChatOptions : null, chair: body.chair === true,
  });
  if (!b && method === 'GET') {
    const state: ChatState = {
      projects: allProjects(), threads: w.s.threads.map(info).sort((x, y) => y.updatedAt.localeCompare(x.updatedAt)), models: DEMO_MODELS, defaultModel: DEMO_MODELS[0].id,
      setupHint: null, instructions: w.s.instructions, chairName: w.s.chairName, welcomed: true, tour: null,
    };
    return state;
  }
  if (b === 'search' && method === 'GET') return { hits: search(query.get('q') ?? '') };
  if (b === 'folders' && method === 'GET') return folders();
  if (b === 'instructions' && method === 'PUT') {
    w.s.instructions = String(body.text ?? '').trim().slice(0, MAX_RULES);
    save();
    return { instructions: w.s.instructions };
  }
  if (b === 'chair' && method === 'PUT') {
    if (typeof body.name === 'string') { w.s.chairName = chairNameOf(body.name); save(); }
    // His first-launch setup is the app's: here he has always been met.
    return { chairName: w.s.chairName, welcomed: true, tour: null };
  }
  if (b === 'threads') {
    if (!c && method === 'POST') {
      const ask = askOf();
      if (!ask.text.trim()) throw fail(400, 'Type a message first.');
      const project = allProjects().find((p) => p.id === String(body.projectId ?? 'general'));
      if (!project) throw fail(404, 'That project is no longer available. Choose a project and try again.');
      const t = newThread(project.id, modelOf(ask.model).id);
      try { startTurn(t, ask); } catch (err) { w.s.threads = w.s.threads.filter((x) => x !== t); throw err; }
      return whole(t);
    }
    if (c && !d && method === 'GET') return whole(thread());
    if (c && d === 'messages' && method === 'POST') { const t = thread(); startTurn(t, askOf()); return info(t); }
    if (c && d === 'stop' && method === 'POST') { const t = thread(); stopTurn(t.id); return info(t); }
    if (c && d === 'queue' && e && method === 'DELETE') {
      const t = thread(), waiting = w.queues.get(t.id) ?? [], left = waiting.filter((q) => q.id !== e);
      if (left.length !== waiting.length) { w.queues.set(t.id, left); syncQueue(t); }
      return info(t);
    }
    if (c && !d && method === 'PATCH') {
      const t = thread(), patch: Partial<ChatThreadInfo> = {};
      if (typeof body.title === 'string' && body.title.trim()) patch.title = body.title.trim().slice(0, 80);
      if (typeof body.model === 'string') patch.model = modelOf(body.model).id;
      const access = accessOf(body.access), mode = modeOf(body.mode);
      if (access) patch.access = access;
      if (mode) patch.mode = mode;
      if (patch.model || (body.options && typeof body.options === 'object')) patch.options = cleanOptions(patch.model ?? t.model, body.options ?? t.options);
      if (body.read === true) patch.unread = false;
      if (Object.keys(patch).length) {
        // Reading a thread doesn't make it newer.
        const stamp = t.updatedAt;
        touch(t, patch);
        if (Object.keys(patch).every((k) => k === 'unread')) { t.updatedAt = stamp; send({ type: 'chat:thread', thread: info(t) }); }
        save();
      }
      return info(t);
    }
    if (c && !d && method === 'DELETE') {
      const t = thread();
      stopTurn(t.id);
      w.s.threads = w.s.threads.filter((x) => x !== t);
      w.queues.delete(t.id);
      save();
      send({ type: 'chat:removed', threadId: t.id });
      return { ok: true };
    }
  }
  if (b === 'projects') {
    if (!c && method === 'POST') return addProject(String(body.dir ?? ''), body.name ? String(body.name) : undefined);
    if (c && d === 'files' && method === 'GET') {
      if (!allProjects().some((p) => p.id === c)) throw fail(404, 'That project is not in OpenWorld.');
      return { files: files(c, query.get('q') ?? '') };
    }
    const project = w.s.projects.find((p) => p.id === c);
    if (c && !d && !project) throw fail(404, 'That project is not in OpenWorld.');
    if (project && !d && method === 'PATCH') {
      if (typeof body.instructions === 'string') {
        const text = body.instructions.trim().slice(0, MAX_RULES);
        if (text) project.instructions = text; else delete project.instructions;
      }
      if (typeof body.finished === 'boolean' && body.finished !== !!project.finishedAt) {
        // Finished: whoever is still working there stops, and everyone goes home. The chats stay.
        if (body.finished) { for (const t of w.s.threads) if (t.projectId === project.id) stopTurn(t.id); project.finishedAt = now(); } else delete project.finishedAt;
      }
      save();
      send({ type: 'chat:projects', projects: allProjects() });
      return project;
    }
    if (project && !d && method === 'DELETE') {
      // Its chats stay readable under General.
      for (const t of w.s.threads) if (t.projectId === project.id) { stopTurn(t.id); t.projectId = GENERAL.id; touch(t); }
      w.s.projects = w.s.projects.filter((p) => p !== project);
      save();
      send({ type: 'chat:projects', projects: allProjects() });
      return { ok: true };
    }
  }
  throw fail(404, 'Not in the web demo.');
}

/**
 * The page's own /api/chat and /api/usage: asked like `fetch`, answered like the server (JSON, with the same
 * statuses and words when something is refused), a moment later.
 */
export async function demoFetch(url: string | URL | Request, init: RequestInit = {}): Promise<Response> {
  await new Promise((done) => setTimeout(done, 90));
  const at = new URL(typeof url === 'string' ? url : url instanceof URL ? url.href : url.url, location.origin);
  let body: Record<string, unknown> = {};
  try { if (typeof init.body === 'string' && init.body) body = JSON.parse(init.body) as Record<string, unknown>; } catch { /* not JSON: nothing was said */ }
  const answer = (status: number, out: unknown) => new Response(JSON.stringify(out), { status, headers: { 'content-type': 'application/json' } });
  try {
    return answer(200, copy(route((init.method ?? 'GET').toUpperCase(), at.pathname.split('/').filter(Boolean).slice(1).map(decodeURIComponent), at.searchParams, body)));
  } catch (err) {
    return answer(err instanceof Refused ? err.status : 500, { error: (err as Error).message });
  }
}

/** The sample chats that have not been asked yet (asked ones are in the list of chats, so they are not offered twice). */
export const demoSamples = (): DemoSample[] => SAMPLES.filter((s) => !W().s.asked.includes(s.id));
/** Some sample has been asked. */
export const demoBegun = () => W().s.asked.length > 0 || W().s.threads.length > 0;

/** Start the preview over: every chat goes, the sample projects come back, and the samples can be asked again. */
export function demoReset() {
  const w = W();
  for (const id of [...w.turns.keys()]) stopTurn(id);
  const gone = w.s.threads.map((t) => t.id);
  w.queues.clear();
  w.s = fresh();
  save();
  for (const threadId of gone) send({ type: 'chat:removed', threadId });
  send({ type: 'chat:projects', projects: allProjects() });
}
