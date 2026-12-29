// The big ships of New York, drawn where harbor-routes.ts has them.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { weld } from '../weld.ts';
import { boats, type Boat } from './harbor-routes.ts';
import { tint } from './traffic.ts';

type Part = (w: number, h: number, l: number, x: number, y: number, z: number, c: number) => void;
const model = (draw: (box: Part, put: (g: THREE.BufferGeometry, c: number) => void) => void) => {
  const parts: THREE.BufferGeometry[] = [], put = (g: THREE.BufferGeometry, c: number) => { parts.push(tint(g, c)); };
  draw((w, h, l, x, y, z, c) => put(new THREE.BoxGeometry(w, h, l).translate(x, y, z), c), put);
  for (const g of parts) if (!g.attributes.normal) g.computeVertexNormals();
  return weld(mergeGeometries(parts)!);
};

/** As wide as the old locks of Panama let through: 294 by 32 meters. It looks along +z, the water is at 0. */
function cargoShip() {
  const rnd = (i: number) => { const x = Math.sin(91.7 + i * 12.9898) * 43758.5453; return x - Math.floor(x); }, L = 294, W = 32;
  return model((box, put) => {
    // Hull: dark red below the waterline, black above, a pointed bow.
    box(W, 6, L - 24, 0, -2, -6, 0x7a2a22); box(W, 11, L - 24, 0, 6.5, -6, 0x1f2226);
    put(new THREE.CylinderGeometry(W / 2, W / 2, 17, 3, 1).rotateY(Math.PI / 6).scale(1, 1, 1.5).translate(0, 3.5, L / 2 - 18), 0x1f2226);
    box(W - 1, 0.6, L - 26, 0, 12.2, -6, 0x8a3a2e);
    // Forty-foot containers, twelve across, in bays along the deck, before and behind the bridge.
    const COL = [0xc23b2b, 0x2a5aa6, 0x2f8a5a, 0xe0a33a, 0xdedcd5, 0x6b6f75, 0xb85d2a, 0x3b7f9a];
    for (let bay = 0; bay < 18; bay++) for (let row = 0; row < 12; row++) {
      const z = -122 + bay * 13.4, h = 3 + Math.floor(rnd(bay * 31 + row) * 3);
      if (z > -88 && z < -60) continue;
      for (let k = 0; k < h; k++) box(2.4, 2.55, 12.2, -13.75 + row * 2.5, 13.8 + k * 2.6, z, COL[Math.floor(rnd(bay * 97 + row * 7 + k) * COL.length)]);
    }
    box(W - 4, 24, 12, 0, 24, -72, 0xeeeae2); box(W + 2, 1.4, 7, 0, 36, -69, 0xeeeae2);
    for (let k = 0; k < 6; k++) box(W - 5, 1.1, 0.2, 0, 16 + k * 3.5, -65.9, 0x2a3540);
    box(7, 12, 7, 0, 32, -83, 0x2a2d32); box(7.2, 2.4, 7.2, 0, 35, -83, 0xc23b2b);
  });
}

