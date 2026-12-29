// The flat map the city view turns into far up: all of New York, with your part of it where it is; and nothing broken on it
// while its pictures are still on the way. The real map and the real tiles' code, on a page that writes down what is drawn.
import assert from 'node:assert/strict';
import test from 'node:test';
import { CITY_BOX, CITY_PLACES } from '../../../shared/nyc.ts';
import { GeoFrame } from '../earth/frame.ts';
import { FLAT, MAP_BY, PARK, cityDistance, clearing, perPixel } from './mapView.ts';

const WIDE = 62;
const WINDOWS = { desktop: [1440, 900], phone: [390, 844], small: [360, 640], wide: [3440, 1440], sideways: [844, 390] } as const;
/** Where a visit can be: in the middle of the city, and out by each of its ends. */
const SPOTS = Object.fromEntries(['plaza', 'yankee-stadium', 'st-george', 'astoria', 'dumbo'].map((id) => { const { place } = CITY_PLACES.find((c) => c.id === id)!; return [place.name, [place.lat, place.lon] as const]; }));
const AREAS: [string, string, number, number][] = [['Manhattan', 'suburb', 40.79, -73.96], ['Brooklyn', 'suburb', 40.65, -73.95], ['Queens', 'suburb', 40.73, -73.79], ['The Bronx', 'suburb', 40.85, -73.87], ['Staten Island', 'suburb', 40.58, -74.15],
  ['Newark', 'city', 40.735, -74.172], ['Jersey City', 'city', 40.718, -74.05], ['Yonkers', 'city', 40.935, -73.88], ['Philadelphia', 'city', 39.95, -75.16]];
const uv = (lat: number, lon: number) => ({ u: (lon + 180) / 360, v: .5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI) });

interface Drawn { what: 'tile' | 'layer' | 'text'; key: string; x: number; y: number; w: number; op: string }
/** A canvas that keeps what was drawn on it since it was last filled or cleared. */
class Page {
  width = 0; height = 0; drawn: Drawn[] = []; style: Record<string, string> = {}; hidden = false; textContent = ''; className = ''; offsetHeight = 37; classes = new Set<string>();
  font = ''; fillStyle: unknown = ''; globalCompositeOperation = 'source-over'; canvas = this;
  private at = [0, 0]; private kept: { at: number[]; op: string }[] = [];
  get offsetWidth() { return this.textContent.length * 9 + 32; }
  classList = { toggle: (c: string, on: boolean) => { if (on) this.classes.add(c); else this.classes.delete(c); } };
  constructor() { (this.style as unknown as { setProperty(k: string, v: string): void }).setProperty = (k, v) => { this.style[k] = v; }; }
  getContext() { return this; }
  setAttribute() {} after() {} append() {} beginPath() {} clip() {} rotate() {} putImageData() {}
  createImageData(w: number, h: number) { return { data: new Uint8ClampedArray(w * h * 4) }; }
  createLinearGradient() { return { addColorStop() {} }; }
  /** What the drawing is kept to. */
  within = { x: 0, y: 0, w: 0, h: 0 };
  rect(x: number, y: number, w: number, h: number) { this.within = { x: this.at[0] + x, y: this.at[1] + y, w, h }; }
  save() { this.kept.push({ at: this.at, op: this.globalCompositeOperation }); }
  restore() { const k = this.kept.pop()!; this.at = k.at; this.globalCompositeOperation = k.op; }
  setTransform() { this.at = [0, 0]; }
  translate(x: number, y: number) { this.at = [this.at[0] + x, this.at[1] + y]; }
  clearRect() { this.drawn = []; }
  fillRect(_x: number, _y: number, w: number) { if (w === this.width && this.globalCompositeOperation === 'source-over') this.drawn = []; }
  drawImage(b: { key?: string }, x: number, y: number, w = 0) { this.drawn.push({ what: b.key ? 'tile' : 'layer', key: b.key ?? '', x: this.at[0] + x, y: this.at[1] + y, w, op: this.globalCompositeOperation }); }
  measureText(t: string) { return { width: t.length * .7 * Number(/([\d.]+)px/.exec(this.font)![1]) }; }
  fillText(t: string, x: number, y: number) { this.drawn.push({ what: 'text', key: t, x, y, w: this.measureText(t).width, op: this.globalCompositeOperation }); }
  getBoundingClientRect() { return { left: 0, right: 0, top: 0, bottom: 0 }; }
}
const pages: Page[] = [];
/** Which pictures the network lets through. */
let open = (_key: string) => true;
let clock = 0;
performance.now = () => clock;
Object.assign(globalThis, {
  window: globalThis, devicePixelRatio: 1, document: { createElement: () => { const p = new Page(); pages.push(p); return p; }, getElementById: () => new Page() },
  fetch: (url: string, { signal }: { signal: AbortSignal }) => new Promise((done, stop) => {
    const key = url.split('/').slice(-3).join('/');
    if (open(key)) done({ status: 200, ok: true, blob: async () => key }); else signal.addEventListener('abort', () => stop(new Error('stopped')));
  }),
  createImageBitmap: async (key: string) => ({ key, width: 256, close() {} }),
  Worker: class {
    onmessage: (e: object) => void = () => {};
    postMessage(r: { id: number; px: number; dz: number; x: number; y: number }) {
      const n = 2 ** r.dz, labels = AREAS.map(([name, cls, lat, lon], i) => ({ name, ...uv(lat, lon), rank: i, kind: 'place', cls, minZ: 0, maxZ: 13 })).filter((l) => Math.floor(l.u * n) === r.x && Math.floor(l.v * n) === r.y);
      setImmediate(() => this.onmessage({ data: { id: r.id, bitmap: r.px ? { key: 'city', width: r.px, close() {} } : null, dataKey: `${r.dz}/${r.x}/${r.y}`, labels } }));
    }
  },
});
const { CityOverview } = await import('./overview.ts'), { TileMap, corners } = await import('../ui/tilemap.ts');
const settle = async () => { for (let i = 0; i < 6; i++) await new Promise((done) => setImmediate(done)); };

