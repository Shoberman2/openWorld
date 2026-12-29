// The tags over the city and in its rooms (names, cards, speech bubbles), each pinned to its place in the world. They are calm:
// one that is there stays, and stays where it is, for as long as what it is about is in view. It is not taken out and put in
// again when its words change, it does not swap places with a neighbor because somebody walks by, and what comes or goes fades.
// Where each one stands is worked out in arrange.ts.
import * as THREE from 'three';
import { arrange, boxOf, clash, covers, type Box, type Seat, type Tag } from './arrange.ts';
import { snug } from './design/dom.ts';

export interface LabelLook { html: string; cls?: string }
export interface LabelOptions {
  cls?: string;
  /** It is there from so far away to so near (meters). */
  maxDist?: number; minDist?: number;
  /** When there are more than fit, the higher rank stays, then the nearer one. From `MUST` up it is shown also where there is no good place for it. */
  rank?: number;
  /** Shown also with a building in the way (the city from above, where the tag stands over all of them). */
  always?: boolean;
  /** What it is where there is no room for all of it, and from further away. */
  small?: LabelLook;
  /** The color of the dot at the end of its pole: that of the project, or of whoever it is about. */
  tint?: string;
}
/** What a tag looks like, and its size, measured once (0: not yet). */
interface Look { html: string; cls: string; w: number; h: number }
/** Puts `html` into an element, and only what is different from before (`parts`): a logo that is there already stays, and does not blink. */
function write(el: HTMLElement, html: string, parts: string[]): string[] {
  const next = document.createElement('template');
  next.innerHTML = html;
  const now = [...el.childNodes], to = [...next.content.childNodes], told = to.map((node) => (node instanceof Element ? node.outerHTML : node.textContent ?? ''));
  to.forEach((node, i) => { if (!now[i]) el.append(node); else if (told[i] !== parts[i]) now[i].replaceWith(node); });
  for (const node of now.slice(to.length)) node.remove();
  return told;
}
interface Label {
  el: HTMLElement; pos: THREE.Vector3; maxDist: number; minDist: number; rank: number; always: boolean;
  look: Look; small: Look | null; worn: Look | null;
  /** Something solid is in the way (`other`: since when every look says the opposite, 0: it does not). Fresh: nobody has looked yet. */
  hidden: boolean; other: number; fresh: boolean;
  /** Its spot on the screen, and how far away it is. */
  x: number; y: number; d: number;
  /** It stands here (null: it is not shown), with this size, and is drawn here on the way there. */
  seat: Seat | null; sat: { w: number; h: number }; at: Seat;
  /** Since when it has not been shown. */
  off: number;
  tint: string;
  /** What is in it, part by part. */
  parts: string[];
  drawn: string;
}

/** Whoever is pointed at or followed, and you yourself. */
const MUST = 8;
/** The lowest a tag stands over its spot: a card has a pole under it, a bubble its tail. */
const GAP = { pole: 14, tail: 12, none: 3 };
/**
 * So far may two tags slide into each other before one of them moves: while somebody moves the view, and (`SWAYS`) while it only sways, there and
 * back. Once it has been moved and stood still for a moment (milliseconds) there is this much between any two (`CLEAR`).
 */
const SLACK = 8, SWAYS = 14, CLEAR = 3, AT_REST = 350;
/** How long a tag fades (labels.css), and how long one that lost its place stays away: whatever is in between would flicker. */
const FADE = 260, AWAY = 1600;
/** One that had to stand high, or to say less, looks this often whether there is room by now: while the view stands still. (While it sways there would be room at one moment and none at the next.) */
const DOWN = 5000;
/** While the view moves they are placed again so often at most (milliseconds). */
const AGAIN = 110;
/** While the city opens, and whenever the view has come to rest, all of them may choose anew. Else each one that has a place keeps it. */
const OPENS = 8000;
/** So long something is behind a building, or in view again, before its tag goes or comes (milliseconds). */
const BEHIND = 350, SEEN = 90;
const isBubble = (look: Look) => look.cls.includes('task-bubble'), hasPole = (look: Look) => / (?:card|pin)(?: |$)/.test(look.cls);
const gapOf = (look: Look) => (hasPole(look) ? GAP.pole : isBubble(look) ? GAP.tail : GAP.none);
/** From where somebody looks, which way, and how much the lens makes of it: far over the city a zoom is that alone, and the camera stays where it is. */
interface View { at: THREE.Vector3; turn: THREE.Quaternion; lens: number }
const aView = (): View => ({ at: new THREE.Vector3(), turn: new THREE.Quaternion(), lens: 1 });
const take = (to: View, from: View) => { to.at.copy(from.at); to.turn.copy(from.turn); to.lens = from.lens; };
/** Whether two views are farther from each other than this (meters), turned more (1 less the cosine of half the angle), or the picture is larger or smaller by more than this part of it. */
const apart = (a: View, b: View, far: number, turned: number, zoomed: number) => a.at.distanceTo(b.at) > far || 1 - Math.abs(a.turn.dot(b.turn)) > turned || Math.abs(a.lens / b.lens - 1) > zoomed;
const STILL = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

