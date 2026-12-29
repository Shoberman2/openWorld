// Towers finished after the survey of 2014, for which the city's own records give one height for a whole block or none at all. Their places
// and steps are the parts drawn in OpenStreetMap, checked against the city's outlines and its aerial photo of 2022; heights from documents
// are named where they are used. x is each model's east, z its south, y = 0 the lowest ground under it.
import * as THREE from 'three';
import { area, built, facadeMat, merged, prism, rect, solidMat, type Built } from './kit.ts';
import { facesGeometry, shell } from './shell.ts';
import { facesOf, type Body, type Face, type P3 } from './measured.ts';

type Builder = () => Built;
const many = (b: Built, g: THREE.BufferGeometry[], m: THREE.Material) => { const x = merged(g, m); b.group.add(x); return x; };
const GLASS = () => facadeMat('paleGlass'), PANE: [number, number] = [9, 8.4];

/** A square bar from a to c. */
function bar(a: P3, c: P3, t: number, t2 = t) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...c), len = A.distanceTo(B), up = Math.abs(B.y - A.y) > len * 0.99 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  return new THREE.BoxGeometry(t, t2, len).applyMatrix4(new THREE.Matrix4().lookAt(B, A, up).setPosition(A.add(B).multiplyScalar(0.5)));
}

/** Upright blocks (height, then the ring) as a body for the city's own builder, so that they get the windows of their neighbors. */
function blocks(list: number[][], skin: Pick<Body, 'kind' | 'wall' | 'floor' | 'street' | 'bay' | 'ground' | 'system' | 'light' | 'floors' | 'year'>): Body {
  const at: number[] = [], heights = [0], walls: number[] = [], roofs: number[][] = [], outlines: number[][] = [], cm = (v: number) => Math.round(v * 100);
  for (const [h, ...r] of list) {
    const ring: number[] = [], n = r.length / 2, first = at.length / 2, H = heights.push(cm(h)) - 1;
    // Along every wall the outside is on the right hand.
    for (let i = 0; i < n; i++) { const k = area(r) > 0 ? n - 1 - i : i; ring.push(cm(r[k * 2]), cm(r[k * 2 + 1])); }
    at.push(...ring); outlines.push(ring);
    for (let i = 0; i < n; i++) walls.push(first + i, first + ((i + 1) % n), 0, H, 0);
    roofs.push([H, ...Array.from({ length: n }, (_, i) => first + i)]);
  }
  return { at, heights, walls, roofs, under: [], tilted: [], outlines, h: Math.max(...list.map((l) => l[0])), ...skin };
}

/** A block of glass whose top follows `top`: a slope of a few meters is a slanted roof, one of a hundred a leaning wall. */
function slanted(b: Built, r: number[], y0: number, top: (x: number, z: number) => number, solidTo?: number): Face[] {
  const n = r.length / 2, P = Array.from({ length: n }, (_, i) => [r[i * 2], r[i * 2 + 1]]), out: Face[] = [], turn = area(r) > 0 ? 1 : -1;
  const face = (what: Face['what'], pts: P3[], m: P3) => out.push({ what, pts, n: m, lo: Math.min(...pts.map((p) => p[1])), hi: Math.max(...pts.map((p) => p[1])), x: 0, z: 0 });
  P.forEach(([x, z], i) => {
    const [u, v] = P[(i + 1) % n], l = Math.hypot(u - x, v - z), a = Math.max(y0, top(x, z)), c = Math.max(y0, top(u, v)), pts: P3[] = [[x, y0, z], [u, y0, v]];
    if (c > y0 + 0.05) pts.push([u, c, v]);
    if (a > y0 + 0.05) pts.push([x, a, z]);
    if (pts.length > 2) face('wall', pts, [((v - z) / l) * turn, 0, (-(u - x) / l) * turn]);
  });
  const e = 0.5, [x0, z0] = P[0], sx = (top(x0 + e, z0) - top(x0, z0)) / e, sz = (top(x0, z0 + e) - top(x0, z0)) / e, l = Math.hypot(sx, sz, 1);
  face('lean', P.map(([x, z]): P3 => [x, top(x, z), z]), [-sx / l, 1 / l, -sz / l]);
  b.solids.push({ ring: r, y0: y0 - 2, y1: solidTo ?? Math.min(...P.map(([x, z]) => top(x, z))) });
  return out;
}
/** Level at `h`, or sloping from h at one coordinate to h2 at another. */
const flat = (h: number) => () => h;
const slope = (axis: 0 | 1, from: number, h: number, to: number, h2: number) => (x: number, z: number) => h + (((axis ? z : x) - from) / (to - from)) * (h2 - h);
/** A plane through three corners' heights. */
const plane = (x0: number, z0: number, h: number, x1: number, hx: number, z1: number, hz: number) => (x: number, z: number) => h + ((x - x0) / (x1 - x0)) * (hx - h) + ((z - z0) / (z1 - z0)) * (hz - h);

