// The building itself, cut open at the front: seven rooms with a team's things in each, the shell around them and the roof.
// Everything that never moves is one mesh. What is solid is kept in a small 3D picture as well, which light.ts reads for soft
// shadows, so no shadow is painted on by hand and none has to be drawn again.
import * as THREE from 'three';
import { rng } from '../rooms/kit.ts';
import { TEAMS } from '../../../shared/studio.ts';
import { DESKS } from './people.ts';

export const FLOORS = TEAMS.length;
/** From floor to floor, in meters. The model stands on y = 0; the first team is at the top. */
export const H = 3;
export const TOP = FLOORS * H;
export const levelOf = (floor: number) => FLOORS - 1 - floor;
/** The room: from the back wall to where it is cut open. */
export const X = 7.4, BACK = -2.3, FRONT = 1.9;
/** The middle of each desk, from left to right. */
export const PITCH = 2.55;
export const DESK_X = Array.from({ length: DESKS }, (_, i) => -2.95 + i * PITCH);
/** Where somebody sits behind it, and where the light over it hangs. */
export const SEAT = { x: -.46, y: .6, z: -.36 };
export const LAMP = { x: .36, y: 2.2, z: .3 };
export const SCREEN = { x: .66, y: 1.27, z: .3, w: .94, h: .56, turn: -.42 };

/** The board with the name on the roof: where it begins, and how high it is. */
export const SIGN = { x: -X + .7, y: .62, z: .9, h: 1.24 };

/** How a surface takes the light (light.ts goes by the same numbers). */
export const FINISH = { room: 0, satin: 1, planks: 2, panels: 3, shell: 4, lamp: 5, led: 6, dusk: 7, side: 8, robot: 9, sign: 10, bulb: 11, slab: 12 } as const;
type Finish = (typeof FINISH)[keyof typeof FINISH];

/** What is solid, in cells of 15 cm: how full each one is. */
export const SOLID = { low: new THREE.Vector3(-8.4, -.9, -3), cell: .15, size: [112, 152, 40] as const };

export class Shape {
  private pos: number[] = [];
  private nrm: number[] = [];
  private tint: number[] = [];
  private idx: number[] = [];
  readonly solid = new Uint8Array(SOLID.size[0] * SOLID.size[1] * SOLID.size[2]);
  /** Where the next things are put, and the floor they belong to, from the ground up (the seventh is the roof, and what the house stands on). */
  y = 0;
  level = 0;

