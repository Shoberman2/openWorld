// Well-known things that no survey of buildings has: a park on concrete pots, signs, gantries, cranes, a lighthouse, a fountain.
// Places and outlines are OpenStreetMap's, heights the laser survey's of 2014 (meters above the ground beside them) unless a source is named.
import * as THREE from 'three';
import { nightMats, glowMat, solidMat, type Built } from './kit.ts';
import { Parts, both, figure, type P3 } from './monument-parts.ts';
import { lettering } from './monuments-city.ts';
import { ATLAS, atlasPart, crownCards, mergeParts, rng, treeMat } from '../style.ts';
import { BRIDGES, ISLAND, LIFT, PATHS, THEATER, bridgeCorners, edgesOf, halfOf, inBed, islandPlants, islandTop, onIsland } from './monument-island-plan.ts';


/** Little Island (Heatherwick Studio and MNLA, 2021): a park on 132 concrete pots that rise out of the river and widen like tulips. */
export function littleIsland(): Built {
  const p = new Parts(), pot = solidMat('fam-pot', 0xc9c5ba, 0.85, 0), lawn = both('fam-lawn', 0x6f9150, 0.95), wood = solidMat('fam-wood', 0xa98d68, 0.85, 0), walk = both('fam-path', 0xc7bda9, 0.9), steel = solidMat('fam-steel', 0x55585a, 0.6, 0.4), S = 9.4, k = 2;
  // One pot to a square of nine meters; every other row stands half a pot further.
  for (let j = -7; j <= 7; j++) for (let i = -8; i <= 8; i++) {
    const x = (i + (j & 1 ? 0.5 : 0)) * S, z = j * S * 0.93; if (!onIsland(x, z)) continue;
    const under = Math.hypot(x - THEATER[0], z - THEATER[1]) < 17 ? 0.9 : 0, h = islandTop(x, z) - under, c = Math.min(4.4, h - 0.6), rim = Math.min(...[0, 1, 2, 3, 4, 5].map((a) => islandTop(x + Math.cos(a) * 5.3, z + Math.sin(a) * 5.3) - under), h) - 0.15;
    p.lathe(pot, [0.45, -3, 0.5, h - c, 1.5, h - c * 0.7, 3.4, h - c * 0.32, 5.3, Math.max(rim, h - c * 0.25)], x, 0, z, 6); p.solidBox(x - S / 2, x + S / 2, z - S * 0.47, z + S * 0.47, -1, h + under);
  }
  const quads: P3[][] = [], up = (a: number, b: number, d: number): P3 => [a, islandTop(a, b) + d, b];
  /** A corner of the lawn: where it lies past the edge, it goes to the nearest point of the edge. */
  const lawnAt = (x: number, z: number): P3 => { if (onIsland(x, z)) return up(x, z, 0.1); let best = Infinity, u = x, v = z; for (let i = 0, j = ISLAND.length - 2; i < ISLAND.length; j = i, i += 2) { const dx = ISLAND[i] - ISLAND[j], dz = ISLAND[i + 1] - ISLAND[j + 1], t = Math.min(1, Math.max(0, ((x - ISLAND[j]) * dx + (z - ISLAND[j + 1]) * dz) / (dx * dx + dz * dz))), a = ISLAND[j] + dx * t, b = ISLAND[j + 1] + dz * t, d = Math.hypot(a - x, b - z); if (d < best) { best = d; u = a; v = b; } } return up(u, v, 0.1); };
  for (let x = -66; x < 66; x += k) for (let z = -68; z < 68; z += k) if (onIsland(x + k / 2, z + k / 2) && Math.hypot(x + k / 2 - THEATER[0], z + k / 2 - THEATER[1]) > THEATER[2]) quads.push([lawnAt(x, z), lawnAt(x, z + k), lawnAt(x + k, z + k), lawnAt(x + k, z)]);
  // Paths (OpenStreetMap's): in from the bridges, around the lawns, up to the three lookouts. Strips of one width with mitred joints, round at their ends, that
  // follow the hill; a low edge closes them to the lawn.
  const strips: P3[][] = [], lay = (x: number, z: number): P3 => up(x, z, LIFT);
  PATHS.forEach((l, i) => {
    const { left, right } = edgesOf(l, halfOf(i)), n = l.length / 2, L = (q: number) => lay(left[q * 2], left[q * 2 + 1]), R = (q: number) => lay(right[q * 2], right[q * 2 + 1]), M = (q: number) => lay(l[q * 2], l[q * 2 + 1]), low = ([x, y, z]: P3): P3 => [x, y - 0.14, z];
    for (let q = 0; q + 1 < n; q++) { strips.push([L(q), M(q), M(q + 1)], [L(q), M(q + 1), L(q + 1)], [M(q), R(q), R(q + 1)], [M(q), R(q + 1), M(q + 1)]); strips.push([L(q), L(q + 1), low(L(q + 1)), low(L(q))], [R(q + 1), R(q), low(R(q)), low(R(q + 1))]); }
    for (const [e, o] of [[0, 1], [n - 1, n - 2]]) { const [x, z] = [l[e * 2], l[e * 2 + 1]], a0 = Math.atan2(z - l[o * 2 + 1], x - l[o * 2]), at = (q: number) => lay(x + Math.cos(a0 + (q / 8 - 0.5) * Math.PI) * halfOf(i), z + Math.sin(a0 + (q / 8 - 0.5) * Math.PI) * halfOf(i)); for (let q = 0; q < 8; q++) strips.push([M(e), at(q + 1), at(q)]); }
  });
  p.faces(lawn, quads); p.faces(walk, strips); p.cyl(pot, 15.5, 15.5, 0.5, -26, 4.1, -35, 24);
  // The theater: benches in half rings that look at the river.
  for (let i = 0; i < 7; i++) p.add(wood, new THREE.RingGeometry(6 + i * 1.4, 7.4 + i * 1.4, 18, 1, -0.6, Math.PI + 1.2).rotateX(-Math.PI / 2).rotateY(-1).translate(-26, 5.1 + i * 0.42, -35)); p.cyl(wood, 6, 6, 0.3, -26, 4.7, -35, 18);
  // Two bridges to the shore (OpenStreetMap: 8.4 and 8.9 m wide), up from the walk along the river; rails on both sides.
  for (const bridge of BRIDGES) { const { half: w, line: l } = bridge;
    const all = Math.hypot(l[2] - l[0], l[3] - l[1]), corners = bridgeCorners(bridge), at = (i: number): P3 => corners[i / 2];
    // Its deck and its rails turn the corner with a mitred joint.
    const n = onIsland(l[2], l[3]) ? 2 : 3, line = l.slice(0, n * 2), deck = edgesOf(line, w), rail = edgesOf(line, w * 0.96), P = (e: number[], i: number, h: number): P3 => [e[i * 2], corners[i][1] + h, e[i * 2 + 1]], faces: P3[][] = [];
    for (let i = 0; i + 1 < n; i++) {
      const L = deck.left, R = deck.right, o = i + 1; faces.push([P(L, i, 0.25), P(R, i, 0.25), P(R, o, 0.25), P(L, o, 0.25)], [P(L, i, -0.25), P(L, o, -0.25), P(R, o, -0.25), P(R, i, -0.25)], [P(L, i, 0.25), P(L, o, 0.25), P(L, o, -0.25), P(L, i, -0.25)], [P(R, i, 0.25), P(R, i, -0.25), P(R, o, -0.25), P(R, o, 0.25)]);
      for (const e of [rail.left, rail.right]) { const on = (f: number, h: number): P3 => { const A = P(e, i, h), B = P(e, o, h); return [A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f, A[2] + (B[2] - A[2]) * f]; }, m = Math.round(Math.hypot(e[o * 2] - e[i * 2], e[o * 2 + 1] - e[i * 2 + 1]) / 3); for (const h of [0.6, 1.2]) p.bar(steel, on(0, h), on(1, h), 0.07); for (let q = 0; q <= m; q++) p.rod(steel, on(q / m, 0), on(q / m, 1.2), 0.04, 4, true); }
    }
    p.faces(walk, faces);
    for (let i = 1; i < 6; i++) { const t = i / 6, [x0, y0, z0] = at(0), [x1, y1, z1] = at(2); p.cyl(pot, 0.4, 0.5, y0 + (y1 - y0) * t + 2.8, x0 + (x1 - x0) * t, -3, z0 + (z1 - z0) * t, 8); }
    for (let i = 0; i < 12; i++) { const t = (i + 0.5) / 12, [x0, y0, z0] = at(0), [x1, y1, z1] = at(2), h = all / 24, ux = (x1 - x0) / all, uz = (z1 - z0) / all, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t, y = y0 + (y1 - y0) * t; p.solid([x - ux * h + uz * w, z - uz * h - ux * w, x + ux * h + uz * w, z + uz * h - ux * w, x + ux * h - uz * w, z + uz * h + ux * w, x - ux * h - uz * w, z - uz * h + ux * w], y - 0.5, y + 0.2); }
  }
  // Shrubs and grasses in the beds, of the same leaves as the city's trees: two shapes, drawn many times over, and only from near. (The trees stand in the
  // map's tile, with all others: build/chunk.ts.)
  const b = p.done(), { shrubs, grasses } = islandPlants(), r = rng(55), m4 = new THREE.Matrix4(), turn = new THREE.Quaternion(), color = new THREE.Color();
  const shrub = mergeParts([crownCards(r, new THREE.Vector3(0, 0.5, 0), 0.62, 0.5, 11, 0.62, ATLAS.leaf)]), blade = (a: number) => atlasPart(new THREE.PlaneGeometry(0.9, 0.8).translate(0, 0.34, 0).rotateY(a), ATLAS.needle, 0xffffff), tuft = mergeParts([0, 1.05, 2.1].map(blade));
  // The ground of the beds is darker than the lawn, and goes over into it.
  const turf = b.group.children.find((o) => (o as THREE.Mesh).material === lawn) as THREE.Mesh, at = turf.geometry.getAttribute('position'), tones = new Float32Array(at.count * 3);
  for (let i = 0; i < at.count; i++) { let n = 0; for (const [u, v] of [[0, 0], [1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]]) if (inBed(at.getX(i) + u, at.getZ(i) + v)) n += 0.2; tones.set([1 - n * 0.32, 1 - n * 0.27, 1 - n * 0.4], i * 3); }
  turf.geometry.setAttribute('color', new THREE.BufferAttribute(tones, 3)); (lawn as THREE.MeshStandardMaterial).vertexColors = true;
  for (const [name, geo, list, tint] of [['shrubs', shrub, shrubs, [0.9, 1.05, 0.8]], ['grasses', tuft, grasses, [1.5, 1.4, 0.85]]] as const) {
    const im = new THREE.InstancedMesh(geo, treeMat, list.length); im.name = `island-${name}`; im.receiveShadow = true;
    list.forEach(([x, z, size, a], i) => { const v = 0.8 + ((i * 0.618) % 1) * 0.4; im.setMatrixAt(i, m4.compose(new THREE.Vector3(x, islandTop(x, z) + 0.05, z), turn.setFromAxisAngle(new THREE.Vector3(0, 1, 0), a), new THREE.Vector3(size, size * (0.85 + ((i * 0.37) % 1) * 0.4), size))); im.setColorAt(i, color.setRGB(tint[0] * v, tint[1] * v, tint[2] * v)); });
    im.computeBoundingSphere(); b.group.add(im); b.detail.push(im);
  }
  return b;
}

