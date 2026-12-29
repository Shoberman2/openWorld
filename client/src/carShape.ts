// The shapes of the vehicles on the road, built in code: one closed skin per vehicle, lofted around it from the
// bumper over the shoulder to the hood, with the wheel arches cut into it and a cabin of real window openings on top.
// Every vehicle faces +Z (its left is +X), tires on y = 0. A body is one geometry and its lamps another, so any
// number of them are two instanced draws; what moves (wheels, steering, body, lamps) is moved in carPaint.ts's shaders.
import * as THREE from 'three';

/** What a part is made of (`aFinish`): how it shines, and whether the car's own paint goes on it. */
export const FINISH = { paint: 0, glass: 1, rubber: 2, trim: 3, metal: 4, livery: 5, lens: 6 } as const;
/** What a lamp is for (`aFinish` of the lamps): when it lights. */
export const LAMP = { head: 0, tail: 1, brake: 2, left: 3, right: 4, sign: 5 } as const;

type P = [number, number, number];
/** A color (sRGB) and a finish, or for a lamp what it is for. */
export type Skin = readonly [color: number, kind: number];
/** The middle of the wheel a part belongs to, and whether that wheel steers. */
type Hub = readonly [x: number, y: number, z: number, steer: number];

/** A vehicle as the traffic draws it. `front`, `rear`: where its axles are; `wheel`: how large its wheels are. */
export interface VehicleShape { body: THREE.BufferGeometry; lights: THREE.BufferGeometry; length: number; front: number; rear: number; wheel: number }

/** How far a tire gives under the car: it stands on a flat patch, not on a line. */
const SQUASH = 0.012;

/** Collects faces and welds them into one indexed geometry, smooth across a panel and crisp at its edges. */
export class Mesher {
  private pos: number[] = [];
  private skins: Skin[] = [];
  private hubs: (Hub | null)[] = [];
  /** Everything added is added on the other side of the car as well (left and right lamps swap). */
  sym = false;
  /** The wheel that what is added now turns with. */
  hub: Hub | null = null;

  tri(a: P, b: P, c: P, s: Skin) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    if (Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) < 1e-7) return;
    this.pos.push(...a, ...b, ...c);
    this.skins.push(s); this.hubs.push(this.hub);
    if (!this.sym) return;
    this.pos.push(-a[0], a[1], a[2], -c[0], c[1], c[2], -b[0], b[1], b[2]);
    this.skins.push(s); this.hubs.push(this.hub && [-this.hub[0], this.hub[1], this.hub[2], this.hub[3]]);
  }
  /** Corners counterclockwise as seen from outside. */
  quad(a: P, b: P, c: P, d: P, s: Skin) {
    const ac = (a[0] - c[0]) ** 2 + (a[1] - c[1]) ** 2 + (a[2] - c[2]) ** 2, bd = (b[0] - d[0]) ** 2 + (b[1] - d[1]) ** 2 + (b[2] - d[2]) ** 2;
    if (ac <= bd) { this.tri(a, b, c, s); this.tri(a, c, d, s); } else { this.tri(a, b, d, s); this.tri(b, c, d, s); }
  }
  /** A box. `skip`: sides nobody sees ('b' bottom, 'i' the side toward the car's middle). */
  box(w: number, h: number, l: number, x: number, y: number, z: number, s: Skin, skip = '') {
    const x0 = x - w / 2, x1 = x + w / 2, y0 = y - h / 2, y1 = y + h / 2, z0 = z - l / 2, z1 = z + l / 2;
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], s);
    if (!skip.includes('i')) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], s);
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], s);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], s);
    this.quad([x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [x0, y1, z1], s);
    if (!skip.includes('b')) this.quad([x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y0, z0], s);
  }

  build(lamps = false): THREE.BufferGeometry {
    const p = this.pos, tris = p.length / 9, fn = new Float32Array(tris * 3), unit = new Float32Array(tris * 3);
    const at = new Map<string, number[]>(), keys: string[] = new Array(tris * 3);
    for (let t = 0; t < tris; t++) {
      const o = t * 9, ux = p[o + 3] - p[o], uy = p[o + 4] - p[o + 1], uz = p[o + 5] - p[o + 2], vx = p[o + 6] - p[o], vy = p[o + 7] - p[o + 1], vz = p[o + 8] - p[o + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
      fn.set([nx, ny, nz], t * 3); unit.set([nx / l, ny / l, nz / l], t * 3);
      for (let k = 0; k < 3; k++) {
        const key = `${Math.round(p[o + k * 3] * 2e3)},${Math.round(p[o + k * 3 + 1] * 2e3)},${Math.round(p[o + k * 3 + 2] * 2e3)}`;
        keys[t * 3 + k] = key;
        const l2 = at.get(key);
        if (l2) l2.push(t); else at.set(key, [t]);
      }
    }
    const pos: number[] = [], nor: number[] = [], col: number[] = [], fin: number[] = [], hub: number[] = [], index: number[] = [];
    const seen = new Map<string, number>(), color = new THREE.Color();
    for (let t = 0; t < tris; t++) for (let k = 0; k < 3; k++) {
      const i = t * 3 + k, h = this.hubs[t], [c, kind0] = this.skins[t], x = p[i * 3];
      // On the right-hand side a left lamp is a right one.
      const kind = lamps && kind0 === LAMP.left && x < 0 ? LAMP.right : kind0;
      let nx = 0, ny = 0, nz = 0;
      for (const o of at.get(keys[i])!) {
        // Smooth over anything that bends less than about 38 degrees; sharper than that is an edge.
        if (unit[o * 3] * unit[t * 3] + unit[o * 3 + 1] * unit[t * 3 + 1] + unit[o * 3 + 2] * unit[t * 3 + 2] < 0.79) continue;
        nx += fn[o * 3]; ny += fn[o * 3 + 1]; nz += fn[o * 3 + 2];
      }
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      const key = `${keys[i]}|${lamps ? '' : `${Math.round(nx * 24)},${Math.round(ny * 24)},${Math.round(nz * 24)}`}|${c}|${kind}|${h ? h.join() : ''}`;
      let v = seen.get(key);
      if (v === undefined) {
        seen.set(key, (v = pos.length / 3));
        pos.push(x, p[i * 3 + 1], p[i * 3 + 2]); nor.push(nx, ny, nz);
        color.set(c); col.push(color.r, color.g, color.b);
        fin.push(kind); hub.push(...(h ?? [0, 0, 0, 0]));
      }
      index.push(v);
    }
    const g = new THREE.BufferGeometry();
    const set = (name: string, a: number[], n: number) => g.setAttribute(name, new THREE.Float32BufferAttribute(a, n));
    set('position', pos, 3); set('color', col, 3); set('aFinish', fin, 1);
    if (!lamps) { set('normal', nor, 3); set('aHub', hub, 4); }
    g.setIndex(index);
    return g;
  }
}

