// One piece of work that was picked, in the city or in a building that is open: one line at the foot of the picture. What it is,
// how it stands, and the way back to it in its own app, where the work itself stays.
import './card.css';
import type { Done } from '../../../shared/bot.ts';
import type { LocalIdeRun } from '../../../shared/types.ts';
import { standsAs, type Source, type Standing } from '../../../shared/work.ts';
import { DEMO } from '../demo.ts';
import { adrift, button, el, once } from '../design/dom.ts';
import { icon } from '../design/icons.ts';
import { ago, spent } from '../design/words.ts';
import { savedIdentity, twin, type WorkItem } from './items.ts';
import { stillHeld } from './openKey.ts';
import { SourceReturn, type FreshFeed } from './sourceReturn.ts';

/** Something of Operations that no session stands for: what is said of it, and its page there. */
export interface OpsCard { standing: Standing; name: string; sub: string; label: string; open(): void }
export interface CardHooks {
  /** All of the work as it is known now. */
  items(): WorkItem[];
  /** One of them, whether it is still in the city or not. */
  find(by: { key?: string; id?: string }): WorkItem | undefined;
  /** Read the feed now, for a click that was just made. */
  fresh(): Promise<FreshFeed>;
  /** A session by its key in the newest read there is, whoever asked for it. */
  latest(key: string): LocalIdeRun | undefined;
  /** Read the saved runs of earlier versions again, for a click that was just made. False when that does not count any more (`still`: the line it was made on is there). */
  freshSaved(still: () => boolean): Promise<boolean>;
  /** What the project it is in is called in the city: by the card over its building. */
  called?(item: WorkItem): string;
  /** Whose character it is: the mark beside it. */
  kind(item: WorkItem): string;
  /** What Operations has under this key, or null when it is not there (any more). */
  ops?(key: string): OpsCard | null;
  /** The building that is open under the line, or nothing: the keyboard goes there when what it came from is gone. */
  under?(): HTMLElement | null;
  /** On to another agent, in the web demo. */
  another?(item: WorkItem, held: boolean): void;
  /** Watch it in the city: where there is nothing to go back to. */
  follow(item: WorkItem): void;
  /** Something was opened, or closed. */
  changed(): void;
}
export interface WorkCard {
  readonly el: HTMLElement;
  /** The key of what is shown. '' while nothing is. */
  readonly key: string;
  /** Show one, by its key ("work …" and "ask …" are of Operations). `held`: the keyboard was on it. False when it is not there (any more), which it says. */
  open(key: string, held?: boolean): boolean;
  /** Straight to it in its own app, because the operator was asked for it. */
  go(item: WorkItem): void;
  /** Look again at what is shown. */
  update(): void;
  close(): void;
  /** Sessions may not be shown any more: nothing of one stays in the page. */
  revoke(): void;
}

const LOST = 'That session was closed or is hidden now.';
/** The same for what is of Operations, by how its key begins. (A question is gone when somebody answered it, there or on a phone.) */
const OVER: Record<string, string> = { ask: 'That question is closed now.', starts: 'These questions are closed now.', work: 'That work is not in Operations any more.' };
const SAYS = { failed: 'OpenWorld could not check this session. Try again.', changed: 'This session has changed. Look at it again, then try once more.' };
const DOT: Record<Standing, string> = { ask: 'needs_you', error: 'failed', work: 'running', queued: 'queued', done: 'done' };
/** A new window takes a moment before its session counts as open. A second one would go on in the same session. */
const SETTLES = { show: 1000, again: 12_000, copy: 500 };
/** This long it says that something is not there any more. */
const GONE = 5000;

