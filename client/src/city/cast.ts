// Who works in the city. Every AI is somebody of its own, told apart by its outline from the other end of a street and by its
// colors from high above: Claude a small sun of clay, ChatGPT a woven ring around a dark glass, Gemini a star of many colors with
// its twin beside it, Grok a black planet in its ring, a model on your own computer a llama, and whoever belongs to none of them
// an old computer in a color of its own. In here is what they are made of. How they stand, walk and look is the same for all
// of them (bot.ts), and what is in their faces is in face.ts.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { weld } from '../weld.ts';
import type { BotFamily } from './bot.ts';
import type { FaceLook } from './face.ts';

/** What a part is fixed to. `spring`: at the head, and swinging a little after it. */
export type Joint = 'torso' | 'head' | 'spring' | 'upper' | 'fore' | 'hand' | 'thigh' | 'shin' | 'foot';
type Three = [number, number, number];

/** One character. Everything is measured in meters from its hips, facing +Z. */
export interface Figure {
  /** One shape for each joint, with its colors on its corners. Shared by all who look like this. */
  parts: Partial<Record<Joint, THREE.BufferGeometry>>;
  /** Wool, and not something polished. */
  wool: boolean;
  /** How high the hips are, and how far each leg is from the middle. */
  hip: number; leg: number;
  /** Where an arm begins, how long each half of it is, and how far it is held off the body when it hangs. */
  shoulder: { x: number; y: number }; arm: number; hang: number;
  /** The middle of the head, which it turns on, and from there the point that `spring` turns on and how much of the swing it takes. */
  neck: number; spring: Three; sway: number;
  /** The face, to be drawn on: a piece of the front of the head. */
  face: THREE.BufferGeometry; looks: FaceLook;
  /** The small light on the chest that says how the work stands. */
  light: Three;
  /** The hand that waves when both are free (1 its left, -1 its right), and how far up its arm goes, past the head. */
  waves: 1 | -1; high: number;
}

const TAU = Math.PI * 2, UP = new THREE.Vector3(0, 1, 0);
type Paint = number | ((x: number, y: number, z: number, c: THREE.Color) => void);

/** Puts a character together, joint by joint. */
class Clay {
  private made = new Map<Joint, THREE.BufferGeometry[]>();
  /** Adds a shape in a color (or in one for each point of it, by where that is in the shape itself). `buried`: what of it nobody sees is left out. */
  add(joint: Joint, shape: THREE.BufferGeometry, paint: Paint, at: Three = [0, 0, 0], turn: Three | THREE.Quaternion = [0, 0, 0], size: number | Three = 1, buried?: (x: number, y: number, z: number) => boolean) {
    const { position, normal } = shape.attributes, n = position.count, g = new THREE.BufferGeometry(), dye = new Float32Array(n * 3), c = new THREE.Color();
    if (typeof paint === 'number') c.set(paint);
    for (let i = 0; i < n; i++) { if (typeof paint !== 'number') paint(position.getX(i), position.getY(i), position.getZ(i), c); c.toArray(dye, i * 3); }
    g.setAttribute('position', position.clone()).setAttribute('normal', normal.clone()).setAttribute('color', new THREE.BufferAttribute(dye, 3));
    g.setIndex(shape.index ? Array.from(shape.index.array) : Array.from({ length: n }, (_, i) => i));
    const how = Array.isArray(turn) ? new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)) : turn;
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...at), how, typeof size === 'number' ? new THREE.Vector3(size, size, size) : new THREE.Vector3(...size)));
    if (buried) {
      const p = g.attributes.position, under = Array.from({ length: n }, (_, i) => buried(p.getX(i), p.getY(i), p.getZ(i))), all = g.index!.array, left: number[] = [];
      for (let i = 0; i < all.length; i += 3) if (![0, 1, 2].every((k) => under[all[i + k]])) left.push(all[i], all[i + 1], all[i + 2]);
      g.setIndex(left);
    }
    this.made.set(joint, [...this.made.get(joint) ?? [], g]);
    return this;
  }
  /** Two-part arms and legs that bend smoothly: each half is round about the joints at its ends. */
  limbs(o: { arm: number; armR: number; sleeve?: number; hand: number; handG?: THREE.BufferGeometry; leg: number; legR: number; foot: number; footG?: THREE.BufferGeometry; long: number; half: number }) {
    this.add('upper', rod(o.armR, o.long), o.arm).add('fore', rod(o.armR * (o.sleeve == null ? 1 : 1.14), o.long), o.sleeve ?? o.arm).add('hand', o.handG ?? ball(0.066, 14), o.hand);
    return this.add('thigh', rod(o.legR, o.half), o.leg).add('shin', rod(o.legR * 0.97, o.half), o.leg).add('foot', o.footG ?? slab(0.14, 0.09, 0.24, 0.042).translate(0, -0.035, 0.045), o.foot);
  }
  parts(): Figure['parts'] { return Object.fromEntries([...this.made].map(([joint, all]) => [joint, weld(joined(all))])); }
}
function joined(all: THREE.BufferGeometry[]) {
  const g = new THREE.BufferGeometry(), index: number[] = [];
  let at = 0;
  for (const a of all) { for (const i of a.index!.array) index.push(at + i); at += a.attributes.position.count; }
  for (const name of ['position', 'normal', 'color']) {
    const to = new Float32Array(at * 3);
    let from = 0;
    for (const a of all) { to.set(a.attributes[name].array as Float32Array, from); from += a.attributes[name].array.length; }
    g.setAttribute(name, new THREE.BufferAttribute(to, 3));
  }
  return g.setIndex(index);
}

