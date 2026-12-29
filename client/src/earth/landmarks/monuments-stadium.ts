// The soccer stadium at Willets Point (HOK, under construction since 2024, to open in July 2027; 25,000 seats): four stands around the pitch
// under one flat roof with solar panels, which is open over the grass and glass toward it; a gate as high as the house at the corner of
// Seaver Way, the Cube, with screens on its walls; two corners cut off and glazed. Outline and opening of the roof are OpenStreetMap's
// (relation 20046447), the height the city's record (31 m); the rest after HOK's pictures and photographs of July and October 2026.
// The middle is the pitch's; -z runs along Seaver Way to the north-northwest, -x is Seaver Way.
import * as THREE from 'three';
import { glowMat, solidMat, type Built } from './kit.ts';
import { lettering } from './monuments-city.ts';
import { Parts, both, type P3 } from './monument-parts.ts';

const TOP = 31, EAVE = 27.6;
/** The edge of the roof, its solid part's inner edge, and the opening over the pitch: x and z by turns. */
const ROOF = [85, 51, 83, -91, -36, -91, -75, -52, -76, 106, 29, 109], OPEN = [37, -45, 37, 45, 28, 54, -28, 54, -36, 46, -37, -46, -29, -53, 28, -54];
const SOLID = [50, 50, 50, -67, -46, -67, -52, -61, -50, 68, 32, 68];
const shape = (o: number[], hole?: number[]) => { const s = new THREE.Shape(), run = (q: THREE.Path, l: number[]) => { for (let i = 0; i < l.length; i += 2) if (i) q.lineTo(l[i], -l[i + 1]); else q.moveTo(l[i], -l[i + 1]); return q; }; run(s, o); if (hole) s.holes.push(run(new THREE.Path(), hole)); return s; };
/** Half its length across and along: a row of seats `o` meters behind the edge of the pitch, its corners cut off. */
const row = (o: number): [number, number][] => { const x = 37 + o, z = 55 + o, c = 6 + o * 0.62; return [[x, -z + c], [x, z - c], [x - c, z], [-x + c, z], [-x, z - c], [-x, -z + c], [-x + c, -z], [x - c, -z]]; };