export class Labels {
  private root = document.getElementById('labels')!;
  private items = new Map<string, Label>();
  private v = new THREE.Vector3();
  /** Optional line-of-sight test: what is behind a building has no tag. Looked at a few at a time. */
  occluder: ((from: THREE.Vector3, to: THREE.Vector3) => boolean) | null = null;
  /** The most there are at once. */
  maxVisible = 7;
  /** From far away: whatever has a small look wears that. */
  brief = false;
  /** Parts of the screen something else has (the operator, the small map, a window): no tag goes under them. */
  keepOut: Box[] = [];
  /** Called right before all of them choose their places: whoever says what `keepOut` and `frame` are looks once more. (They are looked up now and then only, and on a busy computer that can be a while ago.) */
  around: (() => void) | null = null;
  /** The view moves a little by itself, there and back: nobody who has a place gets another one for that, also not where it turns around. */
  adrift = false;
  /** Nobody is to be seen right now (the view is only just coming, a building is opened up over it): after it everybody at once, each in the place it had. */
  hold = false;
  private held = false;
  /** The part of the window the city is in. (null: all of it.) */
  frame: Box | null = null;
  private lookedAt = 0;
  private cursor = 0;
  /** Something changed, so they are to be placed again. */
  private stale = true;
  private placedAt = 0;
  private last = 0;
  private there = '';
  /** The window they were measured and placed in, and since when it has that size. */
  private size = { w: 0, h: 0, since: 0 };
  private wasBrief = false;
  /** Since when there are any. */
  private began = 0;
  /** What was taken out and still fades. */
  private readonly leaving = new Set<HTMLElement>();
  /** Something may no longer be read (`cut`). */
  private sudden = false;
  /** Where the view was in the last frame, since when it stands still there, and whether they were tidied since. */
  private readonly eye = { ...aView(), since: 0, tidy: false };
  /** The view they were last tidied in. */
  private readonly right = aView();
  /** The view they were in place for when `hold` began. */
  private left: View | null = null;

  /** Say what there is at a place. Only what is different from before is changed on the page. */
  set(id: string, pos: THREE.Vector3, html: string, opts: LabelOptions = {}) {
    let it = this.items.get(id);
    const look = ({ html, cls = '' }: LabelLook): Look => ({ html, cls: `wlabel ${cls}`, w: 0, h: 0 });
    if (!it) {
      const el = document.createElement('div');
      el.dataset.id = id;
      this.root.appendChild(el);
      it = { el, pos: pos.clone(), maxDist: 80, minDist: 0, rank: 0, always: false, look: look({ html, cls: opts.cls }), small: null, worn: null, hidden: false, other: 0, fresh: true, x: 0, y: 0, d: 0, seat: null, sat: { w: 0, h: 0 }, at: { dx: 0, up: 0 }, off: -AWAY, tint: '', parts: [], drawn: '' };
      this.items.set(id, it);
      this.wear(it, it.look);
    }
    const same = (is: Look | null, html: string, cls = '') => is?.html === html && is.cls === `wlabel ${cls}`;
    // (New words are put on it with the next frame, once it is known whether it stays. One that goes fades as it was.)
    if (!same(it.look, html, opts.cls)) { it.look = look({ html, cls: opts.cls }); this.stale = true; }
    if (!opts.small ? it.small : !same(it.small, opts.small.html, opts.small.cls)) { it.small = opts.small ? look(opts.small) : null; this.stale = true; }
    if (this.sudden && it.worn !== it.look && it.worn !== it.small) this.wear(it, it.look);
    it.pos.copy(pos);
    it.maxDist = opts.maxDist ?? 80;
    it.minDist = opts.minDist ?? 0;
    it.rank = opts.rank ?? 0;
    // Down on the street a building may be in the way of what was seen from above: that is looked at before it is drawn there.
    if (it.always && !opts.always) it.fresh = true;
    it.always = opts.always ?? false;
    if (it.always) it.hidden = false;
    if (it.tint !== (opts.tint ?? '')) it.el.style.setProperty('--tint', it.tint = opts.tint ?? '');
  }
  private wear(it: Label, look: Look) {
    if (it.worn === look) return;
    it.worn = look;
    it.el.className = it.seat ? `${look.cls} on` : look.cls;
    it.parts = write(it.el, look.html + (hasPole(look) || isBubble(look) ? '<i class="wl-pole"></i>' : ''), it.parts);
    this.close(it);
    it.drawn = '';
    this.stale = true;
  }
  /** A speech bubble is as wide as its longest line, once that is known. */
  private close({ el, worn }: Label) { el.style.width = worn!.w && isBubble(worn!) ? `${worn!.w}px` : ''; }
  /** What it says while there is room: all it has to, or from far away its small look. */
  private most(it: Label): Look { return this.brief && it.small ? it.small : it.look; }

