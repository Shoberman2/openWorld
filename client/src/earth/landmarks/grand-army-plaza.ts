// Grand Army Plaza, the square in front of the Plaza Hotel. South of Central Park South the Pulitzer Fountain (1916): three
// low basins, two rings of twelve sides, a bowl, and Pomona in bronze. North of it the gilded Sherman Monument (1903) on its
// granite pedestal. Both with their lawns, hedges, paving, benches and posts. Trees, street lamps and people come from the map.
// Measured on the city's aerial photographs (plan) and on photographs with a fitted camera (heights), in the hotel's frame:
// x towards Fifth Avenue, z towards 58th Street. Each half is its own landmark and stands on the ground it finds there.
import * as THREE from 'three';
import { built, nightMats, type Built } from './kit.ts';
import { put } from './plaza-clay.ts';
import { CLOSE, COARSE, goddess, horn, shells, sherman, type Fine } from './plaza-figures.ts';
import { G, bench, boxed, edge, hedge, posts, sheet, type Ground } from './plaza-ground.ts';
import { canvas, noise, plazaMats, texture } from './plaza-look.ts';
import { Mesher, NO, shade, sweep, tint, type Tint } from './plaza-mesher.ts';

/** The middle of the fountain and of the monument in the drawing of the square (where each stands on the map says the catalog), and heights above the paving around them. */
export const FOUNTAIN = { x: 87.2, z: 7.8, rims: [0.58, 0.85, 1.3], water: [0.37, 0.72, 1.16], rings: [2.22, 3.22], ringWater: [2.1, 3.1], across: [5.43, 3.94], sides: 12, bowl: { y: 6.1, r: 1.88 }, drum: 7.31, top: 9.69 };
export const MONUMENT = { x: 87.4, z: -90.2, steps: 3, step: 0.158, tread: 0.57, bench: 0.927, block: 1.603, leaf: 1.892, die: 3.054, cornice: 3.486, band: 3.605, top: 8.48, half: 1.28, long: 3.33, round: 0.74 };
/** So far above the ground this paving lies: just on top of the map's own, which is 0.24 m thick. */
const LIFT = 0.252;
/** Where a half's own zero is, seen from its middle: out on the paving, clear of the fountain's water, which the map digs into the ground. */
export const FOOT: Record<'pulitzer' | 'sherman', [number, number]> = { pulitzer: [0, -36], sherman: [0, 16] };

