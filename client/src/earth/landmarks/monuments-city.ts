// Buildings of the city whose look is in what the survey does not know: a vault of glass in old walls, a drill hall's curved roof, a mansard.
// Outlines and heights are measured (the city's survey, the laser survey of 2014, OpenStreetMap); their parts are after photographs.
import * as THREE from 'three';
import { nightMats, ngon, solidMat, type Built } from './kit.ts';
import { Parts, inArch, pattern, type P3 } from './monument-parts.ts';

const mod = (a: number, b: number) => ((a % b) + b) % b;

/** Letters cut out of a panel, `h` meters high; what is not letter is not there. `night`: how brightly they shine after dark (neon). */
export function lettering(key: string, lines: { text: string; font: string }[], color: string, w: number, h: number, night = 0) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = Math.round((1024 * h) / w); const g = c.getContext('2d')!, row = c.height / lines.length;
  g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle'; lines.forEach((l, i) => { g.font = l.font.replace('$', String(Math.round(row * 0.8))); g.fillText(l.text, 512, row * (i + 0.53), 1000); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const m = new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.5, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.25 }); m.name = key; if (night) { m.userData.day = 0.25; m.userData.glow = night; nightMats.push(m); } return m;
}

/**
 * The Domino refinery, Williamsburg (1884; the offices of glass inside it by PAU, 2023): the brick shell of the Filter, Pan and Finishing House,
 * 44.3 by 76.6 m, its western half 45 m high, its eastern half 34.5 (survey); the chimney on the river's side, 80 m, and the vault, 65 m
 * (OpenStreetMap; the chimney from photographs, the vault as their measure). x: away from the river, z: to the south along it.
 */
