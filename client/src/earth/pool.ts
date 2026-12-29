// A small pool of chunk workers with a priority queue (nearest chunks first; stale requests dropped).
import type { ChunkJob, ChunkOut } from './build/types.ts';
import type { FarJob, FarOut } from './build/far.ts';

type Job =
  | { kind: 'chunk'; job: ChunkJob; prio: () => number; resolve: (o: ChunkOut) => void; reject: (e: Error) => void; wanted: () => boolean }
  | { kind: 'far'; job: FarJob; prio: () => number; resolve: (o: FarOut) => void; reject: (e: Error) => void; wanted: () => boolean };

/**
 * So long after the last tile (ms) all threads but one go. Each keeps the ground and the room it built with, together some
 * 140 MB in a city of real houses, and whoever stays in a street needs no new tiles.
 */
export const REST = 20_000;

export class Pool {
  private workers: Worker[] = [];
  private idle: Worker[] = [];
  private queue: Job[] = [];
  private pending = new Map<number, { resolve: (v: never) => void; reject: (e: Error) => void; by?: Worker; job?: Job }>();
  private over: ReturnType<typeof setTimeout> | undefined;
  private nextId = 1;
  private elevIds = new Set<number>();
  busy = 0;

  constructor(private most = Math.max(2, Math.min(4, (navigator.hardwareConcurrency || 4) - 1))) {
    while (this.workers.length < this.most) this.start();
  }

  /** One more thread. `again`: not from the start, but because there is more to build again. */
  private start(again = false) {
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e) => { again = false; this.done(w, e.data); };
    // (Its file can be gone by then: the website was updated meanwhile. The one that stayed does the work.)
    w.onerror = (e) => { console.error('chunk worker error', e.message); if (again) this.without(w); };
    this.workers.push(w);
    this.idle.push(w);
  }

  /** This one never began. What it was given goes back to the others, and no more are started. */
  private without(w: Worker) {
    w.onmessage = w.onerror = null;
    w.terminate();
    this.workers = this.workers.filter((x) => x !== w);
    this.idle = this.idle.filter((x) => x !== w);
    this.most = this.workers.length;
    for (const [id, { by, job }] of this.pending) if (by === w && job) { this.pending.delete(id); this.busy--; this.queue.push(job); }
    this.pump();
  }

  /** Nothing was asked for lately. */
  private rest() {
    if (this.pending.size || this.queue.length) return;
    for (const w of this.workers.splice(1)) w.terminate();
    this.idle = [...this.workers];
  }

  get queued() { return this.queue.length; }

  private begun = new Map<string, Promise<ChunkOut>>();
  /** Begins with a tile that is sure to be asked for soon. */
  ahead(job: Omit<ChunkJob, 'id'>) {
    const made = this.chunk(job, () => 0);
    made.catch(() => {}); // (Whoever asks for it hears of it.)
    this.begun.set(JSON.stringify(job), made);
  }

  chunk(job: Omit<ChunkJob, 'id'>, prio: () => number, wanted: () => boolean = () => true) {
    const name = JSON.stringify(job), begun = this.begun.get(name);
    if (begun) { this.begun.delete(name); return begun; }
    return new Promise<ChunkOut>((resolve, reject) => {
      this.queue.push({ kind: 'chunk', job: { ...job, id: this.nextId++ }, prio, resolve, reject, wanted });
      this.pump();
    });
  }

  far(job: Omit<FarJob, 'id'>, prio: () => number, wanted: () => boolean = () => true) {
    return new Promise<FarOut>((resolve, reject) => {
      this.queue.push({ kind: 'far', job: { ...job, id: this.nextId++ }, prio, resolve, reject, wanted });
      this.pump();
    });
  }

  /** Ground elevation (meters above sea level) at a mercator point. */
  elev(mx: number, my: number) {
    // Workers handle messages concurrently, so this can ride along with whatever a worker is doing.
    const id = this.nextId++;
    return new Promise<number>((resolve, reject) => {
      clearTimeout(this.over);
      this.pending.set(id, { resolve: resolve as (v: never) => void, reject });
      this.elevIds.add(id);
      // (The first is always there.)
      this.workers[0].postMessage({ type: 'elev', id, mx, my });
    });
  }

  /** The aerial photo of a zoom-14 tile, `side` dots wide (null: there is none). It rides along as well. */
  air(tx: number, ty: number, side: number) {
    const id = this.nextId++;
    return new Promise<ImageBitmap | null>((resolve, reject) => {
      clearTimeout(this.over);
      this.pending.set(id, { resolve: resolve as (v: never) => void, reject });
      this.elevIds.add(id);
      this.workers[id % this.workers.length].postMessage({ type: 'air', id, tx, ty, side });
    });
  }

  private pump() {
    while ((this.idle.length || this.workers.length < this.most) && this.queue.length) {
      // Drop requests nobody wants anymore, then take the most urgent.
      this.queue = this.queue.filter((j) => {
        if (j.wanted()) return true;
        j.reject(new Error('cancelled'));
        return false;
      });
      if (!this.queue.length) return;
      if (!this.idle.length) this.start(true);
      let bi = 0, bp = Infinity;
      this.queue.forEach((j, i) => { const p = j.prio(); if (p < bp) { bp = p; bi = i; } });
      const j = this.queue.splice(bi, 1)[0];
      const w = this.idle.pop()!;
      clearTimeout(this.over);
      this.busy++;
      this.pending.set(j.job.id, { resolve: j.resolve as (v: never) => void, reject: j.reject, by: w, job: j });
      w.postMessage({ type: j.kind, job: j.job });
    }
  }

  private done(w: Worker, msg: { type: string; out?: { id: number }; id?: number; h?: number; picture?: ImageBitmap | null; error?: string }) {
    const id = msg.out?.id ?? msg.id!;
    const p = this.pending.get(id);
    this.pending.delete(id);
    const wasElev = this.elevIds.delete(id);
    if (!wasElev) {
      this.busy--;
      if (!this.idle.includes(w)) this.idle.push(w);
    }
    if (msg.type === 'error') p?.reject(new Error(msg.error));
    else if (msg.type === 'elev') p?.resolve(msg.h as never);
    else if (msg.type === 'air') p?.resolve((msg.picture ?? null) as never);
    else p?.resolve(msg.out as never);
    this.pump();
    if (!this.pending.size) { clearTimeout(this.over); this.over = setTimeout(() => this.rest(), REST); }
  }

  dispose() { clearTimeout(this.over); this.most = 0; for (const w of this.workers) w.terminate(); this.workers = []; this.idle = []; }
}
