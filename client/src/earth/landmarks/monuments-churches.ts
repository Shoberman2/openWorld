// The two great churches of Morningside Heights. The cathedral is the city's survey, which knows its walls and roofs but nothing of what is on
// them: here are its west front and its windows. Riverside Church is built anew after the laser survey of 2014, as its tower was no more than a post.
import * as THREE from 'three';
import { ngon, solidMat, type Built } from './kit.ts';
import { Parts, pattern } from './monument-parts.ts';

/** A pointed arch from its left foot to its right one; both arcs are drawn from the other side's springing. */
export function pointed(half: number, foot: number, spring: number, n = 7): [number, number][] {
  const out: [number, number][] = [[-half, foot]], end = Math.PI / 3;
  for (let i = 0; i <= n; i++) { const a = Math.PI - (end * i) / n; out.push([half + Math.cos(a) * half * 2, spring + Math.sin(a) * half * 2]); }
  for (let i = n - 1; i >= 0; i--) { const a = (end * i) / n; out.push([-half + Math.cos(a) * half * 2, spring + Math.sin(a) * half * 2]); }
  out.push([half, foot]); return out;
}
const inPointed = (x: number, y: number, half: number, sill: number, spring: number) => Math.abs(x) < half && y > sill && (y < spring || Math.hypot(Math.abs(x) + half, y - spring) < half * 2);
const shape = (pts: number[][]) => new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));

/** Works on one wall: u along it (to the right as one looks at it), y up, d out from it. `x`, `z`: where u is 0; `turn`: 0 looks south, a quarter east. */
class Wall {
  private m: THREE.Matrix4;
  constructor(private p: Parts, x: number, z: number, turn: number) { this.m = new THREE.Matrix4().makeRotationY(turn).setPosition(x, 0, z); }
  put(m: THREE.Material, g: THREE.BufferGeometry, detail = false) { this.p.add(m, g.applyMatrix4(this.m), detail); }
  box(m: THREE.Material, u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, detail = false) { this.put(m, new THREE.BoxGeometry(u1 - u0, y1 - y0, d1 - d0).translate((u0 + u1) / 2, (y0 + y1) / 2, (d0 + d1) / 2), detail); }
  /** A slab with this outline, from d0 out to d1. */
  slab(m: THREE.Material, s: THREE.Shape, d0: number, d1: number, detail = false) { this.put(m, new THREE.ExtrudeGeometry(s, { depth: d1 - d0, bevelEnabled: false, curveSegments: 20 }).translate(0, 0, d0), detail); }
  /** A flat face with this outline; its pattern is laid from `u0`, `y0`, in meters. */
  face(m: THREE.Material, s: THREE.Shape, d: number, u0 = 0, y0 = 0) { const g = new THREE.ShapeGeometry(s, 20), a = g.getAttribute('position'), uv = new Float32Array(a.count * 2); for (let i = 0; i < a.count; i++) { uv[i * 2] = a.getX(i) - u0; uv[i * 2 + 1] = a.getY(i) - y0; } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); this.put(m, g.translate(0, 0, d)); }
  /** A frame around a pointed opening. */
  hood(m: THREE.Material, u: number, half: number, foot: number, spring: number, wide: number, d0: number, d1: number, detail = false) {
    const s = shape([...pointed(half + wide, foot, spring), ...pointed(half, foot, spring).reverse()].map(([x, y]) => [x + u, y])); this.slab(m, s, d0, d1, detail);
  }
  /** A spire with its foot: from y0 to y1. */
  pinnacle(m: THREE.Material, u: number, d: number, r: number, y0: number, y1: number) { const k = y0 + (y1 - y0) * 0.4; this.put(m, new THREE.BoxGeometry(r * 1.7, k - y0, r * 1.7).translate(u, (y0 + k) / 2, d)); this.put(m, new THREE.ConeGeometry(r * 1.15, y1 - k, 4).rotateY(Math.PI / 4).translate(u, (k + y1) / 2, d)); }
}

