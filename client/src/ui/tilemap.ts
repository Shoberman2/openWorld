// A small slippy-map renderer for OpenMapTiles vector tiles (and Sentinel-2 imagery), drawn to a 2D
// canvas in a light "Apple Maps" style. A worker fetches, parses and rasterizes tiles into bitmaps;
// each frame just composites them (rotated for the minimap) and places labels on top.
import { inNewYork } from '../../../shared/nyc.ts';
import { mercY, WORLD } from '../earth/frame.ts';
import { C, DATA_MAX, TILE, type Label } from './tilerender.ts';
import type { TileReq, TileRes } from './tilemap.worker.ts';

export type MapStyle = 'map' | 'satellite';

const SAT_MAX = 15;
const MAX_INFLIGHT = 6;
const MAX_SAT = 6;
/** At most this many of the sharpest pictures for the map seen from far up (`drawFar`): on a very wide window they are one step coarser. */
const SHARP = 110;
/** How long a picture takes to come in on it, in ms. */
const COMING = 220;

/** Global mercator coordinates in 0..1 (u east, v south). */
function uv(lat: number, lon: number) {
  return { u: (lon + 180) / 360, v: (WORLD / 2 - mercY(lat)) / WORLD };
}
function latLonOf(u: number, v: number) {
  const lon = u * 360 - 180;
  const my = WORLD / 2 - v * WORLD;
  return { lat: (2 * Math.atan(Math.exp(my / 6378137)) - Math.PI / 2) * 180 / Math.PI, lon };
}
const wrapDu = (d: number) => d - Math.round(d);

/** The five boroughs, each named where there is room for it. */
const BOROUGHS: Label[] = ([['Manhattan', 40.825, -73.95], ['Brooklyn', 40.645, -73.948], ['Queens', 40.712, -73.805], ['The Bronx', 40.858, -73.85], ['Staten Island', 40.58, -74.135]] as const)
  .map(([name, lat, lon]) => ({ name, ...uv(lat, lon), rank: -10, kind: 'place', cls: 'borough', minZ: 8, maxZ: 13.5 }));

export interface Box { x0: number; y0: number; x1: number; y1: number }
/** The map as it is seen from far up over the city (city/overview.ts). */
export interface FarView {
  /** What is in the middle of the picture, and how large (as `draw` has them). */
  lat: number; lon: number; zoom: number; rotation: number; dpr: number;
  /** The size of the picture, in canvas pixels. */
  width: number; height: number;
  /** The color where no picture has come yet. */
  ground: string;
  /** The color of the light on it (not on its names). */
  light?: string;
  /** Is this a name to write on it? */
  named?(l: Label): boolean;
  /** Parts of the picture no name goes in, in CSS pixels. */
  taken?: Box[];
}
/** One picture of a level: which it is, and where it goes, from the middle of the view. */
interface Piece { tx: number; ty: number; x: number; y: number }

class LRU<V> {
  private m = new Map<string, V>();
  constructor(private cap: number, private onEvict?: (v: V) => void) {}
  get(k: string) { const v = this.m.get(k); if (v !== undefined) { this.m.delete(k); this.m.set(k, v); } return v; }
  peek(k: string) { return this.m.get(k); }
  has(k: string) { return this.m.has(k); }
  set(k: string, v: V) {
    this.m.delete(k); this.m.set(k, v);
    while (this.m.size > this.cap) { const [ok, ov] = this.m.entries().next().value!; this.m.delete(ok); this.onEvict?.(ov); }
  }
}


export class TileMap {
  style: MapStyle;
  /** Draw place/water labels (the minimap turns these off). */
  labels = true;
  /** Labels per data tile (dz/x/y), sent by the worker with the first style tile it renders from it. */
  private data = new LRU<{ labels: Label[] }>(160);
  private rendered = new LRU<ImageBitmap>(160, (b) => b.close());
  private sat = new LRU<ImageBitmap | null>(160, (b) => b?.close());
  private satLoading = new Map<string, AbortController>();
  private satWanted: string[] = []; // satellite pictures asked for this frame
  private failed = new Map<string, number>();
  private worker: Worker | null = null;
  private inflight = new Map<string, number>(); // style key -> request id
  private byId = new Map<number, string>();
  private wanted: string[] = []; // style keys requested this frame, most important first
  private nextId = 1;
  private dirtyFlag = false;
  /** Goes up with every picture and every tile's names that arrive. */
  news = 0;
  /** When a satellite picture came in. */
  private cameIn = new WeakMap<object, number>();
  private layer: HTMLCanvasElement | null = null;
  private veil: HTMLCanvasElement | null = null;