// ---------- shapes, with no more corners than can be seen ----------

const ball = (r: number, around = 20) => new THREE.SphereGeometry(r, around, Math.round(around * 0.7));
/** One tuft of wool. */
const tuft = (r: number) => new THREE.IcosahedronGeometry(r, 1);
const rod = (r: number, long: number) => new THREE.CapsuleGeometry(r, long, 4, 12).translate(0, -long / 2, 0);
const slab = (w: number, h: number, d: number, r: number, fine = 2) => new RoundedBoxGeometry(w, h, d, fine, r);
/** Turned on a lathe: how wide it is, at which height, from the bottom up. */
function turned(line: [number, number][], steps = 14, around = 24) {
  const curve = new THREE.SplineCurve(line.map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.LatheGeometry(curve.getPoints(steps).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y)), around);
}

/** A closed line. `sides`: it has that many alike, the first of which begins at the point `from`. */
interface Outline { at: THREE.Vector2[]; sides: number; from: number }
/** How far a point is from the line around it. Between two sides that are as near it is a little less, so that no edge shows there. */
function inside({ at, sides, from }: Outline, x: number, y: number) {
  const n = at.length, near = Array(sides).fill(Infinity) as number[];
  for (let i = 0; i < n; i++) {
    const a = at[(from + i) % n], b = at[(from + i + 1) % n], dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1))), side = Math.floor(i / n * sides);
    near[side] = Math.min(near[side], Math.hypot(a.x + dx * t - x, a.y + dy * t - y));
  }
  return Math.min(...near) < 1e-6 ? 0 : near.reduce((sum, d) => sum + d ** -3, 0) ** (-1 / 3);
}
/** Half the thickness of a cushion at a point: `deep` in the middle, and round toward its seam, `soft` wide. */
const puff = (line: Outline, deep: number, soft: number) => (x: number, y: number) => { const k = 1 - Math.min(1, inside(line, x, y) / soft); return deep * Math.sqrt(1 - k * k); };
/** A closed line blown up like a cushion. All of the line has to be in sight from its middle. */
function cushion(line: Outline, deep: number, soft: number, rings = 8) {
  const n = line.at.length, high = puff(line, deep, soft), at: number[] = [0, 0, deep], index: number[] = [], ring = (r: number) => 1 + (r - 1) * n;
  for (let r = 1; r < 2 * rings; r++) {
    const seam = rings - Math.abs(rings - r), t = Math.sin((seam / rings) * Math.PI / 2);
    for (const p of line.at) at.push(p.x * t, p.y * t, r === rings ? 0 : Math.sign(rings - r) * high(p.x * t, p.y * t));
  }
  at.push(0, 0, -deep);
  const end = at.length / 3 - 1;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    index.push(0, ring(1) + i, ring(1) + j, end, ring(2 * rings - 1) + j, ring(2 * rings - 1) + i);
    for (let r = 1; r < 2 * rings - 1; r++) { const a = ring(r), b = ring(r + 1); index.push(a + i, b + i, b + j, a + i, b + j, a + j); }
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3)).setIndex(index);
  g.computeVertexNormals();
  return g;
}
/** A star of four points, `R` from its middle to each, with sides that curve in, and every point rounded off. */
function fourPoints(R: number, round: number, side = 11, cap = 6): Outline {
  const LEAN = 0.76, r = R - round, line: THREE.Vector2[] = [], corner = new THREE.Vector2();
  for (let q = 0; q < 4; q++) {
    const put = (x: number, y: number) => line.push(new THREE.Vector2(x, y).rotateAround(corner, q * Math.PI / 2));
    for (let i = 0; i <= cap; i++) { const a = (i / cap - 0.5) * Math.PI; put(r + Math.cos(a) * round, Math.sin(a) * round); }
    for (let i = 1; i < side; i++) {
      const t = (i / side) * Math.PI / 2, x = Math.cos(t) ** (2 / LEAN), y = Math.sin(t) ** (2 / LEAN), nx = x ** (LEAN - 1), ny = y ** (LEAN - 1), l = Math.hypot(nx, ny);
      put(x * r + nx / l * round, y * r + ny / l * round);
    }
  }
  return { at: line, sides: 4, from: cap / 2 };
}
const mix = (c: THREE.Color, to: number, k: number) => c.lerp(blend.set(to), Math.max(0, Math.min(1, k))), blend = new THREE.Color();
/** The colors of Gemini's star, `R` from its middle to a point: blue, and from the left green, red and yellow come into it. */
const ofGemini = (R: number) => (x: number, y: number, _z: number, c: THREE.Color) => {
  const X = 12 + x / R * 11, Y = 12 - y / R * 11, along = (x1: number, y1: number, x2: number, y2: number) => { const dx = x2 - x1, dy = y2 - y1; return ((X - x1) * dx + (Y - y1) * dy) / (dx * dx + dy * dy); };
  mix(mix(mix(c.set(0x3186ff), 0x08b962, 1 - along(7, 15.5, 11, 12)), 0xf94543, 1 - along(8, 5.5, 11.5, 11)), 0xfabc12, 1 - along(3.5, 13.5, 17.5, 12) / 0.46);
};

