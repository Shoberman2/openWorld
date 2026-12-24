// The setup without a browser: enough of a page to press its answers and read what it says.
import assert from 'node:assert/strict';
import { setImmediate as turn } from 'node:timers/promises';
import test from 'node:test';
import type { ChatFolder, ChatProject } from '../../../shared/types.ts';
import { SAVED } from './folderPage.ts';

class El {
  children: El[] = []; parent: El | null = null; own = ''; dataset: Record<string, string> = {}; on = new Map<string, ((e: unknown) => void)[]>();
  className = ''; type = ''; value = ''; disabled = false;
  constructor(readonly tag: string) {}
  get textContent(): string { return this.own + this.children.map((c) => c.textContent).join(' '); }
  set textContent(v: string) { this.children = []; this.own = v; }
  append(...nodes: El[]) { for (const n of nodes) { n.parent = this; this.children.push(n); } }
  replaceChildren(...nodes: El[]) { this.children = []; this.append(...nodes); }
  setAttribute() {}
  addEventListener(k: string, fn: (e: unknown) => void) { this.on.set(k, [...this.on.get(k) ?? [], fn]); }
  contains() { return false; }
  querySelector() { return null; }
  focus() {}
  closest() { let at: El | null = this; while (at && !at.dataset.go) at = at.parent; return at; }
  all(): El[] { return [this, ...this.children.flatMap((c) => c.all())]; }
}
class Input extends El {}

const NAMES = /hunter2/;
const project = (id: string): ChatProject => ({ id, name: `hunter2-${id}`, dir: `/home/sam/hunter2-${id}` });
const folder = (id: string): ChatFolder => ({ dir: `/home/sam/hunter2-${id}`, name: `hunter2-${id}`, added: false });

