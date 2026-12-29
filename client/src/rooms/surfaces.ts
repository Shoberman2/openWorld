// Real-looking interior surfaces: an albedo, a normal map and a roughness map each, painted once (paint.ts) and kept.
// Polished stone and wood get a clear coat, so they pick up the room's lights and the city outside the windows.
import { paintAhead, painted } from '../painter.ts';
import { pictureOf } from '../picture.ts';
import { reflectOut } from '../post/reflect.ts';
import { paint, type Painted, type SurfaceName } from './paint.ts';
import * as THREE from 'three';

export type { SurfaceName };

interface SurfaceSet { map: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture }
const cache = new Map<SurfaceName, SurfaceSet>();
/** Painted already, on another thread, and not yet asked for. */
const ready = new Map<SurfaceName, Painted>();
const coming = new Map<SurfaceName, Promise<void>>();
/** Has these painted on another thread, each once, and waits for them (not for ever): whoever asks for them then has them at once. */
export async function surfacesReady(...names: SurfaceName[]) {
  const fresh = names.filter((name) => !cache.has(name) && !coming.has(name));
  // (By two painters: where there is much to paint, that is half the wait.)
  for (const turn of [0, 1]) paintAhead(...fresh.filter((_, i) => i % 2 === turn));
  // (Somebody could not wait and has painted his own. And what could not be painted is begun again the next time.)
  for (const name of fresh) coming.set(name, painted(name).then((it) => { if (!cache.has(name)) ready.set(name, it); }, () => { coming.delete(name); }));
  let late: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([Promise.all(names.map((name) => !cache.has(name) && coming.get(name))), new Promise((ok) => { late = setTimeout(ok, WAIT); })]);
  clearTimeout(late);
}
/** After so long (ms) nobody waits any more for a painter that says nothing: what is missing is painted here. */
const WAIT = 5000;

/**
 * The texture set for a surface (painted the first time it's asked for): one for every room that has it. It stays with the
 * graphics card when a room is left (so nobody frees it), and the next one has it at once.
 */
export function surface(name: SurfaceName): SurfaceSet {
  let s = cache.get(name);
  if (!s) { cache.set(name, s = textures(name, ready.get(name) ?? paint(name))); ready.delete(name); }
  return s;
}
function textures(name: SurfaceName, { n, meters, ...dots }: Painted): SurfaceSet {
  // What the card has not asked for yet. (The front doors have the color of the walnut, and the rest waits for the first office.)
  let have: Partial<typeof dots> = dots;
  const mk = (which: keyof typeof dots, colorSpace: THREE.ColorSpace) => {
    const t = pictureOf(() => {
      const c = document.createElement('canvas'), all = have[which] ? have : have = paint(name);
      c.width = c.height = n;
      c.getContext('2d')!.putImageData(new ImageData(all[which]!, n, n), 0, 0);
      // (Should the card lose what it had, they are painted again.)
      delete all[which];
      return c;
    });
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1 / meters, 1 / meters);
    t.anisotropy = 8;
    t.colorSpace = colorSpace;
    return t;
  };
  return { map: mk('map', THREE.SRGBColorSpace), normalMap: mk('normalMap', THREE.NoColorSpace), roughnessMap: mk('roughnessMap', THREE.NoColorSpace) };
}

const POLISHED: Partial<Record<SurfaceName, { clearcoat: number; clearcoatRoughness: number }>> = {
  marble: { clearcoat: 1, clearcoatRoughness: 0.06 },
  oak: { clearcoat: 0.6, clearcoatRoughness: 0.22 },
  walnut: { clearcoat: 0.7, clearcoatRoughness: 0.18 },
  herringbone: { clearcoat: 0.6, clearcoatRoughness: 0.2 },
  concrete: { clearcoat: 0.45, clearcoatRoughness: 0.25 },
  terrazzo: { clearcoat: 0.9, clearcoatRoughness: 0.08 },
  tile: { clearcoat: 0.5, clearcoatRoughness: 0.12 },
  epoxy: { clearcoat: 0.8, clearcoatRoughness: 0.1 },
};

