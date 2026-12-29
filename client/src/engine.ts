import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { Bloom } from './post/bloom.ts';
import { lights } from './post/lights.ts';
import { FinalPass } from './post/final.ts';
import { TemporalUpscale } from './post/taa.ts';
import { PixelPass } from './post/pixel.ts';
import { prefs, onPrefs } from './prefs.ts';
import { Clouds, SkyDome, SkylineRing, artSky, makeStars } from './sky.ts';
import { WeatherState, Precipitation, Lightning, Aurora } from './weather.ts';
import { AtmospherePass } from './atmosphere.ts';
import { sendAhead } from './ahead.ts';
import { shine } from './glow.ts';
import { Fineness } from './fineness.ts';
import { Middle } from './pace.ts';
import { reportFailuresOnly } from './shaderReports.ts';
import { Whereabouts, WholeFrames } from './wholeFrames.ts';
import { still } from './still.ts';

export type QualityTier = 'ultra' | 'high' | 'low';

/**
 * A desktop GPU that can take Ultra: Apple silicon Macs, recent NVIDIA / AMD / Intel Arc cards.
 * Phones, tablets and integrated laptop graphics stay on High.
 */
function capableGpu() {
  try {
    const ua = navigator.userAgent;
    if (/Mobi|Android|iPhone|iPad|Quest|OculusBrowser/i.test(ua) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(ua))) return false;
    if ((navigator.hardwareConcurrency || 4) < 8) return false;
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return false;
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    if (/SwiftShader|llvmpipe|Software/i.test(name)) return false;
    // Safari only says "Apple GPU": on a Mac with 8+ cores that's Apple silicon.
    if (/Apple GPU/.test(name)) return /Macintosh/.test(ua);
    return /Apple M\d|RTX|Radeon RX ?[5-9]\d{3}|Radeon Pro|GTX 1[06-9]\d0|GTX 16\d0|Arc\(TM\) A|Arc A\d/i.test(name);
  } catch {
    return false;
  }
}

/**
 * Whether a VR headset could show the city here. Only for one is it drawn straight onto the canvas, whose edges have to be smoothed
 * then. Everywhere else the canvas only gets the finished picture, and smoothing that again takes four times its memory for nothing.
 * (No Mac has VR: not in the app, not in Chrome, and Safari there does not know of it. Vision Pro says it is a Mac too, but not Chrome.)
 */