const PAINT: Skin = [0xffffff, FINISH.paint];
const GLASS: Skin = [0x1c2733, FINISH.glass];
const SEAL: Skin = [0x121417, FINISH.trim];
const DARK: Skin = [0x24272b, FINISH.trim];
const UNDER: Skin = [0x0d0e10, FINISH.rubber];
const RUBBER: Skin = [0x17181a, FINISH.rubber];
const CHROME: Skin = [0xd4d8dc, FINISH.metal];
const ALLOY: Skin = [0xc9cdd1, FINISH.metal];
const PLATE: Skin = [0xe6e6e0, FINISH.livery];
const LAMP_GLASS: Skin = [0x3a4148, FINISH.lens];
const TAIL_GLASS: Skin = [0x6d0d0c, FINISH.lens];
const HEAD: Skin = [0xfff4dc, LAMP.head];
const TAIL: Skin = [0xff1a10, LAMP.tail];
const STOP: Skin = [0xff1a10, LAMP.brake];
const TURN: Skin = [0xff9a1a, LAMP.left];

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** A height along the car from a few (z, height) pairs, front to back. */
function along(pts: readonly (readonly [number, number])[], z: number) {
  for (let i = 1; i < pts.length; i++) if (z >= pts[i][0]) { const [z0, y0] = pts[i - 1], [z1, y1] = pts[i]; return z >= z0 ? y0 : lerp(y1, y0, (z - z1) / (z0 - z1)); }
  return pts[pts.length - 1][1];
}

/** A wheel on the left side: tire with a sidewall, a rim lip, five spokes and a cap (so its turning shows). */
export function wheel(m: Mesher, x: number, z: number, r: number, w: number, steer: boolean, rim: Skin = ALLOY, share = 0.68) {
  const N = 15, cy = r - SQUASH, ro = r * share, ri = ro * 0.86, rc = ro * 0.26;
  m.hub = [x - w / 2, cy, z, steer ? 1 : 0];
  const at = (k: number, rad: number, px: number): P => { const a = (k / N) * Math.PI * 2; return [px, cy + Math.cos(a) * rad, z + Math.sin(a) * rad]; };
  for (let k = 0; k < N; k++) {
    m.quad(at(k + 1, r, x - 0.018), at(k, r, x - 0.018), at(k, r, x - w), at(k + 1, r, x - w), RUBBER);
    m.quad(at(k, r, x - 0.018), at(k + 1, r, x - 0.018), at(k + 1, ro, x), at(k, ro, x), RUBBER);
    m.quad(at(k, ro, x), at(k + 1, ro, x), at(k + 1, ri, x - 0.012), at(k, ri, x - 0.012), rim);
    m.quad(at(k, ri, x - 0.012), at(k + 1, ri, x - 0.012), at(k + 1, rc, x - 0.004), at(k, rc, x - 0.004), k % 3 ? SEAL : rim);
    if (k % 3 === 0) m.tri(at(k, rc, x - 0.004), at(k + 3, rc, x - 0.004), [x + 0.004, cy, z], rim);
  }
  m.hub = null;
}

