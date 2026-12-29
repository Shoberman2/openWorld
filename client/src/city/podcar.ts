// The agents' runabout: a small open car in its owner's color, with round headlights and a grille that
// reads as a smile. Open on top so you can see who is driving. Faces +Z, wheels on y = 0. Its body is lofted
// like the other cars' (carShape.ts): real wheel arches, doors and a dash round an open cabin.
import * as THREE from 'three';
import { carPaintMaterial } from '../carPaint.ts';
import { FINISH, LAMP, Mesher, hull, wheel, type Skin } from '../carShape.ts';
import type { Model } from '../vehicles/models.ts';
import { onePiece, type Shape } from '../rig.ts';

/** Where the driver sits (the bot's hips), from the car's own origin. The far seat is the mirror image. */
export const POD_SEAT = new THREE.Vector3(0.31, 0.6, -0.28);
/** From door to door, and the body's length: how much room it needs at the curb. */
export const POD_WIDTH = 1.52, POD_LENGTH = 2.8;
const AROUND = new THREE.Sphere(new THREE.Vector3(0, 0.7, 0), 1.9);

/** What its lamps show and how it lies on the road: what the traffic says of a ride. */
export interface PodState { brake: boolean; signal: number; pitch: number; bank: number }
export interface PodCar extends Model {
  /** The slope it stands on: its nose up, its left side up (radians). It stays when its drive is over. */
  readonly slope: { pitch: number; bank: number };
  show(state: PodState): void;
}

const GLOW = { tail: 0.6, brake: 2.6, turn: 2.4, off: 0.12 };

/** What cars built alike share: every shape on them. */
interface Shapes { body: THREE.BufferGeometry; pane: THREE.BufferGeometry; head: THREE.BufferGeometry; tail: THREE.BufferGeometry; turn: THREE.BufferGeometry[]; sign: THREE.BufferGeometry | null; wheels: THREE.BufferGeometry[]; helm: THREE.BufferGeometry }
const alike = new Map<string, Shapes>(), joined = new Map<string, Shape[]>();
/** How large its wheels are, and how wide. */
const R = 0.275, W = 0.19;

