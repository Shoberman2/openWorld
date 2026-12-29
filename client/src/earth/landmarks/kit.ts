// Building blocks for the hand-built landmarks: painted facade textures (one canvas per style, tiled
// in meters), extruded tiers with meter UVs, and materials whose windows light up at night.
import { neutral } from '../shade.ts';
import * as THREE from 'three';

/** A solid piece of a landmark for collisions: model-local footprint ring (x,z pairs) from y0 to y1. */
export interface Solid { ring: number[]; y0: number; y1: number }

export interface Built {
  group: THREE.Group;
  solids: Solid[];
  /** Children only worth drawing up close (statues, lions, trim). */
  detail: THREE.Object3D[];
  /** Asked once it stands in the city, for what follows the ground: how high that is at a spot of its own frame, and how far above it one stands there (0: nothing is laid there). */
  settle?: (ground: (x: number, z: number) => number, paving: (x: number, z: number) => number) => void;
}

export function built(): Built {
  return { group: new THREE.Group(), solids: [], detail: [] };
}

// ------------------------------------------------------------------ facade textures

type Painter = (g: CanvasRenderingContext2D, W: number, H: number, lit: boolean) => void;
export interface FacadeStyle {
  /** Meters one texture tile covers (across, up). */
  tile: [number, number];
  px: [number, number];
  paint: Painter;
  rough: number;
  metal: number;
  /** Night window glow color. */
  glow?: number;
}

