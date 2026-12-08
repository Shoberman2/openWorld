// The chat: a small bar you can type into, which opens into a window over the city with your projects and
// the agents working in them. The window is glass (the city shows through), can be dragged anywhere, sized
// from its corner, put away as the bar again or opened over the whole screen. It never pauses the world,
// because the world is the rest of the interface: send a message here and the agent walks out of its
// apartment over there.
import './dock.css';
import type { ChatAccess, ChatFolder, ChatMessage, ChatMode, ChatModelOption, ChatOptions, ChatPart, ChatThreadInfo } from '../../../shared/types.ts';
import { chat, type ChatEvent, type SendWith } from './store.ts';
import { renderMarkdown } from './markdown.ts';
import { onPrefs, prefs, setPref, type Prefs } from '../prefs.ts';
import { away } from '../background.ts';

export interface DockHooks {
  /** Let the mouse go, so the cursor can reach the chat. */
  freeCursor(): void;
  /** The key that opens the chat, as the player bound it. */
  keyLabel(): string;
  /** What the agent is doing in the city right now ("Driving to work"), when it lives there. */
  phase?(threadId: string): string | null;
  /** Go and stand next to the agent. */
  watch?(threadId: string): void;
  /** Settings: the page where models are connected, or the first page. */
  openSettings?(page?: 'agents'): void;
  /** Work elsewhere that needs you (approvals, questions), and how many items it holds. */
  openInbox?(): void;
  inboxCount?(): number;
  /** The list of agents living in the city, on the map. */
  showResidents?(): void;
  /** A panel (Inbox, Settings) is open on top of the chat. */
  panelOpen?(): boolean;
  /** A project's mark as HTML: the tile its building wears on the map (city/marks.ts). */
  mark?(projectId: string): string;
  /** The color of the bot that works a chat, as CSS: the ring around its face, here and in the city. */
  accent?(threadId: string): string | null;
  /** Whose model that bot runs on (claude, openai, gemini, grok, local, other): its face wears its bot's look. */
  kind?(threadId: string): string | null;
  /** Go and stand before the Chairman's desk (the master agent: the chat the bar talks to). */
  visitMaster?(): void;
  /**
   * Makes a Speak button (voice/button.ts). One sits in the bar, after the box, and one in the window, under
   * the message box; the box beside it says what the microphone is doing.
   */
  speak?(status: (words: string | null) => void, where: 'bar' | 'box'): HTMLElement;
}

/** The Chairman's chat: the one the bar talks to (null until its first message). The city seats him by it. */
let master: string | null = null;
export const masterThreadId = () => master;
/** What the Chairman is called wherever his chat is listed. */
export const MASTER_NAME = 'Chairman';

export interface ChatDock {
  readonly isOpen: boolean;
  /** Open the chat, on one thread when given. */
  open(threadId?: string): void;
  close(): void;
  /** The chat key: open and put the cursor in the box. */
  summon(): void;
  /** Open on a new chat in one project (a building picked on the city map). */
  openProject(projectId: string): void;
  /** Open on the Chairman's chat (started, or about to be). */
  openMaster(): void;
  /** Say something to the Chairman (what the bar does when you type in it): the window opens on his chat. */
  tellMaster(text: string): void;
  /** Start a chat in one project with these words (said aloud: "Ask Storefront to …"). False when it could not. */
  askProject(projectId: string, text: string): boolean;
  /**
   * Words that were said aloud: they go to the chat the window is open on, and to the Chairman when it is closed
   * or when he was named. Returns the chat they went to, or null when that chat is only now being started.
   */
  hear(text: string, chairman: boolean): string | null;
  /** A place under the bar, inside the same window, for what the city shows while the chat is closed (its projects). */
  readonly slot: HTMLElement;
}

type View = 'home' | 'thread' | 'folders' | 'rules' | 'custom';
/** The window: put away as the small bar, open as a window you can move and size, or over the whole screen. */
type Mode = 'min' | 'win' | 'full';
/** How much of the city shows through the window. */
type Glass = 'solid' | 'glass' | 'clear';
/** What is remembered between visits. */
interface Saved {
  threadId?: string; projectId?: string; model?: string; access?: string; mode?: string; opts?: Record<string, ChatOptions>;
  /** The window last filled the screen. */
  full?: boolean;
  /** Where the window was dragged to (from the right and top edges of the screen), and the size it was given. */
  pos?: { r: number; t: number } | null;
  size?: { w: number; h: number } | null;
  glass?: Glass;
  /** Projects folded shut in the list. */
  closed?: string[];
  /** The chat the bar talks to. */
  defaultId?: string | null;
}
type Pop = 'model' | 'mode' | 'access' | 'project' | 'more' | 'menu' | 'delete' | null;
type Tone = 'work' | 'new' | 'error' | 'rest';

const ACCESS: Record<ChatAccess, [string, string]> = {
  read: ['Read only', 'Looks around and answers. Changes nothing.'],
  edit: ['Can edit', 'Edits files in the project and runs safe commands.'],
  full: ['Full access', 'Runs anything in the project without asking.'],
};
const MODE: Record<ChatMode, [string, string]> = {
  work: ['Do the work', 'Reads, edits and runs what the task needs.'],
  plan: ['Plan first', 'Looks around and lays out the steps. Changes nothing until you switch back.'],
};
const STARTERS = ['What can you help me with here?', 'Explain this project to me', 'Find one thing worth fixing'];
const STORE = 'ow.chat.ui';
const GLASS: Record<Glass, [string, string]> = {
  solid: ['Solid', 'Nothing shows through.'],
  glass: ['Glass', 'The city shows through, softly.'],
  clear: ['Clear', 'The city shows through clearly.'],
};
const LOOKS: Record<Prefs['look'], [string, string]> = {
  toy: ['Toy', 'A bright model city, sharp where you look and soft around it.'],
  smooth: ['Realistic', 'The full picture.'],
  animated: ['Animated', 'Like an animated film, with ink lines and flat color.'],
  pixel: ['Pixel', 'Drawn in chunky pixels.'],
};
/** The window at its starting size, the smallest it can be made, and the width from which it has room for the list beside the chat. */
const WIN_W = 460, MIN_W = 360, MIN_H = 320, SPLIT_W = 700;
const ICONS = {
  min: '<path d="M5 12h14"/>',
  full: '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
  window: '<path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/>',
  more: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
  caret: '<path d="m9 6 6 6-6 6"/>',
};
const svg = (d: string, size = 18) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

/** A model with what is set on it, in a few words: "Opus · High · Fast". */
function modelWords(model: ChatModelOption | null, options: ChatOptions) {
  if (!model) return 'No model yet';
  const effort = model.settings.find((x) => x.id === 'effort');
  const level = effort?.choices?.find((c) => c.id === (options.effort ?? effort.fallback));
  return [model.label, options.effort && level ? level.label : '', options.fast && model.settings.some((x) => x.id === 'fast') ? 'Fast' : ''].filter(Boolean).join(' · ');
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text?: string) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

function ago(iso: string | null) {
  if (!iso) return '';
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 50) return 'just now';
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}

/** How long a turn has been going, once that is worth saying: "4 min" (or "4m" where a line is short of room). */
function since(iso: string | null, brief = false) {
  if (!iso) return '';
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return '';
  return s < 3600 ? `${Math.floor(s / 60)}${brief ? 'm' : ' min'}` : `${Math.floor(s / 3600)}${brief ? 'h' : ' h'}`;
}

const short = (dir: string | null) => (dir ? dir.replace(/^\/(Users|home)\/[^/]+/, '~') : '');

