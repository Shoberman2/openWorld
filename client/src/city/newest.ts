/**
 * Which of several reads counts, when they can be answered in another order than they were asked. While `hidden`, none
 * says anything; and whatever was asked for before hiding is out of date for good, also once things are shown again.
 */
export class Newest<T> {
  private asked = 0;
  private taken = 0;
  private hid = 0;
  /** What was last taken, from the moment it came. */
  value: T | null;
  constructor(first: T | null, private hidden: () => boolean) { this.value = hidden() ? null : first; }

  ask() { return ++this.asked; }
  /** Whether this answer is the newest so far. Then it is `value` now (nothing, while hidden). */
  take(next: T | null, n: number): boolean {
    if (n < this.taken) return false;
    this.taken = n;
    this.value = this.hidden() ? null : next;
    return true;
  }
  current(n: number) { return n === this.taken; }
  /** Hidden now, whatever was known. Gives the number of the empty answer that takes its place. */
  hide() { return this.hid = this.ask(); }
  /** What a read says to the one who asked for it: nothing when it was asked for before hiding. */
  heard(next: T | null, n: number) { return this.hidden() || n < this.hid ? null : next; }
}
