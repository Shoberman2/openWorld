// Landmarks that stand on their own measured shape (measured.json): plan, turn, setbacks and heights are the survey's, and only what a
// survey from the air cannot give is made by hand: spires' metal, arches, columns, sculpture, the diagrid. Same frame as models.ts: x the
// landmark's east, z its south, y up from the ground on record. Sizes that come from elsewhere say so.
import * as THREE from 'three';
import { built, glowMat, facadeMat, merged, nightMats, ngon, placed, prism, rect, solidMat, tier, type Built } from './kit.ts';
import { facesGeometry, shell } from './shell.ts';
import type { Face, P3 } from './measured.ts';

type Builder = () => Built;

const STEEL = () => solidMat('ex-steel', 0xc9cccf, 0.34, 0.55);
const VERDIGRIS = () => solidMat('ex-copper', 0x6fa58e, 0.65, 0.2);
const GOLD = () => solidMat('ex-gold', 0xd9a63a, 0.3, 1);
const MARBLE = () => solidMat('ex-marble', 0xa9a294, 0.85, 0);
const DARK = () => solidMat('ex-dark', 0x23272d, 0.35, 0.3);
const stone = (c: number) => solidMat(`ex-stone-${c}`, c, 0.88, 0);

const put = (b: Built, g: THREE.BufferGeometry, m: THREE.Material, detail = false) => { const x = new THREE.Mesh(g, m); x.castShadow = x.receiveShadow = true; b.group.add(x); if (detail) b.detail.push(x); return x; };
const many = (b: Built, g: THREE.BufferGeometry[], m: THREE.Material, detail = false) => { if (!g.length) return; const x = merged(g, m); b.group.add(x); if (detail) b.detail.push(x); };
const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
/** Flat faces given by their corners, looking away from a point inside. */
function facets(polys: P3[][], inside: P3): Face[] {
  return polys.map((pts) => {
    const [a, b, c] = pts, e = b.map((v, i) => v - a[i]), f = c.map((v, i) => v - a[i]);
    let n: P3 = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    const l = Math.hypot(...n) || 1, s = n[0] * (a[0] - inside[0]) + n[1] * (a[1] - inside[1]) + n[2] * (a[2] - inside[2]) < 0 ? -1 : 1;
    n = [(n[0] / l) * s, (n[1] / l) * s, (n[2] / l) * s];
    return { what: 'lean', pts, n, lo: Math.min(...pts.map((p) => p[1])), hi: Math.max(...pts.map((p) => p[1])), x: a[0], z: a[2] };
  });
}
/** A square bar from a to b. */
function bar(a: P3, b: P3, t: number, t2 = t) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), len = A.distanceTo(B), up = Math.abs(B.y - A.y) > len * 0.99 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  return new THREE.BoxGeometry(t, t2, len).applyMatrix4(new THREE.Matrix4().lookAt(B, A, up).setPosition(A.add(B).multiplyScalar(0.5)));
}
/** Light thrown on walls after dark: nothing by day. */
function flood(key: string, color: number, glow: number) {
  const have = nightMats.find((m) => m.name === key);
  if (have) return have;
  const m = new THREE.MeshStandardMaterial({ color: 0, roughness: 1, metalness: 0, emissive: color, emissiveIntensity: 0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, envMapIntensity: 0 });
  m.name = key; m.userData.glow = glow; nightMats.push(m);
  return m;
}
/** An arch as a flat shape: half width, height to where it starts to bend, pointed or round. */
function arch(r: number, spring: number, pointed = false) {
  const s = new THREE.Shape();
  s.moveTo(-r, 0); s.lineTo(-r, spring);
  if (pointed) { s.quadraticCurveTo(-r, spring + r * 1.1, 0, spring + r * 1.75); s.quadraticCurveTo(r, spring + r * 1.1, r, spring); } else s.absarc(0, spring, r, Math.PI, 0, true);
  s.lineTo(r, 0); s.closePath();
  return s;
}

// ------------------------------------------------------------------ Midtown's towers

/** Limestone to the 86th floor (319.4 m), above it the metal mooring mast and the antenna to 440 m (443 m over Fifth Avenue's lowest door). */
const empire: Builder = () => {
  const b = built(), mast = solidMat('ex-mast', 0xb4b6b5, 0.5, 0.25), antenna = solidMat('ex-antenna', 0x8d8f90, 0.6, 0.2);
  const faces = shell(b, 'esb', { skin: { kind: 'limestone', wall: 0xcfc6b4 }, own: (f) => (f.lo >= 378 ? antenna : f.lo >= 332.8 ? mast : null) });
  // The mast's tall windows: one strip of glass in the middle of each side, lit from within.
  const glass = glowMat('ex-mast-glass', 0xffe9c0, 0.02, 2.2), cx = 10.1;
  many(b, [box(cx - 1.5, cx + 1.5, 336, 370, 5.45, 5.62), box(cx - 1.5, cx + 1.5, 336, 370, -5.62, -5.45), box(15.45, 15.62, 336, 370, -1.5, 1.5), box(4.52, 4.69, 336, 370, -1.5, 1.5)], glass);
  many(b, [-0.5, 0.5].flatMap((k) => [box(cx + k - 0.08, cx + k + 0.08, 336, 370, 5.5, 5.72), box(cx + k - 0.08, cx + k + 0.08, 336, 370, -5.72, -5.5), box(15.5, 15.72, 336, 370, k - 0.08, k + 0.08), box(4.42, 4.6, 336, 370, k - 0.08, k + 0.08)]), mast, true);
  // From the 72nd floor up it is lit at night, in changing colors.
  const crown = flood('esb-crown', 0xffffff, 0.85); crown.userData.cycle = true;
  put(b, facesGeometry(faces.filter((f) => f.lo >= 268 && f.what === 'wall')), crown).castShadow = false;
  put(b, new THREE.SphereGeometry(0.7, 8, 6).translate(cx, 440.6, 0), glowMat('beacon-red', 0xff2a1a, 1, 5));
  return b;
};