export interface Cabin {
  /** The windscreen's foot and head, and the rear window's head and foot (z, on the car's middle line). */
  screen: [number, number]; back: [number, number];
  /** The roof's height (its edge; the middle is a little higher), and half the cabin's width at its foot and at the roof. */
  roof: number; foot: number; head: number;
  /** The posts between the side windows, and where the side glass ends. */
  posts: number[]; tail: number;
  /** Behind this post it is panel, not glass (a van), and whether there is a rear window. */
  panel?: number; rearGlass?: boolean;
  /** Bands of glass from the foot to the roof, as shares of the height (a double-decker has two). */
  bands?: [number, number][];
  /** The color of the band between two rows of windows. */
  stripe?: Skin;
}
export interface Hull {
  front: number; back: number; width: number;
  axles: { z: number; steer: boolean }[]; wheel: number; tire: number;
  /** The height of the lower edge, and of the shoulder along the car (hood, window line, rear deck), front to back. */
  sill: number; top: [number, number][];
  /** 0: a rounded nose and tail. 1: nearly square ones. */
  square: number;
  /** How much the hood rises toward its middle. */
  crown: number;
  /** None: an open car. */
  cabin?: Cabin;
  paint?: Skin;
  /** Dark plastic (or `skirt`) along the sills, the bumpers' lower edge and round the wheel arches. */
  clad?: boolean; skirt?: Skin;
  /** How much of the nose is grille, in cells from the middle, and how many bright bars lie across it. */
  grille?: number; bars?: number; barSkin?: Skin;
  /** Open from above: a pickup's bed (to the tail), or where the seats of an open car are. Where it starts and ends, and the height of its floor. */
  bed?: { from: number; to?: number; floor: number };
  /** The seams of the doors, and their handles (z). */
  seams: number[]; handles: number[];
  /** A band of another color along the flank, from this z back (to that one). */
  flank?: { from: number; to?: number; skin: Skin };
  /** Where the mirrors are (z); on their own just behind the foot of the windscreen's post. */
  mirrors?: number;
  rim?: Skin;
  plates?: boolean;
  /** No lamps in the skin at the nose (they are drawn on it); at the back none either (they are elsewhere on the vehicle), or upright ones. */
  face?: 'none';
  tail?: 'none' | 'upright';
  /** Its wheels are drawn on their own. */
  loose?: boolean;
}

/** The five lines along the flank, bottom to top: how high (as a share), how far in, and how far the nose and tail lean back there. */
const SHARE = [0, 0.25, 0.55, 0.82, 1], TIGHT = [0, 0.06, 0.12, 0.2, 1];
const IN = [0.05, 0.012, 0, 0.014, 0.06], NOSE = [0.07, 0.015, 0, 0.035, 0.13], TAIL_LEAN = [0.09, 0.02, 0, 0.02, 0.07];
/** The corner of the nose (and tail) seen from above: share of the half width, meters back from the tip, how much it faces ahead. */
const CORNER: [number, number, number][] = [[0, 0, 1], [0.4, 0.012, 1], [0.66, 0.05, 0.95], [0.86, 0.14, 0.7], [0.965, 0.29, 0.3], [0.995, 0.5, 0.05]];

/** The cabin: glass between painted pillars, one skin up to the roof. */
function loftCabin(m: Mesher, h: Hull, c: Cabin, paint: Skin) {
  const side = [c.screen[0] - 0.17, ...c.posts.flatMap((z) => [z + 0.045, z - 0.045]), c.tail, c.back[1] + 0.17];
  const headZ = (z: number, i: number) => i === 0 ? c.screen[1] - 0.09 : i === side.length - 1 ? c.back[0] + 0.1 : Math.min(c.screen[1] - 0.1, Math.max(c.back[0] + 0.12, z));
  const foot: [number, number][] = [[0, c.screen[0]], [0.55, c.screen[0] - 0.025], [0.9, c.screen[0] - 0.085], ...side.map((z): [number, number] => [1, z]), [0.9, c.back[1] + 0.06], [0.55, c.back[1] + 0.015], [0, c.back[1]]];
  const head: [number, number][] = [[0, c.screen[1]], [0.55, c.screen[1] - 0.012], [0.91, c.screen[1] - 0.045], ...side.map((z, i): [number, number] => [1, headZ(z, i)]), [0.91, c.back[0] + 0.035], [0.55, c.back[0] + 0.01], [0, c.back[0]]];
  const bands = c.bands ?? [[0.045, 0.86]], rows = [0, ...bands.flat(), 1], cols = foot.length;
  const cab = (i: number, g: number): P => {
    const [fx, fz] = foot[i], [hx, hz] = head[i], y0 = along(h.top, fz) - 0.012, swell = Math.sin(g * Math.PI) * 0.02;
    const facing = i < 3 ? 1 : i > cols - 4 ? -1 : 0;
    return [lerp(fx * c.foot, hx * c.head, g) + (facing ? 0 : swell), lerp(y0, c.roof, g), lerp(fz, hz, g) + facing * swell];
  };
  const posts = (i: number) => i >= 4 && i < 3 + side.length - 2 && (i - 4) % 2 === 0;
  const pane = (i: number, r: number): Skin => {
    const glazed = r % 2 === 1;
    if (r === 0) return SEAL;
    if (!glazed) return r < rows.length - 2 && c.stripe ? c.stripe : paint;
    if (i < 2) return GLASS;
    if (i >= cols - 3) return c.rearGlass === false ? paint : GLASS;
    if (i === 2 || i === cols - 4 || i === cols - 5) return paint;
    const z = foot[i][1];
    if (c.panel !== undefined && z <= c.panel + 0.05) return paint;
    return posts(i) ? SEAL : GLASS;
  };
  for (let i = 0; i < cols - 1; i++) {
    for (let r = 0; r < rows.length - 1; r++) m.quad(cab(i, rows[r]), cab(i + 1, rows[r]), cab(i + 1, rows[r + 1]), cab(i, rows[r + 1]), pane(i, r));
    const roof = (q: number, t: number): P => { const e = cab(q, 1); return [e[0] * t, e[1] + (1 - t * t) * 0.062, lerp((c.screen[1] + c.back[0]) / 2, e[2], 0.9 + 0.1 * t)]; };
    for (const [t0, t1] of [[1, 0.84], [0.84, 0.45], [0.45, 0]]) m.quad(roof(i, t0), roof(i + 1, t0), roof(i + 1, t1), roof(i, t1), paint);
  }
  return { cab, rows, cols };
}