/** The Pepsi-Cola sign (1940, a landmark): red letters 13.4 m high at both ends of the word (44 feet), a bottle of 15 m (50 feet), read from the river. x: toward the river is west. */
export function pepsiSign(): Built {
  const p = new Parts(), steel = solidMat('fam-steel', 0x55585a, 0.6, 0.4), red = '#c8202c', H = 21.4;
  const word = lettering('fam-pepsi', [{ text: 'Pepsi·Cola', font: 'italic 700 $px "Brush Script MT", "Snell Roundhand", cursive' }], red, 38, 15, 2.6);
  p.quad(word, [[-0.6, 5.6, -24.5], [-0.6, 5.6, 13.5], [-0.6, 20.6, 13.5], [-0.6, 20.6, -24.5]], [0, 1, 1, 0], [0, 0, 1, 1]);
  // The bottle at its right end: glass, label, cap. After dark it is lit as well.
  const lit = (key: string, color: number, night: number) => { const m = solidMat(key, color, 0.5, 0.1); if (m.userData.glow === undefined) { m.emissive.setHex(color); m.emissiveIntensity = 0; m.userData.day = 0; m.userData.glow = night; nightMats.push(m); } return m; };
  p.lathe(lit('fam-bottle', 0x6b3524, 0.8), [0.1, 0, 2, 0, 2.1, 4, 1.8, 6, 2, 8.4, 1.5, 10.4, 0.7, 12.6, 0.65, 14.2], -0.6, 5.4, 19.6, 14); p.cyl(lit('fam-label', 0xf2efe8, 0.7), 2.14, 2.14, 3, -0.6, 7, 19.6, 14); p.cyl(lit('fam-red', 0xc8202c, 2), 0.85, 0.75, 0.8, -0.6, 19.6, 19.6, 12);
  // The frame behind it: posts, rails, struts to the ground.
  for (let z = -24; z <= 24; z += 6) { p.rod(steel, [0, 0, z], [0, H, z], 0.14, 5); p.rod(steel, [4.4, 0, z], [0, 14, z], 0.1, 5, true); p.solidBox(-0.2, 0.2, z - 0.2, z + 0.2, 0, 4); }
  for (const y of [5.2, 9, 13, 17, H]) p.bar(steel, [0, y, -24.6], [0, y, 24.6], 0.16);
  return p.done();
}

