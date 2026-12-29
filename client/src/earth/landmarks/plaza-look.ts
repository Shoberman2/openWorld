// The Plaza's colors, its painted small-scale textures (brick courses, roof tiles, window sashes) and its materials.
// Nothing here is a photograph: colors were read off daylight photos, patterns are drawn.
import { neutral } from '../shade.ts';
import * as THREE from 'three';
import { nightMats } from './kit.ts';
import { tint, type Mesher } from './plaza-mesher.ts';

export const C = {
  brick: tint(0xd2c9bf), annex: tint(0xc8bfb2), terra: tint(0xd0c7bd), marble: tint(0xd2cac0), stone: tint(0xc6beb3), worn: tint(0xb6ada2), dark: tint(0x8f897d), granite: tint(0xb9b5ac),
  tile: tint(0x7a806e), tileDark: tint(0x656b5c), verdigris: tint(0xa5cfc5), verdigrisDeep: tint(0x88b3a8), copper: tint(0x3b3331), copperLight: tint(0x63565a), dormer: tint(0x5d4844), dome: tint(0x4c4648),
  iron: tint(0x1b1d1c), gilt: tint(0xd9a640), bronze: tint(0x765630), brass: tint(0xc79a48), wood: tint(0x6d3d24), sash: tint(0x465a4b), white: tint(0xffffff), roof: tint(0xb5b0a6), gravel: tint(0x9d988e),
  metal: tint(0xa9adae), metalDark: tint(0x34373a), leadGlass: tint(0x737d79), cream: tint(0xd8d3b9), sheet: tint(0xc6cacb), skylight: tint(0x9fc0b4), red: tint(0x9c1f24), green: tint(0x3f6a33), leaf: tint(0x4b7a37), flower: tint(0xd9688a), checkA: tint(0xd8d4ca), checkB: tint(0x35383b), pole: tint(0xd8d8d4),
};

const COLS = 8, ROWS = 4, CW = 96, CH = 192;
/** Cells of the window picture. */
export const CELL = { sash: 0, sashes: 16, drapes: 12, draped: 4, shop: 16, shops: 4, door: 20, bronzeDoor: 21, grille: 22, lattice: 23, pane: 24, panes: 4, copperPane: 28, skylight: 29, mezz: 30, shutter: 31 };
export function cell(i: number): [number, number, number, number] {
  const c = i % COLS, r = Math.floor(i / COLS), e = 0.004;
  return [c / COLS + e, 1 - (r + 1) / ROWS + e / 2, (c + 1) / COLS - e, 1 - r / ROWS - e / 2];
}
export const noise = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
/** A window's cell: always the same for the same window, without a pattern to the eye. */
export const pick = (n: number, first: number, count: number) => cell(first + Math.floor(noise(n) * count));