/** Lofts a vehicle's body, cabin, wheels and lamps into the two meshers. */
export function hull(m: Mesher, l: Mesher, h: Hull) {
  const half = h.width / 2, paint = h.paint ?? PAINT, archR = h.wheel + 0.065, axleY = h.wheel - SQUASH, c = h.cabin;
  m.sym = l.sym = true;
  // ---- the ring: every column of the skin, from the middle of the nose round the left side to the middle of the tail
  interface Col { x: number; z: number; ahead: number; arch: number }
  const k = 1 - h.square * 0.62;
  const nose = CORNER.map(([x, z, a]): Col => ({ x: half * Math.min(1, x + (x > 0 ? h.square * 0.03 : 0)), z: h.front - z * k, ahead: a, arch: 0 }));
  const tail = CORNER.map(([x, z, a]): Col => ({ x: half * Math.min(1, x + (x > 0 ? h.square * 0.03 : 0)), z: h.back + z * k * 0.8, ahead: -a, arch: 0 })).reverse();
  const flank: Col[] = [];
  for (const a of h.axles) for (let i = 0; i <= 8; i++) {
    const t = (i / 8) * Math.PI;
    flank.push({ x: half, z: a.z + Math.cos(t) * archR, ahead: 0, arch: i % 8 ? axleY + Math.sin(t) * archR : 0 });
  }
  const free = (z: number, by: number) => h.axles.every((a) => Math.abs(z - a.z) > archR + by) && z < nose[5].z - by && z > tail[0].z + by;
  const bed = h.bed, bedEnd = bed?.to ?? -Infinity;
  const cuts = [...(c ? [c.screen[0] - 0.22, Math.max(c.back[1] + 0.2, h.back + 0.25)] : []), ...(h.flank ? [h.flank.from, ...(h.flank.to !== undefined ? [h.flank.to] : [])] : []), ...(bed ? [bed.from + 0.004, bed.from] : []), ...(bed?.to !== undefined ? [bed.to, bed.to - 0.004] : [])];
  for (const z of cuts) if (free(z, 0.002)) flank.push({ x: half, z, ahead: 0, arch: 0 });
  // The corner's last column goes where a wheel arch comes close to it.
  const near = (col: Col) => h.axles.some((a) => Math.abs(col.z - a.z) < archR + 0.02);
  const ring = [...nose.filter((q, i) => i < 4 || !near(q)), ...flank.sort((a, b) => b.z - a.z), ...tail.filter((q, i) => i > 1 || !near(q))];
  const n = ring.length;
  const P5: P[][] = ring.map((q) => {
    const top = along(h.top, q.z), yb = q.arch || h.sill, wx = 1 - Math.abs(q.ahead) * 0.8;
    return SHARE.map((f, j): P => {
      const lean = q.ahead > 0 ? -NOSE[j] * q.ahead : -TAIL_LEAN[j] * q.ahead, scale = Math.min(1, (top - h.sill) / 0.75);
      const y = Math.max(h.sill + (top - h.sill) * f, yb + (top - yb) * TIGHT[j]);
      const lip = q.arch && j < 2 ? 0.012 : 0;
      return [q.x > 0 ? Math.max(0, q.x - IN[j] * wx + lip) : 0, q.arch && j === 0 ? yb : y, q.z + lean * scale];
    });
  });
  const front = nose.length, atTail = (i: number) => n - 2 - i;
  const inBed = (i: number) => !!bed && ring[i].z <= bed.from + 0.001 && ring[i].z >= bedEnd - 0.001;
  const clad = (i: number, j: number) => j === 0 && (h.clad || (i < 2 || i > n - 4));
  const grille = h.grille ?? 2;
  const skin = (i: number, j: number): Skin => {
    if (clad(i, j)) return h.skirt ?? DARK;
    if (h.clad && j === 1 && ring[i].arch && ring[i + 1].arch) return paint;
    if (i < grille && (j === 2 || (j === 1 && h.crown > 0.05))) return SEAL;
    if (j === 2 && i >= 2 && i < 4 && h.face !== 'none') return LAMP_GLASS;
    if (j === 2 && h.tail !== 'none' && atTail(i) >= 1 && atTail(i) < 4) return TAIL_GLASS;
    if (h.flank && j === 3 && ring[i].z <= h.flank.from + 0.001 && ring[i + 1].z >= (h.flank.to ?? -Infinity) - 0.001 && ring[i].ahead >= 0) return h.flank.skin;
    return paint;
  };
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < 4; j++) m.quad(P5[i][j], P5[i + 1][j], P5[i + 1][j + 1], P5[i][j + 1], skin(i, j));
  // ---- the top: hood and rear deck, a ledge under the windows, or the bed of a pickup
  const over = (z: number) => !!c && z < c.screen[0] - 0.21 && z > c.back[1] + 0.19;
  const rise = (z: number) => h.crown * Math.min(1, Math.max(0, Math.min((h.front - z) / 0.7, (z - h.back) / 0.7)));
  const lid = (i: number, row: number): P => {
    const e = P5[i][4];
    if (!row) return e;
    if (bed && inBed(i)) {
      const x = Math.min(e[0], half - 0.13), z = Math.max(e[2], h.back + 0.16);
      return row === 1 ? [x, e[1], z] : [row === 2 ? x : 0, bed.floor, z];
    }
    const t = [1, 0.86, 0.5, 0][row];
    return [e[0] * t, e[1] + rise(e[2]) * (1 - t * t), e[2] - (row === 1 && ring[i].ahead > 0.6 ? 0.02 : 0)];
  };
  for (let i = 0; i < n - 1; i++) {
    const open = inBed(i) || inBed(i + 1), covered = over(ring[i].z) && over(ring[i + 1].z) && !open;
    for (let r = 0; r < (covered ? 1 : 3); r++) {
      m.quad(lid(i, r), lid(i + 1, r), lid(i + 1, r + 1), lid(i, r + 1), open && r > 0 ? DARK : paint);
    }
  }
  // ---- wheel wells and the floor, dark: nothing shows through under the car
  const deep = Math.min(0.46, half * 0.5);
  for (const a of h.axles) {
    const rim = ring.map((q, i) => i).filter((i) => Math.abs(ring[i].z - a.z) < archR + 0.001);
    for (let q = 0; q < rim.length - 1; q++) {
      const A = P5[rim[q]][0], B = P5[rim[q + 1]][0], Ai: P = [half - deep, A[1], A[2]], Bi: P = [half - deep, B[1], B[2]];
      m.quad(A, Ai, Bi, B, UNDER);
      m.tri([half - deep, h.sill, a.z], Bi, Ai, UNDER);
    }
  }
  const inside = (i: number) => ring[i].arch > 0;
  for (let i = 0; i < n - 1; i++) {
    const well = inside(i) || inside(i + 1), z0 = P5[i][0][2];
    let q = i + 1;
    while (well && q < n - 1 && inside(q)) q++;
    const z1 = P5[q][0][2], x0 = well ? half - deep : P5[i][0][0], x1 = well ? half - deep : P5[q][0][0];
    m.quad([0, h.sill, z0], [0, h.sill, z1], [x1, h.sill, z1], [x0, h.sill, z0], UNDER);
    i = q - 1;
  }
  if (!h.loose) for (const a of h.axles) wheel(m, half - 0.028, a.z, h.wheel, h.tire, a.steer, h.rim);

  const cabin = c && loftCabin(m, h, c, paint);

  // ---- details laid on the skin
  /** Part of a cell of the skin, lifted off it a little. */
  const patch = (to: Mesher, q: [P, P, P, P], u0: number, u1: number, v0: number, v1: number, off: number, s: Skin) => {
    const [a, b, d, e] = q, ux = b[0] - a[0] + d[0] - e[0], uy = b[1] - a[1] + d[1] - e[1], uz = b[2] - a[2] + d[2] - e[2], vx = e[0] - a[0] + d[0] - b[0], vy = e[1] - a[1] + d[1] - b[1], vz = e[2] - a[2] + d[2] - b[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx *= off / len; ny *= off / len; nz *= off / len;
    const at = (u: number, v: number): P => {
      const [x, y, z] = [0, 1, 2].map((k) => lerp(lerp(a[k], b[k], u), lerp(e[k], d[k], u), v));
      // What meets its other half on the car's middle line stays on it.
      return [Math.abs(x) < 1e-6 ? 0 : x + nx, y + ny, z + nz];
    };
    to.quad(at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1), s);
  };
  const cell = (i: number, j: number): [P, P, P, P] => [P5[i][j], P5[i + 1][j], P5[i + 1][j + 1], P5[i][j + 1]];
  const pane4 = (i: number, r: number): [P, P, P, P] => {
    const { cab, rows } = cabin!;
    return [cab(i, rows[r]), cab(i + 1, rows[r]), cab(i + 1, rows[r + 1]), cab(i, rows[r + 1])];
  };
  /** A point on the flank, `z` along it on the j-th line. */
  const on = (z: number, j: number, off: number): P => {
    let i = front - 1;
    while (i < n - 2 && ring[i + 1].z > z) i++;
    const a = P5[i][j], b = P5[i + 1][j], t = a[2] === b[2] ? 0 : (a[2] - z) / (a[2] - b[2]);
    return [lerp(a[0], b[0], t) + off, lerp(a[1], b[1], t), z];
  };
  for (const z of h.seams) for (let j = 0; j < 4; j++) m.quad(on(z + 0.008, j, 0.004), on(z - 0.008, j, 0.004), on(z - 0.008, j + 1, 0.004), on(z + 0.008, j + 1, 0.004), SEAL);
  for (const z of h.handles) {
    const p = on(z, 3, 0), y = p[1] - 0.035;
    m.box(0.03, 0.026, 0.17, p[0] + 0.013, y, z, h.clad ? DARK : CHROME, 'ib');
  }
  const mirror = h.mirrors ?? (c && c.screen[0] - 0.3);
  if (mirror !== undefined) {
    const z = mirror, p = on(z, 4, 0), s = h.wheel > 0.45 ? 1.5 : 1;
    m.box(0.12, 0.03, 0.06, p[0] - 0.02, p[1] + 0.03, z, SEAL);
    const x = p[0] + 0.025, y = p[1] + 0.022, w = 0.15 * s, t = 0.125 * s, b: P[] = [[x, y, z - 0.05], [x + w, y + 0.01, z - 0.06], [x + w, y + t - 0.02, z - 0.06], [x, y + t, z - 0.05]];
    const f = b.map((q): P => [q[0] - 0.012, lerp(y + t / 2, q[1], 0.68), z + 0.055]);
    m.quad(b[1], b[0], b[3], b[2], [0x9fb0bd, FINISH.metal]);
    m.quad(f[0], f[1], f[2], f[3], paint);
    for (let q = 0; q < 4; q++) m.quad(b[q], b[(q + 1) % 4], f[(q + 1) % 4], f[q], paint);
  }
  const bars = h.bars ?? 2;
  for (let b = 0; b < bars; b++) for (let i = 0; i < grille; i++) {
    const v = (b + 0.5) / bars;
    patch(m, cell(i, 2), 0, i === grille - 1 ? 0.9 : 1, v - 0.05, v + 0.05, 0.007, h.barSkin ?? CHROME);
  }
  if (h.plates !== false) {
    const f = cell(0, 1), r = cell(n - 2, 1), w = Math.min(0.96, 0.26 / f[1][0]);
    patch(m, f, 0, w, 0.18, 0.82, 0.01, PLATE);
    patch(m, r, 1 - w, 1, 0.2, 0.84, 0.01, PLATE);
  }
  // Lamps: a dark clear housing in the skin, the lamps inside it apart from each other.
  if (h.face !== 'none') {
    patch(l, cell(2, 2), 0.12, 0.94, 0.26, 0.82, 0.008, HEAD);
    patch(l, cell(3, 2), 0.06, 0.5, 0.26, 0.82, 0.008, HEAD);
    patch(l, cell(3, 2), 0.62, 0.95, 0.26, 0.82, 0.008, TURN);
  }
  if (h.tail !== 'none') {
    const t = n - 2, up = h.tail === 'upright';
    // Outer to inner: the tail lamp round the corner, the brake lamp, the indicator between them.
    patch(l, cell(t - 3, 2), 0.2, 0.92, 0.3, 0.76, 0.008, TAIL);
    patch(l, cell(t - 2, 2), up ? 0.1 : 0.06, up ? 0.9 : 0.6, 0.2, up ? 0.62 : 0.84, 0.008, TAIL);
    patch(l, cell(t - 2, 2), up ? 0.1 : 0.68, up ? 0.9 : 0.96, up ? 0.7 : 0.2, up ? 0.94 : 0.84, 0.008, TURN);
    if (!up) patch(l, cell(t - 1, 2), 0.08, 0.8, 0.26, 0.76, 0.008, STOP);
    // And the third brake lamp, over the rear window.
    if (cabin) {
      const top = pane4(cabin.cols - 2, cabin.rows.length - 2), high = 0.022 / Math.max(0.05, top[3][1] - top[0][1]);
      patch(l, top, 1 - 0.17 / top[0][0], 1, 0.5 - high, 0.5 + high, 0.01, STOP);
    }
  }
  m.sym = l.sym = false;
  return { cell, pane4, patch, rows: cabin ? cabin.rows : [], cols: cabin ? cabin.cols : 0, n };
}