function shapes(taxi: boolean): Shapes {
  // (The paint goes on where it is drawn: it is what tells one from another.)
  const BODY: Skin = [0xffffff, FINISH.paint], WHITE: Skin = [0xf1efe9, FINISH.livery], DARK: Skin = [0x22252a, FINISH.trim], SEAT: Skin = [0xcdb892, FINISH.rubber], CHROME: Skin = [0xd6dade, FINISH.metal];

  // The skin, from the tapered nose over the doors to the tail, open where the seats are.
  const m = new Mesher(), none = new Mesher(), f = POD_LENGTH / 2, b = -f;
  hull(m, none, {
    front: f - 0.02, back: b + 0.02, width: POD_WIDTH, axles: [{ z: 0.9, steer: true }, { z: -0.95, steer: false }], wheel: R, tire: 0.19, loose: true,
    sill: 0.24, square: 0.1, crown: 0.055, top: [[f, 0.7], [1.1, 0.8], [0.5, 0.86], [0.24, 0.76], [-0.42, 0.75], [-0.66, 0.85], [-1.05, 0.83], [b, 0.72]],
    paint: BODY, clad: true, skirt: WHITE, face: 'none', tail: 'none', grille: 0, bars: 0, bed: { from: 0.44, to: -0.68, floor: 0.35 },
    seams: [0.3, -0.5], handles: [-0.36], mirrors: 0.36, flank: taxi ? { from: 0.3, to: -0.5, skin: DARK } : undefined, plates: false,
  });
  m.sym = true;
  // Bumpers with bright ends, and the seats: two cushions and their backs.
  m.box(0.5, 0.08, 0.07, 0.25, 0.37, f - 0.035, DARK, 'i'); m.box(0.5, 0.08, 0.07, 0.25, 0.37, b + 0.045, DARK, 'i');
  m.box(0.52, 0.14, 0.5, 0.29, 0.44, -0.27, SEAT, 'b');
  m.quad([0.03, 0.5, -0.45], [0.55, 0.5, -0.45], [0.52, 0.93, -0.57], [0.06, 0.93, -0.57], SEAT);
  m.quad([0.06, 0.93, -0.57], [0.52, 0.93, -0.57], [0.52, 0.93, -0.65], [0.06, 0.93, -0.65], SEAT);
  m.quad([0.55, 0.5, -0.45], [0.55, 0.5, -0.62], [0.52, 0.93, -0.65], [0.52, 0.93, -0.57], SEAT);
  m.quad([0.06, 0.93, -0.65], [0.52, 0.93, -0.65], [0.55, 0.5, -0.62], [0.03, 0.5, -0.62], SEAT);
  // The windscreen's frame.
  const bar = (p: THREE.Vector3[], r: number, s: Skin, n = 6) => {
    // A bent tube through the points.
    const up = new THREE.Vector3(0, 0, 1), rings = p.map((q, i) => {
      const t = (p[i + 1] ?? q).clone().sub(p[i - 1] ?? q).normalize(), x = new THREE.Vector3().crossVectors(up, t);
      if (x.lengthSq() < 0.01) x.set(1, 0, 0);
      x.normalize();
      const y = new THREE.Vector3().crossVectors(t, x);
      return Array.from({ length: n + 1 }, (_, k): [number, number, number] => { const a = (k / n) * Math.PI * 2, c = Math.cos(a) * r, d = Math.sin(a) * r; return [q.x + x.x * c + y.x * d, q.y + x.y * c + y.y * d, q.z + x.z * c + y.z * d]; });
    });
    for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < n; k++) m.quad(rings[i][k], rings[i][k + 1], rings[i + 1][k + 1], rings[i + 1][k], s);
  };
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  bar([V(0.63, 0.84, 0.51), V(0.6, 1.235, 0.37)], 0.018, CHROME);
  m.sym = false;
  bar([V(-0.6, 1.235, 0.37), V(0.6, 1.235, 0.37)], 0.018, CHROME);
  m.box(0.36, 0.1, 0.02, 0, 0.5, b + 0.022, [0xe6e6e0, FINISH.livery]);
  // The hoop behind the seats.
  bar(Array.from({ length: 13 }, (_, i) => { const a = (i / 12) * Math.PI; return V(Math.cos(a) * 0.58, 0.8 + Math.sin(a) * 0.52, -0.68); }), 0.028, CHROME);
  // The dash with its dial, the column, the smile.
  m.box(1.24, 0.13, 0.14, 0, 0.8, 0.4, DARK);
  bar([V(POD_SEAT.x, 0.78, 0.38), V(POD_SEAT.x, 0.85, 0.15)], 0.018, DARK);
  bar(Array.from({ length: 9 }, (_, i) => { const a = Math.PI * (1.19 + (i / 8) * 0.62); return V(Math.cos(a) * 0.2, 0.68 + Math.sin(a) * 0.2, f - 0.022 - Math.abs(Math.cos(a)) * 0.012); }), 0.017, DARK, 5);
  // The lamps' bright rings: headlights, and round lamps at the back.
  const disc = (to: Mesher, x: number, y: number, z: number, r: number, deep: number, face: 1 | -1, s: Skin, dome = 0) => {
    const N = 16, at = (k: number, q: number, dz: number): [number, number, number] => [x + Math.cos((k / N) * Math.PI * 2) * q, y + Math.sin((k / N) * Math.PI * 2) * q, z + dz * face];
    for (let k = 0; k < N; k++) {
      const i = face > 0 ? k : k + 1, j = face > 0 ? k + 1 : k;
      to.quad(at(i, r, -deep), at(j, r, -deep), at(j, r, 0), at(i, r, 0), s);
      to.quad(at(i, r, 0), at(j, r, 0), at(j, r * 0.6, dome * 0.8), at(i, r * 0.6, dome * 0.8), s);
      to.tri(at(i, r * 0.6, dome * 0.8), at(j, r * 0.6, dome * 0.8), [x, y, z + dome * face], s);
    }
  };
  m.sym = true;
  disc(m, 0.47, 0.6, f - 0.03, 0.125, 0.12, 1, CHROME);
  disc(m, 0.52, 0.58, b + 0.045, 0.078, 0.1, -1, CHROME);
  disc(m, 0.34, 0.58, b + 0.03, 0.055, 0.08, -1, CHROME);
  m.sym = false;
  if (taxi) m.box(0.06, 0.05, 0.06, 0, 1.345, -0.68, DARK);

  const pane = new Mesher();
  pane.quad([-0.62, 0.85, 0.505], [0.62, 0.85, 0.505], [0.59, 1.225, 0.372], [-0.59, 1.225, 0.372], [0xffffff, 0]);
  // Lamps, a shape for each thing they say.
  const lamp = (make: (to: Mesher) => void, both = false) => { const to = new Mesher(); to.sym = both; make(to); return to.build(); };
  const round = new Mesher();
  wheel(round, W / 2, 0, R, W, false, WHITE, 0.62);
  const left = round.build().translate(0, -(R - 0.012), 0);
  const rim = new THREE.TorusGeometry(0.15, 0.022, 6, 18).toNonIndexed(), spoke = new THREE.BoxGeometry(0.28, 0.022, 0.018).toNonIndexed(), helm = new THREE.BufferGeometry();
  for (const name of ['position', 'normal']) helm.setAttribute(name, new THREE.Float32BufferAttribute([...rim.attributes[name].array, ...spoke.attributes[name].array], 3));
  return {
    body: m.build(), pane: pane.build(),
    head: lamp((to) => disc(to, 0.47, 0.6, f - 0.024, 0.103, 0.02, 1, [0xffffff, LAMP.head], 0.035), true),
    tail: lamp((to) => disc(to, 0.52, 0.58, b + 0.04, 0.062, 0.02, -1, [0xffffff, LAMP.tail], 0.02), true),
    // Indicators: beside each headlight's lower edge, and the inner lamps at the back.
    turn: [1, -1].map((s) => lamp((to) => {
      disc(to, s * 0.34, 0.58, b + 0.025, 0.042, 0.02, -1, [0xffffff, LAMP.left], 0.014);
      disc(to, s * 0.6, 0.46, f - 0.12, 0.038, 0.05, 1, [0xffffff, LAMP.left], 0.012);
    })),
    sign: taxi ? lamp((to) => to.box(0.46, 0.16, 0.18, 0, 1.44, -0.68, [0xffffff, LAMP.sign])) : null,
    wheels: [left, left.clone().rotateY(Math.PI)], helm,
  };
}

