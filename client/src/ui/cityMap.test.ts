// The map screen under the hand: a pinch, two fingers, a wheel and the glass of a phone, from a street to all of New York.
// The real map, on enough of a page to hold it.
import assert from 'node:assert/strict';
import * as nodeModule from 'node:module';
import test from 'node:test';
import { CITY_BOX } from '../../../shared/nyc.ts';

const hooks = (nodeModule as unknown as { registerHooks?: (h: object) => void }).registerHooks;
const skip = hooks ? false : 'this Node cannot stand in for the page';
const W = 1440, H = 900;

class El extends EventTarget {
  dataset: Record<string, string> = {}; style: Record<string, unknown> = {}; names = new Set<string>(); parts = new Map<string, El>();
  className = ''; textContent = ''; innerHTML = ''; value = ''; width = 0; height = 0; scrollTop = 0;
  classList = { add: (c: string) => { this.names.add(c); }, remove: (c: string) => { this.names.delete(c); }, contains: (c: string) => this.names.has(c), toggle: (c: string, on = !this.names.has(c)) => { if (on) this.names.add(c); else this.names.delete(c); return on; } };
  /** Whatever is asked for by name is there, and is the same one the next time. */
  querySelector(what: string) { if (!this.parts.has(what)) this.parts.set(what, new El()); return this.parts.get(what)!; }
  querySelectorAll() { return []; }
  appendChild() {} insertBefore() {} remove() {} focus() {} blur() {} setAttribute() {} setPointerCapture() {}
  getContext() { return new Proxy({}, { get: () => () => ({ width: 10 }), set: () => true }); }
}
const made: El[] = [], keys = new Set<(e: object) => void>();
let frame = () => {};
let view = { lat: 0, lon: 0, zoom: 0 };
if (hooks) {
  const listen = (type: string, f: (e: object) => void) => { if (type === 'keydown') keys.add(f); };
  Object.assign(globalThis, { window: globalThis, innerWidth: W, innerHeight: H, devicePixelRatio: 1, addEventListener: listen, removeEventListener: (_t: string, f: (e: object) => void) => { keys.delete(f); } });
  Object.assign(globalThis, { document: { body: new El(), activeElement: null, getElementById: () => new El(), createElement: () => { const n = new El(); made.push(n); return n; } } });
  Object.assign(globalThis, { requestAnimationFrame: (f: () => void) => { frame = f; return 1; }, cancelAnimationFrame() {}, Worker: class { postMessage() {} } });
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => null, setItem() {}, removeItem() {} } });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { platform: 'MacIntel', maxTouchPoints: 0 } });
  hooks({ resolve(name: string, at: object, next: (name: string, at: object) => unknown) {
    const stub = /\.css$/.test(name) ? '' : /\/prefs\.ts$/.test(name) ? 'export const prefs = { chatTheme: "light" }; export const onPrefs = () => () => {};'
      : /\/hud\.ts$/.test(name) ? 'export const ATTRIBUTION = ""; export const formatDistance = () => "";' : null;
    return stub === null ? next(name, at) : { url: `data:text/javascript,${encodeURIComponent(stub)}`, format: 'module', shortCircuit: true };
  } });
}

