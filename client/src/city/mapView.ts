// How the city map looks from each height: the numbers behind its camera (overlook.ts) and behind the flat map it turns
// into far up (overview.ts); and what a hand does to it and to the map screen (hands.ts, ui/cityMap.ts). Nothing in here
// touches the page or the graphics card.
//
// `distance` is the one zoom of the whole map, in meters, from beside an agent to the whole of New York: how far away a camera
// with the street's own lens would stand. It means the same on the 3D city and on the flat map, so one runs into the other.

/** A city with an edge. World coordinates, meters. */
export interface CityBounds { x0: number; x1: number; z0: number; z1: number }

/** The model lens: up over the city the camera stands this many times farther back and looks through a longer lens. */
export const LENS = 1.9;
/** Up to here the camera keeps the tilt you gave it; from `FLAT` on it looks straight down, as a map does. */
export const TILTED = 1900, FLAT = 3800;
/** Straight down, or as near to it as a camera with an up and a down can look. */
export const STEEP = 1.56;
/** From here everything past what is streamed in of the city lies in haze: the edge of its tiles is never in the open. */
const HAZED = 2700;
/** The 3D city fades into the flat map between these; past `PARK` there is only the map, and the 3D camera waits there. */
export const MAP_FROM = 5000, MAP_BY = 9000, PARK = 15_000;
/** Going out between these the map turns north up: a neighborhood can be read at any angle, the five boroughs cannot. */
const NORTH_FROM = MAP_BY, NORTH_BY = 36_000;
/** Pixels across the map's one picture of zoom 0, which is of the whole world (`TILE` in ui/tilerender.ts). */
const TILE = 256;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (v: number, a: number, b: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** The same in steps of zoom: every doubling counts as much as the last. */
const zoomed = (d: number, a: number, b: number) => smooth(Math.log(Math.max(d, 1)), Math.log(a), Math.log(b));
/** Half the height of the view, for each meter of distance. */
const half = (wide: number) => Math.tan((wide * Math.PI) / 360);

/** 0: seen at your own tilt. 1: straight down. */
export const flatness = (d: number) => zoomed(d, TILTED, FLAT);
/** 0: turned the way you turned it. 1: north up. */
export const northness = (d: number) => zoomed(d, NORTH_FROM, NORTH_BY);
/** How much of the flat map is seen over the 3D city. It waits for its pictures (`ready`) while the city can still fill the view. */
export const mapShare = (d: number, ready: boolean) => Math.max(ready ? zoomed(d, MAP_FROM, MAP_BY) : 0, zoomed(d, MAP_BY, PARK));

/** How much of the flat map is seen around the 3D city: from where both look straight down, so that they fit. */
export const aroundShare = (d: number, ready: boolean) => Math.max(ready ? zoomed(d, FLAT, MAP_FROM) : 0, mapShare(d, ready));
/** How thick the haze is past what is streamed in of the city. In the opening view, and up to where the map ended before, there is none. */
export const hazeShare = (d: number) => zoomed(d, TILTED, HAZED);

/** The part of the 3D city that is seen whole from far up: all of it within `from` meters of a spot, nothing past `to`. */
export interface Clearing { x: number; z: number; from: number; to: number }
/**
 * It lies around `focus`, what the city streams in around, `reach` meters each way. A part of the city small
 * enough to be seen whole (a few blocks) is all in it, wherever the view was dragged.
 */
export function clearing(focus: { x: number; z: number }, b: CityBounds | null, reach: number): Clearing {
  const from = reach * .55, city = b ? Math.hypot(b.x1 - b.x0, b.z1 - b.z0) / 2 + 60 : Infinity;
  if (!b || city > 2000) return { x: focus.x, z: focus.z, from, to: reach };
  const whole = Math.max(from, city), x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2;
  const off = Math.hypot(focus.x - x, focus.z - z), k = off > whole - city ? (whole - city) / off : 1;
  return { x: x + (focus.x - x) * k, z: z + (focus.z - z) * k, from: whole, to: Math.max(reach, whole + reach * .3) };
}

/** As far out as you can zoom: the whole city fits the window. `wide` is the lens in degrees. */
export const cityDistance = (b: CityBounds, wide: number, aspect: number) => Math.max(b.z1 - b.z0, (b.x1 - b.x0) / aspect) / (2 * half(wide));
/**
 * Where the middle of the view may be on the flat map: up to `PARK` anywhere in the city, and from there on ever nearer to the middle of it.
 * From farthest out there is nothing beside the city to see, and it goes no farther to a side than there is more of the city that way.
 */
export function overTheCity(at: { x: number; z: number }, b: CityBounds, d: number, wide: number, aspect: number) {
  const share = zoomed(d, PARK, cityDistance(b, wide, aspect)), seen = d * half(wide);
  const hold = (v: number, lo: number, hi: number, off: number) => { const middle = (lo + hi) / 2, r = (hi - lo) / 2, room = mix(r, Math.max(0, r - off), share); return clamp(v, middle - room, middle + room); };
  return { x: hold(at.x, b.x0, b.x1, seen * aspect), z: hold(at.z, b.z0, b.z1, seen) };
}
/** The zoom of the flat map (ui/tilemap.ts) that shows as much as the camera does from `d`, in a window `height` pixels tall. `world`: how many meters go around the world here. */
export const mapZoom = (world: number, d: number, wide: number, height: number) => Math.log2((world * height) / (TILE * 2 * d * half(wide)));
/** Meters under one pixel in the middle of the view. */
export const perPixel = (d: number, wide: number, height: number) => (2 * d * half(wide)) / Math.max(1, height);
/** For how many frames of `dt` seconds one drawing of the shadows does: so long as a car in town (14 m/s) is not half a pixel away from its own. Every frame near the ground, one in three at most. */
export const shadowsLast = (metersPerPixel: number, dt: number) => Math.min(3, 1 + Math.floor(metersPerPixel / 2 / (14 * Math.max(dt, .004))));

/** How the camera stands when the city opens: looking north-west, high enough to see down into the streets, low enough that the walls and their windows face you. The plan of the city is made for that (earth/downtown.ts). */
export const OPENING = { turn: -0.55, tilt: 0.8 };
/**
 * And while the start screen lies over it (start/): one building so far `right` of the middle of the window, where the words end, and
 * `up`. (Towers stand shoulder to shoulder here: the camera has to stand high enough to look over them.)
 */
export const START = { tilt: .6, far: 640, right: .13, up: .03 };
export interface Look { incline: number; azimuth: number; north: number; ceiling: number }
export interface Stand { distance: number; incline: number; turn: number; eye: number }
/**
 * How the camera stands at a distance. `eye` is how far it really is from the spot it looks at: farther than `distance`
 * with the model lens, which shortens again under the clouds (`ceiling`). Past that it climbs through them.
 */
export function standAt(distance: number, look: Look, ride = 0): Stand {
  const incline = mix(look.incline, STEEP, flatness(distance));
  const long = 1 + (LENS - 1) * (1 - ride) * smooth(distance, 60, 200);
  const sky = (look.ceiling / Math.max(.3, Math.sin(incline))) * .97;
  return { distance, incline, turn: mix(look.azimuth, look.north, northness(distance)), eye: Math.max(distance, Math.min(distance * long, sky)) };
}

/**
 * The ground under a spot in the window (`nx`, `ny` from -1 to 1, up and right), measured from the middle of the view.
 * Null near the horizon, where one pixel is a whole neighborhood.
 */
export function groundUnder(s: Stand, nx: number, ny: number, wide: number, aspect: number): { x: number; z: number } | null {
  const ci = Math.cos(s.incline), si = Math.sin(s.incline), ct = Math.cos(s.turn), st = Math.sin(s.turn);
  const lens = (half(wide) * s.distance) / s.eye;
  const right = nx * lens * aspect, up = ny * lens;
  const dy = -si + ci * up;
  if (dy / Math.hypot(1, right, up) > -.17) return null;
  // The camera looks at a point 8 m over the ground (overlook.ts).
  const far = (si * s.eye + 8) / -dy, back = ci * s.eye - (ci + si * up) * far, side = right * far;
  return { x: ct * side + st * back, z: -st * side + ct * back };
}

/** Where the window shows a spot (meters, from the middle of the view and over its ground), in pixels. */
export function onWindow(s: Stand, spot: { x: number; y: number; z: number }, wide: number, width: number, height: number): { x: number; y: number } {
  const ci = Math.cos(s.incline), si = Math.sin(s.incline), ct = Math.cos(s.turn), st = Math.sin(s.turn), lens = (half(wide) * s.distance) / s.eye;
  // (The camera looks at a point 8 m over the ground.)
  const y = spot.y - 8, back = spot.x * st + spot.z * ct, right = spot.x * ct - spot.z * st, away = s.eye - ci * back - si * y, up = ci * y - si * back;
  return { x: (right / (away * lens * (width / height)) + 1) / 2 * width, y: (1 - up / (away * lens)) / 2 * height };
}
/** The least of the window that is left free around what has to be seen (pixels). */
export interface Room { left: number; right: number; top: number; bottom: number }
/**
 * The nearest view that has all of some spots in the window, with `room` around them: where it looks, and from how far. It is no
 * nearer than `from` and no farther than `to`: from there it has the middle of them in the middle.
 */
export function takeIn(spots: readonly { x: number; y: number; z: number }[], look: Look, room: Room, view: { wide: number; width: number; height: number }, from: number, to: number): { x: number; z: number; distance: number } {
  const { wide, width, height } = view, n = Math.max(1, spots.length), start = { x: spots.reduce((a, p) => a + p.x, 0) / n, z: spots.reduce((a, p) => a + p.z, 0) / n };
  let at = start;
  for (let distance = from; ; distance = Math.min(to, distance * 1.02)) {
    const stand = standAt(distance, look), seen = () => {
      const all = spots.map((p) => onWindow(stand, { x: p.x - at.x, y: p.y, z: p.z - at.z }, wide, width, height));
      return { x0: Math.min(...all.map((p) => p.x)), x1: Math.max(...all.map((p) => p.x)), y0: Math.min(...all.map((p) => p.y)), y1: Math.max(...all.map((p) => p.y)) };
    };
    const ground = (x: number, y: number) => groundUnder(stand, x / width * 2 - 1, 1 - y / height * 2, wide, width / height);
    // The middle of what is seen goes to the middle of what is free: a few steps, for things further away are smaller.
    for (let i = 0; i < 10 && spots.length; i++) {
      const b = seen(), a = ground((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2), c = ground((room.left + width - room.right) / 2, (room.top + height - room.bottom) / 2);
      if (!a || !c) break;
      at = { x: at.x + a.x - c.x, z: at.z + a.z - c.z };
    }
    const b = seen();
    if (distance >= to || b.x0 >= room.left - 1 && b.x1 <= width - room.right + 1 && b.y0 >= room.top - 1 && b.y1 <= height - room.bottom + 1) return { ...at, distance };
  }
}

/**
 * Where the view may be centered. Up to `fit` (the opening view) that is over the city. Farther out it can be anywhere
 * that leaves the city in the window, so it is never lost, and zooming out over any spot and back in ends where it began.
 */
export function keepInView(goal: { x: number; z: number }, b: CityBounds, zoom: number, view: { fit: number; turn: number; wide: number; aspect: number }) {
  const room = Math.max(0, zoom - view.fit) * half(view.wide) * .9, c = Math.cos(view.turn), s = Math.sin(view.turn);
  // A spot of the city (a box along the streets) and the way from there to the middle of the view (a box along the window):
  // each is brought as near as it goes to what the other leaves, until neither moves.
  let x = 0, z = 0, wayX = 0, wayZ = 0;
  for (let i = 0; i < 40; i++) {
    x = clamp(goal.x - wayX, b.x0, b.x1); z = clamp(goal.z - wayZ, b.z0, b.z1);
    const dx = goal.x - x, dz = goal.z - z;
    const across = clamp(dx * c - dz * s, -room * view.aspect, room * view.aspect), down = clamp(dx * s + dz * c, -room, room);
    const nextX = across * c + down * s, nextZ = -across * s + down * c, moved = Math.abs(nextX - wayX) + Math.abs(nextZ - wayZ);
    wayX = nextX; wayZ = nextZ;
    if (moved < 1e-6 * zoom) break;
  }
  return { x: x + wayX, z: z + wayZ };
}

/** How near an edge of the window the city's pin may come, in pixels: from there its name can still lean into the window, whole (overview.ts). */
export const PIN_ROOM = 26;
/**
 * Where the view may be centered with the city's pin in the window, nearest to a spot. The flat map can show the pin from
 * `MAP_FROM`; from `FLAT` on the view begins to make way for it.
 */
export function pinInView(at: { x: number; z: number }, pin: { x: number; z: number }, d: number, view: { turn: number; wide: number; width: number; height: number }) {
  const share = zoomed(d, FLAT, MAP_FROM), m = perPixel(d, view.wide, view.height), c = Math.cos(view.turn), s = Math.sin(view.turn);
  const w = Math.max(0, view.width / 2 - PIN_ROOM) * m, h = Math.max(0, view.height / 2 - PIN_ROOM) * m, dx = at.x - pin.x, dz = at.z - pin.z;
  // How far the pin is past that, across the window and down it: so far the view goes toward it.
  const across = dx * c - dz * s, down = dx * s + dz * c, x = (clamp(across, -w, w) - across) * share, y = (clamp(down, -h, h) - down) * share;
  return { x: at.x + x * c + y * s, z: at.z - x * s + y * c };
}

/** How far the clouds have made way (0..1): they do as the camera, `height` meters over the city, comes up to them. */
export const throughClouds = (height: number, ceiling: number) => smooth(height, ceiling, ceiling + 70);

/**
 * The nearest and the farthest the camera draws. Up over every tower nothing is near it, and the depth it can tell apart
 * goes to the city below instead: left as it is in the street, roofs and roads would flicker through each other.
 */
export const clipFrom = (height: number, eye: number) => ({ near: clamp((height - 860) * .06, .25, 600), far: Math.max(30_000, eye * 4) });

/** The pixels a wheel was turned. Some mice count in lines, or in pages. */
export const wheelPixels = (e: { deltaY: number; deltaMode?: number }) => e.deltaY * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 400 : 1);
/** How much one turn of a wheel zooms (over 1 is out), and with Ctrl held five times as much. */
export const wheelZoom = (e: { deltaY: number; deltaMode?: number; ctrlKey?: boolean }) => Math.exp(clamp(wheelPixels(e) * (e.ctrlKey ? .01 : .002), -.5, .5));

/** What a `wheel` event says about itself. */
export interface WheelLike { deltaX: number; deltaY: number; deltaMode: number; wheelDeltaX?: number; wheelDeltaY?: number; ctrlKey?: boolean; metaKey?: boolean; timeStamp: number }
/** The hand behind it: two fingers that pinch, two fingers that move, or one on the wheel of a mouse. */
export interface Stroke { hand: 'pinch' | 'fingers' | 'mouse'; at: number; /** It could have been two fingers as well. */ unsure?: true }
/** Events closer together than this (ms) are one movement of the hand. (Two fingers, and the momentum after them, come with every frame.) And nobody goes from a trackpad to a mouse in less than `LATELY`. */
export const STROKE = 250, LATELY = 1000;
/** How far something is from a whole number. */
const off = (n: number) => Math.abs(n - Math.round(n));
/** A mouse that clicks tells tenths of a line of 40 on a Mac, the way a Mac writes them: 4.000244140625. */
const tenths = (px: number) => { const n = px * 1638.4; return off(px * 4) > 2e-4 && off(n) < 1e-6 + n * 1e-7; };
/**
 * Whose `wheel` event is this? Browsers do not say, so the numbers have to, and a movement stays what it began as (`last`).
 * A trackpad tells `wheelDelta` as three times its pixels on a Mac, and as the pixels themselves on Windows and Linux. The zoom of the
 * page divides both, and what is told is cut to a whole number after that: so it is never more, and less by one at the most.
 * (Firefox tells three times the pixels everywhere, to the nearest whole number.) A mouse tells more than its pixels on Windows,
 * lines, whole clicks of 120, or tenths of a line on a Mac. What could be both is whoever was here a moment ago (a page that is busy
 * hears of a movement in pieces), or else the mouse: whoever has one cannot pinch.
 * (A Magic Mouse sends exactly what a trackpad does. It moves the map, and zooms with Command held.)
 * `dense`: how many pixels of the screen are one of the page. That says how far the page is zoomed on a Mac, and nothing of the kind on Windows.
 */
export function strokeOf(e: WheelLike, last: Stroke | null, dense = 1): Stroke {
  // (Asked first: Firefox tells lines only to a page that asks for this before the amounts.)
  const lines = e.deltaMode !== 0, at = e.timeStamp, lately = last && at - last.at < LATELY ? last.hand : null, going = last && at - last.at < STROKE ? lately : null;
  const is = Math.abs(e.deltaY || e.deltaX), told = Math.abs((e.deltaY ? e.wheelDeltaY : e.wheelDeltaX) || 0);
  const thrice = told > is * 3 - 1.01 && told < is * 3 + .51, once = told > is - 1.01 && told < is + .01;
  // (A Mac tells three times the pixels for a mouse too. Its screen has one or two pixels for each of the page by itself, and all this is so for twice the pixels as well.)
  const by = dense === 1 || dense === 2 ? 1 : dense, clicks = tenths(is * by), n = Math.round(told * by / 120), whole = n > 0 && Math.abs(told * by - n * 120) < Math.max(1, by);
  // A pinch comes with Ctrl. So does a wheel turned with that key held, and a flick that is still running out when it is pressed.
  if (e.ctrlKey && !(going === 'fingers' && thrice && off(is * by) < 1e-4)) return { hand: lately !== 'pinch' && (lines || clicks || is >= 50) ? 'mouse' : 'pinch', at };
  const plain = !lines && !e.metaKey, could = plain && (thrice ? !clicks : once), sure = thrice ? !whole : is < 15;
  // (What could be either at first is settled by the first event that only two fingers can send: a quick swipe on Windows begins with a large one.)
  if (going && going !== 'pinch' && !(last!.unsure && told && could && sure)) return { ...last!, at };
  // (The first bit of a trackpad can be less than one, and then nothing is told beside it.)
  if (plain && ((e.deltaX && e.deltaY) || (told ? could && (sure || lately === 'fingers') : is < 2))) return { hand: 'fingers', at };
  return { hand: 'mouse', at, ...(told && could ? { unsure: true as const } : {}) };
}

/** How much more than one to one a pinch does very far up: on a trackpad, and on the glass, where the fingers are on the map itself and go farther. */
export const PAD = 4.5, GLASS = 3;
/**
 * How high the view is when the fingers are `by` times as far apart as they were at `d`. One to one for as long as the city is
 * seen at its own tilt. From there it does more with every bit of height, up to `haste` times as much: the whole city would be
 * five pinches away. Fingers that go back bring the same view back, in however many events they are told.
 */
export function pinched(d: number, by: number, haste: number) {
  // The way of the fingers and the way of the view, both in logarithms from there: straight, a bend as long as one good pinch, and straight again.
  const more = haste - 1, up = Math.log(d / TILTED);
  const fingers = (up <= 0 ? up : up < 1 + more / 2 ? (Math.sqrt(1 + 2 * more * up) - 1) / more : (up + more / 2) / haste) - Math.log(by);
  return TILTED * Math.exp(fingers <= 0 ? fingers : fingers < 1 ? fingers + (more * fingers * fingers) / 2 : haste * fingers - more / 2);
}
/** The first two fingers on the glass: the point between them, and how far apart they are. (Closer together than 24 pixels they are as good as one.) */
export function between(fingers: Iterable<{ x: number; y: number }>) {
  const [a, b] = fingers;
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, apart: Math.max(24, Math.hypot(a.x - b.x, a.y - b.y)) };
}

/**
 * Whether a key press is meant for the map. Not with Command, Ctrl or Alt held (0, + and - are the browser's own zoom then),
 * not in a dialog or a field, and Home not in a list, which it scrolls to the top.
 */
export function mapKey(e?: Pick<KeyboardEvent, 'code' | 'metaKey' | 'ctrlKey' | 'altKey' | 'target'>) {
  if (!e) return true;
  if (e.metaKey || e.ctrlKey || e.altKey) return false;
  const at = e.target as Element | null;
  if (typeof at?.closest !== 'function') return true;
  if (at.closest('input, textarea, select, dialog, [contenteditable]:not([contenteditable="false"]), [role="dialog"], .panel')) return false;
  return e.code !== 'Home' || !at.closest('.ow-work, .city-view-roster, [role="menu"]');
}
