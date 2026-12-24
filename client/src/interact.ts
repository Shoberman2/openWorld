import { burst } from './city/taskBubble.ts';
import * as THREE from 'three';
import { kbd } from './keymap.ts';
import { esc } from './esc.ts';
export { esc };

export interface Interactable {
  id: string;
  position: THREE.Vector3;
  radius: number;
  label: string;
  sub?: string;
  /** Below 1 makes this win over nearer things (a person at a desk beside a window). Default 1. */
  weight?: number;
  action: () => void;
}

/** Things the player can press E on. The nearest one in range (biased to what you face) wins. */
export class Interactions {
  private items = new Map<string, Interactable>();
  current: Interactable | null = null;
  private promptEl = document.getElementById('prompt')!;

  constructor() {
    // No E key under a finger: the words themselves are what you tap (style.css makes them tappable on touch screens).
    this.promptEl.addEventListener('click', () => this.trigger());
  }

  add(i: Interactable) { this.items.set(i.id, i); }
  remove(id: string) { this.items.delete(id); }
  clear() {
    this.items.clear();
    this.current = null;
    // (Written again with the next frame, when there is one to show.)
    this.promptEl.replaceChildren();
    this.promptEl.classList.add('hidden');
  }

  update(pos: THREE.Vector3, facing: number, show: boolean) {
    let best: Interactable | null = null;
    let bestScore = Infinity;
    const fx = Math.sin(facing), fz = Math.cos(facing);
    for (const it of this.items.values()) {
      const dx = it.position.x - pos.x, dz = it.position.z - pos.z;
      const d = Math.hypot(dx, dz);
      if (d > it.radius || Math.abs(it.position.y - pos.y) > 6) continue;
      const dot = d > 0.01 ? (dx * fx + dz * fz) / d : 1;
      const score = d * (1.6 - dot * 0.6) * (it.weight ?? 1);
      if (score < bestScore) { bestScore = score; best = it; }
    }
    this.current = best;
    if (best && show) {
      this.promptEl.innerHTML = `${kbd('interact')}${esc(best.label)}${best.sub ? `<small>${esc(best.sub)}</small>` : ''}`;
      this.promptEl.classList.remove('hidden');
    } else {
      this.promptEl.classList.add('hidden');
    }
  }

  trigger() { this.current?.action(); }
}

/** HTML labels pinned to world positions (building names, NPC tags, speech bubbles). */
/** How far a speech bubble's tail reaches down to whoever is speaking, in pixels (the rest of it: city/bubbles.css). */
const TAIL = 20;
/** A bubble with no room over whoever speaks (they are near the top of the screen) hangs this far under them, its tail pointing up. */
const UNDER = 58;
/** Where a bubble may sit: straight over the agent, leaning right or left (a little, then as far as its tail reaches), then the same higher up. */
const SEATS: [number, number][] = [0, -44, -88, -132].flatMap((up) => [0, 1, -1, 1.3, -1.3].map((lean): [number, number] => [lean, up]));

/** Speech bubbles close around their longest line. Their sizes are what comes back. (All of them at once: the page is laid out twice, however many there are.) */
function fit(els: HTMLElement[]): [number, number][] {
  for (const el of els) el.style.display = el.style.width = '';
  const range = document.createRange(), wides = els.map((el) => {
    const box = getComputedStyle(el), widths = [...el.children].map((child) => { range.selectNodeContents(child); return range.getBoundingClientRect().width; });
    const head = [...el.children].filter((child) => !child.matches('.task-copy, small')), first = head[0]?.getBoundingClientRect(), last = head.at(-1)?.getBoundingClientRect();
    // (It pops in a little smaller than it is.)
    const drawn = el.getBoundingClientRect().width / el.offsetWidth || 1;
    const wide = Math.max(...widths, first && last ? last.right - first.left : 0) / drawn;
    return Math.ceil(wide + 1 + parseFloat(box.paddingLeft) + parseFloat(box.paddingRight) + parseFloat(box.borderLeftWidth) + parseFloat(box.borderRightWidth));
  });
  els.forEach((el, i) => { el.style.width = `${wides[i]}px`; });
  const sizes = els.map((el): [number, number] => [el.offsetWidth, el.offsetHeight]);
  els.forEach((el, i) => { el.style.backgroundImage = el.classList.contains('shout') ? burst(...sizes[i]) : ''; });
  return sizes;
}