/** `taxi`: a cab, with a dark belt along its doors and a lit sign over the hoop. */
export function podCarModel(color: number, taxi = false): PodCar {
  const group = new THREE.Group(), kind = String(taxi);
  let made = alike.get(kind);
  if (!made) alike.set(kind, made = shapes(taxi));
  const owned: { dispose(): void }[] = [];
  const own = <T extends { dispose(): void }>(o: T) => { owned.push(o); return o; };

  const paint = own(carPaintMaterial(false, color));
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, shadow = true) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = mesh.receiveShadow = shadow;
    group.add(mesh);
  };
  add(made.body, paint);
  add(made.pane, own(new THREE.MeshPhysicalMaterial({ color: 0xcfe6f0, roughness: 0.06, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true })), false);
  const glowing = (geo: THREE.BufferGeometry, hex: number, power: number) => {
    const mat = own(new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: power, roughness: 0.4 }));
    add(geo, mat);
    return mat;
  };
  glowing(made.head, 0xfff3cf, 1.1);
  const tail = glowing(made.tail, 0xd8392b, GLOW.tail), turn = made.turn.map((geo) => glowing(geo, 0xff9a1a, GLOW.off));
  if (made.sign) glowing(made.sign, 0xffe39a, 1.4);

  const wheels: Model['wheels'] = [], parts: Model['parts'] = {};
  for (const z of [-0.95, 0.9]) for (const s of [-1, 1]) {
    const obj = new THREE.Group(), pivot = new THREE.Group(), mesh = new THREE.Mesh(made.wheels[s > 0 ? 0 : 1], paint);
    mesh.castShadow = true;
    obj.add(mesh);
    pivot.position.set(s * (POD_WIDTH / 2 - 0.02 - W / 2), R - 0.012, z);
    pivot.add(obj);
    group.add(pivot);
    wheels.push({ obj, r: R, steer: z > 0 });
    if (z > 0) parts[s > 0 ? 'steerL' : 'steerR'] = pivot;
  }
  // The steering wheel turns in its own plane, tilted toward the driver.
  const column = new THREE.Group();
  column.position.set(POD_SEAT.x, 0.855, 0.13);
  column.rotation.x = -0.3;
  const helm = new THREE.Group();
  helm.add(new THREE.Mesh(made.helm, own(new THREE.MeshStandardMaterial({ color: 0x22252a, roughness: 0.78 }))));
  column.add(helm);
  group.add(column);
  parts.wheel = helm;

  // The body, and its four wheels on their joints, are a mesh each; the body casts the shadow of the lamps and wheels too.
  const body = own(onePiece(group, { of: (part) => (part.material === paint ? paint : part.castShadow ? 'itself' : null), around: AROUND, shared: { all: joined, key: kind } }));
  body.meshes.forEach((m) => { m.name = 'car'; });

  const slope = { pitch: 0, bank: 0 };
  return {
    group, wheels, parts, slope,
    show(state) {
      slope.pitch = state.pitch; slope.bank = state.bank;
      tail.emissiveIntensity = state.brake ? GLOW.brake : GLOW.tail;
      turn[0].emissiveIntensity = state.signal > 0 ? GLOW.turn : GLOW.off;
      turn[1].emissiveIntensity = state.signal < 0 ? GLOW.turn : GLOW.off;
    },
    dispose: () => owned.forEach((o) => o.dispose()),
  };
}
