// Every vehicle on the road, drawn: one instanced body and one instanced set of lamps per kind of vehicle, however
// many there are and whatever each of them is doing.
import * as THREE from 'three';
import { carLampMaterial, carPaintMaterial } from './carPaint.ts';

/** What a car is doing, as it shows. */
export interface Pose {
  /** How far the front wheels are turned (radians, left is positive), and how far the wheels have rolled (radians). */
  steer: number; spin: number;
  /** How much the body noses down (braking) and leans (its left side up), as slopes. */
  dive: number; lean: number;
  /** Its brake lamps are lit; and the indicator that is lit right now (1 left, -1 right, 0 none). */
  brake: boolean; signal: number;
}

interface Kind { body: THREE.InstancedMesh; lamps: THREE.InstancedMesh; drive: THREE.InstancedBufferAttribute; lamp: THREE.InstancedBufferAttribute; n: number }

/** The same geometry with an instance's own data beside it (its vertices are shared, so a model can be in use twice). */
function dressed(geo: THREE.BufferGeometry, own: Record<string, THREE.BufferAttribute>) {
  const g = new THREE.BufferGeometry();
  for (const name in geo.attributes) g.setAttribute(name, geo.attributes[name]);
  for (const name in own) g.setAttribute(name, own[name]);
  g.setIndex(geo.index);
  return g;
}

export class CarFleet<Id extends string> {
  readonly group = new THREE.Group();
  private kinds = new Map<Id, Kind>();

  constructor(types: { id: Id; body: THREE.BufferGeometry; lights: THREE.BufferGeometry }[], room: Record<Id, number>, lite: boolean, night: { value: number }) {
    const paint = carPaintMaterial(lite), glow = carLampMaterial(night);
    for (const t of types) {
      const n = Math.max(1, room[t.id]);
      const drive = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
      const lamp = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
      const body = new THREE.InstancedMesh(dressed(t.body, { aDrive: drive }), paint, n), lamps = new THREE.InstancedMesh(dressed(t.lights, { aDrive: drive, aLamp: lamp }), glow, n);
      body.count = lamps.count = 0;
      // The two always stand in the same place: one set of matrices, sent to the GPU once.
      lamps.instanceMatrix = body.instanceMatrix.setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
      body.setColorAt(0, new THREE.Color(0xffffff));
      body.castShadow = true;
      body.frustumCulled = lamps.frustumCulled = false;
      this.kinds.set(t.id, { body, lamps, drive, lamp, n: 0 });
      this.group.add(body, lamps);
    }
  }

  /** A new frame: nothing is drawn but what is added from here on. */
  begin() { for (const k of this.kinds.values()) k.n = 0; }

  add(id: Id, at: THREE.Matrix4, paint: THREE.Color, p: Pose) {
    const k = this.kinds.get(id)!, i = k.n++;
    k.body.setMatrixAt(i, at);
    k.body.setColorAt(i, paint);
    k.drive.setXYZW(i, p.steer, p.spin, p.dive, p.lean);
    k.lamp.setXY(i, p.brake ? 1 : 0, p.signal);
  }

  end() {
    for (const k of this.kinds.values()) {
      k.body.count = k.lamps.count = k.n;
      k.body.instanceMatrix.needsUpdate = k.drive.needsUpdate = k.lamp.needsUpdate = true;
      if (k.body.instanceColor) k.body.instanceColor.needsUpdate = true;
    }
  }
}
