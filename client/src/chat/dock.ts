// The chat in the top right corner: a small bar that opens into your projects and the agents working in
// them. It never pauses the world, because the world is the rest of the interface: send a message here and
// the agent walks out of its apartment over there.
import './dock.css';
import type { ChatAccess, ChatFolder, ChatMessage, ChatPart, ChatThreadInfo } from '../../../shared/types.ts';
import { chat, type ChatEvent } from './store.ts';
import { renderMarkdown } from './markdown.ts';
import { onPrefs, prefs } from '../prefs.ts';

export interface DockHooks {
  /** Let the mouse go, so the cursor can reach the chat. */
  freeCursor(): void;
  /** The key that opens the chat, as the player bound it. */
  keyLabel(): string;
  /** What the agent is doing in the city right now ("Driving to work"), when it lives there. */
  phase?(threadId: string): string | null;
  /** Go and stand next to the agent. */
  watch?(threadId: string): void;
  /** Settings, on the page where models are connected. */
  openSettings?(): void;
}

export interface ChatDock {
  readonly isOpen: boolean;
  /** Open the chat, on one thread when given. */
  open(threadId?: string): void;
  close(): void;
  /** The chat key: open and put the cursor in the box. */
  summon(): void;
}

type View = 'home' | 'thread' | 'folders';
type Pop = 'model' | 'access' | 'project' | 'more' | 'delete' | null;

const ACCESS: Record<ChatAccess, [string, string]> = {
  read: ['Read only', 'Looks around and answers. Changes nothing.'],
  edit: ['Can edit', 'Edits files in the project and runs safe commands.'],
  full: ['Full access', 'Runs anything in the project without asking.'],
};
const STARTERS = ['What can you help me with here?', 'Explain this project to me', 'Find one thing worth fixing'];
const STORE = 'ow.chat.ui';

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

const short = (dir: string | null) => (dir ? dir.replace(/^\/(Users|home)\/[^/]+/, '~') : '');

