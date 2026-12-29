// The parts New York's great bridges are put together from: roadways and girders that follow the measured way of a bridge
// (build/nyc-bridges.ts), cables and stays, trusses of single bars, towers with arched openings, lattice towers, piers.
// Model frame: x along the bridge from the middle of its main span, z to the right, y above the sea.
import * as THREE from 'three';
import { BRIDGES, RAMPS, type Bridge, type BridgeId } from '../build/nyc-bridges.ts';
import { built, facadeMat, merged, solidMat, type Built } from './kit.ts';

export type P3 = [number, number, number];
/** Height (or half width, or anything) by distance, straight between the points given. */
export const by = (...pts: [number, number][]) => (v: number) => {
  let i = 0;
  while (i < pts.length - 2 && v > pts[i + 1][0]) i++;
  const [a, p] = pts[i], [b, q] = pts[i + 1];
  return p + (q - p) * Math.max(0, Math.min(1, (v - a) / (b - a)));
};
/** The same on both sides of the middle. */
export const both = (...pts: [number, number][]) => { const f = by(...pts); return (v: number) => f(Math.abs(v)); };

const lattices = new Map<number, THREE.MeshStandardMaterial>();
/** Steel seen through: crossed bars, painted. */
function latticeMat(color: number) {
  let m = lattices.get(color);
  if (!m) { m = facadeMat('lattice').clone(); m.color.setHex(color); lattices.set(color, m); }
  return m;
}

/** A tower standing across the bridge: how far out it reaches and how thick it is by height, and the openings in it. */
export interface Portal {
  y0: number; y1: number;
  out: (y: number) => number;
  /** Half its thickness along the bridge. */
  thick: (y: number) => number;
  /** From y0 to the crown of its arch at y1; `arch` is how high the curve is (0: a straight lintel). */
  open: { y0: number; y1: number; half: (y: number) => number; arch: number }[];
}

export class Work {
  readonly b: Built = built();
  readonly bridge: Bridge;
  /** Distance along the way at each of its points; 0 where x is 0. */
  private s: number[] = [];
  private parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  /** Flat faces go straight into one long list a material: a truss has thousands. */
  private flat = new Map<THREE.Material, { pos: number[]; nrm: number[]; uv: number[] }>();
  private lines = new Map<number, number[]>();
  /** The two ends of the way. */
  readonly from: number; readonly to: number;

  constructor(id: BridgeId, readonly paint: number) {
    this.bridge = BRIDGES[id];
    const w = this.bridge.way;
    let s = 0;
    w.forEach((p, i) => { if (i) s += Math.hypot(p[0] - w[i - 1][0], p[1] - w[i - 1][1]); this.s.push(s); });
    const i = Math.max(0, w.findIndex((p, q) => q < w.length - 1 && p[0] <= 0 && w[q + 1][0] > 0)), zero = this.s[i] - w[i][0];
    this.s = this.s.map((v) => v - zero);
    this.from = this.s[0]; this.to = this.s[this.s.length - 1];
  }

  /** The middle of the roadway at a distance along the way, and its direction. */
  at(s: number) {
    const w = this.bridge.way;
    let i = 0;
    while (i < w.length - 2 && s > this.s[i + 1]) i++;
    const l = this.s[i + 1] - this.s[i], f = Math.max(0, Math.min(1, (s - this.s[i]) / l)), a = w[i], b = w[i + 1];
    return { x: a[0] + (b[0] - a[0]) * f, z: a[1] + (b[1] - a[1]) * f, y: a[2] + (b[2] - a[2]) * f, tx: (b[0] - a[0]) / l, tz: (b[1] - a[1]) / l };
  }
  /** Height of the roadway. */
  deck(s: number) { return this.at(s).y; }
  /** A point `o` to the right of the way and `u` over the roadway. */
  p(s: number, o: number, u: number): P3 { const c = this.at(s); return [c.x - c.tz * o, c.y + u, c.z + c.tx * o]; }
  /** A point beside the way at a height over the sea. */
  q(s: number, o: number, y: number): P3 { const c = this.at(s); return [c.x - c.tz * o, y, c.z + c.tx * o]; }
  /** Where the way bends, and at least every `step` meters. */
  stops(from: number, to: number, step: number) {
    const out = [from];
    for (const v of [...this.s.filter((v) => v > from + 1 && v < to - 1), to]) { const a = out[out.length - 1], n = Math.max(1, Math.ceil((v - a) / step)); for (let i = 1; i <= n; i++) out.push(a + ((v - a) * i) / n); }
    return out;
  }