const headsetHere = ({ xr, userAgent } = navigator) => !!xr && !/Electron/.test(userAgent) && !(/Macintosh/.test(userAgent) && /Chrome\//.test(userAgent));

const Q = new URLSearchParams(location.search).get('q');
const TIER: QualityTier = Q === 'low' ? 'low' : Q === 'ultra' ? 'ultra' : Q === 'high' ? 'high' : capableGpu() ? 'ultra' : 'high';

/**
 * Rendering quality tier, from `?q=` (Settings writes it) or, with none, the GPU:
 *  - `ultra`: up to a 4K-sized frame (Retina, or supersampled on a 1080p screen), an 8K sun shadow
 *    map, SMAA on top of the multisampling, finer ambient occlusion, max texture filtering and a
 *    wider detailed city;
 *  - `high`: the standard look;
 *  - `low` (`?q=low`: slow GPUs, headless tests) or a VR headset: the costly extras off (big shadow
 *    maps, soft shadow filtering, AO). Read it; set `low` before a DayNight is built.
 */
export const quality = { low: TIER === 'low', ultra: TIER === 'ultra', tier: TIER };
document.documentElement.dataset.quality = TIER;

// Sharp ground, roads and facades at grazing angles (three clamps this to what the GPU supports).
THREE.Texture.DEFAULT_ANISOTROPY = TIER === 'ultra' ? 16 : TIER === 'high' ? 8 : 1;

// How the world is drawn: a bright toy city (the default), the realistic picture, an animated-film look, or
// chunky pixels. `?look=toy|smooth|animated|pixel` overrides Settings for one visit.
export type Look = 'toy' | 'smooth' | 'animated' | 'pixel';
const LOOK_Q = new URLSearchParams(location.search).get('look');
const wantedLook = (): Look => (LOOK_Q === 'toy' || LOOK_Q === 'smooth' || LOOK_Q === 'animated' || LOOK_Q === 'pixel' ? LOOK_Q : prefs.look);
const passMode = (l: Look) => (l === 'toy' ? 'toy' : l === 'animated' ? 'toon' : 'pixel');
let look: Look = wantedLook();
let pixelLook = look === 'pixel';

/** Pixel ratio a tier asks for at this window size (Ultra: up to a 3840x2160-sized frame). */
function tierPixelRatio(w: number, h: number) {
  const dpr = window.devicePixelRatio || 1;
  if (quality.low) return 0.6;
  // Each chunky pixel already averages every screen pixel under it: drawing more than one per point would be wasted.
  if (pixelLook) return 1;
  if (!quality.ultra) return Math.min(dpr, 1.75);
  const k4 = Math.sqrt((3840 * 2160) / Math.max(1, w * h));
  return Math.max(1, Math.min(2, Math.max(dpr, 1.5), k4));
}

/** Uniforms shared by every procedural material (windows, streetlights...). */
export const shared = {
  uNight: { value: 0 },
  uTime: { value: 0 },
  /** How wet the streets are (0 dry .. 1 soaked): rises within a minute of rain, dries over a few. */
  uWet: { value: 0 },
};

export interface SkyLook {
  turbidity: number;
  rayleigh: number;
  fogColorDay: THREE.Color;
  fogColorNight: THREE.Color;
  fogDensity: number;
  sunAzimuth: number; // degrees
  maxElevation: number; // degrees
  /** Fraction of the sky with puffy clouds (0..1). Default 0.55. */
  cloudCover?: number;
}

/** Draws the scene into its own (multisampled) target; the atmosphere pass picks it up from there. */
class ScenePass extends Pass {
  constructor(public scene: THREE.Scene, public camera: THREE.Camera, private target: THREE.WebGLRenderTarget) {
    super();
    this.needsSwap = false;
  }
  /** Set for a frame to time this pass on the GPU: called around the draw. */
  timer: { begin: () => void; end: () => void } | null = null;
  render(renderer: THREE.WebGLRenderer) {
    renderer.setRenderTarget(this.target);
    this.timer?.begin();
    renderer.render(this.scene, this.camera);
    this.timer?.end();
  }
}

/** The post chain's share on top of the scene pass (measured: about a quarter of the frame's GPU time). */
const POST_SHARE = 1.3;
/** Fractions of the output resolution the scene may be drawn at (below 1, the temporal upscaler fills in). */
const SCALES = [1, 0.8, 0.67];
const TAA_Q = new URLSearchParams(location.search).get('taa');

/** The shaders of a pass, and of the effects in it. */
function shadersOf(what: object, deep = 1): THREE.ShaderMaterial[] {
  return Object.values(what).flatMap((x) => (x instanceof THREE.ShaderMaterial ? [x]
    : deep && x && typeof x === 'object' && !(x instanceof THREE.EventDispatcher || x instanceof Pass || ArrayBuffer.isView(x)) ? shadersOf(x, deep - 1) : []));
}

/**
 * The sun's shadows are the largest picture there is. three.js keeps two of them, each with 4 bytes for every dot: how
 * far away what casts them is, and a color that nothing ever looks at. Here there is only the first, in 2 bytes: steps
 * of 4 cm over the 2.6 km the light travels, far finer than the bias. 134 MB instead of 537, and as much less to write
 * for every shadow. (What the map is otherwise: see WebGLShadowMap.)
 */
function depthOnly(shadow: THREE.LightShadow, renderer: THREE.WebGLRenderer): Large {
  const { x, y } = shadow.mapSize, map = new THREE.WebGLRenderTarget(x, y, { format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const depth = map.depthTexture = new THREE.DepthTexture(x, y, THREE.UnsignedShortType);
  depth.compareFunction = THREE.LessEqualCompare;
  depth.minFilter = depth.magFilter = THREE.LinearFilter;
  shadow.map = map;
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const colorless = () => {
    if (shadow.map !== map) return;
    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(map);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
    gl.drawBuffers([gl.NONE]);
    gl.deleteTexture((renderer.properties.get(map.texture) as { __webglTexture: WebGLTexture }).__webglTexture);
    renderer.setRenderTarget(was);
  };
  colorless();
  renderer.domElement.addEventListener('webglcontextrestored', colorless);
  // (A headset puts another one in its place.)
  return { rest: () => shadow.map?.dispose(), back: colorless };
}

/** A large picture on the graphics chip that nobody needs while the city is not seen: how it goes, and what is to be done before it is drawn again. */
interface Large { rest(): void; back(): void }

/** Not seen for so long, the city lets go of its large pictures (ms). Whoever only looks at something else for a moment comes back to all of them. */
const UNSEEN = 60_000;

/** After `n` more frames, or a second in a hidden tab, which draws none. */
const framesDrawn = (n: number) => new Promise<void>((done) => {
  const late = setTimeout(done, 1000);
  const next = (left: number) => requestAnimationFrame(() => { if (left > 1) next(left - 1); else { clearTimeout(late); done(); } });
  next(n);
});

export class Engine {
  renderer: THREE.WebGLRenderer;
  camera: THREE.PerspectiveCamera;
  composer: EffectComposer;
  renderPass: ScenePass;
  /** Where the 3D scene is drawn: HDR color (alpha = 1 - reflection mask) and depth, multisampled. */
  sceneRT: THREE.WebGLRenderTarget;
  bloom: Bloom;
  /** Edge antialiasing on the final image (Ultra). */
  smaa: SMAAPass | null = null;
  /** What it notes about the picture on the way (which dots are at an edge, and how much of the next one each gets). */
  private notes: THREE.WebGLRenderTarget[] = [];
  readonly large: Large[] = [];
  /** The pixel look: the finished frame as chunky pixels with a dithered ramp and ink edges (post/pixel.ts). */
  pixel: PixelPass;
  /** Ambient occlusion, sun-lit haze, ground fog and light shafts (needs the scene's depth). */
  atmo: AtmospherePass;
  pmrem: THREE.PMREMGenerator;
  /** Bloom, tone mapping and the grade, in one pass (post/final.ts). Depth of field goes in before it. */
  grade: FinalPass;
  /** Rebuilds a full-resolution frame when the scene is drawn with fewer pixels (post/taa.ts). */
  upscaler: TemporalUpscale;
  /** The atmosphere's result at the scene's (reduced) resolution, for the upscaler. */
  private lowRT: THREE.WebGLRenderTarget;
  /** May the scene drop below output resolution and be upscaled? (`?taa=0` turns it off, `?taa=0.67` pins a scale.) */
  upscale = !quality.low && TAA_Q !== '0';
  /** Fraction of the output resolution the scene is drawn at. */
  renderScale = 1;

  /** The scene currently being rendered (city or an interior). */
  scene: THREE.Scene;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: headsetHere(), powerPreference: 'high-performance' });
    reportFailuresOnly(this.renderer.getContext());
    // ?q=low renders at a lower resolution (slow GPUs, headless tests); Ultra at up to 4K.
    this.renderer.setPixelRatio(tierPixelRatio(window.innerWidth, window.innerHeight));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // Neutral tone mapping: colors come out as painted (the art-directed sky and facades), only
    // highlights roll off.
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.25, 30000);
    this.scene = new THREE.Scene();
    this.pmrem = new THREE.PMREMGenerator(this.renderer);

    // The scene is drawn off-screen, where the canvas's antialiasing doesn't apply, into its own
    // multisampled target (with the depth the post effects read). The composer's two buffers only ever
    // take full-screen passes, so they stay plain: no multisample resolve after each one.
    this.sceneRT = new THREE.WebGLRenderTarget(window.innerWidth, window.innerHeight, { type: THREE.HalfFloatType, samples: quality.low ? 0 : 4 });
    this.sceneRT.depthTexture = new THREE.DepthTexture(window.innerWidth, window.innerHeight, THREE.FloatType);
    this.composer = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(window.innerWidth, window.innerHeight, { type: THREE.HalfFloatType, depthBuffer: false }));
    this.renderPass = new ScenePass(this.scene, this.camera, this.sceneRT);
    this.composer.addPass(this.renderPass);
    this.atmo = new AtmospherePass(this.camera, quality.low);
    this.atmo.scene = this.scene;
    this.atmo.source = this.sceneRT;
    this.composer.addPass(this.atmo);
    this.lowRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.upscaler = new TemporalUpscale();
    this.upscaler.enabled = false;
    this.composer.addPass(this.upscaler);
    const pin = Number(TAA_Q);
    if (this.upscale && pin > 0.3 && pin < 1) { this.renderScale = pin; this.pinned = true; }
    this.fineness.start(this.renderer.getPixelRatio(), this.scales, this.renderScale);
    this.bloom = new Bloom();
    this.composer.addPass(this.bloom);
    this.grade = new FinalPass(this.bloom);
    if (quality.low) this.grade.uniforms.uSharpen.value = 0;
    // Ultra renders more pixels: less sharpening, so edges don't ring.
    if (quality.ultra) this.grade.uniforms.uSharpen.value = 0.16;
    this.composer.addPass(this.grade);
    if (quality.ultra) {
      // SMAA on the graded image catches what multisampling can't: shader edges (window frames,
      // mullions, road paint) and specular sparkle.
      this.smaa = new SMAAPass();
      const { _edgesRT: edges, _weightsRT: shares } = this.smaa as unknown as Record<'_edgesRT' | '_weightsRT', THREE.WebGLRenderTarget>;
      this.notes = [edges, shares];
      // (Whether there is an edge to the left and above, yes or no: a quarter of the room three.js takes for it, and the same picture to
      // the dot. The shares do need all of theirs.)
      Object.assign(edges.texture, { format: THREE.RGFormat, type: THREE.UnsignedByteType });
      this.composer.addPass(this.smaa);
    }
    this.pixel = new PixelPass(this.camera, () => this.sceneRT.depthTexture);
    this.pixel.enabled = look !== 'smooth';
    this.pixel.mode = passMode(look);
    this.composer.addPass(this.pixel);
    document.body.classList.toggle('look-pixel', pixelLook);
    onPrefs(() => this.setLook(wantedLook()));
    this.gpuTimer = this.renderer.getContext().getExtension('EXT_disjoint_timer_query_webgl2');
    this.resize();

    window.addEventListener('resize', () => this.resize());
    let unseen = 0;
    document.addEventListener('visibilitychange', () => { clearTimeout(unseen); if (document.hidden) unseen = window.setTimeout(() => this.rest(), UNSEEN); });
    canvas.addEventListener('webglcontextlost', () => { this.frames.reset(); this.queries.length = 0; this.renderPass.timer = null; });
    canvas.addEventListener('webglcontextrestored', () => {
      this.gpuTimer = this.renderer.getContext().getExtension('EXT_disjoint_timer_query_webgl2');
      this.upscaler.reset();
    });
  }

  /** Switch between the toy city, the realistic picture, the animated look and the pixel look, live. */
  setLook(next: Look) {
    if (next === look) return;
    look = next;
    pixelLook = next === 'pixel';
    this.pixel.enabled = next !== 'smooth';
    this.pixel.mode = passMode(next);
    document.body.classList.toggle('look-pixel', pixelLook);
    // The resolution each look wants is different: start its adaptive steps over.
    const pr = tierPixelRatio(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(pr);
    this.composer.setPixelRatio(pr);
    this.resize();
    this.fineness.start(pr, this.scales, this.renderScale);
  }
  get pixelLook() { return pixelLook; }
  get look() { return look; }

  /**
   * Nobody sees the city (another desktop, another tab, a window in front of all of it): what every frame makes anew anyway is let
   * go of, some 700 MB on a sharp screen. The next frame makes it again.
   */
  private rest() {
    if (!document.hidden || this.lost || this.renderer.xr.isPresenting) return;
    for (const picture of [this.sceneRT, this.lowRT, this.composer.renderTarget1, this.composer.renderTarget2, ...this.notes]) picture.dispose();
    for (const what of [this.upscaler, this.bloom, this.atmo, ...this.large]) what.rest();
    this.rested = true;
    // (Also for whoever draws the city before this does: the view out of a room's window.)
    this.renderer.shadowMap.needsUpdate = true;
    // (What is asked of the graphics chip goes out with a frame, and there comes none now.)
    this.renderer.getContext().flush();
  }
  private rested = false;

  private frames = new WholeFrames();
  /** Whole frames in a row: 0 while the picture is lost, and after a frame that could not be drawn. */
  get drawn() { return this.frames.count; }
  get lost() { return this.renderer.getContext().isContextLost(); }

  /**
   * Get the shaders of the scene ready before its first frame, behind the loading screen. Left to the first frame they
   * compile one after another and the page stands still for seconds. Here the browser is asked for all of them at once
   * (it compiles them side by side, off the page's own thread), then each is drawn with for the first time, a few to a
   * frame, so the loading screen keeps moving. Only a head start: whatever goes wrong in it, or is not done after about
   * `limit` ms, the first frames do by themselves.
   */
  async warm(limit = 20_000) {
    try { await this.headStart(limit); } catch (e) { console.warn('The shaders were not ready ahead of time', e); }
    // (Opened where nobody sees it, it was never hidden, and what was drawn for this would stay.)
    this.rest();
  }
  private async headStart(limit: number) {
    const r = this.renderer, scene = this.scene, until = performance.now() + limit;
    // A shader is made for the target it draws into: the scene's own, and the post chain's, not the page.
    const into = <T>(target: THREE.WebGLRenderTarget | null, draw: () => T): T => {
      const was = r.getRenderTarget();
      r.setRenderTarget(target);
      try { return draw(); } finally { r.setRenderTarget(was); }
    };
    // (And for the shape it is drawn on: that of a full-screen pass has no normals.)
    const post = new THREE.Scene(), page = new THREE.Scene(), plane = new THREE.PlaneGeometry(2, 2).deleteAttribute('normal');
    const passes = this.composer.passes.filter((pass) => pass.enabled);
    for (const pass of passes) for (const m of shadersOf(pass)) (pass === passes.at(-1) ? page : post).add(new THREE.Mesh(plane, m));
    // Each on its own: one that is refused says nothing about the other.
    const compile = async (what: THREE.Scene, target: THREE.WebGLRenderTarget | null) => { await into(target, () => r.compileAsync(what, this.camera)); };
    const ready = Promise.allSettled([compile(scene, this.sceneRT), compile(post, this.composer.renderTarget1), compile(page, null)]);
    await Promise.race([ready, new Promise((done) => setTimeout(done, limit))]);
    plane.dispose();

    // One thing to draw for every shader, and the lights, on a layer of their own.
    const LAYER = 30, camera = this.camera.clone(), first = new Map<unknown, THREE.Object3D>(), lights: THREE.Object3D[] = [];
    camera.layers.set(LAYER);
    scene.traverseVisible((o) => {
      if ((o as THREE.Light).isLight) { lights.push(o); return; }
      const drawn = o as THREE.Mesh;
      for (const m of drawn.material ? [drawn.material].flat() : []) {
        const program = (r.properties.get(m) as { currentProgram?: unknown }).currentProgram;
        if (program && !first.has(program)) first.set(program, o);
      }
    });
    const shadows = r.shadowMap.autoUpdate;
    for (const l of lights) l.layers.enable(LAYER);
    try {
      const queue = [...new Set(first.values())];
      let few = 3;
      while (queue.length && !this.lost && performance.now() < until) {
        const began = performance.now(), some = queue.splice(0, few), culled = some.map((o) => o.frustumCulled);
        for (const o of some) { o.layers.enable(LAYER); o.frustumCulled = false; }
        try { into(this.sceneRT, () => r.render(scene, camera)); } finally {
          some.forEach((o, i) => { o.layers.disable(LAYER); o.frustumCulled = culled[i]; });
        }
        // The first draw made the shadow map (a shader that reads one can't be drawn with until it exists): once is enough.
        r.shadowMap.autoUpdate = false;
        await framesDrawn(1);
        // More go into the next one as long as that holds nothing up, and also where every frame takes long: waiting for them is most of the work then.
        const took = performance.now() - began;
        if (took < 20 || took > 60) few = Math.min(24, few * 2);
      }
    } finally {
      r.shadowMap.autoUpdate = shadows;
      for (const l of lights) l.layers.disable(LAYER);
    }
  }

  private where = new Whereabouts(
    (limit) => this.frames.settled({ next: () => framesDrawn(1), lost: () => this.lost, hidden: () => document.hidden, programs: () => this.renderer.info.programs?.length ?? 0 }, limit),
    // How fine it is drawn is judged by the frames from here on: the ones before had a whole city to send to the graphics card.
    () => { this.fineness.anew(); this.gpuTook.forget(); },
  );
  /** The city is really on the screen: whole frames of what is there now have been drawn (see wholeFrames.ts). */
  settled(limit?: number) { return this.where.settled(limit); }
  /** Another place is made ready, behind the loading screen or in the dark. Gives back what to call when it is there. */
  leave() { return this.where.leave(); }

  setScene(scene: THREE.Scene) {
    still(scene);
    shine(scene, this.camera);
    this.shadowAge = Infinity;
    this.scene = scene;
    this.renderPass.scene = scene;
    this.atmo.scene = scene;
    this.upscaler.reset();
  }
  private pinned = false;
  private get scales() { return this.upscale && !this.pinned ? SCALES : [this.renderScale]; }
  private sharpen0: number | undefined;

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    const pr = this.renderer.getPixelRatio();
    // Below full scale the scene is drawn smaller, unmultisampled (the upscaler does the smoothing),
    // and everything that reads its depth works at that size too.
    const up = this.renderScale < 1;
    const fw = Math.round(w * pr), fh = Math.round(h * pr);
    const rw = Math.max(1, Math.round(fw * this.renderScale)), rh = Math.max(1, Math.round(fh * this.renderScale));
    const samples = quality.low || up ? 0 : 4;
    if (this.sceneRT.samples !== samples) { this.sceneRT.samples = samples; this.sceneRT.dispose(); }
    this.sceneRT.setSize(rw, rh);
    this.lowRT.setSize(up ? rw : 1, up ? rh : 1);
    this.atmo.target = up ? this.lowRT : null;
    this.atmo.needsSwap = !up;
    this.atmo.setSize(rw, rh);
    this.upscaler.enabled = up;
    // (Its last picture is as large as the window.)
    if (!up) this.upscaler.rest();
    // Moving, an upscaled frame is a touch softer than a native one: a little more sharpening evens it out.
    this.sharpen0 ??= this.grade.uniforms.uSharpen.value;
    this.grade.uniforms.uSharpen.value = this.sharpen0 + (up ? 0.1 : 0);
    this.upscaler.source = this.lowRT;
    this.upscaler.depth = this.sceneRT.depthTexture;
    (this.grade.uniforms.uTexel.value as THREE.Vector2).set(1 / (w * pr), 1 / (h * pr));
    // Supersampled 1.5x or more past the screen's own pixels, the edges are smooth already: SMAA
    // only earns its cost below that.
    if (this.smaa) this.smaa.enabled = !pixelLook && pr / (window.devicePixelRatio || 1) < 1.5;
    // One chunky pixel is about three points across (a 1440-wide window reads as 480 columns), a little
    // finer on a phone and coarser on a very wide screen.
    // The toy look is drawn at full resolution.
    this.pixel.uniforms.uBlock.value = look === 'toy' ? 1 : Math.max(2, Math.round(THREE.MathUtils.clamp(w / 500, 2, 4) * pr));
  }

  /** Adaptive resolution (see fineness.ts). Where the browser can time the GPU, headroom is judged from real GPU milliseconds. */
  private fineness = new Fineness();
  private lastFrame = 0;
  /** How much of the time since the last frame was left out on purpose (ms, see pace.ts). */
  leftOut = 0;
  private gpuTimer: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null = null;
  private queries: WebGLQuery[] = [];
  private gpuTook = new Middle();
  /** GPU milliseconds per frame (the middle of the last ones), or 0 if the browser can't tell. */
  get gpuMs() { return this.gpuTook.value; }
  /** Time the GPU per frame (tests turn it off to run their own timer). */
  gpuTiming = true;
  /** Frames are being held back on purpose (the window is in the background): their spacing says nothing about the GPU. */
  paced = false;
  /** The shadows are drawn anew in one frame of this many. */
  shadowEvery = 1;
  /** (Never drawn yet, or not of what is there now: in the next frame, whatever its turn.) */
  private shadowAge = Infinity;
  render() {
    // Nothing can be drawn until the browser gives the picture back.
    if (this.lost) { this.lastFrame = 0; this.shadowAge = Infinity; }
    this.frames.draw(() => this.lost, () => this.draw());
    this.keepShaders();
  }
  private kept = new WeakSet<object>();
  private made = 0;
  /**
   * What was made once stays made. three.js lets go of a shader with the last thing that is drawn with it: whoever left a
   * room and went into the next waited for the same ones again, and everything stood still meanwhile. (Not the ones that
   * are written out here, whose key begins with a number: that is another one each time, and nobody would find them again.)
   */
  private keepShaders() {
    const all = this.renderer.info.programs ?? [];
    if (all.length === this.made) return;
    this.made = all.length;
    for (const p of all) if (!this.kept.has(p) && /^[a-z]/i.test(p.cacheKey)) { this.kept.add(p); p.usedTimes++; }
  }
  private draw() {
    if (this.rested) {
      this.rested = false;
      for (const l of this.large) l.back();
      this.shadowAge = Infinity;
    }
    const shadows = this.renderer.shadowMap;
    shadows.autoUpdate = this.shadowEvery < 2;
    if (!shadows.autoUpdate && ++this.shadowAge >= this.shadowEvery) { shadows.needsUpdate = true; this.shadowAge = 0; }
    shine(this.scene, this.camera);
    sendAhead(this.renderer, this.scene, this.camera);
    // In VR the headset sets the resolution and post-processing doesn't run per eye: draw straight out.
    if (this.renderer.xr.isPresenting) { lights.enabled = false; this.renderer.render(this.scene, this.camera); return; }
    const now = performance.now();
    if (this.lastFrame && !this.paced && this.where.here) {
      const next = this.fineness.frame(now - this.lastFrame - this.leftOut, now, this.gpuTiming ? this.gpuMs : 0);
      if (next) {
        this.renderScale = next.scale;
        this.renderer.setPixelRatio(next.pr);
        this.composer.setPixelRatio(next.pr);
        this.resize();
      }
    }
    this.lastFrame = this.paced ? 0 : now;
    const ext = this.gpuTiming ? this.gpuTimer : null;
    if (this.upscaler.enabled) this.upscaler.begin(this.camera, this.sceneRT.width, this.sceneRT.height);
    if (!ext) { this.renderPass.timer = null; this.composer.render(); this.upscaler.end(); return; }
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    // Collect finished timings (they arrive a frame or two late).
    const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
    while (this.queries.length && gl.getQueryParameter(this.queries[0], gl.QUERY_RESULT_AVAILABLE)) {
      const q = this.queries.shift()!;
      if (!disjoint) this.gpuTook.add((gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6) * POST_SHARE);
      gl.deleteQuery(q);
    }
    // Only the scene pass is timed (shadows and the multisampled draw: where the pixels go). A timer
    // around the whole chain also counts the gaps between its many small passes and reads far too high.
    if (this.queries.length > 4) this.renderPass.timer = null;
    else {
      this.renderPass.timer ??= {
        begin: () => { const q = gl.createQuery()!; gl.beginQuery(ext.TIME_ELAPSED_EXT, q); this.queries.push(q); },
        end: () => gl.endQuery(ext.TIME_ELAPSED_EXT),
      };
    }
    this.composer.render();
    this.upscaler.end();
  }
}