  move(id: string, pos: THREE.Vector3) { this.items.get(id)?.pos.copy(pos); }
  has(id: string) { return this.items.has(id); }

  remove(id: string) {
    const it = this.items.get(id);
    if (!it) return;
    this.items.delete(id);
    this.stale = true;
    if (!it.seat || this.sudden) { it.el.remove(); return; }
    it.el.classList.remove('on');
    this.leaving.add(it.el);
    setTimeout(() => { it.el.remove(); this.leaving.delete(it.el); }, FADE);
  }

  /** All of them, at once: you went in somewhere. (Only its own: the name of the city on the flat map is in there too.) */
  clear() {
    for (const it of this.items.values()) it.el.remove();
    this.items.clear();
    this.rush();
    this.stale = true;
  }
  /** Something may no longer be read: whatever is taken out or told other words from here until the next frame is over is so at once, and nothing goes on fading. */
  cut() {
    this.sudden = true;
    this.rush();
  }
  private rush() {
    for (const el of this.leaving) el.remove();
    this.leaving.clear();
  }

  /** The tag under a spot of the window, the one in front first. `by`: this near is near enough. */
  hit(x: number, y: number, by = 0): string | null {
    if (this.held) return null;
    const frame = this.view();
    let best: string | null = null, low = -Infinity;
    for (const [id, it] of this.items) {
      if (!it.seat) continue;
      const b = this.boxOf(it, it.at, frame);
      if (x >= b.x0 - by && x <= b.x1 + by && y >= b.y0 - by && y <= b.y1 + by && it.y > low) { best = id; low = it.y; }
    }
    return best;
  }

  private view(): Box { return this.frame ?? { x0: 0, x1: window.innerWidth, y0: 0, y1: window.innerHeight }; }
  private tag(id: string, it: Label): Tag {
    const look = this.most(it), small = it.small && look !== it.small ? it.small : null, now = it.seat?.small && small ? small : look, grown = !!it.seat && (now.w > it.sat.w + 1 || now.h > it.sat.h + 1);
    return { id, x: it.x, y: it.y, w: look.w, h: look.h, ...(small ? { small: { w: small.w, h: small.h } } : {}), gap: gapOf(look), rank: it.rank, must: it.rank >= MUST, seat: it.seat, ...(grown ? { grown } : {}) };
  }
  /** Where it is, as it looks now. */
  private boxOf(it: Label, seat: Seat, frame: Box): Box {
    const { w, h } = it.worn!;
    return boxOf({ x: it.x, y: it.y, w, h, gap: gapOf(it.worn!) }, { dx: seat.dx, up: seat.up }, frame);
  }

  /** Sizes of the looks that have none yet, all of them at once and out of sight: the page is laid out twice for it, however many there are. */
  private measure(looks: Look[]) {
    if (!looks.length) return;
    const box = document.createElement('div'), made = looks.map((look) => { const el = document.createElement('div'); el.className = look.cls; el.innerHTML = look.html; return el; });
    box.append(...made);
    this.root.append(box);
    snug(made.filter((_, i) => isBubble(looks[i])));
    looks.forEach((look, i) => { look.w = made[i].offsetWidth || 1; look.h = made[i].offsetHeight || 1; });
    box.remove();
    for (const it of this.items.values()) if (looks.includes(it.worn!)) this.close(it);
    this.stale = true;
  }

