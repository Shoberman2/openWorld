// What the Projects page keeps between two drawings: the folders that were found, and what was said about the last thing
// done there. Both can name private folders, so both go when private projects are hidden, and an answer that was asked for
// before that is not taken up any more.
import type { ChatFolder, ChatProject } from '../../../shared/types.ts';

/** Saved, without naming it: said while private projects are hidden, and still true once they are shown. */
export const SAVED = 'Saved. The building appears when private projects are shown.';

export interface FolderStore {
  /** Changes each time private projects are hidden or shown. */
  readonly turn: number;
  folders(): Promise<ChatFolder[]>;
  add(dir: string): Promise<ChatProject>;
  finish(id: string, finished: boolean): Promise<void>;
  remove(id: string): Promise<void>;
}

export class FolderPage {
  folders: ChatFolder[] | null = null;
  note: { text: string; bad: boolean } | null = null;
  private looks = 0;
  constructor(private store: FolderStore, private changed: () => void) {}

  quiet() { this.note = null; }
  /** Private projects were hidden or shown: nothing found or said before that stays. */
  forget() { this.looks++; this.folders = null; this.note = null; }

  async find() {
    const look = ++this.looks;
    this.note = null;
    try {
      const found = await this.store.folders();
      if (look !== this.looks) return;
      this.folders = found;
    } catch (e) {
      // Hiding is an answer to this too: it says so, unless somebody looked again meanwhile.
      if (look !== this.looks && (this.folders || this.note)) return;
      this.note = { text: (e as Error).message, bad: true };
    }
    this.changed();
  }
  /** What became of it, or null when it was not added. */
  async add(dir: string): Promise<ChatProject | null> {
    let made: ChatProject | null = null;
    try {
      made = await this.store.add(dir);
      this.note = made.hidden ? { text: SAVED, bad: false } : null;
    } catch (e) { this.note = { text: (e as Error).message, bad: true }; }
    return made;
  }
  finish(id: string, finished: boolean) { this.note = null; return this.change(() => this.store.finish(id, finished)); }
  remove(id: string) { return this.change(() => this.store.remove(id)); }
  private async change(what: () => Promise<void>) {
    const at = this.store.turn;
    try { await what(); } catch (e) { if (at === this.store.turn) this.note = { text: (e as Error).message, bad: true }; }
    this.changed();
  }
}