/** Finishes a vehicle: its two geometries, and where its axles are. */
function done(m: Mesher, l: Mesher, length: number, axles: { z: number }[], wheelR: number): VehicleShape {
  return { body: m.build(), lights: l.build(true), length, front: axles[0].z, rear: axles[axles.length - 1].z, wheel: wheelR };
}
const axles = (front: number, rear: number) => [{ z: front, steer: true }, { z: rear, steer: false }];
type Make = (m: Mesher, l: Mesher, f: number, b: number) => { axles: { z: number; steer: boolean }[]; wheel: number };
function vehicle(length: number, make: Make): VehicleShape {
  const m = new Mesher(), l = new Mesher(), v = make(m, l, length / 2, -length / 2);
  return done(m, l, length, v.axles, v.wheel);
}

/** A four-door sedan: long hood, raked glass, a short rear deck. */
export const sedan = () => vehicle(4.7, (m, l, f, b) => {
  const h: Hull = {
    front: f, back: b, width: 1.84, axles: axles(f - 0.92, b + 1.0), wheel: 0.335, tire: 0.22, sill: 0.2, square: 0, crown: 0.045,
    top: [[f, 0.7], [f - 0.5, 0.8], [f - 1.45, 0.93], [0, 0.95], [b + 0.6, 1.0], [b, 0.96]],
    cabin: { screen: [f - 1.3, f - 2.12], back: [b + 1.42, b + 0.62], roof: 1.4, foot: 0.835, head: 0.6, posts: [-0.12], tail: b + 1.2 },
    seams: [f - 1.5, -0.12, b + 1.5], handles: [0.04, -0.98], bars: 3,
  };
  hull(m, l, h);
  return h;
});

