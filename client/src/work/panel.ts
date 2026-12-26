// Activity: who is at work, where, and the way back to each one. The work itself stays in the app it was started in
// (SSHCode, Claude Code, Codex, Grok Build): nothing of what was said there is shown here, and nothing can be sent.
// It opens with its key, from the city's menu, or by picking an agent, its speech bubble or a building with work in it.
import './work.css';
import type { SshcodeRun, UsageReport } from '../../../shared/types.ts';
import { STANDING, type Source } from '../../../shared/work.ts';
import { track } from '../api.ts';
import { canNotify, setNotify } from '../background.ts';
import { DEMO, REPO_URL } from '../demo.ts';
import { showDownloads } from '../download.ts';
import { onPrefs, prefs } from '../prefs.ts';
import { givenChairName } from './chairName.ts';
import { FolderPage } from './folderPage.ts';
import { stillHeld } from './openKey.ts';
import { mark, savedIdentity, summary, type WorkItem } from './items.ts';
import { projects } from './projects.ts';
import { startSetup, type Setup } from './setup.ts';
import { SourceReturn, type FreshFeed } from './sourceReturn.ts';
import { shortPath } from './setupFlow.ts';

export interface WorkHooks {
  /** The work as it is known now, all of it or that of one building. */
  items(building?: string): WorkItem[];
  /** One of them, whether it is still on the list or not. */
  find(by: { key?: string; id?: string }): WorkItem | undefined;
  /** Read the feed now, for a click that was just made. */
  fresh(): Promise<FreshFeed>;
  /** A session by its key in the newest read there is, whoever asked for it. */
  latest(key: string): SshcodeRun | undefined;
  /** The agent's id when it has a body in the city, else null. */
  resident(item: WorkItem): string | null;
  /** The color and the kind of its bot. */
  look(item: WorkItem): { color: string; kind: string };
  /** Watch it go about its day. */
  follow(item: WorkItem): void;
  /** Watch it walk to its building once more. */
  arrival(item: WorkItem): void;
  enter(building: string): void;
  home(item: WorkItem): void;
  /** Read the saved runs of earlier versions again, for a click that was just made. False when that does not count any more (`still`: the page it was made on is there). */
  freshSaved(still: () => boolean): Promise<boolean>;
  residents?(): void;
  settings(): void;
  /** Makes the Speak button, which says what the microphone is doing. */
  speak?(status: (words: string | null) => void): HTMLElement;
  keys(): { activity: string; map: string; walk: string } | null;
}
export interface WorkPanel {
  readonly isOpen: boolean;
  readonly el: HTMLElement;
  /** All of the work, that of one building, or one agent's. */
  open(at?: { building?: string; agent?: string }): void;
  /** Its key was pressed: the first time it is the setup. */
  summon(): void;
  close(): void;
  /** Sessions may not be shown any more: nothing of one stays in the page, open or closed. The setup and the projects have their own rules. */
  revoke(): void;
}

type View = 'list' | 'one' | 'setup' | 'projects';
const LOST = 'That session was closed or is hidden now.';

