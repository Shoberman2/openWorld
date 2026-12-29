// Streams map tiles around the player: detailed chunks nearby (walkable, with traffic), lighter ones
// further out (buildings and painted ground), swapped as you move. Meshes come from the workers.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Colliders } from '../player.ts';
import { radialTex } from '../picture.ts';
import { quality, shared } from '../engine.ts';
import type { GeoFrame } from './frame.ts';
import type { Pool } from './pool.ts';
import type { ChunkOut, EdgeData, FootprintData, MeshData } from './build/types.ts';
import { highestAt, OVER, type Underfoot } from './build/underfoot.ts';
import { RoadNet, signalState } from './net.ts';
import { neutral, NEUTRAL_SHADE } from './shade.ts';
import { AS_SEEN, MATS, layPhoto, buildingMaterial, coniferTree, farMask, groundMaterial, ironMaterial, lampGeometries, lampPoolTexture, lollipopTree, PROP_COLLIDE, propGeometries, propMat, shopSignMaterial, shoreMaterial, treeMat, waterMaterial } from './style.ts';
import { weld } from '../weld.ts';
import { ParkLayer, setParkViewer } from './parks.ts';
import { LandmarkLayer } from './landmarks/index.ts';
import { lights } from '../post/lights.ts';

export const Z = 14;
/** Raised sidewalks stand this far above the road, and roads are drawn this far above the ground (both match the chunk builder). */
export const CURB = 0.14, LIFT = 0.1;

const distTo = (x: number, z: number, r: { x0: number; z0: number; size: number }) => Math.hypot(Math.max(r.x0 - x, 0, x - (r.x0 + r.size)), Math.max(r.z0 - z, 0, z - (r.z0 + r.size)));
/** The tiles that `r` meters around (x, z) reach into. */
function tilesAround(frame: GeoFrame, x: number, z: number, r: number) {
  const c = frame.tileAt(Z, x, z), R = Math.ceil(r / frame.tileSize(Z)) + 1, all: [number, number][] = [];
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) if (distTo(x, z, frame.tileRect(Z, c.tx + dx, c.ty + dy)) <= r) all.push([c.tx + dx, c.ty + dy]);
  return all;
}
function tileJob(frame: GeoFrame, e0: number, tx: number, ty: number, lod: 0 | 1) {
  const rc = frame.tileRect(Z, tx, ty);
  return { z: Z, tx, ty, lod, k: frame.k, e0 };
}
/** Begins with the tiles around the start, before there is a world to put them in. */
export function tilesAhead(pool: Pool, frame: GeoFrame, e0: number, r: number) {
  for (const [tx, ty] of tilesAround(frame, 0, 0, r)) pool.ahead(tileJob(frame, e0, tx, ty, 0));
}

export interface Chunk {
  key: string; tx: number; ty: number; lod: 0 | 1;
  x0: number; z0: number; size: number;
  group: THREE.Group;
  n: number; heights: Float32Array;
  wetN: number; wet: Float32Array;
  footprints: FootprintData[];
  buildings: (THREE.Mesh | null)[];
  /** The signs over its shops, and whose they are (building, first corner, how many). */
  shops: { mesh: THREE.Mesh; of: number[] } | null;
  names: { name: string; pts: number[]; w: number }[];
  places: { name: string; cls: string; x: number; z: number; rank: number }[];
  signals: { phase: number }[];
  bulbs: THREE.InstancedMesh | null;
  bulbInfo: { sig: number; group: number }[];
  /** What stands clear of the ground and carries people: bridges, and paths by the water (raisedPaths). */
  decks: Deck[];
  stats: ChunkOut['stats'];
  /** What one stands on in its streets. */
  underfoot: Underfoot | null;
  /** Street furniture, split by distance from the viewer. */
  scatters: Scatter[];
  /** Trees in tiers, boulders, park walls (parks.ts). */
  parks?: ParkLayer;
  /** Footprints by 40 m cell (chunk-local), for "which building am I standing at". */
  fpGrid?: Map<string, FootprintData[]>;
  /** Benches in world space [x, y, z, rotY, …], for robots taking a break. */
  benches: number[];
  parkMeetups: number[];
  /** Street-lamp heads in world space [x, y, z, …] (the night's lights). */
  lampHeads: Float32Array;
}

const streetOf = (c: Chunk | undefined, x: number, z: number) => (c?.underfoot ? highestAt(c.underfoot, x - c.x0, z - c.z0) : 0);
const groundOf = (c: Chunk, x: number, z: number) => gridAt(c.heights, c.n, c.size, x - c.x0, z - c.z0);

interface Deck {
  pts: number[]; ys: number[]; w: number;
  /** For one straight piece: what stops it past its first and past its last point. */
  stops?: [Stop[], Stop[]];
}
/**
 * Where the way itself ends (out on a pier), as seen from the end of a piece: there is nothing to stand on past all of these
 * lines, each `far` along (x, z).
 */
type Stop = { x: number; z: number; far: number }[];
/** A straight piece of a deck. It carries you around each of its ends too, up to what stops it there. */
interface DeckPiece { ax: number; az: number; bx: number; bz: number; ya: number; yb: number; w: number; stops?: [Stop[], Stop[]]; owner: string }
/** A way by its place in the list, at its first or its last point. */
interface WayEnd { i: number; last: boolean }
/** How far a deck carries you past its sides, and past the end of a path. */
const DECK_REACH = 0.2;

export interface BuildingHit {
  chunk: Chunk; fp: FootprintData;
  /** World-space footprint ring. */
  ring: number[];
  wall: number; // index of the nearest edge
  point: THREE.Vector3; // on the wall, at ground height
  out: THREE.Vector3; // outward normal of that wall
  dist: number;
}

/** Drop the CPU copy of each attribute once it's on the GPU (chunks are big; we never read them back). */
function freeOnUpload(g: THREE.BufferGeometry) {
  const free = function (this: THREE.BufferAttribute) { (this as unknown as { array: unknown }).array = null; };
  for (const a of Object.values(g.attributes)) (a as THREE.BufferAttribute).onUpload(free);
  g.index?.onUpload(free);
  return g;
}

/** The painted ground of a tile. It is let go of here as well as soon as the graphics chip has it. */
export function groundPicture(painted: ImageBitmap) {
  const tex = new THREE.Texture(painted as unknown as HTMLImageElement);
  tex.onUpdate = () => { tex.onUpdate = null; painted.close(); };
  // (Also of one that was never seen.)
  tex.addEventListener('dispose', () => painted.close());
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function meshGeometry(m: MeshData, keepCpu = false) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
  if (m.nrm) g.setAttribute('normal', new THREE.BufferAttribute(m.nrm, 3, true));
  if (m.uv) g.setAttribute('uv', new THREE.BufferAttribute(m.uv, 2));
  if (m.col) g.setAttribute('color', new THREE.BufferAttribute(m.col, 3, true));
  if (m.fac) g.setAttribute('aFac', new THREE.BufferAttribute(m.fac, 4));
  if (m.seed) g.setAttribute('aSeed', new THREE.BufferAttribute(m.seed, 1));
  if (m.dim) g.setAttribute('aDim', new THREE.BufferAttribute(m.dim, 4));
  if (m.ink) g.setAttribute('aInk', new THREE.BufferAttribute(m.ink, 3, true));
  if (m.idx) g.setIndex(new THREE.BufferAttribute(m.idx, 1));
  g.computeBoundingSphere();
  return keepCpu ? g : freeOnUpload(g);
}

