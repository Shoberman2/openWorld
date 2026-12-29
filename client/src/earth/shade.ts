// How things look where the sun does not reach them.
import type * as THREE from 'three';

/**
 * Shade takes some of the sky's color (lavender at dusk, soft blue by day), as in the game this
 * world is styled after, but not all of it.
 */
export const NEUTRAL_SHADE = /* glsl */ `
  {
    vec3 ind = reflectedLight.indirectDiffuse;
    float il = dot(ind, vec3(0.2126, 0.7152, 0.0722));
    reflectedLight.indirectDiffuse = mix(vec3(il), ind, 0.4);
    // Rough surfaces (asphalt, render) shouldn't mirror the sky's hue either.
    vec3 isp = reflectedLight.indirectSpecular;
    float sl = dot(isp, vec3(0.2126, 0.7152, 0.0722));
    reflectedLight.indirectSpecular = mix(isp, vec3(sl), smoothstep(0.3, 0.8, roughnessFactor) * 0.7);
  }`;

/** For a material that has no shader code of its own. */
export function neutral<T extends THREE.Material>(m: T): T {
  m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${NEUTRAL_SHADE}`); };
  m.customProgramCacheKey = () => 'earth-neutral-1';
  return m;
}
