// Monuments of New York that are no buildings, so that no survey of buildings has them, or only as a plain block. Places, outlines and heights
// are measured (laser survey of 2014, OpenStreetMap), their parts after photographs. The larger ones have files of their own (monuments-*.ts).
import * as THREE from 'three';
import { solidMat, type Built } from './kit.ts';
import { Parts, arched, both, figure, horse } from './monument-parts.ts';

const BRONZE = () => solidMat('mon-bronze', 0x2f3a36, 0.55, 0.45);

// A winged figure in low relief that leans over the ring of an arch, toward its keystone: corners from its middle.
const FAME: [number, number][] = [[1.25, -2.2], [1.5, -1.6], [0.75, -0.6], [0.6, 0.3], [1.35, 1.2], [1.4, 2.5], [0.5, 1.9], [-0.1, 1.05], [-0.35, 1.5], [-0.8, 1.55], [-0.95, 1.1], [-1.8, 1.35], [-1.9, 1.1], [-0.85, 0.6], [-0.5, 0], [-0.2, -0.9], [0.5, -1.7]];

/**
 * The Soldiers' and Sailors' Arch, Grand Army Plaza, Brooklyn (John H. Duncan, 1892): granite, 23.6 m wide, 21.8 to its attic (80 feet to the
 * base of the bronze). Four pedestals with columns, 9.2 m high; on the two that look to the park MacMonnies' Army and Navy, on top his quadriga.
 */