  private vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, color: number, finish: Finish) {
    this.pos.push(x, y, z);
    this.nrm.push(nx * 127, ny * 127, nz * 127, this.level);
    this.tint.push((color >> 16) & 255, (color >> 8) & 255, color & 255, finish);
    return this.pos.length / 3 - 1;
  }
  /** A box with its edges rounded off a little, standing on `y`: center x and z, then its width, height and depth. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, color: number, o: { finish?: Finish; round?: number; turn?: number; solid?: boolean } = {}) {
    const { finish = FINISH.room, turn = 0 } = o, r = Math.min(o.round ?? .02, w / 2.01, h / 2.01, d / 2.01);
    const c = Math.cos(turn), s = Math.sin(turn), cy = this.y + y + h / 2, base: number[] = [];
    const put = (lx: number, ly: number, lz: number, nx: number, ny: number, nz: number) =>
      this.vertex(x + lx * c + lz * s, cy + ly, z - lx * s + lz * c, nx * c + nz * s, ny, -nx * s + nz * c, color, finish);
    // Three corners' worth of points at each corner, one for each side that meets there. What lies between them is the round edge.
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      base.push(put(sx * w / 2, sy * (h / 2 - r), sz * (d / 2 - r), sx, 0, 0));
      put(sx * (w / 2 - r), sy * h / 2, sz * (d / 2 - r), 0, sy, 0);
      put(sx * (w / 2 - r), sy * (h / 2 - r), sz * d / 2, 0, 0, sz);
    }
    const at = (sx: number, sy: number, sz: number, side: number) => base[(sx > 0 ? 4 : 0) + (sy > 0 ? 2 : 0) + (sz > 0 ? 1 : 0)] + side;
    const quad = (a: number, b: number, e: number, f: number, out: boolean) => { if (out) this.idx.push(a, b, e, a, e, f); else this.idx.push(a, e, b, a, f, e); };
    for (const q of [-1, 1]) {
      quad(at(q, -1, -1, 0), at(q, 1, -1, 0), at(q, 1, 1, 0), at(q, -1, 1, 0), q > 0);
      quad(at(-1, q, -1, 1), at(-1, q, 1, 1), at(1, q, 1, 1), at(1, q, -1, 1), q > 0);
      quad(at(-1, -1, q, 2), at(1, -1, q, 2), at(1, 1, q, 2), at(-1, 1, q, 2), q > 0);
    }
    if (r > .001) {
      for (const a of [-1, 1]) for (const b of [-1, 1]) {
        quad(at(a, b, -1, 0), at(a, b, 1, 0), at(a, b, 1, 1), at(a, b, -1, 1), a * b < 0);
        quad(at(a, -1, b, 0), at(a, 1, b, 0), at(a, 1, b, 2), at(a, -1, b, 2), a * b > 0);
        quad(at(-1, a, b, 1), at(1, a, b, 1), at(1, a, b, 2), at(-1, a, b, 2), a * b < 0);
        for (const e of [-1, 1]) { const t = [at(a, b, e, 0), at(a, b, e, 1), at(a, b, e, 2)]; if (a * b * e > 0) this.idx.push(t[0], t[1], t[2]); else this.idx.push(t[0], t[2], t[1]); }
      }
    }
    if (o.solid !== false && finish !== FINISH.led) {
      // (One that is turned counts as the box around it, a little smaller.)
      const hw = (Math.abs(w * c) + Math.abs(d * s)) / 2, hd = (Math.abs(w * s) + Math.abs(d * c)) / 2;
      this.fill(x - hw, cy - h / 2, z - hd, x + hw, cy + h / 2, z + hd);
    }
  }
  /** Any other shape (a ball, a pot, a disc), where `m` puts it. */
  add(g: THREE.BufferGeometry, x: number, y: number, z: number, color: number, o: { finish?: Finish; scale?: [number, number, number]; tilt?: [number, number, number]; solid?: number } = {}) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, this.y + y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.tilt ?? [0, 0, 0]))), new THREE.Vector3(...(o.scale ?? [1, 1, 1])));
    const turn = new THREE.Matrix3().getNormalMatrix(m), p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3(), u = new THREE.Vector3(), first = this.pos.length / 3;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m); u.fromBufferAttribute(n, i).applyMatrix3(turn).normalize();
      this.vertex(v.x, v.y, v.z, u.x, u.y, u.z, color, o.finish ?? FINISH.room);
    }
    for (let i = 0; i < g.index!.count; i++) this.idx.push(first + g.index!.getX(i));
    if (o.solid) this.fill(x - o.solid, this.y + y - o.solid, z - o.solid, x + o.solid, this.y + y + o.solid, z + o.solid, .55);
  }
  /** How much of each cell the box takes up. */
  private fill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, full = 1) {
    const { low, cell, size: [nx, ny, nz] } = SOLID;
    const span = (a: number, b: number, l: number, n: number) => [Math.max(0, Math.floor((a - l) / cell)), Math.min(n - 1, Math.floor((b - l) / cell - 1e-6))];
    const part = (i: number, a: number, b: number, l: number) => Math.max(0, Math.min(b, l + (i + 1) * cell) - Math.max(a, l + i * cell)) / cell;
    const [ax, bx] = span(x0, x1, low.x, nx), [ay, by] = span(y0, y1, low.y, ny), [az, bz] = span(z0, z1, low.z, nz);
    for (let k = az; k <= bz; k++) for (let j = ay; j <= by; j++) {
      const share = part(k, z0, z1, low.z) * part(j, y0, y1, low.y) * 255 * full, row = (k * ny + j) * nx;
      for (let i = ax; i <= bx; i++) this.solid[row + i] = Math.min(255, this.solid[row + i] + share * part(i, x0, x1, low.x));
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    const four = new THREE.InterleavedBuffer(new Int8Array(this.nrm), 4);
    g.setAttribute('normal', new THREE.InterleavedBufferAttribute(four, 3, 0, true));
    g.setAttribute('level', new THREE.InterleavedBufferAttribute(four, 1, 3, false));
    g.setAttribute('tint', new THREE.BufferAttribute(new Uint8Array(this.tint), 4, false));
    g.setIndex(new THREE.Uint32BufferAttribute(this.idx, 1));
    return g;
  }
  volume() {
    const t = new THREE.Data3DTexture(this.solid, ...SOLID.size);
    t.format = THREE.RedFormat;
    t.unpackAlignment = 1;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
    return t;
  }
}