const rand = (s: number) => { const x = Math.sin(s * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

/** Rows of windows in a grid: piers `pw` wide, spandrels `sh` tall (fractions of a cell). */
function windows(g: CanvasRenderingContext2D, W: number, H: number, cols: number, rows: number, pw: number, sh: number, glass: string, lit: boolean, litShare = 0.35, frame?: string) {
  const cw = W / cols, ch = H / rows;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x = c * cw + cw * pw / 2, y = r * ch + ch * sh, w = cw * (1 - pw), h = ch * (1 - sh);
    if (lit) {
      const on = rand(r * 31 + c * 7) < litShare;
      g.fillStyle = on ? `hsl(${36 + rand(r + c * 3) * 14}, 90%, ${55 + rand(c + r * 5) * 20}%)` : '#000';
    } else {
      g.fillStyle = glass;
    }
    g.fillRect(x, y, w, h);
    if (!lit) {
      // A little sky in the top of each pane, and the frame.
      const grd = g.createLinearGradient(0, y, 0, y + h);
      grd.addColorStop(0, 'rgba(190,210,235,0.35)'); grd.addColorStop(0.5, 'rgba(0,0,0,0)');
      g.fillStyle = grd; g.fillRect(x, y, w, h);
      if (frame) { g.strokeStyle = frame; g.lineWidth = Math.max(1, cw * 0.04); g.strokeRect(x, y, w, h); }
    }
  }
}

export const STYLES: Record<string, FacadeStyle> = {
  // One WTC: prismatic glass with fine mullions.
  blueGlass: {
    tile: [3.0, 4.1], px: [64, 128], rough: 0.08, metal: 0.9, glow: 0xdfe8ff,
    paint(g, W, H, lit) {
      if (lit) { g.fillStyle = '#000'; g.fillRect(0, 0, W, H); if (rand(W) > 0) { g.fillStyle = 'rgba(210,225,255,0.28)'; g.fillRect(2, 2, W - 4, H * 0.7); } return; }
      const grd = g.createLinearGradient(0, 0, W, H); grd.addColorStop(0, '#8fb2d6'); grd.addColorStop(1, '#5e7fa6');
      g.fillStyle = grd; g.fillRect(0, 0, W, H);
      g.fillStyle = '#c8d3dd'; g.fillRect(0, 0, 3, H); g.fillRect(0, H * 0.78, W, 4);
    },
  },
  // Hudson Yards, 111 West 57th: paler glass, a line at every floor, some windows lit.
  paleGlass: {
    tile: [9, 8.4], px: [192, 192], rough: 0.16, metal: 0.6, glow: 0xfff0d8,
    paint(g, W, H, lit) {
      const w = W / 6, h = H / 2;
      g.fillStyle = lit ? '#000' : '#a9b6c0'; g.fillRect(0, 0, W, H);
      for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) {
        if (lit) { if (rand(i * 7.1 + j * 3.3) < 0.3) { g.fillStyle = 'rgba(255,236,205,0.6)'; g.fillRect(i * w + 2, j * h + 10, w - 3, h - 14); } continue; }
        g.fillStyle = rand(i * 3.7 + j * 9.1) < 0.5 ? '#93a3b0' : '#9dacb7'; g.fillRect(i * w + 2, j * h + 10, w - 3, h - 14);
      }
      if (!lit) { g.fillStyle = '#d5dade'; for (let j = 0; j < 2; j++) g.fillRect(0, j * h, W, 4); }
    },
  },
  // 111 West 57th, east and west: cream terracotta piers from the ground to the top, narrow windows and bronze between them.
  terraPiers: {
    tile: [3.6, 4.6], px: [96, 128], rough: 0.7, metal: 0, glow: 0xffe0b0,
    paint(g, W, H, lit) {
      g.fillStyle = lit ? '#000' : '#ddd5c6'; g.fillRect(0, 0, W, H);
      for (const x of [0.14, 0.64]) {
        g.fillStyle = lit ? '#000' : '#8b7355'; g.fillRect(x * W, 0, W * 0.22, H);
        if (!lit) g.fillStyle = '#56606a'; else if (x < 0.5) g.fillStyle = 'rgba(255,225,180,0.35)';
        g.fillRect(x * W + 3, H * 0.12, W * 0.22 - 6, H * 0.76);
      }
    },
  },
  // 432 Park Avenue: four by four windows, each lit or dark by itself.
  ex432: {
    tile: [19, 18.9], px: [256, 256], rough: 0.7, metal: 0, glow: 0xfff0d8,
    paint(g, W, H, lit) {
      if (!lit) { g.fillStyle = '#c9c6bf'; g.fillRect(0, 0, W, H); } else { g.fillStyle = '#000'; g.fillRect(0, 0, W, H); }
      windows(g, W, H, 4, 4, 0.34, 0.36, '#3d4a59', lit, 0.3);
    },
  },
  // Beaux-Arts stone: rusticated courses with tall arched windows (Grand Central, the Library).
  beaux: {
    tile: [7, 9], px: [128, 160], rough: 0.85, metal: 0, glow: 0xffd49a,
    paint(g, W, H, lit) {
      if (!lit) {
        g.fillStyle = '#ddd3c0'; g.fillRect(0, 0, W, H);
        g.strokeStyle = 'rgba(120,105,85,0.25)'; g.lineWidth = 1;
        for (let y = 0; y < H; y += 12) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
        g.fillStyle = '#cbbfa8'; g.fillRect(0, 0, W * 0.14, H); g.fillRect(W * 0.86, 0, W * 0.14, H);
      } else { g.fillStyle = '#000'; g.fillRect(0, 0, W, H); }
      const x = W * 0.28, w = W * 0.44, y = H * 0.22, h = H * 0.62;
      g.fillStyle = lit ? 'rgba(255,200,130,0.85)' : '#3b4350';
      g.beginPath(); g.moveTo(x, y + h); g.lineTo(x, y + w / 2); g.arc(x + w / 2, y + w / 2, w / 2, Math.PI, 0); g.lineTo(x + w, y + h); g.closePath(); g.fill();
      if (!lit) { g.strokeStyle = '#efe7d6'; g.lineWidth = 3; g.stroke(); }
    },
  },
  // The Dakota: buff brick with sandstone trim.
  brick: {
    tile: [3.6, 3.6], px: [128, 128], rough: 0.9, metal: 0, glow: 0xffc985,
    paint(g, W, H, lit) {
      if (!lit) {
        g.fillStyle = '#c9a77c'; g.fillRect(0, 0, W, H);
        g.fillStyle = 'rgba(90,60,30,0.18)'; for (let y = 0; y < H; y += 5) g.fillRect(0, y, W, 1);
        g.fillStyle = '#ddc9a8'; g.fillRect(0, H * 0.78, W, H * 0.08); g.fillRect(W * 0.26, H * 0.16, W * 0.48, H * 0.06);
      } else { g.fillStyle = '#000'; g.fillRect(0, 0, W, H); }
      windows(g, W, H, 1, 1, 0.5, 0.36, '#2f3540', lit, 0.45);
    },
  },
  // Steel lattice of the East River bridges (alpha-tested).
  lattice: {
    tile: [6, 6], px: [128, 128], rough: 0.6, metal: 0.35,
    paint(g, W, H, lit) {
      g.clearRect(0, 0, W, H);
      if (lit) return;
      g.strokeStyle = '#fff'; g.lineWidth = 9;
      g.strokeRect(4, 4, W - 8, H - 8);
      g.lineWidth = 6;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(W, H); g.moveTo(W, 0); g.lineTo(0, H); g.stroke();
    },
  },
};