/** A piece of the front of a head for the face to lie on, `w` by `h` around the height `y`: `front` says how far out the head is there. */
function patch(w: number, h: number, y: number, front: (x: number, y: number) => number) {
  const g = new THREE.PlaneGeometry(w, h, 12, 8), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i), p.getY(i) + y, front(p.getX(i), p.getY(i) + y) + 0.004);
  g.computeVertexNormals();
  return g;
}
/** The front of an egg around a point. */
const egg = ([rx, ry, rz]: Three, [cx, cy, cz]: Three) => (x: number, y: number) => cz + rz * Math.sqrt(Math.max(0, 1 - ((x - cx) / rx) ** 2 - ((y - cy) / ry) ** 2));

// ---------- the characters ----------

/** Of a leg, what is left under the hips for the foot. */
const SOLE = 0.08;
const half = (hip: number) => (hip - SOLE) / 2;

/** A small sun: a round body of clay, a cream face, and soft rays all about the back of its head. */
function claude(): Figure {
  const clay = 0xcb7355, light = 0xd97757, cream = 0xf5efe2, hip = 0.44, arm = 0.17, k = new Clay();
  k.limbs({ arm: clay, armR: 0.05, hand: cream, leg: clay, legR: 0.062, foot: 0x3d3929, long: arm, half: half(hip) });
  k.add('torso', turned([[0, -0.09], [0.13, -0.085], [0.215, 0], [0.232, 0.12], [0.2, 0.28], [0.14, 0.4], [0, 0.46]]).scale(1, 1, 0.9), clay);
  const cheeks: Three = [0.206, 0.194, 0.164], middle: Three = [0, -0.005, 0.055];
  const skull: Three = [0.235, 0.23, 0.202], into = ([rx, ry, rz]: Three, [cx, cy, cz]: Three) => (x: number, y: number, z: number) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 + ((z - cz) / rz) ** 2 < 0.97;
  k.add('head', ball(1, 32), clay, [0, 0, -0.02], [0, 0, 0], skull, into(cheeks, middle)).add('head', ball(1, 36), cream, middle, [0, 0, 0], cheeks, into(skull, [0, 0, -0.02]));
  k.add('torso', ball(1, 24), cream, [0, 0.115, 0.115], [0, 0, 0], [0.15, 0.165, 0.115], (_x, _y, z) => z < 0.14);
  const ray = turned([[0, 0], [0.052, 0.02], [0.05, 0.12], [0.036, 0.2], [0.018, 0.232], [0, 0.236]], 6, 8);
  const ring = (n: number, back: number, from: number, long: number, off: number) => {
    for (let i = 0; i < n; i++) {
      const a = (i + off) / n * TAU, d = new THREE.Vector3(Math.sin(a) * Math.cos(back), Math.cos(a) * Math.cos(back), -Math.sin(back));
      k.add('head', ray, i % 2 ? light : clay, [d.x * from, d.y * from, d.z * from * 0.86 - 0.02], new THREE.Quaternion().setFromUnitVectors(UP, d), [1, long * (i % 2 ? 0.86 : 1.08), 1]);
    }
  };
  ring(12, 0.08, 0.178, 0.8, 0); ring(10, 0.62, 0.175, 0.74, 0.5); ring(5, 1.12, 0.175, 0.7, 0.2);
  return {
    parts: k.parts(), wool: false, hip, leg: 0.1, shoulder: { x: 0.2, y: 0.3 }, arm, hang: 0.4, neck: 0.62, spring: [0, 0, 0], sway: 1, waves: -1, high: 2,
    face: patch(0.31, 0.194, -0.012, egg(cheeks, middle)), looks: { ink: '#3d3929', cheek: '#eeb297', eye: [7, 12], round: 1, gap: 24, mouth: 'always' }, light: [0, 0.115, 0.229],
  };
}