/** The map screen, open over a street in New York. */
async function open(zoom = 15, home = { lat: 40.758, lon: -73.9855 }, search: () => Promise<never[]> = async () => []) {
  const { TileMap } = await import('./tilemap.ts'), { openCityMap } = await import('./cityMap.ts');
  made.length = 0; keys.clear();
  const flat = TileMap.prototype, picked: string[] = [];
  const map = { style: 'map', project: flat.project, unproject: flat.unproject, nearestName: () => { picked.push('a spot'); return null; }, draw: (_g: object, lat: number, lon: number, zoom: number) => { view = { lat, lon, zoom }; return true; } };
  const gone: string[] = [], api = openCityMap({ map: map as never, here: () => ({ ...home, heading: 0 }), markers: () => [], places: [], search, onDrop: (_lat, _lon, name) => { gone.push(name); }, onNavigate() {}, zoom });
  const el = made[0], canvas = el.querySelector('canvas'), card = el.querySelector('.ow-wm-card'), help = card.querySelector('.ow-wm-help span');
  let clock = 1e6;
  const send = (to: El, type: string, more: object) => { const e = Object.assign(new Event(type, { cancelable: true }), more); Object.defineProperty(e, 'timeStamp', { value: clock += 8 }); to.dispatchEvent(e); frame(); return e; };
  const wheel = (more: object, x = W / 2, y = H / 2, to = canvas) => send(to, 'wheel', { deltaX: 0, deltaMode: 0, ctrlKey: false, clientX: x, clientY: y, ...more });
  const swipe = (dx: number, dy: number, x?: number, y?: number) => wheel({ deltaX: -dx, deltaY: -dy, wheelDeltaX: dx * 3, wheelDeltaY: dy * 3 }, x, y);
  const squeeze = (by: number, x?: number, y?: number, to?: El) => { const deltaY = -100 * Math.log(by); return wheel({ deltaY, wheelDeltaY: deltaY > 0 ? -120 : 120, ctrlKey: true }, x, y, to); };
  const pointer = (type: string, x: number, y: number, id = 1) => send(canvas, type, { pointerId: id, button: 0, clientX: x, clientY: y });
  const rest = () => { clock += 400; };
  /** Which place the picture shows at a spot of the window, how far from there it shows a place, and where the box around the city is in it. */
  const at = (x: number, y: number) => map.unproject(x - W / 2, y - H / 2, view.lat, view.lon, view.zoom);
  const spot = (lat: number, lon: number) => { const s = map.project(lat, lon, view.lat, view.lon, view.zoom); return { x: s.x + W / 2, y: s.y + H / 2 }; };
  const off = (p: { lat: number; lon: number }, x: number, y: number) => { const s = spot(p.lat, p.lon); return Math.hypot(s.x - x, s.y - y); };
  const box = () => { const a = spot(CITY_BOX.north, CITY_BOX.west), b = spot(CITY_BOX.south, CITY_BOX.east); return { x0: a.x, y0: a.y, x1: b.x, y1: b.y }; };
  frame();
  return { api, el, map, canvas, card, help, picked, gone, wheel, swipe, squeeze, pointer, rest, at, off, box };
}
const FLICK = [1, 2, 4, 9, 17, 26, 34, 40, 41, 40, 38, 33, 27, 20, 14, 9, 5, 3, 2, 1, 1, 1];

test('there is nothing to press for zooming, and the keys still do', { skip }, async () => {
  const m = await open();
  assert.ok(!/Zoom (in|out)|data-z|ow-wm-z/.test(m.el.innerHTML));
  const key = (code: string) => { for (const f of keys) f({ code, preventDefault() {}, stopImmediatePropagation() {} }); frame(); };
  key('Minus');
  assert.equal(view.zoom, 14);
  key('Equal'); key('NumpadAdd');
  assert.equal(view.zoom, 16);
  // What is printed on the key counts: in Sweden + is where America has -. And with Command held it is the browser's own zoom.
  const signed = (more: object) => { for (const f of keys) f({ preventDefault() {}, stopImmediatePropagation() {}, ...more }); frame(); return view.zoom; };
  assert.deepEqual([signed({ code: 'Minus', key: '+' }), signed({ code: 'Slash', key: '-' }), signed({ code: 'BracketRight', key: '+' }), signed({ code: 'Equal', key: '+', metaKey: true })], [17, 16, 17, 17]);
  m.api.close();
});

