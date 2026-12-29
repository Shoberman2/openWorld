// A look inside of one building, over the city it stands in: cut open, the seven teams as floors, and everybody who works there
// at a desk with what they are on over their heads. The one that is picked has its line at the foot of the picture (`open`).
import '../design/theme.ts';
import './floors.css';
import { STATE_RANK, STATE_WORDS, TEAM_NAMES, TEAMS, type StudioState, type Team } from '../../../shared/studio.ts';
import { botAccent } from '../city/bot.ts';
import { trackpad } from '../city/hands.ts';
import { bubbleClass, taskBubble, type Mood } from '../city/taskBubble.ts';
import { adrift, snug } from '../design/dom.ts';
import { icon } from '../design/icons.ts';
import { esc } from '../esc.ts';
import { building, type Building, type Places } from './building.ts';
import { buildingWords, byFloor, called, clip, counts, dotOf, everyone, floorWords, isThere, isYou, gist, loud, plain, present, seating, shortWords, type DeskWork } from './people.ts';

export type { DeskWork } from './people.ts';
export interface FloorsOptions {
  name: string;
  /** Its mark in the city, as HTML (city/marks.ts). */
  mark: string;
  /** A rule or a pause that holds something back there, or ''. */
  notice: string;
  /** The business's own color (hex), for its sign and small touches in the 3D. */
  color: string;
  /** Where the building is on the screen: it opens up from there. */
  from?: { x: number; y: number } | null;
  /** Asked again on update(). */
  work(): DeskWork[];
  /** What else there is to do with it: "Walk in", "Open in Operations". */
  links: { label: string; run(): void }[];
  /** Somebody picked a piece of work. `held`: with the keyboard. */
  open(key: string, held: boolean): void;
  /** Escape closes what lies over it first: true when there was something. */
  front?(): boolean;
  /** Told once, however it was closed. */
  closed(): void;
}
export interface FloorsView { readonly el: HTMLElement; update(): void; /** Who is picked, for the ring around that desk. */ select(key: string | null): void; /** `now`: without the moment in which it fades. What is on it may not be seen any more. */ close(now?: boolean): void }

const el$ = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; };
/** "1 failed, 2 working": a number is never left alone at the end of a line. */
const whole = (words: string) => words.replace(/(\d+|and) /g, '$1\u00a0').replace(/(need|needs) you/g, '$1\u00a0you');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
/** A phone that is held sideways: "All floors" stands on the picture there. */
const low = matchMedia('(max-height: 520px)');
/** Where the top floor is in a picture that is 1 high: so far to the left of the middle it begins, and so far down is the middle of it. (In a very narrow one it is further in, and lower.) */
const TOP_FLOOR = { x: .34, y: .143 };

