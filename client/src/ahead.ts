import * as THREE from 'three';

/*
 * A picture that was painted anew goes to the graphics card when something is drawn with it: in the middle of drawing the
 * city. Apple's cards, and those of phones, then put the half-drawn city away and fetch it back, once for each of them. A
 * dozen agents who read, with eyes that move, took six times as long as the city itself. So these go before it is begun.
 */
const waiting = new Map<THREE.Mesh, THREE.Texture>(), view = new THREE.Frustum(), seen = new THREE.Matrix4();

/** This picture was painted anew, and this is what it is seen on. (What that is made of need not say which picture it is: in the opened building it is a drawing of its own.) */
export function repainted(picture: THREE.Texture, on: THREE.Mesh) { waiting.set(on, picture); }

/** Called before a frame of `scene` is begun: sends the pictures that are seen in it. The others wait until they are. */
export function sendAhead(renderer: Pick<THREE.WebGLRenderer, 'initTexture'>, scene: THREE.Scene, camera: THREE.Camera) {
  if (!waiting.size) return;
  view.setFromProjectionMatrix(seen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
  for (const [mesh, picture] of waiting) {
    let top: THREE.Object3D = mesh, shown = mesh.visible;
    while (top.parent) { top = top.parent; shown &&= top.visible; }
    // (What is in another place is sent when that is drawn: the floors of a building have a picture of their own.)
    if ((top as THREE.Scene).isScene && !(top === scene && shown && view.intersectsObject(mesh))) continue;
    waiting.delete(mesh);
    if (top === scene) renderer.initTexture(picture);
  }
}
