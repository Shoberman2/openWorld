// The two pools of the 9/11 Memorial: square voids where the towers stood. Measured (laser survey of 2014, over the plaza): the sheet of
// water behind the parapets at 0.5 m, the basin 8.25 m under the plaza, 53 m to a side, the void in its middle 14 m to a side and 5.75 m
// deeper. The parapets with the names (29.3 m out, their corners cut) are the map's, 1.07 m high.
// Nothing can be dug into the ground here: the void is worked out for every dot of the square that covers it, as seen through it.
import * as THREE from 'three';
import { NEUTRAL_SHADE } from '../shade.ts';
import { solidMat, type Built } from './kit.ts';
import { Parts, both, type P3 } from './monument-parts.ts';
import { screenTime } from './timessq.ts';

export const POOL = { half: 26.5, inner: 7, top: 0.5, floor: -8.25, deep: -14, out: 29.3, cut: 27.5, wall: 28.1, parapet: 1.07 };

let mat: THREE.MeshStandardMaterial | null = null;
function voidMaterial() {
  if (mat) return mat;
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0 }), f = (v: number) => v.toFixed(3);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWaterT = screenTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt; varying vec3 vRay; varying vec3 vEx; varying vec3 vEz;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vAt = position; vEx = normalize(mat3(modelMatrix) * vec3(1.0, 0.0, 0.0)); vEz = normalize(mat3(modelMatrix) * vec3(0.0, 0.0, 1.0));
        vec3 ray = (modelMatrix * vec4(position, 1.0)).xyz - cameraPosition; vRay = vec3(dot(ray, vEx), ray.y, dot(ray, vEz));`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        uniform float uWaterT; varying vec3 vAt; varying vec3 vRay; varying vec3 vEx; varying vec3 vEz;
        float mh(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
        float mn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mh(i), mh(i + vec2(1, 0)), f.x), mix(mh(i + vec2(0, 1)), mh(i + vec2(1, 1)), f.x), f.y); }
        /** The wall of a square shaft that a ray meets from inside: how far on, and which one (its normal). */
float shaft(vec3 o, vec3 d, float h, out vec3 n) { vec2 e = vec2(d.x < 0.0 ? -1.0 : 1.0, d.z < 0.0 ? -1.0 : 1.0), t = (e * h - o.xz) / (e * max(abs(d.xz), 1e-5)); if (t.x < t.y) { n = vec3(-e.x, 0.0, 0.0); return t.x; } n = vec3(0.0, 0.0, -e.y); return t.y; }
        vec3 vN; float vSun, vDeep, vWet;`)
      .replace('#include <color_fragment>', `
        vec3 rd = normalize(vRay), at = vAt, vn; rd.y = min(rd.y, -1e-3);
        float tw = shaft(at, rd, ${f(POOL.half)}, vn), tf = (${f(POOL.floor)} - at.y) / rd.y, lip = ${f(POOL.top)}, high = ${f(POOL.top - POOL.floor)}; bool isWall = tw < tf, low = false;
        at += rd * min(tw, tf);
        if (!isWall && max(abs(at.x), abs(at.z)) < ${f(POOL.inner)}) {
          low = true; lip = ${f(POOL.floor)}; high = ${f(POOL.floor - POOL.deep)}; tw = shaft(at, rd, ${f(POOL.inner)}, vn); tf = (${f(POOL.deep)} - at.y) / rd.y; isWall = tw < tf; at += rd * min(tw, tf);
        }
        if (!isWall) vn = vec3(0.0, 1.0, 0.0);
        vN = vn;
        float side = isWall ? (abs(vn.x) > 0.5 ? at.z : at.x) : 0.0, fall = (lip - at.y), fine = 1.0 - smoothstep(0.15, 0.6, fwidth(side) * 5.0);
        // Dark granite, and before it the water: strands at the lip that spread into a veil, faster the lower they are.
        vec3 stone = vec3(0.028, 0.03, 0.032);
        float run = sqrt(max(fall, 0.0) * 2.0 / 9.8) - uWaterT, strand = mn(vec2(side * 5.2, run * 3.0)), veil = mn(vec2(side * 1.3 + 7.0, run * 1.6)), sheet = isWall ? mix(0.5, smoothstep(0.3, 0.75, strand), fine * mix(1.0, 0.45, fall / high)) * (0.55 + 0.45 * veil) : 0.0;
        float edge = low ? ${f(POOL.inner)} - max(abs(at.x), abs(at.z)) : ${f(POOL.half)} - max(abs(at.x), abs(at.z)), ripple = mn(at.xz * 2.2 + uWaterT * vec2(0.35, 0.22)) * mn(at.xz * 0.9 - uWaterT * 0.2);
        float foam = isWall ? 0.0 : smoothstep(1.6, 0.0, edge) * (0.5 + 0.5 * mn(at.xz * 3.0 - uWaterT * 0.9));
        diffuseColor.rgb = isWall ? mix(stone, vec3(0.42, 0.46, 0.48), sheet * 0.62) : mix(low ? vec3(0.008, 0.011, 0.012) : vec3(0.03, 0.038, 0.04) + ripple * 0.05, vec3(0.5, 0.54, 0.55), foam * 0.7);
        vWet = isWall ? 0.55 : 0.3; vDeep = low ? 0.16 : isWall ? mix(0.75, 0.4, fall / high) : 0.5;
        // Where the sun reaches in over the edge.
        vSun = 1.0;
        #if NUM_DIR_LIGHTS > 0
          vec3 lw = inverseTransformDirection(directionalLights[0].direction, viewMatrix), l = vec3(dot(lw, vEx), lw.y, dot(lw, vEz));
          if (l.y > 0.01) { vec3 up = at + l * ((${f(POOL.top)} - at.y) / l.y); vSun = smoothstep(0.3, -0.3, max(abs(up.x), abs(up.z)) - ${f(POOL.half)}); if (low) { vec3 mid = at + l * ((${f(POOL.floor)} - at.y) / l.y); vSun *= smoothstep(0.3, -0.3, max(abs(mid.x), abs(mid.z)) - ${f(POOL.inner)}); } } else vSun = 0.0;
        #endif`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vWet;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(vEx * vN.x + vec3(0.0, vN.y, 0.0) + vEz * vN.z, 0.0)).xyz);')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.directDiffuse *= vSun; reflectedLight.directSpecular *= vSun; reflectedLight.indirectDiffuse *= vDeep; reflectedLight.indirectSpecular *= vDeep * vDeep;
        ${NEUTRAL_SHADE}`);
  };
  m.customProgramCacheKey = () => 'earth-memorial-void-1';
  return (mat = m);
}

export function memorialPool(): Built {
  const p = new Parts(), bronze = solidMat('pool-bronze', 0x342d26, 0.5, 0.35), granite = solidMat('pool-granite', 0x24262a, 0.35, 0), wet = solidMat('pool-shelf', 0x1a1d20, 0.3, 0), { half: A, out: O, cut: C, wall: W, parapet: H, top: Y } = POOL;
  p.faces(voidMaterial(), [[[-A, Y, A], [A, Y, A], [A, Y, -A], [-A, Y, -A]]]);
  // Around it: the shelf the water comes over, the wall under the names, and their bronze, tilted to the reader.
  const eight = (r: number, c: number): [number, number][] => [[-c, -r], [c, -r], [r, -c], [r, c], [c, r], [-c, r], [-r, c], [-r, -c]], out = eight(O, C), mid = eight(W, W - (O - C) * 0.55), inn: [number, number][] = [[-A, -A], [A, -A], [A, -A], [A, A], [A, A], [-A, A], [-A, A], [-A, -A]];
  const names: P3[][] = [], back: P3[][] = [], shelf: P3[][] = [];
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8, [a, b, c, d, e, f] = [out[i], out[j], mid[j], mid[i], inn[i], inn[j]];
    names.push([[b[0], H - 0.17, b[1]], [a[0], H - 0.17, a[1]], [d[0], H, d[1]], [c[0], H, c[1]]], [[b[0], H - 0.3, b[1]], [a[0], H - 0.3, a[1]], [a[0], H - 0.17, a[1]], [b[0], H - 0.17, b[1]]]);
    // (Set back under the bronze, as a reader's feet need it.)
    const k = 0.985; back.push([[b[0] * k, -0.3, b[1] * k], [a[0] * k, -0.3, a[1] * k], [a[0] * k, H - 0.3, a[1] * k], [b[0] * k, H - 0.3, b[1] * k]], [[d[0], Y - 0.6, d[1]], [c[0], Y - 0.6, c[1]], [c[0], H, c[1]], [d[0], H, d[1]]]);
    shelf.push(e[0] === f[0] && e[1] === f[1] ? [[d[0], Y, d[1]], [e[0], Y, e[1]], [c[0], Y, c[1]]] : [[d[0], Y, d[1]], [e[0], Y, e[1]], [f[0], Y, f[1]], [c[0], Y, c[1]]]);
  }
  p.faces(bronze, names); p.faces(granite, back); p.faces(wet, shelf);
  // Nobody gets over the names.
  p.solid(out.flat(), -1, H);
  const b = p.done();
  // The app's ground dips a little toward the pool, which is water on the map: paving goes from the plaza on to the parapet's foot.
  const far = eight(35, 33.2), foot = eight(28.7, 27.1), at: [number, number, boolean][] = [], STEPS = 5;
  for (let i = 0; i < 8; i++) for (let k = 0; k < STEPS; k++) { const f = k / STEPS, on = (r: [number, number][]) => [0, 1].map((c) => r[i][c] + (r[(i + 1) % 8][c] - r[i][c]) * f); const [a, c] = [on(far), on(foot)]; at.push([a[0], a[1], true], [c[0], c[1], false]); }
  const g = new THREE.BufferGeometry(), n = at.length, lay = (y: (x: number, z: number, out: boolean) => number) => { g.setAttribute('position', new THREE.Float32BufferAttribute(at.flatMap(([x, z, o]) => [x, y(x, z, o), z]), 3)); g.computeVertexNormals(); g.computeBoundingSphere(); };
  g.setAttribute('uv', new THREE.Float32BufferAttribute(at.flatMap(([x, z]) => [x, z]), 2)); g.setIndex(at.flatMap((_, q) => (q % 2 ? [] : [q, q + 1, (q + 2) % n, q + 1, (q + 3) % n, (q + 2) % n]))); lay(() => 0);
  const rim = new THREE.Mesh(g, both('pool-paving', 0xa29f99, 0.95)); rim.receiveShadow = true;
  // (Nor is it quite level: the shelf has to lie over the plaza's paving at every corner.)
  const still = [...b.group.children]; b.group.add(rim);
  b.settle = (ground, paving) => {
    let up = 0; for (const [x, z] of mid) for (const k of [0.95, 1, 1.03]) up = Math.max(up, ground(x * k, z * k) + paving(x * k, z * k) - (Y - 0.08)); up = Math.min(0.9, up);
    for (const c of still) c.position.y = up; const flat = Math.max(...at.filter((q) => q[2]).map(([x, z]) => ground(x, z) + paving(x, z)), up - 0.2);
    lay((x, z, out) => (out ? ground(x, z) + paving(x, z) + 0.02 : Math.min(flat, up + 0.05)));
  };
  return b;
}
