// The city map under the hand: zooming out as far as you like and back, and the ways back to its opening view. The real
// camera, on enough of a page to hold its buttons.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import test from 'node:test';
import * as THREE from 'three';
import { CITY_BOX, START_PLACE } from '../../../shared/nyc.ts';
import { GeoFrame } from '../earth/frame.ts';
import { cityDistance, perPixel } from './mapView.ts';
import type { ResidentInfo } from './residents.ts';

const hooks = (nodeModule as unknown as { registerHooks?: (h: object) => void }).registerHooks;
const skip = hooks ? false : 'this Node cannot stand in for the page';
const W = 1440, H = 900;

class El extends EventTarget {
  dataset: Record<string, string> = {}; style: Record<string, unknown> = { setProperty(k: string, v: string) { this[k] = v; } }; attrs = new Map<string, string>(); names = new Set<string>(); parts = new Map<string, El>();
  hidden = false; textContent = ''; innerHTML = ''; className = ''; value = ''; title = ''; disabled = false; width = 0; height = 0; offsetWidth = 0; offsetHeight = 0; children: El[] = [];
  classList = { add: (...c: string[]) => c.forEach((x) => this.names.add(x)), remove: (...c: string[]) => c.forEach((x) => this.names.delete(x)), contains: (c: string) => this.names.has(c), toggle: (c: string, on = !this.names.has(c)) => { if (on) this.names.add(c); else this.names.delete(c); return on; } };
  /** Whatever is asked for by name is there, and is the same one the next time. */
  querySelector(what: string) { if (!this.parts.has(what)) this.parts.set(what, new El()); return this.parts.get(what)!; }
  querySelectorAll() { return []; }
  append() {} after() {} replaceChildren() {} insertAdjacentHTML() {} remove() {} focus() {} blur() {} setPointerCapture() {}
  setAttribute(k: string, v: string) { this.attrs.set(k, v); }
  removeAttribute(k: string) { this.attrs.delete(k); }
  toggleAttribute(k: string, on: boolean) { if (on) this.attrs.set(k, ''); else this.attrs.delete(k); }
  closest(what: string): El | null { return what.split(', ').some((x) => x.slice(1, -1).split('=')[0].slice(5) in this.dataset) ? this : null; }
  box = { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
  getBoundingClientRect() { return this.box; }
  getContext() { return new Proxy({}, { get: () => () => {}, set: () => true }); }
}
const made: El[] = [], calm = { matches: false }, keys: ((e: object) => void)[] = [];
if (hooks) {
  const body = new El(), hud = new El();
  Object.assign(globalThis, { window: globalThis, innerWidth: W, innerHeight: H, devicePixelRatio: 1, HTMLButtonElement: El, CSS: { escape: (x: string) => x }, matchMedia: (what: string) => (/reduced-motion/.test(what) ? calm : { matches: false }) });
  Object.assign(globalThis, { document: { body, documentElement: new El(), activeElement: null, getElementById: () => hud, createElement: () => { const n = new El(); made.push(n); return n; }, querySelector: () => null, querySelectorAll: () => [] } });
  Object.assign(globalThis, { addEventListener(type: string, heard: (e: object) => void, how?: object) { if (type === 'keydown' && !how) keys.push(heard); } });
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => '9', setItem() {} } });
  hooks({ resolve(name: string, at: object, next: (name: string, at: object) => unknown) {
    const stub = /\.css$/.test(name) ? '' : /\/prefs\.ts$/.test(name) ? 'export const prefs = { chatTheme: "light", tourAgents: true, mapAngle: "city" }; export const onPrefs = () => {};' : null;
    return stub === null ? next(name, at) : { url: `data:text/javascript,${encodeURIComponent(stub)}`, format: 'module', shortCircuit: true };
  } });
}

const frame = new GeoFrame(START_PLACE.lat, START_PLACE.lon);
/** Your part of the city, and all of New York around it. */
const EDGE = { x0: -1040, x1: 1040, z0: -830, z1: 830 }, nw = frame.toLocal(CITY_BOX.north, CITY_BOX.west), se = frame.toLocal(CITY_BOX.south, CITY_BOX.east), CITY = { x0: nw.x, x1: se.x, z0: nw.z, z1: se.z };
/** As far out as it goes in a window. */
const OUT = (w = W, h = H) => cityDistance(CITY, 62, w / h);
/** All of New York is in the window, and fills it one way. */
const whole = (d: number, w = W, h = H) => { const m = perPixel(d, 62, h), x = (CITY.x1 - CITY.x0) / m / w, y = (CITY.z1 - CITY.z0) / m / h; return Math.abs(Math.max(x, y) - 1) < .003; };
const agent = (more: Partial<ResidentInfo> = {}) => ({ id: 'a', name: 'Codex', title: 'Sample', phase: 'Walking to work', indoors: false, position: new THREE.Vector3(120, 0, 60), heading: 0, driving: false, canWalk: false,
  home: { name: 'Home', roof: new THREE.Vector3(200, 20, 0), door: new THREE.Vector3(200, 0, 0) }, site: { repo: { name: 'sample' }, top: new THREE.Vector3(-100, 60, 0) }, ...more }) as unknown as ResidentInfo;

/** A city map that has opened and come to rest. */
async function city(roster: ResidentInfo[] = [], places: { sites?: object[]; spots?: THREE.Vector3[]; tag?: () => object | null; elsewhere?: (map: { selected: string | null; touring: boolean; comeBack(): void }) => void } = {}) {
  const { CityOverlook } = await import('./overlook.ts'), { CityOverview } = await import('./overview.ts');
  made.length = keys.length = 0;
  const canvas = new El(), camera = new THREE.PerspectiveCamera(62, W / H, .25, 30_000);
  canvas.box = { left: 0, top: 0, right: W, bottom: H, width: W, height: H };
  const axes = { x: 0, y: 0 }, drawn: number[] = [], shown: { lat: number; lon: number }[] = [];
  const input = { allowPointerLock: true, free() {}, consumeMouse() {}, axes: () => axes };
  const plain = { groundY: () => 0, colliders: { topBelow: () => -Infinity, resolve() {} } };
  const overs: unknown[] = [];
  const map = new CityOverlook(camera, canvas as never, input as never, plain as never, { events: [], start: 0, end: 0 } as never, { sites: () => places.sites ?? [], describe: () => ({ title: '', sub: '' }), dropIn() {}, over: (what: unknown) => { overs.push(what); }, tag: () => places.tag?.() ?? null, elsewhere: () => places.elsewhere?.(map) } as never);
  const hint = made.find((n) => n.className === 'city-map-hint')!;
  map.placeName = 'Midtown';
  map.overview = new CityOverview(canvas as never, { style: 'map', labels: false, news: 0, drawFar: (_g: unknown, v: { zoom: number; lat: number; lon: number }) => { drawn.push(v.zoom); shown.push(v); return { whole: true, moving: false }; } } as never, { toGeo: (x, z) => frame.toGeo(x, z), city: () => CITY, world: () => frame.tileRect(0, 0, 0).size, night: () => 0, covered: () => false });
  const pin = made.find((n) => n.className === 'city-pin')!;
  map.setBounds(EDGE);
  map.open(new THREE.Vector3(100, 0, -50), 300, places.spots);
  let clock = 1e6;
  const run = (seconds: number, each?: () => void) => { for (let t = 0; t < seconds; t += 1 / 30) { clock += 1000 / 30; map.update(1 / 30, () => roster); map.clip(); each?.(); } };
  const send = (to: El, type: string, more: object) => { const e = Object.assign(new Event(type, { cancelable: true }), more); to.dispatchEvent(e); return e; };
  /** A `wheel` event, a moment after whatever happened last. */
  const turned = (more: object) => { const e = Object.assign(new Event('wheel', { cancelable: true }), { deltaX: 0, deltaMode: 0, ctrlKey: false, clientX: W / 2, clientY: H / 2 }, more); Object.defineProperty(e, 'timeStamp', { value: clock += 8 }); canvas.dispatchEvent(e); return e; };
  const wheel = (deltaY: number, x = W / 2, y = H / 2) => turned({ deltaY, clientX: x, clientY: y });
  /** What a trackpad sends in Chromium: two fingers that move the map by so many pixels, or that go `by` times as far apart. */
  const swipe = (dx: number, dy: number, more = {}) => turned({ deltaX: -dx, deltaY: -dy, wheelDeltaX: dx * 3, wheelDeltaY: dy * 3, ...more });
  const squeeze = (by: number, x = W / 2, y = H / 2) => { const deltaY = -100 * Math.log(by); return turned({ deltaY, wheelDeltaY: deltaY > 0 ? -120 : 120, ctrlKey: true, clientX: x, clientY: y }); };
  const pointer = (type: string, x: number, y: number, more = {}) => send(canvas, type, { pointerId: 1, button: 0, shiftKey: false, clientX: x, clientY: y, ...more });
  /** 0 or Home: the view this city opened on. */
  const back = () => map.resetView();
  const escape = () => { for (const heard of keys) heard({ key: 'Escape', defaultPrevented: false }); };
  /** The ground the real camera shows at a spot of the window. */
  const under = (x: number, y: number) => {
    camera.updateMatrixWorld();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((x / W) * 2 - 1, 1 - (y / H) * 2), camera);
    return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3())!;
  };
  run(4);
  const pose = () => ({ at: camera.position.toArray().map((n) => Math.round(n * 10) / 10), fov: Math.round(camera.fov * 10) / 10 });
  const pinch = (type: string, scale: number) => send(canvas, type, { scale, clientX: W / 2, clientY: H / 2 });
  /** The middle of the flat map: longitude and latitude. */
  const middle = () => shown.at(-1)!;
  return { map, camera, canvas, overs, escape, hint, pin, axes, drawn, middle, run, wheel, swipe, squeeze, pinch, pointer, back, under, pose };
}
const near = (a: number[], b: number[], by: number, what: string) => a.forEach((n, i) => assert.ok(Math.abs(n - b[i]) <= by, `${what}: ${a} and ${b}`));