export function openFloors(o: FloorsOptions): FloorsView {
  const before = document.activeElement;
  const el = el$('section', 'so fl');
  el.setAttribute('aria-label', o.name);
  el.tabIndex = -1;
  el.innerHTML = `<div class="fl-view"><div class="fl-over"></div></div>
    <header class="fl-head"><div class="fl-title"><div class="fl-who"><span class="fl-mark" aria-hidden="true">${o.mark}</span><h1>${esc(o.name)}</h1></div>${o.notice ? `<p class="fl-notice" title="${esc(o.notice)}">${esc(gist(o.notice))}</p>` : ''}</div>
      ${o.links.map((l) => `<button type="button" class="so-text-btn">${esc(l.label)}</button>`).join('')}
      <button type="button" class="so-icon-btn fl-x" aria-label="Close" title="Close">${icon('x', 18)}</button></header>
    <nav class="fl-names" aria-label="Floors">${TEAMS.map((t) => `<button type="button" data-team="${t}" aria-pressed="false"><i class="so-dot"></i><b>${TEAM_NAMES[t]}</b><span class="fl-long"></span><span class="fl-short"></span></button>`).join('')}</nav>
    <div class="fl-foot"><button type="button" class="so-btn plain fl-back" hidden>All floors</button><button type="button" class="so-btn plain fl-more" hidden></button></div>
    <div class="fl-people" role="group" aria-label="Who is here"></div>
    <p class="fl-said" role="status"></p>`;
  const $ = <T extends HTMLElement = HTMLElement>(q: string) => el.querySelector<T>(q)!;
  const pane = $('.fl-view'), over = $('.fl-over'), nav = $('.fl-names'), back = $<HTMLButtonElement>('.fl-back'), more = $<HTMLButtonElement>('.fl-more'), people = $('.fl-people'), said = $('.fl-said');
  const names = TEAMS.map((t) => $<HTMLButtonElement>(`.fl-names [data-team="${t}"]`));
  if (o.from) pane.style.transformOrigin = `${o.from.x.toFixed(0)}px ${o.from.y.toFixed(0)}px`;

  let work: DeskWork[] = [], floors: DeskWork[][] = [], desks: (DeskWork | null)[][] = TEAMS.map(() => []), drawn = '';
  let team: Team | null = null, picked: string | null = null, peek: string | null = null, closed = false;
  /** Where more are on the floor that is looked at than it has desks: who has had one (`seating`). */
  const had = new Set<string>();
  /** Somebody who is to be at a desk in any case: who was picked, or whom the keyboard is on. */
  let wanted: string | null = null;
  let house: Building | null = null, places: Places | null = null, /** The mouse is on the picture: it does not move away from under it. */ pointed = false, /** Somebody came or went meanwhile. */ late = false;

  // ---------- its name, and the picture under it ----------
  const head = $('.fl-head');
  /** What the name takes of the picture, from its corner on. (Nothing, when the picture begins under it.) */
  let lid = { right: 0, bottom: 0 };
  /** The picture begins under the name, however much is written there. Only where the building and the names of its floors are clear of it, the two are beside each other. */
  function begin() {
    if (closed) return;
    // (Where it stands, however far a plain list is scrolled.)
    const name = { right: head.offsetLeft + head.offsetWidth, bottom: head.offsetTop + head.offsetHeight }, under = name.bottom + 8, foot = el.clientHeight - pane.offsetTop - pane.offsetHeight, high = el.clientHeight - foot - 26;
    // How much is free between it and the building. The names of the floors take up to 206 of that, and the first of them hangs from the middle of its floor.
    const free = (nameWidth() + el.clientWidth) / 2 - 2 - TOP_FLOOR.x * high - name.right - 12;
    const top = free > 206 || free > 0 && name.bottom + 4 < 14 + TOP_FLOOR.y * high - 34 ? 10 : under;
    lid = { right: name.right + 8, bottom: under - top };
    el.style.setProperty('--fl-top', `${top}px`);
    document.body.style.setProperty('--fl-head', `${under}px`);
  }
  /** Nothing that is said goes up further than this. */
  const roof = (x0: number) => (x0 < lid.right ? Math.max(2, lid.bottom) : 2);

  // ---------- everybody by name, for the keyboard and for whoever cannot see the picture ----------
  const buttons = new Map<string, { b: HTMLButtonElement; drawn: string }>();
  /** Each one keeps the same button for as long as it is there: the keyboard comes back to it when the line is closed. */
  function paintPeople() {
    const held = people.contains(document.activeElement) ? document.activeElement as HTMLElement : null;
    const all = floors.flatMap((here) => [...here].sort((a, b) => STATE_RANK[a.state] - STATE_RANK[b.state])).filter((w) => (isThere(w.state) || w.state === 'queued') && (!team || w.team === team));
    for (const key of [...buttons.keys()]) if (!all.some((w) => w.key === key)) buttons.delete(key);
    const next = all.map((w) => {
      let one = buttons.get(w.key);
      if (!one) { one = { b: el$('button'), drawn: '' }; one.b.type = 'button'; one.b.dataset.key = w.key; buttons.set(w.key, one); }
      const html = `<i class="so-dot ${w.state}"></i><b>${esc(clip(w.title, 96))}</b><span>${esc([STATE_WORDS[w.state], team ? '' : TEAM_NAMES[w.team], w.who].filter(Boolean).join(' · '))}</span>`;
      if (one.drawn !== html) one.b.innerHTML = one.drawn = html;
      return one.b;
    });
    if (next.length === people.children.length && next.every((b, i) => people.children[i] === b)) return;
    people.replaceChildren(...next);
    if (held) (held.isConnected ? held : el).focus({ preventScroll: true });
  }

  // ---------- the floors ----------
  function paintNames() {
    TEAMS.forEach((t, i) => {
      const b = names[i], here = floors[i], long = floorWords(here), dot = dotOf(counts(here)), set = (q: string, text: string) => { const x = b.querySelector(q)!; if (x.textContent !== text) x.textContent = text; };
      b.setAttribute('aria-pressed', String(team === t));
      b.setAttribute('aria-label', `${TEAM_NAMES[t]}, ${long || 'nobody here'}`);
      b.classList.toggle('quiet', !here.some((w) => isThere(w.state)));
      b.firstElementChild!.className = `so-dot ${dot || 'none'}`;
      set('.fl-long', whole(long)); set('.fl-short', shortWords(here));
    });
    el.classList.toggle('near', !!team);
    if (team) el.classList.add('soft');
    roomForNames();
  }
  /** A floor that has no room for all of its words: then every one says only what is to be looked at first, and where even that is too much, what it is called. */
  function roomForNames() {
    if (!places) return;
    nav.classList.remove('tight', 'bare');
    const room = places.floors[1].y - places.floors[0].y;
    for (const less of ['tight', 'bare']) if (names.some((b) => b.offsetHeight > room)) nav.classList.add(less);
  }
  function pick(next: Team | null) {
    if (closed || next === team) return;
    const was = team;
    team = next; peek = null;
    const inside = el.contains(document.activeElement);
    back.hidden = !team;
    if (had.size) { had.clear(); seat(); } else paintMore();
    paintNames();
    paintPeople();
    house?.look(team ? TEAMS.indexOf(team) : null);
    paintOver(true);
    // The names make way for the picture on a phone, and "All floors" goes with the close view: the keyboard follows.
    if (!inside) return;
    const on = document.activeElement as HTMLElement | null;
    if (!on || !on.offsetParent || on === document.body) (team && names[0].offsetParent === null ? back : names[TEAMS.indexOf((team ?? was)!)]).focus({ preventScroll: true });
  }

  // ---------- what they say ----------
  const mood: Record<StudioState, Mood> = { running: 'work', needs_you: 'ask', failed: 'error', queued: 'queued', done: 'done' };
  /** Who has something over the head: everybody on the floor that is looked at. From afar everybody who is there, who is to be looked at first before the others, and whoever is pointed at or picked before all of them. */
  function speakers(): [floor: number, desk: number, w: DeskWork][] {
    const all = desks.flatMap((row, f) => row.map((w, d) => [f, d, w] as const)).filter((x): x is [number, number, DeskWork] => !!x[2]);
    if (team) return all.filter(([f]) => TEAMS[f] === team);
    const first = (w: DeskWork) => (w.key === peek ? -2 : w.key === picked ? -1 : STATE_RANK[w.state]);
    return all.filter(([, , w]) => isThere(w.state) || w.key === (peek ?? picked)).sort((a, b) => first(a[2]) - first(b[2]));
  }
  /** `dx`, `dy`: from the head to the corner of what is said over it. */
  interface Says { el: HTMLElement; box: HTMLElement; drawn: string; floor: number; desk: number; dx: number; dy: number }
  const bubbles = new Map<string, Says>();
  /** `later`: the camera is on its way. */
  function paintOver(later = false) {
    const now = house && places ? speakers() : [];
    for (const [key, b] of bubbles) if (!now.some(([, , w]) => w.key === key)) { b.el.remove(); bubbles.delete(key); }
    // (Without a picture there is nobody to say it over: they are a plain list then.)
    if (!places) return;
    if (!team) {
      const all = now.map(([floor, desk, w]) => Object.assign(say(w, 44, true, later, true), { floor, desk }));
      layFar(all, now.map(([, , w]) => (w.key === peek || w.key === picked ? 2 : loud(w) ? 1 : 0)));
      placeOver();
      return;
    }
    // Everybody says as much as there is room for: many people, or a small picture, and each one says less.
    const each = (pane.clientWidth - nameWidth()) / Math.max(1, now.length);
    let few = Math.min(84, Math.max(22, each * each / 300 - 4)), tight = now.length > 1 && (each < 130 || pane.clientHeight < 480);
    for (let turn = 0; turn < 7; turn++, few = Math.max(14, few * .76), tight = true) {
      for (const [floor, desk, w] of now) Object.assign(say(w, Math.round(few), tight, later), { floor, desk });
      if (layOver(now.map(([, , w]) => bubbles.get(w.key)!), turn === 6)) break;
    }
    placeOver();
  }
  /** Each as wide as its longest line, and no wider than it may be. */
  function fit(all: Says[], most: (i: number) => number) {
    all.forEach(({ box }, i) => { box.style.width = ''; box.style.maxWidth = `${most(i).toFixed(0)}px`; });
    snug(all.map((b) => b.box));
  }
  /** `far`: from afar it is only what they are on, and where there is little room (`tight`) as well. */
  function say(w: DeskWork, few: number, tight: boolean, later: boolean, far = false) {
    const paper = w.state === 'queued' || isYou(w), told = w.note && w.note !== w.title;
    const text = far || tight ? w.title : told ? w.note : w.state === 'needs_you' || w.state === 'failed' ? taskBubble({ mood: mood[w.state], doing: null }) : w.title;
    const html = paper ? `<small>${w.state === 'queued' ? 'Next' : 'You'}</small><span class="fl-copy">${esc(clip(w.title, few))}</span>`
      : `${text === w.title ? '' : `<b>${esc(clip(w.title, Math.min(60, few * .7)))}</b>`}<span class="fl-copy">${esc(plain(text, few))}</span>${tight ? '' : `<small>${esc(w.who)}</small>`}`;
    const cls = `fl-says ${far ? 'far ' : ''}${paper ? `paper${isYou(w) ? ' you' : ''}` : bubbleClass(mood[w.state]).replace('task-bubble', 'bubble')}`;
    let b = bubbles.get(w.key);
    if (!b) {
      const box = el$('div'), e = el$('div', later ? 'fl-say later' : 'fl-say');
      e.append(box);
      over.append(e);
      bubbles.set(w.key, b = { el: e, box, drawn: '', floor: 0, desk: 0, dx: 0, dy: 0 });
    }
    b.el.hidden = false;
    if (b.drawn !== cls + html) { b.drawn = cls + html; b.box.className = cls; b.box.innerHTML = html; }
    return b;
  }
  /**
   * Every bubble over its own head, none over another: where two beside each other would meet, every second one goes up a row
   * and its tail grows. All of it for where the camera comes to rest, so that nothing changes its shape on the way.
   * False when there is no room for that (and then nothing is done, unless it has to be: `anyway`).
   */
  function layOver(all: Says[], anyway: boolean) {
    const w = pane.clientWidth, left = nameWidth(), at = all.map((b) => places!.goal(b.floor, b.desk));
    // Nobody's bubble lies over the way from another one's to its own head.
    const room = all.map((_, i) => [i ? at[i - 1].x + 17 : left + 6, i < all.length - 1 ? at[i + 1].x - 17 : w - 6]);
    fit(all, (i) => Math.min(256, Math.max(104, room[i][1] - room[i][0])));
    const boxes = all.map((b, i) => {
      const bw = b.box.offsetWidth, h = b.box.offsetHeight, beside = Math.min(Math.max(room[i][0], at[i].x - bw / 2), room[i][1] - bw), x0 = Math.min(Math.max(left + 3, beside), w - 3 - bw);
      return { x0, x1: x0 + bw, y1: at[i].y - (b.box.classList.contains('paper') ? 10 : 24), h };
    });
    type Box = (typeof boxes)[0];
    const meets = (a?: Box, b?: Box) => !!a && !!b && a.x0 < b.x1 + 8 && a.x1 > b.x0 - 8;
    boxes.forEach((s, i) => { if (i % 2) for (const n of [boxes[i - 1], boxes[i + 1]]) if (meets(s, n)) s.y1 = Math.min(s.y1, n.y1 - n.h - 11); });
    if (!anyway && boxes.some((s) => s.y1 - s.h < roof(s.x0))) return false;
    all.forEach((b, i) => { const { x0, x1, y1, h } = boxes[i]; hang(b, at[i], x0, Math.max(roof(x0), y1 - h), x1 - x0, h); });
    return true;
  }
  /**
   * From afar: each one over its own head, or a little to its side, and never over another bubble or somebody else. Who comes
   * first gets a place first. For whom there is none says nothing until it is pointed at (`rank` 2), or its floor is looked at.
   * Who needs you or failed (`rank` 1) is heard over somebody who is only at work.
   */
  function layFar(all: Says[], rank: number[]) {
    // (The names of the floors stand right beside the building, so nothing that is said goes further to that side.)
    const w = pane.clientWidth, left = Math.max(nameWidth(), ...places!.floors.map((f) => f.x - 16)), heads = desks.flatMap((row, f) => row.flatMap((x, d) => (x && isThere(x.state) ? [{ f, d, loud: loud(x), ...places!.goal(f, d) }] : [])));
    fit(all, () => 196);
    const sizes = all.map((b) => ({ bw: b.box.offsetWidth, h: b.box.offsetHeight })), taken: { x0: number; x1: number; y0: number; y1: number }[] = [];
    all.forEach((b, i) => {
      const { bw, h } = sizes[i], head = places!.goal(b.floor, b.desk), room = (lean: number, lift: number, over = false) => {
        const x0 = Math.min(Math.max(left + 4, head.x - bw / 2 + lean * bw), w - 4 - bw), y0 = head.y - lift - h;
        const free = y0 >= roof(x0) && !taken.some((t) => t.x0 < x0 + bw + 5 && t.x1 > x0 - 5 && t.y0 < y0 + h + 5 && t.y1 > y0 - 5)
          && !heads.some((p) => (p.f !== b.floor || p.d !== b.desk) && (p.loud || !over) && p.x > x0 - 12 && p.x < x0 + bw + 12 && p.y + 30 > y0 && p.y - 4 < y0 + h);
        return { x0, y0: Math.max(roof(x0), y0), free };
      };
      const ways = (over?: boolean) => [16, 30].flatMap((lift) => [0, -.2, .2, -.38, .38].map((lean) => room(lean, lift, over))), free = (all: ReturnType<typeof ways>) => all.find((x) => x.free);
      const way = free(ways()) ?? (rank[i] ? free(ways(true)) : undefined) ?? (rank[i] > 1 ? ways()[0] : undefined);
      b.el.hidden = !way;
      if (!way) return;
      taken.push({ x0: way.x0, x1: way.x0 + bw, y0: way.y0, y1: way.y0 + h });
      b.el.style.zIndex = rank[i] ? String(rank[i]) : '';
      hang(b, head, way.x0, way.y0, bw, h);
    });
  }
  /** One of them at its place, with the tail down to whoever says it. */
  function hang(b: Says, head: { x: number; y: number }, x0: number, y0: number, bw: number, h: number) {
    const paper = b.box.classList.contains('paper'), far = b.box.classList.contains('far'), end = far ? 17 : 22;
    b.dx = x0 - head.x; b.dy = y0 - head.y;
    let t = b.el.querySelector('svg');
    if (paper) { t?.remove(); return; }
    if (!t) { t = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); t.setAttribute('width', '60'); t.innerHTML = '<path/>'; b.el.append(t); }
    // It begins a little up in the bubble, so that no edge is seen between the two, and ends in a point at the head.
    const tx = Math.min(Math.max(end, -b.dx), bw - end), deep = Math.max(far ? 8 : 12, -b.dy - 3 - h) + 1, wide = far ? 6 : 8, tip = 30 - b.dx - tx;
    t.setAttribute('height', String(Math.ceil(deep + 1)));
    t.style.transform = `translate(${(tx - 30).toFixed(1)}px, ${(h - 1).toFixed(1)}px)`;
    t.firstElementChild!.setAttribute('d', `M${30 - wide} 0L${tip.toFixed(1)} ${deep.toFixed(1)}L${30 + wide} 0Z`);
  }
  /** Whoever the keyboard is on. */
  let typed: string | null = null;
  const ring = el$('div', 'fl-ring');
  over.append(ring);
  over.setAttribute('aria-hidden', 'true');
  /** Everything over the picture goes where the picture is now. */
  function placeOver() {
    if (!places) return;
    for (const b of bubbles.values()) { const head = places.over(b.floor, b.desk); b.el.style.transform = `translate(${(head.x + b.dx).toFixed(1)}px, ${(head.y + b.dy).toFixed(1)}px)`; }
    const mine = desks.flatMap((row, f) => row.map((x, d) => ({ x, f, d }))).find(({ x, f }) => x && x.key === (typed ?? picked) && (!team || TEAMS[f] === team));
    ring.hidden = !mine;
    if (mine) { const r = places.desk(mine.f, mine.d); Object.assign(ring.style, { transform: `translate(${r.x.toFixed(1)}px, ${r.y.toFixed(1)}px)`, width: `${r.w.toFixed(1)}px`, height: `${r.h.toFixed(1)}px` }); }
  }
  /** The names stand beside the building. (On a phone they stand on the picture, and are gone from close by.) */
  const nameWidth = () => parseFloat(getComputedStyle(el).getPropertyValue('--fl-names')) || 0;
  let beside: Places['floors'] | null = null;
  function moved(at: Places) {
    places = at;
    // The names stay where the floors are when the whole building is in view, also while one of them is looked at.
    if (at.floors !== beside) {
      beside = at.floors;
      names.forEach((b, i) => { b.style.top = `${at.floors[i].y.toFixed(1)}px`; b.style.setProperty('--x', `${at.floors[i].x.toFixed(1)}px`); });
      roomForNames();
      paintOver();
    } else placeOver();
  }

  // ---------- who sits where ----------
  function seat() {
    desks = floors.map((here, i) => seating(here, desks[i].map((w) => w?.key ?? null), TEAMS[i] === team ? had : undefined, wanted));
    house?.people(desks.map((row) => row.map((w) => w && { key: w.key, state: w.state, you: isYou(w), accent: botAccent(w.provider, w.model) })), pointed);
    late ||= pointed;
    paintMore();
  }
  const seated = (key: string) => desks.some((row) => row.some((w) => w?.key === key));
  /** How many are on this floor that no desk is left for: the button lets the next ones sit down. */
  function paintMore() {
    const i = team ? TEAMS.indexOf(team) : -1, rest = team ? present(floors[i] ?? []).length - desks[i].filter(Boolean).length : 0, held = document.activeElement === more;
    more.hidden = rest < 1;
    more.textContent = `${rest} more`;
    if (held && more.hidden) back.focus({ preventScroll: true });
  }
  function turn() {
    const i = TEAMS.indexOf(team!);
    for (const w of desks[i]) if (w) had.add(w.key);
    if (present(floors[i]).every((w) => had.has(w.key))) had.clear();
    // (Nobody keeps a seat this time, or the last ones would never get up again.)
    desks[i] = desks[i].map(() => null);
    wanted = null;
    seat();
    paintOver(true);
  }

  // ---------- together ----------
  let tell = 0;
  function update() {
    if (closed) return;
    const next = everyone(o.work()), sig = JSON.stringify(next);
    if (sig === drawn) return;
    drawn = sig;
    for (const key of called(work, next)) had.delete(key);
    work = next;
    floors = byFloor(work);
    paintNames();
    paintPeople();
    seat();
    paintOver();
    const words = `${o.name}: ${buildingWords(work)}`;
    // Said once it has come to rest, and not when nothing in it is new. (The first time a moment after the building is there: what comes together with it is not read out.)
    clearTimeout(tell);
    tell = window.setTimeout(() => { if (said.textContent !== words) said.textContent = words; }, said.textContent ? 900 : 350);
  }
  function choose(key: string, held = false) { select(key); o.open(key, held); }
  function select(key: string | null) {
    if (closed || key === picked) return;
    picked = key;
    const w = work.find((x) => x.key === key);
    if (w && team && w.team !== team) pick(w.team);
    want(w ? key : null);
    paintOver();
  }
  function want(key: string | null) { wanted = key; if (key && !seated(key)) seat(); }
  function close(now = false) {
    if (closed) return;
    closed = true;
    clearTimeout(tell);
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('visibilitychange', look);
    window.removeEventListener('resize', begin);
    theme.disconnect(); seen.disconnect(); named.disconnect();
    document.body.style.removeProperty('--fl-head');
    const inside = el.contains(document.activeElement);
    house?.rest(true);
    el.inert = true;
    el.classList.add('out');
    const gone = () => { house?.dispose(); house = null; el.remove(); };
    if (now) gone(); else window.setTimeout(gone, calm.matches ? 0 : 190);
    // (When nothing had it before, nothing gets it now: on the way to that building, the next Enter would open it again.)
    if (inside) { if (before instanceof HTMLElement && before !== document.body && before.isConnected) before.focus({ preventScroll: true }); else (document.activeElement as HTMLElement).blur(); }
    o.closed();
  }

  // ---------- the pointer and the keyboard ----------
  /** The second half of a double click does nothing: it would undo the first one, or press on a building that has only just opened under it. */
  const press = (run: (e: MouseEvent) => void) => (e: MouseEvent) => { if (e.detail < 2) run(e); };
  /** Where the pointer went down. What moved on from there is a drag, as on the map, and no press. */
  let down: { x: number; y: number } | null = null;
  const pressed = (run: (e: MouseEvent) => void) => press((e) => { if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 7) run(e); });
  $('.fl-x').onclick = () => close();
  el.querySelectorAll<HTMLButtonElement>('.fl-head .so-text-btn').forEach((b, i) => { b.onclick = press(() => o.links[i].run()); });
  back.onclick = () => pick(null);
  more.onclick = press(turn);
  names.forEach((b, i) => {
    b.onclick = press(() => pick(team === TEAMS[i] ? null : TEAMS[i]));
    b.onpointerenter = () => house?.hover(i);
    b.onpointerleave = () => house?.hover(null);
  });
  people.onclick = press((e) => { const key = (e.target as Element).closest<HTMLElement>('[data-key]')?.dataset.key; if (key) choose(key, !e.detail); });
  people.addEventListener('focusin', (e) => { typed = peek = (e.target as HTMLElement).dataset.key ?? null; want(typed); paintOver(); });
  people.addEventListener('focusout', () => { typed = peek = null; wanted = picked; if (!closed) paintOver(); });
  /** Who is at a point of the picture. From afar on a phone nobody is large enough to be meant: there it is the floor. */
  const whoAt = (e: { clientX: number; clientY: number }) => {
    const r = pane.getBoundingClientRect(), at = house?.at(e.clientX - r.left, e.clientY - r.top) ?? null;
    const w = at && at.desk !== null && (team ? TEAMS[at.floor] === team : places!.desk(at.floor, at.desk).w > 44) ? desks[at.floor][at.desk] : null;
    return { floor: at?.floor ?? null, w };
  };
  // (Beside the building is the way back out, also over and under the picture of it.)
  el.onclick = pressed((e) => {
    if (e.target !== el && !pane.contains(e.target as Node) || el.classList.contains('flat')) return;
    const { floor, w } = whoAt(e);
    if (w) choose(w.key); else if (floor !== null) pick(team === TEAMS[floor] ? null : TEAMS[floor]); else stepBack();
  });
  /** Two fingers apart go to the floor between them, and together a step back: to the whole building, and then to the city. One step at a time. */
  let spread = 1, stepped = false;
  const fingers = new Map<number, { x: number; y: number }>();
  const hold = () => { spread = 1; stepped = false; };
  function pinch(by: number, x: number, y: number) {
    spread *= by;
    if (stepped || spread < 1.18 && spread > .85) return;
    const floor = spread > 1 && !team ? whoAt({ clientX: x, clientY: y }).floor : null;
    stepped = true;
    if (floor !== null) pick(TEAMS[floor]); else if (spread < 1) stepBack();
  }
  // (Safari on a phone tells of a pinch once more in its own words, beside the two fingers. Those count alone then.)
  trackpad({ on: () => !closed && !el.classList.contains('flat'), hold: () => { if (!fingers.size) hold(); }, pinch: (by, x, y) => { if (!fingers.size) pinch(by, x, y); }, move() { /* There is nowhere to go to. */ }, wheel() { /* Nor closer. */ }, other() { /* It says nothing of that here. */ } }).feel(el);
  const between = () => { const [a, b] = [...fingers.values()]; return { far: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  el.addEventListener('pointerdown', (e) => {
    down = { x: e.clientX, y: e.clientY };
    if (e.pointerType !== 'touch' || !pane.contains(e.target as Node)) return;
    if (e.isPrimary) fingers.clear();
    fingers.set(e.pointerId, down);
    if (fingers.size === 2) hold();
  }, { capture: true, passive: true });
  el.addEventListener('pointermove', (e) => {
    if (!fingers.has(e.pointerId)) return;
    const was = fingers.size === 2 ? between().far : 0;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (was) { const { far, x, y } = between(); pinch(far / was, x, y); }
  }, { capture: true, passive: true });
  for (const type of ['pointerup', 'pointercancel'] as const) el.addEventListener(type, (e) => { fingers.delete(e.pointerId); }, { capture: true, passive: true });
  pane.onpointermove = (e) => {
    if (e.pointerType !== 'mouse') return;
    pointed = true;
    const { floor, w } = whoAt(e), next = w?.key ?? null;
    house?.hover(floor);
    names.forEach((b, i) => b.classList.toggle('over', i === floor && !team));
    pane.style.cursor = floor !== null ? 'pointer' : '';
    if (next !== peek) { peek = next; if (!team) paintOver(); }
  };
  pane.onpointerleave = () => {
    pointed = false;
    house?.hover(null);
    names.forEach((b) => b.classList.remove('over'));
    if (late && team) house?.look(TEAMS.indexOf(team));
    if (late || peek) { late = false; peek = null; paintOver(); }
  };
  // The soft edge is only there while it is needed.
  pane.addEventListener('transitionend', (e) => { if (e.propertyName === '--fl-open' && !team) el.classList.remove('soft'); });
  function stepBack() { if (team) pick(null); else close(); }
  const escape = () => { if (!o.front?.()) stepBack(); };
  /** Settings, or another panel, lies over the building: Escape closes that first. */
  const behind = () => !!document.querySelector('#panel-root > .panel');
  // The city listens for keys, too. The ones that mean something in here end here.
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && behind()) return;
    const on = names.indexOf(e.target as HTMLButtonElement), to = { ArrowDown: on + 1, ArrowUp: on - 1, Home: 0, End: names.length - 1 }[e.key];
    if (on >= 0 && to !== undefined) { e.preventDefault(); names[Math.min(names.length - 1, Math.max(0, to))].focus(); }
    if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); escape(); }
    if (/^(Escape|Enter| |Tab|Arrow.*|Home|End|Page.*)$/.test(e.key)) e.stopPropagation();
  });
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented && adrift(e) && !behind()) { e.preventDefault(); e.stopPropagation(); escape(); } };
  document.addEventListener('keydown', onKey);
  for (const type of ['wheel', 'pointerdown', 'mousedown', 'touchstart'] as const) el.addEventListener(type, (e) => e.stopPropagation(), { passive: true });

  // ---------- open ----------
  document.body.append(el);
  begin();
  // (The page has its new size before the picture gets one. What is written in the name can only change its size later, with the letters.)
  window.addEventListener('resize', begin);
  const named = new ResizeObserver(() => requestAnimationFrame(begin));
  named.observe(head);
  let onScreen = true;
  const look = () => house?.rest(document.hidden || !onScreen);
  const dark = () => document.documentElement.dataset.theme === 'dark';
  const theme = new MutationObserver(() => house?.night(dark()));
  const seen = new IntersectionObserver((all) => { onScreen = all.at(-1)!.isIntersecting; look(); });
  const flat = () => { house?.dispose(); house = null; places = null; nav.classList.remove('tight', 'bare'); el.classList.add('flat'); for (const b of names) b.style.top = ''; paintOver(); };
  try {
    house = building(pane, { name: o.name, color: o.color, night: dark(), still: () => calm.matches, left: nameWidth, foot: () => (low.matches && !document.body.classList.contains('card-open') ? 62 : 0), moved, lost: () => setTimeout(flat) });
  } catch { flat(); }
  update();
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  seen.observe(pane);
  document.addEventListener('visibilitychange', look);
  el.focus({ preventScroll: true });
  return { el, update, select, close };
}