  steel(k = 1) { const c = new THREE.Color(this.paint).multiplyScalar(k).getHex(); return solidMat(`br-steel-${c}`, c, 0.68, 0.15); }
  mat(name: 'road' | 'concrete' | 'granite' | 'ties') { return name === 'road' ? solidMat('br-road', 0x55575a, 0.95, 0) : name === 'granite' ? solidMat('br-granite', 0xa9a08f, 0.9, 0) : name === 'ties' ? solidMat('br-ties', 0x5c5248, 0.95, 0) : solidMat('br-concrete', 0xb3afa6, 0.9, 0); }
  add(m: THREE.Material, ...g: THREE.BufferGeometry[]) { let l = this.parts.get(m); if (!l) this.parts.set(m, (l = [])); l.push(...g); }

  /** Four corners (or three) of a flat face, in its own light. */
  private face(m: THREE.Material, q: P3[]) {
    let f = this.flat.get(m);
    if (!f) this.flat.set(m, (f = { pos: [], nrm: [], uv: [] }));
    const [a, b, c] = q, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1;
    for (const i of q.length === 3 ? [0, 1, 2] : [0, 1, 2, 0, 2, 3]) { f.pos.push(q[i][0], q[i][1], q[i][2]); f.nrm.push(nx / l, ny / l, nz / l); f.uv.push(0, 0); }
  }
  faces(m: THREE.Material, quads: P3[][]) { for (const q of quads) this.face(m, q); }
  /** A straight bar, `w` wide and `h` high (its ends are open: they sit in other parts). */
  bar(m: THREE.Material, a: P3, b: P3, w: number, h = w) {
    let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const l = Math.hypot(dx, dy, dz);
    if (l < 1e-6) return;
    dx /= l; dy /= l; dz /= l;
    // Its side lies level, its other side square to that.
    const flat = Math.hypot(dx, dz), sx = flat < 0.01 ? 0 : (-dz / flat) * (w / 2), sz = flat < 0.01 ? w / 2 : (dx / flat) * (w / 2), k = h / w;
    const ux = -sz * dy * k, uy = (sz * dx - sx * dz) * k, uz = sx * dy * k;
    const at = (p: P3, i: number, j: number): P3 => [p[0] + sx * i + ux * j, p[1] + uy * j, p[2] + sz * i + uz * j];
    const A = [at(a, 1, 1), at(a, 1, -1), at(a, -1, -1), at(a, -1, 1)], B = [at(b, 1, 1), at(b, 1, -1), at(b, -1, -1), at(b, -1, 1)];
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.face(m, [A[i], A[j], B[j], B[i]]); }
  }
  /** A line of bars. */
  chain(m: THREE.Material, pts: P3[], w: number, h = w) { for (let i = 1; i < pts.length; i++) this.bar(m, pts[i - 1], pts[i], w, h); }
  box(m: THREE.Material, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, solid = false) {
    this.add(m, new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2));
    if (solid) this.solid(x0, x1, z0, z1, y0, y1);
  }
  solid(x0: number, x1: number, z0: number, z1: number, y0: number, y1: number) { this.b.solids.push({ ring: [x0, z0, x1, z0, x1, z1, x0, z1], y0, y1 }); }
  /** A block that is narrower on top: from [half along, half across] below to above. */
  block(m: THREE.Material, x: number, z: number, y0: number, lo: [number, number], y1: number, hi: [number, number]) {
    const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]], a = c.map(([i, j]): P3 => [x + i * lo[0], y0, z + j * lo[1]]), b = c.map(([i, j]): P3 => [x + i * hi[0], y1, z + j * hi[1]]);
    this.faces(m, [...[0, 1, 2, 3].map((i) => { const j = (i + 1) % 4; return [a[i], b[i], b[j], a[j]]; }), [b[3], b[2], b[1], b[0]]]);
    this.solid(x - lo[0], x + lo[0], z - lo[1], z + lo[1], y0, y1);
  }

  /** The roadway: a slab from `o0` to `o1` beside the way, its top just under the map's own road, and what carries it (`deep`). */
  slab(from: number, to: number, o0: number, o1: number, u = 0, deep = 1.6, road: THREE.Material = this.mat('road'), under: THREE.Material = this.steel(0.8)) {
    const top = u - 0.12, st = this.stops(from, to, 60), up: P3[][] = [], rest: P3[][] = [];
    for (let i = 1; i < st.length; i++) {
      const [a, b] = [st[i - 1], st[i]], f = (s: number, o: number, v: number) => this.p(s, o, v);
      up.push([f(a, o0, top), f(a, o1, top), f(b, o1, top), f(b, o0, top)]);
      rest.push([f(a, o0, top - deep), f(b, o0, top - deep), f(b, o1, top - deep), f(a, o1, top - deep)], [f(a, o1, top - deep), f(b, o1, top - deep), f(b, o1, top + 0.9), f(a, o1, top + 0.9)], [f(a, o0, top + 0.9), f(b, o0, top + 0.9), f(b, o0, top - deep), f(a, o0, top - deep)]);
      // (The railing from the roadway's side.)
      rest.push([f(a, o1, top + 0.9), f(b, o1, top + 0.9), f(b, o1 - 0.15, top), f(a, o1 - 0.15, top)], [f(a, o0 + 0.15, top), f(b, o0 + 0.15, top), f(b, o0, top + 0.9), f(a, o0, top + 0.9)]);
    }
    this.faces(road, up); this.faces(under, rest);
  }

  /** A truss of bars standing beside the way: `lo` and `hi` give its chords (over the roadway), a panel every `step` meters. */
  truss(from: number, to: number, o: number, lo: (s: number) => number, hi: (s: number) => number, step: number, t = { chord: 0.7, web: 0.45 }, m = this.steel(), posts = true) {
    const n = Math.max(2, Math.round((to - from) / step / 2) * 2), P = (i: number, f: (s: number) => number) => { const s = from + ((to - from) * i) / n; return this.p(s, o, f(s)); };
    for (let i = 0; i < n; i++) {
      this.bar(m, P(i, lo), P(i + 1, lo), t.chord); this.bar(m, P(i, hi), P(i + 1, hi), t.chord);
      this.bar(m, i % 2 ? P(i, hi) : P(i, lo), i % 2 ? P(i + 1, lo) : P(i + 1, hi), t.web);
    }
    if (posts) for (let i = 0; i <= n; i++) { const s = from + ((to - from) * i) / n; if (hi(s) - lo(s) > 1) this.bar(m, P(i, lo), P(i, hi), t.web); }
  }
  /** Bars across, from one side to the other, at a height over the roadway. */
  across(from: number, to: number, step: number, o0: number, o1: number, u: (s: number) => number, t = 0.45, m = this.steel()) {
    const n = Math.max(1, Math.round((to - from) / step));
    for (let i = 0; i <= n; i++) { const s = from + ((to - from) * i) / n; this.bar(m, this.p(s, o0, u(s)), this.p(s, o1, u(s)), t); }
  }

  /** A cable through points, round. */
  rope(m: THREE.Material, pts: P3[], r: number, sides = 6) {
    const v = pts.map((p) => new THREE.Vector3(...p));
    this.add(m, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(v, false, 'centripetal'), v.length - 1, r, sides, false));
  }
  /** Thin lines, only from near. */
  line(color: number, a: P3, b: P3) { let l = this.lines.get(color); if (!l) this.lines.set(color, (l = [])); l.push(...a, ...b); }

  /**
   * The main cables: over towers `half` from the middle at height `top`, down to `low` in the middle, and past the towers to
   * `end` (along, height), hanging `slack` under the straight line there. Suspenders every `step` meters to `foot` over the roadway.
   */
  cables(c: { half: number; top: number; low: number; end: [number, number]; end2?: [number, number]; slack: number; at: number[]; r: number; step: number; foot?: number; hung?: boolean }) {
    const m = this.steel(0.95), dark = new THREE.Color(this.paint).multiplyScalar(0.7).getHex();
    const y = (x: number) => {
      const a = Math.abs(x), e = x < 0 ? c.end2 ?? c.end : c.end;
      if (a <= c.half) return c.low + (c.top - c.low) * (a / c.half) ** 2;
      const t = Math.min(1, (a - c.half) / (e[0] - c.half));
      return c.top + (e[1] - c.top) * t - 4 * c.slack * t * (1 - t);
    };
    const e0 = -(c.end2 ?? c.end)[0], e1 = c.end[0], xs: number[] = [];
    for (let i = 0; i <= 8; i++) xs.push(e0 + ((-c.half - e0) * i) / 8);
    for (let i = 1; i < 30; i++) xs.push(-c.half + (2 * c.half * i) / 30);
    for (let i = 0; i <= 8; i++) xs.push(c.half + ((e1 - c.half) * i) / 8);
    for (const o of c.at) {
      // (Three ropes, so that the cable has its corner on the tower.)
      for (const [a, b] of [[0, 8], [8, 38], [38, 46]]) this.rope(m, xs.slice(a, b + 1).map((x): P3 => [x, y(x), o]), c.r);
      const lim = c.hung === false ? [-c.half, c.half] : [e0, e1];
      for (let x = Math.ceil((lim[0] + 2) / c.step) * c.step; x < lim[1] - 2; x += c.step) {
        const d = this.deck(x) + (c.foot ?? 0);
        if (Math.abs(Math.abs(x) - c.half) > c.step / 3 && y(x) - d > 1) this.line(dark, [x, d, o], [x, y(x), o]);
      }
    }
    return y;
  }

  /** A tower across the bridge at x with arched openings, of one piece (or of lattice). */
  portal(m: THREE.Material, x: number, t: Portal, lattice = 0) {
    const ys = (a: number, b: number) => { const n = Math.max(1, Math.ceil((b - a) / 30)); return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n); };
    /** The outline of an opening, from its foot on one side over the arch to the other. */
    const round = (o: Portal['open'][number], y0: number) => {
      const sy = o.y1 - o.arch, side = ys(y0, sy), pts = side.map((y): [number, number] => [-o.half(y), y]);
      if (o.arch) for (let i = 1; i < 14; i++) { const a = Math.PI * (1 - i / 14); pts.push([o.half(sy) * Math.cos(a), sy + o.arch * Math.sin(a)]); }
      return [...pts, ...[...side].reverse().map((y): [number, number] => [o.half(y), y])];
    };
    const up = ys(t.y0, t.y1), low = t.open.find((o) => o.y0 < t.y0 + 0.6);
    // Up the right side, down the left; an opening that begins at the foot parts the legs.
    const shape = new THREE.Shape([...up.map((y) => [t.out(y), y]), ...[...up].reverse().map((y) => [-t.out(y), y]), ...(low ? round(low, t.y0) : [])].map(([z, y]) => new THREE.Vector2(z, y)));
    for (const o of t.open) if (o !== low) shape.holes.push(new THREE.Path(round(o, o.y0).map(([z, y]) => new THREE.Vector2(z, y))));
    const g = new THREE.ExtrudeGeometry(shape, { depth: 2, bevelEnabled: false }), pos = g.getAttribute('position');
    // The shape is drawn across the bridge; its depth becomes the thickness, which changes with the height.
    for (let i = 0; i < pos.count; i++) { const z = pos.getX(i), y = pos.getY(i), d = pos.getZ(i) - 1; pos.setXYZ(i, x + d * t.thick(y), y, -z); }
    g.computeVertexNormals();
    if (lattice) { const n = g.getAttribute('normal'), uv = g.getAttribute('uv'); for (let i = 0; i < pos.count; i++) { const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)); uv.setXY(i, (ax > 0.6 || ay > 0.7 ? pos.getZ(i) : pos.getX(i) - x) / lattice, (ay > 0.7 ? pos.getX(i) - x : pos.getY(i)) / lattice); } }
    this.add(lattice ? latticeMat(this.paint) : m, g);
    // What one bumps into: the two legs, and what joins them over the roadway.
    const o = t.open[0], ym = (t.y0 + t.y1) / 2, k = t.thick(ym);
    for (const s of [-1, 1]) { const z = [s * (o ? o.half(ym) : 0), s * t.out(ym)].sort((a, b) => a - b); this.solid(x - k, x + k, z[0], z[1], t.y0, t.y1); }
    const crown = Math.max(...t.open.map((q) => q.y1));
    this.solid(x - k, x + k, -t.out(t.y1), t.out(t.y1), crown, t.y1);
  }

  /** A tower of four posts with crossed bars between them. `z`: its middle beside the bridge's, `hx`, `hz`: half its size, all by height. */
  cage(m: THREE.Material, x: number, z: (y: number) => number, y0: number, y1: number, hx: (y: number) => number, hz: (y: number) => number, panel: number, t = { post: 1, web: 0.45 }) {
    const n = Math.max(1, Math.round((y1 - y0) / panel)), c = [[-1, -1], [1, -1], [1, 1], [-1, 1]], P = (i: number, q: number): P3 => { const y = y0 + ((y1 - y0) * i) / n; return [x + c[q][0] * hx(y), y, z(y) + c[q][1] * hz(y)]; };
    for (let i = 0; i < n; i++) for (let q = 0; q < 4; q++) {
      const r = (q + 1) % 4;
      this.bar(m, P(i, q), P(i + 1, q), t.post); this.bar(m, P(i + 1, q), P(i + 1, r), t.web);
      this.bar(m, P(i, q), P(i + 1, r), t.web); this.bar(m, P(i, r), P(i + 1, q), t.web);
    }
    const ym = (y0 + y1) / 2; this.solid(x - hx(ym), x + hx(ym), z(ym) - hz(ym), z(ym) + hz(ym), y0, y1);
  }

  /** The piers under a stretch of the way: every so often two posts and a beam across, as high as the roadway is there. */
  piers(from: number, to: number, every: number, half: number, u: number, m: THREE.Material = this.mat('concrete'), size: [number, number] = [2.4, 2.6], mid = 0) {
    const n = Math.max(1, Math.round((to - from) / every));
    for (let i = 0; i <= n; i++) {
      const s = from + ((to - from) * i) / n, top = this.deck(s) + u;
      if (top < 3) continue;
      for (const o of [-half, half]) this.bar(m, this.q(s, mid + o, -3), this.q(s, mid + o, top - 1), size[1], size[0]);
      this.bar(m, this.q(s, mid - half - size[1] / 2, top - 1), this.q(s, mid + half + size[1] / 2, top - 1), size[0], 2);
    }
  }

  /** The solid ramps on which its roads go on past its ends: a roadway between two walls, down into the ground. */
  private ramps() {
    const wall = this.mat('concrete'), F = 0.12, D = 22;
    for (const r of RAMPS) {
      if (BRIDGES[r.of] !== this.bridge) continue;
      // A point `s` of the way across (-1 left, 1 right), square to the line there.
      const P = (i: number, s: number, y: number): P3 => {
        const a = r.way[Math.max(0, i - 1)], b = r.way[Math.min(r.way.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), c = r.way[i];
        return [c[0] - ((b[1] - a[1]) / l) * s * r.w, c[2] + y, c[1] + ((b[0] - a[0]) / l) * s * r.w];
      };
      for (let i = 1; i < r.way.length; i++) {
        const h = i - 1;
        this.face(this.mat('road'), [P(h, -1, -F), P(h, 1, -F), P(i, 1, -F), P(i, -1, -F)]);
        this.face(wall, [P(h, 1, -D), P(i, 1, -D), P(i, 1, 0.8), P(h, 1, 0.8)]); this.face(wall, [P(h, -1, 0.8), P(i, -1, 0.8), P(i, -1, -D), P(h, -1, -D)]);
        this.face(wall, [P(h, 1, 0.8), P(i, 1, 0.8), P(i, 0.985, -F), P(h, 0.985, -F)]); this.face(wall, [P(h, -0.985, -F), P(i, -0.985, -F), P(i, -1, 0.8), P(h, -1, 0.8)]);
        const y1 = Math.min(r.way[h][2], r.way[i][2]) - F, ring = [P(h, -1, 0), P(h, 1, 0), P(i, 1, 0), P(i, -1, 0)].flatMap((p) => [p[0], p[2]]);
        this.b.solids.push({ ring, y0: y1 - D, y1 });
      }
      // The wall across its beginning, seen from under the bridge.
      this.face(wall, [P(0, 1, -D), P(0, 1, -F), P(0, -1, -F), P(0, -1, -D)]);
    }
  }

  /** Everything put together: one mesh a material, the thin lines for near by. */
  done(): Built {
    this.ramps();
    for (const [m, f] of this.flat) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(f.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(f.nrm, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(f.uv, 2));
      this.add(m, g);
    }
    for (const [m, g] of this.parts) this.b.group.add(merged(g, m));
    for (const [color, l] of this.lines) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(l, 3));
      // (Drawn after the sky and without depth: the haze takes a rope for an edge against the sky, and would leave it in pieces.)
      const s = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false })); this.b.group.add(s); this.b.detail.push(s);
    }
    return this.b;
  }
}
