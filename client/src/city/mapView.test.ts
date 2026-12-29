// The numbers behind the city map's camera: how far out it goes, and that nothing jumps, flickers or gets lost on the way.
import assert from 'node:assert/strict';
import test from 'node:test';
import { CITY_BOX, START_PLACE } from '../../../shared/nyc.ts';
import { GeoFrame } from '../earth/frame.ts';
import { FLAT, GLASS, LATELY, MAP_BY, MAP_FROM, PAD, PARK, STROKE, TILTED, aroundShare, between, cityDistance, clearing, clipFrom, flatness, groundUnder, hazeShare, keepInView, mapKey, mapShare, mapZoom, northness, onWindow, overTheCity, perPixel, pinInView, PIN_ROOM, pinched, standAt, strokeOf, takeIn, throughClouds, wheelPixels, wheelZoom, type CityBounds, type Stroke, type WheelLike } from './mapView.ts';
import * as THREE from 'three';

const WIDE = 62, LOOK = { incline: .8, azimuth: -.55, north: 0, ceiling: 860 };
/** A few blocks, small enough to be seen whole. */
const EDGE: CityBounds = { x0: -1040, x1: 1040, z0: -760, z1: 760 };
/** All of New York, and how far it is around the world, as the city around the Plaza Hotel measures it. */
const frame = new GeoFrame(START_PLACE.lat, START_PLACE.lon), a = frame.toLocal(CITY_BOX.north, CITY_BOX.west), b = frame.toLocal(CITY_BOX.south, CITY_BOX.east);
const CITY: CityBounds = { x0: a.x, x1: b.x, z0: a.z, z1: b.z }, world = frame.tileRect(0, 0, 0).size;
const WINDOWS = { desktop: [1440, 900], phone: [390, 844], wide: [3440, 1440], sideways: [844, 390] } as const;
/** Every height from beside an agent, 2% apart. */
const heights = (to: number) => { const all = []; for (let d = 4; d < to; d *= 1.02) all.push(d); return all; };

test('the map zooms out to all of New York in every window, and no farther', () => {
  for (const [what, [w, h]] of Object.entries(WINDOWS)) {
    const out = cityDistance(CITY, WIDE, w / h), m = perPixel(out, WIDE, h), wide = (CITY.x1 - CITY.x0) / m, tall = (CITY.z1 - CITY.z0) / m;
    assert.ok(out > PARK * 2 && out < 150_000, `${what}: ${out}`);
    // All of it is in the window, and it fills it one way.
    assert.ok(wide < w + 1 && tall < h + 1 && (Math.abs(wide - w) < 1 || Math.abs(tall - h) < 1), `${what}: ${wide} x ${tall}`);
    // The pictures of the flat map are drawn as large as that.
    assert.ok(Math.abs(256 * 2 ** mapZoom(world, out, WIDE, h) * m / world - 1) < 1e-9, what);
  }
});

test('the camera never jumps between one height and the next', () => {
  const all = heights(2e5);
  for (let i = 1; i < all.length; i++) {
    const a = standAt(all[i - 1], LOOK), b = standAt(all[i], LOOK), at = `at ${Math.round(all[i])} m`;
    assert.ok(Math.abs(a.incline - b.incline) < .04 && Math.abs(a.turn - b.turn) < .02, at);
    assert.ok(b.eye >= b.distance && b.eye / a.eye < 1.04 && b.eye / a.eye > .96, at);
    assert.ok(Math.abs(mapShare(all[i - 1], true) - mapShare(all[i], true)) < .07, at);
    assert.ok(Math.abs(aroundShare(all[i - 1], true) - aroundShare(all[i], true)) < .12 && Math.abs(hazeShare(all[i - 1]) - hazeShare(all[i])) < .09, at);
  }
  // Up to where it ended before, the view is what it was: your own tilt and turn, and nothing of the flat map.
  assert.deepEqual([flatness(TILTED), northness(TILTED), mapShare(TILTED, true), aroundShare(TILTED, true), hazeShare(TILTED)], [0, 0, 0, 0, 0]);
  assert.equal(flatness(FLAT), 1);
  assert.equal(northness(cityDistance(CITY, WIDE, 1.6)), 1);
});