test('the map opens as it always did', { skip }, async () => {
  const { map } = await city();
  assert.ok(Math.abs(map.distance - 390) < 1, String(map.distance));
  near([map.center.x, map.center.z], [100, -50], .5, 'center');
  assert.ok(!map.moved);
});

test('the wheel goes out to all of New York, and the city asks for nothing more on the way', { skip }, async () => {
  const c = await city();
  let last = c.map.distance, far = 0;
  for (let i = 0; i < 90; i++) {
    c.wheel(100, 900, 300);
    c.run(.1, () => {
      const d = c.map.distance, at = c.map.focus;
      assert.ok(d >= last - 1e-6 && d < last * 1.35, `no jump at ${last} to ${d}`);
      last = d;
      assert.ok(at.x >= EDGE.x0 - 600 && at.x <= EDGE.x1 + 600 && at.z >= EDGE.z0 - 600 && at.z <= EDGE.z1 + 600, 'the city streams in around itself');
      assert.ok([...c.camera.position.toArray(), ...c.camera.projectionMatrix.elements].every(Number.isFinite));
      // The middle of the 3D view is drawn: neither cut off near nor far, for as long as it can be seen.
      if (c.map.overview!.shown < 1) assert.ok(c.map.eye > c.camera.near && c.map.eye < c.camera.far, `${c.camera.near} ${c.map.eye} ${c.camera.far}`);
      if (d > 15_000) assert.equal(c.map.overview!.shown, 1, 'and past that the flat map fills the view');
      far = Math.max(far, d);
    });
  }
  assert.ok(whole(far), `${far} m`);
  assert.ok(c.map.farOut && !c.pin.hidden && c.pin.textContent === 'Midtown');
  // The middle of the city is in the middle.
  assert.ok(Math.abs(c.middle().lat - 40.706) < .003 && Math.abs(c.middle().lon + 73.975) < .003, JSON.stringify(c.middle()));
});

test('zooming keeps the spot under the pointer, and out and back in ends where it began', { skip }, async () => {
  // (Not over the pin: that leads to the opening view.)
  for (const [x, y] of [[820, 540], [1100, 300], [300, 700]]) {
    const c = await city(), start = [c.map.center.x, c.map.center.z];
    for (let turns = 0; turns < 5; turns++) {
      const before = c.under(x, y), was = c.map.distance;
      for (let i = 0; i < 4; i++) c.wheel(100, x, y);
      c.run(3);
      const after = c.under(x, y);
      assert.ok(c.map.distance > was * 2);
      // (Within two pixels: the camera is a hair off straight down.)
      if (!c.map.farOut) assert.ok(Math.hypot(before.x - after.x, before.z - after.z) < (c.map.distance * 1.2 / H) * 2 + .5, `${x},${y} at ${Math.round(c.map.distance)} m: ${Math.hypot(before.x - after.x, before.z - after.z)}`);
    }
    for (let i = 0; i < 2; i++) c.wheel(100, x, y);
    c.run(2);
    assert.ok(c.map.farOut && c.map.distance > 30_000, 'most of the city is in the window, and it is held to it');
    for (let i = 0; i < 22; i++) c.wheel(-100, x, y);
    c.run(4);
    near([c.map.center.x, c.map.center.z, c.map.distance], [...start, 390], 1, `back over ${x},${y}`);
  }
});

test('from all of New York, zooming in on the name of your part of it leads there', { skip }, async () => {
  const c = await city();
  for (let i = 0; i < 60; i++) c.wheel(100);
  c.run(3);
  // The middle of the city is in the middle now, and your part of it off to the north, where it is.
  const x = parseFloat(String(c.pin.style.left)), y = parseFloat(String(c.pin.style.top));
  assert.ok(y < H / 2 - 100, `${y}`);
  for (let i = 0; i < 14; i++) {
    c.wheel(-100, x, y);
    c.run(1);
    // (From farthest out the city stays in the middle at first, and grows from there.)
    const off = Math.hypot(parseFloat(String(c.pin.style.left)) - x, parseFloat(String(c.pin.style.top)) - y);
    assert.ok(off < (c.map.distance > 15_000 ? 130 : 12), `it stays under the pointer: ${off} px off after ${i + 1}`);
  }
  for (let i = 0; i < 40; i++) c.wheel(-100, x, y);
  c.run(4);
  const there = c.under(x, y);
  assert.ok(c.map.distance < 1000 && Math.hypot(there.x - 100, there.z + 50) < 40, `${c.map.distance}: ${there.x}, ${there.z}`);
});

test('a drag moves what is seen or nothing: there is no way past the ends of the city', { skip }, async () => {
  const c = await city(), start = [c.map.center.x, c.map.center.z];
  for (let i = 0; i < 60; i++) c.wheel(100);
  c.run(3);
  const at = c.middle(), pull = (dx: number) => { c.pointer('pointerdown', 700, 400); c.pointer('pointermove', 700 + dx, 400); c.pointer('pointerup', 700 + dx, 400); c.run(1); };
  pull(-500); pull(-500);
  assert.ok(apart(c.middle(), at) < 1);
  near([c.map.center.x, c.map.center.z], start, 10, 'and the view comes back down where it was');
  // Closer it moves with the pointer, up to the end of the city, and back at once.
  for (let i = 0; i < 2; i++) c.wheel(-100);
  c.run(3);
  for (let i = 0; i < 9; i++) pull(300);
  const edge = c.middle().lon;
  pull(300);
  const west = c.middle();
  assert.ok(Math.abs(west.lon - edge) < 1e-6);
  pull(-120);
  const px = apart(c.middle(), west) / perPixel(c.map.distance, 62, H);
  assert.ok(Math.abs(px - 120) < 2, `${px} px at ${c.map.distance} m`);
});

