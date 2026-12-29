// Three landmarks of Queens and Brooklyn that no survey of buildings knows, because they are none. Middle, turn and width are measured on
// the city's aerial photo of 2022; heights come from the parks department and the Landmarks Commission.
import * as THREE from 'three';
import { cyclone } from './cyclone.ts';
import { built, glowMat, merged, ngon, solidMat, type Built } from './kit.ts';

type P3 = [number, number, number];
const many = (b: Built, g: THREE.BufferGeometry[], m: THREE.Material, detail = false) => { const x = merged(g, m); b.group.add(x); if (detail) b.detail.push(x); return x; };
function bar(a: P3, c: P3, t: number, t2 = t) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...c), len = A.distanceTo(B), up = Math.abs(B.y - A.y) > len * 0.99 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  return new THREE.BoxGeometry(t, t2, len).applyMatrix4(new THREE.Matrix4().lookAt(B, A, up).setPosition(A.add(B).multiplyScalar(0.5)));
}

/** Rough coasts, longitude and latitude by turns. */
const LAND = [
  [-168, 66, -156, 71, -128, 70, -95, 72, -82, 67, -94, 59, -82, 53, -78, 62, -64, 60, -56, 52, -66, 45, -75, 38, -81, 31, -80, 25, -84, 30, -97, 27, -97, 20, -90, 21, -87, 16, -83, 10, -79, 8, -85, 10, -95, 16, -105, 20, -113, 30, -120, 34, -124, 42, -124, 48, -134, 57, -150, 60, -164, 55],
  [-78, 8, -72, 12, -60, 9, -50, 1, -35, -6, -39, -16, -48, -26, -57, -36, -65, -42, -68, -53, -74, -50, -73, -38, -70, -20, -80, -6, -79, 2],
  [-17, 15, -10, 31, -5, 36, 10, 37, 20, 31, 32, 31, 43, 11, 51, 11, 40, -4, 40, -16, 32, -28, 19, -35, 12, -18, 13, -5, 9, 4, -7, 5],
  [-9, 38, -9, 43, -1, 44, -4, 48, 8, 54, 10, 58, 6, 61, 14, 67, 26, 71, 40, 67, 60, 69, 75, 72, 105, 77, 140, 73, 178, 69, 163, 60, 156, 52, 142, 59, 135, 54, 140, 47, 128, 40, 121, 38, 121, 30, 110, 20, 105, 10, 101, 14, 98, 8, 92, 21, 80, 14, 77, 8, 72, 20, 60, 25, 57, 18, 44, 13, 35, 29, 36, 36, 27, 37, 22, 37, 13, 45, 17, 40, 12, 42, 3, 43],
  [114, -22, 122, -17, 131, -12, 136, -15, 142, -11, 146, -19, 153, -27, 149, -38, 140, -38, 131, -32, 115, -34],
  [-50, 60, -42, 60, -22, 70, -20, 80, -40, 83, -60, 80, -55, 70],
];
/** The Unisphere (1964): a globe of stainless steel 120 feet wide and with its foot 140 feet high, in a round pool 310 feet wide. */
const unisphere = (): Built => {
  const b = built(), steel = solidMat('ex-uni', 0xc4c9ce, 0.35, 0.9), plate = solidMat('ex-uni-land', 0xaab0b6, 0.4, 0.9), R = 18.3, Y = 42.7 - R, tilt = new THREE.Matrix4().makeRotationZ((-23.5 * Math.PI) / 180), lines: THREE.BufferGeometry[] = [];
  const on = (lon: number, lat: number, r = R): P3 => { const a = (lon * Math.PI) / 180, l = (lat * Math.PI) / 180, v = new THREE.Vector3(Math.cos(l) * Math.cos(a) * r, Math.sin(l) * r, -Math.cos(l) * Math.sin(a) * r).applyMatrix4(tilt); return [v.x, v.y + Y, v.z]; };
  const path = (pts: P3[], t: number) => { for (let i = 1; i < pts.length; i++) lines.push(bar(pts[i - 1], pts[i], t)); };
  for (let lon = -180; lon < 180; lon += 15) path(Array.from({ length: 17 }, (_, i) => on(lon, -80 + i * 10)), 0.2);
  for (let lat = -75; lat <= 75; lat += 15) path(Array.from({ length: 37 }, (_, i) => on(-180 + i * 10, lat)), lat ? 0.2 : 0.32);
  // The orbits of three early satellites.
  for (const [lean, turn, r] of [[0.62, 0.3, 22.2], [-0.5, 1.9, 21.4], [1.25, 0.9, 22.8]]) { const m = new THREE.Matrix4().makeRotationY(turn).multiply(new THREE.Matrix4().makeRotationX(lean)); path(Array.from({ length: 49 }, (_, i) => { const a = (i / 48) * Math.PI * 2, v = new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r).applyMatrix4(m); return [v.x, v.y + Y, v.z] as P3; }), 0.14); }
  many(b, lines, steel);
  // Land: plates along the sphere, cut small enough to bend with it.
  const pos: number[] = [];
  for (const c of LAND) {
    const pts = Array.from({ length: c.length / 2 }, (_, i) => new THREE.Vector2(c[i * 2], c[i * 2 + 1]));
    const cut = (p: THREE.Vector2, q: THREE.Vector2, r: THREE.Vector2, deep: number) => {
      const L = [p.distanceTo(q), q.distanceTo(r), r.distanceTo(p)], m = Math.max(...L);
      if (m > 14 && deep < 7) { const k = L.indexOf(m), [a, d, e] = k === 0 ? [p, q, r] : k === 1 ? [q, r, p] : [r, p, q], h = a.clone().add(d).multiplyScalar(0.5); cut(a, h, e, deep + 1); cut(h, d, e, deep + 1); } else pos.push(...on(p.x, p.y, R + 0.25), ...on(q.x, q.y, R + 0.25), ...on(r.x, r.y, R + 0.25));
    };
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(pts, [])) cut(pts[i], pts[j], pts[k], 0);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); plate.side = THREE.DoubleSide;
  const land = new THREE.Mesh(g, plate); land.castShadow = land.receiveShadow = true; b.group.add(land);
  // Three legs under it, the pool, and the ring of fountains (twelve sides, 30 m out).
  const foot = Array.from({ length: 3 }, (_, i) => { const a = (i / 3) * Math.PI * 2 + 0.5, c: P3 = [Math.cos(a) * 6.5, 0, Math.sin(a) * 6.5]; return bar(c, [Math.cos(a) * 3, Y - R * 0.97, Math.sin(a) * 3], 1.1, 0.7); });
  many(b, foot, steel);
  many(b, [new THREE.CylinderGeometry(47.2, 47.2, 0.5, 72, 1, true).translate(0, 0.25, 0), new THREE.RingGeometry(46.5, 47.2, 72).rotateX(-Math.PI / 2).translate(0, 0.5, 0), new THREE.CylinderGeometry(9, 9.6, 0.9, 40).translate(0, 0.45, 0)], solidMat('ex-uni-stone', 0xb9b4a8, 0.85, 0));
  many(b, [new THREE.CircleGeometry(46.5, 72).rotateX(-Math.PI / 2).translate(0, 0.32, 0)], solidMat('ex-uni-pool', 0x7fa9bd, 0.08, 0.3)).castShadow = false;
  const ring = ngon(12, 30, 0.13); many(b, ring.filter((_, i) => i % 2 === 0).map((x, i) => bar([x, 0.5, ring[i * 2 + 1]], [ring[(i * 2 + 2) % 24], 0.5, ring[(i * 2 + 3) % 24]], 1.1, 0.25)), solidMat('ex-uni-grate', 0x3a4046, 0.7, 0.3), true);
  b.solids.push({ ring: ngon(12, 9), y0: 0, y1: Y - R }, { ring: ngon(14, R * 0.8), y0: Y - R * 0.6, y1: Y + R });
  return b;
};