/** The city cab: the long, upright sedan of the '80s, its sign on the roof. */
export const taxi = () => vehicle(5.1, (m, l, f, b) => {
  const h: Hull = {
    front: f, back: b, width: 1.9, axles: axles(f - 0.95, b + 1.15), wheel: 0.34, tire: 0.22, sill: 0.22, square: 0.75, crown: 0.03,
    top: [[f, 0.8], [f - 0.5, 0.87], [f - 1.5, 0.96], [0, 0.98], [b + 0.6, 1.0], [b, 0.95]],
    cabin: { screen: [f - 1.5, f - 2.08], back: [b + 1.55, b + 1.1], roof: 1.42, foot: 0.86, head: 0.67, posts: [-0.12], tail: b + 1.5 },
    paint: [0xf2b90c, FINISH.paint], seams: [f - 1.62, -0.12, b + 1.72], handles: [0.05, -1.0], bars: 4,
    rim: CHROME,
  };
  const s = hull(m, l, h);
  // Brighter bumpers than a new car's, and the sign.
  m.sym = true;
  for (const [i, j] of [[0, 1], [1, 1], [2, 1], [s.n - 3, 1], [s.n - 4, 1]] as const) s.patch(m, s.cell(i, j), 0, 1, 0.02, 0.16, 0.012, CHROME);
  m.sym = false;
  m.box(0.5, 0.05, 0.26, 0, 1.49, -0.1, DARK, 'b');
  l.box(0.66, 0.17, 0.24, 0, 1.595, -0.1, [0xfff2b0, LAMP.sign], 'b');
  m.box(0.67, 0.02, 0.25, 0, 1.69, -0.1, DARK);
  return h;
});