export function dominoRefinery(): Built {
  const p = new Parts(), trim = solidMat('mon-domino-trim', 0x7a4231, 0.92, 0), roof = solidMat('mon-domino-roof', 0x77746d, 0.95, 0), steel = solidMat('mon-domino-steel', 0x39474b, 0.5, 0.4), A = 0x8d4b36, B = 0x834432, dark = 0x2d3a3e;
  // Brick with pilasters every 6.4 m, two windows with round heads between them on every floor.
  const wall = pattern('mon-domino-brick', 6.4, 3.95, [96, 60], (x, y) => { const u = Math.abs(Math.abs(x - 3.2) - 1.25); if (x < 0.45 || x > 5.95) return B; if (inArch(u, y, 0.6, 0.75, 2.5)) return u > 0.53 || Math.abs(y - 1.9) < 0.05 ? 0x51605f : dark; return inArch(u, y, 0.82, 0.6, 2.5) ? 0x9c5a42 : y > 3.75 ? 0x7e402f : A; }, 0.9);
  const glass = pattern('mon-domino-glass', 3, 3.9, [48, 64], (x, y) => (mod(x, 1.5) < 0.07 || y < 0.12 ? 0x3c4a4f : y < 0.9 ? 0x7fa0a6 : 0x8db3bd), 0.16, 0.35);
  p.walls(wall, -22.15, 1.2, -38.3, 38.3, -0.5, 45.2); p.walls(wall, 1.2, 22.15, -38.3, 38.3, -0.5, 34.5);
  for (const [x0, x1, h] of [[-22.15, 1.2, 45.2], [1.2, 22.15, 34.5]]) { p.span(roof, x0 + 0.4, x1 - 0.4, h - 1.4, h - 1.1, -37.9, 37.9); for (const [a, b, c, d] of [[x0 - 0.35, x1 + (x1 > 9 ? 0.35 : 0), -38.65, -37.8], [x0 - 0.35, x1 + (x1 > 9 ? 0.35 : 0), 37.8, 38.65], [x0 - 0.35, x0 + 0.5, -38.3, 38.3], [x1 - 0.5, x1 + 0.35, -38.3, 38.3]]) p.span(trim, a, b, h - 0.7, h + 0.25, c, d); }
  // The chimney: a square pier out of the wall, and the round shaft from its shoulder.
  p.walls(wall, -27.3, -22, -4.65, 4.65, -0.5, 12); p.walls(solidMat('mon-domino-plain', A, 0.92, 0), -27.3, -21.5, -4.65, 4.65, 12, 49.5); for (const y of [12, 40, 48.8]) p.span(trim, -27.7, -21.4, y, y + 0.7, -5, 5);
  for (const e of [-1, 1]) for (const y of [15, 28]) p.span(trim, -27.5, -27.2, y, y + 10.5, e * 2.2 - 1.5, e * 2.2 + 1.5, true);
  p.cyl(trim, 4.1, 3.7, 2.4, -24.4, 49.5, 0, 8); p.cyl(solidMat('mon-domino-chimney', 0x9a5a42, 0.92, 0), 3.55, 2.95, 27.6, -24.4, 51.9, 0, 28); p.cyl(trim, 3.2, 3.2, 0.8, -24.4, 79.2, 0, 28); for (let y = 56; y < 78; y += 4.4) p.cyl(steel, 3.62 - (y - 52) * 0.0218, 3.6 - (y - 52) * 0.0218, 0.18, -24.4, y, 0, 28, true);
  // The vault of glass over all of it, set back from the brick; its ribs stand outside.
  const line = [18.4, 33.2, 18.4, 47], rib: number[] = []; for (let i = 0; i <= 12; i++) { const a = (i / 12) * (Math.PI / 2); rib.push(Math.cos(a) * 18.4, 47 + Math.sin(a) * 18); } p.vault(glass, [...line, ...rib.slice(2)], -33.5, 33.5, 0, 'z', glass);
  for (let k = 0; k <= 10; k++) { const z = -33.5 + 6.7 * k; for (const e of [-1, 1]) for (let i = 0; i < 12; i++) p.bar(steel, [e * rib[i * 2], rib[i * 2 + 1], z], [e * rib[i * 2 + 2], rib[i * 2 + 3], z], 0.3, 0.34, k > 0 && k < 10); }
  // The yellow sign on the river's side, south of the chimney, on its frame.
  const sign = lettering('mon-domino-sign', [{ text: 'Domino', font: 'italic 700 $px Georgia, serif' }, { text: 'SUGAR', font: '700 $px Georgia, serif' }], '#f2c230', 20, 12.5);
  p.quad(sign, [[-21.4, 46.6, 10.5], [-21.4, 46.6, 30.5], [-21.4, 59.1, 30.5], [-21.4, 59.1, 10.5]], [0, 1, 1, 0], [0, 0, 1, 1], true); for (const z of [12, 18, 24, 30]) { p.rod(steel, [-21.1, 44.5, z], [-21.1, 57.5, z], 0.12, 5, true); p.rod(steel, [-21.1, 55, z], [-17.6, 46.5, z], 0.1, 5, true); }
  p.solidBox(-22.15, 1.2, -38.3, 38.3, 0, 45.2); p.solidBox(1.2, 22.15, -38.3, 38.3, 0, 34.5); p.solidBox(-18.4, 18.4, -33.5, 33.5, 34, 58); p.solidBox(-27.3, -22, -4.65, 4.65, 0, 49.5); p.solidBox(-27.4, -21.4, -3, 3, 49.5, 80);
  return p.done();
}

/**
 * Kingsbridge Armory, the Bronx (Pilcher & Tachau, 1917): a drill hall of 180 by 90 m under a curved roof of metal, 38.7 m to its ridge, with a strip of
 * windows where the roof takes a step; before it to the south the brick head house with two round towers. Heights: laser survey of 2014.
 */
