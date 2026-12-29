// The projects that have a building because you gave them one, and the name of the operator. Kept by the server on this
// computer; the web demo has the General building alone.
import type { ChatFolder, ChatProject, TourProgress } from '../../../shared/types.ts';
import { onLive, onLiveClose, onLiveOpen } from '../api.ts';
import { DEMO } from '../demo.ts';
import { setChairName } from './chairName.ts';

export const GENERAL: ChatProject = { id: 'general', name: 'General', dir: null };
interface Places { projects: ChatProject[]; hidden: boolean; chairName: string; welcomed: boolean; tour: TourProgress | null }

/** How long the page may go on as it is while it is asked again what may be shown: a healthy answer is much faster, so nothing blinks. */
const GRACE = 400;
/** An answer that says all of it, or it says nothing. */
const isProject = (p: unknown): p is ChatProject => { const x = p as ChatProject | null; return !!x && typeof x.id === 'string' && !!x.id && typeof x.name === 'string' && (x.dir === null || typeof x.dir === 'string'); };
const isList = (s: { projects?: unknown; hidden?: unknown } | null): boolean => !!s && Array.isArray(s.projects) && s.projects.every(isProject) && typeof s.hidden === 'boolean';
const isPlaces = (s: Places | null) => isList(s) && typeof s!.chairName === 'string' && typeof s!.welcomed === 'boolean';

/** What the server says about a folder without naming it. Anything else can have the path in it. */
const PLAIN = new Set(['There is no folder at that path.', 'Give the full path of a folder on this computer.', 'Pick one project folder, not your whole computer.', 'The folder could not be added.']);

/** Refused because this page is not on the computer that runs OpenWorld. */
const ELSEWHERE = /only available on the computer/;