// ---------------------------------------------------------------- materials
interface Look { stone: THREE.Material; ground: THREE.Material; leaves: THREE.Material; cobble: THREE.Material; slab: THREE.Material; bronze: THREE.Material; gold: THREE.Material; letters: THREE.Material; water: THREE.MeshStandardMaterial; spray: THREE.MeshStandardMaterial }
let look: Look | null = null;
/** In the shade the sky's blue shows on these no more than on the city's own sidewalks (as in style.ts). */
function dull(m: THREE.MeshStandardMaterial, layer: number) {
  // (The map pulls its sidewalks towards the eye by 2, so that they win over the ground from afar: these lie on top of them.)
  m.polygonOffset = true; m.polygonOffsetFactor = -layer; m.polygonOffsetUnits = -layer * 2;
  m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
    { vec3 i = reflectedLight.indirectDiffuse, s = reflectedLight.indirectSpecular, w = vec3(0.2126, 0.7152, 0.0722); reflectedLight.indirectDiffuse = mix(vec3(dot(i, w)), i, 0.4); reflectedLight.indirectSpecular = mix(s, vec3(dot(s, w)), 0.7); }`); };
  m.customProgramCacheKey = () => 'plaza-paving'; return m;
}
function looks(): Look {
  if (look) return look;
  const real = typeof document !== 'undefined', std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ vertexColors: true, ...o });
  const tex = (n: number, meters: number, draw: (g: CanvasRenderingContext2D) => void) => { if (!real) return null; const c = canvas(n, n); draw(c.getContext('2d')!); const t = texture(c, true); t.repeat.set(1 / meters, 1 / meters); return t; };
  const speck = tex(256, 2.6, (g) => { g.fillStyle = '#e4e4e4'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 5200; i++) { const v = 190 + noise(i) * 65 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(noise(i + 0.3) * 256, noise(i + 0.7) * 256, 1 + noise(i + 0.5) * 2, 1 + noise(i + 0.9) * 2); } });
  // Small leaves, the lower ones in the dark.
  const leaves = tex(256, 1.1, (g) => { g.fillStyle = '#4c4c4c'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 1500; i++) { const v = 105 + (i / 1500) * 105 + noise(i) * 45 | 0, x = noise(i + 0.31) * 256, y = noise(i + 0.71) * 256; g.fillStyle = `rgb(${v},${v},${v})`; for (const a of [-256, 0, 256]) for (const b of [-256, 0, 256]) if (x + a > -14 && x + a < 270 && y + b > -14 && y + b < 270) { g.beginPath(); g.ellipse(x + a, y + b, 8.5, 3.4, noise(i + 0.11) * 3.14, 0, 6.3); g.fill(); } } });
  // Small granite setts laid in fans.
  const setts = tex(384, 3.3, (g) => {
    g.fillStyle = '#8f8a7a'; g.fillRect(0, 0, 384, 384); g.lineCap = 'butt'; g.lineWidth = 13;
    for (let q = -1; q < 4; q++) for (let r = -9; r < 26; r++) for (let k = 0; k < 9; k++) {
      const n = noise((r + 48) % 24 * 41 + (q + 3) % 3 * 7 + k * 3.3), R = 88, a = -Math.PI / 2 - 0.8 + k * 0.178;
      g.strokeStyle = `rgb(${196 + n * 52 | 0},${188 + n * 50 | 0},${174 + n * 50 | 0})`; g.beginPath(); g.arc(q * 128 + 64, r * 16 + R, R, a + 0.014, a + 0.16); g.stroke();
    }
  });
  const ripple = tex(128, 2.2, (g) => {
    const h = (x: number, y: number) => { let v = 0; for (let i = 0; i < 9; i++) v += Math.sin((Math.round(noise(i) * 8 - 4) * x + Math.round(noise(i + 20) * 8 - 4) * y) / 128 * 6.2832 + i * 2.1); return v; };
    const d = g.createImageData(128, 128); for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) { const i = (y * 128 + x) * 4; d.data[i] = 128 + (h(x - 1, y) - h(x + 1, y)) * 26; d.data[i + 1] = 128 + (h(x, y - 1) - h(x, y + 1)) * 26; d.data[i + 2] = 255; d.data[i + 3] = 255; } g.putImageData(d, 0, 0);
  });
  // Six-sided blocks of asphalt.
  const hex = tex(512, 5.4, (g) => {
    const w = 512 / 3, h = 512 / 4; g.fillStyle = '#dcdcdc'; g.fillRect(0, 0, 512, 512);
    for (let r = -1; r < 6; r++) for (let q = -1; q < 5; q++) {
      const x = (q + (r & 1 ? 0.5 : 0)) * w, y = r * h, n = 214 + noise(((r + 4) % 4) * 5 + ((q + 3) % 3) * 17) * 34 | 0; g.beginPath(); for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3 + Math.PI / 6; g.lineTo(x + Math.cos(a) * w * 0.5774, y + Math.sin(a) * h * 0.6667); } g.closePath();
      g.fillStyle = `rgb(${n},${n},${n})`; g.fill(); g.strokeStyle = '#8b8b88'; g.lineWidth = 2; g.stroke();
    }
    for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${noise(i) < 0.5 ? '40,40,40' : '255,255,255'},0.09)`; g.fillRect(noise(i + 0.3) * 512, noise(i + 0.7) * 512, 1 + noise(i + 0.5) * 4, 1 + noise(i + 0.9) * 3); }
  });
  if (ripple) ripple.colorSpace = THREE.NoColorSpace;
  const streaks = tex(128, 1, (g) => { g.clearRect(0, 0, 128, 128); for (let i = 0; i < 260; i++) { const x = noise(i) * 128, y = noise(i + 0.4) * 128, l = 8 + noise(i + 0.8) * 40; g.fillStyle = `rgba(255,255,255,${0.1 + noise(i + 0.2) * 0.5})`; g.fillRect(x, y, 1 + noise(i + 0.6) * 2, l); g.fillRect(x, y - 128, 1 + noise(i + 0.6) * 2, l); } });
  // The gilt inscription on the front of the monument (its words and lines as on photographs of 2018 and 2021).
  let carved: THREE.Texture | null = null;
  if (real) {
    const c = canvas(1024, 512), g = c.getContext('2d')!; g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const [t, y, h] of [['TO GENERAL', 66, 52], ['WILLIAM TECUMSEH SHERMAN', 136, 67], ['BORN FEB 8 1820', 192, 29], ['DIED FEB 14 1891', 228, 29], ['ERECTED BY CITIZENS OF NEW YORK', 279, 42], ['UNDER THE AUSPICES OF THE', 326, 39], ['CHAMBER OF COMMERCE', 376, 39], ['OF THE STATE OF NEW YORK', 426, 39]] as [string, number, number][]) { g.font = `500 ${h}px "Times New Roman", Georgia, serif`; g.fillText(t, 512, y, 1000); }
    carved = texture(c);
  }
  const gold = std({ roughness: 0.4, metalness: 0.5, emissive: 0xb88a28, emissiveIntensity: 0.16 }); gold.userData.day = 0.16; gold.userData.glow = 0.13; nightMats.push(gold);
  const water = std({ roughness: 0.12, metalness: 0, normalMap: ripple, normalScale: new THREE.Vector2(0.1, 0.1) });
  const spray = std({ map: streaks, transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.4, emissive: 0x9fb4c4, emissiveIntensity: 0.12 }); spray.userData.day = 0.12; spray.userData.glow = 0.1; nightMats.push(spray);
  return (look = { stone: plazaMats().stone, ground: dull(std({ map: speck, roughness: 0.95 }), 4), leaves: std({ map: leaves, roughness: 0.85 }), cobble: dull(std({ map: setts, roughness: 0.92 }), 4), slab: dull(std({ map: hex, roughness: 0.92 }), 3), bronze: std({ roughness: 0.48, metalness: 0.35 }), letters: std({ map: carved, transparent: true, alphaTest: 0.35, roughness: 0.45, metalness: 0.4, polygonOffset: true, polygonOffsetFactor: -2 }), gold, water, spray });
}
type Kind = keyof Look;
class Kit {
  private m = new Map<Kind, Mesher>();
  constructor(readonly fine: Fine, private least: number) {}
  on(k: Kind) { let m = this.m.get(k); if (!m) { this.m.set(k, (m = new Mesher(k === 'stone' || k === 'gold' || k === 'bronze' ? null : [1, 1], 2048))); m.least = this.least; } return m; }
  *into(g: THREE.Group, name: string): Generator<void> {
    for (const [k, m] of this.m) {
      if (!m.verts) continue;
      const o = m.mesh(looks()[k], `${name}-${k}`, k === 'stone' || k === 'gold' || k === 'bronze' || k === 'leaves'); g.add(o);
      // Water moves: ripples drift, what falls runs down. (Asked for only when it is drawn.)
      if (k === 'water' || k === 'spray') o.onBeforeRender = () => { const t = performance.now() / 1000, w = looks(); if (k === 'water') w.water.normalMap?.offset.set(t * 0.05 % 1, t * 0.035 % 1); else w.spray.map?.offset.set(0, t * 1.7 % 1); };
      yield;
    }
  }
}

// ---------------------------------------------------------------- the fountain
const mirror = (half: number[]) => { const o = [...half]; for (let i = half.length - 2; i >= 0; i -= 2) if (half[i]) o.push(-half[i], half[i + 1]); return o; };
/** The edges of the basins from the middle of the fountain, from Fifth Avenue's side around the north to the hotel's. */
export const BASINS = {
  outer: mirror([11, 5.9 - 7.8 + 0, 11, -13.72, 8.6, -13.55, 7.8, -13.65, 6.2, -14.25, 5, -14.85, 3.6, -15.3, 2, -15.75, 0, -15.84]),
  middle: mirror([9.1, -9.1, 6.8, -9.1, 5, -10.0, 3.2, -10.8, 1.6, -11.1, 0, -11.2]),
  inner: mirror([9.1, -4.7, 5.78, -4.7, 4.9, -5.6, 3.8, -6.4, 2.6, -6.98, 1.3, -7.34, 0, -7.45]),
};
/** The round south side of the third basin. */
const SOUTH_ROUND = Array.from({ length: 19 }, (_, i) => { const a = i / 18 * Math.PI; return [-Math.cos(a) * 7.45, Math.max(0.1, Math.sin(a) * 7.45)]; }).flat();
const ngon = (r: number, n = 12, turn = Math.PI / 12) => { const o: number[] = []; for (let i = 0; i < n; i++) { const a = turn + i / n * Math.PI * 2; o.push(Math.sin(a) * r, Math.cos(a) * r); } return o; };
/** A low wall with a round coping: (d, y), up the outside, over the top and down to the water. */
const rim = (foot: number, top: number, wide: number, water: number, lip = 0.05) => [0, foot, 0, top - 0.17, lip, top - 0.14, lip + 0.01, top - 0.05, lip * 0.2, top, -wide - lip * 0.2, top, -wide - lip, top - 0.05, -wide - lip, top - 0.14, -wide, top - 0.17, -wide, water - 0.12];