/** How many meters lie between two middles of the flat map. */
function apart(a: { lat: number; lon: number }, b: { lat: number; lon: number }) { const p = frame.toLocal(a.lat, a.lon), q = frame.toLocal(b.lat, b.lon); return Math.hypot(p.x - q.x, p.z - q.z); }
/** The window in another shape, until the test is over. */
const size = (c: Awaited<ReturnType<typeof city>>, w: number, h: number) => { Object.assign(globalThis, { innerWidth: w, innerHeight: h }); c.canvas.box = { left: 0, top: 0, right: w, bottom: h, width: w, height: h }; };
/** Zoom to about so many meters, over the middle of the window. */
const zoomTo = (c: Awaited<ReturnType<typeof city>>, d: number) => { for (let i = 0; i < 90 && c.map.distance < d * .97; i++) { c.wheel(Math.min(100, Math.log(d / c.map.distance) * 500), innerWidth / 2, innerHeight / 2); c.run(1); } assert.ok(Math.abs(c.map.distance / d - 1) < .05, `${c.map.distance}`); };
const pull = (c: Awaited<ReturnType<typeof city>>, dx: number, dy: number) => { c.pointer('pointerdown', 700, 450); c.pointer('pointermove', 700 + dx, 450 + dy); c.pointer('pointerup', 700 + dx, 450 + dy); c.run(1); };
/** The city's pin and all of its name are in the window, and a click there finds them. */
const pinned = (c: Awaited<ReturnType<typeof city>>, say: string) => {
  const w = innerWidth, h = innerHeight, x = parseFloat(String(c.pin.style.left)), y = parseFloat(String(c.pin.style.top)), lean = parseFloat(String(c.pin.style['--lean'])), under = c.pin.names.has('under');
  const left = x + lean - c.pin.offsetWidth / 2, top = under ? y + 12 : y - 12 - c.pin.offsetHeight, name = { left, top, right: left + c.pin.offsetWidth, bottom: top + c.pin.offsetHeight };
  assert.ok(!c.pin.hidden && x >= 10 && x <= w - 10 && y >= 10 && y <= h - 10, `${say}: the pin at ${x}, ${y} in ${w} x ${h}`);
  assert.ok(name.left >= 0 && name.right <= w && name.top >= 0 && name.bottom <= h, `${say}: the name at ${JSON.stringify(name)} in ${w} x ${h}`);
  c.pin.box = { ...name, width: c.pin.offsetWidth, height: c.pin.offsetHeight };
  assert.ok(c.map.overview!.onPin(x, y) && c.map.overview!.onPin((name.left + name.right) / 2, (name.top + name.bottom) / 2), say);
  return { x, y };
};
const named = async () => { const c = await city(); Object.assign(c.pin, { offsetWidth: 152, offsetHeight: 37 }); return c; };

test('dragged aside and then turned, the map keeps the city and its name in the window, and a click there leads back', { skip }, async () => {
  for (const d of [8000, 15_000, 30_000]) for (const [dx, dy] of [[600, 0], [-600, 0], [0, 380], [620, -380]]) for (const way of [1, -1]) {
    const c = await named(), open = c.pose(), say = `${d} m, dragged ${dx}, ${dy}, turned ${way}`;
    zoomTo(c, d);
    pull(c, dx, dy);
    let last = pinned(c, say);
    // By hand, a quarter turn and on to a whole one. It is there in every frame of it, and does not jump.
    c.pointer('pointerdown', 700, 450, { button: 2 });
    for (let i = 1; i <= 90; i++) {
      c.pointer('pointermove', 700 + way * i * (Math.PI * 2 / .006) / 90, 450);
      c.run(1 / 30, () => { const now = pinned(c, `${say}, ${i * 4} degrees`); assert.ok(Math.hypot(now.x - last.x, now.y - last.y) < 72, `${say}, ${i * 4} degrees: from ${last.x}, ${last.y} to ${now.x}, ${now.y}`); last = now; });
    }
    c.pointer('pointerup', 700, 450);
    c.run(2);
    const { x, y } = pinned(c, say);
    c.pointer('pointerdown', x, y); c.pointer('pointerup', x, y);
    c.run(6);
    near([...c.pose().at, c.pose().fov], [...open.at, open.fov], 1.5, `${say}, back`);
    assert.ok(!c.map.moved, say);
  }
});

test('the pin stays in the window when the map turns at once, turns north by itself, or turns back on the way to the opening view', { skip }, async () => {
  const turned = async (d: number, dx: number, dy: number) => { const c = await named(); zoomTo(c, d); pull(c, dx, dy); return c; };
  const jerk = (c: Awaited<ReturnType<typeof city>>, by: number) => { c.pointer('pointerdown', 700, 450, { button: 2 }); c.pointer('pointermove', 700 + by / .006, 450); c.pointer('pointerup', 700, 450); };
  for (const by of [Math.PI / 5, Math.PI / 2, -Math.PI / 2, Math.PI]) {
    const c = await turned(20_000, 600, 0);
    jerk(c, by);
    c.run(1, () => pinned(c, `turned ${by} at once`));
    c.map.resetView();
    c.run(6, () => { if (c.map.farOut) pinned(c, `turned ${by}, on the way back`); });
    assert.ok(!c.map.moved);
  }
  // Out in one go over a corner of the window: the map turns north between 9 and 36 km.
  for (const [x, y] of [[90, 840], [1300, 100]]) {
    const c = await named();
    for (let i = 0; i < 30; i++) c.wheel(100, x, y);
    c.run(3, () => { if (c.map.farOut) pinned(c, `out over ${x}, ${y} at ${c.map.distance} m`); });
  }
  // Close enough, a drag alone can put the pin just past the edge with the city still in the window. Turned, or in another window, it is back.
  try {
    for (const go of [(c) => jerk(c, .5), (c) => size(c, 1000, 900), (c) => size(c, 390, 844)] as ((c: Awaited<ReturnType<typeof city>>) => void)[]) {
      const c = await turned(7200, 700, 0);
      for (let i = 0; i < 3; i++) pull(c, 700, 0);
      assert.ok(parseFloat(String(c.pin.style.left)) > W, 'dragged as far as before');
      go(c);
      c.run(1.5);
      pinned(c, 'back in the window');
      size(c, W, H);
    }
  } finally { Object.assign(globalThis, { innerWidth: W, innerHeight: H }); }
});

test('over one end of a city larger than the window, a turn does not pull the view to its pin, nor take away a pin that is there', { skip }, async () => {
  const c = await named();
  c.map.setBounds({ x0: -3300, x1: 3700, z0: -5300, z1: 6600 });
  c.map.open(new THREE.Vector3(0, 0, 0), 300);
  c.run(4);
  c.map.focusOn(new THREE.Vector3(500, 0, 6200), 390);
  c.run(3);
  zoomTo(c, 7200);
  const at = [c.map.center.x, c.map.center.z], turn = (by: number, each?: () => void) => { c.pointer('pointerdown', 700, 450, { button: 2 }); for (let i = 1; i <= 20; i++) { c.pointer('pointermove', 700 + by * i / 20 / .006, 450); c.run(.04, each); } c.pointer('pointerup', 700, 450); c.run(1, each); };
  const off = () => { const x = parseFloat(String(c.pin.style.left)), y = parseFloat(String(c.pin.style.top)); return x < 0 || x > W || y < 0 || y > H; };
  assert.ok(c.map.farOut && off());
  turn(-.2);
  assert.ok(off());
  near([c.map.center.x, c.map.center.z], at, 1, 'where it was');
  // A quarter turn, and the window is wide enough that way to show the pin.
  turn(Math.PI / 2 - .35);
  pinned(c, 'turned');
  turn(-Math.PI / 2, () => pinned(c, 'and turned back it is still there'));
});