  update(camera: THREE.Camera) {
    const now = performance.now(), dt = Math.min(.1, (now - this.last) / 1000), all = [...this.items];
    this.last = now;
    this.look(camera, now);
    const { eye, size, right } = this, view: View = { at: camera.position, turn: camera.quaternion, lens: camera.projectionMatrix.elements[5] }, other = this.wasBrief !== this.brief;
    if (size.w !== window.innerWidth || size.h !== window.innerHeight) {
      // In a window of another width they are another width too (labels.css). And it is another picture, as if somebody had moved the view.
      if (size.w !== window.innerWidth) for (const [, it] of all) for (const look of [it.look, it.small]) if (look) look.w = 0;
      this.size = { w: window.innerWidth, h: window.innerHeight, since: now };
      eye.since = now; eye.tidy = false; this.left = null;
    }
    if (other) { this.wasBrief = this.brief; this.stale = true; }
    if (this.held !== this.hold) {
      this.root.classList.toggle('hold', this.held = this.hold);
      this.stale = true;
      if (this.hold) this.left = eye.tidy ? { at: eye.at.clone(), turn: eye.turn.clone(), lens: eye.lens } : this.left;
      for (const [, it] of all) if (!it.seat) it.off = -AWAY;
    }
    if (!all.some(([, it]) => it.seat)) this.began = now;
    // (It comes to rest slower and slower: its last millimeters are no other view than the one they were tidied in.)
    if (apart(eye, view, .001, 1e-9, 1e-5)) { take(eye, view); eye.since = now; if (!this.adrift && apart(eye, right, .01, 1e-8, 1e-3)) eye.tidy = false; }
    const still = !this.adrift && now - eye.since > AT_REST;
    // (Back in the view they were placed for, and nobody has moved since: they are right as they are.)
    if (still && !this.hold && this.left) { if (!apart(this.left, eye, 1, 1e-5, .003)) { eye.tidy = true; take(right, eye); } this.left = null; }
    // (On a screen nobody touches it sways all day: there a window of another size is all there is to wait for.)
    const rests = !eye.tidy && (still || this.adrift && now - this.size.since > AT_REST), slack = eye.tidy || this.left ? SWAYS : SLACK;
    if (rests && !this.hold) this.around?.();
    const frame = this.view();

    // Who is in view. (Whoever is there already may go a little further before it is not: at the very edge it would come and go.)
    const wanted: [string, Label][] = [];
    for (const one of all) {
      const it = one[1], on = !!it.seat, room = on ? 46 : 14;
      it.d = camera.position.distanceTo(it.pos);
      this.v.copy(it.pos).project(camera);
      const front = this.v.z < 1;
      if (front) { it.x = ((this.v.x + 1) / 2) * window.innerWidth; it.y = ((1 - this.v.y) / 2) * window.innerHeight; }
      const near = it.d < it.maxDist * (on ? 1.06 : 1) && it.d > it.minDist * (on ? .94 : 1);
      if (front && near && !it.hidden && it.x > frame.x0 - room && it.x < frame.x1 + room && it.y > frame.y0 - room && it.y < frame.y1 + room * 1.5 && (on || it.rank >= MUST || now - it.off > AWAY)) wanted.push(one);
    }
    wanted.sort(([a, p], [b, q]) => q.rank - p.rank || p.d * (p.seat ? .72 : 1) - q.d * (q.seat ? .72 : 1) || (a < b ? -1 : 1));
    if (wanted.length > this.maxVisible) wanted.length = this.maxVisible;
    this.measure(wanted.flatMap(([, it]) => [it.look, it.small].filter((look): look is Look => !!look && !look.w)));
    // (Their sizes are known by then, and what was said meanwhile is on them before they are seen again.)
    if (this.hold) { this.sudden = false; return; }

    // Placed again only when there is a reason to: somebody came or went, or two of them really lie on each other by now.
    const there = `${wanted.map(([id]) => id).join()}|${frame.x0},${frame.x1},${frame.y0},${frame.y1}|${this.keepOut.map((b) => `${Math.round(b.x0)},${Math.round(b.y0)},${Math.round(b.x1)},${Math.round(b.y1)}`).join()}`;
    if (this.stale || rests || there !== this.there || (now - this.placedAt > AGAIN && this.crowded(wanted, frame, slack)) || (still && now - this.placedAt > DOWN && wanted.some(([, it]) => it.seat?.small))) {
      this.there = there;
      this.placedAt = now;
      const fresh = rests || other || still && now - this.began < OPENS, seats = arrange(wanted.map(([id, it]) => this.tag(id, it)), frame, this.keepOut, { slack: fresh ? -CLEAR : slack, grow: still || fresh, anew: fresh }), shown = new Set<Label>();
      for (const [id, it] of wanted) { const seat = seats.get(id); if (seat) { this.wear(it, seat.small ? it.small! : this.most(it)); this.show(it, seat); shown.add(it); } }
      this.stale = false;
      for (const [, it] of all) if (it.seat && !shown.has(it)) this.hide(it, now);
    }
    if (rests) { eye.tidy = true; take(right, eye); }

    const ease = STILL.matches ? 1 : 1 - Math.exp(-dt * 9);
    for (const [, it] of all) {
      if (!it.seat && now - it.off > FADE) continue;
      const to = it.seat ?? it.at, { at } = it;
      at.dx += (to.dx - at.dx) * ease; at.up += (to.up - at.up) * ease;
      if (Math.abs(to.dx - at.dx) + Math.abs(to.up - at.up) < .5) { at.dx = to.dx; at.up = to.up; }
      this.draw(it, this.boxOf(it, at, frame));
    }
    this.sudden = false;
  }