type G = CanvasRenderingContext2D;
const LIT_SASH = new Set([1, 4, 6, 9, 11, 14]), LIT_PANE = new Set([1, 2]);
function glassIn(g: G, x: number, y: number, w: number, h: number, k: number) {
  const s = g.createLinearGradient(0, y, 0, y + h), a = noise(k * 3.3);
  s.addColorStop(0, a < 0.35 ? '#8fa3b5' : '#5d6c79'); s.addColorStop(0.4, '#36414a'); s.addColorStop(1, '#262c30');
  g.fillStyle = s; g.fillRect(x, y, w, h);
}
function warm(g: G, x: number, y: number, w: number, h: number, k: number) {
  const s = g.createLinearGradient(0, y, 0, y + h), a = 0.62 + noise(k * 7.7) * 0.38;
  s.addColorStop(0, `rgba(255,${200 + noise(k) * 25 | 0},${128 + noise(k * 5) * 50 | 0},${a})`); s.addColorStop(1, `rgba(214,142,70,${a * 0.85})`);
  g.fillStyle = s; g.fillRect(x, y, w, h);
}
/** One cell: by day, or (lit) what shines out of it at night. */
function paintCell(g: G, i: number, lit: boolean) {
  const x = (i % COLS) * CW, y = Math.floor(i / COLS) * CH, W = CW, H = CH, k = i + 1;
  g.fillStyle = lit ? '#000' : '#465a4b'; g.fillRect(x, y, W, H);
  if (i < CELL.sashes) {
    // A double-hung sash, one pane over one, in dark green frames; blinds and curtains behind some, white pleated ones behind the last four.
    const on = LIT_SASH.has(i), f = 9, mid = Math.round(H * 0.5);
    for (const [a, b] of [[f, mid - 3], [mid + 4, H - f - 4]]) {
      if (lit) { if (on) warm(g, x + f, y + a, W - 2 * f, b - a, k); } else glassIn(g, x + f, y + a, W - 2 * f, b - a, k + a);
    }
    if (i >= CELL.drapes && !lit) { for (let q = f; q < W - f; q += 6) { const a = 214 + Math.round(noise(q * 1.7 + k) * 34); g.fillStyle = `rgba(${a},${a - 3},${a - 14},0.9)`; g.fillRect(x + q, y + f, 5, H - 2 * f - 4); g.fillStyle = 'rgba(120,122,112,0.7)'; g.fillRect(x + q + 4, y + f, 2, H - 2 * f - 4); } g.fillStyle = '#465a4b'; g.fillRect(x + f, y + mid - 4, W - 2 * f, 8); }
    else if (i % 4 === 1 || i % 7 === 3) { g.fillStyle = lit ? (on ? 'rgba(90,50,20,0.45)' : 'rgba(0,0,0,0)') : 'rgba(214,218,206,0.8)'; g.fillRect(x + f, y + f, W - 2 * f, (H - 2 * f) * (0.22 + noise(k) * 0.4)); }
    else if (i % 4 === 2) { g.fillStyle = lit ? (on ? 'rgba(90,50,20,0.35)' : 'rgba(0,0,0,0)') : 'rgba(222,218,204,0.55)'; const c = W * 0.17; g.fillRect(x + f, y + f, c, H - 2 * f - 4); g.fillRect(x + W - f - c, y + f, c, H - 2 * f - 4); }
    if (!lit) { g.fillStyle = 'rgba(20,28,26,0.55)'; g.fillRect(x, y, W, 3); g.fillRect(x + f - 1, y + mid - 4, W - 2 * f + 2, 1); g.fillStyle = 'rgba(190,206,194,0.55)'; g.fillRect(x + f, y + mid + 3, W - 2 * f, 1); }
    else { g.fillStyle = '#000'; g.fillRect(x, y + mid - 3, W, 7); }
  } else if (i < CELL.shop + CELL.shops) {
    // The tall ground-floor windows: mahogany frames, a carved transom bar, curtains.
    if (!lit) { g.fillStyle = '#6d3d24'; g.fillRect(x, y, W, H); }
    const bar = Math.round(H * 0.335);
    for (const [a, b] of [[7, bar - 6], [bar + 7, H - 8]]) { if (lit) warm(g, x + 7, y + a, W - 14, b - a, k); else { glassIn(g, x + 7, y + a, W - 14, b - a, k + a); g.fillStyle = 'rgba(232,222,198,0.35)'; g.fillRect(x + 7, y + a, 13, b - a); g.fillRect(x + W - 20, y + a, 13, b - a); } }
    if (!lit) { g.fillStyle = '#9a6a3c'; for (let q = 8; q < W - 8; q += 6) g.fillRect(x + q, y + bar - 2, 3, 5); g.fillStyle = '#3f2215'; g.fillRect(x, y + bar - 6, W, 2); g.fillRect(x, y + bar + 6, W, 1); }
  } else if (i === CELL.door) {
    // Behind the columns: black iron with gilt, an arched light above, bronze doors below.
    g.fillStyle = lit ? '#000' : '#141615'; g.fillRect(x, y, W, H);
    const arc = (r: number, c: string, lw: number) => { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); g.moveTo(x + W / 2 - r, y + 86); g.lineTo(x + W / 2 - r, y + 46); g.arc(x + W / 2, y + 46, r, Math.PI, 0); g.lineTo(x + W / 2 + r, y + 86); g.stroke(); };
    g.beginPath(); g.moveTo(x + 10, y + 88); g.lineTo(x + 10, y + 46); g.arc(x + W / 2, y + 46, W / 2 - 10, Math.PI, 0); g.lineTo(x + W - 10, y + 88); g.closePath(); g.fillStyle = lit ? 'rgba(255,205,135,0.95)' : '#6f685c'; g.fill();
    arc(W / 2 - 9, lit ? '#000' : '#c9993f', 2); arc(W / 2 - 24, lit ? '#000' : '#c9993f', 2); g.fillStyle = lit ? '#000' : '#141615'; g.fillRect(x + W / 2 - 2, y + 40, 4, 48); g.fillRect(x + 8, y + 58, W - 16, 3);
    if (!lit) { g.fillStyle = '#c9993f'; g.fillRect(x + 4, y + 89, W - 8, 4); g.fillRect(x + 4, y + 113, W - 8, 4); for (let q = 12; q < W - 12; q += 9) { g.beginPath(); g.arc(x + q + 3, y + 103, 3.4, 0, 7); g.fill(); } }
    g.fillStyle = lit ? 'rgba(255,190,115,0.9)' : '#8a6431'; g.fillRect(x + 18, y + 122, W - 36, H - 124);
    g.fillStyle = lit ? 'rgba(255,214,150,1)' : '#5c564b'; for (const a of [22, 50]) for (let b = 127; b < H - 20; b += 21) g.fillRect(x + a, y + b, 24, 18);
  } else if (i === CELL.bronzeDoor) {
    g.fillStyle = lit ? '#000' : '#8a6431'; g.fillRect(x, y, W, H);
    for (const a of [8, 51]) for (let b = 10; b < H - 30; b += 40) { if (lit) warm(g, x + a, y + b, 37, 34, k); else { g.fillStyle = '#4d4940'; g.fillRect(x + a, y + b, 37, 34); } }
  } else if (i === CELL.grille || i === CELL.lattice) {
    // Leaded glass in a diamond pattern, in black iron.
    if (lit) { g.fillStyle = i === CELL.grille ? 'rgba(150,95,45,0.55)' : 'rgba(210,150,85,0.75)'; g.fillRect(x, y, W, H); } else { g.fillStyle = i === CELL.grille ? '#2b2a27' : '#4a4c4b'; g.fillRect(x, y, W, H); }
    g.strokeStyle = lit ? '#000' : i === CELL.grille ? '#8b7a5a' : '#aab0b0'; g.lineWidth = 1.4;
    g.save(); g.beginPath(); g.rect(x + 3, y + 3, W - 6, H - 6); g.clip(); g.beginPath();
    for (let q = -H; q < W + H; q += 16) { g.moveTo(x + q, y); g.lineTo(x + q + H * 0.6, y + H); g.moveTo(x + q, y); g.lineTo(x + q - H * 0.6, y + H); } g.stroke(); g.restore();
  } else if (i < CELL.pane + CELL.panes || i === CELL.mezz) {
    const v = i - CELL.pane, f = i === CELL.mezz ? 8 : 6; if (!lit) { g.fillStyle = i === CELL.mezz ? '#5a3423' : '#4b5f50'; g.fillRect(x, y, W, H); }
    if (lit) { if (LIT_PANE.has(v) || i === CELL.mezz) warm(g, x + f, y + f, W - 2 * f, H - 2 * f, k); } else glassIn(g, x + f, y + f, W - 2 * f, H - 2 * f, k);
    g.fillStyle = lit ? '#000' : i === CELL.mezz ? '#5a3423' : '#4b5f50'; g.fillRect(x + W / 2 - 2, y, 4, H); if (i === CELL.mezz) g.fillRect(x, y + H * 0.45, W, 5);
  } else if (i === CELL.copperPane) {
    // The tall arched windows: verdigris frames in three lights.
    if (!lit) { g.fillStyle = '#7fb29a'; g.fillRect(x, y, W, H); }
    for (const [a, w] of [[7, 20], [32, 32], [69, 20]]) for (const [b, h] of [[8, 78], [98, 38], [142, 42]]) { if (lit) warm(g, x + a, y + b, w, h, k); else glassIn(g, x + a, y + b, w, h, k + b); }
  } else if (i === CELL.skylight) {
    g.fillStyle = lit ? 'rgba(150,120,80,0.35)' : '#9fc0b4'; g.fillRect(x, y, W, H); if (!lit) { for (let q = 3; q < W; q += 16) { g.fillStyle = '#7ea6a0'; g.fillRect(x + q, y, 11, H); g.fillStyle = '#c3d8ce'; g.fillRect(x + q, y, 11, H * 0.3); } }
  } else {
    // The garages' rolling doors.
    g.fillStyle = lit ? '#000' : '#77746e'; g.fillRect(x, y, W, H); if (!lit) for (let q = 10; q < H; q += 30) { g.fillStyle = '#55534f'; g.fillRect(x, y + q, W, 3); g.fillStyle = '#8d8a83'; g.fillRect(x, y + q + 3, W, 2); }
  }
}

