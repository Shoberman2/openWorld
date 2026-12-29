import * as THREE from 'three';

/**
 * The same shape with equal corners stored once. The graphics card works out every corner of a picture and keeps them
 * all until it is drawn: for a wood of trees whose trunks have each corner six times that is a hundred megabytes. Only
 * corners that are equal in everything are shared, and the triangles stay in their order: it looks as it did.
 */
export function weld(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const names = Object.keys(g.attributes), lists = names.map((name) => g.attributes[name] as THREE.BufferAttribute), n = lists[0].count;
  // (Compared by their bits.)
  const bits = lists.map(({ array: a, itemSize }) => ({ size: itemSize, of: a instanceof Float32Array ? new Uint32Array(a.buffer, a.byteOffset, a.length) : a }));
  const same = (i: number, j: number) => bits.every(({ size, of }) => { for (let c = 0; c < size; c++) if (of[i * size + c] !== of[j * size + c]) return false; return true; });
  const room = 2 ** Math.ceil(Math.log2(n * 2 + 1)), table = new Int32Array(room).fill(-1), to = new Uint32Array(n), first: number[] = [];
  for (let i = 0; i < n; i++) {
    let h = 0;
    for (const { size, of } of bits) for (let c = 0; c < size; c++) { h = Math.imul(h ^ of[i * size + c], 0x9e3779b1); h ^= h >>> 15; }
    let k = h & (room - 1);
    while (table[k] >= 0 && !same(first[table[k]], i)) k = (k + 1) & (room - 1);
    if (table[k] < 0) table[k] = first.push(i) - 1;
    to[i] = table[k];
  }
  const out = new THREE.BufferGeometry();
  names.forEach((name, k) => {
    const { array, itemSize, normalized } = lists[k], kept = new (array.constructor as Float32ArrayConstructor)(first.length * itemSize);
    first.forEach((i, at) => { for (let c = 0; c < itemSize; c++) kept[at * itemSize + c] = array[i * itemSize + c]; });
    out.setAttribute(name, new THREE.BufferAttribute(kept, itemSize, normalized));
  });
  const index = g.index;
  out.setIndex(index ? Array.from(index.array, (i) => to[i]) : [...to]);
  g.dispose();
  return out;
}
