// The headquarters of Operations, found at once: its roof is near-black, and over it lies a white tile with the operator's
// face, the icon of the app as a thing. From the map you read it on top, from the street on its four sides, and on a tall
// building once more high on every side. After dark it is a soft lamp. Two meshes, and nothing laid thinly over anything
// else: that flickers from far away.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Site } from '../place.ts';
import { pictureOf } from '../picture.ts';
import { inRing } from '../rooms/kit.ts';
import { paintOperator } from './operator.ts';

export interface Headquarters {
  group: THREE.Group;
  /** Where a tag over the building stands clear of the face on its roof, seen from the map. */
  top: THREE.Vector3;
  /** The face on its roof: its middle, and how far it reaches from there. */
  face: THREE.Sphere;
  /** 0 by day, 1 at night. */
  update(night: number): void;
  dispose(): void;
}

/** Up on the city map as it opens (overlook.ts, TURN): of the four ways the face can lie, it lies the one nearest to that. */
const UP = new THREE.Vector2(0.52, -0.85);
/** The face takes this much of its tile. */
const FACE = 0.76;
/** The dark roof ends this far over the old one: higher than the low wall around it. */
const LID = 1.2;
/** And it reaches this far past the walls. */
const PAST = 0.6;
/** What stands no higher than this on a roof (boxes, stairs, a water tank) goes under the tile. Higher, and the tile goes beside it or on top. */
const LOW = 9;

/**
 * A roof as `n` by `n` places, `step` meters apart, in the building's own directions: `u` across its front, `v` out of it.
 * `rise`: how much higher than the roof the place is (not a number where there is no roof). `seen`: how high anything is, there and around it.
 * `yard`: how many places inside the outline are a yard.
 */
interface Roof { n: number; step: number; u0: number; v0: number; rise: Float32Array; seen: Float32Array | null; yard: number }
const across = (x: number, z: number, out: { x: number; z: number }) => [x * out.z - z * out.x, x * out.x + z * out.z];
const inCity = (u: number, v: number, out: { x: number; z: number }) => ({ x: u * out.z + v * out.x, z: v * out.z - u * out.x });

/** How high the city is, place by place, over a square of ground: one tiny picture from above. The map keeps no record of the crowns, masts and tanks on its roofs. */
function heights(renderer: THREE.WebGLRenderer, scene: THREE.Object3D, middle: THREE.Vector3, up: THREE.Vector3, wide: number, n: number, low: number, high: number) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { low: { value: low }, span: { value: high - low } },
    // (What is there many times over is a tree, a lamp or a car, and no part of a building.)
    vertexShader: `varying float h;
      void main() {
        vec4 p = modelMatrix * vec4(position, 1.0);
        h = p.y;
        gl_Position = projectionMatrix * viewMatrix * p;
        #ifdef USE_INSTANCING
          gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
        #endif
      }`,
    fragmentShader: `varying float h; uniform float low, span;
      void main() { float t = clamp((h - low) / span, 0.0, 1.0) * 255.0; gl_FragColor = vec4(floor(t) / 255.0, fract(t), 0.0, 1.0); }`,
  });
  const camera = new THREE.OrthographicCamera(-wide / 2, wide / 2, wide / 2, -wide / 2, 0.1, high - low);
  camera.position.set(middle.x, high, middle.z); camera.up.copy(up); camera.lookAt(middle.x, low, middle.z);
  // Drawn as a scene of its own, with nobody moved into it. The sky, the stars and the rain are no groups: they ride with the camera.
  const stage = new THREE.Scene();
  stage.overrideMaterial = mat;
  stage.children.push(...scene.children.filter((c) => c instanceof THREE.Group));
  const target = new THREE.WebGLRenderTarget(n, n), px = new Uint8Array(n * n * 4), was = { target: renderer.getRenderTarget(), color: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha(), xr: renderer.xr.enabled };
  renderer.xr.enabled = false;
  renderer.setRenderTarget(target); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(stage, camera);
  renderer.readRenderTargetPixels(target, 0, 0, n, n, px);
  renderer.setRenderTarget(was.target); renderer.setClearColor(was.color, was.alpha); renderer.xr.enabled = was.xr;
  stage.children.length = 0;
  target.dispose(); mat.dispose();
  return Float32Array.from({ length: n * n }, (_, k) => { const q = ((n - 1 - Math.floor(k / n)) * n + (k % n)) * 4; return px[q + 3] ? low + ((px[q] + px[q + 1] / 255) / 255) * (high - low) : NaN; });
}

