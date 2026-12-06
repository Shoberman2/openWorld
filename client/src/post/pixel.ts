// Two drawn looks over the finished 3D frame.
//
// Animated (uToon): the picture at full resolution, drawn like an animated film. Color is flattened into a
// few soft steps of light and made richer, and an ink line runs wherever one thing ends and another begins
// (a jump in depth) and, more faintly, along strong edges in the picture itself (window rows, road paint).
//
// Pixel: the frame redrawn as chunky pixels. Every block is the average of the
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
  uniform float uBlock, uLevels, uDither, uOutline, uNear, uDepthOn, uToon, uLine;
  varying vec2 vUv;
  float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
  // 4x4 ordered dither, 0..1.
  float bayer2(vec2 a) { a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
  float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }
  float depthAt(vec2 uv) { return texture2D(tDepth, uv).x; }
  // How strongly depth breaks around a point, looking \`st\` to each side: 0 on any flat surface however
  // steeply it is seen, 0.5 where what is behind is twice as far away.
  float depthJump(vec2 uv, vec2 st, float d0) {
    float lx = depthAt(uv - vec2(st.x, 0.0)) + depthAt(uv + vec2(st.x, 0.0)) - 2.0 * d0;
    float ly = depthAt(uv - vec2(0.0, st.y)) + depthAt(uv + vec2(0.0, st.y)) - 2.0 * d0;
    return (max(lx, 0.0) + max(ly, 0.0)) / (1.0 - d0);
  }
  void toon() {
    vec2 px = 1.0 / uRes;
    vec3 c0 = texture2D(tDiffuse, vUv).rgb;
    // A little of the neighbors: paint has no grain.
    vec2 o = px * 1.25;
    vec3 n1 = texture2D(tDiffuse, vUv + vec2(o.x, 0.0)).rgb, n2 = texture2D(tDiffuse, vUv - vec2(o.x, 0.0)).rgb;
    vec3 n3 = texture2D(tDiffuse, vUv + vec2(0.0, o.y)).rgb, n4 = texture2D(tDiffuse, vUv - vec2(0.0, o.y)).rgb;
    vec3 c = c0 * 0.4 + (n1 + n2 + n3 + n4) * 0.15;
    // Light in a few soft steps (cel shading), then richer color with a touch more contrast.
    float l = max(luma(c), 1e-4);
    float steps = l * 6.0;
    float lq = (floor(steps) + smoothstep(0.3, 0.7, fract(steps))) / 6.0;
    c *= mix(1.0, lq / l, 0.62);
    float g = luma(c);
    c = mix(vec3(g), c, 1.34);
    c = (c - 0.5) * 1.06 + 0.5;
    // Ink: a line where depth breaks, and a fainter one on strong edges in the picture.
    float ink = 0.0;
    float d0 = depthAt(vUv);
    if (uDepthOn > 0.0 && d0 < 0.99999) {
      float dist = uNear / (1.0 - d0);
      float jump = max(depthJump(vUv, px * uLine, d0), depthJump(vUv, px * uLine * 2.0, d0) * 0.8);
      ink = smoothstep(0.05, 0.2, jump) * (1.0 - smoothstep(900.0, 3200.0, dist));
      float gx = luma(n1) - luma(n2), gy = luma(n3) - luma(n4);
      ink = max(ink, smoothstep(0.16, 0.42, length(vec2(gx, gy))) * 0.38 * (1.0 - smoothstep(120.0, 520.0, dist)));
    }
    c = mix(c, c * vec3(0.16, 0.15, 0.2), ink * uOutline);
    gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
  }
  void main() {
    if (uToon > 0.5) { toon(); return; }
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
    /** 1: the animated look (full resolution, no blocks). 0: chunky pixels. */
    uToon: { value: 0 },
    /** Width of the ink line of the animated look, in output pixels. */
    uLine: { value: 1.5 },
  };
  /** Which of the two looks this pass draws. */
  set toon(on: boolean) { this.uniforms.uToon.value = on ? 1 : 0; this.uniforms.uOutline.value = on ? 0.9 : 0.3; }
  get toon() { return this.uniforms.uToon.value > 0.5; }
  private mat: THREE.ShaderMaterial;
  private quad = new FullScreenQuad();

  constructor(private camera: THREE.PerspectiveCamera, private depth: () => THREE.Texture | null) {
    super();
    this.mat = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false });
    this.quad.material = this.mat;
  }

  setSize(width: number, height: number) {
    this.uniforms.uRes.value.set(width, height);
    // The ink keeps its weight on a dense screen.
    this.uniforms.uLine.value = Math.max(1, Math.min(3, height / 900 * 1.4));
  }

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
