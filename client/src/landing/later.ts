// Things on the landing page whose code is fetched when they are asked for. One at a time: pressed twice it opens once,
// asked for something else meanwhile only that opens, and an answer that comes too late opens nothing.

/** Longer than this and it is said that it did not open. */
const LIMIT = 20_000;

export class Later<T extends string> {
  /** Every request has its own number: the same thing can be asked for, dropped and asked for again. */
  private id = 0;
  private what: T | null = null;
  constructor(private on: { busy: (busy: boolean) => void; failed: (what: T, why: unknown) => void }, private limit = LIMIT) {}

  async open(what: T, load: () => Promise<() => void>) {
    if (this.what === what) return;
    const id = ++this.id;
    this.what = what;
    this.on.busy(true);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const show = await Promise.race([load(), new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error('It took too long')), this.limit); })]);
      if (id !== this.id) return;
      this.rest();
      show();
    } catch (e) {
      if (id !== this.id) return;
      this.rest();
      this.on.failed(what, e);
    } finally { clearTimeout(timer); }
  }
  /** Nothing that was asked for may open any more. */
  cancel() {
    this.id++;
    this.rest();
  }
  private rest() {
    if (this.what === null) return;
    this.what = null;
    this.on.busy(false);
  }
}