test('a pinch zooms the map right under the pointer, out to all of New York and in on whatever is pointed at', { skip }, async () => {
  for (const [x, y] of [[720, 450], [1000, 330], [520, 640], [1050, 300]]) {
    const m = await open();
    let place = m.at(x, y), was = { ...view }, far = 0;
    const say = () => `${x}, ${y} at zoom ${view.zoom}: ${m.off(place, x, y)} px off`;
    for (let i = 0; i < 120; i++) {
      assert.ok(m.squeeze(.97, x, y).defaultPrevented, 'and the page does not');
      // One to one over streets.
      if (view.zoom > 13.6) assert.ok(Math.abs(view.zoom - was.zoom - Math.log2(.97)) < 1e-6, say());
      // (From where the ends of the city hold the map, the place moves away from the pointer: as fast as the map gets smaller, and never at once.)
      const now = m.off(place, x, y);
      assert.ok(view.zoom <= was.zoom && now - far < 1200 * (was.zoom - view.zoom) + 1 && (view.zoom < 13 || now < 1), say());
      far = now; was = { ...view };
    }
    // Farthest out the whole city is in the window, in the middle of it, and nearly fills it.
    const b = m.box();
    assert.ok(b.x0 > 0 && b.x1 < W && b.y0 > 0 && b.y1 < H && b.y1 - b.y0 > H * .85 && Math.abs(b.x0 + b.x1 - W) < 1 && Math.abs(b.y0 + b.y1 - H) < 1, JSON.stringify(b));
    // In again on another place: that is where it leads, down to its streets. (Over the very same spot of the window it leads back to where it came from.)
    m.rest();
    place = m.at(x + 6, y + 6);
    for (let i = 0; i < 200; i++) {
      m.squeeze(1.03, x + 6, y + 6);
      assert.ok(view.zoom >= was.zoom && (view.zoom < 13 || m.off(place, x + 6, y + 6) < 1), say());
      was = { ...view };
    }
    assert.equal(view.zoom, 18);
    m.api.close();
  }
});

test('the map goes to every end of the city and not past it, and out and back in over one spot ends where it began', { skip }, async () => {
  for (const zoom of [11, 12.5, 15]) for (const [dx, dy] of [[300, 0], [-300, 0], [0, 300], [0, -300], [280, -190]]) {
    const m = await open(zoom), from = view.zoom;
    for (let i = 0; i < 400; i++) m.swipe(dx, dy);
    const b = m.box(), say = `${JSON.stringify(b)} at ${view.zoom}, ${dx}, ${dy}`;
    assert.equal(view.zoom, from);
    // The middle of the window is on that end of the city, or before it: from there on all that is behind it was in sight.
    assert.ok(b.x0 < W / 2 + 1 && b.x1 > W / 2 - 1 && b.y0 < H / 2 + 1 && b.y1 > H / 2 - 1, say);
    if (dx > 0) assert.ok(b.x0 > -1, say); if (dx < 0) assert.ok(b.x1 < W + 1, say); if (dy > 0) assert.ok(b.y0 > -1, say); if (dy < 0) assert.ok(b.y1 < H + 1, say);
    // The other way it goes at once. (From farthest out there is nowhere to go.)
    const was = { ...view };
    m.swipe(-dx / 10, -dy / 10);
    assert.ok(m.off(was, W / 2 - (zoom > 12 ? dx : 0) / 10, H / 2 - (zoom > 12 ? dy : 0) / 10) < 1, say);
    m.api.close();
  }
  for (const home of [{ lat: 40.6424, lon: -74.0767 }, { lat: 40.8279, lon: -73.9257 }]) {
    const m = await open(15, home), place = m.at(900, 300);
    for (let i = 0; i < 150; i++) m.squeeze(.97, 900, 300);
    for (let i = 0; i < 400 && view.zoom < 15; i++) m.squeeze(1.03, 900, 300);
    assert.ok(m.off(place, 900, 300) < 1, `${m.off(place, 900, 300)} px off`);
    m.api.close();
  }
});