/** The Silvercup sign on the roof of the old bakery, now film studios: 40 m long, from 31.8 to 43.5 m over the street; it reads from the Queensboro Bridge, to the west. */
export function silvercupSign(): Built {
  const p = new Parts(), steel = solidMat('fam-steel', 0x55585a, 0.6, 0.4);
  const word = lettering('fam-silvercup', [{ text: 'SILVERCUP', font: '900 $px Arial, sans-serif' }, { text: 'STUDIOS', font: '900 $px Arial, sans-serif' }], '#d02a2a', 40, 11.7);
  p.quad(word, [[-0.4, 31.8, -20], [-0.4, 31.8, 20], [-0.4, 43.5, 20], [-0.4, 43.5, -20]], [0, 1, 1, 0], [0, 0, 1, 1]);
  for (let z = -20; z <= 20; z += 5) { p.rod(steel, [0, 0, z], [0, 43.5, z], 0.13, 5); p.rod(steel, [5.5, 23, z], [0, 38, z], 0.1, 5, true); } for (const y of [26, 31.6, 37.6, 43.5]) p.bar(steel, [0, y, -20], [0, y, 20], 0.16);
  p.solidBox(-0.3, 0.3, -20, 20, 23, 43.5); return p.done();
}

/** Two gantries that lifted freight cars between barges and rails (1925), black steel, "LONG ISLAND" in red toward the river; 38 m from end to end, towers 17 m high, the beam at 10.8 m. */
export function gantries(): Built {
  const p = new Parts(), steel = solidMat('fam-gantry', 0x2c2f31, 0.6, 0.4), house = solidMat('fam-gantry-house', 0x3a3d3f, 0.75, 0.2);
  for (const c of [-11.5, 11.5]) {
    for (const e of [-1, 1]) {
      const z = c + e * 5.4;
      for (const x of [-1.9, 1.9]) { p.bar(steel, [x, 0, z - 0.9], [x, 15.6, z - 0.9], 0.34); p.bar(steel, [x, 0, z + 0.9], [x, 15.6, z + 0.9], 0.34); for (let y = 0.6; y < 10; y += 3.4) p.bar(steel, [x, y, z - 0.9], [x, y + 3.4, z + 0.9], 0.14, 0.14, true); }
      for (const y of [4, 7.4, 10.8]) for (const q of [-0.9, 0.9]) p.bar(steel, [-1.9, y, z + q], [1.9, y, z + q], 0.2, 0.2, true);
      p.span(house, -2.3, 2.3, 10.8, 15.2, z - 1.5, z + 1.5); p.gable(house, house, -2.3, 2.3, z - 1.5, z + 1.5, 15.2, 1.7, 'z', 0.2); p.solidBox(-2.1, 2.1, z - 1.1, z + 1.1, 0, 15);
    }
    p.span(steel, -1.7, 1.7, 8.8, 10.8, c - 7.4, c + 7.4);
    const sign = lettering('fam-long-island', [{ text: 'LONG ISLAND', font: '700 $px Arial, sans-serif' }], '#d23a2e', 13.4, 1.8);
    p.quad(sign, [[-1.76, 8.9, c - 6.7], [-1.76, 8.9, c + 6.7], [-1.76, 10.7, c + 6.7], [-1.76, 10.7, c - 6.7]], [0, 1, 1, 0], [0, 0, 1, 1]);
  }
  return p.done();
}

