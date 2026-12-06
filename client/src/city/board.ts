// The projects list. On the city map it hangs under the chat bar, top right, and is built like it: a white bar
// that says "Projects", and under it one line per project with its mark, its name and what is going on in its
// building. Picking a project brings its building into view, opens its card and lists its agents under it;
// an agent's row follows that agent through the city; "Chat" opens its conversation.
import { prefs, onPrefs } from '../prefs.ts';

export type BoardTone = 'work' | 'way' | 'wait' | 'error' | 'rest';
export interface BoardMember {
  /** The resident in the city ("chat:<thread>"). */
  id: string;
  name: string;
  doing: string;
  tone: BoardTone;
  /** The bot's own color, as CSS. */
  accent: string;
  /** The chat to open for this agent, when it is one of yours. */
  thread: string | null;
}
export interface BoardProject {
  /** The building's name: what `open` is called with. */
  key: string;
  name: string;
  /** The project's mark, as HTML (city/marks.ts). */
  mark: string;
  /** The news from the building in a word or two: what the line says at its right end. */
  brief: string;
  /** The same news in full (the building's tag on the map), for whoever hovers the line. */
  words: string;
  tone: BoardTone;
  members: BoardMember[];
  /** Marked finished: listed last, turned down. */
  finished?: boolean;
}
/** What the map is looking at: the project whose card is open (or whose agent is followed), and the agent followed. */
export interface BoardFocus { project: string | null; agent: string | null }
export interface BoardActions {
  open(key: string): void;
  /** Put the open card away again (the project picked a second time). */
  close(): void;
  follow(id: string): void;
  chat(thread: string): void;
  /** The pointer is over this project's line (null: over none), so the map can point its building out. */
  point?(key: string | null): void;
}