const OVERCAST = new THREE.Color(), STORMY = new THREE.Color();
const SNOWY = new THREE.Color(0xdfe3e8), DUSTY = new THREE.Color(0xc9a878), FLASH = new THREE.Color(0xe6ecff);
const HAZE = new THREE.Color(), _grey = new THREE.Color();
/** The sky's light on a clear night seen from the map: moonlit blue. */
const MOONLIT = new THREE.Color(0x8ea4e6);
const dayOfYear = (d: Date) => Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 0)) / 86400000);
/** Scene haze relative to the place's fog density: thick enough that the skyline fades into the sky's color, as in the game this is styled after. */
const FOG_K = 0.62;

/** Sun, moon, physically based sky, clouds, haze and environment lighting, driven by a 24h clock. */
export class DayNight {
  hour = 16.5;
  drivenClock = false;
  /** How far the light has turned since the frame before (radians). */
  turned = 0;
  private lightWas = new THREE.Vector3(0, 1, 0);
  speed = 1 / 60; // game hours per real second (1 game day = 24 real minutes)
  sun = new THREE.DirectionalLight(0xffffff, 3);
  hemi = new THREE.HemisphereLight(0xbfd9ff, 0x3a3226, 0.6);
  /** Show the cloud layer. */
  clouds = true;
  /** Half-width of the sun's shadow frustum, in meters (the world widens it with altitude). */
  shadowReach = 150;
  readonly dome: SkyDome;
  readonly cloudLayer: Clouds;
  stars: THREE.Points;
  private skyScene = new THREE.Scene();
  private envGround: THREE.Mesh;
  /** The buildings around you, for reflections (the streaming world fills in its profile). */
  readonly skyline = new SkylineRing();
  private skylineDirty = false;
  private lastBake = 0;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private lastEnvHour = -99;
  private sunDir = new THREE.Vector3();
  private moonDir = new THREE.Vector3();
  private lightDir = new THREE.Vector3();
  private art = artSky(30);
  private background = new THREE.Color();
  /** Live (or hand-set) weather: clouds, rain/snow, fog, storms, dust. */
  readonly weather = new WeatherState();
  readonly precip = new Precipitation();
  readonly lightning = new Lightning();
  readonly aurora = new Aurora();
  /** Latitude of the place (auroras, live weather). */
  lat = 40;
  /** Force an aurora tonight regardless of the odds. */
  auroraAlways = false;
  /**
   * Seen from above (the city map: 0..1 as the camera rises out of the street), dusk and night are a clear blue hour:
   * the moon stands higher and brighter and the sky gives more light, so the city keeps its shapes and its colors
   * under its lamps. Down in the street the night stays the night.
   */
  mapLift = 0;
  /** The map camera has climbed to the clouds (0..1): they, and what falls from them, make way, so the city below stays in view. */
  parting = 0;
  /** How misty mornings are (0 never, 1 a ground fog most calm mornings). */
  mist = 1;
  private lapse = false;
  private baseSpeed = 1 / 60;
  private envWeather = -1;
  private windV = new THREE.Vector2();

