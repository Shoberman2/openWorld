// Whether the picture is really there: whole frames, one after another, with nothing going wrong in between.

/** This many whole frames in a row, and the picture is there. */
export const WHOLE = 6;

interface Watch {
  /** Resolves when the browser has had time for one more frame. */
  next: () => Promise<void>;
  lost: () => boolean;
  hidden: () => boolean;
  /** How many shaders there are: a new one means something new turned up in the picture. */
  programs: () => number;
  now?: () => number;
}

export class WholeFrames {
  /** Whole frames in a row up to now. A frame that throws, or a lost picture, starts it over. */
  count = 0;
  reset() { this.count = 0; }

  draw(lost: () => boolean, draw: () => void) {
    const before = this.count;
    // Until this one is done it is not whole: when it throws, this is what stays.
    this.count = 0;
    if (lost()) return;
    draw();
    if (!lost()) this.count = before + 1;
  }

  /**
   * What is on the screen from now on is whole: frames from before do not count (they may be of another place). Waits
   * for WHOLE of them, and until nothing new has turned up for a moment or `limit` ms have gone by. While the picture is
   * lost this waits; when frames come and they can't be drawn, it says so.
   */
  async settled({ next, lost, hidden, programs, now = () => performance.now() }: Watch, limit = 3000) {
    this.reset();
    const until = now() + limit;
    for (let calm = 0, had = -1, blank = 0; calm < WHOLE || this.count < WHOLE;) {
      await next();
      if (this.count >= WHOLE) {
        if (now() >= until) return;
        const have = programs();
        calm = have === had ? calm + 1 : 0;
        had = have;
      } else if (!lost() && !hidden() && ++blank > 600) throw new Error('The picture could not be drawn.');
    }
  }
}