const STORE = 'ow.board';
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export class ProjectBoard {
  private root = document.createElement('aside');
  private list: HTMLElement;
  private count: HTMLElement;
  private toggle: HTMLButtonElement;
  private unfolded: boolean;
  private shown = '';
  /** The project whose agents are listed: the one picked here, or the one the map turned to. */
  private picked: string | null = null;
  private focus: BoardFocus = { project: null, agent: null };
  private projects: BoardProject[] = [];
  private pointed: string | null = null;

  constructor(host: HTMLElement, private actions: BoardActions) {
    const saved = (() => { try { return localStorage.getItem(STORE); } catch { return null; } })();
    // On a phone the map is the screen: the list waits behind its bar until asked for.
    this.unfolded = saved ? saved === '1' : window.innerWidth > 760;
    this.root.className = 'city-board';
    this.root.setAttribute('aria-label', 'Projects');
    this.root.hidden = true;
    this.root.innerHTML = `
      <button type="button" class="city-board-bar" aria-expanded="false"><b>Projects</b><span class="city-board-count"></span><kbd></kbd></button>
      <div class="city-board-list"></div>`;
    host.append(this.root);
    this.list = this.root.querySelector('.city-board-list')!;
    this.count = this.root.querySelector('.city-board-count')!;
    this.toggle = this.root.querySelector('.city-board-bar')!;
    this.toggle.addEventListener('click', () => {
      this.unfolded = !this.unfolded;
      try { localStorage.setItem(STORE, this.unfolded ? '1' : '0'); } catch { /* private mode */ }
      this.fold();
    });
    this.list.addEventListener('click', (event) => {
      const target = (event.target as HTMLElement).closest<HTMLElement>('[data-project],[data-agent],[data-chat]');
      if (!target) return;
      if (target.dataset.chat) actions.chat(target.dataset.chat);
      else if (target.dataset.agent) {
        actions.follow(target.dataset.agent);
        this.focus = { project: this.picked, agent: target.dataset.agent };
        this.draw();
        this.stepAside();
      } else if (target.dataset.project) {
        const key = target.dataset.project;
        // The open project picked again with its card still up: put both away. (With the card gone, it goes back to the building.)
        if (this.picked === key && this.focus.project === key && !this.focus.agent) {
          this.picked = null;
          this.focus = { project: null, agent: null };
          actions.close();
        } else {
          this.picked = key;
          this.focus = { project: key, agent: null };
          actions.open(key);
          this.stepAside();
        }
        this.draw();
      }
    });
    const point = (event: Event) => {
      const row = (event.target as HTMLElement).closest?.<HTMLElement>('[data-project]');
      const key = row && this.list.contains(row) ? row.dataset.project! : null;
      if (key === this.pointed) return;
      this.pointed = key;
      actions.point?.(key);
    };
    this.list.addEventListener('pointerover', point);
    this.list.addEventListener('focusin', point);
    this.list.addEventListener('pointerleave', () => { if (this.pointed) { this.pointed = null; actions.point?.(null); } });
    this.list.addEventListener('focusout', (event) => { if (!this.list.contains(event.relatedTarget as Node | null) && this.pointed) { this.pointed = null; actions.point?.(null); } });
    // The map under the list must not take its clicks, scrolls or keys.
    for (const type of ['pointerdown', 'wheel', 'keydown', 'keyup', 'dblclick', 'contextmenu'] as const) this.root.addEventListener(type, (event) => event.stopPropagation());
    const theme = () => { this.root.dataset.theme = prefs.chatTheme === 'dark' ? 'dark' : 'light'; };
    theme();
    onPrefs(theme);
    this.fold();
  }

  /** On a phone the list is as wide as the screen: once it has taken you somewhere it folds, so you can see where. "Show" brings it back. */
  private stepAside() {
    if (window.innerWidth > 700 || !this.unfolded) return;
    this.unfolded = false;
    this.fold();
  }

  private fold() {
    this.root.classList.toggle('folded', !this.unfolded);
    this.toggle.setAttribute('aria-expanded', String(this.unfolded));
    this.toggle.querySelector('kbd')!.textContent = this.unfolded ? 'Hide' : 'Show';
    document.body.classList.toggle('city-board-open', !this.root.hidden && this.unfolded);
  }

  /** How much of the right edge of the screen the list takes, in pixels (0 while it is away or folded). */
  get inset() {
    if (this.root.hidden || !this.unfolded || !this.root.offsetWidth) return 0;
    return window.innerWidth - this.root.getBoundingClientRect().left;
  }

  /**
   * `projects`: null when there is nothing to list here (no city of yours under the map).
   * `focus`: what the map is looking at, so the list opens the same project and marks the agent being followed.
   */
  update(projects: BoardProject[] | null, visible: boolean, focus: BoardFocus = { project: null, agent: null }) {
    const hidden = !visible || !projects;
    if (this.root.hidden !== hidden) {
      this.root.hidden = hidden;
      document.body.classList.toggle('city-board-shown', !hidden);
      document.body.classList.toggle('city-board-open', !hidden && this.unfolded);
      if (hidden && this.pointed) { this.pointed = null; this.actions.point?.(null); }
    }
    if (!projects || !visible) return;
    // The map turned to another project (a building picked on it, an agent followed): the list opens that one.
    // It stays open when the map looks away again: only picking it a second time here folds it.
    if (focus.project !== this.focus.project || focus.agent !== this.focus.agent) {
      if (focus.project) this.picked = focus.project;
      this.focus = { ...focus };
    }
    this.projects = projects;
    this.draw();
  }

  private draw() {
    const projects = this.projects;
    const signature = JSON.stringify([projects, this.picked, this.focus.agent]);
    if (signature === this.shown) return;
    this.shown = signature;
    const active = projects.filter((p) => !p.finished && p.tone !== 'rest').length;
    this.count.textContent = active ? `${active} active` : '';
    const focused = document.activeElement instanceof HTMLElement && this.list.contains(document.activeElement)
      ? document.activeElement.dataset.chat ? `[data-chat="${CSS.escape(document.activeElement.dataset.chat)}"]`
        : document.activeElement.dataset.agent ? `[data-agent="${CSS.escape(document.activeElement.dataset.agent)}"]`
        : document.activeElement.dataset.project ? `[data-project="${CSS.escape(document.activeElement.dataset.project)}"]` : null
      : null;
    const scroll = this.list.scrollTop;
    this.list.innerHTML = projects.length ? projects.map((p) => {
      const open = p.key === this.picked;
      return `
      <section class="${[open ? 'open' : '', p.finished ? 'finished' : ''].filter(Boolean).join(' ')}" data-tone="${p.tone}">
        <button type="button" class="city-board-project" data-project="${esc(p.key)}" aria-expanded="${open}" title="${esc(p.words)}">
          ${p.mark}<b>${esc(p.name)}</b><small>${esc(p.brief)}</small>
        </button>${open ? `
        <div class="city-board-agents">${p.members.length ? p.members.map((m) => `
          <div class="city-board-agent${m.id === this.focus.agent ? ' current' : ''}" data-tone="${m.tone}">
            <button type="button" data-agent="${esc(m.id)}" aria-pressed="${m.id === this.focus.agent}" title="Follow ${esc(m.name)} on the map">
              <i class="bot-chip" style="--bot:${m.accent}"></i><span><b>${esc(m.name)}</b><small>${esc(m.doing)}</small></span>
            </button>
            ${m.thread ? `<button type="button" class="city-board-chat" data-chat="${esc(m.thread)}" aria-label="Open the chat with ${esc(m.name)}">Chat</button>` : ''}
          </div>`).join('') : `<p class="city-board-none">${p.finished ? 'Finished. Chats are kept.' : 'Nobody is in right now.'}</p>`}
        </div>` : ''}
      </section>`;
    }).join('') : '<p class="city-board-empty">Nobody is at work. Ask for something in the chat bar and an agent heads to its building.</p>';
    this.list.scrollTop = scroll;
    if (focused) this.list.querySelector<HTMLElement>(focused)?.focus({ preventScroll: true });
  }
}
