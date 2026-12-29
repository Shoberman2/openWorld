// More landmarks at their measured places (see exact-models.ts): where the survey of 2014 is too old or cannot see the thing itself, the
// place, the turn and the size are taken from the city's outlines of today and from its aerial photo of 2022.
import * as THREE from 'three';
import { built, facadeMat, glowMat, merged, ngon, prism, rect, solidMat, type Built } from './kit.ts';
import { shell } from './shell.ts';

type Builder = () => Built;
type P3 = [number, number, number];

const put = (b: Built, g: THREE.BufferGeometry, m: THREE.Material, detail = false) => { const x = new THREE.Mesh(g, m); x.castShadow = x.receiveShadow = true; b.group.add(x); if (detail) b.detail.push(x); return x; };
const many = (b: Built, g: THREE.BufferGeometry[], m: THREE.Material, detail = false) => { const x = merged(g, m); b.group.add(x); if (detail) b.detail.push(x); return x; };
const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
function bar(a: P3, c: P3, t: number, t2 = t) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...c), len = A.distanceTo(B), up = Math.abs(B.y - A.y) > len * 0.99 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  return new THREE.BoxGeometry(t, t2, len).applyMatrix4(new THREE.Matrix4().lookAt(B, A, up).setPosition(A.add(B).multiplyScalar(0.5)));
}

/**
 * 432 Park Avenue: 28.5 m to a side, 425.5 m high, six square windows across, and after every twelve floors two left open to the wind
 * behind the same concrete frame. The survey caught it half built: it gives the place, the turn and the low buildings around it.
 */
const park432: Builder = () => {
  const b = built(), cx = -18.3, cz = 0.2, W = 28.5, H = W / 2, F = 425.5 / 90, white = solidMat('ex-432', 0xc9c6bf, 0.75, 0), core = solidMat('ex-432-core', 0x5a5d61, 0.8, 0.1);
  shell(b, 'park432', { own: (f) => (f.hi > 30 || (f.x < -3 && Math.abs(f.z) < 17) ? 'none' : null) });
  const open: THREE.BufferGeometry[] = [], frame = facadeMat('ex432');
  for (let f = 0; f < 90; f += 14) {
    const y0 = f * F, y1 = Math.min(90, f + 12) * F, y2 = Math.min(90, f + 14) * F;
    put(b, prism(rect(W, W, cx, cz), f ? y0 : -1.6, y1, [W / 6 * 4, F * 4]), frame);
    if (y2 - y1 < 1) continue;
    for (let i = 0; i <= 6; i++) for (const s of [-1, 1]) { const u = -H + 0.55 + (i * (W - 1.1)) / 6; open.push(box(cx + u - 0.55, cx + u + 0.55, y1, y2, cz + s * H - (s > 0 ? 1.1 : 0), cz + s * H + (s > 0 ? 0 : 1.1))); if (i && i < 6) open.push(box(cx + s * H - (s > 0 ? 1.1 : 0), cx + s * H + (s > 0 ? 0 : 1.1), y1, y2, cz + u - 0.55, cz + u + 0.55)); }
    const y = (y1 + y2) / 2; for (const s of [-1, 1]) open.push(box(cx - H, cx + H, y - 0.5, y + 0.5, cz + s * (H - 0.55) - 0.55, cz + s * (H - 0.55) + 0.55), box(cx + s * (H - 0.55) - 0.55, cx + s * (H - 0.55) + 0.55, y - 0.5, y + 0.5, cz - H, cz + H));
    put(b, prism(rect(10, 10, cx, cz), y1, y2, [4, 4]), core);
  }
  many(b, open, white);
  b.solids.push({ ring: rect(W, W, cx, cz), y0: -2, y1: 425.5 });
  return b;
};