test('where the 3D city turns into the flat map, both show the same ground in the same place', () => {
  const [w, h] = WINDOWS.desktop;
  for (const d of [FLAT, MAP_FROM, 7000, MAP_BY, PARK]) for (const [nx, ny] of [[0, 0], [.9, .9], [-.9, .4], [.3, -.9]]) {
    const s = standAt(d, LOOK), under = groundUnder(s, nx, ny, WIDE, w / h)!, m = perPixel(d, WIDE, h);
    // The flat map: right and down on the screen, turned as the view is.
    const x = (under.x * Math.cos(s.turn) - under.z * Math.sin(s.turn)) / m, y = (under.x * Math.sin(s.turn) + under.z * Math.cos(s.turn)) / m;
    assert.ok(Math.hypot(x - nx * w / 2, y + ny * h / 2) < 12, `${d} m, ${nx} ${ny}: ${x - nx * w / 2}, ${y + ny * h / 2}`);
  }
  // Without its pictures the flat map waits, and past what the 3D city can fill it comes all the same: never a black view.
  assert.equal(mapShare(MAP_BY, false), 0);
  assert.equal(mapShare(PARK, false), 1);
});

test('the city stays in the window wherever the map is dragged', () => {
  for (const [what, [w, h]] of Object.entries(WINDOWS)) for (const d of [500, 2000, 8000, 50_000]) for (let a = 0; a < 6.3; a += .7) {
    const view = { fit: 460, turn: standAt(d, LOOK).turn, wide: WIDE, aspect: w / h };
    const at = keepInView({ x: Math.cos(a) * 1e9, z: Math.sin(a) * 1e9 }, EDGE, d, view), again = keepInView(at, EDGE, d, view);
    // Some of the city is on the screen.
    const m = perPixel(d, WIDE, h), c = Math.cos(view.turn), s = Math.sin(view.turn);
    let seen = false;
    for (let i = 0; i <= 40 && !seen; i++) for (let j = 0; j <= 40 && !seen; j++) {
      const dx = EDGE.x0 + ((EDGE.x1 - EDGE.x0) * i) / 40 - at.x, dz = EDGE.z0 + ((EDGE.z1 - EDGE.z0) * j) / 40 - at.z;
      seen = Math.abs(dx * c - dz * s) / m <= w / 2 && Math.abs(dx * s + dz * c) / m <= h / 2;
    }
    assert.ok(seen, `${what} at ${d} m`);
    assert.ok(Math.hypot(again.x - at.x, again.z - at.z) < 1e-3 * d, 'held once is held');
  }
  // As close as the opening view, the middle of the view stays over the city.
  assert.deepEqual(keepInView({ x: 5000, z: 0 }, EDGE, 460, { fit: 460, turn: 0, wide: WIDE, aspect: 1.6 }), { x: 1040, z: 0 });
  // The flat map can be over any spot of the city from close by, and has the middle of it in the middle when all of it is in view.
  const out = cityDistance(CITY, WIDE, 1.6), far = { x: 1e6, z: -1e6 }, mid = overTheCity(far, CITY, out, WIDE, 1.6);
  assert.ok(Math.abs(mid.z - (CITY.z0 + CITY.z1) / 2) < 1 && Math.abs(mid.x - (CITY.x0 + CITY.x1) / 2) < 1, JSON.stringify(mid));
  const held = overTheCity(far, CITY, PARK, WIDE, 1.6);
  assert.ok(Math.hypot(held.x - CITY.x1, held.z - CITY.z0) < 1e-6);
  assert.deepEqual(overTheCity({ x: 900, z: -400 }, CITY, PARK, WIDE, 1.6), { x: 900, z: -400 });
  // On the way out it lets go of the spot a little at a time.
  for (const at of [{ x: CITY.x0, z: CITY.z1 }, { x: CITY.x1, z: CITY.z0 }, { x: 0, z: 0 }]) for (const aspect of [1.6, .46]) {
    const last = cityDistance(CITY, WIDE, aspect);
    for (let d = PARK; d < last; d *= 1.02) { const p = overTheCity(at, CITY, d, WIDE, aspect), q = overTheCity(at, CITY, d * 1.02, WIDE, aspect); assert.ok(Math.hypot(p.x - q.x, p.z - q.z) < d * .09, `${JSON.stringify([p, q])} at ${d}`); }
  }
});