const texCache = new Map<string, { map: THREE.CanvasTexture; lit: THREE.CanvasTexture | null }>();
function styleTextures(key: string) {
  let t = texCache.get(key);
  if (t) return t;
  const st = STYLES[key];
  const make = (lit: boolean) => {
    const c = document.createElement('canvas');
    [c.width, c.height] = st.px;
    st.paint(c.getContext('2d')!, c.width, c.height, lit);
    const tx = new THREE.CanvasTexture(c);
    tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
    tx.colorSpace = THREE.SRGBColorSpace;
    tx.anisotropy = 8;
    return tx;
  };
  t = { map: make(false), lit: st.glow ? make(true) : null };
  texCache.set(key, t);
  return t;
}

/** Materials whose emissive follows the night (the layer sets `night` every frame). */
export const nightMats: THREE.MeshStandardMaterial[] = [];
const matCache = new Map<string, THREE.MeshStandardMaterial>();

export function facadeMat(key: string): THREE.MeshStandardMaterial {
  let m = matCache.get(key);
  if (m) return m;
  const st = STYLES[key], t = styleTextures(key);
  m = new THREE.MeshStandardMaterial({
    map: t.map, roughness: st.rough, metalness: st.metal,
    emissive: new THREE.Color(st.glow ?? 0), emissiveMap: t.lit, emissiveIntensity: 0,
    transparent: false, alphaTest: key === 'lattice' ? 0.5 : 0, side: key === 'lattice' ? THREE.DoubleSide : THREE.FrontSide,
  });
  if (st.glow) { m.userData.glow = 1.6; nightMats.push(m); }
  matCache.set(key, m);
  return m;
}

/** Plain materials, cached by key. */
export function solidMat(key: string, color: number, rough = 0.7, metal = 0, emissive = 0, emissiveIntensity = 0) {
  let m = matCache.get(key);
  if (m) return m;
  m = neutral(new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, emissive, emissiveIntensity }));
  matCache.set(key, m);
  return m;
}

/** A lit element that only glows at night (crown lights, clock faces, torch). */
export function glowMat(key: string, color: number, dayIntensity = 0, nightIntensity = 3) {
  let m = matCache.get(key);
  if (m) return m;
  m = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.5, emissive: color, emissiveIntensity: dayIntensity });
  m.userData.glow = nightIntensity; m.userData.day = dayIntensity;
  nightMats.push(m);
  matCache.set(key, m);
  return m;
}

// ------------------------------------------------------------------ geometry

/**
 * A vertical prism over a closed ring (x,z pairs, either winding) from y0 to y1, walls UV'd in
 * tiles of the given style (so windows stay the same size on every tier), with a flat cap on top.
 */
export function prism(ring: number[], y0: number, y1: number, tile: [number, number] = [1, 1], cap = true, holes: number[][] = []): THREE.BufferGeometry {
  const pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [];
  const ccw = area(ring) > 0; // counter-clockwise in x/z (y up, viewed from above with z south)
  const wall = (r: number[], outward: boolean) => {
    const n = r.length / 2;
    let u = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const ax = r[i * 2], az = r[i * 2 + 1], bx = r[j * 2], bz = r[j * 2 + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 1e-4) continue;
      // Outward normal for a ring with area() > 0 is (dz, -dx).
      let nx = (bz - az) / len, nz = -(bx - ax) / len;
      const flip = (area(r) > 0) !== outward;
      if (flip) { nx = -nx; nz = -nz; }
      const b = pos.length / 3;
      const u0 = u / tile[0], u1 = (u + len) / tile[0], v0 = y0 / tile[1], v1 = y1 / tile[1];
      pos.push(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y1, az);
      for (let k = 0; k < 4; k++) nrm.push(nx, 0, nz);
      uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
      if (!flip) idx.push(b, b + 2, b + 1, b, b + 3, b + 2); else idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      u += len;
    }
  };
  wall(ring, true);
  for (const h of holes) wall(h, false);
  if (cap) {
    const shape = new THREE.Shape();
    const pts = (r: number[]) => { const out: THREE.Vector2[] = []; for (let i = 0; i < r.length; i += 2) out.push(new THREE.Vector2(r[i], r[i + 1])); return out; };
    const outer = pts(ring);
    shape.setFromPoints(outer);
    for (const h of holes) shape.holes.push(new THREE.Path(pts(h)));
    const tris = THREE.ShapeUtils.triangulateShape(outer, holes.map(pts));
    const all = [...outer, ...holes.flatMap(pts)];
    const b = pos.length / 3;
    for (const p of all) { pos.push(p.x, y1, p.y); nrm.push(0, 1, 0); uv.push(p.x / 8, p.y / 8); }
    for (const t of tris) {
      // Make the cap face up.
      const [a, c, d] = t;
      const ax = all[a].x, az = all[a].y, cx = all[c].x, cz = all[c].y, dx = all[d].x, dz = all[d].y;
      const ny = (dx - ax) * (cz - az) - (cx - ax) * (dz - az);
      if (ny > 0) idx.push(b + a, b + c, b + d); else idx.push(b + a, b + d, b + c);
    }
  }
  void ccw;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