/** The crown and spire in stainless steel, its triangular windows along every arch (they light up at night), and the eagles of the 61st floor. */
const chrysler: Builder = () => {
  const b = built(), steel = STEEL();
  const faces = shell(b, 'chrysler', { skin: { kind: 'deco', wall: 0xc4c0b6 }, own: (f) => (f.lo >= 203.9 || (f.what === 'lean' && f.lo > 195) ? steel : null) });
  // The rims of the arches: the slanted ends of the crown's upright walls, by side and by distance from the middle.
  const rims = new Map<string, { n: P3; p: P3; q: P3 }[]>();
  for (const f of faces) {
    if (f.what !== 'lean' || f.lo < 200 || f.hi > 285 || Math.abs(f.n[1]) > 0.05 || f.pts.length !== 3) continue;
    const ax = Math.abs(f.n[0]) > 0.9 ? 0 : Math.abs(f.n[2]) > 0.9 ? 2 : -1;
    if (ax < 0) continue;
    const top = f.pts.reduce((s, p) => (p[1] > s[1] ? p : s)), other = f.pts.find((p) => Math.hypot(p[0] - top[0], p[2] - top[2]) > 0.05);
    if (!other) continue;
    const k = `${ax}${Math.sign(f.n[ax as 0 | 2])}${Math.round(f.pts[0][ax as 0 | 2] / 0.7)}`, l = rims.get(k);
    if (l) l.push({ n: f.n, p: other, q: top }); else rims.set(k, [{ n: f.n, p: other, q: top }]);
  }
  const win: number[] = [];
  for (const l of rims.values()) {
    const side = Math.abs(l[0].n[0]) > 0.9 ? 2 : 0, pts = l.flatMap((r) => [r.p, r.q]).sort((p, q) => p[side] - q[side]), u0 = pts[0][side], u1 = pts[pts.length - 1][side], low = Math.min(...pts.map((p) => p[1])), high = Math.max(...pts.map((p) => p[1]));
    if (u1 - u0 < 4) continue;
    const mid = (u0 + u1) / 2, n = l[0].n;
    // Rays from the foot of the arch to its rim, a window at the end of each.
    const count = Math.max(3, Math.round(((u1 - u0) / 2 + (high - low)) / 2.1));
    for (let i = 0; i < count; i++) {
      const u = u0 + ((u1 - u0) * (0.5 - 0.5 * Math.cos((Math.PI * (i + 0.5)) / count))), k = pts.findIndex((p) => p[side] >= u), p = pts[Math.max(0, k - 1)], q = pts[Math.max(0, k)], t = q[side] - p[side] > 0.01 ? (u - p[side]) / (q[side] - p[side]) : 0, y = p[1] + (q[1] - p[1]) * t;
      const du = u - mid, dy = y - (low - 2), d = Math.hypot(du, dy) || 1, e = [du / d, dy / d], at = (r: number, s: number): P3 => { const a = u - e[0] * r - e[1] * s, h = y - e[1] * r + e[0] * s, o = 0.07; return side ? [p[0] + n[0] * o, h, a] : [a, h, p[2] + n[2] * o]; };
      const [A, B, C] = [at(0.45, 0), at(2.3, 0.62), at(2.3, -0.62)], w = (B[side] - A[side]) * (C[1] - A[1]) - (C[side] - A[side]) * (B[1] - A[1]);
      win.push(...A, ...(w * (side ? -n[0] : n[2]) > 0 ? [...B, ...C] : [...C, ...B]));
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(win, 3)); g.computeVertexNormals();
  put(b, g, glowMat('ex-chrysler-win', 0xfff2cf, 0.03, 4)).castShadow = false;
  // Eagles at the corners of the 61st floor, winged radiator caps at those of the 31st.
  const birds: THREE.BufferGeometry[] = [], c0 = -0.25;
  for (const [x, z] of [[9, 16.3], [-9.1, 16.3], [9, -16.3], [-9.1, -16.3], [13.3, 9.4], [13.3, -9.6], [-13.8, 9.3], [-13.8, -9.3]]) {
    const a = Math.atan2(Math.sign(x - c0) * 1, Math.sign(z) * 1);
    birds.push(placed(new THREE.ConeGeometry(0.75, 4.6, 5).rotateX(Math.PI / 2), x + Math.sin(a) * 1.9, 202.4, z + Math.cos(a) * 1.9, a), placed(new THREE.BoxGeometry(1.5, 1.5, 2), x + Math.sin(a) * 0.3, 201.9, z + Math.cos(a) * 0.3, a));
  }
  for (const [x, z] of [[22.2, 21.6], [-22.6, 21.6], [22.2, -21.9], [-22.6, -21.9]]) {
    const a = Math.atan2(Math.sign(x), Math.sign(z));
    birds.push(new THREE.SphereGeometry(1.3, 10, 8).scale(1, 1.15, 1).translate(x, 91.6, z)); for (const s of [-1, 1]) birds.push(placed(new THREE.BoxGeometry(3.4, 1.1, 0.25), x + Math.cos(a) * s * 2, 92.2, z - Math.sin(a) * s * 2, a, 0, s * 0.35));
  }
  many(b, birds, steel, true);
  return b;
};

/** The tower stands on four columns 114 feet high at the middle of its sides and on its core; the survey, from above, could not see under it. */
const citigroup: Builder = () => {
  const b = built(), white = solidMat('ex-citi', 0xb9bec3, 0.45, 0.25), X0 = -44.25, X1 = 3.2, Z0 = -18.9, Z1 = 28.6, FOOT = 34.7, cx = (X0 + X1) / 2, cz = (Z0 + Z1) / 2;
  const tower = (f: Face) => f.hi > 200;
  shell(b, 'citigroup', { skin: { kind: 'glass', wall: 0xdfe3e6, system: 1, light: true, floor: 3.9, street: 0 }, edit: (f) => (tower(f) && f.what === 'wall' && f.lo < FOOT ? { ...f, lo: FOOT, pts: f.pts.map((p): P3 => [p[0], Math.max(p[1], FOOT), p[2]]) } : f), own: (f) => (tower(f) && f.what !== 'wall' ? white : null) });
  put(b, prism([X0, Z0, X1, Z0, X1, Z1, X0, Z1], FOOT - 1.2, FOOT + 0.05, [4, 4]), white);
  const w = 7.3 / 2;
  many(b, [[cx, Z0 + w], [cx, Z1 - w], [X0 + w, cz], [X1 - w, cz]].map(([x, z]) => box(x - w, x + w, -2, FOOT, z - w, z + w)), white);
  tier(b, rect(17, 17, cx, cz), -2, FOOT, 'nycCitiBands', { mat: DARK() });
  // The glass front of the hall beside it, under the tower's edge.
  put(b, box(1.2, 1.7, -2, 26.4, Z0, Z1), facadeMat('nycHearstGlass'));
  b.solids = b.solids.filter((s) => s.y1 < 200); b.solids.push({ ring: [X0, Z0, X1, Z0, X1, Z1, X0, Z1], y0: FOOT, y1: 279.6 });
  for (const [x, z] of [[cx, Z0 + w], [cx, Z1 - w], [X0 + w, cz], [X1 - w, cz]]) b.solids.push({ ring: rect(w * 2, w * 2, x, z), y0: -2, y1: FOOT });
  return b;
};

/** The cast-stone base of 1928 as measured; on it the steel and glass tower of 2006, whose corners are cut back at every second row of the diagrid. */
const hearst: Builder = () => {
  const b = built(), steel = solidMat('ex-hearst-steel', 0xc3c8cc, 0.4, 0.75), tower = (f: Face) => f.lo >= 21.9 && f.hi > 150;
  shell(b, 'hearst', { skin: { kind: 'office', wall: 0xcdbd9c }, own: (f) => (tower(f) ? 'none' : null) });
  // Measured: the tower's sides, the height where its corners are whole for the last time (167.2 m) and its top.
  const X0 = -29.2, X1 = 20.8, Z0 = -19.25, Z1 = 18.85, CUT = 6.4, Y: number[] = [181.3];
  for (let y = 167.2; y > 26; y -= 16.46) Y.push(y);
  Y.push(21.5);
  const cut = (k: number) => (k % 2 ? 0 : CUT), mid: P3 = [(X0 + X1) / 2, 100, (Z0 + Z1) / 2], walls: P3[][] = [], bars: THREE.BufferGeometry[] = [];
  const sides: { at(u: number, y: number, o?: number): P3; len: number; n: number }[] = [
    { at: (u, y, o = 0) => [X0 + u, y, Z0 - o], len: X1 - X0, n: 4 }, { at: (u, y, o = 0) => [X0 + u, y, Z1 + o], len: X1 - X0, n: 4 },
    { at: (u, y, o = 0) => [X0 - o, y, Z0 + u], len: Z1 - Z0, n: 3 }, { at: (u, y, o = 0) => [X1 + o, y, Z0 + u], len: Z1 - Z0, n: 3 },
  ];
  // Where the bars meet on a row: at the corners and between where these are whole, half a step on where they are cut.
  const nodes = (s: (typeof sides)[0], k: number) => { const step = s.len / s.n; return k % 2 ? Array.from({ length: s.n + 1 }, (_, i) => i * step) : Array.from({ length: s.n }, (_, i) => (i === 0 ? CUT : i === s.n - 1 ? s.len - CUT : (i + 0.5) * step)); };
  for (let k = 0; k + 1 < Y.length; k++) {
    const [hi, lo] = [Y[k], Y[k + 1]], [a, c] = [cut(k), cut(k + 1)];
    for (const s of sides) {
      walls.push([s.at(c, lo), s.at(s.len - c, lo), s.at(s.len - a, hi), s.at(a, hi)]);
      const up = nodes(s, k), down = nodes(s, k + 1), step = s.len / s.n;
      for (const u of up) for (const d of down) if (Math.abs(u - d) < step * 0.62) bars.push(bar(s.at(d, lo, 0.15), s.at(u, hi, 0.15), 0.9, 0.7));
      bars.push(bar(s.at(a, hi, 0.15), s.at(s.len - a, hi, 0.15), 0.6, 0.6));
    }
    for (const [x, z, ix, iz] of [[X0, Z0, 1, 1], [X1, Z0, -1, 1], [X1, Z1, -1, -1], [X0, Z1, 1, -1]]) {
      const whole = a ? lo : hi, open = a ? hi : lo, p: P3 = [x, whole, z], q: P3 = [x + ix * CUT, open, z], r: P3 = [x, open, z + iz * CUT];
      walls.push([p, q, r]); if (a) bars.push(bar(q, r, 0.6));
    }
  }
  const glass = facadeMat('nycHearstGlass');
  put(b, facesGeometry(facets(walls, mid), [12, 16.46]), glass);
  put(b, prism([X0 + CUT, Z0, X1 - CUT, Z0, X1, Z0 + CUT, X1, Z1 - CUT, X1 - CUT, Z1, X0 + CUT, Z1, X0, Z1 - CUT, X0, Z0 + CUT], 174, 174.3), solidMat('ex-roof', 0x9a9b98, 0.9, 0));
  many(b, bars, steel);
  b.solids.push({ ring: [X0, Z0, X1, Z0, X1, Z1, X0, Z1], y0: 21, y1: 181.3 });
  return b;
};

/**
 * One World Trade Center: a square base, and above 60 m eight tall triangles that turn the square by half a corner up to the parapet at
 * 419.3 m. Measured middle, sides and turn; the survey caught the last hoist still on its east side, so the shape is drawn out here.
 */
const owtc: Builder = () => {
  const b = built(), cx = -16.4, cz = 0, H = 31.25, y0 = 60.2, y1 = 419.3, sq = (r: number, y: number): P3[] => [[cx - r, y, cz - r], [cx + r, y, cz - r], [cx + r, y, cz + r], [cx - r, y, cz + r]];
  const B = sq(H, y0), F = sq(H, -2), T: P3[] = [[cx, y1, cz - H], [cx + H, y1, cz], [cx, y1, cz + H], [cx - H, y1, cz]], mid: P3 = [cx, 200, cz], up: P3[][] = [], base: P3[][] = [];
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; up.push([B[i], B[j], T[i]], [B[j], T[i], T[j]]); base.push([F[i], F[j], B[j], B[i]]); }
  const grid = facadeMat('blueGlass');
  put(b, facesGeometry(facets(up, mid), [3, 4.1]), grid);
  // The windowless foot is behind glass fins: finer, brighter.
  put(b, facesGeometry(facets(base, mid), [1.5, 4.1]), grid);
  const steel = solidMat('ex-owtc-steel', 0xd8dde3, 0.35, 0.8), edges: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; edges.push(bar(B[i], T[i], 0.5), bar(B[j], T[i], 0.5), bar(T[i], T[j], 0.8), bar(F[i], B[i], 0.5)); }
  many(b, edges, steel);
  put(b, prism(T.flatMap((p) => [p[0], p[2]]), 408.8, 409.1), solidMat('ex-roof', 0x9a9b98, 0.9, 0));
  // The ring on the roof (measured: 21 m out, to 429.6 m) and the mast with its platforms, to 546.3 m (541.3 m over the street).
  many(b, [new THREE.CylinderGeometry(21, 21, 2.2, 48, 1, true).translate(cx, 428.5, cz), new THREE.CylinderGeometry(17, 17, 2.2, 48, 1, true).translate(cx, 428.5, cz), new THREE.RingGeometry(17, 21, 48).rotateX(-Math.PI / 2).translate(cx, 429.6, cz), ...Array.from({ length: 24 }, (_, i) => { const a = (i / 24) * Math.PI * 2; return bar([cx + Math.cos(a) * 19, 409, cz + Math.sin(a) * 19], [cx + Math.cos(a) * 19, 428, cz + Math.sin(a) * 19], 0.5); })], steel);
  many(b, [new THREE.CylinderGeometry(0.5, 2.3, 126, 12).translate(cx, 472, cz), ...[463, 476, 488, 500, 512, 524].map((y, i) => new THREE.CylinderGeometry(3.1 - i * 0.3, 3.1 - i * 0.3, 1.1, 14).translate(cx, y, cz)), new THREE.CylinderGeometry(0.1, 0.5, 11, 8).translate(cx, 540.5, cz)], steel);
  many(b, Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * Math.PI * 2; return bar([cx + Math.cos(a) * 19, 428, cz + Math.sin(a) * 19], [cx, 463, cz], 0.18); }), steel, true);
  put(b, new THREE.SphereGeometry(1, 8, 6).translate(cx, 545, cz), glowMat('beacon-white', 0xffffff, 0.8, 6));
  b.solids.push({ ring: rect(H * 2, H * 2, cx, cz), y0: -2, y1: y0 }, { ring: ngon(8, H * 1.02, Math.PI / 8, cx, cz), y0, y1 });
  return b;
};