function survey(site: Site, ring: number[], scene: THREE.Object3D, renderer?: THREE.WebGLRenderer): Roof {
  const out = site.doorOut, n = 96, own: number[] = [];
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (let i = 0; i < ring.length; i += 2) { const [u, v] = across(ring[i], ring[i + 1], out); own.push(u, v); u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  const u = (u0 + u1) / 2, v = (v0 + v1) / 2, wide = Math.max(u1 - u0, v1 - v0) + 6, step = wide / n;
  let seen: Float32Array | null = null;
  // (Without its picture the roof is taken for flat.)
  if (renderer) try { const m = inCity(u, v, out); seen = heights(renderer, scene, new THREE.Vector3(m.x, 0, m.z), new THREE.Vector3(-out.x, 0, -out.z), wide, n, site.door.y - 2, site.top.y + 60); } catch (e) { console.warn('The roof of the headquarters could not be looked at', e); }
  const roof: Roof = { n, step, u0: u - wide / 2, v0: v - wide / 2, seen, rise: new Float32Array(n * n), yard: 0 };
  for (let k = 0; k < n * n; k++) {
    const on = inRing(own, roof.u0 + ((k % n) + 0.5) * step, roof.v0 + (Math.floor(k / n) + 0.5) * step), rise = (seen?.[k] || site.top.y) - site.top.y;
    // (Far under the roof line is a yard, and no roof.)
    roof.rise[k] = on && rise > -3 ? Math.max(0, rise) : NaN;
    if (on && rise <= -3) roof.yard++;
  }
  return roof;
}
/** Can this roof have a flat dark one over it? Not one that slopes, and not one with a yard in the middle: they stay as they are. */
export function covers({ n, rise, yard }: Pick<Roof, 'n' | 'rise' | 'yard'>) {
  let all = 0, slopes = 0;
  rise.forEach((h, k) => { if (h >= 0) { all++; if ([1, n].some((by) => { const d = Math.abs(h - rise[k + by]); return d > 0.03 && d < 1; })) slopes++; } });
  return slopes < all * 0.4 && yard < all * 0.06;
}

/** The largest square of places that will all do: its middle and half its side. Of two as large, the one nearer the middle of the roof, then the one `near` whoever looks. */
function largest(n: number, near: number[], fits: (k: number) => boolean) {
  const side = new Float32Array(n * n);
  let best = { i: n / 2, j: n / 2, half: 0 }, worth = -Infinity;
  for (let k = 0; k < n * n; k++) if (fits(k)) {
    const i = k % n, j = Math.floor(k / n), s = side[k] = 1 + (i && j ? Math.min(side[k - 1], side[k - n], side[k - n - 1]) : 0);
    const x = i + 1 - s / 2, y = j + 1 - s / 2, du = x - n / 2, dv = y - n / 2, w = s - 0.04 * Math.hypot(du, dv) + 0.02 * (du * near[0] + dv * near[1]);
    if (w > worth) { worth = w; best = { i: x, j: y, half: s / 2 }; }
  }
  return best;
}
/** Where the tile goes on a roof. `near`: the way to whoever looks from the map. `under`: how high the things are that it goes over; `from`: how far down its dark foot reaches. */
export function seat({ n, step, rise }: Pick<Roof, 'n' | 'step' | 'rise'>, near = [0, 0]) {
  const highest = (at: { i: number; j: number; half: number }) => {
    let h = 0;
    for (let j = Math.max(0, Math.floor(at.j - at.half)); j < Math.min(n, at.j + at.half); j++) for (let i = Math.max(0, Math.floor(at.i - at.half)); i < Math.min(n, at.i + at.half); i++) h = Math.max(h, rise[j * n + i] || 0);
    return h;
  };
  const flat = largest(n, near, (k) => rise[k] <= LOW);
  let best = { ...flat, under: highest(flat), from: 0 }, worth = flat.half;
  // The top step of a stepped tower: a smaller place, and the best one, for it is seen from everywhere. The tile may reach a little past it.
  for (const level of new Set(Array.from(rise).filter((h) => h > LOW).map((h) => Math.round(h * 2) / 2))) {
    const on = largest(n, near, (k) => Math.abs(rise[k] - level) < 0.8), half = on.half * 1.5, wide = { ...on, half };
    if (on.half * step < 2 || half * 1.5 <= worth || highest(wide) > level + LID) continue;
    worth = half * 1.5; best = { ...wide, under: level, from: level - 1 };
  }
  return best;
}

/** A square with round corners from above: 14 points to each of its sides, from the middle of one corner to the middle of the next, and the way out at each. */
function outline(size: number) {
  const r = size * 0.21, half = size / 2;
  return Array.from({ length: 56 }, (_, k) => {
    const i = k % 14, side = Math.floor(k / 14) * Math.PI / 2, c = Math.round(Math.cos(side)), w = Math.round(Math.sin(side)), a = ((i < 7 ? i - 6 : i - 7) / 6) * Math.PI / 4;
    const nx = Math.sin(a), nz = Math.cos(a), along = (i < 7 ? -1 : 1) * (half - r) + nx * r, z = half - r + nz * r;
    return { x: along * c + z * w, z: z * c - along * w, nx: nx * c + nz * w, nz: nz * c - nx * w, along };
  });
}
function geometry(pos: number[], nor: number[], uv?: number[], idx?: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (idx) g.setIndex(idx);
  return g;
}
/**
 * The tile, standing on y = 0, its front to +z. The face lies on top, `turns` quarters around from reading right for who
 * stands before it, and with `sides` on all four sides as well.
 */
function tile(size: number, high: number, turns = 0, sides = true) {
  const soft = Math.min(0.24, high / 5), edge = outline(size), pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  const put = (x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number) => { pos.push(x, y, z); nor.push(nx, ny, nz); uv.push(u, v); return pos.length / 3 - 1; };
  // The corner of the picture is white, and past its edges it goes on as white.
  const tall = (sides ? 0.86 : 0) * high / FACE, rows = edge.map((p) => [[0, 0, 0], [high - soft, 0, 0], [high - soft * 0.3, soft * 0.3, Math.SQRT1_2], [high, soft, 1]].map(([y, inset, ny]) => {
    const flat = Math.sqrt(1 - ny * ny);
    return put(p.x - p.nx * inset, y, p.z - p.nz * inset, p.nx * flat, ny, p.nz * flat, tall ? 0.5 + p.along / tall : 0, tall ? 0.5 + (y - high / 2) / tall : 0);
  }));
  for (let k = 0; k < 55; k++) if (k % 14 < 13) for (let q = 0; q < 3; q++) idx.push(rows[k][q], rows[k + 1][q], rows[k + 1][q + 1], rows[k][q], rows[k + 1][q + 1], rows[k][q + 1]);
  const c = Math.round(Math.cos(turns * Math.PI / 2)), w = Math.round(Math.sin(turns * Math.PI / 2)), middle = put(0, high, 0, 0, 1, 0, 0.5, 0.5);
  const cap = rows.map(([, , , i]) => { const x = pos[i * 3] / size, z = pos[i * 3 + 2] / size; return put(pos[i * 3], high, pos[i * 3 + 2], 0, 1, 0, 0.5 + x * c - z * w, 0.5 - z * c - x * w); });
  cap.forEach((i, k) => idx.push(middle, i, cap[(k + 1) % 56]));
  return geometry(pos, nor, uv, idx);
}
/**
 * What a tile stands on: narrower at the bottom, so that the tile seems to float. It looks outward and down. From inside
 * the building you look through it, out of the windows (rooms/cityView.ts), as you do through its walls.
 */
function foot(size: number, high: number) {
  const pos: number[] = [], nor: number[] = [], edge = outline(size), reach = Math.min(size * 0.1, high * 0.9), low = 1 - (reach * 2) / size, l = Math.hypot(high, reach);
  edge.forEach((p, k) => {
    const q = edge[(k + 1) % 56];
    for (const [v, up] of [[p, 0], [q, 0], [q, 1], [p, 0], [q, 1], [p, 1]] as const) { const f = up ? 1 : low; pos.push(v.x * f, up * high, v.z * f); nor.push((v.nx * high) / l, -reach / l, (v.nz * high) / l); }
  });
  return geometry(pos, nor);
}

/** The walls of a building: the middle of each, the way out of it, and how long it is. Whichever way around its outline goes. */
function wallsOf(ring: number[]) {
  const n = ring.length / 2;
  let area = 0;
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; area += ring[i * 2] * ring[j * 2 + 1] - ring[j * 2] * ring[i * 2 + 1]; }
  const way = area > 0 ? 1 : -1;
  return Array.from({ length: n }, (_, i) => {
    const j = (i + 1) % n, dx = ring[j * 2] - ring[i * 2], dz = ring[j * 2 + 1] - ring[i * 2 + 1], len = Math.hypot(dx, dz) || 1;
    return { x: (ring[i * 2] + ring[j * 2]) / 2, z: (ring[i * 2 + 1] + ring[j * 2 + 1]) / 2, ox: (dz / len) * way, oz: (-dx / len) * way, len, way };
  });
}
type Wall = ReturnType<typeof wallsOf>[0];

