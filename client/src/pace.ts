/*
 * When the next picture of the city is due. A fast screen asks for 120 a second. They are for a city that somebody is
 * moving through: one that is only being watched is drawn about 60 times a second, for half the work. One in the background
 * (another window has the keyboard) keeps living at 30, so it can stay open all day.
 */
/** So long after the last touch it is only being watched (ms). A flight that a click began is over by then. */
const HANDS_OFF = 5000;
/** The least time between two pictures (ms): watched on a fast screen, and in the background. */
const WATCHED = 12, AWAY = 31;
/** A screen is fast if it asks again this soon (ms): over 105 times a second. Leaving out every other picture of a slower one would show. */
const FAST = 9.5;
/** Once it was, it counts as fast for so long (ms). (When a picture takes about as long as the screen gives it, some come late: it is not to be drawn sometimes at once and sometimes every other time for that.) */
const FOR = 1000;

/** The middle one of the last measurements. A single one that is far off (a frame in which a whole street went to the graphics card) does not move it. */
export class Middle {
  private last: number[] = [];
  constructor(private most = 15) {}
  add(ms: number) { this.last.push(ms); if (this.last.length > this.most) this.last.shift(); }
  forget() { this.last.length = 0; }
  /** 0 as long as nothing was measured. */
  get value() { return [...this.last].sort((a, b) => a - b)[this.last.length >> 1] ?? 0; }
  /**
   * The average, in which none counts for more than twice the middle one: a few that are far off hardly move it. But it tells
   * when every third one takes two turns of the screen instead of one, as with a card that is only just too slow.
   */
  get usual() { const most = this.value * 2; return this.last.reduce((sum, ms) => sum + Math.min(ms, most), 0) / (this.last.length || 1); }
}

export class Pace {
  private drawn = -Infinity;
  private asked = -Infinity;
  private touched = -Infinity;
  private quick = 0;
  private fast = -Infinity;
  private skipped = 0;
  /** How much of the time between the last two pictures was left out on purpose (ms): it does not tell how long one takes. */
  leftOut = 0;
  /** The fingers and buttons that are down now. */
  readonly holding = new Set<number>();
  /** A hand is on it: every picture counts from here on, for a while. */
  touch(now: number) { this.touched = now; }
  /** The screen asks for a picture: whether to draw one. `busy`: something is going on that needs every frame. */
  due(now: number, away: boolean, busy: boolean) {
    const since = now - this.drawn, gap = now - this.asked;
    // (Two short gaps in a row: a single one is a slow screen's picture that came late, and the next on time.)
    this.quick = gap < FAST ? this.quick + 1 : 0;
    if (this.quick > 1) this.fast = now;
    this.asked = now;
    if (away ? since < AWAY : !busy && !this.holding.size && now - this.touched > HANDS_OFF && since < WATCHED && now - this.fast < FOR) { this.skipped += gap; return false; }
    this.leftOut = this.skipped; this.skipped = 0;
    this.drawn = now;
    return true;
  }
}
