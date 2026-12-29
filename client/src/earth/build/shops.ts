// The signs over New York's shops: the real names, from the map, over the doors they belong to. Where the map knows no name there is
// none to read either. The names are written into one gray picture for the tile (how much ink there is), colors come with the sign.
import { num, str, type Layers } from '../mvt.ts';
import { Buf, hash01, inRing } from './geo.ts';
import type { MeshData } from './types.ts';

/** A wall at the sidewalk: from a along t, looking out along n. */
export interface ShopWall { ax: number; az: number; tx: number; tz: number; nx: number; nz: number; len: number; gmin: number; street: number; h: number; avenue: boolean }
/** A building with walls at the sidewalk. */
export interface ShopHouse { key: number; ring: number[]; walls: ShopWall[] }
export interface Shop { x: number; z: number; name: string; kind: string; rank: number }
export interface Sign { shop: Shop; key: number; wall: ShopWall; u: number; w: number; h: number; blade: boolean }
export interface ShopSigns { mesh: MeshData; ink: Uint8Array; width: number; height: number; /** Building, first corner, how many: to take them down with it. */ of: number[] }

const SHOPS = new Set(['shop', 'restaurant', 'fast_food', 'cafe', 'bar', 'beer', 'clothing_store', 'bank', 'hairdresser', 'grocery', 'laundry', 'pharmacy', 'bakery', 'lodging', 'theatre', 'cinema', 'art_gallery', 'alcohol_shop', 'ice_cream', 'jewelry', 'music', 'furniture', 'butcher', 'optician', 'books', 'gift', 'beauty', 'shoes', 'mobile_phone', 'bicycle', 'post', 'library', 'dentist', 'veterinary', 'car', 'toys', 'sports', 'florist']);

/** A name as it fits over a door. */
export function short(name: string) {
  let s = name.replace(/\s+/g, ' ').trim();
  if (s.length > 22) s = s.split(/ [-–—|(/] ?| \(|: /)[0].trim() || s;
  if (s.length > 34) { const cut = s.lastIndexOf(' ', 34); s = s.slice(0, cut > 12 ? cut : 34); }
  return s;
}

/** Everything with a name and a door at the sidewalk. */
export function shopsOf(layers: Layers, scale: number, size: number): Shop[] {
  const out: Shop[] = [], seen = new Set<string>();
  for (const p of layers.points.poi ?? []) {
    const kind = str(p.props.class), sub = str(p.props.subclass), name = short(str(p.props.name)), x = p.x * scale, z = p.y * scale;
    if (!name || x < 0 || z < 0 || x >= size || z >= size) continue;
    if (!SHOPS.has(kind) || sub === 'post_box' || sub === 'atm' || kind === 'post' && sub !== 'post_office') continue;
    if (p.props.level !== undefined && num(p.props.level) !== 0) continue;
    const once = `${name}|${Math.round(x / 12)}|${Math.round(z / 12)}`;
    if (seen.has(once)) continue;
    seen.add(once);
    out.push({ x, z, name, kind, rank: num(p.props.rank, 99) });
  }
  return out;
}

const HIGH = 0.62, GAP = 0.3, CELL = 28;

/** Over which door each name goes, and how wide it gets there. `wide` says how long a name is at full height (m). */
export function hang(shops: Shop[], houses: ShopHouse[], wide: (s: Shop) => number): Sign[] {
  const G = 40, grid = new Map<number, ShopHouse[]>(), at = new Map<ShopWall, { shop: Shop; key: number; u: number }[]>();
  for (const h of houses) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let q = 0; q < h.ring.length; q += 2) { x0 = Math.min(x0, h.ring[q]); x1 = Math.max(x1, h.ring[q]); z0 = Math.min(z0, h.ring[q + 1]); z1 = Math.max(z1, h.ring[q + 1]); }
    for (let i = Math.floor((x0 - 8) / G); i <= Math.floor((x1 + 8) / G); i++) for (let j = Math.floor((z0 - 8) / G); j <= Math.floor((z1 + 8) / G); j++) { const k = i * 65536 + j, l = grid.get(k); if (l) l.push(h); else grid.set(k, [h]); }
  }
  for (const shop of shops) {
    const near = grid.get(Math.floor(shop.x / G) * 65536 + Math.floor(shop.z / G)) ?? [], inside = near.find((h) => inRing(h.ring, shop.x, shop.z));
    let best: { wall: ShopWall; key: number; u: number } | null = null, least = Infinity;
    for (const h of inside ? [inside] : near) for (const w of h.walls) {
      const dx = shop.x - w.ax, dz = shop.z - w.az, along = dx * w.tx + dz * w.tz, u = Math.min(w.len, Math.max(0, along)), d = Math.hypot(dx - w.tx * u, dz - w.tz * u);
      // Inside its own house a shop may be drawn anywhere, and it rather has its door on the avenue. Outside of any it is right at the wall.
      if (!inside && d > 6) continue;
      const cost = d - (inside && w.avenue ? 3 : 0) + (w.len < 2.5 ? 4 : 0);
      if (cost < least) { least = cost; best = { wall: w, key: h.key, u }; }
    }
    if (best) { const l = at.get(best.wall); if (l) l.push({ shop, key: best.key, u: best.u }); else at.set(best.wall, [{ shop, key: best.key, u: best.u }]); }
  }
  const out: Sign[] = [];
  for (const [wall, all] of at) {
    const room = wall.len - 0.3;
    if (room < 1.2) continue;
    // As many as there is room for, the best known first; then they move apart, each as near its own door as it can be.
    let row = all.sort((a, b) => a.shop.rank - b.shop.rank), need = Infinity;
    const long = (r: (typeof all)[number]) => Math.min(wide(r.shop), room);
    for (;;) { need = row.reduce((s, r) => s + long(r) * 0.6 + GAP, -GAP); if (need <= room || row.length === 1) break; row = row.slice(0, -1); }
    const sum = row.reduce((s, r) => s + long(r), 0), k = Math.min(1, Math.max(0.6, (room - GAP * (row.length - 1)) / sum));
    row.sort((a, b) => a.u - b.u);
    const w = row.map((r) => Math.min(room, long(r) * k)), left = row.map((r, i) => Math.min(wall.len - 0.15 - w[i], Math.max(0.15, r.u - w[i] / 2)));
    for (let i = 1; i < row.length; i++) left[i] = Math.max(left[i], left[i - 1] + w[i - 1] + GAP);
    for (let i = row.length - 1, end = wall.len - 0.15; i >= 0; i--) { left[i] = Math.min(left[i], end - w[i]); end = left[i] - GAP; }
    row.forEach((r, i) => {
      const full = wide(r.shop), h = HIGH * Math.min(1, Math.max(0.62, w[i] / full));
      out.push({ shop: r.shop, key: r.key, wall, u: left[i] + w[i] / 2, w: w[i], h, blade: full < 3.4 && wall.h > 7 && hash01(r.shop.x * 3 + r.shop.z * 7) < 0.3 });
    });
  }
  return out;
}