const GLASS = 0x2c3440, DOOR = 0x4a3428;
/** A window of two pointed lights with a circle over them, `half` wide to each side, its springing `tall` over its sill. The pattern starts at its left lower corner. */
const lights = (key: string, half: number, tall: number, stone: number) => pattern(key, half * 2, tall + half * 1.8, [48, 128], (x, y) => {
  const u = x - half, q = Math.abs(u) - half / 2, low = tall - half * 0.3; if (Math.min(x, half * 2 - x) < half * 0.07) return stone;
  if (inPointed(q, y, half * 0.43, 0, low)) return Math.abs(y % 2.2 - 1.1) > 1.04 ? 0x55585c : GLASS;
  return Math.hypot(u, y - tall - half * 0.62) < half * 0.42 && Math.abs(Math.hypot(u, y - tall - half * 0.62) - half * 0.2) > half * 0.04 ? GLASS : stone;
}, 0.45);
/** A round window: eight or more petals around an eye. */
const rose = (key: string, r: number, petals: number, stone: number) => pattern(key, r * 2, r * 2, [192, 192], (x, y) => {
  const u = x - r, v = y - r, q = Math.hypot(u, v) / r, a = Math.PI * 2 / petals, t = ((Math.atan2(v, u) % a) + a) % a - a / 2, tip = 0.69, c = Math.hypot(q * Math.cos(t) - tip, q * Math.sin(t)), w = Math.sin(a / 2) * tip;
  if (q > 0.95 || Math.abs(q - 0.17) < 0.025) return stone; if (q < 0.17) return Math.abs(q - 0.08) < 0.02 ? stone : GLASS;
  if (q < tip) return Math.abs(Math.abs(t) - a / 2) * q < 0.022 ? stone : GLASS;
  return Math.abs(c - w * 0.93) < 0.026 ? stone : GLASS;
}, 0.45);

/** A portal: a gable over a pointed arch that goes back in steps, two doors with a post between them, a round light over it. */
function portal(w: Wall, stone: THREE.Material, dark: THREE.Material, round: THREE.Material, r: number, u: number, half: number, spring: number, top: number, deep: number) {
  const side = half + 0.6, at = (p: number[][]) => p.map(([x, y]) => [x + u, y]);
  // The gable wall, cut open by the arch.
  w.slab(stone, shape(at([[-side, 0], [-side, spring + half * 0.6], [0, top], [side, spring + half * 0.6], [side, 0], ...pointed(half, 0, spring).reverse()])), 0, deep);
  for (let i = 1; i < 4; i++) w.hood(stone, u, half * (1 - i * 0.13), 0, spring + i * half * 0.02, half * 0.14, 0, deep * (1 - i * 0.26));
  const n = half * 0.6; w.slab(stone, shape(at(pointed(n, 0, spring + half * 0.06))), 0, deep * 0.12);
  const door = spring * 0.72; for (const e of [-1, 1]) w.box(dark, u + (e > 0 ? n * 0.07 : -n * 0.92), u + (e > 0 ? n * 0.92 : -n * 0.07), 0, door, 0, deep * 0.12 + 0.06);
  const o = new THREE.Shape(); o.absarc(u, spring + half * 0.42, r, 0, Math.PI * 2, false); w.face(round, o, deep * 0.12 + 0.05, u - r, spring + half * 0.42 - r);
  // Coping, and a flower on the point.
  for (const e of [-1, 1]) { const a = Math.atan2(top - spring - half * 0.6, side), l = Math.hypot(top - spring - half * 0.6, side) + 0.4; w.put(stone, new THREE.BoxGeometry(l, 0.4, deep * 0.5).rotateZ(-e * a).translate(u + (e * side) / 2, (top + spring + half * 0.6) / 2 + 0.2, deep * 0.8), true); }
  w.put(stone, new THREE.OctahedronGeometry(0.55).translate(u, top + 0.7, deep * 0.8), true);
}

/**
 * The Cathedral of St. John the Divine (west front by Ralph Adams Cram, 1925 to 1941): five portals, over the middle one the rose window of 12.2 m
 * (40 feet), a gallery with niches, windows between the buttresses. x: along the nave to the east; z: to the south. The walls stand at -69 (survey).
 */