/** The Little Red Lighthouse at Jeffrey's Hook (1880, here since 1921): plates of cast iron, 12.2 m (40 feet) to the top of its lantern. */
export function littleRedLighthouse(): Built {
  const p = new Parts(), red = solidMat('fam-lh-red', 0xb3202c, 0.55, 0.15), white = solidMat('fam-lh-white', 0xe9e8e3, 0.6, 0.1), dark = solidMat('fam-lh-dark', 0x2b3036, 0.4, 0.2);
  p.cyl(solidMat('fam-lh-base', 0x9b978d, 0.95, 0), 3.6, 3.5, 0.5, 0, -0.1, 0, 20); p.lathe(red, [2.35, 0, 2.35, 0.5, 2.15, 0.6, 1.75, 8.2, 2.1, 8.6, 2.3, 8.8], 0, 0.4, 0, 20); p.cyl(red, 2.4, 2.4, 0.15, 0, 9.2, 0, 20);
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; p.rod(red, [Math.cos(a) * 2.3, 9.3, Math.sin(a) * 2.3], [Math.cos(a) * 2.3, 10.2, Math.sin(a) * 2.3], 0.03, 4, true); } p.add(red, new THREE.TorusGeometry(2.3, 0.04, 4, 20).rotateX(Math.PI / 2).translate(0, 10.2, 0), true);
  p.cyl(white, 1.05, 1.05, 0.7, 0, 9.3, 0, 10); p.cyl(dark, 1, 1, 1.1, 0, 10, 0, 10); p.lathe(red, [1.25, 0, 0.3, 0.8, 0.12, 0.9, 0.05, 1.15], 0, 11.1, 0, 10);
  for (const [a, y] of [[1.6, 3.2], [1.6, 6], [-1.2, 4.6]]) p.box(dark, 0.4, 0.9, 0.2, Math.sin(a) * 2, y, Math.cos(a) * 2, a, true); p.box(dark, 0.9, 1.9, 0.2, 0, 0.5, 2.32, 0, true);
  p.solidBox(-2.1, 2.1, -2.1, 2.1, 0, 12); return p.done();
}