/** Polished enough to show a reflection of the room. */
const MIRRORED = new Set<SurfaceName>(['marble', 'terrazzo', 'epoxy', 'tile']);

/**
 * A material for a surface. UVs are expected in meters (see planarUV); the texture repeat converts
 * them to tiles. `tint` multiplies the albedo (vertex colors also multiply it when `vertexColors`).
 * `lite` (low quality / VR) drops the clear coat and normal map.
 */
export function surfaceMaterial(name: SurfaceName, opts: { tint?: THREE.ColorRepresentation; vertexColors?: boolean; lite?: boolean; normalScale?: number; side?: THREE.Side; ceiling?: boolean } = {}) {
  const s = surface(name);
  const pol = POLISHED[name];
  const base = {
    map: s.map, roughnessMap: s.roughnessMap, roughness: 1, metalness: 0,
    color: new THREE.Color(opts.tint ?? 0xffffff), vertexColors: !!opts.vertexColors, side: opts.side ?? THREE.FrontSide,
  };
  if (opts.lite) return new THREE.MeshStandardMaterial(name === 'acoustic' || opts.ceiling ? { ...base, emissive: new THREE.Color(0x3a3833) } : base);
  const n = opts.normalScale ?? 1;
  const extra = { normalMap: s.normalMap, normalScale: new THREE.Vector2(n, n) };
  // Ceilings are lit mostly by light bounced off the floor and walls: fake that bounce a little.
  const bounce = name === 'acoustic' || opts.ceiling ? { emissive: new THREE.Color(0x3a3833), emissiveIntensity: 1 } : {};
  if (pol) {
    const m = new THREE.MeshPhysicalMaterial({ ...base, ...extra, ...pol });
    // Polished stone and resin floors mirror the room (screen-space reflections, post/reflect.ts).
    if (MIRRORED.has(name)) {
      m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>\n${reflectOut('0.5')}`); };
      m.customProgramCacheKey = () => 'surface-mirrored';
    }
    return m;
  }
  return new THREE.MeshStandardMaterial({ ...base, ...extra, ...bounce });
}

/**
 * Give a geometry UVs in meters from its world-space position: floors and ceilings project from
 * above, walls along their face (by normal). Call after the geometry has its final transform baked in.
 */
export function planarUV(g: THREE.BufferGeometry, offset = { x: 0, z: 0 }) {
  const pos = g.attributes.position, nrm = g.attributes.normal;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + offset.x, y = pos.getY(i), z = pos.getZ(i) + offset.z;
    const nx = nrm ? Math.abs(nrm.getX(i)) : 0, ny = nrm ? Math.abs(nrm.getY(i)) : 1, nz = nrm ? Math.abs(nrm.getZ(i)) : 0;
    if (ny >= nx && ny >= nz) { uv[i * 2] = x; uv[i * 2 + 1] = z; }
    else if (nx >= nz) { uv[i * 2] = z; uv[i * 2 + 1] = y; }
    else { uv[i * 2] = x; uv[i * 2 + 1] = y; }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/**
 * Subtle plaster/fabric grain on a vertex-colored material, projected from world position (no UVs
 * needed): breaks up large flat walls and furniture faces without changing their colors.
 */
export function plasterDetail(mat: THREE.MeshStandardMaterial, strength = 0.07) {
  const tex = surface('plaster').map;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uGrain = { value: tex };
    sh.uniforms.uGrainK = { value: strength };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGrainP; varying vec3 vGrainN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGrainP = (modelMatrix * vec4(position, 1.0)).xyz; vGrainN = normalize(mat3(modelMatrix) * normal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uGrain; uniform float uGrainK; varying vec3 vGrainP; varying vec3 vGrainN;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 gw = pow(abs(vGrainN), vec3(4.0)); gw /= (gw.x + gw.y + gw.z);
        float g = texture2D(uGrain, vGrainP.zy * 0.4).g * gw.x + texture2D(uGrain, vGrainP.xz * 0.4).g * gw.y + texture2D(uGrain, vGrainP.xy * 0.4).g * gw.z;
        diffuseColor.rgb *= 1.0 + (g - 0.95) * uGrainK * 6.0;`);
  };
  mat.customProgramCacheKey = () => 'plasterDetail';
}
