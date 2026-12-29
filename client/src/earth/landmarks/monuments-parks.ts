// Monuments in the parks: the glass house of the Botanical Garden in the Bronx, and what stands in Flushing Meadows. Measured in the laser
// survey of 2014 (heights over the ground beside them), their parts after photographs.
import * as THREE from 'three';
import { chamfer, solidMat, type Built } from './kit.ts';
import { Parts, arched, both, inArch, pattern, type P3 } from './monument-parts.ts';

/**
 * The Enid A. Haupt Conservatory (Lord & Burnham, 1902): white iron and glass. A round palm house with a dome on a dome in the middle of a long
 * front, a pavilion at each of its ends, and from there wings that turn back around a court with two pools. x: out of the front door.
 */
export function hauptConservatory(): Built {
  const p = new Parts(), white = solidMat('mon-iron-white', 0xe9ebe8, 0.55, 0.05), stone = solidMat('mon-haupt-stone', 0xb9b3a6, 0.9, 0), water = solidMat('mon-dark-water', 0x1d2a2c, 0.12, 0.1);
  const bar = 0xeef0ee, sky = 0xb4c4cb, deep = 0x55656a;
  // Roof glass: panes 0.6 by 1.2 m between white bars, a rib every fourth. Wall glass: posts, a sill, a row of small panes on top.
  const roof = pattern('mon-glass-roof', 2.4, 2.4, [96, 96], (x, y) => (Math.min(x, 2.4 - x) < 0.07 || Math.abs((x % 0.6) - 0.3) > 0.275 || y % 1.2 < 0.045 ? bar : sky), 0.25, 0.1);
  const pane = pattern('mon-glass-wall', 1.5, 3.1, [64, 128], (x, y) => (y < 0.75 || y > 2.95 || Math.min(x, 1.5 - x) < 0.09 || Math.abs(y - 2.25) < 0.05 || (y > 2.25 && Math.abs((x % 0.5) - 0.25) > 0.225) ? bar : deep), 0.3, 0.1);
  // The palm house's bays: a round-headed window with a fan of bars between flat posts.
  const W = 3.6, bay = pattern('mon-glass-bay', W, 8, [96, 192], (x, y) => {
    const q = x - W / 2; if (!inArch(q, y, 1.4, 1.1, 5)) return y > 6.7 && y < 6.85 ? 0xc6cac8 : bar;
    if (Math.abs(y - 5) < 0.09 || Math.abs(y - 3.6) < 0.05) return bar;
    if (y > 5) { const r = Math.hypot(q, y - 5), a = Math.atan2(y - 5, q); return Math.abs(r - 0.6) < 0.05 || (r > 0.6 && Math.abs(((a * 7) / Math.PI) % 1 - 0.5) > 0.42) ? bar : deep; }
    return Math.abs(Math.abs(q) - 0.47) < 0.05 ? bar : deep;
  }, 0.35, 0.1);
  p.cyl(stone, 16.9, 16.9, 1.2, 0, -0.9, 0, 56); p.turned(bay, [16.2, 0.2, 16.2, 7.4], 0, 0, 56, 28, W);
  p.lathe(white, [16.2, 7.2, 16.75, 7.45, 16.75, 7.9, 15.4, 8.05], 0, 0, 0, 56);
  p.turned(roof, [15.5, 8, 14.6, 9.3, 13.1, 11, 11.3, 12.7, 9.3, 14.3, 7, 15.9], 0, 0, 56, 28, 2.4);
  p.turned(pane, [7, 15.9, 7, 19], 0, 0, 42, 28, 1.5); p.lathe(white, [7, 18.7, 7.35, 18.95, 7.35, 19.3, 6.6, 19.4], 0, 0, 0, 42); p.lathe(white, [7, 15.8, 7.3, 15.9, 7.3, 16.1, 7, 16.2], 0, 0, 0, 42);
  p.turned(roof, [6.7, 19.4, 6.1, 20.4, 5.1, 21.5, 3.7, 22.6, 2.1, 23.4, 1, 23.8], 0, 0, 42, 14, 2.4);
  p.cyl(white, 0.9, 0.9, 1.1, 0, 23.7, 0, 12); p.lathe(white, [1.15, 0, 1.1, 0.2, 0.7, 0.7, 0.18, 1, 0.12, 1.9, 0, 2], 0, 24.7, 0, 12);
  // The portico: an arched door between pairs of columns, its name on the frieze, a balustrade on top, lower bays left and right.
  p.span(stone, 14.5, 20, -0.9, 0.3, -7.2, 7.2);
  for (const e of [-1, 1]) {
    p.span(white, 14.6, 18.4, 0.3, 1, e > 0 ? 3 : -6.9, e > 0 ? 6.9 : -3); p.span(white, 14.6, 18.4, 7.3, 8.8, e > 0 ? 3 : -6.9, e > 0 ? 6.9 : -3); p.span(white, 14.2, 18.8, 8.8, 9.2, e > 0 ? 3 : -7.2, e > 0 ? 7.2 : -3);
    p.wall(bay, 18, e * 4.95 + 1.8, 18, e * 4.95 - 1.8, 0.2, 7.4); p.wall(bay, e > 0 ? 14.6 : 18, e * 6.75, e > 0 ? 18 : 14.6, e * 6.75, 0.2, 7.4);
    p.solidBox(14, 18.4, e > 0 ? 3 : -6.9, e > 0 ? 6.9 : -3, 0, 9.2);
    for (const z of [3.1, 6.6]) p.column(white, 18.9, e * z, 0.3, 7, 0.36, 'ionic', 12); p.span(white, 18.4, 19.4, 7.3, 8.6, e > 0 ? 2.6 : -7.1, e > 0 ? 7.1 : -2.6); p.span(white, 18.3, 19.7, 8.6, 8.9, e > 0 ? 2.5 : -7.3, e > 0 ? 7.3 : -2.5);
  }
  const door = new THREE.Shape([[-3, 0.3], ...arched(1.75, 0.3, 5).map((v) => [v.x, v.y]), [3, 0.3], [3, 8.6], [-3, 8.6]].map(([x, y]) => new THREE.Vector2(x, y)));
  p.add(white, new THREE.ExtrudeGeometry(door, { depth: 0.7, bevelEnabled: false }).rotateY(Math.PI / 2).translate(18.3, 0, 0));
  p.span(white, 14.6, 19.6, 8.6, 9.6, -3.3, 3.3); p.span(white, 14.4, 19.9, 9.6, 9.9, -3.6, 3.6); p.span(white, 19.2, 19.4, 9.9, 10.7, -3.2, 3.2); p.wall(bay, 18.1, 1.8, 18.1, -1.8, 0.2, 7.4);
  const pools: { group: THREE.Group; spots: number[][] }[] = [];
  // A long glass roof over a low wall: eaves, and the curve up to the ridge.
  const side = (half: number, eave: number, ridge: number) => [half, eave, half * 0.86, eave + (ridge - eave) * 0.42, half * 0.62, eave + (ridge - eave) * 0.75, half * 0.32, ridge - (ridge - eave) * 0.06, 0, ridge];
  const hall = (half: number, eave: number, ridge: number, a0: number, a1: number, c: number, along: 'x' | 'z') => {
    p.vault(pane, [half, eave - 3.1, half, eave], a0, a1, c, along, pane); p.vault(roof, side(half, eave, ridge), a0, a1, c, along, roof);
    const w = 0.14; if (along === 'x') { for (const e of [-1, 1]) p.span(white, a0, a1, eave - 0.1, eave + 0.12, c + e * half - w, c + e * half + w); p.span(white, a0, a1, ridge - 0.02, ridge + 0.2, c - 0.2, c + 0.2); p.solidBox(a0, a1, c - half, c + half, 0, ridge - 1.5); }
    else { for (const e of [-1, 1]) p.span(white, c + e * half - w, c + e * half + w, eave - 0.1, eave + 0.12, a0, a1); p.span(white, c - 0.2, c + 0.2, ridge - 0.02, ridge + 0.2, a0, a1); p.solidBox(c - half, c + half, a0, a1, 0, ridge - 1.5); }
  };
  for (const e of [-1, 1]) {
    const run = (a: number, b: number): [number, number] => (e > 0 ? [a, b] : [-b, -a]);
    hall(4.8, 3.1, 7.2, ...run(15.5, 52), 0, 'z');
    // The pavilion at the corner: a crossing with a domed roof and a lantern over it, and a porch to each side.
    const z = e * 63.5, eight = chamfer(2, 2, 0.5);
    for (const [axis, from, to] of [['x', -16, 16], ['z', z - 16, z + 16]] as const) hall(5.2, 4, 7, from, to, axis === 'x' ? z : 0, axis);
    p.loft(pane, eight, [12, 0, 12, 6.2], 0, z); p.loft(white, eight, [12, 6.1, 12.4, 6.3, 12.4, 6.6, 11.9, 6.7], 0, z); p.loft(roof, eight, [11.9, 6.6, 11.6, 7.9, 10.6, 9.3, 9, 10.3, 7.8, 10.6], 0, z); p.loft(white, eight, [7.8, 10.4, 7.8, 11.4, 8.1, 11.5, 8.1, 11.7, 7.6, 11.75], 0, z); p.loft(roof, eight, [7.6, 11.7, 6.6, 12.6, 4.4, 13.1, 0, 13.3], 0, z);
    p.solidBox(-12, 12, z - 12, z + 12, 0, 10); p.cyl(stone, 12.6, 12.6, 0.9, 0, -0.8, z, 8);
    // The wings back around the court: a hall, a small pavilion with a lantern, a hall that ends round.
    hall(4, 2.5, 5.8, -40, -11, z, 'x');
    const x = -43.5; p.loft(pane, eight, [6.5, 0, 6.5, 3.1], x, z); p.loft(roof, eight, [6.6, 3.1, 6, 4.7, 4.6, 6.3, 2.8, 7.2], x, z); p.loft(pane, eight, [2.7, 7.1, 2.7, 8.6], x, z); p.loft(roof, eight, [2.9, 8.5, 2.4, 9.6, 0, 10.6], x, z); p.solidBox(x - 6.5, x + 6.5, z - 6.5, z + 6.5, 0, 7);
    hall(5, 2.6, 7.2, ...run(29, 58), x, 'z');
    const s = side(5, 2.6, 7.2), [a0, a1] = e > 0 ? [0, Math.PI] : [Math.PI, 2 * Math.PI]; p.turned(pane, [5, -0.5, 5, 2.6], x, e * 29, 12, 10, 1.5, a0, a1); p.turned(roof, s, x, e * 29, 12, 6, 2.4, a0, a1);
    // The pool in the court, with its stone rim. It is laid where the ground is, once that is known.
    const pool = new Parts(), [z0, z1] = run(21, 49); pool.span(water, -27.6, -15.4, -1, 0.2, z0, z1); for (const [q0, q1, r0, r1] of [[-28, -27.5, z0, z1], [-15.5, -15, z0, z1], [-28, -15, z0 - 0.5, z0], [-28, -15, z1, z1 + 0.5]]) pool.span(stone, q0, q1, -1, 0.42, r0, r1);
    pools.push({ group: pool.done().group, spots: [z0 - 0.5, z0 + 7, z0 + 14, z0 + 21, z1 + 0.5].flatMap((q) => [-28, -24, -19, -15].map((x) => [x, q])) }); p.solidBox(-28, -15, z0 - 0.5, z1 + 0.5, -0.6, 0.42);
  }
  p.solidBox(-11.5, 11.5, -11.5, 11.5, 0, 12); p.solid([...Array(16)].flatMap((_, i) => [Math.cos((i * Math.PI) / 8) * 16.2, Math.sin((i * Math.PI) / 8) * 16.2]), 0, 8); p.solidBox(-5, 5, -5, 5, 12, 23);
  const b = p.done(); for (const o of pools) b.group.add(o.group);
  b.settle = (ground, paving) => { for (const o of pools) o.group.position.y = Math.max(...o.spots.map(([x, z]) => ground(x, z) + paving(x, z))); };
  return b;
}