/** The Bethesda Fountain: a basin 28 m wide, two bowls, the Angel of the Waters (Emma Stebbins, 1873), 8.5 m high. */
export function bethesdaFountain(): Built {
  const p = new Parts(), stone = solidMat('fam-bluestone', 0xb7ae9c, 0.9, 0), bronze = solidMat('fam-bronze', 0x4d5a50, 0.55, 0.4), water = solidMat('fam-water', 0x4b6a70, 0.15, 0.1);
  p.lathe(stone, [13.1, 0, 13.1, 0.55, 14.1, 0.55, 14.1, 0.35, 14.3, 0.3, 14.3, 0], 0, 0, 0, 40); p.cyl(water, 13.2, 13.2, 0.32, 0, 0, 0, 40);
  p.lathe(stone, [2.4, 0, 2.2, 0.8, 1.3, 1.1, 1.2, 2, 3.4, 2.5, 3.5, 2.75, 3.2, 2.7, 0.9, 2.5], 0, 0, 0, 20); p.lathe(bronze, [0.8, 2.5, 0.7, 4.2, 1.7, 4.7, 1.75, 4.9, 0.6, 4.9, 0.5, 5.6, 0.1, 5.7], 0, 0, 0, 16);
  for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2 + 0.78; figure(p, bronze, Math.cos(a) * 0.95, 2.6, Math.sin(a) * 0.95, 0.75, a); }
  figure(p, bronze, 0, 5.6, 0, 2.4, Math.PI, { wings: true, arm: true }); p.solidBox(-3, 3, -3, 3, 0, 8);
  return p.done();
}

