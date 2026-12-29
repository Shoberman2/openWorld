import * as THREE from 'three';

/*
 * The light of your robot's rockets, and of the shuttle's engines. How many lights there are is part of every shader of a
 * picture: with one more or less, all those of the city are made anew, and everything stands still for a second or for
 * several. That was so for a step down into the street, where you see through your robot's eyes and he, with his light, is
 * not there; for a look out of a window; and for the shuttle, which brought a second one. So every picture has exactly
 * this one, always. It is dark until something burns, and then it is where that burns.
 */
const glow = new THREE.PointLight(0xffffff, 0, 5, 2);
const flames = new Set<THREE.PointLight>();

/** Something that can burn: it says where, how bright and how far. It does not shine itself (what is not visible is not counted). */
export function flame(color: number, reach: number): THREE.PointLight {
  const light = new THREE.PointLight(color, 0, reach, 2);
  light.visible = false;
  flames.add(light);
  return light;
}
/** For whoever had it, once he is gone for good. (Not `dispose`: a room calls that for every light in it, also for that of somebody who only came to visit.) */
export function burntOut(light: THREE.PointLight) { flames.delete(light); }

const from = new THREE.Vector3(), there = new THREE.Vector3();
/** Called before a frame of `scene`: the light goes to what burns brightest there, as seen by `eye`. (A shuttle far away is not to take it from your feet.) */
export function shine(scene: THREE.Scene, eye: THREE.Object3D) {
  let brightest: THREE.PointLight | null = null, most = 0;
  from.setFromMatrixPosition(eye.matrixWorld);
  for (const light of flames) {
    if (!light.intensity) continue;
    let top = light.parent;
    while (top?.visible && top !== scene) top = top.parent;
    if (top !== scene) continue;
    const bright = light.intensity / Math.max(1, light.getWorldPosition(there).distanceToSquared(from));
    if (bright > most) { most = bright; brightest = light; }
  }
  if (glow.parent !== scene) scene.add(glow);
  glow.intensity = brightest?.intensity ?? 0;
  if (!brightest) return;
  brightest.getWorldPosition(glow.position);
  glow.color.copy(brightest.color);
  glow.distance = brightest.distance;
}

/** Draws `scene` for something else than the frame (what is seen from a window): with the light, but dark. */
export function inTheDark(scene: THREE.Scene, draw: () => void) {
  const { parent, intensity } = glow;
  glow.intensity = 0;
  scene.add(glow);
  try { draw(); } finally { glow.intensity = intensity; parent?.add(glow); }
}