/**
 * The Tent of Tomorrow of the New York State Pavilion (Philip Johnson, 1964): sixteen columns of concrete carry an oval ring of steel, 97 by 68 m;
 * inside it hang the cables that held the roof, with their oval ring in the middle. z: along its longer axis.
 */
export function statePavilion(): Built {
  const p = new Parts(), concrete = solidMat('mon-concrete', 0xb3aca0, 0.92, 0), steel = solidMat('mon-pavilion-steel', 0xd8cfb4, 0.7, 0.1), rust = solidMat('mon-pavilion-rust', 0x8b6f56, 0.85, 0.1), cable = solidMat('mon-cable', 0x4a4a48, 0.6, 0.4), floor = both('mon-pavilion-floor', 0xa49d92, 0.95);
  const A = 31.8, B = 45.6, at = (q: number, a: number, y: number): P3 => [Math.cos(a) * A * q, y, Math.sin(a) * B * q], N = 64;
  // A band around the oval, from one share of its size to another.
  const ring = (m: THREE.Material, line: number[]) => { for (let i = 0; i + 3 < line.length; i += 2) for (let k = 0; k < N; k++) { const a = (k / N) * Math.PI * 2, b = ((k + 1) / N) * Math.PI * 2; p.quad(m, [at(line[i], b, line[i + 1]), at(line[i], a, line[i + 1]), at(line[i + 2], a, line[i + 3]), at(line[i + 2], b, line[i + 3])], [0, 1, 1, 0], [0, 0, 1, 1]); } };
  const loop = (o: number[]) => [...o, o[0], o[1]];
  ring(steel, loop([1.03, 28, 1.075, 28, 1.075, 30, 1.03, 30])); ring(steel, loop([0.83, 27.9, 0.86, 27.9, 0.86, 29.2, 0.83, 29.2])); ring(both('mon-pavilion-deck', 0x9c8468, 0.9), [0.86, 28.5, 1.03, 28.6]);
  for (let k = 0; k < N; k++) {
    // The ribs between both rings; each ends in a fin that stands up over the outer one.
    const a = (k / N) * Math.PI * 2; p.bar(rust, at(0.86, a, 28.8), at(1.03, a, 29.2), 0.22, 0.6, true); p.bar(steel, at(0.97, a, 29.4), at(1.1, a, 31), 0.16, 0.5, true);
  }
  for (let k = 0; k < 16; k++) {
    const a = ((k + 0.5) / 16) * Math.PI * 2, [x, , z] = at(1.13, a, 0); p.cyl(concrete, 1.75, 1.75, 30.6, x, 0, z, 18); p.cyl(concrete, 1.3, 1.3, 0.5, x, 30.6, z, 14); p.bar(steel, at(1.06, a, 29), at(1.1, a, 29), 1.4, 1.6);
    p.solid([...Array(8)].flatMap((_, i) => [x + Math.cos((i * Math.PI) / 4) * 1.75, z + Math.sin((i * Math.PI) / 4) * 1.75]), 0, 30.6);
  }
  // The walkway around the floor, on posts.
  ring(concrete, loop([0.68, 4.2, 1.05, 4.2, 1.05, 4.75, 0.68, 4.75])); ring(floor, [0, 0.06, 1.04, 0.06]);
  for (let k = 0; k < 32; k++) { const a = (k / 32) * Math.PI * 2; for (const q of [0.72, 1.01]) { const [x, , z] = at(q, a, 0); p.cyl(concrete, 0.3, 0.3, 4.3, x, 0, z, 8); } p.rod(steel, at(0.685, a, 5.75), at(0.685, a + Math.PI / 16, 5.75), 0.05, 4, true); }
  // The cables, and the ring they hold up in the middle.
  const c = (a: number): P3 => [1.66 + Math.cos(a) * 3.5, 26.4, 1.25 + Math.sin(a) * 4.2];
  for (let k = 0; k < 48; k++) { const a = (k / 48) * Math.PI * 2, b = ((k + 1) / 48) * Math.PI * 2; p.bar(cable, at(0.835, a, 28.4), c(a), 0.09); p.bar(rust, c(a), c(b), 0.5, 0.9); }
  return p.done();
}