/** A Staten Island ferry of the Molinari class: 94.5 by 21.3 meters, orange all over, the same at both ends. */
function ferryBoat() {
  const O = 0xe2641d, DARK = 0x23303c, L = 94.5, W = 21.3;
  return model((box, put) => {
    const deck = (w: number, l: number, y: number, h: number, c: number) => { box(w, h, l - w, 0, y + h / 2, 0, c); for (const s of [-1, 1]) put(new THREE.CylinderGeometry(w / 2, w / 2, h, 20).translate(0, y + h / 2, s * (l - w) / 2), c); };
    deck(W - 1.6, L - 3, -1.5, 3.4, 0x1d2a38); deck(W, L, 1.9, 1.3, O);
    // The deck people board on is open at the ends; two more above it, a row of windows in each.
    box(W - 0.8, 4.4, L - 20, 0, 5.4, 0, O); deck(W, L - 6, 7.6, 0.5, O);
    box(W - 0.8, 3.4, L - 18, 0, 9.8, 0, O); deck(W, L - 10, 11.5, 0.5, O);
    box(W - 2.4, 3, L - 26, 0, 13.5, 0, O); box(W - 1.6, 0.4, L - 24, 0, 15.2, 0, 0xd9d6cc);
    for (const s of [-1, 1]) {
      for (const [y, w, l] of [[5.9, W - 0.8, L - 30], [10, W - 0.8, L - 26], [13.7, W - 2.4, L - 32]] as const) for (let z = -l / 2; z < l / 2; z += 3.1) box(0.16, 1.5, 2.2, s * (w / 2 + 0.02), y, z + 1.5, DARK);
      // The bridge at either end, and the two funnels.
      box(8.6, 2.9, 5, 0, 16.8, s * 31, O); box(8.8, 1.3, 5.2, 0, 17.2, s * 31, DARK); box(9.4, 0.4, 5.8, 0, 18.4, s * 31, 0xd9d6cc);
      box(2.6, 6.4, 4.4, s * 4.6, 18.4, 0, 0x1d2a38); box(2.7, 1.2, 4.5, s * 4.6, 20.4, 0, O);
    }
  });
}

/** Draws them. `place`: where a spot on the map is right now; `sea`: the height of the water. */
export class Harbor {
  group = new THREE.Group();
  private ships: Record<Boat['kind'], THREE.InstancedMesh>;
  private wake: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private up = new THREE.Vector3(0, 1, 0);
  private one = new THREE.Vector3(1, 1, 1);

  constructor(private place: (lat: number, lon: number) => { x: number; z: number }, private sea: () => number) {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.1 });
    const ship = (g: THREE.BufferGeometry) => { const m = new THREE.InstancedMesh(g, mat, 2); m.castShadow = true; m.frustumCulled = false; m.count = 0; return m; };
    this.ships = { ferry: ship(ferryBoat()), cargo: ship(cargoShip()) };
    // Foam that fades along its length and at its edges.
    const cv = document.createElement('canvas'); cv.width = 64; cv.height = 256;
    const g = cv.getContext('2d')!;
    for (let y = 0; y < 256; y++) {
      const grad = g.createLinearGradient(0, 0, 64, 0);
      grad.addColorStop(0, 'rgba(255,255,255,0)'); grad.addColorStop(0.5, `rgba(255,255,255,${((y / 255) ** 1.6 * 0.9).toFixed(3)})`); grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad; g.fillRect(0, y, 64, 1);
    }
    this.wake = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, -0.5), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, opacity: 0.55, depthWrite: false }), 4);
    this.wake.renderOrder = 2; this.wake.frustumCulled = false; this.wake.count = 0;
    this.group.add(this.ships.ferry, this.ships.cargo, this.wake);
  }

  update(player: THREE.Vector3, now = Date.now()) {
    const n = { ferry: 0, cargo: 0 }; let w = 0;
    for (const b of boats(now)) {
      const p = this.place(b.lat, b.lon), y = this.sea();
      if (Math.hypot(p.x - player.x, p.z - player.z) > 14_000) continue;
      const at = new THREE.Vector3(p.x, y + Math.sin(now / 2000 + b.lat) * 0.12, p.z);
      this.q.setFromAxisAngle(this.up, b.heading);
      this.ships[b.kind].setMatrixAt(n[b.kind]++, this.m.compose(at, this.q, this.one));
      if (!b.moving) continue;
      const half = b.kind === 'ferry' ? 45 : 143;
      at.set(p.x - Math.sin(b.heading) * half, y + 0.75, p.z - Math.cos(b.heading) * half);
      this.wake.setMatrixAt(w++, this.m.compose(at, this.q, new THREE.Vector3(b.kind === 'ferry' ? 20 : 30, 1, b.kind === 'ferry' ? 240 : 420)));
    }
    for (const k of ['ferry', 'cargo'] as const) { this.ships[k].count = n[k]; this.ships[k].instanceMatrix.needsUpdate = true; }
    this.wake.count = w; this.wake.instanceMatrix.needsUpdate = true;
  }
}
