// Which offices have their lights on. A project's building is dark while nobody is working in it, and its
// windows come on one by one as agents arrive: more agents, more windows. The buildings draw this in their
// own facade shader (earth/style.ts), which looks up two small textures kept here:
//   uMap    the city from above, one texel per meter or two: which project's building stands there (0: none)
//   uLevel  one texel per project: the share of its windows that are lit right now
// Without a map (projects spread too far apart) the lit bands of city/signals.ts and
// work/offices.ts stay in charge.
import * as THREE from 'three';

/** Projects the map can tell apart (texel values 1..255). */
const MAX = 255;
/** Meters of city one texel may cover before a wall would read its neighbor's office. */
const COARSEST = 2.4;
/** How fast lights follow the work, as a share of the building per second: an office fills in about three seconds. */
const RATE = 0.34;

interface Office { name: string; counts: Map<string, number>; want: number; now: number }

const offices: Office[] = [];
const byName = new Map<string, number>();
const levels = new Uint8Array(256);
const levelTex = new THREE.DataTexture(levels, 256, 1, THREE.RedFormat);
levelTex.needsUpdate = true;
let mapTex = new THREE.DataTexture(new Uint8Array(4), 2, 2, THREE.RedFormat);
mapTex.needsUpdate = true;

export const workLight = {
  uMap: { value: mapTex as THREE.Texture },
  uLevel: { value: levelTex as THREE.Texture },
  /** The map's corner (x, z), one over its size in meters, and how far inside a wall to look (0: no map). */
  uBox: { value: new THREE.Vector4(0, 0, 0, 0) },
  /** How far the rest of the city's own lights are turned down: 0 on the street, 1 from above (fewer and dimmer, so the offices at work stand out). */
  uQuiet: { value: 0 },
  /** How bright a window lit for work is, by day and at night. By day no more than a lamp behind the glass: the wall keeps its color. */
  uGlow: { value: new THREE.Vector2(0.55, 0.95) },
};
/** The map as last drawn (uBox holds it only while the projects are in the world). */
const box = new THREE.Vector4(0, 0, 0, 0);
const EMPTY = new THREE.Vector4(0, 0, 0, 0);
let shown = true;
let version = 0;
const place = () => {
  const next = shown ? box : EMPTY;
  if (!workLight.uBox.value.equals(next)) { workLight.uBox.value.copy(next); version++; }
};

/** How much of an office is lit for a number of agents at work in it. */
const share = (agents: number) => (agents <= 0 ? 0 : Math.min(1, 0.42 + 0.2 * agents));

/** Fill one building outline (x, z pairs, in texels) with a project's number. */
function fill(data: Uint8Array, size: number, ring: number[], value: number) {
  const n = ring.length / 2;
  if (n < 3) return;
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) { lo = Math.min(lo, ring[i * 2 + 1]); hi = Math.max(hi, ring[i * 2 + 1]); }
  const cuts: number[] = [];
  for (let row = Math.max(0, Math.floor(lo)); row <= Math.min(size - 1, Math.ceil(hi)); row++) {
    const y = row + 0.5;
    cuts.length = 0;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const ay = ring[i * 2 + 1], by = ring[j * 2 + 1];
      if ((ay > y) !== (by > y)) cuts.push(ring[i * 2] + ((y - ay) / (by - ay)) * (ring[j * 2] - ring[i * 2]));
    }
    cuts.sort((a, b) => a - b);
    for (let k = 0; k + 1 < cuts.length; k += 2) {
      const from = Math.max(0, Math.round(cuts[k])), to = Math.min(size, Math.round(cuts[k + 1]));
      for (let x = from; x < to; x++) data[row * size + x] = value;
    }
  }
}

/**
 * Say where the projects' buildings stand (each as one or more outlines of x, z pairs in world meters).
 * Call again when they move (the world re-centers on a long flight) or when more of a tower has loaded.
 */
export function setOffices(list: { name: string; rings: number[][] }[]) {
  const keep = new Map(offices.map((o) => [o.name, o]));
  offices.length = 0;
  byName.clear();
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  const drawn = list.filter((o) => o.rings.some((r) => r.length >= 6)).slice(0, MAX);
  for (const o of drawn) for (const r of o.rings) for (let i = 0; i < r.length; i += 2) {
    x0 = Math.min(x0, r[i]); x1 = Math.max(x1, r[i]); z0 = Math.min(z0, r[i + 1]); z1 = Math.max(z1, r[i + 1]);
  }
  const span = Math.max(x1 - x0, z1 - z0) + 40;
  const size = span <= 1500 ? 1024 : 2048;
  if (!drawn.length || span / size > COARSEST) { box.set(0, 0, 0, 0); place(); return; }
  const texel = span / size;
  const ox = (x0 + x1) / 2 - span / 2, oz = (z0 + z1) / 2 - span / 2;
  const data = new Uint8Array(size * size);
  drawn.forEach((o, i) => {
    const old = keep.get(o.name);
    offices.push(old ?? { name: o.name, counts: new Map(), want: 0, now: 0 });
    byName.set(o.name, i);
    for (const r of o.rings) fill(data, size, r.map((v, k) => (v - (k % 2 ? oz : ox)) / texel), i + 1);
  });
  mapTex.dispose();
  mapTex = new THREE.DataTexture(data, size, size, THREE.RedFormat);
  mapTex.needsUpdate = true;
  workLight.uMap.value = mapTex;
  // Look far enough inside the wall to be clear of the outline's edge, whatever the texel size.
  box.set(ox, oz, 1 / span, Math.max(2.5, texel * 2.2));
  version++;
  place();
  write();
}

/** The projects are in the world, or not (you flew to another city: its buildings are nobody's office). */
export function showOffices(on: boolean) {
  if (shown === on) return;
  shown = on;
  place();
}

/** Changes whenever the set of offices drawn this way does, for the lights that are drawn over the others. */
export const officesVersion = () => version;

/** True while this project's own windows show its work, so nothing needs to be drawn over them. */
export function officeLit(name: string) {
  return workLight.uBox.value.w > 0 && byName.has(name);
}

/** The share of a project's windows that are lit right now (null: its building is not drawn this way). */
export function officeLevel(name: string) {
  const i = byName.get(name);
  return i === undefined || !workLight.uBox.value.w ? null : offices[i].now;
}

/** How many agents one source (coding agents, your projects) counts at work in a project's building; the sources add up. */
export function setWorking(name: string, source: string, agents: number) {
  const i = byName.get(name);
  if (i === undefined) return;
  const o = offices[i];
  if (agents > 0) o.counts.set(source, agents); else o.counts.delete(source);
  let all = 0;
  for (const n of o.counts.values()) all += n;
  o.want = share(all);
}

function write() {
  levels.fill(0);
  offices.forEach((o, i) => { levels[i + 1] = Math.round(o.now * 255); });
  levelTex.needsUpdate = true;
}

/** Each frame: lights come on and go out a few windows at a time. */
export function updateWorkLight(dt: number) {
  let moved = false;
  for (const o of offices) {
    if (o.now === o.want) continue;
    const step = RATE * dt;
    o.now = Math.abs(o.want - o.now) <= step ? o.want : o.now + Math.sign(o.want - o.now) * step;
    moved = true;
  }
  if (moved) write();
}
