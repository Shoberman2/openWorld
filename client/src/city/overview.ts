// The city map from very far up. Past a few kilometers the 3D city is a speck in a haze, so the view goes on as a flat
// map of the same ground: the same spot in the middle, the same scale, the same turn. It comes in around the city first,
// where the 3D ground ends, and then over it. It is drawn from the tiles the small map and the map screen use, and only
// ever as many as fill the window, however far out the view goes. Farthest out it is all five boroughs.
import type { Box, TileMap } from '../ui/tilemap.ts';
import { FLAT, MAP_FROM, aroundShare, mapShare, mapZoom, overTheCity, perPixel, smooth, type CityBounds, type Clearing } from './mapView.ts';

/** From here the map gets its pictures, so they are there when it fades in. */
const AHEAD = 2400;
/** Where no picture has come yet: the open sea of the pictures, by day. */
const SEA = 'rgb(18, 32, 58)';
/** The pin: how far its name stands from the spot (overlook.css), and how near an edge of the window the name may come. */
const NAME_OFF = 12, NAME_ROOM = 10;

export interface OverviewHooks {
  toGeo(x: number, z: number): { lat: number; lon: number };
  /** All of New York, in the coordinates of the 3D city. */
  city(): CityBounds;
  /** How many of its meters go around the world. */
  world(): number;
  /** 0 by day, 1 at night: the map is as dark as the city was. */
  night(): number;
  /** The map screen is open over it, with the same tiles: leave them to it. */
  covered(): boolean;
  /** What else is on the screen: no name on the map is written under it. */
  taken?(): Box[];
}
/** What the view shows: where its middle is, how far out it is, how it is turned, its lens, and the part of the 3D city that is there to see. */
export interface OverviewFrame { x: number; z: number; distance: number; turn: number; wide: number; clearing: Clearing }
interface Start { x: number; z: number; name: string }

export class CityOverview {
  /** How much of it is seen over the city (0..1). At 1 the 3D city under it is out of sight. */
  shown = 0;
  /** How much of it is seen around the city: that much or more. */
  around = 0;
  private readonly canvas: HTMLCanvasElement;
  private readonly pin: HTMLElement;
  /** Where the pin is in the window, and where its name is from there. */
  private spot = { x: 0, y: 0 };
  private name = { wide: 0, high: 0, lean: 0, under: false };
  /** All of a view was here once: it can be seen. */
  private ready = false;
  private done = false;
  private drawn = '';
  /** What had come from the tiles when it was last drawn, and when to look again in any case (a tile that failed is asked for again). */
  private news = -1;
  private again = 0;