test('dragged aside, the city and its name stay in a window that is made another shape', { skip }, async () => {
  try {
    for (const d of [8000, 15_000, 30_000]) for (const [dx, dy] of [[600, 0], [-600, 0], [0, 380], [0, -380]]) {
      const c = await named(), open = c.pose(), say = `${d} m, dragged ${dx}, ${dy}`;
      zoomTo(c, d);
      pull(c, dx, dy);
      const at = c.map.distance;
      for (const [w, h] of [[390, 844], [844, 390], [360, 640], [3440, 1440], [500, 900], [W, H]]) {
        size(c, w, h);
        c.run(.5, () => pinned(c, `${say}, ${w} x ${h}`));
        assert.ok(Math.abs(c.map.distance / at - 1) < 1e-3, 'as far out as it was');
      }
      size(c, 390, 844);
      c.run(.5);
      const { x, y } = pinned(c, say);
      c.pointer('pointerdown', x, y); c.pointer('pointerup', x, y);
      size(c, W, H);
      c.run(6);
      near([...c.pose().at, c.pose().fov], [...open.at, open.fov], 1.5, `${say}, back`);
    }
    // All of New York in the window is still that in one of another shape, with your part of it on it.
    const c = await named();
    for (let i = 0; i < 90; i++) c.wheel(100);
    c.run(3);
    for (const [w, h] of [[390, 844], [844, 390], [W, H]]) {
      size(c, w, h);
      c.run(3, () => pinned(c, `all of it, ${w} x ${h}`));
      for (let i = 0; i < 9; i++) c.wheel(100, w / 2, h / 2);
      c.run(3);
      assert.ok(whole(c.map.distance, w, h), `${w} x ${h}`);
    }
  } finally { Object.assign(globalThis, { innerWidth: W, innerHeight: H }); }
});

test('turning the map moves nothing that does not have to move', { skip }, async () => {
  const turn = (c: Awaited<ReturnType<typeof city>>, by: number) => { c.pointer('pointerdown', 700, 450, { button: 2 }); for (let i = 1; i <= 20; i++) { c.pointer('pointermove', 700 + by * i / 20 / .006, 450); c.run(.04); } c.pointer('pointerup', 700, 450); c.run(1); };
  for (const d of [390, 1200, 3000, 8000, 15_000]) {
    const c = await named();
    if (d > 390) zoomTo(c, d);
    pull(c, 200, 120);
    const at = [c.map.center.x, c.map.center.z];
    turn(c, Math.PI / 2); turn(c, Math.PI);
    near([c.map.center.x, c.map.center.z], at, d * 1e-6, `${d} m`);
  }
  // Below the flat map, where the city has no pin, some of the city itself stays in the window.
  const c = await named();
  zoomTo(c, 3000);
  for (let i = 0; i < 4; i++) pull(c, 600, 0);
  turn(c, Math.PI / 2);
  let some = false;
  for (let i = 0; i <= 20; i++) for (let j = 0; j <= 20; j++) {
    const p = new THREE.Vector3(EDGE.x0 + (EDGE.x1 - EDGE.x0) * i / 20, 0, EDGE.z0 + (EDGE.z1 - EDGE.z0) * j / 20).project(c.camera);
    some ||= Math.abs(p.x) < 1 && Math.abs(p.y) < 1 && p.z < 1;
  }
  assert.ok(some);
});

test('from far up the tags are short and few, and in the usual view they are what they were', { skip }, async () => {
  const c = await city();
  assert.ok(!c.map.high && c.map.edge.share === 0);
  for (let i = 0; i < 8; i++) c.wheel(100);
  c.run(3);
  assert.ok(!c.map.high, `${c.map.distance}`);
  for (let i = 0; i < 6; i++) c.wheel(100);
  c.run(3);
  // The island is some 240 pixels wide there.
  assert.ok(c.map.distance > 5000 && c.map.distance < 8000 && c.map.high && c.map.room >= 3 && c.map.room <= 5, `${c.map.distance}: ${c.map.room}`);
  assert.ok(!c.map.telling, 'and no card says all it has to from there');
  const main = readFileSync(new URL('../main.ts', import.meta.url), 'utf8');
  assert.match(main, /if \(isOverhead\) \{ labels\.brief = !overlook\.telling; labels\.maxVisible = overlook\.high \? overlook\.room : 40; \} else labels\.brief = false;/);
});

test('left alone, a view you zoomed out to stays as you left it', { skip }, async () => {
  const c = await city([agent()]);
  for (const turns of [8, 40]) {
    for (let i = 0; i < turns; i++) c.wheel(100);
    c.run(3);
    const at = c.map.distance;
    c.run(60);
    assert.ok(Math.abs(c.map.distance - at) < 1 && c.map.selected === null, `${at} m`);
  }
  // From the opening view the camera still visits the agents by itself, and that is not a view you moved to.
  c.map.resetView();
  c.run(115);
  assert.equal(c.map.selected, null, 'nobody is taken along who only reads for two minutes');
  c.run(12);
  assert.equal(c.map.selected, 'a');
  assert.ok(c.map.touring && !c.map.moved);
});

test('the opening view comes back from anywhere', { skip }, async () => {
  const roster = [agent()];
  const ways: Record<string, (c: Awaited<ReturnType<typeof city>>) => void> = {
    zoomed: (c) => { for (let i = 0; i < 60; i++) c.wheel(100, 1000, 200); },
    dragged: (c) => { c.pointer('pointerdown', 700, 400); c.pointer('pointermove', 300, 700); c.pointer('pointerup', 300, 700); },
    turned: (c) => { c.pointer('pointerdown', 700, 400, { button: 2 }); c.pointer('pointermove', 1300, 500); c.pointer('pointerup', 1300, 500); },
    followed: (c) => { c.map.watch('a'); },
    closer: (c) => { for (let i = 0; i < 9; i++) c.map.zoomStep(1); },
  };
  for (const [what, go] of Object.entries(ways)) {
    const c = await city(roster), open = c.pose();
    go(c);
    c.run(3);
    assert.ok(c.map.moved, what);
    assert.notDeepEqual(c.pose().at, open.at, what);
    c.back();
    c.run(6);
    assert.ok(!c.map.moved && c.map.selected === null, what);
    near([...c.pose().at, c.pose().fov], [...open.at, open.fov], 1.5, what);
  }
  // With less motion asked for it is there at once.
  const c = await city(), open = c.pose();
  for (let i = 0; i < 60; i++) c.wheel(100);
  c.run(2);
  calm.matches = true;
  try { c.map.resetView(); c.run(.04); near(c.pose().at, open.at, 1.5, 'at once'); } finally { calm.matches = false; }
});

test('whatever the view went to, it comes back from there, unless you moved it on', { skip }, async () => {
  const c = await city([agent()]), open = c.pose(), pull = () => { c.pointer('pointerdown', 700, 400); c.pointer('pointermove', 420, 560); c.pointer('pointerup', 420, 560); c.run(2); };
  // Along with an agent, and the line about it is closed.
  c.map.watch('a');
  c.run(4);
  assert.ok(c.map.selected === 'a' && c.map.moved);
  c.map.comeBack();
  c.run(6);
  assert.ok(c.map.selected === null && !c.map.moved);
  near([...c.pose().at, c.pose().fov], [...open.at, open.fov], 1.5, 'back');
  // To the next agent and the next building: back is where it all began, and not the one before.
  const first = [c.map.center.x, c.map.center.z, c.map.distance];
  c.map.watch('a'); c.run(3); c.map.watch('a'); c.run(3);
  c.map.comeBack(); c.run(6);
  near([c.map.center.x, c.map.center.z, c.map.distance], first, 1.5, 'where it began');
  // From a view of your own it is that one.
  pull();
  const own = [c.map.center.x, c.map.center.z, c.map.distance];
  c.map.watch('a'); c.run(3); c.map.comeBack(); c.run(6);
  near([c.map.center.x, c.map.center.z, c.map.distance], own, 1.5, 'your own view');
  // Moved by hand meanwhile, it stays where your hand left it.
  c.map.watch('a'); c.run(3);
  pull();
  const left = [c.map.center.x, c.map.center.z, c.map.distance];
  c.map.comeBack(); c.run(6);
  near([c.map.center.x, c.map.center.z, c.map.distance], left, 1.5, 'where your hand left it');
});

