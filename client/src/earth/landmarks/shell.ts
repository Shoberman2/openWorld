// A landmark's body as the city measured it (measured.json, taken out of the survey by tools/nyc/landmarks.mts): the same walls,
// setbacks, roofs and slopes as every other building of the city, with the same windows, standing in the landmark's own frame
// (x its east, z its south, y = 0 its ground). What a survey from the air cannot give is put on it by hand (models.ts).
import { neutral } from '../shade.ts';
import * as THREE from 'three';
import { buildNyc, type Plot } from '../build/nyc.ts';
import { Buf, inRing, triangulate } from '../build/geo.ts';
import type { NycBuilding } from '../build/nycTile.ts';
import type { MeshData } from '../build/types.ts';
import { buildingMaterial } from '../style.ts';
import { solidMat, type Built } from './kit.ts';
import { MEASURED, facesOf, type Body, type Face, type P3 } from './measured.ts';

/** Faces as one geometry; `tile`: how many meters one picture of the material covers. `smooth`: rounded across edges flatter than this (cosine). */
export function facesGeometry(faces: Face[], tile: [number, number] = [4, 4], smooth = 2): THREE.BufferGeometry {
  const pos: number[] = [], nrm: number[] = [], uv: number[] = [];
  const shared = new Map<string, P3[]>(), key = (p: P3) => p.map((v) => Math.round(v * 50)).join();
  if (smooth < 1) for (const f of faces) for (const p of f.pts) { const k = key(p), l = shared.get(k); if (l) l.push(f.n); else shared.set(k, [f.n]); }
  for (const { pts, n } of faces) {
    // Flattened onto the plane it faces most, to cut it into triangles.
    const [ax, ay, az] = n.map(Math.abs), two = pts.flatMap((p) => (ay >= ax && ay >= az ? [p[0], p[2]] : ax >= az ? [p[2], p[1]] : [p[0], p[1]]));
    const hl = Math.hypot(n[0], n[2]), tx = hl > 0.05 ? n[2] / hl : 1, tz = hl > 0.05 ? -n[0] / hl : 0, flat = ay > 0.95;
    const tris = triangulate(two, []);
    for (let q = 0; q < tris.length; q += 3) {
      let [A, B, C] = [pts[tris[q]], pts[tris[q + 1]], pts[tris[q + 2]]];
      const e = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], f = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
      if ((e[1] * f[2] - e[2] * f[1]) * n[0] + (e[2] * f[0] - e[0] * f[2]) * n[1] + (e[0] * f[1] - e[1] * f[0]) * n[2] < 0) [B, C] = [C, B];
      for (const p of [A, B, C]) {
        let m = n;
        if (smooth < 1) { const s: P3 = [0, 0, 0]; for (const o of shared.get(key(p))!) if (o[0] * n[0] + o[1] * n[1] + o[2] * n[2] > smooth) { s[0] += o[0]; s[1] += o[1]; s[2] += o[2]; } const l = Math.hypot(...s) || 1; m = [s[0] / l, s[1] / l, s[2] / l]; }
        pos.push(...p); nrm.push(...m); uv.push((p[0] * tx + p[2] * tz) / tile[0], (flat ? p[2] : p[1]) / tile[1]);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

/** A finished list of the city's builder as a geometry for the city's own wall material. */
function cityGeometry(m: MeshData) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
  if (m.nrm) g.setAttribute('normal', new THREE.BufferAttribute(m.nrm, 3, true));
  if (m.col) g.setAttribute('color', new THREE.BufferAttribute(m.col, 3, true));
  if (m.fac) g.setAttribute('aFac', new THREE.BufferAttribute(m.fac, 4));
  if (m.seed) g.setAttribute('aSeed', new THREE.BufferAttribute(m.seed, 1));
  if (m.dim) g.setAttribute('aDim', new THREE.BufferAttribute(m.dim, 4));
  if (m.idx) g.setIndex(new THREE.BufferAttribute(m.idx, 1));
  return g;
}

let ROOF: THREE.MeshStandardMaterial | null = null;
export interface ShellOptions {
  body?: number;
  /** What its walls are, where the records say it less well than a photograph. */
  skin?: Partial<Pick<Body, 'kind' | 'wall' | 'floor' | 'street' | 'bay' | 'ground' | 'system' | 'light' | 'h'>>;
  /** Faces that are not a wall with windows: the material for them, or 'none' for one that is built by hand instead. */
  own?(f: Face): THREE.Material | 'none' | null;
  /** A face changed before it is built. */
  edit?(f: Face): Face;
  /** Rounded across edges flatter than this (cosine), for faces with a material of their own. */
  smooth?: number;
  /** Meters that one picture of such a material covers. */
  tile?: [number, number];
}

/** Puts a measured body (its name, or one written down by hand) into a landmark, and what one bumps into. Returns its faces. */
export function shell(b: Built, id: string | Body, o: ShellOptions = {}): Face[] {
  const own = typeof id === 'string' ? null : id, body = { ...(own ?? MEASURED[id as string].bodies[o.body ?? 0]), ...o.skin }, faces = o.edit ? facesOf(body).map(o.edit) : facesOf(body), up = body.up ?? 0;
  const by = new Map<THREE.Material, Face[]>(), left: Face[] = [];
  // (The slanted end of an upright wall has no windows: plain, in the wall's color.)
  const plain = () => solidMat(`shell-${body.wall}`, body.wall, 0.85, 0);
  for (const f of faces) { const m = o.own?.(f) ?? (f.what === 'lean' && Math.abs(f.n[1]) < 0.05 ? plain() : null); if (m === 'none') continue; if (!m) { left.push(f); continue; } const l = by.get(m); if (l) l.push(f); else by.set(m, [f]); }
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material) => { const x = new THREE.Mesh(g, m); x.castShadow = x.receiveShadow = true; b.group.add(x); };
  for (const [m, l] of by) mesh(facesGeometry(l, o.tile ?? [4, 4], o.smooth), m);
  if (left.length) {
    // The rest goes through the city's own builder. Around it all is street.
    const cols: number[] = [], at = new Map<string, number>(), hs: number[] = [], hat = new Map<number, number>();
    const C = (p: P3) => { const k = `${p[0]},${p[2]}`; let i = at.get(k); if (i === undefined) { at.set(k, (i = cols.length / 2)); cols.push(p[0], p[2]); } return i; };
    const H = (v: number) => { let i = hat.get(v); if (i === undefined) { hat.set(v, (i = hs.length)); hs.push(v); } return i; };
    const city: NycBuilding = {
      ...body, bin: own ? 1 : MEASURED[id as string].bin, at: new Float32Array(), heights: new Float32Array(), outlines: body.outlines.map((r) => r.map((v) => v / 100)),
      walls: Int32Array.from(left.filter((f) => f.what === 'wall').flatMap((f) => [C(f.pts[0]), C(f.pts[1]), H(f.lo), H(f.hi), 0])),
      roofs: left.filter((f) => f.what === 'roof').map((f) => ({ h: H(f.lo), ring: Int32Array.from(f.pts.map(C)) })), under: left.filter((f) => f.what === 'under').map((f) => ({ h: H(f.lo), ring: Int32Array.from(f.pts.map(C)) })),
      tilted: left.filter((f) => f.what === 'lean').map((f) => Int32Array.from(f.pts.flatMap((p) => [C(p), H(p[1])]))),
      tank: false, pitched: false, alone: true, famous: true, machines: [], address: '', name: '',
    };
    city.at = Float32Array.from(cols); city.heights = Float32Array.from(hs);
    const inside = (x: number, z: number) => city.outlines.some((r) => inRing(r, x, z)), walls = new Buf(), roofs = new Buf();
    const plot: Plot = {
      size: 400, lod: 0, hAt: () => 0, streetR: { get: (x, z) => (inside(x, z) ? 0 : 2) }, occ: { get: (x, z) => (inside(x, z) ? 1 : 0), fill: () => {} },
      cells: [walls], perSide: 1, roofs, iron: new Buf(), footprints: [], shops: [], density: new Float32Array(256), ground: [], claim: () => null, claims: [], groundOf: () => -1, poisOn: () => [],
    };
    buildNyc([city], plot);
    const w = walls.out(), r = roofs.out();
    if (w) mesh(cityGeometry(w), buildingMaterial());
    if (r) mesh(cityGeometry(r), (ROOF ??= neutral(new THREE.MeshStandardMaterial({ color: 0xa8a6a2, vertexColors: true, roughness: 0.95 }))));
  }
  for (const f of faces) if (f.what === 'roof' && f.hi - up > 2 && areaOf(f) > 12) b.solids.push({ ring: f.pts.flatMap((p) => [p[0], p[2]]), y0: up - 2, y1: f.hi });
  return faces;
}
const areaOf = (f: Face) => { let a = 0; f.pts.forEach((p, i) => { const q = f.pts[(i + 1) % f.pts.length]; a += p[0] * q[2] - q[0] * p[2]; }); return Math.abs(a) / 2; };
