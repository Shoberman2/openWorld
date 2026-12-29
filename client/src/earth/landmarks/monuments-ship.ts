// The Intrepid Museum at Pier 86: the aircraft carrier USS Intrepid (1943; 872 feet over all, 101 feet wide at the waterline), the submarine
// Growler (1958) and Concorde beside her. Outlines of decks, island and aircraft are OpenStreetMap's, heights the laser survey's of 2014,
// counted from the pier (2.6 m above the sea's zero; the water lies 3.2 m under it). -z is the bow, toward the city; x is starboard.
import * as THREE from 'three';
import { solidMat, type Built } from './kit.ts';
import { lettering } from './monuments-city.ts';
import { Parts, type P3 } from './monument-parts.ts';
import { plate } from './monuments-halls.ts';

const DECK = 14, SEA = -3.2;
/** The edge of the flight deck: the angled deck to port, both elevators, the two arms at the bow. */
const FLIGHT = [-7, -131.7, -0.7, -131.4, 0.2, -138.9, 2.1, -138.7, 1.8, -131.8, 16.5, -130.6, 17.5, -138, 19.4, -138, 18.9, -130.8, 22.3, -129.9, 23.9, -127.1, 21.3, -96.4, 25.3, -93.1, 25.3, -90.1, 23.6, -89.2, 23.5, -84.2, 23.1, -80, 22.5, -74.4, 20.3, -74.4, 19.9, -53.4, 18.4, -44.5, 20.6, -43.5, 20.6, -32,
  17.8, -31.6, 19.2, -19.9, 19, -9.1, 17.3, 0.5, 15.3, 13.2, 17.5, 15.7, 16, 42.3, 18.1, 63.2, 15.8, 81, 10.3, 85.9, 9.6, 101.3, 12.9, 108.3, 12.2, 114.3, 8.1, 118.6, 9.3, 134.3, -19.8, 137.4, -26.5, 80.2, -31.2, 22.5, -31.3, 1.4, -29, -5.9, -28.2, -23.6, -16.2, -25.4, -14.9, -40.2, -12.9, -63.6, -9.3, -129];
/** Where along her: the hull's middle, half its width at the water and under the flight deck, how far the frame leans forward up there. */
const FRAMES = [[-125, 0.3, 7.5, -6.5], [-118, 2.4, 9.6, -3.5], [-106, 5.6, 11.4, -1.5], [-90, 9.6, 12.9, 0], [-70, 13.2, 14.2, 0], [-45, 15.2, 15.3, 0], [0, 15.4, 15.6, 0], [55, 15.4, 15.6, 0], [90, 14.4, 15.4, 0], [112, 11.4, 14.8, 0], [126, 7.6, 14, 1], [131, 4.6, 13, 3.5]];
/** Half of an aircraft seen from above, nose first: across and along, as shares of its span and length. */
const SWEPT = [0, 0.5, 0.05, 0.3, 0.09, 0.08, 0.5, -0.2, 0.5, -0.3, 0.09, -0.2, 0.06, -0.33, 0.22, -0.43, 0.22, -0.49, 0, -0.47], STRAIGHT = [0, 0.5, 0.06, 0.28, 0.08, 0.16, 0.5, 0.08, 0.5, -0.05, 0.08, -0.08, 0.04, -0.34, 0.3, -0.38, 0.3, -0.45, 0, -0.47];
const DELTA = [0, 0.5, 0.05, 0.3, 0.12, 0.05, 0.5, -0.34, 0.5, -0.38, 0.08, -0.4, 0, -0.48], A12 = [0, 0.5, 0.08, 0.27, 0.12, -0.02, 0.24, -0.12, 0.3, -0.03, 0.36, -0.27, 0.49, -0.45, 0.2, -0.45, 0, -0.5], CONCORDE = [0, 0.5, 0.06, 0.41, 0.06, 0.22, 0.1, 0.15, 0.3, -0.08, 0.46, -0.17, 0.5, -0.25, 0.46, -0.27, 0.05, -0.28, 0, -0.5];
/** On deck (OpenStreetMap): x, z, where the nose points (degrees from the bow, to starboard), length, span, shape, color. */
const PLANES: [number, number, number, number, number, number[], number][] = [
  [-4.1, -113.9, 184, 29.6, 16.2, A12, 0x1f2124], [-4.9, -77.9, 174, 13.8, 8.5, DELTA, 0x9aa7ae], [14.7, -118, 196, 19, 10.5, SWEPT, 0xb9bec0], [13.7, -103, 216, 17.5, 7.9, STRAIGHT, 0xc3c7c6], [12.8, -92.2, 230, 13.9, 9.8, SWEPT, 0xd2d4d1], [-5, -92.2, 172, 13.8, 9.6, SWEPT, 0x8f9aa1],
  [12.7, -57.7, 230, 18.2, 11.4, SWEPT, 0xc9ccca], [-21, 32.1, 118, 14.2, 7.7, DELTA, 0xa9b0b2], [11.7, -70.2, 240, 12.8, 9.3, STRAIGHT, 0xc2c6c5], [-23.4, 11.3, 126, 18.8, 9, SWEPT, 0xb0b6b8], [-21.3, 2.6, 136, 14.1, 9.6, SWEPT, 0x4a5a78], [-19.9, 22.7, 58, 11.4, 9.9, SWEPT, 0xb4babc], [-24.3, -16.8, 142, 7, 10, STRAIGHT, 0xd8b23c],
  [-10.7, -25.9, 116, 11.9, 7.5, SWEPT, 0x7e888c], [10.7, -41.2, 222, 11, 7.3, STRAIGHT, 0xc6c9c7], [-20.2, 40.9, 130, 11, 10.4, STRAIGHT, 0x2f5aa8], [13.4, -84.8, 236, 13.9, 4.4, SWEPT, 0x3b4f74],
];
const HELICOPTERS: [number, number, number, number, number][] = [[-10.3, -34.6, 258, 10.4, 0x5c6350], [-9.8, -47.7, 254, 12.7, 0xe5e3dc], [-10.2, -38.4, 248, 11.8, 0x4f5945], [-11.2, -42.6, 250, 12.8, 0x55604a]];

