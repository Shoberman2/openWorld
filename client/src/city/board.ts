// The projects board. On the city map, top left: every project that has agents, as a section of its own with
// its mark, what is going on in its building, and each agent with what it is doing this moment. A project's
// row brings its building into view and opens its card (where you tell its agents what to do); an agent's row
// follows that agent through the city; "Chat" opens its conversation.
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
  words: string;
  tone: BoardTone;
  members: BoardMember[];
  /** Marked finished: listed last, turned down. */
  finished?: boolean;
}
export interface BoardActions {
  open(key: string): void;
  follow(id: string): void;
  chat(thread: string): void;
}

const STORE = 'ow.board';
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export class ProjectBoard {
  private root = document.createElement('aside');
  private list: HTMLElement;
  private count: HTMLElement;
  private toggle: HTMLButtonElement;
  private open: boolean;
  private shown = '';

  constructor(host: HTMLElement, actions: BoardActions) {
    const saved = (() => { try { return localStorage.getItem(STORE); } catch { return null; } })();
    // On a phone the map is the screen: the board waits behind its own pill until asked for.
    this.open = saved ? saved === '1' : window.innerWidth > 760;
    this.root.className = 'city-board';
    this.root.setAttribute('aria-label', 'Projects');
    this.root.hidden = true;
    this.root.innerHTML = `
      <header><button type="button" class="city-board-toggle" aria-expanded="false"><b>Projects</b><span class="city-board-count"></span><i></i></button></header>
      <div class="city-board-list"></div>`;
    host.append(this.root);
    this.list = this.root.querySelector('.city-board-list')!;
    this.count = this.root.querySelector('.city-board-count')!;
    this.toggle = this.root.querySelector('.city-board-toggle')!;
    this.toggle.addEventListener('click', () => {
      this.open = !this.open;
      try { localStorage.setItem(STORE, this.open ? '1' : '0'); } catch { /* private mode */ }
      this.fold();
    });
    this.list.addEventListener('click', (event) => {
      const target = (event.target as HTMLElement).closest<HTMLElement>('[data-project],[data-agent],[data-chat]');
      if (!target) return;
      if (target.dataset.chat) actions.chat(target.dataset.chat);
      else if (target.dataset.agent) actions.follow(target.dataset.agent);
      else if (target.dataset.project) actions.open(target.dataset.project);
    });
    // The map under the board must not take its clicks, scrolls or keys.
    for (const type of ['pointerdown', 'wheel', 'keydown', 'keyup', 'dblclick', 'contextmenu'] as const) this.root.addEventListener(type, (event) => event.stopPropagation());
    const theme = () => { this.root.dataset.theme = prefs.chatTheme === 'dark' ? 'dark' : 'light'; };
    theme();
    onPrefs(theme);
    this.fold();
  }

  private fold() {
    this.root.classList.toggle('folded', !this.open);
    this.toggle.setAttribute('aria-expanded', String(this.open));
    this.toggle.querySelector('i')!.textContent = this.open ? 'Hide' : 'Show';
  }

  /** `projects`: null when there is nothing to list here (no city of yours under the map). */
  update(projects: BoardProject[] | null, visible: boolean) {
    this.root.hidden = !visible || !projects;
    if (!projects || !visible) return;
    const signature = JSON.stringify(projects);
    if (signature === this.shown) return;
    this.shown = signature;
    const working = projects.reduce((n, p) => n + p.members.filter((m) => m.tone === 'work').length, 0);
    const moving = projects.reduce((n, p) => n + p.members.filter((m) => m.tone === 'way').length, 0);
    this.count.textContent = working ? `${working} working` : moving ? `${moving} on the way` : '';
    this.count.dataset.tone = working ? 'work' : 'way';
    const focused = document.activeElement instanceof HTMLElement && this.list.contains(document.activeElement)
      ? document.activeElement.dataset.chat ? `[data-chat="${CSS.escape(document.activeElement.dataset.chat)}"]`
        : document.activeElement.dataset.agent ? `[data-agent="${CSS.escape(document.activeElement.dataset.agent)}"]`
        : document.activeElement.dataset.project ? `[data-project="${CSS.escape(document.activeElement.dataset.project)}"]` : null
      : null;
    const scroll = this.list.scrollTop;
    this.list.innerHTML = projects.length ? projects.map((p) => `
      <section${p.finished ? ' class="finished"' : ''}>
        <button type="button" class="city-board-project" data-project="${esc(p.key)}" data-tone="${p.tone}">
          ${p.mark}<span><b>${esc(p.name)}</b><small>${esc(p.words)}</small></span>
        </button>
        ${p.members.map((m) => `
        <div class="city-board-agent" data-tone="${m.tone}">
          <button type="button" data-agent="${esc(m.id)}" title="Follow ${esc(m.name)} on the map">
            <i class="bot-chip" style="--bot:${m.accent}"></i><b>${esc(m.name)}</b><small>${esc(m.doing)}</small>
          </button>
          ${m.thread ? `<button type="button" class="city-board-chat" data-chat="${esc(m.thread)}" aria-label="Open the chat with ${esc(m.name)}">Chat</button>` : ''}
        </div>`).join('')}
      </section>`).join('') : '<p class="city-board-empty">Nobody is at work. Ask for something in the chat bar and an agent heads to its building.</p>';
    this.list.scrollTop = scroll;
    if (focused) this.list.querySelector<HTMLElement>(focused)?.focus({ preventScroll: true });
  }
}