test('Escape goes back one step at a time', { skip }, async () => {
  const c = await city([agent()]), open = c.pose();
  for (let i = 0; i < 5; i++) c.squeeze(1.08);
  c.run(3);
  const own = c.map.distance;
  c.map.watch('a');
  c.run(3);
  c.escape();
  c.run(6);
  assert.ok(c.map.selected === null && Math.abs(c.map.distance - own) < 2 && c.map.moved, `${c.map.distance} and ${own}`);
  c.escape();
  c.run(6);
  assert.ok(!c.map.moved);
  near([...c.pose().at, c.pose().fov], [...open.at, open.fov], 1.5, 'the opening view');
  c.escape();
  c.run(1);
  assert.ok(!c.map.moved);
});

test('a place picked while the view goes along with somebody: it stays there, and nobody is followed any further', { skip }, async () => {
  // As main.ts has it: the line about whoever is followed closes, and that takes the view back.
  const c = await city([agent()], { elsewhere: (map) => { if (map.selected && !map.touring) map.comeBack(); } });
  c.map.watch('a');
  c.run(5);
  const at = c.map.center.clone();
  assert.ok(c.map.distance < 10, 'right behind them');
  c.pointer('pointerdown', 180, 760); c.pointer('pointerup', 180, 760);
  c.run(4);
  assert.equal(c.map.selected, null);
  // (A little up, from beside somebody to over the place, and not off to where the view came from.)
  assert.ok(c.map.distance < 80 && c.map.center.distanceTo(at) < 30, `${c.map.distance} m, ${c.map.center.distanceTo(at)} m away`);
  // Escape closes the card, and the next one leads to the opening view.
  c.escape(); c.run(1);
  assert.ok(c.map.moved);
  c.escape(); c.run(6);
  assert.ok(!c.map.moved);
});

test('Escape on the tour of the camera leads back to where it set out from', { skip }, async () => {
  const c = await city([agent()]);
  c.pointer('pointerdown', 700, 400); c.pointer('pointermove', 640, 440); c.pointer('pointerup', 640, 440);
  c.run(2);
  const own = [c.map.center.x, c.map.center.z, c.map.distance];
  c.run(124);
  assert.ok(c.map.touring);
  c.escape();
  c.run(6);
  assert.ok(!c.map.touring && c.map.selected === null);
  near([c.map.center.x, c.map.center.z, c.map.distance], own, 1.5, 'your own view');
});

test('what there is to say over the roofs waits until the view is there, and not longer', { skip }, async () => {
  // Up from the street, and in from the start screen: it is there within three seconds, and hardly moves after that.
  for (const front of [false, true]) {
    const c = await city();
    if (front) { c.map.close(); c.map.front({ x: 40, z: 20 }); c.run(1); assert.ok(c.map.arriving, 'nor is anything said behind the start screen'); }
    else c.map.close();
    c.map.open(new THREE.Vector3(100, 0, -50), 260);
    assert.ok(c.map.arriving);
    let took = 0;
    while (c.map.arriving && took < 6) { c.run(.1); took += .1; }
    assert.ok(took > .5 && took < 3, `${took} s`);
    const at = [c.map.distance, c.map.heading, c.map.center.x, c.map.center.z];
    c.run(3);
    assert.ok(Math.abs(c.map.distance - at[0]) < at[0] * .02 && Math.abs(c.map.heading - at[1]) < .02 && Math.hypot(c.map.center.x - at[2], c.map.center.z - at[3]) < 8, 'it was as good as there');
    c.map.close();
    assert.ok(!c.map.arriving);
  }
  // Somebody who goes elsewhere on the way sees what there is.
  const c = await city();
  c.map.close(); c.map.open(new THREE.Vector3(100, 0, -50), 260);
  c.run(.2); c.map.zoomStep(1); c.run(.1);
  assert.ok(!c.map.arriving);
  // Back from a building that was opened up it is the same: until the view is where it was. Back from anybody else nobody has to wait.
  c.run(6);
  const own = [c.map.center.x, c.map.center.z, c.map.distance];
  for (const unseen of [true, false]) {
    c.map.visit({ x: 300, z: 200 }, 30); c.run(3);
    c.map.comeBack(unseen);
    assert.equal(c.map.arriving, unseen);
    let took = 0;
    while (c.map.arriving && took < 6) { c.run(.1); took += .1; }
    assert.ok(took < 2.2, `${took} s`);
    if (unseen) assert.ok(Math.hypot(c.map.center.x - own[0], c.map.center.z - own[1]) < 8 && Math.abs(c.map.distance - own[2]) < own[2] * .02, 'as good as there');
    c.run(4);
  }
});

test('left alone, the view only sways a little: nothing drifts out of it', { skip }, async () => {
  const c = await city(), turn = c.map.heading, at = [c.map.center.x, c.map.center.z, c.map.distance];
  c.run(12);
  assert.ok(Math.abs(c.map.heading - turn) < 1e-6, 'and not at all while somebody only reads');
  let least = 0, most = 0, last = c.map.heading, quick = 0;
  c.run(220, () => { const by = c.map.heading - turn; least = Math.min(least, by); most = Math.max(most, by); quick = Math.max(quick, Math.abs(c.map.heading - last) * 30); last = c.map.heading; });
  assert.ok(most > .02 && most < .035 && least < -.02 && least > -.035, `${least} to ${most}`);
  assert.ok(quick < .006, `${quick} a second`);
  near([c.map.center.x, c.map.center.z, c.map.distance], at, .01, 'and it goes nowhere');
  assert.ok(!c.map.moved);
});

test('the opening view has every building of the plan in it, with room for its card', { skip }, async () => {
  const spots = [[-260, 20, -320], [258, 59, 148], [0, 77, 208], [-341, 63, -3], [415, 19, -155]].map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const c = await city([], { spots });
  c.camera.updateMatrixWorld();
  for (const s of spots) {
    const p = s.clone().project(c.camera), x = (p.x + 1) / 2 * W, y = (1 - p.y) / 2 * H;
    assert.ok(x > 60 && x < W - 60 && y > 110 && y < H - 20, `${s.toArray()} is at ${Math.round(x)}, ${Math.round(y)}`);
  }
  assert.ok(!c.map.moved);
});

test('the card of a building is that building: the mouse on it says so, and says when it is gone', { skip }, async () => {
  const site = { repo: { name: 'Bakery' }, door: new THREE.Vector3(400, 0, 390), top: new THREE.Vector3(400, 30, 400), center: { x: 400, z: 400 }, footprint: [390, 390, 410, 390, 410, 410, 390, 410] };
  let on: object | null = { site };
  const c = await city([], { sites: [site], tag: () => on });
  c.pointer('pointermove', 300, 200);
  assert.deepEqual(c.overs.at(-1), { site });
  on = null;
  c.pointer('pointermove', 40, 30);
  assert.ok(c.overs.at(-1) === null, JSON.stringify(c.overs.at(-1)));
  // A finger has nothing to point with.
  const n = c.overs.length;
  on = { site };
  c.pointer('pointermove', 300, 200, { pointerType: 'touch' });
  assert.equal(c.overs.length, n);
  // And down on the street nothing on the map is pointed at any more.
  c.pointer('pointermove', 300, 200);
  assert.deepEqual(c.overs.at(-1), { site });
  c.map.close();
  assert.equal(c.overs.at(-1), null);
});

test('someone you follow does not pull a view you zoomed out back down', { skip }, async () => {
  const roster = [agent({ phase: 'At work', indoors: true } as never)], c = await city(roster);
  c.map.watch('a');
  c.run(3);
  assert.ok(Math.abs(c.map.distance - 110) < 2);
  roster[0] = agent();
  c.run(4);
  assert.ok(c.map.distance < 10, 'out on the street the camera joins them, as before');
  roster[0] = agent({ phase: 'At work', indoors: true } as never);
  c.run(3);
  for (let i = 0; i < 12; i++) c.wheel(100);
  c.run(3);
  const at = c.map.distance;
  roster[0] = agent();
  c.run(4);
  assert.ok(at > 1000 && Math.abs(c.map.distance - at) < 1, `${at} and ${c.map.distance}`);
});

