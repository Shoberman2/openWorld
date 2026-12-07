// The city's agents: small, smooth characters in the colors of the company whose model they run on. One rounded
// body with a face on it (eyes that blink, look around, read and smile), the company's mark on the belly and on
// the back, mitten hands, and an antenna whose light says what the work is doing. Each one is built from shared
// primitives on a simple joint hierarchy and animated here, procedurally: the stride follows the ground actually
// covered (no sliding feet), and reading a prompt, hurrying, driving, waving, talking, cheering and drooping are
// layers blended on top.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { brandTexture } from './brand.ts';

/** What the antenna light says: nothing to do, a prompt just came in, working, or waiting for you. */
export type BotSignal = 'off' | 'prompt' | 'work' | 'wait';
export type BotFeeling = 'calm' | 'glad' | 'down';

export interface Bot {
  /** Feet at y = 0, facing +Z, about 1.45 m to the top of the head. Seated, the origin is the seat. */
  root: THREE.Group;
  /** Ground speed in m/s: the stride follows it. */
  speed: number;
  /** A prompt is waiting: a trot instead of a walk. */
  hurry: boolean;
  seated: boolean;
  /** Steering while seated, -1..1 (positive: toward its left). */
  steer: number;
  /** Briefcase in hand, on the way to work and back. */
  carry: boolean;
  /** Holding up the prompt that just arrived and reading it. */
  reading: boolean;
  talking: boolean;
  listening: boolean;
  /** At a keyboard: hands tapping, eyes on the screen. */
  typing: boolean;
  /** Seated in a car someone else drives. */
  passenger: boolean;
  /** In bed: eyes shut, light down low. */
  asleep: boolean;
  feeling: BotFeeling;
  signal: BotSignal;
  /** Something to look at (a point in the world), or nothing in particular. */
  gaze: THREE.Vector3 | null;
  /** 0..1: how strongly the bot shows through whatever stands in front of it, as a soft shape in its own color. The city map sets it, so an agent can be watched all the way down a street behind a tower. */
  through: number;
  wave(seconds?: number): void;
  cheer(): void;
  nod(): void;
  update(dt: number): void;
  dispose(): void;
}

export interface BotLook { accent: number; seed: number; name: string }

/** The color a model family is marked with on the map (its route, its pin): clay for Claude, green for OpenAI, blue for Gemini, graphite for Grok, amber for local models, steel for the rest. */
export function botAccent(provider: string, model?: string | null) {
  const s = `${provider} ${model ?? ''}`.toLowerCase();
  if (/claude|anthropic|fable|mythos|opus|sonnet|haiku/.test(s)) return 0xc4673f;
  if (/openai|gpt|codex|chatgpt|\bo[1-9]\b/.test(s)) return 0x2f9a7c;
  if (/gemini|google/.test(s)) return 0x3f7fd9;
  if (/grok|xai/.test(s)) return 0x3a4048;
  if (/mistral|llama|meta|ollama|local|deepseek|qwen/.test(s)) return 0xd29a2e;
  return 0x7d8a99;
}

/** The model family behind a bot. Each family is one character in its company's colors and mark (see `SUIT`), so a glance tells whose agent it is. */
export type BotFamily = 'claude' | 'openai' | 'gemini' | 'grok' | 'local' | 'other';
const FAMILY: Record<number, BotFamily> = { 0xc4673f: 'claude', 0x2f9a7c: 'openai', 0x3f7fd9: 'gemini', 0x3a4048: 'grok', 0xd29a2e: 'local' };
/** The family a color from `botAccent` stands for. */
export const botFamily = (accent: number): BotFamily => FAMILY[accent] ?? 'other';

const HIP = 0.56, THIGH = 0.24, SHIN = 0.24, LEG = THIGH + SHIN;
const TAU = Math.PI * 2;
const damp = THREE.MathUtils.damp, lerp = THREE.MathUtils.lerp, clamp = THREE.MathUtils.clamp;