test('a view that keeps the pin of the city has it in the window, with room for its name, in any window and turned any way', () => {
  const pin = { x: 100, z: -50 };
  for (const [what, [w, h]] of Object.entries(WINDOWS)) for (const d of [MAP_FROM, 6700, 50_000]) for (let turn = 0; turn < 6.3; turn += .35) for (let a = 0; a < 6.3; a += .7) for (const off of [.3, .8, 40]) {
    const view = { turn, wide: WIDE, width: w, height: h }, m = perPixel(d, WIDE, h), c = Math.cos(turn), s = Math.sin(turn), say = `${what} at ${d} m, turned ${turn}, ${a}, ${off}`;
    const from = { x: pin.x + Math.cos(a) * off * w * m, z: pin.z + Math.sin(a) * off * w * m }, at = pinInView(from, pin, d, view), again = pinInView(at, pin, d, view);
    const px = (p: { x: number; z: number }) => { const dx = pin.x - p.x, dz = pin.z - p.z; return [(dx * c - dz * s) / m, (dx * s + dz * c) / m]; };
    const was = px(from), is = px(at), room = [w / 2 - PIN_ROOM, h / 2 - PIN_ROOM];
    // Each way it is where it was, or as far out as it may be.
    for (const i of [0, 1]) assert.ok(Math.abs(is[i] - Math.max(-room[i], Math.min(room[i], was[i]))) < 1e-3, `${say}: ${was} to ${is}`);
    assert.ok(Math.hypot(again.x - at.x, again.z - at.z) < 1e-6 * d, 'held once is held');
  }
  assert.deepEqual(pinInView({ x: 1e6, z: 0 }, pin, FLAT, { turn: 0, wide: WIDE, width: 1440, height: 900 }), { x: 1e6, z: 0 }, 'closer than that there is no pin');
});

test('from far up nothing is cut off and roofs do not flicker through each other', () => {
  for (const d of heights(PARK)) {
    const s = standAt(d, LOOK), height = Math.sin(s.incline) * s.eye, { near, far } = clipFrom(height, s.eye);
    // Nothing in the city is higher than 600 m, and the ground at the edge of the view is less than three times as far as its middle.
    assert.ok(near < Math.max(.3, height - 600), `near ${near} from ${height}`);
    assert.ok(far > s.eye * 3, `far ${far} at ${s.eye}`);
    // The step in depth a 32 bit buffer can tell apart there, in meters.
    if (d > 1000) assert.ok((s.eye ** 2 * 6e-8) / near < .35, `${(s.eye ** 2 * 6e-8) / near} m at ${d}`);
  }
  assert.equal(clipFrom(800, 1200).near, .25, 'lower down it is what it was');
  assert.deepEqual([throughClouds(800, 860), throughClouds(950, 860)], [0, 1]);
});

test('the edge of the map tiles that are there is never in the open', () => {
  // A city streams in as whole tiles, all those within `reach` of where the view is. From high up more than that is in the window.
  const reach = 3200, tile = 1900, half = { x0: -900, x1: 900, z0: -900, z1: 900 };
  for (const [w, h] of [WINDOWS.desktop, WINDOWS.phone]) for (const d of [2700, 3300, FLAT, 6600, 12_000]) for (const from of [0, 500, 1400]) {
    const at = clearing({ x: from, z: -from }, null, reach), s = standAt(d, LOOK);
    for (let nx = -1; nx <= 1; nx += .1) for (let ny = -1; ny <= 1; ny += .1) {
      const g = groundUnder(s, nx, ny, WIDE, w / h);
      if (!g) continue;
      // The nearest spot of that tile to the middle: is it one that is there?
      const x = g.x + from, z = g.z - from, ax = Math.floor(x / tile) * tile, az = Math.floor(z / tile) * tile;
      const gone = Math.hypot(Math.max(ax - from, 0, from - ax - tile), Math.max(az + from, 0, -from - az - tile)) >= reach;
      // Past the clearing all is haze, or the flat map.
      if (gone) assert.ok(hazeShare(d) === 1 && Math.hypot(x - at.x, z - at.z) >= at.to, `${d} m, ${x}, ${z}`);
    }
  }
  // A city that is small enough is all in the clearing, however far the view was dragged off it and however little is streamed in.
  for (const b of [EDGE, half]) for (const r of [1300, reach]) for (const x of [0, 900, 1640]) {
    const at = clearing({ x, z: -x }, b, r);
    for (const cx of [b.x0, b.x1]) for (const cz of [b.z0, b.z1]) assert.ok(Math.hypot(cx - at.x, cz - at.z) < at.from, `${r} m, dragged ${x} m`);
    assert.ok(at.to > at.from + 300);
  }
});