/** Six bars that go over and under each other, all around a dark glass. */
function openai(): Figure {
  const white = 0xffffff, black = 0x111113, hip = 0.52, arm = 0.19, k = new Clay();
  k.limbs({ arm: black, armR: 0.038, sleeve: white, hand: white, leg: black, legR: 0.044, foot: white, long: arm, half: half(hip) });
  k.add('torso', slab(0.36, 0.42, 0.25, 0.1, 5), white, [0, 0.18, 0]).add('torso', new THREE.CylinderGeometry(0.05, 0.06, 0.12, 16), black, [0, 0.42, 0]);
  const pane: Outline = { at: Array.from({ length: 24 }, (_, i) => new THREE.Vector2(0.222, 0).rotateAround(new THREE.Vector2(), i / 24 * TAU)), sides: 1, from: 0 };
  k.add('head', cushion(pane, 0.082, 0.035, 5), 0x0a0a0c);
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * TAU, turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, a + 0.24)).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.2, 0, 0)));
    k.add('head', new THREE.CapsuleGeometry(0.063, 0.215, 5, 14), white, [Math.cos(a) * 0.215 - Math.sin(a) * 0.028, Math.sin(a) * 0.215 + Math.cos(a) * 0.028, 0], turn, [1, 1, 1.35]);
  }
  return {
    parts: k.parts(), wool: false, hip, leg: 0.09, shoulder: { x: 0.225, y: 0.36 }, arm, hang: 0.09, neck: 0.7, spring: [0, 0, 0], sway: 1, waves: -1, high: 2,
    face: patch(0.27, 0.169, 0, () => 0.082), looks: { ink: '#ffffff', cheek: '', eye: [9.5, 13], round: 0.7, gap: 24, mouth: 'speaks', glows: true }, light: [0.095, 0.29, 0.122],
  };
}

/** A star of many colors, and its small twin that never leaves its side. */
function gemini(): Figure {
  const white = 0xffffff, blue = 0x3186ff, hip = 0.5, arm = 0.18, R = 0.385, k = new Clay();
  k.limbs({ arm: white, armR: 0.04, hand: blue, leg: white, legR: 0.05, foot: blue, long: arm, half: half(hip) });
  k.add('torso', turned([[0, -0.08], [0.11, -0.07], [0.165, 0.02], [0.17, 0.14], [0.13, 0.3], [0.07, 0.4], [0, 0.42]]).scale(1, 1, 0.86), white);
  const line = fourPoints(R, 0.03);
  k.add('head', cushion(line, 0.105, 0.155), ofGemini(R));
  k.add('spring', cushion(fourPoints(0.115, 0.012, 7, 4), 0.032, 0.045, 5), ofGemini(0.115), [0.335, 0.285, 0], [0, 0, 0.12]);
  return {
    parts: k.parts(), wool: false, hip, leg: 0.075, shoulder: { x: 0.16, y: 0.3 }, arm, hang: 0.2, neck: 0.67, spring: [0, 0, 0], sway: 0.6, waves: -1, high: 1.7,
    face: patch(0.27, 0.169, 0, puff(line, 0.105, 0.155)), looks: { ink: '#ffffff', cheek: '', eye: [8, 18], round: 1, gap: 21, mouth: 'speaks', glows: true }, light: [0, 0.2, 0.137],
  };
}