const BEAN_R = 0.25, BEAN_Z = 0.88;
/** A piece of the bean's skin, `w` meters around and `h` tall, facing forward, for a picture to lie on. */
function patch(w: number, h: number) {
  const arc = w / BEAN_R;
  return new THREE.CylinderGeometry(BEAN_R + 0.004, BEAN_R + 0.004, h, 14, 1, true, -arc / 2, arc).scale(1, 1, BEAN_Z);
}
let shared: ReturnType<typeof makeShared> | null = null;
function makeShared() {
  const cardCanvas = document.createElement('canvas');
  cardCanvas.width = 128; cardCanvas.height = 84;
  const c = cardCanvas.getContext('2d')!;
  c.fillStyle = 'rgba(255,255,255,0.92)';
  c.beginPath(); c.roundRect(2, 2, 124, 80, 12); c.fill();
  c.fillStyle = 'rgba(40,48,60,0.78)';
  for (const [y, w] of [[18, 84], [32, 100], [46, 92], [60, 56]]) { c.beginPath(); c.roundRect(14, y, w, 7, 3.5); c.fill(); }
  const cardTex = new THREE.CanvasTexture(cardCanvas);
  cardTex.colorSpace = THREE.SRGBColorSpace;
  return {
    body: new THREE.CapsuleGeometry(BEAN_R, 0.34, 10, 28).scale(1, 1, BEAN_Z),
    // Patches that lie on the body's curve: one for the face, one for the mark.
    facePatch: patch(0.36, 0.225),
    markPatch: patch(0.24, 0.24),
    llamaEar: new THREE.CapsuleGeometry(0.045, 0.1, 4, 10).translate(0, 0.07, 0),
    stem: new THREE.CylinderGeometry(0.007, 0.01, 0.11, 8).translate(0, 0.055, 0),
    tip: new THREE.SphereGeometry(0.03, 14, 10),
    ball: new THREE.SphereGeometry(1, 16, 12),
    upper: new THREE.CapsuleGeometry(0.042, 0.13, 4, 12).translate(0, -0.1, 0),
    fore: new THREE.CapsuleGeometry(0.046, 0.11, 4, 12).translate(0, -0.095, 0),
    hand: new THREE.SphereGeometry(0.064, 14, 10).scale(0.88, 1.06, 1),
    thigh: new THREE.CapsuleGeometry(0.056, 0.13, 4, 12).translate(0, -0.12, 0),
    shin: new THREE.CapsuleGeometry(0.05, 0.13, 4, 12).translate(0, -0.12, 0),
    foot: new RoundedBoxGeometry(0.135, 0.09, 0.24, 4, 0.042).translate(0, -0.035, 0.045),
    caseBody: new RoundedBoxGeometry(0.085, 0.2, 0.3, 3, 0.025),
    caseHandle: new THREE.TorusGeometry(0.04, 0.008, 6, 12, Math.PI),
    card: new THREE.PlaneGeometry(0.27, 0.177),
    joint: new THREE.MeshStandardMaterial({ color: 0x2a2f36, roughness: 0.5, metalness: 0.3 }),
    leather: new THREE.MeshStandardMaterial({ color: 0x6d4a31, roughness: 0.55 }),
    metal: new THREE.MeshStandardMaterial({ color: 0xc9ced4, roughness: 0.3, metalness: 0.85 }),
    cardMat: new THREE.MeshBasicMaterial({ map: cardTex, transparent: true, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }),
    accents: new Map<number, THREE.MeshPhysicalMaterial>(),
    decals: new Map<BotFamily, THREE.MeshStandardMaterial>(),
  };
}
function accentMat(S: ReturnType<typeof makeShared>, color: number) {
  let m = S.accents.get(color);
  if (!m) { m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.42, metalness: 0.05, clearcoat: 0.7, clearcoatRoughness: 0.18 }); S.accents.set(color, m); }
  return m;
}

/** A company's mark printed on the body, in the brand's own ink. */
function decalMat(S: ReturnType<typeof makeShared>, family: BotFamily) {
  let m = S.decals.get(family);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ map: brandTexture(family), transparent: true, roughness: 0.45, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    S.decals.set(family, m);
  }
  return m;
}
/**
 * What each company's character wears: body, arms and legs, hands, feet, the color its face is drawn in, its cheeks
 * and the shape of its eyes (0 round, 1 tall, 2 square, 3 slim). The colors are the brand's own, the clay a touch
 * muted because the city's light warms it. A bot of no company wears its own color and no mark.
 */