test('a wheel, a trackpad and a mouse that counts in lines all zoom', () => {
  assert.ok(wheelZoom({ deltaY: 100 }) > 1.15 && wheelZoom({ deltaY: -100 }) < .87);
  assert.ok(Math.abs(wheelZoom({ deltaY: 3, deltaMode: 1 }) / wheelZoom({ deltaY: 100 }) - 1) < .02);
  assert.ok(wheelZoom({ deltaY: 5, ctrlKey: true }) > wheelZoom({ deltaY: 5 }));
  assert.ok(wheelZoom({ deltaY: 1e6 }) < 1.7, 'one turn is never the whole way');
});

/** What browsers send as `wheel`, as it was recorded: [deltaY, wheelDeltaY], or [deltaX, deltaY, wheelDeltaX, wheelDeltaY]. */
type Told = [number, number] | [number, number, number, number];
const event = (t: Told, at: number, more: Partial<WheelLike> = {}): WheelLike => ({ deltaMode: 0, timeStamp: at, ...(t.length === 2 ? { deltaX: 0, deltaY: t[0], wheelDeltaX: 0, wheelDeltaY: t[1] } : { deltaX: t[0], deltaY: t[1], wheelDeltaX: t[2], wheelDeltaY: t[3] }), ...more });
/** Whose hand each of them is, one after the other, so many ms apart. */
const hands = (all: Told[], more: Partial<WheelLike> = {}, apart = 16, dense = 1) => { let last: Stroke | null = null; return all.map((t, i) => (last = strokeOf(event(t, 1000 + i * apart, more), last, dense)).hand); };
const all = (hand: Stroke['hand'], told: Told[], more: Partial<WheelLike> = {}, apart = 16) => assert.deepEqual(hands(told, more, apart), told.map(() => hand), JSON.stringify([told, more]));
const mac = (px: number[]): Told[] => px.map((d) => [d, d * -3]);

test('two fingers on a trackpad are told from the wheel of a mouse, and one movement never turns into the other', () => {
  // Chromium, Electron and Safari on a Mac: whole pixels, three times that told. The momentum after it is more of the same.
  const flick = [1, 2, 4, 9, 17, 26, 34, 40, 41, 40, 38, 33, 27, 20, 14, 9, 5, 3, 2, 1, 1, 1];
  all('fingers', mac(flick));
  all('fingers', mac(flick.map((d) => -d)));
  all('fingers', flick.map((d): Told => [d, 0, d * -3, 0]));
  all('fingers', flick.map((d): Told => [-d, d * 2, d * 3, d * -6]));
  // Any of it could be the first after a moment in which the page was busy. (Forty pixels are told as a whole click. In the middle of a movement that changes nothing.)
  for (const d of flick) if (d !== 40) all('fingers', mac([d, 40, 80, 120, d]));
  // A Magic Mouse, as recorded for the W3C, is one more trackpad. With Command held it zooms.
  const magic = [-13, -14, -48, -20, -21, -74, -29, -32, -105, -35];
  all('fingers', mac(magic));
  all('mouse', mac(magic), { metaKey: true });
  // Firefox on a Mac, and a trackpad on Windows and on Linux: the pixels themselves, and the first bit of one can be nothing.
  all('fingers', [[.5, -2], [1.5, -5], [6, -18]]);
  all('fingers', [[.8, 0], [1.6, -1], [4.8, -4], [22.4, -22], [60, -60], [120, -120], [36.8, -36]]);
  // The page is busy and hears of a movement in pieces, a third of a second apart: whole clicks and large steps among them are still the same two fingers.
  all('fingers', mac([9, 40, 120, 33, 80, 5]), {}, 330);
  all('fingers', [[8, -8], [60, -60], [120, -120], [36.8, -36]], {}, 330);
  // Page zoom divides both numbers.
  all('fingers', flick.map((d): Told => [d / 1.25, Math.trunc((d * -3) / 1.25)]).filter(([d]) => d !== 40));
});