/** The view over a spot in the city, as far out as asked, in a window. */
async function over(spot: string, size: keyof typeof WINDOWS, distance = 0, taken: { x0: number; y0: number; x1: number; y1: number }[] = []) {
  const [w, h] = WINDOWS[size], [lat, lon] = SPOTS[spot], frame = new GeoFrame(lat, lon), world = frame.tileRect(0, 0, 0).size, nw = frame.toLocal(CITY_BOX.north, CITY_BOX.west), se = frame.toLocal(CITY_BOX.south, CITY_BOX.east), city = { x0: nw.x, x1: se.x, z0: nw.z, z1: se.z };
  Object.assign(globalThis, { innerWidth: w, innerHeight: h });
  pages.length = 0;
  const map = new TileMap(), view = new CityOverview(new Page() as never, map, { toGeo: (x, z) => frame.toGeo(x, z), city: () => city, world: () => world, night: () => 0, covered: () => false, taken: () => taken });
  const [page, pin] = pages, out = cityDistance(city, WIDE, w / h);
  const look = (d: number, x = 0, z = 0) => view.update(.05, { x, z, distance: d, turn: 0, wide: WIDE, clearing: clearing({ x: 0, z: 0 }, null, 3200) }, { x: 0, z: 0, name: spot });
  const wait = async (d: number, x = 0, z = 0) => { for (let i = 0; i < 50; i++) { clock += 50; look(d, x, z); await settle(); } };
  await wait(distance || out);
  return { map, view, page, pin, city, out, w, h, look, wait, at: () => ({ x: parseFloat(pin.style.left), y: parseFloat(pin.style.top), lean: parseFloat(pin.style['--lean']) }) };
}

test('farthest out there is all of New York, in the middle, with every picture of it once', async () => {
  for (const size of Object.keys(WINDOWS) as (keyof typeof WINDOWS)[]) for (const spot of ['Grand Army Plaza', 'St. George']) {
    const { page, w, h } = await over(spot, size), tiles = page.drawn.filter((d) => d.what === 'tile'), what = `${spot}, ${size}`;
    const z = Math.max(...tiles.map((t) => Number(t.key.split('/')[0]))), sharp = tiles.filter((t) => t.key.startsWith(`${z}/`)), n = 2 ** z;
    // Where the box around the city is in the window, going by a picture that was drawn: all of it, filling the window one way, as far from one side as from the other.
    const [, tx, ty] = sharp[0].key.split('/').map(Number), px = sharp[0].w - .6, spotOf = (lat: number, lon: number) => { const p = uv(lat, lon); return [sharp[0].x + .3 + (p.u * n - tx) * px, sharp[0].y + .3 + (p.v * n - ty) * px]; };
    const [x0, y0] = spotOf(CITY_BOX.north, CITY_BOX.west), [x1, y1] = spotOf(CITY_BOX.south, CITY_BOX.east);
    assert.ok(Math.abs(x0 + x1 - w) < 3 && Math.abs(y0 + y1 - h) < 3 && x0 > -2 && y0 > -2 && Math.min(x0, y0) < 2, `${what}: ${[x0, y0, x1, y1]}`);
    // Every picture of the window is there, once.
    const keys = new Set(sharp.map((t) => t.key));
    assert.equal(keys.size, sharp.length, what);
    const [cols, rows] = [0, 1].map((i) => sharp.map((t) => Number(t.key.split('/')[i + 1]))), range = (v: number[]) => Math.max(...v) - Math.min(...v) + 1;
    assert.equal(range(cols) * range(rows), keys.size, what);
    assert.ok(Math.min(...sharp.map((t) => t.x)) <= 0 && Math.max(...sharp.map((t) => t.x + t.w)) >= w && Math.min(...sharp.map((t) => t.y)) <= 0 && Math.max(...sharp.map((t) => t.y + t.w)) >= h, what);
  }
});