/** Cream terra-cotta to the tower's shoulders; its steep roof, those of the four corner turrets and the lantern are green copper. */
const woolworth: Builder = () => {
  const b = built(), copper = VERDIGRIS();
  shell(b, 'woolworth', { skin: { kind: 'deco', wall: 0xdfd6c0 }, own: (f) => ((f.what === 'lean' && Math.abs(f.n[1]) > 0.05 && f.lo > 100) || f.lo >= 223 || (f.what === 'roof' && f.hi > 223) ? copper : null) });
  put(b, new THREE.ConeGeometry(0.55, 5, 8).translate(16.7, 242, 0), GOLD());
  return b;
};

// ------------------------------------------------------------------ stone fronts

/** White marble with slate roofs. The towers face Fifth Avenue (the model's west); their fronts, windows and pinnacles are drawn after photographs. */
const stPatricks: Builder = () => {
  const b = built(), marble = MARBLE(), trim = solidMat('ex-marble-light', 0xbab3a5, 0.8, 0), slate = solidMat('ex-slate', 0x6c7274, 0.75, 0.05), glass = glowMat('ex-stpat-glass', 0xffb866, 0.02, 1.5);
  shell(b, 'stpat', { own: (f) => (f.what === 'lean' && f.n[1] > 0.3 ? slate : marble) });
  const dark: THREE.BufferGeometry[] = [], light: THREE.BufferGeometry[] = [], pins: THREE.BufferGeometry[] = [];
  // Turned to look west (-x), north (-z) or south.
  const west = (s: THREE.Shape, x: number, y: number, z: number) => placed(new THREE.ShapeGeometry(s, 10), x, y, z, -Math.PI / 2), side = (s: THREE.Shape, x: number, y: number, z: number, dir: number) => placed(new THREE.ShapeGeometry(s, 8), x, y, z, dir < 0 ? Math.PI : 0);
  const rib = (s: THREE.Shape, inner: THREE.Shape) => { const h = new THREE.Shape(s.getPoints(10)); h.holes.push(new THREE.Path(inner.getPoints(10))); return new THREE.ExtrudeGeometry(h, { depth: 0.5, bevelEnabled: false }); };
  const pinnacle = (x: number, y: number, z: number, w: number, h: number) => pins.push(new THREE.BoxGeometry(w, h * 0.45, w).translate(x, y + h * 0.225, z), new THREE.ConeGeometry(w * 0.72, h * 0.55, 4).rotateY(Math.PI / 4).translate(x, y + h * 0.725, z));
  const X = -58.5, MID = -0.4;
  // The front: the great door under its gable, the rose window, a door and tall windows in each tower.
  dark.push(west(arch(2.6, 6.2, true), X - 0.12, 0, MID), placed(new THREE.CircleGeometry(4, 32), X - 0.12, 25.5, MID, -Math.PI / 2));
  light.push(placed(rib(arch(3.7, 6.4, true), arch(2.6, 6.2, true)), X, 0, MID, -Math.PI / 2), placed(new THREE.TorusGeometry(4.1, 0.35, 6, 32), X - 0.15, 25.5, MID, -Math.PI / 2));
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; light.push(bar([X - 0.2, 25.5 + Math.sin(a) * 1, MID + Math.cos(a) * 1], [X - 0.2, 25.5 + Math.sin(a) * 4, MID + Math.cos(a) * 4], 0.16)); }
  light.push(bar([X - 0.4, 11.5, MID - 4.6], [X - 0.4, 17.6, MID], 0.45), bar([X - 0.4, 11.5, MID + 4.6], [X - 0.4, 17.6, MID], 0.45));
  for (let i = -3; i <= 3; i++) dark.push(west(arch(0.42, 2.4, true), X - 0.12, 31.6, MID + i * 1.5));
  for (const z of [-12.05, 11.25]) {
    dark.push(west(arch(1.7, 4.4, true), X - 0.12, 0, z), west(arch(1.9, 8.5, true), X - 0.12, 13.2, z));
    light.push(placed(rib(arch(2.6, 4.6, true), arch(1.7, 4.4, true)), X, 0, z, -Math.PI / 2), placed(rib(arch(2.5, 8.7, true), arch(1.9, 8.5, true)), X, 13.2, z, -Math.PI / 2), bar([X - 0.4, 8.2, z - 3.4], [X - 0.4, 12.6, z], 0.35), bar([X - 0.4, 8.2, z + 3.4], [X - 0.4, 12.6, z], 0.35));
    for (const k of [-1, 1]) { dark.push(west(arch(0.95, 9.5, true), X - 0.12, 30.5, z + k * 1.75)); for (const y of [13.2, 30]) light.push(box(X - 0.55, X, y - 0.45, y, z - 5.1, z + 5.1)); }
    // The belfry's windows on the other sides, and buttresses at the corners, growing thinner upwards.
    for (const k of [-1, 1]) { const t = z + k * 5.15; dark.push(side(arch(0.95, 9.5, true), -54 - 1.75, 30.5, t + k * 0.12, k), side(arch(0.95, 9.5, true), -54 + 1.75, 30.5, t + k * 0.12, k)); }
    for (const [x, u] of [[X, z - 5.1], [X, z + 5.1], [-49.5, z - 5.1], [-49.5, z + 5.1]]) { light.push(box(x - 0.8, x + 0.8, -2, 30, u - 0.8, u + 0.8), box(x - 0.6, x + 0.6, 30, 49, u - 0.6, u + 0.6)); pinnacle(x, 49, u, 1.5, 11); }
    for (const [x, u] of [[-54, z - 5], [-54, z + 5], [X, z], [-49.5, z]]) pinnacle(x, 49.5, u, 0.9, 7);
    // Crockets up the eight edges of the spire, and the cross.
    for (let i = 0; i < 8; i++) for (let k = 0; k < 9; k++) { const a = Math.PI / 8 + (i * Math.PI) / 4, t = k / 9.6, r = 3.6 * (1 - t); pins.push(new THREE.OctahedronGeometry(0.32).translate(-54 + Math.cos(a) * r, 62 + t * 36, z + Math.sin(a) * r)); }
    light.push(box(-54.12, -53.88, 99, 102.4, z - 0.12, z + 0.12), box(-54.12, -53.88, 100.8, 101.1, z - 0.9, z + 0.9));
  }
  // The aisles and the clerestory: a window in each bay, buttresses with pinnacles between.
  for (const s of [-1, 1]) {
    const wall = s < 0 ? -19.4 : 18.9, up = s < 0 ? -7.95 : 7.85;
    for (let i = 0; i < 5; i++) {
      const x = -46 + i * 7.05;
      dark.push(side(arch(1.6, 6.5, true), x, 5.5, wall + s * 0.12, s)); light.push(placed(rib(arch(2.1, 6.7, true), arch(1.6, 6.5, true)), x, 5.5, wall, s < 0 ? Math.PI : 0));
      dark.push(side(arch(1.7, 5.2, true), x, 22.6, up + s * 0.12, s));
    }
    for (let i = 0; i <= 5; i++) { const x = -49.5 + i * 7.05; light.push(box(x - 0.6, x + 0.6, -2, 19.5, wall - 0.9 + s * 0.3, wall + 0.9 + s * 0.3)); pinnacle(x, 19.5, wall, 1.3, 7.5); }
    // The transept's great window.
    const t = s * 23, m = -0.4;
    dark.push(side(arch(3.4, 11, true), m, 9.5, t + s * 0.12, s), side(arch(1.6, 4.2, true), m, 0, t + s * 0.12, s)); light.push(placed(rib(arch(4.1, 11.2, true), arch(3.4, 11, true)), m, 9.5, t, s < 0 ? Math.PI : 0));
    for (const k of [-1.7, 0, 1.7]) light.push(box(m + k - 0.12, m + k + 0.12, 9.5, 24, t + s * 0.05, t + s * 0.3));
    for (const x of [-8.2, 7.5]) { light.push(box(x - 0.8, x + 0.8, -2, 33.8, t - 0.8, t + 0.8)); pinnacle(x, 33.8, t, 1.5, 9); }
  }
  many(b, dark, glass); many(b, light, trim); many(b, pins, trim, true);
  return b;
};