const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const texture = (c: HTMLCanvasElement, repeat = false) => {
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
};
function windowPicture(lit: boolean) {
  const c = canvas(COLS * CW, ROWS * CH), g = c.getContext('2d')!;
  for (let i = 0; i < COLS * ROWS; i++) paintCell(g, i, lit);
  return texture(c);
}
/** Glazed brick: ten courses of five, with thin joints. Its average is white, so that it never changes the color of a wall. */
export const BRICK: [number, number] = [1.1, 0.74];
function brickPicture() {
  const c = canvas(220, 160), g = c.getContext('2d')!, w = 44, h = 16;
  g.fillStyle = '#e3ded4'; g.fillRect(0, 0, 220, 160);
  for (let r = 0; r < 10; r++) for (let q = -1; q < 5; q++) {
    const n = noise(r * 13 + ((q + 5) % 5) * 7), a = 246 + Math.round(n * 9);
    g.fillStyle = `rgb(${a},${a},${a})`; g.fillRect(q * w + (r % 2 ? w / 2 : 0) + 1.5, r * h + 1.5, w - 2, h - 2);
  }
  return texture(c, true);
}
/** Roof tiles, twelve rows. */
export const TILES: [number, number] = [2.4, 2.4];
function tilePicture() {
  const c = canvas(192, 192), g = c.getContext('2d')!;
  g.fillStyle = '#8d8d8d'; g.fillRect(0, 0, 192, 192);
  for (let r = 0; r < 8; r++) for (let q = -1; q < 8; q++) {
    const n = 205 + Math.round(noise(r * 17 + ((q + 8) % 8) * 5) * 50), x = q * 24 + (r % 2 ? 12 : 0), y = r * 24;
    g.fillStyle = `rgb(${n},${n},${n})`; g.fillRect(x + 1, y, 22, 20); g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(x, y + 20, 24, 4);
  }
  return texture(c, true);
}
function flagPicture() {
  const c = canvas(190, 100), g = c.getContext('2d')!;
  for (let i = 0; i < 13; i++) { g.fillStyle = i % 2 ? '#f4f1ea' : '#b22234'; g.fillRect(0, i * 100 / 13, 190, 100 / 13 + 1); }
  g.fillStyle = '#3c3b6e'; g.fillRect(0, 0, 76, 700 / 13); g.fillStyle = '#fff';
  for (let r = 0; r < 9; r++) for (let q = 0; q < (r % 2 ? 5 : 6); q++) g.fillRect(4 + q * 12.4 + (r % 2 ? 6.2 : 0), 3.5 + r * 5.6, 3, 3);
  return texture(c);
}