/** Its three observation towers (1964; 226 feet the tallest): shafts of concrete, on each a deck like a plate under a flat round roof. The tallest is the middle. */
export function pavilionTowers(): Built {
  const p = new Parts(), concrete = solidMat('mon-concrete', 0xb3aca0, 0.92, 0), steel = solidMat('mon-pavilion-steel', 0xd8cfb4, 0.7, 0.1), rust = solidMat('mon-pavilion-rust', 0x8b6f56, 0.85, 0.1);
  for (const [x, z, deck, r, top] of [[0, 0, 64.4, 9.8, 68.9], [6, -8.1, 49.9, 9.7, 53.9], [10.3, 2.1, 21.4, 9.2, 25.9]]) {
    // Two shafts side by side, one with the stair and one with the lift.
    p.cyl(concrete, 2, 2, deck, x, 0, z, 20); p.cyl(concrete, 1.3, 1.3, deck, x + 2.6, 0, z - 1.6, 14);
    p.lathe(rust, [2, -5.2, 6.8, -4.6, 7.1, -4.5, 7.1, -4.1, 2, -4], x, deck, z, 32); p.lathe(steel, [2.4, -1.7, 8.9, -0.9, r, -0.75, r, 0.25, r - 0.35, 0.25, r - 0.35, 0, 0, 0], x, deck, z, 40);
    p.lathe(steel, [0, top - deck - 0.9, 8, 2.9, 8.6, 2.9, 8.6, 3.3, 6.5, 3.7, 0, top - deck], x, deck, z, 40); p.cyl(rust, 2.2, 2.2, 3.4, x, deck, z, 16);
    for (let k = 0; k < 24; k++) { const a = (k / 24) * Math.PI * 2, b = ((k + 1) / 24) * Math.PI * 2, P = (q: number, u: number, y: number): P3 => [x + Math.cos(u) * q, deck + y, z + Math.sin(u) * q]; if (k % 2) p.rod(steel, P(7.8, a, 0), P(7.8, a, 3.1), 0.09, 5, true); p.rod(steel, P(r - 0.15, a, 1.25), P(r - 0.15, b, 1.25), 0.05, 4, true); p.rod(steel, P(r - 0.15, a, 0.2), P(r - 0.15, a, 1.25), 0.04, 4, true); }
    const o = (q: number) => [...Array(10)].flatMap((_, i) => [x + Math.cos((i * Math.PI) / 5) * q, z + Math.sin((i * Math.PI) / 5) * q]); p.solid(o(2.2), 0, deck - 1); p.solid(o(r), deck - 0.9, deck); p.solid(o(8.6), deck + 2.9, top); p.solid(o(7.1), deck - 5, deck - 4);
  }
  return p.done();
}