export class Labels {
  private root = document.getElementById('labels')!;
  private items = new Map<string, { el: HTMLDivElement; html: string; cls: string; pos: THREE.Vector3; maxDist: number; minDist: number; hidden: boolean; rank: number; always: boolean; w: number; h: number; seat: number }>();
  private v = new THREE.Vector3();
  /** Optional line-of-sight test; labels behind buildings are hidden. Re-checked a few at a time. */
  occluder: ((from: THREE.Vector3, to: THREE.Vector3) => boolean) | null = null;
  maxVisible = 7;
  /** Parts of the screen something else has (Activity, the residents, the small map): no label is placed under them. */
  keepOut: { x0: number; x1: number; y0: number; y1: number }[] = [];
  private cursor = 0;
  /** The width of the window the bubbles were measured in: on a phone they are narrower (bubbles.css). */
  private measuredIn = 0;

  /**
   * `rank`: when labels crowd each other, the higher rank is the one that stays (then the nearer one).
   * `always`: shown even with a building in the way (someone you are following across the city from above).
   */
  set(id: string, pos: THREE.Vector3, html: string, opts: { cls?: string; maxDist?: number; minDist?: number; rank?: number; always?: boolean } = {}) {
    let it = this.items.get(id);
    if (!it) {
      const el = document.createElement('div');
      this.root.appendChild(el);
      it = { el, html: '', cls: '', pos: pos.clone(), maxDist: 80, minDist: 0, hidden: false, rank: 0, always: false, w: 0, h: 0, seat: 0 };
      this.items.set(id, it);
    }
    // Agent positions change every frame, their words and styling rarely do.
    const cls = `wlabel ${opts.cls ?? ''}`;
    if (it.cls !== cls) { it.el.className = it.cls = cls; it.w = 0; for (const own of ['--tail', 'width', 'background-image']) it.el.style.removeProperty(own); }
    if (it.html !== html) { it.el.innerHTML = it.html = html; it.w = 0; }
    it.pos.copy(pos);
    it.maxDist = opts.maxDist ?? 80;
    it.minDist = opts.minDist ?? 0;
    it.rank = opts.rank ?? 0;
    it.always = opts.always ?? false;
    if (it.always) it.hidden = false;
  }

  move(id: string, pos: THREE.Vector3) { this.items.get(id)?.pos.copy(pos); }

  remove(id: string) {
    const it = this.items.get(id);
    if (it) { it.el.remove(); this.items.delete(id); }
  }

  clear() { for (const id of [...this.items.keys()]) this.remove(id); }