export interface Mats { brick: THREE.Material; stone: THREE.Material; tile: THREE.Material; trim: THREE.Material; glass: THREE.MeshStandardMaterial; gold: THREE.Material; globe: THREE.MeshStandardMaterial; flag: THREE.Material }
let mats: Mats | null = null;
/**
 * What the hotel's own lamps light up at night: the walls, columns and steps around the lanterns, the candelabra and the canopies, and all that stands
 * under the two great roofs and the long marquee on 58th Street. Worked out in the hotel's frame, without a light of its own in the scene.
 */
const LAMPS = 44, lamps = Array.from({ length: LAMPS }, () => new THREE.Vector3(0, -999, 0)), lampKeys = new Map<string, number>();
/** A lamp at (u, y, d) of the wall that `p` works on. */
export function lampAt(p: { stone: Mesher }, u: number, y: number, d: number) {
  const m = p.stone; if (m.tall === 1) return; // (from the near model or the light copy, whichever is built first; not from the painter of its fronts)
  const [x, h, z] = m.spot(u, y, d), key = `${x.toFixed(1)},${h.toFixed(1)},${z.toFixed(1)}`;
  if (!lampKeys.has(key) && lampKeys.size < LAMPS) { lamps[lampKeys.size].set(x, h, z); lampKeys.set(key, lampKeys.size); }
}
export const lampCount = () => lampKeys.size;
const LAMPLIGHT = /* glsl */ `
  varying vec3 vHotel; uniform vec3 uLamps[${LAMPS}];
  float roomAt(vec3 a, vec3 b, float k) { return exp(-k * length(max(max(a - vHotel, vHotel - b), 0.0))); }
  float lamplight() {
    if (vHotel.y > 15.0) return 0.0;
    float l = 0.0; for (int i = 0; i < ${LAMPS}; i++) { vec3 q = vHotel - uLamps[i]; l += 0.34 / (1.0 + 1.5 * dot(q, q)); }
    // Under the marquee and the portico on Fifth Avenue, the porch on the park side, the marquee on 58th Street.
    l += 0.62 * roomAt(vec3(41.0, 0.0, -7.0), vec3(49.0, 3.9, 6.6), 0.9) + 0.30 * roomAt(vec3(40.8, 0.0, -11.4), vec3(44.8, 7.6, 11.0), 1.1);
    l += 0.60 * roomAt(vec3(-3.6, 0.0, -34.9), vec3(14.8, 5.0, -28.0), 0.9) + 0.55 * roomAt(vec3(-18.0, 0.0, 29.6), vec3(-3.0, 3.3, 33.2), 0.9);
    return min(l, 1.0);
  }`;