/** Grand Central's front on 42nd Street: three arched windows 18 m high between pairs of fluted columns, and over them the clock with Mercury, Minerva and Hercules. */
const grandCentral: Builder = () => {
  const b = built(), lime = solidMat('ex-gct', 0xb7a98e, 0.88, 0), light = solidMat('ex-gct-light', 0xc6b99f, 0.85, 0), glass = glowMat('ex-gct-glass', 0xffd9a0, 0.02, 2.4), roof = solidMat('ex-gct-roof', 0x7f9187, 0.75, 0.1);
  shell(b, 'gct', { own: (f) => (f.what === 'lean' && f.n[1] > 0.3 ? roof : lime) });
  const Z = 43.55, MID = 0.45, dark: THREE.BufferGeometry[] = [], pale: THREE.BufferGeometry[] = [], frame: THREE.BufferGeometry[] = [];
  const front = (s: THREE.Shape, x: number, y: number, o = 0.1) => new THREE.ShapeGeometry(s, 14).translate(x, y, Z + o);
  // From the elevated roadway's level (6 m) up to the cornice.
  for (const k of [-1, 0, 1]) {
    const x = MID + k * 19.2;
    dark.push(front(arch(5, 13.2), x, 8));
    const ring = new THREE.Shape(arch(6.1, 13.2).getPoints(14)); ring.holes.push(new THREE.Path(arch(5, 13.2).getPoints(14)));
    pale.push(new THREE.ExtrudeGeometry(ring, { depth: 0.55, bevelEnabled: false }).translate(x, 8, Z));
    for (let i = -4; i <= 4; i++) { const h = 13.2 + Math.sqrt(Math.max(0, 25 - i * i * 1.21)); frame.push(box(x + i * 1.1 - 0.07, x + i * 1.1 + 0.07, 8, 8 + h, Z + 0.1, Z + 0.28)); }
    for (let i = 1; i < 9; i++) { const y = 8 + i * 2, r = y > 21.2 ? Math.sqrt(Math.max(0, 25 - (y - 21.2) ** 2)) : 5; frame.push(box(x - r, x + r, y - 0.07, y + 0.07, Z + 0.1, Z + 0.26)); }
  }
  for (const k of [-1.5, -0.5, 0.5, 1.5]) for (const s of [-1, 1]) {
    const x = MID + k * 19.2 + s * 1.75;
    pale.push(new THREE.CylinderGeometry(0.88, 1.02, 17.2, 14).translate(x, 17.4, Z + 1.35), box(x - 1.25, x + 1.25, 26, 27.4, Z, Z + 2.6), box(x - 1.25, x + 1.25, 6.4, 8.8, Z, Z + 2.6));
  }
  pale.push(box(MID - 33.5, MID + 33.5, 27.4, 29.6, Z, Z + 2.7), box(MID - 34.2, MID + 34.2, 29.6, 30.5, Z, Z + 3.6), box(-43.4, 44.2, 30.5, 31.2, Z - 0.2, Z + 1.1), box(-43, 43.8, 35.4, 36.3, Z - 0.3, Z + 0.7), box(-43, 43.8, 5.6, 6.4, Z - 0.2, Z + 0.8));
  // The shops and doors at the street.
  for (let i = 0; i < 14; i++) dark.push(new THREE.PlaneGeometry(4.4, 3.8).translate(-39.5 + i * 6.15, 2.2, Z + 0.1));
  // Transportation, by Jules-Félix Coutan (48 feet high): the clock, and the three figures around it.
  const y = 32.4, body = (x: number, h: number, w: number, top: number) => { pale.push(new THREE.SphereGeometry(1, 10, 8).scale(w, h / 2, w * 0.8).translate(x, y + top - h / 2, Z + 0.9), new THREE.SphereGeometry(0.62, 8, 6).translate(x, y + top + 0.35, Z + 0.9)); };
  pale.push(box(MID - 7.6, MID + 7.6, 31.2, 33.4, Z - 1.2, Z + 1.6), box(MID - 3, MID + 3, 33.4, 38.6, Z - 1, Z + 1.2));
  body(MID, 7, 1.35, 13.2); body(MID - 4.8, 4.8, 1.7, 5.6); body(MID + 4.8, 4.8, 1.7, 5.6);
  pale.push(bar([MID + 0.8, y + 12, Z + 0.9], [MID + 3.2, y + 13.6, Z + 1.2], 0.45), bar([MID - 0.8, y + 12, Z + 0.9], [MID - 2.4, y + 10, Z + 1.2], 0.45), placed(new THREE.ConeGeometry(1.9, 5, 5), MID - 1.9, y + 8.6, Z - 0.3, 0, 0, 0.6), placed(new THREE.ConeGeometry(1.9, 5, 5), MID + 1.9, y + 8.6, Z - 0.3, 0, 0, -0.6));
  const face = placed(new THREE.CylinderGeometry(1.95, 1.95, 0.3, 28).rotateX(Math.PI / 2), MID, 36, Z + 1.35);
  many(b, dark, glass); many(b, pale, light); many(b, frame, solidMat('ex-bronze', 0x4a4a42, 0.6, 0.4), true); put(b, face, glowMat('clockface', 0xfff4dc, 0.3, 3));
  put(b, new THREE.TorusGeometry(2.1, 0.28, 8, 28).translate(MID, 36, Z + 1.45), GOLD(), true);
  return b;
};