const SUIT: Record<BotFamily, { body: number; limb: number; hand: number; foot: number; eye: string; cheek: string; eyes: number }> = {
  claude: { body: 0xc77d63, limb: 0xc77d63, hand: 0xf0eee6, foot: 0x3d3929, eye: '#faf9f5', cheek: '#f3b49c', eyes: 0 },
  openai: { body: 0xffffff, limb: 0xffffff, hand: 0x101010, foot: 0x101010, eye: '#0d0d0d', cheek: 'rgba(0,0,0,0)', eyes: 2 },
  gemini: { body: 0xffffff, limb: 0xffffff, hand: 0x3186ff, foot: 0x3186ff, eye: '#3186ff', cheek: '#c9defe', eyes: 1 },
  grok: { body: 0x0e0e10, limb: 0x0e0e10, hand: 0xffffff, foot: 0xffffff, eye: '#ffffff', cheek: 'rgba(0,0,0,0)', eyes: 3 },
  local: { body: 0xffffff, limb: 0x101010, hand: 0xffffff, foot: 0x101010, eye: '#0d0d0d', cheek: 'rgba(0,0,0,0)', eyes: 0 },
  other: { body: 0x7d8a99, limb: 0xf3f4f5, hand: 0xf3f4f5, foot: 0x2a2f36, eye: '#ffffff', cheek: 'rgba(0,0,0,0)', eyes: 0 },
};
const IDLE = 0x8a9099;

type Expr = 'calm' | 'happy' | 'focus' | 'read' | 'wow' | 'sad' | 'talk';

function drawFace(c: CanvasRenderingContext2D, o: { expr: Expr; blink: boolean; gx: number; gy: number; mouth: number; style: number; cheek: string; ink: string }) {
  const INK = o.ink;
  c.clearRect(0, 0, 128, 80);
  c.fillStyle = INK; c.strokeStyle = INK; c.lineCap = 'round'; c.lineJoin = 'round';
  const ex = [40 + o.gx, 88 + o.gx], ey = 33 + o.gy;
  const big = o.expr === 'wow' ? 1.25 : o.expr === 'read' ? 0.82 : 1;
  for (const x of ex) {
    if (o.blink) { c.lineWidth = 5; c.beginPath(); c.moveTo(x - 10, ey + 1); c.lineTo(x + 10, ey + 1); c.stroke(); continue; }
    if (o.expr === 'happy') { c.lineWidth = 6.5; c.beginPath(); c.arc(x, ey + 6, 11, Math.PI * 1.12, Math.PI * 1.88); c.stroke(); continue; }
    const rx = (o.style === 1 ? 8.5 : o.style === 3 ? 13 : 11) * big, ry = (o.style === 1 ? 13 : o.style === 2 ? 10 : o.style === 3 ? 6 : 11) * big * (o.expr === 'focus' ? 0.72 : 1);
    c.beginPath();
    if (o.style >= 2) c.roundRect(x - rx, ey - ry, rx * 2, ry * 2, Math.min(5.5, ry)); else c.ellipse(x, ey, rx, ry, 0, 0, TAU);
    c.fill();
    if (o.expr === 'sad') {
      // Lids that slope down toward the outside.
      c.save(); c.globalCompositeOperation = 'destination-out';
      const out = x < 64 ? -1 : 1;
      c.beginPath(); c.moveTo(x - out * 16, ey - 18); c.lineTo(x + out * 16, ey - 18); c.lineTo(x + out * 16, ey - 1); c.lineTo(x - out * 16, ey - 11); c.fill();
      c.restore();
    }
  }
  // Cheeks, in the bot's own color.
  c.fillStyle = o.cheek; c.globalAlpha = 0.85;
  for (const x of [20, 108]) { c.beginPath(); c.ellipse(x, 54, 8, 4.5, 0, 0, TAU); c.fill(); }
  c.globalAlpha = 1; c.fillStyle = INK;
  const mx = 64 + o.gx * 0.6, my = 55 + o.gy * 0.5;
  c.lineWidth = 4.5;
  if (o.expr === 'talk' || o.expr === 'wow') {
    const open = o.expr === 'wow' ? 7 : 2 + o.mouth * 6;
    c.beginPath(); c.ellipse(mx, my + 1, o.expr === 'wow' ? 6 : 8, open, 0, 0, TAU); c.fill();
  } else if (o.expr === 'happy') {
    c.beginPath(); c.arc(mx, my - 5, 12, 0.08 * Math.PI, 0.92 * Math.PI); c.closePath(); c.fill();
  } else if (o.expr === 'sad') {
    c.beginPath(); c.arc(mx, my + 10, 9, 1.2 * Math.PI, 1.8 * Math.PI); c.stroke();
  } else if (o.expr === 'read') {
    c.beginPath(); c.moveTo(mx - 6, my + 1); c.lineTo(mx + 6, my + 1); c.stroke();
  } else {
    c.beginPath(); c.arc(mx, my - 6, 10, 0.18 * Math.PI, 0.82 * Math.PI); c.stroke();
  }
}