/** Deno's Wonder Wheel (1920): 150 feet high, 24 cars, green steel; it turns in the plane of the shore. */
const wonderWheel = (): Built => {
  const b = built(), green = solidMat('ex-wheel', 0x3f8f6a, 0.55, 0.3), blue = solidMat('ex-wheel-leg', 0x3b62b0, 0.55, 0.3), R = 20.6, Y = 45.7 - R, p: THREE.BufferGeometry[] = [], legs: THREE.BufferGeometry[] = [], red: THREE.BufferGeometry[] = [], white: THREE.BufferGeometry[] = [], N = 24;
  const at = (i: number, r: number, z: number): P3 => { const a = (i / N) * Math.PI * 2; return [Math.cos(a) * r, Y + Math.sin(a) * r, z]; };
  for (const z of [-1.9, 1.9]) for (let i = 0; i < N; i++) {
    p.push(bar(at(i, R, z), at(i + 1, R, z), 0.32), bar(at(i, 13, z), at(i + 1, 13, z), 0.24), bar(at(i, 13, z), at(i + 1, R, z), 0.16), bar(at(i + 1, 13, z), at(i, R, z), 0.16));
    if (i % 2 === 0) p.push(bar([0, Y, z], at(i, R, z), 0.26));
  }
  for (let i = 0; i < N; i++) { p.push(bar(at(i, R, -1.9), at(i, R, 1.9), 0.2)); const [x, y] = at(i, i % 3 ? 16 : R + 0.2, 0); (i % 3 ? red : white).push(new THREE.BoxGeometry(1.9, 1.9, 2.2).translate(x, y - 1.1, 0)); }
  p.push(new THREE.CylinderGeometry(1, 1, 5.4, 14).rotateX(Math.PI / 2).translate(0, Y, 0));
  for (const z of [-2.7, 2.7]) for (const s of [-1, 1]) { legs.push(bar([0, Y, z], [s * 9, 0, z * 2], 0.6)); for (const h of [0.35, 0.65]) legs.push(bar([-9 * (1 - h), Y * h, z * (2 - h)], [9 * (1 - h), Y * h, z * (2 - h)], 0.25)); }
  many(b, p, green); many(b, legs, blue); many(b, red, solidMat('ex-wheel-red', 0xb8362f, 0.6, 0.1), true); many(b, white, solidMat('ex-wheel-white', 0xe9e6dc, 0.6, 0.1), true);
  many(b, Array.from({ length: N }, (_, i) => new THREE.SphereGeometry(0.22, 5, 4).translate(...at(i, R + 0.2, 2.1))), glowMat('ex-wheel-lamp', 0xffe2a0, 0.1, 4), true);
  b.solids.push({ ring: [-9, -5.5, 9, -5.5, 9, 5.5, -9, 5.5], y0: 0, y1: 3 });
  return b;
};