/** A lion lying on its pedestal, its head up (Patience and Fortitude), looking along +z. */
const lion = () => [box(-1.15, 1.15, -2.5, 1.7, -2.6, 2.6), new THREE.CapsuleGeometry(0.62, 2.4, 4, 10).rotateX(Math.PI / 2).translate(0, 2.35, -0.6), new THREE.SphereGeometry(0.95, 10, 8).translate(0, 3.05, 1), new THREE.SphereGeometry(0.5, 8, 6).scale(0.9, 0.9, 1.2).translate(0, 3, 1.8), box(-0.7, -0.3, 1.7, 2.1, 0.6, 2.4), box(0.3, 0.7, 1.7, 2.1, 0.6, 2.4), new THREE.SphereGeometry(0.62, 8, 6).translate(-0.4, 2.1, -1.9), new THREE.SphereGeometry(0.62, 8, 6).translate(0.4, 2.1, -1.9)];

/** The Library's front on Fifth Avenue (the model's east): three deep arches between paired Corinthian columns, the attic, the steps and the lions. */
const nypl: Builder = () => {
  const b = built(), marble = solidMat('ex-nypl', 0xb8b3a7, 0.85, 0), light = solidMat('ex-nypl-light', 0xc7c2b6, 0.82, 0), roof = solidMat('ex-nypl-roof', 0x7d7f7c, 0.8, 0.05), shade = solidMat('ex-nypl-shade', 0x4a4740, 0.95, 0), glass = glowMat('ex-nypl-glass', 0xffd49a, 0.02, 1.8);
  const portico = (f: Face) => f.what === 'wall' && f.n[0] > 0.9 && f.x > 43 && f.lo < 1;
  shell(b, 'nypl', { own: (f) => (f.what === 'lean' && f.n[1] > 0.3 ? roof : f.what === 'roof' && f.hi > 32 ? roof : portico(f) || f.what === 'lean' ? marble : f.what === 'roof' ? null : marble) });
  const pale: THREE.BufferGeometry[] = [], dark: THREE.BufferGeometry[] = [], doors: THREE.BufferGeometry[] = [], X = 44.2, east = (s: THREE.Shape, x: number, y: number, z: number) => placed(new THREE.ShapeGeometry(s, 12), x, y, z, Math.PI / 2);
  // y: the terrace lies 1.6 m over the ground on record, the steps go down to Fifth Avenue from there.
  for (const z of [-8.9, 0, 8.9]) {
    dark.push(east(arch(2.75, 7.4), X + 0.06, 1.8, z)); doors.push(east(arch(1.7, 5.6), X + 0.1, 1.8, z));
    const ring = new THREE.Shape(arch(3.3, 7.4).getPoints(12)); ring.holes.push(new THREE.Path(arch(2.75, 7.4).getPoints(12))); pale.push(placed(new THREE.ExtrudeGeometry(ring, { depth: 0.45, bevelEnabled: false }), X, 1.8, z, Math.PI / 2));
  }
  for (const z of [-13.6, -5.3, -3.6, 3.6, 5.3, 13.6]) pale.push(new THREE.CylinderGeometry(0.62, 0.74, 11, 14).translate(X + 1.1, 8.6, z), box(X, X + 2, 14.1, 15.2, z - 0.9, z + 0.9), box(X, X + 2.1, 1.6, 3.1, z - 0.95, z + 0.95));
  pale.push(box(X - 0.2, X + 2.1, 15.2, 17, -14.9, 14.9), box(X - 0.4, X + 2.9, 17, 17.9, -15.5, 15.5), box(42.6, 44, 23.9, 24.8, -11.8, 12.8), box(42.9, 43.8, 18.5, 19.3, -11.6, 12.6));
  for (const z of [-7.6, -2.6, 3.4, 8.6, -10.4, 11.4]) pale.push(new THREE.SphereGeometry(1, 8, 6).scale(0.4, 1.6, 0.55).translate(43.7, 21, z));
  // Its long walls: tall arched windows between flat piers, a cornice all around.
  for (const [z0, z1] of [[-57.5, -21.5], [22.8, 57.8]]) { const n = 6, w = (z1 - z0) / n; for (let i = 0; i < n; i++) { const z = z0 + (i + 0.5) * w; doors.push(east(arch(1.5, 6), 38.06, 4.5, z), east(new THREE.Shape([new THREE.Vector2(-1.1, 0), new THREE.Vector2(1.1, 0), new THREE.Vector2(1.1, 2.6), new THREE.Vector2(-1.1, 2.6)]), 38.06, 14.6, z)); pale.push(box(37.8, 38.35, 1.5, 18, z - w / 2 - 0.55, z - w / 2 + 0.55)); } pale.push(box(37.6, 38.7, 18, 19.2, z0 - 1, z1 + 1)); }
  for (const s of [-1, 1]) { const z = s < 0 ? -58.85 : 59.55; for (let i = 0; i < 12; i++) { const x = -39 + i * 6.7; doors.push(placed(new THREE.ShapeGeometry(arch(1.4, 6), 10), x, 4.5, z + s * 0.08, s < 0 ? Math.PI : 0)); } pale.push(box(-43.6, 38.4, 18, 19.2, z - 0.5, z + 0.5)); }
  // The west side on Bryant Park: the tall slits of the stacks under the reading room's arches.
  for (let i = 0; i < 9; i++) { const z = -32 + i * 8; doors.push(placed(new THREE.ShapeGeometry(arch(2.4, 5.4), 10), -44.35, 21.5, z, -Math.PI / 2)); for (let k = -1; k <= 1; k++) doors.push(new THREE.PlaneGeometry(0.7, 15).rotateY(-Math.PI / 2).translate(-44.35, 11, z + k * 2.2)); }
  // Measured on the aerial photo of 2022: steps from the portico to the terrace, the terrace with its paving, the lions beside the way down.
  for (let i = 0; i < 8; i++) pale.push(box(X, X + 5.4 + (7 - i) * 0.42, -1.5, 0.2 + i * 0.2, -11.6, 14.2));
  for (const [x, z] of [[58, -11], [58, 18.5]]) pale.push(...lion().map((g) => placed(g, x, -0.4, z, Math.PI / 2)));
  many(b, dark, shade); many(b, doors, glass); many(b, pale, light);
  return b;
};