test('what lies outside of the city limits can be looked at, and there is nothing to do there', { skip }, async () => {
  const m = await open(), click = (lat: number, lon: number) => { const s = m.map.project(lat, lon, view.lat, view.lon, view.zoom); for (const type of ['pointerdown', 'pointerup']) m.pointer(type, s.x + W / 2, s.y + H / 2); };
  click(40.7566, -73.9891);
  assert.match(m.card.innerHTML, /Drop here[^]*Navigate here/);
  for (let i = 0; i < 40; i++) m.squeeze(.97);
  // Hoboken and the airport of Newark, and then Liberty Island, which is New York's.
  for (const [lat, lon] of [[40.744, -74.0324], [40.6895, -74.1745]]) {
    click(lat, lon);
    assert.match(m.card.innerHTML, /Outside New York City/);
    assert.doesNotMatch(m.card.innerHTML, /Drop here|Navigate here|Autopilot|Move everything/);
  }
  click(40.6892, -74.0445);
  assert.match(m.card.innerHTML, /Drop here/);
  m.api.close();
});

test('three comfortable pinches are enough for all of New York, and there is no dead stretch behind it', { skip }, async () => {
  for (const [sum, most] of [[1, 3], [.7, 4]]) {
    const m = await open();
    let n = 0;
    for (let last = 99; view.zoom < last - 1e-9 && n < 20;) { last = view.zoom; for (let i = 0; i < 20; i++) m.squeeze(Math.exp(-sum / 20)); m.rest(); if (view.zoom < last - 1e-9) n++; }
    assert.ok(n <= most, `${n}`);
    // As small as the city gets, and no farther: the next pinch is seen at once.
    const far = view.zoom;
    m.squeeze(1.02);
    assert.ok(view.zoom > far + .02);
    m.api.close();
  }
});

test('two fingers on a trackpad move the map with them, slowly or quickly, and never zoom', { skip }, async () => {
  for (const zoom of [15, 13]) for (const [kx, ky] of [[1, 0], [-.4, 1], [.3, -.8]]) {
    const m = await open(zoom), from = view.zoom;
    for (const n of FLICK) {
      const dx = Math.round(n * kx * .6), dy = Math.round(n * ky * .6), place = m.at(W / 2 - dx, H / 2 - dy);
      // (What goes with them is the middle of the map, wherever the pointer rests.)
      assert.ok(m.swipe(dx, dy, 300, 700).defaultPrevented);
      assert.equal(view.zoom, from);
      assert.ok(m.off(place, W / 2, H / 2) < 1, `${m.off(place, W / 2, H / 2)} px off at zoom ${zoom}`);
    }
    m.api.close();
  }
  // The same way in steps of one pixel, of three and of twelve.
  const ends = [];
  for (const step of [1, 3, 12]) { const m = await open(14); for (let gone = 0; gone < 360; gone += step) m.swipe(-step, step); ends.push({ ...view }); m.api.close(); }
  for (const end of ends) assert.ok(Math.abs(end.lat - ends[0].lat) < 1e-6 && Math.abs(end.lon - ends[0].lon) < 1e-6, JSON.stringify(ends));
});

test('the wheel of a mouse zooms as it did, and one that counts in lines does too', { skip }, async () => {
  const m = await open(), place = m.at(1000, 300);
  m.wheel({ deltaY: 100, wheelDeltaY: -120 }, 1000, 300);
  assert.ok(Math.abs(view.zoom - 14.78) < 1e-9 && m.off(place, 1000, 300) < 1);
  m.wheel({ deltaY: -100, wheelDeltaY: 120 }, 1000, 300);
  m.wheel({ deltaY: 3, deltaMode: 1 }, 1000, 300);
  assert.ok(Math.abs(view.zoom - 14.79) < .01, `${view.zoom}`);
  m.api.close();
});