test('the keys zoom by a step, and there is no button that does', { skip }, async () => {
  const c = await city(), start = c.map.distance;
  c.map.zoomStep(-1);
  c.run(3);
  assert.ok(Math.abs(c.map.distance / start - 1.7) < .01);
  c.map.zoomStep(1);
  c.run(3);
  assert.ok(Math.abs(c.map.distance - start) < 1);
  const page = made.map((n) => n.innerHTML).join('');
  assert.ok(!/Zoom (in|out)|data-camera="(in|out)"/.test(page));
  // Nor one that brings the whole city back: the view goes back by itself, and with a key.
  assert.doesNotMatch(page + readFileSync(new URL('./overlook.ts', import.meta.url), 'utf8') + readFileSync(new URL('./overlook.css', import.meta.url), 'utf8'), /Whole city|city-cam/);
});

test('a pinch zooms, on the glass and on a trackpad in Safari', { skip }, async () => {
  const c = await city(), start = c.map.distance;
  c.pinch('gesturestart', 1); c.pinch('gesturechange', .7); c.pinch('gesturechange', .5);
  c.run(3);
  assert.ok(Math.abs(c.map.distance / start - 2) < .01, 'half as wide is twice as far');
  // Two fingers: Safari sends both, and it counts once.
  const one = { pointerId: 1 }, two = { pointerId: 2 };
  c.pointer('pointerdown', 520, 450, one); c.pointer('pointerdown', 920, 450, two);
  c.pinch('gesturestart', 1);
  c.pointer('pointermove', 520, 450, one); c.pointer('pointermove', 720, 450, two);
  c.pinch('gesturechange', .5);
  c.pointer('pointerup', 520, 450, one); c.pointer('pointerup', 720, 450, two);
  c.run(3);
  assert.ok(Math.abs(c.map.distance / start - 4) < .02, `${c.map.distance / start}`);
});

/** How far (pixels) a spot of the ground is from a spot of the window. */
const offBy = (c: Awaited<ReturnType<typeof city>>, ground: THREE.Vector3, x: number, y: number) => {
  c.camera.updateMatrixWorld();
  const p = ground.clone().project(c.camera);
  return Math.hypot((p.x + 1) / 2 * innerWidth - x, (1 - p.y) / 2 * innerHeight - y);
};
const FLICK = [1, 2, 4, 9, 17, 26, 34, 40, 41, 40, 38, 33, 27, 20, 14, 9, 5, 3, 2, 1, 1, 1];

test('a pinch on a trackpad zooms right under the pointer, as far as the fingers go, at once and without a step', { skip }, async () => {
  for (const [x, y] of [[720, 450], [1100, 300], [300, 700]]) {
    const c = await city(), spot = c.under(x, y);
    for (const by of [1.002, ...Array(18).fill(.96), ...Array(40).fill(1.03)]) {
      const was = c.map.distance;
      assert.ok(c.squeeze(by, x, y).defaultPrevented, 'and the page does not');
      c.run(1 / 60);
      assert.ok(Math.abs(c.map.distance * by / was - 1) < 1e-3, `${was} to ${c.map.distance} by ${by}`);
      assert.ok(offBy(c, spot, x, y) < 2, `${offBy(c, spot, x, y)} px off ${x}, ${y} at ${c.map.distance} m`);
    }
    // It stays as the fingers left it.
    const at = c.map.distance;
    c.run(2);
    assert.ok(Math.abs(c.map.distance / at - 1) < 1e-3 && offBy(c, spot, x, y) < 2);
    assert.ok(c.map.moved);
  }
});

test('all of New York is at most four comfortable pinches away, and as many bring the city back', { skip }, async () => {
  try {
    for (const [w, h, most] of [[W, H, 4], [390, 844, 4]]) {
      Object.assign(globalThis, { innerWidth: w, innerHeight: h });
      const c = await city();
      size(c, w, h);
      const x = w * .6, y = h * .4, out = OUT(w, h);
      // On the trackpad the fingers end less than half as far apart, on the glass they go from 290 pixels to 90.
      const pinch = (way: 1 | -1) => {
        if (w > h) { for (let i = 0; i < 24; i++) { c.squeeze(Math.exp(-way / 24), x, y); c.run(1 / 60); } } else {
          const [from, to] = way > 0 ? [145, 45] : [45, 145];
          c.pointer('pointerdown', x - from, y, { pointerId: 1 }); c.pointer('pointerdown', x + from, y, { pointerId: 2 });
          for (let i = 1; i <= 12; i++) { const r = from + (to - from) * i / 12; c.pointer('pointermove', x - r, y, { pointerId: 1 }); c.pointer('pointermove', x + r, y, { pointerId: 2 }); c.run(1 / 60); }
          c.pointer('pointerup', x - to, y, { pointerId: 1 }); c.pointer('pointerup', x + to, y, { pointerId: 2 });
        }
        c.run(.4);
      };
      let n = 0;
      while (c.map.distance < out * .999 && n < 20) { pinch(1); n++; }
      assert.ok(n <= most, `${n}, ${w} x ${h}`);
      assert.ok(c.map.farOut && whole(c.map.distance, w, h), 'all of it is in the window');
      for (n = 0; c.map.distance > 390 && n < 20; n++) pinch(-1);
      assert.ok(n <= most, `${n} back`);
      // (Over its name the way in leads to the middle of the city.)
      assert.ok(offBy(c, new THREE.Vector3(100, 0, -50), x, y) < 40, `${w} x ${h}: ${offBy(c, new THREE.Vector3(100, 0, -50), x, y)} px off`);
    }
  } finally { Object.assign(globalThis, { innerWidth: W, innerHeight: H }); }
});

test('two fingers on a trackpad move the map with them, momentum and all, and never zoom it', { skip }, async () => {
  const seen: number[][] = [];
  for (const [x, y, kx, ky] of [[720, 450, 1, 0], [900, 600, -.5, -1], [720, 40, .4, 1], [200, 860, .4, 1]]) {
    const c = await city(), at = c.map.distance, turn = c.map.heading;
    for (const n of FLICK) {
      const dx = Math.round(n * kx), dy = Math.round(n * ky), spot = c.under(W / 2 - dx, H / 2 - dy);
      assert.ok(c.swipe(dx, dy, { clientX: x, clientY: y }).defaultPrevented);
      c.run(1 / 60);
      assert.ok(Math.abs(c.map.distance / at - 1) < 1e-6 && Math.abs(c.map.heading - turn) < 1e-6);
      assert.ok(offBy(c, spot, W / 2, H / 2) < 1, `${offBy(c, spot, W / 2, H / 2)} px off by ${dx}, ${dy}`);
    }
    const left = c.map.center.clone();
    c.run(2);
    assert.ok(Math.abs(c.map.distance / at - 1) < 1e-6 && c.map.center.distanceTo(left) < .01 && c.map.moved, 'and nothing after it');
    seen.push([left.x, left.z]);
  }
  // Wherever the pointer rests, near the horizon or at the foot of the window, they move it as far.
  near(seen[2], seen[3], .01, 'the same way');
  // Far out it is the flat map that goes with them.
  const c = await city();
  zoomTo(c, 14_000);
  c.run(4);
  const flicked = () => { const was = c.map.distance, from = c.middle(); for (const n of FLICK) { c.swipe(n, 0); c.run(1 / 60); } assert.ok(Math.abs(c.map.distance / was - 1) < 1e-6); return apart(from, c.middle()) / perPixel(was, 62, H); };
  const px = flicked(), all = FLICK.reduce((a, b) => a + b);
  assert.ok(Math.abs(px - all) < 3, `${px} of ${all}`);
  // Farthest out all of the city is there, and stays where it is.
  c.run(1);
  for (let i = 0; i < 40; i++) c.wheel(100);
  c.run(3);
  assert.ok(whole(c.map.distance) && flicked() < .5);
});

test('with Command held they zoom, as a Magic Mouse has to', { skip }, async () => {
  const c = await city();
  for (const n of FLICK) c.swipe(0, -n, { metaKey: true });
  c.run(3);
  assert.ok(Math.abs(c.map.distance / 390 - Math.exp(FLICK.reduce((a, b) => a + b) * .002)) < .02, `${c.map.distance}`);
});

