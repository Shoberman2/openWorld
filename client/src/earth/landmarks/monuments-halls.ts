// Three houses the city's survey has only as a heap of slabs, or not at all: New York City Center, the TWA Flight Center, the
// colonnade of the Hall of Fame. Outlines are OpenStreetMap's, heights the laser survey's of 2014, looks after photographs.
import * as THREE from 'three';
import { solidMat, type Built } from './kit.ts';
import { Parts, type P3 } from './monument-parts.ts';
import { willetsStadium } from './monuments-stadium.ts';

/** A plate of this outline (x, z by turns) from y0 up. */
export function plate(p: Parts, m: THREE.Material, o: number[], y0: number, h: number, detail = false) {
  const s = new THREE.Shape(); for (let i = 0; i < o.length; i += 2) if (i) s.lineTo(o[i], -o[i + 1]); else s.moveTo(o[i], -o[i + 1]);
  p.add(m, new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y0, 0), detail);
}

/** New York City Center (1923, built as the Mecca Temple): a Moorish front of sandstone and glazed tiles on 55th Street, a dome of tiles, the
 * tall house on 56th Street behind the stage. The middle is the dome's, south is 55th Street. */
function cityCenter(): Built {
  const p = new Parts(), stone = solidMat('cc-stone', 0xc3a07c, 0.9, 0), tile = solidMat('cc-tile', 0xd2cbb8, 0.7, 0), brown = solidMat('cc-brown', 0x8c5a3c, 0.85, 0), dome = solidMat('cc-dome', 0x7d4a34, 0.75, 0), brick = solidMat('cc-brick', 0xb89a78, 0.95, 0), dark = solidMat('cc-dark', 0x2f2b28, 0.4, 0.1), W = 45.8, C = -1.8, Z = 15;
  p.span(brick, -24.7, 21.1, 0, 27, -15.5, Z); p.span(brick, -9.7, 21.1, 0, 25, -31, -15.5); p.span(brick, -9.7, 21.1, 0, 52, -46.4, -31); p.span(stone, -10, 21.4, 51, 52.6, -46.8, -30.8);
  /** An opening with a round head, `out` in front of the wall. */
  const arch = (m: THREE.Material, x: number, w: number, y0: number, y1: number, out: number, detail = false) => { const s = new THREE.Shape(), r = w / 2; s.moveTo(-r, y0); s.lineTo(r, y0); s.lineTo(r, y1 - r); s.absarc(0, y1 - r, r, 0, Math.PI, false); s.lineTo(-r, y0); p.add(m, new THREE.ExtrudeGeometry(s, { depth: out, bevelEnabled: false, curveSegments: 10 }).translate(x, 0, Z), detail); };
  // The street floor of stone with its arches, the wall of tiles above it with pairs of windows, a frieze and a crest.
  p.span(stone, C - W / 2 - 0.2, C + W / 2 + 0.2, 0, 9.4, Z - 1, Z + 0.4); p.span(tile, C - W / 2 + 2.6, C + W / 2 - 2.6, 9.4, 21.4, Z - 1, Z + 0.2); p.span(stone, C - W / 2 - 0.3, C + W / 2 + 0.3, 21.4, 22, Z - 1, Z + 0.7); p.span(brown, C - W / 2, C + W / 2, 22, 24.4, Z - 1, Z + 0.3); p.span(stone, C - W / 2 - 0.3, C + W / 2 + 0.3, 24.4, 27.8, Z - 1, Z + 0.6);
  for (let i = 0; i < 9; i++) {
    const x = C + (i - 4) * 4.5; arch(brown, x, 3.7, 0, 8.3, 0.55); arch(dark, x, 2.8, 0, 7.7, 0.62); p.cyl(stone, 0.32, 0.28, 4.6, x + 2.25, 0, Z + 0.75, 8, true); if (!i) p.cyl(stone, 0.32, 0.28, 4.6, x - 2.25, 0, Z + 0.75, 8, true);
    arch(stone, x, 3.4, 10.8, 18.2, 0.35); for (const e of [-0.75, 0.75]) arch(dark, x + e, 1.05, 11.6, 17, 0.42); for (let j = 0; j < 4; j++) p.box(brown, 0.5, 1.5, 0.3, x + (j - 1.5) * 1.12, 25.2, Z + 0.65, 0, true);
  }
  for (const x of [-6.3, -1.8, 2.7]) p.add(solidMat('cc-awning', 0x2f6b4a, 0.85, 0), new THREE.CylinderGeometry(1.8, 1.8, 3.6, 14, 1, false, Math.PI / 2, Math.PI).rotateX(Math.PI / 2).translate(x, 3.3, Z + 2.6));
  // The dome on its drum, 28 m wide.
  p.cyl(stone, 14.4, 14.4, 2, 0, 27, 0, 40); p.lathe(dome, [14, 0, 13.6, 2.6, 12.3, 5.6, 10, 8.4, 6.9, 10.6, 3.4, 11.9, 0.7, 12.3, 0.6, 13.6, 0, 14.2], 0, 29, 0, 40);
  // Windows of the tall house, toward 56th Street and over the stage.
  for (let f = 0; f < 13; f++) for (let i = 0; i < 9; i++) { const x = -7.6 + i * 3.32; p.box(dark, 1.3, 2, 0.1, x, 5 + f * 3.5, -46.44); if (f > 5) p.box(dark, 1.3, 2, 0.1, x, 5 + f * 3.5, -30.96); }
  p.solidBox(-24.7, 21.1, -15.5, Z, 0, 28); p.solidBox(-9.7, 21.1, -31, -15.5, 0, 25); p.solidBox(-9.7, 21.1, -46.4, -31, 0, 52); p.solidBox(-10, 10, -10, 10, 28, 38);
  return p.done();
}