const glassAndRoofs = (b: Built, faces: Face[]) => {
  const roof = solidMat('ex-tower-roof', 0x8b9096, 0.9, 0.1), low = (f: Face) => f.what === 'lean' && f.n[1] > 0.6;
  for (const [l, m] of [[faces.filter((f) => !low(f)), GLASS()], [faces.filter(low), roof]] as const) if (l.length) { const x = new THREE.Mesh(facesGeometry(l, PANE), m); x.castShadow = x.receiveShadow = true; b.group.add(x); }
};

/**
 * 30 Hudson Yards and the shops beside it. The tower is 387.1 m high (1,270 feet); its crown falls about 20 m from the southeast corner to
 * the north, as in photographs. The deck of the Edge is 345 m up and reaches 24 m out. The shops' heights: 67 m on the map, their
 * glass front by eye from a photograph.
 */
const hy30: Builder = () => {
  const b = built(), f: Face[] = [];
  f.push(...slanted(b, [-15.9, -39, -53.5, -39.2, -52.4, -77.8, -49.6, -80.7, -14.2, -80], -1.6, plane(-14.2, -39, 387.1, -53.5, 381, -80, 366)));
  // The leaning east side, the lower half of the tower in the south, and the low wing on Tenth Avenue.
  f.push(...slanted(b, [-15.2, -39, -14.2, -80, 13.7, -79.4, 13.7, -72.6, -11.4, -72.9, -12.1, -39], -1.6, slope(0, -15, 372, 13.7, 140), 140));
  f.push(...slanted(b, [-14, -72.9, 2.7, -72.7, 2.8, -23.5, -46.7, -23.4, -46.8, -39, -14, -39], -1.6, flat(310)));
  f.push(...slanted(b, [2.7, -72.7, 20.8, -72.6, 20.3, -23.6, 2.8, -23.5], -1.6, slope(0, 2.75, 310, 20.6, 130), 130));
  f.push(...slanted(b, [13.7, -79.4, 26, -79.2, 26, -64, 20.7, -63.9, 20.8, -72.6, 13.7, -72.6], -1.6, flat(140)));
  f.push(...slanted(b, [20.7, -63.9, 26, -64, 26, -80.2, 55.6, -80, 42.2, -65, 43.2, -65, 43.2, -23.6, 20.3, -23.6], -1.6, flat(131)));
  f.push(...slanted(b, [43.2, -23.6, 43.1, -65, 58.5, -64.9, 58.7, -40.3, 53.5, -40.4, 53.1, -23.6], -1.6, slope(0, 43.2, 130, 58.6, 20), 20));
  glassAndRoofs(b, f);
  // The Edge: a triangle of floor around the southeast corner, held by a wedge that runs back into it.
  const steel = solidMat('ex-edge', 0xb4bac0, 0.45, 0.6), deck: P3[] = [[-14, 345, -72], [-7.7, 345, -68.7], [13.3, 345, -33.1], [-43.5, 345, -33.1], [-43.5, 345, -39.1], [-14, 345, -39]], foot: P3 = [-13.4, 318, -38.4], under: Face[] = [];
  const cut = (pts: P3[]) => { const [p, q, s] = pts.map((v) => new THREE.Vector3(...v)), n = q.clone().sub(p).cross(s.clone().sub(p)).normalize(); if (n.dot(p.clone().sub(new THREE.Vector3(-14, 346, -45))) < 0) n.negate(); under.push({ what: 'lean', pts, n: [n.x, n.y, n.z], lo: 0, hi: 0, x: 0, z: 0 }); };
  for (let i = 0; i < 4; i++) { const p = deck[i], q = deck[i + 1]; cut([[p[0], 343.6, p[2]], [q[0], 343.6, q[2]], foot]); }
  const wedge = new THREE.Mesh(facesGeometry(under), steel); wedge.castShadow = true; b.group.add(wedge);
  many(b, [prism(deck.flatMap((p) => [p[0], p[2]]), 343.6, 345)], steel);
  many(b, deck.slice(0, 4).map((p, i) => bar([p[0], 346.3, p[2]], [deck[i + 1][0], 346.3, deck[i + 1][2]], 0.08, 2.6)), solidMat('ex-edge-glass', 0xaecbd8, 0.1, 0.5));
  b.solids.push({ ring: [-14, -72, -7.7, -68.7, 13.3, -33.1, -43.5, -33.1, -43.5, -39.1, -14, -39], y0: 340, y1: 345 });
  shell(b, blocks([[67, -53, -23.4, 58.4, -23.6, 57.7, 82.3, -48.7, 81.4, -53, 66]], { kind: 'blank', wall: 0x8d8983, floor: 5.5, street: 6, bay: 6, ground: 1, system: 0, light: false, floors: 7, year: 2019 }));
  shell(b, blocks([[44, -59.2, 65.7, -54, -20, -52.9, -20, -52.9, 65.7]], { kind: 'glass', wall: 0xa9b4bb, floor: 5.5, street: 6, bay: 3, ground: 1, system: 1, light: true, floors: 7, year: 2019 }));
  return b;
};