/** A black planet, and its bright ring at a slant. */
function grok(): Figure {
  const black = 0x101013, white = 0xffffff, hip = 0.54, arm = 0.2, R = 0.235, k = new Clay();
  k.limbs({ arm: black, armR: 0.04, hand: white, leg: black, legR: 0.048, foot: white, long: arm, half: half(hip) });
  k.add('torso', turned([[0, -0.085], [0.1, -0.08], [0.135, -0.03], [0.128, 0.1], [0.165, 0.3], [0.155, 0.39], [0.08, 0.45], [0, 0.46]]).scale(1, 1, 0.8), black);
  k.add('head', ball(R, 28), black);
  k.add('spring', turned([[0.282, -0.013], [0.37, -0.013], [0.384, 0], [0.37, 0.013], [0.282, 0.013], [0.27, 0], [0.282, -0.013]], 12, 48), white, [0, 0, 0], [0.24, 0, 0.5]);
  return {
    // (The ring comes down on the side of its right hand, so it waves with its left.)
    parts: k.parts(), wool: false, hip, leg: 0.085, shoulder: { x: 0.185, y: 0.35 }, arm, hang: 0.12, neck: 0.69, spring: [0, 0, 0], sway: 0.35, waves: 1, high: 2,
    face: patch(0.3, 0.1875, 0.055, egg([R, R, R], [0, 0, 0])), looks: { ink: '#ffffff', cheek: '', eye: [12, 9.5], round: 1, gap: 23, tilt: 0.2, mouth: 'speaks', glows: true }, light: [0, 0.3, 0.13],
  };
}

/** A llama on two legs: a woolly body, a long neck and tall ears. */
function local(): Figure {
  const wool = 0xf7f3ea, skin = 0xe7d9c0, dark = 0x2a2624, hip = 0.46, arm = 0.17, k = new Clay();
  const hoof = turned([[0, -0.07], [0.05, -0.065], [0.055, 0], [0.045, 0.05], [0, 0.055]], 8, 12);
  k.limbs({ arm: wool, armR: 0.056, hand: dark, handG: hoof, leg: wool, legR: 0.066, foot: dark, long: arm, half: half(hip) });
  k.add('torso', ball(0.21, 16), wool, [0, 0.13, 0], [0, 0, 0], [1.08, 1.12, 0.95]).add('torso', rod(0.082, 0.34), wool, [0, 0.67, 0.015]);
  const inBody = (x: number, y: number, z: number) => (x / 0.22) ** 2 + ((y - 0.13) / 0.228) ** 2 + (z / 0.194) ** 2 < 1, inNeck = (x: number, y: number, z: number) => Math.hypot(x, z - 0.015) < 0.08 && y < 0.67;
  let seed = 7;
  const any = () => (seed = seed * 16807 % 2147483647) / 2147483647, GOLDEN = 2.399963;
  for (let i = 0; i < 38; i++) { const y = 1 - (i + 0.5) / 38 * 2, a = i * GOLDEN, r = Math.sqrt(1 - y * y); k.add('torso', tuft(0.056 + any() * 0.02), wool, [Math.cos(a) * r * 0.2, 0.13 + y * 0.21, Math.sin(a) * r * 0.175], undefined, 1, inBody); }
  for (let i = 0; i < 18; i++) k.add('torso', tuft(0.038 + any() * 0.012), wool, [Math.cos(i * GOLDEN) * 0.074, 0.37 + i / 18 * 0.27, 0.015 + Math.sin(i * GOLDEN) * 0.074], undefined, 1, (x, y, z) => inNeck(x, y, z) || inBody(x, y, z));
  k.add('torso', new THREE.TorusGeometry(0.108, 0.017, 7, 22).rotateX(Math.PI / 2), 0xc8452f, [0, 0.36, 0.015], [0.12, 0, 0]);
  const skull: Three = [0.125, 0.125, 0.131], up: Three = [0, 0.02, 0];
  k.add('head', ball(1, 18), wool, up, [0, 0, 0], skull).add('head', ball(0.085, 16), skin, [0, -0.03, 0.12], [0, 0, 0], [1, 0.82, 1.15]);
  for (const s of [-1, 1]) k.add('head', ball(0.009, 6), dark, [s * 0.026, -0.012, 0.212]);
  k.add('head', new THREE.TorusGeometry(0.03, 0.0055, 5, 12, Math.PI), dark, [0, -0.045, 0.206], [0.35, 0, Math.PI]);
  for (let i = 0; i < 8; i++) k.add('head', tuft(0.043), wool, [Math.cos(i / 8 * TAU) * 0.055, 0.125, Math.sin(i / 8 * TAU) * 0.05 - 0.005]);
  k.add('head', tuft(0.052), wool, [0, 0.15, 0]);
  const ear = turned([[0, 0], [0.036, 0.03], [0.038, 0.11], [0.02, 0.19], [0, 0.205]], 9, 10).scale(1, 1, 0.6), within = turned([[0, 0], [0.02, 0.03], [0.022, 0.1], [0.008, 0.15], [0, 0.155]], 7, 8).scale(1, 1, 0.4);
  for (const s of [-1, 1]) k.add('spring', ear, wool, [s * 0.085, 0, 0], [0, 0, -s * 0.22]).add('spring', within, 0xe6b9a4, [s * 0.09, 0.015, 0.019], [0, 0, -s * 0.22]);
  return {
    parts: k.parts(), wool: true, hip, leg: 0.1, shoulder: { x: 0.215, y: 0.28 }, arm, hang: 0.38, neck: 0.76, spring: [0, 0.1, -0.02], sway: 1, waves: -1, high: 2,
    face: patch(0.22, 0.1375, 0.03, egg(skull, up)), looks: { ink: '#2a2624', cheek: '', eye: [10, 14], round: 1, gap: 42, mouth: 'never' }, light: [0, 0.335, 0.142],
  };
}