export function willetsStadium(): Built {
  const p = new Parts(), dark = solidMat('sta-dark', 0x33393f, 0.6, 0.35), metal = solidMat('sta-metal', 0x4b545b, 0.55, 0.35), roof = solidMat('sta-roof', 0x5a656e, 0.8, 0.1), solar = solidMat('sta-solar', 0x2d3037, 0.35, 0.3), brick = solidMat('sta-brick', 0x6f7376, 0.95, 0), pale = solidMat('sta-pale', 0xb9b8b1, 0.95, 0);
  const seats = both('sta-seats', 0x7fb2dc, 0.75), step = both('sta-step', 0xa9aba9, 0.95), white = solidMat('sta-white', 0xf0f1ee, 0.8, 0), grass = solidMat('sta-grass', 0x4c8a3a, 1, 0), stripe = solidMat('sta-stripe', 0x5a9a45, 1, 0), pave = solidMat('sta-pave', 0x9c9a95, 0.95, 0);
  const lit = glowMat('sta-lit', 0xffd9a0, 0, 1.5), screen = glowMat('sta-screen', 0x3f8fe0, 0.55, 1.7), lamp = glowMat('sta-lamp', 0xf4f7ff, 0.4, 5);
  const glass = solidMat('sta-glass', 0xb7d3e2, 0.15, 0.1); Object.assign(glass, { transparent: true, opacity: 0.38, depthWrite: false, side: THREE.DoubleSide });
  const flat = (m: THREE.Material, s: THREE.Shape, y0: number, h: number) => p.add(m, new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y0, 0));
  /** The point of a ring of corners that lies `t` (0 to 8) along it. */
  const along = (o: number, t: number): [number, number] => { const r = row(o), i = Math.floor(t) % 8, f = t - Math.floor(t), a = r[i], b = r[(i + 1) % 8]; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; };
  const side = (list: P3[][], o0: number, y0: number, o1: number, y1: number) => { const a = row(o0), b = row(o1); for (let i = 0; i < 8; i++) { const j = (i + 1) % 8; list.push([[a[i][0], y0, a[i][1]], [a[j][0], y0, a[j][1]], [b[j][0], y1, b[j][1]], [b[i][0], y1, b[i][1]]]); } };

  // The pitch, 105 by 68 m, mown in stripes, on a wider lawn; its lines are white.
  flat(pave, shape(row(3).flat()), -1.6, 1.9); p.span(grass, -38, 38, 0.3, 0.42, -56, 56);
  for (let i = 0; i < 10; i += 2) p.span(stripe, -38, 38, 0.42, 0.44, -52.5 + i * 10.5, -42 + i * 10.5);
  const Y = 0.5, line = (x0: number, x1: number, z0: number, z1: number) => p.span(white, x0 - 0.09, x1 + 0.09, Y - 0.04, Y, z0 - 0.09, z1 + 0.09), arc = (x: number, z: number, r: number, a0: number, a: number) => p.add(white, new THREE.RingGeometry(r - 0.1, r + 0.1, 40, 1, a0, a).rotateX(-Math.PI / 2).translate(x, Y, z));
  for (const e of [-1, 1]) {
    line(34 * e, 34 * e, -52.5, 52.5); line(-34, 34, 52.5 * e, 52.5 * e);
    for (const [w, d] of [[20.16, 16.5], [9.16, 5.5]]) { const z = e * (52.5 - d); line(-w, w, z, z); for (const s of [-1, 1]) line(s * w, s * w, Math.min(z, e * 52.5), Math.max(z, e * 52.5)); }
    const half = Math.acos(5.5 / 9.15); arc(0, e * 41.5, 9.15, (e > 0 ? Math.PI / 2 : -Math.PI / 2) - half, half * 2); p.cyl(white, 0.15, 0.15, 0.04, 0, Y - 0.03, e * 41.5, 10);
    // The goals.
    for (const s of [-1, 1]) { p.rod(white, [s * 3.66, Y, e * 52.5], [s * 3.66, 2.94, e * 52.5], 0.07, 6); p.rod(white, [s * 3.66, 2.94, e * 52.5], [s * 3.66, 0.4, e * 54.6], 0.03, 4, true); } p.rod(white, [-3.66, 2.94, e * 52.5], [3.66, 2.94, e * 52.5], 0.07, 6);
  }
  line(-34, 34, 0, 0); arc(0, 0, 9.15, 0, Math.PI * 2); p.cyl(white, 0.15, 0.15, 0.04, 0, Y - 0.03, 0, 10);

  // The stands: a lower one of 15 rows, a walk with lit rooms behind it, an upper one of 17 rows, steeper.
  const blue: P3[][] = [], gray: P3[][] = [], back: P3[][] = [], rooms: P3[][] = [], tiers: [number, number, number, number, number][] = [[3, 1.3, 15, 0.82, 0.43], [17.5, 11.4, 17, 0.82, 0.62]];
  side(gray, 3, 0.2, 3, 1.3);
  for (const [o, y, n, deep, rise] of tiers) for (let i = 0; i < n; i++) { side(gray, o + i * deep, y + i * rise, o + (i + 0.55) * deep, y + i * rise); side(blue, o + (i + 0.55) * deep, y + i * rise, o + (i + 0.62) * deep, y + (i + 0.9) * rise); side(gray, o + (i + 0.62) * deep, y + (i + 0.9) * rise, o + (i + 1) * deep, y + (i + 1) * rise); }
  side(gray, 15.3, 7.75, 20, 7.75); side(rooms, 20, 7.75, 20, 11.2); side(back, 17.5, 11.4, 17.5, 10.4); side(back, 17.5, 10.4, 31.6, 20.4); side(back, 31.6, 20.4, 31.6, 22.4);
  p.faces(seats, blue); p.faces(step, gray); p.faces(both('sta-under', 0x3c4248, 0.9), back); p.faces(lit, rooms); p.faces(lit, rooms.map((f) => [...f].reverse()));
  // Stairs up the stands.
  const stairs: P3[][] = []; for (let i = 0; i < 8; i++) { const count = i % 4 === 0 ? 9 : i % 4 === 2 ? 6 : 1; for (let q = 0; q < count; q++) for (const [o, y, m, deep, rise] of tiers) { const t = i + (q + 0.5) / count, [ax, az] = along(o, t), [bx, bz] = along(o + m * deep, t), r = row(o), d = r[(i + 1) % 8], c = r[i], l = Math.hypot(d[0] - c[0], d[1] - c[1]), ux = ((d[0] - c[0]) / l) * 0.6, uz = ((d[1] - c[1]) / l) * 0.6, up = rise * 0.95; stairs.push([[ax - ux, y + up, az - uz], [ax + ux, y + up, az + uz], [bx + ux, y + m * rise + up, bz + uz], [bx - ux, y + m * rise + up, bz - uz]]); } } p.faces(step, stairs);

  // The roof: solid outside, with a deep edge; glass on ribs toward the pitch; at the northwest and southeast corners glass out to a white edge.
  flat(roof, shape(ROOF, SOLID), TOP - 0.7, 0.7); const n = ROOF.length / 2;
  for (let i = 0; i < n; i++) { const [ax, az, bx, bz] = [ROOF[i * 2], ROOF[i * 2 + 1], ROOF[((i + 1) % n) * 2], ROOF[((i + 1) % n) * 2 + 1]], cut = i === 2 || i === 5; p.bar(cut ? white : metal, [ax, cut ? 28.6 : (TOP + EAVE) / 2, az], [bx, cut ? 28.6 : (TOP + EAVE) / 2, bz], cut ? 3 : 1, cut ? 1.6 : TOP - EAVE + 0.1); }
  flat(glass, shape(SOLID, OPEN), TOP - 0.9, 0.12);
  const rim = OPEN.length / 2; for (let i = 0; i < rim; i++) { const a: P3 = [OPEN[i * 2], TOP - 1.1, OPEN[i * 2 + 1]], b: P3 = [OPEN[((i + 1) % rim) * 2], TOP - 1.1, OPEN[((i + 1) % rim) * 2 + 1]]; p.bar(dark, a, b, 0.5, 0.9); const m = (f: number, y: number): P3 => [a[0] + (b[0] - a[0]) * f, y, a[2] + (b[2] - a[2]) * f], l = Math.hypot(b[0] - a[0], b[2] - a[2]), k = Math.max(1, Math.round(l / 9)); for (let q = 0; q < k; q++) { const [x, , z] = m((q + 0.5) / k, 0); p.box(lamp, Math.abs(b[0] - a[0]) > Math.abs(b[2] - a[2]) ? 3.4 : 0.4, 0.5, Math.abs(b[0] - a[0]) > Math.abs(b[2] - a[2]) ? 0.4 : 3.4, x, TOP - 2.1, z); } }
  // Trusses from the back of the house to the opening, on columns.
  const truss = (x0: number, z0: number, x1: number, z1: number) => { p.bar(dark, [x0, TOP - 1, z0], [x1, TOP - 1.2, z1], 0.4, 0.5); p.bar(dark, [x0, EAVE - 2.4, z0], [x1, TOP - 1.4, z1], 0.35, 0.4); for (let q = 1; q < 4; q++) { const f = q / 4, x = x0 + (x1 - x0) * f, z = z0 + (z1 - z0) * f; p.bar(dark, [x, TOP - 1, z], [x, EAVE - 2.4 + f * 2, z], 0.25); } p.bar(dark, [x0, 0, z0], [x0, TOP - 0.8, z0], 0.7); };
  for (let i = 0; i < 9; i++) { const z = -40 + i * 10; truss(80, z, 37.4, z); if (i < 8) truss(-72.5, z, -37, z); } for (let i = 0; i < 6; i++) { const x = -25 + i * 10; truss(x, -88, x, -53.6); truss(x, 104, x, 54.4); }
  // Solar panels in fields, a walk between them; the names in light letters, as in the pictures.
  const field = (x0: number, x1: number, z0: number, z1: number) => { const nx = Math.max(1, Math.round((x1 - x0) / 6)), nz = Math.max(1, Math.round((z1 - z0) / 6)), a = (x1 - x0) / nx, b = (z1 - z0) / nz; for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) p.span(solar, x0 + i * a + 0.2, x0 + (i + 1) * a - 0.2, TOP, TOP + 0.22, z0 + j * b + 0.2, z0 + (j + 1) * b - 0.2); };
  for (const [a, b] of [[-66, -42], [40, 64], [-88, -70]] as const) { field(53, 66, a, b); field(68, 81, a, b); } for (const [a, b] of [[-49, -36], [36, 66], [70, 103]] as const) field(-73, -53, a, b); for (const [a, b] of [[-32, -14], [26, 48]] as const) field(a, b, -89, -70); for (const [a, b] of [[-49, -22], [14, 27]] as const) { field(a, b, 71, 87); field(a, b, 89, 105); }
  for (const x of [54, 80]) for (const [a, b] of [[-40, 38]]) p.span(solar, x - 1, x + 1, TOP, TOP + 0.22, a, b); for (const x of [-72, -54]) p.span(solar, x - 1, x + 1, TOP, TOP + 0.22, -34, 34);
  const A = '800 $px "Helvetica Neue", Arial, sans-serif', name = lettering('sta-name', [{ text: 'ETIHAD PARK', font: A }], '#f4f6f6', 66, 12), club = lettering('sta-club', [{ text: 'NEW YORK CITY FC', font: A }], '#f4f6f6', 40, 6.6), T = TOP + 0.3;
  p.quad(name, [[73, T, 33], [73, T, -33], [61, T, -33], [61, T, 33]], [0, 1, 1, 0], [0, 0, 1, 1]); p.quad(name, [[-69, T, -33], [-69, T, 33], [-57, T, 33], [-57, T, -33]], [0, 1, 1, 0], [0, 0, 1, 1]);
  p.quad(club, [[-20, T, 92], [14, T, 92], [14, T, 85], [-20, T, 85]], [0, 1, 1, 0], [0, 0, 1, 1]); p.quad(club, [[24, T, -83], [-12, T, -83], [-12, T, -76], [24, T, -76]], [0, 1, 1, 0], [0, 0, 1, 1]);

  // The walls stand back under the roof: shops and doors of glass, brick over them, open steel up to the roof.
  const front = (x0: number, z0: number, x1: number, z1: number, high: number) => {
    const l = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / l, uz = (z1 - z0) / l, ry = Math.atan2(-uz, ux), at = (u: number, o: number): [number, number] => [x0 + ux * u - uz * o, z0 + uz * u + ux * o], n = Math.max(1, Math.round(l / 7)), w = l / n;
    const [mx, mz] = at(l / 2, -0.6); p.box(brick, l, high - 6, 1, mx, 6, mz, ry); p.box(dark, l, 7.5, 0.8, mx, -1.5, mz, ry); p.box(metal, l, 0.7, 2.4, ...((): [number, number, number] => { const [x, z] = at(l / 2, 0.8); return [x, 5.7, z]; })(), ry);
    for (let i = 0; i < n; i++) { const [x, z] = at((i + 0.5) * w, 0), [a, b] = at((i + 0.5) * w, 0.02); p.box(lit, w - 1.4, 4.4, 0.25, x, 0.5, z, ry); p.box(dark, 0.25, 4.4, 0.35, x, 0.5, z, ry, true); if (i % 2) p.box(lit, w - 3.4, 5.4, 0.2, a, 8.2, b, ry); else for (let q = -1; q < 2; q++) { const [c, d] = at((i + 0.5) * w + q * 1.7, 0.05); p.box(dark, 0.7, 7, 0.3, c, 7.6, d, ry, true); } }
    p.solid([...at(0, 0.6), ...at(l, 0.6), ...at(l, -1.4), ...at(0, -1.4)], 0, high);
  };
  front(80, 48, 79, -88, 19); front(78, -88, -34, -88, 17); front(-34, -88, -72, -50, 15); front(26, 104, 80, 52, 15); front(-44, 105, 26, 104, 18);
  // Seaver Way: the clubs' wing stands out from under the roof, with a terrace over the glass of its street floor.
  front(-88, -37, -88, 45, 20.5); p.span(brick, -87.4, -70, 6, 20.5, -37, 45); p.span(dark, -87.4, -70, -1.5, 6, -37, 45); p.span(roof, -88.6, -70, 20.5, 21, -37.6, 45.6); p.span(metal, -94, -88, 6.2, 6.8, -30, 58); p.span(roof, -84, -76, 21, 23.6, -30, 8); p.span(pale, -88.9, -88.4, 7.4, 20.2, -37, -14); p.box(screen, 9, 8.4, 0.4, -82, 10, 45.6);
  front(-72, -50, -72, -37, 17); for (let i = 0; i < 7; i++) { p.span(metal, -73, -66, i * 3.6 + 1.2, i * 3.6 + 1.6, 49, 74); if (i < 6) p.bar(dark, [-72, i * 3.6 + 1.4, i % 2 ? 73 : 50], [-72, i * 3.6 + 5, i % 2 ? 50 : 73], 0.5, 1); } for (const z of [48, 75]) p.bar(dark, [-73, 0, z], [-73, EAVE, z], 0.8);
  // The Cube: 30 m wide and 25 m deep, open to Seaver Way; screens on three walls and under its roof, white frame around it.
  const [z0, z1, x0, x1, H] = [76.5, 105, -75.6, -50, 24.4]; p.span(metal, x0, x1, H, H + 1, z0, z1); p.span(screen, x0 + 2, x1 - 0.4, H - 0.35, H - 0.05, z0 + 0.6, z1 - 0.6); p.span(metal, x0, x1, 0, H, z0 - 1, z0); p.span(screen, x0 + 1, x1 - 0.4, 3.4, H - 0.6, z0, z0 + 0.3); p.span(pale, x0, x1 + 6, 0, H + 1.4, z1, z1 + 1.2); p.span(screen, x0 + 1, x1 - 0.4, 3.4, H - 0.6, z1 - 0.3, z1);
  p.span(metal, x1, x1 + 1, 6.8, H, z0, z1); p.span(screen, x1 - 0.3, x1, 8.4, H - 0.6, z0 + 0.6, z1 - 0.6); p.span(lit, x1 - 0.1, x1 + 0.2, 0.3, 6.4, z0 + 1, z1 - 1); p.span(dark, x1 - 5, x1, 6.4, 8.2, z0, z1); for (const z of [z0 - 0.6, z1 + 0.5]) p.span(white, x0 - 0.4, x0 + 0.5, 0, H + 1, z - 0.6, z + 0.6); p.span(white, x0 - 0.4, x0 + 0.5, H, H + 1.2, z0 - 1.2, z1 + 1.1);
  p.span(pave, x0 - 12, x1, -0.6, 0.32, z0 - 18, z1 + 1);
  for (let i = 0; i < 6; i++) p.span(dark, x1 - 0.5, x1 + 0.3, 0.3, 6.4, z0 + 1 + i * 5.2, z0 + 1.4 + i * 5.2);
  const sign = lettering('sta-sign', [{ text: 'ETIHAD PARK', font: A }], '#f4f6f6', 24, 3.2), gate = lettering('sta-gate', [{ text: 'NEW YORK CITY FC', font: A }], '#f4f6f6', 16, 1.4); p.quad(sign, [[-77, 27.8, 78], [-77, 27.8, 104], [-77, 30.9, 104], [-77, 30.9, 78]], [0, 1, 1, 0], [0, 0, 1, 1]); p.quad(gate, [[x1 - 5.1, 6.6, 82], [x1 - 5.1, 6.6, 99], [x1 - 5.1, 8, 99], [x1 - 5.1, 8, 82]], [0, 1, 1, 0], [0, 0, 1, 1]);
  // The screen at the southeast corner toward the street, two boards inside in the glazed corners.
  p.bar(screen, [36, 18.5, 102.6], [78, 18.5, 57.4], 0.5, 8); for (const [a, b] of [[[27, 17, 74], [48, 17, 56]], [[-27, 17, -74], [-48, 17, -56]]] as [P3, P3][]) p.bar(dark, a, b, 0.9, 9);
  // The house for machines on the north side, dark panels, no windows.
  p.span(metal, 8.6, 83, 0, 17.6, -119.6, -91); p.span(dark, 8.4, 83.2, -1.5, 5, -119.8, -91); p.span(roof, 8.4, 83.2, 17.6, 18, -119.8, -91); for (let i = 1; i < 9; i++) p.span(dark, 8.6 + i * 8.3, 8.8 + i * 8.3, 5, 17.6, -119.75, -119.6);

  // Whom it stops: the walls (above), the Cube's sides, stands and roof in pieces around the opening.
  p.solidBox(8.6, 83, -119.6, -91, 0, 18); p.solidBox(-88, -70, -37, 45, 0, 20.5); p.solidBox(x0, x1, z0 - 1, z0, 0, H); p.solidBox(x0, x1 + 6, z1, z1 + 1.2, 0, H); p.solidBox(-72, -66, 48, 75, 0, 24);
  const ringOf = (o0: number, o1: number, y0: number, y1: number) => { const a = row(o0), b = row(o1); for (let i = 0; i < 8; i++) { const j = (i + 1) % 8; p.solid([...a[i], ...a[j], ...b[j], ...b[i]], y0, y1); } };
  p.solid(row(3).flat(), -1.6, 0.44); for (let i = 0; i < 5; i++) ringOf(3 + i * 2.46, 5.46 + i * 2.46, 0, 1.3 + (i * 3 + 1.5) * 0.43); ringOf(15.3, 20, 0, 7.75); for (let i = 0; i < 5; i++) ringOf(17.5 + i * 2.8, 20.3 + i * 2.8, 9.6 + i * 2.1, 11.4 + (i * 3.4 + 1.7) * 0.62);
  p.solidBox(50, 84, -91, 50, EAVE, TOP); p.solidBox(-76, -50, -52, 106, EAVE, TOP); p.solidBox(-50, 50, -91, -67, EAVE, TOP); p.solidBox(-50, 30, 68, 107, EAVE, TOP);
  return p.done();
}
