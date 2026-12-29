// What the operator's face in the corner (face.ts) opens: the talk with him (talk.ts), and the setup, which is the first thing it
// opens. Your project folders are a page of the same window. The work itself is out in the city, and in the app it was started in.
import './work.css';
import type { BotDid } from '../../../shared/bot.ts';
import type { Bot } from '../../../shared/botMind.ts';
import type { StudioPlace } from '../../../shared/studio.ts';
import { standsAs, type Standing } from '../../../shared/work.ts';
import { onLive, onLiveOpen, track } from '../api.ts';
import { canNotify, setNotify } from '../background.ts';
import { DEMO } from '../demo.ts';
import { button, el } from '../design/dom.ts';
import { icon, type IconName } from '../design/icons.ts';
import { operatorSvg } from '../design/operator.ts';
import { ago, spent } from '../design/words.ts';
import { why } from '../esc.ts';
import { prefs } from '../prefs.ts';
import type { Line } from '../studio/lines.ts';
import { chairName, givenChairName, theChair } from './chairName.ts';
import type { Outcome } from './conversation.ts';
import { installFace } from './face.ts';
import { FolderPage } from './folderPage.ts';
import { stillHeld } from './openKey.ts';
import { twin, type WorkItem } from './items.ts';
import { projects } from './projects.ts';
import { startSetup, type Setup } from './setup.ts';
import { shortPath } from './setupFlow.ts';
import { startTalk } from './talk.ts';

export interface WorkHooks {
  /** The work as it is known now. */
  items(): WorkItem[];
  /** One of them, whether it is still in the city or not. */
  find(by: { key?: string; id?: string }): WorkItem | undefined;
  /** What the project it is in is called in the city: by the card over its building. */
  called?(item: WorkItem): string;
  /** Straight to one of them in its own app, because the operator was asked for it. */
  go(item: WorkItem): void;
  /** One of them was pressed in what he said: it is shown in the city. */
  pick(key: string): void;
  /** Makes the microphone, which says what it is doing. */
  speak?(status: (words: string | null) => void): HTMLElement;
  keys(): { activity: string; map: string; walk: string } | null;
  /** A sentence for the city itself: what came of it, or null when it is none. */
  city(said: string): Promise<BotDid | null>;
  /** The bot itself, where there is no server to ask: the web demo. */
  alone?: Bot;
  /** What Operations has besides: its work and its questions. */
  studio?: {
    /** It is on this computer: which work belongs together is known then, and there is nothing to set up. */
    here(): boolean;
    /** What it has under a key, or null when it is not there (any more). */
    line(key: string): Line | null;
    /** Which business is in view ('' for none). */
    inView(): string;
    /** Go to something of it: a building, or a page that only Operations has. */
    visit(place: StudioPlace): void;
    /** This window may speak to it. */
    yours(): boolean;
  };
}
export type View = 'talk' | 'setup' | 'projects';
export interface WorkPanel {
  readonly isOpen: boolean;
  readonly el: HTMLElement;
  /** What is open. '' while it is closed. */
  readonly at: View | '';
  /** The bot is working out an answer. */
  readonly thinking: boolean;
  /** Something of Operations changed. */
  redraw(): void;
  /** The talk with the bot. `said`: something that was said aloud, and what comes back is its answer. */
  talk(said?: string): Promise<Outcome>;
  /** Its key was pressed, or the face: the first time it is the setup. */
  summon(): void;
  /** Your project folders, or the setup once more (Settings). */
  show(view: 'projects' | 'setup'): void;
  close(): void;
  /** Sessions may not be shown any more: nothing of one stays in the page, open or closed. The setup and the projects have their own rules. */
  revoke(): void;
}

const DOT: Record<Standing, string> = { ask: 'needs_you', error: 'failed', work: 'running', queued: 'queued', done: 'done' };

