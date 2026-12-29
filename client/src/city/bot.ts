// The city's agents: small characters, a different one for every AI (what each is made of is in cast.ts, its face in
// face.ts), and all of them with the same joints and the same manners. They are animated here, procedurally: the stride
// follows the ground actually covered (no sliding feet), and reading a prompt, hurrying, driving, waving, talking,
// cheering and drooping are layers blended on top. A small light on the chest says what the work is doing.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { repainted } from '../ahead.ts';
import { onePiece, type Shape } from '../rig.ts';
import { figureOf, type Joint } from './cast.ts';
import { drawFace, FACE_H, FACE_W, type Expr } from './face.ts';
import { FACE, HEAD_UP, INK_CSS, NECK, SHOULDER, TIP, UNIT, operatorBack, operatorBody, operatorHead, operatorSkin, paintOperator, type Eyes } from './operator.ts';

/** What the light on the chest says: nothing to do, a prompt just came in, working, waiting for you, or that it went wrong. */
export type BotSignal = 'off' | 'prompt' | 'work' | 'wait' | 'fail';
export type BotFeeling = 'calm' | 'glad' | 'down';

export interface Bot {
  /** Feet at y = 0, facing +Z, about a meter and a half to the top. Seated, the origin is the seat. */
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
  /** Working something out: the eyes go from side to side, as on the face in the corner of the page. */
  thinking: boolean;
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

export interface BotLook {
  accent: number; seed: number; name: string;
  /** 'operator': the one of Operations, with the headset (operator.ts). He is of no model family, so `accent` says nothing of him. */
  look?: 'operator';
  /** In its separate parts, for a room that draws its people by the lot (floors/building.ts). Otherwise a bot is one piece over its joints (rig.ts). */
  apart?: boolean;
}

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

/** The model family behind a bot. Each family is a character of its own (cast.ts), so a glance tells whose agent it is. */
export type BotFamily = 'claude' | 'openai' | 'gemini' | 'grok' | 'local' | 'other';
const FAMILY: Record<number, BotFamily> = { 0xc4673f: 'claude', 0x2f9a7c: 'openai', 0x3f7fd9: 'gemini', 0x3a4048: 'grok', 0xd29a2e: 'local' };
/** The family a color from `botAccent` stands for. */
export const botFamily = (accent: number): BotFamily => FAMILY[accent] ?? 'other';

/** The operator's hips and legs, and the leg that a stride is measured by. */
const HIP = 0.56, LEG = 0.48;
const TAU = Math.PI * 2;
const damp = THREE.MathUtils.damp, lerp = THREE.MathUtils.lerp, clamp = THREE.MathUtils.clamp;

const FINISH = { roughness: 0.42, metalness: 0.05, clearcoat: 0.7, clearcoatRoughness: 0.18 };
/** Around a bot in any pose. */
const AROUND = new THREE.Sphere(new THREE.Vector3(0, 0.75, 0), 1.4);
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
    tip: new THREE.SphereGeometry(0.03, 14, 10),
    caseBody: new RoundedBoxGeometry(0.085, 0.2, 0.3, 3, 0.025),
    caseHandle: new THREE.TorusGeometry(0.04, 0.008, 6, 12, Math.PI),
    card: new THREE.PlaneGeometry(0.27, 0.177),
    leather: new THREE.MeshStandardMaterial({ color: 0x6d4a31, roughness: 0.55 }),
    metal: new THREE.MeshStandardMaterial({ color: 0xc9ced4, roughness: 0.3, metalness: 0.85 }),
    cardMat: new THREE.MeshBasicMaterial({ map: cardTex, transparent: true, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false, toneMapped: false }),
    /** What the characters are made of: polished, or wool. Their colors are on their corners. */
    suit: new THREE.MeshPhysicalMaterial({ ...FINISH, vertexColors: true }),
    wool: new THREE.MeshStandardMaterial({ roughness: 0.92, vertexColors: true }),
    bodies: new Map<string, Shape[]>(),
    operator: null as ReturnType<typeof makeOperator> | null,
  };
}
/** What every operator shares: his body, his head with the headset on it, and his mark, white, for his back. */
function makeOperator() {
  const mark = document.createElement('canvas');
  mark.width = mark.height = 256;
  paintOperator(mark.getContext('2d')!, 8, 8, 240, '#f4f4f1', INK_CSS);
  const map = new THREE.CanvasTexture(mark);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const print = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.45, transparent: true, roughness: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  return { ...operatorBody(), head: operatorHead(), back: operatorBack(0.21, 0.16), print };
}
const IDLE = 0x8a9099;
/** The ball of the microphone, and the light on a chest, next to a ball of 3 cm. */
const TIP_SIZE = (FACE.tip.r * UNIT) / 0.03, LIGHT_SIZE = 0.62;
/** The light in the colors a piece of work has in Operations: working, needs you, failed. */
const LIT: Record<BotSignal, number> = { off: IDLE, prompt: 0xffffff, work: 0x23a566, wait: 0xe58a13, fail: 0xdc4a40 };

