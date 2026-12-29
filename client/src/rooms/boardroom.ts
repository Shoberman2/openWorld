// The control room of Operations, in the headquarters: the one room in the city that is drawn by hand. White walls, daylight
// from a wall of windows, a round desk in the middle with the operator at it, a long table for whoever else works in the
// building, and behind him, on the long wall, one quiet board with every business on it (studioBoard.ts). After dark the
// ring over the desk and the lamp over the table are on.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import '../design/studio.css';
import { onPrefs } from '../prefs.ts';
import { Colliders, type PlayerWorld } from '../player.ts';
import { botAccent, makeBot, type Bot } from '../city/bot.ts';
import { FloorViews, type CityViewPlacement } from './cityView.ts';
import { BOARD, paintBoard, SLIM, type BoardBusiness, type BoardColors } from './studioBoard.ts';
import { reflectOut } from '../post/reflect.ts';
import type { GenericInterior, RoomInteraction, RoomOccupant } from './index.ts';

export type { BoardBusiness } from './studioBoard.ts';
export interface BoardroomOpts {
  /** Who is in: the operator first (he takes the round desk), then whoever else works in the building (they take the table). */
  people(): (RoomOccupant & { /** Working out an answer: his eyes go from side to side. */ thinking?: boolean })[];
  /** What the board on the wall shows. Asked when the room is made and whenever `redraw()` says that it changed. Nothing: only the mark. */
  businesses?(): BoardBusiness[];
  /** What stands over them. */
  heading?(): string;
  /** The screen is higher than wide: the board is slim, and hangs over the head of whoever sits there. */
  slim?: boolean;
  /** 0 by day, 1 at night. */
  night?(): number;
  /** Where the room is in the city, to see the real one from its windows. */
  view?: CityViewPlacement;
  /** Where you come in: through the door at the far end, or already standing before the desk (a visit). */
  arrive?: 'door' | 'desk';
  pmrem?: THREE.PMREMGenerator;
  /** Cheaper light (VR): no shadows. */
  lite?: boolean;
  /** How much the bright things glow while you are in here (the renderer's bloom), set every frame. */
  glow?(strength: number): void;
  title?: string;
}

const W = 15, D = 11.5, H = 4.3;
const X0 = -W / 2, X1 = W / 2, Z0 = -D / 2, Z1 = D / 2;
/** The round desk (he sits in the middle of it) and the long table along the windows. */
const DESK = { z: -1.3, in: 0.72, out: 1.5, open: 0.56 }, TABLE = { x: 4.55, z: -0.55, l: 6.2, w: 1.3 }, TOP = 0.78;
const SEAT_Y = 0.59;

type Axis = 'x' | 'y' | 'z';
const rng = (seed: number) => { let s = seed >>> 0 || 1; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const lerp = THREE.MathUtils.lerp;

function canvas(w: number, h: number, draw: (x: CanvasRenderingContext2D, w: number, h: number) => void, repeat?: [number, number]) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}

/** Straight-grained wood, the grain running across the picture. It tiles both ways (1.8 m by 0.9 m). */
function wood(base: string, dark: string, light: string, seed: number) {
  return canvas(1024, 512, (x, w, h) => {
    const R = rng(seed);
    x.fillStyle = base; x.fillRect(0, 0, w, h);
    const line = (y: number, amp: number, f: number, ph: number, width: number, color: string, alpha: number) => {
      x.globalAlpha = alpha; x.strokeStyle = color; x.lineWidth = width;
      for (const dy of [-h, 0, h]) {
        x.beginPath();
        for (let px = 0; px <= w; px += 16) {
          const a = (px / w) * Math.PI * 2;
          const yy = y + dy + Math.sin(a * f + ph) * amp + Math.sin(a * (f + 2) + ph * 1.7) * amp * 0.4;
          if (px) x.lineTo(px, yy); else x.moveTo(px, yy);
        }
        x.stroke();
      }
    };
    for (let i = 0; i < 12; i++) line(R() * h, 6 + R() * 10, 1 + Math.floor(R() * 2), R() * 6.28, 18 + R() * 54, R() < 0.6 ? dark : light, 0.07 + R() * 0.1);
    for (let i = 0; i < 280; i++) line(R() * h, 2 + R() * 6, 1 + Math.floor(R() * 3), R() * 6.28, 0.6 + R() * 1.9, R() < 0.7 ? dark : light, 0.1 + R() * 0.28);
    x.globalAlpha = 0.2; x.fillStyle = dark;
    for (let i = 0; i < 2200; i++) x.fillRect(R() * w, R() * h, 3 + R() * 11, 1);
    x.globalAlpha = 1;
  }, [1, 1]);
}