function* basins(k: Kit): Generator<void> {
  const m = k.on('stone'), w = k.on('water'), F = FOUNTAIN, fine = k.fine.small, [r1, r2, r3] = F.rims, [w1, w2, w3] = F.water, { outer, middle, inner } = BASINS;
  sweep(m, outer, rim(-0.6, r1, 0.42, w1, 0.07), G.granite);
  sweep(m, middle, rim(w1 - 0.15, r2, 0.36, w2), G.tan); sweep(m, inner, rim(w2 - 0.15, r3, 0.36, w3), G.tan);
  // The south side stands free on the paving.
  sweep(m, [-9.1, 0.1, ...SOUTH_ROUND, 9.1, 0.1], rim(-0.6, r3, 0.36, w3), G.tanDark);
  const pool = (o: number[], y: number, t: Tint) => sheet(w, o, [], () => y, t, 60);
  const [deep, clear] = [tint(0x59593f), tint(0x6d684a)];
  pool([...outer, -9.1, -8.6, 9.1, -8.6], w1, deep); pool([...middle, -9.1, -4.4, 9.1, -4.4], w2, clear); pool([...inner, -9.1, 0.1, ...SOUTH_ROUND, 9.1, 0.1], w3, clear);
  yield;
  // Two rings of twelve sides, with a panel on each side and a small mask that spouts in its middle.
  for (const [i, a] of F.across.entries()) {
    const y0 = i ? F.ringWater[0] : w3, y1 = F.rings[i], c = Math.cos(Math.PI / 12), face = a * Math.tan(Math.PI / 12);
    sweep(m, ngon((a - 0.04) / c), [0.12, y0 - 0.2, 0.12, y0 + 0.14, 0.03, y0 + 0.2, 0, y0 + 0.2, 0, y1 - 0.2, 0.05, y1 - 0.17, 0.1, y1 - 0.08, 0.1, y1, -0.42, y1, -0.42, F.ringWater[i] - 0.1], G.ring, true);
    sheet(w, ngon((a - 0.3) / c), [], () => F.ringWater[i], clear, 60);
    for (let s = 0; s < F.sides; s++) {
      const q = s / F.sides * Math.PI * 2; m.at(Math.sin(q) * (a - 0.04), Math.cos(q) * (a - 0.04), q);
      if (fine) {
        for (const e of [-1, 1]) m.box(e * (face - 0.12) - 0.1, e * (face - 0.12) + 0.1, y0 + 0.2, y1 - 0.2, 0, 0.045, G.ringLight, NO.back | NO.top | NO.bottom);
        m.quad(-face + 0.24, y0 + 0.24, 0.02, face - 0.24, y0 + 0.24, 0.02, face - 0.24, y0 + 0.28, 0.0, -face + 0.24, y0 + 0.28, 0.0, G.ringLight);
        m.ball(0, y1 - 0.09, 0.12, 0.13, G.ringLight, 8, 5, 0.9); m.ball(0, y1 - 0.13, 0.22, 0.07, G.ringLight, 6, 4);
      }
      ribbon(k, Math.sin(q) * a, Math.cos(q) * a, q, y1 - 0.08, y0 + 0.02, 0.24, 0.24, 0.14);
    }
    yield;
  }
}
/** Water that shoots out of a wall and falls: from y0 down to y1, `far` out. */
function ribbon(k: Kit, x: number, z: number, turn: number, y0: number, y1: number, d: number, far: number, wide: number) {
  if (!k.fine.small) return;
  const m = k.on('spray'), t = tint(0xffffff); m.at(x, z, turn); const n = 5; let last = -1;
  for (let i = 0; i <= n; i++) { const q = i / n, y = y0 + (y1 - y0) * q * q + 0.05 * Math.sin(q * 3.1), o = d + far * q, w = wide * (0.5 + 0.5 * q), v = m.vert(-w, y, o, 0, 0.3, 0.95, t, 0, y); m.vert(w, y, o, 0, 0.3, 0.95, t, wide * 2.4, y); if (last >= 0) { m.tri(last, last + 1, v + 1); m.tri(last, v + 1, v); } last = v; }
  // Where it strikes.
  const c = m.vert(0, y1 + 0.015, d + far, 0, 1, 0, t, 0, 0), s = m.verts; for (let i = 0; i < 8; i++) { const a = i / 8 * 6.2832; m.vert(Math.sin(a) * wide * 1.9, y1 + 0.012, d + far + Math.cos(a) * wide * 1.5, 0, 1, 0, t, Math.sin(a) * 0.4, Math.cos(a) * 0.4); } for (let i = 0; i < 8; i++) m.tri(c, s + i, s + (i + 1) % 8);
}
function bowl(k: Kit) {
  const m = k.on('stone'), F = FOUNTAIN, seg = 28, y = F.ringWater[1] - 0.1; m.at(0, 0, 0);
  // Its foot, the shaft, the bowl with its thick lip, the drum with four masks.
  m.lathe(0, 0, [0.76, y, 0.76, 3.36, 0.7, 3.42, 0.66, 3.6, 0.71, 3.66, 0.74, 3.73, 0.71, 3.8, 0.6, 3.85, 0.56, 3.92, 0.53, 4.8, 0.55, 4.88, 0.47, 4.95, 0.43, 5.05, 0.44, 5.14, 0.62, 5.22, 1.0, 5.36, 1.4, 5.56, 1.7, 5.76, 1.78, 5.82, 1.86, 5.84, 1.92, 5.92, 1.92, 6.02, 1.86, 6.1, 1.74, 6.1, 1.6, 5.98, 0.4, 5.86], seg, G.bowl);
  // (The coarse bowl is a plain cone inside, so there the water stands a little higher. It is never left out: from above it is what one sees.)
  const w = k.on('water').at(0, 0, 0), least = w.least, up = k.fine.small ? 6.03 : 6.085; w.least = 0; w.lathe(0, 0, [k.fine.small ? 1.68 : 1.74, up, 0.001, up + 0.001], k.fine.small ? 20 : 15, tint(0x6d684a)); w.least = least;
  m.lathe(0, 0, [0.46, 5.95, 0.43, 6.1, 0.4, 6.2, 0.38, 6.95, 0.41, 7.02, 0.43, 7.08, 0.43, 7.2, 0.39, 7.24, 0.39, F.drum, 0.001, F.drum], seg, G.bowl);
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + i * Math.PI / 2; m.at(Math.sin(a) * 0.36, Math.cos(a) * 0.36, a);
    if (k.fine.small) { m.ball(0, 6.55, 0.03, 0.16, G.ringLight, 8, 6, 1.25); m.ball(0, 6.5, 0.15, 0.06, G.ringLight, 6, 4); for (const s of [-1, 1]) m.bar([s * 0.1, 6.72, 0.05, s * 0.19, 6.5, 0.04, s * 0.13, 6.28, 0.04], 0.035, shade(G.ringLight, 0.9)); m.at(Math.sin(a - Math.PI / 4) * 0.38, Math.cos(a - Math.PI / 4) * 0.38, a - Math.PI / 4).ball(0, 6.74, 0, 0.07, G.ringLight, 7, 4); }
    ribbon(k, Math.sin(a) * 0.4, Math.cos(a) * 0.4, a, 6.52, 6.05, 0.12, 0.5, 0.05);
  }
  // The water that runs over the bowl's lip.
  { const s = k.on('spray').at(0, 0, 0), n = k.fine.small ? 24 : 12, t = tint(0xffffff); let last = -1; for (let i = 0; i <= n; i++) { const a = i / n * 6.2832, x = Math.sin(a), z = Math.cos(a), r = 1.98 + 0.05 * noise(i % n), v = s.vert(x * 1.93, 5.95, z * 1.93, x, 0, z, t, a * 1.9, 5.95 / 2.6); s.vert(x * r, F.ringWater[1], z * r, x, 0, z, t, a * 1.9, F.ringWater[1] / 2.6); if (last >= 0) { s.tri(last, last + 1, v + 1); s.tri(last, v + 1, v); } last = v; } }
}
/** The piers at both ends of the basins, with rolled shells and a horn of plenty on each. */
function* piers(k: Kit): Generator<void> {
  const m = k.on('stone'), f = k.fine, F = FOUNTAIN, ho = yield* horn().skinning(0.056 * f.cell, f.fat); yield;
  const spout = (x: number, y: number, z: number, down: number, s: number) => { shells(m, G.shell, x, y, z, Math.PI, s, f.small); ribbon(k, x, z, Math.PI, y + 0.02, down, 0.26 * s, 0.14, 0.13 * s); };
  for (const e of [-1, 1]) {
    m.at(0, 0, 0); const b = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, t: Tint) => m.box(Math.min(e * x0, e * x1), Math.max(e * x0, e * x1), y0, y1, z0, z1, t, NO.bottom);
    b(9.05, 10.85, -0.5, 1.3, -9.65, -5.3, G.granite); b(8.98, 10.92, 1.3, 1.42, -9.72, -5.3, G.granite);
    b(9.05, 10.85, -0.5, 1.86, -5.3, -1.1, G.granite); b(8.98, 10.92, 1.86, 1.98, -5.37, -1.1, G.granite);
    b(8.75, 11.15, -0.5, 1.98, -1.1, 0.75, G.granite); b(8.85, 11.05, 1.98, 2.28, -1.0, 0.65, G.marble);
    // The ram looks to the middle of the fountain.
    put(m, ho, G.marble, { x: e * 10.0, y: 2.22, z: -0.17, turn: -e * Math.PI / 2, s: 0.92, mirror: e > 0 }); yield;
    spout(e * 9.95, 1.3, -9.72, F.water[0], 1.1); spout(e * 9.95, 1.9, -5.37, 1.43, 0.9); spout(e * 9.95, 2.16, -1.1, 1.99, 0.72);
    spout(e * 4.45, F.rims[1] - 0.02, -10.28, F.water[0], 1.05); spout(e * 3.0, F.rims[2] - 0.02, -6.86, F.water[1], 1.05); yield;
  }
}
/** What lies around the fountain: cobbles, the lawns towards Central Park South, hedges, evergreens, benches, posts. */
function* southGarden(k: Kit, y: Ground): Generator<void> {
  const s = k.on('stone'), g = k.on('ground'), v = k.on('leaves'), f = k.fine.small, X = FOUNTAIN.x, Z = FOUNTAIN.z, step = f ? 3 : 14, up = (h: number): Ground => (x, z) => y(x, z) + (f || h > 0.02 ? h : h * 4);
  // The paving of the whole half. (The map's own has gaps, and ends at the basins.) The cobbles go around the basins on top of it.
  const all = [71.2 - X, -29.3 - Z, 104.4 - X, -29.3 - Z, 104.4 - X, 9 - Z, 106 - X, 9 - Z, 106 - X, 26.5 - Z, 101 - X, 30 - Z, 73 - X, 30 - Z, 68 - X, 26.5 - Z, 68 - X, 9 - Z, 71.2 - X, 9 - Z]; edge(s, all, y, 0.2, G.slab);
  sheet(k.on('slab'), all, [], y, G.slab, step);
  const hole = [...BASINS.outer, -11, 0.6, -7.42, 0.6, 7.42, 0.6, 11, 0.6].map((v, i) => i % 2 ? v * 0.985 : v * 0.985);
  sheet(k.on('cobble'), [-15, -17.6, 14.2, -17.6, 14.2, 1.0, -15, 1.0], [hole], up(0.012), G.cobble, step); yield;
  for (const [x0, x1, hx, kx] of [[-14.9, -7.6, -15.2, -16.0], [6.8, 13.6, 14.4, 15.2]]) {
    const lawn = [x0, -36.9, x1, -36.9, x1, -24, x0, -24]; sheet(g, lawn, [], up(0.07), G.lawn, step); edge(s, lawn, up(0.07), 0.4, G.bench); yield;
    const lo = Math.min(hx, kx), bed = [lo - 0.6, -37.2, Math.max(hx, kx) + 0.6, -37.2, Math.max(hx, kx) + 0.6, -21.4, lo - 0.6, -21.4]; sheet(g, bed, [], up(0.04), G.earth); edge(s, bed, up(0.04), 0.3, G.bench);
    hedge(v, hx, -36.7, hx, -21.7, 1.05, 0.85, y, f); hedge(v, hx, -17.4, hx, 0.8, 1.05, 0.85, y, f); yield;
    // The granite kerb outside, turning in at its north end.
    const o = Math.sign(kx) * 0.42;
    for (const [z0, z1] of [[-37.3, -21.3], [-17.5, 1.0]]) curb(s, kx, z0, kx, z1, 0.5, 0.42, y); curb(s, kx, -37.3, kx - o * 5, -37.3, 0.45, 0.42, y);
    const w = (x0 + x1) / 2, side = Math.sign(hx);
    for (const z of [-34.8, -25.8]) { const at = side < 0 ? 74.35 - X : 100.4 - X; boxed(s, v, at, z, up(0.07), f); }
    if (f) { for (const z of [-34.5, -31.6, -28.7, -25.8]) bench(s, side < 0 ? x1 + 0.75 : x0 - 0.75, z, -side * Math.PI / 2, y); for (const d of [-1.3, 1.3]) bench(s, w + d, -23.2, 0, y); }
  }
  // The lighter squares in the middle of the path, and the granite posts with chains along 58th Street.
  if (f) { for (let i = 0; i < 4; i++) for (let j = 0; j < 9; j++) { const a = -2.4 + i * 1.5, b = -35.6 + j * 1.42; sheet(g, [a, b, a + 0.72, b, a + 0.72, b + 0.72, a, b + 0.72], [], up(0.012), G.sand, 9); } posts(s, [67.2 - X, 28.8 - Z, 81 - X, 29.1 - Z, 105 - X, 28.8 - Z], 1.85, y, false); }
}
/** A low stone kerb from a to b. */
function curb(m: Mesher, ax: number, az: number, bx: number, bz: number, w: number, h: number, y: Ground) {
  const l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(l / 6)), ex = (bx - ax) / l * w / 2, ez = (bz - az) / l * w / 2; m.at(0, 0, 0);
  for (let i = 0; i < n; i++) {
    const p = (q: number): [number, number] => [ax + (bx - ax) * q, az + (bz - az) * q], [x0, z0] = p(i / n), [x1, z1] = p((i + 1) / n), y0 = y(x0, z0), y1 = y(x1, z1), L = [x0 + ez, z0 - ex, x1 + ez, z1 - ex], R = [x0 - ez, z0 + ex, x1 - ez, z1 + ex], t = G.granite;
    m.quad(R[0], y0 + h, R[1], R[2], y1 + h, R[3], L[2], y1 + h, L[3], L[0], y0 + h, L[1], t);
    m.quad(R[0], y0 - 0.3, R[1], R[2], y1 - 0.3, R[3], R[2], y1 + h, R[3], R[0], y0 + h, R[1], t); m.quad(L[2], y1 - 0.3, L[3], L[0], y0 - 0.3, L[1], L[0], y0 + h, L[1], L[2], y1 + h, L[3], t);
    if (!i) m.quad(L[0], y0 - 0.3, L[1], R[0], y0 - 0.3, R[1], R[0], y0 + h, R[1], L[0], y0 + h, L[1], t); if (i === n - 1) m.quad(R[2], y1 - 0.3, R[3], L[2], y1 - 0.3, L[3], L[2], y1 + h, L[3], R[2], y1 + h, R[3], t);
  }
}
function* fountain(g: THREE.Group, fine: Fine, y: Ground): Generator<void> {
  const k = new Kit(fine, fine.small ? 0 : 0.05); yield* basins(k); yield; bowl(k); yield;
  yield* goddess(k.on('bronze'), G.bronze, { y: FOUNTAIN.drum + 0.335 * 1.165, turn: Math.PI, s: 1.165 }, fine); yield;
  yield* piers(k); yield* southGarden(k, y); yield* k.into(g, fine.small ? 'fountain' : 'fountain-far');
}

