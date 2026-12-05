// The pixel look: the finished 3D frame redrawn as chunky pixels. Every block is the average of the
// full-resolution picture under it (so nothing crawls or sparkles as the camera moves, the way a frame
// simply drawn small would), its color is stepped to a short ramp with an ordered dither, and blocks on
// the near side of a jump in depth get a darker edge: the ink line pixel art puts around a shape.
// It runs after the grade, on the image as displayed, and only changes how the world is drawn: the
// geometry, light and motion underneath are the same.
import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';

const VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const FRAG = /* glsl */ `
  uniform sampler2D tDiffuse, tDepth;
  uniform vec2 uRes;
  uniform float uBlock, uLevels, uDither, uOutline, uNear, uDepthOn;
  varying vec2 vUv;
  // 4x4 ordered dither, 0..1.
  float bayer2(vec2 a) { a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
  float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }
  float depthAt(vec2 uv) { return texture2D(tDepth, uv).x; }
  void main() {
    vec2 cell = floor(vUv * uRes / uBlock);
    vec2 uv = (cell + 0.5) * uBlock / uRes;
    // Four smoothed taps a quarter block out cover the whole block.
    vec2 q = uBlock * 0.25 / uRes;
    vec3 c = (texture2D(tDiffuse, uv + vec2(-q.x, -q.y)).rgb + texture2D(tDiffuse, uv + vec2(q.x, -q.y)).rgb
            + texture2D(tDiffuse, uv + vec2(-q.x, q.y)).rgb + texture2D(tDiffuse, uv + q).rgb) * 0.25;

    if (uDepthOn > 0.0 && uOutline > 0.0) {
      // Stored depth runs straight across a flat surface on screen, so "left + right - 2 x here" is zero on
      // a wall or the street however steeply it is seen, and positive where a neighbor drops away behind.
      vec2 st = uBlock / uRes;
      float d0 = depthAt(uv);
      if (d0 < 0.99999) {
        float lx = depthAt(uv - vec2(st.x, 0.0)) + depthAt(uv + vec2(st.x, 0.0)) - 2.0 * d0;
        float ly = depthAt(uv - vec2(0.0, st.y)) + depthAt(uv + vec2(0.0, st.y)) - 2.0 * d0;
        float away = 1.0 - d0;                      // about near / distance
        float jump = (max(lx, 0.0) + max(ly, 0.0)) / away;   // 0.5: what is behind is twice as far
        float dist = uNear / away;
        float edge = smoothstep(0.1, 0.32, jump) * (1.0 - smoothstep(90.0, 420.0, dist));
        c *= 1.0 - uOutline * edge;
      }
    }

    // A short ramp per channel, dithered per block so skies and walls step in a pattern, not in bands.
    float t = bayer4(cell) - 0.46875;
    c = floor(c * uLevels + 0.5 + t * uDither) / uLevels;
    gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
  }`;

export class PixelPass extends Pass {
  readonly uniforms = {
    tDiffuse: { value: null as THREE.Texture | null }, tDepth: { value: null as THREE.Texture | null },
    uRes: { value: new THREE.Vector2(1280, 720) },
    /** Side of one chunky pixel, in output pixels. */
    uBlock: { value: 3 },
    /** Color steps per channel. */
    uLevels: { value: 32 },
    uDither: { value: 0.6 },
    /** How dark the edge line is (0 none). */
    uOutline: { value: 0.3 },
    uNear: { value: 0.25 }, uDepthOn: { value: 0 },
  };
  private mat: THREE.ShaderMaterial;
  private quad = new FullScreenQuad();

  constructor(private camera: THREE.PerspectiveCamera, private depth: () => THREE.Texture | null) {
    super();
    this.mat = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false });
    this.quad.material = this.mat;
  }

  setSize(width: number, height: number) { this.uniforms.uRes.value.set(width, height); }

  render(renderer: THREE.WebGLRenderer, write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget) {
    const u = this.uniforms, depth = this.depth();
    u.tDiffuse.value = read.texture;
    u.tDepth.value = depth;
    u.uDepthOn.value = depth ? 1 : 0;
    u.uNear.value = this.camera.near;
    renderer.setRenderTarget(this.renderToScreen ? null : write);
    this.quad.render(renderer);
  }

  dispose() { this.mat.dispose(); this.quad.dispose(); }
}