/** The dark roof: the outline of the building a little wider, from just under its edge to over the low wall around it. */
function lid(ring: number[], walls: Wall[], low: number, high: number) {
  const n = walls.length, pos: number[] = [], nor: number[] = [];
  const wide = walls.map((b, i) => {
    const a = walls[(i + n - 1) % n], mx = a.ox + b.ox, mz = a.oz + b.oz, l = Math.hypot(mx, mz) || 1, k = PAST / Math.max(0.45, (mx * b.ox + mz * b.oz) / l);
    return new THREE.Vector2(ring[i * 2] + (mx / l) * k, ring[i * 2 + 1] + (mz / l) * k);
  });
  for (let i = 0; i < n; i++) {
    const p = wide[i], q = wide[(i + 1) % n], { ox, oz, way } = walls[i], [a, b] = way > 0 ? [q, p] : [p, q];
    pos.push(a.x, low, a.y, b.x, low, b.y, b.x, high, b.y, a.x, low, a.y, b.x, high, b.y, a.x, high, a.y);
    for (let k = 0; k < 6; k++) nor.push(ox, 0, oz);
    // Under it, back to the wall, at a slant (see `foot`).
    const [c, d] = [a, b].map((v) => (v === p ? i : (i + 1) % n) * 2);
    pos.push(a.x, low, a.y, ring[c], low - PAST, ring[c + 1], b.x, low, b.y, b.x, low, b.y, ring[c], low - PAST, ring[c + 1], ring[d], low - PAST, ring[d + 1]);
    for (let k = 0; k < 6; k++) nor.push(ox * Math.SQRT1_2, -Math.SQRT1_2, oz * Math.SQRT1_2);
  }
  for (const face of THREE.ShapeUtils.triangulateShape(wide, [])) {
    const [a, b, c] = face.map((i) => wide[i]), turned = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) > 0, up = turned ? [a, c, b] : [a, b, c];
    for (const p of up) { pos.push(p.x, high, p.y); nor.push(0, 1, 0); }
  }
  return geometry(pos, nor);
}