/** 10 Hudson Yards: 268 m (879 feet); its crown falls the other way, from the southwest corner, as in photographs. */
const hy10: Builder = () => {
  const b = built(), f: Face[] = [], top = plane(5, 27.8, 268, 42.4, 262, -13, 251);
  f.push(...slanted(b, [5.5, -11.8, 42.3, -13, 42.4, 24.1, 38.5, 27.6, 23.9, 27.9, 0.5, 27.7], -1.6, top));
  f.push(...slanted(b, [0.5, 27.7, 5.5, -11.8, -8.4, -16.2, -8.7, 20.9, -14.5, 21, -14.6, 27.6], -1.6, slope(0, 5.5, 250, -14.6, 105), 105));
  f.push(...slanted(b, [6.1, -13.8, -2.9, -16.2, -2.1, -26.3, 37.4, -26, 37.5, -14.3], -1.6, flat(236)));
  f.push(...slanted(b, [-2.1, -26.3, -2.9, -16.2, -8.4, -16.2, -8.7, 20.9, -20.4, 21, -20.4, -26.4], -1.6, flat(165)));
  f.push(...slanted(b, [-20.4, -26.4, -20.4, 21, -27, 21.1, -27.5, -0.1, -37.3, 0, -37.5, -26.6], -1.6, slope(0, -20.4, 165, -37.5, 10), 10));
  f.push(...slanted(b, [-46.6, 0.1, -27.5, -0.1, -27, 21.1, -14.5, 21, -14.6, 27.6, -33.1, 27.5, -40.7, 12.1], -1.6, flat(105)));
  glassAndRoofs(b, f);
  return b;
};

/** 270 Park Avenue: 423 m (1,388 feet), five steps to either end, bronze edges and a tall diamond of bracing on every end wall. */
const park270: Builder = () => {
  const b = built(), M = 0, bronze = solidMat('ex-270-bronze', 0xb08d68, 0.5, 0.35), bars: THREE.BufferGeometry[] = [];
  // Height, half its length, half its depth.
  const T = [[423, 6.4, 28.5], [382, 18.6, 27.6], [330, 30.5, 25.8], [250, 42.4, 23.9], [130, 54.7, 22.2]];
  shell(b, blocks(T.map(([h, w, d]) => [h, ...rect(w * 2, d * 2, M, 0)]), { kind: 'glass', wall: 0xa8927c, floor: 5, street: 0, bay: 1.5, ground: 1, system: 1, light: true, floors: 60, year: 2025 }));
  T.forEach(([h, w, d], i) => {
    const y0 = T[i + 1]?.[0] ?? 0;
    for (const s of [-1, 1]) {
      const x = M + s * (w + 0.3), D = d - 0.6, mid = (h + y0) / 2;
      for (const t of [-1, 1]) {
        bars.push(bar([x, y0 ? y0 : -1.6, t * D], [x, h, t * D], 1.5), bar([x, h - 1, 0], [x, mid, t * D], 1.3), bar([x, mid, t * D], [x, y0 + 1, 0], 1.3));
        // Where one step's side stands in front of the next, its edge runs down the long side too.
        bars.push(bar([M + s * (w - 0.6), -1.6, t * (d + 0.2)], [M + s * (w - 0.6), h, t * (d + 0.2)], 1.2, 0.6));
      }
      bars.push(bar([x, h - 0.6, -D], [x, h - 0.6, D], 1.3));
    }
  });
  many(b, bars, bronze);
  return b;
};