/** A pale poured floor with fine grains in it, 3 m of it. */
const speckle = () => canvas(1024, 1024, (x, S) => {
  const R = rng(12);
  x.fillStyle = '#c2c1bd'; x.fillRect(0, 0, S, S);
  for (const [n, size, tone, alpha] of [[2600, 1.5, '#9c9a94', 0.5], [2200, 1.7, '#e6e5e1', 0.55], [420, 2, '#6d6b65', 0.4]] as const) {
    x.fillStyle = tone; x.globalAlpha = alpha;
    for (let i = 0; i < n; i++) { x.beginPath(); x.ellipse(R() * S, R() * S, size * (0.4 + R()), size * (0.3 + R() * 0.7), R() * 3.1, 0, 6.28); x.fill(); }
  }
  x.globalAlpha = 1;
}, [W / 3, D / 3]);
/** What a screen in here shows: a list with its dots, too small to read. */
function paintScreen(x: CanvasRenderingContext2D, w: number, h: number) {
  const R = rng(4), dots = ['#23a566', '#23a566', '#e58a13', '#d7d7d3', '#23a566', '#d7d7d3'];
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h);
  x.fillStyle = '#f3f3f2'; x.fillRect(0, 0, w * 0.27, h);
  const bar = (px: number, py: number, pw: number, ph: number, color: string) => { x.fillStyle = color; x.beginPath(); x.roundRect(px, py, pw, ph, ph / 2); x.fill(); };
  for (let i = 0; i < 9; i++) bar(20, 30 + i * 30, 46 + R() * 44, 8, i ? '#b9b7b1' : '#1a1a18');
  bar(w * 0.33, 30, 130, 14, '#1a1a18');
  dots.forEach((dot, i) => { const y = 78 + i * 38; bar(w * 0.33, y - 5, 10, 10, dot); bar(w * 0.33 + 24, y - 4, 90 + R() * 80, 8, '#55534c'); bar(w - 90, y - 4, 40 + R() * 26, 8, '#c9c7c1'); });
}
/** The colors of the board where studio.css has not come yet. */
const LIGHT: BoardColors = { card: '#ffffff', ink: '#1a1a18', 'ink-3': '#6b6961', track: '#d7d7d3', 'ok-dot': '#23a566', 'warn-dot': '#e58a13', 'bad-dot': '#dc4a40', 'line-2': '#eeeeeb' };
const COOL = new THREE.Color(0xb9c6dd);

/** Geometry gathered by material and merged, so the whole room is a handful of draw calls. */
class Kit {
  private parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private count = 0;
  constructor(private parent: THREE.Object3D) {}
  /** `grain`: the piece is wood, with the grain running along this axis of the room (its texture is laid in meters). */
  add(m: THREE.Material, g: THREE.BufferGeometry, x: number, y: number, z: number, ry = 0, rx = 0, grain?: Axis, rz = 0) {
    if (g.index) { const flat = g.toNonIndexed(); g.dispose(); g = flat; }
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(1, 1, 1)));
    if (grain) this.lay(g, grain);
    (this.parts.get(m) ?? this.parts.set(m, []).get(m)!).push(g);
  }
  /** Wood UVs from where the piece is: along the grain and across it, each piece starting somewhere else on the board. */
  private lay(g: THREE.BufferGeometry, grain: Axis) {
    const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
    const k = this.count++, gi = 'xyz'.indexOf(grain);
    for (let i = 0; i < p.count; i++) {
      const c = [p.getX(i), p.getY(i), p.getZ(i)], a = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))];
      const face = a[0] > a[1] && a[0] > a[2] ? 0 : a[1] > a[2] ? 1 : 2;
      const rest = [0, 1, 2].filter((q) => q !== face);
      const along = gi !== face ? gi : rest[0], across = rest.find((q) => q !== along)!;
      uv.setXY(i, c[along] / 1.8 + k * 0.37, c[across] / 0.9 + k * 0.61);
    }
  }
  /** Box by its bottom-center. */
  box(m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, ry = 0, grain?: Axis) {
    this.add(m, new THREE.BoxGeometry(w, h, d), x, y + h / 2, z, ry, 0, grain);
  }
  /** Soft-edged box (upholstery, a table's edge) by its bottom-center. */
  soft(m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, ry = 0, r = 0.05, rx = 0, grain?: Axis) {
    this.add(m, new RoundedBoxGeometry(w, h, d, 4, Math.min(r, w / 2.2, h / 2.2, d / 2.2)), x, y + h / 2, z, ry, rx, grain);
  }
  /** Upright cylinder by its bottom-center (`r0` at the foot, `r1` at the top). */
  cyl(m: THREE.Material, r0: number, r1: number, h: number, x: number, y: number, z: number, seg = 20) {
    this.add(m, new THREE.CylinderGeometry(r1, r0, h, seg), x, y + h / 2, z);
  }
  ball(m: THREE.Material, r: number, x: number, y: number, z: number, seg = 12) {
    this.add(m, new THREE.SphereGeometry(r, seg, Math.max(6, seg - 4)), x, y, z);
  }
  flush(cast: (m: THREE.Material) => boolean = () => true) {
    for (const [m, list] of this.parts) {
      const g = mergeGeometries(list, false);
      for (const part of list) part.dispose();
      if (!g) continue;
      const mesh = new THREE.Mesh(g, m);
      mesh.receiveShadow = true;
      mesh.castShadow = cast(m);
      this.parent.add(mesh);
    }
    this.parts.clear();
  }
}