  constructor(private engine: Engine, private scene: THREE.Scene, private look: SkyLook) {
    this.dome = new SkyDome(1000);
    scene.add(this.dome.mesh);
    this.skyScene.add(this.dome.clone());
    // The reflection environment needs ground below the horizon (dim, warm), not more sky, or every
    // underside and shadow picks up a blue glow.
    this.envGround = new THREE.Mesh(
      new THREE.SphereGeometry(900, 32, 12, 0, Math.PI * 2, Math.PI / 2 + 0.03, Math.PI / 2 - 0.03),
      new THREE.MeshBasicMaterial({ color: 0x222018, side: THREE.BackSide, fog: false }),
    );
    this.skyScene.add(this.envGround);
    this.skyline.mesh.renderOrder = 1;
    this.skyScene.add(this.skyline.mesh);

    this.cloudLayer = new Clouds();
    this.cloudLayer.cover = look.cloudCover ?? 0.55;
    scene.add(this.cloudLayer.mesh);

    this.sun.castShadow = true;
    // Ultra: an 8K map, so shadows stay crisp (railings, lamp posts, people) across the whole frustum.
    const ultraMap = quality.ultra && engine.renderer.capabilities.maxTextureSize >= 8192;
    const map = quality.low ? 2048 : ultraMap ? 8192 : 4096;
    this.sun.shadow.mapSize.set(map, map);
    engine.large.push(depthOnly(this.sun.shadow, engine.renderer));
    const s = this.sun.shadow.camera;
    s.left = -150; s.right = 150; s.top = 150; s.bottom = -150; s.near = 10; s.far = 2600;
    this.sun.shadow.bias = -0.0003;
    // Finer texels need less offset: contact shadows tuck in closer under ledges and feet.
    this.sun.shadow.normalBias = ultraMap ? 0.25 : 0.4;
    this.sun.shadow.radius = quality.low ? 1 : 2.5;
    scene.add(this.sun, this.sun.target, this.hemi);

    this.stars = makeStars(900);
    scene.add(this.stars);
    this.weather.baseCover = this.weather.cover = look.cloudCover ?? 0.55;
    scene.add(this.precip.mesh, this.lightning.group, this.aurora.mesh);

    scene.fog = new THREE.FogExp2(new THREE.Color(), look.fogDensity * FOG_K);
    scene.background = this.background;
    engine.atmo.outdoor = scene;
    this.apply(true);
  }

