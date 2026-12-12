import * as THREE from 'three';
import { kbd } from './keymap.ts';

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

  add(i: Interactable) { this.items.set(i.id, i); }
  remove(id: string) { this.items.delete(id); }
  clear() { this.items.clear(); this.current = null; }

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
export class Labels {
  private root = document.getElementById('labels')!;
  private items = new Map<string, { el: HTMLDivElement; html: string; cls: string; pos: THREE.Vector3; maxDist: number; minDist: number; hidden: boolean; rank: number; always: boolean }>();
  private v = new THREE.Vector3();
  /** Optional line-of-sight test; labels behind buildings are hidden. Re-checked a few at a time. */
  occluder: ((from: THREE.Vector3, to: THREE.Vector3) => boolean) | null = null;
  maxVisible = 7;
  /** A label to point out (the project under the pointer in the list of projects): it is shown first and wears `hot`. */
  hot: string | null = null;
  /** Parts of the screen something else has (the chat bar, the list of projects, the small map): no label is placed under them. */
  keepOut: { x0: number; x1: number; y0: number; y1: number }[] = [];
  private cursor = 0;

  /**
   * `rank`: when labels crowd each other, the higher rank is the one that stays (then the nearer one).
   * `always`: shown even with a building in the way (someone you are following across the city from above).
   */
  set(id: string, pos: THREE.Vector3, html: string, opts: { cls?: string; maxDist?: number; minDist?: number; rank?: number; always?: boolean } = {}) {
    let it = this.items.get(id);
    if (!it) {
      const el = document.createElement('div');
      this.root.appendChild(el);
      it = { el, html: '', cls: '', pos: pos.clone(), maxDist: 80, minDist: 0, hidden: false, rank: 0, always: false };
      this.items.set(id, it);
    }
    // Agent positions change every frame, their words and styling rarely do.
    const cls = `wlabel ${opts.cls ?? ''}`;
    if (it.cls !== cls) it.el.className = it.cls = cls;
    if (it.html !== html) it.el.innerHTML = it.html = html;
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
    const hot = this.hot ? this.items.get(this.hot) ?? null : null;
    for (const it of all) {
      const d = camera.position.distanceTo(it.pos);
      this.v.copy(it.pos).project(camera);
      // The one being pointed out shows through whatever stands in front of it.
      const visible = (!it.hidden || it === hot) && d < it.maxDist && d > it.minDist && this.v.z < 1 && Math.abs(this.v.x) < 1.1 && Math.abs(this.v.y) < 1.1;
      it.el.classList.toggle('hot', it === hot);
      if (!visible) { it.el.style.display = 'none'; continue; }
      shown.push({ it, x: ((this.v.x + 1) / 2) * w, y: ((1 - this.v.y) / 2) * h, d });
    }
    shown.sort((a, b) => Number(b.it === hot) - Number(a.it === hot) || b.it.rank - a.it.rank || a.d - b.d);
    const placed: { x0: number; x1: number; y0: number; y1: number }[] = [...this.keepOut];
    let n = 0;
    for (const s of shown) {
      const bubble = s.it.el.classList.contains('task-bubble');
      const half = bubble ? 120 : Math.min(150, (s.it.el.textContent?.length ?? 10) * 3.8 + 14);
      // Fit the sentence at screen edges, keeping its tail over the agent.
      const x = bubble ? THREE.MathUtils.clamp(s.x, half + 4, w - half - 4) : s.x;
      if (bubble && Math.abs(s.x - x) > half - 16) { s.it.el.style.display = 'none'; continue; }
      // A label that matters (rank 3 and up: work is going on there, or someone is on the way to it) moves a row or two up before it gives way to a neighbor.
      let r: { x0: number; x1: number; y0: number; y1: number } | null = null, y = s.y;
      // (Up, never down: what a label names stands just under it, and a label moved down would sit on its neighbor.)
      if (n < this.maxVisible) for (const shift of bubble ? [0, -40, -122] : s.it.rank >= 3 ? [0, -34, -68] : [0]) {
        const box = { x0: x - half, x1: x + half, y0: s.y + shift - (bubble ? 106 : 30), y1: s.y + shift + (bubble ? 14 : 4) };
        if (bubble && (box.x0 < 4 || box.x1 > w - 4 || box.y0 < 4 || box.y1 > h)) continue;
        if (placed.some((p) => box.x0 < p.x1 && p.x0 < box.x1 && box.y0 < p.y1 && p.y0 < box.y1)) continue;
        r = box; y = s.y + shift;
        break;
      }
      if (!r) { s.it.el.style.display = 'none'; continue; }
      placed.push(r);
      n++;
      s.it.el.style.display = '';
      s.it.el.style.left = `${x}px`;
      if (bubble) {
        const tail = `${s.x - x}px`;
        if (s.it.el.style.getPropertyValue('--tail') !== tail) s.it.el.style.setProperty('--tail', tail);
      }
      s.it.el.style.top = `${y}px`;
      s.it.el.style.opacity = String(THREE.MathUtils.clamp((s.it.maxDist - s.d) / (s.it.maxDist * 0.25), 0, 1));
    }
  }
}

export function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
