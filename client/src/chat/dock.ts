import { available, buildingDrop, lastRequest, type CityTargets, type TaskSource } from './buildingDrop.ts';
import { workspace, type Order } from './workspace.ts';
// The chat: a small bar you can type into, which opens into a window over the city with your projects and
// the agents working in them. The bar is the quick way. On the city map the lines under it are who it talks to:
// the Chairman first, then one line per project (city/board.ts draws those), and picking a line, its building on
// the map, Tab or an @ aims the bar; the answer opens in place, under its line. Every project folder on this
// computer can be talked to from the start: its first message makes it a project. Out on the street there are no
// lines, so the bar says who gets what you type and the answer shows under it. The window is glass (the
// city shows through), can be dragged anywhere, sized from its corner, put away as the bar again or opened
// over the whole screen. It never pauses the world, because the world is the rest of the interface: send a
// message here and the agent walks out of its apartment over there.
import './dock.css';
import { barAddress } from './address.ts';
import type { ChatAccess, ChatFolder, ChatMessage, ChatMode, ChatModelOption, ChatOptions, ChatPart, ChatSearchHit, ChatThreadInfo, ChatTurnUsage, UsageReport } from '../../../shared/types.ts';
import { chat, type ChatEvent, type SendWith } from './store.ts';
import { renderMarkdown } from './markdown.ts';
import { matchSlash, rankCommands } from './slash.ts';
import { chairName, givenChairName, theChair, TheChair, theChairs } from './chairName.ts';
import { startTour, type Tour } from './welcome.ts';
import { onPrefs, prefs, setPref, type Prefs } from '../prefs.ts';
import { away, canNotify, setNotify } from '../background.ts';
import { track } from '../api.ts';
import { showDownloads } from '../download.ts';
import { DEMO, REPO_URL } from '../demo.ts';
import { demoBegun, demoFetch, demoReset, demoSamples } from './demoBackend.ts';
import type { DemoSample } from './demoScript.ts';

export interface DockHooks {
  buildings: CityTargets;
  /** Let the mouse go, so the cursor can reach the chat. */
  freeCursor(): void;
  /** The key that opens the chat, as the player bound it. */
  keyLabel(): string;
  /** The keys the Chairman names on his tour, as the player bound them. */
  tourKeys?(): { speak: string; map: string; walk: string };
  /** The Chairman's face before his chat has a first message: the color and kind of the bot at his desk. */
  chairLook?(): { accent: string; kind: string | null };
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
  /** The mark of a folder that is not a project yet: the tile the building of that name wears, or would. */
  folderMark?(name: string): string;
  /** The bar was aimed from here (a key, a name, a reply): the map shows that building. `line`: "chair", "p:<project>" or "f:<folder>". */
  aimed?(line: string): void;
  /** The project folders on this computer have just been looked up. */
  found?(): void;
  /** Who each line listed under the bar talks to, top to bottom (Tab walks them). Null while no lines are listed. */
  lines?(): BarTarget[] | null;
  /**
   * Makes a Speak button (voice/button.ts). One sits in the bar, after the box, and one in the window, under
   * the message box; the box beside it says what the microphone is doing.
   */
  speak?(status: (words: string | null) => void, where: 'bar' | 'box'): HTMLElement;
}

/** The Chairman's chat: the one the bar talks to (null until its first message). The city seats him by it. */
let master: string | null = null;
export const masterThreadId = () => master;

/** What a reply took, in a few words, with the detail for the hover. */
function tookText(u?: ChatTurnUsage): { text: string; title: string } | null {
  if (!u) return null;
  const tokens = (u.inputTokens ?? 0) + (u.outputTokens ?? 0);
  const short = (n: number) => (n >= 10_000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));
  const secs = u.ms != null ? Math.round(u.ms / 1000) : null;
  const time = secs == null ? '' : secs < 60 ? `${Math.max(1, secs)} s` : `${Math.floor(secs / 60)} min ${secs % 60} s`;
  const text = [tokens ? `${short(tokens)} tokens` : '', time].filter(Boolean).join(' · ');
  if (!text) return null;
  const title = [
    tokens ? `${(u.inputTokens ?? 0).toLocaleString()} tokens read, ${(u.outputTokens ?? 0).toLocaleString()} written.` : '',
    u.costUsd ? `About $${u.costUsd < 0.01 ? u.costUsd.toFixed(4) : u.costUsd.toFixed(2)} at pay-as-you-go prices; a plan may already cover it.` : '',
  ].filter(Boolean).join(' ');
  return { text, title };
}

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
  /** Reveal the quick bar for a direct map selection. */
  reveal(): void;
  /** Prepare the Chairman's first-run setup for when the user opens chat. */
  welcome(): void;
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
  /** How much of the right edge of the screen the bar takes while the lines, a reply or the list of names are under it, in pixels (0 otherwise). */
  readonly inset: number;
  /** The projects are listed under the bar (the city map is up): the lines say who the bar talks to, and the bar is only a box. */
  listing: boolean;
  /** Who the bar talks to, and the line that is: "chair", "p:<project>" or "f:<folder>". */
  readonly target: BarTarget;
  readonly line: string;
  /** Aim the bar (see `AimHow`). Says whether it was aimed. */
  aim(to: BarTarget, how?: AimHow): boolean;
  /** The one folder on this computer that carries this name and is not a project yet (a building's, picked on the map). Null when none does, or more than one. */
  folderNamed(name: string): ChatFolder | null;
  /** Several folders carry this name: the list of names opens on them, each with its path, so one is picked by hand. False when there is nothing to pick between, or words wait in the box. */
  pickFolder(name: string): boolean;
  /** Look for the project folders on this computer, unless that was done in the last minute. True when a look was started (`hooks.found` says when they are in). */
  findFolders(): boolean;
}

/** Who the bar talks to: the Chairman, one chat, a new chat in one project, or a new chat in a folder on this computer that is not a project yet. */
export type BarTarget = { kind: 'chair' } | { kind: 'thread'; id: string } | { kind: 'project'; id: string } | { kind: 'folder'; dir: string; name: string };
/**
 * How the bar is aimed. `soft`: only when no words wait in the box and it is another line (the map moved by itself).
 * `focus`: the cursor goes in the box. `show`: the Chairman's latest opens even when it has been read. `fresh`: a
 * new chat, whatever waits in the project. `toggle`: a chat that is already open is put away. `tell`: the map is told.
 * `shut`: nothing opens under the Chairman's line (backing out with Escape).
 */