type RGB = [number, number, number];
const c = (hex: number): RGB => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
/** The chains one knows by their colors: the sign, its letters. */
const CHAINS: [RegExp, number, number][] = ([
  ['starbucks', 0x1e3932, 0xffffff], ["dunkin", 0xffffff, 0xe3651d], ["mcdonald", 0xbf0c0c, 0xffc72c], ['chase', 0x117aca, 0xffffff], ['citibank|^citi$', 0x056dae, 0xffffff], ['bank of america', 0xffffff, 0xc8102e],
  ['td bank', 0x34a042, 0xffffff], ['wells fargo', 0xb31b1b, 0xffcd41], ['capital one', 0x004977, 0xffffff], ['m&t bank', 0x007856, 0xffffff], ['apple bank', 0x00843d, 0xffffff], ['santander', 0xcc0000, 0xffffff], ['cvs', 0xffffff, 0xcc0000],
  ['duane reade', 0x1f3c7a, 0xffffff], ['walgreens', 0xffffff, 0xd5202c], ['rite aid', 0x1c3f94, 0xffffff], ['7-eleven', 0xffffff, 0x147350], ['^subway$', 0x0b7a35, 0xffc600], ['burger king', 0xb8320f, 0xffffff], ["wendy", 0xc8102e, 0xffffff],
  ['popeyes', 0xf15a22, 0xffffff], ['^kfc', 0xb8102a, 0xffffff], ['chipotle', 0x6e1f12, 0xffffff], ['shake shack', 0x222222, 0xffffff], ['sweetgreen', 0x0e3b2e, 0xe6ff55], ['pret a manger', 0x7d1d2e, 0xffffff], ['five guys', 0xffffff, 0xc8102e],
  ['whole foods', 0x00573b, 0xffffff], ["trader joe", 0xffffff, 0xb8102a], ['^target', 0xc00000, 0xffffff], ['t-mobile', 0xe20074, 0xffffff], ['verizon', 0x111111, 0xffffff], ['^at&t', 0x0a8ac9, 0xffffff], ['ups store', 0x4a2c17, 0xffb500],
  ['fedex', 0xffffff, 0x4d148c], ['sephora', 0x111111, 0xffffff], ['^h&m', 0xffffff, 0xd3121b], ['uniqlo', 0xd00000, 0xffffff], ['best buy', 0x0046be, 0xffffff], ['key food', 0xc8171e, 0xffffff], ['gristedes', 0xb5121b, 0xffffff], ['home depot', 0xe86100, 0xffffff],
  ['staples', 0xb80000, 0xffffff], ['old navy', 0x0b2c5f, 0xffffff], ['taco bell', 0x5c2170, 0xffffff], ["domino's", 0x0b648f, 0xffffff], ['white castle', 0xffffff, 0x1f4a9c], ['planet fitness', 0x5b2c86, 0xf4e523], ['petco', 0x0b3a75, 0xffffff],
  ['wingstop', 0x0c4a2c, 0xffffff], ['paris baguette', 0x133a7c, 0xffffff], ['insomnia cookies', 0x4a2f86, 0xffffff], ['post office', 0x1f3f7c, 0xffffff], ['equinox', 0x111111, 0xffffff], ['baskin', 0xffffff, 0xd6246e], ['ikea', 0x0a4f9c, 0xffda1a],
] as [string, number, number][]).map(([r, a, b]) => [new RegExp(r, 'i'), a, b]);
/** All others, by what they are: corner shops are loud, the rest is quieter. */
const LOUD: [number, number][] = [[0xb51f24, 0xffffff], [0xf0c419, 0xa01414], [0x1d6b35, 0xffffff], [0x1b3f86, 0xffffff], [0xffffff, 0xb01a1a], [0xffffff, 0x1c5a2c]];
const QUIET: [number, number][] = [[0x16181a, 0xf2efe6], [0x1f3a2c, 0xeee2bd], [0x5a1a22, 0xf0e4cc], [0x1d2a44, 0xf2efe6], [0xf0ece2, 0x1c1c1c], [0x3a2a1e, 0xe9d6ac], [0x2b2b2b, 0xd9b36a], [0xe8e4da, 0x5a1a22]];
export function colorsOf(s: Shop): [RGB, RGB] {
  for (const [r, a, b] of CHAINS) if (r.test(s.name)) return [c(a), c(b)];
  const loud = ['grocery', 'laundry', 'pharmacy', 'alcohol_shop', 'fast_food', 'mobile_phone'].includes(s.kind), list = loud ? LOUD : QUIET, [a, b] = list[Math.floor(hash01(s.name.length * 131 + s.name.charCodeAt(0) * 17 + s.name.charCodeAt(s.name.length - 1) * 7) * list.length)];
  return [c(a), c(b)];
}
const FONTS = ['700 21px "Helvetica Neue", Arial, sans-serif', '700 21px Georgia, "Times New Roman", serif', '700 23px "Avenir Next Condensed", "Arial Narrow", sans-serif', '600 20px Futura, "Avenir Next", "Century Gothic", sans-serif'];
const look = (s: Shop) => { const r = hash01(s.name.length * 37 + s.name.charCodeAt(1) * 11); return { font: FONTS[Math.floor(r * 40) % 4], text: r * 7 % 1 < 0.4 ? s.name.toUpperCase() : s.name }; };