export function installCard(h: CardHooks): WorkCard {
  const root = el('section', 'ow-card so'), chip = el('i', 'owc-face'), words = el('div', 'owc-words'), name = el('b', 'owc-name'), sub = el('span', 'owc-sub'), note = el('p', 'owc-note'), acts = el('div', 'owc-acts'), close = button('', () => card.close(), 'so-icon-btn owc-x');
  root.hidden = true;
  // It is called what it says: the title and how that stands.
  name.id = 'owc-name';
  sub.id = 'owc-sub';
  root.setAttribute('aria-labelledby', `${name.id} ${sub.id}`);
  chip.setAttribute('aria-hidden', 'true');
  note.setAttribute('role', 'status');
  close.innerHTML = icon('x', 18);
  close.title = 'Close';
  close.setAttribute('aria-label', 'Close');
  words.append(name, sub, note);
  root.append(chip, words, acts, close);
  document.body.append(root);

  let key = '', drawn = '', gone = 0, returnTo: Element | null = null;
  /** One showing of one session. Closing it, or opening it again, starts another. */
  let visit = 0;
  const returns = new SourceReturn(() => h.fresh());
  /** What is being done with a session on this computer, and until when it is not to be asked for again. Kept beside the buttons: those are made anew each time the line is drawn. */
  const doing = new Map<string, number>();
  /** Counts what was said here, so that something late does not come over something newer. */
  let said = 0;
  const say = (text: string) => { said++; note.textContent = text; };
  const shows = (at: number, k: string) => visit === at && !root.hidden && key === k;
  function busy() {
    const mark = (b: HTMLElement, on: boolean) => { if (on) b.setAttribute('aria-busy', 'true'); else b.removeAttribute('aria-busy'); };
    for (const b of acts.querySelectorAll<HTMLElement>('[data-back]')) mark(b, returns.busy(`${visit} ${b.dataset.back}`));
    for (const b of acts.querySelectorAll<HTMLElement>('[data-doing]')) mark(b, Date.now() < (doing.get(b.dataset.doing!) ?? 0));
  }
  /** A button that uses the way back to a session. It holds no link: there is none until the session was looked at once more. */
  function wayBack(label: string, cls: string, item: WorkItem, use: (source: Source, since: number) => void | Promise<void>) {
    const run = item.run!, b = button(label, () => {
      const at = visit, since = said;
      const asked = returns.run(run, `${at} ${label}`, () => shows(at, item.key), (source) => use(source, since), () => h.latest(item.key));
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
    return once(b);
  }
  /** What this computer does with a session: its window to the front, a new window it goes on in, or its command to the clipboard. The server looks the session up again first (server/way-back.ts). */
  async function onComputer(what: 'show' | 'again' | 'copy', item: WorkItem): Promise<boolean> {
    const at = visit;
    let did: Done & { text?: string };
    try {
      // (The first time, macOS asks you whether OpenWorld may do this. It waits for that.)
      const res = await fetch(`/api/work/${what}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: item.key }), signal: AbortSignal.timeout(90_000) });
      if (!res.ok) throw new Error();
      did = await res.json() as Done & { text?: string };
      // (Not once you left it: something else may be on the clipboard by then, or it may not be shown any more.)
      if (did.text && visit === at) { await navigator.clipboard.writeText(did.text); did.say = 'Copied. Paste it in a terminal.'; }
    } catch { did = { ok: false, say: what === 'copy' ? 'Copying did not work here.' : what === 'show' ? 'OpenWorld did not answer. Try again.' : 'OpenWorld did not answer. Look whether a window opened before you try again.' }; }
    if (visit === at) say(did.say);
    return did.ok;
  }
  function doHere(label: string, cls: string, item: WorkItem, what: 'show' | 'again' | 'copy') {
    const one = `${what} ${item.key}`, b = button(label, () => {
      if (Date.now() < (doing.get(one) ?? 0)) return;
      doing.set(one, Infinity);
      say('');
      busy();
      void onComputer(what, item).then((ok) => { if (ok) doing.set(one, Date.now() + SETTLES[what]); else doing.delete(one); busy(); });
    }, cls);
    b.dataset.doing = one;
    return once(b);
  }
  async function copy({ id }: Source) {
    const at = visit;
    if (!id) return;
    let done = true;
    try { await navigator.clipboard.writeText(id); } catch { done = false; }
    if (visit === at) say(done ? 'Session ID copied.' : `Copying was blocked. The ID is ${id}`);
  }
  /** The id of a saved run of an earlier version. That is read once more as well, and only what it says now is copied. */
  function copySaved(item: WorkItem) {
    const one = `saved ${item.key}`, b = button('Copy session ID', () => {
      if (doing.has(one)) return;
      const at = visit;
      doing.set(one, Infinity);
      busy();
      void h.freshSaved(() => shows(at, item.key)).catch(() => null).then(async (counts) => {
        const now = visit === at && counts ? h.find({ key: item.key }) : undefined, same = !!now && savedIdentity(now) === savedIdentity(item);
        // (Pressed again while the browser still asks whether it may, it would be copied twice.)
        if (same) await copy(now.source);
        doing.delete(one);
        busy();
        if (same || visit !== at) return;
        if (counts === null) say(SAYS.failed); else if (!now) lost(); else { draw(true); say(SAYS.changed); }
      });
    }, 'so-btn main');
    b.dataset.doing = one;
    return once(b);
  }
  /** The link is in the page for this one step only. `since`: how much had been said here when it was asked for. */
  function follow({ open, where }: Source, since: number) {
    if (!open) return;
    const a = el('a'), at = visit;
    a.href = open.href;
    a.hidden = true;
    // (A page of a program on this computer opens beside the city, not in its place.)
    if (open.href.startsWith('http:')) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
    root.append(a);
    try { a.click(); } finally { a.remove(); }
    // (What another button said while this was looked up stays.)
    if (said !== since) return;
    say('');
    const before = said;
    // A link to an app that is not there does nothing, and nobody says so. When it opened, this window is not in front any more.
    // (Pressed again and still being looked up: then that press has its own three seconds.)
    setTimeout(() => { if (visit === at && said === before && !root.hidden && document.hasFocus?.() && !returns.busy(`${at} ${open.label}`)) say(`Nothing opened? ${where}`); }, 3000);
  }

  // ---------- what the line says ----------
  function waysOf(item: WorkItem): HTMLElement[] {
    if (DEMO) return h.another ? [button('Follow another', (e) => h.another!(item, !e.detail), 'so-btn main')] : [];
    const { source } = item, again = source.again ? (cls: string) => doHere(`Continue in ${source.again}`, cls, item, 'again') : null;
    const way = source.open ? wayBack(source.open.label, 'so-btn main', item, follow) : source.show ? doHere(`Go to ${source.show}`, 'so-btn main', item, 'show') : again?.('so-btn main') ?? null;
    const second = source.open && again ? again('so-btn plain') : null, command = source.again == null ? null : doHere('Copy command', way ? 'so-text-btn' : 'so-btn main', item, 'copy');
    if (way || command) return [second, command, way].filter((x) => !!x);
    // Nothing leads there from here: then its id, and where to use it.
    return source.id ? [item.native ? copySaved(item) : wayBack('Copy session ID', 'so-btn main', item, copy)] : [];
  }
  const projectOf = (item: WorkItem) => h.called?.(item) ?? item.project;
  /** What it is, how it stands and where: [the state, the words after it]. */
  function told(item: WorkItem): [string, string] {
    const where = item.inside ? `${item.app} in ${item.inside}` : item.app, since = item.standing === 'work' ? spent(item.at) : ago(item.at);
    return [item.standing === 'work' ? item.step : standsAs(item), [since, item.title ? projectOf(item) : '', where, twin(item, h.items())].filter(Boolean).join(' · ')];
  }
  /** Where to look for it, when nothing here leads there. */
  const hint = (item: WorkItem) => { const { source } = item; return DEMO ? 'A sample agent. In the app this opens the real session in Claude Code, Codex or your terminal.' : source.open || source.show || source.again != null ? '' : source.where; };
  function draw(again = false) {
    if (root.hidden || gone) return;
    const ops = /^(work|ask|starts)\b/.test(key) ? h.ops?.(key) ?? null : null, item = ops ? undefined : h.find({ key });
    if (!ops && !item) { lost(OVER[/^\w+/.exec(key)?.[0] ?? '']); return; }
    const [state, more] = ops ? [ops.sub, ''] : told(item!), standing = ops ? ops.standing : item!.standing, title = ops ? ops.name : item!.title || projectOf(item!), kind = ops ? 'studio' : h.kind(item!);
    const next = JSON.stringify([key, title, standing, item?.cut, kind, state, more, ops?.label, item?.source]);
    if (next === drawn && !again) return;
    const moved = !drawn || JSON.parse(drawn)[0] !== key, held = acts.contains(document.activeElement) ? (document.activeElement as HTMLElement).textContent : null;
    drawn = next;
    chip.dataset.kind = kind;
    name.textContent = name.title = title;
    const dot = el('i', `so-dot ${item?.cut ? '' : DOT[standing]}`.trim());
    dot.setAttribute('aria-hidden', 'true');
    sub.replaceChildren(dot, el('span', 'owc-state', state), ...(more ? [el('span', 'owc-more', more)] : []));
    acts.replaceChildren(...(ops ? [once(button(ops.label, () => ops.open(), 'so-btn main'))] : waysOf(item!)));
    if (moved) say(item ? hint(item) : '');
    busy();
    if (held) ([...acts.querySelectorAll<HTMLElement>('button')].find((b) => b.textContent === held) ?? close).focus({ preventScroll: true });
  }
  /** What was shown is not there any more: that is said for a moment, and nothing of it stays in the page. */
  function lost(words = LOST) {
    visit++;
    key = '';
    drawn = '';
    const held = root.contains(document.activeElement);
    chip.dataset.kind = 'other';
    name.textContent = words;
    name.title = '';
    sub.replaceChildren();
    acts.replaceChildren();
    say('');
    if (held) close.focus({ preventScroll: true });
    clearTimeout(gone);
    gone = window.setTimeout(() => { gone = 0; if (!key) shut(); }, GONE);
    h.changed();
  }
  function shut() {
    if (root.hidden) return;
    visit++;
    clearTimeout(gone);
    gone = 0;
    const held = root.contains(document.activeElement);
    root.hidden = true;
    key = drawn = '';
    name.textContent = name.title = '';
    sub.replaceChildren();
    acts.replaceChildren();
    say('');
    document.body.classList.remove('card-open');
    if (held) { const to = returnTo instanceof HTMLElement && returnTo.isConnected && returnTo !== document.body ? returnTo : h.under?.(); if (to) to.focus({ preventScroll: true }); else (document.activeElement as HTMLElement | null)?.blur(); }
    returnTo = null;
    h.changed();
  }

  // Escape, Enter, Space and Tab are the line's while it has the keyboard. The rest still moves you about the city.
  root.addEventListener('keydown', (e) => {
    if (stillHeld(e)) e.preventDefault();
    if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); shut(); } else if (['Enter', ' ', 'Tab'].includes(e.key)) e.stopPropagation();
  });
  for (const type of ['wheel', 'pointerdown', 'mousedown', 'touchstart'] as const) root.addEventListener(type, (e) => e.stopPropagation(), { passive: true });
  // With the keyboard on nothing Escape closes the line first, and only then what is under it.
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !root.hidden && !e.defaultPrevented && adrift(e) && !document.querySelector('#panel-root > .panel')) { e.preventDefault(); e.stopPropagation(); shut(); } });
  setInterval(() => { draw(); busy(); }, 700);

  const card: WorkCard = {
    el: root,
    get key() { return root.hidden ? '' : key; },
    open(k, held = false) {
      if (root.hidden) returnTo = document.activeElement;
      clearTimeout(gone);
      gone = 0;
      visit++;
      key = k;
      drawn = '';
      root.hidden = false;
      document.body.classList.add('card-open');
      draw(true);
      if (held && key) (acts.querySelector<HTMLElement>('.main') ?? close).focus({ preventScroll: true });
      h.changed();
      return !!key;
    },
    go(item) {
      if (DEMO) { h.follow(item); return; }
      if (item.source.show && !item.source.open) { card.open(item.key); void onComputer('show', item); return; }
      card.open(item.key);
      if (!item.source.open || !item.run) return;
      const at = visit, since = said;
      void returns.run(item.run, `${at} ${item.source.open.label}`, () => shows(at, item.key), (source) => follow(source, since), () => h.latest(item.key)).then((how) => {
        if (visit !== at) return;
        busy();
        if (how === 'gone' && !h.latest(item.key)) lost(); else if (how === 'gone' || how === 'failed' || how === 'changed') say(SAYS[how === 'gone' ? 'changed' : how]);
      });
      busy();
    },
    update: () => draw(),
    close: shut,
    revoke() { if (!root.hidden) lost(); },
  };
  return card;
}