export function brooklynArch(): Built {
  const p = new Parts(), stone = solidMat('mon-granite', 0xb7b1a4, 0.85, 0), light = solidMat('mon-granite-light', 0xc6c0b3, 0.82, 0), bronze = BRONZE(), half = 5.35, spring = 9.2, D = 2.65;
  // The wall with its arch, and the two piers that stand out before it.
  const s = new THREE.Shape([new THREE.Vector2(-6.6, 0), ...arched(half, 0, spring, 20), new THREE.Vector2(6.6, 0), new THREE.Vector2(6.6, 18.2), new THREE.Vector2(-6.6, 18.2)]);
  p.slab(stone, s, -D, D * 2);
  for (const e of [-1, 1]) {
    p.box(stone, 5.2, 18.2, 7.6, e * 9.15, 0, 0); p.box(light, 5.7, 1.5, 8.1, e * 9.15, 0, 0); p.box(light, 5.5, 0.5, 7.9, e * 9.15, 9, 0); p.box(light, 5.5, 0.35, 7.9, e * 9.15, 15.6, 0);
    // The attic over the pier, with its panels.
    p.box(stone, 5, 3, 7.4, e * 9.15, 18.6, 0); p.box(light, 5.4, 0.35, 7.8, e * 9.15, 21.45, 0);
    p.box(light, 6.7, 0.5, 9.1, e * 9.15, 18.1, 0); p.box(light, 6.1, 0.35, 8.5, e * 9.15, 17.75, 0);
    for (const f of [-1, 1]) {
      // A pedestal: base, three columns before a plain wall, and its cornice.
      const z = f * 4.65; p.box(stone, 4.2, 1.9, 1.7, e * 9.1, 0, z); p.box(stone, 3.9, 6.1, 0.9, e * 9.1, 1.9, f * 4.2); p.box(light, 4.6, 0.5, 2.1, e * 9.1, 8, z); p.box(light, 5, 0.7, 2.5, e * 9.1, 8.5, z);
      for (const x of [-1.6, 0, 1.6]) p.column(light, e * 9.1 + x, f * 5.05, 1.9, 6.1, 0.27, 'corinthian', 10);
      if (f > 0) {
        // The Army on the west, the Navy on the east: a crowd of figures, the winged one above them.
        const at = (dx: number, y: number, dz: number, h: number, t: number, o = {}) => figure(p, bronze, e * 9.1 + dx, 9.2 + y, 4.75 + dz, h, t, o);
        p.box(bronze, 3.5, 0.4, 1.9, e * 9.1, 9.2, 4.75, 0, true); p.cyl(bronze, 1.5, 0.7, 3, e * 9.1, 9.5, 4.3, 8, true);
        at(-1.2, 0.4, 0.5, 2.5, -0.3); at(-0.4, 0.4, 0.75, 2.6, 0.1, { arm: true }); at(0.5, 0.4, 0.7, 2.5, -0.2); at(1.25, 0.4, 0.45, 2.4, 0.4, { arm: true }); at(-0.9, 1.6, 0.1, 2.6, 0.2, { arm: true }); at(0.9, 1.7, 0.1, 2.5, -0.3); at(0, 2.7, 0, 2.9, 0, { wings: true, arm: true });
        for (const x of [-1.5, -0.6, 0.8, 1.5]) p.rod(bronze, [e * 9.1 + x * 0.6, 11, 4.6], [e * 9.1 + x * 1.15, 14.6, 4.3], 0.05, 5, true);
      }
    }
    // Lincoln and Grant on horseback, in bronze, look at each other under the arch.
    p.box(bronze, 0.16, 2.9, 2.5, e * (half + 0.02), 2.6, 0, 0, true);
  }
  // The arch's ring and keystone, the figures of the spandrels, the frieze for the inscription, cornice and attic between the piers.
  for (const f of [-1, 1]) {
    const ring = new THREE.Shape(); ring.absarc(0, spring, half + 1.05, 0, Math.PI, false); ring.absarc(0, spring, half, Math.PI, 0, true); p.slab(light, ring, f > 0 ? D : -D - 0.25, 0.25, false, 20);
    p.box(light, 1.2, 1.9, 0.7, 0, 14.4, f * (D + 0.2)); p.box(light, 12.9, 1.25, 0.2, 0, 16.3, f * (D + 0.08)); p.box(light, 13.4, 0.5, 0.9, 0, 18.1, f * (D + 0.35)); p.box(light, 13.2, 0.35, 0.5, 0, 17.75, f * (D + 0.2));
    for (const e of [-1, 1]) { p.add(light, new THREE.ExtrudeGeometry(new THREE.Shape(FAME.map(([u, v]) => new THREE.Vector2(e * u, v))), { depth: 0.16, bevelEnabled: false }).translate(e * 5.05, 14.35, f > 0 ? D : -D - 0.16), true); }
    for (let i = 0; i < 6; i++) p.box(light, 1.35, 1.7, 0.12, -5.1 + i * 2.04, 19.1, f * (D - 0.1), 0, true);
  }
  p.box(stone, 13.4, 2.4, D * 2 - 0.3, 0, 18.6, 0); p.box(light, 13.4, 0.35, D * 2 + 0.1, 0, 20.95, 0); p.box(light, 10.6, 1.7, 5.6, 0, 21.3, 0); p.box(bronze, 9.8, 0.55, 4.8, 0, 23, 0);
  // The quadriga: Columbia in her chariot with flag and wreath, four horses, two winged Victories at their heads. It looks to the park.
  const y = 23.5; for (const [x, t, r] of [[-1.05, 0.05, 0], [1.05, -0.05, 1], [-2.7, -0.35, 1], [2.7, 0.35, 0]]) horse(p, bronze, x, y, 0.7, 2.7, t, r);
  for (const e of [-1, 1]) figure(p, bronze, e * 4, y, 1.4, 3.3, e * 0.5, { wings: true, arm: true });
  p.cyl(bronze, 0.75, 1.05, 1.6, 0, y + 0.8, -1.3, 10, true, false); for (const e of [-1, 1]) p.add(bronze, new THREE.TorusGeometry(0.75, 0.09, 6, 16).rotateY(Math.PI / 2).translate(e * 1.05, y + 0.8, -1.3), true);
  figure(p, bronze, 0, y + 2, -1.2, 3.5, 0, { arm: true }); p.rod(bronze, [-0.6, y + 2.4, -1], [-0.75, y + 7, -1], 0.06, 6, true); p.add(bronze, new THREE.TorusGeometry(0.36, 0.09, 6, 14).translate(-0.75, y + 6.7, -1), true);
  p.faces(both('mon-bronze-flag', 0x2f3a36, 0.6, 0.4), [[[-0.72, y + 6.2, -1], [-1.7, y + 5.4, -1.2], [-1.9, y + 3.9, -1.3], [-0.65, y + 3.8, -1]]], true);
  for (const e of [-1, 1]) { const x0 = e > 0 ? 5.4 : -11.8, x1 = e > 0 ? 11.8 : -5.4; p.solidBox(x0, x1, -3.8, 3.8, 0, 21.8); for (const f of [-1, 1]) p.solidBox(e * 9.1 - 2.1, e * 9.1 + 2.1, f > 0 ? 3.8 : -5.5, f > 0 ? 5.5 : -3.8, 0, f > 0 ? 14.5 : 9.2); }
  p.solidBox(-5.4, 5.4, -2.65, 2.65, 14.6, 23.3); p.solidBox(-4.8, 4.8, -2.4, 2.4, 23.3, 28);
  return p.done();
}

