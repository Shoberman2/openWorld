/*
 * How finely the city is drawn. When its pictures come too late for a couple of seconds, fewer dots are drawn, and more
 * again when there is room for them: that keeps a flight smooth on a big sharp screen. Where the browser can time the
 * graphics card (Chrome, the app), a finer picture is only taken if it should fit into a sixtieth of a second. Where it
 * cannot (Safari, every iPhone), it is tried.
 */
import { Middle } from './pace.ts';

/** `pr`: dots of the picture for every point of the screen, one way. `scale`: the share of them that is drawn, one way (below 1 the picture is put together from several, see post/taa.ts). */
export interface Grain { pr: number; scale: number }

/** It is looked at every so often (ms). */
const LOOK = 2000;
/** A finer picture that was too much is tried again after so long (ms), and after twice as long the next times; fewer dots that did not help, sooner: that costs smoothness. */
const again = (failed: number) => 45_000 * 2 ** Math.min(2, failed), soon = (failed: number) => 5000 * 2 ** Math.min(5, failed);
/** The usual picture takes too long above this (ms), and is smooth enough below that. */
const SLOW = 21, SMOOTH = 18;
/** What the card may need (ms) for a coarser picture, and for one that is finer again. */
const LESS = 16, MORE = 14;
/** A picture counts for no more than this (ms), and when they take about as long nobody can tell how long. */
const MOST = 200, TOLD = 180;

export class Fineness {
  /** How long the pictures took since it was last looked at (ms): all of them, and those of the first and of the second half of that time. */
  private took = [new Middle(240), new Middle(240), new Middle(240)];
  private looked = 0;
  /** From the finest to the coarsest: first a smaller share is drawn (that costs far less sharpness), then the picture has fewer dots. */
  private steps: Grain[] = [];
  private at = 0;
  private many = false;
  private calm = 0;
  /** The last finer picture that was tried: when, from which step, and how long they took there. */
  private tried = { when: -Infinity, from: 0, before: 0 };
  /** The last one that was too much: which, since when, and what the card needed for a dot when there were fewer. */
  private tooMuch = { step: -1, since: 0, card: 0 };
  /** On the way down: how long a picture took on each step, and what was too much before. */
  private slow: number[] = [];
  private earlier = this.tooMuch;
  /** So many finer ones were for nothing. */
  private failed = 0;
  /** Since when it is known that fewer dots do not help, how long the pictures take whatever is drawn, and how often that was so. */
  private vain = { since: -Infinity, ms: 0, times: 0 };

