// The page in the window of the desktop app can end while the app goes on, when the computer is short of memory, say. Its window is not left empty.
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('../desktop/main.cjs', import.meta.url), 'utf8');
/** The functions of the app itself, with a made-up window around them and a clock that is put on by hand. */
function open() {
  const page = Object.assign(new EventEmitter(), { loads: 0, says: true, reload() { page.loads++; if (page.says) page.emit('did-start-loading'); }, setWindowOpenHandler() {}, getURL: () => '' });
  const seen = { it: true }, waits: { ms: number; act: () => void }[] = [];
  const later = (act: () => void, ms: number) => { const one = { ms, act }; waits.push(one); return one; }, never = (one: unknown) => { const i = waits.findIndex((w) => w === one); if (i >= 0) waits.splice(i, 1); };
  let now = 1_000_000, window: EventEmitter;
  class Window extends EventEmitter { webContents = page; constructor() { super(); window = this; } loadURL() { page.emit('did-start-loading'); return Promise.resolve(); } isVisible() { return seen.it; } isMinimized() { return false; } show() { const was = seen.it; seen.it = true; if (!was) this.emit('show'); } focus() { this.emit('focus'); } }
  const its = ['createWindow', 'pageIn', 'pageAgain', 'showWindow'].map((name) => new RegExp(`^function ${name}\\(\\w*\\) \\{\\n[\\s\\S]*?^\\}$`, 'm').exec(source)![0]).join('\n');
  const app = new Function('BrowserWindow', 'nativeTheme', 'note', 'setTimeout', 'clearTimeout', 'Date', `let win = null, quitting = false, pageGone = false, pageEnded = [], pageTimer = null; const mac = true, origin = 'http://localhost:4317';
    ${its}\nreturn { showWindow, leave() { quitting = true; } };`)(Window, {}, () => {}, later, never, { now: () => now }) as { showWindow(): void; leave(): void };
  app.showWindow();
  /** The page ends, and that is how long it takes until somebody looks after it. (undefined: nobody does.) */
  const ends = (reason = 'killed') => { waits.length = 0; page.emit('render-process-gone', {}, { reason, exitCode: 9 }); return waits[0]?.ms; };
  /** What waits is over. (Nothing may wait any more: somebody was there before.) */
  const wait = () => waits.shift()?.act();
  return { app, page, seen, ends, comes: (how: string) => window.emit(how), waits, wait, later: (ms: number) => { now += ms; } };
}

test('a page that ended is there again: at once in a window you see, and a minute later in one that is put away', () => {
  const { page, seen, ends, wait } = open();
  assert.equal(ends(), 300); assert.equal(page.loads, 0); wait(); assert.equal(page.loads, 1);
  seen.it = false;
  for (const reason of ['memory-eviction', 'oom']) assert.equal(ends(reason), 60_000);
  wait(); assert.equal(page.loads, 2);
});

test('one that ends again and again is loaded once a minute, and as before when that is over', () => {
  const { page, ends, wait, later } = open();
  for (const ms of [300, 300, 60_000, 60_000]) { assert.equal(ends('crashed'), ms); wait(); later(5000); }
  assert.equal(page.loads, 4);
  later(600_000); assert.equal(ends('crashed'), 300);
});

test('it is loaded once and not twice, whoever comes first, and not at all when the app is left', () => {
  const { app, page, seen, ends, wait } = open();
  // You bring its window back, or load it yourself, before the minute is over.
  seen.it = false; ends(); app.showWindow(); assert.equal(page.loads, 1); wait(); assert.equal(page.loads, 1);
  app.showWindow(); assert.equal(page.loads, 1);
  ends(); page.reload(); wait(); assert.equal(page.loads, 2);
  assert.equal(ends('clean-exit'), undefined);
  ends(); app.leave(); wait(); assert.equal(page.loads, 2); assert.equal(ends(), undefined);
});

test('when its server is away at that moment, it is tried until the server is back', () => {
  const { app, page, ends, wait, waits } = open(), fails = (code: number, whole = true) => { page.emit('did-fail-load', {}, code, 'ERR_CONNECTION_REFUSED', 'http://localhost:4317/', whole); };
  ends(); wait(); assert.equal(page.loads, 1);
  for (const n of [2, 3]) { fails(-102); assert.equal(waits[0].ms, 2000); wait(); assert.equal(page.loads, n); }
  // Another page was asked for meanwhile, or it is only a part of it that did not come.
  fails(-3); fails(-102, false); assert.equal(waits.length, 0);
  fails(-102); app.leave(); wait(); assert.equal(page.loads, 3);
});

test('however often you look at an empty window whose server is away, it is not tried more often for that', () => {
  const { page, seen, ends, comes, wait, waits } = open(), fails = () => { page.emit('did-fail-load', {}, -102, 'ERR_CONNECTION_REFUSED', 'http://localhost:4317/', true); };
  ends(); wait(); fails();
  for (let n = 0; n < 20; n++) { comes('focus'); fails(); assert.equal(waits.length, 1, `after ${n + 1} looks`); }
  const tried = page.loads;
  for (let n = 1; n <= 5; n++) { assert.equal(waits[0].ms, 2000); wait(); fails(); assert.deepEqual([page.loads, waits.length], [tried + n, 1]); }
  // Nobody sees it: once a minute is enough.
  seen.it = false; wait(); fails(); assert.deepEqual(waits.map((w) => w.ms), [60_000]);
  // One that ends again and again is not looked at once more often either.
  seen.it = true; for (const ms of [300, 60_000, 60_000]) assert.equal(ends('crashed'), ms);
  for (let n = 0; n < 5; n++) { comes('focus'); page.emit('render-process-gone', {}, { reason: 'crashed', exitCode: 9 }); assert.deepEqual(waits.map((w) => w.ms), [60_000]); }
});

test('whichever way you come back to an empty window, it is loaded then', () => {
  for (const how of ['show', 'restore', 'focus']) {
    const { page, seen, ends, comes, wait } = open();
    seen.it = false; assert.equal(ends(), 60_000);
    comes(how); assert.equal(page.loads, 1, how);
    comes(how); wait(); assert.equal(page.loads, 1, 'and only then');
  }
});

test('a page that ended while its server had not answered yet is loaded once', () => {
  const { app, page, ends, wait } = open();
  // (For Electron that is the same loading still, and it does not say again that one begins.)
  page.says = false; ends(); wait(); assert.equal(page.loads, 1);
  app.showWindow(); assert.equal(page.loads, 1);
});