test('a mouse zooms however its wheel counts: in clicks, in parts of one, in lines or in pages', () => {
  // A clicking wheel on a Mac: a tenth of a line at first, more as it is turned faster. Chromium tells clicks, Safari three times the pixels.
  const tenth = 4.000244140625;
  all('mouse', [[tenth, -120], [tenth, -120], [tenth * 3, -240], [40, -1200]]);
  all('mouse', [[tenth, -12], [tenth * 2, -24], [tenth * 7, -84], [40, -120]]);
  for (const d of [tenth, tenth * 2, tenth * 3, tenth * 7]) all('mouse', [[d, d * -3]]);
  // Mice that count in whole pages of pixels there, as recorded in July 2024.
  all('mouse', [[120, -360], [120, -360]]);
  // Windows, at one, three and five lines a click, and Linux.
  for (const lines of [1, 3, 5]) all('mouse', [[(lines * 100) / 3, -120], [(lines * 100) / 3, -120]]);
  all('mouse', [[120, -120], [-120, 120]]);
  // A wheel that turns without clicks counts in parts of one. (And on a page zoomed to 125%.)
  for (const told of [1, 2, 5, 6, 8, 15, 30, 60]) { all('mouse', [[told / 1.2, -told]]); all('mouse', [[told / 1.2, -told], [told / 2.4, -told / 2], [told / 1.2, -told]]); }
  all('mouse', [[60, -60], [15, -15], [15, -15], [30, -30]]);
  all('mouse', [[80, -96], [96, -96], [3.2001953125, -96]]);
  // Firefox: lines, on a Mac and elsewhere. A page at a time: a setting of Windows.
  all('mouse', [[3, -144], [1, -48], [6, -120]], { deltaMode: 1 });
  all('mouse', [[1, -120]], { deltaMode: 2 });
  // Nothing told beside the pixels: it cannot be known, so it zooms.
  all('mouse', [[100, 0], [5, 0], [53, 0]]);
  // After a moment's rest it is anyone's again.
  assert.deepEqual(hands([[100, -120], [2, -6]], {}, STROKE), ['mouse', 'fingers']);
  assert.deepEqual(hands([[2, -6], [100, -120]], {}, STROKE), ['fingers', 'mouse']);
  assert.deepEqual(hands([[100, -120], [2, -6]], {}, STROKE - 1), ['mouse', 'mouse']);
  assert.deepEqual(hands([[2, -6], [120, -360]], {}, LATELY), ['fingers', 'mouse']);
  assert.ok(Math.abs(wheelPixels({ deltaY: 3, deltaMode: 1 }) - 100) < 5);
});

test('a page that is zoomed divides all that a wheel tells, and it is still the same hand', () => {
  // As Chromium told it on a Mac at 110%, 125% and one step of the menu of the app: the slowest click of a mouse, a whole line of it, and 17, 3 and 26 pixels of a trackpad.
  const zoomed: [number, Told[], Told[]][] = [
    [1.100000023841858, [[3.6365855035654957, -10], [36.36363557547579, -109]], [[15.45454511957721, -46], [2.7272726681606843, -8], [23.63636312405926, -70]]],
    [1.25, [[3.2001953125, -9], [32, -96]], [[13.6, -40], [2.4, -7], [20.8, -62]]],
    [1.095445156097412, [[3.6517064486150135, -10], [36.5148357974418, -109]], [[15.518805213912763, -46], [2.738612684808135, -8]]],
  ];
  for (const [zoom, mouse, pad] of zoomed) for (const dense of [zoom, zoom * 2]) {
    for (const t of mouse) assert.deepEqual(hands([t, t], {}, 16, dense), ['mouse', 'mouse'], `${t} at ${dense}`);
    for (const t of pad) assert.deepEqual(hands([t, t], {}, 16, dense), ['fingers', 'fingers'], `${t} at ${dense}`);
  }
  // On a screen that is dense by itself nothing is divided.
  assert.deepEqual([hands([[4.000244140625, -12]], {}, 16, 2), hands([[120, -360]], {}, 16, 2), hands(mac([1, 5, 40, 9]), {}, 16, 2)].flat(), ['mouse', 'mouse', 'fingers', 'fingers', 'fingers', 'fingers']);
});