/** 56 Leonard Street: middle and size from the aerial photo; how each floor is pushed out in the stack is not on record and only like it. */
const leonard56: Builder = () => {
  const b = built(), floors = 57, fh = 250 / floors, geos: THREE.BufferGeometry[] = [], rand = (s: number) => { const x = Math.sin(s * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  let k = 0;
  for (let i = 0; i < floors;) {
    const n = i < 10 ? 10 : 1 + Math.floor(rand(i * 3.7) * 2.2), y0 = i * fh, y1 = Math.min(floors, i + n) * fh, up = i / floors;
    let w = 34, d = 27, cx = 0, cz = 0;
    if (i >= 10) {
      const wild = up < 0.6 ? 0.25 : 0.25 + (up - 0.6) * 2, less = up > 0.82 ? (up - 0.82) * 42 : 0;
      w += (rand(k * 5.1) - 0.4) * 10 * wild - less; d += (rand(k * 7.3) - 0.4) * 9 * wild - less * 0.8; cx = (rand(k * 2.9) - 0.5) * 12 * wild; cz = (rand(k * 4.3) - 0.5) * 11 * wild;
    }
    geos.push(prism(rect(w, d, cx, cz), i ? y0 : -1.6, y1, [9.6, 17.52], true));
    i += n; k++;
  }
  many(b, geos, facadeMat('nycLeonard'));
  b.solids.push({ ring: rect(35, 28), y0: 0, y1: 250 });
  return b;
};

/** The Vessel: 80 landings and 154 flights of stairs, five landings round and a flight to each side of every one; 45.7 m wide at the top (the city's outline). */
const vessel: Builder = () => {
  const b = built(), copper = solidMat('ex-vessel', 0x9a6040, 0.4, 0.6), steel = solidMat('ex-vessel-tread', 0x55524e, 0.7, 0.3), N = 5, L = 16, TOP = 45.4, under: THREE.BufferGeometry[] = [], walk: THREE.BufferGeometry[] = [];
  const R = (k: number) => 8.2 + (21.6 - 8.2) * (k / (L - 1)) ** 0.85, Y = (k: number) => 0.9 + (k * (TOP - 0.9)) / (L - 1), A = (k: number, i: number) => ((i + (k % 2) / 2) / N) * Math.PI * 2;
  for (let k = 0; k < L; k++) for (let i = 0; i < N; i++) {
    const a = A(k, i), r = R(k), y = Y(k), half = (Math.PI * r) / N * 0.3, P = (t: number, rr: number, h: number): P3 => [Math.cos(a) * rr - Math.sin(a) * t, h, Math.sin(a) * rr + Math.cos(a) * t];
    under.push(bar(P(-half, r, y - 0.55), P(half, r, y - 0.55), 3.1, 1)); walk.push(bar(P(-half, r, y + 0.03), P(half, r, y + 0.03), 2.6, 0.08));
    if (k + 1 === L) continue;
    // Two flights up, one to each side, onto the landings half a step on.
    for (const s of [-1, 1]) { const c = a + (s * Math.PI) / N, r1 = R(k + 1), y1 = Y(k + 1), h1 = (Math.PI * r1) / N * 0.3, Q = (t: number, h: number): P3 => [Math.cos(c) * r1 - Math.sin(c) * t, h, Math.sin(c) * r1 + Math.cos(c) * t]; under.push(bar(P(s * half * 0.9, r, y - 0.55), Q(-s * h1 * 0.9, y1 - 0.55), 2.8, 0.95)); walk.push(bar(P(s * half * 0.9, r, y), Q(-s * h1 * 0.9, y1), 2.5, 0.1)); }
  }
  many(b, under, copper); many(b, walk, steel);
  b.solids.push({ ring: ngon(10, 8.4), y0: 0, y1: 2 });
  return b;
};

/**
 * The Oculus: the hall lies 9 degrees off the streets (the city's outline: 110 by 33.4 m). Its two rows of ribs run straight across it and
 * out into wings that reach furthest at opposite ends: their tips are measured on the aerial photo, their height is the architect's (168 feet).
 */
const oculus: Builder = () => {
  const b = built(), white = solidMat('ex-oculus', 0xd2d3d1, 0.5, 0.1), glass = solidMat('ex-oculus-glass', 0x8fa5b3, 0.1, 0.6), L = 53, W = 16.4, half = (x: number) => W * Math.max(0, 1 - (x / (L + 1.5)) ** 2) ** 0.62;
  const ribs: THREE.BufferGeometry[] = [], hall: number[] = [];
  for (let i = 0; i <= 24; i++) { const x = -L + (i * 2 * L) / 24; hall.push(x, -half(x)); }
  for (let i = 24; i >= 0; i--) { const x = -L + (i * 2 * L) / 24; hall.push(x, half(x)); }
  put(b, prism(hall, -1.6, 3.4, [3, 3]), white);
  // How high the hall is over x: 29 m in the middle, low at both ends.
  const ridge = (x: number) => 8 + 21 * Math.max(0, 1 - (x / (L + 3)) ** 2);
  const skin: number[] = [];
  for (let i = 0; i < 48; i++) for (const s of [-1, 1]) {
    const x0 = -L + (i * 2 * L) / 48, x1 = x0 + (2 * L) / 48, at = (x: number, t: number): P3 => [x, 3.4 + (ridge(x) - 3.4) * Math.sin(t * Math.PI / 2), s * (1.6 + Math.max(0, half(x) - 1.6) * Math.cos(t * Math.PI / 2))];
    for (let k = 0; k < 5; k++) { const [p, q, r, u] = [at(x0, k / 5), at(x1, k / 5), at(x1, (k + 1) / 5), at(x0, (k + 1) / 5)]; skin.push(...(s > 0 ? [...p, ...q, ...r, ...p, ...r, ...u] : [...p, ...r, ...q, ...p, ...u, ...r])); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(skin, 3)); g.computeVertexNormals(); put(b, g, glass);
  // The skylight along the spine, in pieces that follow it.
  many(b, Array.from({ length: 22 }, (_, i) => { const x = -44 + i * 4; return bar([x, ridge(x) + 0.1, 0], [x + 4, ridge(x + 4) + 0.1, 0], 2.8, 0.3); }), glowMat('ex-oculus-sky', 0xeaf4ff, 0.12, 1.6));
  for (let i = 0; i <= 56; i++) {
    const x = -48.5 + (i * 97) / 56, t = (x + 47) / 94.5, tips = [-(14.5 + (53.8 - 14.5) * t), 39.1 + (12.6 - 39.1) * ((x + 46.4) / 94)];
    for (const [j, s] of [-1, 1].entries()) {
      const h = half(x), y = ridge(x), tip = tips[j], out = Math.abs(tip), rise = y + (out - 2) * 0.6;
      let from: P3 = [x, 0, s * (h + 0.5)];
      for (let q = 1; q <= 4; q++) { const a = (q / 4) * (Math.PI / 2), to: P3 = [x, 3 + (y - 2.4) * Math.sin(a), s * (2 + Math.max(0, h - 1.5) * Math.cos(a))]; ribs.push(bar(from, to, 0.45, 0.95)); from = to; }
      ribs.push(bar(from, [x, rise, tip], 0.4, 0.8));
    }
  }
  many(b, ribs, white);
  b.solids.push({ ring: hall, y0: 0, y1: 15 });
  return b;
};

/** The rink of Rockefeller Center (17.8 by 35.7 m on the aerial photo), Prometheus at its west side, and the flags around the plaza. */
const rink: Builder = () => {
  const b = built(), stone = solidMat('ex-rink-stone', 0xc9c2b4, 0.85, 0), gold = solidMat('ex-gold', 0xd9a63a, 0.3, 1);
  // (The real one lies a floor below the street; here it is raised a little, to clear the slope.)
  put(b, box(-10.2, 10.2, -1, 0.95, -19.2, 19.2), stone, true); put(b, box(-8.9, 8.9, 0.9, 1.02, -17.85, 17.85), solidMat('ex-ice', 0xe8f2fa, 0.15, 0), true);
  // Prometheus lies along a ring with the zodiac, fire in his right hand.
  const x = -15.4, y = 1.2, fig = [box(x - 1.2, x + 1.2, 0, y, -3.2, 3.2), new THREE.CapsuleGeometry(0.55, 2.1, 4, 10).rotateX(Math.PI / 2 - 0.35).translate(x + 0.3, y + 2.7, 0.2), new THREE.SphereGeometry(0.42, 10, 8).translate(x + 0.4, y + 3.7, -1.55), bar([x + 0.3, y + 3.2, -1.1], [x + 0.6, y + 4.7, -2.2], 0.3), bar([x + 0.3, y + 3, -0.8], [x + 0.8, y + 2.6, -2.4], 0.28), bar([x + 0.3, y + 2.1, 1.3], [x + 0.5, y + 1.4, 3], 0.42), bar([x + 0.3, y + 2, 1.2], [x + 0.6, y + 0.9, 2.3], 0.42)];
  many(b, fig, gold, true); put(b, new THREE.TorusGeometry(2.5, 0.3, 8, 32).rotateY(Math.PI / 2).translate(x, y + 2.7, 0.3), gold, true);
  put(b, box(x - 2.2, x - 1.6, 0, 6.5, -9, 9), solidMat('ex-rink-wall', 0x8a4b3a, 0.6, 0.05), true);
  const poles: THREE.BufferGeometry[] = [], flags: THREE.BufferGeometry[] = [], n = 12;
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) { const px = -13 + i * 2.6, pz = s * 21; poles.push(new THREE.CylinderGeometry(0.06, 0.08, 9, 5).translate(px, 4.5, pz)); flags.push(new THREE.PlaneGeometry(1.7, 1.1).translate(px + 0.9, 8.2, pz)); }
  for (let i = 0; i < 14; i++) { poles.push(new THREE.CylinderGeometry(0.06, 0.08, 9, 5).translate(14.6, 4.5, -18.2 + i * 2.8)); flags.push(new THREE.PlaneGeometry(1.7, 1.1).rotateY(Math.PI / 2).translate(14.6, 8.2, -17.3 + i * 2.8)); }
  many(b, poles, solidMat('flagpole', 0xd8d8d8, 0.4, 0.8), true);
  const mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.9, vertexColors: true }), fm = many(b, flags, mat, true), colors = [0xc8102e, 0x003da5, 0x009739, 0xffcd00, 0xffffff, 0x00205b], col = new Float32Array(fm.geometry.getAttribute('position').count * 3);
  for (let i = 0; i < col.length / 3; i++) new THREE.Color(colors[Math.floor(i / 6) % 6]).toArray(col, i * 3);
  fm.geometry.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return b;
};

