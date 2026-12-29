// Parts the monuments are put together from (monuments.ts, monuments-*.ts): blocks, columns, vaults, gables. x east, z south of the
// monument's own axes, y up from its ground, meters. Everything of one material becomes one mesh.
import * as THREE from 'three';
import { neutral } from '../shade.ts';
import { area, built, merged, solidMat, type Built } from './kit.ts';

export type P3 = [number, number, number];
const V = (p: P3) => new THREE.Vector3(...p);

export class Parts {
  readonly b: Built = built();
  private lists = new Map<string, { m: THREE.Material; g: THREE.BufferGeometry[]; detail: boolean }>();
  add(m: THREE.Material, g: THREE.BufferGeometry, detail = false) {
    const k = m.uuid + detail, l = this.lists.get(k);
    if (l) l.g.push(g); else this.lists.set(k, { m, g: [g], detail });
  }
  /** A block standing on y0, its middle at x, z; turned by `ry` around the upright. */
  box(m: THREE.Material, w: number, h: number, d: number, x: number, y0: number, z: number, ry = 0, detail = false) { this.add(m, new THREE.BoxGeometry(w, h, d).rotateY(ry).translate(x, y0 + h / 2, z), detail); }
  /** From x0, z0 to x1, z1, from y0 to y1. */
  span(m: THREE.Material, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, detail = false) { this.box(m, x1 - x0, y1 - y0, z1 - z0, (x0 + x1) / 2, y0, (z0 + z1) / 2, 0, detail); }
  cyl(m: THREE.Material, r0: number, r1: number, h: number, x: number, y0: number, z: number, n = 16, detail = false, open = false) { this.add(m, new THREE.CylinderGeometry(r1, r0, h, n, 1, open).translate(x, y0 + h / 2, z), detail); }
  /** Turned on a lathe: radius and height by turns, from below up. */
  lathe(m: THREE.Material, line: number[], x: number, y0: number, z: number, n = 24, detail = false) { const p: THREE.Vector2[] = []; for (let i = 0; i < line.length; i += 2) p.push(new THREE.Vector2(line[i], line[i + 1])); this.add(m, new THREE.LatheGeometry(p, n).translate(x, y0, z), detail); }
  /** A straight bar. */
  bar(m: THREE.Material, a: P3, c: P3, t: number, t2 = t, detail = false) {
    const A = V(a), B = V(c), len = A.distanceTo(B), up = Math.abs(B.y - A.y) > len * 0.99 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    this.add(m, new THREE.BoxGeometry(t, t2, len).applyMatrix4(new THREE.Matrix4().lookAt(B, A, up).setPosition(A.add(B).multiplyScalar(0.5))), detail);
  }
  /** A round post between two points. */
  rod(m: THREE.Material, a: P3, c: P3, r: number, n = 6, detail = false) {
    const A = V(a), B = V(c), d = B.clone().sub(A), len = d.length();
    this.add(m, new THREE.CylinderGeometry(r, r, len, n, 1, true).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate((a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2), detail);
  }
  /** A shape drawn upright in x and y, `deep` along z from z0. */
  slab(m: THREE.Material, s: THREE.Shape, z0: number, deep: number, detail = false, curve = 16) { this.add(m, new THREE.ExtrudeGeometry(s, { depth: deep, bevelEnabled: false, curveSegments: curve }).translate(0, 0, z0), detail); }
  /** Flat faces, each a list of corners in one plane, seen from the side they run around against the clock. */
  faces(m: THREE.Material, list: P3[][], detail = false) {
    const pos: number[] = [];
    for (const f of list) for (let i = 1; i + 1 < f.length; i++) pos.push(...f[0], ...f[i], ...f[i + 1]);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); this.add(m, g, detail);
  }
  private flat = new Map<string, { m: THREE.Material; pos: number[]; uv: number[]; detail: boolean }>();
  /** One face with four corners, seen from the side they run around against the clock. `u` and `v`: where each corner lies on the pattern, in meters. */
  quad(m: THREE.Material, c: [P3, P3, P3, P3], u: number[], v: number[], detail = false) {
    const k = m.uuid + detail; let l = this.flat.get(k); if (!l) this.flat.set(k, (l = { m, pos: [], uv: [], detail }));
    for (const i of [0, 1, 2, 0, 2, 3]) { l.pos.push(...c[i]); l.uv.push(u[i], v[i]); }
  }
  /** A wall with a pattern from x0, z0 to x1, z1 (seen from the right of that way), y0 to y1; the pattern starts at its foot and its first corner. */
  wall(m: THREE.Material, x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, u0 = 0, detail = false) {
    const w = Math.hypot(x1 - x0, z1 - z0); this.quad(m, [[x0, y0, z0], [x1, y0, z1], [x1, y1, z1], [x0, y1, z0]], [u0, u0 + w, u0 + w, u0], [0, 0, y1 - y0, y1 - y0], detail);
  }
  /** Four such walls around a rectangle, seen from outside. */
  walls(m: THREE.Material, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number) { this.wall(m, x0, z1, x1, z1, y0, y1); this.wall(m, x1, z1, x1, z0, y0, y1); this.wall(m, x1, z0, x0, z0, y0, y1); this.wall(m, x0, z0, x0, z1, y0, y1); }
  /** A long roof or hall, the same on both sides of its middle line at `c`: `line` is half its width and height by turns, from below up. `ends` closes it. */
  vault(m: THREE.Material, line: number[], a0: number, a1: number, c: number, along: 'x' | 'z', ends?: THREE.Material) {
    const T = (a: number, q: number, y: number): P3 => (along === 'x' ? [a, y, c + q] : [c + q, y, a]); let far = 0;
    for (let i = 0; i + 3 < line.length; i += 2) {
      const [q0, y0, q1, y1] = line.slice(i, i + 4), next = far + Math.hypot(q1 - q0, y1 - y0);
      for (const e of [1, -1]) { const [s, t] = (along === 'x') === e > 0 ? [a0, a1] : [a1, a0]; this.quad(m, [T(s, e * q0, y0), T(t, e * q0, y0), T(t, e * q1, y1), T(s, e * q1, y1)], [s, t, t, s], [far, far, next, next]); }
      if (ends) for (const [a, e] of [[a0, 1], [a1, -1]]) { const f = (along === 'x') === e > 0 ? 1 : -1; this.quad(ends, [T(a, -f * q0, y0), T(a, f * q0, y0), T(a, f * q1, y1), T(a, -f * q1, y1)], [-q0, q0, q1, -q1], [y0, y0, y1, y1]); }
      far = next;
    }
  }
  /** A body with the same outline at every height, only wider or narrower: `ring` around its middle (x, z), `line` its scale and height by turns. */
  loft(m: THREE.Material, ring: number[], line: number[], x: number, z: number) {
    let far = 0; const n = ring.length / 2; if (area(ring) > 0) ring = Array.from({ length: n }, (_, i) => ring.slice((n - 1 - i) * 2, (n - i) * 2)).flat();
    for (let i = 0; i + 3 < line.length; i += 2) {
      const [s0, y0, s1, y1] = line.slice(i, i + 4), next = far + Math.hypot(s1 - s0, y1 - y0);
      for (let k = 0; k < n; k++) {
        const j = (k + 1) % n, ax = ring[k * 2], az = ring[k * 2 + 1], bx = ring[j * 2], bz = ring[j * 2 + 1], w = Math.hypot(bx - ax, bz - az) / 2;
        this.quad(m, [[x + ax * s0, y0, z + az * s0], [x + bx * s0, y0, z + bz * s0], [x + bx * s1, y1, z + bz * s1], [x + ax * s1, y1, z + az * s1]], [-w * s0, w * s0, w * s1, -w * s1], [far, far, next, next]);
      }
      far = next;
    }
  }
  /** Turned on a lathe, with `bays` of a pattern `wide` meters wide around it (they narrow toward the middle, as the panes of a glass dome do). From `a0` to `a1`, 0 to the east and on to the north. */
  turned(m: THREE.Material, line: number[], x: number, z: number, n: number, bays: number, wide: number, a0 = 0, a1 = Math.PI * 2) {
    let far = 0; const P = (k: number, r: number, y: number): P3 => { const a = a0 + ((a1 - a0) * k) / n; return [x + Math.cos(a) * r, y, z - Math.sin(a) * r]; };
    for (let i = 0; i + 3 < line.length; i += 2) {
      const [r0, y0, r1, y1] = line.slice(i, i + 4), next = far + Math.hypot(r1 - r0, y1 - y0);
      for (let k = 0; k < n; k++) { const u = (k * bays * wide) / n, w = ((k + 1) * bays * wide) / n; this.quad(m, [P(k, r0, y0), P(k + 1, r0, y0), P(k + 1, r1, y1), P(k, r1, y1)], [u, w, w, u], [far, far, next, next]); }
      far = next;
    }
  }
  /** A column on its base, with a capital: `kind` says which. */
  column(m: THREE.Material, x: number, z: number, y0: number, h: number, r: number, kind: 'doric' | 'ionic' | 'corinthian' = 'ionic', n = 14) {
    const cap = kind === 'corinthian' ? r * 2.2 : kind === 'ionic' ? r * 0.9 : r * 0.7, foot = kind === 'doric' ? 0 : r * 0.7;
    if (foot) this.cyl(m, r * 1.35, r * 1.1, foot, x, y0, z, n);
    this.cyl(m, r, r * 0.85, h - cap - foot, x, y0 + foot, z, n);
    if (kind === 'corinthian') this.cyl(m, r * 0.88, r * 1.35, cap * 0.85, x, y0 + h - cap, z, 8); else if (kind === 'doric') this.cyl(m, r * 0.85, r * 1.2, cap * 0.6, x, y0 + h - cap, z, n);
    else for (const s of [-1, 1]) this.add(m, new THREE.CylinderGeometry(r * 0.42, r * 0.42, r * 2, 10).rotateX(Math.PI / 2).translate(x + s * r * 0.85, y0 + h - cap * 0.62, z));
    const top = kind === 'doric' ? cap * 0.4 : cap * 0.18; this.box(m, r * 2.5, top, r * 2.5, x, y0 + h - top, z);
  }
  /** A roof with a gable at each end over a rectangle; `along`: which way its ridge runs. Its gables are closed with `wall`. */
  gable(roof: THREE.Material, wall: THREE.Material, x0: number, x1: number, z0: number, z1: number, y0: number, rise: number, along: 'x' | 'z', out = 0.4) {
    const T = (u: number, y: number, v: number): P3 => (along === 'x' ? [u, y, v] : [v, y, u]), [u0, u1, v0, v1] = along === 'x' ? [x0, x1, z0, z1] : [z0, z1, x0, x1], m = (v0 + v1) / 2, turn = (f: P3[]) => (along === 'x' ? f : f.reverse()), e = (rise / ((v1 - v0) / 2)) * out;
    this.faces(roof, [turn([T(u0 - out, y0 - e, v1 + out), T(u1 + out, y0 - e, v1 + out), T(u1 + out, y0 + rise, m), T(u0 - out, y0 + rise, m)]), turn([T(u1 + out, y0 - e, v0 - out), T(u0 - out, y0 - e, v0 - out), T(u0 - out, y0 + rise, m), T(u1 + out, y0 + rise, m)])]);
    this.faces(wall, [turn([T(u0, y0, v0), T(u0, y0, v1), T(u0, y0 + rise, m)]), turn([T(u1, y0, v1), T(u1, y0, v0), T(u1, y0 + rise, m)])]);
  }
  /** Something to bump into. */
  solid(ring: number[], y0: number, y1: number) { this.b.solids.push({ ring, y0, y1 }); }
  solidBox(x0: number, x1: number, z0: number, z1: number, y0: number, y1: number) { this.solid([x0, z0, x1, z0, x1, z1, x0, z1], y0, y1); }
  done(): Built {
    for (const { m, pos, uv, detail } of this.flat.values()) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); this.add(m, g, detail); }
    for (const { m, g, detail } of this.lists.values()) { const x = merged(g, m); this.b.group.add(x); if (detail) this.b.detail.push(x); }
    return this.b;
  }
}