test('however slowly two fingers begin, on any screen and at any zoom of the page, they are no mouse', () => {
  // Measured in Chromium: the zoom of a page divides the pixels and what is told beside them, and that is cut to a whole number. How dense the screen is by itself changes neither.
  const tells = (px: number, raw: number, zoom: number): Told => [Math.fround(px / zoom), -Math.trunc(raw / zoom)], ZOOMS = [.5, .67, .75, .8, .9, 1, 1.095445156097412, 1.100000023841858, 1.2, 1.25, 1.5, 1.75, 2, 3], SCALES = [1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 3];
  for (const zoom of ZOOMS) {
    // A Mac: three times the pixels, and a screen with one or two of its own for each.
    for (const scale of [1, 2]) for (let px = 1; px <= 60; px++) if (px % 40) {
      const first = strokeOf(event(tells(px, px * 3, zoom), 1000), null, zoom * scale);
      // (A step that is as long as a whole click, by one of the two readings of a dense screen, can wait for the next one.)
      assert.ok(first.hand === 'fingers' || first.unsure, `${px} px on a Mac, ${zoom} x ${scale}`); if (px < 15) assert.equal(first.hand, 'fingers', `${px} px on a Mac, ${zoom} x ${scale}`);
      assert.equal(strokeOf(event(tells(7, 21, zoom), 1016), first, zoom * scale).hand, 'fingers');
    }
    // Windows and Linux: the pixels themselves. A large first step can be a mouse, until the next small one.
    for (const scale of SCALES) for (let px = 1; px <= 60; px++) {
      const first = strokeOf(event(tells(px, px, zoom), 1000), null, zoom * scale), next = strokeOf(event(tells(5, 5, zoom), 1016), first, zoom * scale);
      if (px / zoom < 15) assert.equal(first.hand, 'fingers', `${px} px, ${zoom} x ${scale}`); else assert.ok(first.unsure, `${px} px, ${zoom} x ${scale}`);
      assert.equal(next.hand, 'fingers', `${px} px and then 5, ${zoom} x ${scale}`);
    }
    // (Should a scale be taken off by cutting twice, that is one less at the most.)
    for (const scale of SCALES) for (let px = 1; px <= 14; px++) assert.equal(strokeOf(event([px, -Math.trunc(Math.trunc(px * scale) / scale)], 1000), null, scale).hand, 'fingers', `${px} px, cut twice at ${scale}`);
    // And the mice stay what they are: a click, a part of one as a fine wheel tells it, and the tenths of a Mac. (Below five pixels of a zoomed page nobody could say.)
    for (const scale of SCALES) for (const n of [120, 240, 60, 40, 30, 15, 8, 3, 1]) if (zoom === 1 || n / 1.2 / zoom > 5) assert.equal(strokeOf(event(tells(n / 1.2, n, zoom), 1000), null, zoom * scale).hand, 'mouse', `${n} of 120 on Windows, ${zoom} x ${scale}`);
    for (const scale of [1, 2]) for (let k = 1; k <= 12; k++) assert.equal(strokeOf(event(tells(k * 4.000244140625, k * 12, zoom), 1000), null, zoom * scale).hand, 'mouse', `${k} tenths on a Mac, ${zoom} x ${scale}`);
    // (A whole line at a time is a whole click. At 200% on a screen that is not dense it cannot be told from one at 100% on one that is.)
    for (const scale of [1, 2]) if (zoom * scale !== 2 || zoom === 1) assert.deepEqual([[40, 120], [40, 120], [80, 240]].reduce<Stroke[]>((all, [px, raw], i) => [...all, strokeOf(event(tells(px, raw, zoom), 1000 + 16 * i), all.at(-1) ?? null, zoom * scale)], []).map((x) => x.hand), ['mouse', 'mouse', 'mouse'], `lines on a Mac, ${zoom} x ${scale}`);
  }
});

test('a quick swipe that could be a mouse at first is two fingers as soon as that can be told', () => {
  // Windows and Linux tell the pixels themselves, and a quick straight swipe begins with a large step.
  assert.deepEqual(hands([[22, -22], [31, -31], [24, -24], [13, -13], [40, -40], [6, -6]]), ['mouse', 'mouse', 'mouse', 'fingers', 'fingers', 'fingers']);
  // A mouse that could not have been anything else stays one, and so does one whose clicks are whole.
  assert.deepEqual(hands([[100, -120], [2, -6], [5, -5]]), ['mouse', 'mouse', 'mouse']);
  assert.deepEqual(hands([[120, -120], [120, -120], [240, -240], [120, -120]]), ['mouse', 'mouse', 'mouse', 'mouse']);
});

