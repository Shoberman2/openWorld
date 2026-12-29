import * as THREE from 'three';

/*
 * three.js works out in every frame where each object is, unless it is told not to; and when it does so for one, it does
 * so for everything in it. The scene and the groups that only hold a city together never move, and they hold thousands of
 * things, so they are told. What is inside them and does move still moves.
 */

/** These stay where they are from now on. (Whoever does move one calls its `updateMatrix`.) */
export function still(...list: THREE.Object3D[]) {
  for (const o of list) { o.updateMatrix(); o.matrixAutoUpdate = false; }
}

// Whatever is put into something is placed there once, also when that stands still and the thing itself does too.
const add = THREE.Object3D.prototype.add;
THREE.Object3D.prototype.add = function (this: THREE.Object3D, ...list: THREE.Object3D[]) {
  for (const o of list) if (o) o.matrixWorldNeedsUpdate = true;
  return add.apply(this, list);
};
// So is what is in something that was moved and then asked where it is, before the next frame came.
const place = THREE.Object3D.prototype.updateWorldMatrix;
THREE.Object3D.prototype.updateWorldMatrix = function (this: THREE.Object3D, parents: boolean, children: boolean, force?: boolean) {
  if (parents) this.parent?.updateWorldMatrix(true, false);
  const moved = this.matrixWorldNeedsUpdate || this.matrixAutoUpdate;
  place.call(this, false, children, force);
  if (moved && !children) for (const c of this.children) c.matrixWorldNeedsUpdate = true;
};
