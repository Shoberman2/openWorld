// The Plaza Hotel (1907, with its annex of 1921), built from measurements: see plaza-facts.ts for the numbers and where they
// come from. Near by it is real geometry in a handful of meshes; further off a light copy with painted walls takes over.
import * as THREE from 'three';
import { built, type Built } from './kit.ts';
import { street } from './plaza-door.ts';
import { PLANE, PLATFORMS, PORCH, PORTICO, ROOF, WING, up } from './plaza-facts.ts';
import { court, eastFront, lowerFloors, northFront, pavilionTops, southFront, turrets } from './plaza-fronts.ts';
import { farly, paintMore } from './plaza-far.ts';
import { plazaMats } from './plaza-look.ts';
import { parts, resetWindows, type Parts } from './plaza-parts.ts';
import { roofs } from './plaza-roof.ts';

/** The near model's steps: each takes a few milliseconds, so that a frame has time for one of them. */
const STEPS: ((p: Parts) => void)[] = [lowerFloors, eastFront, northFront, southFront, turrets, (p) => { pavilionTops(p); court(p); }, roofs, street];
const KEYS: (keyof Parts)[] = ['stone', 'trim', 'gold', 'brick', 'glass', 'globe', 'tile', 'flag'];
/** Builds the near model in pieces: call it until it returns true. */
function* nearly(g: THREE.Group) {
  const p = parts(), m = plazaMats(); resetWindows();
  for (const f of STEPS) { f(p); yield; }
  for (const k of KEYS) if (p[k].verts) { g.add(p[k].mesh(m[k], `plaza-${k}`, k !== 'globe' && k !== 'glass')); yield; }
}
/** Everything of the near model at once, in one mesh per material. */
export function plazaNear() { const g = new THREE.Group(); g.name = 'plaza-near'; for (const _ of nearly(g)) { /* all of it now */ } return g; }

/** From here on the light copy is drawn; the near model is made ready a little before that. */
export const SWITCH = 350, READY = 560, EDGE = 18;
/**
 * The two models in one place. Once a frame three.js asks it how far the camera is (as it does for every LOD). It builds the
 * light copy first and paints its walls, builds the near model when you come close, both in slices, and swaps the two only
 * when the near one is complete.
 */
export class Plaza extends THREE.LOD {
  private far = new THREE.Group(); private near: THREE.Group | null = null; private close = false; private eye = new THREE.Vector3();
  private work: Iterator<unknown> | null = farly(this.far); private painting = true;
  constructor() {
    super(); this.name = 'plaza-hotel'; this.far.name = 'plaza-far';
    // Its size, for whoever measures it before anything is built.
    const size = new THREE.Mesh(new THREE.BoxGeometry(92, 100, 72).translate(0, 49, 0)); size.name = 'plaza-size'; size.visible = false; this.add(size, this.far);
  }
  update(camera: THREE.Camera) {
    this.eye.setFromMatrixPosition(camera.matrixWorld); this.worldToLocal(this.eye);
    // To the walls, not to the middle of the block.
    const d = Math.hypot(Math.max(0, Math.abs(this.eye.x) - 42), Math.max(0, this.eye.y - 85), Math.max(0, Math.abs(this.eye.z) - 31));
    if (this.work) { if (this.work.next().done) { this.work = null; this.updateMatrixWorld(true); } }
    else if (this.painting) this.painting = paintMore();
    else if (!this.near && d < READY) { this.near = new THREE.Group(); this.near.name = 'plaza-near'; this.near.visible = false; this.add(this.near); this.work = nearly(this.near); }
    const want = d < SWITCH + (this.close ? EDGE : -EDGE);
    if (!want || (this.near && !this.work)) this.close = want;
    if (this.near) this.near.visible = this.close; this.far.visible = !this.close;
  }
}
/** One for all: the world is laid out anew on long trips, but the hotel stays the same. */
let hotel: Plaza | null = null;

export function plaza(): Built {
  const b = built(), block = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number) => b.solids.push({ ring: [x0, z0, x1, z0, x1, z1, x0, z1], y0, y1 });
  hotel ??= new Plaza(); b.group.add(hotel);
  // What you walk (or fly) into: the three wings, the low part in the court, the portico and the porch.
  const { flat, court: low } = ROOF, E = PLANE.east + PLANE.foot;
  block(PLANE.west, 21.4, PLANE.north - 0.2, -8, -3, 66); block(21.4, E, PLANE.north - 0.2, PLANE.south + 0.2, -3, 68); block(PLANE.annexWest, 21.4, 9.3, PLANE.annex + 0.1, -3, 67);
  block(PLANE.west, 21.4, -26, -8, 66, 82); block(21.4, 37, -26, 26, 68, 82); block(PLANE.annexWest, 21.4, 9.3, 25, 67, 82); block(WING.x0, 21.4, -8, 28.9, -3, up(low)); block(WING.x0, PLANE.annexWest, WING.z0, PLANE.annex + 0.1, -3, up(WING.roof));
  block(E, PORTICO.front, -PORTICO.half - 0.25, PORTICO.half - 0.25, -3, PORTICO.rail); block(PORCH.x0 - 0.3, PORCH.x1 + 0.3, PORCH.front - 0.4, PLANE.north, -3, up(9.1));
  for (const [x0, x1, z0, z1] of PLATFORMS) block(x0, x1, z0, z1, 82, up(flat));
  return b;
}