/**
 * Puts the operator's mark on a building. With the `renderer` it looks at the roof first, once, and keeps clear of what
 * stands there; without it the roof is taken for flat.
 */
export function installHeadquarters(site: Site, scene: THREE.Object3D, renderer?: THREE.WebGLRenderer): Headquarters {
  const out = site.doorOut, yaw = Math.atan2(out.x, out.z), top = site.top.y, tall = top - site.door.y;
  // (Without an outline: a plain square around its middle.)
  const [cu, cv] = across(site.center.x, site.center.z, out);
  const ring = site.footprint && site.footprint.length >= 6 ? site.footprint : [[-6, -6], [6, -6], [6, 6], [-6, 6]].flatMap(([u, v]) => { const p = inCity(cu + u, cv + v, out); return [p.x, p.z]; });
  const roof = survey(site, ring, scene, renderer), place = seat(roof, across(-UP.x, -UP.y, out)), middle = inCity(roof.u0 + place.i * roof.step, roof.v0 + place.j * roof.step, out);
  const size = THREE.MathUtils.clamp(place.half * roof.step * 1.66, 3.4, 26), high = THREE.MathUtils.clamp(size * 0.3, 1.5, 6.6), base = top + Math.max(LID + Math.max(1, size * 0.07), place.under + 0.6);
  const turns = Math.round((Math.atan2(UP.x, -UP.y) + yaw) / (Math.PI / 2));

  const move = (g: THREE.BufferGeometry, x: number, y: number, z: number, turn: number, lean = 0) => g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(lean, turn, 0, 'YXZ')).setPosition(x, y, z));
  const walls = wallsOf(ring), covered = covers(roof), from = top + (place.from || (covered ? LID - 0.1 : 0));
  const white = [move(tile(size, high, turns), middle.x, base, middle.z, yaw)], black = [move(foot(size, base - from), middle.x, from, middle.z, yaw)];
  if (covered) black.push(lid(ring, walls, top - 0.34, top + LID));
  // The band and the wash of color a project wears (marks.ts) come off for as long: from far away they would shine through the dark roof.
  const crown = covered ? scene.getObjectByName(`repo:${site.repo.name}`)?.getObjectByName('project-crown') : undefined;
  if (crown) crown.visible = false;

  // High on each side of a tall building. On two of them it has a plaque with its initials, and the face goes over that.
  const long = walls.filter((w) => w.len >= 4);
  const taken = new Set<Wall>();
  if (site.footprint && tall > 22 && long.length) for (const [dx, dz] of [[out.x, out.z], [-out.x, -out.z], [out.z, -out.x], [-out.z, out.x]]) {
    const faces = (w: Wall) => (w.ox * dx + w.oz * dz) * Math.min(w.len, 30), w = long.reduce((a, b) => (faces(b) > faces(a) ? b : a)), s = Math.min(w.len * 0.6, 22, tall * 0.3);
    if (taken.has(w) || s < 3.5 || (taken.size > 1 && w.ox * dx + w.oz * dz < 0.8)) continue;
    taken.add(w);
    // (A neighbor stands right there: nobody would see it.)
    const [u, v] = across(w.x + w.ox * 2, w.z + w.oz * 2, out), beside = roof.seen?.[Math.floor((v - roof.v0) / roof.step) * roof.n + Math.floor((u - roof.u0) / roof.step)] ?? NaN;
    if (beside > top - s - 2.6) continue;
    // (So much larger than the plaque that its round corners cover the square ones.)
    white.push(move(tile(s * 1.14, 0.8, 0, false), w.x + w.ox * 0.4, top - s / 2 - 2.6, w.z + w.oz * 0.4, Math.atan2(w.ox, w.oz), Math.PI / 2));
  }

  const map = pictureOf(() => {
    const sheet = document.createElement('canvas');
    sheet.width = sheet.height = 1024;
    const g = sheet.getContext('2d')!;
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 1024, 1024);
    // (Its ink a little lighter than on a page: what is darkest here loses its last light on the way to the screen.)
    paintOperator(g, 512 - 512 * FACE, 512 - 512 * FACE, 1024 * FACE, '#363633');
    return sheet;
  });
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 16;
  // The sky makes everything in the shade blue: a little light of their own keeps the white white and the black black.
  const skin = new THREE.MeshStandardMaterial({ color: 0xbfb9ad, map, emissive: 0xfff7ea, emissiveMap: map, roughness: 0.6 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a2926, emissive: 0x33302b, roughness: 0.9 });
  const group = new THREE.Group();
  group.name = 'headquarters';
  const meshes = [new THREE.Mesh(mergeGeometries(white)!, skin), new THREE.Mesh(mergeGeometries(black)!, dark)];
  for (const part of [...white, ...black]) part.dispose();
  for (const mesh of meshes) { mesh.castShadow = mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; group.add(mesh); }
  scene.add(group);
  const update = (night: number) => { skin.emissiveIntensity = 0.56 - 0.06 * night; dark.emissiveIntensity = 1 - 0.6 * night; };
  update(0);
  return {
    group, top: new THREE.Vector3(middle.x, base + high + size * 1.1, middle.z), face: new THREE.Sphere(new THREE.Vector3(middle.x, base + high / 2, middle.z), size * .62), update,
    dispose() {
      group.removeFromParent();
      if (crown) crown.visible = true;
      for (const mesh of meshes) { mesh.geometry.dispose(); mesh.material.dispose(); }
      map.dispose();
    },
  };
}