/** The shell of the TWA roof every nine degrees from north by east: how far out it reaches, its height at 0.3, 0.62 and 0.96 of that (laser). */
const SHELL = [44, 14.8, 15.3, 13.4, 40, 14.3, 13.9, 10.5, 38, 14.2, 12.7, 9.2, 36, 13.7, 12.2, 8.4, 34, 13.2, 11.2, 8.2, 34, 13.2, 10.6, 8.4, 32, 12.4, 11.3, 9.1, 32, 12.6, 12.1, 9.6, 34, 12.6, 12.5, 10.3, 34, 12.5, 12.9, 10.3, 34, 12.4, 12.9, 10.6, 34, 12.5, 12.6, 10.3, 34, 12.5, 12.2, 10.2, 34, 12.6, 11.4, 9, 35, 12.7, 10.3, 8.3, 36, 12.7, 10.5, 7.8, 38, 13.5, 11.2, 7.6, 40, 14.1, 12.6, 8.9, 41, 14.2, 14.1, 10.6, 42, 14, 15.2, 12.9,
  48, 14, 16.3, 14.6, 48, 13.4, 15.6, 15.8, 44, 12.6, 13.7, 14.2, 38, 11.7, 11, 11.2, 31, 11.4, 9.4, 6.8, 28, 10.8, 9, 6.4, 28, 10.8, 8.5, 6.4, 28, 11, 8.6, 6.4, 28, 11.2, 9.2, 6.5, 28, 11.3, 9.4, 6.4, 29, 11, 9.2, 6.2, 29, 10.8, 8.8, 6.1, 28, 10.4, 8.4, 6.5, 28, 10.6, 9, 7.2, 28, 10.9, 9.6, 8.4, 33, 11.7, 10.3, 10.3, 37, 11.9, 11.3, 11.4, 44, 12.8, 14.1, 14.6, 46, 14.3, 16, 14.8, 46, 14.6, 15.8, 14.9];
/** The TWA Flight Center (Eero Saarinen, 1962): four shells of concrete that meet in the middle, glass under their raised edges, four
 * piers in the shape of a Y; the low wings to both sides. Beside Terminal 5, which goes around it. */
