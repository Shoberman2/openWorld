// Going somewhere at the start (your last place, a link to a project) before the city is shown: what is tried, what is
// asked when it does not work, and how it ended, told once.

/** `opened`: that place is on the screen. `failed`: it is not, whatever the reason. */
export type Outcome = 'opened' | 'failed';

export class Arrival {
  private tried = false;
  private told = false;
  /** `leaving`: the page is going away, so whatever is sent has to outlive it. */
  constructor(private tell: (outcome: Outcome, leaving: boolean) => void) {}

  /** True when it got there, false when the visitor chose the city instead. Until `end`, getting there is not told yet. */
  async go(attempt: () => Promise<boolean>, ask: () => Promise<'again' | 'on'>): Promise<boolean> {
    for (;;) {
      const there = await attempt().catch((e) => { console.warn('Could not get there', e); return false; });
      this.tried = true;
      if (there) return true;
      if (await ask() === 'on') { this.end('failed'); return false; }
    }
  }
  end(outcome: Outcome, leaving = false) {
    if (this.told) return;
    this.told = true;
    this.tell(outcome, leaving);
  }
  /** The page is closed or loaded again before it was known. (Before the first try is over there is nothing to tell.) */
  left() { if (this.tried) this.end('failed', true); }
}