// ---------------------------------------------------------------- the monument
/** Outline of the pedestal: straight sides and round ends, `half` wide and `long` from the middle to each end. */
function drumShape(half: number, long: number, fine: boolean) {
  const o: number[] = [], b = MONUMENT.round, n = fine ? 16 : 4;
  for (const s of [1, -1]) { o.push(s * -half, s * (long - b)); for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + i / n * Math.PI; o.push(s * Math.sin(a) * (half - 0.13), s * (long - b + Math.cos(a) * b)); } o.push(s * half, s * (long - b)); }
  return o;
}
/** Outline of a step: a rectangle with a round bulge in front and behind. `d`: this much smaller all around. */
function stepShape(d: number, fine: boolean) {
  const o: number[] = [], w = 4.675 - d, l = 5.79 - d, r = 2.4 - d * 0.4, n = fine ? 12 : 3;
  for (const s of [1, -1]) { o.push(s * -w, s * l); for (let i = 0; i <= n; i++) { const a = -1.05 + i / n * 2.1; o.push(s * Math.sin(a) / Math.sin(1.05) * r, s * (l + (Math.cos(a) - Math.cos(1.05)) * 1.37)); } o.push(s * w, s * l); }
  return o;
}
function pedestal(k: Kit) {
  const m = k.on('stone'), M = MONUMENT, f = k.fine.small, gold = k.on('gold');
  const deck = (o: number[], y: number, t: Tint) => sheet(m, o, [], () => y, t, 60);
  for (let i = 0; i < M.steps; i++) { const o = stepShape(i * M.tread, f); sweep(m, o, [0, i * M.step - (i ? 0.05 : 0.5), 0, (i + 1) * M.step], i % 2 ? G.roseDark : G.rose, true); deck(o, (i + 1) * M.step, G.rose); }
  const at = (d: number) => drumShape(M.half - d, M.long - d, f), top = M.steps * M.step;
  sweep(m, at(-0.72), [0, top - 0.05, 0.015, top + 0.2, 0.05, M.bench - 0.12, 0.1, M.bench - 0.05, 0.1, M.bench], G.rose, true); deck(at(-0.82), M.bench, G.rose);
  // Block, the leafy slope, the die, the cornice.
  sweep(m, at(0), [0, M.bench, 0, M.block - 0.02, -0.03, M.block, -0.08, M.block + 0.03, -0.35, M.leaf - 0.05, -0.38, M.leaf - 0.03, -0.38, M.leaf + 0.03, -0.41, M.leaf + 0.07, -0.41, M.die, -0.38, M.die + 0.03, -0.35, M.die + 0.07, -0.29, M.die + 0.15, -0.28, M.die + 0.16, -0.28, M.die + 0.29, -0.31, M.die + 0.32, -0.38, M.cornice - 0.03, -0.44, M.cornice], G.rose, true);
  sweep(gold, at(0.42), [0, M.cornice - 0.02, 0.02, M.cornice, 0.02, M.band - 0.02, 0, M.band], G.gold, true);
  if (f) {
    // Leaves on the slope, waves on the gilt band, three wreaths on each side.
    const o = at(0.22), n = o.length / 2;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, ax = o[i * 2], az = o[i * 2 + 1], bx = o[j * 2], bz = o[j * 2 + 1], l = Math.hypot(bx - ax, bz - az), c = Math.max(1, Math.round(l / 0.24)); if (l < 0.12) continue; for (let q = 0; q < c; q++) { const u = (q + 0.5) / c, turn = Math.atan2(-(bz - az), bx - ax); m.at(ax + (bx - ax) * u, az + (bz - az) * u, turn).bar([-0.08, M.block + 0.06, 0.12, 0, M.block + 0.2, 0.0, 0.08, M.block + 0.06, 0.12], 0.014, shade(G.rose, 0.9)); } }
    const w = at(0.39), nw = w.length / 2;
    for (let i = 0; i < nw; i++) { const j = (i + 1) % nw, ax = w[i * 2], az = w[i * 2 + 1], bx = w[j * 2], bz = w[j * 2 + 1], l = Math.hypot(bx - ax, bz - az), c = Math.round(l / 0.17); for (let q = 0; q < c; q++) { const u = (q + 0.5) / c; gold.at(ax + (bx - ax) * u, az + (bz - az) * u, Math.atan2(-(bz - az), bx - ax)).bar([-0.06, M.cornice + 0.025, 0, 0, M.cornice + 0.095, 0, 0.035, M.cornice + 0.065, 0, 0, M.cornice + 0.05, 0], 0.014, G.gold); } }
    for (const s of [-1, 1]) for (const z of [-1.346, 0, 1.346]) { gold.at(s * (M.half - 0.41), z, s * Math.PI / 2); for (const e of [-1, 1]) for (let i = 0; i < 9; i++) { const a = 0.15 + i * 0.31, r = 0.24, x = e * Math.sin(a) * r * 0.86, y = 2.487 - Math.cos(a) * r; for (const h of [-1, 1]) gold.tri3(...leafOn(x, y, e * (a - Math.PI / 2) * -1 + h * 0.5, e), G.gold); } }
  }
  if (f) {
    const l = k.on('letters').at(0, 0, 0), h = M.half - 0.13, B = M.round, e = M.long - B, n = 16; let last = -1;
    // (The die is the round end drawn in by 0.41 m; the letters stand a little in front of it.)
    for (let i = 0; i <= n; i++) { const a = -1.22 + 2.44 * i / n, q = Math.hypot(Math.sin(a) / h, Math.cos(a) / B), nx = Math.sin(a) / h / q, nz = Math.cos(a) / B / q, x = Math.sin(a) * h - nx * 0.392, z = e + Math.cos(a) * B - nz * 0.392, v = l.vert(x, 2.05, z, nx, 0, nz, G.gold, i / n, 0); l.vert(x, 2.93, z, nx, 0, nz, G.gold, i / n, 1); if (last >= 0) { l.tri(last, v, v + 1); l.tri(last, v + 1, last + 1); } last = v; }
  }
  rock(k);
}
/** A small leaf on a wall: three corners, against the clock. */
function leafOn(x: number, y: number, turn: number, e: number): [number, number, number, number, number, number, number, number, number] {
  const c = Math.cos(turn + Math.PI / 2 * e + Math.PI / 2 * (1 - e)), s = Math.sin(turn + Math.PI / 2 * e + Math.PI / 2 * (1 - e)), l = 0.12, w = 0.042;
  return [x - s * w, y + c * w, 0.012, x + s * w, y - c * w, 0.012, x + c * l, y + s * l, 0.05];
}
/** The bare rock the horse walks on: from the gilt palm behind it up to its standing forefoot, then down to where Victory steps. Heights above the gilt band. */
export const rockAt = (z: number) => { for (let i = 1; i < ROCK.length; i++) if (z < ROCK[i][0] || i === ROCK.length - 1) { const [a, p] = ROCK[i - 1], [b, q] = ROCK[i], t = Math.max(0, Math.min(1, (z - a) / (b - a))); return p + (q - p) * t * t * (3 - 2 * t); } return 0; };
const ROCK = [[-2.7, 0.1], [-1.75, 0.26], [0.55, 0.53], [1.1, 0.57], [1.9, 0.38], [2.45, 0.27], [2.8, 0.26]];
function rock(k: Kit) {
  const m = k.on('stone'), M = MONUMENT, f = k.fine.small, o = drumShape(M.half - 0.43, M.long - 0.43, f), n = o.length / 2, rows = f ? 9 : 3, P: number[] = []; m.at(0, 0, 0);
  for (let r = 0; r <= rows; r++) for (let i = 0; i < n; i++) { const q = 1 - (r / rows), x = o[i * 2] * q, z = 0.45 * (1 - q) * 0.6 + o[i * 2 + 1] * q, e = 1 - q ** 14; P.push(x, M.band - 0.03 + (r ? 0.05 + e * rockAt(z) * (1 - 0.16 * (x / 1.2) ** 2) + (f ? (noise(r * 13 + i * 3) - 0.5) * 0.045 : 0) : 0), z); }
  const first = m.verts;
  for (let r = 0; r <= rows; r++) for (let i = 0; i < n; i++) {
    const v = (a: number, b: number) => ((Math.min(rows, Math.max(0, a)) * n + (b + n) % n) * 3), A = v(r + 1, i), B = v(r - 1, i), C = v(r, i + 1), D = v(r, i - 1), p = v(r, i);
    const ax = P[A] - P[B], ay = P[A + 1] - P[B + 1], az = P[A + 2] - P[B + 2], bx = P[C] - P[D], by = P[C + 1] - P[D + 1], bz = P[C + 2] - P[D + 2]; let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = (Math.hypot(nx, ny, nz) || 1) * (ny < 0 ? -1 : 1); nx /= l; ny /= l; nz /= l;
    m.vert(P[p], P[p + 1], P[p + 2], r === rows ? 0 : nx, r === rows ? 1 : ny, r === rows ? 0 : nz, shade(G.roseDark, 0.85 + 0.25 * noise(r * 5 + i)));
  }
  for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) { const a = first + r * n + i, b = first + r * n + (i + 1) % n; m.tri(a, b, b + n); m.tri(a, b + n, a + n); }
}
/** Around the monument: the sand-colored forecourt, lawns with hedges, evergreens in boxes, benches, the low chains. */
function* northGarden(k: Kit, y: Ground): Generator<void> {
  const s = k.on('stone'), g = k.on('ground'), v = k.on('leaves'), f = k.fine.small, step = f ? 3 : 14, up = (h: number): Ground => (x, z) => y(x, z) + (f || h > 0.02 ? h : h * 4), C = 87.15 - MONUMENT.x, z = (v: number) => v - MONUMENT.z;
  const oval: number[] = []; for (let i = 0; i <= 16; i++) { const a = Math.PI * i / 16; oval.push(C - Math.cos(a) * 7.2, z(-95.6) - Math.sin(a) * 7.2); }
  const court = [C - 7.2, z(-78.6), ...oval, C + 7.2, z(-78.6)]; sheet(g, court, [], up(0.012), G.sand, step);
  const paving = k.on('slab'), all = [71.2 - MONUMENT.x, z(-96.2), 104.4 - MONUMENT.x, z(-96.2), 104.4 - MONUMENT.x, z(-55.9), 71.2 - MONUMENT.x, z(-55.9)]; sheet(paving, all, [], y, G.slab, step); edge(s, all, y, 0.2, G.slab);
  sheet(paving, [C - 1.6, z(-107.2), C + 1.6, z(-107.2), C + 1.6, z(-102.4), C - 1.6, z(-102.4)], [], up(0.006), G.slab, step); yield;
  for (const [a, b] of [[-7.2, -4.75], [-2.25, 2.85], [5.05, 7.2]]) sheet(g, [C + a, z(-75.3), C + b, z(-75.3), C + b, z(-57.8), C + a, z(-57.8)], [], up(0.012), G.sand, step);
  for (const e of [-1, 1]) {
    const X = (v: number) => C + e * v, arc = (r: number, from: number, to: number, n: number) => Array.from({ length: n + 1 }, (_, i) => { const a = from + (to - from) * i / n; return [X(Math.cos(a) * r), z(-95.6) - Math.sin(a) * r * (r > 8 ? 0.93 : 1)]; }).flat();
    // Beside the forecourt, bending around its north end; and the plain ones towards Central Park South.
    const lawn = [X(7.25), z(-79), X(15.25), z(-79), X(15.25), z(-95.9), X(12.5), z(-95.9), ...arc(12.3, 0.05, 1.43, 9), ...arc(7.35, 1.35, 0.02, 9)], plain = [X(7.25), z(-75.3), X(15.25), z(-75.3), X(15.25), z(-57.8), X(7.25), z(-57.8)];
    for (const o of [lawn, plain]) { sheet(g, o, [], up(0.07), G.lawn, step); edge(s, o, up(0.07), 0.4, G.bench); yield; }
    hedge(v, X(14.65), z(-95.5), X(14.65), z(-79.4), 1.1, 0.85, up(0.05), f); hedge(v, X(14.65), z(-74.9), X(14.65), z(-58.2), 1.1, 0.85, up(0.05), f);
    const h = arc(11.7, 0.1, 1.38, 8); for (let i = 0; i + 3 < h.length; i += 2) hedge(v, h[i], h[i + 1], h[i + 2], h[i + 3], 0.95, 0.85, up(0.05), f); yield;
    for (const [z0, z1] of [[-96.3, -78.6], [-75.7, -57.4]]) curb(s, X(15.6), z(z0), X(15.6), z(z1), 0.5, 0.42, y); curb(s, X(15.6), z(-57.4), X(13.4), z(-57.4), 0.45, 0.42, y); curb(s, X(15.6), z(-96.3), X(13), z(-96.3), 0.45, 0.42, y);
    for (const q of [-93.4, -81.2, -74.1, -60]) boxed(s, v, X(12.95), z(q), up(0.07), f, 2.3);
    if (f) {
      posts(s, [X(7.45), z(-79.2), X(7.45), z(-95.6)], 2.35, up(0.07), true); posts(s, [X(7.45), z(-75.1), X(7.45), z(-58)], 2.4, up(0.07), true); posts(s, [X(7.5), z(-79.2), X(14), z(-79.2)], 2.2, up(0.07), true); posts(s, [X(7.5), z(-75.1), X(14), z(-75.1)], 2.2, up(0.07), true);
      for (const q of [-72.6, -68.4, -64.2, -60]) bench(s, X(6.55), z(q), -e * Math.PI / 2, y); for (const [a, r] of [[0.35, 6.35], [0.95, 6.35]]) bench(s, X(Math.cos(a) * r), z(-95.6) - Math.sin(a) * r, Math.atan2(-e * Math.cos(a), Math.sin(a)), y);
    }
  }
}
function* monument(g: THREE.Group, fine: Fine, y: Ground): Generator<void> {
  const k = new Kit(fine, fine.small ? 0 : 0.05); pedestal(k); yield; yield* sherman(k.on('gold'), G.gold, MONUMENT.band, fine); yield* northGarden(k, y); yield* k.into(g, fine.small ? 'sherman' : 'sherman-far');
}

