import * as THREE from 'three';
import { weld } from './weld.ts';

/*
 * A figure (or a car) is built from many small parts on joints. Drawn part by part it is some twenty things to draw,
 * twenty more for its shadow and twenty more for the shape that shows through a house. In one piece, the parts of one
 * material are one mesh over the same joints: they move as they did and look as they did, and one mesh casts the
 * shadow of them all.
 */

const inverse = new THREE.Matrix4(), place = new THREE.Matrix4();

/** The joints as the skin needs them: measured from the figure itself, so the numbers stay small, and exact, wherever in the world it is. */
class Joints extends THREE.Skeleton {
  private root: THREE.Object3D;
  constructor(root: THREE.Object3D, joints: THREE.Object3D[]) {
    super(joints as THREE.Bone[], joints.map(() => new THREE.Matrix4()));
    this.root = root;
  }
  update() {
    inverse.copy(this.root.matrixWorld).invert();
    this.bones.forEach((joint, i) => place.multiplyMatrices(inverse, joint.matrixWorld).toArray(this.boneMatrices!, i * 16));
    if (this.boneTexture) this.boneTexture.needsUpdate = true;
  }
}

class Skinned extends THREE.SkinnedMesh {
  constructor(private root: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, joints: Joints, around: THREE.Sphere) {
    super(geometry, material);
    this.bindMode = THREE.DetachedBindMode;
    this.bind(joints, new THREE.Matrix4());
    this.boundingSphere = around;
    this.matrixAutoUpdate = false;
  }
  /** (It is measured in the pose it has, not in the one it was first asked in.) */
  updateMatrixWorld(force?: boolean) { super.updateMatrixWorld(force); (this as { boundingBox: THREE.Box3 | null }).boundingBox = null; }
  /** For whoever measures it or points at it: a corner is where the screen has it. */
  applyBoneTransform<V extends THREE.Vector3 | THREE.Vector4>(index: number, target: V): V {
    const joint = this.skeleton.bones[this.geometry.attributes.skinIndex.getX(index)];
    target.applyMatrix4(place.copy(this.root.matrixWorld).invert().multiply(joint.matrixWorld));
    return target;
  }
}

interface Part { mesh: THREE.Mesh; joint: number }
const colorOf = (m: THREE.Mesh) => (m.material as THREE.MeshStandardMaterial).color;

/** One shape out of many parts, every corner marked with the joint it moves with: first what is seen of it, then what only its shadow and its outline need. */
function shape(seen: Part[], more: Part[], material: THREE.Material): { geometry: THREE.BufferGeometry; seen: number; from: number; all: number } {
  const all = [...seen, ...more], first = seen[0].mesh.geometry.attributes, joined = new THREE.BufferGeometry();
  const count = all.reduce((n, p) => n + p.mesh.geometry.attributes.position.count, 0);
  const kept = Object.keys(first).filter((name) => (name !== 'uv' || !!(material as THREE.MeshStandardMaterial).map) && seen.every((p) => p.mesh.geometry.attributes[name]));
  const data = new Map(kept.map((name) => [name, { size: first[name].itemSize, to: new Float32Array(count * first[name].itemSize) }]));
  if (material.vertexColors && !data.has('color')) data.set('color', { size: 3, to: new Float32Array(count * 3) });
  const joints = new Uint8Array(count * 4), weights = new Uint8Array(count * 4), index: number[] = [];
  let at = 0, drawn = 0, from = -1;
  all.forEach(({ mesh, joint }, k) => {
    if (from < 0 && mesh.castShadow) from = index.length;
    const part = mesh.geometry.clone().applyMatrix4(mesh.matrix), n = part.attributes.position.count;
    for (const [name, { size, to }] of data) {
      const have = part.attributes[name];
      for (let i = 0; i < n; i++) {
        if (have) for (let c = 0; c < size; c++) to[(at + i) * size + c] = have.getComponent(i, c);
        else if (name === 'color') colorOf(mesh)?.toArray(to, (at + i) * 3);
      }
    }
    for (let i = 0; i < n; i++) { joints[(at + i) * 4] = joint; weights[(at + i) * 4] = 255; }
    for (let i = 0; i < (part.index?.count ?? n); i++) index.push(at + (part.index ? part.index.getX(i) : i));
    at += n;
    part.dispose();
    if (k === seen.length - 1) drawn = index.length;
  });
  for (const [name, { size, to }] of data) joined.setAttribute(name, new THREE.BufferAttribute(to, size));
  joined.setAttribute('skinIndex', new THREE.BufferAttribute(joints, 4));
  joined.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4, true));
  joined.setIndex(index);
  const geometry = weld(joined);
  geometry.setDrawRange(0, drawn);
  return { geometry, seen: drawn, from: Math.max(from, 0), all: index.length };
}