  /** Meters the view must stay readable across (the city map, seen from above). 0: the weather as it is. */
  clearTo = 0;
  get night() { return shared.uNight.value; }

  /** The skyline profile changed (you moved): rebake the reflections soon. */
  skylineChanged() { this.skylineDirty = true; }

  /** Where we are: the weather follows the real conditions there (in live mode), auroras the latitude. */
  setLocation(lat: number, lon: number) {
    this.lat = lat;
    this.realSun = true;
    this.weather.setLocation(lat, lon);
  }
  /** Follow the real sun for `lat` and today's date (the streaming world); otherwise the place's stylized arc. */
  private realSun = false;
  // (Never lower than in the middle of September: with the real low sun of winter most streets of New York lie in shadow all day.)
  private declination = Math.max(3, -23.44 * Math.cos(((2 * Math.PI) / 365) * (dayOfYear(new Date()) + 10)));

  /** Hand-set weather ('live' goes back to the real conditions). */
  setWeather(kind: Parameters<WeatherState['setWeather']>[0] | 'live', intensity = 1) {
    if (kind === 'live') this.weather.live();
    else this.weather.setWeather(kind, intensity);
  }

  /** Time-lapse: the clock runs 40x and the clouds race across the sky. */
  timelapse(on: boolean) {
    if (on === this.lapse) return;
    if (on) this.baseSpeed = this.speed;
    this.lapse = on;
    this.speed = on ? this.baseSpeed * 40 : this.baseSpeed;
  }
  get timelapsing() { return this.lapse; }

