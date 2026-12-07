// The projects in the chat window. On the city map, while the chat is closed, the window under the chat bar lists
// what is going on: one line per project with work in it, its mark, its name and its news. Picking a project (here
// or its building on the map) opens it in place: its agents, each with what it is doing, and what you can do with
// the project. Picking an agent follows it through the city and offers its chat and its actions.
export type BoardTone = 'work' | 'way' | 'wait' | 'error' | 'rest';
export interface BoardMember {
  /** The resident in the city ("chat:<thread>"). */
  id: string;
  name: string;
  doing: string;
  tone: BoardTone;
  /** The bot's own color, as CSS. */
  accent: string;
  /** Whose model it runs on (the bot's look), for its face. */
  kind?: string;
  /** The chat to open for this agent, when it is one of yours. */
  thread: string | null;
  /** Met at street level, or in the meeting room when it is indoors (for the one being followed). */
  meet?: string;
  /** Someone who stays at a desk in the building (the Chairman): there is nothing to follow, so his chat and the way in are always offered. */
  visit?: string;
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
  /** Marked finished: its line says so, and it offers to open again. */
  finished?: boolean;
  /** What can be done with it from here: start a chat in it, finish it (or open it again). */
  chat?: boolean;
  finish?: 'finish' | 'reopen';
  /** A building that is not one of your projects (picked on the map): nobody works there, it only has a way in. */
  place?: boolean;
}
/** What the map is looking at: the project picked (here or on the map), and the agent followed. */
export interface BoardFocus { project: string | null; agent: string | null }
export type MemberAction = 'chat' | 'meet' | 'details';
export type ProjectAction = 'chat' | 'drop' | 'finish' | 'reopen';
export interface BoardActions {
  /** Bring the project's building into view (null: the project was put away). */
  open(key: string | null): void;
  follow(id: string): void;
  member(id: string, action: MemberAction): void;
  project(key: string, action: ProjectAction): void;
  /** The pointer is over this project's line (null: over none), so the map can point its building out. */
  point?(key: string | null): void;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export class ProjectBoard {
  private root = document.createElement('div');
  private shown = '';
  /** The project opened in place: the one picked here or on the map. */
  private picked: string | null = null;
  private focus: BoardFocus = { project: null, agent: null };
  private projects: BoardProject[] = [];
  private pointed: string | null = null;

  constructor(host: HTMLElement, private actions: BoardActions) {
    this.root.className = 'city-board';
    this.root.setAttribute('role', 'list');
    this.root.setAttribute('aria-label', 'Projects');
    this.root.hidden = true;
    host.append(this.root);
    this.root.addEventListener('click', (event) => {
      const target = (event.target as HTMLElement).closest<HTMLElement>('[data-project],[data-agent],[data-do]');
      if (!target) return;
      if (target.dataset.do) {
        const [kind, key, action] = target.dataset.do.split('|');
        if (kind === 'm') actions.member(key, action as MemberAction);
        else actions.project(key, action as ProjectAction);
      } else if (target.dataset.agent) {
        const id = target.dataset.agent;
        // The one followed picked again: the map lets go of it and goes back to its building.
        if (this.focus.agent === id) { this.focus = { project: this.picked, agent: null }; actions.open(this.picked); }
        else { actions.follow(id); this.focus = { project: this.picked, agent: id }; }
        this.draw();
      } else if (target.dataset.project) {
        const key = target.dataset.project;
        if (this.picked === key) { this.picked = null; this.focus = { project: null, agent: null }; actions.open(null); }
        else { this.picked = key; this.focus = { project: key, agent: null }; actions.open(key); }
        this.draw();
      }
    });
    const point = (event: Event) => {
      const row = (event.target as HTMLElement).closest?.<HTMLElement>('[data-project]');
      const key = row && this.root.contains(row) ? row.dataset.project! : null;
      if (key === this.pointed) return;
      this.pointed = key;
      actions.point?.(key);
    };
    this.root.addEventListener('pointerover', point);
    this.root.addEventListener('focusin', point);
    this.root.addEventListener('pointerleave', () => { if (this.pointed) { this.pointed = null; actions.point?.(null); } });
    this.root.addEventListener('focusout', (event) => { if (!this.root.contains(event.relatedTarget as Node | null) && this.pointed) { this.pointed = null; actions.point?.(null); } });
    // The map under the window must not take its clicks, scrolls or keys.
    for (const type of ['pointerdown', 'wheel', 'keydown', 'keyup', 'dblclick', 'contextmenu'] as const) this.root.addEventListener(type, (event) => event.stopPropagation());
  }

  /** How much of the right edge of the screen the window takes with the list in it, in pixels (0 while the list is away). */
  get inset() {
    if (this.root.hidden || !this.root.offsetWidth) return 0;
    return window.innerWidth - this.root.getBoundingClientRect().left;
  }

  /**
   * `projects`: every project the city knows (null when there is no city of yours under the map); the list shows
   * those with something going on, and the one picked.
   * `focus`: what the map is looking at, so the window opens the same project and marks the agent being followed.
   */
  update(projects: BoardProject[] | null, visible: boolean, focus: BoardFocus = { project: null, agent: null }) {
    // The map picked something else (another building, a street, the sky) or nothing: the window follows it.
    if (focus.project !== this.focus.project || focus.agent !== this.focus.agent) {
      this.picked = focus.project;
      this.focus = { ...focus };
    }
    this.projects = visible && projects ? projects : [];
    this.draw();
  }

  private draw() {
    const listed = this.projects.filter((p) => p.key === this.picked || (!p.finished && p.tone !== 'rest'));
    const hidden = !listed.length;
    if (this.root.hidden !== hidden) {
      this.root.hidden = hidden;
      document.body.classList.toggle('city-board-shown', !hidden);
      if (hidden && this.pointed) { this.pointed = null; this.actions.point?.(null); }
    }
    this.root.classList.toggle('picked', listed.some((p) => p.key === this.picked));
    const signature = JSON.stringify([listed, this.picked, this.focus.agent]);
    if (signature === this.shown) return;
    this.shown = signature;
    const focused = document.activeElement instanceof HTMLElement && this.root.contains(document.activeElement)
      ? document.activeElement.dataset.do ? `[data-do="${CSS.escape(document.activeElement.dataset.do)}"]`
        : document.activeElement.dataset.agent ? `[data-agent="${CSS.escape(document.activeElement.dataset.agent)}"]`
        : document.activeElement.dataset.project ? `[data-project="${CSS.escape(document.activeElement.dataset.project)}"]` : null
      : null;
    const scroll = this.root.scrollTop;
    const act = (kind: 'm' | 'p', key: string, action: string, text: string, title = '') => `<button type="button" data-do="${kind}|${esc(key)}|${action}"${title ? ` title="${esc(title)}"` : ''}>${text}</button>`;
    this.root.innerHTML = listed.map((p) => {
      const open = p.key === this.picked;
      const things = [
        p.chat ? act('p', p.key, 'chat', 'New chat') : '',
        act('p', p.key, 'drop', 'Drop in'),
        p.finish ? act('p', p.key, p.finish, p.finish === 'finish' ? 'Finish project' : 'Reopen project') : '',
      ].join('');
      return `
      <section role="listitem" class="${[open ? 'open' : '', p.finished ? 'finished' : ''].filter(Boolean).join(' ')}" data-tone="${p.tone}">
        <button type="button" class="city-board-project" data-project="${esc(p.key)}" aria-expanded="${open}" title="${esc(p.words)}">
          ${p.mark}<b>${esc(p.name)}</b><small>${esc(p.brief)}</small>
        </button>${open ? `
        <div class="city-board-agents">${p.members.map((m) => {
          const current = m.id === this.focus.agent;
          // One of your chats: its chat is its details. Anyone else in the city has a page of their own.
          const mine = m.visit ? [act('m', m.id, 'chat', 'Open chat'), act('m', m.id, 'meet', 'Visit', m.visit)].join('')
            : current ? [m.thread ? act('m', m.id, 'chat', 'Open chat') : '', m.meet ? act('m', m.id, 'meet', 'Meet', m.meet) : '', m.thread ? '' : act('m', m.id, 'details', 'Details', 'Work details')].join('') : '';
          if (m.visit) return `
          <div class="city-board-agent current" data-tone="${m.tone}">
            <button type="button" data-do="m|${esc(m.id)}|chat" title="Open the chat with the ${esc(m.name)}">
              <i class="bot-chip" data-kind="${m.kind ?? 'other'}" style="--bot:${m.accent}"></i><b>${esc(m.name)}</b><small>${esc(m.doing)}</small>
            </button><div class="city-board-do">${mine}</div>
          </div>`;
          return `
          <div class="city-board-agent${current ? ' current' : ''}" data-tone="${m.tone}">
            <button type="button" data-agent="${esc(m.id)}" aria-pressed="${current}" title="${current ? 'Stop following' : 'Follow'} ${esc(m.name)}">
              <i class="bot-chip" data-kind="${m.kind ?? 'other'}" style="--bot:${m.accent}"></i><b>${esc(m.name)}</b><small>${esc(m.doing)}</small>
            </button>${current ? `<div class="city-board-do">${mine}</div>` : ''}
          </div>`;
        }).join('')}${p.members.length || p.place ? '' : `<p class="city-board-none">${p.finished ? 'Finished. Chats are kept.' : 'Nobody is in right now.'}</p>`}
          <div class="city-board-do project">${things}</div>
        </div>` : ''}
      </section>`;
    }).join('');
    this.root.scrollTop = scroll;
    if (focused) this.root.querySelector<HTMLElement>(focused)?.focus({ preventScroll: true });
  }
}
