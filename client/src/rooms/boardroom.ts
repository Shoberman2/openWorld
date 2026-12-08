// The Chairman's boardroom: the one room in the city that is drawn by hand. Walnut paneling, a mahogany desk
// with the Chairman behind it in a tufted leather chair, a long board table for whoever else works in the
// building, and no light but candles: a chandelier over the table, candelabra on it, a pair of sticks on the
// desk and sconces along the walls. Every flame flickers and moves the shadows a little.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Colliders, type PlayerWorld } from '../player.ts';
import { botAccent, makeBot, type Bot } from '../city/bot.ts';
import type { GenericInterior, RoomInteraction, RoomOccupant } from './index.ts';

export interface BoardroomOpts {
  /** Who is in: the Chairman first (he takes the desk), then whoever else works in the building (they take the table). */
  people(): RoomOccupant[];
  /** Where you come in: through the door at the far end, or already standing before the desk (a visit). */
  arrive?: 'door' | 'desk';
  pmrem?: THREE.PMREMGenerator;
  /** Cheaper light (VR): no shadows. */
  lite?: boolean;
  /** How much the bright things glow while you are in here (the renderer's bloom), set every frame. */
  glow?(strength: number): void;
  title?: string;
}

const W = 11, D = 17, H = 4.2;
const X0 = -W / 2, X1 = W / 2, Z0 = -D / 2, Z1 = D / 2;
/** The desk, the chair behind it, and the board table. */
const DESK_Z = -5.5, CHAIR_Z = -6.85, TABLE_Z = 1.0, TABLE_L = 6.2, TABLE_W = 1.5, TOP = 0.78;
const SEAT_Y = 0.59;

type Axis = 'x' | 'y' | 'z';
const rng = (seed: number) => { let s = seed >>> 0 || 1; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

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

/** Dark oak boards for the floor (2.4 m of it), laid staggered. */
function boards() {
  return canvas(1024, 1024, (x, S) => {
    const R = rng(77);
    const rows = 12, rh = S / rows;
    for (let r = 0; r < rows; r++) {
      const cuts: number[] = [];
      for (let px = R() * 300; px < S; px += 320 + R() * 420) cuts.push(px);
      cuts.forEach((from, i) => {
        const to = i + 1 < cuts.length ? cuts[i + 1] : cuts[0] + S, tone = 0.8 + R() * 0.32;
        for (const off of [0, -S]) {
          x.fillStyle = `rgb(${Math.round(70 * tone)},${Math.round(49 * tone)},${Math.round(32 * tone)})`;
          x.fillRect(from + off, r * rh, to - from, rh);
          x.fillStyle = 'rgba(12,7,4,0.75)';
          x.fillRect(from + off, r * rh, 2, rh);
        }
        const R2 = rng(r * 131 + i * 17 + 5);
        for (let g = 0; g < 9; g++) {
          x.strokeStyle = `rgba(20,11,6,${0.12 + R2() * 0.2})`; x.lineWidth = 0.8 + R2() * 1.4;
          const y = r * rh + 4 + R2() * (rh - 8);
          for (const off of [0, -S]) { x.beginPath(); x.moveTo(from + off, y); x.bezierCurveTo(from + off + (to - from) * 0.3, y + (R2() - 0.5) * 9, from + off + (to - from) * 0.7, y + (R2() - 0.5) * 9, to + off, y + (R2() - 0.5) * 5); x.stroke(); }
        }
      });
      x.fillStyle = 'rgba(10,6,3,0.8)';
      x.fillRect(0, r * rh, S, 2);
    }
  }, [W / 2.4, D / 2.4]);
}

/** A hand-knotted rug: a deep red field of small flowers, a medallion in the middle, a navy border edged in gold. */
function rug() {
  return canvas(768, 1536, (x, w, h) => {
    const R = rng(41);
    const red = '#34121a', navy = '#131b30', gold = '#8a7040', cream = '#a99d82';
    x.fillStyle = navy; x.fillRect(0, 0, w, h);
    const band = (inset: number, color: string, width: number) => { x.strokeStyle = color; x.lineWidth = width; x.strokeRect(inset, inset, w - inset * 2, h - inset * 2); };
    band(14, gold, 5); band(84, gold, 5); band(96, cream, 2);
    // The border: a running row of diamonds.
    const diamond = (cx: number, cy: number, r: number, fill: string) => { x.fillStyle = fill; x.beginPath(); x.moveTo(cx, cy - r); x.lineTo(cx + r, cy); x.lineTo(cx, cy + r); x.lineTo(cx - r, cy); x.closePath(); x.fill(); };
    for (let px = 49; px < w - 30; px += 46) for (const py of [49, h - 49]) { diamond(px, py, 17, red); diamond(px, py, 8, gold); }
    for (let py = 95; py < h - 80; py += 46) for (const px of [49, w - 49]) { diamond(px, py, 17, red); diamond(px, py, 8, gold); }
    x.fillStyle = red; x.fillRect(104, 104, w - 208, h - 208);
    // The field: small four-petaled flowers on a half-drop.
    for (let r = 0, py = 150; py < h - 130; py += 44, r++) for (let px = 150 + (r % 2) * 30; px < w - 130; px += 60) {
      x.globalAlpha = 0.5; x.fillStyle = r % 3 ? gold : cream;
      for (const [dx, dy] of [[0, -7], [7, 0], [0, 7], [-7, 0]]) { x.beginPath(); x.arc(px + dx, py + dy, 4.2, 0, 6.28); x.fill(); }
      x.globalAlpha = 0.8; x.fillStyle = navy; x.beginPath(); x.arc(px, py, 2.6, 0, 6.28); x.fill();
    }
    x.globalAlpha = 1;
    // The medallion, and a smaller one toward each end.
    const medal = (cy: number, s: number) => {
      diamond(w / 2, cy, 190 * s, navy); diamond(w / 2, cy, 172 * s, gold); diamond(w / 2, cy, 164 * s, navy);
      diamond(w / 2, cy, 120 * s, red); diamond(w / 2, cy, 70 * s, cream); diamond(w / 2, cy, 56 * s, navy); diamond(w / 2, cy, 22 * s, gold);
    };
    medal(h / 2, 1); medal(h * 0.2, 0.55); medal(h * 0.8, 0.55);
    // Wool: a fine speckle over everything.
    for (let i = 0; i < 60000; i++) { x.fillStyle = R() < 0.5 ? 'rgba(0,0,0,0.16)' : 'rgba(255,235,200,0.05)'; x.fillRect(R() * w, R() * h, 2, 2); }
  });
}

/** Deep-buttoned leather: the diamonds, the folds between the buttons, and the buttons. */
function tufted(color: [number, number, number]) {
  const [r, g, b] = color;
  return canvas(512, 512, (x, S) => {
    x.fillStyle = `rgb(${r},${g},${b})`; x.fillRect(0, 0, S, S);
    const n = 4, step = S / n;
    // Each diamond swells toward its middle.
    for (let i = -1; i <= n; i++) for (let j = -1; j <= n * 2; j++) {
      const cx = (i + (j % 2 ? 0.5 : 0)) * step + step / 2, cy = (j * step) / 2;
      const glow = x.createRadialGradient(cx - step * 0.08, cy - step * 0.1, 2, cx, cy, step * 0.5);
      glow.addColorStop(0, 'rgba(255,214,170,0.20)'); glow.addColorStop(0.6, 'rgba(255,214,170,0.04)'); glow.addColorStop(1, 'rgba(0,0,0,0.30)');
      x.fillStyle = glow; x.fillRect(cx - step / 2, cy - step / 2, step, step);
    }
    // The folds run from button to button.
    for (const dir of [1, -1]) for (let k = -n * 2; k <= n * 2; k++) {
      for (const [width, alpha] of [[16, 0.2], [7, 0.34], [2.4, 0.7]] as const) {
        x.strokeStyle = `rgba(8,3,1,${alpha})`; x.lineWidth = width;
        x.beginPath(); x.moveTo(k * step, 0); x.lineTo(k * step + dir * S / 2, S); x.stroke();
      }
    }
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n * 2; j++) {
      const cx = (i + (j % 2 ? 0.5 : 0)) * step, cy = (j * step) / 2;
      x.fillStyle = 'rgba(6,2,1,0.75)'; x.beginPath(); x.arc(cx, cy, 13, 0, 6.28); x.fill();
      x.fillStyle = `rgb(${Math.round(r * 0.8)},${Math.round(g * 0.8)},${Math.round(b * 0.8)})`; x.beginPath(); x.arc(cx, cy, 8, 0, 6.28); x.fill();
      x.fillStyle = 'rgba(255,220,180,0.4)'; x.beginPath(); x.arc(cx - 2.5, cy - 2.5, 2.6, 0, 6.28); x.fill();
    }
  });
}