export function kingsbridgeArmory(): Built {
  const p = new Parts(), A = 0x84432f, B = 0x74392a, cap = solidMat('mon-armory-stone', 0xb5a68f, 0.9, 0), brick = solidMat('mon-armory-brick', A, 0.92, 0), metal = pattern('mon-armory-roof', 6, 1.5, [64, 16], (x) => (x < 0.35 ? 0x5e5a53 : 0x7d7a72), 0.7, 0.15), panes = pattern('mon-armory-panes', 1.5, 3.7, [24, 48], (x, y) => (mod(x, 0.75) < 0.09 || mod(y, 1.23) < 0.09 ? 0x8b8f88 : 0x46545a), 0.4), cone = solidMat('mon-armory-cone', 0x7f9a92, 0.65, 0.2), sheet = pattern('mon-armory-end', 1.2, 8, [16, 8], (x) => (x < 0.6 ? 0x89968c : 0x7d8a80), 0.75, 0.1);
  // Brick with narrow round-headed windows, and the wall's own piers.
  const wall = pattern('mon-armory-wall', 7.5, 14, [96, 160], (x, y) => { const u = Math.abs(Math.abs(x - 3.75) - 1.35); if (x < 0.8) return B; if (inArch(u, y, 0.5, 6.4, 9.2) || (u < 0.45 && y > 1.6 && y < 3.6)) return 0x2f3436; return (y > 4.6 && y < 4.95) || (y > 11.4 && y < 11.7) ? 0xa99a84 : A; }, 0.92);
  const crown = (x0: number, z0: number, x1: number, z1: number, y: number, d = 0.7) => { const l = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(l / 3)), t = Math.atan2(-(z1 - z0), x1 - x0); for (let i = 0; i < n; i++) { const q = (i + 0.5) / n; p.box(brick, l / n - 1.1, 1.1, d, x0 + (x1 - x0) * q, y, z0 + (z1 - z0) * q, t, true); } };
  const X = 90, Z = 45;
  p.walls(wall, -X, X, -Z, Z, -0.5, 13.5); for (const e of [-1, 1]) { p.span(cap, -X - 0.2, X + 0.2, 13.4, 13.8, e * Z - 0.4, e * Z + 0.4); crown(-X, e * Z, X, e * Z, 13.8); }
  // The roof: up from the wall in a curve, a strip of windows, and on to the ridge.
  p.vault(metal, [44.6, 13.4, 44.3, 17.8, 43, 21, 40.6, 23.9, 37, 26, 34.9, 26.8], -X, X, 0, 'x', sheet); p.vault(panes, [34.9, 26.8, 34.9, 30.5], -X, X, 0, 'x', sheet); p.vault(metal, [36, 30.3, 0, 38.7], -X, X, 0, 'x', sheet);
  // Its two ends: a band of brick along the curve, and tall windows in the metal.
  const arc: [number, number][] = [[44.6, 13.4], [44.3, 17.8], [43, 21], [40.6, 23.9], [37, 26], [34.9, 26.8], [34.9, 30.6], [0, 39]];
  for (const e of [-1, 1]) { for (const s of [-1, 1]) for (let i = 0; i + 1 < arc.length; i++) p.bar(brick, [e * X, arc[i][1], s * arc[i][0]], [e * X, arc[i + 1][1], s * arc[i + 1][0]], 1.1, 1.3); for (let z = -28; z <= 28; z += 8) { const h = 15.5, x = e * (X + 0.1), a = z - 2.6 * e, b = z + 2.6 * e; p.wall(panes, x, b, x, a, 15.2, 15.2 + h - Math.abs(z) * 0.16); } }
  // The head house, its middle higher, turrets at its corners.
  p.walls(wall, -56, 56, Z, 60, -0.5, 13.5); p.span(cap, -56.2, 56.2, 13.3, 13.7, Z, 60.2); crown(-56, 60, 56, 60, 13.7); p.walls(brick, -12, 13.6, Z, 60.6, 13, 17.2); p.span(cap, -12.3, 13.9, 17, 17.4, Z, 60.9); crown(-12, 60.6, 13.6, 60.6, 17.4);
  const o = (x: number, z: number, r: number) => ngon(10, r, 0, x, z);
  for (const x of [-59.8, 59.4]) { p.cyl(brick, 3.2, 3.2, 15, x, -0.5, 51.5, 20); p.cyl(cap, 3.5, 3.5, 0.5, x, 14.5, 51.5, 20); p.cyl(cone, 3.5, 0.9, 6.3, x, 15, 51.5, 20); p.cyl(solidMat('mon-iron-white', 0xe9ebe8, 0.55, 0.05), 0.8, 0.8, 1.8, x, 21.3, 51.5, 8); p.cyl(cone, 1, 0.05, 2.6, x, 23.1, 51.5, 10); p.solid(o(x, 51.5, 3.2), 0, 21); }
  const slit = pattern('mon-armory-tower', 5, 23, [48, 192], (x, y) => (Math.abs(x - 2.5) < 0.28 && ((y > 5 && y < 7.4) || (y > 11 && y < 13.4) || (y > 17 && y < 19.4)) ? 0x2f3436 : A), 0.92);
  for (const x of [-8.5, 10.1]) {
    const z = 63.2; p.turned(slit, [5, -0.5, 4.9, 22.5], x, z, 28, 6, 5); p.lathe(brick, [4.9, 22.3, 5.5, 23.6, 5.5, 25], x, 0, z, 28); p.lathe(cap, [5.6, 25, 5.6, 25.4, 4.5, 26.6], x, 0, z, 28); p.cyl(brick, 4.4, 4.4, 5.8, x, 26, z, 28); p.cyl(cap, 4.6, 4.6, 0.5, x, 31.6, z, 28); p.cyl(cone, 4.6, 0.05, 9.6, x, 32.1, z, 28);
    p.solid(o(x, z, 5.1), 0, 32);
  }
  p.solidBox(-X, X, -Z, Z, 0, 21); p.solidBox(-X, X, -35, 35, 21, 31); p.solidBox(-56, 56, Z, 60, 0, 13.7); return p.done();
}