export function installWork(h: WorkHooks): WorkPanel {
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text?: string) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  };
  const button = (label: string, run: () => void, cls = 'oww-quiet') => {
    const b = el('button', cls, label);
    b.type = 'button';
    b.addEventListener('click', run);
    return b;
  };
  const root = el('section', 'ow-work');
  root.hidden = true;
  root.setAttribute('aria-label', 'Activity');
  const head = el('header'), title = el('h2'), sub = el('p', 'oww-sub'), body = el('div', 'oww-body'), foot = el('footer'), status = el('p', 'oww-note oww-status');
  const back = button('Back', () => goBack()), close = button('Close', () => shut());
  title.tabIndex = -1;
  status.setAttribute('role', 'status');
  const words = el('div', 'oww-title');
  words.append(title, sub);
  head.append(back, words, close);
  root.append(head, status, body, foot);
  document.body.append(root);
  const theme = () => { root.dataset.theme = prefs.chatTheme === 'dark' ? 'dark' : 'light'; };
  theme();
  onPrefs(theme);

  let view: View = 'list', building = '', key = '', drawn = '', setup: Setup | null = null;
  const page = new FolderPage(projects, () => draw(true));
  let returnTo: Element | null = null;
  const phone = () => matchMedia('(max-width: 700px)').matches;
  const items = () => h.items(building || undefined);
  const say = (text: string) => { status.textContent = text; };
  const acts = (...list: (HTMLElement | null)[]) => { const row = el('div', 'oww-acts'); row.append(...list.filter((x): x is HTMLElement => !!x)); return row; };

  function face(item: WorkItem) {
    const look = h.look(item), i = el('i', 'oww-face');
    i.dataset.kind = look.kind;
    i.style.setProperty('--bot', look.color);
    i.setAttribute('aria-hidden', 'true');
    return i;
  }
  const where = (item: WorkItem) => (item.inside ? `${item.app} in ${item.inside}` : item.app);
  /** The time, and the day as well when that was not today. */
  const clock = (iso: string | null) => {
    if (!iso) return '';
    const d = new Date(iso), at = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return d.toDateString() === new Date().toDateString() ? at : `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${at}`;
  };

  // ---------- the list ----------
  function rowOf(item: WorkItem, all: WorkItem[]) {
    const b = button('', () => show(item.key), 'oww-row'), text = el('span', 'oww-words'), end = mark(item, all);
    b.dataset.key = item.key;
    const line = el('small', '', [where(item), item.step || clock(item.at), end].filter(Boolean).join(' · '));
    text.append(el('b', '', item.project), line);
    const state = el('span', 'oww-state', STANDING[item.standing]);
    state.dataset.s = item.standing;
    b.append(face(item), text, state);
    return b;
  }
  function drawList(all: WorkItem[]) {
    if (!all.length) {
      const empty = el('div', 'oww-empty');
      empty.append(el('h3', '', building ? 'Nobody Is At Work Here' : 'No Work To Show'),
        el('p', '', building ? 'Sessions in this project appear here when they start.' : 'Start Claude Code, Codex, Grok Build or SSHCode as you always do. Open sessions appear here by themselves, unless private projects are hidden.'));
      body.append(empty);
      return;
    }
    for (const item of all) body.append(rowOf(item, all));
  }

  // ---------- one of them ----------
  /** One showing of one session. Closing it, going back, or opening it again starts another. */
  let visit = 0;
  const returns = new SourceReturn(() => h.fresh());
  const SAYS = { failed: 'OpenWorld could not check this session. Try again.', changed: 'This session has changed. Look at it again, then try once more.' };
  function busy() { for (const b of body.querySelectorAll<HTMLElement>('[data-back]')) if (returns.busy(`${visit} ${b.dataset.back}`)) b.setAttribute('aria-busy', 'true'); else b.removeAttribute('aria-busy'); }
  /** A button that uses the way back to a session. It holds no link: there is none until the session was looked at once more. */
  function wayBack(label: string, cls: string, item: WorkItem, use: (source: Source) => void | Promise<void>) {
    const run = item.run!, b = button(label, () => {
      const at = visit;
      const asked = returns.run(run, `${at} ${label}`, () => visit === at && !root.hidden && view === 'one' && key === item.key, use, () => h.latest(item.key));
      busy();
      void asked.then((how) => {
        if (visit !== at) return;
        busy();
        // Not in this answer, but in one that was asked for later: it is there, and to be looked at again.
        if (how === 'gone' && h.latest(item.key)) how = 'changed';
        if (how === 'gone') lost(); else if (how === 'failed' || how === 'changed') { draw(true); say(SAYS[how]); }
      });
    }, cls);
    b.dataset.back = label;
    // A key held down is one press.
    b.addEventListener('keydown', (e) => { if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault(); });
    return b;
  }
  async function copy({ id }: Source) {
    const at = visit;
    if (!id) return;
    let done = true;
    try { await navigator.clipboard.writeText(id); } catch { done = false; }
    if (visit === at) say(done ? 'Session ID copied.' : 'Copying was blocked. Select the ID to copy it.');
  }
  /** The id of a saved run of an earlier version. That is read once more as well, and only what it says now is copied. */
  function copySaved(item: WorkItem) {
    const b = button('Copy session ID', () => {
      if (b.hasAttribute('aria-busy')) return;
      const at = visit;
      b.setAttribute('aria-busy', 'true');
      void h.freshSaved(() => visit === at && !root.hidden && view === 'one' && key === item.key).catch(() => null).then((counts) => {
        b.removeAttribute('aria-busy');
        if (visit !== at) return;
        const now = counts ? h.find({ key: item.key }) : undefined;
        if (counts === null) say(SAYS.failed); else if (!now) lost(); else if (savedIdentity(now) !== savedIdentity(item)) { draw(true); say(SAYS.changed); } else void copy(now.source);
      });
    }, 'oww-main');
    return b;
  }
  /** The link is in the page for this one step only. */
  function follow({ open }: Source) {
    if (!open) return;
    const a = el('a');
    a.href = open.href;
    a.hidden = true;
    root.append(a);
    try { a.click(); } finally { a.remove(); }
  }
  function drawOne(item: WorkItem) {
    const main = el('div', 'oww-one'), now = el('p', 'oww-now');
    const state = el('span', 'oww-state', item.standing === 'work' ? item.step : STANDING[item.standing]);
    state.dataset.s = item.standing;
    now.append(face(item), state);
    main.append(now);
    if (item.at) main.append(el('p', '', `${item.ended ? 'Ended' : 'Started'} ${clock(item.at)}`));
    const here = h.resident(item), others = item.building ? h.items(item.building).length : 0;
    const ride = here ? button('Follow in the city', () => h.follow(item), DEMO ? 'oww-main' : 'oww-second') : null;
    if (DEMO) {
      main.append(acts(ride, button('Follow another', () => { const all = h.items(), next = all[(all.findIndex((x) => x.key === item.key) + 1) % all.length]; show(next.key); h.follow(next); }, 'oww-second')),
        el('p', 'oww-note', 'This is a sample agent. When you run the current source, this is where you go back to the real session in SSHCode, Codex or your terminal. The 1.0.18 downloads do not have it.'));
    } else {
      const { source } = item;
      if (source.open) main.append(acts(wayBack(source.open.label, 'oww-main', item, follow), ride));
      if (source.id) {
        const line = el('div', 'oww-id'), b = item.native ? copySaved(item) : wayBack('Copy session ID', source.open ? 'oww-quiet' : 'oww-main', item, copy);
        line.append(el('code', '', source.id), b);
        main.append(line);
      }
      if (source.where) main.append(el('p', 'oww-note', source.where));
      if (!source.open && ride) main.append(acts(ride));
    }
    const more = acts(
      item.building ? button('Go to the building', () => h.enter(item.building)) : null,
      here ? button('Visit the apartment', () => h.home(item)) : null,
      item.building ? button('Watch arrival', () => h.arrival(item)) : null,
      others > 1 ? button(`All work here (${others})`, () => { building = item.building; go('list'); }) : null,
    );
    if (more.childElementCount) main.append(more);
    body.append(main);
  }
  function lost() { key = ''; go('list'); say(LOST); }

  // ---------- your projects ----------
  async function addFolder(dir: string) {
    // It belongs to the setup that was going on when it was asked for, not to one that was begun since.
    const during = setup, made = await page.add(dir);
    if (made && setup && !setup.done) { go('setup'); if (setup === during) setup.saved(made); else setup.refresh(); return; }
    draw(true);
  }
  function drawProjects() {
    const form = el('form', 'oww-form'), field = el('input'), add = el('button', 'oww-main', 'Add');
    field.type = 'text';
    field.placeholder = 'Paste a folder path';
    field.setAttribute('aria-label', 'Folder path');
    field.autocomplete = 'off';
    field.spellcheck = false;
    add.type = 'submit';
    form.append(field, add);
    // Not a password: it is only not to be read off the screen, and nobody should offer to keep it.
    if (projects.hidden) field.classList.add('oww-masked');
    for (const no of ['data-1p-ignore', 'data-lpignore', 'data-bwignore']) field.setAttribute(no, 'true');
    field.setAttribute('data-form-type', 'other');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const dir = field.value.trim();
      field.value = '';
      if (dir) void addFolder(dir);
    });
    body.append(el('p', '', 'A project folder gets a building of its own.'), form);
    if (projects.hidden) body.append(el('p', 'oww-note', projects.unsure ? 'Checking whether private projects may be shown.' : 'Private projects are hidden.'));
    if (page.note) { const note = el('p', `oww-note${page.note.bad ? ' bad' : ''}`, page.note.text); note.setAttribute('role', page.note.bad ? 'alert' : 'status'); body.append(note); }
    const { folders } = page;
    const line = (name: string, dir: string, act: HTMLElement, label = '') => { const row = el('div', 'oww-line'), text = el('span', 'oww-words'); text.append(el('b', '', name), el('small', '', `${label}${shortPath(dir)}`)); row.append(text, act); return row; };
    const mine = projects.list.filter((p) => p.dir);
    for (const p of mine) {
      const label = button(p.finishedAt ? 'Reopen project' : 'Finish project', () => { void page.finish(p.id, !p.finishedAt); });
      // The keyboard stays on this one when its words change, and does not land on that of another project.
      label.dataset.key = `finish ${p.id}`;
      const row = line(p.name, p.dir!, label, p.finishedAt ? 'Finished · ' : '');
      row.append(button('Remove', () => { void page.remove(p.id); }));
      body.append(row);
    }
    if (mine.length) body.append(el('p', 'oww-note', 'Finished is a label in OpenWorld. Sessions in the project go on in their own apps.'));
    const fresh = folders?.filter((f) => !f.added && !projects.list.some((p) => p.dir === f.dir)) ?? [];
    if (!folders) body.append(acts(button('Find folders', () => { void page.find(); }, 'oww-second')));
    else if (!fresh.length) body.append(el('p', 'oww-note', 'Every project folder that was found is here already.'));
    for (const f of fresh.slice(0, 12)) body.append(line(f.name, f.dir, button('Add', () => void addFolder(f.dir))));
  }

  // ---------- the setup ----------
  function begin() {
    // Only the first one is kept as it goes. Taken again, it starts over.
    const first = !projects.welcomed;
    setup = startSetup({
      name: () => givenChairName(),
      facts: () => ({ keys: phone() ? null : h.keys(), projects: projects.list.filter((p) => p.dir),
        alerts: { can: canNotify(), on: prefs.notify && canNotify() && Notification.permission === 'granted' } }),
      named: (name, how) => { void projects.saveChair({ name, welcomed: true, how }).catch((e: Error) => say(e.message)); go('list'); },
      findFolders: () => projects.folders(),
      addProject: (dir) => projects.add(dir),
      chooseFolder: () => go('projects'),
      setAlerts: setNotify,
      saved: (progress) => { if (first) projects.saveTour(progress); },
      did: (step, what, n) => track('onboarding', { step, did: what, first, ...(n == null ? {} : { n }) }),
    }, first ? projects.tour : null);
    go('setup');
  }

  // ---------- how much of each plan is used ----------
  let usage: UsageReport | null = null, usageAt = 0, usageBusy = false, usageBad = false;
  async function loadUsage(fresh = false) {
    if (DEMO || usageBusy || (!fresh && usage && Date.now() - usageAt < 5 * 60_000)) return;
    usageBusy = true;
    drawUsage();
    try {
      const res = await fetch(`/api/usage${fresh ? '?refresh=1' : ''}`);
      if (!res.ok) throw new Error();
      usage = await res.json() as UsageReport;
      usageAt = Date.now();
      usageBad = false;
    } catch { usageBad = true; }
    usageBusy = false;
    drawUsage();
  }
  const plan = el('details', 'oww-usage'), planBody = el('div');
  const until = (iso?: string) => { const left = iso ? Date.parse(iso) - Date.now() : 0, hours = left / 3_600_000; return left <= 0 ? '' : hours < 1 ? `resets in ${Math.max(1, Math.round(left / 60_000))} min` : hours < 36 ? `resets in ${Math.round(hours)} h` : `resets in ${Math.round(hours / 24)} days`; };
  function drawUsage() {
    planBody.replaceChildren();
    if (!usage?.providers.length) planBody.append(el('p', 'oww-note', usageBusy ? 'Checking your plans' : usageBad ? 'Plan usage could not be read just now.' : 'Sign in to Claude or Codex to see your plan usage.'));
    for (const p of usage?.providers ?? []) {
      planBody.append(el('b', '', [p.name, p.plan].filter(Boolean).join(' · ')));
      if (!p.windows.length) planBody.append(el('p', 'oww-note', p.note && p.note !== 'Not available' ? p.note : 'This plan does not report its usage.'));
      for (const w of p.windows) {
        const line = el('p', 'oww-meter'), bar = el('meter');
        bar.max = 100; bar.high = 80; bar.optimum = 0; bar.value = w.usedPercent;
        bar.setAttribute('aria-label', `${p.name} ${w.label}`);
        line.append(el('span', '', [w.label, until(w.resetsAt)].filter(Boolean).join(' · ')), el('span', '', `${w.usedPercent}%`), bar);
        planBody.append(line);
      }
    }
    if (usage) planBody.append(button('Refresh', () => void loadUsage(true)));
  }
  plan.append(el('summary', '', 'Plan usage'), planBody);
  plan.addEventListener('toggle', () => { if (plan.open) void loadUsage(); });
  setInterval(() => { if (!root.hidden && plan.open && !document.hidden) void loadUsage(); }, 60_000);

  // ---------- the window ----------
  const heard = el('span', 'oww-note'), speak = h.speak?.((text) => { heard.textContent = text ?? ''; }) ?? null;
  function drawFoot() {
    foot.replaceChildren();
    foot.hidden = view !== 'list';
    if (foot.hidden) return;
    if (DEMO) {
      const get = el('a', 'oww-main', 'Get the app'), code = el('a', 'oww-quiet', 'View on GitHub');
      get.href = `${REPO_URL}/releases/latest`; code.href = REPO_URL;
      for (const [a, what] of [[get, 'mac'], [code, 'github']] as const) { a.target = '_blank'; a.rel = 'noopener'; a.dataset.get = what; }
      get.addEventListener('click', (e) => { e.preventDefault(); showDownloads(); });
      foot.append(acts(get, code, speak), heard);
      return;
    }
    foot.append(plan, acts(h.residents ? button('Residents', () => h.residents!()) : null, button('Projects', () => { page.quiet(); go('projects'); }), button('Setup', () => begin()), button('Settings', () => h.settings()), speak), heard);
  }
  // The web demo: which way out was taken (the download, or the code). The demo's server keeps no events: what is counted is the link pressed in the sheet (download.ts).
  root.addEventListener('click', (e) => { const got = (e.target as HTMLElement).closest<HTMLElement>('[data-get]'); if (DEMO && got) track('demo_get', { what: got.dataset.get }); });

  function draw(again = false) {
    if (root.hidden) return;
    const all = view === 'setup' || view === 'projects' ? [] : items();
    const item = view === 'one' ? h.find({ key }) : undefined;
    if (view === 'one' && !item) { lost(); return; }
    const others = item?.building ? h.items(item.building).length : 0;
    const next = JSON.stringify([view, building, key, view === 'list' ? all.map(({ run: _run, ...x }) => x) : item && { ...item, run: 0 }, others, !!item && !!h.resident(item)]);
    if (next === drawn && !again) return;
    const fresh = JSON.parse(drawn || '[]') as unknown[], moved = fresh[0] !== view || fresh[2] !== key;
    drawn = next;
    // What has the keyboard keeps it: the same row, or the same button, after it is drawn again.
    const held = body.contains(document.activeElement) ? document.activeElement as HTMLElement : null, row = held?.dataset.key, label = held?.textContent, y = body.scrollTop;
    title.textContent = view === 'setup' ? 'Setup' : view === 'projects' ? 'Projects' : item ? item.project : building ? (all[0]?.project ?? 'Work here') : DEMO ? 'Sample Activity' : 'Activity';
    sub.textContent = item ? where(item) : view === 'list' ? summary(all) || (all.length ? 'Nobody is at work' : '') : '';
    back.hidden = view === 'list' && !building;
    if (view === 'setup') { if (setup && setup.el.parentElement !== body) body.replaceChildren(setup.el); }
    else {
      body.replaceChildren();
      if (view === 'projects') drawProjects(); else if (item) drawOne(item); else drawList(all);
    }
    busy();
    if (moved || !foot.childElementCount || foot.hidden !== (view !== 'list')) drawFoot();
    body.scrollTop = moved ? 0 : y;
    if (held && !body.contains(document.activeElement)) (body.querySelector<HTMLElement>(row ? `[data-key="${CSS.escape(row)}"]` : ':not(*)') ?? [...body.querySelectorAll<HTMLElement>('button, a')].find((x) => x.textContent === label) ?? title).focus({ preventScroll: true });
  }
  function go(to: View) {
    visit++;
    view = to;
    if (to !== 'one') key = '';
    say('');
    draw(true);
    if (to === 'setup') setup?.focus(); else title.focus({ preventScroll: true });
  }
  function show(k: string) { visit++; key = k; view = 'one'; say(''); draw(true); title.focus({ preventScroll: true }); }
  function goBack() {
    // Leaving the first setup for the list is an answer too: it does not come back by itself. (Closing the window keeps your place.)
    if (view === 'setup' && setup && !setup.done && !projects.welcomed) { setup = null; void projects.saveChair({ name: projects.chairName, welcomed: true, how: 'skipped' }).catch(() => null); }
    if (view === 'projects' && setup && !setup.done) { go('setup'); setup.refresh(); return; }
    if (view === 'list') building = '';
    go('list');
  }
  function appear() {
    if (!root.hidden) return;
    returnTo = document.activeElement;
    root.hidden = false;
    drawn = '';
    document.body.classList.add('work-open');
  }
  /** Nothing of it stays in the page, for anything to read. */
  function wipe() {
    body.replaceChildren();
    title.textContent = 'Activity';
    sub.textContent = '';
    say('');
    drawn = '';
  }
  function shut() {
    if (root.hidden) return;
    visit++;
    root.hidden = true;
    wipe();
    document.body.classList.remove('work-open');
    if (returnTo instanceof HTMLElement && returnTo.isConnected && returnTo !== document.body) returnTo.focus({ preventScroll: true });
    else (document.activeElement as HTMLElement | null)?.blur();
    returnTo = null;
  }
  // Escape, Enter, Space and Tab are this window's while it has the keyboard. The rest still moves you about the city.
  root.addEventListener('keydown', (e) => {
    if (stillHeld(e)) e.preventDefault();
    if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); if (view === 'one' || view === 'projects') goBack(); else shut(); }
    else if (['Enter', ' ', 'Tab'].includes(e.key) || e.target instanceof HTMLInputElement) e.stopPropagation();
  });
  for (const type of ['wheel', 'pointerdown', 'mousedown', 'touchstart'] as const) root.addEventListener(type, (e) => e.stopPropagation(), { passive: true });
  // Who is at work changes while it is open, and what may no longer be seen goes.
  setInterval(() => { draw(); busy(); }, 700);
  let turn = projects.turn;
  projects.on(() => {
    if (turn !== projects.turn) { turn = projects.turn; page.forget(); setup?.privacy(); }
    setup?.refresh();
    if (view === 'projects') draw(true);
  });

  return {
    get isOpen() { return !root.hidden; },
    el: root,
    open(at = {}) {
      building = at.building ?? '';
      const found = at.agent ? h.find({ id: at.agent }) : undefined;
      const only = building ? h.items(building) : [];
      appear();
      // One piece of work in a building needs no choosing.
      if (found) { building = ''; show(found.key); } else if (only.length === 1) { building = ''; show(only[0].key); } else { go('list'); if (at.agent) say(LOST); }
    },
    summon() {
      building = '';
      appear();
      if (!DEMO && setup && !setup.done) go('setup'); else if (!DEMO && !projects.welcomed) begin(); else go('list');
    },
    close: shut,
    revoke() {
      if (root.hidden) { visit++; building = key = ''; wipe(); return; }
      if (view === 'setup' || view === 'projects') return;
      const had = view === 'one', held = root.contains(document.activeElement);
      visit++;
      view = 'list';
      building = key = '';
      wipe();
      draw(true);
      if (had) say(LOST);
      if (held && !root.contains(document.activeElement)) title.focus({ preventScroll: true });
    },
  };
}
