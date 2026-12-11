// The chats themselves, kept in step with the server: the dock draws them and the city turns them into
// residents. One copy for the whole page, so a reply that streams in moves the text and the agent together.
import type { ChatAccess, ChatFolder, ChatMessage, ChatMode, ChatModelOption, ChatOptions, ChatPart, ChatProject, ChatState, ChatThread, ChatThreadInfo, ServerMsg, TourProgress } from '../../../shared/types.ts';
import { onLive, onLiveOpen } from '../api.ts';
import { DEMO } from '../demo.ts';
import { demoFetch } from './demoBackend.ts';
import { setChairName } from './chairName.ts';

export type ChatEvent =
  | { kind: 'state' }
  | { kind: 'thread'; id: string; was: ChatThreadInfo | null }
  | { kind: 'removed'; id: string }
  | { kind: 'message'; threadId: string; messageId: string }
  | { kind: 'part'; threadId: string; messageId: string; index: number }
  | { kind: 'delta'; threadId: string; messageId: string; index: number };

const GENERAL: ChatProject = { id: 'general', name: 'General', dir: null };

/** How a message is sent: which model, how hard it thinks, whether it only plans, what it may touch. */
export interface SendWith { model: string | null; access: ChatAccess; mode: ChatMode; options: ChatOptions; /** To the Chairman: he is briefed on every other chat. */ chair?: boolean }

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  // On the web demo the chat's server is in the page (demoBackend.ts): there is no computer behind the website.
  const res = await (DEMO ? demoFetch : fetch)(url, { method, headers: body === undefined ? undefined : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((out as { error?: string }).error || `The server answered ${res.status}.`);
  return out as T;
}

type StreamMsg = Extract<ServerMsg, { type: 'chat:message' | 'chat:part' | 'chat:delta' }>;

class ChatStore {
  loaded = false;
  /** Why the first read failed, if it did (the dock says so instead of sitting empty). */
  problem: string | null = null;
  projects: ChatProject[] = [GENERAL];
  threads: ChatThreadInfo[] = [];
  models: ChatModelOption[] = [];
  defaultModel: string | null = null;
  setupHint: string | null = null;
  /** Your standing instructions for every chat. */
  instructions = '';
  /** The name you gave the Chairman ('' until he has one). */
  chairName = '';
  /** His tour at the first launch is behind you. True until the chats are read, so nothing opens on a guess. */
  welcomed = true;
  /** Where his first-launch setup was left (null: not begun, or over). */
  tour: TourProgress | null = null;
  /** Threads whose messages are here. */
  private full = new Map<string, ChatThread>();
  /** Pieces of a reply that arrived before the thread itself did (a new chat's first words, a slow read). */
  private early = new Map<string, StreamMsg[]>();
  private listeners = new Set<(e: ChatEvent) => void>();
  private started = false;
  private reading: Promise<void> | null = null;

  on(fn: (e: ChatEvent) => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private emit(e: ChatEvent) { this.listeners.forEach((fn) => fn(e)); }

  /** Start listening and read everything once. Safe to call from several places. */
  start() {
    if (this.started) return this.reading ?? Promise.resolve();
    this.started = true;
    onLive((msg) => this.live(msg));
    // After a dropped connection the page may have missed the end of a reply: read it all again.
    let first = true;
    onLiveOpen(() => { if (first) { first = false; return; } void this.refresh(true); });
    return this.refresh();
  }

  refresh(reopen = false, fresh = false): Promise<void> {
    this.reading ??= call<ChatState>('GET', `/api/chat${fresh ? '?fresh=1' : ''}`).then(async (s) => {
      const before = new Map(this.threads.map((t) => [t.id, t]));
      this.projects = s.projects.length ? s.projects : [GENERAL];
      this.threads = s.threads;
      this.models = s.models;
      this.defaultModel = s.defaultModel;
      this.setupHint = s.setupHint;
      this.instructions = s.instructions ?? '';
      this.chairName = s.chairName ?? '';
      this.welcomed = s.welcomed !== false;
      this.tour = s.tour ?? null;
      setChairName(this.chairName);
      this.loaded = true;
      this.problem = null;
      for (const id of [...this.full.keys()]) if (!s.threads.some((t) => t.id === id)) this.full.delete(id);
      this.emit({ kind: 'state' });
      for (const t of s.threads) {
        const was = before.get(t.id) ?? null;
        if (!was || was.status !== t.status || was.updatedAt !== t.updatedAt) this.emit({ kind: 'thread', id: t.id, was });
      }
      if (reopen) await Promise.all([...this.full.keys()].map((id) => this.read(id).catch(() => null)));
    }, (e: Error) => {
      this.problem = e.message;
      this.emit({ kind: 'state' });
    }).finally(() => { this.reading = null; });
    return this.reading;
  }

  thread(id: string) { return this.threads.find((t) => t.id === id) ?? null; }
  messages(id: string) { return this.full.get(id)?.messages ?? null; }
  project(id: string) { return this.projects.find((p) => p.id === id) ?? this.projects[0] ?? GENERAL; }
  model(id: string | null | undefined) { return this.models.find((m) => m.id === id) ?? this.models.find((m) => m.id === this.defaultModel) ?? null; }
  get working() { return this.threads.filter((t) => t.status === 'running'); }
  get unread() { return this.threads.filter((t) => t.unread && t.status !== 'running'); }

  /** Messages of one thread (from memory when it's already open). */
  async read(id: string, force = true): Promise<ChatThread> {
    const have = this.full.get(id);
    if (have && !force) return have;
    const t = await call<ChatThread>('GET', `/api/chat/threads/${encodeURIComponent(id)}`);
    this.keep(t);
    return t;
  }

  private keep(t: ChatThread) {
    this.full.set(t.id, t);
    const { messages: _messages, ...info } = t;
    this.upsert(info);
    const waiting = this.early.get(t.id);
    this.early.delete(t.id);
    for (const msg of waiting ?? []) this.stream(msg);
    this.emit({ kind: 'message', threadId: t.id, messageId: '' });
  }

  private upsert(info: ChatThreadInfo) {
    const i = this.threads.findIndex((t) => t.id === info.id);
    const was = i >= 0 ? this.threads[i] : null;
    if (i >= 0) this.threads[i] = info;
    else this.threads.push(info);
    this.threads.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const full = this.full.get(info.id);
    if (full) Object.assign(full, info);
    this.emit({ kind: 'thread', id: info.id, was });
  }

  private live(msg: ServerMsg) {
    switch (msg.type) {
      case 'chat:thread': this.upsert(msg.thread); break;
      case 'chat:removed':
        this.threads = this.threads.filter((t) => t.id !== msg.threadId);
        this.full.delete(msg.threadId);
        this.early.delete(msg.threadId);
        this.emit({ kind: 'removed', id: msg.threadId });
        break;
      case 'chat:projects':
        this.projects = msg.projects;
        this.emit({ kind: 'state' });
        break;
      case 'chat:message': case 'chat:part': case 'chat:delta': this.stream(msg); break;
      default: break;
    }
  }

  private stream(msg: StreamMsg) {
    const t = this.full.get(msg.threadId);
    if (!t) {
      const list = this.early.get(msg.threadId) ?? [];
      if (list.length < 4000) list.push(msg);
      this.early.set(msg.threadId, list);
      return;
    }
    if (msg.type === 'chat:message') {
      const i = t.messages.findIndex((m) => m.id === msg.message.id);
      // The finished copy of a reply never has less in it than what streamed, but a late duplicate might.
      if (i >= 0) t.messages[i] = msg.message;
      else t.messages.push(msg.message);
      this.emit({ kind: 'message', threadId: t.id, messageId: msg.message.id });
      return;
    }
    const m = t.messages.find((x) => x.id === msg.messageId);
    if (!m) { void this.read(t.id).catch(() => null); return; }
    if (msg.type === 'chat:part') {
      // Parts only ever get added at the end or updated in place; a gap means something was missed.
      if (msg.index > m.parts.length) { void this.read(t.id).catch(() => null); return; }
      m.parts[msg.index] = msg.part;
      this.emit({ kind: 'part', threadId: t.id, messageId: m.id, index: msg.index });
      return;
    }
    const part: ChatPart | undefined = m.parts[msg.index];
    if (!part || part.t !== 'text' || part.text.length < msg.at) { void this.read(t.id).catch(() => null); return; }
    if (part.text.length > msg.at) return; // already has this piece
    part.text += msg.text;
    this.emit({ kind: 'delta', threadId: t.id, messageId: m.id, index: msg.index });
  }

  // ---------- doing things ----------

  /** A new chat in a project, opened with its first message. */
  async create(projectId: string, text: string, how: SendWith): Promise<ChatThread> {
    const t = await call<ChatThread>('POST', '/api/chat/threads', { projectId, text, ...how, model: how.model ?? undefined });
    this.keep(t);
    return t;
  }

  /** Send in a thread. While its agent is still working the message waits in the thread's queue. */
  async send(threadId: string, text: string, how: SendWith) {
    this.upsert(await call<ChatThreadInfo>('POST', `/api/chat/threads/${encodeURIComponent(threadId)}/messages`, { text, ...how, model: how.model ?? undefined }));
  }

  /** Take a waiting message back out of the queue. */
  async unqueue(threadId: string, queuedId: string) {
    this.upsert(await call<ChatThreadInfo>('DELETE', `/api/chat/threads/${encodeURIComponent(threadId)}/queue/${encodeURIComponent(queuedId)}`));
  }

  async stop(threadId: string) {
    this.upsert(await call<ChatThreadInfo>('POST', `/api/chat/threads/${encodeURIComponent(threadId)}/stop`));
  }

  async patch(threadId: string, patch: { title?: string; model?: string; access?: ChatAccess; mode?: ChatMode; options?: ChatOptions; read?: true }) {
    this.upsert(await call<ChatThreadInfo>('PATCH', `/api/chat/threads/${encodeURIComponent(threadId)}`, patch));
  }

  async remove(threadId: string) {
    await call('DELETE', `/api/chat/threads/${encodeURIComponent(threadId)}`);
    if (this.thread(threadId)) this.live({ type: 'chat:removed', threadId });
  }

  folders() { return call<ChatFolder[]>('GET', '/api/chat/folders'); }

  /** `name`: what to call it, when the folder's own name is not it (the repository it was cloned from). */
  async addProject(dir: string, name?: string): Promise<ChatProject> {
    const p = await call<ChatProject>('POST', '/api/chat/projects', name ? { dir, name } : { dir });
    if (!this.projects.some((x) => x.id === p.id)) { this.projects = [...this.projects, p]; this.emit({ kind: 'state' }); }
    return p;
  }

  /** Name the Chairman ('' takes the name away), or say his tour is over (`how`: finished, or passed up). */
  async saveChair(to: { name?: string; welcomed?: boolean; how?: 'tour' | 'skipped' }) {
    // The page goes on at once: a tour that is over does not come back because the save was slow.
    if (to.welcomed !== undefined) { this.welcomed = to.welcomed; if (to.welcomed) this.tour = null; }
    if (to.name !== undefined) { this.chairName = to.name.trim(); setChairName(this.chairName); }
    this.emit({ kind: 'state' });
    const saved = await call<{ chairName: string; welcomed: boolean; tour: TourProgress | null }>('PUT', '/api/chat/chair', to);
    this.chairName = saved.chairName;
    this.welcomed = saved.welcomed;
    this.tour = saved.tour ?? null;
    setChairName(this.chairName);
    this.emit({ kind: 'state' });
  }

  /** Remember how far his setup got, so it goes on from there next time. Quiet: nothing on the page changes for it. */
  saveTour(progress: TourProgress | null) {
    this.tour = progress;
    void call('PUT', '/api/chat/chair', { tour: progress }).catch(() => null);
  }

  /** What every agent is told in every chat. */
  async saveInstructions(text: string) {
    this.instructions = (await call<{ instructions: string }>('PUT', '/api/chat/instructions', { text })).instructions;
    this.emit({ kind: 'state' });
  }

  /** What agents in one project are told on top of that. */
  async saveProjectInstructions(id: string, text: string) {
    const p = await call<ChatProject>('PATCH', `/api/chat/projects/${encodeURIComponent(id)}`, { instructions: text });
    this.projects = this.projects.map((x) => (x.id === p.id ? p : x));
    this.emit({ kind: 'state' });
  }

  /** Mark a project finished (its agents go home, its chats are kept), or open it again. */
  async finishProject(id: string, finished: boolean) {
    const p = await call<ChatProject>('PATCH', `/api/chat/projects/${encodeURIComponent(id)}`, { finished });
    this.projects = this.projects.map((x) => (x.id === p.id ? p : x));
    this.emit({ kind: 'state' });
  }

  async removeProject(id: string) {
    await call('DELETE', `/api/chat/projects/${encodeURIComponent(id)}`);
    await this.refresh();
  }
}

export const chat = new ChatStore();
export type { ChatMessage, ChatThreadInfo, ChatProject, ChatModelOption, ChatAccess, ChatMode, ChatOptions };