const painted = new Map<string, THREE.MeshStandardMaterial>();
/** A material with a pattern `w` by `h` meters that repeats: `at` says the color of a spot (meters from its lower left corner). Laid on with uv in meters. */
export function pattern(key: string, w: number, h: number, px: [number, number], at: (x: number, y: number) => number, rough = 0.7, metal = 0) {
  let m = painted.get(key); if (m) return m;
  const [W, H] = px, d = new Uint8Array(W * H * 4);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    // Four spots a dot, so that thin bars do not break.
    let r = 0, g = 0, b = 0; for (const [a, c] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) { const q = at(((i + a) / W) * w, ((j + c) / H) * h); r += q >> 16; g += (q >> 8) & 255; b += q & 255; }
    d.set([r / 4, g / 4, b / 4, 255], (j * W + i) * 4);
  }
  const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / w, 1 / h); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  m = neutral(new THREE.MeshStandardMaterial({ map: t, roughness: rough, metalness: metal })); painted.set(key, m); return m;
}
/** Is a spot in a window with a round head: `x` from its middle, half its width, its sill and where the arch springs? */
export const inArch = (x: number, y: number, half: number, sill: number, spring: number) => Math.abs(x) < half && y > sill && (y < spring || Math.hypot(x, y - spring) < half);