test('two fingers on the glass zoom and move the map, and lifting one neither jumps nor picks', { skip }, async () => {
  for (const zoom of [15, 13]) {
    const m = await open(zoom);
    let a = [660, 400], b = [780, 506];
    m.pointer('pointerdown', a[0], a[1], 1); m.pointer('pointerdown', b[0], b[1], 2);
    const place = m.at(720, 453);
    for (let i = 1; i <= 20; i++) {
      a = [660 - 4 * i, 400 + i]; b = [780 - i, 506 + 2 * i];
      m.pointer('pointermove', a[0], a[1], 1); m.pointer('pointermove', b[0], b[1], 2);
      assert.ok(m.off(place, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2) < 1, `${m.off(place, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2)} px off at ${view.zoom}`);
    }
    assert.ok(view.zoom > zoom + .3);
    const was = { ...view };
    m.pointer('pointerup', a[0], a[1], 1);
    assert.deepEqual(view, was, 'no jump');
    m.pointer('pointermove', b[0] - 30, b[1], 2);
    assert.ok(view.zoom === was.zoom && view.lon > was.lon, 'the other one moves it on');
    m.pointer('pointerup', b[0] - 30, b[1], 2);
    // Two that only touch it, and go up one after the other.
    m.pointer('pointerdown', 600, 400, 1); m.pointer('pointerdown', 700, 500, 2); m.pointer('pointerup', 600, 400, 1); m.pointer('pointerup', 700, 500, 2);
    assert.equal(m.picked.length, 0, 'and nothing was picked');
    m.api.close();
  }
  // One finger that goes nowhere picks a spot, one that is taken away by the system does not.
  const m = await open();
  m.pointer('pointerdown', 500, 500); m.pointer('pointercancel', 500, 500);
  assert.equal(m.picked.length, 0);
  m.pointer('pointerdown', 500, 500); m.pointer('pointermove', 502, 501); m.pointer('pointerup', 502, 501);
  assert.equal(m.picked.length, 1);
  m.api.close();
});

test('over the bar and the lists a pinch is the map\'s, and they scroll by themselves', { skip }, async () => {
  const m = await open(), from = view.zoom;
  assert.ok(m.squeeze(1.05, 720, 40, m.el).defaultPrevented && view.zoom > from);
  m.rest();
  const at = view.zoom;
  assert.ok(!m.wheel({ deltaY: 30, wheelDeltaY: -90 }, 720, 300, m.el).defaultPrevented);
  assert.equal(view.zoom, at);
  m.api.close();
});

test('the line of help speaks to the hand that is on the map', { skip }, async () => {
  const m = await open();
  // (What the hands of the tests before did is known already.)
  m.squeeze(1.01); m.rest();
  m.wheel({ deltaY: 100, wheelDeltaY: -120 });
  assert.equal(m.help.textContent, 'scroll to zoom');
  // Two fingers that only move can be a trackpad, or a mouse without a wheel: that one cannot pinch.
  m.rest(); m.swipe(9, 4);
  assert.equal(m.help.textContent, 'pinch or ⌘ scroll to zoom');
  assert.match((await open()).el.querySelector('.ow-wm-card').innerHTML, /Drag to move, <span>pinch or ⌘ scroll to zoom<\/span>, click a spot/);
  m.rest(); m.squeeze(1.01);
  assert.equal(m.help.textContent, 'pinch to zoom');
  m.rest(); m.swipe(9, 4);
  assert.equal(m.help.textContent, 'pinch to zoom', 'whoever pinched once can');
  m.api.close();
});

test('a search that nobody answers says so in words of ours, not in those of the network', { skip }, async () => {
  const m = await open(15, undefined, async () => { throw new Error('fetch failed'); });
  m.el.querySelector('input').value = 'Coney Island';
  m.el.querySelector('form').dispatchEvent(new Event('submit', { cancelable: true }));
  await new Promise((done) => setTimeout(done));
  assert.ok([...m.el.parts.values()].some((part) => part.innerHTML === '<div>The search did not answer. Try again.</div>'));
  m.api.close();
});