/** The Parachute Jump (1939): 250 feet of red steel lattice with its flagpole on six sides, twelve arms at the top. */
const parachuteJump = (): Built => {
  const b = built(), red = solidMat('ex-jump', 0xb5473c, 0.6, 0.25), p: THREE.BufferGeometry[] = [], H = 76.2 - 4, r = (y: number) => 1.6 + 4.6 * (1 - Math.min(1, y / (H - 6))) ** 1.5, P = (i: number, y: number): P3 => { const a = (i / 6) * Math.PI * 2; return [Math.cos(a) * r(y), y, Math.sin(a) * r(y)]; };
  const levels = Array.from({ length: 15 }, (_, i) => 3 + (i / 14) * (H - 9));
  for (let k = 0; k + 1 < levels.length; k++) for (let i = 0; i < 6; i++) p.push(bar(P(i, levels[k]), P(i, levels[k + 1]), 0.42), bar(P(i, levels[k]), P(i + 1, levels[k + 1]), 0.2), bar(P(i + 1, levels[k]), P(i, levels[k + 1]), 0.2), bar(P(i, levels[k + 1]), P(i + 1, levels[k + 1]), 0.24));
  // The arms (measured: 17 m out to the rings the parachutes hung in).
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2 + 0.13, c = Math.cos(a), s = Math.sin(a), tip: P3 = [c * 14.6, H - 2.5, s * 14.6]; p.push(bar([c * 1.6, H - 6, s * 1.6], tip, 0.26), bar([c * 1.6, H, s * 1.6], tip, 0.3)); for (let k = 0; k < 8; k++) { const u = (k / 8) * Math.PI * 2, v = ((k + 1) / 8) * Math.PI * 2; p.push(bar([tip[0] + Math.cos(u) * 2.6, tip[1], tip[2] + Math.sin(u) * 2.6], [tip[0] + Math.cos(v) * 2.6, tip[1], tip[2] + Math.sin(v) * 2.6], 0.16)); if (k % 2) p.push(bar(tip, [tip[0] + Math.cos(u) * 2.6, tip[1], tip[2] + Math.sin(u) * 2.6], 0.14)); } }
  p.push(new THREE.CylinderGeometry(0.1, 0.18, 4, 6).translate(0, H + 2, 0)); many(b, p, red);
  // The pavilion around its foot: six sides, painted red, blue and yellow.
  many(b, [new THREE.CylinderGeometry(9, 9, 3.4, 6).translate(0, 1.7, 0)], solidMat('ex-jump-base', 0xb0473d, 0.75, 0)); many(b, [new THREE.CylinderGeometry(9.9, 9.9, 0.5, 6).translate(0, 3.6, 0)], solidMat('ex-jump-roof', 0xd8b24a, 0.75, 0));
  b.solids.push({ ring: ngon(6, 9), y0: 0, y1: 3.8 }, { ring: ngon(6, 3), y0: 3.8, y1: H });
  return b;
};

export const PARK_BUILDERS = { unisphere, wonderWheel, parachuteJump, cyclone };