export function buildBoardroom(o: BoardroomOpts): GenericInterior {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xe8eef3);
  const colliders = new Colliders(8);
  const block = (ax: number, az: number, bx: number, bz: number, h = 1.2) =>
    colliders.add({ minX: Math.min(ax, bx), maxX: Math.max(ax, bx), minZ: Math.min(az, bz), maxZ: Math.max(az, bz), maxY: h });
  const R = rng(9);

  // ---- materials: white, light grey, near-black, and one wood
  const textures: THREE.Texture[] = [];
  const keep = <T extends THREE.Texture>(t: T) => { textures.push(t); return t; };
  const std = (color: number, roughness: number, more: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...more });
  const oakMap = keep(wood('#c8a57c', '#a88359', '#dcbf98', 5));
  const oak = std(0xffffff, 0.6, { map: oakMap }), oakTop = new THREE.MeshPhysicalMaterial({ map: oakMap, roughness: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.35 });
  const white = std(0xe5e5e4, 0.95), ceiling = std(0xe9e9e8, 0.95, { emissive: 0xffffff }), lacquer = std(0xefeeec, 0.38), ink = std(0x33332f, 0.5), lamp = std(0x33332f, 0.5), steel = std(0x3b3b37, 0.38, { metalness: 0.55 }), shade = std(0x23231f, 0.9);
  const shell = std(0x3d3d39, 0.62), wool = std(0xb5b3ad, 1), alu = std(0xd3d3cf, 0.36, { metalness: 0.5 }), clay = std(0xeceae5, 0.8), leaf = std(0x5c7a55, 0.62, { side: THREE.DoubleSide }), stem = std(0x6d7a55, 0.8);
  // The floor: poured, pale and quiet, with a soft picture of the room in it.
  const floorM = std(0xffffff, 0.55, { map: keep(speckle()) });
  if (!o.lite) { floorM.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>\n${reflectOut('0.3')}`); }; floorM.customProgramCacheKey = () => 'control-room-floor'; }
  const lampM = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const glass = new THREE.MeshBasicMaterial({ color: 0xdce8ee, transparent: true, opacity: 0.05, depthWrite: false });
  const k = new Kit(scene);

  // ---- the shell
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D).rotateX(-Math.PI / 2), floorM);
  floor.receiveShadow = true;
  scene.add(floor);
  k.add(ceiling, new THREE.PlaneGeometry(W, D).rotateX(Math.PI / 2), 0, H, 0);
  k.add(white, new THREE.PlaneGeometry(W, H), 0, H / 2, Z0);
  k.add(white, new THREE.PlaneGeometry(W, H), 0, H / 2, Z1, Math.PI);
  k.add(white, new THREE.PlaneGeometry(D, H), X0, H / 2, 0, Math.PI / 2);
  for (const [w, d, x, z] of [[W, 0.02, 0, Z0 + 0.01], [W, 0.02, 0, Z1 - 0.01], [0.02, D, X0 + 0.01, 0]]) k.box(shade, w, 0.028, d, x, 0, z);
  block(X0 - 0.6, Z0, X0 + 0.12, Z1, H); block(X1 - 0.12, Z0, X1 + 0.6, Z1, H); block(X0, Z0 - 0.6, X1, Z0 + 0.12, H); block(X0, Z1 - 0.12, X1, Z1 + 0.6, H);

  // ---- the windows: one wall of them, from the sill to over your head, in thin dark frames
  {
    const sill = 0.34, head = 3.72, from = -5.15, bays = 5, bay = 2.06, to = from + bays * bay, t = 0.3;
    k.box(white, t, sill, D, X1 + t / 2, 0, 0); k.box(white, t, H - head, D, X1 + t / 2, head, 0);
    k.box(white, t, head - sill, from - Z0, X1 + t / 2, sill, (Z0 + from) / 2); k.box(white, t, head - sill, Z1 - to, X1 + t / 2, sill, (Z1 + to) / 2);
    k.box(lacquer, t + 0.06, 0.03, to - from, X1 + t / 2 - 0.05, sill, (from + to) / 2);
    for (let i = 0; i <= bays; i++) k.box(ink, 0.09, head - sill, 0.05, X1 + 0.19, sill, from + i * bay);
    for (const y of [sill + 0.03, 2.78, head - 0.05]) k.box(ink, 0.08, 0.05, to - from, X1 + 0.19, y, (from + to) / 2);
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(to - from, head - sill).rotateY(-Math.PI / 2), glass);
    pane.position.set(X1 + 0.19, (sill + head) / 2, (from + to) / 2);
    scene.add(pane);
  }
  // Outside: the city itself where the room knows where it stands, else a sky.
  const views = new FloorViews(scene, o.view, () => new THREE.Vector3(0, 1.7, 0), null);
  const sky = views.show(0) ? null : new THREE.MeshBasicMaterial({ map: keep(canvas(8, 256, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#a9c9e8'); g.addColorStop(0.62, '#dbe8f2'); g.addColorStop(1, '#eef2f4');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
  })) });
  if (sky) { const far = new THREE.Mesh(new THREE.PlaneGeometry(90, 24), sky); far.position.set(X1 + 9, 5, 0); far.rotation.y = -Math.PI / 2; scene.add(far); }

  // ---- the doors: a pair in the same oak, with long dark handles
  {
    const w = 2.1, h = 2.6, z = Z1;
    for (const x of [-w / 2 - 0.05, w / 2 + 0.05]) k.box(ink, 0.1, h + 0.1, 0.12, x, 0, z - 0.06);
    k.box(ink, w + 0.2, 0.1, 0.12, 0, h, z - 0.06);
    for (const s of [-1, 1]) {
      k.box(oak, w / 2 - 0.012, h - 0.02, 0.05, s * w / 4, 0.01, z - 0.045, 0, 'y');
      k.box(steel, 0.03, 1.1, 0.03, s * 0.1, 0.62, z - 0.12);
      for (const y of [0.72, 1.6]) k.box(steel, 0.022, 0.022, 0.06, s * 0.1, y, z - 0.09);
    }
  }

  // ---- the board: one white sheet on the long wall
  const plane = document.createElement('canvas'), size = o.slim ? SLIM : BOARD;
  plane.width = size.w * (o.lite ? 1 : 2); plane.height = plane.width * size.h / size.w;
  const boardTex = keep(new THREE.CanvasTexture(plane));
  boardTex.colorSpace = THREE.SRGBColorSpace; boardTex.anisotropy = 16;
  const boardM = new THREE.MeshBasicMaterial({ map: boardTex });
  // On the way to the screen the picture takes the darkest tones down (post/final.ts). That is undone here beforehand, so that a dark board has its own colors too.
  boardM.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'float low = min(outgoingLight.r, min(outgoingLight.g, outgoingLight.b));\noutgoingLight += low < 0.04 ? 0.4 * sqrt(low) - low : 0.04;\n#include <opaque_fragment>'); };
  const drawBoard = () => {
    const css = getComputedStyle(document.documentElement);
    const color = Object.fromEntries(Object.entries(LIGHT).map(([name, light]) => [name, css.getPropertyValue(`--so-${name}`).trim() || light])) as BoardColors;
    paintBoard(plane.getContext('2d')!, o.businesses?.() ?? [], color, o.heading?.(), size);
    boardTex.needsUpdate = true;
  };
  {
    const w = (9.6 * size.w) / BOARD.w, h = (w * size.h) / size.w, y = o.slim ? 2.98 : 2.42;
    k.add(lacquer, new RoundedBoxGeometry(w + 0.05, h + 0.05, 0.05, 3, 0.024), 0, y, Z0 + 0.045);
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(w, h), boardM);
    sheet.position.set(0, y, Z0 + 0.0715);
    scene.add(sheet);
  }

  // ---- his desk: a ring, open at the back, white on top and oak around
  {
    const { z, in: r0, out: r1, open } = DESK, turn = Math.PI - open;
    /** A piece of a ring lying flat, `h` high, between two radii. */
    const ring = (a: number, b: number, h: number, soft: number) => {
      const s = new THREE.Shape(), from = -Math.PI / 2 - turn, to = -Math.PI / 2 + turn;
      s.absarc(0, 0, b - soft, from, to, false); s.absarc(0, 0, a + soft, to, from, true); s.closePath();
      return new THREE.ExtrudeGeometry(s, { depth: h - soft * 2, bevelEnabled: soft > 0, bevelSize: soft, bevelThickness: soft, bevelSegments: 3, curveSegments: 72 }).translate(0, 0, soft).rotateX(-Math.PI / 2);
    };
    k.add(lacquer, ring(r0, r1, 0.045, 0.012), 0, TOP - 0.045, z);
    k.add(shade, ring(r1 - 0.13, r1 - 0.1, TOP - 0.05, 0), 0, 0, z);
    k.add(lacquer, ring(r0 + 0.05, r0 + 0.07, TOP - 0.12, 0), 0, 0.07, z);
    const n = 150, r = r1 - 0.075;
    for (let i = 0; i <= n; i++) { const a = -turn + (i / n) * turn * 2; k.box(oak, 0.036, TOP - 0.13, 0.028, Math.sin(a) * r, 0.06, z + Math.cos(a) * r, a, 'y'); }
    for (const s of [-1, 1]) { const a = s * turn, m = (r0 + r1) / 2; k.box(lacquer, r1 - r0 - 0.1, TOP - 0.1, 0.03, Math.sin(a) * m, 0.05, z + Math.cos(a) * m, a - Math.PI / 2); }
    block(-r1 + 0.12, z - r1 + 0.25, r1 - 0.12, z + r1 - 0.12, 0.9);
    block(-0.7, z - r1, 0.7, z + r1, 0.9);
    k.add(wool, new THREE.CylinderGeometry(2.45, 2.45, 0.014, 96), 0, 0.007, z);
  }
  // His screens stand to both sides, out of the way between him and you, and one lies in front of him.
  const screenTex = keep(canvas(512, 320, paintScreen)), screenM = new THREE.MeshBasicMaterial({ map: screenTex });
  const screen = (x: number, y: number, z: number, yaw: number, lean: number, w: number, h: number) => {
    k.add(ink, new RoundedBoxGeometry(w, h, 0.016, 2, 0.007), x, y, z, yaw, lean);
    const m = new THREE.Vector3(0, 0, 0.0095).applyEuler(new THREE.Euler(lean, yaw, 0, 'YXZ'));
    k.add(screenM, new THREE.PlaneGeometry(w - 0.02, h - 0.02), x + m.x, y + m.y, z + m.z, yaw, lean);
  };
  for (const a of [-1.0, 1.0]) {
    const x = Math.sin(a) * 1.2, z = DESK.z + Math.cos(a) * 1.2;
    k.cyl(steel, 0.095, 0.095, 0.01, x, TOP, z, 28); k.cyl(steel, 0.011, 0.011, 0.17, x, TOP + 0.01, z, 10);
    screen(x - Math.sin(a) * 0.012, TOP + 0.31, z - Math.cos(a) * 0.012, a + Math.PI, -0.06, 0.6, 0.36);
  }
  screen(0, TOP + 0.04, DESK.z + 1.02, Math.PI, -1.2, 0.34, 0.22);
  k.box(ink, 0.2, 0.064, 0.014, 0, TOP, DESK.z + 1.1);
  k.cyl(lacquer, 0.034, 0.038, 0.085, 0.52, TOP, DESK.z + 1.04, 24);

  // ---- chairs: round and dark, a foot ring for short legs
  const chair = (x: number, z: number, yaw: number) => {
    const seat = SEAT_Y - 0.03, s = Math.sin(yaw), c = Math.cos(yaw);
    k.add(shell, new THREE.SphereGeometry(1, 28, 14).scale(0.255, 0.05, 0.25), x, seat - 0.02, z, yaw);
    const half = Math.PI * 0.53;
    k.add(shell, new THREE.TorusGeometry(0.235, 0.034, 12, 32, half * 2).rotateX(-Math.PI / 2).rotateY(Math.PI / 2 - half).scale(1, 3.1, 1), x, seat + 0.16, z, yaw);
    for (const e of [-1, 1]) k.add(shell, new THREE.SphereGeometry(0.034, 14, 10).translate(Math.sin(e * half) * 0.235, 0, -Math.cos(half) * 0.235).scale(1, 3.1, 1), x, seat + 0.16, z, yaw);
    k.cyl(steel, 0.02, 0.02, seat - 0.08, x, 0.03, z, 12); k.cyl(steel, 0.21, 0.2, 0.02, x, 0, z, 32);
    k.add(steel, new THREE.TorusGeometry(0.17, 0.009, 8, 32), x + s * 0.02, 0.22, z + c * 0.02, 0, Math.PI / 2);
    for (const a of [0, Math.PI / 2]) k.box(steel, 0.34, 0.012, 0.012, x + s * 0.02, 0.215, z + c * 0.02, yaw + a);
    block(x - 0.28, z - 0.28, x + 0.28, z + 0.28, 0.9);
  };
  const seats = [{ x: 0, z: DESK.z - 0.3, yaw: 0 }];
  chair(0, DESK.z - 0.12, 0);

  // ---- the long table: oak on two dark frames, a place for six
  {
    const { x, z, l, w } = TABLE;
    k.soft(oakTop, w, 0.04, l, x, TOP - 0.04, z, 0, 0.014, 0, 'z');
    for (const e of [-1, 1]) {
      const at = z + e * (l / 2 - 0.75);
      for (const s of [-1, 1]) k.box(steel, 0.05, TOP - 0.04, 0.05, x + s * (w / 2 - 0.14), 0, at);
      k.box(steel, w - 0.28, 0.05, 0.05, x, TOP - 0.09, at); k.box(steel, w - 0.28, 0.03, 0.05, x, 0, at);
    }
    k.box(steel, 0.05, 0.05, l - 1.5, x, TOP - 0.09, z);
    block(x - w / 2, z - l / 2, x + w / 2, z + l / 2, 0.9);
    for (const dz of [-1.95, 0, 1.95]) for (const s of [-1, 1]) {
      const cx = x + s * (w / 2 + 0.5), yaw = s < 0 ? Math.PI / 2 : -Math.PI / 2;
      chair(cx, z + dz, yaw);
      seats.push({ x: cx, z: z + dz, yaw });
      // A slim laptop at each place.
      const lx = x + s * (w / 2 - 0.3);
      k.soft(alu, 0.32, 0.012, 0.22, lx, TOP, z + dz, yaw, 0.005);
      k.box(ink, 0.28, 0.002, 0.1, lx + s * 0.03, TOP + 0.012, z + dz, yaw);
      screen(lx - s * 0.128, TOP + 0.115, z + dz, yaw + Math.PI, -0.24, 0.32, 0.21);
    }
  }

  // ---- the quiet side: oak slats, a low cabinet, something green
  {
    const from = Z0 + 0.03, to = 1.4;
    k.box(shade, 0.02, H - 0.09, to - from, X0 + 0.01, 0.07, (from + to) / 2);
    for (let z = from + 0.02; z < to; z += 0.062) k.box(oak, 0.034, H - 0.09, 0.034, X0 + 0.036, 0.07, z, 0, 'y');
    const z = -1.75, l = 3.4;
    k.box(shade, 0.34, 0.09, l - 0.12, X0 + 0.29, 0, z);
    k.soft(lacquer, 0.42, 0.56, l, X0 + 0.29, 0.09, z, 0, 0.012);
    for (let i = 1; i < 4; i++) k.box(shade, 0.004, 0.52, 0.006, X0 + 0.501, 0.11, z - l / 2 + (l / 4) * i);
    block(X0, z - l / 2, X0 + 0.52, z + l / 2, 0.7);
    plant(X0 + 0.32, 0.65, z + 1.22, 0.42);
    k.add(ink, new THREE.BoxGeometry(0.24, 0.03, 0.31), X0 + 0.3, 0.665, z - 1.0, 0.14); k.add(clay, new THREE.BoxGeometry(0.21, 0.035, 0.28), X0 + 0.3, 0.698, z - 1.0, -0.06);
  }
  plant(X0 + 0.85, 0, Z0 + 0.85, 1); plant(X1 - 0.7, 0, Z1 - 0.75, 0.9);
  /** A pot with long broad leaves on their stems. `size` 1 stands on the floor. */
  function plant(x: number, y: number, z: number, size: number) {
    const pot = 0.23 * size;
    k.add(clay, new THREE.LatheGeometry([[0, 0], [0.78, 0], [0.86, 0.06], [1, 1.5], [0.94, 1.5], [0.9, 1.36], [0, 1.36]].map(([r, h]) => new THREE.Vector2(r * pot, h * pot)), 32), x, y, z);
    k.cyl(shade, pot * 0.88, pot * 0.88, 0.004, x, y + pot * 1.37, z, 24);
    const n = 13;
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + R() * 0.4, up = (0.62 + 0.62 * ((i + 0.5) / n) + R() * 0.12) * size, out = (0.46 - 0.26 * (i / n)) * size;
      const way = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, up * 0.7, out * 0.12), new THREE.Vector3(0, up, out));
      k.add(stem, new THREE.TubeGeometry(way, 8, 0.007 * size, 5), x, y + pot * 1.3, z, a);
      const blade = new THREE.PlaneGeometry(1, 1, 4, 10), p = blade.attributes.position, long = 0.42 * size, wide = 0.2 * size;
      for (let v = 0; v < p.count; v++) {
        const t = p.getY(v) + 0.5, across = p.getX(v) * 2 * Math.sin(Math.PI * Math.min(1, t * 0.94 + 0.05)) ** 0.8;
        p.setXYZ(v, across * wide * 0.5, long * (t - 0.55 * t * t), long * t * 0.86 + 0.02 * size * across * across);
      }
      blade.computeVertexNormals();
      const tip = new THREE.Vector3(0, up, out).applyAxisAngle(new THREE.Vector3(0, 1, 0), a);
      k.add(leaf, blade, x + tip.x, y + pot * 1.3 + tip.y, z + tip.z, a, -0.15 - R() * 0.35);
    }
    if (size > 0.6) block(x - 0.3, z - 0.3, x + 0.3, z + 0.3, 1.4);
  }

  // ---- lamps: a ring over the round desk, a bar over the long table
  const RING = { y: 3.12, r: 1.2 };
  k.add(lamp, new THREE.TorusGeometry(RING.r, 0.026, 10, 96), 0, RING.y, DESK.z, 0, Math.PI / 2);
  k.add(lampM, new THREE.RingGeometry(RING.r - 0.02, RING.r + 0.02, 96, 1).rotateX(Math.PI / 2), 0, RING.y - 0.027, DESK.z);
  for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2 + 0.5; k.cyl(lamp, 0.003, 0.003, H - RING.y, Math.sin(a) * RING.r, RING.y, DESK.z + Math.cos(a) * RING.r, 5); }
  k.box(lamp, 0.05, 0.05, 4.2, TABLE.x, 2.42, TABLE.z); k.box(lampM, 0.034, 0.004, 4.16, TABLE.x, 2.417, TABLE.z);
  for (const s of [-1, 1]) k.cyl(lamp, 0.003, 0.003, H - 2.47, TABLE.x, 2.47, TABLE.z + s * 1.7, 5);

  k.flush((m) => m !== white && m !== ceiling && m !== lampM && m !== lamp && m !== screenM && m !== wool);

  // ---- light: the sky and the sun through the windows by day, the lamps after dark
  const hemi = new THREE.HemisphereLight(0xffffff, 0xefeeed, 1);
  const sun = new THREE.DirectionalLight(0xfff5e8, 1);
  sun.position.set(X1 + 9, 9.9, 4.6); sun.target.position.set(X1 - 3, 0, -0.4);
  const ringL = new THREE.SpotLight(0xfff3e4, 1, 9, 1.2, 0.9, 1.4);
  ringL.position.set(0, RING.y - 0.05, DESK.z); ringL.target.position.set(0, 0, DESK.z);
  const fills = [[0, RING.y - 0.5, DESK.z + 0.2, 1], [TABLE.x, 2.2, TABLE.z - 1.3, 0.62], [TABLE.x, 2.2, TABLE.z + 1.3, 0.62], [-4.6, 2.6, 0.6, 0.55]].map(([x, y, z, share]) => {
    const L = new THREE.PointLight(0xfff0de, 1, 11, 1.5);
    L.position.set(x, y, z);
    return { L, share };
  });
  for (const [L, reach] of [[sun, 9], [ringL, 0]] as const) {
    L.castShadow = !o.lite;
    L.shadow.mapSize.set(2048, 2048); L.shadow.bias = -0.0004; L.shadow.normalBias = 0.03; L.shadow.radius = reach ? 3 : 14;
    if (L instanceof THREE.DirectionalLight) Object.assign(L.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 34 });
  }
  scene.add(hemi, sun, sun.target, ringL, ringL.target, ...fills.map((f) => f.L));

  // Reflections: a white room, bright on the side of the windows.
  let env: THREE.WebGLRenderTarget | null = null;
  if (o.pmrem) {
    const room = new THREE.Scene(), basic = (r: number, g: number, b: number, side: THREE.Side = THREE.FrontSide) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), side });
    const box = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), basic(0.71, 0.71, 0.705, THREE.BackSide)), open = new THREE.Mesh(new THREE.PlaneGeometry(D - 1.2, 3), basic(3.2, 3.4, 3.7));
    box.position.y = H / 2; open.position.set(X1 - 0.05, 1.9, 0); open.rotation.y = -Math.PI / 2;
    const lamp = new THREE.Mesh(new THREE.TorusGeometry(RING.r, 0.05, 6, 48).rotateX(Math.PI / 2), basic(4, 3.8, 3.5));
    lamp.position.set(0, RING.y, DESK.z);
    room.add(box, open, lamp);
    env = o.pmrem.fromScene(room, 0.03, 0.1, 40);
    scene.environment = env.texture;
    for (const m of [box, open, lamp]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
  }
  let dark = -1;
  const lightUp = (night: number) => {
    if (Math.abs(night - dark) < 0.01) return;
    dark = night;
    const day = 1 - night, own = env ? 1 : 2.1;
    hemi.intensity = lerp(1, 0.24, night) * own; hemi.color.setHex(0xffffff).lerp(COOL, night);
    sun.intensity = 2.9 * day; sun.visible = day > 0.02;
    ringL.intensity = 15 * night; ringL.visible = night > 0.02;
    for (const { L, share } of fills) { L.intensity = 10 * share * night; L.visible = night > 0.02; }
    scene.environmentIntensity = lerp(0.62, 0.15, night);
    // (What the floor throws back up at it.)
    ceiling.emissiveIntensity = 0.17 * day;
    lampM.color.setScalar(lerp(1.15, 2.6, night));
    boardM.color.setScalar(lerp(1.16, 0.8, night)); screenM.color.setScalar(lerp(1, 0.75, night));
    sky?.color.setRGB(lerp(1.2, 0.03, night), lerp(1.2, 0.045, night), lerp(1.2, 0.1, night));
  };
  lightUp(o.night?.() ?? 0);
  drawBoard();
  // The letters may still be on their way, and the page can be made dark while you are in here.
  let gone = false;
  void document.fonts?.load('500 30px Geist').then(() => { if (!gone) drawBoard(); }, () => {});
  const unprefs = onPrefs(drawBoard);

  // ---- who is in
  /** What stands beside the button of whoever sits there: of the operator how it all stands, right now. */
  const about = (person: ReturnType<BoardroomOpts['people']>[number]) => (person.label ? person.task ?? '' : person.name);
  const people = new Map<string, { npc: Bot; inter: RoomInteraction; now(): ReturnType<BoardroomOpts['people']>[number] | undefined; greeted: boolean }>();
  let signature = '\u0000', tick = 0;
  const clearPeople = () => { for (const { npc } of people.values()) npc.dispose(); people.clear(); };
  function sync() {
    const all = o.people().slice(0, seats.length);
    const next = all.map((person) => person.id).join(',');
    if (next === signature) return;
    signature = next;
    clearPeople();
    all.forEach((person, i) => {
      const seat = seats[i];
      const npc = makeBot({ accent: person.accent ?? botAccent(person.name), seed: person.seed, name: person.name, look: person.lead ? 'operator' : undefined });
      npc.seated = true;
      npc.root.position.set(seat.x + Math.sin(seat.yaw) * 0.3, SEAT_Y, seat.z + Math.cos(seat.yaw) * 0.3);
      npc.root.rotation.y = seat.yaw;
      if (person.lead) npc.root.scale.setScalar(1.12);
      scene.add(npc.root);
      const at = new THREE.Vector3(seat.x, 0, seat.z);
      people.set(person.id, { npc, greeted: false, now: () => o.people().find((p) => p.id === person.id), inter: {
        id: `room-agent:${person.id}`, position: at, radius: person.lead ? 4.6 : 2.6, weight: person.lead ? 0.4 : 0.55,
        label: person.label ?? 'See this work', sub: about(person), action: person.action,
      } });
    });
    api.onInteractionsChanged?.();
  }
  const say = () => { for (const person of people.values()) { const now = person.now(); person.inter.sub = now ? about(now) : ''; } };

  const door: RoomInteraction = { id: 'boardroom:door', position: new THREE.Vector3(0, 0, Z1 - 0.9), radius: 1.9, label: 'Go outside', sub: 'Back to the street', action: () => api.onExit?.('door', 0) };
  const world: PlayerWorld = { colliders, groundY: () => 0, support: () => 0, canFly: false, bounds: { minX: X0 + 0.3, maxX: X1 - 0.3, minZ: Z0 + 0.3, maxZ: Z1 - 0.3 } };
  const api: GenericInterior = {
    scene, world,
    spawn: o.arrive === 'desk' ? new THREE.Vector3(0, 0, DESK.z + 3.5) : new THREE.Vector3(0, 0, Z1 - 1.4),
    spawnFacing: Math.PI,
    // (Straight ahead: the board on the wall stands upright.)
    spawnPitch: 0.02,
    floor: 0, floors: 1, kind: 'office', title: o.title ?? 'The Control Room',
    onExit: null, onInteractionsChanged: null,
    interactions: () => [door, ...Array.from(people.values(), (person) => person.inter)],
    occupantSpots: () => Array.from(people, ([id, person]) => ({ id, position: person.inter.position })),
    redraw() { drawBoard(); say(); },
    update(dt, p) {
      o.glow?.(lerp(0.05, 0.22, dark));
      for (const { npc } of people.values()) npc.update(dt);
      if ((tick -= dt) > 0) return;
      tick = 0.5;
      lightUp(o.night?.() ?? 0);
      sync();
      say();
      for (const person of people.values()) {
        const now = person.now();
        const resting = !!now?.resting, waiting = !!now?.waiting, spoken = !!now?.talking || !!now?.listening;
        person.npc.typing = !waiting && !now?.queued && !resting && !spoken;
        // (Hands in his lap while he has nothing to do: held up they would hide his microphone.)
        person.npc.passenger = !!now?.lead && !person.npc.typing;
        person.npc.signal = resting || now?.queued ? 'off' : waiting ? 'wait' : 'work';
        person.npc.talking = !!now?.talking;
        person.npc.listening = !!now?.listening;
        person.npc.thinking = !!now?.thinking;
        const near = person.npc.root.position.distanceTo(p.position) < 8;
        person.npc.gaze = (resting || waiting || spoken) && near ? p.position : null;
        if (near && resting && !person.greeted) { person.greeted = true; person.npc.wave(1.8); }
      }
    },
    dispose() {
      gone = true;
      unprefs();
      clearPeople();
      views.dispose();
      scene.traverse((node) => {
        const mesh = node as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
      });
      for (const t of textures) t.dispose();
      env?.dispose();
      scene.traverse((node) => { if ((node as THREE.Light).isLight) (node as THREE.Light).dispose(); });
      colliders.clear();
    },
  };
  sync();
  return api;
}