let bare: THREE.MeshStandardMaterial | null = null;
/** Flat roofs: plain until their photo is there. */
function roofMaterial(photo?: THREE.Texture) {
  // (In the shade a roof is lit by the blue of the sky alone, and a white one would look like a pool.)
  const make = () => { const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }); m.name = 'roofs'; return neutral(m); };
  if (!photo) return (bare ??= make());
  const m = make();
  m.map = photo; m.userData.perChunk = true;
  // (Where there is no photo, below 0 or see-through, the roof keeps its plain color.)
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${NEUTRAL_SHADE}`).replace('#include <map_fragment>', `
      vec4 seen = texture2D(map, vMapUv);
      float there = step(0.0, vMapUv.x) * seen.a;`)
      .replace('#include <color_fragment>', `
      // The photo has its own sunlight in it: lifted to what the roof itself is like, and its deep shadows with it.
      diffuseColor.rgb = mix(pow(vColor.rgb, vec3(2.2)), min(vec3(0.92), asSeen(seen.rgb)), there);`)
      .replace('#include <common>', '#include <common>\n' + AS_SEEN);
  };
  m.customProgramCacheKey = () => 'earth-roof-photo-3';
  return m;
}

/** The street tree's place among the things on a sidewalk (nycThings.ts). */
const PIT = 5, UP = new THREE.Vector3(0, 1, 0), slope = new THREE.Vector3(), tilt = new THREE.Quaternion(), lean = new THREE.Matrix4();

/** Height of a ground grid of (n + 1)² points over `size` meters, by the triangles it is drawn with. */
function gridAt(g: Float32Array, n: number, size: number, x: number, z: number) {
  const cell = size / n, gx = Math.min(n - 1e-6, Math.max(0, x / cell)), gz = Math.min(n - 1e-6, Math.max(0, z / cell));
  const i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j, r = n + 1;
  const a = g[j * r + i], b = g[j * r + i + 1], c = g[(j + 1) * r + i], d = g[(j + 1) * r + i + 1];
  return fx + fz <= 1 ? a + (b - a) * fx + (c - a) * fz : d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
}

/**
 * Paths by the water keep to the land, and the ground under them is dug out for the water (`footAt` in the chunk builder).
 * These are the stretches that stand clear of it, chunk-local: people walk on the path there, not on the bed below. Only
 * ways that are drawn and open to people.
 */
function raisedPaths(o: ChunkOut): Deck[] {
  const { edges } = o, out: Deck[] = [], isPath = (e: EdgeData) => e.walk && !e.bridge && !e.drive;
  /** The ways that meet at each point: which, and whether by their last point. */
  const meet = new Map<string, WayEnd[]>();
  edges.forEach((e, i) => {
    if (e.walk) for (const last of [false, true]) { const k = last ? e.b : e.a; meet.set(k, [...meet.get(k) ?? [], { i, last }]); }
  });
  // Where a way ends, no piece of a path carries you past that: not only the last one, but also those before it that reach
  // past it. Around a corner that can be one from farther back along the path than it reaches. That one stops only where the
  // path goes on from it and the end is nearer than it is: it keeps the outside of its own bend.
  const stops = new Map<EdgeData, [Stop[], Stop[]][]>(), reach = Math.max(0, ...edges.filter(isPath).map((e) => e.width / 2)) + DECK_REACH;
  const stopAt = (x: number, z: number, dx: number, dz: number, end: WayEnd) => {
    // Back from the end, the shortest way along the path first, and over each way once from either side.
    const todo = [{ way: end, gone: 0, nx: x, nz: z }], seen = new Set<WayEnd>();
    while (todo.length) {
      let { way: { i, last }, way, gone, nx, nz } = todo.sort((a, b) => a.gone - b.gone).shift()!;
      if (seen.has(way)) continue;
      seen.add(way);
      const e = edges[i], { pts, width } = e, n = e.ys.length - 1, k = last ? e.a : e.b;
      let list = stops.get(e), m = 0;
      if (!list) stops.set(e, (list = e.ys.map(() => [[], []])));
      for (; m < n; m++) {
        const q = last ? n - m : m, to = last ? q - 1 : q + 1, px = pts[q * 2], pz = pts[q * 2 + 1], far = (x - px) * dx + (z - pz) * dz + DECK_REACH;
        // (Nothing that starts from farther away gets past the end.)
        if (Math.hypot(x - px, z - pz) > reach * 2) break;
        const stop: Stop = [{ x: dx, z: dz, far }];
        if (gone >= width / 2) stop.push({ x: nx - px, z: nz - pz, far: 0 }, { x: x - px, z: z - pz, far: ((x - px) ** 2 + (z - pz) ** 2) / 2 });
        if (far < width / 2 + DECK_REACH) list[Math.min(q, to)][last ? 1 : 0].push(stop);
        const l = Math.hypot(pts[to * 2] - px, pts[to * 2 + 1] - pz);
        if (l > 0) { gone += l; nx = px; nz = pz; }
      }
      if (m === n) for (const way of meet.get(k)!) {
        if (!isPath(edges[way.i]) || (way.i === i && way.last !== last)) continue;
        // One that goes on past this point itself is drawn around the corner here. (The parts of a way follow each other in the list.)
        const next = way.last ? way.i + 1 : way.i - 1;
        if (next !== i && (way.last ? edges[next]?.a : edges[next]?.b) === k) continue;
        todo.push({ way, gone, nx, nz });
      }
    }
  };
  for (const [end, ...more] of meet.values()) {
    const { pts } = edges[end.i], q = end.last ? pts.length - 2 : 0, p = end.last ? q - 2 : 2;
    const dx = pts[q] - pts[p], dz = pts[q + 1] - pts[p + 1], l = Math.hypot(dx, dz);
    if (!more.length && l > 0 && isPath(edges[end.i])) stopAt(pts[q], pts[q + 1], dx / l, dz / l, end);
  }
  for (const e of edges) {
    if (!isPath(e)) continue;
    const { pts, ys, width } = e;
    // (A path lies 0.1 m above the ground anywhere else.)
    const clear = (x: number, z: number, y: number) => y - gridAt(o.heights, o.n, o.size, x, z) > 0.15;
    for (let q = 0, i = 0; q + 1 < ys.length; q++, i += 2) {
      const [ax, az, bx, bz] = pts.slice(i, i + 4), ya = ys[q], yb = ys[q + 1];
      if (!clear(ax, az, ya) && !clear(bx, bz, yb) && !clear((ax + bx) / 2, (az + bz) / 2, (ya + yb) / 2)) continue;
      out.push({ pts: [ax, az, bx, bz], ys: [ya, yb], w: width, stops: stops.get(e)?.[q] });
    }
  }
  return out;
}

const LAMP = new THREE.Color(1.0, 0.72, 0.42);
const RED = new THREE.Color(0xff3020), AMB = new THREE.Color(0xffb020), GRN = new THREE.Color(0x30ff7a), OFF = new THREE.Color(0x1a1a1a);

/**
 * Lamp light on the ground: multiplies what's there (dst * (1 + light)), so it lights the asphalt and
 * paint instead of laying a glow over them. Fades with distance, or it would brighten the haze too.
 */
function litPoolMaterial() {
  const m = new THREE.MeshBasicMaterial({
    color: 0x000000, map: lampPoolTexture(), transparent: true, depthWrite: false, fog: true, toneMapped: false,
    blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation,
    polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12,
  });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', `
      #ifdef USE_FOG
        gl_FragColor.rgb *= exp(-vFogDepth / 140.0);
      #endif`);
  };
  m.customProgramCacheKey = () => 'earth-lamp-pool';
  return m;
}

