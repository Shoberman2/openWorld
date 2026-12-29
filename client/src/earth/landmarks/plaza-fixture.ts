// For the tests of the hand-measured models: looks at a finished model from the side, at one height, and tells what is seen.
import * as THREE from 'three';

export interface Seen { name: string; at: number }
/** Everything that is drawn in a model, cut at height `y`: what somebody sees who looks along x or z, from `from` in direction `dir`. */
export function cut(model: THREE.Object3D, y: number) {
  const segs: { name: string; a: [number, number]; b: [number, number] }[] = [], p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  model.updateMatrixWorld(true);
  model.traverseVisible((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh || !m.geometry.index) return;
    const pos = m.geometry.attributes.position, idx = m.geometry.index;
    for (let i = 0; i < idx.count; i += 3) {
      let lo = Infinity, hi = -Infinity;
      for (let k = 0; k < 3; k++) { p[k].fromBufferAttribute(pos, idx.getX(i + k)).applyMatrix4(m.matrixWorld); lo = Math.min(lo, p[k].y); hi = Math.max(hi, p[k].y); }
      if (lo > y || hi < y || lo === hi) continue;
      const e: [number, number][] = [];
      for (let k = 0; k < 3; k++) { const a = p[k], b = p[(k + 1) % 3]; if ((a.y > y) !== (b.y > y)) { const t = (y - a.y) / (b.y - a.y); e.push([a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t]); } }
      if (e.length === 2) segs.push({ name: m.name, a: e[0], b: e[1] });
    }
  });
  /** The first thing met on a line at `u` (z when looking along x, x when looking along z), seen from the positive (1) or negative (-1) side; what lies further out than `within` is looked past. */
  return (axis: 'x' | 'z', side: 1 | -1, u: number, within = Infinity): Seen | null => {
    const d = axis === 'x' ? 0 : 1, c = 1 - d; let best: Seen | null = null;
    for (const s of segs) {
      const a = s.a[c], b = s.b[c]; if ((a > u) === (b > u)) continue;
      const at = s.a[d] + (s.b[d] - s.a[d]) * (u - a) / (b - a);
      if (Math.abs(at) > within) continue;
      if (!best || at * side > best.at * side) best = { name: s.name, at };
    }
    return best;
  };
}
/** How many separate stretches of `what` one passes from u0 to u1 (narrower ones than `least` do not count). */
export function runs(look: ReturnType<typeof cut>, axis: 'x' | 'z', side: 1 | -1, u0: number, u1: number, what: RegExp, least = 0.15) {
  let n = 0, since = 0; const step = 0.05;
  for (let u = u0; u <= u1 + step; u += step) { const s = u <= u1 ? look(axis, side, u) : null; if (s && what.test(s.name)) since += step; else { if (since >= least) n++; since = 0; } }
  return n;
}
export function measure(model: THREE.Object3D) {
  let triangles = 0, meshes = 0; model.traverseVisible((o) => { const m = o as THREE.Mesh; if (m.isMesh) { meshes++; triangles += (m.geometry.index?.count ?? 0) / 3; } });
  return { triangles, meshes, box: new THREE.Box3().setFromObject(model) };
}
