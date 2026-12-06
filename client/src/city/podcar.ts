// The agents' runabout: a small open pod in its owner's color, with round headlights and a grille that
// reads as a smile. Open on top so you can see who is driving. Faces +Z, wheels on y = 0.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Model } from '../vehicles/models.ts';

/** Where the driver sits (the bot's hips), from the car's own origin. The far seat is the mirror image. */
export const POD_SEAT = new THREE.Vector3(0.31, 0.6, -0.28);
/** From door to door, and the body's length: how much room it needs at the curb. */
export const POD_WIDTH = 1.52, POD_LENGTH = 2.8;

/** `taxi`: a cab, with a dark belt along its doors and a lit sign over the hoop. */
export function podCarModel(color: number, driverLeft = true, taxi = false): Model {
  const group = new THREE.Group();
  const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const owned: { dispose(): void }[] = [];
  const mat = <T extends THREE.Material>(m: T) => { owned.push(m); return m; };
  const body = mat(new THREE.MeshPhysicalMaterial({ color, roughness: 0.38, metalness: 0.12, clearcoat: 1, clearcoatRoughness: 0.12 }));
  const white = mat(new THREE.MeshPhysicalMaterial({ color: 0xf1efe9, roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.2 }));
  const dark = mat(new THREE.MeshStandardMaterial({ color: 0x22252a, roughness: 0.78 }));
  const seat = mat(new THREE.MeshStandardMaterial({ color: 0xcdb892, roughness: 0.82 }));
  const chrome = mat(new THREE.MeshStandardMaterial({ color: 0xd6dade, roughness: 0.28, metalness: 0.85 }));
  const glass = mat(new THREE.MeshPhysicalMaterial({ color: 0xcfe6f0, roughness: 0.06, transparent: true, opacity: 0.3, depthWrite: false }));
  const lamp = mat(new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xfff1c4, emissiveIntensity: 1.1 }));
  const tail = mat(new THREE.MeshStandardMaterial({ color: 0xd8392b, emissive: 0xd8392b, emissiveIntensity: 0.6 }));
  const put = (geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.deleteAttribute('uv');
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
    let l = byMat.get(m);
    if (!l) byMat.set(m, (l = []));
    l.push(g);
  };
  const R = (w: number, h: number, d: number, r: number) => new RoundedBoxGeometry(w, h, d, 5, r);
  const side = driverLeft ? 1 : -1;

  // Nose and tail, the doors between them, the floor: an open cabin in the middle.
  put(R(POD_WIDTH, 0.54, 1.04, 0.22), body, 0, 0.57, 0.88);
  put(R(POD_WIDTH, 0.52, 0.86, 0.22), body, 0, 0.56, -0.97);
  for (const s of [-1, 1]) put(R(0.17, 0.44, 1.3, 0.075), body, s * 0.675, 0.53, -0.06);
  put(new THREE.BoxGeometry(1.28, 0.1, 1.5), dark, 0, 0.31, -0.06);
  // A white band along the sills and around the nose, and the bumpers.
  put(R(POD_WIDTH + 0.04, 0.13, POD_LENGTH + 0.02, 0.06), white, 0, 0.36, -0.04);
  put(R(1.2, 0.1, 0.1, 0.04), dark, 0, 0.34, 1.4);
  put(R(1.2, 0.1, 0.1, 0.04), dark, 0, 0.34, -1.42);
  // The face: two round lamps and a smile.
  for (const s of [-1, 1]) {
    put(new THREE.CylinderGeometry(0.125, 0.125, 0.05, 22).rotateX(Math.PI / 2), chrome, s * 0.45, 0.63, 1.385);
    put(new THREE.SphereGeometry(0.105, 18, 12).scale(1, 1, 0.4), lamp, s * 0.45, 0.63, 1.405);
    put(R(0.2, 0.09, 0.04, 0.018), tail, s * 0.5, 0.62, -1.4);
  }
  put(new THREE.TorusGeometry(0.2, 0.017, 6, 18, Math.PI * 0.62), dark, 0, 0.66, 1.405, 0, 0, Math.PI * 1.19);
  // Bench, dash, windshield and the hoop behind the seats.
  put(R(1.14, 0.13, 0.52, 0.05), seat, 0, 0.445, -0.26);
  put(R(1.14, 0.5, 0.13, 0.05), seat, 0, 0.7, -0.56, -0.12);
  put(R(1.2, 0.1, 0.16, 0.04), dark, 0, 0.83, 0.39);
  put(new THREE.BoxGeometry(1.24, 0.4, 0.02), glass, 0, 1.03, 0.44, -0.34);
  for (const s of [-1, 1]) put(new THREE.CylinderGeometry(0.018, 0.018, 0.44, 8), chrome, s * 0.63, 1.03, 0.44, -0.34);
  put(new THREE.CylinderGeometry(0.018, 0.018, 1.28, 8).rotateZ(Math.PI / 2), chrome, 0, 1.235, 0.37);
  put(new THREE.TorusGeometry(0.58, 0.028, 8, 24, Math.PI), chrome, 0, 0.74, -0.66);
  for (const s of [-1, 1]) put(R(0.12, 0.07, 0.05, 0.02), body, s * 0.8, 0.9, 0.42);
  if (taxi) {
    const sign = mat(new THREE.MeshStandardMaterial({ color: 0xfff3c9, emissive: 0xffd36b, emissiveIntensity: 1.4, roughness: 0.5 }));
    for (const s of [-1, 1]) put(new THREE.BoxGeometry(0.014, 0.1, 1.22), dark, s * 0.764, 0.6, -0.06);
    put(R(0.46, 0.16, 0.18, 0.06), sign, 0, 1.4, -0.66);
    put(new THREE.CylinderGeometry(0.02, 0.02, 0.06, 8), dark, 0, 1.31, -0.66);
  }
  // The steering column.
  put(new THREE.CylinderGeometry(0.018, 0.018, 0.3, 8).rotateX(Math.PI / 2), dark, side * POD_SEAT.x, 0.815, 0.27, 0.3);

  for (const [m, list] of byMat) {
    const geo = mergeGeometries(list)!;
    owned.push(geo);
    const mesh = new THREE.Mesh(geo, m);
    mesh.castShadow = m !== glass; mesh.receiveShadow = m !== glass;
    group.add(mesh);
  }

  const wheels: Model['wheels'] = [];
  const parts: Model['parts'] = {};
  const tire = new THREE.CylinderGeometry(0.27, 0.27, 0.2, 22).rotateZ(Math.PI / 2);
  const hub = new THREE.CylinderGeometry(0.15, 0.15, 0.215, 16).rotateZ(Math.PI / 2);
  const spoke = new THREE.BoxGeometry(0.225, 0.26, 0.05);
  const rim = new THREE.TorusGeometry(0.15, 0.022, 8, 22);
  const boss = new THREE.CylinderGeometry(0.012, 0.012, 0.3, 6).rotateZ(Math.PI / 2);
  owned.push(tire, hub, spoke, rim, boss);
  for (const z of [-0.95, 0.9]) for (const s of [-1, 1]) {
    const obj = new THREE.Group();
    for (const [geo, m] of [[tire, dark], [hub, white], [spoke, chrome]] as const) {
      const mesh = new THREE.Mesh(geo, m);
      mesh.castShadow = true;
      obj.add(mesh);
    }
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.68, 0.27, z);
    pivot.add(obj);
    group.add(pivot);
    wheels.push({ obj, r: 0.27, steer: z > 0 });
    if (z > 0) parts[s > 0 ? 'steerL' : 'steerR'] = pivot;
  }
  // The steering wheel turns in its own plane, tilted toward the driver.
  const column = new THREE.Group();
  column.position.set(side * POD_SEAT.x, 0.855, 0.13);
  column.rotation.x = -0.3;
  const wheel = new THREE.Group();
  wheel.add(new THREE.Mesh(rim, dark), new THREE.Mesh(boss, dark));
  column.add(wheel);
  group.add(column);
  parts.wheel = wheel;
  return { group, wheels, parts, dispose: () => owned.forEach((o) => o.dispose()) };
}