let shared3: ReturnType<typeof makeShared> | null = null;
function makeShared() {
  const lamp = lampGeometries();
  return {
    lampPole: lamp.pole, lampHead: lamp.head,
    poleMat: new THREE.MeshStandardMaterial({ color: 0x3b4046, metalness: 0.5, roughness: 0.5 }),
    headMat: new THREE.MeshStandardMaterial({ color: 0x2a2a2a, emissive: 0xffd9a0, emissiveIntensity: 0 }),
    poolMat: new THREE.MeshBasicMaterial({ color: 0xffc98a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, map: radialTex(), polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12 }),
    pool: new THREE.PlaneGeometry(13, 13).rotateX(-Math.PI / 2),
    litMat: litPoolMaterial(),
    litPool: new THREE.PlaneGeometry(30, 30).rotateX(-Math.PI / 2),
    props: propGeometries(),
    // New York's: a steel pole with an arm out over the street, held by a wire, and yellow heads on the pole and at the arm's end.
    sigPole: mergeGeometries([
      new THREE.CylinderGeometry(0.09, 0.12, 6.6, 8).translate(0, 3.3, 0), new THREE.CylinderGeometry(0.17, 0.2, 0.35, 8).translate(0, 0.17, 0),
      new THREE.CylinderGeometry(0.045, 0.06, ARM, 6).rotateZ(Math.PI / 2).translate(-ARM / 2, 5.7, 0),
      new THREE.CylinderGeometry(0.012, 0.012, Math.hypot(ARM * 0.8, 0.85), 4).rotateZ(-Math.atan2(ARM * 0.8, -0.85)).translate(-ARM * 0.4, 6.12, 0),
    ])!,
    sigBox: mergeGeometries([new THREE.BoxGeometry(0.36, 1.1, 0.3).translate(0, 3.6, 0.22), new THREE.BoxGeometry(0.36, 1.1, 0.3).translate(-ARM, 5.1, 0)])!,
    sigMat: new THREE.MeshStandardMaterial({ color: 0x6b7070, roughness: 0.55, metalness: 0.45 }),
    sigYellow: new THREE.MeshStandardMaterial({ color: 0xe0a614, roughness: 0.55, metalness: 0.1 }),
    bulb: weld(new THREE.OctahedronGeometry(0.14, 1)),
    bulbMat: new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
    pillar: new THREE.CylinderGeometry(0.85, 1.05, 1, 10).translate(0, 0.5, 0),
  };
}

function benchesOf(props: Float32Array, x0: number, z0: number) {
  const out: number[] = [];
  for (let i = 0; i < props.length; i += 5) if (props[i + 4] === 0) out.push(props[i] + x0, props[i + 1], props[i + 2] + z0, props[i + 3]);
  return out;
}

/** Where each lamp's light comes from: the head, out over the street on its arm. */
function lampHeadsOf(lamps: Float32Array, x0: number, z0: number) {
  const out = new Float32Array((lamps.length / 4) * 3);
  for (let i = 0, k = 0; i < lamps.length; i += 4) {
    const r = lamps[i + 3];
    out[k++] = lamps[i] + Math.sin(r) * 2.1 + x0; out[k++] = lamps[i + 1] + 6.9; out[k++] = lamps[i + 2] + Math.cos(r) * 2.1 + z0;
  }
  return out;
}

/** Lamps light the street out to here (beyond it they are a glowing head and nothing more). */
const LAMP_LIGHT_RANGE = 340;

/** How far a signal's arm reaches out over the street (m). */
const ARM = 4.4;
/** Street furniture is drawn within this distance. */
const PROP_NEAR = 220;

/**
 * Instances split by distance from the viewer into a detailed mesh near and a cheap one (or nothing)
 * beyond. Both keep the bounding sphere of all instances, so the chunk's frustum culling still works.
 */
class Scatter {
  near: THREE.InstancedMesh;
  far: THREE.InstancedMesh | null;
  private allFar = false;
  constructor(private pos: Float32Array, private mats: Float32Array, private cols: Float32Array | null, nearGeo: THREE.BufferGeometry, farGeo: THREE.BufferGeometry | null, mat: THREE.Material, public radius: number, shadow: boolean) {
    const n = pos.length / 3;
    const make = (g: THREE.BufferGeometry) => {
      const im = new THREE.InstancedMesh(g, mat, n);
      (im.instanceMatrix.array as Float32Array).set(mats);
      if (cols) { im.instanceColor = new THREE.InstancedBufferAttribute(cols.slice(), 3); }
      im.computeBoundingSphere();
      im.castShadow = shadow; im.receiveShadow = true;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      return im;
    };
    this.near = make(nearGeo);
    this.far = farGeo ? make(farGeo) : null;
    this.near.count = 0;
  }
  /** Re-sort around the viewer (chunk-local coordinates). */
  split(x: number, y: number, z: number) {
    const r2 = this.radius * this.radius, P = this.pos, n = P.length / 3;
    const nm = this.near.instanceMatrix.array as Float32Array, fm = this.far?.instanceMatrix.array as Float32Array | undefined;
    const nc = this.near.instanceColor?.array as Float32Array | undefined, fc = this.far?.instanceColor?.array as Float32Array | undefined;
    let ni = 0, fi = 0;
    for (let i = 0; i < n; i++) {
      const dx = P[i * 3] - x, dy = P[i * 3 + 1] - y, dz = P[i * 3 + 2] - z;
      const m = this.mats.subarray(i * 16, i * 16 + 16), c = this.cols?.subarray(i * 3, i * 3 + 3);
      if (dx * dx + dy * dy + dz * dz < r2) { nm.set(m, ni * 16); if (nc && c) nc.set(c, ni * 3); ni++; }
      else if (fm) { fm.set(m, fi * 16); if (fc && c) fc.set(c, fi * 3); fi++; }
    }
    if (ni === 0 && this.allFar) return;
    this.allFar = ni === 0;
    this.near.count = ni;
    this.near.instanceMatrix.needsUpdate = true;
    if (this.near.instanceColor) this.near.instanceColor.needsUpdate = true;
    if (this.far) {
      this.far.count = fi;
      this.far.instanceMatrix.needsUpdate = true;
      if (this.far.instanceColor) this.far.instanceColor.needsUpdate = true;
    }
  }
  add(g: THREE.Group) { g.add(this.near); if (this.far) g.add(this.far); }
}