export function area(r: number[]) {
  let a = 0;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) a += (r[j] - r[i]) * (r[j + 1] + r[i + 1]);
  return a / 2;
}

/** Axis-aligned rectangle ring centered on (cx, cz). */
export function rect(w: number, d: number, cx = 0, cz = 0) {
  return [cx - w / 2, cz - d / 2, cx + w / 2, cz - d / 2, cx + w / 2, cz + d / 2, cx - w / 2, cz + d / 2];
}

/** Rectangle with the corners cut back by `c` (an octagon when c is big). */
export function chamfer(w: number, d: number, c: number) {
  const x = w / 2, z = d / 2;
  return [-x + c, -z, x - c, -z, x, -z + c, x, z - c, x - c, z, -x + c, z, -x, z - c, -x, -z + c];
}

/** Regular polygon ring. */
export function ngon(n: number, r: number, rot = 0, cx = 0, cz = 0) {
  const out: number[] = [];
  for (let i = 0; i < n; i++) { const a = rot + (i / n) * Math.PI * 2; out.push(cx + Math.cos(a) * r, cz + Math.sin(a) * r); }
  return out;
}

/** Ring offset outward by d (simple miter, fine for convex-ish rings). */
export function offsetRing(r: number[], d: number) {
  const n = r.length / 2, out: number[] = [];
  const s = area(r) > 0 ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const p = (i + n - 1) % n, q = (i + 1) % n;
    const ax = r[i * 2] - r[p * 2], az = r[i * 2 + 1] - r[p * 2 + 1], bx = r[q * 2] - r[i * 2], bz = r[q * 2 + 1] - r[i * 2 + 1];
    const la = Math.hypot(ax, az) || 1, lb = Math.hypot(bx, bz) || 1;
    const n1x = (az / la) * s, n1z = (-ax / la) * s, n2x = (bz / lb) * s, n2z = (-bx / lb) * s;
    let mx = n1x + n2x, mz = n1z + n2z;
    const ml = Math.hypot(mx, mz) || 1; mx /= ml; mz /= ml;
    const k = Math.min(3, 1 / Math.max(0.3, mx * n1x + mz * n1z));
    out.push(r[i * 2] + mx * d * k, r[i * 2 + 1] + mz * d * k);
  }
  return out;
}

/** Add a tier (prism) of a facade style to a landmark and record it as a solid. */
export function tier(b: Built, ring: number[], y0: number, y1: number, style: string, opts: { cap?: boolean; mat?: THREE.Material; solid?: boolean } = {}) {
  const st = STYLES[style];
  const mesh = new THREE.Mesh(prism(ring, y0, y1, st?.tile ?? [4, 4], opts.cap ?? true), opts.mat ?? facadeMat(style));
  mesh.castShadow = true; mesh.receiveShadow = true;
  b.group.add(mesh);
  if (opts.solid !== false) b.solids.push({ ring, y0, y1 });
  return mesh;
}

/** A trim band (cornice, ledge) around a ring. */
export function band(b: Built, ring: number[], y: number, h: number, out: number, mat: THREE.Material, detail = false) {
  const m = new THREE.Mesh(prism(offsetRing(ring, out), y, y + h, [1, 1]), mat);
  m.castShadow = true;
  b.group.add(m);
  if (detail) b.detail.push(m);
  return m;
}

/** Merge many small geometries into one mesh. */
export function merged(geos: THREE.BufferGeometry[], mat: THREE.Material) {
  const flat = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  for (const g of flat) { if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((g.getAttribute('position').count) * 2), 2)); }
  const total = flat.reduce((a, g) => a + g.getAttribute('position').count, 0);
  const pos = new Float32Array(total * 3), nrm = new Float32Array(total * 3), uv = new Float32Array(total * 2);
  let o = 0;
  for (const g of flat) {
    const n = g.getAttribute('position').count;
    pos.set(g.getAttribute('position').array as Float32Array, o * 3);
    if (g.getAttribute('normal')) nrm.set(g.getAttribute('normal').array as Float32Array, o * 3);
    uv.set(g.getAttribute('uv').array as Float32Array, o * 2);
    o += n;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

/** A geometry moved/rotated (for merging). */
export function placed(g: THREE.BufferGeometry, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) {
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z);
  return g.applyMatrix4(m);
}
