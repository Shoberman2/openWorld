// For tests without a browser: enough of a page for the parts of the client that draw into it, with the styles, the server and
// what the city keeps left out. Import it before (and those parts with `await import`), because it stands in their way.
import * as nodeModule from 'node:module';
import { setImmediate as turn } from 'node:timers/promises';

const hooks = (nodeModule as unknown as { registerHooks?: (h: object) => void }).registerHooks;
export const skip = hooks ? false : 'this Node cannot stand in for the page';

/** Enough of an element to hold text and to be pressed. */
export class El extends EventTarget {
  children: El[] = []; parent: El | null = null; own = ''; html = ''; dataset: Record<string, string> = {}; attrs = new Map<string, string>(); hidden = false; className = ''; tabIndex = 0; scrollTop = 0; offsetTop = 0; value = ''; type = ''; disabled = false; open = false;
  style = { setProperty() {}, cursor: '' };
  classList = { add: (c: string) => { this.className += ` ${c}`; }, remove: (...gone: string[]) => { this.className = this.className.split(' ').filter((x) => !gone.includes(x)).join(' '); }, contains: (c: string) => this.className.split(' ').includes(c), toggle: (c: string, on = !this.classList.contains(c)) => { this.classList.remove(c); if (on) this.classList.add(c); } };
  constructor(readonly tag: string) { super(); }
  get textContent(): string { return this.own + this.html + this.children.map((c) => c.textContent).join(' '); }
  set textContent(v: string) { this.children = []; this.html = ''; this.own = v; }
  get innerHTML(): string { return this.html || this.own + this.children.map((c) => c.outerHTML).join(''); }
  get outerHTML(): string { return `<${this.tag} class="${this.className}"${this.disabled ? ' disabled' : ''}${this.hidden ? ' hidden' : ''}${[...this.attrs].map(([k, v]) => ` ${k}="${v}"`).join('')}>${this.innerHTML}</${this.tag}>`; }
  set innerHTML(v: string) { this.children = []; this.own = ''; this.html = v; }
  get childElementCount() { return this.children.length; }
  get parentElement() { return this.parent; }
  get isConnected(): boolean { return this === page.body || !!this.parent?.isConnected; }
  append(...nodes: (El | string)[]) { for (const n of nodes) if (typeof n === 'string') this.own += n; else { n.remove(); n.parent = this; this.children.push(n); } }
  appendChild(n: El) { this.append(n); return n; }
  replaceChildren(...nodes: El[]) { for (const c of this.children) c.parent = null; this.children = []; this.own = this.html = ''; this.append(...nodes); }
  insertBefore(n: El, at: El | null) { n.remove(); n.parent = this; const i = at ? this.children.indexOf(at) : -1; this.children.splice(i < 0 ? this.children.length : i, 0, n); return n; }
  replaceWith(n: El) { const p = this.parent; if (!p) return; p.insertBefore(n, this); this.remove(); }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; }
  setAttribute(k: string, v: string) { this.attrs.set(k, v); }
  getAttribute(k: string) { return this.attrs.get(k) ?? null; }
  hasAttribute(k: string) { return this.attrs.has(k); }
  removeAttribute(k: string) { this.attrs.delete(k); }
  all(): El[] { return [this, ...this.children.flatMap((c) => c.all())]; }
  contains(n: unknown) { return this.all().includes(n as El); }
  // Only what is asked for here: a tag, a class, an id or a data attribute. (What is written as HTML is held as text.)
  querySelectorAll(what: string): El[] { if (/^\w+(, \w+)*$/.test(what)) { const tags = what.split(', '); return this.all().slice(1).filter((n) => tags.includes(n.tag)); } const part = what.split(' ').at(-1)!, data = /^\[data-([\w-]+)\]$/.exec(part)?.[1]; return this.all().slice(1).filter((n) => (data ? data in n.dataset : part[0] === '.' ? n.classList.contains(part.slice(1)) : false)); }
  querySelector(what: string): El | null { return this.querySelectorAll(what)[0] ?? (/^\.(panel-|close|bf-toast-line)|^button$|^\[data-close\]$/.test(what) ? this.slot(what) : null); }
  private slots = new Map<string, El>();
  private slot(what: string) { if (!this.slots.has(what)) { const n = new El('div'); this.slots.set(what, n); n.parent = this; this.children.push(n); } return this.slots.get(what)!; }
  focus() { page.activeElement = this; }
  blur() { page.activeElement = page.body; }
  click() { this.dispatchEvent(new Event('click')); }
}
const ids = new Map<string, El>();
export const page = { documentElement: new El('html'), body: new El('body'), activeElement: null as El | null, hidden: false, title: 'OpenWorld', createElement: (tag: string) => new El(tag), hasFocus: () => true,
  getElementById(id: string) { if (!ids.has(id)) { const n = new El('div'); ids.set(id, n); page.body.append(n); } return ids.get(id)!; }, querySelectorAll: (what: string) => page.body.querySelectorAll(what), querySelector: (what: string) => page.body.querySelector(what), addEventListener() {} };
/** A button by its name: its words, or what a drawing is called. */
export const named = (n: El, label: string) => n.tag === 'button' && (n.attrs.get('aria-label') ?? n.textContent) === label;
export const settle = async () => { for (let i = 0; i < 8; i++) await turn(); };

/** What the server says by itself goes to these. */
export const live = { on: [] as ((m: unknown) => void)[] };
if (hooks) {
  Object.assign(globalThis, { window: globalThis, document: page, HTMLElement: El, HTMLInputElement: class extends El {}, CSS: { escape: (x: string) => x }, matchMedia: () => ({ matches: false }), __live: live, __ask: {} });
  Object.assign(globalThis, { location: { search: '', href: 'http://localhost/' }, addEventListener() {} });
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => null, setItem() {}, removeItem() {} } });
  hooks({ resolve(name: string, at: object, next: (name: string, at: object) => unknown) {
    const stub = /\.css$/.test(name) ? '' : /\/api\.ts$/.test(name) ? `export const track = (...said) => { globalThis.__ask.track?.(...said); }; export const onLive = (f) => { globalThis.__live.on.push(f); }; export const onLiveOpen = () => {}; export const onLiveClose = () => {};
      export const briefing = { get: () => globalThis.__ask.briefing(), seen: async () => {} }; export const pulse = { all: () => globalThis.__ask.pulse() }; export const api = {};`
      : /\/(prefs)\.ts$/.test(name) ? 'export const prefs = { chatTheme: "light" }; export const onPrefs = () => {}; export const setPref = () => {};'
      : /\/city\/signals\.ts$/.test(name) ? 'export const windowTexture = () => null;' : /\/city\/entrance\.ts$/.test(name) ? 'export const setEntranceLocks = () => {};' : /\/city\/worklight\.ts$/.test(name) ? 'export const officeLit = () => false;'
      : /\/loading\.ts$/.test(name) ? 'export const loading = { afterwards() {} };' : /\/keymap\.ts$/.test(name) ? 'export const keymap = { label: () => "E" }, kbd = () => "E";' : /\/download\.ts$/.test(name) ? 'export const showDownloads = () => {};' : /\/demo\.ts$/.test(name) ? 'export const DEMO = false, REPO_URL = "";' : null;
    return stub === null ? next(name, at) : { url: `data:text/javascript,${encodeURIComponent(stub)}`, format: 'module', shortCircuit: true };
  } });
}