/**
 * Two Penn Plaza as PENN 2, since its rebuilding by MdeAS (2023): a slab of 42.5 by 107.4 m, 125.6 high (survey), in a new skin of pale glass with its
 * floors as white lines, dark deep frames in the top floors, and toward Seventh Avenue a glass front hung out over the sidewalk on slanting columns.
 */
export function penn2(): Built {
  const p = new Parts(), white = solidMat('mon-penn-white', 0xe4e7e7, 0.5, 0.1), roof = solidMat('mon-penn-roof', 0x85868a, 0.95, 0), bronze = 0x3b3632, F = 3.9;
  const skin = pattern('mon-penn-skin', 6, F, [64, 64], (x, y) => (y < 0.42 ? 0xe6eaeb : y < 1.05 ? 0xb9c7ce : mod(x, 1.5) < 0.05 ? 0xc3ced3 : y > 3.78 ? 0x788a95 : 0x93a9b6), 0.2, 0.3), deep = pattern('mon-penn-frames', 3, F * 2, [48, 96], (x, y) => (x < 0.55 || y < 0.6 ? bronze : mod(y, F) < 0.3 ? 0x5a5a58 : 0x5f717b), 0.4, 0.3), front = pattern('mon-penn-front', 3, 6.7, [48, 96], (x, y) => (y < 0.35 ? 0xe6eaeb : x < 0.07 ? 0xb7c9c4 : 0x8fb0ab), 0.14, 0.3), lobby = pattern('mon-penn-lobby', 3, 10, [32, 64], (x, y) => (x < 0.12 || Math.abs(y - 5) < 0.12 ? 0x4c4a46 : 0x7a6a55), 0.3, 0.2);
  const X = 21.25, Z = 53.7, H = 125.6;
  p.walls(lobby, -X + 0.6, X - 1.5, -Z + 0.6, Z - 0.6, -0.5, 10.5); p.walls(deep, -X, X, -Z, Z, 24.6, 32.4); p.walls(skin, -X, X, -Z, Z, 10.5, 24.6); p.walls(skin, -X, X, -Z, Z, 32.4, 113.9); p.walls(deep, -X, X, -Z, Z, 113.9, 121.7);
  p.walls(white, -X - 0.15, X + 0.15, -Z - 0.15, Z + 0.15, 121.7, H); p.span(roof, -X, X, H - 1.6, H - 1.2, -Z, Z); p.span(white, -9, 9, H - 1.5, 131.5, -24, 24); p.span(white, -X, X, 10.2, 10.6, -Z, Z);
  // The front over the avenue, on its columns.
  const x1 = 33.5, z1 = 49; p.walls(front, X - 0.5, x1, -z1, z1, 10.9, 24.3); p.span(white, X - 0.5, x1 + 0.3, 10.2, 10.9, -z1 - 0.3, z1 + 0.3); p.span(white, X - 0.5, x1 + 0.3, 24.3, 24.8, -z1 - 0.3, z1 + 0.3);
  for (let i = 0; i < 6; i++) { const z = -40 + i * 16; for (const e of [-1, 1]) p.rod(white, [x1 - 5, 0, z], [x1 - 2.2, 10.3, z + e * 4], 0.42, 8); }
  p.solidBox(-X, X, -Z, Z, 0, H); p.solidBox(X, x1, -z1, z1, 10.2, 24.8); return p.done();
}