/** Four Freedoms Park (Louis Kahn, built 2012), the end of it: the "room", a square of 22 m (72 feet) that stands in the river. Floor 3.7 m over the sea, walls of white
 * granite 3.66 m high (12 feet) and 1.83 m thick, in blocks as wide with a gap of an inch between them, open to the south, where the floor goes down two steps; the bust
 * of Roosevelt in its niche before it; the low walls along both sides of the park. Plan: OpenStreetMap; heights: laser scan of 2021. y = 0 is the floor. */
export function fourFreedoms(): Built {
  const p = new Parts(), stone = solidMat('fam-granite', 0xe2dfd6, 0.85, 0), gap = solidMat('fam-granite-gap', 0x6f6c65, 0.95, 0), bronze = solidMat('fam-bronze', 0x4d5a50, 0.55, 0.4), S = 22, H = 3.66, D = 1.83;
  // From its northern corner: `a` along the walls to the south, `b` across to the east.
  const at = (a: number, b: number): [number, number] => [-2.9 - 0.592 * a + 0.806 * b, -13.6 + 0.806 * a + 0.592 * b], turn = Math.atan2(-0.592, 0.806);
  const block = (m: THREE.Material, a0: number, a1: number, b0: number, b1: number, y0: number, y1: number, solid = true) => { const [x, z] = at((a0 + a1) / 2, (b0 + b1) / 2); p.box(m, b1 - b0, y1 - y0, a1 - a0, x, y0, z, turn); if (solid) p.solid([...at(a0, b0), ...at(a0, b1), ...at(a1, b1), ...at(a1, b0)], y0, y1); };
  block(stone, 0, 17.8, 0, S, -7, 0); block(stone, 17.8, 19.9, 0, S, -7, -0.5); block(stone, 19.9, S, 0, S, -7, -1);
  /** A wall of single blocks over a dark core. */
  const wall = (a0: number, a1: number, b0: number, b1: number) => {
    const along = a1 - a0 > b1 - b0, n = Math.round((along ? a1 - a0 : b1 - b0) / D), w = (along ? a1 - a0 : b1 - b0) / n; block(gap, a0 + 0.06, a1 - 0.06, b0 + 0.06, b1 - 0.06, -1, H - 0.05);
    for (let i = 0; i < n; i++) { const e = i * w + 0.0125, f = (i + 1) * w - 0.0125; if (along) block(stone, a0 + e, a0 + f, b0, b1, a0 + e > 17.7 ? -1 : 0, H, false); else block(stone, a0, a1, b0 + e, b0 + f, 0, H, false); }
  };
  wall(0, S, 0, D); wall(0, S, S - D, S); wall(0, D, D, 5.5); wall(0, D, S - 4.7, S - D);
  // The block of the bust, open to the north: a back and two cheeks.
  const niche = (ring: number[], h: number) => { const s = new THREE.Shape(); for (let i = 0; i < ring.length; i += 2) i ? s.lineTo(ring[i], -ring[i + 1]) : s.moveTo(ring[i], -ring[i + 1]); p.add(stone, new THREE.ExtrudeGeometry(s, { depth: h + 0.3, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, -0.3, 0)); p.solid(ring, 0, h); };
  niche([4.3, -8.2, 6.4, -11.2, 7, -10.8, 5.3, -8.4, 7.9, -6.6, 9.5, -9, 9.5, -8.9, 7.4, -6], H);
  p.lathe(bronze, [0.1, 0, 0.55, 0.1, 0.5, 0.7, 0.24, 0.95, 0.36, 1.25, 0.34, 1.6, 0.1, 1.85], 7.2, 1.6, -8.8, 10); p.box(stone, 1.4, 1.7, 1.4, 7.2, -0.1, -8.8, 0.62);
  // The walls along the promenades: their top 1 m over the walk, 4.7 m over the sea at the room, 5.5 where the lawn begins, 4.6 at the northern end.
  for (const l of [[3.6, 1, -13.3, 8, 1.1, -22.8, 27.3, 1.8, -59.4, 84.3, 0.9, -180.3], [12.2, 1, -6.7, 19, 1.1, -12.9, 49.2, 1.9, -43.7, 147.5, 0.9, -133.7]])
    for (let i = 0; i + 5 < l.length; i += 3) { const A = l.slice(i, i + 3) as P3, B = l.slice(i + 3, i + 6) as P3, w = Math.hypot(B[0] - A[0], B[2] - A[2]), u = ((B[2] - A[2]) / w) * 0.5, v = (-(B[0] - A[0]) / w) * 0.5; p.bar(stone, [A[0], A[1] - 1.5, A[2]], [B[0], B[1] - 1.5, B[2]], 1, 3); p.solid([A[0] - u, A[2] - v, B[0] - u, B[2] - v, B[0] + u, B[2] + v, A[0] + u, A[2] + v], -2, Math.min(A[1], B[1])); }
  return p.done();
}

/** The Revson Fountain on Lincoln Center's plaza (Philip Johnson, 1964; Diller Scofidio + Renfro and WET, 2009): a bench of dark granite, a disk 13 m across and 0.62 m high
 * around a round table of water, and the plaza's pattern: three rings and twelve spokes of light stone on dark, 58 by 45 m. Measured in the aerial photograph of 2024 and
 * the laser scan of 2021. Its water rises and falls (up to 18 m at its highest); here it stands as it often does, an outer ring knee high and the middle at some 3.5 m. x: across town, z: along Broadway. */
export function revsonFountain(): Built {
  const p = new Parts(), dark = solidMat('rev-dark', 0x55565a, 0.85, 0), light = solidMat('rev-light', 0xc4ab8b, 0.9, 0), bench = solidMat('rev-bench', 0x1d1f23, 0.25, 0.2), water = solidMat('rev-water', 0x38474f, 0.1, 0.2), A = 29, B = 22.6;
  // (The squares of the map are drawn with a pull toward the eye; the pattern pulls a little more, or it is lost from farther off.)
  [dark, light].forEach((m, i) => { m.polygonOffset = true; m.polygonOffsetFactor = -8 - i; m.polygonOffsetUnits = -16 - i * 2; });
  p.span(dark, -A, A, -0.7, 0.05, -B, B);
  const flat = (r0: number, r1: number, n: number, from: number, all: number) => p.add(light, new THREE.RingGeometry(r0, r1, n, 1, from, all).rotateX(-Math.PI / 2).translate(0, 0.075, 0));
  for (const [r0, r1] of [[6.5, 7.5], [9.5, 10.8], [14, 15.4], [20.4, 21.9]]) flat(r0, r1, 60, 0, Math.PI * 2);
  // Twelve spokes, wider toward their ends, out to the edge of the dark field.
  const strips: P3[][] = []; for (let i = 0; i < 12; i++) { const a = (i * Math.PI) / 6, c = Math.cos(a), s = Math.sin(a), R = Math.min(A / Math.abs(c || 1e-9), B / Math.abs(s || 1e-9)), at = (r: number, w: number): P3 => { const x = c * r - s * w, z = s * r + c * w; return [Math.max(-A, Math.min(A, x)), 0.085, Math.max(-B, Math.min(B, z))]; }; strips.push([at(7.2, 0.4), at(R + 1, 0.4 + 0.035 * R), at(R + 1, -0.4 - 0.035 * R), at(7.2, -0.4)]); }
  p.faces(light, strips); for (const e of [-1, 1]) { p.span(light, -A, A, 0, 0.08, e * (B + 0.7) - 0.7, e * (B + 0.7) + 0.7); }
  p.cyl(water, 4.55, 4.55, 0.55, 0, 0, 0, 36); p.lathe(bench, [4.9, 0, 4.9, 0.36, 6.5, 0.42, 6.5, 0.62, 4.5, 0.62, 4.5, 0.4], 0, 0, 0, 48);
  // Water: jets in three rings, white by day, lit from below at night.
  const jet = glowMat('rev-jet', 0xdfeaf0, 0.75, 1.3), ring = (n: number, r: number, h: number, w: number) => { for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, k = 0.85 + ((i * 0.618) % 1) * 0.3; p.lathe(jet, [w, 0, w * 0.7, h * k * 0.6, w * 1.3, h * k * 0.92, 0.02, h * k], Math.cos(a) * r, 0.5, Math.sin(a) * r, 5, h < 1.5); } };
  ring(40, 4.05, 0.9, 0.06); ring(20, 2.6, 2.2, 0.09); ring(8, 1.1, 3.4, 0.12);
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, b = ((i + 1) / 12) * Math.PI * 2; p.solid([Math.cos(a) * 6.5, Math.sin(a) * 6.5, Math.cos(b) * 6.5, Math.sin(b) * 6.5, 0, 0], 0, 0.62); }
  return p.done();
}