/** Both sides of its faces are seen. */
export const both = (key: string, color: number, rough = 0.8, metal = 0) => { const m = solidMat(key, color, rough, metal); m.side = THREE.DoubleSide; return m; };

/** An opening with a round head as a line of points, from its foot on the left to that on the right. */
export function arched(half: number, foot: number, spring: number, n = 12): THREE.Vector2[] {
  const p = [new THREE.Vector2(-half, foot)];
  for (let i = 0; i <= n; i++) { const a = Math.PI * (1 - i / n); p.push(new THREE.Vector2(Math.cos(a) * half, spring + Math.sin(a) * half)); }
  p.push(new THREE.Vector2(half, foot)); return p;
}

/** A horse in bronze, some twenty blocks and cylinders: its middle on the ground at x, z, looking along `turn` (0: to the south). `s`: its height at the withers. */
export function horse(p: Parts, m: THREE.Material, x: number, y: number, z: number, s: number, turn: number, rear = 0) {
  const g: THREE.BufferGeometry[] = [], rod = (a: P3, c: P3, r0: number, r1: number) => { const A = V(a), B = V(c), d = B.clone().sub(A), l = d.length(); g.push(new THREE.CylinderGeometry(r1, r0, l, 6).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate((a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2)); };
  g.push(new THREE.SphereGeometry(0.2, 8, 6).scale(1, 1.15, 2.5).translate(0, 0.78, 0), new THREE.SphereGeometry(0.2, 8, 6).translate(0, 0.8, -0.32), new THREE.SphereGeometry(0.21, 8, 6).translate(0, 0.82, 0.3));
  rod([0, 0.85, 0.38], [0, 1.28, 0.66], 0.16, 0.09); rod([0, 1.32, 0.6], [0, 1.12, 0.92], 0.095, 0.05); rod([0, 0.9, -0.48], [0, 0.35, -0.72], 0.05, 0.03);
  for (const e of [-0.12, 0.12]) {
    const up = rear && e > 0 ? 0.32 : 0; rod([e, 0.68, 0.36], [e, 0.36 + up, 0.42 + up * 0.8], 0.075, 0.045); rod([e, 0.36 + up, 0.42 + up * 0.8], [e, up * 1.1, 0.36 + up * 0.5], 0.045, 0.035);
    rod([e, 0.7, -0.36], [e, 0.36, -0.46], 0.09, 0.045); rod([e, 0.36, -0.46], [e, 0, -0.42], 0.045, 0.035);
  }
  for (const q of g) p.add(m, q.scale(s, s, s).rotateY(turn).translate(x, y, z), true);
}
/** A standing figure with a robe: `s` its height. `wings`, and what it holds up (an arm to the front side). */
export function figure(p: Parts, m: THREE.Material, x: number, y: number, z: number, s: number, turn: number, o: { wings?: boolean; arm?: boolean } = {}) {
  const g: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(0.1, 0.17, 0.58, 8).translate(0, 0.29, 0), new THREE.CylinderGeometry(0.105, 0.1, 0.27, 8).translate(0, 0.71, 0), new THREE.SphereGeometry(0.066, 8, 6).translate(0, 0.93, 0)];
  if (o.wings) for (const e of [-1, 1]) g.push(new THREE.BoxGeometry(0.42, 0.24, 0.03).rotateZ(e * 0.35).translate(e * 0.26, 0.86, -0.1));
  if (o.arm) g.push(new THREE.CylinderGeometry(0.025, 0.035, 0.42, 6).rotateZ(-0.4).translate(0.18, 0.98, 0.02)); else g.push(new THREE.CylinderGeometry(0.03, 0.035, 0.36, 6).rotateX(-1.1).translate(0.09, 0.72, 0.16));
  for (const q of g) p.add(m, q.scale(s, s, s).rotateY(turn).translate(x, y, z), true);
}
