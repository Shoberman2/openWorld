// The landmark models. Each builder works in a model frame: y up from the ground (0), x along the
// landmark's east axis, z along its south axis (so -z is the landmark's "north", its bearing). Builders
// that know the real outline from the map get the claimed footprints (`rings`) in that frame.
import * as THREE from 'three';
import { built, merged, placed, rect, solidMat, type Built } from './kit.ts';
import './nyc-styles.ts';
import { BRIDGE_BUILDERS } from './bridges.ts';
import { EXACT_BUILDERS } from './exact-models.ts';
import { PLACE_BUILDERS } from './exact-places.ts';
import { PARK_BUILDERS } from './exact-parks.ts';
import { memorialPool } from './memorial-pools.ts';
import { MONUMENT_BUILDERS } from './monuments.ts';
import { MEADOW_BUILDERS } from './monuments-parks.ts';
import { CHURCH_BUILDERS } from './monuments-churches.ts';
import { CITY_BUILDERS } from './monuments-city.ts';
import { TEMPLE_BUILDERS } from './monuments-temples.ts';
import { FAMOUS_BUILDERS } from './monuments-famous.ts';
import { HALL_BUILDERS } from './monuments-halls.ts';
import { SHIP_BUILDERS } from './monuments-ship.ts';
import { TOWER_BUILDERS } from './exact-towers.ts';
import { plaza } from './plaza.ts';
import { pulitzer, shermanMonument } from './grand-army-plaza.ts';

export interface BuildCtx {
  /** Claimed map footprints in the model frame (empty when the map has none here). */
  rings: { ring: number[]; holes: number[][]; y0: number; y1: number }[];
  /** Lowest point a claimed part starts at (a tower standing on a podium starts there). */
  minY: number;
}

type Builder = (c: BuildCtx) => Built;

const COPPER = () => solidMat('copper', 0x6fa58e, 0.6, 0.25);
const GRANITE = () => solidMat('granite', 0xc9c2b4, 0.85, 0);

function mesh(g: THREE.BufferGeometry, m: THREE.Material, b: Built, detail = false) {
  const x = new THREE.Mesh(g, m);
  x.castShadow = true; x.receiveShadow = true;
  b.group.add(x);
  if (detail) b.detail.push(x);
  return x;
}

// ------------------------------------------------------------------ shared pieces

const WATER = () => solidMat('lm-water', 0x5f8296, 0.06, 0.35);

/** A rectangular basin: granite rim, water surface, a row of jets. */
function fountain(b: Built, cx: number, cz: number, w: number, d: number, jets = 0) {
  const rim: THREE.BufferGeometry[] = [];
  const t = 0.45, h = 0.5;
  rim.push(new THREE.BoxGeometry(w, h, t).translate(cx, h / 2, cz - d / 2 + t / 2), new THREE.BoxGeometry(w, h, t).translate(cx, h / 2, cz + d / 2 - t / 2));
  rim.push(new THREE.BoxGeometry(t, h, d).translate(cx - w / 2 + t / 2, h / 2, cz), new THREE.BoxGeometry(t, h, d).translate(cx + w / 2 - t / 2, h / 2, cz));
  const rm = merged(rim, GRANITE()); b.group.add(rm); b.detail.push(rm);
  mesh(new THREE.BoxGeometry(w - t * 2, 0.05, d - t * 2).translate(cx, h - 0.12, cz), WATER(), b, true);
  if (jets) {
    const js: THREE.BufferGeometry[] = [];
    for (let k = 0; k < jets; k++) js.push(new THREE.CylinderGeometry(0.03, 0.08, 1.4, 6).translate(cx - w / 2 + 0.9 + ((w - 1.8) * (k + 0.5)) / jets, h + 0.6, cz));
    const jm = merged(js, solidMat('lm-jet', 0xf4f8fa, 0.2, 0, 0xffffff, 0.15)); b.group.add(jm); b.detail.push(jm);
  }
}