export function stJohnFront(): Built {
  const p = new Parts(), C = 0xb2ab9d, stone = solidMat('mon-stjohn', C, 0.92, 0), dark = solidMat('mon-church-door', DOOR, 0.6, 0.3), shade = solidMat('mon-church-niche', 0x4b4841, 0.95, 0), w = new Wall(p, -68.9, -3, -Math.PI / 2), R = 6.1, big = rose('mon-rose-stjohn', R, 12, C), small = rose('mon-rose-small', 1.6, 6, C);
  // u runs to the south. Buttresses with their pinnacles between the five bays.
  for (const e of [-1, 1]) for (const [u, half, top] of [[8.6, 1.25, 37], [15.3, 1.25, 37], [28.4, 1.5, 36]]) {
    w.box(stone, e * u - half, e * u + half, -0.5, 21.5, 0, 3.4); w.box(stone, e * u - half - 0.15, e * u + half + 0.15, 21.5, 22, 0, 3.6); w.box(stone, e * u - half, e * u + half, 22, top, 0, 1.4); w.pinnacle(stone, e * u, 2.4, half * 0.62, 22, 33);
  }
  portal(w, stone, dark, small, 1.55, 0, 6.2, 9.6, 26, 3.9);
  for (const e of [-1, 1]) { portal(w, stone, dark, small, 0.7, e * 11.95, 2, 7.6, 13.6, 2.4); portal(w, stone, dark, small, 1.1, e * 21.8, 4.3, 7.8, 20.6, 3.2); }
  // The gallery with its niches, over the side portals and behind the gables.
  for (const e of [-1, 1]) for (const [u0, u1, n] of [[9.9, 14, 3], [16.6, 26.9, 7]]) {
    const a = Math.min(e * u0, e * u1), k = (u1 - u0) / n; w.box(stone, a, a + u1 - u0, 16.6, 17.2, 0, 1.3); w.box(stone, a, a + u1 - u0, 21.4, 22, 0, 1.3);
    for (let i = 0; i < n; i++) { w.face(shade, shape(pointed(k * 0.36, 17.2, 19.9).map(([x, y]) => [x + a + (i + 0.5) * k, y])), 0.12); w.hood(stone, a + (i + 0.5) * k, k * 0.36, 17.2, 19.9, k * 0.12, 0, 0.9, true); }
  }
  // The rose in its round arch, the windows beside it, the long lancets of the towers.
  const y = 30.2, disk = new THREE.Shape(); disk.absarc(0, y, R, 0, Math.PI * 2, false); w.face(big, disk, 0.3, -R, y - R);
  const rim = new THREE.Shape(); rim.absarc(0, y, R + 0.7, 0, Math.PI * 2, false); const hole = new THREE.Path(); hole.absarc(0, y, R, 0, Math.PI * 2, true); rim.holes.push(hole); w.slab(stone, rim, 0, 0.8);
  const bow = new THREE.Shape(); bow.absarc(0, y, 7.35, 0, Math.PI, false); bow.absarc(0, y, 6.9, Math.PI, 0, true); w.slab(stone, bow, 0, 1.3); w.box(stone, -7.3, 7.3, 38.6, 39.4, 0, 0.9);
  const side = lights('mon-lights-front', 1.6, 7.2, C), tower = lights('mon-lights-tower', 0.75, 6.4, C);
  const window = (q: Wall, m: THREE.Material, u: number, half: number, sill: number, spring: number, d: number, hood = 0.3) => { q.face(m, shape(pointed(half, sill, spring).map(([a, b]) => [a + u, b])), d, u - half, sill); q.hood(stone, u, half, sill, spring, 0.32, 0, d + hood, true); q.box(stone, u - half - 0.4, u + half + 0.4, sill - 0.35, sill, 0, d + hood + 0.15, true); };
  for (const e of [-1, 1]) { window(w, side, e * 11.95, 1.6, 23.4, 30.6, 0.15); for (const u of [19.6, 24]) window(w, tower, e * u, 0.75, 25, 31.4, 0.15); for (const u of [20.6, 23]) window(w, tower, e * u, 0.6, 35, 38, 0.15); }
  for (const u of [20.3, 23.3]) window(new Wall(p, -68.9, -3, -Math.PI / 2), tower, u, 0.75, 46.5, 51.5, 0.15);
  // Steps before the doors.
  for (let i = 0; i < 5; i++) w.box(stone, -27, 27, -1, 0.05 - i * 0.17, 0, 5.4 + i * 0.42);
  // The nave's sides: in every bay a window in the aisle and a tall one high up; the choir's behind them.
  const low = lights('mon-lights-aisle', 1.7, 6.4, C), high = lights('mon-lights-nave', 2.1, 11, C);
  // (The nave's walls run half a degree off the streets' lines: `off` is how far that is at each bay.)
  for (const [e, turn] of [[-1, Math.PI], [1, 0]]) {
    const off = (x: number) => -0.0072 * (x + 50), on = (z: number, x: number) => new Wall(p, x, z + off(x), turn);
    for (const x of [-43, -32.5, -24.65, -14.25, -6.4, 4]) { window(on(e < 0 ? -25.45 : 19.2, x), low, 0, 1.7, 5, 11.4, 0.12); window(on(e < 0 ? -18.1 : 13.2, x), high, 0, 2.1, 21.5, 32.5, 0.12); }
    for (const x of e < 0 ? [58, 67.2, 76.4] : [67.2, 76.6]) window(new Wall(p, x, e < 0 ? -18.85 : 12.75, turn), high, 0, 1.9, 19.5, 28.5, 0.12);
  }
  p.solidBox(-73, -69, -31, 26, 0, 21); return p.done();
}