/**
 * The Prison Ship Martyrs' Monument, Fort Greene Park (Stanford White, 1908): a fluted Doric column of granite, its square capital 36 m over the
 * terrace, and on it a bronze urn, 44.2 m to its rim (149 feet from the foot of the hill's last steps).
 */
export function prisonShipMonument(): Built {
  const p = new Parts(), stone = solidMat('mon-column', 0xc3bcad, 0.85, 0), pave = solidMat('mon-terrace', 0xa9a498, 0.92, 0), green = solidMat('mon-verdigris', 0x6f9c90, 0.6, 0.25);
  // Terrace and steps, as the laser saw them.
  p.box(pave, 17, 1.1, 17, 0, -0.6, 0); for (let i = 0; i < 3; i++) p.box(pave, 11.2 - i, 0.27, 11.2 - i, 0, 0.5 + i * 0.27, 0); p.box(stone, 5.6, 0.45, 5.6, 0, 1.3, 0);
  // The shaft: twenty flutes that meet in edges.
  const n = 40, pos: number[] = [], P = (i: number, r: number, y: number) => { const a = (i / n) * Math.PI * 2, q = i % 2 ? r * 0.94 : r; return [Math.cos(a) * q, y, Math.sin(a) * q]; };
  const shaft = [[2.3, 1.7], [2.22, 12], [2.05, 23], [1.86, 33.6]];
  for (let k = 0; k + 1 < shaft.length; k++) for (let i = 0; i < n; i++) { const [r0, y0] = shaft[k], [r1, y1] = shaft[k + 1], a = P(i, r0, y0), b = P(i + 1, r0, y0), c = P(i + 1, r1, y1), d = P(i, r1, y1); pos.push(...a, ...c, ...b, ...a, ...d, ...c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); p.add(stone, g);
  p.lathe(stone, [1.86, 0, 2, 0.12, 1.95, 0.3, 2.75, 1.3, 2.75, 1.5], 0, 33.6, 0, 28); p.box(stone, 6.4, 0.95, 6.4, 0, 35.05, 0); p.box(stone, 6.7, 0.25, 6.7, 0, 35.75, 0);
  // The door at its foot.
  p.box(stone, 2.2, 3.4, 0.5, 0, 1.5, 2.2, 0, true);
  // The urn: a stepped foot, four legs that lean out, crossed bars with a rosette between them, the bowl and its rim.
  p.cyl(stone, 2.3, 2.1, 0.7, 0, 36, 0, 24); p.cyl(green, 1.75, 1.6, 0.5, 0, 36.7, 0, 20);
  const y0 = 37.2, y1 = 42.3; for (let i = 0; i < 4; i++) {
    const c = (k: number, r: number, y: number): [number, number, number] => { const a = (k + 0.5) * Math.PI / 2; return [Math.cos(a) * r, y, Math.sin(a) * r]; };
    p.bar(green, c(i, 1.7, y0), c(i, 2.15, y1), 0.34); p.bar(green, c(i, 1.7, y0 + 0.3), c(i + 1, 2.1, y1 - 0.5), 0.18, 0.18, true); p.bar(green, c(i + 1, 1.7, y0 + 0.3), c(i, 2.1, y1 - 0.5), 0.18, 0.18, true);
    const a = (i + 1) * Math.PI / 2; p.add(green, new THREE.CylinderGeometry(0.3, 0.3, 0.2, 10).rotateX(Math.PI / 2).rotateY(Math.PI / 2 - a).translate(Math.cos(a) * 1.36, 39.7, Math.sin(a) * 1.36), true);
    p.add(green, new THREE.SphereGeometry(0.28, 6, 5).translate(...c(i, 2.15, y1 + 0.5)), true);
  }
  p.lathe(green, [0.25, 0, 1, 0.45, 1.45, 1.2, 1.6, 1.9, 1.75, 2], 0, 40.7, 0, 24); p.cyl(green, 1.8, 1.8, 0.45, 0, 42.3, 0, 24); p.lathe(green, [1.75, 0, 1.55, 0.35, 1.05, 0.95, 0.5, 1.25, 0.15, 1.45], 0, 42.75, 0, 20);
  p.solidBox(-2.6, 2.6, -2.6, 2.6, 0, 35); p.solidBox(-3.2, 3.2, -3.2, 3.2, 35, 36); p.solidBox(-1.9, 1.9, -1.9, 1.9, 36, 44.2);
  return p.done();
}

export const MONUMENT_BUILDERS: Record<string, () => Built> = { brooklynArch, prisonShipMonument };
