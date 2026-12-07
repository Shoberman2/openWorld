// Three drawn looks over the finished 3D frame.
//
// Toy (uToy): the city as a model on a table, bright and a little unreal. Colors are pushed toward clear,
// cheerful ones (a beige wall turns sand, a grey-green one mint), shade is lifted so nothing goes muddy, a
// thin soft line holds the shapes, and from above only the part of the city you look at is sharp: what is
// nearer and farther falls out of focus, the way a photo of a miniature does. It can also be drawn in
// small pixels (uBlock above 1).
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
  uniform float uToy, uFocus, uBlur, uVibe, uLift, uCel, uInk, uBlurNear, uBlurFar;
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
  void toy() {
    vec2 px = 1.0 / uRes;
    vec2 uv = vUv;
    if (uBlock > 1.0) uv = (floor(vUv * uRes / uBlock) + 0.5) * uBlock / uRes;
    float d0 = depthAt(uv);
    bool sky = d0 >= 0.99999;
    float dist = uNear / max(1.0 - d0, 1e-7);
    // Out of focus: how far this point is from the distance the camera looks at, nearer or farther.
    float coc = 0.0;
    if (uDepthOn > 0.0 && uFocus > 0.0) {
      float off = sky ? 1.0 : dist < uFocus ? (uFocus - dist) / uFocus * uBlurNear : (dist - uFocus) / uFocus * uBlurFar;
      coc = smoothstep(0.3, 1.25, off) * uBlur;
    }
    vec3 c = texture2D(tDiffuse, uv).rgb;
    if (coc > 0.35) {
      // A disc of taps on a spiral: even coverage with no visible pattern.
      vec3 acc = c;
      for (int i = 0; i < 16; i++) {
        float fi = float(i) + 0.5;
        float r = sqrt(fi / 16.0) * coc, a = fi * 2.39996;
        acc += texture2D(tDiffuse, uv + vec2(cos(a), sin(a)) * r * px).rgb;
      }
      c = acc / 17.0;
    }
    // Clear color: the less color a surface has, the more it is given, so walls stop being grey-brown.
    float g = luma(c);
    float chroma = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
    c = g + (c - g) * mix(uVibe, 1.0 + (uVibe - 1.0) * 0.3, smoothstep(0.05, 0.5, chroma));
    c = max(c, 0.0);
    // Shade is lifted: a toy under a big soft light.
    c = mix(c, sqrt(c), uLift);
    // Light in soft steps.
    float l = max(luma(c), 1e-4);
    float steps = l * 5.0;
    float lq = (floor(steps) + smoothstep(0.2, 0.8, fract(steps))) / 5.0;
    c *= mix(1.0, lq / l, uCel);
    // A thin line where one thing ends and another begins, gone where the picture is out of focus.
    if (uDepthOn > 0.0 && !sky && uInk > 0.0) {
      float jump = max(depthJump(uv, px * uLine * max(1.0, uBlock), d0), depthJump(uv, px * uLine * 2.0 * max(1.0, uBlock), d0) * 0.7);
      float ink = smoothstep(0.06, 0.22, jump) * (1.0 - smoothstep(1400.0, 4200.0, dist)) * (1.0 - smoothstep(0.6, 3.0, coc));
      c = mix(c, c * vec3(0.22, 0.24, 0.34), ink * uInk);
    }
    gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
  }
  void main() {
    if (uToy > 0.5) { toy(); return; }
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
    /** 1: the toy look. */
    uToy: { value: 0 },
    /** The distance that is in focus, in meters (0: everything is). Set while the city is seen from above. */
    uFocus: { value: 0 },
    /** The widest blur, in output pixels, and how fast it grows nearer and farther than the focus. */
    uBlur: { value: 4 }, uBlurNear: { value: 1.35 }, uBlurFar: { value: 1 },
    /** Color given to pale surfaces, how much shade is lifted, how stepped the light is, how dark the line. */
    uVibe: { value: 2.5 }, uLift: { value: 0.3 }, uCel: { value: 0.25 }, uInk: { value: 0.5 },
  };
  /** Which of the looks this pass draws: the toy city, the animated film, or chunky pixels. */
  set mode(next: 'toy' | 'toon' | 'pixel') {
    this.uniforms.uToy.value = next === 'toy' ? 1 : 0;
    this.uniforms.uToon.value = next === 'toon' ? 1 : 0;
    this.uniforms.uOutline.value = next === 'toon' ? 0.9 : 0.3;
  }
  get mode() { return this.uniforms.uToy.value > 0.5 ? 'toy' : this.uniforms.uToon.value > 0.5 ? 'toon' : 'pixel'; }
  private blur = 4;
  private amount = 1;
  private height = 900;
  /**
   * Focus on what is `distance` meters away (the map camera, on the spot it looks at). 0: all of it is sharp.
   * `amount` (0..1) is how much of the blur is used: it comes in as the camera rises over the city.
   */
  focus(distance: number, amount = 1) {
    this.uniforms.uFocus.value = amount > 0.01 ? distance : 0;
    this.amount = amount;
    this.uniforms.uBlur.value = this.blur * amount * this.height / 900;
  }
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
    this.height = height;
    this.uniforms.uBlur.value = this.blur * this.amount * height / 900;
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