/**
 * The Guggenheim: the survey gives the middle, the width at the top (18.9 m to all sides) and the height of the great rotunda, of the small
 * one to its north, and the tower of 1992 behind. How it narrows downward, band by band, only a photograph shows.
 */
const guggenheim: Builder = () => {
  const b = built(), dark = glowMat('ex-gugg-strip', 0xffe2b0, 0.02, 1.2), shade = solidMat('ex-gugg-shade', 0x4c4d4c, 0.7, 0.1);
  // The rotundas, the low parts on Fifth Avenue and under them go; the tower and what is behind it stay.
  const mine = (f: Face) => f.x < 3.6 || (f.z > -0.1 && Math.hypot(f.x + 0.6, f.z - 11.3) < 21);
  shell(b, 'guggenheim', { skin: { kind: 'grid', wall: 0xd9d0bd, street: 0 }, own: (f) => (mine(f) && f.hi < 40 ? (f.what === 'lean' && f.lo > 22 ? shade : 'none') : null) });
  const cx = -0.6, cz = 11.3, TOP = 23.1, bands: [number, number, number, number][] = [[4.6, 9.2, 15.4, 15.9], [10.2, 13.2, 16.1, 16.6], [14.2, 17.2, 17, 17.5], [18.2, TOP, 18, 18.9]];
  const walls: THREE.BufferGeometry[] = [], strips: THREE.BufferGeometry[] = [];
  for (const [i, [y0, y1, r0, r1]] of bands.entries()) { walls.push(new THREE.CylinderGeometry(r1, r0, y1 - y0, 64, 1, true).translate(cx, (y0 + y1) / 2, cz), new THREE.RingGeometry(r0 - 1.8, r0, 64).rotateX(Math.PI / 2).translate(cx, y0, cz), new THREE.RingGeometry(r1 - 2.6, r1, 64).rotateX(-Math.PI / 2).translate(cx, y1, cz)); if (i) strips.push(new THREE.CylinderGeometry(r0 - 1.1, r0 - 1.1, 1.1, 64, 1, true).translate(cx, y0 - 0.5, cz)); }
  put(b, new THREE.CylinderGeometry(13.6, 13.6, 7, 48, 1, true).translate(cx, 1.4, cz), shade);
  put(b, new THREE.CircleGeometry(18.6, 64).rotateX(-Math.PI / 2).translate(cx, TOP - 0.9, cz), solidMat('ex-roof', 0x9a9b98, 0.9, 0));
  // The small rotunda (measured: middle, 7.6 m to all sides, 13.8 m high), and the long band over the entrance that ties the two together.
  const sx = -7.8, sz = -22.4;
  walls.push(new THREE.CylinderGeometry(7.6, 7.2, 4.6, 48, 1, true).translate(sx, 6.4, sz), new THREE.CylinderGeometry(7.6, 7.6, 3.2, 48, 1, true).translate(sx, 12.2, sz), new THREE.CircleGeometry(7.6, 48).rotateX(-Math.PI / 2).translate(sx, 13.8, sz), new THREE.RingGeometry(5.8, 7.2, 48).rotateX(Math.PI / 2).translate(sx, 4.1, sz), new THREE.ConeGeometry(5, 3, 24).translate(sx, 15.2, sz));
  strips.push(new THREE.CylinderGeometry(6.7, 6.7, 2, 48, 1, true).translate(sx, 9.7, sz)); walls.push(new THREE.CylinderGeometry(5.8, 5.8, 6, 40, 1, true).translate(sx, 1.2, sz));
  walls.push(box(-15.3, 3.7, 4.6, 9, -30.4, 14), box(-14.6, -13.4, 9, 9.6, -15, 0)); put(b, box(-12.4, 3.7, -2, 4.6, -16, 0), shade);
  // The same band goes on around the big rotunda's foot and bulges out over the corner of 88th Street (measured, 8.1 m high).
  const foot = [-9, -1, -15.3, -1, -17.1, 2, -18.5, 5.1, -19.3, 8.4, -19.5, 12, -19.4, 16, -19.2, 20.4, -18.4, 23.1, -16.9, 25.6, -14.6, 27.3, -9.3, 28.1, 1.1, 28.1, 1.1, 14];
  walls.push(prism(foot, 4.3, 8.1), new THREE.ShapeGeometry(new THREE.Shape(Array.from({ length: foot.length / 2 }, (_, i) => new THREE.Vector2(foot[i * 2], foot[i * 2 + 1])))).rotateX(Math.PI / 2).translate(0, 4.3, 0));
  b.solids.push({ ring: foot, y0: 4.3, y1: 8.1 });
  // The parapet along the walk.
  walls.push(box(-16.6, -16.1, -1.5, 0.9, -30, 14));
  const m = solidMat('ex-gugg-both', 0xcdc8bc, 0.85, 0); m.side = THREE.DoubleSide;
  many(b, walls, m); many(b, strips, dark);
  b.solids = b.solids.filter((s) => s.y1 > 30 || s.y1 === 8.1);
  b.solids.push({ ring: ngon(20, 17, 0, cx, cz), y0: -2, y1: TOP }, { ring: ngon(14, 7.4, 0, sx, sz), y0: -2, y1: 13.8 }, { ring: rect(16, 30, -4.5, -15), y0: 4.6, y1: 9 });
  return b;
};