  /** Fraction of the sky covered by clouds (0..1). */
  get cloudCover() { return this.cloudLayer.cover; }
  set cloudCover(v: number) { this.cloudLayer.cover = v; }

  update(dt: number, focus: THREE.Vector3) {
    if (!this.drivenClock || this.lapse) this.hour = (this.hour + dt * this.speed) % 24;
    shared.uTime.value += dt;
    const w = this.weather;
    w.update(this.lapse ? dt * 8 : dt, focus.y);
    // Streets get wet quickly in rain (and melting snow) and dry off slowly after.
    {
      const want = Math.min(1, w.rain * 1.2 + w.snow * 0.35), wet = shared.uWet;
      const rate = (want > wet.value ? 1 / 40 : 1 / 240) * (this.lapse ? 20 : 1);
      wet.value += THREE.MathUtils.clamp(want - wet.value, -rate * dt, rate * dt);
    }
    this.apply(false);
    this.turned = this.lightDir.angleTo(this.lightWas);
    this.lightWas.copy(this.lightDir);
    // Keep the shadow frustum around the player (wider when flying), snapped to texels to avoid shimmering.
    const reach = Math.round(this.shadowReach / 20) * 20;
    const sc = this.sun.shadow.camera;
    if (sc.right !== reach) {
      sc.left = -reach; sc.right = reach; sc.top = reach; sc.bottom = -reach;
      sc.updateProjectionMatrix();
    }
    const snap = ((reach * 2) / this.sun.shadow.mapSize.x) * 4;
    const fx = Math.round(focus.x / snap) * snap, fz = Math.round(focus.z / snap) * snap;
    this.sun.target.position.set(fx, focus.y, fz);
    this.sun.position.set(fx, focus.y, fz).addScaledVector(this.lightDir, 1200);
    // Sky things ride along with the camera.
    const cam = this.engine.camera;
    // Thinner haze when looking down from altitude (the air is clearer above the city).
    // Weather thickens it: rain and snow a little, fog and dust a lot (and they hug the ground).
    const thick = 1 + w.fog / (1 + Math.max(0, cam.position.y) / 300);
    // From a shuttle at 9 km the haze thins out a lot more (you see the coast 50 km off), not just a bit.
    const up = Math.max(0, cam.position.y);
    let density = this.look.fogDensity * FOG_K * thick / (1 + up / 1400 + (up / 2500) ** 2);
    // Someone is looking across `clearTo` meters on purpose (the city map): the air stays clear that far.
    if (this.clearTo > 0) density = Math.min(density, 0.4 / this.clearTo);
    (this.scene.fog as THREE.FogExp2).density = density;
    // Ground fog: mist lying in the streets on calm mornings (the towers rise out of it), and real fog.
    const at = this.engine.atmo, hr = this.hour;
    const morning = THREE.MathUtils.smoothstep(hr, 4.5, 6.2) * (1 - THREE.MathUtils.smoothstep(hr, 8.3, 10.5));
    const calm = THREE.MathUtils.clamp(1 - (w.windSpeed - 10) / 25, 0, 1);
    const foggy = Math.min(1, w.fog / 110);
    at.ground = (0.006 * morning * calm * this.mist + foggy * 0.01) * (1 - w.dust * 0.5) * (this.clearTo > 0 ? 0.3 : 1);
    at.groundH = 20 + foggy * 45;
    at.fogDensity = (this.scene.fog as THREE.FogExp2).density;
    this.dome.mesh.position.copy(cam.position);
    this.stars.position.copy(cam.position);
    const above = 1 - this.parting;
    this.cloudLayer.cover = w.cover * above;
    // The volumetric layer takes over from the sprite clouds where the post chain runs (not VR, not low).
    const vol = at.clouds;
    vol.cover = this.clouds ? w.cover * above : 0;
    vol.storm = w.dark;
    const volOn = at.cloudsActive() && !this.engine.renderer.xr.isPresenting;
    this.cloudLayer.mesh.visible = this.clouds && this.cloudLayer.cover > 0 && !volOn;
    // Clouds ride the wind (a bit faster aloft; racing in a time-lapse).
    w.windVector(this.windV).multiplyScalar(1.6 * (this.lapse ? 12 : 1));
    if (this.windV.lengthSq() < 1) this.windV.set(3, 1.2);
    this.cloudLayer.wind.copy(this.windV);
    this.cloudLayer.update(dt, cam);
    vol.wind.addScaledVector(this.windV, dt);
    w.windVector(this.windV);
    this.precip.update(dt, cam, w.rain * above, w.snow * above, this.windV, this.night);
    this.lightning.update(dt, w.storm, cam.position);
    this.aurora.update(dt, cam.position, this.night, this.lat, w.cover > 0.9 ? w.cover : w.cover * 0.5, this.auroraAlways);
  }