/**
 * Bergdorf Goodman, Fifth Avenue between 57th and 58th streets (Buchman & Kahn, 1928): white marble; at each end a pavilion of eight floors with a steep
 * gray mansard, between them a lower front with a row of dormers. 38.5 by 61 m; eaves and roofs after the laser survey. x: to the avenue, z: to 57th Street.
 */
export function bergdorf(): Built {
  const p = new Parts(), M = 0xdcd8cd, marble = solidMat('mon-bergdorf', M, 0.8, 0), slate = solidMat('mon-bergdorf-slate', 0x5d636a, 0.75, 0.1), flat = solidMat('mon-bergdorf-roof', 0x8c8880, 0.95, 0), glass = solidMat('mon-bergdorf-glass', 0x353c42, 0.3, 0.2);
  // Windows in threes on every floor; show windows at the street under a string course.
  const floors = pattern('mon-bergdorf-wall', 5.5, 3.65, [96, 64], (x, y) => { const u = x - 2.75, q = mod(u + 0.75, 1.5) - 0.75; return Math.abs(u) < 2.05 && Math.abs(q) < 0.5 && y > 0.8 && y < 2.9 ? (Math.abs(y - 1.9) < 0.05 ? 0x74777a : 0x343b41) : y < 0.1 ? 0xc6c1b5 : M; }, 0.8), street = pattern('mon-bergdorf-shops', 5.5, 6.4, [96, 96], (x, y) => { const u = Math.abs(x - 2.75); return u < 1.75 && y > 0.8 && y < 4.7 ? (u > 1.62 || y > 4.5 ? 0x8a7a55 : 0x5a5346) : y > 5.9 ? 0xc6c1b5 : M; }, 0.7);
  const block = (x0: number, x1: number, z0: number, z1: number, h: number) => { p.walls(street, x0, x1, z0, z1, -0.5, 5.9); p.walls(floors, x0, x1, z0, z1, 5.9, h); p.span(marble, x0 - 0.15, x1 + 0.15, 5.7, 6.1, z0 - 0.15, z1 + 0.15); p.solidBox(x0, x1, z0, z1, 0, h); };
  // A steep roof around a flat one; `lean` how far each side goes in: east, south, west, north.
  const mansard = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, [e, s, w, n]: number[]) => {
    const a: P3[] = [[x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0]], b: P3[] = [[x0 + w, y1, z1 - s], [x1 - e, y1, z1 - s], [x1 - e, y1, z0 + n], [x0 + w, y1, z0 + n]];
    p.faces(slate, [0, 1, 2, 3].map((i) => [a[i], a[(i + 1) % 4], b[(i + 1) % 4], b[i]])); p.faces(flat, [[b[0], b[1], b[2], b[3]]]); p.span(marble, x0 - 0.45, x1 + 0.45, y0 - 0.55, y0 + 0.1, z0 - 0.45, z1 + 0.45); p.span(slate, x0 + w - 0.2, x1 - e + 0.2, y1 - 0.15, y1 + 0.25, z1 - s - 0.3, z1 - s + 0.2); p.span(slate, x1 - e - 0.3, x1 - e + 0.2, y1 - 0.15, y1 + 0.25, z0 + n, z1 - s);
  };
  // A dormer on the side toward the avenue (`side` 0), 57th Street (1) or 58th Street (2).
  const dormer = (side: number, at: number, face: number, y: number, h: number) => { const t = [Math.PI / 2, 0, Math.PI][side], put = (m: THREE.Material, w: number, k: number, d: number, up: number, out: number) => { const c = Math.sin(t) * out, s = Math.cos(t) * out; p.box(m, w, k, d, side === 0 ? face + c : at, y + up, side === 0 ? at : face + s, t); }; put(slate, 2, h, 2, 0, -1.2); put(glass, 1.3, h - 0.9, 0.1, 0.45, -0.15); put(marble, 2.3, 0.25, 2.2, h, -1.1); };
  const W = -19.25, E = 19.25, N = -30.5, S = 30.5, a = -13, b = 17.6;
  block(W - 2, E, N, a, 32); mansard(W - 2, E, N, a, 32, 39.8, [2.6, 0.2, 0.2, 2.6]); block(W, E, b, S, 31.2); mansard(W, E, b, S, 31.2, 38, [2.4, 2.4, 0.2, 0.2]); block(W, E, a, b, 25.8); mansard(W, E, a, b, 25.8, 29.6, [2, 0, 0, 0]); p.walls(floors, W, 11.7, a, b, 29.4, 35.6); p.span(flat, W, 11.7, 35.3, 35.7, a, b);
  for (let i = 0; i < 9; i++) dormer(0, a + 2 + i * 3.35, E, 26.2, 2.5); for (const z of [-27, -21.75, -16.5]) dormer(0, z, E, 32.5, 3); for (const z of [20.6, 24, 27.5]) dormer(0, z, E, 31.7, 3); for (let i = 0; i < 7; i++) { dormer(2, W + 1 + i * 5.7, N, 32.5, 3); if (i < 7) dormer(1, W + 2.5 + i * 5.5, S, 31.7, 3); }
  // Chimneys and the machines' house on the roof, where the survey has them.
  p.span(flat, -16.5, -6.5, 39, 47.5, -4.5, 6); p.span(flat, -6, 6.5, 35.6, 38.4, -1.5, 14); p.solidBox(W, E, N, S, 25, 36); return p.done();
}