export function installChatDock(hooks: DockHooks): ChatDock {
  const saved = (() => { try { return JSON.parse(localStorage.getItem(STORE) || '{}') as Saved; } catch { return {} as Saved; } })();
  const box = (v: unknown, a: string, b: string) => { const o = v as Record<string, unknown> | null; return !!o && Number.isFinite(o[a]) && Number.isFinite(o[b]); };
  let mode: Mode = 'min';
  let open = false;
  /** What the window comes back as when the bar is opened. */
  let lastMode: 'win' | 'full' = saved.full ? 'full' : 'win';
  let pos = box(saved.pos, 'r', 't') ? saved.pos! : null;
  let size = box(saved.size, 'w', 'h') ? saved.size! : null;
  let glass: Glass = saved.glass === 'solid' || saved.glass === 'clear' ? saved.glass : 'glass';
  const closed = new Set<string>(Array.isArray(saved.closed) ? saved.closed : []);
  let defaultId: string | null = typeof saved.defaultId === 'string' ? saved.defaultId : null;
  master = defaultId;
  /** The chat being started is the Chairman's (the one the bar talks to). */
  let asDefault = false;
  /** The window is wide enough for the list of chats beside the open chat. */
  let split = false;
  let view: View = 'home';
  let threadId: string | null = saved.threadId ?? null;
  let projectId = saved.projectId ?? 'general';
  let draftModel: string | null = saved.model ?? null;
  let draftAccess: ChatAccess = saved.access === 'read' || saved.access === 'full' ? saved.access : 'edit';
  let draftMode: ChatMode = saved.mode === 'plan' ? 'plan' : 'work';
  /** What you last set on each model (its effort, the fast tier): a new chat with that model starts from it. */
  const modelOptions: Record<string, ChatOptions> = saved.opts && typeof saved.opts === 'object' ? saved.opts : {};
  /** The project whose instructions are open, and whether they were just saved. */
  let rulesProject = 'general';
  let rulesSaved = false;
  let modelFilter = '';
  let pop: Pop = null;
  let renaming = false;
  /** A new chat whose first message is on its way to the server. */
  let starting: { text: string } | null = null;
  /** A message sent in the open thread that the server hasn't echoed yet. */
  let sending: string | null = null;
  let problem: string | null = null;
  let folders: ChatFolder[] | null = null;
  const drafts = new Map<string, string>();
  const expanded = new Set<string>();

  const root = el('div', 'ow-chat');
  root.innerHTML = `
    <div class="owc-bar">
      <button type="button" class="owc-state" data-act="list" hidden><span class="owc-dot"></span><span class="owc-state-text"></span></button>
      <input type="text" class="owc-quick" placeholder="Ask the Chairman" aria-label="Message the Chairman" autocomplete="off" enterkeyhint="send">
      <button type="button" class="owc-key" data-act="bar" aria-expanded="false" title="Open the chat window" aria-label="Open the chat window"><kbd></kbd></button>
    </div>
    <div class="owc-slot"></div>
    <section class="owc-panel" hidden aria-label="Chats with your agents">
      <header class="owc-head"></header>
      <div class="owc-main">
        <nav class="owc-side" aria-label="Projects and chats" hidden></nav>
        <div class="owc-col">
          <div class="owc-body"></div>
          <div class="owc-pop" hidden></div>
          <footer class="owc-foot">
            <p class="owc-problem" hidden role="alert"></p>
            <div class="owc-compose">
              <textarea class="owc-input" rows="1" aria-label="Message"></textarea>
              <div class="owc-tools"></div>
            </div>
          </footer>
        </div>
      </div>
      <div class="owc-size" title="Drag to size the window"></div>
    </section>`;
  document.body.append(root);
  document.body.classList.add('has-chat');
  const bar = root.querySelector<HTMLElement>('.owc-bar')!;
  const quick = root.querySelector<HTMLInputElement>('.owc-quick')!;
  const ASK = quick.placeholder;
  if (hooks.speak) quick.after(hooks.speak((words) => { quick.placeholder = words ?? ASK; root.classList.toggle('hearing', !!words); }, 'bar'));
  const stateEl = root.querySelector<HTMLButtonElement>('.owc-state')!;
  const keyEl = root.querySelector<HTMLButtonElement>('.owc-key')!;
  const side = root.querySelector<HTMLElement>('.owc-side')!;
  const slot = root.querySelector<HTMLElement>('.owc-slot')!;
  const panel = root.querySelector<HTMLElement>('.owc-panel')!;
  const head = root.querySelector<HTMLElement>('.owc-head')!;
  const body = root.querySelector<HTMLElement>('.owc-body')!;
  const popEl = root.querySelector<HTMLElement>('.owc-pop')!;
  const foot = root.querySelector<HTMLElement>('.owc-foot')!;
  const problemEl = root.querySelector<HTMLElement>('.owc-problem')!;
  const input = root.querySelector<HTMLTextAreaElement>('.owc-input')!;
  const tools = root.querySelector<HTMLElement>('.owc-tools')!;
  // The same button in the window, where the bar is out of sight: what the message box would say gives way to it.
  let boxAsks = '';
  const speakBox = hooks.speak?.((words) => { input.placeholder = words ?? boxAsks; }, 'box') ?? null;

  const theme = () => { root.dataset.theme = prefs.chatTheme === 'dark' ? 'dark' : 'light'; root.dataset.glass = glass; };
  theme();
  onPrefs(() => { theme(); if (open && view === 'custom') renderCustom(); });

  const remember = () => {
    const keep: Saved = { threadId: threadId ?? undefined, projectId, model: draftModel ?? undefined, access: draftAccess, mode: draftMode, opts: modelOptions, full: lastMode === 'full', pos, size, glass, closed: [...closed], defaultId };
    master = defaultId;
    try { localStorage.setItem(STORE, JSON.stringify(keep)); } catch { /* private mode */ }
  };
  // ---------- where the window is ----------
  /** A phone: the chat is the screen, and stays put. */
  const phone = () => matchMedia('(max-width: 700px)').matches;
  /**
   * Put the window where it was dragged to and give it its size. It hangs from its top right corner, so the
   * bar and the window it opens into share that corner; whatever was asked for, it stays on the screen.
   */
  function place() {
    const fixed = phone() || mode === 'full';
    const vw = window.innerWidth, vh = window.innerHeight;
    const w = mode === 'win' ? Math.min(size?.w ?? WIN_W, vw - 16) : Math.min(340, vw - 16);
    const h = mode === 'win' ? Math.min(size?.h ?? 440, vh - 16) : 52;
    const r = Math.min(Math.max(pos?.r ?? 16, 8), Math.max(8, vw - w - 8));
    const t = Math.min(Math.max(pos?.t ?? 16, 8), Math.max(8, vh - h - 8));
    root.style.right = fixed || !pos ? '' : `${r}px`;
    root.style.top = fixed || !pos ? '' : `${t}px`;
    root.style.width = fixed || mode !== 'win' || !size ? '' : `${w}px`;
    root.style.setProperty('--owc-top', fixed || !pos ? '16px' : `${t}px`);
    panel.style.height = fixed || mode !== 'win' || !size ? '' : `${Math.min(size.h, vh - t - 8)}px`;
    root.classList.toggle('moved', !!pos && !fixed);
    root.classList.toggle('sized', !!size && mode === 'win' && !fixed);
    // What sits beside the window in its own corner makes room for it; anywhere else it is left alone.
    document.body.classList.toggle('chat-docked', open && mode === 'win' && !pos && !size);
    document.body.classList.toggle('chat-full', mode === 'full');
  }
  /** The list of chats goes beside the open chat when the window is wide enough for both. Says whether that changed. */
  function measure() {
    const next = open && !phone() && panel.getBoundingClientRect().width >= SPLIT_W;
    if (next === split) return false;
    split = next;
    panel.dataset.layout = split ? 'split' : '';
    side.hidden = !split;
    return true;
  }
  const current = () => (threadId ? chat.thread(threadId) : null);
  const draftKey = () => (view === 'thread' && threadId ? threadId : view === 'thread' && asDefault ? 'new:default' : `new:${projectId}`);

  // ---------- words for what an agent is doing ----------
  /**
   * A chat in a few words, for the end of its line in the list: what its agent is doing right now (on the way, the
   * file in hand, for how long), that it answered and you have not looked, that it hit a problem, or when it ended.
   */
  function statusOf(t: ChatThreadInfo, brief = true): { text: string; tone: Tone } {
    if (t.status === 'running') {
      const phase = hooks.phase?.(t.id) ?? null;
      const onTheWay = phase && !['At work', 'Waiting for input', 'Sleeping'].includes(phase);
      return { text: [onTheWay ? phase : t.lastAction || 'Working', t.queue.length ? `${t.queue.length} waiting` : since(t.startedAt, brief)].filter(Boolean).join(' · '), tone: 'work' };
    }
    if (t.status === 'error') return { text: 'Hit a problem', tone: 'error' };
    if (t.unread) return { text: 'Replied', tone: 'new' };
    const when = ago(t.finishedAt ?? t.updatedAt);
    return { text: when ? when[0].toUpperCase() + when.slice(1) : 'Asleep', tone: 'rest' };
  }
  /** Under the agent's name at the top of its chat: the same news, with when it happened. */
  function headLine(t: ChatThreadInfo) {
    const s = statusOf(t, false);
    return s.tone === 'rest' ? (t.finishedAt ? `Finished ${ago(t.finishedAt)}` : 'Asleep') : s.tone === 'work' ? s.text : [s.text, ago(t.finishedAt)].filter(Boolean).join(' · ');
  }
  /** The face of the bot that works a chat: a dark visor with two eyes, ringed in its color, as on the map. */
  function faceFor(t: ChatThreadInfo | null) {
    const face = el('i', 'owc-face');
    face.setAttribute('aria-hidden', 'true');
    const accent = t ? hooks.accent?.(t.id) : null;
    if (accent) face.style.setProperty('--bot', accent);
    const kind = t ? hooks.kind?.(t.id) : null;
    if (kind) face.dataset.kind = kind;
    return face;
  }

  // ---------- the small bar ----------
  /** The window put away: a box to type in (it talks to the Chairman), with who is working beside it. */
  function renderBar() {
    const working = chat.working, unread = chat.unread;
    let state = '', words = '';
    const nameOf = (t: ChatThreadInfo) => (t.id === defaultId ? MASTER_NAME : t.title);
    const fresh = unread.length === 1 ? `New reply: ${nameOf(unread[0])}` : `${unread.length} new replies`;
    if (working.length === 1) { state = 'working'; words = `${nameOf(working[0])}: ${(hooks.phase?.(working[0].id) ?? 'working').toLowerCase().replace(/^(at work|waiting for input|sleeping)$/, 'working')}`; }
    else if (working.length > 1) { state = 'working'; words = `${working.length} agents working`; }
    else if (unread.length) { state = unread.some((t) => t.status === 'error') ? 'error' : 'new'; words = fresh; }
    // Work going on and an answer waiting: both, so a reply is never hidden behind someone else's work.
    if (working.length && unread.length) words = `${words} · ${fresh}`;
    // The bar is small and mostly a box to type in: the news goes in a couple of words, and in full on hover.
    const few = [working.length ? `${working.length} working` : '', unread.length ? (working.length ? `${unread.length} new` : fresh) : ''].filter(Boolean).join(' · ');
    stateEl.hidden = !state;
    stateEl.querySelector<HTMLElement>('.owc-dot')!.dataset.s = state;
    stateEl.querySelector<HTMLElement>('.owc-state-text')!.textContent = few;
    stateEl.title = state ? `${words}. Open the list of chats.` : '';
    stateEl.setAttribute('aria-label', state ? `${words}. Open the list of chats.` : '');
    bar.classList.toggle('live', !!state);
    keyEl.querySelector('kbd')!.textContent = hooks.keyLabel();
  }

  // ---------- the top of the window: what is open, and the window's own controls ----------
  function control(act: string, label: string, icon: string, menu = false) {
    const b = el('button', 'owc-ic');
    b.type = 'button';
    b.dataset.act = act;
    b.title = label;
    b.setAttribute('aria-label', label);
    if (menu) b.setAttribute('aria-haspopup', 'menu');
    b.innerHTML = svg(icon);
    return b;
  }
  function renderHead() {
    head.replaceChildren();
    const link = (text: string, act: string) => { const b = el('button', 'owc-link', text); b.type = 'button'; b.dataset.act = act; return b; };
    const t = view === 'thread' ? current() : null;
    // Everything that is not a chat (instructions, how the window looks, models, the inbox, settings) sits behind
    // one button; then the window itself: put it away, or open it over the whole screen.
    const controls = el('div', 'owc-ctl');
    controls.append(control(t ? 'more' : 'menu', 'More', ICONS.more, true), control('min', 'Minimize', ICONS.min));
    if (!phone()) controls.append(control('full', mode === 'full' ? 'Back to a window' : 'Full screen', mode === 'full' ? ICONS.window : ICONS.full));
    // With the list beside the chat, the list has its name over it and needs no way back.
    if (split) head.append(el('h2', 'owc-head-side', 'Chats'));
    if (view === 'home') {
      head.append(el('h2', '', split ? 'New Chat' : 'Chats'), controls);
      return;
    }
    if (!split) head.append(link('Chats', 'home'));
    if (view === 'folders' || view === 'rules' || view === 'custom') {
      head.append(el('h2', '', view === 'folders' ? 'Add A Project' : view === 'rules' ? 'Instructions' : 'Customize'), controls);
      return;
    }
    const main = el('div', 'owc-head-main');
    if (renaming && t) {
      const field = el('input', 'owc-rename');
      field.value = t.title;
      field.maxLength = 80;
      field.setAttribute('aria-label', 'Chat name');
      main.append(field);
      queueMicrotask(() => { field.focus(); field.select(); });
    } else {
      // What the chat is about, in which project; under it, what its agent is doing.
      const chair = t ? t.id === defaultId : asDefault;
      const words = el('div', 'owc-head-words'), name = el('b', '', chair ? MASTER_NAME : t ? t.title : 'New chat');
      if (t && !chair) name.append(el('small', '', chat.project(t.projectId).name));
      words.append(name, el('span', 'owc-head-sub', t ? headLine(t) : asDefault ? 'At his desk. Ask him anything.' : `Starting in ${chat.project(projectId).name}`));
      main.append(faceFor(t), words);
      // He keeps a desk in the city: one click and you are standing in front of it.
      if (chair && hooks.visitMaster) { const visit = link('Visit', 'visit-master'); visit.title = "Go to the Chairman's desk"; main.append(visit); }
    }
    head.append(main, controls);
  }

  // ---------- the list: the Chairman, then every project with its chats ----------
  function rowFor(t: ChatThreadInfo, label = t.title) {
    const row = el('button', `owc-row${t.unread && t.status !== 'running' ? ' unread' : ''}${view === 'thread' && t.id === threadId ? ' on' : ''}`);
    row.type = 'button';
    row.dataset.act = 'thread';
    row.dataset.id = t.id;
    // One line: the agent's face, what it was asked, and at the end what is going on.
    const status = statusOf(t);
    const main = el('span', 'owc-row-main', label);
    const sub = el('span', 'owc-row-sub', status.text);
    sub.dataset.sub = t.id;
    sub.dataset.tone = status.tone;
    row.title = t.title;
    row.append(faceFor(t), main, sub);
    return row;
  }
  /** A project's chats in a word or two, for the end of its line while it is folded shut. */
  function projectNote(mine: ChatThreadInfo[]): { text: string; tone: Tone } {
    const working = mine.filter((t) => t.status === 'running').length;
    const fresh = mine.filter((t) => t.unread && t.status !== 'running');
    if (working) return { text: `${working} working`, tone: 'work' };
    if (fresh.some((t) => t.status === 'error')) return { text: 'Hit a problem', tone: 'error' };
    if (fresh.length) return { text: fresh.length === 1 ? 'Replied' : `${fresh.length} replied`, tone: 'new' };
    return { text: mine.length === 1 ? '1 chat' : `${mine.length} chats`, tone: 'rest' };
  }

  /** The whole list, into the window (when it is narrow) or the column beside the chat (when it is wide). */
  function listInto(wrap: HTMLElement) {
    // The Chairman comes first: the master agent, one conversation that needs no project, the one the bar talks to.
    const first = defaultId ? chat.thread(defaultId) : null;
    if (first) {
      const row = rowFor(first, MASTER_NAME);
      row.classList.add('owc-default');
      wrap.append(row);
    } else {
      const row = el('button', `owc-row owc-default${view === 'thread' && !threadId && asDefault ? ' on' : ''}`);
      row.type = 'button';
      row.dataset.act = 'default';
      row.title = 'The master agent. He needs no project, and the bar talks to him.';
      row.append(faceFor(null), el('span', 'owc-row-main', MASTER_NAME), el('span', 'owc-row-sub', 'At his desk'));
      wrap.append(row);
    }
    // Work elsewhere that waits for you is never out of sight.
    const waiting = hooks.inboxCount?.() ?? 0;
    if (waiting && hooks.openInbox) {
      const inbox = el('button', 'owc-link owc-inbox', `Inbox · ${waiting} waiting`);
      inbox.type = 'button';
      inbox.dataset.act = 'inbox';
      wrap.append(inbox);
    }
    // Each project is a fold: its mark and name, and its chats under it. Shut, its line says how they are doing.
    for (const p of chat.projects) {
      const mine = chat.threads.filter((t) => chat.project(t.projectId).id === p.id && t.id !== defaultId);
      if (!mine.length && p.id === 'general' && chat.projects.length > 1 && projectId !== 'general') continue;
      const shut = closed.has(p.id);
      const section = el('section', `owc-proj${p.id === projectId && view === 'home' ? ' on' : ''}${shut ? ' shut' : ''}`);
      const top = el('div', 'owc-proj-head');
      const fold = el('button', 'owc-fold');
      fold.type = 'button';
      fold.dataset.act = 'fold';
      fold.dataset.pid = p.id;
      fold.setAttribute('aria-expanded', String(!shut));
      // The project wears its mark from the map. Its folder is a hover away (and in the project picker).
      fold.title = p.dir ? short(p.dir) : 'No folder, just talk';
      fold.insertAdjacentHTML('beforeend', `<i class="owc-caret">${svg(ICONS.caret, 14)}</i>${hooks.mark?.(p.id) ?? ''}`);
      fold.append(el('b', '', p.name));
      const note: { text: string; tone: Tone } | null = p.missing ? { text: 'Folder is missing', tone: 'error' } : p.finishedAt ? { text: 'Finished', tone: 'rest' } : shut && mine.length ? projectNote(mine) : null;
      if (note) { const words = el('span', 'owc-proj-note', note.text); words.dataset.tone = note.tone; fold.append(words); }
      const fresh = el('button', 'owc-link', 'New chat');
      fresh.type = 'button';
      fresh.dataset.act = 'new';
      fresh.dataset.pid = p.id;
      top.append(fold, fresh);
      section.append(top);
      if (!shut) for (const t of mine) section.append(rowFor(t));
      wrap.append(section);
    }
    const add = el('button', 'owc-link owc-add', 'Add a project');
    add.type = 'button';
    add.dataset.act = 'folders';
    wrap.append(add);
  }

  function renderHome() {
    body.replaceChildren();
    const wrap = el('div', 'owc-home');
    if (chat.problem && !chat.loaded) {
      wrap.append(el('p', 'owc-quiet', `The chat could not be reached. ${chat.problem}`));
      const again = el('button', 'owc-link', 'Try again');
      again.type = 'button';
      again.dataset.act = 'reload';
      wrap.append(again);
    } else if (!chat.loaded) {
      wrap.append(el('p', 'owc-quiet', 'Opening your chats'));
    } else {
      if (chat.setupHint) {
        const hint = el('div', 'owc-setup');
        hint.append(el('p', '', chat.setupHint));
        if (hooks.openSettings) { const b = el('button', 'owc-link', 'Open settings'); b.type = 'button'; b.dataset.act = 'settings'; hint.append(b); }
        wrap.append(hint);
      }
      const starters = (into: HTMLElement) => { for (const s of STARTERS) { const b = el('button', 'owc-starter', s); b.type = 'button'; b.dataset.act = 'starter'; into.append(b); } };
      if (split) {
        // The list is beside this: here a new chat starts.
        const start = el('div', 'owc-empty');
        start.append(el('h3', '', 'What Should We Work On?'), el('p', '', `A new chat in ${chat.project(projectId).name}. An agent wakes up, heads to the project building and gets to work where you can watch.`));
        starters(start);
        wrap.append(start);
      } else {
        if (!chat.threads.length && !chat.setupHint) {
          const empty = el('div', 'owc-empty');
          empty.append(el('h3', '', 'The City Is Quiet'), el('p', '', 'Say what you need below. An agent wakes up, heads to the project building and gets to work where you can watch.'));
          starters(empty);
          wrap.append(empty);
        }
        listInto(wrap);
      }
    }
    body.append(wrap);
  }
  /** The list beside the open chat, in a window wide enough for both. */
  function renderSide() {
    if (!split) return;
    const y = side.scrollTop;
    side.replaceChildren();
    if (chat.loaded) listInto(side);
    side.scrollTop = y;
  }

  // ---------- customize: how the window looks ----------
  function renderCustom() {
    body.replaceChildren();
    const wrap = el('div', 'owc-custom');
    const pickOne = (label: string, note: string, act: string, choices: [string, string][], now: string) => {
      const row = el('div', 'owc-setting');
      row.append(el('span', 'owc-setting-name', label));
      const group = el('div', 'owc-seg');
      group.setAttribute('role', 'radiogroup');
      group.setAttribute('aria-label', label);
      for (const [id, text] of choices) {
        const b = el('button', '', text);
        b.type = 'button';
        b.dataset.act = act;
        b.dataset.v = id;
        b.setAttribute('role', 'radio');
        b.setAttribute('aria-checked', String(id === now));
        group.append(b);
      }
      row.append(group, el('small', '', note));
      return row;
    };
    const set = el('div', 'owc-settings');
    set.append(
      pickOne('Color', 'White to start with. Dark suits a night in the city.', 'set-theme', [['light', 'Light'], ['dark', 'Dark']], prefs.chatTheme === 'dark' ? 'dark' : 'light'),
      pickOne('See-through', GLASS[glass][1], 'set-glass', (Object.keys(GLASS) as Glass[]).map((k): [string, string] => [k, GLASS[k][0]]), glass),
      pickOne('City', LOOKS[prefs.look][1], 'set-look', (Object.keys(LOOKS) as Prefs['look'][]).map((k): [string, string] => [k, LOOKS[k][0]]), prefs.look),
    );
    wrap.append(set, el('p', 'owc-quiet', phone() ? 'On a wider screen the window can be moved, sized and opened over the whole screen.' : 'Drag the top of the window to move it, and its bottom corner to size it. Double-click the top to fill the screen.'));
    if ((pos || size) && !phone()) { const back = el('button', 'owc-link', 'Put the window back'); back.type = 'button'; back.dataset.act = 'reset-window'; wrap.append(back); }
    if (hooks.openSettings) { const more = el('button', 'owc-link', 'More settings'); more.type = 'button'; more.dataset.act = 'all-settings'; wrap.append(more); }
    body.append(wrap);
  }

  // ---------- instructions: what every agent is told ----------
  function renderRules() {
    body.replaceChildren();
    const wrap = el('form', 'owc-rules');
    wrap.append(el('p', 'owc-quiet', 'What your agents should always know or do. It goes along with every message, to any model.'));
    const area = (name: string, label: string, value: string, hint: string) => {
      const box = el('label', 'owc-rule');
      box.append(el('span', '', label));
      const field = el('textarea', 'owc-rule-text');
      field.name = name;
      field.rows = 6;
      field.maxLength = 8000;
      field.value = value;
      field.placeholder = hint;
      box.append(field);
      return box;
    };
    wrap.append(area('all', 'In Every Chat', chat.instructions, 'Answer briefly. Ask before installing anything.'));
    const project = chat.project(rulesProject);
    if (project.id !== 'general') wrap.append(area('project', `Only In ${project.name}`, project.instructions ?? '', 'This project uses pnpm. Run the tests before you say it works.'));
    const row = el('div', 'owc-rule-save');
    const save = el('button', 'owc-send', 'Save');
    save.type = 'submit';
    row.append(save, el('span', 'owc-quiet', rulesSaved ? 'Saved. It applies from the next message.' : ''));
    wrap.append(row);
    body.append(wrap);
  }

  // ---------- add a project ----------
  function renderFolders() {
    body.replaceChildren();
    const wrap = el('div', 'owc-folders');
    wrap.append(el('p', 'owc-quiet', 'A project is a folder on this computer. Its agents read and work inside it, and it gets a building in the city.'));
    const form = el('form', 'owc-path');
    form.innerHTML = '<input type="text" name="dir" placeholder="Paste a folder path" aria-label="Folder path" autocomplete="off" spellcheck="false"><button type="submit" class="owc-send">Add</button>';
    wrap.append(form);
    const mine = chat.projects.filter((p) => p.dir);
    if (mine.length) {
      wrap.append(el('h3', '', 'In The City'));
      for (const p of mine) {
        const row = el('div', 'owc-folder');
        const words = el('span', 'owc-folder-main');
        words.append(el('b', '', p.name), el('small', '', short(p.dir)));
        const gone = el('button', 'owc-link', 'Remove');
        gone.type = 'button';
        gone.dataset.act = 'remove-project';
        gone.dataset.pid = p.id;
        row.append(words, gone);
        wrap.append(row);
      }
    }
    const rest = (folders ?? []).filter((f) => !f.added && !mine.some((p) => p.dir === f.dir));
    wrap.append(el('h3', '', 'On This Computer'));
    if (!folders) wrap.append(el('p', 'owc-quiet', 'Looking for project folders'));
    else if (!rest.length) wrap.append(el('p', 'owc-quiet', 'No other project folders were found in your home folder. Paste a path above.'));
    for (const f of rest) {
      const row = el('button', 'owc-folder pick');
      row.type = 'button';
      row.dataset.act = 'add-folder';
      row.dataset.dir = f.dir;
      const words = el('span', 'owc-folder-main');
      words.append(el('b', '', f.name), el('small', '', short(f.dir)));
      row.append(words);
      wrap.append(row);
    }
    body.append(wrap);
  }

  // ---------- one conversation ----------
  function bubble(text: string, pending = false) {
    const art = el('article', `owc-msg user${pending ? ' pending' : ''}`);
    art.append(el('div', 'owc-bubble', text));
    return art;
  }

  function partsInto(box: HTMLElement, m: ChatMessage, t: ChatThreadInfo | null, last: boolean) {
    box.replaceChildren();
    const parts = m.parts;
    for (let i = 0; i < parts.length; i++) {
      const part: ChatPart = parts[i];
      if (part.t === 'text') {
        const text = el('div', 'owc-text md');
        text.dataset.pi = String(i);
        text.innerHTML = renderMarkdown(part.text);
        box.append(text);
        continue;
      }
      // A run of steps reads as one quiet block; long runs fold down to the latest few.
      const first = i;
      const steps: Extract<ChatPart, { t: 'tool' }>[] = [];
      while (i < parts.length && parts[i].t === 'tool') steps.push(parts[i++] as Extract<ChatPart, { t: 'tool' }>);
      i--;
      const key = `${m.id}:${first}`;
      const block = el('div', 'owc-steps');
      const hide = steps.length > 4 && !expanded.has(key) ? steps.length - 3 : 0;
      if (hide) { const b = el('button', 'owc-link owc-more-steps', `${hide} earlier steps`); b.type = 'button'; b.dataset.act = 'steps'; b.dataset.key = key; block.append(b); }
      for (const s of steps.slice(hide)) block.append(el('div', `owc-step ${s.state}`, s.label));
      box.append(block);
    }
    const running = last && t?.status === 'running';
    if (running) {
      const live = el('div', 'owc-live');
      live.append(el('span', 'owc-dot'), el('span', 'owc-live-text', t.lastAction || 'Working'));
      live.querySelector<HTMLElement>('.owc-dot')!.dataset.s = 'working';
      box.append(live);
    }
    if (m.error) {
      const note = el('div', 'owc-note bad');
      note.append(el('span', '', m.error));
      if (last && !running) { const b = el('button', 'owc-link', 'Try again'); b.type = 'button'; b.dataset.act = 'retry'; note.append(b); }
      box.append(note);
    } else if (m.stopped) box.append(el('div', 'owc-note', 'Stopped'));
  }

  function messageEl(m: ChatMessage, t: ChatThreadInfo | null, last: boolean) {
    if (m.role === 'user') {
      const art = bubble(m.parts.map((p) => (p.t === 'text' ? p.text : '')).join('\n'));
      art.dataset.mid = m.id;
      return art;
    }
    const art = el('article', 'owc-msg bot');
    art.dataset.mid = m.id;
    const who = el('div', 'owc-who');
    // Which model answered (a chat can change model along the way).
    who.append(el('b', '', m.model ?? 'Agent'));
    const box = el('div', 'owc-parts');
    partsInto(box, m, t, last);
    art.append(who, box);
    // A finished answer can be taken along whole.
    if (m.parts.some((p) => p.t === 'text') && !(last && t?.status === 'running')) {
      const copy = el('button', 'owc-link owc-copy-reply', 'Copy');
      copy.type = 'button';
      copy.dataset.act = 'copy-reply';
      copy.dataset.mid = m.id;
      art.append(copy);
    }
    return art;
  }

  /** Messages sent while the agent was still busy: they go next, in order. */
  function queuedEls(t: ChatThreadInfo | null) {
    return (t?.queue ?? []).map((q) => {
      const art = bubble(q.text, true);
      art.classList.add('queued');
      const note = el('div', 'owc-note');
      note.append(el('span', '', 'Waiting for this reply to finish'));
      const back = el('button', 'owc-link', 'Remove');
      back.type = 'button';
      back.dataset.act = 'unqueue';
      back.dataset.qid = q.id;
      note.append(back);
      art.append(note);
      return art;
    });
  }

  const nearEnd = () => body.scrollHeight - body.scrollTop - body.clientHeight < 80;
  const toEnd = () => { body.scrollTop = body.scrollHeight; };

  function renderThread() {
    body.replaceChildren();
    const list = el('div', 'owc-msgs');
    const t = current();
    const msgs = threadId ? chat.messages(threadId) : null;
    if (starting) {
      list.append(bubble(starting.text, true));
      const live = el('div', 'owc-live');
      const dot = el('span', 'owc-dot');
      dot.dataset.s = 'working';
      live.append(dot, el('span', 'owc-live-text', 'Waking an agent'));
      list.append(live);
    } else if (!threadId) {
      // The Chairman before his first message.
      const empty = el('div', 'owc-empty');
      empty.append(el('h3', '', 'The Chairman'), el('p', '', 'The master agent. He needs no project, knows what every other chat is doing, and hears what you type into the small bar.'));
      for (const text of STARTERS) { const b = el('button', 'owc-starter', text); b.type = 'button'; b.dataset.act = 'starter'; empty.append(b); }
      list.append(empty);
    } else if (!msgs) {
      list.append(el('p', 'owc-quiet', 'Opening the chat'));
    } else {
      msgs.forEach((m, i) => list.append(messageEl(m, t, i === msgs.length - 1)));
      list.append(...queuedEls(t));
      if (sending) list.append(bubble(sending, true));
    }
    body.append(list);
    toEnd();
  }

  /** Redraw one reply in place (a step started or finished, the reply ended). */
  function refreshMessage(messageId: string) {
    const msgs = threadId ? chat.messages(threadId) : null;
    const list = body.querySelector<HTMLElement>('.owc-msgs');
    if (!msgs || !list) return;
    const i = msgs.findIndex((m) => m.id === messageId);
    if (i < 0) return;
    const stick = nearEnd();
    const fresh = messageEl(msgs[i], current(), i === msgs.length - 1);
    const old = list.querySelector<HTMLElement>(`[data-mid="${CSS.escape(messageId)}"]`);
    if (old) old.replaceWith(fresh);
    else {
      list.querySelector('.owc-quiet')?.remove();
      list.querySelectorAll('.pending, [data-act="retry"]').forEach((n) => n.remove());
      list.append(fresh, ...queuedEls(current()));
    }
    if (stick || msgs[i].role === 'user') toEnd();
  }

  // Streamed words land many times a second: draw each changed paragraph once per frame.
  const dirty = new Set<string>();
  let frame = 0;
  function streamed(messageId: string, index: number) {
    dirty.add(`${messageId}\n${index}`);
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      const msgs = threadId ? chat.messages(threadId) : null;
      const stick = nearEnd();
      for (const key of dirty) {
        const [mid, pi] = key.split('\n');
        const part = msgs?.find((m) => m.id === mid)?.parts[Number(pi)];
        const node = body.querySelector<HTMLElement>(`[data-mid="${CSS.escape(mid)}"] [data-pi="${pi}"]`);
        if (part?.t === 'text' && node) node.innerHTML = renderMarkdown(part.text);
        else if (part) refreshMessage(mid);
      }
      dirty.clear();
      if (stick) toEnd();
    });
  }

  // ---------- the box you type in ----------
  function pickedModel() {
    const t = view === 'thread' ? current() : null;
    return chat.model(t ? t.model : draftModel);
  }
  /** What is set on the picked model: the thread's own, or what you last used with that model. */
  function pickedOptions(): ChatOptions {
    const t = view === 'thread' ? current() : null;
    const model = pickedModel();
    return t ? t.options : (model && modelOptions[model.id]) || {};
  }
  const pickedMode = (): ChatMode => { const t = view === 'thread' ? current() : null; return t ? t.mode : draftMode; };
  /** Everything a message is sent with. */
  function how(): SendWith {
    const t = view === 'thread' ? current() : null;
    return { model: pickedModel()?.id ?? null, access: t ? t.access : draftAccess, mode: pickedMode(), options: pickedOptions() };
  }
  /** Change a setting of the picked model, here and as the start for the next chat with it. */
  function setOptions(next: ChatOptions) {
    const t = view === 'thread' ? current() : null;
    const model = pickedModel();
    if (!model) return;
    modelOptions[model.id] = next;
    remember();
    if (t) void chat.patch(t.id, { options: next }).then(() => { renderTools(); renderPop(); }, () => null);
    renderTools();
    renderPop();
  }
  function filesFor() {
    const t = view === 'thread' ? current() : null;
    const project = chat.project(t ? t.projectId : view === 'thread' && asDefault ? 'general' : projectId);
    return !!project.dir && !project.missing && !!pickedModel()?.agent;
  }

  function renderTools() {
    tools.replaceChildren();
    const t = view === 'thread' ? current() : null;
    // Each setting is the word it is set to, on one quiet line inside the box, and opens its choices.
    const pick = (label: string, value: string, act: string) => {
      const b = el('button', 'owc-pick', value);
      b.type = 'button';
      b.dataset.act = act;
      b.title = label;
      b.setAttribute('aria-label', `${label}: ${value}`);
      b.setAttribute('aria-haspopup', 'listbox');
      return b;
    };
    const hidden = view === 'folders' || view === 'rules' || view === 'custom';
    foot.hidden = hidden;
    if (hidden) return;
    const picks = el('div', 'owc-picks');
    if (view === 'home') picks.append(pick('Project', chat.project(projectId).name, 'pick-project'));
    const model = pickedModel();
    picks.append(pick('Model', modelWords(model, pickedOptions()), 'pick-model'));
    const mode = pickedMode();
    if (model?.agent) picks.append(pick('Mode', mode === 'plan' ? 'Plan' : 'Work', 'pick-mode'));
    if (filesFor() && mode !== 'plan') picks.append(pick('Access', ACCESS[t ? t.access : draftAccess][0], 'pick-access'));
    if (speakBox) picks.append(speakBox);
    tools.append(picks);
    // While the agent works: an empty box offers Stop, a written message can wait its turn.
    const running = t?.status === 'running' || !!starting;
    const typed = !!input.value.trim();
    const queueing = running && typed && !starting;
    if (queueing) { const stop = el('button', 'owc-link', 'Stop'); stop.type = 'button'; stop.dataset.act = 'stop'; tools.append(stop); }
    const send = el('button', `owc-send${running && !queueing ? ' stop' : ''}`, queueing ? 'Queue' : running ? 'Stop' : 'Send');
    send.type = 'button';
    send.dataset.act = queueing ? 'send' : running ? 'stop' : 'send';
    if (starting) send.disabled = true;
    tools.append(send);
    tools.dataset.state = queueing ? 'queue' : running ? 'run' : 'idle';
    boxAsks = view === 'home' ? `New chat in ${chat.project(projectId).name}` : t ? (running ? 'Add a message' : 'Reply') : asDefault ? 'Ask anything' : 'Message';
    if (!root.classList.contains('hearing')) input.placeholder = boxAsks;
    problemEl.hidden = !problem;
    problemEl.textContent = problem ?? '';
  }

  function grow() {
    input.style.height = 'auto';
    input.style.height = `${Math.min(mode === 'full' ? 260 : 190, input.scrollHeight)}px`;
  }
  function loadDraft() {
    input.value = drafts.get(draftKey()) ?? '';
    grow();
  }

  // ---------- small menus ----------
  function option(text: string, act: string, data: Record<string, string>, checked: boolean, sub?: string) {
    const b = el('button', 'owc-opt');
    b.type = 'button';
    b.dataset.act = act;
    Object.assign(b.dataset, data);
    b.setAttribute('role', 'option');
    b.setAttribute('aria-selected', String(checked));
    const words = el('span', '');
    words.append(document.createTextNode(text));
    if (sub) words.append(el('small', '', sub));
    b.append(words);
    return b;
  }

  function renderPop() {
    popEl.hidden = !pop;
    popEl.replaceChildren();
    const top = pop === 'more' || pop === 'menu' || pop === 'delete';
    popEl.className = `owc-pop${top ? ' top' : ''}`;
    // The window is only as tall as what is in it: a menu gets the room it needs while it is open.
    panel.dataset.pop = pop ? (top ? 'top' : 'low') : '';
    if (!pop) return;
    const t = view === 'thread' ? current() : null;
    if (pop === 'model') {
      if (!chat.models.length) popEl.append(el('p', 'owc-quiet', chat.setupHint ?? 'No model is connected yet.'));
      const picked = pickedModel();
      const chosen = picked?.id;
      const set = pickedOptions();
      // What can be set on the model you have: how hard it thinks, and the faster tier.
      if (picked?.settings.length) {
        const box = el('div', 'owc-settings');
        for (const setting of picked.settings) {
          const row = el('div', 'owc-setting');
          row.append(el('span', 'owc-setting-name', setting.label));
          if (setting.choices) {
            const seg = el('div', 'owc-seg');
            seg.setAttribute('role', 'radiogroup');
            seg.setAttribute('aria-label', setting.label);
            const now = set.effort ?? setting.fallback ?? '';
            for (const c of setting.choices) {
              const b = el('button', '', c.label);
              b.type = 'button';
              b.dataset.act = 'set-effort';
              b.dataset.v = c.id;
              b.setAttribute('role', 'radio');
              b.setAttribute('aria-checked', String(c.id === now));
              seg.append(b);
            }
            row.append(seg);
          } else {
            const b = el('button', 'owc-switch', set.fast ? 'On' : 'Off');
            b.type = 'button';
            b.dataset.act = 'set-fast';
            b.setAttribute('role', 'switch');
            b.setAttribute('aria-checked', String(!!set.fast));
            b.setAttribute('aria-label', setting.label);
            row.append(b);
            if (setting.note) row.append(el('small', '', setting.note));
          }
          box.append(row);
        }
        popEl.append(box);
      }
      if (chat.models.length > 9) {
        const find = el('input', 'owc-filter');
        find.type = 'text';
        find.placeholder = 'Find a model';
        find.value = modelFilter;
        find.setAttribute('aria-label', 'Find a model');
        find.autocomplete = 'off';
        find.spellcheck = false;
        popEl.append(find);
      }
      const list = el('div', 'owc-models');
      const want = modelFilter.trim().toLowerCase();
      let group = '';
      for (const m of chat.models) {
        if (want && !`${m.group} ${m.label} ${m.model}`.toLowerCase().includes(want)) continue;
        if (m.group !== group) { group = m.group; list.append(el('h5', '', group)); }
        list.append(option(m.label, 'set-model', { id: m.id }, m.id === chosen, m.agent ? undefined : 'Talks only, no files'));
      }
      if (want && !list.childElementCount) list.append(el('p', 'owc-quiet', 'No model by that name.'));
      popEl.append(list);
      if (hooks.openSettings) { const add = option('Connect another model', 'settings', {}, false); add.classList.add('quiet'); popEl.append(add); }
    } else if (pop === 'mode') {
      const chosen = pickedMode();
      for (const key of ['work', 'plan'] as ChatMode[]) popEl.append(option(MODE[key][0], 'set-mode', { v: key }, key === chosen, MODE[key][1]));
    } else if (pop === 'access') {
      const chosen = t ? t.access : draftAccess;
      for (const key of ['read', 'edit', 'full'] as ChatAccess[]) popEl.append(option(ACCESS[key][0], 'set-access', { v: key }, key === chosen, ACCESS[key][1]));
    } else if (pop === 'project') {
      for (const p of chat.projects) popEl.append(option(p.name, 'set-project', { pid: p.id }, p.id === projectId, p.dir ? short(p.dir) : 'No folder, just talk'));
      popEl.append(option('Add a project folder', 'folders', {}, false));
    } else if (pop === 'menu') {
      const waiting = hooks.inboxCount?.() ?? 0;
      popEl.append(option(chat.instructions || chat.project(projectId).instructions ? 'Instructions' : 'Add instructions', 'rules', {}, false), option('Customize', 'custom', {}, false), option('Connect a model', 'settings', {}, false));
      // With something waiting the inbox is at the top of the list already.
      if (hooks.openInbox && !waiting) popEl.append(option('Inbox', 'inbox', {}, false));
      if (hooks.showResidents) popEl.append(option('Residents', 'residents', {}, false));
      popEl.append(option('Settings', 'all-settings', {}, false));
    } else if (pop === 'more') {
      const chair = !!t && t.id === defaultId;
      if (chair && hooks.visitMaster) popEl.append(option('Visit the Chairman', 'visit-master', {}, false, 'Stand before his desk'));
      else if (hooks.watch) popEl.append(option('Watch in the city', 'watch', {}, false));
      // The Chairman's chat is the one the bar talks to: any chat can take that place, and it can be started over.
      popEl.append(option('Rename', 'rename', {}, false), chair ? option('Start over with the Chairman', 'fresh-default', {}, false, 'This chat stays in the list') : option('Make this the Chairman\'s chat', 'make-default', {}, false, 'The bar talks to it'));
      popEl.append(option('Instructions', 'rules', {}, false), option('Customize', 'custom', {}, false), option('Delete chat', 'delete', {}, false));
    } else if (pop === 'delete') {
      popEl.append(el('p', 'owc-quiet', 'Delete this chat for good? The project folder is not touched.'));
      const yes = option('Delete chat', 'delete-yes', {}, false);
      yes.classList.add('bad');
      popEl.append(yes, option('Keep it', 'pop-close', {}, false));
    }
    if (!popEl.classList.contains('top')) popEl.style.bottom = `${foot.offsetHeight + 6}px`;
    else popEl.style.bottom = '';
  }
  const setPop = (next: Pop) => { pop = pop === next ? null : next; modelFilter = ''; renderPop(); };

  // ---------- putting it together ----------
  function renderBody() {
    if (view === 'home') renderHome();
    else if (view === 'folders') renderFolders();
    else if (view === 'rules') renderRules();
    else if (view === 'custom') renderCustom();
    else renderThread();
  }
  function render() {
    renderBar();
    if (!open) return;
    panel.dataset.view = view;
    renderHead();
    renderSide();
    renderBody();
    renderTools();
    renderPop();
  }

  /** Go to a page of the window. `fresh`: a thread page with no thread yet is the Chairman's chat about to start. */
  function show(next: View, id: string | null = threadId, fresh = false) {
    drafts.set(draftKey(), input.value);
    view = next;
    asDefault = next === 'thread' && !id && fresh;
    pop = null;
    renaming = false;
    problem = null;
    sending = null;
    if (next === 'thread') {
      threadId = id;
      if (id && !chat.messages(id)) void chat.read(id).catch((e: Error) => { problem = e.message; renderTools(); });
      const t = current();
      if (t?.unread && t.status !== 'running') void chat.patch(t.id, { read: true }).catch(() => null);
    }
    if (next === 'folders') {
      folders = null;
      void chat.folders().then((list) => { folders = list; if (view === 'folders') renderFolders(); }, () => { folders = []; if (view === 'folders') renderFolders(); });
    }
    if (next !== 'rules') rulesSaved = false;
    remember();
    render();
    loadDraft();
    if (open && next !== 'folders' && next !== 'rules' && next !== 'custom') input.focus({ preventScroll: true });
  }

  /** Put the window away as the bar, open it as a window, or open it over the whole screen. */
  function setMode(next: Mode, focus = true) {
    if (next === 'full' && phone()) next = 'win';
    if (next === mode) { if (open && focus) input.focus({ preventScroll: true }); return; }
    const was = open;
    mode = next;
    open = mode !== 'min';
    if (mode !== 'min') lastMode = mode;
    root.classList.toggle('open', open);
    root.classList.toggle('full', mode === 'full');
    document.body.classList.toggle('chat-open', open);
    bar.hidden = open;
    slot.hidden = open;
    keyEl.setAttribute('aria-expanded', String(open));
    panel.hidden = !open;
    place();
    measure();
    remember();
    if (open && !was) {
      hooks.freeCursor();
      if (!chat.loaded) void chat.refresh();
      // Come back to the chat you were in, unless it's gone.
      if (view === 'thread' && !current() && !starting && !asDefault) view = 'home';
      show(view, threadId, asDefault);
      if (!focus) input.blur();
    } else if (open) {
      // Between a window and the whole screen: the same page, drawn for the room it has now.
      render();
      grow();
      if (view === 'thread') toEnd();
      // The keys (Escape back out of the whole screen) go where the cursor is: keep it in the window.
      if (focus && !foot.hidden) input.focus({ preventScroll: true });
    } else {
      drafts.set(draftKey(), input.value);
      pop = null;
      input.blur();
      renderBar();
    }
  }
  const setOpen = (on: boolean, focus = true) => setMode(on ? lastMode : 'min', focus);

  /** The bar: what is typed there goes to the Chairman, and the window opens on his chat. */
  function quickSend() {
    const text = quick.value.trim();
    quick.value = '';
    quick.blur();
    tell(text);
  }
  function tell(text: string) {
    if (!text) { setOpen(true); return; }
    // Before the chats have loaded there is no telling which one is the default: the words wait in the box.
    if (!chat.loaded) { setOpen(true); input.value = text; grow(); return; }
    const first = defaultId ? chat.thread(defaultId) : null;
    setOpen(true);
    if (first) show('thread', first.id); else show('thread', null, true);
    void send(text);
  }

  async function send(text = input.value.trim()) {
    if (!text || starting) return;
    problem = null;
    const model = pickedModel();
    if (!model) { problem = chat.setupHint ?? 'No model is connected yet. Add one in Settings.'; renderTools(); return; }
    if (view === 'thread' && threadId) {
      const t = current();
      if (!t) return;
      const id = threadId;
      // While the agent is busy the message joins the queue (the thread shows it waiting); otherwise it goes now.
      const queued = t.status === 'running';
      if (!queued) sending = text;
      input.value = '';
      drafts.delete(id);
      grow();
      if (!queued) renderThread();
      try {
        await chat.send(id, text, { ...how(), chair: id === defaultId });
      } catch (e) {
        if (threadId === id && view === 'thread') { input.value = text; grow(); problem = (e as Error).message; }
      }
      sending = null;
      if (threadId === id && view === 'thread') { renderThread(); renderTools(); }
      return;
    }
    // A new chat: show it at once. The Chairman's first message starts his chat, in no project.
    const first = view === 'thread' && !threadId && asDefault;
    const pid = first ? 'general' : projectId;
    starting = { text };
    input.value = '';
    drafts.delete(first ? 'new:default' : `new:${pid}`);
    grow();
    view = 'thread';
    threadId = null;
    render();
    try {
      const t = await chat.create(pid, text, { ...how(), chair: first });
      starting = null;
      if (first) { defaultId = t.id; remember(); }
      if (view === 'thread' && threadId === null) { asDefault = false; threadId = t.id; remember(); render(); input.focus({ preventScroll: true }); }
      else if (first) renderSide();
    } catch (e) {
      starting = null;
      if (view === 'thread' && threadId === null) {
        view = first ? 'thread' : 'home';
        render();
        input.value = text;
        grow();
        problem = (e as Error).message;
        renderTools();
      }
    }
  }

  // ---------- clicks ----------
  root.addEventListener('click', (ev) => {
    const target = ev.target as HTMLElement;
    const copy = target.closest<HTMLElement>('.owc-copy');
    if (copy) {
      const code = copy.closest('.code')?.querySelector('pre')?.textContent ?? '';
      void navigator.clipboard?.writeText(code).then(() => { copy.textContent = 'Copied'; setTimeout(() => { copy.textContent = 'Copy'; }, 1400); }, () => { copy.textContent = 'Could not copy'; });
      return;
    }
    // The click that ends a drag is the drag's, not a press on what the pointer landed on.
    if (performance.now() - draggedAt < 300) return;
    const hit = target.closest<HTMLElement>('[data-act]');
    // Anywhere in the box is the box.
    if (!hit && target.closest('.owc-compose')) input.focus({ preventScroll: true });
    if (!hit && target.closest('.owc-bar')) quick.focus({ preventScroll: true });
    if (!hit) { if (pop && !target.closest('.owc-pop')) setPop(null); return; }
    const t = current();
    switch (hit.dataset.act) {
      case 'bar': setOpen(true); break;
      case 'list': setOpen(true); show('home'); break;
      case 'close': case 'min': setOpen(false); break;
      case 'full': setMode(mode === 'full' ? 'win' : 'full'); break;
      case 'default': show('thread', null, true); break;
      case 'fold': {
        const id = hit.dataset.pid!;
        if (closed.has(id)) closed.delete(id); else closed.add(id);
        remember();
        if (split) renderSide();
        else if (view === 'home') { const y = body.scrollTop; renderHome(); body.scrollTop = y; }
        break;
      }
      case 'custom': show('custom'); break;
      case 'set-theme': setPref('chatTheme', hit.dataset.v === 'dark' ? 'dark' : 'light'); break;
      case 'set-look': if (hit.dataset.v! in LOOKS) setPref('look', hit.dataset.v as Prefs['look']); break;
      case 'set-glass': glass = hit.dataset.v === 'solid' || hit.dataset.v === 'clear' ? hit.dataset.v : 'glass'; theme(); remember(); renderCustom(); break;
      case 'reset-window': pos = null; size = null; place(); remember(); if (measure()) render(); else renderCustom(); break;
      case 'make-default': if (t) { defaultId = t.id; remember(); pop = null; render(); } break;
      case 'fresh-default': defaultId = null; remember(); pop = null; show('thread', null, true); break;
      case 'home': show('home'); break;
      case 'reload': void chat.refresh(); break;
      case 'settings': if (pop) setPop(null); hooks.openSettings?.('agents'); break;
      case 'all-settings': if (pop) setPop(null); hooks.openSettings?.(); break;
      case 'inbox': if (pop) setPop(null); hooks.openInbox?.(); break;
      case 'residents': if (pop) setPop(null); hooks.showResidents?.(); break;
      case 'thread': show('thread', hit.dataset.id!); break;
      case 'new': projectId = hit.dataset.pid!; show('home'); break;
      case 'starter': input.value = hit.textContent ?? ''; grow(); input.focus(); break;
      case 'folders': show('folders'); break;
      case 'add-folder': void addFolder(hit.dataset.dir!); break;
      case 'remove-project': void chat.removeProject(hit.dataset.pid!).then(() => { if (projectId === hit.dataset.pid) projectId = 'general'; if (view === 'folders') renderFolders(); }, (e: Error) => { problem = e.message; }); break;
      case 'pick-model': setPop('model'); break;
      case 'pick-mode': setPop('mode'); break;
      case 'pick-access': setPop('access'); break;
      case 'pick-project': setPop('project'); break;
      case 'more': setPop('more'); break;
      case 'menu': setPop('menu'); break;
      case 'pop-close': setPop(null); break;
      case 'set-model': {
        const id = hit.dataset.id!;
        // A model comes with the settings you last gave it.
        if (view === 'thread' && t) void chat.patch(t.id, { model: id, options: modelOptions[id] ?? {} }).then(() => { renderTools(); renderPop(); }, () => null);
        draftModel = id;
        remember();
        // Stay open when there is something to set on it (its effort, the fast tier).
        if (chat.model(id)?.settings.length) { modelFilter = ''; renderPop(); } else setPop(null);
        renderTools();
        if (!pop) input.focus();
        break;
      }
      case 'set-effort': setOptions({ ...pickedOptions(), effort: hit.dataset.v! }); break;
      case 'set-fast': { const next = { ...pickedOptions() }; if (next.fast) delete next.fast; else next.fast = true; setOptions(next); break; }
      case 'set-mode':
        if (view === 'thread' && t) void chat.patch(t.id, { mode: hit.dataset.v as ChatMode }).then(renderTools, () => null);
        else draftMode = hit.dataset.v as ChatMode;
        remember();
        setPop(null);
        renderTools();
        input.focus();
        break;
      case 'rules': rulesProject = view === 'thread' && t ? t.projectId : projectId; show('rules'); break;
      case 'unqueue': if (t) void chat.unqueue(t.id, hit.dataset.qid!).catch(() => null); break;
      case 'copy-reply': {
        const m = (threadId ? chat.messages(threadId) : null)?.find((x) => x.id === hit.dataset.mid);
        const text = m?.parts.map((part) => (part.t === 'text' ? part.text : '')).filter(Boolean).join('\n\n') ?? '';
        void navigator.clipboard?.writeText(text).then(() => { hit.textContent = 'Copied'; setTimeout(() => { hit.textContent = 'Copy'; }, 1400); }, () => { hit.textContent = 'Could not copy'; });
        break;
      }
      case 'set-access':
        if (view === 'thread' && t) void chat.patch(t.id, { access: hit.dataset.v as ChatAccess }).then(renderTools, () => null);
        else draftAccess = hit.dataset.v as ChatAccess;
        remember();
        setPop(null);
        renderTools();
        input.focus();
        break;
      case 'set-project': projectId = hit.dataset.pid!; remember(); setPop(null); render(); input.focus(); break;
      case 'send': void send(); break;
      case 'stop':
        if (t) {
          // Stopping drops what was waiting too: hand those words back rather than lose them.
          const waiting = t.queue.map((q) => q.text).join('\n\n');
          if (waiting && !input.value.trim()) { input.value = waiting; grow(); }
          void chat.stop(t.id).catch(() => null);
        }
        break;
      case 'retry': {
        const msgs = threadId ? chat.messages(threadId) : null;
        const asked = [...(msgs ?? [])].reverse().find((m) => m.role === 'user');
        if (asked) void send(asked.parts.map((p) => (p.t === 'text' ? p.text : '')).join('\n'));
        break;
      }
      case 'steps': expanded.add(hit.dataset.key!); refreshMessage(hit.dataset.key!.split(':')[0]); break;
      case 'watch': setPop(null); if (t) hooks.watch?.(t.id); break;
      case 'visit-master': if (pop) setPop(null); hooks.visitMaster?.(); break;
      case 'rename': pop = null; renaming = true; renderHead(); renderPop(); break;
      case 'delete': pop = 'delete'; renderPop(); break;
      case 'delete-yes': if (t) { const id = t.id; void chat.remove(id).catch((e: Error) => { problem = e.message; renderTools(); }); } break;
      default: break;
    }
  });

  async function addFolder(dir: string) {
    try {
      const p = await chat.addProject(dir);
      projectId = p.id;
      show('home');
    } catch (e) {
      const field = body.querySelector<HTMLInputElement>('.owc-path input');
      const note = body.querySelector<HTMLElement>('.owc-folders > .owc-quiet');
      if (note) { note.textContent = (e as Error).message; note.classList.add('bad'); }
      field?.focus();
    }
  }
  root.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const form = ev.target as HTMLFormElement;
    if (form.classList.contains('owc-rules')) {
      const all = form.querySelector<HTMLTextAreaElement>('textarea[name="all"]'), mine = form.querySelector<HTMLTextAreaElement>('textarea[name="project"]');
      const saves = [chat.saveInstructions(all?.value ?? '')];
      if (mine) saves.push(chat.saveProjectInstructions(rulesProject, mine.value));
      void Promise.all(saves).then(() => { rulesSaved = true; if (view === 'rules') renderRules(); }, (e: Error) => {
        const note = form.querySelector<HTMLElement>('.owc-rule-save .owc-quiet');
        if (note) { note.textContent = e.message; note.classList.add('bad'); }
      });
      return;
    }
    const field = form.querySelector<HTMLInputElement>('input[name="dir"]');
    if (field?.value.trim()) void addFolder(field.value.trim());
  });
  root.addEventListener('input', (ev) => {
    const field = ev.target as HTMLInputElement;
    if (!field.classList?.contains('owc-filter')) return;
    modelFilter = field.value;
    renderPop();
    const again = popEl.querySelector<HTMLInputElement>('.owc-filter');
    again?.focus();
    again?.setSelectionRange(modelFilter.length, modelFilter.length);
  });

  // ---------- keys ----------
  input.addEventListener('input', () => {
    grow();
    if (problem) problem = null;
    // While an agent works the button follows the box: Stop when it is empty, Queue once there are words.
    const want = current()?.status === 'running' && view === 'thread' ? (input.value.trim() ? 'queue' : 'run') : 'idle';
    if (problemEl.textContent || tools.dataset.state !== want) renderTools();
  });
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); void send(); }
  });
  quick.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && !ev.isComposing) { ev.preventDefault(); quickSend(); }
    else if (ev.key === 'Escape') { ev.stopPropagation(); quick.blur(); }
  });
  root.addEventListener('keydown', (ev) => {
    const field = ev.target as HTMLElement;
    if (field === quick) return;
    if (field.classList.contains('owc-rename')) {
      if (ev.key === 'Enter') {
        const t = current(), title = (field as HTMLInputElement).value.trim();
        renaming = false;
        if (t && title && title !== t.title) void chat.patch(t.id, { title }).catch(() => null);
        renderHead();
        input.focus();
      } else if (ev.key === 'Escape') { ev.stopPropagation(); renaming = false; renderHead(); input.focus(); }
      return;
    }
    if (ev.key !== 'Escape') return;
    // A panel opened from here (Inbox, Settings) sits on top: Escape is its to take.
    if (hooks.panelOpen?.()) return;
    ev.stopPropagation();
    if (pop) setPop(null);
    else if (view === 'rules' || view === 'custom') show('home');
    else if (mode === 'full') setMode('win');
    else setOpen(false);
  });
  root.addEventListener('focusout', (ev) => {
    if (renaming && (ev.target as HTMLElement).classList.contains('owc-rename')) { renaming = false; renderHead(); }
  });
  // The wheel belongs to the chat while the cursor is over it (the world zooms otherwise).
  root.addEventListener('wheel', (ev) => ev.stopPropagation(), { passive: true });

  // ---------- moving and sizing the window ----------
  let drag: { id: number; kind: 'move' | 'size'; x: number; y: number; r: number; t: number; w: number; h: number; left: number; moved: boolean } | null = null;
  let draggedAt = 0;
  root.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0 || phone() || mode === 'full') return;
    const target = ev.target as HTMLElement;
    const sizing = !!target.closest('.owc-size');
    // The window moves by its top (not by its buttons). The bar is small and nearly all buttons and box, so it
    // moves from anywhere on it, except from words being typed; a press that does not travel is still a click.
    const typing = target === quick && (!!quick.value || document.activeElement === quick);
    const grip = sizing || (!!target.closest('.owc-bar') && !typing) || (!!target.closest('.owc-head') && !target.closest('button, a, input'));
    if (!grip) return;
    const rect = root.getBoundingClientRect();
    drag = { id: ev.pointerId, kind: sizing ? 'size' : 'move', x: ev.clientX, y: ev.clientY, r: window.innerWidth - rect.right, t: rect.top, w: rect.width, h: panel.getBoundingClientRect().height, left: rect.left, moved: false };
  });
  window.addEventListener('pointermove', (ev) => {
    if (!drag || ev.pointerId !== drag.id) return;
    const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < 5) return;
      drag.moved = true;
      root.classList.add('dragging');
      if (pop) setPop(null);
      window.getSelection()?.removeAllRanges();
    }
    const vw = window.innerWidth, vh = window.innerHeight;
    if (drag.kind === 'move') pos = { r: drag.r - dx, t: drag.t + dy };
    else {
      // The corner follows the pointer; the top left corner stays where it is.
      const right = Math.min(vw - 8, Math.max(drag.left + MIN_W, drag.left + drag.w + dx));
      pos = { r: vw - right, t: drag.t };
      size = { w: right - drag.left, h: Math.min(vh - drag.t - 8, Math.max(MIN_H, drag.h + dy)) };
    }
    place();
  });
  const drop = (ev: PointerEvent) => {
    if (!drag || ev.pointerId !== drag.id) return;
    const moved = drag.moved;
    drag = null;
    if (!moved) return;
    root.classList.remove('dragging');
    draggedAt = performance.now();
    // Keep where the screen let it go, not where the hand asked for.
    const rect = root.getBoundingClientRect();
    pos = { r: Math.round(window.innerWidth - rect.right), t: Math.round(rect.top) };
    place();
    remember();
    if (open && view === 'custom') renderCustom();
  };
  window.addEventListener('pointerup', drop);
  window.addEventListener('pointercancel', drop);
  // The top of the window, twice: over the whole screen, and back.
  head.addEventListener('dblclick', (ev) => {
    if (phone() || (ev.target as HTMLElement).closest('button, input')) return;
    setMode(mode === 'full' ? 'win' : 'full');
  });
  window.addEventListener('resize', () => { place(); if (measure() && open) render(); });
  new ResizeObserver(() => { if (measure() && open) render(); }).observe(panel);

  // Back in front of an open chat: what landed while you were away is read now.
  const backInFront = () => {
    if (away() || !open || view !== 'thread') return;
    const t = current();
    if (t?.unread && t.status !== 'running') void chat.patch(t.id, { read: true }).catch(() => null);
  };
  window.addEventListener('focus', backInFront);
  document.addEventListener('visibilitychange', backInFront);

  // ---------- staying in step with the server ----------
  chat.on((e: ChatEvent) => {
    if (e.kind === 'removed') {
      if (defaultId === e.id) { defaultId = null; remember(); }
      if (threadId === e.id) { threadId = null; if (view === 'thread') view = 'home'; remember(); }
      render();
      return;
    }
    renderBar();
    if (!open) return;
    if (e.kind === 'state') { if (view === 'rules') { renderBar(); return; } render(); return; }
    if (e.kind === 'thread') {
      renderSide();
      if (view === 'home') { const y = body.scrollTop; renderHome(); body.scrollTop = y; return; }
      if (view !== 'thread' || e.id !== threadId) return;
      const t = current();
      renderHead();
      renderTools();
      const msgs = chat.messages(e.id);
      const waited = (x: ChatThreadInfo | null | undefined) => (x?.queue ?? []).map((q) => q.id).join();
      if (waited(e.was) !== waited(t)) { const stick = nearEnd(), y = body.scrollTop; renderThread(); if (!stick) body.scrollTop = y; }
      else if (msgs?.length && e.was?.status !== t?.status) refreshMessage(msgs[msgs.length - 1].id);
      else { const live = body.querySelector('.owc-live-text'); if (live && t) live.textContent = t.lastAction || 'Working'; }
      // Read as it arrives: a reply that lands while you're looking at it is not "new". One that lands while
      // OpenWorld is in the background is: it stays new until you are back in front of it.
      if (t?.unread && t.status !== 'running' && !away()) void chat.patch(t.id, { read: true }).catch(() => null);
      return;
    }
    if (view !== 'thread' || e.threadId !== threadId) return;
    if (e.kind === 'delta') { streamed(e.messageId, e.index); return; }
    if (e.kind === 'message' && !e.messageId) { renderThread(); return; }
    if (e.kind === 'message') {
      const m = chat.messages(e.threadId)?.find((x) => x.id === e.messageId);
      if (m?.role === 'user') sending = null;
    }
    refreshMessage(e.messageId);
  });

  // What an agent is up to in the city changes without any message from the server.
  setInterval(() => {
    renderBar();
    if (!open) return;
    for (const node of panel.querySelectorAll<HTMLElement>('[data-sub]')) { const t = chat.thread(node.dataset.sub!); if (t) { const s = statusOf(t); node.textContent = s.text; node.dataset.tone = s.tone; } }
    if (view === 'thread' && !renaming) { const t = current(), sub = head.querySelector('.owc-head-sub'); if (t && sub) sub.textContent = headLine(t); }
  }, 1000);

  void chat.start();
  place();
  render();

  return {
    slot,
    get isOpen() { return open; },
    open(id) {
      if (id && chat.thread(id)) { view = 'thread'; threadId = id; asDefault = false; }
      setOpen(true);
      if (id && chat.thread(id)) show('thread', id);
    },
    close: () => setOpen(false),
    summon() {
      // Wait a beat: the key that asked for the chat must not be typed into it.
      setTimeout(() => setOpen(true), 0);
    },
    openProject(id) {
      if (chat.projects.some((p) => p.id === id)) projectId = id;
      setOpen(true);
      show('home', null);
    },
    openMaster() {
      const first = defaultId ? chat.thread(defaultId) : null;
      setOpen(true);
      if (first) show('thread', first.id); else show('thread', null, true);
    },
    tellMaster: (text) => tell(text.trim()),
    hear(text, chairman) {
      const words = text.trim();
      // Sending empties the box: what was typed there and not yet sent is put back.
      const speak = () => {
        const typed = input.value;
        void send(words);
        if (typed.trim() && !input.value) { input.value = typed; drafts.set(draftKey(), typed); grow(); renderTools(); }
      };
      if (!chairman && root.classList.contains('open') && (view === 'thread' || view === 'home')) {
        const id = view === 'thread' ? threadId : null;
        speak();
        return id;
      }
      // Before the chats have loaded there is no telling which one is his: the words wait in the box, as typed ones do.
      if (!chat.loaded) { tell(words); return null; }
      const first = defaultId ? chat.thread(defaultId) : null;
      setOpen(true);
      if (first) show('thread', first.id); else show('thread', null, true);
      speak();
      return first ? first.id : null;
    },
    askProject(id, text) {
      if (!chat.loaded || starting || !text.trim() || !chat.projects.some((p) => p.id === id)) return false;
      projectId = id;
      setOpen(true);
      show('home', null);
      void send(text.trim());
      return true;
    },
  };
}