  private apply(force: boolean) {
    const h = this.hour;
    let elevDeg: number, az: number;
    if (this.realSun) {
      // Solar position from latitude, declination and the hour angle (the clock reads local solar time).
      const D = THREE.MathUtils.DEG2RAD, lat = this.lat * D, dec = this.declination * D, ha = (h - 12) * 15 * D;
      const el = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(ha));
      // Azimuth clockwise from north.
      const azN = Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(lat) - Math.tan(dec) * Math.cos(lat)) + Math.PI;
      elevDeg = el / D;
      // Local frame: x east, z south.
      this.sunDir.set(Math.sin(azN) * Math.cos(el), Math.sin(el), -Math.cos(azN) * Math.cos(el));
      az = Math.atan2(this.sunDir.x, this.sunDir.z);
    } else {
      elevDeg = Math.sin(((h - 6) / 12) * Math.PI) * this.look.maxElevation;
      az = THREE.MathUtils.degToRad(this.look.sunAzimuth + (h - 12) * 15);
      this.sunDir.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - elevDeg), az);
    }
    // The moon rides opposite the sun, a little off-axis so it isn't straight overhead at midnight.
    this.moonDir.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 + elevDeg * 0.8 + 0), az + Math.PI * 0.85);
    if (this.moonDir.y < 0.15) this.moonDir.y = 0.15;
    this.moonDir.normalize();

    const night = 1 - THREE.MathUtils.smoothstep(elevDeg, -6, 4);
    shared.uNight.value = night;
    // The painted sky: blue days, periwinkle-and-peach sunsets, navy nights.
    const a = artSky(elevDeg, this.art);
    // Haze between the sun-side and far-side horizon colors (fog is one color for the whole view).
    const haze = HAZE.copy(a.horizon).lerp(a.horizonSun, 0.35);
    // Weather: overcast skies go grey, storms go dark, dust goes tan, snow goes bright white-grey.
    const w = this.weather, flash = this.lightning.flash;
    const grey = THREE.MathUtils.clamp(Math.max(0, w.cover - 0.6) * 2.2 + w.fog * 0.03, 0, 1) * (0.4 + w.dark);
    const dayLum = THREE.MathUtils.clamp(haze.r * 0.3 + haze.g * 0.59 + haze.b * 0.11, 0.02, 1.2);
    const overcast = OVERCAST.set(0xa3a9b1).multiplyScalar(dayLum * 1.1).lerp(SNOWY, w.snow * 0.8 * (1 - night)).multiplyScalar(1 - w.dark * 0.45 * (1 - w.snow));
    overcast.lerp(DUSTY, w.dust * (1 - night)).multiplyScalar(1 - night * 0.85);
    const g = Math.min(1, grey + w.dust * 0.7);
    // (Under a closed deck there is no blue left overhead, nor in the glass that mirrors it.)
    const deck = Math.min(1, g * 1.6);
    a.zenith.lerp(overcast, deck); a.horizon.lerp(overcast, g); a.horizonSun.lerp(overcast, g);
    haze.lerp(overcast, Math.min(1, g * 0.9 + w.fog * 0.02));
    a.cloudLit.lerp(overcast, w.dark * 0.6).multiplyScalar(1 - w.dark * 0.25);
    a.cloudShade.lerp(STORMY.set(0x4a5058).multiplyScalar(1 - night * 0.7), w.dark * 0.8);
    if (flash > 0) for (const k of [a.zenith, a.horizon, a.horizonSun, haze]) k.lerp(FLASH, flash * 0.6);

    const u = this.dome.uniforms;
    u.uZenith.value.copy(a.zenith);
    u.uHorizon.value.copy(a.horizon);
    u.uHorizonSun.value.copy(a.horizonSun);
    u.uHaze.value.copy(haze);
    u.uGlow.value.copy(a.glow);
    u.uGlowAmt.value = a.glowAmount * (1 - g);
    u.uSunDir.value.copy(this.sunDir);
    u.uMoonDir.value.copy(this.moonDir);
    u.uSunColor.value.copy(a.sun);
    u.uNight.value = night;
    u.uSunVis.value = THREE.MathUtils.smoothstep(elevDeg, -2.5, 0.5);
    u.uFlat.value = Math.min(1, g + flash * 0.6);

    // Sunlight in the palette's color; after dark a dim blue moonlight casts the shadows.
    const day = THREE.MathUtils.smoothstep(elevDeg, -1.5, 6);
    if (day > 0.02) {
      this.lightDir.copy(this.sunDir);
      if (this.lightDir.y < 0.06) { this.lightDir.y = 0.06; this.lightDir.normalize(); }
      this.sun.color.copy(a.sun);
      this.sun.intensity = 3.4 * (0.72 + 0.28 * day);
    } else {
      this.lightDir.copy(this.moonDir);
      if (this.mapLift > 0) { this.lightDir.y = Math.max(this.lightDir.y, 0.15 + 0.55 * this.mapLift); this.lightDir.normalize(); }
      this.sun.color.set(0x9fb4ff);
      this.sun.intensity = (0.5 + 1.25 * this.mapLift) * night;
    }
    // Under heavy cloud the sun barely gets through: softer light, weaker shadows.
    this.sun.intensity *= 1 - Math.min(0.93, g * 1.05);
    this.sun.castShadow = this.sun.intensity > 0.1;
    // Bright, sky-colored fill: shade reads lavender-grey at dusk and soft blue by day, never black.
    this.hemi.color.copy(a.hemiSky).lerp(_grey.setScalar(a.hemiSky.r * 0.3 + a.hemiSky.g * 0.59 + a.hemiSky.b * 0.11), this.realSun ? 0.55 : 0.8).lerp(overcast, g * 0.5);
    this.hemi.groundColor.copy(a.hemiGround);
    if (this.mapLift > 0) this.hemi.color.lerp(MOONLIT, this.mapLift * night * 0.55);
    this.hemi.intensity = THREE.MathUtils.lerp(1.8, 0.9 + 1.5 * this.mapLift, night) * (1 - w.dark * 0.3) * (1 + g * 0.5) + flash * 3;

    const cl = this.cloudLayer.uniforms;
    cl.uSunDir.value.copy(day > 0.02 ? this.sunDir : this.moonDir);
    cl.uLit.value.copy(a.cloudLit);
    cl.uShade.value.copy(a.cloudShade);
    cl.uHaze.value.copy(haze);
    const vc = this.engine.atmo.clouds;
    vc.sunDir.copy(cl.uSunDir.value); vc.lit.copy(a.cloudLit); vc.shade.copy(a.cloudShade); vc.haze.copy(haze);
    (this.stars.material as THREE.PointsMaterial).opacity = THREE.MathUtils.smoothstep(night, 0.5, 1) * 0.95 * (1 - g);

    (this.envGround.material as THREE.MeshBasicMaterial).color.copy(a.hemiGround).multiplyScalar(0.8);
    // Facades in the reflections: sunlit stone, shade that takes the sky's color, glass that mirrors it.
    const sk = this.skyline.uniforms, lum = 1 - night * 0.97;
    sk.uLit.value.setRGB(0.6, 0.57, 0.52).multiply(a.sun).multiplyScalar(lum * (1 - Math.min(0.7, g)));
    sk.uShade.value.copy(a.hemiSky).multiplyScalar(0.32 * lum).lerp(sk.uLit.value, g * 0.4);
    // (Towers mirror the sky low over the roofs, not the deep blue overhead; under a closed deck of clouds nothing is blue.)
    sk.uGlass.value.copy(a.zenith).lerp(haze, 0.55 + 0.45 * deck).lerp(_grey.setScalar(a.zenith.r * 0.3 + a.zenith.g * 0.59 + a.zenith.b * 0.11), 0.2).multiplyScalar(0.55 * lum).addScalar(0.01);
    sk.uHaze.value.copy(haze);
    sk.uGround.value.copy(a.hemiGround).multiplyScalar(0.8);
    sk.uSunDir.value.copy(this.sunDir);
    sk.uNight.value = night;
    sk.uFog.value = (this.scene.fog as THREE.FogExp2 | null)?.density ?? 0.0004;
    // Haze matches the horizon so distant buildings melt into the sky.
    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.copy(haze);
    // Post effects: the haze and ground fog take the horizon color and are lit by the (cloud-dimmed) sun.
    const at = this.engine.atmo;
    at.haze.copy(haze);
    at.sunDir.copy(this.sunDir);
    at.sunColor.copy(a.horizonSun).multiplyScalar(day * (1 - Math.min(0.95, g * 1.1)));
    // The night's lamps come up at dusk. What a white wall reads under the ambient alone, so the
    // light pass can tell a surface's color from its (dimly lit) pixel.
    at.lightGain = night;
    at.ambientRef = Math.max(0.03, (this.hemi.intensity * (this.hemi.color.r * 0.3 + this.hemi.color.g * 0.59 + this.hemi.color.b * 0.11)) / Math.PI * 0.8 + night * 0.06);
    at.reflections.rain = w.rain;
    // Cloud shadows on a day of broken cloud; under a solid deck the whole light is already dimmed.
    at.cloudShadow = day * (1 - Math.min(1, g * 1.4)) * 0.9;
    // Eyes open up in the dark, but night should stay night.
    at.exposure.max = THREE.MathUtils.lerp(1.7, 1.3, night);
    this.background.copy(haze);
    this.engine.renderer.toneMappingExposure = THREE.MathUtils.lerp(1.0, 1.25 + 0.2 * this.mapLift, night);
    this.engine.bloom.strength = THREE.MathUtils.lerp(0.06, 0.17, night);

    // Re-bake the reflection environment every ~15 game minutes.
    const wk = g + flash * 0.5;
    const now = performance.now();
    if (force || Math.abs(h - this.lastEnvHour) > 0.25 || Math.abs(wk - this.envWeather) > 0.15 || (this.skylineDirty && now - this.lastBake > 3000)) {
      this.skylineDirty = false;
      this.lastBake = now;
      this.envWeather = wk;
      this.lastEnvHour = h;
      const old = this.envRT;
      this.envRT = this.engine.pmrem.fromScene(this.skyScene, 0, 0.1, 5000);
      this.scene.environment = this.envRT.texture;
      this.scene.environmentIntensity = THREE.MathUtils.lerp(0.75, 0.5, night);
      old?.dispose();
    }
  }

  label() {
    const hh = Math.floor(this.hour), mm = Math.floor((this.hour - hh) * 60);
    const ampm = hh >= 12 ? 'PM' : 'AM';
    const h12 = hh % 12 === 0 ? 12 : hh % 12;
    return `${h12}:${mm.toString().padStart(2, '0')} ${ampm}`;
  }
}