/**
 * The Solow Building, 9 West 57th Street (Gordon Bunshaft, 1974): 204.5 m of black-brown glass between edges of pale travertine. Toward both streets it
 * comes forward in a curve from the twentieth floor down, by 10 m (laser survey of 2014); its narrow ends show the crossed bars that hold it. z: to 57th Street.
 */
export function solow(): Built {
  const p = new Parts(), stone = solidMat('mon-solow-stone', 0xd2c8b4, 0.75, 0), roof = solidMat('mon-solow-roof', 0x4a4844, 0.95, 0), bar = solidMat('mon-solow-bar', 0x4d463f, 0.5, 0.3), X = 37.8, T = 1.5, F = 3.95;
  const glass = pattern('mon-solow-glass', 8.6, F, [128, 48], (x, y) => (x < 0.16 ? 0x131110 : mod(x, 1.43) < 0.06 || y < 0.07 ? 0x1a1715 : y < 1.1 ? 0x272220 : 0x2f2925), 0.6, 0), hall = pattern('mon-solow-hall', 4, 6, [32, 48], (x) => (x < 0.12 ? 0x3a3733 : 0x5a5148), 0.35, 0.1);
  // (Its glass is dark: it gives back little of the sky.)
  glass.envMapIntensity = 0.3;
  // Half its depth and the height, from the canopy up.
  const line = [25.8, 6.4, 23.7, 9, 22.3, 13, 21.2, 19, 20.2, 26, 18.7, 34, 17.4, 44, 16.5, 56, 16, 70, 15.9, 84, 15.9, 203.5];
  p.vault(glass, line, -X + T, X - T, 0, 'x'); p.span(roof, -X, X, 202.6, 203, -15.6, 15.6); p.span(stone, -X, X, 203, 204.5, 15.4, 16.1); p.span(stone, -X, X, 203, 204.5, -16.1, -15.4);
  for (const e of [-1, 1]) {
    // An edge of stone along each side of both faces, going down with the curve; the narrow end between them, set back a little.
    for (const s of [-1, 1]) for (let i = 0; i + 3 < line.length; i += 2) { const [a, y0, b, y1] = line.slice(i, i + 4), x0 = e > 0 ? X - T : -X, x1 = x0 + T, d = 1.6, P = (x: number, q: number, y: number): P3 => [x, y, s * q]; const turn = (f: [P3, P3, P3, P3]) => (s > 0 ? f : ([...f].reverse() as [P3, P3, P3, P3]));
      p.quad(stone, turn([P(x0, a + 0.25, y0), P(x1, a + 0.25, y0), P(x1, b + 0.25, y1), P(x0, b + 0.25, y1)]), [0, 1, 1, 0], [0, 0, 1, 1]); p.quad(stone, turn([P(x1, a + 0.25, y0), P(x1, a - d, y0), P(x1, b - d, y1), P(x1, b + 0.25, y1)]), [0, 1, 1, 0], [0, 0, 1, 1]); p.quad(stone, turn([P(x0, a - d, y0), P(x0, a + 0.25, y0), P(x0, b + 0.25, y1), P(x0, b - d, y1)]), [0, 1, 1, 0], [0, 0, 1, 1]); }
    const x = e * (X - 0.9); for (let i = 0; i + 3 < line.length; i += 2) { const [a, y0, b, y1] = line.slice(i, i + 4), f: [P3, P3, P3, P3] = [[x, y0, a - 0.2], [x, y0, -a + 0.2], [x, y1, -b + 0.2], [x, y1, b - 0.2]]; p.quad(glass, e > 0 ? f : ([f[1], f[0], f[3], f[2]] as [P3, P3, P3, P3]), e > 0 ? [-a, a, b, -b] : [-a, a, b, -b], [y0, y0, y1, y1]); }
    for (let k = 0; k < 6; k++) { const y0 = 20 + k * 30.4, y1 = y0 + 30.4, q = (y: number) => (y < 34 ? 17.6 : y < 60 ? 15.2 : 14.2); for (const s of [-1, 1]) p.bar(bar, [x + e * 0.15, y0, s * q(y0)], [x + e * 0.15, y1, -s * q(y1)], 0.4, 0.9, true); }
    // The canopy of stone over the sidewalk, on slanting piers, and the glass hall under it.
    p.span(stone, -X, X, 3.9, 6.5, e > 0 ? 23.4 : -26.1, e > 0 ? 26.1 : -23.4); p.span(stone, -X, X, 5.6, 6.3, e > 0 ? 15 : -24, e > 0 ? 24 : -15);
    for (let i = 0; i < 9; i++) { const u = -X + 1.2 + (i * (X * 2 - 2.4)) / 8; p.bar(stone, [u, -0.3, e * 20.6], [u, 5.8, e * 23.6], 1.5, 1.9); }
  }
  p.walls(hall, -X + 1, X - 1, -17, 17, -0.4, 5.7); p.solidBox(-X, X, -17, 17, 0, 204.5); p.solidBox(-X, X, -21, 21, 6, 26); p.solidBox(-X, X, -26, 26, 4, 7);
  return p.done();
}

export const CITY_BUILDERS: Record<string, () => Built> = { dominoRefinery, kingsbridgeArmory, penn2, bergdorf, solow };