test('its names are the boroughs and the cities beside them, each whole, clear of the pin and of the buttons', async () => {
  for (const [size, taken] of [['desktop', [{ x0: 630, y0: 760, x1: 810, y1: 880 }]], ['phone', [{ x0: 324, y0: 560, x1: 390, y1: 844 }]], ['small', []], ['wide', []]] as const) for (const spot of Object.keys(SPOTS)) {
    const { page, w, h, at, pin } = await over(spot, size, 0, [...taken]), names = page.drawn.filter((d) => d.what === 'text'), what = `${spot}, ${size}`;
    // (One that would lie under a button or the pin is left out.)
    const said = names.map((n) => n.key);
    assert.ok(said.length >= 5 && new Set(said).size === said.length && !said.includes('Philadelphia'), `${what}: ${said}`);
    if (size === 'wide') assert.ok(['Brooklyn', 'Queens', 'The Bronx', 'Newark'].every((n) => said.includes(n)), `${what}: ${said}`);
    const pinAt = at(), box = { x0: pinAt.x + pinAt.lean - pin.offsetWidth / 2, x1: pinAt.x + pinAt.lean + pin.offsetWidth / 2, y0: pinAt.y - 49, y1: pinAt.y - 12 };
    const boxes = [...taken, box, ...names.map((n) => ({ x0: n.x - n.w / 2, x1: n.x + n.w / 2, y0: n.y - 6, y1: n.y + 6 }))];
    boxes.forEach((a, i) => boxes.slice(0, i).forEach((b) => assert.ok(a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0, `${what}: ${JSON.stringify([a, b])}`)));
    for (const b of boxes.slice(taken.length)) assert.ok(b.x0 >= 0 && b.x1 <= w && b.y0 >= 0 && b.y1 <= h, `${what}: whole, ${JSON.stringify(b)}`);
  }
});

test('the pin is on the spot itself, on the same spot of the city as its picture', async () => {
  for (const size of ['desktop', 'phone'] as const) for (const [spot, [lat, lon]] of Object.entries(SPOTS)) for (const d of [0, 25_000]) {
    const { at, page } = await over(spot, size, d), tile = page.drawn.filter((t) => t.what === 'tile').at(-1)!, [z, tx, ty] = tile.key.split('/').map(Number), { u, v } = uv(lat, lon), px = tile.w - .6;
    const x = tile.x + .3 + (u * 2 ** z - tx) * px, y = tile.y + .3 + (v * 2 ** z - ty) * px;
    assert.ok(Math.hypot(at().x - x, at().y - y) < 1.5, `${spot}, ${size}, ${d}: ${JSON.stringify(at())} and ${x}, ${y}`);
  }
});

test('on the way there nothing jumps: the spot moves off the middle a little at a time, and never out of the window', async () => {
  for (const size of ['desktop', 'phone'] as const) for (const spot of Object.keys(SPOTS)) {
    const c = await over(spot, size, PARK);
    let last = c.at();
    assert.ok(Math.abs(last.x - c.w / 2) < .1 && Math.abs(last.y - c.h / 2) < .1, 'close by it is in the middle, as in the 3D city');
    for (let d = PARK; d < c.out; d *= 1.02) {
      c.look(d);
      const now = c.at();
      assert.ok(Math.abs(now.x - last.x) < c.w * .04 && Math.abs(now.y - last.y) < c.h * .04, `${spot}, ${size} at ${Math.round(d)}: ${last.x}, ${last.y} to ${now.x}, ${now.y}`);
      assert.ok(now.x > 0 && now.x < c.w && now.y > 0 && now.y < c.h);
      last = now;
    }
  }
});