const WHITE = 0xf6f3ed, INK = 0x2b2d31, OAK = 0xc9ac86, WALL = 0xd1b694, STEEL = 0x9a9ea3, SEATS = 0xb9b0a2;

/** The whole building in one mesh. `color`: the business's own, for the small things that are its own. `board`: how wide its sign is. */
export function building(color: number, board: number) {
  const s = new Shape(), { shell, slab, planks, panels, side, dusk, satin } = FINISH;
  const ball = new THREE.IcosahedronGeometry(1, 2), pot = new THREE.CylinderGeometry(1, .8, 1, 20), disc = new THREE.CylinderGeometry(1, 1, 1, 24);
  // An icosahedron has no index of its own.
  ball.setIndex(Array.from({ length: ball.attributes.position.count }, (_, i) => i));
  const kit: Kit = { s, color, ball, pot, disc };

  for (let level = 0; level < FLOORS; level++) {
    s.level = level; s.y = level * H;
    // The slab, the floor on it, the back wall and the two at the sides.
    s.box(0, -.22, (BACK + FRONT) / 2 - .02, X * 2 + .56, .22, FRONT - BACK + .36, 0xffffff, { finish: slab, round: .03 });
    s.box(0, -.008, (BACK + FRONT) / 2, X * 2, .012, FRONT - BACK, OAK, { finish: planks, round: 0, solid: false });
    s.box(0, 0, BACK - .1, X * 2, H - .22, .2, WALL, { finish: panels, round: 0 });
    s.box(-X - .1, 0, (BACK + FRONT) / 2 - .02, .2, H - .22, FRONT - BACK, 0xffffff, { finish: shell, round: .01 });
    s.box(-X + .006, 0, (BACK + FRONT) / 2 - .02, .012, H - .22, FRONT - BACK - .02, 0xf3ece0, { round: 0, solid: false });
    // The side that is seen from outside: a wall with a wide window in it.
    s.box(X + .1, 0, (BACK + FRONT) / 2 - .02, .2, .7, FRONT - BACK, 0xffffff, { finish: shell, round: .01 });
    s.box(X + .1, 2.3, (BACK + FRONT) / 2 - .02, .2, H - .22 - 2.3, FRONT - BACK, 0xffffff, { finish: shell, round: .01 });
    for (const [z, d] of [[FRONT - .2, .4], [BACK + .22, .48], [-.18, .09]]) s.box(X + .1, .7, z, .2, 1.6, d, 0xffffff, { finish: shell, round: .01 });
    s.box(X + .1, .7, (BACK + FRONT) / 2, .05, 1.6, 3.4, 0xffffff, { finish: side, round: 0 });
    // Between the desks it is evening outside.
    for (const x of DESK_X) {
      s.box(x + .62, .92, BACK + .02, 1.3, 1.5, .04, INK, { round: .01, solid: false });
      s.box(x + .62, .98, BACK + .035, 1.18, 1.38, .03, 0xffffff, { finish: dusk, round: 0, solid: false });
      s.box(x + .62, .98, BACK + .05, .035, 1.38, .03, INK, { round: 0, solid: false });
    }
    // The door they come in by.
    s.box(-X + .03, 0, -1.25, .05, 2.12, 1, 0x7a5538, { round: .01, solid: false });
    s.box(-X + .07, 1.0, -.86, .05, .05, .16, STEEL, { finish: satin, solid: false });
    for (const x of DESK_X) desk(kit, x);
    plant(kit, X - .72, 1.05, 1 + ((level * 7) % 3) * .08, level);
    OWN[FLOORS - 1 - level](kit);
  }
  roof(kit, board);
  s.y = 0;
  // What it stands on.
  s.box(0, -.4, .05, X * 2 + 2, .18, FRONT - BACK + 2.1, 0xf1efea, { finish: shell, round: .05 });
  s.box(-X + 1.35, -.22, FRONT + .62, 1.9, .03, .66, color, { finish: shell, round: .01, solid: false });
  for (const g of [ball, pot, disc]) g.dispose();
  return s;
}