// ---------------------------------------------------------------- both in the city
/** From here on the light copy is drawn (m from the middle), and the full one is made ready a little before. */
export const SWITCH = 130, READY = 210, EDGE = 8;
type Maker = (g: THREE.Group, fine: Fine, y: Ground) => Generator<void>;
/** Light copy and full model in one place, each built in slices when it is needed, and swapped only when complete. */
class Half extends THREE.LOD {
  private far: THREE.Group; private near: THREE.Group | null = null; private work: Iterator<unknown> | null = null; private close = false; private eye = new THREE.Vector3();
  constructor(name: string, private make: Maker, private paving: () => Ground) { super(); this.name = name; const size = new THREE.Mesh(new THREE.BoxGeometry(34, 10, 60).translate(0, 5, -7)); size.name = 'square-size'; size.visible = false; this.far = this.begin(COARSE); this.add(size); }
  /** Starts to build one of the two on the ground as the map has it now. (The far one a little higher: from afar two sheets so close to each other flicker.) */
  private begin(fine: Fine) { const g = new THREE.Group(), y = this.paving(), y0 = y(0, 0); g.position.y = y0 + (fine.small ? 0 : 0.05); this.add(g); this.work = this.make(g, fine, (x, z) => y(x, z) - y0); return g; }
  update(camera: THREE.Camera) {
    this.eye.setFromMatrixPosition(camera.matrixWorld); this.worldToLocal(this.eye); const d = Math.hypot(Math.max(0, Math.abs(this.eye.x) - 15), this.eye.y, Math.max(0, Math.abs(this.eye.z + 7) - 22));
    if (this.work) { const t = performance.now(); let done = false; while (!done && performance.now() - t < 3) done = !!this.work.next().done; if (done) { this.work = null; this.updateMatrixWorld(true); } }
    else if (!this.near && d < READY) { this.near = this.begin(CLOSE); this.near.visible = false; }
    const want = d < SWITCH + (this.close ? EDGE : -EDGE);
    if (!want || (this.near && !this.work)) this.close = want;
    if (this.near) this.near.visible = this.close; this.far.visible = !this.close;
  }
}
/** How far a half reaches (m from its middle), where its own paving lies, and how far apart its ground is asked for. */
const REACH = { pulitzer: [-22, 22, -40, 26], sherman: [-22, 22, -20, 36] } as const, PAVED = 17, GRID = 2;
/**
 * The level of the paving: one smooth, gently bent surface that lies on top of whatever the map has laid there. The map draws
 * its paths on the land as it was, but digs a bed for the fountain's water into the ground one can ask for: whatever lies
 * clearly lower than the land around it is such a bed, and does not count.
 */
