// Whether the picture is really there: whole frames, one after another, with nothing going wrong in between.

/** This many whole frames in a row, and the picture is there. */
export const WHOLE = 6;
/** On a computer so busy that a frame takes longer than this (ms), this many of them are enough: what goes wrong does so in the first ones. */
const SLOW = 80, FEW = 3;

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
    let at = now(), slow = false;
    const until = at + limit, whole = () => this.count >= (slow ? FEW : WHOLE);
    for (let calm = 0, had = -1, blank = 0; !whole() || calm < (slow ? 1 : WHOLE);) {
      await next();
      const was = at;
      at = now();
      slow = at - was > SLOW;
      if (whole()) {
        if (at >= until) return;
        const have = programs();
        calm = have === had ? calm + 1 : 0;
        had = have;
      } else if (!lost() && !hidden() && ++blank > 600) throw new Error('The picture could not be drawn.');
    }
  }
}

/**
 * Whether you are somewhere and it is on the screen. Only then do the frames tell how finely this computer can draw: not
 * while a room is made in the dark, or another part of the world behind the loading screen.
 */
export class Whereabouts {
  here = false;
  private coming = false;
  private trips = 0;
  /** `drawn`: resolves when whole frames of what is there now have been drawn. `arrived`: called when you are somewhere. */
  constructor(private drawn: (limit?: number) => Promise<void>, private arrived: () => void) {}
  async settled(limit?: number) {
    const trip = this.trips;
    this.coming = true;
    await this.drawn(limit);
    // (You have left again meanwhile.)
    if (trip !== this.trips) return;
    this.here = true; this.coming = false;
    this.arrived();
  }
  /** You leave. Gives back what to call when the other place is there. (Nothing follows from it when you were not anywhere yet: whoever opens the city says when it is there.) */
  leave() {
    const again = this.here || this.coming;
    this.here = this.coming = false;
    this.trips++;
    return () => { if (again) void this.settled().catch(() => {}); };
  }
}