test('a pinch on a trackpad is one from its first event to its last', () => {
  const ctrlKey = true, pinch = (by: number[]) => by.map((k): Told => [-100 * Math.log(k), k > 1 ? 120 : -120]);
  all('pinch', pinch([1.004, 1.01, 1.03, 1.08, 1.11, 1.02, .99, .9, .7, .55, .98]), { ctrlKey });
  all('pinch', pinch([1.01, .5, .45, 1.9]), { ctrlKey }, 330);
  // Firefox tells pixels for it as it does for all.
  all('pinch', [[-1.2, 4], [-6.4, 19], [3.2, -10]], { ctrlKey });
  // A wheel turned with Ctrl held is still a wheel. (A very fine one zooms just as far.)
  for (const told of [[100, -120], [120, -120], [4.000244140625, -120], [4.000244140625, -12]] as Told[]) all('mouse', [told, told], { ctrlKey });
  all('mouse', [[3, -120]], { ctrlKey, deltaMode: 1 });
  assert.ok(Math.abs(wheelZoom({ deltaY: 12.5, ctrlKey }) - Math.exp(.125)) < 1e-9);
  // From two fingers to a pinch and back in one touch, and Ctrl pressed while a flick is running out: that goes on as it was.
  let last: Stroke | null = null;
  const next = (t: Told, more = {}) => (last = strokeOf(event(t, (last?.at ?? 0) + 16, more), last)).hand;
  assert.deepEqual([next([4, -12]), next([9, -27]), next([-2.31, 120], { ctrlKey }), next([-4.02, 120], { ctrlKey }), next([3, -9]), next([2, -6], { ctrlKey }), next([1, -3], { ctrlKey })],
    ['fingers', 'fingers', 'pinch', 'pinch', 'fingers', 'fingers', 'fingers']);
});

test('a pinch follows the fingers one to one over the city, and four of them are enough for all of New York', () => {
  // Up to there twice as far apart is twice as close, and the other way around.
  for (const d of [4, 40, 390, 900]) for (const by of [.5, .9, 1.1, 2, 5]) for (const haste of [PAD, GLASS]) assert.ok(Math.abs(pinched(d, by, haste) * by / d - 1) < 1e-9);
  for (const haste of [PAD, GLASS]) for (let d = 30; d < 2e5; d *= 1.31) {
    assert.ok(Math.abs(pinched(d, 1, haste) / d - 1) < 1e-9, 'fingers that hold still hold it still');
    let last = 0;
    for (const by of [2, 1.3, 1.02, 1, .97, .8, .4]) {
      const to = pinched(d, by, haste);
      assert.ok(to > last && to < 5e7 && Number.isFinite(to), 'closer together is always farther out');
      last = to;
      assert.ok(Math.abs(pinched(to, 1 / by, haste) / d - 1) < 1e-9, 'and back is back');
      // In however many events it is told.
      let bits = d;
      for (let i = 0; i < 40; i++) bits = pinched(bits, by ** (1 / 40), haste);
      assert.ok(Math.abs(bits / to - 1) < 1e-9);
      // Never more than so many times what the fingers did.
      assert.ok(Math.abs(Math.log(to / d)) <= haste * Math.abs(Math.log(by)) + 1e-9);
    }
  }
  const pinches = (from: number, to: number, by: number, haste: number) => { let n = 0; for (let d = from; d < to; n++) d = pinched(d, by, haste); return n; };
  // A trackpad: a comfortable pinch is told as some 100 (the fingers end less than half as far apart), a short one as 70.
  const desktop = cityDistance(CITY, WIDE, 1.6), phone = cityDistance(CITY, WIDE, 390 / 844);
  assert.equal(pinches(390, desktop, Math.exp(-1), PAD), 3);
  assert.equal(pinches(390, desktop, Math.exp(-.7), PAD), 4);
  // A phone: from 290 pixels apart to 90.
  assert.equal(pinches(390, phone, 90 / 290, GLASS), 3);
});

test('what two fingers hold is the point between them, and how far apart they are', () => {
  assert.deepEqual(between([{ x: 100, y: 200 }, { x: 400, y: 600 }]), { x: 250, y: 400, apart: 500 });
  // A third one changes nothing, and two that touch are not the whole way in.
  assert.deepEqual(between(new Map([[7, { x: 0, y: 0 }], [3, { x: 30, y: 40 }], [9, { x: 900, y: 900 }]]).values()), { x: 15, y: 20, apart: 50 });
  assert.equal(between([{ x: 5, y: 5 }, { x: 5, y: 5 }]).apart, 24);
});