export function pavingOver(ground: Ground, name: 'pulitzer' | 'sherman'): Ground {
  const [x0, x1, z0, z1] = REACH[name], P: number[][] = [];
  for (let z = z0; z <= z1; z += GRID) for (let x = x0; x <= x1; x += GRID) P.push([x, z, ground(x, z)]);
  const terms = (x: number, z: number) => [1, x / 20, z / 20, x * x / 400, x * z / 400, z * z / 400];
  let k = [0, 0, 0, 0, 0, 0], use = P; const at = (x: number, z: number) => terms(x, z).reduce((sum, t, i) => sum + t * k[i], 0);
  // The best fit; then again without what lies too low, more and more strictly.
  for (const low of [Infinity, 1, 0.5, 0.25, 0.12, 0.08, 0.08]) { if (low < 9) { const left = P.filter((p) => p[2] > at(p[0], p[1]) - low); if (left.length < 40) break; use = left; } k = fit(use.map((p) => [...terms(p[0], p[1]), p[2]])); }
  const over = use.reduce((most, p) => (Math.abs(p[0]) <= PAVED ? Math.max(most, p[2] - at(p[0], p[1])) : most), 0);
  // (Under the fountain nobody can ask how the land was; there it bulges a little.)
  k[0] += LIFT + Math.min(0.15, over) + (name === 'pulitzer' ? 0.05 : 0); return at;
}
/** Least squares: rows of factors with what they should add up to. */
function fit(rows: number[][]): number[] {
  const n = rows[0].length - 1, A = Array.from({ length: n }, (_, i) => Array.from({ length: n + 1 }, (_, j) => rows.reduce((s, r) => s + r[i] * r[j], 0) + (i === j ? 1e-6 : 0)));
  for (let i = 0; i < n; i++) for (let r = 0; r < n; r++) if (r !== i) { const f = A[r][i] / A[i][i]; for (let c = i; c <= n; c++) A[r][c] -= f * A[i][c]; }
  return A.map((r, i) => r[n] / r[i]);
}
function half(name: 'pulitzer' | 'sherman', make: Maker, floor: number[], solids: (b: Built, y: number) => void): Built {
  const b = built();
  b.settle = (ground) => {
    const level = () => pavingOver(ground, name), y = level(); b.group.add(new Half(name, make, level)); solids(b, y(0, 0));
    // What one stands on, piece by piece as it slopes.
    const [x0, x1, z0, z1] = floor, nx = Math.round((x1 - x0) / 5), nz = Math.round((z1 - z0) / 5);
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const a = x0 + (x1 - x0) * i / nx, c = z0 + (z1 - z0) * j / nz, d = a + (x1 - x0) / nx, e = c + (z1 - z0) / nz, t = y((a + d) / 2, (c + e) / 2) - 0.02; box(b, a, d, c, e, t - 1, t); }
  };
  return b;
}
const box = (b: Built, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number) => b.solids.push({ ring: [x0, z0, x1, z0, x1, z1, x0, z1], y0, y1 });
/** The Pulitzer Fountain and the south half of the square. */
export function pulitzer(): Built {
  return half('pulitzer', fountain, [-16, 15.9, -37, 1], (b, y) => {
    const F = FOUNTAIN; b.solids.push({ ring: [...BASINS.outer, -11.1, 0.7, ...SOUTH_ROUND, 11.1, 0.7], y0: y - 1, y1: y + F.rims[0] }, { ring: ngon(F.across[0] + 0.1), y0: y - 1, y1: y + F.rings[0] }, { ring: ngon(F.across[1] + 0.1), y0: y - 1, y1: y + F.rings[1] }, { ring: ngon(0.75), y0: y - 1, y1: y + 6 }, { ring: ngon(1.9), y0: y + 5, y1: y + 6.1 });
    for (const e of [-1, 1]) { box(b, e * 9.95 - 0.95, e * 9.95 + 0.95, -9.7, 0.7, y - 1, y + 1.98); box(b, e * 9.95 - 1.1, e * 9.95 + 1.1, -1, 0.7, y - 1, y + 3.5); }
    for (const x of [-15.6, 14.8]) { box(b, x - 0.7, x + 0.7, -37.3, -21.4, y - 1, y + 0.9); box(b, x - 0.7, x + 0.7, -17.4, 1, y - 1, y + 0.9); }
  });
}
/** The Sherman Monument and the north half of the square. */
export function shermanMonument(): Built {
  return half('sherman', monument, [-16.2, 15.7, -12, 33.3], (b, y) => {
    const M = MONUMENT; for (let i = 0; i < M.steps; i++) b.solids.push({ ring: stepShape(i * M.tread, false), y0: y - 1, y1: y + (i + 1) * M.step });
    b.solids.push({ ring: drumShape(M.half + 0.82, M.long + 0.82, false), y0: y - 1, y1: y + M.bench }, { ring: drumShape(M.half - 0.3, M.long - 0.3, false), y0: y - 1, y1: y + M.band }); box(b, -0.8, 0.75, -1.9, 2.8, y + M.band, y + 7);
    for (const e of [-1, 1]) for (const [z0, z1] of [[-5.4, 11], [15.2, 32.2]]) box(b, e * 14.95 - 0.8, e * 14.95 + 0.8, z0, z1, y - 1, y + 0.9);
  });
}

/** For looking at both without the city. */
export const SQUARE_STUDIO: Record<string, () => THREE.Object3D> = Object.fromEntries(([['fountain', fountain, FOUNTAIN], ['sherman', monument, MONUMENT]] as [string, Maker, { x: number; z: number }][]).flatMap(([n, f, at]) => ([['', CLOSE], ['Far', COARSE]] as [string, Fine][]).map(([w, fine]) => [n + w, () => { const g = new THREE.Group(); for (const _ of f(g, fine, () => 0)) { /* all of it now */ } g.position.set(at.x, 0, at.z); g.name = n + w; return g; }])));