  constructor(opts: { style?: MapStyle } = {}) {
    this.style = opts.style ?? 'map';
  }

  project(lat: number, lon: number, centerLat: number, centerLon: number, zoom: number) {
    const a = uv(lat, lon), c = uv(centerLat, centerLon);
    const s = TILE * 2 ** zoom;
    return { x: wrapDu(a.u - c.u) * s, y: (a.v - c.v) * s };
  }

  unproject(dx: number, dy: number, centerLat: number, centerLon: number, zoom: number) {
    const c = uv(centerLat, centerLon);
    const s = TILE * 2 ** zoom;
    let u = c.u + dx / s;
    u -= Math.floor(u);
    const v = Math.min(0.9999, Math.max(0.0001, c.v + dy / s));
    return latLonOf(u, v);
  }

  /** Nearest named place to a spot (for naming a dropped pin), from tiles already loaded. */
  nearestName(lat: number, lon: number, zoom: number): string | null {
    const c = uv(lat, lon);
    const dz = Math.max(0, Math.min(DATA_MAX, Math.round(zoom)));
    const n = 2 ** dz;
    let best: Label | null = null, bd = Infinity;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const t = this.data.peek(`${dz}/${(((Math.floor(c.u * n) + dx) % n) + n) % n}/${Math.floor(c.v * n) + dy}`);
      // (What it is called goes by what is in the city: across the river is another place.)
      for (const l of [...BOROUGHS, ...(t?.labels ?? [])]) {
        if (l.kind !== 'place' && l.kind !== 'peak' || !inNewYork(latLonOf(l.u, l.v))) continue;
        const d = Math.hypot(wrapDu(l.u - c.u), l.v - c.v);
        if (d < bd) { bd = d; best = l; }
      }
    }
    // Within ~6 tiles' worth of the spot at this zoom.
    return best && bd * n < 3 ? best.name : null;
  }

  // -------------------------------------------------------------- loading

  private ensureWorker() {
    if (this.worker) return this.worker;
    const w = new Worker(new URL('./tilemap.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<TileRes>) => {
      const r = e.data;
      const key = this.byId.get(r.id);
      this.byId.delete(r.id);
      if (!key) { r.bitmap?.close(); return; }
      this.inflight.delete(key);
      if (r.labels) this.data.set(r.dataKey, { labels: r.labels });
      if (r.bitmap) this.rendered.set(key, r.bitmap);
      else if (r.error) this.failed.set(key, Date.now() + 15000);
      this.dirtyFlag = true;
      this.news++;
      this.pump();
    };
    this.worker = w;
    return w;
  }

  /** Send the most-wanted missing tiles to the worker, a few at a time. */
  private pump() {
    const w = this.ensureWorker();
    for (const key of this.wanted) {
      if (this.inflight.size >= MAX_INFLIGHT) break;
      if (this.inflight.has(key) || this.rendered.has(key) || (this.failed.get(key) ?? 0) > Date.now()) continue;
      if (key.endsWith('@0') && this.data.has(key.slice(0, -2))) continue;
      const [zxy, pxs] = key.split('@');
      const [sz, x, y] = zxy.split('/').map(Number);
      const id = this.nextId++;
      this.inflight.set(key, id);
      this.byId.set(id, key);
      w.postMessage({ id, sz, x, y, dz: Math.min(sz, DATA_MAX), px: Number(pxs) } satisfies TileReq);
    }
  }

  /** True once since the last call if new tiles arrived (lets callers skip redundant redraws). */
  takeDirty() { const d = this.dirtyFlag; this.dirtyFlag = false; return d; }

  /** A satellite picture if it is here; otherwise it is asked for this frame (see pumpSat) and undefined comes back. */
  private loadSat(z: number, x: number, y: number) {
    const key = `${z}/${x}/${y}`;
    if (this.sat.has(key)) return this.sat.get(key) ?? null;
    this.satWanted.push(key);
    return undefined;
  }

  /**
   * Fetch the satellite pictures this frame asked for: coarse ones first (one covers a whole screen, so there is
   * always something to show), then nearest the middle. Pictures nobody wants any more (you zoomed or moved on)
   * are dropped, so a fast zoom never waits behind the levels it passed through.
   */
  private pumpSat(cu: number, cv: number) {
    const want = new Set(this.satWanted);
    for (const [key, stop] of this.satLoading) if (!want.has(key)) { stop.abort(); this.satLoading.delete(key); }
    const rank = (k: string) => { const [z, x, y] = k.split('/').map(Number), n = 2 ** z; return z * 4 + Math.hypot(wrapDu((x + 0.5) / n - cu), (y + 0.5) / n - cv) * n * 0.05; };
    const list = [...want].filter((k) => !this.satLoading.has(k) && (this.failed.get(`s${k}`) ?? 0) < Date.now()).sort((a, b) => rank(a) - rank(b));
    for (const key of list) {
      if (this.satLoading.size >= MAX_SAT) break;
      const stop = new AbortController();
      this.satLoading.set(key, stop);
      fetch(`/api/tiles/sat/${key}`, { signal: stop.signal })
        .then(async (res) => {
          if (res.status === 204) { this.sat.set(key, null); return; }
          if (!res.ok) throw new Error(String(res.status));
          const picture = await createImageBitmap(await res.blob());
          this.cameIn.set(picture, performance.now());
          this.sat.set(key, picture);
        })
        .catch(() => { if (!stop.signal.aborted) this.failed.set(`s${key}`, Date.now() + 15000); })
        .finally(() => { if (this.satLoading.get(key) === stop) this.satLoading.delete(key); this.dirtyFlag = true; this.news++; });
    }
  }

  /** Rendered style tile at zoom sz (data from min(sz, 14)). undefined = not ready yet. */
  private styleTile(sz: number, x: number, y: number, px: number): ImageBitmap | undefined {
    const key = `${sz}/${x}/${y}@${px}`;
    const hit = this.rendered.get(key);
    if (!hit) this.wanted.push(key);
    return hit;
  }

  // -------------------------------------------------------------- drawing

  /**
   * Draw the map with (centerLat, centerLon) at canvas pixel (cx, cy) — canvas pixels, i.e. already
   * multiplied by dpr — at fractional `zoom`. `rotation` is the heading (radians, clockwise from north)
   * that should point up; 0 = north up. Returns false while tiles are still loading.
   */
  draw(g: CanvasRenderingContext2D, centerLat: number, centerLon: number, zoom: number, cx: number, cy: number, rotation = 0, dpr = 1): boolean {
    this.wanted.length = 0;
    this.satWanted.length = 0;
    const W = g.canvas.width, H = g.canvas.height;
    const sat = this.style === 'satellite';
    const sz = Math.max(0, Math.min(sat ? SAT_MAX : 19, Math.round(zoom)));
    const n = 2 ** sz;
    const scale = 2 ** (zoom - sz) * dpr; // CSS px per style-tile px, in canvas px
    const tilePx = TILE * scale;
    const px = Math.min(512, Math.max(256, Math.ceil(TILE * scale / 128) * 128));
    const c = uv(centerLat, centerLon);
    const fx = c.u * n, fy = c.v * n; // center in tile units at sz
    const radius = Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy)) / tilePx + 1;
    let complete = true;

    g.save();
    g.fillStyle = sat ? '#20303a' : C.land;
    g.fillRect(0, 0, W, H);
    g.translate(cx, cy);
    g.rotate(-rotation);
    g.imageSmoothingEnabled = true;
    for (let ty = Math.floor(fy - radius); ty <= Math.floor(fy + radius); ty++) {
      if (ty < 0 || ty >= n) continue;
      for (let txr = Math.floor(fx - radius); txr <= Math.floor(fx + radius); txr++) {
        const tx = ((txr % n) + n) % n;
        const x0 = (txr - fx) * tilePx, y0 = (ty - fy) * tilePx;
        // Skip tiles outside the circle that covers the canvas.
        const mx = x0 + tilePx / 2, my = y0 + tilePx / 2;
        if (Math.hypot(mx, my) > (radius - 0.3) * tilePx + tilePx) continue;
        const ok = sat ? this.drawSat(g, sz, tx, ty, x0, y0, tilePx) : this.drawVec(g, sz, tx, ty, x0, y0, tilePx, px);
        if (!ok) complete = false;
      }
    }
    g.restore();

    if (this.labels) this.drawLabels(g, c.u, c.v, zoom, cx, cy, rotation, dpr, sat);
    // Nearest tiles first.
    const order = (k: string) => { const [zxy] = k.split('@'); const [, x, y] = zxy.split('/').map(Number); return Math.hypot(x + 0.5 - fx, y + 0.5 - fy); };
    this.wanted.sort((a, b) => order(a) - order(b));
    this.pump();
    if (sat) this.pumpSat(c.u, c.v);
    return complete;
  }

  private drawVec(g: CanvasRenderingContext2D, sz: number, tx: number, ty: number, x0: number, y0: number, tilePx: number, px: number) {
    const t = this.styleTile(sz, tx, ty, px);
    const pad = 0.6;
    if (t) { g.drawImage(t, x0 - pad / 2, y0 - pad / 2, tilePx + pad, tilePx + pad); return true; }
    // Fall back to any rendered ancestor (or descendant-less blank).
    for (let up = 1; up <= 6 && sz - up >= 0; up++) {
      const f = 2 ** up;
      const ax = Math.floor(tx / f), ay = Math.floor(ty / f);
      let anc: ImageBitmap | undefined;
      for (const p of [512, 384, 256]) { anc = this.rendered.peek(`${sz - up}/${ax}/${ay}@${p}`); if (anc) break; }
      if (!anc) continue;
      const s = anc.width / f;
      g.drawImage(anc, (tx - ax * f) * s, (ty - ay * f) * s, s, s, x0 - pad / 2, y0 - pad / 2, tilePx + pad, tilePx + pad);
      return false;
    }
    return false;
  }

  private drawSat(g: CanvasRenderingContext2D, sz: number, tx: number, ty: number, x0: number, y0: number, tilePx: number) {
    const pad = 0.6;
    const b = this.loadSat(sz, tx, ty);
    if (b) { g.drawImage(b, x0 - pad / 2, y0 - pad / 2, tilePx + pad, tilePx + pad); return true; }
    if (b === null) { g.fillStyle = '#1d4f78'; g.fillRect(x0, y0, tilePx, tilePx); return true; }
    for (let up = 1; up <= 6 && sz - up >= 0; up++) {
      const f = 2 ** up;
      const ax = Math.floor(tx / f), ay = Math.floor(ty / f);
      const anc = this.sat.peek(`${sz - up}/${ax}/${ay}`);
      if (!anc) continue;
      const s = anc.width / f;
      g.drawImage(anc, (tx - ax * f) * s, (ty - ay * f) * s, s, s, x0 - pad / 2, y0 - pad / 2, tilePx + pad, tilePx + pad);
      return false;
    }
    // Nothing to show here yet: ask for the coarse picture over it too. It arrives first and covers the gap.
    const up = Math.min(4, sz), f = 2 ** up;
    if (up && !this.sat.has(`${sz - up}/${Math.floor(tx / f)}/${Math.floor(ty / f)}`)) this.satWanted.push(`${sz - up}/${Math.floor(tx / f)}/${Math.floor(ty / f)}`);
    return false;
  }

  private drawLabels(g: CanvasRenderingContext2D, cu: number, cv: number, zoom: number, cx: number, cy: number, rotation: number, dpr: number, sat: boolean) {
    const dz = Math.max(0, Math.min(DATA_MAX, Math.round(zoom)));
    const n = 2 ** dz;
    const W = g.canvas.width, H = g.canvas.height;
    const s = TILE * 2 ** zoom * dpr;
    const span = Math.ceil(Math.hypot(W, H) / 2 / (TILE * 2 ** (zoom - dz) * dpr)) + 1;
    const seen = new Set<string>();
    const list: { l: Label; x: number; y: number }[] = [];
    const cos = Math.cos(-rotation), sin = Math.sin(-rotation);
    const add = (labels: readonly Label[]) => {
      for (const l of labels) {
        if (zoom < l.minZ || zoom >= l.maxZ) continue;
        const k = `${l.name}|${l.kind}`;
        if (seen.has(k)) continue;
        const rx = wrapDu(l.u - cu) * s, ry = (l.v - cv) * s;
        const x = cx + rx * cos - ry * sin, y = cy + rx * sin + ry * cos;
        if (x < -100 || y < -40 || x > W + 100 || y > H + 40) continue;
        seen.add(k);
        list.push({ l, x, y });
      }
    };
    add(BOROUGHS);
    for (let dy = -span; dy <= span; dy++) for (let dx = -span; dx <= span; dx++) {
      const ty = Math.floor(cv * n) + dy;
      if (ty < 0 || ty >= n) continue;
      const tx = (((Math.floor(cu * n) + dx) % n) + n) % n;
      const t = this.data.peek(`${dz}/${tx}/${ty}`);
      if (!t) { if (sat && Math.abs(dx) <= span - 1 && Math.abs(dy) <= span - 1) this.wanted.push(`${dz}/${tx}/${ty}@0`); continue; }
      add(t.labels);
    }
    list.sort((a, b) => a.l.rank - b.l.rank);
    const boxes: number[][] = [];
    g.save();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    for (const { l, x, y } of list) {
      const { weight, size: css } = lettering(l), size = css * dpr, text = l.name;
      g.font = `${weight} ${size}px Geist, -apple-system, sans-serif`;
      const w = g.measureText(text).width;
      const box = [x - w / 2 - 4 * dpr, y - size / 2 - 3 * dpr, x + w / 2 + 4 * dpr, y + size / 2 + 3 * dpr];
      if (boxes.some((b) => box[0] < b[2] && b[0] < box[2] && box[1] < b[3] && b[1] < box[3])) continue;
      boxes.push(box);
      if (sat) {
        g.shadowColor = 'rgba(0,0,0,0.85)'; g.shadowBlur = 4 * dpr;
        g.fillStyle = l.kind === 'water' ? '#cfe8ff' : '#ffffff';
        g.fillText(text, x, y);
        g.shadowBlur = 0;
      } else {
        g.strokeStyle = C.labelHalo; g.lineWidth = 3 * dpr;
        g.strokeText(text, x, y);
        g.fillStyle = l.kind === 'water' ? '#4a86b8' : l.kind === 'peak' ? '#6b5b45' : (l.cls === 'suburb' || l.cls === 'neighbourhood' || l.cls === 'quarter') ? '#7b7470' : C.label;
        g.fillText(text, x, y);
      }
      if (boxes.length > 60) break;
    }
    g.restore();
  }

  // -------------------------------------------------------------- from far up

  /**
   * The satellite map for the city seen from far up. Pictures that are not here yet leave no holes and no edges: a
   * coarser one lies under them, and the sharper ones come in softly around those that are there.
   *
   * With no canvas it only asks for what the view needs. Returns whether all of the picture is here (`whole`), and
   * whether something on it is still coming in, so that it has to be drawn again (`moving`).
   */
  drawFar(g: CanvasRenderingContext2D | null, v: FarView): { whole: boolean; moving: boolean } {
    this.wanted.length = 0;
    this.satWanted.length = 0;
    const c = uv(v.lat, v.lon), around = TILE * 2 ** v.zoom * v.dpr;
    let sharp = Math.max(0, Math.min(SAT_MAX, Math.round(v.zoom)));
    while (sharp > 0 && this.pieces(v, c.u, c.v, sharp).length > SHARP) sharp--;
    // From coarse to sharp. Asked for are the sharp level and every third one under it: those are the same few pictures
    // at every height, so they are here before they are needed. The rest is what earlier views left (one closer, too).
    const now = performance.now(), order = [...Array(sharp).keys(), ...(sharp < SAT_MAX ? [sharp + 1] : []), sharp];
    let whole = true, moving = false;
    const levels = order.map((z) => {
      const ask = z === sharp || (z % 3 === 0 && z <= sharp - 2), pieces = this.pieces(v, c.u, c.v, z);
      const pictures = pieces.map((p) => (ask ? this.loadSat(z, p.tx, p.ty) : this.sat.peek(`${z}/${p.tx}/${p.ty}`)));
      // How much of each has come in. (Null: there is no picture of that spot, only sea. The coarser one under it shows that.)
      const here = pictures.map((b) => (b ? Math.min(1, (now - (this.cameIn.get(b) ?? 0)) / COMING) : 0));
      if (z === sharp && pictures.includes(undefined)) whole = false;
      return { z, pieces, pictures, here, full: here.every((h) => h === 1) };
    });
    // Nothing under a level that is all here can be seen.
    const shown = levels.slice(levels.reduce((last, l, i) => (l.full ? i : last), 0)).filter((l) => l.here.some((h) => h > 0));
    if (shown.some((l) => l.here.some((h) => h > 0 && h < 1))) moving = true;
    if (g) {
      const W = v.width, H = v.height;
      const turned = (on: CanvasRenderingContext2D) => { on.setTransform(1, 0, 0, 1, 0, 0); on.translate(W / 2, H / 2); on.rotate(-v.rotation); on.imageSmoothingEnabled = true; };
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = v.ground;
      g.fillRect(0, 0, W, H);
      turned(g);
      for (const l of shown) {
        const size = around / 2 ** l.z;
        const put = (on: CanvasRenderingContext2D) => l.pieces.forEach((p, i) => { const b = l.pictures[i]; if (b) on.drawImage(b, p.x - .3, p.y - .3, size + .6, size + .6); });
        if (l.full) { put(g); continue; }
        const layer = this.softly(l.pieces, l.here, size, W, H, turned, put);
        if (!layer) continue;
        g.save();
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.drawImage(layer, 0, 0);
        g.restore();
      }
      g.restore();
      if (v.light) {
        g.save();
        g.globalCompositeOperation = 'multiply';
        g.fillStyle = v.light;
        g.fillRect(0, 0, W, H);
        g.restore();
      }
    }
    this.nameFar(g, v, c.u, c.v, around);
    const off = (k: string) => { const [z, x, y] = k.split('@')[0].split('/').map(Number), n = 2 ** z; return Math.hypot(wrapDu((x + .5) / n - c.u), (y + .5) / n - c.v); };
    this.wanted.sort((a, b) => off(a) - off(b));
    this.pump();
    this.pumpSat(c.u, c.v);
    return { whole, moving };
  }

  /** The pictures of a level that lie in the view. */
  private pieces(v: FarView, u: number, vy: number, z: number): Piece[] {
    const n = 2 ** z, size = (TILE * 2 ** v.zoom * v.dpr) / n, cos = Math.cos(v.rotation), sin = Math.sin(v.rotation);
    const w = v.width / 2, h = v.height / 2, out: Piece[] = [];
    // The window's box on the map, and around every picture its box in the window.
    const wide = (Math.abs(cos) * w + Math.abs(sin) * h) / size, tall = (Math.abs(sin) * w + Math.abs(cos) * h) / size, reach = (size / 2) * (Math.abs(cos) + Math.abs(sin));
    const x0 = Math.floor(Math.max(0, u * n - wide)), x1 = Math.ceil(Math.min(n, u * n + wide));
    const y0 = Math.floor(Math.max(0, vy * n - tall)), y1 = Math.ceil(Math.min(n, vy * n + tall));
    for (let ty = y0; ty < y1; ty++) for (let col = x0; col < x1; col++) {
      const x = (col - u * n) * size, y = (ty - vy * n) * size, mx = x + size / 2, my = y + size / 2;
      if (Math.abs(mx * cos + my * sin) > w + reach || Math.abs(my * cos - mx * sin) > h + reach) continue;
      out.push({ tx: col, ty, x, y });
    }
    return out;
  }

  /**
   * A level some of whose pictures are missing, on a canvas of its own: it thins out toward every missing one, so no
   * picture ends in an edge. (How much of it is seen is worked out at the corners the pictures share, and runs evenly
   * from one to the next.)
   */
  private softly(pieces: Piece[], here: number[], size: number, W: number, H: number, turned: (on: CanvasRenderingContext2D) => void, put: (on: CanvasRenderingContext2D) => void) {
    const layer = (this.layer ??= document.createElement('canvas')), veil = (this.veil ??= document.createElement('canvas'));
    if (layer.width !== W || layer.height !== H) { layer.width = W; layer.height = H; }
    const { cols, rows, col, row, dots } = corners(pieces, here);
    veil.width = cols; veil.height = rows;
    const on = layer.getContext('2d'), thin = veil.getContext('2d');
    if (!on || !thin) return null;
    const veiled = thin.createImageData(cols, rows);
    dots.forEach((a, i) => { veiled.data[i * 4 + 3] = Math.round(a * 255); });
    thin.putImageData(veiled, 0, 0);
    on.setTransform(1, 0, 0, 1, 0, 0);
    on.globalCompositeOperation = 'source-over';
    on.clearRect(0, 0, W, H);
    turned(on);
    put(on);
    // One dot is one corner: the middle of it goes on the corner itself.
    on.globalCompositeOperation = 'destination-in';
    const at = pieces[0];
    on.drawImage(veil, at.x + (col - at.tx - .5) * size, at.y + (row - at.ty - .5) * size, cols * size, rows * size);
    return layer;
  }

  /** The names on it: each once and whole, clear of what else is on the screen. */
  private nameFar(g: CanvasRenderingContext2D | null, v: FarView, u: number, vy: number, around: number) {
    let dz = Math.max(0, Math.min(DATA_MAX, Math.round(v.zoom))), pieces = this.pieces(v, u, vy, dz);
    while (pieces.length > SHARP && dz > 0) pieces = this.pieces(v, u, vy, --dz);
    const W = v.width, H = v.height, dpr = v.dpr;
    const cos = Math.cos(-v.rotation), sin = Math.sin(-v.rotation), labels: Label[] = [...BOROUGHS];
    for (const p of pieces) {
      const key = `${dz}/${p.tx}/${p.ty}`, t = this.data.get(key);
      if (t) labels.push(...t.labels); else this.wanted.push(`${key}@0`);
    }
    if (!g) return;
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const boxes = (v.taken ?? []).map((b) => [b.x0 * dpr, b.y0 * dpr, b.x1 * dpr, b.y1 * dpr]), full = boxes.length + 60, done = new Set<string>();
    const free = (b: number[]) => b[0] >= 6 * dpr && b[2] <= W - 6 * dpr && b[1] >= 0 && b[3] <= H && !boxes.some((o) => b[0] < o[2] && o[0] < b[2] && b[1] < o[3] && o[1] < b[3]);
    for (const l of labels.sort((a, b) => a.rank - b.rank)) {
      const k = `${l.name}|${l.kind}`;
      if (v.zoom < l.minZ || v.zoom >= l.maxZ || done.has(k) || (v.named && !v.named(l))) continue;
      const rx = wrapDu(l.u - u) * around, ry = (l.v - vy) * around;
      const x = W / 2 + rx * cos - ry * sin, y = H / 2 + rx * sin + ry * cos;
      if (x < 0 || y < 0 || x > W || y > H) continue;
      const { size, weight } = lettering(l), px = size * dpr;
      g.font = `${weight} ${px}px Geist, -apple-system, sans-serif`;
      const w = g.measureText(l.name).width / 2 + 4 * dpr, h = px / 2 + 3 * dpr, box = [x - w, y - h, x + w, y + h];
      if (!free(box)) continue;
      boxes.push(box);
      done.add(k);
      g.shadowColor = 'rgba(0,0,0,0.85)'; g.shadowBlur = 4 * dpr;
      g.fillStyle = l.kind === 'water' ? '#cfe8ff' : '#ffffff';
      g.fillText(l.name, x, y);
      g.shadowBlur = 0;
      if (boxes.length > full) break;
    }
    g.restore();
  }
}

/** How a name is written: the size of its letters in CSS pixels and their weight. */
function lettering(l: Label) {
  const big = l.cls === 'city' && l.rank <= 4;
  return {
    size: l.kind === 'water' ? 12 : l.cls === 'borough' ? 15 : big ? 14 : l.cls === 'city' ? 13 : l.cls === 'town' ? 12 : 11,
    weight: l.kind === 'water' ? 'italic 500' : l.cls === 'city' || l.cls === 'borough' ? '700' : '600',
  };
}

/** For pictures laid side by side, how much of them is seen at every corner they share: nothing beside a missing one. */
export function corners(pieces: Pick<Piece, 'tx' | 'ty'>[], here: number[]) {
  let col = Infinity, row = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pieces) { col = Math.min(col, p.tx); row = Math.min(row, p.ty); x1 = Math.max(x1, p.tx); y1 = Math.max(y1, p.ty); }
  const cols = x1 - col + 2, rows = y1 - row + 2, dots = new Array<number>(cols * rows).fill(1);
  pieces.forEach((p, i) => {
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const k = (p.ty - row + dy) * cols + p.tx - col + dx; dots[k] = Math.min(dots[k], here[i]); }
  });
  return { cols, rows, col, row, dots };
}