/**
 * 111 West 57th Street: 435 m (1,428 feet) on 18 by 25 m, stepping back from the south up to a sheer north wall; glass to the north and south,
 * terracotta piers to the east and west. In front of it Steinway Hall of 1925 as the survey measured it, which the city's records have lost
 * by joining it to the tower's lot.
 */
const steinway: Builder = () => {
  const b = built(), X0 = -27.9, X1 = -9.7, N = -29.7, dark = solidMat('ex-w57-screen', 0x2f3338, 0.5, 0.4), bronze = solidMat('ex-w57-bronze', 0x7d6146, 0.45, 0.6);
  // Height and southern edge of every step.
  const S = [[435, -25.4], [417, -23.7], [405, -21.9], [393, -20.2], [383, -18.5], [373, -16.8], [358, -15.1], [343, -13.4], [328, -11.6], [308, -9.9], [283, -8.2], [248, -6.5], [200, -4.8]];
  const tower = blocks(S.map(([h, z]) => [h, X0, N, X1, N, X1, z, X0, z]), { kind: 'pier', wall: 0xd9cfbd, floor: 4.6, street: 0, bay: 1.7, ground: 1, system: 0, light: false, floors: 84, year: 2021 });
  // (Glass and piers are pictures of their own scale: one pass for each.)
  const side = (f: Face) => (f.what !== 'wall' ? 0 : Math.abs(f.n[2]) > 0.9 ? 1 : 2);
  shell(b, tower, { tile: PANE, own: (f) => (side(f) === 2 || (side(f) === 1 && f.n[2] < 0 && f.hi < 434) ? 'none' : side(f) === 1 ? GLASS() : null) });
  const flanks = facesOf(tower).filter((f) => side(f) === 2), piers = new THREE.Mesh(facesGeometry(flanks, [3.6, 4.6]), facadeMat('terraPiers'));
  piers.castShadow = piers.receiveShadow = true; b.group.add(piers);
  // The screens around the top are dark and open; bronze runs up the edges.
  many(b, [prism(rect(X1 - X0 - 1.4, 0.3, (X0 + X1) / 2, N - 0.12), 397, 435)], dark);
  many(b, [X0, X1].flatMap((x) => [bar([x, 0, N], [x, 435, N], 0.5), ...S.map(([h, z]) => bar([x, h - 40, z], [x, h, z], 0.3))]), bronze);
  shell(b, blocks([[30, -23.8, -4.8, -9.6, -4.9, -9.5, 12.9, -23.7, 13]], { kind: 'glass', wall: 0x5f666b, floor: 5, street: 6, bay: 2, ground: 1, system: 1, light: false, floors: 5, year: 2021 }));
  shell(b, blocks([
    [46.9, -25.8, 7.8, -23.9, 5.6, -23.9, 12.2, -32.5, 12.2, -40.9, 12.2, -40.9, 7.8],
    [58.2, -25.6, -5.5, -25.6, -3.7, -23.9, -3.6, -23.9, 5.6, -25.8, 7.8, -40.9, 7.8, -40.9, 4.2, -38.8, 5.9, -28.2, 6, -26.4, 4.5, -26.5, -1.1, -28.2, -3.1, -28.2, -5.5],
    [67.2, -37.1, -3.1, -28.2, -3.1, -26.5, -1.1, -26.4, 4.5, -28.2, 6, -38.8, 5.9, -40.9, 4.2, -40.9, -1.3, -38.8, -3.1],
    [58.4, -37.1, -5, -37.1, -3.1, -38.8, -3.1, -40.9, -1.3, -40.9, -5],
    [61.8, -30.5, -13, -30.6, -9.2, -28.2, -9.2, -28.2, -3.1, -37.1, -3.1, -37.1, -5, -34.5, -5, -34.5, -13],
    [48.1, -34.5, -13, -34.5, -5, -40.9, -5, -40.9, -13.1],
    [78.8, -30.5, -24.3, -30.5, -13, -40.9, -13.1, -40.9, -24.4],
  ], { kind: 'limestone', wall: 0xcfc6b2, floor: 3.8, street: 7, bay: 2, ground: 2, system: 0, light: false, floors: 16, year: 1925 }));
  return b;
};

export const TOWER_BUILDERS: Record<string, Builder> = { hy30, hy10, park270, steinway };