export type Shape = ReturnType<typeof shape>;
export interface OnePiece {
  /** What is drawn now, one mesh for each material. The first casts the shadow of all of it. */
  meshes: THREE.SkinnedMesh[];
  /** All of it once more in another material: its outline. */
  outline(material: THREE.Material): THREE.SkinnedMesh;
  dispose(): void;
}

/**
 * Joins the parts under `root` that never change but for the joint they sit on. `of` says what each is drawn with from
 * now on ('itself': it stays a mesh of its own, only its shadow is cast with the rest; null: it is left alone, as is
 * everything hidden). `around` is a ball around it in any pose, seen from its root. Figures built alike share their
 * shapes through `shared`.
 */
export function onePiece(root: THREE.Object3D, o: { of(part: THREE.Mesh): THREE.Material | 'itself' | null; around: THREE.Sphere; shared?: { all: Map<string, Shape[]>; key: string } }): OnePiece {
  const joints: THREE.Object3D[] = [], sets: { material: THREE.Material; parts: Part[] }[] = [], apart: Part[] = [];
  const walk = (parent: THREE.Object3D) => {
    for (const child of parent.children) {
      if (!child.visible) continue;
      const mesh = child as THREE.Mesh, to = mesh.isMesh ? o.of(mesh) : null;
      if (to) {
        mesh.updateMatrix();
        if (!joints.includes(parent)) joints.push(parent);
        const part = { mesh, joint: joints.indexOf(parent) };
        if (to === 'itself') apart.push(part);
        else {
          // (Alike in everything a mesh says about itself, or they would not look as they did.)
          const set = sets.find((s) => s.material === to && s.parts[0].mesh.receiveShadow === mesh.receiveShadow && s.parts[0].mesh.renderOrder === mesh.renderOrder);
          if (set) set.parts.push(part); else sets.push({ material: to, parts: [part] });
        }
      }
      walk(child);
    }
  };
  walk(root);
  const size = (s: { parts: Part[] }) => s.parts.reduce((n, p) => n + p.mesh.geometry.attributes.position.count, 0), casts = (p: Part) => p.mesh.castShadow;
  const all = sets.sort((a, b) => size(b) - size(a));
  // The first holds every part that casts a shadow: its own, those that cast none ahead of them, and then the others'.
  all[0].parts.sort((a, b) => Number(casts(a)) - Number(casts(b)));
  const rest = [...all.slice(1).flatMap((s) => s.parts), ...apart].filter(casts);
  let shapes = o.shared?.all.get(o.shared.key);
  if (!shapes) {
    shapes = all.map((s, i) => shape(s.parts, i ? [] : rest, s.material));
    o.shared?.all.set(o.shared.key, shapes);
  }
  const rig = new Joints(root, joints), made = shapes, whole = made[0];
  const look = () => { whole.geometry.setDrawRange(0, whole.seen); }, cast = () => { whole.geometry.setDrawRange(whole.from, whole.all - whole.from); };
  const mesh = (s: Shape, material: THREE.Material, renderOrder: number) => {
    const m = new Skinned(root, s.geometry, material, rig, o.around);
    m.renderOrder = renderOrder;
    root.add(m);
    return m;
  };
  const meshes = all.map((s, i) => {
    const m = mesh(made[i], s.material, s.parts[0].mesh.renderOrder);
    m.receiveShadow = s.parts[0].mesh.receiveShadow;
    m.castShadow = !i;
    return m;
  });
  meshes[0].onBeforeShadow = cast;
  meshes[0].onAfterShadow = look;
  for (const s of all) for (const p of s.parts) p.mesh.removeFromParent();
  for (const p of apart) { p.mesh.castShadow = false; p.mesh.matrixAutoUpdate = false; }
  return {
    meshes,
    outline(material) {
      const m = mesh(whole, material, 0);
      m.onBeforeRender = cast;
      m.onAfterRender = look;
      return m;
    },
    dispose() {
      rig.dispose();
      if (!o.shared) for (const s of made) s.geometry.dispose();
    },
  };
}