  /** Begins here. `scales`: the shares that may be drawn, all of it first. */
  start(pr: number, scales: number[], scale = scales[0]) {
    this.steps = scales.map((share) => ({ pr, scale: share }));
    while (pr > 1) this.steps.push({ pr: pr = Math.max(1, pr - 0.25), scale: scales.at(-1)! });
    this.at = Math.max(0, scales.indexOf(scale));
    this.many = scales.length > 1;
    this.anew();
  }
  /** What is drawn now is another place: what was learned elsewhere does not count here. */
  anew() {
    this.forget(); this.calm = this.failed = 0; this.slow = [];
    this.tried = { when: -Infinity, from: 0, before: 0 };
    this.tooMuch = { step: -1, since: 0, card: 0 };
    this.vain = { since: -Infinity, ms: 0, times: 0 };
  }
  /** Another picture took `ms`, of it `card` on the graphics card (0: the browser cannot tell). Gives back how finely to draw from now on, if that changes. */
  frame(ms: number, now: number, card: number): Grain | null {
    ms = Math.min(MOST, ms); this.took[0].add(ms); this.took[this.looked > LOOK / 2 ? 2 : 1].add(ms);
    if ((this.looked += ms) <= LOOK) return null;
    const was = this.at;
    this.look(now, card);
    this.forget();
    return this.at === was ? null : this.steps[this.at];
  }
  private forget() { for (const some of this.took) some.forget(); this.looked = 0; }
  private look(now: number, card: number) {
    const { at, slow, tried, tooMuch, vain } = this, [usual, first, second] = this.took.map((some) => some.usual), last = this.steps.length - 1;
    // They got quicker halfway, while nothing was changed: what they waited for is over, and was not the dots. (The card says what it
    // needs now.) Not twice in a row, though: the first ones after a change take longer too, for what they are drawn into is made anew.
    const over = !card && second * 1.25 < first, seen = over && now - vain.since > LOOK * 6 ? first : usual;
    // A finer picture was only tried: it stays if they come about as smoothly as before. (Or if it is not the card that holds them up.)
    if (now - tried.when < LOOK * 1.5 && usual > Math.max(SMOOTH, tried.before * 1.08) && (!card || card > usual * 0.35)) { this.failed++; this.go(tried.from, now); return; }
    // Too late, and it is the card that they wait for: fewer dots would not help a processor that has too much to do. Where that
    // cannot be told, it is found out, and known for a while, or until they take clearly longer than then. (Or until they came
    // smoothly in between. But whoever has too much to do time and again is not asked every time.)
    if (usual < SMOOTH && vain.times < 4) vain.since = -Infinity;
    const known = now - vain.since < soon(vain.times) && usual < vain.ms * 1.25, late = usual > SLOW && (card ? card > usual * 0.7 : !known && !over);
    if (late) slow[at] = usual;
    // Half the dots, and they come no sooner: then it is something else, and they may as well be fine. (To save its battery, a phone
    // shows 30 a second.)
    const same = card || seen > TOLD ? -1 : slow.findIndex((before, i) => before <= seen * 1.1 && this.half(i, at));
    if (same >= 0) {
      this.vain = { since: now, ms: usual, times: vain.times + 1 };
      // (What is too much is only what did take longer, or was so before.)
      const step = slow.slice(0, same).reduce((_, __, i) => i, -1);
      this.go(same, now); this.slow = [];
      this.tooMuch = step < 0 ? this.earlier : { step, since: now, card: 0 };
      return;
    }
    if (late && at < last) {
      // So few that it should do. Where that cannot be told, half of them: then one look tells whether it helps.
      const to = this.steps.findIndex((_, i) => (card ? i > at && card / this.dots(at) * this.dots(i) < LESS : this.half(at, i)));
      // (A finer one that was tried and did not last was for nothing, too.)
      if (now - tried.when < LOOK * 10) this.failed++;
      if (slow.findIndex(Boolean) === at) this.earlier = tooMuch;
      this.go(to < 0 ? last : to, now);
      return;
    }
    // (Fewer than that there are not: what else it is shows when a finer one is tried.)
    if (late && usual < TOLD) this.vain = { since: now, ms: usual, times: vain.times + 1 };
    // (Fewer dots did help.)
    if (slow.some((before) => before > usual * 1.25)) this.failed = vain.times = 0;
    this.slow = [];
    if (!at) return;
    // Finer again: the finest that should fit, or one step where that cannot be told. What was too much is not tried again soon, unless the card has clearly less to do than then.
    const dot = card / this.dots(at), open = now - tooMuch.since >= again(this.failed) || dot < tooMuch.card * 0.7;
    tooMuch.card ||= dot;
    const to = this.steps.findIndex((_, i) => (card ? i < at && dot * this.dots(i) < (i > tooMuch.step ? LESS : MORE) : i === at - 1) && (open || i > tooMuch.step));
    this.calm = to >= 0 ? this.calm + 1 : 0;
    if (this.calm > 1) { this.tried = { when: now, from: at, before: usual }; this.at = to; this.calm = 0; }
  }
  private go(to: number, now: number) {
    this.tooMuch = { step: this.at, since: now, card: 0 };
    this.at = to; this.calm = 0;
  }
  /** (A picture of which all is drawn has several samples for every dot.) */
  private dots(i: number) { const { pr, scale } = this.steps[i]; return (pr * scale) ** 2 * (this.many && scale === 1 ? 1.5 : 1); }
  /** Whether the picture of step `b` has half the dots of that of `a`, or less. */
  private half(a: number, b: number) { return this.dots(a) >= this.dots(b) * 1.9; }
}