test('a pinch takes over a view that is still on its way, where it is seen', { skip }, async () => {
  const steady = (c: Awaited<ReturnType<typeof city>>, say: string) => {
    let last = c.map.distance, at = c.map.center.clone(), turn = c.map.heading;
    for (let i = 0; i < 20; i++) {
      c.squeeze(1.01);
      c.run(1 / 60, () => {
        assert.ok(Math.abs(c.map.distance * 1.01 / last - 1) < .002, `${say}: from ${last} to ${c.map.distance}`);
        assert.ok(c.map.center.distanceTo(at) < last * .01 + .1 && Math.abs(c.map.heading - turn) < .02, `${say}: it does not go on`);
        last = c.map.distance; at = c.map.center.clone(); turn = c.map.heading;
      });
    }
    c.run(2);
    assert.ok(Math.abs(c.map.distance / last - 1) < 1e-3 && c.map.moved, say);
  };
  const c = await city();
  for (let i = 0; i < 6; i++) c.wheel(100, 900, 300);
  c.run(.1);
  steady(c, 'a wheel');
  c.map.resetView();
  c.run(.1);
  steady(c, 'the way back');
  // Turned, and on the way back from that.
  c.pointer('pointerdown', 700, 400, { button: 2 }); c.pointer('pointermove', 1100, 450); c.pointer('pointerup', 1100, 450);
  c.map.resetView();
  c.run(.1);
  steady(c, 'a turn');
});

test('a flick that is still running out does not take the opening view along', { skip }, async () => {
  const c = await city(), open = c.pose();
  for (const n of FLICK.slice(0, 12)) { c.swipe(n, n); c.run(1 / 60); }
  c.back();
  for (const n of FLICK.slice(12)) { assert.ok(c.swipe(n, n).defaultPrevented); c.run(1 / 60); }
  c.run(6);
  near([...c.pose().at, c.pose().fov], [...open.at, open.fov], 1.5, 'whole city');
  assert.ok(!c.map.moved);
  // The next one moves it again.
  for (const n of FLICK) c.swipe(n, n);
  c.run(1);
  assert.ok(c.map.moved);
});

test('two fingers on the glass zoom and move at once, and one that is lifted leaves the map where it is', { skip }, async () => {
  const roster = [agent()], c = await city(roster), one = { pointerId: 1 }, two = { pointerId: 2 };
  // From 160 pixels apart to 400, and the point between them from the middle to the lower left.
  let a = [660, 400], b = [780, 506];
  c.pointer('pointerdown', a[0], a[1], one); c.pointer('pointerdown', b[0], b[1], two);
  const spot = c.under(720, 453), from = c.map.distance;
  for (let i = 1; i <= 30; i++) {
    a = [660 - 9 * i, 400 + i]; b = [780 - i, 506 + 4 * i];
    c.pointer('pointermove', a[0], a[1], one); c.pointer('pointermove', b[0], b[1], two);
    c.run(1 / 60);
    assert.ok(offBy(c, spot, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2) < 3, `${offBy(c, spot, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2)} px off after ${i}`);
  }
  assert.ok(Math.abs(c.map.distance * Math.hypot(b[0] - a[0], b[1] - a[1]) / (from * Math.hypot(120, 106)) - 1) < .01, 'one to one');
  // One goes up. The other trembles as it comes loose too, and that is no pick, whoever is under it.
  const at = c.map.distance, middle = c.map.center.clone();
  c.pointer('pointerup', a[0], a[1], one);
  c.run(.1);
  c.pointer('pointermove', b[0] + 2, b[1] - 2, two);
  c.run(.1);
  assert.ok(Math.abs(c.map.distance / at - 1) < 1e-6 && c.map.center.distanceTo(middle) < .01, 'no jump');
  // It moves the map on from where it is.
  const under = c.under(b[0] + 2, b[1] - 2);
  for (let i = 1; i <= 10; i++) { c.pointer('pointermove', b[0] + 2 + 8 * i, b[1] - 2, two); c.run(1 / 60); }
  assert.ok(offBy(c, under, b[0] + 82, b[1] - 2) < 8 && Math.abs(c.map.distance / at - 1) < 1e-6, `${offBy(c, under, b[0] + 82, b[1] - 2)} px off`);
  // Down again beside it: a pinch once more, from there.
  c.pointer('pointerdown', b[0] + 282, b[1] - 2, one);
  c.pointer('pointermove', b[0] + 382, b[1] - 2, one);
  c.run(1 / 60);
  assert.ok(Math.abs(c.map.distance / at - 200 / 300) < .01, `${c.map.distance / at}`);
  c.pointer('pointerup', b[0] + 382, b[1] - 2, one);
  // Right over an agent, and still nobody is picked.
  const p = roster[0].position.clone().project(c.camera), seen = c.map.center.clone();
  c.pointer('pointerup', (p.x + 1) / 2 * W, (1 - p.y) / 2 * H, two);
  c.run(1);
  assert.ok(c.map.selected === null && c.map.center.distanceTo(seen) < .01);
  // A finger by itself does pick them.
  const q = roster[0].position.clone().project(c.camera), x = (q.x + 1) / 2 * W, y = (1 - q.y) / 2 * H;
  if (x > 0 && x < W && y > 0 && y < H) { c.pointer('pointerdown', x, y, one); c.pointer('pointerup', x, y, one); assert.equal(c.map.selected, 'a'); }
});

test('on the way down into the street no hand pulls the camera off it', { skip }, async () => {
  const c = await city(), spot = new THREE.Vector3(160, 0, 20);
  let there = false;
  void c.map.dive(spot).then(() => { there = true; });
  for (let i = 0; i < 24; i++) { if (i < 8) c.squeeze(.9, 300, 200); else if (i < 16) c.swipe(30, 20); else c.wheel(100); c.run(1 / 30); }
  assert.ok(Math.hypot(c.map.center.x - 160, c.map.center.z - 20) < 12 && c.map.distance < 90, `${c.map.center.toArray()} at ${c.map.distance} m`);
  c.run(1);
  await Promise.resolve();
  assert.ok(there);
});

test('someone you follow stays with you while you pinch, and until two fingers really move the map', { skip }, async () => {
  const c = await city([agent()]);
  c.map.watch('a');
  c.run(4);
  const near = c.map.distance;
  for (let i = 0; i < 20; i++) { c.squeeze(.95); c.run(1 / 60); }
  assert.ok(c.map.selected === 'a' && c.map.distance > near * 2);
  c.run(.4);
  for (const n of [3, 5, 6, 4]) c.swipe(n, 0);
  assert.equal(c.map.selected, 'a');
  c.run(.4);
  for (const n of FLICK) c.swipe(n, 0);
  assert.equal(c.map.selected, null);
});

test('whoever takes over the camera on its own tour has moved it, and can go back', { skip }, async () => {
  const c = await city([agent()]);
  c.run(124);
  assert.ok(c.map.touring && !c.map.moved);
  c.squeeze(.98);
  c.run(1);
  assert.ok(c.map.touring && c.map.moved);
  c.back();
  c.run(6);
  assert.ok(c.map.selected === null && !c.map.moved);
});

