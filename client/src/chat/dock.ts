// The chat in the top right corner: a small bar that opens into your projects and the agents working in
// them. It never pauses the world, because the world is the rest of the interface: send a message here and
// the agent walks out of its apartment over there.
import './dock.css';
import type { ChatAccess, ChatFolder, ChatMessage, ChatMode, ChatModelOption, ChatOptions, ChatPart, ChatThreadInfo } from '../../../shared/types.ts';
import { chat, type ChatEvent, type SendWith } from './store.ts';
import { renderMarkdown } from './markdown.ts';
import { onPrefs, prefs } from '../prefs.ts';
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
  /** A place under the bar, inside the same window, for what the city shows while the chat is closed (its projects). */
  readonly slot: HTMLElement;
}

type View = 'home' | 'thread' | 'folders' | 'rules';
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
  const saved = (() => { try { return JSON.parse(localStorage.getItem(STORE) || '{}') as Record<string, string> & { opts?: Record<string, ChatOptions> }; } catch { return {}; } })();
  let open = false;
  let view: View = 'home';
  let threadId: string | null = saved.threadId ?? null;
  let projectId = saved.projectId ?? 'general';
  let draftModel: string | null = saved.model ?? null;
  let draftAccess: ChatAccess = saved.access === 'read' || saved.access === 'full' ? saved.access : 'edit';
  let draftMode: ChatMode = saved.mode === 'plan' ? 'plan' : 'work';
  /** What you last set on each model (its effort, the fast tier): a new chat with that model starts from it. */
  const modelOptions: Record<string, ChatOptions> = saved.opts && typeof saved.opts === 'object' ? saved.opts : {};
  let wide = saved.wide === '1';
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
    <button type="button" class="owc-bar" data-act="bar" aria-expanded="false">
      <span class="owc-dot"></span><span class="owc-bar-text"></span><kbd></kbd>
    </button>
    <div class="owc-slot"></div>
    <section class="owc-panel" hidden aria-label="Chats with your agents">
      <header class="owc-head"></header>
      <div class="owc-body"></div>
      <div class="owc-pop" hidden></div>
      <footer class="owc-foot">
        <p class="owc-problem" hidden role="alert"></p>
        <div class="owc-compose">
          <textarea class="owc-input" rows="1" aria-label="Message"></textarea>
          <div class="owc-tools"></div>
        </div>
      </footer>
    </section>`;
  document.body.append(root);
  document.body.classList.add('has-chat');
  const bar = root.querySelector<HTMLButtonElement>('.owc-bar')!;
  const slot = root.querySelector<HTMLElement>('.owc-slot')!;
  const panel = root.querySelector<HTMLElement>('.owc-panel')!;
  const head = root.querySelector<HTMLElement>('.owc-head')!;
  const body = root.querySelector<HTMLElement>('.owc-body')!;
  const popEl = root.querySelector<HTMLElement>('.owc-pop')!;
  const foot = root.querySelector<HTMLElement>('.owc-foot')!;
  const problemEl = root.querySelector<HTMLElement>('.owc-problem')!;
  const input = root.querySelector<HTMLTextAreaElement>('.owc-input')!;
  const tools = root.querySelector<HTMLElement>('.owc-tools')!;

  const theme = () => { root.dataset.theme = prefs.chatTheme === 'dark' ? 'dark' : 'light'; };
  theme();
  onPrefs(theme);

  const remember = () => {
    try { localStorage.setItem(STORE, JSON.stringify({ threadId: threadId ?? undefined, projectId, model: draftModel ?? undefined, access: draftAccess, mode: draftMode, opts: modelOptions, wide: wide ? '1' : '0' })); } catch { /* private mode */ }
  };
  const widen = () => {
    root.classList.toggle('wide', wide);
    document.body.classList.toggle('chat-wide', wide && open);
  };
  const current = () => (threadId ? chat.thread(threadId) : null);
  const draftKey = () => (view === 'thread' && threadId ? threadId : `new:${projectId}`);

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
    return face;
  }

  // ---------- the small bar ----------
  function renderBar() {
    const working = chat.working, unread = chat.unread;
    const dot = bar.querySelector<HTMLElement>('.owc-dot')!, text = bar.querySelector<HTMLElement>('.owc-bar-text')!;
    let state = '', words = 'Ask anything';
    const fresh = unread.length === 1 ? `${unread[0].agent} replied` : `${unread.length} new replies`;
    if (working.length === 1) { state = 'working'; words = `${working[0].agent} is ${(hooks.phase?.(working[0].id) ?? 'working').toLowerCase().replace(/^(at work|waiting for input|sleeping)$/, 'working')}`; }
    else if (working.length > 1) { state = 'working'; words = `${working.length} agents working`; }
    else if (unread.length) { state = unread.some((t) => t.status === 'error') ? 'error' : 'new'; words = fresh; }
    // Work going on and an answer waiting: both, so a reply is never hidden behind someone else's work.
    if (working.length && unread.length) words = `${words} · ${fresh}`;
    dot.dataset.s = state;
    text.textContent = words;
    bar.classList.toggle('live', !!state);
    bar.querySelector('kbd')!.textContent = hooks.keyLabel();
  }

  // ---------- header ----------
  function renderHead() {
    head.replaceChildren();
    const link = (text: string, act: string) => { const b = el('button', 'owc-link', text); b.type = 'button'; b.dataset.act = act; return b; };
    if (view === 'home') {
      // Everything that is not a chat (instructions, models, the inbox, settings) sits behind one word.
      const more = link('More', 'menu');
      more.setAttribute('aria-haspopup', 'menu');
      head.append(el('h2', '', 'Chats'), more, link('Close', 'close'));
      return;
    }
    if (view === 'folders') {
      head.append(link('Chats', 'home'), el('h2', '', 'Add A Project'), link('Close', 'close'));
      return;
    }
    if (view === 'rules') {
      head.append(link('Chats', 'home'), el('h2', '', 'Instructions'), link('Close', 'close'));
      return;
    }
    const t = current();
    head.append(link('Chats', 'home'));
    const main = el('div', 'owc-head-main');
    if (renaming && t) {
      const field = el('input', 'owc-rename');
      field.value = t.title;
      field.maxLength = 80;
      field.setAttribute('aria-label', 'Chat name');
      main.append(field);
      queueMicrotask(() => { field.focus(); field.select(); });
    } else {
      // Who, in which project; under it, what they are doing.
      const words = el('div', 'owc-head-words'), name = el('b', '', t?.agent ?? 'New chat');
      if (t) name.append(el('small', '', chat.project(t.projectId).name));
      words.append(name, el('span', 'owc-head-sub', t ? headLine(t) : `Starting in ${chat.project(projectId).name}`));
      main.append(faceFor(t), words);
    }
    head.append(main);
    if (t) { const more = link('More', 'more'); more.setAttribute('aria-haspopup', 'menu'); head.append(more); }
    head.append(link('Close', 'close'));
  }

  // ---------- the list of projects and chats ----------
  function rowFor(t: ChatThreadInfo) {
    const row = el('button', `owc-row${t.unread && t.status !== 'running' ? ' unread' : ''}`);
    row.type = 'button';
    row.dataset.act = 'thread';
    row.dataset.id = t.id;
    // One line: the agent's face, what it was asked, and at the end what is going on.
    const status = statusOf(t);
    const who = el('span', 'owc-sr', `${t.agent}: `);
    const main = el('span', 'owc-row-main', t.title);
    const sub = el('span', 'owc-row-sub', status.text);
    sub.dataset.sub = t.id;
    sub.dataset.tone = status.tone;
    row.title = `${t.agent} · ${t.title}`;
    row.append(faceFor(t), who, main, sub);
    return row;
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
      if (!chat.threads.length && !chat.setupHint) {
        const empty = el('div', 'owc-empty');
        empty.append(el('h3', '', 'The City Is Quiet'), el('p', '', 'Say what you need below. An agent wakes up, heads to the project building and gets to work where you can watch.'));
        for (const s of STARTERS) { const b = el('button', 'owc-starter', s); b.type = 'button'; b.dataset.act = 'starter'; empty.append(b); }
        wrap.append(empty);
      }
      // Work elsewhere that waits for you is never out of sight.
      const waiting = hooks.inboxCount?.() ?? 0;
      if (waiting && hooks.openInbox) {
        const inbox = el('button', 'owc-link owc-inbox', `Inbox · ${waiting} waiting`);
        inbox.type = 'button';
        inbox.dataset.act = 'inbox';
        wrap.append(inbox);
      }
      for (const p of chat.projects) {
        const mine = chat.threads.filter((t) => chat.project(t.projectId).id === p.id);
        if (!mine.length && p.id === 'general' && chat.projects.length > 1 && projectId !== 'general') continue;
        const section = el('section', `owc-proj${p.id === projectId ? ' on' : ''}`);
        const top = el('div', 'owc-proj-head');
        // The project wears its mark from the map. Its folder is a hover away (and in the project picker).
        top.title = p.dir ? short(p.dir) : 'No folder, just talk';
        const mark = hooks.mark?.(p.id);
        if (mark) top.insertAdjacentHTML('beforeend', mark);
        const note = el('span', p.missing ? 'bad' : '', p.missing ? 'Folder is missing' : p.finishedAt ? 'Finished' : '');
        top.append(el('h3', '', p.name), note);
        const fresh = el('button', 'owc-link', 'New chat');
        fresh.type = 'button';
        fresh.dataset.act = 'new';
        fresh.dataset.pid = p.id;
        top.append(fresh);
        section.append(top);
        for (const t of mine) section.append(rowFor(t));
        wrap.append(section);
      }
      const add = el('button', 'owc-link owc-add', 'Add a project');
      add.type = 'button';
      add.dataset.act = 'folders';
      wrap.append(add);
    }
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
    who.append(el('b', '', t?.agent ?? 'Agent'), document.createTextNode(m.model ?? ''));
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
      note.append(el('span', '', `Waiting for ${t!.agent} to finish`));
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
    const project = chat.project(t ? t.projectId : projectId);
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
    const hidden = view === 'folders' || view === 'rules';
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
    input.placeholder = view === 'home' ? `New chat in ${chat.project(projectId).name}` : t ? (running ? `Add a message for ${t.agent}` : `Message ${t.agent}`) : 'Message';
    problemEl.hidden = !problem;
    problemEl.textContent = problem ?? '';
  }

  function grow() {
    input.style.height = 'auto';
    input.style.height = `${Math.min(wide ? 260 : 190, input.scrollHeight)}px`;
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
      popEl.append(option(chat.instructions || chat.project(projectId).instructions ? 'Instructions' : 'Add instructions', 'rules', {}, false), option(wide ? 'Narrower panel' : 'Wider panel', 'wide', {}, false), option('Connect a model', 'settings', {}, false));
      // With something waiting the inbox is at the top of the list already.
      if (hooks.openInbox && !waiting) popEl.append(option('Inbox', 'inbox', {}, false));
      if (hooks.showResidents) popEl.append(option('Residents', 'residents', {}, false));
      popEl.append(option('Settings', 'all-settings', {}, false));
    } else if (pop === 'more') {
      if (hooks.watch) popEl.append(option('Watch in the city', 'watch', {}, false));
      popEl.append(option('Rename', 'rename', {}, false), option('Instructions', 'rules', {}, false), option(wide ? 'Narrower panel' : 'Wider panel', 'wide', {}, false), option('Delete chat', 'delete', {}, false));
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
    else renderThread();
  }
  function render() {
    renderBar();
    if (!open) return;
    panel.dataset.view = view;
    renderHead();
    renderBody();
    renderTools();
    renderPop();
  }

  function show(next: View, id: string | null = threadId) {
    drafts.set(draftKey(), input.value);
    view = next;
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
    if (open && next !== 'folders' && next !== 'rules') input.focus({ preventScroll: true });
  }

  function setOpen(on: boolean, focus = true) {
    if (on === open) { if (on && focus) input.focus({ preventScroll: true }); return; }
    open = on;
    root.classList.toggle('open', on);
    document.body.classList.toggle('chat-open', on);
    bar.hidden = on;
    slot.hidden = on;
    bar.setAttribute('aria-expanded', String(on));
    panel.hidden = !on;
    widen();
    if (on) {
      hooks.freeCursor();
      if (!chat.loaded) void chat.refresh();
      // Come back to the chat you were in, unless it's gone.
      if (view === 'thread' && !current() && !starting) view = 'home';
      show(view);
      if (!focus) input.blur();
    } else {
      drafts.set(draftKey(), input.value);
      pop = null;
      input.blur();
      renderBar();
    }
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
        await chat.send(id, text, how());
      } catch (e) {
        if (threadId === id && view === 'thread') { input.value = text; grow(); problem = (e as Error).message; }
      }
      sending = null;
      if (threadId === id && view === 'thread') { renderThread(); renderTools(); }
      return;
    }
    // A new chat: show it at once, the agent's name arrives with the server's answer.
    const pid = projectId;
    starting = { text };
    input.value = '';
    drafts.delete(`new:${pid}`);
    grow();
    view = 'thread';
    threadId = null;
    render();
    try {
      const t = await chat.create(pid, text, how());
      starting = null;
      if (view === 'thread' && threadId === null) { threadId = t.id; remember(); render(); input.focus({ preventScroll: true }); }
    } catch (e) {
      starting = null;
      if (view === 'thread' && threadId === null) {
        view = 'home';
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
    const hit = target.closest<HTMLElement>('[data-act]');
    // Anywhere in the box is the box.
    if (!hit && target.closest('.owc-compose')) input.focus({ preventScroll: true });
    if (!hit) { if (pop && !target.closest('.owc-pop')) setPop(null); return; }
    const t = current();
    switch (hit.dataset.act) {
      case 'bar': setOpen(true); break;
      case 'close': setOpen(false); break;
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
      case 'wide': wide = !wide; widen(); remember(); pop = null; render(); break;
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
  root.addEventListener('keydown', (ev) => {
    const field = ev.target as HTMLElement;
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
    else if (view === 'rules') show('home');
    else setOpen(false);
  });
  root.addEventListener('focusout', (ev) => {
    if (renaming && (ev.target as HTMLElement).classList.contains('owc-rename')) { renaming = false; renderHead(); }
  });
  // The wheel belongs to the chat while the cursor is over it (the world zooms otherwise).
  root.addEventListener('wheel', (ev) => ev.stopPropagation(), { passive: true });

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
      if (threadId === e.id) { threadId = null; if (view === 'thread') view = 'home'; remember(); }
      render();
      return;
    }
    renderBar();
    if (!open) return;
    if (e.kind === 'state') { if (view === 'rules') { renderBar(); return; } render(); return; }
    if (e.kind === 'thread') {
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
    if (view === 'home') for (const node of body.querySelectorAll<HTMLElement>('[data-sub]')) { const t = chat.thread(node.dataset.sub!); if (t) { const s = statusOf(t); node.textContent = s.text; node.dataset.tone = s.tone; } }
    else if (view === 'thread' && !renaming) { const t = current(), sub = head.querySelector('.owc-head-sub'); if (t && sub) sub.textContent = headLine(t); }
  }, 1000);

  void chat.start();
  render();

  return {
    slot,
    get isOpen() { return open; },
    open(id) {
      if (id && chat.thread(id)) { view = 'thread'; threadId = id; }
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
  };
}