export function installChatDock(hooks: DockHooks): ChatDock {
  const saved = (() => { try { return JSON.parse(localStorage.getItem(STORE) || '{}') as Record<string, string>; } catch { return {}; } })();
  let open = false;
  let view: View = 'home';
  let threadId: string | null = saved.threadId ?? null;
  let projectId = saved.projectId ?? 'general';
  let draftModel: string | null = saved.model ?? null;
  let draftAccess: ChatAccess = saved.access === 'read' || saved.access === 'full' ? saved.access : 'edit';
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
    <section class="owc-panel" hidden aria-label="Chats with your agents">
      <header class="owc-head"></header>
      <div class="owc-body"></div>
      <div class="owc-pop" hidden></div>
      <footer class="owc-foot">
        <p class="owc-problem" hidden role="alert"></p>
        <textarea class="owc-input" rows="1" aria-label="Message"></textarea>
        <div class="owc-tools"></div>
      </footer>
    </section>`;
  document.body.append(root);
  document.body.classList.add('has-chat');
  const bar = root.querySelector<HTMLButtonElement>('.owc-bar')!;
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
    try { localStorage.setItem(STORE, JSON.stringify({ threadId: threadId ?? undefined, projectId, model: draftModel ?? undefined, access: draftAccess })); } catch { /* private mode */ }
  };
  const current = () => (threadId ? chat.thread(threadId) : null);
  const draftKey = () => (view === 'thread' && threadId ? threadId : `new:${projectId}`);

  // ---------- words for what an agent is doing ----------
  function stateOf(t: ChatThreadInfo): 'working' | 'error' | 'asleep' {
    return t.status === 'running' ? 'working' : t.status === 'error' ? 'error' : 'asleep';
  }
  function stateLine(t: ChatThreadInfo) {
    const phase = hooks.phase?.(t.id) ?? null;
    if (t.status === 'running') return [phase && !['At work', 'Waiting for input', 'Sleeping'].includes(phase) ? phase : 'Working', t.lastAction].filter(Boolean).join(' · ');
    if (t.status === 'error') return ['Hit a problem', ago(t.finishedAt)].filter(Boolean).join(' · ');
    const resting = !phase || phase === 'Sleeping' ? 'Asleep' : phase === 'At work' || phase === 'Waiting for input' ? 'At the desk' : phase;
    return [resting, t.finishedAt ? `finished ${ago(t.finishedAt)}` : ''].filter(Boolean).join(' · ');
  }

  // ---------- the small bar ----------
  function renderBar() {
    const working = chat.working, unread = chat.unread;
    const dot = bar.querySelector<HTMLElement>('.owc-dot')!, text = bar.querySelector<HTMLElement>('.owc-bar-text')!;
    let state = '', words = 'Ask anything';
    if (working.length === 1) { state = 'working'; words = `${working[0].agent} is ${(hooks.phase?.(working[0].id) ?? 'working').toLowerCase().replace(/^(at work|waiting for input|sleeping)$/, 'working')}`; }
    else if (working.length > 1) { state = 'working'; words = `${working.length} agents working`; }
    else if (unread.length) { state = unread.some((t) => t.status === 'error') ? 'error' : 'new'; words = unread.length === 1 ? `${unread[0].agent} replied` : `${unread.length} new replies`; }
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
      head.append(el('h2', '', 'Chats'), link('Close', 'close'));
      return;
    }
    if (view === 'folders') {
      head.append(link('Chats', 'home'), el('h2', '', 'Add A Project'), link('Close', 'close'));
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
      main.append(el('b', '', t?.agent ?? 'New chat'), el('span', 'owc-head-sub', t ? `${chat.project(t.projectId).name} · ${stateLine(t)}` : `Starting in ${chat.project(projectId).name}`));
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
    const dot = el('span', 'owc-dot');
    dot.dataset.s = stateOf(t);
    const main = el('span', 'owc-row-main');
    main.append(el('b', '', t.agent), document.createTextNode(t.title));
    const sub = el('span', 'owc-row-sub', stateLine(t));
    sub.dataset.sub = t.id;
    row.append(dot, main, sub);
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
      for (const p of chat.projects) {
        const mine = chat.threads.filter((t) => chat.project(t.projectId).id === p.id);
        if (!mine.length && p.id === 'general' && chat.projects.length > 1 && projectId !== 'general') continue;
        const section = el('section', `owc-proj${p.id === projectId ? ' on' : ''}`);
        const top = el('div', 'owc-proj-head');
        top.append(el('h3', '', p.name), el('span', '', p.missing ? 'Folder is missing' : p.dir ? short(p.dir) : 'No folder, just talk'));
        const fresh = el('button', 'owc-link', 'New chat');
        fresh.type = 'button';
        fresh.dataset.act = 'new';
        fresh.dataset.pid = p.id;
        top.append(fresh);
        section.append(top);
        for (const t of mine) section.append(rowFor(t));
        wrap.append(section);
      }
      const add = el('button', 'owc-link owc-add', 'Add a project folder');
      add.type = 'button';
      add.dataset.act = 'folders';
      wrap.append(add);
    }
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
    return art;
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
      list.append(fresh);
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
  function filesFor() {
    const t = view === 'thread' ? current() : null;
    const project = chat.project(t ? t.projectId : projectId);
    return !!project.dir && !project.missing && !!pickedModel()?.agent;
  }

  function renderTools() {
    tools.replaceChildren();
    const t = view === 'thread' ? current() : null;
    const pick = (text: string, act: string) => { const b = el('button', 'owc-pick', text); b.type = 'button'; b.dataset.act = act; b.setAttribute('aria-haspopup', 'listbox'); return b; };
    const hidden = view === 'folders';
    foot.hidden = hidden;
    if (hidden) return;
    if (view === 'home') tools.append(pick(chat.project(projectId).name, 'pick-project'));
    const model = pickedModel();
    tools.append(pick(model ? model.label : 'No model yet', 'pick-model'));
    if (filesFor()) tools.append(pick(ACCESS[t ? t.access : draftAccess][0], 'pick-access'));
    const running = t?.status === 'running' || !!starting;
    const send = el('button', `owc-send${running ? ' stop' : ''}`, running ? 'Stop' : 'Send');
    send.type = 'button';
    send.dataset.act = running ? 'stop' : 'send';
    if (starting) send.disabled = true;
    tools.append(send);
    input.placeholder = view === 'home' ? `New chat in ${chat.project(projectId).name}` : t ? `Message ${t.agent}` : 'Message';
    problemEl.hidden = !problem;
    problemEl.textContent = problem ?? '';
  }

  function grow() {
    input.style.height = 'auto';
    input.style.height = `${Math.min(168, input.scrollHeight)}px`;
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
    popEl.className = `owc-pop${pop === 'more' || pop === 'delete' ? ' top' : ''}`;
    if (!pop) return;
    const t = view === 'thread' ? current() : null;
    if (pop === 'model') {
      if (!chat.models.length) popEl.append(el('p', 'owc-quiet', chat.setupHint ?? 'No model is connected yet.'));
      const chosen = pickedModel()?.id;
      let group = '';
      for (const m of chat.models) {
        if (m.group !== group) { group = m.group; popEl.append(el('h5', '', group)); }
        popEl.append(option(m.label, 'set-model', { id: m.id }, m.id === chosen, m.agent ? undefined : 'Talks only, no files'));
      }
    } else if (pop === 'access') {
      const chosen = t ? t.access : draftAccess;
      for (const key of ['read', 'edit', 'full'] as ChatAccess[]) popEl.append(option(ACCESS[key][0], 'set-access', { v: key }, key === chosen, ACCESS[key][1]));
    } else if (pop === 'project') {
      for (const p of chat.projects) popEl.append(option(p.name, 'set-project', { pid: p.id }, p.id === projectId, p.dir ? short(p.dir) : 'No folder, just talk'));
      popEl.append(option('Add a project folder', 'folders', {}, false));
    } else if (pop === 'more') {
      if (hooks.watch) popEl.append(option('Watch in the city', 'watch', {}, false));
      popEl.append(option('Rename', 'rename', {}, false), option('Delete chat', 'delete', {}, false));
    } else if (pop === 'delete') {
      popEl.append(el('p', 'owc-quiet', 'Delete this chat for good? The project folder is not touched.'));
      const yes = option('Delete chat', 'delete-yes', {}, false);
      yes.classList.add('bad');
      popEl.append(yes, option('Keep it', 'pop-close', {}, false));
    }
    if (!popEl.classList.contains('top')) popEl.style.bottom = `${foot.offsetHeight + 6}px`;
    else popEl.style.bottom = '';
  }
  const setPop = (next: Pop) => { pop = pop === next ? null : next; renderPop(); };

  // ---------- putting it together ----------
  function renderBody() {
    if (view === 'home') renderHome();
    else if (view === 'folders') renderFolders();
    else renderThread();
  }
  function render() {
    renderBar();
    if (!open) return;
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
    remember();
    render();
    loadDraft();
    if (open && next !== 'folders') input.focus({ preventScroll: true });
  }

  function setOpen(on: boolean, focus = true) {
    if (on === open) { if (on && focus) input.focus({ preventScroll: true }); return; }
    open = on;
    root.classList.toggle('open', on);
    document.body.classList.toggle('chat-open', on);
    bar.hidden = on;
    bar.setAttribute('aria-expanded', String(on));
    panel.hidden = !on;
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
      if (!t || t.status === 'running') return;
      const id = threadId;
      sending = text;
      input.value = '';
      drafts.delete(id);
      grow();
      renderThread();
      try {
        await chat.send(id, text, model.id, t.access);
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
      const t = await chat.create(pid, text, model.id, draftAccess);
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
    if (!hit) { if (pop && !target.closest('.owc-pop')) setPop(null); return; }
    const t = current();
    switch (hit.dataset.act) {
      case 'bar': setOpen(true); break;
      case 'close': setOpen(false); break;
      case 'home': show('home'); break;
      case 'reload': void chat.refresh(); break;
      case 'settings': hooks.openSettings?.(); break;
      case 'thread': show('thread', hit.dataset.id!); break;
      case 'new': projectId = hit.dataset.pid!; show('home'); break;
      case 'starter': input.value = hit.textContent ?? ''; grow(); input.focus(); break;
      case 'folders': show('folders'); break;
      case 'add-folder': void addFolder(hit.dataset.dir!); break;
      case 'remove-project': void chat.removeProject(hit.dataset.pid!).then(() => { if (projectId === hit.dataset.pid) projectId = 'general'; if (view === 'folders') renderFolders(); }, (e: Error) => { problem = e.message; }); break;
      case 'pick-model': setPop('model'); break;
      case 'pick-access': setPop('access'); break;
      case 'pick-project': setPop('project'); break;
      case 'more': setPop('more'); break;
      case 'pop-close': setPop(null); break;
      case 'set-model':
        if (view === 'thread' && t) void chat.patch(t.id, { model: hit.dataset.id! }).then(renderTools, () => null);
        draftModel = hit.dataset.id!;
        remember();
        setPop(null);
        renderTools();
        input.focus();
        break;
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
      case 'stop': if (t) void chat.stop(t.id).catch(() => null); break;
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
    const field = (ev.target as HTMLElement).querySelector<HTMLInputElement>('input[name="dir"]');
    if (field?.value.trim()) void addFolder(field.value.trim());
  });

  // ---------- keys ----------
  input.addEventListener('input', () => { grow(); if (problem) { problem = null; renderTools(); } });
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
    ev.stopPropagation();
    if (pop) setPop(null);
    else setOpen(false);
  });
  root.addEventListener('focusout', (ev) => {
    if (renaming && (ev.target as HTMLElement).classList.contains('owc-rename')) { renaming = false; renderHead(); }
  });
  // The wheel belongs to the chat while the cursor is over it (the world zooms otherwise).
  root.addEventListener('wheel', (ev) => ev.stopPropagation(), { passive: true });

  // ---------- staying in step with the server ----------
  chat.on((e: ChatEvent) => {
    if (e.kind === 'removed') {
      if (threadId === e.id) { threadId = null; if (view === 'thread') view = 'home'; remember(); }
      render();
      return;
    }
    renderBar();
    if (!open) return;
    if (e.kind === 'state') { render(); return; }
    if (e.kind === 'thread') {
      if (view === 'home') { const y = body.scrollTop; renderHome(); body.scrollTop = y; return; }
      if (view !== 'thread' || e.id !== threadId) return;
      const t = current();
      renderHead();
      renderTools();
      const msgs = chat.messages(e.id);
      if (msgs?.length && e.was?.status !== t?.status) refreshMessage(msgs[msgs.length - 1].id);
      else { const live = body.querySelector('.owc-live-text'); if (live && t) live.textContent = t.lastAction || 'Working'; }
      // Read as it arrives: a reply that lands while you're looking at it is not "new".
      if (t?.unread && t.status !== 'running') void chat.patch(t.id, { read: true }).catch(() => null);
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
    if (view === 'home') for (const node of body.querySelectorAll<HTMLElement>('[data-sub]')) { const t = chat.thread(node.dataset.sub!); if (t) node.textContent = stateLine(t); }
    else if (view === 'thread' && !renaming) { const t = current(), sub = head.querySelector('.owc-head-sub'); if (t && sub) sub.textContent = `${chat.project(t.projectId).name} · ${stateLine(t)}`; }
  }, 1000);

  void chat.start();
  render();

  return {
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
  };
}