interface Kit { s: Shape; color: number; ball: THREE.BufferGeometry; pot: THREE.BufferGeometry; disc: THREE.BufferGeometry }

function desk({ s, color, pot, disc, ball }: Kit, x: number) {
  const { satin, lamp } = FINISH, z = .52;
  s.box(x, .75, z, 2.14, .07, .86, WHITE, { finish: satin, round: .025 });
  for (const q of [-1, 1]) {
    for (const deep of [-1, 1]) s.box(x + q * .95, .03, z + deep * .3, .05, .72, .05, WHITE, { round: .01 });
    s.box(x + q * .95, 0, z, .07, .035, .8, WHITE, { round: .01, solid: false });
  }
  s.box(x, .66, z - .3, 1.85, .09, .04, WHITE, { round: .01, solid: false });
  // The screen's foot, the keys, a cup.
  s.box(x + SCREEN.x, .82, z - .16, .3, .018, .2, INK, { finish: satin, round: .008, solid: false });
  s.box(x + SCREEN.x, .83, z - .2, .045, .2, .03, INK, { finish: satin, round: .008, solid: false });
  s.box(x - .36, .82, z - .26, .62, .022, .2, 0x4a4d52, { finish: satin, round: .01, solid: false });
  s.add(pot, x - .88, .885, z + .12, color, { finish: satin, scale: [.062, .13, .062] });
  // The chair.
  s.box(x + SEAT.x, .46, SEAT.z - .02, .66, .12, .62, SEATS, { round: .05 });
  s.box(x + SEAT.x, .62, SEAT.z - .38, .62, .66, .1, SEATS, { round: .045 });
  s.box(x + SEAT.x, .1, SEAT.z, .07, .38, .07, STEEL, { finish: satin, solid: false });
  s.add(disc, x + SEAT.x, .05, SEAT.z, STEEL, { finish: satin, scale: [.3, .04, .3] });
  // The light over it.
  s.add(ball, x + LAMP.x, LAMP.y, LAMP.z, 0xffffff, { finish: lamp, scale: [.17, .17, .17] });
  s.add(disc, x + LAMP.x, LAMP.y + .175, LAMP.z, INK, { finish: satin, scale: [.05, .05, .05] });
  s.box(x + LAMP.x, LAMP.y + .18, LAMP.z, .016, H - .22 - LAMP.y - .18, .016, INK, { round: 0, solid: false });
}

const GREENS = [0x3f6b45, 0x4f7d4c, 0x5d8d55];
function plant({ s, pot, ball }: Kit, x: number, z: number, size = 1, seed = 1) {
  const r = rng(seed * 97 + 11);
  s.add(pot, x, .24 * size, z, WHITE, { scale: [.25 * size, .48 * size, .25 * size], solid: .22 * size });
  s.box(x, .4 * size, z, .05, .7 * size, .05, 0x6b5138, { round: .01, solid: false });
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4, k = (.2 + r() * .1) * size, up = (.82 + i * .1) * size;
    s.add(ball, x + Math.cos(a) * .2 * size * (1 - i * .09), up, z + Math.sin(a) * .2 * size * (1 - i * .09), GREENS[i % 3], { scale: [k, k * 1.05, k], solid: i % 3 ? 0 : k * .8 });
  }
}