/**
 * The roof of Arthur Ashe Stadium (Rossetti, 2016): white cloth on blue steel over the bowl of 1997. The seats are the survey's own. An octagon of 138 m
 * as the bowl's rim (measured), with an opening of 76 m (250 feet) between its walls; the two panels that close it lie at the ends of the
 * court. The heights are taken from photographs, the bowl's surveyed rim (33 m) as their measure. z: along the court.
 */
export function asheRoof(): Built {
  const p = new Parts(), blue = solidMat('mon-ashe-steel', 0x2f4a78, 0.55, 0.3), cloth = pattern('mon-cloth', 4.8, 4.8, [48, 48], (x) => (x % 4.8 < 0.12 ? 0xcfd3d6 : 0xeef0f0), 0.75); cloth.side = THREE.DoubleSide;
  // From the eaves (an octagon) up to the opening (nearly a square), in three bends.
  const ring = (q: number): P3[] => { const lerp = (a: number, b: number) => a + (b - a) * q, w = lerp(70.5, 38), c = lerp(35, 34), y = 37.5 + 9.5 * Math.sin((q * Math.PI) / 2.4) / Math.sin(Math.PI / 2.4); return ([[-c, w], [c, w], [w, c], [w, -c], [c, -w], [-c, -w], [-w, -c], [-w, c]] as const).map(([x, z]) => [x, y, z]); };
  for (let k = 0; k < 4; k++) { const a = ring(k / 4), b = ring((k + 1) / 4); for (let i = 0; i < 8; i++) { const j = (i + 1) % 8, w = Math.hypot(a[j][0] - a[i][0], a[j][2] - a[i][2]) / 2, t = Math.hypot(b[j][0] - b[i][0], b[j][2] - b[i][2]) / 2; p.quad(cloth, [a[i], a[j], b[j], b[i]], [-w, w, t, -t], [k * 9, k * 9, k * 9 + 9, k * 9 + 9]); } }
  const eave = ring(0), top = ring(1);
  // What carries the bowl, which the survey leaves open from outside: a house of brick with large windows, and over it the slanting back of the stands in its blue trusses.
  const oct = chamfer(2, 2, 1 - 34.5 / 69), brick = pattern('mon-ashe-brick', 6.4, 6.6, [64, 64], (x, y) => { const q = Math.abs(x - 3.2); return q < 1.9 && y > 1.9 && y < 5.2 ? (Math.abs(q % 1.27 - 0.63) > 0.57 || Math.abs(y - 3.5) < 0.06 ? 0xb9c4c8 : 0x5c6b74) : y < 0.25 ? 0xb58a74 : 0x8d4436; }, 0.85), back = pattern('mon-ashe-stand', 1, 1.2, [8, 32], (_, y) => (y < 0.3 ? 0x6e7275 : 0x9da1a2), 0.8);
  p.loft(brick, oct, [54, -0.5, 54, 13.2], 0, 0); p.loft(solidMat('mon-ashe-roof', 0x8f8d88, 0.95, 0), oct, [54, 13.2, 47, 13.3], 0, 0); p.loft(back, oct, [51, 13.2, 52, 17.5, 69, 32.4, 69.3, 33.4], 0, 0);
  for (let i = 0; i < 8; i++) for (let k = 0; k < 4; k++) {
    const j = (i + 1) % 8, at = (w: number, t: number, y: number): P3 => { const q = w / 70.5; return [(eave[i][0] + (eave[j][0] - eave[i][0]) * t) * q, y, (eave[i][2] + (eave[j][2] - eave[i][2]) * t) * q]; }, t = k / 4;
    p.bar(blue, at(53, t, 13.4), at(69.5, t, 32), 0.7, 0.9, true); p.bar(blue, at(53, t, 13.4), at(61.5, t + 0.25, 24), 0.35, 0.45, true); p.bar(blue, at(61.5, t + 0.25, 24), at(69.5, t, 32), 0.35, 0.45, true);
  }
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8, a = eave[i], b = eave[j]; p.bar(blue, a, b, 1, 1.5); p.bar(blue, top[i], top[j], 1.2, 2.2);
    // Under every corner a pair of legs, and one in the middle of every side between them.
    const foot = (v: P3, q: number, s = 0): P3 => [v[0] * q + s * (b[0] - a[0]) * 0.1, 0, v[2] * q + s * (b[2] - a[2]) * 0.1], m: P3 = [(a[0] + b[0]) / 2, 37.2, (a[2] + b[2]) / 2];
    p.rod(blue, foot(a, 0.93), a, 0.6, 8); p.rod(blue, [a[0] * 0.8, 20, a[2] * 0.8], a, 0.4, 6, true); p.rod(blue, [m[0] * 0.82, 14, m[2] * 0.82], m, 0.45, 6, true); p.solid([-1, -1, 1, -1, 1, 1, -1, 1].map((v, k) => (k % 2 ? foot(a, 0.93)[2] : foot(a, 0.93)[0]) + v * 0.6), 0, 10);
  }
  // The rails, and on them the two halves of the lid, each a low vault.
  for (const e of [-1, 1]) {
    p.bar(blue, [e * 38.6, 46.6, -70], [e * 38.6, 46.6, 70], 1, 1.2); for (const z of [-68, -58, -48, 48, 58, 68]) p.rod(blue, [e * 38.6, 38, z], [e * 38.6, 46.5, z], 0.35, 6, true);
    const line = [...Array(9)].flatMap((_, i) => { const x = 39 * (1 - i / 8); return [x, 47.4 + 5 * (1 - (x / 39) ** 2)]; }); p.vault(cloth, line, e > 0 ? 36.5 : -73, e > 0 ? 73 : -36.5, 0, 'z', cloth); p.solidBox(-34, 34, e > 0 ? 37 : -73, e > 0 ? 73 : -37, 46, 51);
  }
  return p.done();
}

export const MEADOW_BUILDERS: Record<string, () => Built> = { hauptConservatory, statePavilion, pavilionTowers, asheRoof };