/** An upright off-roader: a flat hood, a tall square cabin, roof rails, the spare wheel on its tailgate. */
export const suv = () => vehicle(4.6, (m, l, f, b) => {
  const h: Hull = {
    front: f, back: b, width: 1.95, axles: axles(f - 0.9, b + 0.95), wheel: 0.39, tire: 0.25, sill: 0.31, square: 0.6, crown: 0.055,
    top: [[f, 0.98], [f - 0.4, 1.06], [f - 1.2, 1.13], [b, 1.16]],
    cabin: { screen: [f - 1.22, f - 1.72], back: [b + 0.2, b + 0.08], roof: 1.76, foot: 0.9, head: 0.75, posts: [0.0, -1.02], tail: b + 0.36 },
    clad: true, seams: [f - 1.42, 0.0, b + 1.5], handles: [0.18, -0.76], grille: 2, bars: 5, barSkin: DARK,
  };
  hull(m, l, h);
  m.sym = true;
  m.box(0.035, 0.035, 2.0, 0.66, 1.845, -0.55, DARK);
  m.sym = false;
  // The spare: a wheel standing against the tailgate.
  const N = 14, R = 0.34, at = (k: number, r: number, z: number): P => [Math.cos((k / N) * Math.PI * 2) * r, 0.98 + Math.sin((k / N) * Math.PI * 2) * r, z];
  for (let k = 0; k < N; k++) {
    m.quad(at(k + 1, R, b + 0.05), at(k, R, b + 0.05), at(k, R, b - 0.15), at(k + 1, R, b - 0.15), RUBBER);
    m.quad(at(k + 1, R, b - 0.15), at(k, R, b - 0.15), at(k, R * 0.62, b - 0.17), at(k + 1, R * 0.62, b - 0.17), RUBBER);
    m.tri(at(k + 1, R * 0.62, b - 0.17), at(k, R * 0.62, b - 0.17), [0, 0.98, b - 0.15], ALLOY);
  }
  return h;
});

/** A crew-cab pickup with an open bed. */
export const pickup = () => vehicle(5.4, (m, l, f, b) => {
  const from = f - 3.35;
  const h: Hull = {
    front: f, back: b, width: 1.98, axles: axles(f - 0.95, b + 1.15), wheel: 0.4, tire: 0.26, sill: 0.34, square: 0.7, crown: 0.06,
    top: [[f, 1.02], [f - 0.4, 1.09], [f - 1.3, 1.16], [b, 1.18]],
    cabin: { screen: [f - 1.35, f - 1.92], back: [from + 0.16, from + 0.05], roof: 1.79, foot: 0.91, head: 0.73, posts: [f - 2.45], tail: from + 0.3 },
    clad: true, seams: [f - 1.55, f - 2.45, from + 0.12], handles: [f - 2.28, f - 3.02], grille: 2, bars: 3,
    bed: { from, floor: 0.8 },
  };
  hull(m, l, h);
  return h;
});

/** A delivery van: a stub of a hood, a tall box, windows for the driver only. */
export const van = () => vehicle(5.9, (m, l, f, b) => {
  const h: Hull = {
    front: f, back: b, width: 2.05, axles: axles(f - 0.95, b + 1.2), wheel: 0.375, tire: 0.24, sill: 0.3, square: 0.7, crown: 0.05,
    top: [[f, 0.92], [f - 0.35, 1.03], [f - 0.8, 1.14], [b, 1.16]],
    cabin: { screen: [f - 0.72, f - 1.62], back: [b + 0.12, b + 0.05], roof: 2.54, foot: 0.965, head: 0.86, posts: [f - 2.05], tail: b + 0.35, panel: f - 2.05, rearGlass: false, bands: [[0.03, 0.66]] },
    seams: [f - 1.12, f - 2.05, f - 3.35], handles: [f - 1.9, f - 2.2], grille: 2, bars: 2, barSkin: DARK, tail: 'upright',
    flank: { from: f - 2.05, skin: [0x2f6fbf, FINISH.livery] },
  };
  const s = hull(m, l, h);
  // The seam of the rear doors, up the middle.
  m.sym = true;
  for (let r = 1; r < s.rows.length - 1; r++) s.patch(m, s.pane4(s.cols - 2, r), 0.985, 1, 0, 1, 0.005, SEAL);
  m.sym = false;
  return h;
});