/**
 * Riverside Church (Allen & Collens, 1930): limestone; the tower with its carillon, 119.5 m (392 feet), narrows from 30 m at its foot to 14; the nave
 * lies north of it. Layer by layer after the laser survey. x: to the east, z: to the south, from the middle of the tower.
 */
export function riversideChurch(): Built {
  const p = new Parts(), C = 0xcac0ad, stone = solidMat('mon-riverside', C, 0.9, 0), lead = solidMat('mon-riverside-roof', 0x6f7f83, 0.7, 0.15), dark = solidMat('mon-church-door', DOOR, 0.6, 0.3), DIM = 0x8f8878;
  // A story of the tower: in each bay a pair of narrow pointed openings that go up through all of it, between flat piers.
  const tall = (key: string, bay: number, h: number, sill: number, spring: number, half: number) => pattern(key, bay, h, [48, 256], (x, y) => { const u = Math.abs(x - bay / 2), q = u - half - 0.18; return y > h - 0.7 || y < 0.5 ? 0xd6cdbb : inPointed(q, y, half, sill, spring) ? (Math.abs((y % 3.9) - 1.95) > 1.5 && y < spring - 3 ? DIM : 0x23272d) : u > bay / 2 - 0.28 ? 0xd6cdbb : C; }, 0.9);
  const Z = 1.1, square = [-1, -1, 1, -1, 1, 1, -1, 1], stage = (m: THREE.Material, a: number, y0: number, b: number, y1: number) => p.loft(m, square, [a, y0, b, y1], 0, Z), ledge = (a: number, y: number) => p.loft(stone, square, [a, y - 0.4, a + 0.5, y, a + 0.5, y + 0.9, a - 0.3, y + 0.9], 0, Z);
  // The foot, as wide as the nave, with set-backs up to the shaft.
  const foot = pattern('mon-riverside-foot', 5.5, 12, [48, 96], (x, y) => (inPointed(Math.abs(x - 2.75) - 0.55, y, 0.42, 4, 8) ? 0x2a2f36 : y % 12 < 0.4 ? 0xd6cdbb : C), 0.9);
  p.walls(foot, -15.4, 15.4, -16.4, 16.6, -0.5, 36); p.span(stone, -15.6, 15.6, 35.6, 36.4, -16.6, 16.8); p.walls(foot, -13.4, 13.4, -13.2, 14.6, 36.4, 45.4); p.span(stone, -13.6, 13.6, 45.2, 46.2, -13.4, 14.8);
  for (const [x, z] of [[-14.4, -15.2], [14.4, -15.2], [-14.4, 15.4], [14.4, 15.4]]) { p.cyl(stone, 2.3, 2.1, 42, x, -0.5, z, 8); p.cyl(stone, 2.2, 0.1, 5, x, 41.5, z, 8); }
  // The shaft, narrower with every story.
  stage(tall('mon-river-1', 5.15, 15, 1.4, 9.8, 0.62), 10.4, 46, 10.1, 61); ledge(10.1, 61); stage(tall('mon-river-2', 5, 21, 1.4, 17.4, 0.6), 10.05, 61.5, 9.4, 82.5); ledge(9.4, 82.4);
  stage(tall('mon-river-3', 4.4, 17, 1.2, 13.6, 0.62), 9.1, 83, 8.1, 100); ledge(8.1, 99.8); stage(tall('mon-river-4', 3.75, 13.6, 0.8, 10, 0.6), 7.8, 100.4, 7.2, 114); p.loft(stone, square, [7.2, 113.6, 7.5, 114, 7.5, 115.4, 7, 115.4], 0, Z); p.loft(lead, square, [6.6, 114, 0, 118.4], 0, Z);
  // Piers at its corners and along its sides, each with a spire.
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { p.rod(stone, [a * 10.3, 44, Z + b * 10.3], [a * 7.3, 114, Z + b * 7.3], 1.25, 8); p.cyl(stone, 1.25, 0.05, 6.2, a * 7.3, 113.4, Z + b * 7.3, 8); p.cyl(stone, 1.5, 0.08, 6, a * 10.4, 60, Z + b * 10.4, 8, true); p.cyl(stone, 1.3, 0.06, 5.5, a * 9.6, 81, Z + b * 9.6, 8, true); }
  for (let k = 0; k < 4; k++) for (const t of [-0.5, 0, 0.5]) { const f = (r: number, y: number): [number, number, number] => { const c = [[r * t, r], [r, -r * t], [-r * t, -r], [-r, r * t]][k]; return [c[0], y, Z + c[1]]; }; p.rod(stone, f(10.35, 46), f(7.45, 114.6), 0.42, 5); const [x, , z] = f(7.45, 0); p.cyl(stone, 0.5, 0.04, 3.6, x, 114.6, z, 5); }
  p.cyl(stone, 0.7, 0.06, 5, 0, 114.9, Z, 6);
  // The nave: eight bays with buttresses, a round-ended choir, a steep roof.
  const bay = pattern('mon-riverside-bay', 4.9, 33, [64, 256], (x, y) => {
    const u = x - 2.45; if (y > 32.2 || Math.abs(y - 12.2) < 0.25) return 0xd6cdbb; if (inPointed(Math.abs(u) - 0.75, y, 0.55, 4.2, 7.6)) return 0x2a2f36;
    if (!inPointed(u, y, 1.85, 14.5, 24.5)) return C; if (inPointed(Math.abs(u) - 0.88, y, 0.72, 14.9, 23)) return Math.abs((y % 2.4) - 1.2) > 1.13 ? 0x565a60 : 0x2a2f36; return Math.hypot(u, y - 25.6) < 0.62 ? 0x2a2f36 : 0xd6cdbb;
  }, 0.9);
  const N = -16.4, E = -55.6, end = [[14.2, E], [9.4, -61], [3.4, -63], [-3.4, -63], [-9.4, -61], [-14.2, E]];
  p.wall(bay, 14.2, N, 14.2, E, 0, 33); p.wall(bay, -14.2, E, -14.2, N, 0, 33); for (let i = 0; i < 5; i++) { const [a, b] = [end[i], end[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]); p.wall(bay, a[0], a[1], b[0], b[1], 0, 33, 2.45 - l / 2); }
  for (let i = 0; i <= 8; i++) for (const e of [-1, 1]) { const z = N + ((E - N) * i) / 8; p.span(stone, e > 0 ? 14 : -16.2, e > 0 ? 16.2 : -14, -0.5, 15, z - 0.6, z + 0.6); p.span(stone, e > 0 ? 14 : -15.2, e > 0 ? 15.2 : -14, 15, 29, z - 0.5, z + 0.5); p.cyl(stone, 0.65, 0.05, 4, e * 14.5, 32.8, z, 5, true); }
  for (const [x, z] of end.slice(1, 5)) { p.cyl(stone, 1.1, 0.9, 32, x, -0.5, z - 0.3, 6); p.cyl(stone, 0.9, 0.05, 5, x, 31.5, z - 0.3, 6, true); }
  const G = 14.4, T: [number, number, number][] = [[0, 45.3, N + 6], [0, 45.3, E]]; p.faces(lead, [[[G, 33, N], [G, 33, E], T[1], T[0]], [[-G, 33, E], [-G, 33, N], T[0], T[1]], ...end.slice(0, 5).map(([x, z], i): [number, number, number][] => [[x, 33, z], [end[i + 1][0], 33, end[i + 1][1]], T[1]])]);
  // What stands south and east of the tower: the vestibule, and the low arms of the cloister.
  p.walls(foot, -7, 6.5, 16.4, 28, -0.5, 26); p.span(lead, -7.1, 6.6, 25.8, 26.4, 16.4, 28.1); for (const [x0, x1, z0, z1, h] of [[-12.4, -7, 16.4, 27.6, 11], [6.5, 17, 16.4, 27.6, 10], [15.4, 26, -3.6, 28, 7.2], [26, 44.4, 4, 9.6, 9.6]]) { p.walls(foot, x0, x1, z0, z1, -0.5, h); p.span(lead, x0 - 0.1, x1 + 0.1, h - 0.1, h + 0.4, z0 - 0.1, z1 + 0.1); p.solidBox(x0, x1, z0, z1, 0, h); }
  // The west door under the tower, and over it a rose in a round arch between two buttresses.
  const w = new Wall(p, -15.4, 0, -Math.PI / 2), r = 2.9; portal(w, stone, dark, rose('mon-rose-river-small', 1, 6, C), 0.95, 0, 5, 8.2, 20.5, 3);
  for (const e of [-1, 1]) { w.box(stone, e * 8 - 1.5, e * 8 + 1.5, -0.5, 24, 0, 2.8); w.box(stone, e * 8 - 1.3, e * 8 + 1.3, 24, 34.5, 0, 1.6); }
  const disk = new THREE.Shape(); disk.absarc(0, 29, r, 0, Math.PI * 2, false); w.face(rose('mon-rose-river', r, 8, C), disk, 0.3, -r, 29 - r); const bow = new THREE.Shape([[4.9, 22], [4.9, 29], ...[...Array(13)].map((_, i) => [Math.cos((i * Math.PI) / 12) * 4.9, 29 + Math.sin((i * Math.PI) / 12) * 4.9]), [-4.9, 22], [-4.2, 22], ...[...Array(13)].map((_, i) => [-Math.cos((i * Math.PI) / 12) * 4.2, 29 + Math.sin((i * Math.PI) / 12) * 4.2]), [4.2, 22]].map(([x, y]) => new THREE.Vector2(x, y))); w.slab(stone, bow, 0, 1.2);
  p.solidBox(-15.4, 15.4, -16.4, 16.6, 0, 46); p.solidBox(-9.5, 9.5, Z - 9.5, Z + 9.5, 46, 114); p.solidBox(-14.4, 14.4, -56, -16.4, 0, 36); p.solid(ngon(8, 9, 0, 0, -54), 0, 36); p.solidBox(-7, 6.5, 16.4, 28, 0, 26);
  return p.done();
}

export const CHURCH_BUILDERS: Record<string, () => Built> = { stJohnFront, riversideChurch };