/** A front face with an arched opening, extruded from z0 to z1 (opening runs along z). */
function archSlab(w: number, h: number, ow: number, spring: number, z0: number, z1: number) {
  const s = new THREE.Shape();
  const r = ow / 2;
  s.moveTo(-w / 2, 0); s.lineTo(-r, 0);
  s.lineTo(-r, spring); s.absarc(0, spring, r, Math.PI, 0, true); s.lineTo(r, 0);
  s.lineTo(w / 2, 0); s.lineTo(w / 2, h); s.lineTo(-w / 2, h); s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: z1 - z0, bevelEnabled: false, curveSegments: 16 }).translate(0, 0, z0);
}

// ------------------------------------------------------------------ Fifth Avenue at 59th

/** Rockefeller Center's Channel Gardens: the six pools with their fountainheads, and the planted beds. */
const channelGardens: Builder = () => {
  const b = built();
  // The promenade runs west (−x) from Fifth Avenue down to the Lower Plaza; beds and pools in a line.
  for (let k = 0; k < 6; k++) {
    const x = 23 - k * 9.6;
    const beds = [new THREE.BoxGeometry(9, 0.6, 2.4).translate(x, 0.3, -4.2), new THREE.BoxGeometry(9, 0.6, 2.4).translate(x, 0.3, 4.2)];
    const bm = merged(beds, GRANITE()); b.group.add(bm); b.detail.push(bm);
    // Seasonal planting on the beds.
    const fl = merged([new THREE.BoxGeometry(8.4, 0.25, 1.9).translate(x, 0.72, -4.2), new THREE.BoxGeometry(8.4, 0.25, 1.9).translate(x, 0.72, 4.2)], solidMat('cg-flowers', [0x6f9a3c, 0xc94a6a, 0xe0b23a][k % 3], 0.9, 0));
    b.group.add(fl); b.detail.push(fl);
    fountain(b, x, 0, 8, 2.6, 0);
    mesh(new THREE.ConeGeometry(0.35, 0.9, 8).translate(x + 3.3, 0.9, 0), COPPER(), b, true);
  }
  return b;
};

// ------------------------------------------------------------------ Washington Square

/**
 * Washington Square Arch (1895): 77 feet high with its attic (the survey has the roof behind it, 20.8 m), the opening 30 feet wide and
 * 47 high. Middle and turn are the survey's, the reliefs after photographs.
 */