test('the line of help speaks to the hand that is on the map', { skip }, async (t) => {
  const c = await city(), { trackpad } = await import('./hands.ts'), other = new El();
  c.squeeze(1.01);
  assert.match(c.hint.textContent, /^Drag to move · Pinch to zoom · Click a building to look inside$/);
  // Someone who turns a wheel may have nothing to pinch. Whoever moves the map with two fingers has.
  for (const two of [() => c.squeeze(1.01), () => c.swipe(3, 4)]) {
    c.run(.4);
    c.wheel(100);
    assert.match(c.hint.textContent, /Scroll to zoom/);
    c.run(.4);
    two();
    assert.match(c.hint.textContent, /Pinch to zoom/);
  }
  c.run(.4);
  c.swipe(0, 9, { metaKey: true });
  assert.match(c.hint.textContent, /Pinch to zoom/, 'and with Command held it is no wheel');
  // It may have been on the map screen that the hand changed. This one knows with the next turn of the wheel,
  trackpad({ on: () => true, pinch() {}, move() {}, wheel() {}, other() {} }).feel(other as never);
  const there = (more: object) => { other.dispatchEvent(Object.assign(new Event('wheel', { cancelable: true }), { deltaX: 0, deltaMode: 0, ctrlKey: false, clientX: 0, clientY: 0, ...more })); c.run(.4); };
  there({ deltaY: 100, wheelDeltaY: -120 });
  c.wheel(100);
  assert.match(c.hint.textContent, /Scroll to zoom/);
  // or as soon as the line is shown.
  there({ deltaY: 5, wheelDeltaY: -120, ctrlKey: true });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(localStorage, 'getItem', () => null);
  c.map.open(new THREE.Vector3(100, 0, -50), 300);
  assert.ok(!c.hint.hidden);
  assert.match(c.hint.textContent, /Pinch to zoom/);
  t.mock.timers.tick(9000);
  assert.ok(c.hint.hidden);
});

test('on the flat map only the city can be picked, and it leads back', { skip }, async () => {
  const c = await city([agent()]);
  for (let i = 0; i < 30; i++) c.wheel(100);
  c.run(4);
  c.pin.box = { left: 650, top: 400, right: 790, bottom: 440, width: 140, height: 40 };
  const click = (x: number, y: number) => { c.pointer('pointerdown', x, y); c.pointer('pointerup', x, y); c.run(5); };
  const at = c.map.distance;
  click(200, 200);
  assert.ok(c.map.selected === null && Math.abs(c.map.distance - at) < 1);
  click(720, 420);
  assert.ok(Math.abs(c.map.distance - 390) < 2 && !c.map.farOut);
});

test('leaving the map gives the street its camera back', { skip }, async () => {
  const c = await city();
  for (let i = 0; i < 14; i++) c.wheel(100);
  c.run(3);
  assert.ok(c.camera.near > 1 && c.map.parting === 1, 'the clouds have made way');
  c.map.close();
  assert.deepEqual([c.camera.near, c.camera.far, c.camera.fov, c.map.parting, c.map.overview!.shown], [.25, 30_000, 62, 0, 0]);
});

test('the flat map asks for a window full of tiles at any height, never more', { skip }, async () => {
  const asked = new Set<string>();
  Object.assign(globalThis, { fetch: async () => new Response(null, { status: 204 }), Worker: class { postMessage() {} } });
  const { TileMap } = await import('../ui/tilemap.ts'), { mapZoom } = await import('./mapView.ts');
  const size = frame.tileRect(0, 0, 0).size, g = new Proxy({ canvas: { width: W, height: H } }, { get: (o, k) => (k === 'canvas' ? o.canvas : () => ({ width: 10, addColorStop() {} })), set: () => true });
  for (let d = 5000; d < 2e5; d *= 1.2) {
    const map = new TileMap() as unknown as { drawFar(...a: unknown[]): unknown; satWanted: string[]; wanted: string[] };
    map.drawFar(g, { lat: START_PLACE.lat, lon: START_PLACE.lon, zoom: mapZoom(size, d, 62, H), rotation: .5, dpr: 1, width: W, height: H, ground: '#000' });
    const n = new Set([...map.satWanted, ...map.wanted]).size;
    assert.ok(n > 0 && n < 260, `${n} at ${Math.round(d)} m`);
    asked.add(String(n));
  }
  assert.ok(asked.size > 1);
});

test('the keys lead to the map, and nothing else was let go of', () => {
  const main = readFileSync(new URL('../main.ts', import.meta.url), 'utf8');
  assert.match(main, /input\.onPress\('Digit0', \(e\) => \{ if \(!mapKey\(e\)\) return; if \(!overlook\.active\) void toggleCityView\(\); else if \(mapFree\(\)\) \{ closeFloors\(\); overlook\.resetView\(\); \} \}\);/);
  assert.match(main, /const mapFree = \(\): boolean => [^\n]*!panelOpen\(\) && !cityMapOpen\(\);/);
  assert.match(main, /input\.onPress\('KeyV', \(\) => \{ void toggleCityView\(\); \}\);/);
  assert.match(main, /if \(!cityMapOpen\(\) && !panelOpen\(\)\) openMap\(\);/);
  assert.match(main, /track\('map_open', \{ projects: frame\.projects \}\);/);
});

test('under the start screen the city turns slowly around one building, beside the words', { skip }, async () => {
  const at = new THREE.Vector3(60, 0, -120), size = (w: number, h: number) => { Object.assign(globalThis, { innerWidth: w, innerHeight: h }); };
  /** Where the building is in the window: from the left and from the top, as shares of it. */
  const spot = (c: { camera: THREE.PerspectiveCamera }, high = 40) => { c.camera.updateMatrixWorld(); const v = new THREE.Vector3(at.x, high, at.z).project(c.camera); return [(v.x + 1) / 2, (1 - v.y) / 2]; };
  try {
    for (const [w, h, x, y] of [[1440, 900, .63, .4], [2560, 1300, .63, .4], [820, 1180, .63, .4], [390, 844, .5, .25]]) {
      size(w, h);
      const c = await city();
      c.camera.aspect = w / h;
      c.camera.updateProjectionMatrix();
      c.map.front(at);
      c.run(.05);
      let turned = 0, last = c.camera.position.clone();
      c.run(20, () => {
        const [sx, sy] = spot(c);
        assert.ok(Math.abs(sx - x) < .05 && Math.abs(sy - y) < .12, `${w} by ${h}: ${sx.toFixed(2)} ${sy.toFixed(2)}`);
        turned += c.camera.position.distanceTo(last);
        last = c.camera.position.clone();
      });
      // (A walking pace of the whole view, and never a jump. The tour of the agents does not begin.)
      assert.ok(turned > 60 && turned < 220, String(turned));
      assert.equal(c.map.selected, null);
    }
    // Asked for less motion, it stands still.
    size(1440, 900);
    calm.matches = true;
    const still = await city();
    still.map.front(at); still.run(.2);
    const before = still.camera.position.clone();
    still.run(5);
    assert.ok(still.camera.position.distanceTo(before) < .01);
  } finally { calm.matches = false; size(W, H); }
});

test('going in is one glide from there to the view the map always opens on', { skip }, async () => {
  const c = await city(), opened = c.pose(), home = new THREE.Vector3(100, 0, -50), agents = [agent()];
  c.map.close();
  c.map.front(new THREE.Vector3(60, 0, -120));
  c.run(6);
  assert.ok(c.hint.hidden, 'nobody is told yet how to move the map');
  let last = c.camera.position.clone(), far = 0;
  c.map.open(home, 300);
  c.run(5, () => { far = Math.max(far, c.camera.position.distanceTo(last)); last = c.camera.position.clone(); });
  near(c.pose().at, opened.at, 1.5, 'the same place');
  assert.ok(Math.abs(c.pose().fov - opened.fov) < .2 && !c.map.moved);
  assert.ok(far < 60, `no jump: ${far}`);
  // And at once for whoever asked for less motion.
  calm.matches = true;
  try {
    const d = await city(agents);
    d.map.close(); d.map.front(new THREE.Vector3(60, 0, -120)); d.run(1);
    d.map.open(home, 300); d.run(.1);
    near(d.pose().at, opened.at, 3, 'there at once');
  } finally { calm.matches = false; }
});

test('from the start screen into the street: that camera is as it was', { skip }, async () => {
  const c = await city();
  c.map.close();
  c.map.front(new THREE.Vector3(60, 0, -120)); c.run(1);
  c.map.close();
  assert.deepEqual([c.map.active, c.camera.near, c.camera.far, c.camera.fov], [false, .25, 30_000, 62]);
  // Opened from there it rises out of the street, as always.
  c.map.open(new THREE.Vector3(100, 0, -50), 300);
  assert.ok(c.map.distance < 50);
});