/** The Navy Yard's portal cranes at dry docks 5 and 6: where the laser survey saw them, their tops 40 to 48 m over the quay. */
const CRANES: [number, number, number, number][] = [[-26, 6, 43.7, 40], [7, 33, 48.1, 130], [20, 22, 47, 205], [20, -73, 40.3, 300]];
export function navyYardCranes(): Built {
  const p = new Parts(), blue = solidMat('fam-crane', 0x7c8c93, 0.65, 0.3), cab = solidMat('fam-crane-cab', 0xb7b4a8, 0.7, 0.1);
  for (const [x, z, top, turn] of CRANES) {
    for (const a of [-1, 1]) for (const b of [-1, 1]) p.bar(blue, [x + a * 5, 0, z + b * 5], [x + a * 2.6, 13, z + b * 2.6], 0.8); for (const e of [-1, 1]) { p.bar(blue, [x - 5, 0.8, z + e * 5], [x + 5, 0.8, z + e * 5], 0.8, 0.8); p.bar(blue, [x + e * 3.6, 8, z - 3.6], [x + e * 3.6, 8, z + 3.6], 0.5); }
    p.cyl(blue, 3.2, 3.2, 1, x, 13, z, 14); const t = (turn * Math.PI) / 180, s = Math.sin(t), c = Math.cos(t), at = (u: number, y: number, v = 0): P3 => [x + s * u + c * v, y, z - c * u + s * v];
    p.box(cab, 5, 4.6, 8, x - s * 1.5, 14, z + c * 1.5, -t); for (const e of [-1, 1]) { p.bar(blue, at(2.4, 16, e * 1.6), at(21, top, e * 0.5), 0.45); p.bar(blue, at(0.6, 18.4, e * 1.4), at(-1, 27, 0), 0.35); } p.bar(blue, at(-4.6, 18.4), at(-1, 27), 0.35); p.bar(blue, at(-1, 27), at(21, top), 0.12, 0.12, true);
    for (let i = 1; i < 6; i++) { const q = i / 6; p.bar(blue, at(2.4 + 18.6 * q, 16 + (top - 16) * q, -(1.6 - 1.1 * q)), at(2.4 + 18.6 * q, 16 + (top - 16) * q, 1.6 - 1.1 * q), 0.2, 0.2, true); } p.rod(blue, at(21, top), at(21, 6), 0.06, 4, true);
    p.solidBox(x - 5.4, x + 5.4, z - 5.4, z + 5.4, 0, 18);
  }
  return p.done();
}

export const FAMOUS_BUILDERS: Record<string, () => Built> = { littleIsland, pepsiSign, silvercupSign, gantries, littleRedLighthouse, bethesdaFountain, fourFreedoms, revsonFountain, navyYardCranes };