/** What each team has beside its desks, in the order of the floors from the top. All of it is at the left, between x = -7.4 and -4.3. */
const OWN: ((kit: Kit) => void)[] = [
  // Product: a wall of notes, and a model of what comes next on a table.
  ({ s, color, disc }) => {
    const r = rng(5), notes = [0xf2cf63, 0xffffff, 0xe88f6a, 0x8fbfa8, 0xf2cf63, 0x9db9d8];
    s.box(-5.75, .82, BACK + .04, 2.7, 1.32, .06, 0xd8cfbd, { round: .02, solid: false });
    for (let i = 0; i < 15; i++) s.box(-6.82 + (i % 6) * .43 + r() * .05, 1.02 + Math.floor(i / 6) * .38 + r() * .05, BACK + .075, .27, .27, .02, i === 8 ? color : notes[Math.floor(r() * 6)], { round: .005, solid: false });
    s.add(disc, -5.7, .7, -.3, WHITE, { finish: FINISH.satin, scale: [.62, .05, .62], solid: .2 });
    s.add(disc, -5.7, .35, -.3, INK, { scale: [.06, .68, .06] });
    s.add(disc, -5.7, .03, -.3, INK, { scale: [.36, .04, .36] });
    s.box(-5.84, .725, -.34, .3, .34, .3, 0xe88f6a, { round: .03 });
    s.box(-5.5, .725, -.2, .26, .2, .26, 0x9db9d8, { round: .03 });
    s.box(-5.84, 1.065, -.34, .16, .16, .16, 0xf2cf63, { round: .02 });
    stool(s, -6.62, .55); stool(s, -4.82, .72);
  },
  // Engineering: two racks of servers.
  ({ s }) => {
    for (const x of [-6.45, -5.5]) {
      s.box(x, 0, -1.72, .84, 1.86, .86, 0x2c3036, { finish: FINISH.satin, round: .03 });
      for (let j = 0; j < 7; j++) {
        s.box(x, .2 + j * .23, -1.285, .72, .17, .02, 0x434951, { round: .005, solid: false });
        for (let i = 0; i < 4; i++) s.box(x - .27 + i * .085, .265 + j * .23, -1.272, .04, .04, .02, (i * 5 + j * 3 + (x > -6 ? 1 : 0)) % 7 === 0 ? 0xf0b35c : 0x63d49a, { finish: FINISH.led, round: 0, solid: false });
      }
    }
    s.box(-5.95, 0, .35, 1.5, .4, .62, 0x8a6a49, { round: .03 });
    s.box(-6.3, .4, .35, .5, .3, .36, 0x434951, { finish: FINISH.satin, round: .03 });
    s.box(-5.6, .4, .32, .44, .07, .3, WHITE, { round: .01, solid: false });
    s.box(-5.58, .47, .33, .4, .06, .28, 0xc7683f, { round: .01, solid: false });
  },
  // Sales: a sofa for whoever comes in.
  ({ s, color, disc, ball }) => {
    s.box(-5.72, .14, -1.42, 2.36, .34, .98, color, { round: .07 });
    s.box(-5.72, .3, -1.8, 2.36, .72, .3, color, { round: .09 });
    for (const q of [-1, 1]) s.box(-5.72 + q * 1.12, .14, -1.42, .24, .58, .98, color, { round: .08 });
    for (const q of [-1, 1]) s.box(-5.72 + q * .5, .46, -1.34, .96, .14, .78, color, { round: .06, solid: false });
    s.box(-6.25, .58, -1.5, .42, .42, .16, WHITE, { round: .07, turn: .2, solid: false });
    s.add(disc, -5.6, .42, .1, WHITE, { finish: FINISH.satin, scale: [.55, .05, .55], solid: .16 });
    s.add(disc, -5.6, .2, .1, INK, { scale: [.05, .4, .05] });
    s.add(disc, -5.6, .02, .1, INK, { scale: [.3, .035, .3] });
    s.box(-5.72, .445, .06, .36, .035, .26, 0x9db9d8, { round: .005, turn: .3, solid: false });
    s.add(disc, -7.02, .02, -1.5, INK, { scale: [.2, .04, .2] });
    s.box(-7.02, .02, -1.5, .035, 1.5, .035, INK, { round: .01, solid: false });
    s.add(ball, -7.02, 1.62, -1.5, 0xffffff, { finish: FINISH.bulb, scale: [.17, .17, .17] });
    picture(s, -5.7, 1.25, 1.5, .62, [[0, 0, 1.5, .62, 0xdfe7ea], [-.42, .06, .44, .3, 0x7fa3a1], [.2, -.05, .5, .34, 0x7fa3a1], [.56, .14, .2, .16, 0xe88f6a]]);
  },
  // Marketing: posters, and a camera on its legs.
  ({ s, color, disc }) => {
    picture(s, -6.62, .72, .92, 1.24, [[0, 0, .92, 1.24, color], [0, -.3, .5, .2, WHITE], [0, .22, .5, .5, WHITE]]);
    picture(s, -5.56, .72, .92, 1.24, [[0, 0, .92, 1.24, 0xf2cf63], [-.14, .06, .3, .86, INK], [.2, -.18, .26, .38, 0xe5684a]]);
    picture(s, -4.62, .92, .72, .96, [[0, 0, .72, .96, WHITE], [0, .1, .44, .44, 0x2f6f73], [0, -.3, .44, .08, INK]]);
    for (const a of [0, 2.1, 4.2]) s.add(disc, -5.9 + Math.cos(a) * .22, .56, .1 + Math.sin(a) * .22, INK, { scale: [.022, 1.16, .022], tilt: [Math.sin(a) * -.36, 0, Math.cos(a) * .36] });
    s.box(-5.9, 1.12, .1, .46, .32, .3, 0x3a3d42, { finish: FINISH.satin, round: .05, turn: .5 });
    s.add(disc, -5.78, 1.28, .32, INK, { finish: FINISH.satin, scale: [.13, .26, .13], tilt: [Math.PI / 2, 0, -.5] });
    s.box(-4.95, 0, -.95, .7, .46, .5, WHITE, { round: .03 });
    s.box(-4.95, .46, -.95, .42, .28, .3, color, { round: .03 });
  },
  // Finance: the safe and the files.
  ({ s, color, disc }) => {
    s.box(-6.35, .06, -1.55, 1.3, 1.4, 1.1, 0x4c535b, { finish: FINISH.satin, round: .06 });
    s.box(-6.35, .18, -.985, 1.06, 1.16, .05, 0x5c646d, { finish: FINISH.satin, round: .03, solid: false });
    s.add(disc, -6.2, .78, -.93, STEEL, { finish: FINISH.satin, scale: [.2, .07, .2], tilt: [Math.PI / 2, 0, 0] });
    for (const a of [0, 1.05, 2.1]) s.add(disc, -6.2, .78, -.88, STEEL, { finish: FINISH.satin, scale: [.022, .56, .022], tilt: [0, 0, a] });
    s.box(-6.72, .6, -.93, .06, .36, .07, STEEL, { finish: FINISH.satin, solid: false });
    for (let j = 0; j < 3; j++) {
      s.box(-4.98, .04 + j * .44, -1.6, .86, .42, .96, WHITE, { finish: FINISH.satin, round: .02 });
      s.box(-4.98, .24 + j * .44, -1.1, .3, .04, .05, STEEL, { finish: FINISH.satin, round: .01, solid: false });
    }
    const binders = [color, 0x3c5a63, 0xc7683f, 0x3c5a63, color, 0xd9c08c];
    binders.forEach((c, i) => s.box(-5.32 + i * .13, 1.36, -1.62, .11, .4 - (i % 3) * .03, .34, c, { round: .01, solid: false }));
  },
  // Support: a place to sit and talk, and the sign for it.
  ({ s, color, disc }) => {
    s.box(-5.6, 1.02, BACK + .1, 1.7, .86, .14, WHITE, { round: .13, solid: false });
    s.box(-6.02, .9, BACK + .1, .26, .26, .12, WHITE, { round: .03, solid: false });
    for (const q of [-1, 0, 1]) s.add(disc, -5.6 + q * .4, 1.45, BACK + .18, color, { scale: [.1, .05, .1], tilt: [Math.PI / 2, 0, 0] });
    armchair(s, -6.55, -.55, .5, 0x6f8f86); armchair(s, -4.85, -.75, -.5, 0xc98f5b);
    s.add(disc, -5.7, .46, -.35, WHITE, { finish: FINISH.satin, scale: [.36, .04, .36], solid: .12 });
    s.add(disc, -5.7, .22, -.35, INK, { scale: [.045, .44, .045] });
    s.add(disc, -5.7, .02, -.35, INK, { scale: [.24, .035, .24] });
    s.box(-5.72, .48, -.33, .2, .13, .16, INK, { finish: FINISH.satin, round: .03, solid: false });
  },
  // Operations: what comes in and goes out.
  ({ s, color }) => {
    const boxes = [0xc79a66, 0xb98a56, 0xd3ab79];
    for (let j = 0; j < 4; j++) s.box(-5.85, .06 + j * .56, -1.75, 2.5, .05, .8, STEEL, { round: .01 });
    for (const x of [-7.06, -4.64]) for (const z of [-2.1, -1.4]) s.box(x, 0, z, .06, 1.78, .06, INK, { round: .01, solid: false });
    const r = rng(23);
    for (let j = 0; j < 3; j++) for (let i = 0, x = -6.86; i < 4 && x < -5; i++) {
      const w = .34 + r() * .22, h = .24 + r() * .2;
      s.box(x + w / 2, .11 + j * .56, -1.66, w, h, .5, r() < .16 ? color : boxes[Math.floor(r() * 3)], { round: .015 });
      x += w + .06 + r() * .05;
    }
    s.box(-6.35, 0, .1, .72, .56, .6, boxes[0], { round: .02 });
    s.box(-6.35, .56, .1, .1, .008, .6, 0xe7d3ae, { round: 0, solid: false });
    s.box(-5.5, 0, .32, .56, .4, .5, boxes[2], { round: .02, turn: .3 });
    s.box(-6.32, .565, .08, .44, .32, .4, boxes[1], { round: .02, turn: -.2 });
  },
];