/** An old computer on two legs. What it has to say is on its screen. Its body has the color of whoever it stands for. */
function other(own: number): Figure {
  const shell = 0xe6e2d6, dark = 0x22272d, hip = 0.5, arm = 0.18, k = new Clay();
  k.limbs({ arm: own, armR: 0.036, hand: shell, leg: own, legR: 0.044, foot: dark, long: arm, half: half(hip) });
  k.add('torso', slab(0.32, 0.34, 0.24, 0.05, 3), own, [0, 0.14, 0]).add('torso', new THREE.CylinderGeometry(0.05, 0.05, 0.1, 16), dark, [0, 0.33, 0]);
  for (const y of [0.06, 0.1, 0.14]) k.add('torso', new THREE.BoxGeometry(0.18, 0.014, 0.01), dark, [0, y, 0.12]);
  k.add('head', slab(0.49, 0.41, 0.24, 0.05, 3), shell, [0, 0, 0.05]).add('head', slab(0.38, 0.33, 0.2, 0.06, 3), shell, [0, 0, -0.12]).add('head', slab(0.4, 0.3, 0.03, 0.014), 0x0f1a17, [0, 0.01, 0.163]);
  for (const s of [-1, 1]) k.add('spring', new THREE.CylinderGeometry(0.0065, 0.0065, 0.26, 6), 0x76828f, [s * 0.062, 0.114, 0], [0, 0, -s * 0.5]).add('spring', ball(0.021, 10), 0x76828f, [s * 0.125, 0.229, 0]);
  return {
    parts: k.parts(), wool: false, hip, leg: 0.09, shoulder: { x: 0.2, y: 0.28 }, arm, hang: 0.12, neck: 0.58, spring: [0, 0.2, -0.02], sway: 1, waves: -1, high: 2,
    face: patch(0.36, 0.225, 0.01, () => 0.178), looks: { ink: '#6ff0b4', cheek: '', eye: [9, 12], round: 1, gap: 24, mouth: 'speaks', glows: true, screen: true }, light: [0.1, 0.235, 0.121],
  };
}

const MAKERS: Record<Exclude<BotFamily, 'other'>, () => Figure> = { claude, openai, gemini, grok, local };
const made = new Map<string, Figure>();
/** The character of an AI. `own`: the color of somebody who belongs to none. Each is made once, when the first of them comes. */
export function figureOf(family: BotFamily, own: number): Figure {
  const key = family === 'other' ? `other${own}` : family;
  let f = made.get(key);
  if (!f) made.set(key, f = family === 'other' ? other(own) : MAKERS[family]());
  return f;
}