/** The glass cube over the store on Fifth Avenue: 32 feet to every side, the round lift and stair inside, and as on the aerial photo two fields of nine mirrored skylights each. */
const cube: Builder = () => {
  const b = built(), S = 9.75, h = S / 2, glass = solidMat('ex-cube-glass', 0xd9e8e6, 0.03, 0.1), steel = solidMat('lm-steel', 0xd6dadf, 0.18, 1), granite = solidMat('ex-granite', 0xb9b3a7, 0.85, 0);
  Object.assign(glass, { transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.6 });
  put(b, new THREE.BoxGeometry(S, S, S).translate(0, h, 0), glass).castShadow = false;
  // Three panes to a wall, glass fins behind the joints.
  const seams: THREE.BufferGeometry[] = [], fins: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) for (const k of [-1, 1]) {
    seams.push(box(k * S / 6 - 0.015, k * S / 6 + 0.015, 0, S, s * h - 0.015, s * h + 0.015), box(s * h - 0.015, s * h + 0.015, 0, S, k * S / 6 - 0.015, k * S / 6 + 0.015), box(k * S / 6 - 0.015, k * S / 6 + 0.015, S - 0.02, S + 0.01, -h, h), box(s * h - 0.03, s * h + 0.03, 0, S, k * h - 0.03, k * h + 0.03));
    fins.push(box(k * S / 6 - 0.015, k * S / 6 + 0.015, 0, S, s * (h - 0.25) - 0.22, s * (h - 0.25) + 0.22), box(s * (h - 0.25) - 0.22, s * (h - 0.25) + 0.22, 0, S, k * S / 6 - 0.015, k * S / 6 + 0.015));
  }
  for (const s of [-1, 1]) seams.push(box(-h, h, S - 0.03, S + 0.03, s * h - 0.03, s * h + 0.03), box(s * h - 0.03, s * h + 0.03, S - 0.03, S + 0.03, -h, h));
  many(b, seams, solidMat('ex-cube-seam', 0x9aa3a8, 0.4, 0.6)); many(b, fins, glass, true).castShadow = false;
  put(b, new THREE.CircleGeometry(3.3, 40).rotateX(-Math.PI / 2).translate(0, 0.03, 0), solidMat('ex-cube-well', 0x2a2c30, 0.6, 0), true);
  put(b, new THREE.CylinderGeometry(3.4, 3.4, 1.05, 40, 1, true).translate(0, 0.55, 0), glass, true); put(b, new THREE.TorusGeometry(3.4, 0.04, 6, 48).rotateX(Math.PI / 2).translate(0, 1.08, 0), steel, true);
  put(b, new THREE.CylinderGeometry(1.25, 1.25, 3.2, 32, 1, true).translate(0, 1.6, 0), glass, true); put(b, new THREE.CylinderGeometry(1.3, 1.3, 0.12, 32).translate(0, 3.25, 0), steel, true);
  const lens: THREE.BufferGeometry[] = [];
  for (const z0 of [-14.8, 15.6]) for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) lens.push(new THREE.SphereGeometry(1.05, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.5, 1).translate(-3.2 + i * 3.15, 0, z0 + (k - 1) * 3.05));
  many(b, lens, solidMat('ex-cube-lens', 0xdfe6ea, 0.05, 1), true);
  many(b, [box(-7.6, -4.7, 0, 0.45, 12.1, 19.7), box(4.4, 7, 0, 0.45, 12.1, 19.7)], granite, true);
  b.solids.push({ ring: rect(S, S), y0: 0, y1: S });
  return b;
};

export const PLACE_BUILDERS: Record<string, Builder> = { park432, leonard56, vessel, oculus, rink, appleCube: cube };