/** A picture in a thin frame: rectangles of color, from the back to the front, around the middle of it. */
function picture(s: Shape, x: number, y: number, w: number, h: number, parts: [x: number, y: number, w: number, h: number, color: number][]) {
  s.box(x, y - .035, BACK + .03, w + .07, h + .07, .05, INK, { round: .01, solid: false });
  parts.forEach(([px, py, pw, ph, c], i) => s.box(x + px, y + h / 2 + py - ph / 2, BACK + .05 + i * .006, pw, ph, .02, c, { round: 0, solid: false }));
}
function stool(s: Shape, x: number, z: number) {
  s.box(x, .4, z, .4, .08, .4, OAK, { finish: FINISH.satin, round: .035 });
  for (const a of [-1, 1]) for (const b of [-1, 1]) s.box(x + a * .14, 0, z + b * .14, .035, .4, .035, INK, { round: .005, solid: false });
}
function armchair(s: Shape, x: number, z: number, turn: number, color: number) {
  const c = Math.cos(turn), n = Math.sin(turn), at = (lx: number, lz: number): [number, number] => [x + lx * c + lz * n, z - lx * n + lz * c];
  const part = (lx: number, y: number, lz: number, w: number, h: number, d: number, round: number) => { const [px, pz] = at(lx, lz); s.box(px, y, pz, w, h, d, color, { round, turn }); };
  part(0, .14, 0, .86, .32, .8, .08); part(0, .3, -.32, .86, .62, .22, .09);
  part(-.36, .2, 0, .18, .42, .8, .08); part(.36, .2, 0, .18, .42, .8, .08);
}