  /** What is behind a building. Each of them is looked at some eleven times a second (on a slow computer two or three times), and has to be behind it for a moment: a lamp post on the way does not count. */
  private look(camera: THREE.Camera, now: number) {
    const all = [...this.items.values()];
    if (!this.occluder) { for (const it of all) it.hidden = false; return; }
    const behind = (it: Label) => !it.always && camera.position.distanceTo(it.pos) < it.maxDist && this.occluder!(camera.position, it.pos);
    // (A new one is never seen through a house, not even for a moment.)
    for (const it of all) if (it.fresh) { it.fresh = false; it.hidden = behind(it); }
    const round = all.length * (now - this.lookedAt), due = Math.min(all.length, Math.ceil(round / 90), Math.max(12, Math.ceil(round / 400)));
    this.lookedAt = now;
    for (let k = 0; k < due; k++) {
      const it = all[this.cursor++ % all.length], is = behind(it);
      if (is === it.hidden) it.other = 0;
      else if (!it.other) it.other = now;
      else if (now - it.other >= (is ? BEHIND : SEEN)) { it.hidden = is; it.other = 0; }
    }
  }
  /** Whether two that are shown lie on each other by now, or one of them on something else. */
  private crowded(wanted: [string, Label][], frame: Box, slack: number): boolean {
    const boxes = wanted.flatMap(([, it]) => (it.seat ? [this.boxOf(it, it.seat, frame)] : []));
    return boxes.some((a, i) => this.keepOut.some((b) => clash(a, b, 1)) || boxes.some((b, k) => k > i && covers(a, b, slack)));
  }
  private show(it: Label, seat: Seat) {
    if (!it.seat) { it.at = { ...seat }; it.el.classList.add('on'); }
    it.seat = seat;
    it.sat = { w: it.worn!.w, h: it.worn!.h };
  }
  private hide(it: Label, now: number) {
    it.seat = null;
    it.off = now;
    it.el.classList.remove('on');
  }
  private draw(it: Label, box: Box) {
    const px = window.devicePixelRatio || 1, whole = (n: number) => Math.round(n * px) / px, { style } = it.el;
    // The pole goes straight down from the tag to its spot.
    const pole = Math.max(9, Math.min(it.worn!.w - 9, it.x - box.x0)), long = Math.max(0, it.y - box.y1);
    // Signs fade with distance. (What is there from anywhere does not.)
    const far = it.always || it.maxDist > 1e5 ? 1 : Math.max(0, Math.min(1, (it.maxDist - it.d) / (it.maxDist * .25)));
    const now = `translate3d(${whole(box.x0)}px,${whole(box.y0)}px,0)`, all = `${now}${whole(pole)} ${whole(long)} ${far.toFixed(2)}`;
    if (all === it.drawn) return;
    it.drawn = all;
    style.transform = now;
    // (Whoever stands lower in the window is in front: the pole of one behind it goes behind it as well.)
    style.zIndex = String(Math.round(box.y1));
    style.setProperty('--px', `${whole(pole)}px`);
    style.setProperty('--pl', `${whole(long)}px`);
    style.setProperty('--far', far.toFixed(2));
  }
}