function twa(): Built {
  const p = new Parts(), white = solidMat('twa-shell', 0xe3e0d7, 0.85, 0), under = solidMat('twa-under', 0xb9b6ad, 0.95, 0), glass = solidMat('twa-glass', 0x2c4650, 0.2, 0.35), bar = solidMat('twa-bar', 0x6d7472, 0.6, 0.3), X = -6, Z = 10, N = 40;
  const F = [0, 0.3, 0.62, 0.96, 1], at = (i: number, f: number, y?: number): P3 => { const k = Math.floor(i), t = (i / N) * Math.PI * 2, r = (SHELL[(k % N) * 4] * (1 - i + k) + SHELL[((k + 1) % N) * 4] * (i - k)) * f; return [X + Math.sin(t) * r, y ?? 0, Z - Math.cos(t) * r]; }, high = (i: number, k: number) => (k ? SHELL[(i % N) * 4 + Math.min(k, 3)] : 11.7);
  const shell = (lower: number, m: THREE.Material, down: boolean) => { const pos: number[] = [], uv: number[] = [], idx: number[] = [], n = F.length; for (let i = 0; i <= N; i++) for (let k = 0; k < n; k++) { pos.push(...at(i, F[k], high(i, k) - lower)); uv.push(i / N, F[k]); } for (let i = 0; i < N; i++) for (let k = 0; k < n - 1; k++) { const a = i * n + k, b = a + n; if (down) idx.push(a, a + 1, b, b, a + 1, b + 1); else idx.push(a, b, a + 1, b, b + 1, a + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); p.add(m, g); };
  shell(0, white, false); shell(1, under, true);
  const rim: P3[][] = [], panes: P3[][] = [], PIERS = [5, 15.5, 24, 34];
  for (let i = 0; i < N; i++) {
    const a = high(i, 3), b = high(i + 1, 3), A = at(i, 1, a), B = at(i + 1, 1, b); rim.push([A, B, [B[0], b - 1, B[2]], [A[0], a - 1, A[2]]], [[A[0], a - 1, A[2]], [B[0], b - 1, B[2]], B, A]);
    // Glass from the low wings' roof, in front from the ground, leaning out to the shell.
    const front = i >= 24 && i < 34, y0 = front ? 0 : 4.6, f = front ? 0.74 : 0.86, g = front ? 0.76 : 0.94, q: P3[] = [at(i, f, y0), at(i + 1, f, y0), at(i + 1, g, b - 0.9 + (front ? 1.6 : 0)), at(i, g, a - 0.9 + (front ? 1.6 : 0))]; panes.push(q, [...q].reverse()); p.rod(bar, q[0], q[3], 0.09, 4, true); const m = (u: P3, v: P3): P3 => [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2, (u[2] + v[2]) / 2]; p.rod(bar, m(q[0], q[1]), m(q[3], q[2]), 0.06, 4, true); p.rod(bar, m(q[0], q[3]), m(q[1], q[2]), 0.06, 4, true);
  }
  p.faces(white, rim); p.faces(glass, panes);
  for (const i of PIERS) { const foot = at(i, 0.8, 0), k = Math.round(i); for (const e of [-1.1, 1.1]) { const top = at(i + e, 0.93, Math.min(high(k + Math.sign(e), 3), high(k, 3)) - 0.5); p.add(white, between(foot, top, 1.7, 0.9)); } p.add(white, between(foot, at(i, 0.4, high(k, 1) - 1.4), 1.7, 0.8)); // The light between two shells, along the roof.
    const line: P3[] = []; for (const [f, h] of [[0.04, 11.7], [0.3, high(k, 1)], [0.62, high(k, 2)], [0.95, high(k, 3)]]) { const [x, , z] = at(i, f); line.push([x, h + 0.12, z]); } for (let j = 0; j < 3; j++) p.bar(glass, line[j], line[j + 1], 0.9, 0.3); }
  const low = [15, -19, 21, -10, 26, 1, 28, 9, 26, 21, 22, 31, 17, 40, 8, 49, 22, 60, 14, 70, 3, 78, -6, 78, -8, 83, -12, 81, -16, 89, -22, 89, -29, 86, -37, 90, -48, 90, -47, 87, -40, 75, -34, 60, -31, 46, -29, 39, -20, 33, -18, 22, -18, -2, -20, -8, -30, -9, -35, -15, -40, -28, -47, -41, -57, -55, -62, -61, -51, -63, -37, -59, -22, -51, -8, -38, 1, -30, 9, -25];
  plate(p, under, low, 0, 3.4); plate(p, white, low, 3.4, 1.2);
  p.solid(low, 0, 4.6); p.solid([-30, -20, 0, -34, 24, -14, 26, 22, 0, 56, -22, 50, -22, 20], 4.6, 12);
  return p.done();
}
/** A round body from one point to another, thicker at one end. */
function between(a: P3, b: P3, r0: number, r1: number) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), l = A.distanceTo(B); return new THREE.CylinderGeometry(r1, r0, l, 10).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize())).translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2); }