class Refused extends Error { constructor(message: string, readonly status: number) { super(message); } }
async function call<T>(method: string, url: string, body?: unknown, wait?: number): Promise<T> {
  const res = await fetch(url, { method, ...(wait ? { signal: AbortSignal.timeout(wait) } : {}), headers: body === undefined ? undefined : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Refused((out as { error?: string }).error || `The server answered ${res.status}.`, res.status);
  return out as T;
}

export class Projects {
  list: ChatProject[] = [GENERAL];
  /** Private projects may not be shown: they are hidden, or nobody could say yet whether they are. Only General is listed. */
  hidden = !DEMO;
  private sure = DEMO;
  /** Counts how often it became uncertain: an answer from across such a moment is not shown, however it ended. */
  private doubts = 0;
  /** It is not known whether they are hidden: not read yet, cut off from the server, or no proper answer. */
  get unsure() { return !this.sure; }
  /** Counts each time they were hidden or shown: what was asked for in another turn is not shown in this one. */
  turn = 0;
  /** Counts the lists that were sent here: one that was asked for before the last of them is out of date. */
  private heard = 0;
  /** Reads are numbered as they are asked for: one that is overtaken does not count. */
  private asked = 0;
  private last = 0;
  /** The live socket is down: what another window does is not heard here. */
  private cut = false;
  private took = false;
  private grace: ReturnType<typeof setTimeout> | undefined;
  private retry: ReturnType<typeof setTimeout> | undefined;
  private tries = 0;
  /** Counts what was said here about the operator and the setup: a read from before that does not take it back. */
  private told = 0;
  /** The first setup is behind you. True until this is read, so nothing opens on a guess. */
  welcomed = true;
  /** Where it was left (null: not begun, or over). */
  tour: TourProgress | null = null;
  chairName = '';
  private listeners = new Set<() => void>();
  private started: Promise<void> | null = null;

  on(fn: () => void) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  private tell() { this.listeners.forEach((fn) => fn()); }

  /** Said by the server: which projects there are, and whether they may be shown. */
  private know(list: ChatProject[], hidden: boolean) {
    this.sure = true;
    clearTimeout(this.grace);
    this.grace = undefined;
    this.show(list, hidden);
  }
  private show(list: ChatProject[], hidden: boolean) {
    if (hidden !== this.hidden) this.turn++;
    this.hidden = hidden;
    this.list = hidden || !list.length ? [GENERAL] : list;
  }
  /** Learned from an answer, before the server's own word of it came (or when that was missed). */
  private hide() {
    if (this.hidden && this.sure) return;
    this.heard++;
    this.know([], true);
    this.tell();
  }
  /** Another part of the page was told that they are hidden. Nothing of them stays, and the list is asked for, which can be newer. */
  hiddenElsewhere() { if (DEMO) return; this.hide(); if (this.cut) this.asked++; else void this.read(); }
  /** They may have been hidden without a word of it here. Unless that is settled in a moment (`now`: it cannot be), they are not shown. */
  private doubt(now = false) {
    this.sure = false;
    this.doubts++;
    if (this.hidden) return;
    if (!now) { this.grace ??= setTimeout(() => { this.grace = undefined; if (!this.sure) this.doubt(true); }, GRACE); return; }
    clearTimeout(this.grace);
    this.grace = undefined;
    this.show([], true);
    this.tell();
  }

  start(): Promise<void> {
    if (DEMO) return Promise.resolve();
    return this.started ??= this.begin();
  }
  private begin() {
    onLive((msg) => {
      if (msg.type !== 'chat:projects') return;
      if (!isList(msg)) { this.doubt(true); void this.read(); return; }
      this.heard++;
      this.know(msg.projects, msg.hidden);
      this.tell();
    });
    onLiveClose(() => { this.cut = true; this.doubt(); });
    // Every time, the first as well: something may have changed between the first look and the first message.
    onLiveOpen(() => { this.cut = false; this.doubt(); void this.read(); });
    return this.read();
  }
  private async read(): Promise<void> {
    const { heard, told } = this, n = ++this.asked;
    clearTimeout(this.retry);
    let s: Places;
    try {
      s = await call<Places>('GET', '/api/local/projects', undefined, 10_000);
      if (!isPlaces(s)) throw new Error('Not an answer.');
    } catch (e) {
      // A later one is on its way, and says more.
      if (n !== this.asked) return;
      if (heard === this.heard) this.doubt(true);
      // Asked again until it is known, unless this page is on another computer. (Cut off, it is asked when that is over.)
      if ((this.sure && this.took) || this.cut || (e instanceof Refused && e.status === 403)) return;
      this.retry = setTimeout(() => { void this.read(); }, Math.min(2000 * 1.5 ** this.tries++, 10_000));
      return;
    }
    // "Hidden" counts even when it was asked again since: that one may never be answered. "Shown" has to be the newest word there is.
    if (n < this.last || (!s.hidden && (n !== this.asked || this.cut))) return;
    this.last = n;
    this.tries = 0;
    if (heard === this.heard) this.know(s.projects, s.hidden);
    this.took = true;
    if (told === this.told) this.take(s); else this.tell();
  }
  private take(s: Omit<Places, 'projects' | 'hidden'>) {
    this.chairName = s.chairName;
    this.welcomed = s.welcomed !== false;
    this.tour = s.tour ?? null;
    setChairName(this.chairName);
    this.tell();
  }

  /**
   * To be taken when something is asked for: what to do when the answer to it says that they are hidden. Unless that is all
   * there is to know, the list is asked for once more: no read on its way by then can be told to be newer, so none counts.
   */
  ifHidden() {
    const { heard, last, asked } = this;
    return () => {
      const newer = heard !== this.heard || last !== this.last;
      if (this.sure && this.hidden) { if (this.asked === this.last) return; }
      else if (this.sure && !newer && asked === this.asked) { this.hide(); return; }
      // The server has said since that they may be shown: they have a moment, as on reconnecting, from the first such answer
      // on: another one like it neither ends that sooner nor makes it longer. With no newer word they go at once.
      else this.doubt(!newer);
      // Cut off, it is asked when that is over.
      if (this.cut) this.asked++; else void this.read();
    };
  }
  /** Whether what is asked for now may be shown when it comes: shown all the way from here to there, without a doubt. */
  private watch() {
    const { turn, doubts } = this, shown = this.sure && !this.hidden;
    return () => shown && this.sure && !this.hidden && turn === this.turn && doubts === this.doubts;
  }

  get(id: string) { return this.list.find((p) => p.id === id) ?? GENERAL; }
  async folders(): Promise<ChatFolder[]> {
    const may = this.watch(), hidden = this.ifHidden();
    const no = () => new Error(this.unsure ? 'OpenWorld is checking whether private projects may be shown. Try again in a moment.' : this.hidden ? 'Private projects are hidden. Show them in Settings to look for folders.' : 'Private projects were hidden meanwhile. Look again.');
    // Not to be shown, so not looked for either.
    if (!may()) throw no();
    let found: ChatFolder[];
    try { found = await call<ChatFolder[]>('GET', '/api/local/folders'); }
    catch (e) {
      // (A page on another computer is refused as well, and that says nothing of what is hidden.)
      if (e instanceof Refused && e.status === 403 && !ELSEWHERE.test(e.message)) hidden();
      throw may() ? e : no();
    }
    if (!may()) throw no();
    return found;
  }
  /** `hidden` in what comes back: it was saved, and is neither named nor listed. `made`: it was no project before. */
  async add(dir: string): Promise<ChatProject> {
    const may = this.watch(), hidden = this.ifHidden();
    let p: ChatProject;
    try { p = await call<ChatProject>('POST', '/api/local/projects', { dir }); }
    catch (e) {
      if (may() || (e instanceof Refused && PLAIN.has(e.message))) throw e;
      throw new Error('The folder could not be added.');
    }
    if (!isProject(p)) { this.doubt(true); void this.read(); throw new Error('OpenWorld could not confirm that. Look in Projects before you add it again.'); }
    if (p.hidden || !may()) {
      // Shown again by now: the list says what it is.
      if (p.hidden) hidden(); else if (!this.hidden) void this.read();
      return { id: p.id, name: 'Private project', dir: null, hidden: true, made: p.made === true };
    }
    const { made: _, ...project } = p;
    if (!this.list.some((x) => x.id === p.id)) { this.list = [...this.list, project]; this.tell(); }
    return p;
  }
  /** Mark a project finished, or open it again. A label here: nothing that is at work in it is touched. */
  async finish(id: string, finished: boolean) {
    const may = this.watch(), hidden = this.ifHidden();
    let p: ChatProject;
    try { p = await call<ChatProject>('PATCH', `/api/local/projects/${encodeURIComponent(id)}`, { finished }); }
    catch (e) { throw may() ? e : new Error('The project could not be changed.'); }
    // Masked: they are hidden, whether or not that was said here.
    if (p.hidden) { hidden(); return; }
    // From across a moment in which they were not to be shown, or no proper answer: the list says what it is.
    if (!isProject(p) || !may()) { if (!this.hidden) void this.read(); return; }
    this.list = this.list.map((x) => (x.id === p.id ? p : x));
    this.tell();
  }
  async remove(id: string) {
    await call('DELETE', `/api/local/projects/${encodeURIComponent(id)}`);
    this.list = this.list.filter((p) => p.id !== id);
    this.tell();
  }
  /** Name the operator ('' takes the name away), and say the setup is over (`how`: gone through, or passed up). */
  async saveChair(to: { name: string; welcomed: true; how?: 'tour' | 'skipped' }) {
    // The page goes on at once: a setup that is over does not come back because the save was slow.
    this.told++;
    this.take({ chairName: to.name.trim(), welcomed: true, tour: null });
    this.take(await call<Omit<Places, 'projects'>>('PUT', '/api/local/chair', to));
  }
  /** Remember how far the setup got. */
  saveTour(tour: TourProgress) {
    this.told++;
    this.tour = tour;
    void call('PUT', '/api/local/chair', { tour }).catch(() => null);
  }
}
export const projects = new Projects();