  update(camera: THREE.Camera) {
    const w = window.innerWidth, h = window.innerHeight;
    const all = [...this.items.values()];
    if (this.occluder && all.length) {
      for (let k = 0; k < 12; k++) {
        const it = all[this.cursor++ % all.length];
        it.hidden = !it.always && camera.position.distanceTo(it.pos) < it.maxDist && this.occluder(camera.position, it.pos);
      }
    } else for (const it of all) it.hidden = false;
    // Highest rank, then nearest first; at most `maxVisible`, and never two on top of each other.
    const shown: { it: typeof all[0]; x: number; y: number; d: number }[] = [];
    for (const it of all) {
      const d = camera.position.distanceTo(it.pos);
      this.v.copy(it.pos).project(camera);
      const visible = !it.hidden && d < it.maxDist && d > it.minDist && this.v.z < 1 && Math.abs(this.v.x) < 1.1 && Math.abs(this.v.y) < 1.1;
      if (!visible) { it.el.style.display = 'none'; continue; }
      shown.push({ it, x: ((this.v.x + 1) / 2) * w, y: ((1 - this.v.y) / 2) * h, d });
    }
    shown.sort((a, b) => b.it.rank - a.it.rank || a.d - b.d);
    const placed: { x0: number; x1: number; y0: number; y1: number }[] = [...this.keepOut];
    let n = 0;
    // A speech bubble is as big as what it says: measured once, when that changes. The ones most likely to be seen together, now;
    // the next few there was still room for, after this (they take their place in the next frame).
    const isBubble = (it: typeof all[0]) => it.el.classList.contains('task-bubble');
    if (this.measuredIn !== w) { this.measuredIn = w; for (const it of all) it.w = 0; }
    const measure = (some: typeof all) => { if (some.length) fit(some.map((it) => it.el)).forEach((size, i) => { [some[i].w, some[i].h] = size; }); };
    measure(shown.slice(0, this.maxVisible).map((s) => s.it).filter((it) => !it.w && isBubble(it)));
    const next: typeof all = [];
    for (const s of shown) {
      if (n >= this.maxVisible) { s.it.el.style.display = 'none'; continue; }
      const bubble = isBubble(s.it);
      if (bubble && !s.it.w) { s.it.el.style.display = 'none'; next.push(s.it); continue; }
      const half = bubble ? s.it.w / 2 : Math.min(150, (s.it.el.textContent?.length ?? 10) * 3.8 + 14);
      // A label that matters (rank 3 and up: work is going on there, or someone is on the way to it) moves a row or two up before it gives way to a neighbor.
      // (Up, never down: what a label names stands just under it, and a label moved down would sit on its neighbor.)
      // A speech bubble can lean to one side as well: its tail stays on whoever is speaking, and it keeps the place it has while that is free.
      const lean = Math.max(0, half - 30) * .75;
      const seats: [number, number][] = bubble ? SEATS.map(([dx, dy]) => [dx * lean, dy]) : s.it.rank >= 3 ? [[0, 0], [0, -34], [0, -68]] : [[0, 0]];
      let r: { x0: number; x1: number; y0: number; y1: number } | null = null, x = s.x, y = s.y;
      const under = bubble && s.y > -20 && s.y - s.it.h - TAIL < 4;
      for (const seat of [bubble ? s.it.seat : 0, ...seats.keys()]) {
        const [dx, dy] = seats[seat];
        // Whole at the edges of the screen too.
        const at = bubble ? THREE.MathUtils.clamp(s.x + dx, half + 4, w - half - 4) : s.x;
        const box = under ? { x0: at - half, x1: at + half, y0: s.y - dy + UNDER, y1: s.y - dy + UNDER + TAIL + s.it.h }
          : { x0: at - half, x1: at + half, y0: s.y + dy - (bubble ? s.it.h + TAIL : 30), y1: s.y + dy + 4 };
        if (bubble && (Math.abs(s.x - at) > half - 26 || box.x0 < 4 || box.x1 > w - 4 || box.y0 < 4 || box.y1 > h)) continue;
        if (placed.some((p) => box.x0 < p.x1 && p.x0 < box.x1 && box.y0 < p.y1 && p.y0 < box.y1)) continue;
        r = box; x = at; y = under ? box.y1 + TAIL : s.y + dy; s.it.seat = seat;
        break;
      }
      if (!r) { s.it.el.style.display = 'none'; continue; }
      placed.push(r);
      n++;
      s.it.el.style.display = '';
      s.it.el.style.left = `${x}px`;
      if (bubble) {
        s.it.el.classList.toggle('under', under);
        const tail = `${s.x - x}px`;
        if (s.it.el.style.getPropertyValue('--tail') !== tail) {
          s.it.el.style.setProperty('--tail', tail);
          // The tail curls in under the bubble, whichever side the agent is on.
          s.it.el.classList.toggle('curl', s.x > x);
        }
      }
      s.it.el.style.top = `${bubble ? y - TAIL : y}px`;
      // Labels fade with distance. Not a speech bubble on the map: whoever speaks there is heard.
      s.it.el.style.opacity = bubble && s.it.always ? '1' : String(THREE.MathUtils.clamp((s.it.maxDist - s.d) / (s.it.maxDist * 0.25), 0, 1));
    }
    measure(next.slice(0, this.maxVisible));
    for (const it of next) it.el.style.display = 'none';
  }
}