export function makeBot(look: BotLook): Bot {
  const S = (shared ??= makeShared());
  const seed = look.seed >>> 0;
  const family = botFamily(look.accent), op = look.look === 'operator' ? (S.operator ??= makeOperator()) : null;
  /** What this one is made of. (The operator is made of his own: operator.ts.) */
  const fig = op ? null : figureOf(family, look.accent), stuff = fig?.wool ? S.wool : S.suit;
  const hipY = fig?.hip ?? HIP, bone = fig ? (hipY - 0.08) / 2 : LEG / 2, reach = fig?.arm ?? 0.2, hang = fig?.hang ?? 0.15, neck = fig?.neck ?? NECK;
  const own = new THREE.Color(look.accent);
  const owned: { dispose(): void }[] = [];
  const root = new THREE.Group();
  root.name = 'bot';
  // The shape that shows through a building: every solid part again, in the bot's color, drawn only where something
  // stands in front of it. It is drawn after the city and before the bot itself, so the bot never shows through itself.
  const glow = op || family === 'grok' ? new THREE.Color(0xffffff) : own.clone().lerp(new THREE.Color(0xffffff), 0.35);
  const ghostMat = new THREE.MeshBasicMaterial({
    color: glow, opacity: 0, toneMapped: false, fog: false, depthFunc: THREE.GreaterDepth, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
  owned.push(ghostMat);
  const ghosts: THREE.Mesh[] = [], solid: THREE.Mesh[] = [];
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0, shadow = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = shadow;
    parent.add(m);
    if (!mat.transparent) {
      m.renderOrder = 2;
      if (shadow) solid.push(m);
    }
    return m;
  };
  const ghost = (g: THREE.Mesh) => { g.renderOrder = 1; g.visible = false; ghosts.push(g); return g; };
  const joint = (parent: THREE.Object3D, x: number, y: number, z: number) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  };

  const hips = joint(root, 0, hipY, 0);
  const torso = joint(hips, 0, 0, 0);
  const head = joint(torso, 0, neck, 0), spring = joint(head, ...(fig?.spring ?? [0, 0, 0]));
  /** The part of the character that sits on this joint. */
  const part = (name: Joint, on: THREE.Object3D) => { const shape = fig!.parts[name]; if (shape) add(shape, stuff, on); };
  // The light that says how the work stands (see `signal`).
  const tipMat = new THREE.MeshBasicMaterial({ color: IDLE, toneMapped: false });
  owned.push(tipMat);
  // The operator has a head of his own, and his light is in the microphone.
  const eyes: Eyes = { value: new THREE.Vector4(0, 0, 1, 1.35) };
  const foam = op ? new THREE.MeshStandardMaterial({ color: 0x77756c, roughness: 0.95, emissive: 0x000000 }) : null;
  const drawnFace = (f: NonNullable<typeof fig>) => {
    const faceCanvas = document.createElement('canvas');
    faceCanvas.width = FACE_W; faceCanvas.height = FACE_H;
    const fc = faceCanvas.getContext('2d')!;
    const faceTex = new THREE.CanvasTexture(faceCanvas);
    faceTex.colorSpace = THREE.SRGBColorSpace;
    const faceMat = f.looks.glows ? new THREE.MeshBasicMaterial({ map: faceTex, transparent: true, toneMapped: false, depthWrite: false }) : new THREE.MeshStandardMaterial({ map: faceTex, transparent: true, roughness: 0.6, depthWrite: false });
    owned.push(faceTex, faceMat);
    return { fc, faceTex, looks: f.looks, mesh: add(f.face, faceMat, head, 0, 0, 0, false) };
  };
  let light: THREE.Mesh | null = null;
  if (op) {
    const skin = operatorSkin(eyes);
    owned.push(skin, foam!);
    add(op.body, op.ink, torso);
    add(op.back, op.print, torso, 0, 0, 0, false);
    add(op.head, skin, head, 0, HEAD_UP, 0).scale.setScalar(UNIT);
    add(S.tip, foam!, head, TIP.x * UNIT, HEAD_UP + TIP.y * UNIT, TIP.z * UNIT).scale.setScalar(TIP_SIZE);
  } else {
    part('torso', torso); part('head', head); part('spring', spring);
    light = add(S.tip, tipMat, torso, ...fig!.light, false);
  }
  const face = fig ? drawnFace(fig) : null;

  const arm = (s: number) => {
    const shoulder = joint(torso, s * (fig ?? { shoulder: SHOULDER }).shoulder.x, (fig ?? { shoulder: SHOULDER }).shoulder.y, 0), elbow = joint(shoulder, 0, -reach, 0), hand = joint(elbow, 0, -reach - 0.015, 0);
    if (op) { add(op.upper, op.ink, shoulder); add(op.fore, op.ink, elbow); add(op.hand, op.ink, hand); } else { part('upper', shoulder); part('fore', elbow); part('hand', hand); }
    return { shoulder, elbow, hand };
  };
  const armL = arm(1), armR = arm(-1);
  const leg = (s: number) => {
    const hip = joint(hips, s * (fig?.leg ?? 0.105), 0, 0), knee = joint(hip, 0, -bone, 0), ankle = joint(knee, 0, -bone, 0);
    if (op) { add(op.thigh, op.ink, hip); add(op.shin, op.ink, knee); add(op.foot, op.ink, ankle); } else { part('thigh', hip); part('shin', knee); part('foot', ankle); }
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

  // The body is one piece over its joints. What has a light or a finish of its own (the light on the chest), and the briefcase, stay by themselves.
  const body = op || look.apart ? null : onePiece(root, {
    of: (x) => (x.material === stuff ? stuff : solid.includes(x) ? 'itself' : null),
    around: AROUND, shared: { all: S.bodies, key: family === 'other' ? `other${look.accent}` : family },
  });
  if (body) ghost(body.outline(ghostMat));
  // (A material of its own: one that is drawn on a skin and on a plain shape by turns has its shader looked up each time.)
  const partGhost = body ? ghostMat.clone() : ghostMat;
  if (body) owned.push(partGhost);
  for (const m of solid) if (!body || m.parent === briefcase) m.add(ghost(new THREE.Mesh(m.geometry, partGhost)));

  const w = { walk: 0, trot: 0, seat: 0, read: 0, talk: 0, listen: 0, carry: 0, droop: 0, wave: 0, cheer: 0, type: 0 };
  let t = (seed % 97) / 10, phase = (seed % 13) / 2, waveLeft = 0, cheerAt = -1, nodAt = -1, readFor = 0;
  let blinkIn = 1.5 + (seed % 30) / 10, blinkLeft = 0, lookIn = 2, lookYaw = 0, lookPitch = 0, headYaw = 0, headPitch = 0;
  let antA = 0, antV = 0, antB = 0, antW = 0, lastY = 0, lastYaw = 0, faceKey = '';
  const local = new THREE.Vector3();
  const signalColor = new THREE.Color();
  let ghostOn = false;

  const bot: Bot = {
    root, speed: 0, hurry: false, seated: false, steer: 0, carry: false, reading: false, talking: false, listening: false, typing: false, thinking: false, passenger: false, asleep: false,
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
      const stride = lerp(0.86, 1.2, w.trot) * k * bone * 2 / LEG;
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
      const walkY = -bone * 2 * (1 - Math.cos(amp * s)), trotY = (-0.035 * Math.cos(phase * 2) - 0.012) * w.walk;
      const breathe = Math.sin(t * 1.7) * 0.006;
      const bodyY = lerp(walkY, trotY, w.trot) * stand + breathe + hop * 0.17 * stand
        + Math.sin(t * 11.3) * 0.004 * w.seat * Math.min(1, bot.speed / 4);
      hips.position.y = hipY * stand + bodyY;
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
        let sx = side * swing * s + sway, sz = side * (hang + 0.03 * idle), ex = -(0.1 + lerp(0.12 + 0.3 * Math.max(0, fwd), 1.3 + 0.15 * fwd, w.trot) * w.walk), ez = 0;
        const blend = (wt: number, x: number, z: number, e: number, e2 = 0) => { sx = lerp(sx, x, wt); sz = lerp(sz, z, wt); ex = lerp(ex, e, wt); ez = lerp(ez, e2, wt); };
        if (side === -1 && w.carry > 0.01) blend(w.carry * 0.75, sx * 0.3, -hang, -0.06);
        blend(w.droop * 0.6 * stand, sx * 0.4, side * hang * 0.6, -0.04);
        blend(w.listen * 0.7, -0.1, side * hang * 0.7, -0.5 - 0.1 * side);
        blend(w.talk, -0.32 - 0.14 * Math.sin(t * 5.1 + side), side * 0.1, -1.05 - 0.3 * Math.sin(t * 6.3 + side * 2));
        // At the wheel: hands on it. Riding along: hands in the lap.
        if (bot.passenger) blend(w.seat, -0.5, side * 0.04, -1.02);
        else blend(w.seat, -1.05 + side * bot.steer * 0.24, -side * 0.3, -0.58);
        const tap = Math.max(0, Math.sin(t * 17 + side * 1.9 + Math.sin(t * 2.3) * 2)) * 0.07;
        blend(w.type, lerp(-1.12, -0.75, w.seat) + tap, -side * 0.14, lerp(-0.72, -0.75, w.seat) - tap * 1.6);
        blend(w.read, -0.62, -side * 0.3, -1.5);
        // (The arms go up beside a head that is wider than the shoulders.)
        blend(w.cheer, -0.1, side * 2.3, -0.15);
        const waving = (bot.carry && !bot.seated ? 1 : fig?.waves ?? -1) === side ? w.wave : 0;
        blend(waving, -0.12, side * (fig?.high ?? 2), -0.1, side * (0.6 - 0.45 * Math.sin(t * 11)));
        const a = side === 1 ? armL : armR;
        a.shoulder.rotation.set(sx, 0, sz);
        a.elbow.rotation.set(ex, 0, ez);
        return sx + ex;
      };
      pose(1);
      const lifted = pose(-1);
      briefcase.visible = w.carry > 0.5;
      // The case hangs straight down, whatever the arm is doing.
      if (briefcase.visible) briefcase.rotation.set(-lifted - pitch, 0, -armR.shoulder.rotation.z);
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
        local.y -= (bot.seated ? 0 : hipY) + neck + (op ? HEAD_UP : 0);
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
      head.rotation.x = clamp(head.rotation.x, -0.42, 0.34);

      // What stands on the head or beside it (ears, an aerial, a ring) springs along behind the body's bounce and turns.
      const vy = (hips.position.y - lastY) / dt, vyaw = (headYaw - lastYaw) / dt;
      lastY = hips.position.y; lastYaw = headYaw;
      antV += (-190 * antA - 9 * antV - vy * 14 - Math.min(bot.speed, 5) * 22) * dt; antA = clamp(antA + antV * dt, -0.7, 0.7);
      antW += (-190 * antB - 9 * antW - vyaw * 5) * dt; antB = clamp(antB + antW * dt, -0.7, 0.7);
      if (fig) spring.rotation.set(antA * fig.sway, 0, antB * fig.sway);
      const seen = bot.through > 0.02;
      if (seen !== ghostOn) { ghostOn = seen; for (const g of ghosts) g.visible = seen; }
      ghostMat.opacity = partGhost.opacity = 0.62 * clamp(bot.through, 0, 1);
      const pulse = bot.asleep ? 0.35 + 0.2 * Math.sin(t * 1.2) : bot.signal === 'prompt' ? (Math.sin(t * 22) > 0 ? 1 : 0.15) : bot.signal === 'wait' ? 0.55 + 0.45 * Math.sin(t * 2.6) : bot.signal === 'work' ? 0.85 + 0.15 * Math.sin(t * 5) : 1;
      signalColor.set(LIT[bot.signal]);
      tipMat.color.copy(signalColor).multiplyScalar(0.35 + 0.95 * pulse);
      // (With nothing to say it is not there.)
      if (light) { const on = bot.signal === 'off' ? 0.0001 : LIGHT_SIZE; if (light.scale.x !== on) { light.scale.set(on, on, on * 0.6); light.updateMatrix(); } }
      if (foam) {
        // Softly lit with his voice, else in the color of the work.
        const voice = 0.24 + 0.16 * Math.sin(t * 13) * Math.sin(t * 3.1);
        foam.emissive.setHex(w.talk > 0.05 ? 0xffffff : bot.signal === 'off' ? 0x000000 : LIT[bot.signal])
          .multiplyScalar(w.talk > 0.05 ? w.talk * voice : bot.signal === 'off' ? 0 : 0.35 + 0.65 * pulse);
      }

      // The face.
      blinkIn -= dt; blinkLeft -= dt;
      if (blinkIn <= 0) { blinkLeft = 0.11; blinkIn = Math.random() < 0.18 ? 0.28 : 2.2 + Math.random() * 3.4; }
      const expr: Expr = w.cheer > 0.3 || w.wave > 0.4 ? 'happy' : bot.reading ? (readFor < 0.38 ? 'wow' : 'read') : w.talk > 0.5 ? 'talk'
        : bot.feeling === 'down' ? 'sad' : bot.feeling === 'glad' ? 'happy' : bot.seated || bot.typing || (bot.hurry && moving) ? 'focus' : 'calm';
      const scan = expr === 'read' ? Math.round(((t * 1.25) % 1) * 12 - 6) : Math.round(Math.sin(t * 2.86) * 6);
      if (op) {
        // Nothing in his face but the eyes: they lead the head, narrow when he is glad, and go from side to side while he thinks.
        const e = eyes.value, shut = bot.asleep || blinkLeft > 0, wide = shut ? 0.12 : expr === 'happy' ? 0.85 : expr === 'wow' ? 1.14 : expr === 'sad' ? 0.74 : 1;
        const across = bot.thinking ? Math.sin(t * 2.86) * 2.6 : expr === 'read' ? scan * 0.35 : clamp((yawWant - headYaw) * 7, -2.6, 2.6);
        e.x = damp(e.x, bot.asleep ? 0 : across, bot.thinking ? 30 : 12, dt);
        e.y = damp(e.y, clamp((headPitch - pitchWant) * 7, -2, 2) + (expr === 'happy' ? 0.5 : expr === 'read' || expr === 'sad' ? -1.2 : 0), 12, dt);
        e.z = damp(e.z, wide, shut ? 60 : 26, dt);
        return;
      }
      const gx = expr === 'read' || bot.thinking ? scan : Math.round(clamp((yawWant - headYaw) * 16, -6, 6));
      const gy = Math.round(clamp((pitchWant - headPitch) * 12, -4, 4));
      const mouth = expr === 'talk' ? Math.round((0.5 + 0.5 * Math.sin(t * 13) * Math.sin(t * 3.1)) * 4) / 4 : 0;
      const screen = face!.looks.screen, beat = !screen ? 0 : expr === 'read' ? Math.floor(t * 2) % 3 : expr === 'focus' ? Math.floor(t * 3.4) % 4 : 0;
      const blink = bot.asleep || (screen ? expr === 'calm' && t * 0.9 % 1 > 0.55 : blinkLeft > 0 && expr !== 'happy' && expr !== 'wow');
      const key = `${expr}${blink ? 'b' : ''}${gx},${gy},${mouth},${beat}`;
      if (key !== faceKey) {
        faceKey = key;
        drawFace(face!.fc, face!.looks, { expr, blink, gx, gy, mouth, beat });
        face!.faceTex.needsUpdate = true;
        repainted(face!.faceTex, face!.mesh);
      }
    },
    dispose() {
      root.removeFromParent();
      body?.dispose();
      for (const o of owned) o.dispose();
    },
  };
  bot.update(0.016);
  return bot;
}
