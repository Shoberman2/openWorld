// What the screen between the landing page and the city is saying, as plain rules (loading.ts draws it).
// A failure stays until the picture is really back or the page is loaded again: nothing that merely finishes hides it.

/**
 * `away`: not up. `loading`: the city is being opened. `asking`: one thing did not work, and the visitor decides.
 * `lost`: the graphics card dropped the picture. `failed`: only a reload helps.
 */
export type Phase = 'away' | 'loading' | 'asking' | 'lost' | 'failed';

export class StartState {
  phase: Phase = 'away';
  /** Where a lost picture goes back to once it is drawn again. */
  private under: Exclude<Phase, 'lost' | 'failed'> = 'away';

  get up() { return this.phase !== 'away'; }
  show() { this.phase = this.under = 'loading'; }
  /** The city has been drawn. Only from `loading`: a failure on the screen is not finished by this. */
  done() {
    if (this.phase === 'lost') { if (this.under === 'loading') this.under = 'away'; return false; }
    if (this.phase !== 'loading') return false;
    this.phase = this.under = 'away';
    return true;
  }
  /** Before the city was up. Afterwards an error is not a reason to cover it. */
  fail() {
    if (this.phase === 'away' || (this.phase === 'lost' && this.under === 'away')) return false;
    this.phase = 'failed';
    return true;
  }
  ask() {
    if (this.phase === 'lost') { this.under = 'asking'; return false; }
    if (this.phase !== 'loading') return false;
    this.phase = this.under = 'asking';
    return true;
  }
  answered() { if (this.phase === 'asking') this.phase = this.under = 'loading'; }
  /** The picture has been gone for a while, at any time. */
  lost() {
    if (this.phase === 'failed' || this.phase === 'lost') return false;
    this.under = this.phase;
    this.phase = 'lost';
    return true;
  }
  /** Whole frames are being drawn again. */
  drawn() {
    if (this.phase !== 'lost') return false;
    this.phase = this.under;
    return true;
  }
}