/** The outer edge of the Hall of Fame from its south end to its north end, and the inner one. */
const OUTER = [1.8, 33.8, -2.6, 30.7, -5.6, 27.9, -8.8, 23.5, -11.7, 17.4, -13, 12.1, -13.3, 6.6, -12.6, 1.2, -10.5, -4.9, -7.6, -9.9, -4, -14, 0.3, -17.3, 5.1, -19.9, 10.3, -21.5, 15.7, -22.2, 21.1, -21.8, 26.3, -20.5], INNER = [3.8, 29.4, 0.8, 27.2, -3.3, 23.1, -6.1, 18.5, -7.9, 13.4, -8.6, 7.6, -8.1, 2.7, -6.3, -2.8, -3.5, -7.5, 0.8, -11.9, 6.1, -15.2, 10.8, -16.8, 15.8, -17.4, 20.7, -17, 24.3, -16.1];
/** The Hall of Fame for Great Americans (Stanford White, 1901): a colonnade in a half circle on a high wall above the river. The survey has
 * the arc as three solid blocks, so the columns stand around those and the shade between them is painted. */
function hallOfFame(): Built {
  const p = new Parts(), stone = solidMat('hof-stone', 0xd8d0be, 0.9, 0), wall = solidMat('hof-wall', 0x9c9486, 0.95, 0), roof = solidMat('hof-roof', 0x9a5f45, 0.9, 0), shade = solidMat('hof-shade', 0x57524a, 1, 0);
  const around = (inset: number) => { const o: number[] = [], M = (l: number[], t: number): [number, number] => { const f = t * (l.length / 2 - 1), i = Math.min(l.length / 2 - 2, Math.floor(f)), k = f - i; return [l[i * 2] + (l[i * 2 + 2] - l[i * 2]) * k, l[i * 2 + 1] + (l[i * 2 + 3] - l[i * 2 + 1]) * k]; }; const at = (t: number, s: number): [number, number] => { const a = M(OUTER, t), b = M(INNER, t); return [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s]; }; for (let i = 0; i <= 24; i++) o.push(...at(i / 24, inset)); for (let i = 24; i >= 0; i--) o.push(...at(i / 24, 1 - inset)); return { o, at }; };
  const { at } = around(0); plate(p, wall, around(-0.22).o, -7, 8.5); plate(p, stone, around(-0.35).o, 1.5, 0.4); plate(p, shade, around(-0.17).o, 1.9, 4.3); plate(p, stone, around(-0.33).o, 6.2, 1); plate(p, stone, around(-0.38).o, 7.2, 0.4);
  // The roof of tiles, a low gable along the arc.
  const tiles: P3[][] = []; for (let i = 0; i < 24; i++) { const a = [at(i / 24, -0.38), at((i + 1) / 24, -0.38)], r = [at(i / 24, 0.5), at((i + 1) / 24, 0.5)], b = [at(i / 24, 1.38), at((i + 1) / 24, 1.38)], P = (q: [number, number], y: number): P3 => [q[0], y, q[1]]; for (const [u, v] of [[a, r], [r, b]]) { const h = u === a, f: P3[] = [P(u[0], h ? 7.6 : 9), P(u[1], h ? 7.6 : 9), P(v[1], h ? 9 : 7.6), P(v[0], h ? 9 : 7.6)]; tiles.push(f, [...f].reverse()); } } p.faces(roof, tiles);
  for (let i = 0; i <= 30; i++) for (const s of [-0.26, 1.26]) { const [x, z] = at(i / 30, s); p.column(stone, x, z, 1.9, 4.3, 0.27, 'doric', 8); }
  for (let i = 0; i < 24; i += 2) { const a = at(i / 24, 0), b = at((i + 2) / 24, 0), c = at((i + 2) / 24, 1), d = at(i / 24, 1); p.solid([...a, ...b, ...c, ...d], -7, 8); }
  return p.done();
}

export const HALL_BUILDERS: Record<string, () => Built> = { cityCenter, twa, hallOfFame, willetsStadium };