/** Wallpaper above the paneling: a dark green damask, the figure only a shade lighter than the ground. */
function damask() {
  return canvas(256, 384, (x, w, h) => {
    x.fillStyle = '#0e2620'; x.fillRect(0, 0, w, h);
    const figure = (cx: number, cy: number) => {
      x.fillStyle = '#163a30';
      x.beginPath(); x.moveTo(cx, cy - 70); x.bezierCurveTo(cx + 62, cy - 30, cx + 40, cy + 34, cx, cy + 70); x.bezierCurveTo(cx - 40, cy + 34, cx - 62, cy - 30, cx, cy - 70); x.fill();
      x.fillStyle = '#0e2620';
      x.beginPath(); x.ellipse(cx, cy - 8, 14, 30, 0, 0, 6.28); x.fill();
      x.fillStyle = '#1d4a3c';
      x.beginPath(); x.arc(cx, cy - 8, 6, 0, 6.28); x.fill();
      for (const s of [-1, 1]) { x.beginPath(); x.ellipse(cx + s * 34, cy + 62, 10, 22, s * 0.6, 0, 6.28); x.fill(); }
    };
    for (const [cx, cy] of [[w / 2, h / 4], [0, h * 0.75], [w, h * 0.75], [w / 2, h * 1.25], [w / 2, -h / 4]]) figure(cx, cy);
  }, [1, 1]);
}

/** An oil landscape at dusk, under old varnish. */
function landscape(seed: number) {
  return canvas(640, 400, (x, w, h) => {
    const R = rng(seed);
    const sky = x.createLinearGradient(0, 0, 0, h * 0.62);
    sky.addColorStop(0, '#1b2a36'); sky.addColorStop(0.55, '#5f6a5c'); sky.addColorStop(1, '#d09a55');
    x.fillStyle = sky; x.fillRect(0, 0, w, h);
    const sx = w * (0.25 + R() * 0.5), sun = x.createRadialGradient(sx, h * 0.58, 4, sx, h * 0.58, 190);
    sun.addColorStop(0, 'rgba(255,226,160,0.95)'); sun.addColorStop(0.25, 'rgba(240,170,90,0.45)'); sun.addColorStop(1, 'rgba(240,170,90,0)');
    x.fillStyle = sun; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 9; i++) { x.fillStyle = `rgba(30,36,44,${0.12 + R() * 0.2})`; x.beginPath(); x.ellipse(R() * w, h * (0.1 + R() * 0.3), 60 + R() * 120, 8 + R() * 16, 0, 0, 6.28); x.fill(); }
    const hills = ['#4c4a36', '#33351f', '#1f2414', '#12160c'];
    hills.forEach((color, k) => {
      const y0 = h * (0.56 + k * 0.1);
      x.fillStyle = color; x.beginPath(); x.moveTo(0, h); x.lineTo(0, y0);
      for (let px = 0; px <= w; px += 40) x.lineTo(px, y0 + Math.sin(px * 0.012 * (k + 1) + R() * 6) * (26 - k * 4) + (R() - 0.5) * 10);
      x.lineTo(w, h); x.closePath(); x.fill();
    });
    x.fillStyle = 'rgba(214,170,110,0.5)'; x.beginPath(); x.moveTo(sx - 30, h * 0.74); x.bezierCurveTo(sx + 40, h * 0.8, sx - 60, h * 0.9, sx + 20, h); x.lineTo(sx - 70, h); x.bezierCurveTo(sx - 130, h * 0.9, sx - 20, h * 0.82, sx - 50, h * 0.74); x.fill();
    x.fillStyle = 'rgba(60,34,10,0.3)'; x.fillRect(0, 0, w, h);
    const edge = x.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, w * 0.7);
    edge.addColorStop(0, 'rgba(0,0,0,0)'); edge.addColorStop(1, 'rgba(0,0,0,0.55)');
    x.fillStyle = edge; x.fillRect(0, 0, w, h);
  });
}