export function makeBot(look: BotLook): Bot {
  const S = (shared ??= makeShared());
  const seed = look.seed >>> 0;
  const family = botFamily(look.accent);
  const suit = SUIT[family];
  // A bot of no company (a cab driver, a teammate) wears its own color.
  const own = new THREE.Color(look.accent);
  const bodyMat = accentMat(S, family === 'other' ? look.accent : suit.body), limbMat = accentMat(S, suit.limb);
  const handMat = accentMat(S, suit.hand), footMat = accentMat(S, suit.foot);
  const ink = family === 'other' && own.r * 0.3 + own.g * 0.59 + own.b * 0.11 > 0.45 ? '#15181d' : suit.eye;
  const owned: { dispose(): void }[] = [];
  const root = new THREE.Group();
  root.name = 'bot';
  // The shape that shows through a building: every solid part again, in the bot's color, drawn only where something
  // stands in front of it. It is drawn after the city and before the bot itself, so the bot never shows through itself.
  const glow = family === 'grok' ? new THREE.Color(0xffffff) : own.clone().lerp(new THREE.Color(0xffffff), 0.35);
  const ghostMat = new THREE.MeshBasicMaterial({
    color: glow, opacity: 0, toneMapped: false, fog: false, depthFunc: THREE.GreaterDepth, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
  owned.push(ghostMat);
  const ghosts: THREE.Mesh[] = [];
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0, shadow = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = shadow;
    parent.add(m);
    if (!mat.transparent) {
      m.renderOrder = 2;
      if (shadow) {
        const g = new THREE.Mesh(geo, ghostMat);
        g.renderOrder = 1;
        g.visible = false;
        m.add(g);
        ghosts.push(g);
      }
    }
    return m;
  };
  const joint = (parent: THREE.Object3D, x: number, y: number, z: number) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  };

  const hips = joint(root, 0, HIP, 0);
  const torso = joint(hips, 0, 0, 0);
  // One smooth body in the company's color, its mark on the belly and, larger, on the back.
  add(S.body, bodyMat, torso, 0, 0.36, 0);
  if (family !== 'other') {
    add(S.markPatch, decalMat(S, family), torso, 0, 0.25, 0, false);
    const back = add(S.markPatch, decalMat(S, family), torso, 0, 0.36, 0, false);
    back.rotation.y = Math.PI; back.scale.set(1.25, 1.25, 1.002);
  }
  // Ollama's llama keeps its ears.
  if (family === 'local') for (const s of [-1, 1]) add(S.llamaEar, bodyMat, torso, s * 0.12, 0.72, 0).rotation.z = -s * 0.2;
  // The face is drawn on the body. The head joint carries what stands on top and turns with the bot's gaze.
  const faceCanvas = document.createElement('canvas');
  faceCanvas.width = 128; faceCanvas.height = 80;
  const fc = faceCanvas.getContext('2d')!;
  const faceTex = new THREE.CanvasTexture(faceCanvas);
  faceTex.colorSpace = THREE.SRGBColorSpace;
  const faceMat = new THREE.MeshBasicMaterial({ map: faceTex, transparent: true, toneMapped: false, depthWrite: false });
  owned.push(faceTex, faceMat);
  const face = add(S.facePatch, faceMat, torso, 0, 0.5, 0, false);
  const head = joint(torso, 0, 0.545, 0);
  // The light that says what the bot is doing (see `signal`): the tip of its antenna.
  const tipMat = new THREE.MeshBasicMaterial({ color: IDLE, toneMapped: false });
  owned.push(tipMat);
  const antenna = joint(head, 0, 0.24, 0);
  add(S.stem, S.joint, antenna);
  add(S.tip, tipMat, antenna, 0, 0.125, 0);

  const arm = (s: number) => {
    const shoulder = joint(torso, s * 0.265, 0.37, 0);
    add(S.ball, limbMat, shoulder).scale.setScalar(0.046);
    add(S.upper, limbMat, shoulder);
    const elbow = joint(shoulder, 0, -0.2, 0);
    add(S.ball, limbMat, elbow).scale.setScalar(0.046);
    add(S.fore, limbMat, elbow);
    const hand = joint(elbow, 0, -0.215, 0);
    add(S.hand, handMat, hand);
    return { shoulder, elbow, hand };
  };
  const armL = arm(1), armR = arm(-1);
  const leg = (s: number) => {
    const hip = joint(hips, s * 0.105, 0, 0);
    add(S.ball, limbMat, hip).scale.setScalar(0.056);
    add(S.thigh, limbMat, hip);
    const knee = joint(hip, 0, -THIGH, 0);
    add(S.ball, limbMat, knee).scale.setScalar(0.052);
    add(S.shin, limbMat, knee);
    const ankle = joint(knee, 0, -SHIN, 0);
    add(S.foot, footMat, ankle);
    return { hip, knee, ankle };
  };
  const legL = leg(1), legR = leg(-1);

  // The briefcase (in whichever hand isn't waving) and the prompt card.
  const briefcase = new THREE.Group();
  add(S.caseBody, S.leather, briefcase, 0, -0.15, 0);
  const handle = add(S.caseHandle, S.metal, briefcase, 0, -0.05, 0, false); handle.rotation.y = Math.PI / 2;
  briefcase.visible = false;
  armR.hand.add(briefcase);
  const card = new THREE.Mesh(S.card, S.cardMat);
  card.position.set(0, 0.34, 0.36);
  card.rotation.x = -0.62;
  card.visible = false;
  torso.add(card);

  const w = { walk: 0, trot: 0, seat: 0, read: 0, talk: 0, listen: 0, carry: 0, droop: 0, wave: 0, cheer: 0, type: 0 };
  let t = (seed % 97) / 10, phase = (seed % 13) / 2, waveLeft = 0, cheerAt = -1, nodAt = -1, readFor = 0;
  let blinkIn = 1.5 + (seed % 30) / 10, blinkLeft = 0, lookIn = 2, lookYaw = 0, lookPitch = 0, headYaw = 0, headPitch = 0;
  let antA = 0, antV = 0, antB = 0, antW = 0, lastY = 0, lastYaw = 0, faceKey = '';
  const local = new THREE.Vector3();
  const signalColor = new THREE.Color(), accentColor = glow;
  let ghostOn = false;

  const bot: Bot = {
    root, speed: 0, hurry: false, seated: false, steer: 0, carry: false, reading: false, talking: false, listening: false, typing: false, passenger: false, asleep: false,
    feeling: 'calm', signal: 'off', gaze: null, through: 0,
    wave(seconds = 1.6) { waveLeft = Math.max(waveLeft, seconds); },
    cheer() { cheerAt = 0; },
    nod() { nodAt = 0; },
    update(step) {
      if (step <= 0) return;
      const dt = Math.min(step, 0.05);
      t += dt;
      const moving = !bot.seated && bot.speed > 0.12;
      w.walk = damp(w.walk, moving ? 1 : 0, 9, dt);
      w.trot = damp(w.trot, moving && bot.hurry ? 1 : 0, 5, dt);
      w.seat = damp(w.seat, bot.seated ? 1 : 0, 10, dt);
      w.read = damp(w.read, bot.reading ? 1 : 0, 9, dt);
      w.talk = damp(w.talk, bot.talking && !moving ? 1 : 0, 6, dt);
      w.listen = damp(w.listen, bot.listening && !moving ? 1 : 0, 5, dt);
      w.carry = damp(w.carry, bot.carry && !bot.seated ? 1 : 0, 8, dt);
      w.type = damp(w.type, bot.typing && !moving ? 1 : 0, 6, dt);
      w.droop = damp(w.droop, bot.feeling === 'down' ? 1 : 0, 3, dt);
      waveLeft = Math.max(0, waveLeft - dt);
      w.wave = damp(w.wave, waveLeft > 0 ? 1 : 0, 10, dt);
      readFor = bot.reading ? readFor + dt : 0;
      if (cheerAt >= 0) { cheerAt += dt / 0.95; if (cheerAt >= 1) cheerAt = -1; }
      w.cheer = damp(w.cheer, cheerAt >= 0 && cheerAt < 0.8 ? 1 : 0, 12, dt);
      if (nodAt >= 0) { nodAt += dt / 0.55; if (nodAt >= 1) nodAt = -1; }

      // The stride: as long as the ground covered, so the feet don't slide.
      const nominal = lerp(1.35, 2.05, w.trot);
      const k = clamp(0.55 + 0.45 * bot.speed / nominal, 0.55, 1.12);
      const stride = lerp(0.86, 1.2, w.trot) * k;
      if (!bot.seated) phase = (phase + bot.speed * dt / stride * TAU) % TAU;
      const s = Math.sin(phase), c = Math.cos(phase);
      const amp = w.walk * lerp(0.46, 0.66, w.trot) * k * (1 - 0.2 * w.droop);
      const lift = w.walk * lerp(0.85, 1.3, w.trot) * k;
      const stand = 1 - w.seat;

      // Legs.
      let thL = -amp * s, thR = amp * s;
      let knL = lift * Math.max(0, c) + 0.07 * w.walk, knR = lift * Math.max(0, -c) + 0.07 * w.walk;
      let anL = -(thL + knL) * 0.35, anR = -(thR + knR) * 0.35;
      thL = lerp(thL, -1.45, w.seat); thR = lerp(thR, -1.45, w.seat);
      knL = lerp(knL, 1.2, w.seat); knR = lerp(knR, 1.2, w.seat);
      anL = lerp(anL, 0.15, w.seat); anR = lerp(anR, 0.15, w.seat);
      const hop = cheerAt >= 0 ? Math.sin(Math.min(1, cheerAt / 0.62) * Math.PI) : 0;
      if (hop > 0) { const tuck = hop * 0.5 * stand; thL -= tuck; thR -= tuck; knL += tuck * 1.9; knR += tuck * 1.9; }
      legL.hip.rotation.set(thL, 0, 0.1 * w.seat); legR.hip.rotation.set(thR, 0, -0.1 * w.seat);
      legL.knee.rotation.x = knL; legR.knee.rotation.x = knR;
      legL.ankle.rotation.x = anL; legR.ankle.rotation.x = anR;

      // Hips: they ride over the standing leg (walking), bounce between strides (trotting), breathe (standing).
      const walkY = -LEG * (1 - Math.cos(amp * s)), trotY = (-0.035 * Math.cos(phase * 2) - 0.012) * w.walk;
      const breathe = Math.sin(t * 1.7) * 0.006;
      const bodyY = lerp(walkY, trotY, w.trot) * stand + breathe + hop * 0.17 * stand
        + Math.sin(t * 11.3) * 0.004 * w.seat * Math.min(1, bot.speed / 4);
      hips.position.y = HIP * stand + bodyY;
      const pitch = w.walk * lerp(0.05, 0.17, w.trot) * stand + w.droop * 0.11 * stand - 0.07 * w.seat;
      hips.rotation.set(pitch, -0.14 * s * w.walk * stand, 0.03 * c * w.walk * stand + Math.sin(t * 0.6) * 0.012 * stand * (1 - w.walk));
      torso.rotation.set(w.talk * Math.sin(t * 2.1) * 0.03, 0.25 * s * w.walk * stand + bot.steer * 0.12 * w.seat, 0);

      // Arms: swing against the legs, then whatever the hands are busy with.
      const idle = (1 - w.walk) * stand;
      const sway = Math.sin(t * 0.9 + seed) * 0.03 * idle;
      const swing = amp * lerp(0.95, 0.75, w.trot);
      const pose = (side: number) => {
        // side: +1 left, -1 right.
        const fwd = -side * s;
        let sx = side * swing * s + sway, sz = side * (0.07 + 0.03 * idle), ex = -(0.1 + lerp(0.12 + 0.3 * Math.max(0, fwd), 1.3 + 0.15 * fwd, w.trot) * w.walk), ez = 0;
        const blend = (wt: number, x: number, z: number, e: number, e2 = 0) => { sx = lerp(sx, x, wt); sz = lerp(sz, z, wt); ex = lerp(ex, e, wt); ez = lerp(ez, e2, wt); };
        if (side === -1 && w.carry > 0.01) blend(w.carry * 0.75, sx * 0.3, -0.06, -0.06);
        blend(w.droop * 0.6 * stand, sx * 0.4, side * 0.03, -0.04);
        blend(w.listen * 0.7, -0.1, side * 0.05, -0.5 - 0.1 * side);
        blend(w.talk, -0.32 - 0.14 * Math.sin(t * 5.1 + side), side * 0.1, -1.05 - 0.3 * Math.sin(t * 6.3 + side * 2));
        // At the wheel: hands on it. Riding along: hands in the lap.
        if (bot.passenger) blend(w.seat, -0.5, side * 0.04, -1.02);
        else blend(w.seat, -1.05 + side * bot.steer * 0.24, -side * 0.3, -0.58);
        const tap = Math.max(0, Math.sin(t * 17 + side * 1.9 + Math.sin(t * 2.3) * 2)) * 0.07;
        blend(w.type, lerp(-1.12, -0.75, w.seat) + tap, -side * 0.14, lerp(-0.72, -0.75, w.seat) - tap * 1.6);
        blend(w.read, -0.62, -side * 0.3, -1.5);
        blend(w.cheer, -0.1, side * 2.75, -0.15);
        const waving = (bot.carry && !bot.seated ? 1 : -1) === side ? w.wave : 0;
        blend(waving, -0.12, side * 2.0, -0.1, side * (0.6 - 0.45 * Math.sin(t * 11)));
        const a = side === 1 ? armL : armR;
        a.shoulder.rotation.set(sx, 0, sz);
        a.elbow.rotation.set(ex, 0, ez);
        return sx + ex;
      };
      pose(1);
      const hang = pose(-1);
      briefcase.visible = w.carry > 0.5;
      // The case hangs straight down, whatever the arm is doing.
      if (briefcase.visible) briefcase.rotation.set(-hang - pitch, 0, -armR.shoulder.rotation.z);
      card.visible = w.read > 0.04;
      if (card.visible) {
        const pop = Math.min(1, readFor / 0.22);
        card.scale.setScalar(w.read * (1 + 0.18 * Math.sin(pop * Math.PI)));
        card.position.y = 0.34 + Math.sin(t * 2.4) * 0.006;
      }

      // Head: at what it's looking at, or around; down at the card; into the corner when driving.
      let yawWant = 0, pitchWant = 0, looking = false;
      if (bot.gaze) {
        local.copy(bot.gaze);
        root.worldToLocal(local);
        local.y -= (bot.seated ? 0 : HIP) + 0.72;
        const yaw = Math.atan2(local.x, local.z);
        if (Math.abs(yaw) < 2 && local.lengthSq() > 0.05) {
          yawWant = clamp(yaw, -1.15, 1.15);
          pitchWant = clamp(-Math.atan2(local.y, Math.hypot(local.x, local.z)), -0.55, 0.45);
          looking = true;
        }
      }
      if (bot.asleep) { looking = true; yawWant = 0; pitchWant = -0.05; }
      if (!looking) {
        lookIn -= dt;
        if (lookIn <= 0) {
          const curious = w.walk > 0.5 && !bot.hurry ? 1 : idle > 0.5 ? 0.8 : 0.25;
          lookIn = 1.6 + Math.random() * 3.6;
          lookYaw = Math.random() < 0.3 ? 0 : (Math.random() * 2 - 1) * 0.75 * curious;
          lookPitch = (Math.random() * 2 - 1) * 0.12 * curious - (curious > 0.9 && Math.random() < 0.3 ? 0.3 : 0);
        }
        yawWant = lookYaw + bot.steer * 0.5 * w.seat;
        pitchWant = lookPitch;
      }
      yawWant = lerp(yawWant, 0, w.read); pitchWant = lerp(pitchWant, 0.36, w.read);
      if (!looking) { yawWant = lerp(yawWant, Math.sin(t * 0.37) * 0.12, w.type); pitchWant = lerp(pitchWant, 0.08, w.type); }
      headYaw = damp(headYaw, yawWant, looking ? 8 : 4, dt);
      headPitch = damp(headPitch, pitchWant, 6, dt);
      const nod = nodAt >= 0 ? Math.sin(nodAt * TAU) * 0.2 : 0;
      head.rotation.set(headPitch - pitch * 0.7 + w.droop * 0.3 + nod + w.talk * Math.sin(t * 4.3) * 0.045 - w.cheer * 0.2,
        headYaw - torso.rotation.y * 0.8, w.listen * 0.1 + w.wave * 0.1 + Math.sin(t * 0.8) * 0.015);
      // The face lies on the body, so it slides round and up or down toward what the bot is looking at.
      face.rotation.y = clamp(head.rotation.y, -1.1, 1.1) * 0.3;
      face.position.y = 0.5 - clamp(head.rotation.x, -0.6, 0.6) * 0.08;

      // The antenna springs along behind the body's bounce and turns.
      const vy = (hips.position.y - lastY) / dt, vyaw = (headYaw - lastYaw) / dt;
      lastY = hips.position.y; lastYaw = headYaw;
      antV += (-190 * antA - 9 * antV - vy * 14 - Math.min(bot.speed, 5) * 22) * dt; antA = clamp(antA + antV * dt, -0.7, 0.7);
      antW += (-190 * antB - 9 * antW - vyaw * 5) * dt; antB = clamp(antB + antW * dt, -0.7, 0.7);
      antenna.rotation.set(antA, 0, antB);
      const seen = bot.through > 0.02;
      if (seen !== ghostOn) { ghostOn = seen; for (const g of ghosts) g.visible = seen; }
      ghostMat.opacity = 0.62 * clamp(bot.through, 0, 1);
      const pulse = bot.asleep ? 0.35 + 0.2 * Math.sin(t * 1.2) : bot.signal === 'prompt' ? (Math.sin(t * 22) > 0 ? 1 : 0.15) : bot.signal === 'wait' ? 0.55 + 0.45 * Math.sin(t * 2.6) : bot.signal === 'work' ? 0.85 + 0.15 * Math.sin(t * 5) : 1;
      signalColor.set(bot.signal === 'prompt' ? 0xffffff : bot.signal === 'wait' ? 0xffb238 : bot.signal === 'work' ? 0xffffff : IDLE);
      if (bot.signal === 'work') signalColor.copy(accentColor);
      tipMat.color.copy(signalColor).multiplyScalar(pulse);

      // The face.
      blinkIn -= dt; blinkLeft -= dt;
      if (blinkIn <= 0) { blinkLeft = 0.11; blinkIn = Math.random() < 0.18 ? 0.28 : 2.2 + Math.random() * 3.4; }
      const expr: Expr = w.cheer > 0.3 || w.wave > 0.4 ? 'happy' : bot.reading ? (readFor < 0.38 ? 'wow' : 'read') : w.talk > 0.5 ? 'talk'
        : bot.feeling === 'down' ? 'sad' : bot.feeling === 'glad' ? 'happy' : bot.seated || bot.typing || (bot.hurry && moving) ? 'focus' : 'calm';
      const scan = expr === 'read' ? Math.round(((t * 1.25) % 1) * 12 - 6) : 0;
      const gx = expr === 'read' ? scan : Math.round(clamp((yawWant - headYaw) * 16, -6, 6));
      const gy = Math.round(clamp((pitchWant - headPitch) * 12, -4, 4));
      const mouth = expr === 'talk' ? Math.round((0.5 + 0.5 * Math.sin(t * 13) * Math.sin(t * 3.1)) * 4) / 4 : 0;
      const blink = bot.asleep || (blinkLeft > 0 && expr !== 'happy' && expr !== 'wow');
      const key = `${expr}${blink ? 'b' : ''}${gx},${gy},${mouth}`;
      if (key !== faceKey) {
        faceKey = key;
        drawFace(fc, { expr, blink, gx, gy, mouth, style: suit.eyes, cheek: suit.cheek, ink });
        faceTex.needsUpdate = true;
      }
    },
    dispose() {
      root.removeFromParent();
      for (const o of owned) o.dispose();
    },
  };
  bot.update(0.016);
  return bot;
}