export class Chunks {
  group = new THREE.Group();
  chunks = new Map<string, Chunk>();
  net = new RoadNet();
  /** Footprint keys (per chunk key) of buildings replaced by project HQs. */
  hidden = new Map<string, Set<number>>();
  private want = new Map<string, 0 | 1>();
  private retryAfter = new Map<string, number>();
  private loading = new Map<string, 0 | 1>();
  private decks: { ax: number; az: number; bx: number; bz: number; ya: number; yb: number; w: number; owner: string }[][] = [];
  private deckGrid = new Map<string, DeckPiece[]>();
  private lastBulb = -1;
  private ready: { out: ChunkOut; done: () => void }[] = [];
  private disposed = false;
  /** Installs per frame (startup and teleports raise it while the screen is faded out). */
  installsPerFrame = 2;
  private maskDirty = true;
  /** Keep building vertices on the CPU (home chunks, until projects have picked their buildings). */
  keepCpu = false;
  onChange: (() => void) | null = null;
  /** Street-detail radius and the lighter far ring (Ultra draws more of the city in detail). */
  radius0 = quality.ultra ? 820 : 700;
  radius1 = quality.ultra ? 3900 : 3200;

  constructor(public frame: GeoFrame, public e0: number, private pool: Pool, private colliders: Colliders) {
    shared3 ??= makeShared();
    const n = farMask.n;
    // One mask for the session (a long flight re-centers, and so rebuilds this, many times).
    if (!farMask.tex || farMask.tex.image.width !== n) {
      farMask.tex?.dispose();
      farMask.tex = new THREE.DataTexture(new Uint8Array(n * n * 4), n, n, THREE.RGBAFormat);
    }
    farMask.tex.magFilter = farMask.tex.minFilter = THREE.NearestFilter;
    farMask.uMask.value = farMask.tex;
    farMask.uN.value = n;
    this.landmarks = new LandmarkLayer(this, colliders);
    this.group.add(this.landmarks.group);
  }

  /** Hand-built landmarks, Times Square's screens, street signs, look-at (landmarks/). */
  landmarks: LandmarkLayer;

  key(tx: number, ty: number) { return `${tx},${ty}`; }

  chunkAt(x: number, z: number): Chunk | undefined {
    const t = this.frame.tileAt(Z, x, z);
    return this.chunks.get(this.key(t.tx, t.ty));
  }

  /** Ground height (water beds dipped) or null if nothing is loaded there. */
  heightAt(x: number, z: number): number | null {
    const c = this.chunkAt(x, z);
    return c ? groundOf(c, x, z) : null;
  }

  /** Water surface y, or NaN when dry (or unknown). */
  waterAt(x: number, z: number) {
    const c = this.chunkAt(x, z);
    if (!c) return NaN;
    const i = Math.floor(((x - c.x0) / c.size) * c.wetN), j = Math.floor(((z - c.z0) / c.size) * c.wetN);
    if (i < 0 || j < 0 || i >= c.wetN || j >= c.wetN) return NaN;
    return c.wet[j * c.wetN + i];
  }

  /** How far a raised sidewalk stands above its road at (x, z) (0 off the sidewalks). */
  curbAt(x: number, z: number) { return this.streetAt(x, z, false) > LIFT + CURB / 2 ? CURB : 0; }
  /** How far above the ground somebody stands at (x, z): on a street that is where it is drawn. */
  standAt(x: number, z: number) { return this.streetAt(x, z, true); }
  /**
   * The highest that is drawn of a street at (x, z), above the ground. Near the edge of a tile that can be a street of the
   * next one. `hills`: it comes over at the height of that tile's edge, while the ground here rises or falls.
   */
  private streetAt(x: number, z: number, hills: boolean) {
    const { tx, ty } = this.frame.tileAt(Z, x, z), c = this.chunks.get(this.key(tx, ty));
    if (!c) return 0;
    const lx = x - c.x0, lz = z - c.z0, e = lx < OVER ? -1 : lx > c.size - OVER ? 1 : 0, s = lz < OVER ? -1 : lz > c.size - OVER ? 1 : 0;
    let top = streetOf(c, x, z);
    if (e) top = Math.max(top, this.comesOver(c, tx + e, ty, x, z, hills));
    if (s) top = Math.max(top, this.comesOver(c, tx, ty + s, x, z, hills));
    if (e && s) top = Math.max(top, this.comesOver(c, tx + e, ty + s, x, z, hills));
    return top;
  }
  private comesOver(here: Chunk, tx: number, ty: number, x: number, z: number, hills: boolean) {
    const next = this.chunks.get(this.key(tx, ty)), up = streetOf(next, x, z);
    return up && hills ? up + groundOf(next!, x, z) - groundOf(here, x, z) : up;
  }

  /** Highest deck (a bridge, a path by the water) under (x,z) at or below y + step. */
  deckAt(x: number, z: number, y: number, step = 0.7) {
    let best = -Infinity;
    const l = this.deckGrid.get(`${Math.floor(x / 25)},${Math.floor(z / 25)}`);
    if (!l) return best;
    for (const s of l) {
      const ex = s.bx - s.ax, ez = s.bz - s.az, l2 = ex * ex + ez * ez;
      const on = l2 > 0 ? ((x - s.ax) * ex + (z - s.az) * ez) / l2 : 0, t = Math.max(0, Math.min(1, on));
      const dx = x - (s.ax + ex * t), dz = z - (s.az + ez * t);
      if (Math.hypot(dx, dz) > s.w / 2 + DECK_REACH) continue;
      if (s.stops && on !== t && s.stops[on < 0 ? 0 : 1].some((stop) => stop.every((e) => dx * e.x + dz * e.z > e.far))) continue;
      const dy = s.ya + (s.yb - s.ya) * t - 0.08;
      if (dy <= y + step && dy > best) best = dy;
    }
    return best;
  }

  /** Bring in the detailed chunks around (x, z) and wait for them (startup, teleports). */
  async loadAround(x: number, z: number, r: number, say?: (done: number, total: number) => void) {
    const jobs: Promise<void>[] = [];
    let done = 0;
    const need = tilesAround(this.frame, x, z, r).filter(([tx, ty]) => this.chunks.get(this.key(tx, ty))?.lod !== 0);
    for (const [tx, ty] of need) {
      this.want.set(this.key(tx, ty), 0);
      jobs.push(this.request(tx, ty, 0, () => 0).then(() => { done++; say?.(done, need.length); }));
    }
    // Nothing is being drawn meanwhile: install as soon as results land.
    const iv = setInterval(() => this.pump({ x, z }, 99), 30);
    try { await Promise.all(jobs); } finally { clearInterval(iv); }
  }

  /** Gives the flat roofs of a tile their aerial photo, when it has come (about a meter a dot; from afar a quarter of that). */
  private photograph(roofs: THREE.Mesh | null, ground: THREE.Mesh, tx: number, ty: number, lod: 0 | 1) {
    void this.pool.air(tx, ty, lod ? 512 : quality.low ? 1024 : 2048).then((photo) => {
      if (!photo) return;
      // (The tile is gone again, or was replaced.)
      if (this.disposed || !ground.parent?.parent) { photo.close(); return; }
      const tex = groundPicture(photo);
      tex.anisotropy = 4;
      if (roofs) roofs.material = roofMaterial(tex);
      layPhoto(ground.material as THREE.Material, tex);
    }).catch(() => { /* they stay plain */ });
  }

  private distRect(x: number, z: number, r: { x0: number; z0: number; size: number }) { return distTo(x, z, r); }