test('the setup lets go of every name when private projects are hidden', async (ctx) => {
  Object.assign(globalThis, { window: globalThis, HTMLInputElement: Input, document: { createElement: (tag: string) => new El(tag), activeElement: null } });
  const { startSetup } = await import('./setup.ts');
  const later = <T>() => { let give!: (v: T) => void, fail!: (e: Error) => void; const promise = new Promise<T>((yes, no) => { give = yes; fail = no; }); return { promise, give, fail }; };
  const begin = () => {
    const now = { list: [project('old')], did: [] as string[], folders: later<ChatFolder[]>(), add: later<ChatProject>() };
    const setup = startSetup({
      name: () => '', facts: () => ({ keys: null, projects: now.list, alerts: { can: true, on: false } }), named() {},
      findFolders: () => now.folders.promise, addProject: () => now.add.promise, chooseFolder() {}, setAlerts: async () => null, saved() {}, did: (step, what, n) => { now.did.push([step, what, n].filter((x) => x != null).join(' ')); },
    }, { at: 2, answered: ['Set up', 'Not now'], passed: false });
    const root = setup.el as unknown as El;
    const settle = async () => { for (let i = 0; i < 5; i++) await turn(); };
    return { now, setup, settle, root, says: () => root.textContent + JSON.stringify(root.all().map((n) => n.dataset)),
      press: (go: string) => { const target = root.all().find((n) => n.dataset.go === go); assert.ok(target, `${go} in ${root.textContent}`); for (const fn of root.on.get('click')!) fn({ target }); },
      hide() { now.list = []; setup.privacy(); setup.refresh(); }, show(...ids: string[]) { now.list = ['old', ...ids].map(project); setup.privacy(); setup.refresh(); } };
  };

  await ctx.test('found folders and notes', async () => {
    const s = begin();
    s.press('find');
    s.now.folders.give([folder('a'), folder('b')]);
    await s.settle();
    assert.match(s.says(), /hunter2-a/);
    s.hide();
    assert.doesNotMatch(s.says(), NAMES);
    s.show();
    assert.doesNotMatch(s.says(), /hunter2-a|hunter2-b/);
    // What comes into view again was not added just now.
    assert.deepEqual(s.now.did, ['project resumed', 'project find', 'project found 2']);
  });

  await ctx.test('a search or an add that ends after hiding is counted and not shown', async () => {
    for (const show of [false, true]) {
      const s = begin();
      s.press('find');
      s.hide();
      if (show) s.show();
      assert.ok(s.root.all().some((n) => n.dataset.go === 'find'), 'it can be asked again');
      s.now.folders.give([folder('a')]);
      await s.settle();
      assert.doesNotMatch(s.says(), /hunter2-a/);
      assert.deepEqual(s.now.did.slice(1), ['project find', 'project found 1']);
    }
    const s = begin();
    s.press('find');
    s.now.folders.give([folder('a')]);
    await s.settle();
    s.press('add');
    assert.match(s.says(), /Adding hunter2-a/);
    s.hide();
    assert.doesNotMatch(s.says(), NAMES);
    // Shown again, it is in the list before the answer to the add is here: it counts once.
    s.now.add.give({ id: 'a', name: 'Private project', dir: null, hidden: true, made: true });
    await s.settle();
    assert.ok(s.says().includes(SAVED));
    s.show('a');
    assert.equal(s.now.did.filter((d) => d === 'project added').length, 1);
    s.press('next');
    assert.ok(s.now.did.includes('project enough 1'));
    assert.ok(s.says().includes(SAVED));
  });

  await ctx.test('added, hidden and shown again before the answer: it counts once', async () => {
    const s = begin();
    s.press('find');
    s.now.folders.give([folder('a')]);
    await s.settle();
    s.press('add');
    s.hide();
    s.show('a');
    s.now.add.give({ id: 'a', name: 'Private project', dir: null, hidden: true, made: true });
    await s.settle();
    assert.equal(s.now.did.filter((d) => d === 'project added').length, 1);
  });

  await ctx.test('an add that failed after hiding does not say where', async () => {
    const s = begin();
    s.press('find');
    s.now.folders.give([folder('a')]);
    await s.settle();
    s.press('add');
    s.hide();
    s.now.add.fail(new Error('There is no folder at /home/sam/hunter2-a.'));
    await s.settle();
    assert.doesNotMatch(s.says(), NAMES);
    assert.ok(s.now.did.includes('project add_failed'));
  });

  await ctx.test('what was said about the last step', async () => {
    const s = begin();
    s.now.list = [project('old'), project('new')];
    s.setup.refresh();
    s.press('next');
    assert.match(s.says(), /hunter2-new is in the city/);
    s.hide();
    assert.doesNotMatch(s.says(), NAMES);
    assert.ok(s.says().includes(SAVED));
  });

  await ctx.test('a path given while hidden', async () => {
    const s = begin();
    s.hide();
    s.setup.saved({ id: 'c', name: 'Private project', dir: null, hidden: true, made: true });
    assert.ok(s.says().includes(SAVED));
    s.show('c');
    s.press('next');
    assert.deepEqual(s.now.did.slice(1), ['project added', 'project enough 1', 'alerts shown']);
  });

  await ctx.test('a folder given by its path counts once, in whatever order it is heard of', async () => {
    const masked = { id: 'c', name: 'Private project', dir: null, hidden: true, made: true }, open = { ...project('c'), made: true };
    type S = ReturnType<typeof begin>;
    const orders: [string, (s: S) => void][] = [
      ['saved, shown', (s) => { s.hide(); s.setup.saved(masked); s.show('c'); }],
      ['shown, saved', (s) => { s.hide(); s.show('c'); s.setup.saved(masked); }],
      ['shown, hidden, saved', (s) => { s.hide(); s.show('c'); s.hide(); s.setup.saved(masked); }],
      ['listed, saved', (s) => { s.now.list = [project('old'), project('c')]; s.setup.refresh(); s.setup.saved(open); }],
      ['saved, listed', (s) => { s.setup.saved(open); s.now.list = [project('old'), project('c')]; s.setup.refresh(); }],
      ['listed, hidden, saved', (s) => { s.now.list = [project('old'), project('c')]; s.setup.refresh(); s.hide(); s.setup.saved(masked); s.show('c'); }],
      ['saved twice', (s) => { s.hide(); s.setup.saved(masked); s.setup.saved({ ...masked, made: false }); }],
    ];
    for (const [order, go] of orders) {
      const s = begin();
      go(s);
      s.press('next');
      assert.deepEqual(s.now.did.slice(1), ['project added', 'project enough 1', 'alerts shown'], order);
    }
    // One that was a project already is not added, hidden or not.
    for (const go of [(s: S) => { s.hide(); s.setup.saved({ ...masked, id: 'old', made: false }); s.show(); }, (s: S) => { s.hide(); s.show(); s.setup.saved({ ...masked, id: 'old', made: false }); }, (s: S) => { s.setup.saved({ ...project('old'), made: false }); }]) {
      const s = begin();
      go(s);
      s.press('next');
      assert.deepEqual(s.now.did.slice(1), ['project not_now 0', 'alerts shown']);
    }
  });

  await ctx.test('the answer counts also when it comes during a search or after the question', async () => {
    const masked = { id: 'c', name: 'Private project', dir: null, hidden: true, made: true };
    const s = begin();
    s.press('find');
    s.setup.saved(masked);
    assert.match(s.says(), /Looking for your projects/);
    s.now.folders.give([]);
    await s.settle();
    s.press('next');
    assert.deepEqual(s.now.did.slice(1), ['project find', 'project added', 'project found 0', 'project enough 1', 'alerts shown']);
    const late = begin();
    late.press('next');
    const before = late.says();
    late.setup.saved(masked);
    late.setup.saved(masked);
    assert.deepEqual(late.now.did.slice(1), ['project not_now 0', 'alerts shown', 'project added']);
    assert.equal(late.says(), before);
  });
});