const BUS_WHITE: Skin = [0xf3f5f7, FINISH.livery];
/** A city bus: a wall of glass between narrow posts, its line on the blind over the windscreen. */
export const bus = () => vehicle(12, (m, l, f, b) => {
  const h: Hull = {
    front: f, back: b, width: 2.55, axles: axles(f - 2.55, b + 3.1), wheel: 0.48, tire: 0.3, sill: 0.3, square: 1, crown: 0,
    top: [[f, 1.18], [b, 1.18]],
    cabin: { screen: [f - 0.1, f - 0.24], back: [b + 0.16, b + 0.08], roof: 2.98, foot: 1.215, head: 1.17, posts: [4.4, 2.95, 1.5, 0.05, -1.4, -2.85, -4.3], tail: b + 0.8, bands: [[0.03, 0.78]] },
    paint: BUS_WHITE, seams: [5.1, 3.95, 0.6, -0.65], handles: [], grille: 0, bars: 0, tail: 'upright', rim: ALLOY,
    flank: { from: f - 0.2, skin: [0x1f5fbf, FINISH.livery] },
  };
  const s = hull(m, l, h);
  m.box(1.7, 0.22, 2.6, 0, 3.12, -2.4, [0xdfe2e5, FINISH.livery], 'b');
  l.sym = true;
  for (const [i, u] of [[0, 1], [1, 0.62]] as const) s.patch(l, s.pane4(i, 2), 0, u, 0.24, 0.74, 0.012, [0xffb020, LAMP.sign]);
  l.sym = false;
  return h;
});

/** A box truck: a cab over its front axle, the cargo box on a chassis behind it. */
export const truck = () => vehicle(7.5, (m, l, f, b) => {
  const ax = axles(f - 1.15, b + 1.65), cabEnd = f - 2.15;
  hull(m, l, {
    front: f, back: cabEnd, width: 2.34, axles: [ax[0]], wheel: 0.46, tire: 0.28, sill: 0.42, square: 0.9, crown: 0.02,
    top: [[f, 1.2], [cabEnd, 1.24]],
    cabin: { screen: [f - 0.12, f - 0.5], back: [cabEnd + 0.1, cabEnd + 0.05], roof: 2.36, foot: 1.09, head: 0.98, posts: [cabEnd + 0.62], tail: cabEnd + 0.3, panel: cabEnd + 0.62, rearGlass: false },
    seams: [f - 0.36, cabEnd + 0.62], handles: [cabEnd + 0.78], grille: 2, bars: 3, barSkin: DARK, tail: 'none', rim: CHROME, clad: true,
  });
  const box: Skin = [0xe8e8e4, FINISH.livery], x = 1.24, y0 = 0.98, y1 = 3.38, z1 = cabEnd - 0.12, z0 = b + 0.04, e = 0.05;
  m.sym = true;
  // The box, its edges in bright rail, its rear doors.
  m.quad([x, y0, z1], [x, y0, z0], [x, y1 - e, z0], [x, y1 - e, z1], box);
  m.quad([x, y1 - e, z1], [x, y1 - e, z0], [x - e, y1, z0], [x - e, y1, z1], CHROME);
  m.quad([x - e, y1, z1], [x - e, y1, z0], [0, y1, z0], [0, y1, z1], box);
  m.quad([0, y0, z1], [x, y0, z1], [x, y1 - e, z1], [0, y1 - e, z1], box);
  m.quad([x, y0, z0], [0, y0, z0], [0, y1 - e, z0], [x, y1 - e, z0], box);
  m.quad([0, y1 - e, z1], [x, y1 - e, z1], [x - e, y1, z1], [0, y1, z1], box);
  m.quad([x, y1 - e, z0], [0, y1 - e, z0], [0, y1, z0], [x - e, y1, z0], box);
  m.quad([x, y0, z0], [x, y0, z1], [0, y0, z1], [0, y0, z0], UNDER);
  m.quad([0.012, y0 + 0.08, z0 - 0.006], [0, y0 + 0.08, z0 - 0.006], [0, y1 - 0.14, z0 - 0.006], [0.012, y1 - 0.14, z0 - 0.006], SEAL);
  m.box(0.03, 2.1, 0.03, 0.2, 2.15, z0 - 0.02, CHROME);
  m.box(0.02, 0.1, z1 - z0, x + 0.004, y0 + 0.05, (z0 + z1) / 2, DARK, 'i');
  // Chassis rails, side guards, the rear bumper with its lamps, mud flaps.
  m.box(0.14, 0.24, z1 - z0 + 0.3, 0.42, 0.8, (z0 + z1) / 2 + 0.1, UNDER);
  m.box(0.05, 0.3, 1.6, 1.08, 0.68, 0.35, DARK);
  m.box(1.1, 0.16, 0.12, 0.56, 0.62, b + 0.1, DARK);
  m.box(0.44, 0.4, 0.03, 0.96, 0.5, ax[1].z - 0.62, UNDER);
  wheel(m, 1.17, ax[1].z, 0.46, 0.46, false, CHROME);
  m.sym = false;
  l.sym = true;
  const at = (x0: number, x1: number, s: Skin) => l.quad([x1, 0.56, b + 0.03], [x0, 0.56, b + 0.03], [x0, 0.68, b + 0.03], [x1, 0.68, b + 0.03], s);
  at(0.9, 1.07, TAIL); at(0.68, 0.86, STOP); at(0.5, 0.64, TURN);
  l.sym = false;
  return { axles: ax, wheel: 0.46 };
});