  constructor(game: HTMLCanvasElement, private map: TileMap, private hooks: OverviewHooks) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'city-overview';
    this.canvas.setAttribute('aria-hidden', 'true');
    this.canvas.style.display = 'none';
    game.after(this.canvas);
    // Where your part of the city is, once it is too small to see. The map reads its own pointers, so a click on it is found by `onPin`.
    this.pin = document.createElement('div');
    this.pin.className = 'city-pin';
    this.pin.hidden = true;
    document.getElementById('labels')!.append(this.pin);
  }

  get city() { return this.hooks.city(); }

  /** What is in the middle of the window when the view is over a spot: that spot, or as near to it as the ends of the city let the view come. */
  framed(at: { x: number; z: number }, distance: number, wide: number) {
    return overTheCity(at, this.hooks.city(), distance, wide, window.innerWidth / Math.max(1, window.innerHeight));
  }

  update(dt: number, view: OverviewFrame, start: Start) {
    const d = view.distance;
    if (d < AHEAD) { if (this.shown || this.around || this.drawn) this.hide(); return; }
    const near = 1 - Math.exp(-dt * 10);
    const toward = (now: number, want: number) => (Math.abs(want - now) < .004 ? want : now + (want - now) * near);
    // However fast the view goes: on the way out it is there when the 3D city no longer fills the view, and on the way
    // down it is gone before the camera tilts again.
    this.shown = Math.min(Math.max(toward(this.shown, mapShare(d, this.ready)), mapShare(d, false)), smooth(d, FLAT, MAP_FROM + 1));
    this.around = Math.max(this.shown, Math.min(toward(this.around, aroundShare(d, this.ready)), smooth(d, FLAT, FLAT * 1.1)));
    const seen = this.around > 0;
    this.canvas.style.display = seen ? '' : 'none';
    this.canvas.style.opacity = String(this.around);
    this.draw(view, start, seen);
  }

  private draw(view: OverviewFrame, start: Start, seen: boolean) {
    const w = window.innerWidth, h = window.innerHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
    const scale = perPixel(view.distance, view.wide, h);
    const middle = this.framed(view, view.distance, view.wide);
    const cos = Math.cos(view.turn), sin = Math.sin(view.turn);
    const onScreen = (p: { x: number; z: number }) => { const dx = p.x - middle.x, dz = p.z - middle.z; return { x: w / 2 + (dx * cos - dz * sin) / scale, y: h / 2 + (dx * sin + dz * cos) / scale }; };
    this.placePin(onScreen(start), start.name, w);

    // Around the city first: a soft-edged hole is left over what the 3D city shows whole.
    const hole = view.clearing, over = this.around ? this.shown / this.around : 1, at = onScreen(hole);
    const mask = !seen || over > .996 ? '' : `radial-gradient(circle at ${at.x.toFixed(1)}px ${at.y.toFixed(1)}px, rgba(0, 0, 0, ${over.toFixed(3)}) ${(hole.from / scale).toFixed(1)}px, #000 ${(hole.to / scale).toFixed(1)}px)`;
    if (this.canvas.style.maskImage !== mask) this.canvas.style.maskImage = this.canvas.style.webkitMaskImage = mask;

    if (this.hooks.covered()) return;
    const night = Math.round(this.hooks.night() * 20) / 20, taken = [...(this.hooks.taken?.() ?? []), ...this.pinBoxes()];
    // Drawn again when it moved by a part of a pixel, or when more of it has come.
    const key = [Math.round((middle.x / scale) * 4), Math.round((middle.z / scale) * 4), Math.log2(view.distance).toFixed(3), view.turn.toFixed(4), night, w, h, dpr, seen,
      ...taken.map((b) => [b.x0, b.y0, b.x1, b.y1].map((n) => Math.round(n / 4)).join(' '))].join();
    const now = performance.now();
    if (key === this.drawn && this.news === this.map.news && (this.done || now < this.again)) return;
    const width = Math.round(w * dpr), height = Math.round(h * dpr);
    if (seen && (this.canvas.width !== width || this.canvas.height !== height)) { this.canvas.width = width; this.canvas.height = height; }
    // Out of sight it only asks for its pictures.
    const g = seen ? this.canvas.getContext('2d') : null;
    this.news = this.map.news;
    const { whole, moving } = this.map.drawFar(g, {
      ...this.hooks.toGeo(middle.x, middle.z), zoom: mapZoom(this.hooks.world(), view.distance, view.wide, h), rotation: -view.turn, dpr, width, height, ground: SEA,
      light: night ? `rgb(${255 - 160 * night}, ${255 - 145 * night}, ${255 - 90 * night})` : undefined,
      // (The pin says its own name already.)
      named: (l) => l.name.toLowerCase() !== start.name.toLowerCase(), taken,
    });
    this.drawn = key;
    this.done = whole && !moving;
    this.again = moving ? 0 : now + 1000;
    this.ready ||= whole;
  }

  /** The dot is on the spot itself. Its name stands over it, and by an edge of the window leans or hangs so that it can be read. */
  private placePin(at: { x: number; y: number }, name: string, w: number) {
    this.spot = at;
    const hidden = this.shown <= .5, n = this.name;
    if (this.pin.textContent !== name) { this.pin.textContent = name; n.wide = 0; }
    if (this.pin.hidden !== hidden) this.pin.hidden = hidden;
    if (hidden) return;
    if (!n.wide) { n.wide = this.pin.offsetWidth; n.high = this.pin.offsetHeight; }
    const half = n.wide / 2, room = Math.max(0, half - 16);
    n.lean = Math.max(-room, Math.min(room, Math.max(half + NAME_ROOM, Math.min(w - half - NAME_ROOM, at.x)) - at.x));
    n.under = at.y < NAME_OFF + n.high + NAME_ROOM;
    this.pin.style.left = `${at.x.toFixed(1)}px`;
    this.pin.style.top = `${at.y.toFixed(1)}px`;
    this.pin.style.setProperty('--lean', `${n.lean.toFixed(1)}px`);
    this.pin.classList.toggle('under', n.under);
  }
  /** What the pin takes of the window: its name and its dot. */
  private pinBoxes(): Box[] {
    if (this.pin.hidden) return [];
    const { x, y } = this.spot, n = this.name, x0 = x + n.lean - n.wide / 2, y0 = n.under ? y + NAME_OFF : y - NAME_OFF - n.high;
    return [{ x0: x0 - 4, y0: y0 - 4, x1: x0 + n.wide + 4, y1: y0 + n.high + 4 }, { x0: x - 14, y0: y - 14, x1: x + 14, y1: y + 14 }];
  }

  /** Is this spot in the window on the name of the pin, or on the dot beside it? */
  onPin(clientX: number, clientY: number) {
    if (this.pin.hidden) return false;
    if (Math.hypot(clientX - this.spot.x, clientY - this.spot.y) <= 22) return true;
    const b = this.pin.getBoundingClientRect(), dot = 24;
    return clientX >= b.left - 8 && clientX <= b.right + 8 && clientY >= b.top - (this.name.under ? dot : 8) && clientY <= b.bottom + (this.name.under ? 8 : dot);
  }

  hide() {
    this.shown = this.around = 0;
    this.ready = this.done = false;
    this.drawn = '';
    this.canvas.style.display = 'none';
    this.canvas.style.maskImage = this.canvas.style.webkitMaskImage = '';
    this.pin.hidden = true;
  }
}