/** `painted`: the fronts of the light copy, whose windows shine from a picture of their own. */
export function lamplit<T extends THREE.Material>(m: T, painted = false): T {
  neutral(m); const before = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    before.call(m, sh, r); sh.uniforms.uLamps = { value: lamps };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vHotel;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHotel = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${LAMPLIGHT}`).replace('#include <emissivemap_fragment>', painted
      ? '#include <emissivemap_fragment>\ntotalEmissiveRadiance += emissive * 0.92 * vec3(1.0, 0.584, 0.262) * diffuseColor.rgb * lamplight();' : 'totalEmissiveRadiance *= diffuseColor.rgb * lamplight();');
  };
  m.customProgramCacheKey = () => `plaza-lamplit-${painted ? 'painted' : 1}`; return m;
}
export function plazaMats(): Mats {
  if (mats) return mats;
  const real = typeof document !== 'undefined', std = (o: THREE.MeshStandardMaterialParameters) => neutral(new THREE.MeshStandardMaterial({ vertexColors: true, ...o }));
  const glass = std({ map: real ? windowPicture(false) : null, emissiveMap: real ? windowPicture(true) : null, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.22, metalness: 0.05 });
  glass.userData.glow = 1.25; nightMats.push(glass);
  const globe = std({ roughness: 0.35, emissive: 0xffe2b0, emissiveIntensity: 0.12 });
  globe.userData.day = 0.12; globe.userData.glow = 2.6; nightMats.push(globe);
  const lit = (o: THREE.MeshStandardMaterialParameters) => { const m = lamplit(new THREE.MeshStandardMaterial({ vertexColors: true, emissive: 0xffc98c, emissiveIntensity: 0, ...o })); m.userData.glow = 1.15; nightMats.push(m); return m; };
  mats = {
    brick: std({ map: real ? brickPicture() : null, roughness: 0.62 }), stone: lit({ roughness: 0.82 }), tile: std({ map: real ? tilePicture() : null, roughness: 0.6 }),
    trim: lit({ roughness: 0.62, metalness: 0.12 }), glass, gold: lit({ roughness: 0.34, metalness: 0.75 }), globe,
    flag: std({ map: real ? flagPicture() : null, roughness: 0.9, side: THREE.DoubleSide }),
  };
  return mats;
}
export { canvas, texture };