  private request(tx: number, ty: number, lod: 0 | 1, prio: () => number) {
    const key = this.key(tx, ty);
    this.loading.set(key, lod);
    return this.pool.chunk(tileJob(this.frame, this.e0, tx, ty, lod), prio, () => this.want.get(key) === lod)
      .then((out) => {
        if (this.disposed) { out.tex?.close(); return; }
        if (this.want.get(key) !== lod) { if (this.loading.get(key) === lod) this.loading.delete(key); out.tex?.close(); return; }
        // Installed a couple per frame (in tick) so a burst of arrivals doesn't stall rendering.
        return new Promise<void>((done) => this.ready.push({ out, done }));
      })
      .catch((e: Error) => {
        if (this.loading.get(key) === lod) this.loading.delete(key);
        if (e.message !== 'cancelled') {
          this.retryAfter.set(key, performance.now() + 15_000);
          console.warn('chunk failed', key, e.message);
        }
      });
  }

  /**
   * Decide what should be loaded for a player at p (with `agl` meters of altitude). `lead` is where
   * they'll be in a few seconds: the light ring centers there, so a fast flight streams ahead of
   * itself instead of behind; `speed` (m/s) thins it out when tiles can't keep up anyway.
   */
  update(p: THREE.Vector3, agl: number, time: number, lead: { x: number; z: number } = p, speed = 0) {
    const s = this.frame.tileSize(Z);
    const high = Math.max(0, agl);
    const r0 = this.radius0 + Math.min(high, 500) * 0.6;
    // Way up (or going like a rocket) the satellite horizon carries the view: fewer, nearer light chunks,
    // and none at all above ~6 km, where a building is a pixel.
    const fast = THREE.MathUtils.clamp((speed - 150) / 600, 0, 0.6);
    const r1 = high > 6000 ? 0 : (this.radius1 + Math.min(high, 1500) * 1.4) * (1 - fast) * (high > 3000 ? 0.6 : 1);
    const c = this.frame.tileAt(Z, (p.x + lead.x) / 2, (p.z + lead.z) / 2);
    const R = Math.ceil((r1 + Math.hypot(lead.x - p.x, lead.z - p.z)) / s) + 1;
    const next = new Map<string, 0 | 1>();
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const tx = c.tx + dx, ty = c.ty + dy;
      const key = this.key(tx, ty);
      const rect = this.frame.tileRect(Z, tx, ty);
      const d = this.distRect(p.x, p.z, rect);
      const dl = Math.min(d, this.distRect(lead.x, lead.z, rect));
      const cur = this.chunks.get(key);
      // Flying high: no need for street detail far below.
      const lod0 = high < 900 && (d < r0 || (cur?.lod === 0 && d < r0 + 400));
      if (lod0) next.set(key, 0);
      else if (dl < r1 || (cur && dl < r1 + 700)) next.set(key, 1);
    }
    this.want = next;
    for (const [key, lod] of next) {
      const cur = this.chunks.get(key);
      if (cur?.lod === lod || this.loading.get(key) === lod) continue;
      if ((this.retryAfter.get(key) ?? 0) > performance.now()) continue;
      this.retryAfter.delete(key);
      const [tx, ty] = key.split(',').map(Number);
      const rect = this.frame.tileRect(Z, tx, ty);
      // Nearest to where you're going first (the lead point), detail before scenery.
      this.request(tx, ty, lod, () => Math.min(this.distRect(p.x, p.z, rect), this.distRect(lead.x, lead.z, rect) * 0.8) + (lod === 1 ? 1500 : 0) + (this.chunks.has(key) ? 800 : 0));
    }
    for (const key of this.retryAfter.keys()) if (!next.has(key)) this.retryAfter.delete(key);
    for (const [key, ch] of this.chunks) if (!next.has(key)) this.remove(ch);
    this.pump(p);
    this.gatherLamps(p);
    this.splitScatters(p);
    this.landmarks.update(p, time);
    this.tick(time);
  }

  get pending() { return this.loading.size; }

  private lampsAt = new THREE.Vector3(1e9, 0, 0);
  private lampsDirty = true;
  private lampNight = -1;
  private lampBuf = new Float32Array(400 * 8);
  /**
   * The street lamps near the viewer become real lights after dark (post/lights.ts). Re-picked every
   * 12 m of movement, when chunks arrive, or as dusk brings them up: the nearest few hundred.
   */
  private gatherLamps(p: THREE.Vector3) {
    const night = shared.uNight.value;
    const on = lights.enabled && night > 0.02;
    if (!on) { if (lights.staticCount) lights.setStatic(this.lampBuf, 0); this.lampNight = -1; return; }
    if (!this.lampsDirty && Math.abs(night - this.lampNight) < 0.02 && this.lampsAt.distanceToSquared(p) < 144) return;
    this.lampsAt.copy(p); this.lampsDirty = false; this.lampNight = night;
    const R = LAMP_LIGHT_RANGE + Math.min(600, Math.max(0, p.y) * 0.8), R2 = R * R;
    const found: number[] = [];
    for (const ch of this.chunks.values()) {
      if (ch.lod !== 0 || this.distRect(p.x, p.z, ch) > R) continue;
      const L = ch.lampHeads;
      for (let i = 0; i < L.length; i += 3) {
        const dx = L[i] - p.x, dz = L[i + 2] - p.z, d2 = dx * dx + dz * dz;
        if (d2 < R2) found.push(d2, L[i], L[i + 1], L[i + 2]);
      }
    }
    const n = found.length / 4, max = this.lampBuf.length / 8;
    let order: number[] | null = null;
    if (n > max) { order = Array.from({ length: n }, (_, i) => i).sort((a, b) => found[a * 4] - found[b * 4]); }
    const take = Math.min(n, max), B = this.lampBuf, k = 3.6 * night;
    for (let j = 0; j < take; j++) {
      const i = (order ? order[j] : j) * 4;
      // Sodium-warm LED, fading out toward the edge of the lit area so lamps don't pop as you move.
      const f = k * (1 - THREE.MathUtils.smoothstep(Math.sqrt(found[i]), R * 0.75, R));
      B[j * 8] = found[i + 1]; B[j * 8 + 1] = found[i + 2]; B[j * 8 + 2] = found[i + 3]; B[j * 8 + 3] = 26;
      B[j * 8 + 4] = 1.0 * f; B[j * 8 + 5] = 0.74 * f; B[j * 8 + 6] = 0.46 * f;
    }
    lights.setStatic(B, take);
  }

  private splitAt = new THREE.Vector3(1e9, 0, 0);
  private scattersDirty = true;
  /** Every 8 m of movement (or when chunks arrive), re-split trees and furniture around the viewer. */
  private splitScatters(p: THREE.Vector3) {
    if (!this.scattersDirty && this.splitAt.distanceToSquared(p) < 64) return;
    this.splitAt.copy(p);
    this.scattersDirty = false;
    setParkViewer(p);
    for (const ch of this.chunks.values()) {
      ch.parks?.split(p.x - ch.x0, p.y, p.z - ch.z0);
      if (!ch.scatters.length) continue;
      const near = this.distRect(p.x, p.z, ch) < PROP_NEAR + 20;
      for (const s of ch.scatters) s.split(near ? p.x - ch.x0 : 1e9, p.y, near ? p.z - ch.z0 : 1e9);
    }
  }

  private install(o: ChunkOut) {
    const key = this.key(o.tx, o.ty);
    const old = this.chunks.get(key);
    const rect = this.frame.tileRect(o.z, o.tx, o.ty);
    const group = new THREE.Group();
    group.position.set(rect.x0, 0, rect.z0);
    group.name = `chunk:${key}:${o.lod}`;
    const sh = shared3!;

    let tex: THREE.Texture | null = null;
    if (o.tex) {
      tex = groundPicture(o.tex);
      tex.anisotropy = 8;
      tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    }
    const gmat = groundMaterial(tex);
    gmat.userData.perChunk = true;
    const ground = new THREE.Mesh(meshGeometry(o.ground), gmat);
    ground.receiveShadow = true;
    group.add(ground);
    if (o.water) {
      const w = new THREE.Mesh(meshGeometry(o.water), waterMaterial());
      w.receiveShadow = true;
      group.add(w);
    }
    if (o.shore) {
      const g = meshGeometry(o.shore);
      g.setAttribute('aShore', g.getAttribute('uv'));
      g.setAttribute('aStr', g.getAttribute('color'));
      const m = new THREE.Mesh(g, shoreMaterial());
      m.receiveShadow = true;
      m.renderOrder = 2;
      group.add(m);
    }
    const buildings = o.buildings.map((bm) => {
      if (!bm) return null;
      const m = new THREE.Mesh(meshGeometry(bm, this.keepCpu), buildingMaterial());
      m.castShadow = o.lod === 0;
      m.receiveShadow = true;
      group.add(m);
      return m;
    });
    let roofs: THREE.Mesh | null = null;
    if (o.roofs) {
      roofs = new THREE.Mesh(meshGeometry(o.roofs), roofMaterial());
      roofs.castShadow = o.lod === 0; roofs.receiveShadow = true;
      group.add(roofs);
    }
    // (Only the city's own tiles are in the photo.)
    if (roofs || o.footprints.some((f) => f.record)) this.photograph(roofs, ground, o.tx, o.ty, o.lod);
    if (o.iron) {
      const m = new THREE.Mesh(meshGeometry(o.iron), ironMaterial());
      m.receiveShadow = true;
      group.add(m);
    }
    let shops: Chunk['shops'] = null;
    if (o.shops) {
      const ink = new THREE.DataTexture(o.shops.ink, o.shops.width, o.shops.height, THREE.RedFormat, THREE.UnsignedByteType);
      ink.magFilter = THREE.LinearFilter; ink.minFilter = THREE.LinearMipmapLinearFilter; ink.generateMipmaps = true; ink.anisotropy = 8; ink.unpackAlignment = 1; ink.needsUpdate = true;
      // (Kept in memory: a building may still be taken down. The picture is not.)
      ink.onUpdate = () => { (ink.image as { data: unknown }).data = null; };
      const mesh = new THREE.Mesh(meshGeometry(o.shops.mesh, true), shopSignMaterial(ink));
      mesh.receiveShadow = true;
      group.add(mesh);
      shops = { mesh, of: o.shops.of };
    }
    const hide = this.hidden.get(key);
    if (hide && shops) for (const k of hide) takeDown(shops, k);
    if (hide) for (const f of o.footprints) if (hide.has(f.key) && buildings[f.cell]) collapse(buildings[f.cell]!, f.start, f.count);
    for (const [m, mat] of [[o.walk, MATS.walk], [o.road, MATS.road], [o.paintW, MATS.paintW], [o.paintY, MATS.paintY], [o.deck, MATS.deck]] as const) {
      if (!m) continue;
      const mesh = new THREE.Mesh(meshGeometry(m), mat);
      mesh.receiveShadow = true;
      if (mat === MATS.deck) mesh.castShadow = true;
      group.add(mesh);
    }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const scatters: Scatter[] = [];
    // Street lights.
    const nl = o.lamps.length / 4;
    if (nl) {
      const poles = new THREE.InstancedMesh(sh.lampPole, sh.poleMat, nl), heads = new THREE.InstancedMesh(sh.lampHead, sh.headMat, nl);
      const pools = new THREE.InstancedMesh(sh.pool, sh.poolMat, nl), lit = new THREE.InstancedMesh(sh.litPool, sh.litMat, nl);
      for (let i = 0; i < nl; i++) {
        const x = o.lamps[i * 4], y = o.lamps[i * 4 + 1], zz = o.lamps[i * 4 + 2], r = o.lamps[i * 4 + 3];
        m4.makeRotationY(r).setPosition(x, y, zz);
        poles.setMatrixAt(i, m4); heads.setMatrixAt(i, m4);
        m4.makeTranslation(x + Math.sin(r) * 2.1, y + 0.32, zz + Math.cos(r) * 2.1);
        pools.setMatrixAt(i, m4); lit.setMatrixAt(i, m4);
      }
      poles.castShadow = true;
      pools.renderOrder = 1; lit.renderOrder = 1;
      for (const im of [poles, heads, pools, lit]) { im.computeBoundingSphere(); group.add(im); }
    }
    // Traffic signals.
    let bulbs: THREE.InstancedMesh | null = null;
    const bulbInfo: { sig: number; group: number }[] = [];
    const np = o.poles.length / 6;
    if (np) {
      const pole = new THREE.InstancedMesh(sh.sigPole, sh.sigMat, np), box = new THREE.InstancedMesh(sh.sigBox, sh.sigYellow, np);
      bulbs = new THREE.InstancedMesh(sh.bulb, sh.bulbMat, np * 6);
      for (let i = 0; i < np; i++) {
        const x = o.poles[i * 6], y = o.poles[i * 6 + 1], zz = o.poles[i * 6 + 2], r = o.poles[i * 6 + 3];
        m4.makeRotationY(r).setPosition(x, y, zz);
        pole.setMatrixAt(i, m4); box.setMatrixAt(i, m4);
        const fx = Math.sin(r), fz = Math.cos(r);
        for (let k = 0; k < 6; k++) {
          // Three on the pole's head, three on the arm's.
          const over = k > 2, out = over ? 0.16 : 0.38, side = over ? -ARM : 0;
          bulbs.setMatrixAt(i * 6 + k, m4.makeTranslation(x + fx * out + fz * side, y + (over ? 5.44 : 3.94) - (k % 3) * 0.34, zz + fz * out - fx * side));
          bulbs.setColorAt(i * 6 + k, OFF);
        }
        bulbInfo.push({ sig: o.poles[i * 6 + 4], group: o.poles[i * 6 + 5] });
      }
      pole.castShadow = true;
      for (const im of [pole, box, bulbs]) { im.computeBoundingSphere(); group.add(im); }
    }
    // Bridge pillars.
    const npl = o.pillars.length / 4;
    if (npl) {
      const im = new THREE.InstancedMesh(sh.pillar, MATS.deck, npl);
      for (let i = 0; i < npl; i++) im.setMatrixAt(i, m4.makeScale(1, o.pillars[i * 4 + 3], 1).setPosition(o.pillars[i * 4], o.pillars[i * 4 + 1], o.pillars[i * 4 + 2]));
      im.castShadow = true;
      im.computeBoundingSphere();
      group.add(im);
    }

    // Street furniture, one instanced mesh per kind, drawn near the viewer only.
    for (let kind = 0; kind < sh.props.length; kind++) {
      const idx: number[] = [];
      for (let i = 0; i < o.props.length; i += 5) if (o.props[i + 4] === kind) idx.push(i);
      if (!idx.length) continue;
      const pos = new Float32Array(idx.length * 3), mats = new Float32Array(idx.length * 16);
      idx.forEach((i, n) => {
        m4.makeRotationY(o.props[i + 3]);
        // A tree pit lies in the paving, also where the street climbs.
        if (kind === PIT) {
          const at = (dx: number, dz: number) => gridAt(o.heights, o.n, rect.size, o.props[i] + dx, o.props[i + 2] + dz);
          m4.premultiply(lean.makeRotationFromQuaternion(tilt.setFromUnitVectors(UP, slope.set(at(-0.5, 0) - at(0.5, 0), 1, at(0, -0.5) - at(0, 0.5)).normalize())));
        }
        m4.setPosition(o.props[i], o.props[i + 1], o.props[i + 2]).toArray(mats, n * 16);
        pos.set([o.props[i], o.props[i + 1], o.props[i + 2]], n * 3);
      });
      const sct = new Scatter(pos, mats, null, sh.props[kind], null, propMat, PROP_NEAR, kind !== 3);
      sct.add(group);
      scatters.push(sct);
    }

    const parks = o.parks ? new ParkLayer(o.parks, group, o.lod) : undefined;
    const ch: Chunk = {
      key, tx: o.tx, ty: o.ty, lod: o.lod, x0: rect.x0, z0: rect.z0, size: rect.size, group,
      n: o.n, heights: o.heights, wetN: o.wetN, wet: o.wet, footprints: o.footprints, buildings, shops,
      names: o.names.map((nm) => ({ ...nm, pts: nm.pts.map((val, i) => val + (i % 2 ? rect.z0 : rect.x0)) })),
      places: o.places.map((p) => ({ ...p, x: p.x + rect.x0, z: p.z + rect.z0 })),
      signals: o.signals.map((sg) => ({ phase: sg.phase })),
      bulbs, bulbInfo, scatters, parks,
      benches: benchesOf(o.props, rect.x0, rect.z0),
      parkMeetups: o.parks.meetups.map((value, i) => value + (i % 3 === 0 ? rect.x0 : i % 3 === 2 ? rect.z0 : 0)),
      lampHeads: lampHeadsOf(o.lamps, rect.x0, rect.z0),
      decks: [...o.edges.filter((e) => e.bridge).map((e): Deck => ({ pts: e.pts, ys: e.ys, w: e.width })), ...raisedPaths(o)]
        .map((d) => ({ ...d, pts: d.pts.map((val, i) => val + (i % 2 ? rect.z0 : rect.x0)) })),
      stats: o.stats, underfoot: o.underfoot,
    };
    if (old) this.remove(old, true);
    this.chunks.set(key, ch);
    this.landmarks.install(o, ch);
    // Static: compute matrices once instead of every frame.
    group.traverse((obj) => { obj.matrixAutoUpdate = false; obj.updateMatrix(); });
    this.group.add(group);

    // Physics and traffic for detailed chunks.
    if (o.lod === 0) {
      for (const f of o.footprints) {
        const ring = f.ring.map((val, i) => val + (i % 2 ? rect.z0 : rect.x0));
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (let i = 0; i < ring.length; i += 2) { minX = Math.min(minX, ring[i]); maxX = Math.max(maxX, ring[i]); minZ = Math.min(minZ, ring[i + 1]); maxZ = Math.max(maxZ, ring[i + 1]); }
        this.colliders.add({ minX, maxX, minZ, maxZ, maxY: f.top, poly: ring }, key);
      }
      parks?.colliders(rect.x0, rect.z0, (b) => this.colliders.add(b, key));
      for (let i = 0; i < o.lamps.length; i += 4) {
        const x = o.lamps[i] + rect.x0, zz = o.lamps[i + 2] + rect.z0;
        this.colliders.add({ minX: x - 0.18, maxX: x + 0.18, minZ: zz - 0.18, maxZ: zz + 0.18, maxY: o.lamps[i + 1] + 7.5 }, key);
      }
      for (let i = 0; i < o.props.length; i += 5) {
        const [r, ht] = PROP_COLLIDE[o.props[i + 4]] ?? [0.28, 0.9];
        if (!r) continue;
        const x = o.props[i] + rect.x0, zz = o.props[i + 2] + rect.z0;
        this.colliders.add({ minX: x - r, maxX: x + r, minZ: zz - r, maxZ: zz + r, maxY: o.props[i + 1] + ht }, key);
      }
      for (let i = 0; i < o.pillars.length; i += 4) {
        const x = o.pillars[i] + rect.x0, zz = o.pillars[i + 2] + rect.z0;
        this.colliders.add({ minX: x - 1, maxX: x + 1, minZ: zz - 1, maxZ: zz + 1, maxY: o.pillars[i + 1] + o.pillars[i + 3] }, key);
      }
      this.net.add(key, o.edges, rect.x0, rect.z0, o.signals.map((sg) => ({ ...sg })));
      for (const d of ch.decks) for (let i = 0; i + 3 < d.pts.length; i += 2) {
        const seg: DeckPiece = {
          ax: d.pts[i], az: d.pts[i + 1], bx: d.pts[i + 2], bz: d.pts[i + 3], ya: d.ys[i / 2], yb: d.ys[i / 2 + 1], w: d.w, stops: d.stops, owner: key,
        };
        for (let gx = Math.floor((Math.min(seg.ax, seg.bx) - seg.w) / 25); gx <= Math.floor((Math.max(seg.ax, seg.bx) + seg.w) / 25); gx++)
          for (let gz = Math.floor((Math.min(seg.az, seg.bz) - seg.w) / 25); gz <= Math.floor((Math.max(seg.az, seg.bz) + seg.w) / 25); gz++) {
            const k = `${gx},${gz}`;
            let l = this.deckGrid.get(k);
            if (!l) this.deckGrid.set(k, (l = []));
            l.push(seg);
          }
      }
    }
    this.maskDirty = true;
    this.scattersDirty = true;
    this.lampsDirty = true;
    this.onChange?.();
  }

  private remove(ch: Chunk, replacing = false) {
    this.group.remove(ch.group);
    this.landmarks.remove(ch.key);
    ch.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      if (m instanceof THREE.InstancedMesh) m.dispose();
      else m.geometry.dispose();
      const mat = m.material as THREE.MeshStandardMaterial;
      if (mat.userData.perChunk) { mat.map?.dispose(); mat.dispose(); }
    });
    if (ch.lod === 0 && !this.ghost) {
      this.colliders.removeOwner(ch.key);
      this.net.remove(ch.key);
      for (const [k, l] of this.deckGrid) {
        const kept = l.filter((s) => s.owner !== ch.key);
        if (kept.length) this.deckGrid.set(k, kept); else this.deckGrid.delete(k);
      }
    }
    if (!replacing) this.chunks.delete(ch.key);
    this.maskDirty = true;
    this.lampsDirty = true;
  }

  /** The building whose wall is nearest to (x, z), within maxDist meters (detailed chunks only). */
  buildingNear(x: number, z: number, maxDist = 2): BuildingHit | null {
    const ch = this.chunkAt(x, z);
    if (!ch || ch.lod !== 0) return null;
    if (!ch.fpGrid) {
      ch.fpGrid = new Map();
      for (const f of ch.footprints) {
        let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
        for (let q = 0; q < f.ring.length; q += 2) { x0 = Math.min(x0, f.ring[q]); x1 = Math.max(x1, f.ring[q]); z0 = Math.min(z0, f.ring[q + 1]); z1 = Math.max(z1, f.ring[q + 1]); }
        for (let i = Math.floor((x0 - 3) / 40); i <= Math.floor((x1 + 3) / 40); i++) for (let j = Math.floor((z0 - 3) / 40); j <= Math.floor((z1 + 3) / 40); j++) {
          const k = `${i},${j}`; let l = ch.fpGrid.get(k); if (!l) ch.fpGrid.set(k, (l = [])); l.push(f);
        }
      }
    }
    const lx = x - ch.x0, lz = z - ch.z0;
    let best: BuildingHit | null = null;
    for (const f of ch.fpGrid.get(`${Math.floor(lx / 40)},${Math.floor(lz / 40)}`) ?? []) {
      const r = f.ring, n = r.length / 2;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const ax = r[i * 2], az = r[i * 2 + 1], ex = r[j * 2] - ax, ez = r[j * 2 + 1] - az, l2 = ex * ex + ez * ez;
        if (l2 < 4) continue; // too short to have a door
        const t = Math.max(0.1, Math.min(0.9, ((lx - ax) * ex + (lz - az) * ez) / l2));
        const px = ax + ex * t, pz = az + ez * t, d = Math.hypot(lx - px, lz - pz);
        if (d > maxDist || (best && d >= best.dist)) continue;
        const len = Math.sqrt(l2);
        best = {
          chunk: ch, fp: f, ring: r.map((v, k) => v + (k % 2 ? ch.z0 : ch.x0)), wall: i,
          point: new THREE.Vector3(px + ch.x0, f.base, pz + ch.z0), out: new THREE.Vector3(-ez / len, 0, ex / len), dist: d,
        };
      }
    }
    return best;
  }

  /** Hide a building (a project moved in and brings its own). */
  hide(chunkKey: string, fpKey: number) {
    let s = this.hidden.get(chunkKey);
    if (!s) this.hidden.set(chunkKey, (s = new Set()));
    s.add(fpKey);
    const ch = this.chunks.get(chunkKey);
    const f = ch?.footprints.find((fp) => fp.key === fpKey);
    const m = f ? ch?.buildings[f.cell] : null;
    if (ch?.shops) takeDown(ch.shops, fpKey);
    if (m && f && (m.geometry.attributes.position as THREE.BufferAttribute).array) collapse(m, f.start, f.count);
  }

  /** Install finished chunks: detailed ones first, nearest first. */
  pump(p?: { x: number; z: number }, max = this.installsPerFrame) {
    if (!this.ready.length) return;
    if (p) this.ready.sort((a, b) => (a.out.lod - b.out.lod) * 1e7 + this.distTile(a.out, p) - this.distTile(b.out, p));
    for (let n = 0; n < max && this.ready.length; n++) {
      const { out, done } = this.ready.shift()!;
      const key = this.key(out.tx, out.ty);
      if (this.loading.get(key) === out.lod) this.loading.delete(key);
      if (this.want.get(key) === out.lod) this.install(out); else out.tex?.close();
      done();
    }
  }

  private distTile(o: ChunkOut, p: { x: number; z: number }) {
    return this.distRect(p.x, p.z, this.frame.tileRect(Z, o.tx, o.ty));
  }

  private tick(time: number) {
    const sh = shared3!;
    const n = shared.uNight.value;
    sh.headMat.emissiveIntensity = n * 3;
    sh.poolMat.opacity = n * 0.3;
    sh.litMat.color.copy(LAMP).multiplyScalar(n * 3);
    // With real lights running, the painted pools of light under each lamp stand down.
    sh.poolMat.visible = sh.litMat.visible = !lights.enabled;
    const tick = Math.floor(time * 4);
    if (tick !== this.lastBulb) {
      this.lastBulb = tick;
      for (const ch of this.chunks.values()) {
        if (!ch.bulbs) continue;
        ch.bulbInfo.forEach((b, i) => {
          const st = signalState(ch.signals[b.sig]?.phase ?? 0, b.group, time);
          for (const k of [0, 3]) {
            ch.bulbs!.setColorAt(i * 6 + k, st === 'r' ? RED : OFF);
            ch.bulbs!.setColorAt(i * 6 + k + 1, st === 'y' ? AMB : OFF);
            ch.bulbs!.setColorAt(i * 6 + k + 2, st === 'g' ? GRN : OFF);
          }
        });
        if (ch.bulbs.instanceColor) ch.bulbs.instanceColor.needsUpdate = true;
      }
    }
    if (this.maskDirty) this.updateMask();
  }

  /** Tell the far terrain which tiles are covered by chunks (it discards fragments there). */
  updateMask(center?: { tx: number; ty: number }) {
    this.maskDirty = false;
    const n = farMask.n, data = farMask.tex!.image.data as Uint8Array;
    if (center) farMask.base = { tx: center.tx - n / 2, ty: center.ty - n / 2 };
    const b = farMask.base;
    data.fill(0);
    for (const ch of this.chunks.values()) {
      const i = ch.tx - b.tx, j = ch.ty - b.ty;
      if (i >= 0 && j >= 0 && i < n && j < n) data[(j * n + i) * 4] = 255;
    }
    farMask.tex!.needsUpdate = true;
    const r = this.frame.tileRect(Z, b.tx, b.ty);
    farMask.uOrigin.value.set(r.x0, r.z0);
    farMask.uCell.value = r.size;
  }

  /**
   * Stop being the world and become scenery: after a rebase the old chunks stay on screen (moved into
   * the new frame by the caller) until the new ones arrive, but they no longer collide, route traffic
   * or stream. Their tile keys are shared with the new world's, so removing them later must not touch
   * colliders or the road network.
   */
  private ghost = false;
  freeze() {
    for (const ch of this.chunks.values()) if (ch.lod === 0) { this.colliders.removeOwner(ch.key); this.net.remove(ch.key); }
    this.ghost = true;
    this.disposed = true;
    this.want.clear();
    for (const r of this.ready) { r.out.tex?.close(); r.done(); }
    this.ready = [];
  }

  /** Drop ghost chunks the new world has covered (any detail level), keeping the rest as stand-ins. */
  pruneUnder(cover: (key: string) => boolean) {
    for (const ch of [...this.chunks.values()]) if (cover(ch.key)) this.remove(ch);
  }

  dispose() {
    this.disposed = true;
    for (const ch of [...this.chunks.values()]) this.remove(ch);
    this.landmarks.dispose();
    this.want.clear();
    for (const r of this.ready) { r.out.tex?.close(); r.done(); }
    this.ready = [];
  }
}

/** Make a range of vertices degenerate (all at the first one) so those triangles vanish. */
/** The signs of a building that is taken down. */
function takeDown(shops: NonNullable<Chunk['shops']>, key: number) {
  for (let i = 0; i < shops.of.length; i += 3) if (shops.of[i] === key) collapse(shops.mesh, shops.of[i + 1], shops.of[i + 2]);
}
function collapse(mesh: THREE.Mesh, start: number, count: number) {
  const pos = mesh.geometry.attributes.position as THREE.BufferAttribute;
  const x = pos.getX(start), y = pos.getY(start) - 50, z = pos.getZ(start);
  for (let i = start; i < start + count; i++) pos.setXYZ(i, x, y, z);
  pos.needsUpdate = true;
}
