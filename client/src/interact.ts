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
  /** What it says now ('': it is away). */
  private said = '';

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
    this.said = '';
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
    const says = best && show ? `${kbd('interact')}${esc(best.label)}${best.sub ? `<small>${esc(best.sub)}</small>` : ''}` : '';
    if (says === this.said) return;
    this.said = says;
    if (says) this.promptEl.innerHTML = says;
    this.promptEl.classList.toggle('hidden', !says);
  }

  trigger() { this.current?.action(); }
}

export { Labels } from './labels.ts';