export function installWork(h: WorkHooks): WorkPanel {
  /** A button that is a drawing, with its name for whoever cannot see it or asks. */
  const drawn = (name: IconName, label: string, run: () => void, cls = '') => {
    const b = button('', run, `so-icon-btn ${cls}`.trim());
    b.innerHTML = icon(name, 18);
    b.title = label;
    b.setAttribute('aria-label', label);
    return b;
  };
  const corner = installFace(() => { if (root.hidden) panel.summon(); else shut(); }, theChair);
  const root = el('section', 'ow-work so');
  root.hidden = true;
  root.setAttribute('aria-label', chairName());
  const head = el('header'), title = el('h2'), body = el('div', 'oww-body'), foot = el('footer'), status = el('p', 'oww-note oww-status');
  const back = drawn('arrow-left', 'Back', () => goBack(), 'oww-back'), close = drawn('x', 'Close', () => shut()), portrait = el('i', 'oww-portrait');
  portrait.innerHTML = operatorSvg(24);
  portrait.setAttribute('aria-hidden', 'true');
  title.tabIndex = -1;
  status.setAttribute('role', 'status');
  head.append(back, portrait, title, close);
  root.append(head, status, body, foot);
  document.body.append(root);

  let view: View = 'talk', shows = '', setup: Setup | null = null;
  const page = new FolderPage(projects, () => draw(true));
  let returnTo: Element | null = null;
  const phone = () => matchMedia('(max-width: 700px)').matches;
  const say = (text: string) => { status.textContent = text; };
  const acts = (...list: HTMLElement[]) => { const row = el('div', 'oww-acts'); row.append(...list); return row; };

  // ---------- one of them, in what he said ----------
  const where = (item: WorkItem) => (item.inside ? `${item.app} in ${item.inside}` : item.app);
  /** By what it is about, and where nobody knows that by its project. */
  function rowOf(item: WorkItem, all: WorkItem[], title = item.title) {
    const project = h.called?.(item) ?? item.project;
    return line({ key: item.key, standing: item.standing, name: title || project, sub: [title ? project : '', where(item), item.step, twin(item, all)].filter(Boolean).join(' · '), when: item.standing === 'work' ? spent(item.at) : ago(item.at) }, item);
  }
  function line(r: Pick<Line, 'key' | 'standing' | 'name' | 'sub' | 'when' | 'bad'>, item: { standing: Standing; cut?: boolean } = r) {
    const b = button('', () => h.pick(r.key), 'so-row oww-row'), text = el('span', 'so-grow'), dot = el('i', `so-dot ${item.cut ? '' : DOT[item.standing]}`.trim());
    b.dataset.key = r.key;
    dot.setAttribute('aria-hidden', 'true');
    text.append(el('span', 'so-name', r.name), ...(r.sub ? [el('span', r.bad ? 'so-sub bad' : 'so-sub', r.sub)] : []));
    // (The dot says it to whoever sees it. This says it to whoever hears it.)
    b.append(dot, text, el('span', 'oww-state so-sr', standsAs(item)));
    if (r.when) b.append(el('span', 'so-meta', r.when));
    return b;
  }
  const talk = startTalk({
    items: h.items, find: (k) => h.find({ key: k }), row: (item, title) => rowOf(item, h.items(), title), open: h.go,
    city: (said) => h.city(said), name: theChair, alone: h.alone, hidden: () => (!projects.hidden ? '' : projects.unsure ? 'unsure' : 'hidden'), changed: () => { draw(); thinks(); }, recheck: () => projects.hiddenElsewhere(),
    speak: h.speak,
    ops: h.studio && {
      yours: h.studio.yours, is: (k) => h.studio!.line(k), row(k) { const r = h.studio!.line(k); return r && line(r); },
      // What is on this window: the building that is open.
      place: () => { const business = h.studio!.inView(); return business ? { business } : {}; },
      show(place) { const k = place.ask ? `ask ${place.ask}` : place.work ? `work ${place.work}` : ''; if (k && h.studio!.line(k)) h.pick(k); else h.studio!.visit(place); },
    },
  });
  /** The operator looks about while he is at it, in the corner and in the talk. */
  function thinks() {
    corner.set(!root.hidden, talk.busy);
    if (talk.busy) portrait.dataset.busy = ''; else delete portrait.dataset.busy;
  }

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
  /** `afresh`: from the first page, wherever it was left. */
  function begin(afresh = false) {
    // Only the first one is kept as it goes. Taken again, it starts over.
    const first = !projects.welcomed;
    if (first && afresh && projects.tour) projects.saveTour({ at: 0, answered: [], passed: false });
    setup = startSetup({
      name: () => givenChairName(),
      facts: () => ({ keys: phone() ? null : h.keys(), projects: projects.list.filter((p) => p.dir),
        alerts: { can: canNotify(), on: prefs.notify && canNotify() && Notification.permission === 'granted' } }),
      named: (name, how) => { void projects.saveChair({ name, welcomed: true, how }).catch((e: unknown) => say(why(e))); go('talk'); },
      findFolders: () => projects.folders(),
      addProject: (dir) => projects.add(dir),
      chooseFolder: () => go('projects'),
      setAlerts: setNotify,
      saved: (progress) => { if (first) projects.saveTour(progress); },
      did: (step, what, n) => track('onboarding', { step, did: what, first, ...(n == null ? {} : { n }) }),
    }, first && !afresh ? projects.tour : null);
    go('setup');
  }

  // ---------- the window ----------
  function draw(again = false) {
    thinks();
    if (root.hidden) return;
    if (view === 'talk') talk.tick();
    const next = JSON.stringify([view, chairName()]);
    if (next === shows && !again) return;
    const moved = (JSON.parse(shows || '[]') as unknown[])[0] !== view;
    shows = next;
    // What has the keyboard keeps it: the same row, or the same button, after it is drawn again.
    const active = document.activeElement as HTMLElement | null, held = active && body.contains(active) ? active : null, row = held?.dataset.key, label = held?.textContent, y = body.scrollTop;
    root.dataset.view = view;
    title.textContent = view === 'talk' ? chairName() : view === 'setup' ? 'Setup' : 'Projects';
    root.setAttribute('aria-label', title.textContent);
    // (There is something to go back to from the setup, and from the folders while that is going on.)
    back.hidden = view === 'talk' || view === 'projects' && !(setup && !setup.done);
    portrait.hidden = view !== 'talk';
    if (view === 'talk') { if (talk.el.parentElement !== body) { body.replaceChildren(talk.el); talk.show(); } }
    else if (view === 'setup') { if (setup && setup.el.parentElement !== body) body.replaceChildren(setup.el); }
    else { body.replaceChildren(); drawProjects(); }
    if (moved) { foot.hidden = view !== 'talk'; foot.replaceChildren(...(view === 'talk' ? [talk.foot] : [])); }
    if (view !== 'talk') body.scrollTop = moved ? 0 : y;
    if (held && !root.contains(document.activeElement)) ((row && body.querySelector<HTMLElement>(`[data-key="${CSS.escape(row)}"]`)) || [...body.querySelectorAll<HTMLElement>('button, a')].find((x) => x.textContent === label) || title).focus({ preventScroll: true });
  }
  function go(to: View) {
    view = to;
    say('');
    draw(true);
    // (On a phone the keyboard would come up over the talk before there is something to say.)
    if (to === 'setup') setup?.focus(); else if (to === 'talk' && !matchMedia('(pointer: coarse)').matches) talk.focus(); else title.focus({ preventScroll: true });
  }
  function goBack() {
    // Leaving the first setup for the talk is an answer too: it does not come back by itself. (Closing the window keeps your place.)
    if (view === 'setup' && setup && !setup.done && !projects.welcomed) { setup = null; void projects.saveChair({ name: projects.chairName, welcomed: true, how: 'skipped' }).catch(() => null); }
    if (view === 'projects' && setup && !setup.done) { go('setup'); setup.refresh(); return; }
    go('talk');
  }
  function appear() {
    if (!root.hidden) return;
    returnTo = document.activeElement;
    root.hidden = false;
    shows = '';
    document.body.classList.add('work-open');
  }
  /** Nothing of it stays in the page, for anything to read. */
  function wipe() {
    body.replaceChildren();
    foot.replaceChildren();
    title.textContent = chairName();
    say('');
    shows = '';
  }
  function shut() {
    if (root.hidden) return;
    root.hidden = true;
    // The first setup keeps its place. One that was taken again is over: the face opens the talk.
    if (projects.welcomed) setup = null;
    wipe();
    document.body.classList.remove('work-open');
    thinks();
    if (returnTo instanceof HTMLElement && returnTo.isConnected && returnTo !== document.body) returnTo.focus({ preventScroll: true });
    else (document.activeElement as HTMLElement | null)?.blur();
    returnTo = null;
  }
  const escape = () => { if (view === 'projects' && !back.hidden) goBack(); else shut(); };
  // Escape, Enter, Space and Tab are this window's while it has the keyboard. The rest still moves you about the city.
  root.addEventListener('keydown', (e) => {
    if (stillHeld(e)) e.preventDefault();
    if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); escape(); }
    else if (['Enter', ' ', 'Tab'].includes(e.key) || e.target instanceof HTMLInputElement || (e.target as HTMLElement).tagName === 'TEXTAREA') e.stopPropagation();
  });
  for (const type of ['wheel', 'pointerdown', 'mousedown', 'touchstart'] as const) root.addEventListener(type, (e) => e.stopPropagation(), { passive: true });
  // The talk is one for all windows: what is said in another one is seen here, also after the server was gone for a moment.
  onLive((news) => { if (news.type === 'bot:changed') talk.heard(); });
  onLiveOpen(() => talk.heard());
  // Who is at work changes while it is open, and what may no longer be seen goes.
  setInterval(() => draw(), 700);
  let turn = projects.turn;
  projects.on(() => {
    if (turn !== projects.turn) { turn = projects.turn; page.forget(); setup?.privacy(); talk.heard(); }
    setup?.refresh();
    if (view === 'projects') draw(true);
  });

  const panel: WorkPanel = {
    get isOpen() { return !root.hidden; },
    get thinking() { return talk.busy; },
    get at() { return root.hidden ? '' : view; },
    el: root,
    redraw: () => draw(),
    async talk(said = '') {
      if (view !== 'talk' || root.hidden) { appear(); go('talk'); }
      return said ? talk.say(said) : { ok: true, say: '' };
    },
    summon() {
      appear();
      if (!DEMO && setup && !setup.done) go('setup'); else if (!DEMO && !projects.welcomed && !h.studio?.here()) begin(); else go('talk');
    },
    show(to) {
      appear();
      if (to === 'setup') begin(true); else { page.quiet(); go('projects'); }
    },
    close: shut,
    revoke() {
      talk.forget();
      say('');
      if (root.hidden) wipe();
    },
  };
  return panel;
}
