import * as THREE from 'three';

/*
 * What moves on a car, moved where it is drawn. Each instance carries `aDrive` (how far its front wheels are turned,
 * how far its wheels have rolled, how much it noses down, how far it leans); each vertex knows the wheel it is part of
 * (`aHub`, see carShape.ts). So a street of cars that steer, roll and brake is still one draw per kind of vehicle.
 */
const MOVE_PARS = /* glsl */ `
  attribute vec4 aHub; attribute vec4 aDrive;
  vec3 carTurn(vec3 v) {
    float c = cos(aDrive.y), s = sin(aDrive.y);
    v = vec3(v.x, v.y * c - v.z * s, v.y * s + v.z * c);
    float a = aDrive.x * aHub.w;
    c = cos(a); s = sin(a);
    return vec3(v.x * c + v.z * s, v.y, v.z * c - v.x * s);
  }`;
/** The body on its springs: it noses down and leans out over wheels that stay on the road. */
const SWAY = 'transformed.y += aDrive.w * transformed.x - aDrive.z * transformed.z;';

/**
 * Automotive finish for the traffic's instanced bodies. One material, told apart per vertex by what the part is
 * made of (`FINISH` in carShape.ts): panels are metallic paint under a clear coat, windows glossy dark glass,
 * rims and trim bright metal, tires and plastic matte. The instance's paint goes on the painted panels only.
 * `own`: the paint of a car on its own (an agent's), whose wheels are objects its owner turns.
 */
export function carPaintMaterial(lite = false, own?: THREE.ColorRepresentation) {
  const still = own !== undefined, paint = { value: new THREE.Color(own) };
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.4, clearcoat: lite ? 0 : 1, clearcoatRoughness: 0.06, envMapIntensity: 1.25 });
  m.onBeforeCompile = (sh) => {
    if (still) sh.uniforms.uPaint = paint;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        ${still ? 'uniform vec3 uPaint;' : MOVE_PARS}
        attribute float aFinish;
        varying float vFinish;`)
      .replace('#include <beginnormal_vertex>', still ? '#include <beginnormal_vertex>' : `#include <beginnormal_vertex>
        if (aHub.y > 0.0) objectNormal = carTurn(objectNormal);`)
      .replace('#include <begin_vertex>', still ? '#include <begin_vertex>' : `#include <begin_vertex>
        if (aHub.y > 0.0) {
          transformed = aHub.xyz + carTurn(transformed - aHub.xyz);
          // The tire stands flat on the road.
          transformed.y = max(transformed.y, 0.0);
        } else { ${SWAY} }`)
      .replace('#include <color_vertex>', `#include <color_vertex>
        if (aFinish > 0.5) vColor.rgb = color.rgb;${still ? ' else vColor.rgb = uPaint;' : ''}
        vFinish = aFinish;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vFinish;
        float isPart(float k) { return step(abs(vFinish - k), 0.5); }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float cPaint = isPart(0.0), cGlass = isPart(1.0), cRubber = isPart(2.0), cTrim = isPart(3.0), cMetal = isPart(4.0), cLivery = isPart(5.0), cLens = isPart(6.0);
        roughnessFactor = cPaint * 0.3 + cGlass * 0.04 + cRubber * 0.92 + cTrim * 0.55 + cMetal * 0.3 + cLivery * 0.34 + cLens * 0.1;`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor = cPaint * 0.42 + cMetal * 0.7;`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          material.clearcoat = cPaint + cGlass + cLivery + cLens;
        #endif`);
  };
  m.customProgramCacheKey = () => `car-finish-${lite ? 1 : 0}${still ? 1 : 0}`;
  return m;
}

/**
 * The lamps of the same bodies. Each knows what it is for (`LAMP` in carShape.ts), and each instance whether it is
 * braking and which way it signals (`aLamp`): headlamps are clear by day and bright at night, tail lamps glow after
 * dark, brake lamps and indicators light when the car brakes and turns.
 */
export function carLampMaterial(night: { value: number }) {
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uCarNight = night;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 aDrive; attribute vec2 aLamp; attribute float aFinish;
        uniform float uCarNight;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${SWAY}`)
      .replace('#include <color_vertex>', `#include <color_vertex>
        float lampFull = 0.7 + uCarNight * 2.6, lampStop = max(lampFull, 1.7), lampOn = lampFull;
        if (aFinish > 0.5 && aFinish < 1.5) lampOn = mix(mix(0.3, 1.25, uCarNight), lampStop, aLamp.x);
        else if (aFinish > 1.5 && aFinish < 2.5) lampOn = mix(0.16, lampStop, aLamp.x);
        else if (aFinish > 2.5 && aFinish < 3.5) lampOn = mix(0.3, max(lampFull * 0.8, 1.6), step(0.5, aLamp.y));
        else if (aFinish > 3.5 && aFinish < 4.5) lampOn = mix(0.3, max(lampFull * 0.8, 1.6), step(0.5, -aLamp.y));
        vColor.rgb *= lampOn;`);
  };
  m.customProgramCacheKey = () => 'car-lamps';
  return m;
}