export function intrepid(): Built {
  const p = new Parts(), gray = solidMat('ship-gray', 0x929ca3, 0.7, 0.2), dark = solidMat('ship-dark', 0x33383c, 0.7, 0.2), deck = solidMat('ship-deck', 0x5b6064, 0.95, 0), white = solidMat('ship-white', 0xe4e4df, 0.8, 0), glass = solidMat('ship-glass', 0x1f2a30, 0.25, 0.3), steel = solidMat('ship-steel', 0x7d868c, 0.6, 0.35), cloth = solidMat('ship-cloth', 0xd4d5d2, 0.85, 0);
  // The hull, frame by frame: narrow at the water toward the bow, wide under the flight deck (the flare).
  const Y = [SEA - 1.4, SEA + 0.7, 1.5, 6, 11.9], at = (f: number[], y: number, e: number): P3 => { const t = Math.max(0, (y - SEA) / (11.9 - SEA)); return [1 - 0.045 * f[0] + e * (f[1] + (f[2] - f[1]) * t ** 1.5), y, f[0] + f[3] * t]; };
  const sides: P3[][] = [], boot: P3[][] = [];
  for (let i = 0; i < FRAMES.length - 1; i++) for (let j = 0; j < Y.length - 1; j++) for (const e of [-1, 1]) { const a = FRAMES[i], b = FRAMES[i + 1], q = [at(a, Y[j], e), at(b, Y[j], e), at(b, Y[j + 1], e), at(a, Y[j + 1], e)]; for (const t of [[q[0], q[1], q[2]], [q[0], q[2], q[3]]]) (j ? sides : boot).push(e < 0 ? t : [...t].reverse()); }
  for (const [f, turn] of [[FRAMES[0], false], [FRAMES.at(-1)!, true]] as const) for (let j = 0; j < Y.length - 1; j++) { const q = [at(f, Y[j], 1), at(f, Y[j], -1), at(f, Y[j + 1], -1), at(f, Y[j + 1], 1)]; (j ? sides : boot).push(turn ? q.reverse() : q); }
  p.faces(gray, sides); p.faces(dark, boot);
  // The gallery deck under the edge of the flight deck, the flight deck, its marks.
  plate(p, gray, FLIGHT, 11.9, 1.7); plate(p, deck, FLIGHT, 13.6, DECK - 13.6);
  const mark = (a: number, b: number, c: number, d: number, w: number) => { const l = Math.hypot(c - a, d - b), u = ((d - b) / l) * w / 2, v = (-(c - a) / l) * w / 2; plate(p, white, [a - u, b - v, c - u, d - v, c + u, d + v, a + u, b + v], DECK, 0.03, true); };
  for (let i = 0; i < 9; i++) mark(4.4 - i * 0.5, -124 + i * 10.4, 4.1 - i * 0.5, -118 + i * 10.4, 0.5); mark(-8.6, 58, -21.6, -20, 0.5); mark(4, 50, -9, -26, 0.5);
  const number = lettering('ship-11', [{ text: '11', font: '700 $px Arial, sans-serif' }], '#ecebe5', 9, 12); p.quad(number, [[1, DECK + 0.05, -112], [10, DECK + 0.05, -112], [10, DECK + 0.05, -124], [1, DECK + 0.05, -124]], [0, 1, 1, 0], [0, 0, 1, 1], true);
  // Doors of the hangar in her sides, boats' sponsons, the anchors.
  for (const e of [-1, 1]) for (const z of [-62, -40, -10, 22, 44, 92]) p.box(dark, 0.3, 5, 9, 1 - 0.045 * z + e * (z > 80 ? 15.25 : z < -50 ? 14.75 : 15.6), 4.2, z, 0, true); for (const [x, z] of [[17.4, -56], [17, 26], [-16.6, -48], [-15.8, 50]]) p.span(gray, x - 2.6, x + 2.6, 8, 9.4, z - 7, z + 7);
  // The starboard elevator, let down to the hangar; the port one is part of the deck.
  plate(p, steel, [13, 63.4, 25.5, 63.7, 24.3, 81.5, 12.4, 81], 4.8, 0.8); for (const z of [63.6, 80.8]) p.span(gray, 15, 17.6, 0, 13.6, z - 0.4, z + 0.4);
  // The island: a base, the bridges at its forward end, the funnel, the mast, the gun directors.
  plate(p, gray, [9.1, 9.9, 7.4, 4.1, 7.6, -1.6, 9.3, -2.5, 10, -11, 10.3, -14.3, 8.8, -19.5, 9.9, -25.5, 11.6, -28.1, 14.5, -28.4, 16.9, -25, 17.4, -15.2, 16.2, -14.1, 16.6, -6.1, 14.8, -1.2, 16.6, -0.8, 15.5, 4.8, 14.6, 10.5], DECK, 6.4); plate(p, gray, [9, 9, 8.4, 0, 10.6, -4, 10.4, -20, 11, -25, 13.4, -26.4, 15.8, -24.6, 16, -12, 14.8, -4, 14.8, 8], 20.4, 3.2);
  plate(p, steel, [8.6, -14.5, 8.6, -25, 11, -28.4, 15, -28.4, 17.6, -25, 17.6, -14.5], 20.2, 0.35); plate(p, glass, [10.6, -16.5, 10.6, -23.4, 12, -25, 14.4, -25, 15.8, -23.4, 15.8, -16.5], 23.6, 1.5); plate(p, gray, [10.2, -16, 10.2, -23.8, 11.8, -25.5, 14.6, -25.5, 16.2, -23.8, 16.2, -16], 25.1, 1.5); plate(p, steel, [8.6, -15.4, 8.6, -21, 17.4, -21, 17.4, -15.4], 26.6, 0.3);
  p.add(gray, new THREE.CylinderGeometry(2.3, 2.7, 10, 16).scale(1, 1, 2.3).translate(12.1, 28.4, -2.4)); p.add(dark, new THREE.CylinderGeometry(2.42, 2.42, 1.2, 16).scale(1, 1, 2.3).translate(12.1, 33, -2.4)); p.cyl(gray, 2.6, 2.4, 2.8, 11.7, 23.6, 7.3, 14); p.cyl(steel, 1.6, 1.6, 1.6, 11.7, 26.4, 7.3, 10); p.cyl(gray, 2.6, 2.6, 5, 11.1, DECK, 13.2, 14); p.box(steel, 3.4, 1.8, 3.4, 13, 26.9, -18.4);
  for (const [x, z] of [[10.9, -10.4], [13.7, -10.4], [12.3, -13.6]]) p.rod(steel, [x, 23.6, z], [12.3, 43, -11.6], 0.24, 6); p.rod(steel, [12.3, 42, -11.6], [12.3, 53, -11.6], 0.16, 6); for (const [y, r] of [[31, 2.6], [37, 2.1], [42.6, 1.5]]) p.cyl(steel, r, r, 0.3, 12.3, y, -11.6, 10); p.bar(steel, [6.8, 39.6, -11.6], [17.8, 39.6, -11.6], 0.2);
  p.box(steel, 6.4, 2.2, 0.35, 12.3, 43.4, -11.6, 0.5); p.box(steel, 3.6, 2.6, 0.35, 12.3, 34, -14.2, -0.3); const side = lettering('ship-11', [{ text: '11', font: '700 $px Arial, sans-serif' }], '#ecebe5', 9, 12); p.quad(side, [[17.55, 15, -16.6], [17.55, 15, -22.4], [17.05, 19.8, -22.4], [17.05, 19.8, -16.6]], [0, 1, 1, 0], [0, 0, 1, 1], true);
  // Aircraft: wings of the map's outline, a body, a fin, wheels.
  const place = (x: number, z: number, turn: number, base: number) => { const t = (turn * Math.PI) / 180, s = Math.sin(t), c = Math.cos(t); return (u: number, v: number, y: number): P3 => [x + s * v + c * u, base + y, z - c * v + s * u]; };
  const plane = ([x, z, turn, long, wide, half, color]: (typeof PLANES)[number], base = DECK, up = 1) => {
    const m = solidMat(`ship-plane-${color.toString(16)}`, color, 0.55, 0.15), at = place(x, z, turn, base), o: number[] = [], r = Math.min(long * 0.042, 1.45), y = up * (1.1 + r); for (let i = 0; i < half.length; i += 2) o.push(half[i] * wide, half[i + 1] * long); for (let i = half.length - 4; i > 0; i -= 2) o.push(-half[i] * wide, half[i + 1] * long);
    const flat: number[] = []; for (let i = 0; i < o.length; i += 2) { const q = at(o[i], o[i + 1], 0); flat.push(q[0], q[2]); } plate(p, m, flat, base + y - 0.12, 0.24);
    const l = [0.02, -0.48, 0.75, -0.4, 1, -0.2, 1, 0.12, 0.8, 0.3, 0.42, 0.42, 0.02, 0.5], g = new THREE.LatheGeometry(l.reduce<THREE.Vector2[]>((a, v, i) => (i % 2 ? a : [...a, new THREE.Vector2(v * r, l[i + 1] * long)]), []), 10).rotateX(-Math.PI / 2).rotateY((-turn * Math.PI) / 180).translate(x, base + y, z); p.add(m, g);
    const fin: P3[] = [at(0, -0.26 * long, y + r * 0.6), at(0, -0.46 * long, y + r * 0.5), at(0, -0.5 * long, y + long * 0.17), at(0, -0.43 * long, y + long * 0.17)]; p.faces(m, [fin, [...fin].reverse()]); if (half !== CONCORDE && half !== A12) p.box(glass, r * 0.9, r * 0.7, long * 0.12, at(0, 0.27 * long, 0)[0], base + y + r * 0.45, at(0, 0.27 * long, 0)[2], (-turn * Math.PI) / 180, true);
    for (const [u, v] of [[0, 0.3], [-0.14 * wide, -0.08], [0.14 * wide, -0.08]]) p.rod(dark, at(u, v * long, 0), at(u, v * long, y), 0.14, 5, true);
  };
  for (const q of PLANES) plane(q);
  for (const [x, z, turn, long, color] of HELICOPTERS) { const m = solidMat(`ship-plane-${color.toString(16)}`, color, 0.6, 0.1), at = place(x, z, turn, DECK), ry = (-turn * Math.PI) / 180, c = at(0, long * 0.2, 0), rotor = at(0, long * 0.14, 3.2); p.add(m, new THREE.SphereGeometry(1, 10, 7).scale(0.95, 1.15, long * 0.26).rotateY(ry).translate(c[0], DECK + 1.6, c[2])); p.bar(m, at(0, long * 0.05, 2), at(0, -long * 0.48, 2.5), 0.45); p.bar(m, at(0, -long * 0.47, 2.2), at(0, -long * 0.5, 4), 0.3); for (const w of [0.4, 1.97]) p.bar(dark, [rotor[0] - Math.cos(w) * long * 0.45, rotor[1], rotor[2] - Math.sin(w) * long * 0.45], [rotor[0] + Math.cos(w) * long * 0.45, rotor[1], rotor[2] + Math.sin(w) * long * 0.45], 0.24, 0.05); }
  // The pavilion of the space shuttle Enterprise: cloth over arches, highest over its middle. (Middle, half its width, its ridge along the ship.)
  const arch = [[60.6, -10.2, 9.2, 15.5], [66, -10.4, 9.4, 17.4], [74.9, -10, 9.6, 19.6], [75.6, -7.6, 14.6, 19.8], [84, -7.4, 14.6, 20.6], [92, -7.2, 13.9, 19.6], [104, -7, 13, 17.6], [116, -6.9, 12, 16.2], [130, -6.8, 11.2, 13]], ring = (a: number[]): P3[] => Array.from({ length: 11 }, (_, i) => { const t = (i / 10) * Math.PI; return [a[1] - Math.cos(t) * a[2], DECK + Math.sin(t) ** 0.8 * a[3], a[0]]; });
  const roof: P3[][] = []; for (let i = 0; i < arch.length - 1; i++) { const a = ring(arch[i]), b = ring(arch[i + 1]); for (let j = 0; j < 10; j++) roof.push([a[j], b[j], b[j + 1]], [a[j], b[j + 1], a[j + 1]]); } p.faces(cloth, roof); p.faces(cloth, [[...ring(arch[0])], ring(arch.at(-1)!).reverse()]);
  // The white tent on deck, and the stairs and elevator between pier and ship.
  p.vault(cloth, [8.4, 14, 8.4, 17.4, 5, 20, 0, 20.9], 20, 51, 4, 'z', cloth); p.span(steel, -41.4, -26.4, 0, 5.4, 103.4, 115.4); p.span(white, -36, -28, 5.4, 13.1, 106.4, 112); p.span(steel, -28.6, -20, 12.4, 14, 107.4, 111); p.span(white, -43.4, -33.2, 0, 6.4, 29.4, 40.4);
  // Pier 86: a deck of concrete on a dark edge.
  const pier = [-55.2, -155.4, -60.6, -37.8, -73.9, 140.5, -73.4, 144.1, -71.4, 148.1, -68.8, 149.4, -27.5, 152.3, -18.9, 27.1, -15.6, -29.5, -14.6, -46.7, -9, -152.4, -45.9, -154.8]; plate(p, solidMat('ship-pier', 0xb3afa6, 0.95, 0), pier, -1, 1); plate(p, dark, pier, -4.4, 3.4);
  // Growler: a round hull almost under water, two hangars for missiles on her bow, the sail.
  const black = solidMat('ship-black', 0x2a2d30, 0.6, 0.2), hull: P3[][] = [], sec = [[-107.4, 0.2], [-103, 2.6], [-96, 3.6], [-80, 4.2], [-50, 4.2], [-34, 3.2], [-20, 1.4], [-12.6, 0.2]], tube = (a: number[]): P3[] => Array.from({ length: 9 }, (_, i) => { const t = (i / 8) * Math.PI; return [-67.3 - (a[0] + 60) * 0.05 - Math.cos(t) * a[1], -4.7 + Math.sin(t) * a[1] * 1.02, a[0]]; });
  for (let i = 0; i < sec.length - 1; i++) { const a = tube(sec[i]), b = tube(sec[i + 1]); for (let j = 0; j < 8; j++) hull.push([a[j], b[j], b[j + 1]], [a[j], b[j + 1], a[j + 1]]); } p.faces(black, hull);
  p.span(black, -69, -65.6, -1.2, -0.3, -94, -24); for (const e of [-1, 1]) p.add(black, new THREE.CylinderGeometry(1.5, 1.7, 21, 10).rotateX(Math.PI / 2).translate(-66.6 + e * 1.7, -0.4, -91)); p.loft(black, [-1.1, 0, -0.9, -3.6, 0, -5.6, 0.9, -3.6, 1.1, 0, 0.7, 4, 0, 5.6, -0.7, 4], [1, -0.6, 0.94, 6.2, 0.9, 7.4], -67.7, -59); p.rod(steel, [-67.7, 7, -59], [-67.7, 10.4, -59], 0.2, 6); p.rod(steel, [-67.7, 7, -56.6], [-67.7, 9, -56.6], 0.15, 6);
  // Concorde, on the pier's river end.
  plane([-58.4, 118.5, 174, 61.7, 25.7, CONCORDE, 0xeceeed], 0, 1.9);
  // Whom she stops: the hull to the deck, and what stands on it.
  p.solid(pier, -4.4, 0); p.solid([-9, -129, 16, -130, 20, -96, 18, 60, 9, 134, -19.8, 137, -26, 80, -29, 0, -16, -26], SEA, DECK); p.solid(FLIGHT, 12, DECK); p.solidBox(8.6, 17, -28, 10, DECK, 26); p.solidBox(-20, 6, 61, 130, DECK, 26); p.solidBox(-70.8, -64, -106, -14, -5, -0.4); p.solidBox(-68.8, -66.6, -64, -54, -1, 7.4);
  return p.done();
}

export const SHIP_BUILDERS: Record<string, () => Built> = { intrepid };