export interface AimHow { soft?: boolean; focus?: boolean; show?: boolean; fresh?: boolean; toggle?: boolean; tell?: boolean; shut?: boolean }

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
  pins?: string[];
  order?: Order;
  /** The chat the bar talks to. */
  defaultId?: string | null;
}
type Pop = 'model' | 'mode' | 'access' | 'project' | 'more' | 'menu' | 'delete' | 'composer' | null;
/** One line in the list of who the bar can talk to. `inset`: a chat under its project. `fresh`: a folder that is not a project yet. */
interface Choice { target: BarTarget; label: string; sub: string; tone: Tone; thread: ChatThreadInfo | null; projectId: string | null; inset?: boolean; fresh?: boolean; title?: string }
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
const WIN_W = 408, MIN_W = 360, MIN_H = 320, SPLIT_W = 700;
const ICONS = {
  min: '<path d="M5 12h14"/>',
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

const short = (dir: string | null) => (dir ? dir.replace(/^[a-z]:\\Users\\[^\\]+/i, '~').replace(/^\/(Users|home)\/[^/]+/, '~') : '');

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
  const pins = new Set<string>(Array.isArray(saved.pins) ? saved.pins : []);
  let order: Order = saved.order === 'name' || saved.order === 'working' ? saved.order : 'recent';
  let section: 'projects' | 'history' | 'pinned' = 'projects';
  let expandedDemo = false;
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
  let searchQuery = '';
  let searchHits: ChatSearchHit[] | null = null;
  let searchProblem = false;
  let searchTimer: number | undefined;
  let searchRequest: AbortController | undefined;
  type Suggestion = { label: string; detail?: string; apply(): void };
  type ComposerMenu = {
    key: string; kind: 'commands' | 'files'; rows: Suggestion[]; at: number;
    note?: string; request?: AbortController; timer?: number;
  };
  let composerMenu: ComposerMenu | null = null;
  let dismissedTrigger = '';
  let renaming = false;
  /** The Chairman's tour at the first launch (welcome.ts), or his question about his name asked again. It is shown on his page before his first message. */
  let tour: Tour | null = null;
  /** The city asked for the tour before the chats were read. */
  let tourAsked = false;
  /** His setup sent you to the page where a folder is chosen: adding one there, or going back, returns to him. */
  let tourOut = false;
  /** A new chat whose first message is on its way to the server. */
  let starting: { text: string } | null = null;
  /** A message sent in the open thread that the server hasn't echoed yet. */
  let sending: string | null = null;
  let problem: string | null = null;
  let folders: ChatFolder[] | null = null;
  const drafts = new Map<string, string>();
  const expanded = new Set<string>();
  // ---------- the bar's own state ----------
  /** Who gets what is typed in the bar. */
  let target: BarTarget = { kind: 'chair' };
  /** The projects are listed under the bar: the lines say who it talks to, and the bar is only a box. */
  let listing = false;
  /** Folders on this computer that look like projects, and when they were asked for. */
  let found: ChatFolder[] = [];
  let foundAt = 0;
  /** What was last sent from the bar: the up arrow brings it back. */
  let lastSaid = '';
  /** The bar is open for writing: the box has its whole width, with who it goes to and Send under it. */
  let writing = false;
  /** The list of who the bar can talk to: open while an @ is typed (its letters narrow the list), or from the name. */
  let finding: { query: string; typed: boolean; at: number; rest?: string; moved?: boolean } | null = null;
  /** The chat whose latest reply is open under the bar. */
  let peekId: string | null = null;
  /** Words sent from the bar that the server has not echoed yet, and a new chat started there that is on its way. */
  let barSent: string | null = null;
  let barStarting = false;
  let barProblem: string | null = null;

  const root = el('div', 'ow-chat resting');
  const rest = (on: boolean) => root.classList.toggle('resting', on);
  const quickFocus = () => { rest(false); quick.focus({ preventScroll: true }); };
  root.innerHTML = `
    <div class="owc-launch">
      <button type="button" data-act="launch" title="Open chats">Chats<small hidden></small></button>
      <button type="button" data-act="quick" title="Quick message" aria-label="Quick message">${svg('<path d="M13 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M10 14l1-4 8-8 3 3-8 8z"/>')}</button>
      <button type="button" data-act="expand" title="Expand chat" aria-label="Expand chat">${svg('<path d="M9 4H4v5M15 4h5v5M4 15v5h5m6 0h5v-5"/>')}</button>
    </div>
    <div class="owc-bar">
      <button type="button" class="owc-to" data-act="to" aria-haspopup="listbox" aria-expanded="false"><span class="owc-to-pre"></span><b></b></button>
      <button type="button" class="owc-phone-list owc-link" data-act="list">Chats</button>
      <textarea class="owc-quick" rows="1" aria-label="Message" autocomplete="off" enterkeyhint="send"></textarea>
      <button type="button" class="owc-state" data-act="news"><span class="owc-dot"></span><span class="owc-state-text"></span></button>
      <button type="button" class="owc-send owc-go" data-act="bar-send">Send</button>
    </div>
    <div class="owc-under" hidden>
      <div class="owc-find" role="listbox" aria-label="Who to talk to" hidden></div>
      <section class="owc-peek" aria-label="Latest reply" hidden><header class="owc-peek-head"></header><div class="owc-peek-body"></div><div class="owc-peek-acts"></div></section>
      <p class="owc-bar-problem" role="alert" hidden></p>
    </div>
    <div class="owc-lines" hidden>
      <button type="button" class="owc-line" data-act="aim-chair" aria-pressed="true"><i class="owc-face"></i><b>${chairName()}</b><small></small></button>
      <div class="owc-chair-open"></div>
    </div>
    <div class="owc-slot"></div>
    <div class="owc-more" hidden>
      <button type="button" class="owc-link" data-act="rest">Hide</button>
      <button type="button" class="owc-link" data-act="all" aria-haspopup="listbox" aria-expanded="false">All projects</button>
      <button type="button" class="owc-link push" data-act="list" title="Every chat, with its model and settings, in the chat window">Chats</button>
    </div>
    <section class="owc-panel" hidden aria-label="Chats with your agents">
      <header class="owc-head"></header>
      <div class="owc-main">
        <nav class="owc-side" aria-label="Projects and chats" hidden><div class="owc-side-list"></div><section class="owc-usage" aria-label="How much of each plan is used"></section></nav>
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
  // The web demo styles a few things its own way (dock.css: the bar on a phone).
  if (DEMO) root.classList.add('demo');
  document.body.append(root);
  const makeDraggable = buildingDrop(root, hooks.buildings, () => chat.projects, startInBuilding);
  const unreadBadge = root.querySelector<HTMLElement>('.owc-launch small')!;
  document.body.classList.add('has-chat');
  const bar = root.querySelector<HTMLElement>('.owc-bar')!;
  const quick = root.querySelector<HTMLTextAreaElement>('.owc-quick')!;
  if (hooks.speak) quick.after(hooks.speak((words) => { root.classList.toggle('hearing', !!words); quick.placeholder = words ?? barAsks(); }, 'bar'));
  const stateEl = root.querySelector<HTMLButtonElement>('.owc-state')!;
  const toEl = root.querySelector<HTMLButtonElement>('.owc-to')!;
  const goEl = root.querySelector<HTMLButtonElement>('.owc-go')!;
  const under = root.querySelector<HTMLElement>('.owc-under')!;
  const findEl = root.querySelector<HTMLElement>('.owc-find')!;
  const peekEl = root.querySelector<HTMLElement>('.owc-peek')!;
  const peekHead = root.querySelector<HTMLElement>('.owc-peek-head')!;
  const peekBody = root.querySelector<HTMLElement>('.owc-peek-body')!;
  const peekActs = root.querySelector<HTMLElement>('.owc-peek-acts')!;
  const barProblemEl = root.querySelector<HTMLElement>('.owc-bar-problem')!;
  const linesEl = root.querySelector<HTMLElement>('.owc-lines')!;
  const chairLine = root.querySelector<HTMLButtonElement>('.owc-line')!;
  const chairOpen = root.querySelector<HTMLElement>('.owc-chair-open')!;
  const moreEl = root.querySelector<HTMLElement>('.owc-more')!;
  const allEl = moreEl.querySelector<HTMLButtonElement>('[data-act="all"]')!;
  const side = root.querySelector<HTMLElement>('.owc-side')!;
  const sideList = side.querySelector<HTMLElement>('.owc-side-list')!;
  const slot = root.querySelector<HTMLElement>('.owc-slot')!;
  const panel = root.querySelector<HTMLElement>('.owc-panel')!;
  const head = root.querySelector<HTMLElement>('.owc-head')!;
  const body = root.querySelector<HTMLElement>('.owc-body')!;
  const homeWrap = el('div', 'owc-home');
  const homeList = el('div', '');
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
    const keep: Saved = { threadId: threadId ?? undefined, projectId, model: draftModel ?? undefined, access: draftAccess, mode: draftMode, opts: modelOptions, full: lastMode === 'full', pos, size, glass, closed: [...closed], pins: [...pins], order, defaultId };
    master = defaultId;
    try { localStorage.setItem(STORE, JSON.stringify(keep)); } catch { /* private mode */ }
  };
  // ---------- where the window is ----------
  /** A phone: the chat is the screen, and stays put. */
  function phone() { return matchMedia('(max-width: 700px)').matches; }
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
    document.body.classList.toggle('chat-under', !open && !pos && root.classList.contains('under'));
    document.body.classList.toggle('chat-lines', !open && !pos && listing);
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
    const his = t ? null : hooks.chairLook?.() ?? null;
    const accent = t ? hooks.accent?.(t.id) : his?.accent;
    if (accent) face.style.setProperty('--bot', accent);
    const kind = t ? hooks.kind?.(t.id) : his?.kind;
    if (kind) face.dataset.kind = kind;
    return face;
  }

  // ---------- the small bar ----------
  function nameOf(t: ChatThreadInfo) { return t.id === defaultId ? chairName() : t.title; }
  /** The line a target belongs to: the Chairman's, a project's, or that of a folder that is not a project yet. */
  function lineOf(to: BarTarget): string {
    if (to.kind === 'chair') return 'chair';
    if (to.kind === 'folder') return `f:${to.dir}`;
    if (to.kind === 'project') return `p:${to.id}`;
    const t = chat.thread(to.id);
    return !t || t.id === defaultId ? 'chair' : `p:${t.projectId}`;
  }
  /** Who the bar talks to, once it is sure they are still there: a deleted chat or project falls back to the Chairman, and a folder that became a project is that project. */
  function aim(): BarTarget {
    const now = target;
    if (now.kind === 'folder') { const p = chat.projects.find((x) => x.dir === now.dir); if (p) target = { kind: 'project', id: p.id }; }
    else if (chat.loaded && ((now.kind === 'thread' && !chat.thread(now.id)) || (now.kind === 'project' && !chat.projects.some((p) => p.id === now.id)))) {
      target = { kind: 'chair' };
      // Words written for someone who is gone must not go to the Chairman unnoticed.
      if (quick.value.trim()) barProblem = `That ${now.kind === 'thread' ? 'chat' : 'project'} is no longer in OpenWorld. These words now go to ${theChair()}.`;
    }
    return target;
  }
  /** The chat the bar would add to (null when its next message starts a new one). */
  function aimed(): ChatThreadInfo | null {
    const to = aim();
    return to.kind === 'thread' ? chat.thread(to.id) : to.kind === 'chair' && defaultId ? chat.thread(defaultId) : null;
  }
  /** What the bar's box says while it is empty: who it talks to. */
  /** What a target is called, for a message about it. */
  function whoIs(to: BarTarget): string {
    if (to.kind === 'folder') return to.name;
    if (to.kind === 'project') return chat.projects.find((p) => p.id === to.id)?.name ?? 'that project';
    const t = to.kind === 'thread' ? chat.thread(to.id) : null;
    return t ? nameOf(t) : to.kind === 'thread' ? 'that chat' : theChair();
  }
  function barAsks() {
    const to = aim();
    if (to.kind === 'folder') return `New chat in ${to.name}`;
    if (to.kind === 'project') return `New chat in ${chat.project(to.id).name}`;
    const t = to.kind === 'thread' ? chat.thread(to.id) : null;
    // With the lines under the bar, the open reply says which chat it is: the box only says what typing does.
    if (t) return listing ? (t.status === 'running' ? 'Add a message' : 'Reply') : `${t.status === 'running' ? 'Add to' : 'Reply to'} ${nameOf(t)}`;
    if (listing) return `Message ${theChair()}`;
    return phone() ? 'Ask, or type @' : 'Ask, or @ a project';
  }
  /** Everything under the bar (the list of names, a reply, a problem) shows or hides together, and the window carries one surface for it. */
  function syncUnder() {
    const any = !open && (!findEl.hidden || (!peekEl.hidden && peekEl.parentElement === under) || !barProblemEl.hidden);
    under.hidden = !any;
    root.classList.toggle('under', any);
    root.classList.toggle('finding', !open && !findEl.hidden);
    document.body.classList.toggle('chat-under', any && !pos);
    // The lines of the list are part of the same window: what sits beside it on the map keeps clear of them.
    document.body.classList.toggle('chat-lines', listing && !open && !pos);
  }
  /** The window put away: who gets your words, a box to type them in, and the news (at its end, or on the lines under it). */
  function renderBar() {
    const working = chat.working, unread = chat.unread;
    const count = unread.length;
    unreadBadge.hidden = count === 0;
    if (count && unreadBadge.textContent !== String(count)) unreadBadge.textContent = String(count);
    const fresh = unread.length === 1 ? `New reply: ${nameOf(unread[0])}` : `${unread.length} new replies`;
    let words = '';
    if (working.length === 1) words = `${nameOf(working[0])}: ${(hooks.phase?.(working[0].id) ?? 'working').toLowerCase().replace(/^(at work|waiting for input|sleeping)$/, 'working')}`;
    else if (working.length > 1) words = `${working.length} agents working`;
    // Work going on and an answer waiting: both, so a reply is never hidden behind someone else's work.
    if (unread.length) words = words ? `${words} · ${fresh}` : fresh;
    // The end of the bar is the news in a word or two (in full on hover). Replies come first: they are what waits
    // for you, and a press shows them under the bar. With none, it opens the list of chats.
    const state = unread.some((t) => t.status === 'error') ? 'error' : working.length ? 'working' : unread.length ? 'new' : '';
    const few = unread.length ? `${unread.length} new` : working.length ? `${working.length} working` : 'Chats';
    const does = unread.length ? (unread.length === 1 ? 'Read it here.' : 'Read them here.') : 'Open the list of chats.';
    const said = words ? `${words}. ${does}` : does;
    const dot = stateEl.querySelector<HTMLElement>('.owc-dot')!, text = stateEl.querySelector<HTMLElement>('.owc-state-text')!;
    if (dot.dataset.s !== state) dot.dataset.s = state;
    if (text.textContent !== few) text.textContent = few;
    if (stateEl.title !== said) { stateEl.title = said; stateEl.setAttribute('aria-label', said); }
    bar.classList.toggle('live', !!state);
    // Who gets what is typed: one word at rest, said in full while writing.
    const to = aim(), t = aimed();
    const name = to.kind === 'folder' ? to.name : to.kind === 'project' ? chat.project(to.id).name : t && t.id !== defaultId ? chat.project(t.projectId).name : chairName();
    const fresher = to.kind === 'project' || to.kind === 'folder';
    const pre = fresher ? 'New chat in ' : 'To ';
    const preEl = toEl.querySelector<HTMLElement>('.owc-to-pre')!, nameEl = toEl.querySelector<HTMLElement>('b')!;
    if (preEl.textContent !== pre) preEl.textContent = pre;
    if (nameEl.textContent !== name) nameEl.textContent = name;
    const whom = `${fresher ? `A new chat in ${name}` : t && t.id !== defaultId ? `${t.title}, in ${name}` : TheChair()}. Choose who gets your message`;
    if (toEl.title !== whom) { toEl.title = whom; toEl.setAttribute('aria-label', whom); }
    const asks = barAsks();
    if (!root.classList.contains('hearing') && quick.placeholder !== asks) quick.placeholder = asks;
    const key = `Press ${hooks.keyLabel()} to write here`;
    if (quick.title !== key) quick.title = key;
    const go = t?.status === 'running' ? 'Queue' : 'Send';
    if (goEl.textContent !== go) goEl.textContent = go;
    goEl.disabled = barStarting;
    bar.classList.toggle('typed', !!quick.value.trim() && !finding?.typed);
    // The lines under the bar start with the Chairman's: what he is doing, and whether the bar talks to him.
    const chair = defaultId ? chat.thread(defaultId) : null;
    const status = chair ? statusOf(chair) : null;
    const doing = status && status.tone !== 'rest' ? status.text : 'At his desk';
    const chairIs = chairLine.querySelector<HTMLElement>('b')!;
    if (chairIs.textContent !== chairName()) chairIs.textContent = chairName();
    const chairSub = chairLine.querySelector<HTMLElement>('small')!;
    if (chairSub.textContent !== doing) chairSub.textContent = doing;
    chairSub.dataset.tone = status?.tone ?? 'rest';
    const wears = chair ? `${chair.id} ${chair.model}` : '';
    if (chairLine.dataset.wears !== wears) { chairLine.dataset.wears = wears; chairLine.querySelector('.owc-face')!.replaceWith(faceFor(chair)); }
    const his = lineOf(to) === 'chair';
    chairLine.classList.toggle('on', his);
    chairLine.setAttribute('aria-pressed', String(his));
    linesEl.hidden = !listing || open;
    moreEl.hidden = !listing || open;
    const listed = !!finding && !open;
    const all = listed ? 'Close list' : 'All projects';
    if (allEl.textContent !== all) allEl.textContent = all;
    allEl.setAttribute('aria-expanded', String(listed));
    barProblemEl.hidden = !barProblem || open;
    if (barProblemEl.textContent !== (barProblem ?? '')) barProblemEl.textContent = barProblem ?? '';
    syncUnder();
  }

  /** Open the bar for writing (the box takes the whole width and grows with the words), or fold it back to one line. */
  function setWriting(on: boolean) {
    writing = on;
    // With the lines under it the bar is only a box already: it grows where it is.
    bar.classList.toggle('writing', on && !listing);
    growQuick();
  }
  function growQuick() {
    quick.style.height = '';
    if ((writing || listing) && quick.value) quick.style.height = `${Math.min(134, quick.scrollHeight)}px`;
    bar.classList.toggle('typed', !!quick.value.trim() && !finding?.typed);
  }
  /** The projects are listed under the bar (the city map is up), or they are not (out on the street, in a room). */
  function setListing(on: boolean) {
    if (on === listing) return;
    listing = on;
    root.classList.toggle('listing', on);
    setWriting(writing);
    renderBar();
    renderFind();
    renderPeek();
    place();
  }

  // ---------- who the bar talks to ----------
  /** The same name whatever its capitals and dashes: how a folder is matched to the building that carries its name. */
  const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  /** What a folder is called: the repository it was cloned from, when it has one (the name its building carries). */
  const folderLabel = (f: ChatFolder) => f.repo || f.name;
  /** Folders on this computer that are not projects yet. Each can be talked to from the bar: its first message makes it one. */
  const fresh = () => found.filter((f) => !chat.projects.some((p) => p.dir === f.dir));
  /** Ask which folders on this computer look like projects, at most once a minute. */
  function findFolders(): boolean {
    if (Date.now() - foundAt < 60_000) return false;
    foundAt = Date.now();
    void chat.folders().then((list) => { found = list; if (finding) renderFind(); hooks.found?.(); }, () => { foundAt = 0; });
    return true;
  }
  /** The folders that carry a name: by the repository they were cloned from, else by what the folder itself is called. */
  function foldersNamed(name: string): ChatFolder[] {
    const want = plain(name);
    if (!want) return [];
    const list = fresh(), byRepo = list.filter((f) => plain(folderLabel(f)) === want);
    return byRepo.length ? byRepo : list.filter((f) => plain(f.name) === want);
  }
  /** Only when one folder carries the name: with two copies of a project, the building alone cannot say which is meant. */
  function folderNamed(name: string): ChatFolder | null {
    const all = foldersNamed(name);
    return all.length === 1 ? all[0] : null;
  }
  function pickFolder(name: string): boolean {
    if (open || foldersNamed(name).length < 2) return false;
    if (quick.value.trim() && !(finding?.typed && /^@\S*$/.test(quick.value))) return false;
    const query = name.replace(/\s+/g, '');
    quick.value = `@${query}`;
    quick.focus({ preventScroll: true });
    setWriting(true);
    setFinding({ query, typed: true, at: 0 });
    return true;
  }
  /**
   * Everyone the bar can talk to: the Chairman, each project, and each folder on this computer that could be one.
   * `query` is what was typed after the @: names that start with it come first, then names with a word that does,
   * and letters found only inside a name count when nothing starts with them. With no lines under the bar to open
   * a project in, its chats are listed under it; a chat found by its own words comes last.
   */
  function choices(query: string): Choice[] {
    const want = query.trim().toLowerCase();
    const rank = (...names: string[]) => {
      if (!want) return 0;
      let best = 9;
      for (const raw of names) {
        const name = raw.toLowerCase();
        if (name.startsWith(want)) best = Math.min(best, 0);
        else if (name.split(/[\s\-_./]+/).some((w) => w.startsWith(want))) best = Math.min(best, 1);
        else if (name.includes(want)) best = Math.min(best, 2);
      }
      return best;
    };
    const groups: { rank: number; order: number; items: Choice[] }[] = [];
    const loose: { rank: number; c: Choice }[] = [];
    const chair = defaultId ? chat.thread(defaultId) : null;
    const chairStatus = chair ? statusOf(chair) : null;
    const chairRank = rank(chairName(), 'Chairman');
    groups.push({ rank: chairRank, order: want ? 3 : 0, items: [{ target: { kind: 'chair' }, label: chairName(), sub: chairStatus && chairStatus.tone !== 'rest' ? chairStatus.text : 'At his desk', tone: chairStatus?.tone ?? 'rest', thread: chair, projectId: null }] });
    for (const p of chat.projects) {
      if (p.missing) continue;
      const mine = chat.threads.filter((t) => t.projectId === p.id && t.id !== defaultId);
      // With nothing in it, General is only the Chairman's room, and a finished project is put away: both are found by name.
      if (!want && ((p.id === 'general' && !mine.length) || p.finishedAt)) continue;
      const named = rank(p.name);
      const note = projectNote(mine);
      const items: Choice[] = [{ target: { kind: 'project', id: p.id }, label: p.name, sub: p.finishedAt ? 'Finished' : mine.length ? note.text : 'No chats yet', tone: note.tone, thread: null, projectId: p.id }];
      const order = (t: ChatThreadInfo) => (t.unread && t.status !== 'running' ? 0 : t.status === 'running' ? 1 : 2);
      for (const t of [...mine].sort((a, b) => order(a) - order(b))) {
        const status = statusOf(t);
        const c: Choice = { target: { kind: 'thread', id: t.id }, label: t.title, sub: status.text, tone: status.tone, thread: t, projectId: p.id };
        if (named < 9) { if (!listing && items.length < 5) items.push({ ...c, inset: true }); }
        else if (want) { const own = rank(t.title); if (own < 9) loose.push({ rank: own, c: { ...c, sub: `${p.name} · ${status.text}` } }); }
      }
      groups.push({ rank: named, order: 1, items });
    }
    const list = fresh();
    for (const f of list) {
      const label = folderLabel(f);
      // Two folders by one name are told apart by where they are.
      const twin = list.some((x) => x !== f && plain(folderLabel(x)) === plain(label)) || chat.projects.some((p) => plain(p.name) === plain(label));
      groups.push({ rank: rank(label, f.name), order: 2, items: [{ target: { kind: 'folder', dir: f.dir, name: label }, label, sub: twin ? short(f.dir) : '', tone: 'rest', thread: null, projectId: null, fresh: true, title: short(f.dir) }] });
    }
    const best = Math.min(9, ...groups.map((g) => g.rank), ...loose.map((l) => l.rank));
    const keep = (r: number) => r < 9 && (best < 2 ? r < 2 : true);
    const out = groups.filter((g) => keep(g.rank)).sort((a, b) => (want ? a.rank - b.rank || a.order - b.order : 0)).flatMap((g) => g.items);
    out.push(...loose.filter((l) => keep(l.rank)).sort((a, b) => a.rank - b.rank).map((l) => l.c));
    return out;
  }
  function renderFind() {
    const now = open ? null : finding;
    findEl.hidden = !now;
    toEl.setAttribute('aria-expanded', String(!!now));
    findEl.replaceChildren();
    if (!now) { syncUnder(); return; }
    findFolders();
    const list = choices(now.query);
    now.at = Math.max(0, Math.min(now.at, list.length - 1));
    let labeled = false;
    list.forEach((c, i) => {
      if (c.fresh && !labeled) {
        labeled = true;
        const heading = el('div', 'owc-find-heading', /Windows/.test(navigator.userAgent) ? 'On This PC' : 'On This Mac');
        heading.setAttribute('role', 'presentation');
        findEl.append(heading);
      }
      const row = el('button', `owc-row${i === now.at ? ' on' : ''}${c.inset ? ' in' : ''}${c.thread?.unread && c.thread.status !== 'running' ? ' unread' : ''}`);
      row.type = 'button';
      row.dataset.act = 'pick';
      row.dataset.i = String(i);
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', String(i === now.at));
      if (c.title) row.title = c.title;
      if (c.target.kind === 'project') row.insertAdjacentHTML('beforeend', hooks.mark?.(c.target.id) ?? '');
      else if (c.target.kind === 'folder') row.insertAdjacentHTML('beforeend', hooks.folderMark?.(c.target.name) ?? '');
      else row.append(faceFor(c.thread));
      row.append(el('span', 'owc-row-main', c.label));
      if (c.sub) { const sub = el('span', 'owc-row-sub', c.sub); sub.dataset.tone = c.tone; row.append(sub); }
      findEl.append(row);
    });
    if (!list.length) findEl.append(el('p', 'owc-quiet', 'No project by that name.'));
    if (!now.query) {
      // Out on the street there are no lines under the bar: every chat is one more line away. A folder that was not found is added by its path.
      if (!listing) { const all = el('button', 'owc-link', 'All chats'); all.type = 'button'; all.dataset.act = 'list'; findEl.append(all); }
      const add = el('button', 'owc-link', 'Add a project'); add.type = 'button'; add.dataset.act = 'bar-folders'; add.title = 'Add a folder by its path'; findEl.append(add);
    }
    syncUnder();
    findEl.querySelector('.owc-row.on')?.scrollIntoView({ block: 'nearest' });
  }
  /**
   * Aim the bar: at the Chairman, at a project (a reply that waits there opens; otherwise its next message starts a
   * chat), at a folder that is not a project yet, or at one chat (what it last said opens).
   * `soft`: the map moved by itself, so only when no words wait in the box and it is another line.
   * `show`: the Chairman's latest opens even when it has been read. `fresh`: a new chat, whatever waits there.
   * `toggle`: a chat that is already open is put away. `focus`: the cursor goes in the box. `tell`: the map is told,
   * so it shows that building. Says whether the bar was aimed.
   */
  function aimAt(next: BarTarget, how: AimHow = {}): boolean {
    if (open) return false;
    if (how.focus || how.show) rest(false);
    const was = lineOf(aim());
    if (how.soft) {
      if (quick.value.trim() || barStarting) return false;
      if (next.kind === 'thread' ? peekId === next.id : lineOf(next) === was) return false;
    }
    let peek: string | null = null, to: BarTarget = next;
    if (next.kind === 'thread') {
      if (!chat.thread(next.id)) return false;
      if (how.toggle && peekId === next.id) { closePeek(); if (how.focus) quick.focus({ preventScroll: true }); return true; }
      peek = next.id;
      if (next.id === defaultId) to = { kind: 'chair' };
    } else if (next.kind === 'chair') {
      const c = defaultId ? chat.thread(defaultId) : null;
      peek = c && !how.shut && (how.show || c.unread || c.status === 'running') ? c.id : null;
    } else if (next.kind === 'project') {
      if (!chat.projects.some((p) => p.id === next.id)) return false;
      const first = how.fresh ? null : chat.threads.find((t) => t.projectId === next.id && t.id !== defaultId && t.unread && t.status !== 'running') ?? null;
      if (first) { to = { kind: 'thread', id: first.id }; peek = first.id; }
    }
    // A name being typed after an @ is not a message: it goes when the bar is aimed some other way.
    if (finding?.typed && /^@\S*$/.test(quick.value)) quick.value = '';
    finding = null;
    barProblem = null;
    target = to;
    peekId = peek;
    if (peek && !chat.messages(peek)) void chat.read(peek).catch((e: Error) => { barProblem = e.message; renderBar(); });
    if (how.focus) quick.focus({ preventScroll: true });
    growQuick();
    renderBar();
    renderFind();
    renderPeek();
    if (how.tell) hooks.aimed?.(lineOf(target));
    return true;
  }
  /** Tab: the next line down (the Chairman, then each project listed), and round again. False when there is nowhere to go. */
  function step(by: number) {
    const lines = hooks.lines?.() ?? chat.projects.filter((p) => !p.missing && !p.finishedAt && chat.threads.some((t) => t.projectId === p.id && t.id !== defaultId)).map((p): BarTarget => ({ kind: 'project', id: p.id }));
    const stops: BarTarget[] = [{ kind: 'chair' }, ...lines.filter((x) => lineOf(x) !== 'chair')];
    if (stops.length < 2) return false;
    const here = lineOf(aim());
    const at = Math.max(0, stops.findIndex((x) => lineOf(x) === here));
    return aimAt(stops[(at + by + stops.length) % stops.length], { tell: true });
  }
  /** Talk to this one from now on. `rest`: what was typed after the name, which stays in the box as the message. */
  function choose(c: Choice, rest = finding?.rest) {
    const typed = finding?.typed;
    finding = null;
    if (rest !== undefined) quick.value = rest;
    else if (typed) quick.value = '';
    aimAt(c.target, { focus: true, show: true, tell: true });
    setWriting(true);
  }
  function setFinding(next: typeof finding) {
    // The letters after an @ were a name, not a message: they go with the list.
    if (!next && finding?.typed && /^@\S*$/.test(quick.value)) { quick.value = ''; growQuick(); }
    finding = next;
    renderBar();
    renderFind();
    renderPeek();
  }

  // ---------- a reply, under the bar or under its line ----------
  const textOf = (m: ChatMessage) => m.parts.map((p) => (p.t === 'text' ? p.text : '')).filter(Boolean).join('\n\n');
  let peekDrawn = '', peekActsDrawn = '';
  /** How far the open reply was scrolled: the list of projects is redrawn around it, and it comes back where it was. */
  let peekScroll = 0;
  /** When the reply first asked for a place in the list that was not there yet (0: it has one). */
  let seatAsked = 0, seatTimer = 0;
  /**
   * Where the reply sits. While the projects are listed it opens in place: the Chairman's under his line, a
   * project's under the line of its chat (cityboard draws those lines, and marks them for this). Anywhere else it
   * is under the bar. False while its place in the list is still being drawn (a moment, after which it shows under the bar).
   */
  function seatPeek(t: ChatThreadInfo | null, chair: boolean): boolean {
    let seat: HTMLElement = under, before: Element | null = barProblemEl, bare = false;
    if (listing && !open) {
      const line = chair ? 'chair' : t ? lineOf({ kind: 'thread', id: t.id }) : lineOf(aim());
      const section = line === 'chair' ? null : slot.querySelector<HTMLElement>(`.city-board section.open[data-aim="${CSS.escape(line)}"]`);
      const row = section && t ? section.querySelector<HTMLElement>(`[data-row="${CSS.escape(t.id)}"]`) : null;
      const rows = section?.querySelector<HTMLElement>('.city-board-agents') ?? null;
      if (line === 'chair') { seat = chairOpen; before = null; bare = true; }
      else if (row) { seat = row; before = null; bare = true; }
      else if (rows) { seat = rows; before = rows.querySelector('.city-board-do.project'); }
      else if (performance.now() - (seatAsked ||= performance.now()) < 700) {
        clearTimeout(seatTimer);
        seatTimer = window.setTimeout(renderPeek, 720);
        return false;
      }
      if (seat !== under) seatAsked = 0;
    } else seatAsked = 0;
    if (peekEl.parentElement !== seat || (before && peekEl.nextElementSibling !== before)) {
      seat.insertBefore(peekEl, before && before.parentElement === seat ? before : null);
      peekBody.scrollTop = peekScroll;
    }
    peekEl.classList.toggle('bare', bare);
    return true;
  }
  /** A reply counts as read once it has been on screen for a moment, so walking past one with Tab does not mark it. */
  let seenId: string | null = null, seenTimer = 0;
  function seen(t: ChatThreadInfo) {
    if (!t.unread || t.status === 'running' || away() || seenId === t.id) return;
    clearTimeout(seenTimer);
    seenId = t.id;
    seenTimer = window.setTimeout(() => {
      const id = seenId;
      seenId = null;
      const now = id ? chat.thread(id) : null;
      // Still open, still new, and OpenWorld is in front: then it has been read.
      if (!now || peekId !== id || open || peekEl.hidden || away() || !now.unread || now.status === 'running') return;
      void chat.patch(now.id, { read: true }).catch(() => null);
    }, 1200);
  }
  /**
   * The latest from one chat: what you last said, and what came back (as it is written). The bar answers that chat
   * while this is open. Drawn in place, so a button is never swapped out from under the pointer.
   */
  function renderPeek() {
    let t = peekId ? chat.thread(peekId) : null;
    if (peekId && !t && chat.loaded) { peekId = null; t = null; }
    const to = aim();
    const chair = t ? t.id === defaultId : to.kind === 'chair';
    const show = !open && !finding && (!!t || barStarting) && seatPeek(t, chair);
    peekEl.hidden = !show;
    if (!show) { if (!t && !barStarting) { peekDrawn = ''; seatAsked = 0; } syncUnder(); return; }
    const title = chair ? chairName() : t ? t.title : `New chat in ${to.kind === 'folder' ? to.name : chat.project(to.kind === 'project' ? to.id : 'general').name}`;
    const status = t ? statusOf(t) : { text: 'Waking an agent', tone: 'work' as Tone };
    const key = t ? t.id : 'new';
    if (peekDrawn !== key) {
      peekDrawn = key;
      const sub = el('span', 'owc-row-sub');
      if (t) sub.dataset.sub = t.id;
      peekHead.replaceChildren(faceFor(t), el('b'), sub);
      peekBody.scrollTop = 0;
      peekScroll = 0;
      peekActsDrawn = '';
    }
    const nameEl = peekHead.querySelector('b')!, sub = peekHead.querySelector<HTMLElement>('.owc-row-sub')!;
    if (nameEl.textContent !== title) { nameEl.textContent = title; nameEl.title = t && !chair ? `${t.title}, in ${chat.project(t.projectId).name}` : title; }
    if (sub.textContent !== status.text) sub.textContent = status.text;
    sub.dataset.tone = status.tone;

    // What was said last, and the answer to it.
    const stuck = peekBody.scrollHeight - peekBody.scrollTop - peekBody.clientHeight < 40;
    const msgs = t ? chat.messages(t.id) : null;
    const running = t?.status === 'running' || barStarting;
    const nodes: HTMLElement[] = [];
    const live = (words: string) => { const row = el('div', 'owc-live'), dot = el('span', 'owc-dot'); dot.dataset.s = 'working'; row.append(dot, el('span', 'owc-live-text', words)); return row; };
    if (t && !msgs && !barSent) nodes.push(el('p', 'owc-quiet', 'Opening the chat'));
    else {
      let asked = -1, first = -1;
      for (let i = (msgs?.length ?? 0) - 1; i >= 0; i--) if (msgs![i].role === 'user') { if (asked < 0) asked = i; first = i; }
      // What a chat was first asked is its name already: only a later message is shown over the answer.
      const said = barSent ?? (asked >= 0 && (chair || asked !== first) ? textOf(msgs![asked]) : '');
      if (said) nodes.push(el('p', 'owc-peek-you', said));
      // Words on their way have no answer yet: the one before them belongs to an older question.
      const reply = barSent ? null : [...(msgs ?? [])].slice(asked + 1).reverse().find((m) => m.role !== 'user') ?? null;
      const answer = reply ? textOf(reply) : '';
      if (answer) { const text = el('div', 'owc-text md'); text.innerHTML = renderMarkdown(answer); nodes.push(text); }
      if (running) nodes.push(live(t ? t.lastAction || (barSent ? 'Sending' : 'Working') : 'Waking an agent'));
      else if (reply?.error) nodes.push(el('div', 'owc-note bad', reply.error));
      else if (reply?.stopped) nodes.push(el('div', 'owc-note', 'Stopped'));
      else if (reply && !answer) nodes.push(el('p', 'owc-quiet', 'Done. It said nothing back.'));
      if (t?.queue.length) nodes.push(el('div', 'owc-note', t.queue.length === 1 ? '1 message waits for this reply to finish' : `${t.queue.length} messages wait for this reply to finish`));
    }
    peekBody.replaceChildren(...nodes);
    // While it is being written the end stays in view; a finished answer is read from where you are.
    if (running && stuck) peekBody.scrollTop = peekBody.scrollHeight;

    // What can be done from here. Rebuilt only when it changes.
    const others = chat.unread.filter((x) => x.id !== t?.id);
    const visit = chair && !!t && !!hooks.visitMaster;
    const acts = [others.length ? 'next' : '', t?.status === 'running' ? 'stop' : '', t && !chair ? 'fresh' : '', t ? 'open' : '', visit ? 'visit' : '', 'close'].filter(Boolean).join();
    if (acts !== peekActsDrawn) {
      peekActsDrawn = acts;
      const act = (text: string, name: string, cls = '', title = '') => { const b = el('button', `owc-link${cls}`, text); b.type = 'button'; b.dataset.act = name; if (title) b.title = title; return b; };
      peekActs.replaceChildren();
      if (others.length) peekActs.append(act('Next reply', 'peek-next', ' main'));
      if (t?.status === 'running') peekActs.append(act('Stop', 'peek-stop'));
      if (t && !chair) peekActs.append(act('New chat', 'peek-fresh', '', 'Start another chat in this project'));
      if (t) peekActs.append(act('Open chat', 'peek-open', '', 'The whole chat, in the chat window'));
      if (visit) peekActs.append(act('Visit', 'peek-visit', '', 'Stand before his desk'));
      peekActs.append(act('Close', 'peek-close', ' push'));
    }
    const next = peekActs.querySelector<HTMLElement>('[data-act="peek-next"]');
    if (next) next.title = others.length === 1 ? nameOf(others[0]) : `${others.length} replies wait`;
    syncUnder();
    if (t) seen(t);
  }
  /** Streamed words land many times a second: the reply under the bar is drawn once per frame. */
  let peekFrame = 0;
  const streamPeek = () => { peekFrame ||= requestAnimationFrame(() => { peekFrame = 0; renderPeek(); }); };
  /** Put the reply away: the bar stays with its project (its next message starts a new chat there), or with the Chairman. */
  function closePeek() {
    const t = peekId ? chat.thread(peekId) : null;
    peekId = null;
    if (t && t.id !== defaultId && chat.projects.some((p) => p.id === t.projectId)) target = { kind: 'project', id: t.projectId };
    else if (target.kind === 'thread') target = { kind: 'chair' };
    renderBar();
    renderPeek();
  }
  peekBody.addEventListener('scroll', () => { if (peekEl.isConnected) peekScroll = peekBody.scrollTop; }, { passive: true });
  // The list of projects is redrawn as the city moves on: the reply open in it is put back where it belongs.
  new MutationObserver(() => { if (!open && listing && (peekId || barStarting) && !finding) { const t = peekId ? chat.thread(peekId) : null; if (seatPeek(t, t ? t.id === defaultId : aim().kind === 'chair') && peekEl.hidden) renderPeek(); syncUnder(); } }).observe(slot, { childList: true, subtree: true });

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
  function workspaceNav() {
    const nav = el('nav', 'owc-nav');
    nav.setAttribute('aria-label', 'Workspace');
    const chair = view === 'thread' && (asDefault || !!threadId && threadId === defaultId);
    for (const [id, label] of [['projects', 'Projects'], ['history', 'History'], ['pinned', 'Pinned'], ['chair', chairName()]]) {
      const item = el('button', '', label);
      item.type = 'button';
      item.dataset.act = 'workspace-' + id;
      item.setAttribute('aria-pressed', String(chair ? id === 'chair' : id === section));
      item.title = id === 'chair' ? 'Chairman · Master agent' : id === 'history' ? 'Open past chats' : label;
      nav.append(item);
    }
    return nav;
  }

  function renderHead() {
    head.replaceChildren();
    const link = (text: string, act: string) => { const b = el('button', 'owc-link', text); b.type = 'button'; b.dataset.act = act; return b; };
    const t = view === 'thread' ? current() : null;
    // Everything that is not a chat (instructions, how the window looks, models, the inbox, settings) sits behind
    // one button; then the window itself: put it away, or open it over the whole screen.
    const controls = el('div', 'owc-ctl');
    controls.append(control(t ? 'more' : 'menu', 'More', ICONS.more, true), control('min', 'Minimize', ICONS.min));
    // Over the whole screen and back: said in words, so it is found.
    if (!phone()) {
      const whole = link(mode === 'full' ? 'Window' : 'Full screen', 'full');
      whole.classList.add('owc-whole');
      whole.title = mode === 'full' ? 'Back to a window over the city' : 'The chat over the whole screen, with the list beside it';
      if (!split && view === 'home') {
        controls.prepend(control('full', 'Full screen', '<path d="M9 4H4v5M15 4h5v5M4 15v5h5m6 0h5v-5"/>'));
      } else controls.prepend(whole);
    }
    // With the list beside the chat, the list has its name over it and needs no way back.
    if (split) { const nav = workspaceNav(); nav.classList.add('owc-head-side'); head.append(nav); }
    if (view === 'home') {
      head.append(split ? el('h2', '', 'New Chat') : workspaceNav(), controls);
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
      const words = el('div', 'owc-head-words'), name = el('b', '', chair ? chairName() : t ? t.title : 'New chat');
      if (t && !chair) name.append(el('small', '', chat.project(t.projectId).name));
      words.append(name, el('span', 'owc-head-sub', t ? headLine(t) : asDefault ? (touring() ? (tour?.naming ? 'Choosing a name' : 'Showing you around') : 'At his desk. Ask him anything.') : `Starting in ${chat.project(projectId).name}`));
      main.append(faceFor(t), words);
      // He keeps a desk in the city: one click and you are standing in front of it.
      if (chair && hooks.visitMaster && !touring()) { const visit = link('Visit', 'visit-master'); visit.title = `Go to ${theChairs()} desk`; main.append(visit); }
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

  function highlightSearch(into: HTMLElement, text: string) {
    const query = searchQuery.trim();
    const literal = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = new RegExp(literal, 'iu').exec(text);
    if (!match) { into.textContent = text; return; }
    into.append(text.slice(0, match.index), el('strong', '', match[0]), text.slice(match.index + match[0].length));
  }

  function renderSearchResults(list: HTMLElement) {
    const normal = list.querySelector<HTMLElement>('.owc-list-normal')!;
    const results = list.querySelector<HTMLElement>('.owc-search-results')!;
    const searching = searchQuery.trim().length >= 2;
    normal.hidden = searching;
    results.hidden = !searching;
    results.replaceChildren();
    if (!searching) return;
    const needle = searchQuery.trim().toLowerCase();
    if (section === 'projects') {
      for (const p of chat.projects) {
        if (!p.name.toLowerCase().includes(needle)) continue;
        const start = el('button', 'owc-opt owc-search-hit', p.name);
        start.type = 'button';
        start.dataset.act = 'new';
        start.dataset.pid = p.id;
        start.append(el('small', '', 'New chat'));
        results.append(start);
      }
    }
    const hits = searchHits?.filter(hit => section === 'projects' ||
      hit.threadId !== defaultId && (section === 'history' || pins.has(hit.threadId)));
    if (!hits?.length) {
      if (results.childElementCount) return;
      const words = searchProblem ? 'Search could not be reached' : searchHits ? 'No chats found' : 'Searching chats';
      results.append(el('p', 'owc-search-note', words));
      return;
    }
    // One chat found by its name and by what was said in it is listed by what was said (at most three places).
    const said = new Map<string, number>();
    for (const hit of hits) if (hit.messageId) said.set(hit.threadId, 0);
    for (const hit of hits) {
      if (!hit.messageId && said.has(hit.threadId)) continue;
      if (hit.messageId) { const n = said.get(hit.threadId) ?? 0; if (n >= 3) continue; said.set(hit.threadId, n + 1); }
      const row = el('button', 'owc-opt owc-search-hit');
      row.type = 'button';
      row.dataset.act = 'thread';
      row.dataset.id = hit.threadId;
      if (hit.messageId) row.dataset.mid = hit.messageId;
      const words = el('span', 'owc-search-words');
      const title = el('span', 'owc-search-line');
      highlightSearch(title, hit.title);
      words.append(title);
      const found = section === 'history' && chat.thread(hit.threadId);
      if (found) words.append(el('small', 'owc-search-line', chat.project(found.projectId).name));
      if (hit.snippet) {
        const snippet = el('small', 'owc-search-line');
        // What was said, without the marks it was written with.
        highlightSearch(snippet, hit.snippet.replace(/\*\*|`/g, '').replace(/(^|\s)[#>-]+\s/g, '$1').trim());
        words.append(snippet);
      }
      row.append(words);
      results.append(row);
    }
  }

  function setSearchQuery(value: string) {
    if (searchQuery === value) return;
    searchQuery = value;
    searchHits = null;
    searchProblem = false;
    window.clearTimeout(searchTimer);
    searchRequest?.abort();
    const update = () => {
      for (const list of [homeList, sideList]) {
        const field = list.querySelector<HTMLInputElement>('.owc-chat-search');
        if (!field) continue;
        if (field.value !== value) field.value = value;
        renderSearchResults(list);
      }
    };
    update();
    const query = value.trim();
    if (query.length < 2) return;
    const request = new AbortController();
    searchRequest = request;
    searchTimer = window.setTimeout(async () => {
      try {
        const res = await (DEMO ? demoFetch : fetch)(`/api/chat/search?q=${encodeURIComponent(query)}`, { signal: request.signal });
        if (!res.ok) throw new Error(String(res.status));
        const { hits } = await res.json() as { hits: ChatSearchHit[] };
        if (request.signal.aborted) return;
        searchHits = hits;
      } catch {
        if (request.signal.aborted) return;
        searchProblem = true;
      }
      update();
    }, 120);
  }

  function focusChatSearch(query: string) {
    if (!split && view !== 'home') show('home');
    setSearchQuery(query);
    const focus = () => {
      if (!open || (!split && view !== 'home') || searchQuery !== query) return;
      const field = (split ? sideList : homeList).querySelector<HTMLInputElement>('.owc-chat-search');
      field?.focus();
      field?.setSelectionRange(query.length, query.length);
    };
    if (chat.loaded) focus();
    else void chat.refresh().then(focus);
  }

  /** The whole list, into the window (when it is narrow) or the column beside the chat (when it is wide). */
  function listInto(wrap: HTMLElement) {
    let normal = wrap.querySelector<HTMLElement>('.owc-list-normal');
    if (!normal) {
      const field = el('input', 'owc-chat-search');
      field.type = 'text';
      field.placeholder = 'Search chats';
      field.setAttribute('aria-label', 'Search chats');
      field.autocomplete = 'off';
      field.value = searchQuery;
      field.addEventListener('input', () => setSearchQuery(field.value));
      field.addEventListener('keydown', (ev) => {
        if (ev.key !== 'Escape' || ev.isComposing) return;
        ev.preventDefault();
        ev.stopPropagation();
        setSearchQuery('');
      });
      const results = el('div', 'owc-search-results');
      results.setAttribute('aria-live', 'polite');
      normal = el('div', 'owc-list-normal');
      const tools = el('div', 'owc-list-tools');
      const sort = el('select', 'owc-sort');
      sort.setAttribute('aria-label', 'Sort by');
      for (const [key, title] of [['recent', 'Recent'], ['name', 'A–Z'], ['working', 'Working first']]) sort.add(new Option(title, key));
      sort.value = order;
      sort.onchange = () => { order = sort.value as Order; remember(); render(); };
      const plus = control('folders', 'Add a project', '<path d="M5 12h14M12 5v14"/>');
      tools.append(field, sort, plus);
      wrap.append(tools, results, normal);
    }
    const field = wrap.querySelector<HTMLInputElement>('.owc-chat-search')!;
    field.placeholder = section === 'pinned' ? 'Find pinned chats' : section === 'history' ? 'Search past chats' : 'Find projects or chats';
    field.setAttribute('aria-label', field.placeholder);
    wrap.querySelector<HTMLSelectElement>('.owc-sort')!.value = order;
    wrap.querySelector<HTMLButtonElement>('[data-act="folders"]')!.hidden = section !== 'projects';
    renderSearchResults(wrap);
    wrap = normal;
    wrap.replaceChildren();
    const data = workspace(chat.projects, chat.threads, defaultId, pins, order);
    const withPin = (t: ChatThreadInfo, context = false) => {
      const line = el('div', 'owc-thread-line');
      const row = rowFor(t);
      makeDraggable(row, { thread: t.id });
      if (context) row.querySelector('.owc-row-main')!.append(el('small', '', chat.project(t.projectId).name));
      const pin = control('pin', pins.has(t.id) ? 'Unpin chat' : 'Pin chat', '<path d="M6 4h12v16l-6-4-6 4z"/>');
      pin.dataset.id = t.id;
      pin.setAttribute('aria-pressed', String(pins.has(t.id)));
      line.append(row, pin);
      return line;
    };
    if (section === 'history') {
      const chats = data.history;
      if (!chats.length) wrap.append(el('p', 'owc-quiet', DEMO
        ? 'Start a demo task in Projects. Its chat stays here until you close this tab.'
        : 'Start a chat in Projects to see it here.'));
      for (const t of chats) wrap.append(withPin(t, true));
      return;
    }
    if (section === 'pinned') {
      if (!data.pinned.length) wrap.append(el('p', 'owc-quiet', 'Pin a chat from its project to keep it here.'));
      for (const t of data.pinned) wrap.append(withPin(t, true));
      return;
    }
    // Work elsewhere that waits for you is never out of sight.
    const waiting = hooks.inboxCount?.() ?? 0;
    if (waiting && hooks.openInbox) {
      const inbox = el('button', 'owc-link owc-inbox', `Inbox · ${waiting} waiting`);
      inbox.type = 'button';
      inbox.dataset.act = 'inbox';
      wrap.append(inbox);
    }
    for (const { project: p, chats: mine } of data.groups) {
      if (!mine.length && p.id === 'general' && chat.projects.length > 1 && projectId !== 'general') continue;
      const shut = closed.has(p.id);
      const group = el('section', `owc-proj${p.id === projectId && view === 'home' ? ' on' : ''}${shut ? ' shut' : ''}`);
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
      fresh.setAttribute('aria-label', 'New chat in ' + p.name);
      fresh.title = 'Start an agent in ' + p.name;
      fresh.type = 'button';
      fresh.dataset.act = 'new';
      fresh.dataset.pid = p.id;
      top.append(fold, fresh);
      group.append(top);
      if (!shut) for (const t of mine) group.append(withPin(t));
      wrap.append(group);
    }
  }

  // ---------- usage: how much of each plan is used, at the bottom of the list ----------
  let usage: UsageReport | null = null, usageAt = 0, usageAsked = 0, usageBusy = false, usageFailed = false;
  let usageShut = (localStorage.getItem('ow.chat.usage') ?? (DEMO ? 'shut' : 'open')) === 'shut';
  const untilText = (iso?: string) => {
    const left = iso ? Date.parse(iso) - Date.now() : NaN;
    if (!Number.isFinite(left) || left <= 0) return '';
    const h = left / 3600_000;
    return h < 1 ? `resets in ${Math.max(1, Math.round(left / 60_000))} min` : h < 36 ? `resets in ${Math.round(h)} h` : `resets in ${Math.round(h / 24)} days`;
  };
  function usageInto(box: HTMLElement) {
    box.replaceChildren();
    box.classList.toggle('shut', usageShut);
    const list = usage?.providers ?? [];
    const head = el('button', 'owc-usage-head');
    head.type = 'button';
    head.dataset.act = 'usage-fold';
    head.setAttribute('aria-expanded', String(!usageShut));
    head.title = usageShut ? 'Show how much of each plan is used' : 'Fold this away';
    head.append(el('b', '', 'Usage'));
    // Folded, one line still says the most used window of each plan.
    const most = list.filter((p) => p.windows.length).map((p) => `${p.name} ${Math.max(...p.windows.map((w) => w.usedPercent))}%`).join(' · ');
    head.append(el('span', 'owc-usage-sum', usageShut ? most || (usageBusy ? 'Checking' : '') : usageBusy ? 'Checking' : ''));
    box.append(head);
    if (usageShut) return;
    const bodyEl = el('div', 'owc-usage-body');
    if (!list.length) bodyEl.append(el('p', 'owc-usage-note', usageBusy ? 'Checking your plans' : usageFailed ? 'Usage could not be read just now.' : usage ? 'Sign in to Claude or Codex and their plan usage shows here.' : ''));
    for (const p of list) {
      const name = el('div', 'owc-usage-prov');
      name.append(el('b', '', p.name));
      if (p.plan) name.append(el('small', '', p.plan));
      bodyEl.append(name);
      if (!p.windows.length) bodyEl.append(el('p', 'owc-usage-note', p.note === 'Not available' || !p.note ? 'This plan does not report its usage.' : p.note));
      for (const w of p.windows) {
        const row = el('div', 'owc-usage-row');
        const until = untilText(w.resetsAt);
        row.title = `${w.usedPercent}% of the ${w.label.toLowerCase()} limit used${w.resetsAt ? `. Resets ${new Date(w.resetsAt).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}` : ''}`;
        row.dataset.tone = w.usedPercent >= 95 ? 'bad' : w.usedPercent >= 80 ? 'warn' : 'ok';
        const words = el('div', 'owc-usage-words');
        words.append(el('span', '', until ? `${w.label} · ${until}` : w.label), el('em', '', `${w.usedPercent}%`));
        const meter = el('i', 'owc-meter');
        meter.setAttribute('role', 'meter');
        meter.setAttribute('aria-valuemin', '0'); meter.setAttribute('aria-valuemax', '100'); meter.setAttribute('aria-valuenow', String(w.usedPercent));
        meter.setAttribute('aria-label', `${p.name} ${w.label}`);
        const fill = el('i', '');
        fill.style.width = `${Math.max(2, w.usedPercent)}%`;
        meter.append(fill);
        row.append(words, meter);
        bodyEl.append(row);
      }
    }
    if (usage) {
      const footEl = el('p', 'owc-usage-foot');
      const mins = Math.round((Date.now() - usageAt) / 60_000);
      const again = el('button', 'owc-link', usageBusy ? 'Checking' : 'Refresh');
      again.type = 'button';
      again.dataset.act = 'usage-refresh';
      again.disabled = usageBusy;
      footEl.append(el('span', '', mins < 1 ? 'Checked just now' : `Checked ${mins} min ago`), again);
      bodyEl.append(footEl);
      // The web demo has no plans to read: its meters are a sample, and say so.
      if (DEMO) bodyEl.append(el('p', 'owc-usage-note', 'Sample numbers. In the app these are your own plans.'));
    }
    box.append(bodyEl);
  }
  const drawUsage = () => root.querySelectorAll<HTMLElement>('.owc-usage').forEach(usageInto);
  /** Ask the server how the plans stand: a cached answer is fine, unless `fresh` (a turn just ended, or Refresh). */
  async function loadUsage(fresh = false) {
    if (usageBusy || (!fresh && usage && Date.now() - usageAt < 5 * 60_000)) return;
    usageBusy = true;
    usageAsked = Date.now();
    drawUsage();
    try {
      const res = await (DEMO ? demoFetch : fetch)(`/api/usage${fresh ? '?refresh=1' : ''}`);
      if (!res.ok) throw new Error(String(res.status));
      usage = (await res.json()) as UsageReport;
      usageAt = Date.now();
      usageFailed = false;
    } catch { usageFailed = true; }
    usageBusy = false;
    drawUsage();
  }
  // While the window is open the numbers stay fresh, and the "checked" line keeps the time.
  setInterval(() => { if (open && !away()) { void loadUsage(); drawUsage(); } }, 60_000);

  // ---------- the web demo: chats to ask with one tap, since no model of the visitor's own can answer there ----------
  /** The sample chats still to ask, with what the page is and where the app is. `to`: only the ones for the Chairman, or all. */
  function samplesInto(into: HTMLElement, only: 'chair' | 'all') {
    const left = demoSamples().filter((x) => only === 'all' || x.to === 'chair');
    for (const sample of left) {
      const b = el('button', 'owc-starter owc-sample');
      b.type = 'button';
      b.dataset.act = 'sample';
      b.dataset.sid = sample.id;
      b.append(el('span', '', sample.ask), el('small', '', sample.shows));
      if (sample.to !== 'chair') makeDraggable(b, { sample: sample.id });
      into.append(b);
    }
    return left.length;
  }
  function demoBlock() {
    const block = el('div', 'owc-empty owc-samples');
    const left = demoSamples().length;
    block.append(el('p', 'owc-demo-note', left ? 'Click or drag to a building · Scripted replies' : 'Demo complete · Replies were scripted'));
    const samples = el('div', 'owc-demo-list');
    samplesInto(samples, 'all');
    const more = el('details', 'owc-demo-more');
    more.open = expandedDemo;
    more.ontoggle = () => { if (more.isConnected) expandedDemo = more.open; };
    more.append(el('summary', '', 'More examples'));
    for (const row of [...samples.querySelectorAll<HTMLElement>('.owc-sample')]) {
      if (['bookings', 'fix', 'waitlist'].includes(row.dataset.sid!)) {
        const note = row.querySelector('small')!;
        row.title = note.textContent!;
        note.textContent = row.title.split(' · ')[0];
      } else more.append(row);
    }
    block.append(samples);
    if (more.childElementCount > 1) { if (!samples.childElementCount) more.open = true; block.append(more); }
    const get = el('div', 'owc-get');
    get.innerHTML = `<a class="owc-send" data-get="mac" href="${REPO_URL}/releases/latest" target="_blank" rel="noopener">Download app</a><a class="owc-link" data-get="github" href="${REPO_URL}" target="_blank" rel="noopener">View on GitHub</a>`;
    get.querySelector('[data-get="mac"]')!.addEventListener('click', (event) => {
      event.preventDefault();
      showDownloads();
    });
    if (demoBegun()) { const again = el('button', 'owc-link', 'Start over'); again.type = 'button'; again.dataset.act = 'demo-reset'; again.title = 'Clear these chats and ask the samples again'; get.append(again); }
    block.append(get);
    return block;
  }
  /** Ask one sample: the Chairman's go to him, the others start a chat in their project with their model and mode. */
  function askSample(sample: DemoSample) {
    if (starting || barStarting) return;
    track('demo_sample', { id: sample.id });
    if (sample.to === 'chair') { tell(sample.ask); return; }
    if (!chat.projects.some((p) => p.id === sample.to)) return;
    const was = { model: draftModel, mode: draftMode };
    draftModel = sample.model;
    draftMode = sample.mode;
    newChat(sample.to);
    void send(sample.ask);
    // The sample's model and mode are its own: the next chat you start yourself begins as you left things.
    draftModel = was.model;
    draftMode = was.mode;
    remember();
  }

  function renderHome() {
    if (homeWrap.parentElement !== body) body.replaceChildren(homeWrap);
    // Keep the list mounted while rebuilding the content around it, so typing keeps its caret.
    for (const child of [...homeWrap.children]) if (child !== homeList) child.remove();
    const wrap = document.createDocumentFragment();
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
      if (DEMO && (split || section === 'projects')) wrap.append(demoBlock());
      if (split && !DEMO) {
        // The list is beside this: here a new chat starts.
        const start = el('div', 'owc-empty');
        start.append(el('h3', '', 'What Should We Work On?'), el('p', '', `A new chat in ${chat.project(projectId).name}. An agent wakes up, heads to the project building and gets to work where you can watch.`));
        starters(start);
        wrap.append(start);
      } else if (!split) {
        if (!chat.threads.length && !chat.setupHint && !DEMO && section !== 'history') {
          const empty = el('div', 'owc-empty');
          empty.append(el('h3', '', 'The City Is Quiet'), el('p', '', 'Say what you need below. An agent wakes up, heads to the project building and gets to work where you can watch.'));
          starters(empty);
          wrap.append(empty);
        }
        if (homeList.parentElement !== homeWrap) homeWrap.append(homeList);
        listInto(homeList);
        const used = el('section', 'owc-usage');
        used.setAttribute('aria-label', 'How much of each plan is used');
        usageInto(used);
        homeWrap.append(used);
      }
    }
    homeList.hidden = split || !chat.loaded;
    if (!split && DEMO && homeList.parentElement === homeWrap) homeList.after(wrap);
    else homeWrap.prepend(wrap);
  }
  /** The list beside the open chat, in a window wide enough for both. */
  function renderSide() {
    if (!split) return;
    const y = sideList.scrollTop;
    if (chat.loaded) listInto(sideList);
    sideList.scrollTop = y;
    drawUsage();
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
    wrap.append(el('p', 'owc-quiet', DEMO
      ? 'A project is a folder on your computer. Its agents read and work inside it, and it gets a building in the city. This preview has sample folders to add.'
      : 'A project is a folder on this computer. Its agents read and work inside it, and it gets a building in the city.'));
    const form = el('form', 'owc-path');
    form.innerHTML = '<input type="text" name="dir" placeholder="Paste a folder path" aria-label="Folder path" autocomplete="off" spellcheck="false"><button type="submit" class="owc-send">Add</button>';
    // There are no folders to paste a path to on the web demo.
    if (!DEMO) wrap.append(form);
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
    wrap.append(el('h3', '', DEMO ? 'Sample Folders' : 'On This Computer'));
    if (!folders) wrap.append(el('p', 'owc-quiet', 'Looking for project folders'));
    else if (!rest.length) wrap.append(el('p', 'owc-quiet', DEMO ? 'Every sample folder is in the city.' : 'No other project folders were found in your home folder. Paste a path above.'));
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
      const under = el('div', 'owc-reply-foot');
      under.append(copy);
      const took = tookText(m.usage);
      if (took) { const words = el('span', 'owc-took', took.text); words.title = took.title; under.append(words); }
      art.append(under);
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
    // The cursor was in his setup (the box for his name, one of the answers): it stays there through the redraw.
    const held = tour && tour.el.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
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
    } else if (!threadId && tour) {
      // He is showing you around, or asking for his name.
      list.append(tour.el);
    } else if (!threadId) {
      // The Chairman before his first message.
      const empty = el('div', 'owc-empty');
      empty.append(el('h3', '', TheChair()), el('p', '', 'The master agent. He needs no project, knows what every other chat is doing, and hears what you type into the small bar.'));
      // On the web demo his starters are the sample chats that are his, sent with one tap.
      if (!DEMO || !samplesInto(empty, 'chair')) for (const text of STARTERS) { const b = el('button', 'owc-starter', text); b.type = 'button'; b.dataset.act = 'starter'; empty.append(b); }
      list.append(empty);
    } else if (!msgs) {
      list.append(el('p', 'owc-quiet', 'Opening the chat'));
    } else {
      msgs.forEach((m, i) => list.append(messageEl(m, t, i === msgs.length - 1)));
      list.append(...queuedEls(t));
      if (sending) list.append(bubble(sending, true));
    }
    body.append(list);
    if (held?.isConnected) held.focus({ preventScroll: true });
    toEnd();
  }

  // ---------- his tour at the first launch ----------
  /** The tour has the page: the box you type in waits until his last question is answered. */
  const touring = () => !!tour && !tour.done && view === 'thread' && !threadId && asDefault;
  /** He is on the page: his setup has the middle of the window. */
  const withHim = () => view === 'thread' && !threadId && asDefault;
  function beginTour(only: 'all' | 'name' = 'all') {
    // The first setup is kept as it goes and goes on from where it was left. Taken again from the menu, it starts over.
    const first = only === 'all' && !chat.welcomed;
    tourOut = false;
    tour = startTour({
      face: () => faceFor(null),
      name: () => givenChairName(),
      facts: () => ({
        keys: phone() ? null : hooks.tourKeys?.() ?? null,
        models: chat.models,
        defaultModel: chat.model(draftModel)?.id ?? null,
        setupHint: chat.setupHint,
        projects: chat.projects.filter((p) => p.dir),
        alerts: { can: canNotify(), on: prefs.notify && canNotify() && Notification.permission === 'granted' },
      }),
      moved: () => { if (!withHim()) return; renderHead(); renderTools(); requestAnimationFrame(toEnd); },
      named: (name, how) => {
        void chat.saveChair({ name, welcomed: true, how: only === 'name' ? undefined : how }).catch((e: Error) => { problem = e.message; renderTools(); });
        render();
        if (open && !foot.hidden) input.focus({ preventScroll: true });
      },
      pickModel: (id) => { draftModel = id; remember(); },
      connectModel: hooks.openSettings ? () => hooks.openSettings?.('agents') : undefined,
      recheckModels: () => chat.refresh(false, true),
      // Folders are looked for only now that they are asked for (the computer may ask to allow it).
      findFolders: () => chat.folders(),
      addProject: async (dir) => { const p = await chat.addProject(dir); projectId = p.id; remember(); return p; },
      chooseFolder: () => { tourOut = true; show('folders'); },
      setAlerts: (on) => setNotify(on),
      saved: (progress) => { if (first) chat.saveTour(progress); },
      did: (step, what, n) => track('onboarding', { step, did: what, first, ...(n == null ? {} : { n }) }),
      starters: STARTERS,
    }, only, first ? chat.tour : null);
    if (!open) {
      // He pops up as a window over the city, whatever the window was last time (that is kept for next time).
      const was = lastMode;
      setMode('win', false);
      lastMode = was;
    }
    show('thread', null, true);
    tour.focus();
  }
  function maybeTour() {
    if (!open || !tourAsked || tour || !chat.loaded || chat.welcomed || starting || barStarting) return;
    tourAsked = false;
    beginTour();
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
      const b = el('button', 'owc-pick');
      b.append(el('span', '', value));
      b.type = 'button';
      b.dataset.act = act;
      b.title = label;
      b.setAttribute('aria-label', `${label}: ${value}`);
      b.setAttribute('aria-haspopup', 'listbox');
      b.insertAdjacentHTML('beforeend', svg('<path d="m6 9 6 6 6-6"/>', 14));
      return b;
    };
    const hidden = view === 'folders' || view === 'rules' || view === 'custom' || touring();
    foot.hidden = hidden;
    if (hidden) return;
    const picks = el('div', 'owc-picks');
    if (view === 'home') picks.append(pick('Project', chat.project(projectId).name, 'pick-project'));
    const model = pickedModel();
    picks.append(pick('Model', modelWords(model, pickedOptions()), 'pick-model'));
    const mode = pickedMode();
    if (model?.agent) picks.append(pick('Mode', mode === 'plan' ? 'Plan' : 'Work', 'pick-mode'));
    if (filesFor() && mode !== 'plan') picks.append(pick('Access', ACCESS[t ? t.access : draftAccess][0], 'pick-access'));
    tools.append(picks);
    if (speakBox) tools.append(speakBox);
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

  function composerProject() {
    const t = view === 'thread' ? current() : null;
    return chat.project(t ? t.projectId : view === 'thread' && asDefault ? 'general' : projectId);
  }

  function setComposerMode(next: ChatMode) {
    const t = view === 'thread' ? current() : null;
    if (t) void chat.patch(t.id, { mode: next }).then(renderTools, () => null);
    else draftMode = next;
    remember();
    setPop(null);
    renderTools();
    input.focus();
  }

  function toggleUsage() {
    usageShut = !usageShut;
    try { localStorage.setItem('ow.chat.usage', usageShut ? 'shut' : 'open'); } catch { /* private mode */ }
    drawUsage();
  }

  function newChat(pid: string) {
    section = 'projects';
    setSearchQuery('');
    closed.delete(pid);
    show('home', null, false, undefined, pid);
  }

  function composerCommands() {
    return [
      { name: 'new', description: 'New chat in this project', run: () => newChat(composerProject().id) },
      mode === 'full'
        ? { name: 'window', description: 'Back to a window', run: () => setMode('win') }
        : { name: 'full', description: 'Chat over the whole screen', run: () => setMode('full') },
      { name: 'plan', description: 'Plan first, change nothing', run: () => setComposerMode('plan') },
      { name: 'work', description: 'Switch back to work mode', run: () => setComposerMode('work') },
      { name: 'model', description: 'Choose the model', run: () => setPop('model') },
      { name: 'project', description: 'Add a project', run: () => show('folders') },
      { name: 'usage', description: 'Check plan usage now', run: () => { if (usageShut) toggleUsage(); void loadUsage(true); } },
      { name: 'search', description: 'Search every chat', run: () => focusChatSearch('') },
    ];
  }

  function clearComposerMenu() {
    window.clearTimeout(composerMenu?.timer);
    composerMenu?.request?.abort();
    composerMenu = null;
  }

  function replaceComposerText(text: string, start: number, end: number) {
    if (pop === 'composer') setPop(null);
    input.setRangeText(text, start, end, 'end');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function slashSearchQuery() {
    return /^\/search[ \t]+([\s\S]*)$/i.exec(input.value)?.[1];
  }

  function updateComposerMenu() {
    if (!open || foot.hidden || document.activeElement !== input || (pop && pop !== 'composer')) return;
    const cursor = input.selectionStart;
    const value = input.value;
    const collapsed = cursor === input.selectionEnd;
    const slash = collapsed ? matchSlash(value, cursor) : null;
    const mention = collapsed && !slash ? /(?:^|\s)@([^\s@]*)$/.exec(value.slice(0, cursor)) : null;
    const project = composerProject();
    const key = slash || mention ? JSON.stringify([draftKey(), project.id, mode, value, cursor]) : '';
    if (composerMenu?.key === key) return;
    if (!key || dismissedTrigger === key) {
      if (!key) dismissedTrigger = '';
      if (pop === 'composer') setPop(null);
      return;
    }
    dismissedTrigger = '';
    clearComposerMenu();
    const menu: ComposerMenu = { key, kind: slash ? 'commands' : 'files', rows: [], at: 0 };
    composerMenu = menu;
    pop = 'composer';
    if (slash) {
      const end = cursor + (/^[a-z]*/i.exec(value.slice(cursor))?.[0].length ?? 0);
      menu.rows = rankCommands(slash.query, composerCommands()).map((command) => ({
        label: `/${command.name}`, detail: command.description,
        apply: () => {
          const query = command.name === 'search' ? slashSearchQuery() : undefined;
          replaceComposerText('', 0, query === undefined ? end : value.length);
          if (query === undefined) command.run();
          else focusChatSearch(query);
        },
      }));
      if (!menu.rows.length) menu.note = 'No matching command';
    } else if (!project.dir) menu.note = 'This chat has no project folder';
    else {
      const query = mention![1];
      const start = cursor - query.length - 1;
      const end = cursor + (/^\S*/.exec(value.slice(cursor))?.[0].length ?? 0);
      const request = new AbortController();
      menu.request = request;
      menu.note = 'Finding files';
      menu.timer = window.setTimeout(async () => {
        try {
          const res = await (DEMO ? demoFetch : fetch)(`/api/chat/projects/${encodeURIComponent(project.id)}/files?q=${encodeURIComponent(query)}`, { signal: request.signal });
          if (!res.ok) throw new Error(String(res.status));
          const { files } = await res.json() as { files: string[] };
          if (composerMenu !== menu) return;
          menu.rows = files.map((path) => {
            const slashAt = path.lastIndexOf('/');
            return {
              label: path.slice(slashAt + 1), detail: slashAt < 0 ? undefined : path.slice(0, slashAt),
              apply: () => replaceComposerText(`${path} `, start, end + (value[end] === ' ' ? 1 : 0)),
            };
          });
          menu.note = menu.rows.length ? undefined : 'No file by that name';
        } catch {
          if (composerMenu !== menu) return;
          menu.note = 'Files could not be reached';
        }
        menu.request = undefined;
        renderPop();
      }, 120);
    }
    popEl.scrollTop = 0;
    renderPop();
  }

  function pickComposerOption(index: number) {
    const menu = composerMenu;
    updateComposerMenu();
    if (composerMenu === menu) menu?.rows[index]?.apply();
  }

  function composerMenuKey(ev: KeyboardEvent): boolean {
    updateComposerMenu();
    const menu = composerMenu;
    if (menu && ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopPropagation();
      dismissedTrigger = menu.key;
      setPop(null);
      return true;
    }
    if (menu?.rows.length && (ev.key === 'ArrowDown' || ev.key === 'ArrowUp')) {
      ev.preventDefault();
      const len = menu.rows.length;
      menu.at = (menu.at + (ev.key === 'ArrowDown' ? 1 : len - 1)) % len;
      renderPop();
      popEl.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      return true;
    }
    if (!ev.shiftKey && (ev.key === 'Enter' || ev.key === 'Tab')) {
      const query = slashSearchQuery();
      if (query !== undefined && (!pop || pop === 'composer')) {
        ev.preventDefault();
        replaceComposerText('', 0, input.value.length);
        focusChatSearch(query);
        return true;
      }
      if (menu?.rows.length) {
        ev.preventDefault();
        pickComposerOption(menu.at);
        return true;
      }
      if (menu?.request && ev.key === 'Enter') {
        ev.preventDefault();
        return true;
      }
    }
    return false;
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
    const menu = pop === 'composer' ? composerMenu : null;
    popEl.hidden = !pop;
    popEl.replaceChildren();
    const top = pop === 'more' || pop === 'menu' || pop === 'delete';
    popEl.className = `owc-pop${top ? ' top' : ''}${menu ? ' owc-completions' : ''}`;
    input.removeAttribute('aria-controls');
    input.removeAttribute('aria-activedescendant');
    // The window is only as tall as what is in it: a menu gets the room it needs while it is open.
    panel.dataset.pop = pop ? (top ? 'top' : 'low') : '';
    if (!pop) return;
    const t = view === 'thread' ? current() : null;
    if (menu) {
      if (menu.note) {
        const note = el('p', 'owc-completion-note', menu.note);
        note.setAttribute('role', 'status');
        popEl.append(note);
      } else {
        const list = el('div', `owc-completion-list ${menu.kind}`);
        list.id = 'owc-composer-choices';
        list.setAttribute('role', 'listbox');
        list.setAttribute('aria-label', menu.kind === 'commands' ? 'Commands' : 'Project files');
        menu.rows.forEach(({ label, detail }, i) => {
          const row = option(label, 'composer-option', { index: String(i) }, i === menu.at, detail);
          row.id = `owc-composer-choice-${i}`;
          row.tabIndex = -1;
          list.append(row);
        });
        popEl.append(list);
        input.setAttribute('aria-controls', list.id);
        input.setAttribute('aria-activedescendant', `owc-composer-choice-${menu.at}`);
      }
    } else if (pop === 'model') {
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
      if (hooks.openSettings) { const add = option(DEMO ? 'Use your own models in the app' : 'Connect another model', 'settings', {}, false); add.classList.add('quiet'); popEl.append(add); }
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
      popEl.append(option(chat.instructions || chat.project(projectId).instructions ? 'Instructions' : 'Add instructions', 'rules', {}, false), option('Customize', 'custom', {}, false), DEMO ? option('Use your own models', 'settings', {}, false, 'In the OpenWorld app') : option('Connect a model', 'settings', {}, false));
      // With something waiting the inbox is at the top of the list already.
      if (hooks.openInbox && !waiting) popEl.append(option('Inbox', 'inbox', {}, false));
      if (hooks.showResidents) popEl.append(option('Residents', 'residents', {}, false));
      // His tour sets up the app (models, folders, alerts): there is nothing to set up on the web demo.
      if (!DEMO) popEl.append(option('Take the tour', 'tour', {}, false, `${TheChair()} shows you around`));
      popEl.append(option(`Rename ${theChair()}`, 'chair-name', {}, false));
      popEl.append(option('Settings', 'all-settings', {}, false));
    } else if (pop === 'more') {
      const chair = !!t && t.id === defaultId;
      if (t && !chair) popEl.append(option(pins.has(t.id) ? 'Unpin chat' : 'Pin chat', 'pin', { id: t.id }, false));
      if (chair && hooks.visitMaster) popEl.append(option(`Visit ${theChair()}`, 'visit-master', {}, false, 'Stand before his desk'));
      else if (hooks.watch) popEl.append(option('Watch in the city', 'watch', {}, false));
      // The Chairman's chat is the one the bar talks to: any chat can take that place, and it can be started over.
      popEl.append(option('Rename', 'rename', {}, false), chair ? option(`Start over with ${theChair()}`, 'fresh-default', {}, false, 'This chat stays in the list') : option(`Make this ${theChairs()} chat`, 'make-default', {}, false, 'The bar talks to it'));
      if (chair) popEl.append(option(`Rename ${theChair()}`, 'chair-name', {}, false, 'What you call him'));
      if (chair && !DEMO) popEl.append(option('Take the tour', 'tour', {}, false, 'He shows you around'));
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
  const setPop = (next: Pop) => { clearComposerMenu(); pop = pop === next ? null : next; modelFilter = ''; renderPop(); };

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
    if (!open) { renderFind(); renderPeek(); return; }
    panel.dataset.view = view;
    renderHead();
    renderSide();
    renderBody();
    renderTools();
    renderPop();
  }

  /** Go to a page of the window. `fresh`: a thread page with no thread yet is the Chairman's chat about to start. */
  function show(next: View, id: string | null = threadId, fresh = false, messageId?: string, destination?: string) {
    drafts.set(draftKey(), input.value);
    if (destination) projectId = destination;
    view = next;
    asDefault = next === 'thread' && !id && fresh;
    // His tour is over (or it was only his name, asked again): leaving his page puts it away. The first tour waits for you.
    if (tour && !asDefault && (tour.done || chat.welcomed) && !(tourOut && next === 'folders')) tour = null;
    if (next !== 'folders' || !tour) tourOut = false;
    clearComposerMenu();
    dismissedTrigger = '';
    pop = null;
    renaming = false;
    problem = null;
    sending = null;
    const jump = () => {
      if (!messageId || view !== 'thread' || threadId !== id) return;
      body.querySelector(`article.owc-msg[data-mid="${CSS.escape(messageId)}"]`)?.scrollIntoView({ block: 'center', behavior: 'instant' });
    };
    if (next === 'thread') {
      threadId = id;
      if (id && !chat.messages(id)) void chat.read(id).then(jump, (e: Error) => { problem = e.message; renderTools(); });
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
    if (open && next !== 'folders' && next !== 'rules' && next !== 'custom' && !touring()) input.focus({ preventScroll: true });
    jump();
  }

  /** Put the window away as the bar, open it as a window, or open it over the whole screen. */
  function setMode(next: Mode, focus = true) {
    if (next === 'full' && phone()) next = 'win';
    if (next === mode) { if (open && focus) input.focus({ preventScroll: true }); return; }
    const was = open;
    mode = next;
    open = mode !== 'min';
    rest(!open);
    if (mode !== 'min') lastMode = mode;
    root.classList.toggle('open', open);
    root.classList.toggle('full', mode === 'full');
    document.body.classList.toggle('chat-open', open);
    bar.hidden = open;
    slot.hidden = open;
    panel.hidden = !open;
    // The window has the whole chat in it: what was open under the bar steps away for it.
    if (open) { finding = null; renderFind(); renderPeek(); void loadUsage(); }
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
      clearComposerMenu();
      pop = null;
      input.blur();
      renderBar();
      renderPeek();
      place();
    }
  }
  const setOpen = (on: boolean, focus = true) => setMode(on ? lastMode : 'min', focus);

  /**
   * Send from the bar, to whoever it is aimed at: a message in that chat, or the first message of a new one (the
   * Chairman's, or one in a project). The window stays away: the answer shows under the bar. `typed`: the words
   * came from the bar's box, which is emptied. Returns the chat they went to (null while a new one is being started).
   */
  function barSend(text: string, typed = true): string | null {
    if (!text || barStarting) return null;
    // Before the chats have loaded there is no telling who is who: the words wait in the window's box.
    if (!chat.loaded) { if (typed) quick.value = ''; setOpen(true); input.value = text; grow(); return null; }
    barProblem = null;
    const to = aim(), t = aimed();
    const model = chat.model(t ? t.model : draftModel);
    if (!model) {
      barProblem = chat.models.length ? 'That model is unavailable. Open the chat to choose another.' : chat.setupHint ?? 'No model is connected yet. Add one in Settings.';
      renderBar();
      return null;
    }
    if (typed) { quick.value = ''; lastSaid = text; growQuick(); }
    const failed = (e: unknown) => {
      const why = (e as Error).message;
      // Other words are in the box by now: they stay where they are, and these come back with the up arrow.
      if (quick.value.trim()) { lastSaid = text; barProblem = `Not sent to ${whoIs(to)}: ${why}`; return; }
      // The words are handed back rather than lost, with the bar back on whoever they were for.
      target = to;
      const now = aim();
      peekId = t && chat.thread(t.id) ? t.id : null;
      finding = null;
      quick.value = text;
      setWriting(true);
      barProblem = why;
      hooks.aimed?.(lineOf(now));
    };
    if (t) {
      const id = t.id;
      peekId = id;
      // While its agent is busy the message joins the queue; otherwise it shows at once, on its way.
      if (t.status !== 'running') barSent = text;
      if (!chat.messages(id)) void chat.read(id).catch(() => null);
      renderBar();
      renderPeek();
      void chat.send(id, text, { model: model.id, access: t.access, mode: t.mode, options: t.options, chair: id === defaultId }).catch(failed).finally(() => { barSent = null; renderBar(); renderPeek(); });
      return id;
    }
    const chair = to.kind === 'chair';
    barStarting = true;
    barSent = text;
    peekId = null;
    renderBar();
    renderPeek();
    void (async () => {
      try {
        let pid = to.kind === 'project' ? to.id : 'general';
        // A folder becomes a project with its first message, under the name its building carries.
        if (to.kind === 'folder') {
          pid = (await chat.addProject(to.dir, to.name)).id;
          if (target === to) target = { kind: 'project', id: pid };
          foundAt = 0;
          renderBar();
        }
        const made = await chat.create(pid, text, { model: model.id, access: draftAccess, mode: draftMode, options: modelOptions[model.id] ?? {}, chair });
        // The Chairman's first message starts his chat; a new chat in a project is the one the bar goes on talking
        // to, unless it was aimed somewhere else in the meantime.
        const still = aim();
        if (chair) { defaultId = made.id; if (still.kind === 'chair') peekId = made.id; }
        else if (still.kind === 'project' && still.id === pid) { target = { kind: 'thread', id: made.id }; peekId = made.id; }
        remember();
      } catch (e) { failed(e); }
      barStarting = false;
      barSent = null;
      renderBar();
      renderPeek();
    })();
    return null;
  }
  /** Enter in the bar: send what is there. With nothing there, it opens the window. */
  function quickSend() {
    const text = quick.value.trim();
    if (!text) { quick.value = ''; setOpen(true); return; }
    // A paste, autofill or restored draft may have skipped the @ chooser.
    const address = barAddress(quick.value, choices);
    if (address) {
      if (!address.pick || !chat.loaded) {
        barProblem = 'Choose a project or chat before sending.';
        setFinding({ query: address.name, typed: true, at: 0, rest: address.message });
        return;
      }
      choose(address.pick, address.message);
      if (!quick.value.trim()) return;
    }
    barSend(quick.value.trim());
  }
  /** Words for the Chairman (said aloud, or handed over by the city). */
  function tell(text: string) {
    if (!text) { setOpen(true); return; }
    // With the window away they go through the bar, and his answer shows under his line.
    if (!open) { if (!barStarting) aimAt({ kind: 'chair' }, { tell: true }); barSend(text, false); return; }
    // Before the chats have loaded there is no telling which one is the default: the words wait in the box.
    if (!chat.loaded) { input.value = text; grow(); return; }
    const first = defaultId ? chat.thread(defaultId) : null;
    if (first) show('thread', first.id); else show('thread', null, true);
    void send(text);
  }

  // A new task reuses only the request. Never transfer a provider session, earlier answers or queued work.
  async function startInBuilding(source: TaskSource, pid?: string) {
    const sample = source.sample && DEMO ? demoSamples().find(s => s.id === source.sample) : null;
    const t = source.thread ? chat.thread(source.thread) : null;
    if ((!sample && !t) || (t && t.id === defaultId) || root.querySelector('dialog[open]')) return;
    const list = chat.projects.filter(available);
    const model = chat.model(t?.model ?? sample?.model);
    const sheet = el('dialog', 'owc-handoff');
    sheet.setAttribute('aria-label', 'Start a new chat');
    const project = el('select');
    project.setAttribute('aria-label', 'Destination project');
    project.add(new Option('Choose a project', ''));
    for (const p of list) project.add(new Option(p.name, p.id));
    if (pid) project.value = pid;
    const folder = el('small');
    const request = el('textarea');
    request.rows = 4;
    request.setAttribute('aria-label', 'Request');
    const access = el('select');
    access.setAttribute('aria-label', 'Access');
    for (const a of ['read', 'edit', 'full'] as const) access.add(new Option(ACCESS[a][0], a));
    access.value = t?.access === 'full' ? 'read' : t?.access ?? 'edit';
    const mode = t?.mode ?? sample!.mode;
    access.hidden = !model?.agent || mode === 'plan';
    const info = el('p', '', [model?.label, MODE[mode][0], DEMO ? 'Scripted reply' : ''].filter(Boolean).join(' · '));
    const actions = el('div', 'owc-tools');
    const back = el('button', 'owc-link', 'Cancel');
    const start = el('button', 'owc-send', 'Start chat');
    const note = el('small');
    note.setAttribute('role', 'status');
    const update = () => {
      const p = list.find(p => p.id === project.value);
      folder.textContent = p?.dir ? short(p.dir) : '';
      start.disabled = !p || !model || !request.value.trim();
    };
    project.onchange = request.oninput = update;
    back.onclick = () => sheet.close();
    sheet.onclose = () => sheet.remove();
    sheet.onkeydown = ev => ev.stopPropagation();
    sheet.onclick = ev => ev.stopPropagation();
    actions.append(back, start);
    sheet.append(el('h2', '', 'Start a new chat'), project, folder, request, info, access, note, actions);
    root.append(sheet);
    update();
    sheet.showModal();
    if (!list.length || !model) {
      note.textContent = !list.length ? 'Add or reopen a project first.' : 'The original model is unavailable. Choose another model in the chat first.';
      return;
    }
    request.disabled = true;
    try {
      request.value = t ? lastRequest(chat.messages(t.id) ?? (await chat.read(t.id)).messages) : sample!.ask;
      request.disabled = false;
      note.textContent = t ? 'Only this request is copied. The original chat stays in its project.' : '';
      update();
    } catch { note.textContent = 'Could not load this chat. Close and try again.'; return; }
    start.onclick = async () => {
      if (back.disabled) return;
      const destination = chat.projects.find(p => p.id === project.value && available(p));
      if (!destination || !request.value.trim() || !chat.model(model.id)) {
        note.textContent = 'Check the project, request and model before starting.';
        return;
      }
      start.disabled = back.disabled = project.disabled = request.disabled = access.disabled = true;
      sheet.oncancel = ev => ev.preventDefault();
      try {
        const created = await chat.create(destination.id, request.value.trim(), {
          model: model.id, access: access.value as ChatAccess, mode, options: t?.options ?? {},
        });
        sheet.close();
        section = 'projects';
        setSearchQuery('');
        closed.delete(destination.id);
        show('thread', created.id);
      } catch (e) {
        note.textContent = (e as Error).message;
        sheet.oncancel = null;
        start.disabled = back.disabled = project.disabled = request.disabled = access.disabled = false;
      }
    };
  }

  async function send(text = input.value.trim()) {
    if (!text || starting) return;
    problem = null;
    const model = pickedModel();
    if (!model) {
      problem = chat.models.length ? 'That model is unavailable. Choose another model below.' : chat.setupHint ?? 'No model is connected yet. Add one in Settings.';
      renderTools();
      return;
    }
    if (tour && view === 'thread' && !threadId && asDefault) {
      // Written under his tour: it goes to his chat (the one he had, when he had one). Said to him before the
      // tour was over (aloud: the box is away until then), it is passed up.
      if (!tour.done && !chat.welcomed) void chat.saveChair({ welcomed: true, how: 'skipped' }).catch(() => null);
      tour = null;
      const his = defaultId ? chat.thread(defaultId) : null;
      if (his) { threadId = his.id; asDefault = false; if (!chat.messages(his.id)) void chat.read(his.id).catch(() => null); }
    }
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
    // The web demo: which way out was taken (the download, or the code). The demo's server keeps no events today.
    if (DEMO) { const got = target.closest<HTMLElement>('[data-get]'); if (got) track('demo_get', { what: got.dataset.get }); }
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
    if (!hit) {
      if (pop && !target.closest('.owc-pop') && !(pop === 'composer' && target.closest('.owc-compose'))) setPop(null);
      return;
    }
    const t = current();
    switch (hit.dataset.act) {
      case 'launch': case 'expand':
        setMode(hit.dataset.act === 'expand' ? 'full' : 'win');
        if (tourAsked) maybeTour();
        break;
      case 'rest': rest(true); break;
      case 'quick': quickFocus(); break;
      case 'list': setOpen(true); show('home'); break;
      case 'bar-folders': setOpen(true); show('folders'); break;
      // The end of the bar: replies that wait for you open under it, first one first. With none, the list of chats.
      case 'news': { const first = chat.unread[0]; if (first) aimAt({ kind: 'thread', id: first.id }, { tell: true, focus: true }); else { setOpen(true); show('home'); } break; }
      case 'to': quick.focus({ preventScroll: true }); setFinding(finding ? null : { query: '', typed: false, at: 0 }); break;
      // Every project, and every folder that could be one. With nothing typed the box takes an @, so letters narrow the list.
      case 'all':
        quick.focus({ preventScroll: true });
        if (finding) setFinding(null);
        else if (quick.value) setFinding({ query: '', typed: false, at: 0 });
        else { quick.value = '@'; setFinding({ query: '', typed: true, at: 0 }); }
        break;
      // The Chairman's line: the bar talks to him. Picked again, his latest is put away or brought back.
      case 'aim-chair': aimAt({ kind: 'chair' }, { focus: true, tell: true, show: !(lineOf(aim()) === 'chair' && peekId) }); break;
      case 'pick': { const c = finding ? choices(finding.query)[Number(hit.dataset.i)] : null; if (c) choose(c); break; }
      case 'bar-send': quickSend(); if (!open) quick.focus({ preventScroll: true }); break;
      case 'peek-next': { const next = chat.unread.find((x) => x.id !== peekId); if (next) aimAt({ kind: 'thread', id: next.id }, { tell: true, focus: true }); break; }
      case 'peek-stop': if (peekId) void chat.stop(peekId).catch(() => null); break;
      case 'peek-open': { const id = peekId; setOpen(true); if (id && chat.thread(id)) show('thread', id); break; }
      case 'peek-fresh': { const at = peekId ? chat.thread(peekId) : null; if (at) aimAt({ kind: 'project', id: at.projectId }, { fresh: true, focus: true }); break; }
      case 'peek-visit': hooks.visitMaster?.(); break;
      case 'peek-close': closePeek(); quick.focus({ preventScroll: true }); break;
      case 'close': case 'min': setOpen(false); break;
      case 'full': setMode(mode === 'full' ? 'win' : 'full'); break;
      case 'usage-fold': toggleUsage(); break;
      case 'usage-refresh': void loadUsage(true); break;
      case 'workspace-chair': {
        setSearchQuery('');
        const first = defaultId && chat.thread(defaultId);
        if (first && !(tour && !tour.done)) show('thread', first.id);
        else show('thread', null, true);
        break;
      }
      case 'workspace-history': case 'workspace-pinned': case 'workspace-projects':
        section = hit.dataset.act === 'workspace-history' ? 'history' : hit.dataset.act === 'workspace-pinned' ? 'pinned' : 'projects';
        setSearchQuery('');
        if (split && view === 'thread') { render(); sideList.scrollTop = 0; }
        else { show('home'); body.scrollTop = 0; }
        break;
      case 'pin': {
        const id = hit.dataset.id;
        if (!id || id === defaultId || !chat.thread(id)) break;
        if (!pins.delete(id)) pins.add(id);
        pop = null;
        remember();
        render();
        break;
      }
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
      case 'make-default': if (t) { pins.delete(t.id); defaultId = t.id; remember(); pop = null; render(); } break;
      case 'fresh-default': defaultId = null; remember(); pop = null; show('thread', null, true); break;
      // The way back from the folder page his setup sent you to is back to him.
      case 'home': if (tourOut && tour && !tour.done) show('thread', null, true); else show('home'); break;
      case 'reload': void chat.refresh(); break;
      case 'settings': if (pop) setPop(null); hooks.openSettings?.('agents'); break;
      case 'all-settings': if (pop) setPop(null); hooks.openSettings?.(); break;
      case 'inbox': if (pop) setPop(null); hooks.openInbox?.(); break;
      case 'residents': if (pop) setPop(null); hooks.showResidents?.(); break;
      // His tour is not over: his line in the list goes back to it.
      case 'thread': if (tour && !tour.done && hit.dataset.id === defaultId && !hit.dataset.mid) show('thread', null, true); else show('thread', hit.dataset.id!, false, hit.dataset.mid); break;
      case 'tour': pop = null; beginTour(); break;
      case 'chair-name': pop = null; beginTour('name'); break;
      case 'new': newChat(hit.dataset.pid!); break;
      case 'starter': input.value = hit.textContent ?? ''; grow(); input.focus(); break;
      // The web demo only (the `DEMO` checks keep its scripted chats out of the app's build).
      case 'sample': if (DEMO) { const sample = demoSamples().find((x) => x.id === hit.dataset.sid); if (sample) askSample(sample); } break;
      case 'demo-reset': if (DEMO) { pins.clear(); section = 'projects'; demoReset(); defaultId = null; threadId = null; projectId = 'general'; remember(); show('home'); } break;
      // The last thing he offers: a first chat in the project that was just added.
      case 'tour-project': if (chat.projects.some((p) => p.id === hit.dataset.pid)) newChat(hit.dataset.pid!); break;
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
      case 'composer-option': pickComposerOption(Number(hit.dataset.index)); break;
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
      case 'set-mode': setComposerMode(hit.dataset.v as ChatMode); break;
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
      case 'set-project': newChat(hit.dataset.pid!); break;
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
      section = 'projects';
      projectId = p.id;
      // His setup sent you here for a folder: back to him, and he goes on.
      if (tourOut && tour && !tour.done) { remember(); show('thread', null, true); tour.refresh(); tour.focus(); return; }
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
  input.addEventListener('input', (ev) => {
    grow();
    if (problem) problem = null;
    // While an agent works the button follows the box: Stop when it is empty, Queue once there are words.
    const want = current()?.status === 'running' && view === 'thread' ? (input.value.trim() ? 'queue' : 'run') : 'idle';
    if (problemEl.textContent || tools.dataset.state !== want) renderTools();
    if (!(ev as InputEvent).isComposing) updateComposerMenu();
  });
  input.addEventListener('selectionchange', updateComposerMenu);
  input.addEventListener('compositionend', updateComposerMenu);
  input.addEventListener('blur', () => { if (pop === 'composer') setPop(null); });
  popEl.addEventListener('pointerdown', (ev) => {
    if (pop === 'composer' && (ev.target as HTMLElement).closest('[data-act="composer-option"]')) ev.preventDefault();
  });
  input.addEventListener('keydown', (ev) => {
    if (ev.isComposing || composerMenuKey(ev)) return;
    if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); void send(); }
  });
  quick.addEventListener('keydown', (ev) => {
    if (ev.isComposing) return;
    if (finding) {
      // The list of names is open: the arrows walk it, Enter or Tab takes the marked one, Escape puts it away.
      const list = choices(finding.query);
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        if (list.length) { finding.moved = true; finding.at = (finding.at + (ev.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length; renderFind(); }
        return;
      }
      if (ev.key === 'Enter' || ev.key === 'Tab') { ev.preventDefault(); if (list[finding.at]) choose(list[finding.at]); return; }
      if (ev.key === 'Escape') { ev.stopPropagation(); ev.preventDefault(); setFinding(null); return; }
    }
    if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); quickSend(); }
    // Tab walks the lines: the Chairman, then each project listed. With no project to go to it is the browser's.
    else if (ev.key === 'Tab' && !ev.altKey && !ev.ctrlKey && !ev.metaKey) { if (step(ev.shiftKey ? -1 : 1)) ev.preventDefault(); }
    else if (ev.key === 'ArrowUp' && !quick.value && lastSaid) {
      ev.preventDefault();
      quick.value = lastSaid;
      setWriting(true);
      renderBar();
      quick.setSelectionRange(lastSaid.length, lastSaid.length);
    }
    else if (ev.key === 'ArrowDown' && !quick.value) { ev.preventDefault(); setFinding({ query: '', typed: false, at: 0 }); }
    // Escape steps back: the open reply is put away, then the bar goes back to the Chairman, then the cursor leaves the box.
    else if (ev.key === 'Escape') {
      ev.stopPropagation();
      if (peekId) { closePeek(); hooks.aimed?.(lineOf(aim())); }
      else if (lineOf(aim()) !== 'chair') aimAt({ kind: 'chair' }, { tell: true, shut: true });
      else { quick.blur(); rest(true); }
    }
  });
  quick.addEventListener('input', () => {
    if (barProblem) barProblem = null;
    const typed = quick.value;
    const naming = /^\s*@(\S*)$/.exec(typed);
    if (naming) finding = { query: naming[1], typed: true, at: 0 };
    else if (finding?.typed || typed.trimStart().startsWith('@')) {
      const address = barAddress(typed, choices);
      const pick = finding?.moved && finding.query === address?.name
        ? choices(finding.query)[finding.at] : address?.pick;
      finding = null;
      if (pick && address && chat.loaded) { choose(pick, address.message); return; }
      if (address) barProblem = 'Choose a project or chat before sending.';
    }
    setWriting(true);
    renderBar();
    renderFind();
    renderPeek();
  });
  quick.addEventListener('focus', () => { hooks.freeCursor(); setWriting(true); });
  // Left empty, the bar folds back to one line; with words in it, it stays open on them.
  quick.addEventListener('blur', () => { if (!quick.value) { setWriting(false); if (finding) setFinding(null); } });
  // A press on the names or on Send is not a reason for the box to lose the cursor.
  root.addEventListener('mousedown', (ev) => { if ((ev.target as HTMLElement).closest('.owc-find, .owc-to, .owc-go, .owc-line, .owc-more, .owc-peek-acts, .city-board button')) ev.preventDefault(); });
  // A press anywhere else puts the list of names away.
  window.addEventListener('pointerdown', (ev) => { if (finding && !root.contains(ev.target as Node)) setFinding(null); });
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
    // The window is away: Escape puts away what is open under the bar, and is the city's otherwise.
    if (!open) { if (finding) { ev.stopPropagation(); setFinding(null); } else if (peekId && root.contains(field) && field !== document.body) { ev.stopPropagation(); closePeek(); } return; }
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
    // His setup was waiting for a model to be connected (that is done outside this window): look again.
    if (!away()) tour?.back();
    if (!away() && !open && peekId) renderPeek();
    if (away() || !open || view !== 'thread') return;
    const t = current();
    if (t?.unread && t.status !== 'running') void chat.patch(t.id, { read: true }).catch(() => null);
  };
  window.addEventListener('focus', backInFront);
  document.addEventListener('visibilitychange', backInFront);

  // ---------- staying in step with the server ----------
  chat.on((e: ChatEvent) => {
    if (e.kind === 'removed') {
      if (pins.delete(e.id)) remember();
      if (defaultId === e.id) { defaultId = null; remember(); }
      if (threadId === e.id) { threadId = null; if (view === 'thread') view = 'home'; remember(); }
      render();
      return;
    }
    if (e.kind === 'state') { maybeTour(); tour?.refresh(); }
    renderBar();
    if (!open) {
      // The window is away: only what is open under the bar follows the news.
      if (e.kind === 'state') { if (finding) renderFind(); renderPeek(); }
      else if (e.kind === 'thread') { if (finding) renderFind(); if (e.id === peekId) renderPeek(); }
      else if (e.threadId === peekId) streamPeek();
      return;
    }
    if (e.kind === 'state') { if (view === 'rules') { renderBar(); return; } render(); return; }
    if (e.kind === 'thread') {
      if (e.was?.status === 'running' && chat.thread(e.id)?.status !== 'running' && Date.now() - usageAsked > 90_000) void loadUsage(true);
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
    for (const node of (open ? panel : peekEl).querySelectorAll<HTMLElement>('[data-sub]')) { const t = chat.thread(node.dataset.sub!); if (t) { const s = statusOf(t); if (node.textContent !== s.text) node.textContent = s.text; node.dataset.tone = s.tone; } }
    if (!open) return;
    if (view === 'thread' && !renaming) { const t = current(), sub = head.querySelector('.owc-head-sub'); if (t && sub) sub.textContent = headLine(t); }
  }, 1000);

  // The folders on this computer are looked for when projects are asked for (the bar's list of names, or a building of
  // your own picked on the map), never at start or for a message to the Chairman: macOS may ask the person about
  // Desktop or Documents, and it should ask then.
  void chat.start();
  place();
  render();

  return {
    slot,
    get inset() { return !open && !root.classList.contains('resting') && (listing || root.classList.contains('under')) ? window.innerWidth - root.getBoundingClientRect().left : 0; },
    get listing() { return listing; },
    set listing(on) { setListing(on); },
    get target() { return aim(); },
    get line() { return lineOf(aim()); },
    aim: (to, how) => aimAt(to, how),
    folderNamed,
    pickFolder,
    findFolders,
    get isOpen() { return open; },
    open(id) {
      if (id && chat.thread(id)) { view = 'thread'; threadId = id; asDefault = false; }
      setOpen(true);
      if (id && chat.thread(id)) show('thread', id);
    },
    close: () => setOpen(false),
    summon() {
      // Wait a beat: the key that asked for the chat must not be typed into it. With the window away the key
      // goes to the bar (the same key again, with nothing typed, opens the window).
      setTimeout(() => { if (open) setOpen(true); else quickFocus(); }, 0);
    },
    openProject(id) {
      setOpen(true);
      newChat(chat.projects.some(p => p.id === id) ? id : projectId);
    },
    openMaster() {
      const first = defaultId ? chat.thread(defaultId) : null;
      setOpen(true);
      if (first && !(tour && !tour.done)) show('thread', first.id); else show('thread', null, true);
    },
    reveal() { rest(false); },
    welcome() {
      // Keep the city clear until the user asks for chat. Offer onboarding there.
      if (DEMO) return;
      tourAsked = true;
      maybeTour();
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
      // The window is away: the words go where the bar is aimed (to the Chairman when he was named), and the
      // answer shows under the bar. What is typed in the bar and not yet sent stays there.
      if (!open) { if (chairman && !barStarting) aimAt({ kind: 'chair' }, { tell: true }); return barSend(words, false); }
      const first = defaultId ? chat.thread(defaultId) : null;
      if (first) show('thread', first.id); else show('thread', null, true);
      speak();
      return first ? first.id : null;
    },
    askProject(id, text) {
      if (!chat.loaded || starting || barStarting || !text.trim() || !chat.projects.some((p) => p.id === id)) return false;
      // The window is away: the new chat starts from the bar, and its answer shows under it.
      if (!open) { aimAt({ kind: 'project', id }, { fresh: true, tell: true }); barSend(text.trim(), false); return true; }
      setOpen(true);
      newChat(id);
      void send(text.trim());
      return true;
    },
  };
}