const washArch: Builder = () => {
  const b = built(), W = 18.9, H = 23.5, D = 4.6, ow = 9.1, spring = 14.3 - ow / 2, m = solidMat('ex-arch', 0xb4aea2, 0.85, 0), light = solidMat('ex-arch-light', 0xc4beb2, 0.82, 0), pier = (W - ow) / 2, px = ow / 2 + pier / 2;
  mesh(archSlab(W, H - 4.6, ow, spring, -D / 2, D / 2), m, b);
  const L: THREE.BufferGeometry[] = [], box = (w: number, h: number, d: number, x: number, y: number, z = 0) => L.push(new THREE.BoxGeometry(w, h, d).translate(x, y, z));
  // Cornice with its frieze under it, the attic between two blocks, the band where the arch begins, and the piers' feet.
  box(W + 0.3, 0.35, D + 0.3, 0, H - 6.6); box(W + 0.5, 0.4, D + 0.5, 0, H - 5); box(W + 1.7, 0.6, D + 1.7, 0, H - 4.4); box(W - 0.3, 3.4, D - 0.4, 0, H - 2.4); box(W + 0.1, 0.7, D + 0.1, 0, H - 0.35);
  for (const s of [-1, 1]) { box(3.6, 2.4, D - 0.1, s * (W / 2 - 2), H - 2.5); box(pier + 0.5, 0.5, D + 0.5, s * px, spring); box(pier + 0.7, 1.6, D + 0.7, s * px, 0.8); box(pier + 0.4, 0.3, D + 0.4, s * px, 1.75); }
  for (const f of [-1, 1]) {
    const z = f * (D / 2 + 0.06), rot = f < 0 ? Math.PI : 0;
    // The arch's own ring and the eagle on its keystone; winged figures fill the corners over it; panels with wreaths on the piers.
    const ring = new THREE.Shape(); ring.absarc(0, 0, ow / 2 + 0.95, 0, Math.PI, false); ring.absarc(0, 0, ow / 2, Math.PI, 0, true);
    L.push(placed(new THREE.ExtrudeGeometry(ring, { depth: 0.22, bevelEnabled: false, curveSegments: 20 }), 0, spring, f * D / 2, rot));
    box(1.3, 2.3, 0.8, 0, 14.9, z + f * 0.2); L.push(new THREE.SphereGeometry(0.55, 8, 6).scale(1.5, 1, 0.8).translate(0, 16, z + f * 0.55));
    for (const s of [-1, 1]) {
      const c = new THREE.Shape([new THREE.Vector2(s * 1.5, 6.1), new THREE.Vector2(s * 4.95, 6.1), new THREE.Vector2(s * 5.6, 5.4), new THREE.Vector2(s * 5.6, 0.9), new THREE.Vector2(s * 5.35, 2.2), new THREE.Vector2(s * 4.1, 4.3), new THREE.Vector2(s * 2.6, 5.4)]);
      L.push(placed(new THREE.ExtrudeGeometry(c, { depth: 0.12, bevelEnabled: false }), 0, spring + 0.2, f * D / 2, rot));
      box(3.1, 3.4, 0.14, s * px * 1.02, spring + 3.2, z); L.push(new THREE.TorusGeometry(1, 0.2, 6, 20).translate(s * px * 1.02, spring + 3.2, z + f * 0.1));
    }
  }
  const relief = merged(L, light); b.group.add(relief);
  // Washington as commander and as president, each before two allegories, on the side of Fifth Avenue.
  const st: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) { const x = s * px; st.push(new THREE.BoxGeometry(2.6, 1, 1.2).translate(x, 2.1, -D / 2 - 0.7), new THREE.CylinderGeometry(0.42, 0.62, 2.7, 10).translate(x, 3.95, -D / 2 - 0.75), new THREE.SphereGeometry(0.62, 10, 8).scale(1, 0.7, 0.7).translate(x, 5.2, -D / 2 - 0.75), new THREE.SphereGeometry(0.32, 10, 8).translate(x, 5.85, -D / 2 - 0.75), new THREE.BoxGeometry(3, 4.6, 0.25).translate(x, 4.6, -D / 2 - 0.1)); }
  const sm = merged(st, light); b.group.add(sm); b.detail.push(sm);
  for (const s of [-1, 1]) b.solids.push({ ring: rect(pier, D, s * px, 0), y0: 0, y1: H });
  b.solids.push({ ring: rect(W, D), y0: 14.3, y1: H });
  return b;
};

export const BUILDERS: Record<string, Builder> = {
  channelGardens, washArch, plaza,
  // The bridges (each by its name in build/nyc-bridges.ts).
  ...Object.fromEntries(Object.entries(BRIDGE_BUILDERS).map(([id, b]) => [`bridge:${id}`, b])),
  // Those on their own measured shape, and at their measured places.
  ...EXACT_BUILDERS, ...PLACE_BUILDERS, ...PARK_BUILDERS, ...TOWER_BUILDERS, ...MONUMENT_BUILDERS, ...MEADOW_BUILDERS, ...CHURCH_BUILDERS, ...CITY_BUILDERS, ...TEMPLE_BUILDERS, ...FAMOUS_BUILDERS, ...SHIP_BUILDERS, ...HALL_BUILDERS, memorialPool,
  // The square in front of the Plaza Hotel.
  pulitzer, sherman: shermanMonument,
};