/** The roof: its edge in the color of the business, the board for its name (the letters: building.ts), and what stands on every roof. */
function roof(kit: Kit, board: number) {
  const { s, color } = kit, { shell } = FINISH, mid = (BACK + FRONT) / 2 - .02, deep = FRONT - BACK + .36, wide = X * 2 + .56;
  s.level = FLOORS; s.y = TOP;
  s.box(0, -.22, mid, wide, .22, deep, 0xffffff, { finish: FINISH.slab, round: .03 });
  for (const [x, z, w, d] of [[0, mid + deep / 2 - .08, wide, .16], [0, mid - deep / 2 + .08, wide, .16], [-wide / 2 + .08, mid, .16, deep], [wide / 2 - .08, mid, .16, deep]]) {
    s.box(x, 0, z, w, .26, d, 0xffffff, { finish: shell, round: .02 });
    s.box(x, .26, z, w + .03, .09, d + .03, color, { finish: shell, round: .02 });
  }
  s.box(SIGN.x + board / 2, SIGN.y, SIGN.z, board, SIGN.h, .14, color, { finish: FINISH.sign, round: .05 });
  for (const q of [.16, .84]) {
    s.box(SIGN.x + board * q, 0, SIGN.z - .02, .08, SIGN.y + .1, .08, INK, { finish: shell, round: .01 });
    s.box(SIGN.x + board * q, 0, SIGN.z - .7, .06, SIGN.y + .5, .06, INK, { finish: shell, round: .01, solid: false });
  }
  s.box(4.9, 0, -.6, 1.7, .72, 1.2, 0xe4e2dc, { finish: shell, round: .04 });
  for (let i = 0; i < 5; i++) s.box(4.9, .14 + i * .11, .005, 1.4, .05, .03, 0xb9b7b0, { finish: shell, round: 0, solid: false });
  s.box(6.45, 0, -.9, .8, .46, .8, 0xd9d7d0, { finish: shell, round: .04 });
}