/** Writes the names and builds the signs. (A worker without letters, as in a test, has none.) */
export function buildShops(layers: Layers, scale: number, size: number, houses: ShopHouse[]): ShopSigns | null {
  if (typeof OffscreenCanvas === 'undefined') return null;
  const shops = shopsOf(layers, scale, size);
  if (!shops.length || !houses.length) return null;
  const pen = new OffscreenCanvas(8, 8).getContext('2d')!, long = new Map<string, number>(), px = (s: Shop) => { const l = look(s), k = l.font + l.text; let w = long.get(k); if (w === undefined) { pen.font = l.font; long.set(k, (w = Math.min(520, Math.ceil(pen.measureText(l.text).width) + 20))); } return w; };
  const signs = hang(shops, houses, (s) => (px(s) * HIGH) / CELL);
  if (!signs.length) return null;
  // Every name once, in rows.
  const places = new Map<string, { x: number; y: number; w: number; l: ReturnType<typeof look> }>(), width = 2048;
  let x = 0, y = 0;
  for (const s of signs) { const l = look(s.shop), k = l.font + l.text; if (places.has(k)) continue; const w = px(s.shop); if (x + w > width) { x = 0; y += CELL; } places.set(k, { x, y, w, l }); x += w; }
  const height = Math.min(8192, y + CELL), g = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#000'; g.fillRect(0, 0, width, height); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const p of places.values()) if (p.y + CELL <= height) { g.font = p.l.font; g.fillText(p.l.text, p.x + p.w / 2, p.y + CELL / 2 + 1, p.w - 14); }
  const ink = new Uint8Array(width * height), seen = g.getImageData(0, 0, width, height).data;
  for (let i = 0; i < ink.length; i++) ink[i] = seen[i * 4];

  const b = new Buf(), letters: number[] = [], of: number[] = [];
  const face = (p: number[][], n: number[], plate: RGB, inked: RGB, uv: number[]) => { const i = b.count; p.forEach((v, k) => { b.v(v[0], v[1], v[2]); b.nrm.push(n[0], n[1], n[2]); b.col.push(...plate); letters.push(...inked); b.uv.push(uv[k * 2], uv[k * 2 + 1]); }); b.quad(i, i + 1, i + 2, i + 3); };
  for (const s of signs.sort((a, b) => a.key - b.key)) {
    const l = look(s.shop), t = places.get(l.font + l.text)!, w = s.wall, [plate, inked] = colorsOf(s.shop), first = b.count;
    if (t.y + CELL > height) continue;
    const top = w.gmin + Math.max(2.9, Math.min((w.street > 0 ? w.street : 3.7) - 0.6, w.h - 0.15)), low = top - s.h, u0 = t.x / width, u1 = (t.x + t.w) / width, v0 = (t.y + CELL) / height, v1 = t.y / height, none = [u0, v1, u0, v1, u0, v1, u0, v1];
    const P = (u: number, o: number, y: number) => [w.ax + w.tx * u + w.nx * o, y, w.az + w.tz * u + w.nz * o], a = s.u - s.w / 2, e = s.u + s.w / 2, O = 0.17, side: RGB = [plate[0] * 0.7, plate[1] * 0.7, plate[2] * 0.7];
    face([P(a, O, low), P(e, O, low), P(e, O, top), P(a, O, top)], [w.nx, 0, w.nz], plate, inked, [u0, v0, u1, v0, u1, v1, u0, v1]);
    face([P(a, O, top), P(e, O, top), P(e, 0, top), P(a, 0, top)], [0, 1, 0], side, side, none);
    face([P(a, 0, low), P(e, 0, low), P(e, O, low), P(a, O, low)], [0, -1, 0], side, side, none);
    face([P(e, O, low), P(e, 0, low), P(e, 0, top), P(e, O, top)], [w.tx, 0, w.tz], side, side, none);
    face([P(a, 0, low), P(a, O, low), P(a, O, top), P(a, 0, top)], [-w.tx, 0, -w.tz], side, side, none);
    if (s.blade && s.u > 0.6 && s.u < w.len - 0.6) {
      // The same name again on a sign across the sidewalk, read from top to bottom.
      const d = 0.58, high = Math.min(w.h - top + w.gmin - 1, (t.w / CELL) * d), y0 = top + 0.35, y1 = y0 + high, o0 = 0.18, o1 = o0 + d, th = 0.06;
      if (high > 1) for (const m of [-1, 1]) {
        const q = m < 0 ? [P(s.u - th, o0, y0), P(s.u - th, o1, y0), P(s.u - th, o1, y1), P(s.u - th, o0, y1)] : [P(s.u + th, o1, y0), P(s.u + th, o0, y0), P(s.u + th, o0, y1), P(s.u + th, o1, y1)];
        // (Seen from its own side the letters' feet are to the left, their first one at the top.)
        face(q, [w.tx * m, 0, w.tz * m], plate, inked, [u1, v0, u1, v1, u0, v1, u0, v0]);
      }
      if (high > 1) face([P(s.u - th, o1, y0), P(s.u + th, o1, y0), P(s.u + th, o1, y1), P(s.u - th, o1, y1)], [w.nx, 0, w.nz], side, side, none);
    }
    const last = of.length - 3;
    if (last >= 0 && of[last] === s.key) of[last + 2] += b.count - first; else of.push(s.key, first, b.count - first);
  }
  const mesh = b.out();
  if (!mesh) return null;
  mesh.ink = new Uint8Array(letters);
  return { mesh, ink, width, height, of };
}