/** Fort Wood, the pedestal and the statue, all three as surveyed; the torch's flame, the crown's windows and the pedestal's loggia by hand. */
const liberty: Builder = () => {
  const b = built(), fort = stone(0x9c9384), granite = stone(0xb0a48f), grass = solidMat('ex-lawn', 0x6f8a52, 0.95, 0), skin = solidMat('ex-liberty', 0x86b3a4, 0.75, 0.05), flame = glowMat('ex-flame', 0xffc23a, 0.55, 5);
  shell(b, 'liberty', { own: (f) => (f.hi < 7.1 && f.what === 'roof' ? grass : f.hi <= 12.6 ? fort : granite) });
  shell(b, 'liberty', { body: 1, own: (f) => (f.lo > 86.3 ? flame : skin), smooth: 0.35 });
  // The loggia on each side of the pedestal, three openings between square pillars, and the ledges over and under it.
  const X0 = -10.7, X1 = 5.5, Z0 = -8.8, Z1 = 7.5, cx = (X0 + X1) / 2, cz = (Z0 + Z1) / 2, dark: THREE.BufferGeometry[] = [], light: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2, out = (k % 2 ? X1 - X0 : Z1 - Z0) / 2, at = (g: THREE.BufferGeometry) => g.applyMatrix4(new THREE.Matrix4().makeRotationY(a).setPosition(cx, 0, cz));
    dark.push(at(new THREE.PlaneGeometry(9, 6.2).translate(0, 30.6, out + 0.08)));
    for (let i = 0; i < 4; i++) light.push(at(box(-4.9 + i * 3, -4.9 + i * 3 + 0.8, 27.5, 33.7, out, out + 0.45)));
    light.push(at(box(-8.4, 8.4, 33.7, 34.5, out - 0.1, out + 0.6)), at(box(-5.4, 5.4, 26.8, 27.5, out - 0.1, out + 0.6)), at(box(-8.5, 8.5, 24.4, 24.9, out - 0.1, out + 0.45)));
  }
  many(b, dark, solidMat('ex-liberty-shade', 0x3c3a35, 0.95, 0)); many(b, light, solidMat('ex-liberty-ledge', 0xbcb09b, 0.88, 0));
  return b;
};

export const EXACT_BUILDERS: Record<string, Builder> = { empire, chrysler, citigroup, hearst, owtc, woolworth, stPatricks, grandCentral, nypl, guggenheim, liberty };