/** A book's cover: cloth or leather with gilt bands across the spine. */
function cover(color: string, gilt: boolean) {
  return canvas(32, 128, (x, w, h) => {
    x.fillStyle = color; x.fillRect(0, 0, w, h);
    if (gilt) { x.fillStyle = '#b89448'; for (const y of [14, 20, 96, 102]) x.fillRect(0, y, w, 2.5); x.fillRect(8, 40, 16, 9); }
    x.fillStyle = 'rgba(0,0,0,0.25)'; x.fillRect(0, 0, 3, h); x.fillRect(w - 3, 0, 3, h);
  });
}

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
  scene.background = new THREE.Color(0x060403);
  scene.fog = new THREE.FogExp2(0x0a0604, 0.012);
  const colliders = new Colliders(8);
  const block = (ax: number, az: number, bx: number, bz: number, h = 1.2) =>
    colliders.add({ minX: Math.min(ax, bx), maxX: Math.max(ax, bx), minZ: Math.min(az, bz), maxZ: Math.max(az, bz), maxY: h });
  const R = rng(9);

  // ---- materials
  const textures: THREE.Texture[] = [];
  const keep = <T extends THREE.Texture>(t: T) => { textures.push(t); return t; };
  const mahoganyMap = keep(wood('#4b2b19', '#22110a', '#6e4326', 3));
  const walnutMap = keep(wood('#3b2a1f', '#1c120c', '#52392a', 5));
  /** Polished mahogany: the desk and the table, lacquered until the candles show in them. */
  const mahogany = new THREE.MeshPhysicalMaterial({ map: mahoganyMap, roughness: 0.34, clearcoat: 0.85, clearcoatRoughness: 0.1 });
  const walnut = new THREE.MeshStandardMaterial({ map: walnutMap, roughness: 0.52 });
  const walnutDark = new THREE.MeshStandardMaterial({ map: walnutMap, color: 0xb9a79b, roughness: 0.6 });
  const floorM = new THREE.MeshStandardMaterial({ map: keep(boards()), roughness: 0.32 });
  const rugM = new THREE.MeshStandardMaterial({ map: keep(rug()), roughness: 1 });
  const LEATHER: [number, number, number] = [74, 34, 20];
  const leather = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(`rgb(${LEATHER.join(',')})`), roughness: 0.46, clearcoat: 0.35, clearcoatRoughness: 0.4 });
  const tuft = new THREE.MeshPhysicalMaterial({ map: keep(tufted(LEATHER)), roughness: 0.44, clearcoat: 0.35, clearcoatRoughness: 0.4 });
  const greenLeather = new THREE.MeshStandardMaterial({ color: 0x1c3a2c, roughness: 0.55 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xc9a253, roughness: 0.24, metalness: 1 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x1a1612, roughness: 0.5, metalness: 0.7 });
  const paper = new THREE.MeshStandardMaterial({ map: keep(damask()), roughness: 0.95 });
  const plaster = new THREE.MeshStandardMaterial({ color: 0x2c211a, roughness: 1 });
  const wax = new THREE.MeshStandardMaterial({ color: 0xf0e2c2, roughness: 0.55, emissive: 0xff9440, emissiveIntensity: 0.22 });
  const pages = new THREE.MeshStandardMaterial({ color: 0xd9cba6, roughness: 0.9 });
  const screen = new THREE.MeshBasicMaterial({ color: 0x1b2a3a });
  const bookMats = [['#5a1a16', true], ['#17324a', true], ['#1e3a28', true], ['#3a2a1a', false], ['#6a5632', true], ['#2a1c2e', false], ['#11161c', true]]
    .map(([color, gilt]) => new THREE.MeshStandardMaterial({ map: keep(cover(color as string, gilt as boolean)), roughness: 0.7 }));

  const k = new Kit(scene);

  // ---- the shell: boards underfoot, a rug down the middle of them, a coffered ceiling
  k.add(floorM, new THREE.PlaneGeometry(W, D).rotateX(-Math.PI / 2), 0, 0, 0);
  k.add(rugM, new THREE.PlaneGeometry(6.4, 13.4).rotateX(-Math.PI / 2), 0, 0.012, -0.9);
  k.add(plaster, new THREE.PlaneGeometry(W, D).rotateX(Math.PI / 2), 0, H, 0);
  for (let i = 0; i <= 5; i++) k.box(walnutDark, W, 0.22, 0.24, 0, H - 0.22, Z0 + (D / 5) * i, 0, 'x');
  for (const x of [X0, -1.85, 1.85, X1]) k.box(walnutDark, 0.24, 0.2, D, x, H - 0.2, 0, 0, 'z');

  // ---- walls: raised panels to shoulder height, damask above, a crown under the ceiling
  interface Wall { ax: number; az: number; tx: number; tz: number; nx: number; nz: number; len: number }
  const wall = (ax: number, az: number, bx: number, bz: number, nx: number, nz: number): Wall => {
    const len = Math.hypot(bx - ax, bz - az);
    return { ax, az, tx: (bx - ax) / len, tz: (bz - az) / len, nx, nz, len };
  };
  /** A piece standing against a wall: `s` along it, `w` wide, from height `y`, `d` proud of it. */
  const on = (wl: Wall, m: THREE.Material, s: number, w: number, y: number, h: number, d: number, grain: 'along' | 'up' | null = 'along', out = 0) => {
    const cx = wl.ax + wl.tx * s + wl.nx * (out + d / 2), cz = wl.az + wl.tz * s + wl.nz * (out + d / 2);
    const axis: Axis | undefined = grain === 'up' ? 'y' : grain === 'along' ? (Math.abs(wl.tx) > 0.5 ? 'x' : 'z') : undefined;
    k.box(m, w, h, d, cx, y, cz, Math.atan2(-wl.tz, wl.tx), axis);
  };
  const PANEL_TOP = 1.5;
  const dress = (wl: Wall, gaps: [number, number][] = []) => {
    const runs: [number, number][] = [];
    let from = 0;
    for (const [a, b] of [...gaps].sort((p, q) => p[0] - q[0])) { if (a > from) runs.push([from, a]); from = b; }
    if (from < wl.len) runs.push([from, wl.len]);
    for (const [a, b] of runs) {
      const len = b - a, mid = (a + b) / 2;
      on(wl, walnut, mid, len, 0, PANEL_TOP, 0.03, 'up');
      on(wl, walnutDark, mid, len, 0, 0.2, 0.06);
      on(wl, walnutDark, mid, len, PANEL_TOP - 0.1, 0.1, 0.055);
      on(wl, walnutDark, mid, len, PANEL_TOP, 0.05, 0.1);
      const n = Math.max(1, Math.round(len / 1.2)), step = len / n;
      for (let i = 0; i <= n; i++) on(wl, walnutDark, a + i * step, 0.12, 0.2, PANEL_TOP - 0.3, 0.05, 'up');
      for (let i = 0; i < n; i++) {
        const c = a + (i + 0.5) * step;
        on(wl, walnut, c, step - 0.34, 0.34, PANEL_TOP - 0.58, 0.05, 'up');
        on(wl, walnutDark, c, step - 0.26, 0.3, 0.035, 0.045); on(wl, walnutDark, c, step - 0.26, PANEL_TOP - 0.235, 0.035, 0.045);
      }
    }
    // Above the paneling, the whole length of the wall (a door stands in front of it).
    const tall = H - 0.25 - PANEL_TOP, g = new THREE.PlaneGeometry(wl.len, tall);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * wl.len) / 0.9, (uv.getY(i) * tall) / 1.35);
    k.add(paper, g, wl.ax + wl.tx * wl.len / 2 + wl.nx * 0.012, PANEL_TOP + 0.05 + tall / 2, wl.az + wl.tz * wl.len / 2 + wl.nz * 0.012, Math.atan2(wl.nx, wl.nz));
    on(wl, walnutDark, wl.len / 2, wl.len, H - 0.36, 0.16, 0.13);
    on(wl, walnutDark, wl.len / 2, wl.len, H - 0.42, 0.06, 0.07);
  };
  const north = wall(X0, Z0, X1, Z0, 0, 1), south = wall(X1, Z1, X0, Z1, 0, -1), west = wall(X0, Z1, X0, Z0, 1, 0), east = wall(X1, Z0, X1, Z1, -1, 0);
  const DOOR_W = 2.1;
  dress(north); dress(west); dress(east); dress(south, [[W / 2 - DOOR_W / 2 - 0.14, W / 2 + DOOR_W / 2 + 0.14]]);
  // Plain wall behind everything (the paneling has gaps at the door), and what keeps you in.
  for (const wl of [north, south, west, east]) {
    const g = new THREE.PlaneGeometry(wl.len, H);
    k.add(plaster, g, wl.ax + wl.tx * wl.len / 2, H / 2, wl.az + wl.tz * wl.len / 2, Math.atan2(wl.nx, wl.nz));
  }
  block(X0 - 0.6, Z0, X0 + 0.12, Z1, H); block(X1 - 0.12, Z0, X1 + 0.6, Z1, H); block(X0, Z0 - 0.6, X1, Z0 + 0.12, H); block(X0, Z1 - 0.12, X1, Z1 + 0.6, H);

  // ---- the doors: a pair, paneled, with brass knobs
  {
    const s0 = W / 2;
    on(south, walnutDark, s0 - DOOR_W / 2 - 0.07, 0.14, 0, 2.72, 0.12, 'up'); on(south, walnutDark, s0 + DOOR_W / 2 + 0.07, 0.14, 0, 2.72, 0.12, 'up');
    on(south, walnutDark, s0, DOOR_W + 0.28, 2.6, 0.16, 0.14);
    for (const side of [-1, 1]) {
      const c = s0 + side * DOOR_W / 4;
      on(south, walnut, c, DOOR_W / 2 - 0.02, 0, 2.6, 0.06, 'up');
      for (const [y, h] of [[0.2, 0.75], [1.1, 0.75], [2.0, 0.42]]) on(south, walnutDark, c, DOOR_W / 2 - 0.3, y, h, 0.025, 'up', 0.06);
      k.ball(brass, 0.035, south.ax + south.tx * (s0 + side * 0.09) + south.nx * 0.12, 1.05, south.az + south.nz * 0.12, 16);
    }
  }

  // ---- candles: wax, a flame, and the glow around it. Every flame flickers on its own.
  const flameGeo = new THREE.LatheGeometry([[0, 0], [0.0075, 0.004], [0.0105, 0.014], [0.0085, 0.028], [0.004, 0.043], [0, 0.054]].map(([x, y]) => new THREE.Vector2(x, y)), 10);
  const flameMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.0, 2.0, 0.9) });
  const haloTex = keep(canvas(128, 128, (x) => {
    const g = x.createRadialGradient(64, 64, 2, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,206,140,0.85)'); g.addColorStop(0.18, 'rgba(255,176,100,0.26)'); g.addColorStop(0.5, 'rgba(255,150,70,0.05)'); g.addColorStop(1, 'rgba(255,140,60,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  }));
  const haloMat = new THREE.SpriteMaterial({ map: haloTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.6 });
  const flames: { mesh: THREE.Mesh; halo: THREE.Sprite; phase: number; size: number }[] = [];
  const candle = (x: number, y: number, z: number, h = 0.2, r = 0.012) => {
    k.cyl(wax, r, r * 0.92, h, x, y, z, 12);
    const mesh = new THREE.Mesh(flameGeo, flameMat);
    mesh.position.set(x, y + h + 0.004, z);
    const halo = new THREE.Sprite(haloMat);
    halo.position.set(x, y + h + 0.03, z);
    scene.add(mesh, halo);
    flames.push({ mesh, halo, phase: R() * 100, size: 0.9 + R() * 0.25 });
  };
  /** A brass candlestick: a foot, a turned stem and a cup. */
  const stick = (x: number, y: number, z: number, h = 0.3) => {
    k.cyl(brass, 0.062, 0.05, 0.016, x, y, z); k.cyl(brass, 0.04, 0.016, 0.03, x, y + 0.016, z);
    k.cyl(brass, 0.011, 0.011, h - 0.07, x, y + 0.046, z, 10);
    k.ball(brass, 0.022, x, y + h * 0.42, z); k.ball(brass, 0.017, x, y + h * 0.7, z);
    k.cyl(brass, 0.014, 0.026, 0.026, x, y + h - 0.026, z);
    candle(x, y + h - 0.004, z, 0.22);
  };
  /** Three candles on arms from one stem. */
  const candelabra = (x: number, y: number, z: number, across: Axis) => {
    k.cyl(brass, 0.085, 0.07, 0.018, x, y, z); k.cyl(brass, 0.05, 0.018, 0.04, x, y + 0.018, z);
    k.cyl(brass, 0.013, 0.013, 0.36, x, y + 0.05, z, 10);
    k.ball(brass, 0.028, x, y + 0.2, z); k.ball(brass, 0.02, x, y + 0.32, z);
    const reach = 0.17, yArm = y + 0.3;
    // The arms: half a ring hanging between the two outer cups.
    k.add(brass, new THREE.TorusGeometry(reach, 0.008, 8, 24, Math.PI), x, yArm + reach * 0.55, z, across === 'x' ? 0 : Math.PI / 2, 0, undefined, Math.PI);
    for (const s of [-1, 0, 1]) {
      const cx = x + (across === 'x' ? s * reach : 0), cz = z + (across === 'z' ? s * reach : 0), cy = s ? yArm + reach * 0.55 : y + 0.41;
      k.cyl(brass, 0.014, 0.027, 0.026, cx, cy, cz);
      candle(cx, cy + 0.022, cz, s ? 0.17 : 0.2);
    }
  };
  /** Two candles on a brass plate on the wall, and the pool of light they throw on it. */
  const poolTex = keep(canvas(128, 128, (x) => {
    const g = x.createRadialGradient(64, 78, 4, 64, 70, 62);
    g.addColorStop(0, 'rgba(255,186,120,0.42)'); g.addColorStop(0.3, 'rgba(255,170,100,0.16)'); g.addColorStop(0.7, 'rgba(255,160,90,0.03)'); g.addColorStop(1, 'rgba(255,150,80,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  }));
  const poolMat = new THREE.MeshBasicMaterial({ map: poolTex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.3 });
  const pools: THREE.Mesh[] = [];
  const sconce = (wl: Wall, s: number, y = 2.15, out = 0.035) => {
    const px = wl.ax + wl.tx * s, pz = wl.az + wl.tz * s;
    on(wl, brass, s, 0.1, y - 0.14, 0.3, 0.018, null, out);
    for (const side of [-1, 1]) {
      const cx = px + wl.tx * side * 0.1 + wl.nx * (out + 0.13), cz = pz + wl.tz * side * 0.1 + wl.nz * (out + 0.13);
      k.add(brass, new THREE.CylinderGeometry(0.007, 0.007, 0.13, 8), px + wl.tx * side * 0.1 + wl.nx * (out + 0.07), y - 0.02, pz + wl.tz * side * 0.1 + wl.nz * (out + 0.07), Math.atan2(wl.nx, wl.nz), Math.PI / 2);
      k.cyl(brass, 0.013, 0.025, 0.024, cx, y - 0.02, cz);
      candle(cx, y, cz, 0.15);
    }
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7), poolMat);
    pool.position.set(px + wl.nx * (out + 0.02), y + 0.25, pz + wl.nz * (out + 0.02));
    pool.rotation.y = Math.atan2(wl.nx, wl.nz);
    scene.add(pool);
    pools.push(pool);
  };

  // ---- behind the desk: two walls of books, and between them a landscape lit from both sides
  const SHELF_D = 0.36;
  for (const side of [-1, 1]) {
    const c = side * 3.45, wide = 3.3, x0 = c - wide / 2;
    k.box(walnutDark, wide + 0.16, 0.24, SHELF_D + 0.06, c, 0, Z0 + (SHELF_D + 0.06) / 2 + 0.03, 0, 'x');
    k.box(walnutDark, wide + 0.2, 0.2, SHELF_D + 0.1, c, 3.5, Z0 + (SHELF_D + 0.1) / 2 + 0.03, 0, 'x');
    k.box(walnut, wide, 3.3, 0.03, c, 0.22, Z0 + 0.05, 0, 'y');
    for (const x of [x0, c, x0 + wide]) k.box(walnutDark, 0.08, 3.28, SHELF_D, x, 0.22, Z0 + SHELF_D / 2 + 0.03, 0, 'y');
    for (let row = 0; row < 8; row++) {
      const y = 0.24 + row * 0.41;
      k.box(walnutDark, wide, 0.035, SHELF_D, c, y, Z0 + SHELF_D / 2 + 0.03, 0, 'x');
      if (row === 7) break;
      for (const bay of [0, 1]) {
        let x = x0 + bay * (wide / 2) + 0.06;
        const end = x0 + (bay + 1) * (wide / 2) - 0.06;
        while (x < end - 0.03) {
          const w = 0.026 + R() * 0.038, h = 0.24 + R() * 0.12, lean = R() < 0.05;
          if (R() < 0.07) { x += 0.1 + R() * 0.2; continue; }
          if (x + w > end) break;
          const g = new THREE.BoxGeometry(w, h, 0.22 + R() * 0.05);
          k.add(bookMats[Math.floor(R() * bookMats.length)], g, x + w / 2, y + 0.035 + h / 2, Z0 + 0.2, 0, 0, undefined, lean ? 0.12 : 0);
          x += w + (lean ? 0.03 : 0.002);
        }
      }
    }
    block(c - wide / 2 - 0.1, Z0, c + wide / 2 + 0.1, Z0 + SHELF_D + 0.1, H);
  }
  const hang = (wl: Wall, s: number, y: number, w: number, h: number, seed: number) => {
    const art = new THREE.MeshStandardMaterial({ map: keep(landscape(seed)), roughness: 0.5 });
    const cx = wl.ax + wl.tx * s, cz = wl.az + wl.tz * s;
    k.add(art, new THREE.PlaneGeometry(w, h), cx + wl.nx * 0.075, y, cz + wl.nz * 0.075, Math.atan2(wl.nx, wl.nz));
    on(wl, brass, s, w + 0.2, y - h / 2 - 0.1, 0.1, 0.05, null, 0.03); on(wl, brass, s, w + 0.2, y + h / 2, 0.1, 0.05, null, 0.03);
    on(wl, brass, s - w / 2 - 0.05, 0.1, y - h / 2, h, 0.05, null, 0.03); on(wl, brass, s + w / 2 + 0.05, 0.1, y - h / 2, h, 0.05, null, 0.03);
  };
  hang(north, W / 2, 2.72, 1.9, 1.15, 21);
  sconce(north, W / 2 - 1.38, 2.5); sconce(north, W / 2 + 1.38, 2.5);
  for (const wl of [west, east]) {
    const s = (z: number) => (wl === west ? Z1 - z : z - Z0);
    for (const z of [-4.9, 0.4, 5.7]) sconce(wl, s(z));
    hang(wl, s(-2.25), 2.5, 1.7, 1.06, wl === west ? 33 : 47);
    hang(wl, s(3.05), 2.5, 1.7, 1.06, wl === west ? 58 : 64);
  }
  sconce(south, W / 2 - 2.5); sconce(south, W / 2 + 2.5);

  // ---- the chairman's desk: mahogany, a pedestal at each end, a leather top, his title in brass
  {
    const z = DESK_Z, w = 3.0, d = 1.3;
    k.soft(mahogany, w, 0.075, d, 0, TOP - 0.075, z, 0, 0.022, 0, 'x');
    k.box(mahogany, w - 0.14, 0.05, d - 0.14, 0, TOP - 0.125, z, 0, 'x');
    for (const side of [-1, 1]) {
      const cx = side * 1.03;
      k.box(mahogany, 0.86, 0.09, d - 0.12, cx, 0, z, 0, 'x');
      k.box(mahogany, 0.8, TOP - 0.215, d - 0.18, cx, 0.09, z, 0, 'y');
      // The face you see from the door: two raised panels in a frame.
      for (const [y, h] of [[0.16, 0.2], [0.42, 0.2]]) { k.box(mahogany, 0.62, h, 0.025, cx, y, z + (d - 0.18) / 2 + 0.012, 0, 'x'); k.box(brass, 0.1, 0.012, 0.012, cx, y + h / 2, z + (d - 0.18) / 2 + 0.03); }
      // And the drawers on his side.
      for (const [y, h] of [[0.14, 0.24], [0.41, 0.13], [0.56, 0.08]]) { k.box(mahogany, 0.66, h, 0.02, cx, y, z - (d - 0.18) / 2 - 0.01, 0, 'x'); k.ball(brass, 0.014, cx, y + h / 2, z - (d - 0.18) / 2 - 0.028); }
      for (const cz of [z - d / 2 + 0.1, z + d / 2 - 0.1]) k.cyl(mahogany, 0.035, 0.035, TOP - 0.215, cx + side * 0.41, 0.09, cz, 12);
    }
    k.box(mahogany, 1.22, 0.5, 0.03, 0, 0.16, z + 0.42, 0, 'x');
    k.box(mahogany, 0.9, 0.3, 0.02, 0, 0.26, z + 0.44, 0, 'x');
    block(-w / 2, z - d / 2, w / 2, z + d / 2, 0.9);
    // On it.
    k.box(greenLeather, 1.5, 0.006, 0.74, 0, TOP, z - 0.12);
    for (const [bw, bd, bx, bz] of [[1.5, 0.012, 0, -0.12 + 0.37], [1.5, 0.012, 0, -0.12 - 0.37], [0.012, 0.74, 0.75, -0.12], [0.012, 0.74, -0.75, -0.12]]) k.box(brass, bw, 0.007, bd, bx, TOP, z + bz);
    k.box(iron, 0.46, 0.016, 0.15, 0, TOP + 0.006, z - 0.38);
    stick(-1.2, TOP, z + 0.28, 0.32); stick(1.2, TOP, z + 0.28, 0.32);
    // A few books, a brass inkstand, and a screen turned his way at one end.
    k.add(bookMats[0], new THREE.BoxGeometry(0.2, 0.045, 0.28), -0.98, TOP + 0.0225, z - 0.2, 0.2);
    k.add(bookMats[2], new THREE.BoxGeometry(0.18, 0.04, 0.26), -0.99, TOP + 0.065, z - 0.2, -0.1);
    k.box(pages, 0.19, 0.03, 0.26, -0.985, TOP + 0.006, z - 0.2, 0.2);
    k.box(brass, 0.2, 0.014, 0.1, 0.5, TOP, z + 0.22); k.cyl(brass, 0.022, 0.018, 0.035, 0.45, TOP + 0.014, z + 0.22, 12); k.cyl(iron, 0.004, 0.003, 0.15, 0.56, TOP + 0.014, z + 0.22, 6);
    const turn = 0.8;
    k.add(iron, new THREE.BoxGeometry(0.22, 0.012, 0.16), 0.98, TOP + 0.006, z - 0.1, turn);
    k.add(iron, new THREE.BoxGeometry(0.035, 0.14, 0.03), 0.98, TOP + 0.08, z - 0.1, turn);
    k.add(iron, new THREE.BoxGeometry(0.62, 0.38, 0.022), 0.98, TOP + 0.33, z - 0.1, turn);
    k.add(screen, new THREE.PlaneGeometry(0.58, 0.34), 0.98 - Math.sin(turn) * 0.012, TOP + 0.33, z - 0.1 - Math.cos(turn) * 0.012, turn + Math.PI);
    // His title.
    const plate = new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.9, map: keep(canvas(512, 96, (x, cw, ch) => {
      x.fillStyle = '#d2ab5c'; x.fillRect(0, 0, cw, ch);
      x.strokeStyle = '#8a6a2c'; x.lineWidth = 4; x.strokeRect(8, 8, cw - 16, ch - 16);
      x.fillStyle = '#231609';
      x.font = '600 48px Geist, "Helvetica Neue", Arial, sans-serif';
      x.textAlign = 'center'; x.textBaseline = 'middle';
      (x as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = '11px';
      x.fillText('CHAIRMAN', cw / 2 + 5, ch / 2 + 3);
    })) });
    k.box(mahogany, 0.7, 0.022, 0.085, 0, TOP, z + 0.5, 0, 'x');
    k.add(brass, new THREE.BoxGeometry(0.66, 0.11, 0.02), 0, TOP + 0.075, z + 0.495, 0, -0.2);
    k.add(plate, new THREE.PlaneGeometry(0.64, 0.1), 0, TOP + 0.077, z + 0.507, 0, -0.2);
  }

  // ---- leather chairs: deep-buttoned backs, rolled arms, brass nails
  const nails: THREE.Matrix4[] = [];
  const chair = (x: number, z: number, yaw: number, big: boolean) => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const P = (lx: number, lz: number): [number, number] => [x + lx * c + lz * s, z - lx * s + lz * c];
    const w = big ? 0.74 : 0.58, d = big ? 0.68 : 0.56, backH = big ? 1.22 : 0.62, legH = big ? 0.18 : 0.3;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const [lx, lz] = P(sx * (w / 2 - 0.06), sz * (d / 2 - 0.06));
      k.cyl(walnutDark, 0.02, 0.032, legH, lx, 0, lz, 10);
      if (big) k.ball(brass, 0.026, lx, 0.026, lz);
    }
    k.box(walnutDark, w - 0.04, 0.05, d - 0.04, x, legH, z, yaw, 'x');
    k.soft(leather, w, SEAT_Y - 0.09 - legH - 0.05, d, x, legH + 0.05, z, yaw, 0.06);
    const seatTop = SEAT_Y - 0.09;
    // The back leans a little; its face is the buttoned leather.
    const [bx, bz] = P(0, -d / 2 + 0.04);
    k.add(tuft, new RoundedBoxGeometry(w + 0.02, backH, 0.17, 4, 0.06), bx, seatTop - 0.06 + backH / 2, bz, yaw, -0.08);
    if (big) {
      const [rx, rz] = P(0, -d / 2 - 0.03);
      k.add(leather, new THREE.CylinderGeometry(0.1, 0.1, w + 0.06, 18).rotateZ(Math.PI / 2), rx, seatTop + backH - 0.1, rz, yaw);
    }
    for (const side of [-1, 1]) {
      const [ax, az] = P(side * (w / 2 + 0.02), 0.02);
      const armH = big ? 0.3 : 0.2, armL = d - 0.06;
      k.soft(leather, 0.14, armH, armL, ax, seatTop - 0.04, az, yaw, 0.05);
      k.add(leather, new THREE.CylinderGeometry(0.085, 0.085, armL, 16).rotateX(Math.PI / 2), ax, seatTop - 0.04 + armH, az, yaw);
      // Nails round the front of each arm.
      const [fx, fz] = P(side * (w / 2 + 0.02), 0.02 + armL / 2 + 0.004);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2, ox = Math.cos(a) * 0.066, oy = Math.sin(a) * 0.066;
        nails.push(new THREE.Matrix4().makeTranslation(fx + ox * c, seatTop - 0.04 + armH + oy, fz - ox * s));
      }
      // And down the front of it.
      for (let i = 0; i < (big ? 6 : 4); i++) for (const edge of [-1, 1]) nails.push(new THREE.Matrix4().makeTranslation(fx + edge * 0.06 * c, seatTop - 0.02 + (i / (big ? 6 : 4)) * (armH - 0.04), fz - edge * 0.06 * s));
    }
    block(x - w / 2 - 0.05, z - d / 2 - 0.05, x + w / 2 + 0.05, z + d / 2 + 0.05, 0.9);
  };
  chair(0, CHAIR_Z, 0, true);

  // ---- the board table: one long polished top on two pedestals, six chairs, candles down the middle
  {
    k.soft(mahogany, TABLE_W, 0.07, TABLE_L, 0, TOP - 0.07, TABLE_Z, 0, 0.022, 0, 'z');
    k.box(mahogany, TABLE_W - 0.2, 0.06, TABLE_L - 0.3, 0, TOP - 0.13, TABLE_Z, 0, 'z');
    for (const end of [-1, 1]) {
      const z = TABLE_Z + end * (TABLE_L / 2 - 1.25);
      k.box(mahogany, 0.9, 0.08, 1.1, 0, 0, z, 0, 'z');
      k.box(mahogany, 0.5, TOP - 0.21, 0.7, 0, 0.08, z, 0, 'y');
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.cyl(mahogany, 0.04, 0.04, TOP - 0.21, sx * 0.27, 0.08, z + sz * 0.37, 12);
    }
    block(-TABLE_W / 2, TABLE_Z - TABLE_L / 2, TABLE_W / 2, TABLE_Z + TABLE_L / 2, 0.9);
    candelabra(0, TOP, TABLE_Z - 1.55, 'x'); candelabra(0, TOP, TABLE_Z + 1.55, 'x');
  }
  const places: { x: number; z: number; yaw: number }[] = [];
  for (const zz of [-1.95, 0, 1.95]) for (const side of [-1, 1]) {
    const x = side * (TABLE_W / 2 + 0.5), z = TABLE_Z + zz, yaw = side < 0 ? Math.PI / 2 : -Math.PI / 2;
    chair(x, z, yaw, false);
    places.push({ x, z, yaw });
    // A leather blotter at each place.
    k.box(greenLeather, 0.4, 0.006, 0.56, side * (TABLE_W / 2 - 0.3), TOP, z);
  }

  // ---- the chandelier: a brass ring of candles on four chains
  {
    const y = 3.02, r = 0.78, z = TABLE_Z;
    k.add(brass, new THREE.TorusGeometry(r, 0.018, 10, 48), 0, y, z, 0, Math.PI / 2);
    k.add(brass, new THREE.TorusGeometry(0.16, 0.012, 8, 24), 0, y + 0.02, z, 0, Math.PI / 2);
    k.cyl(brass, 0.03, 0.05, 0.08, 0, y - 0.04, z); k.ball(brass, 0.045, 0, y - 0.07, z);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      k.add(brass, new THREE.CylinderGeometry(0.006, 0.006, r - 0.16, 6).rotateZ(Math.PI / 2), Math.cos(a) * (r + 0.16) / 2, y, z + Math.sin(a) * (r + 0.16) / 2, -a);
      const lean = Math.atan2(r * 0.7, H - y);
      k.add(iron, new THREE.CylinderGeometry(0.005, 0.005, Math.hypot(r * 0.7, H - y), 6), Math.cos(a) * r * 0.65, (y + H) / 2, z + Math.sin(a) * r * 0.65, -a, 0, undefined, lean);
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2, cx = Math.cos(a) * r, cz = z + Math.sin(a) * r;
      k.cyl(brass, 0.016, 0.032, 0.03, cx, y + 0.015, cz);
      candle(cx, y + 0.04, cz, 0.15);
    }
    k.cyl(brass, 0.09, 0.07, 0.04, 0, H - 0.26, z);
  }

  k.flush((m) => m !== paper && m !== plaster && m !== rugM && m !== floorM && m !== screen);
  const nailMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0085, 8, 6), brass, nails.length);
  nails.forEach((m, i) => nailMesh.setMatrixAt(i, m));
  scene.add(nailMesh);

  // ---- light: nothing but the candles (and the faintest fill, so the corners are not black)
  scene.add(new THREE.HemisphereLight(0x8d7f78, 0x17110e, 0.3));
  const lights: { L: THREE.PointLight; base: number; at: THREE.Vector3; phase: number }[] = [];
  const glowAt = (x: number, y: number, z: number, intensity: number, reach: number, shadow = false) => {
    const L = new THREE.PointLight(0xffbe84, intensity, reach, 1.7);
    L.position.set(x, y, z);
    if (shadow && !o.lite) { L.castShadow = true; L.shadow.mapSize.set(512, 512); L.shadow.bias = -0.003; L.shadow.normalBias = 0.03; L.shadow.radius = 5; L.shadow.camera.near = 0.08; L.shadow.camera.far = reach; }
    scene.add(L);
    lights.push({ L, base: intensity, at: L.position.clone(), phase: R() * 100 });
  };
  glowAt(0, 3.3, TABLE_Z, 15, 15, true);
  glowAt(0, TOP + 0.62, TABLE_Z - 1.55, 2.6, 6); glowAt(0, TOP + 0.62, TABLE_Z + 1.55, 2.6, 6);
  glowAt(-1.2, TOP + 0.6, DESK_Z + 0.3, 3.0, 8, true); glowAt(1.2, TOP + 0.6, DESK_Z + 0.3, 3.0, 8);
  glowAt(X0 + 0.5, 2.35, 0.4, 2.6, 8); glowAt(X1 - 0.5, 2.35, 0.4, 2.6, 8);
  glowAt(0, 2.7, Z0 + 0.7, 2.8, 7);

  // Reflections: the polished wood and the brass see a dark room with a warm light where each cluster of candles is.
  let env: THREE.WebGLRenderTarget | null = null;
  if (o.pmrem) {
    const dark = new THREE.Scene();
    dark.background = new THREE.Color(0x0b0705);
    const spark = new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 4.2, 2.2) });
    const dot = new THREE.SphereGeometry(0.16, 12, 8);
    for (const { at } of lights) { const m = new THREE.Mesh(dot, spark); m.position.copy(at); dark.add(m); }
    const shell = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), new THREE.MeshBasicMaterial({ color: 0x1c110a, side: THREE.BackSide }));
    shell.position.y = H / 2;
    dark.add(shell);
    env = o.pmrem.fromScene(dark, 0.02, 0.1, 40);
    scene.environment = env.texture;
    scene.environmentIntensity = 0.6;
    dot.dispose(); spark.dispose(); shell.geometry.dispose(); (shell.material as THREE.Material).dispose();
  }

  // ---- who is in
  const seats = [{ x: 0, z: CHAIR_Z, yaw: 0 }, ...places];
  const people = new Map<string, { npc: Bot; inter: RoomInteraction; now(): RoomOccupant | undefined; greeted: boolean }>();
  let signature = '\u0000', tick = 0, clock = 0;
  const clearPeople = () => { for (const { npc } of people.values()) npc.dispose(); people.clear(); };
  function sync() {
    const all = o.people().slice(0, seats.length);
    const next = all.map((person) => person.id).join(',');
    if (next === signature) return;
    signature = next;
    clearPeople();
    all.forEach((person, i) => {
      const seat = seats[i];
      const npc = makeBot({ accent: person.accent ?? botAccent(person.name), seed: person.seed, name: person.name });
      npc.seated = true;
      npc.root.position.set(seat.x + Math.sin(seat.yaw) * 0.3, SEAT_Y, seat.z + Math.cos(seat.yaw) * 0.3);
      npc.root.rotation.y = seat.yaw;
      if (person.lead) npc.root.scale.setScalar(1.12);
      scene.add(npc.root);
      const at = new THREE.Vector3(seat.x, 0, seat.z);
      people.set(person.id, { npc, greeted: false, now: () => o.people().find((p) => p.id === person.id), inter: {
        id: `room-agent:${person.id}`, position: at, radius: person.lead ? 4.6 : 2.6, weight: person.lead ? 0.4 : 0.55,
        label: person.label ?? 'Open this chat', sub: person.label ? person.task ?? '' : person.name, action: person.action,
      } });
    });
    api.onInteractionsChanged?.();
  }

  const door: RoomInteraction = { id: 'boardroom:door', position: new THREE.Vector3(0, 0, Z1 - 0.9), radius: 1.9, label: 'Go outside', sub: 'Back to the street', action: () => api.onExit?.('door', 0) };
  const world: PlayerWorld = { colliders, groundY: () => 0, support: () => 0, canFly: false, bounds: { minX: X0 + 0.3, maxX: X1 - 0.3, minZ: Z0 + 0.3, maxZ: Z1 - 0.3 } };
  const api: GenericInterior = {
    scene, world,
    spawn: o.arrive === 'desk' ? new THREE.Vector3(0, 0, DESK_Z + 2.9) : new THREE.Vector3(0, 0, Z1 - 1.4),
    spawnFacing: Math.PI,
    floor: 0, floors: 1, kind: 'office', title: o.title ?? 'The Boardroom',
    onExit: null, onInteractionsChanged: null,
    interactions: () => [door, ...Array.from(people.values(), (person) => person.inter)],
    occupantSpots: () => Array.from(people, ([id, person]) => ({ id, position: person.inter.position })),
    update(dt, p) {
      clock += dt;
      o.glow?.(0.3);
      // Flames lean and stretch, each to its own time; the lights they stand for breathe with them and wander a hair, so the shadows move.
      for (const f of flames) {
        const t = clock * 9 + f.phase, n = Math.sin(t) * 0.5 + Math.sin(t * 2.3 + 1.7) * 0.3 + Math.sin(t * 5.1 + 0.4) * 0.2;
        f.mesh.scale.set(f.size * (1 - n * 0.06), f.size * (1 + n * 0.16), f.size * (1 - n * 0.06));
        f.mesh.rotation.z = Math.sin(t * 0.7) * 0.1; f.mesh.rotation.x = Math.sin(t * 0.53 + 2) * 0.08;
        f.halo.scale.setScalar(0.24 * f.size * (1 + n * 0.1));
      }
      for (const l of lights) {
        const t = clock * 7 + l.phase, n = Math.sin(t) * 0.45 + Math.sin(t * 2.7 + 1.1) * 0.35 + Math.sin(t * 6.3) * 0.2;
        l.L.intensity = l.base * (1 + n * 0.09);
        l.L.position.set(l.at.x + Math.sin(t * 1.3) * 0.012, l.at.y + n * 0.008, l.at.z + Math.cos(t * 1.1) * 0.012);
      }
      for (const { npc } of people.values()) npc.update(dt);
      if ((tick -= dt) > 0) return;
      tick = 0.5;
      sync();
      for (const person of people.values()) {
        const now = person.now();
        const resting = !!now?.resting, waiting = !!now?.waiting, spoken = !!now?.talking || !!now?.listening;
        person.npc.typing = !waiting && !resting && !spoken;
        person.npc.signal = resting ? 'off' : waiting ? 'wait' : 'work';
        person.npc.talking = !!now?.talking;
        person.npc.listening = !!now?.listening;
        const near = person.npc.root.position.distanceTo(p.position) < 8;
        person.npc.gaze = (resting || waiting || spoken) && near ? p.position : null;
        if (near && resting && !person.greeted) { person.greeted = true; person.npc.wave(1.8); }
      }
    },
    dispose() {
      clearPeople();
      scene.traverse((node) => {
        const mesh = node as THREE.Mesh;
        if (!mesh.isMesh && !(node as THREE.Sprite).isSprite) return;
        mesh.geometry?.dispose();
        for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) m?.dispose();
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