test('a key is for the map only when it is not for something else', () => {
  const on = (...inside: string[]) => ({ closest: (what: string) => (what.split(', ').some((x) => inside.includes(x)) ? {} : null) }) as unknown as EventTarget;
  const key = (code: string, more = {}) => ({ code, metaKey: false, ctrlKey: false, altKey: false, target: on(), ...more });
  assert.ok(mapKey() && mapKey(key('Digit0')) && mapKey(key('Home')) && mapKey(key('Minus')));
  // The browser's own zoom.
  for (const held of ['metaKey', 'ctrlKey', 'altKey']) assert.ok(!mapKey(key('Digit0', { [held]: true })), held);
  for (const where of ['input', 'textarea', 'select', 'dialog', '[role="dialog"]', '.panel']) assert.ok(!mapKey(key('Digit0', { target: on(where) })), where);
  // Beside the map, with a name in the list just clicked: 0 is still the map's, Home is the list's.
  assert.ok(mapKey(key('Digit0', { target: on('.ow-work') })) && !mapKey(key('Home', { target: on('.ow-work') })));
});

/** The camera as overlook.ts stands it over a spot, 8 m over the ground. */
function cameraAt(at: { x: number; z: number }, distance: number, look: typeof LOOK, w: number, h: number) {
  const s = standAt(distance, look), c = new THREE.PerspectiveCamera(THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(WIDE) / 2) * distance / s.eye)), w / h, 1, 1e5);
  c.position.set(at.x + Math.sin(s.turn) * Math.cos(s.incline) * s.eye, 8 + Math.sin(s.incline) * s.eye, at.z + Math.cos(s.turn) * Math.cos(s.incline) * s.eye);
  c.lookAt(at.x, 8, at.z);
  c.updateMatrixWorld();
  return (p: { x: number; y: number; z: number }) => { const v = new THREE.Vector3(p.x, p.y, p.z).project(c); return { x: (v.x + 1) / 2 * w, y: (1 - v.y) / 2 * h }; };
}

test('where a spot is in the window is where the camera shows it', () => {
  for (const [w, h] of Object.values(WINDOWS)) for (const distance of [60, 340, 620, 2500]) for (const look of [LOOK, { ...LOOK, incline: 1.3, azimuth: 2.1 }]) {
    const see = cameraAt({ x: 40, z: -90 }, distance, look, w, h);
    for (const p of [{ x: 40, y: 0, z: -90 }, { x: 60, y: 30, z: -70 }, { x: 10, y: 12, z: -100 }]) {
      const a = see(p), b = onWindow(standAt(distance, look), { x: p.x - 40, y: p.y, z: p.z + 90 }, WIDE, w, h);
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < .01, `${w} x ${h}, ${distance} m: ${JSON.stringify([a, b])}`);
    }
  }
});

test('the opening view has every one of its buildings in the window, with room for the cards, and from no farther than that takes', () => {
  const room = { left: 128, right: 128, top: 136, bottom: 56 };
  const spots = Array.from({ length: 18 }, (_, i) => { const a = i * 2.4, r = 40 + i * 17; return { x: 90 + Math.cos(a) * r, y: 20 + (i * 37) % 70, z: -60 + Math.sin(a) * r }; });
  const seen = (at: { x: number; z: number; distance: number }, w: number, h: number) => { const see = cameraAt(at, at.distance, LOOK, w, h), all = spots.map(see); return { x0: Math.min(...all.map((p) => p.x)), x1: Math.max(...all.map((p) => p.x)), y0: Math.min(...all.map((p) => p.y)), y1: Math.max(...all.map((p) => p.y)) }; };
  for (const [w, h] of [[1440, 900], [1728, 1080], [2560, 1300]]) {
    const at = takeIn(spots, LOOK, room, { wide: WIDE, width: w, height: h }, 340, 900), b = seen(at, w, h);
    assert.ok(b.x0 >= room.left - 3 && b.x1 <= w - room.right + 3 && b.y0 >= room.top - 3 && b.y1 <= h - room.bottom + 3, `${w} x ${h}: ${JSON.stringify(b)}`);
    // Any closer something would be out of it.
    if (at.distance > 340) { const near = seen({ ...at, distance: at.distance * .94 }, w, h); assert.ok(near.x0 < room.left + 12 || near.x1 > w - room.right - 12 || near.y0 < room.top + 12 || near.y1 > h - room.bottom - 12, `${at.distance}`); }
  }
  // Too much for a small window: the middle of it is in the middle, from as far as it may go.
  const phone = takeIn(spots, LOOK, { left: 70, right: 70, top: 150, bottom: 96 }, { wide: WIDE, width: 390, height: 844 }, 340, 520), b = seen(phone, 390, 844);
  assert.equal(phone.distance, 520);
  assert.ok(Math.abs((b.x0 + b.x1) / 2 - 195) < 30 && Math.abs((b.y0 + b.y1) / 2 - 449) < 40, JSON.stringify(b));
});