test('while pictures are missing, none that is there ends in an edge', async () => {
  // Every third one of the sharpest pictures never comes.
  open = (key) => { const [z, x, y] = key.split('/').map(Number); return z < 11 || (x + y) % 3 !== 0; };
  try {
    const { page, view } = await over('Grand Army Plaza', 'desktop', PARK * 1.4);
    const straight = page.drawn.filter((d) => d.what === 'tile'), z = new Set(straight.map((t) => t.key.split('/')[0]));
    assert.equal(view.shown, 1);
    // Straight onto the map goes only a level that is all there; the rest comes over it on a layer of its own, thinned out.
    assert.deepEqual([...z], ['9']);
    assert.equal(page.drawn.filter((d) => d.what === 'layer').length, 1);
    const layer = pages.find((p) => p !== page && p.drawn.some((d) => d.what === 'tile'))!;
    assert.ok(layer.drawn.filter((d) => d.what === 'tile').length > 10);
    assert.equal(layer.drawn.at(-1)!.op, 'destination-in');
  } finally { open = () => true; }
  // Thinned out to nothing at every corner of a missing one, and whole where all four are there.
  const at = (tx: number, ty: number) => ({ tx, ty }), four = [at(5, 7), at(6, 7), at(5, 8), at(6, 8)];
  assert.deepEqual(corners(four, [1, 1, 1, 1]), { cols: 3, rows: 3, col: 5, row: 7, dots: [1, 1, 1, 1, 1, 1, 1, 1, 1] });
  assert.deepEqual(corners(four, [1, 1, 1, 0]).dots, [1, 1, 1, 1, 0, 0, 1, 0, 0]);
});

test('it waits for its pictures while the 3D city fills the view, and comes in around the city first', async () => {
  open = () => false;
  try {
    const { view, page, pin } = await over('Astoria', 'phone', 6600);
    assert.deepEqual([view.around, view.shown, page.style.display, pin.hidden], [0, 0, 'none', true], 'slow tiles: the 3D city stays');
  } finally { open = () => true; }
  const c = await over('Astoria', 'phone', 4600);
  assert.ok(c.view.around > .5 && c.view.shown === 0, `${c.view.around}, ${c.view.shown}`);
  // A round hole with a soft edge, as large as the part of the 3D city that is there.
  const m = perPixel(4600, WIDE, c.h), [, x, y, from, to] = /at ([\d.]+)px ([\d.]+)px, rgba\(0, 0, 0, 0\.000\) ([\d.]+)px, #000 ([\d.]+)px/.exec(c.page.style.maskImage)!.map(Number);
  assert.ok(Math.hypot(x - c.w / 2, y - c.h / 2) < 1 && Math.abs(from - 1760 / m) < 1 && Math.abs(to - 3200 / m) < 1);
  await c.wait(MAP_BY * 1.1);
  assert.deepEqual([c.view.shown, c.page.style.maskImage], [1, '']);
  // On the way down it is gone before the camera tilts.
  c.look(FLAT);
  assert.deepEqual([c.view.around, c.view.shown], [0, 0]);
});

test('by an edge of the window the name of the pin leans away from it, and can still be clicked', async () => {
  const c = await over('St. George', 'phone', MAP_BY * 1.1);
  // The view is dragged to the east, until the pin is by the left edge.
  await c.wait(MAP_BY * 1.1, (c.w / 2 - 30) * perPixel(MAP_BY * 1.1, WIDE, c.h));
  const { x, y, lean } = c.at();
  assert.ok(x < 60 && lean > 10 && x + lean - c.pin.offsetWidth / 2 >= 9.9, `${x} ${lean}`);
  assert.ok(c.view.onPin(x, y) && !c.view.onPin(x + 40, y + 40));
});

test('the map on M and the small map say every name, also the one the pin has here', async () => {
  const map = new TileMap({ style: 'satellite' }), page = new Page();
  Object.assign(page, { width: 1440, height: 900 });
  for (let i = 0; i < 40; i++) { page.drawn = []; map.draw(page as never, 40.72, -73.95, 11, 720, 450); await settle(); }
  const tiles = page.drawn.filter((d) => d.what === 'tile').map((t) => t.key), names = page.drawn.filter((d) => d.what === 'text').map((d) => d.key.toLowerCase());
  assert.ok(tiles.length > 8 && new Set(tiles).size === tiles.length);
  assert.ok(['manhattan', 'brooklyn'].every((n) => names.includes(n)), names.join());
});

test('the five boroughs have their names before a tile of names has come, and a spot is not called after a place across the river', async () => {
  const map = new TileMap({ style: 'satellite' }), page = new Page(), names = () => page.drawn.filter((d) => d.what === 'text').map((d) => d.key);
  Object.assign(page, { width: 1440, height: 900 });
  map.draw(page as never, 40.705, -73.975, 10.2, 720, 450);
  assert.deepEqual(names().sort(), ['Brooklyn', 'Manhattan', 'Queens', 'Staten Island', 'The Bronx']);
  page.drawn = []; map.draw(page as never, 40.705, -73.975, 15, 720, 450);
  assert.deepEqual(names(), [], 'and not over their streets');
  // Beside the ferry on Staten Island, with Jersey City and Newark on the same tile.
  for (let i = 0; i < 20; i++) { map.draw(page as never, 40.64, -74.07, 11, 720, 450); await settle(); }
  assert.equal(map.nearestName(40.735, -74.02, 11), 'Manhattan');
});
