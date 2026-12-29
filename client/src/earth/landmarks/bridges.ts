// New York's great bridges. Each stands where it was measured and carries the roadway of build/nyc-bridges.ts.
//
// Sizes: the documents give spans, heights over mean high water and clearances (Wikipedia's article on each bridge, which cites the
// Port Authority, MTA Bridges and Tunnels and NYC DOT); every height, width and curve in between (tops and thickness of towers, sag of
// cables, outline of trusses and arches) was read off the laser survey of the city of 2014 (USGS 3DEP, NY_NewYorkCity), cut along and
// across each bridge. Heights here are over the sea (NAVD 88), 0.7 m under mean high water. The Goethals and the Kosciuszko are newer:
// their pylons stand where the city's aerial photo of 2022 shows them, as high as the documents say.
// Not measured, but as in photographs: how the towers' struts under the roadways look, how far apart the piers of the approaches stand
// where the survey does not show them, colors.
import * as THREE from 'three';
import { both, by, Work, type P3 } from './bridge-parts.ts';
import type { Built } from './kit.ts';

type Builder = () => Built;

/** The block of masonry that holds the ends of the cables, under the roadway. */
function anchorage(w: Work, x: number, half: [number, number], z: number, under: number, slope = 0, mat: 'concrete' | 'granite' = 'concrete') {
  const y = w.deck(x) - under;
  w.block(w.mat(mat), x, 0, -3, [half[0], z + slope / 6], y, [half[1], z]);
}

/** Both feet of a tower in the water. */
function feet(w: Work, x: number, hx: number, z0: number, z1: number, top: number, mat: 'concrete' | 'granite' = 'granite') {
  for (const s of [-1, 1]) { const [a, b] = [s * z0, s * z1].sort((p, q) => p - q); w.box(w.mat(mat), x - hx, x + hx, -8, top, a, b, true); }
}

// ------------------------------------------------------------------ hung from cables

/** George Washington (1931): main span 3,500 ft, towers 604 ft of bare steel, two decks. */
const gwb: Builder = () => {
  const w = new Work('gwb', 0x9aa3a7), st = w.steel(), dark = w.steel(0.86);
  w.slab(w.from, w.to, -17.6, 17.8);
  w.slab(w.from, 790, -14.5, 14.5, -9, 1.6);
  for (const o of [-16.3, 16.3]) w.truss(w.from, 735, o, () => -10, () => -1.4, 18.3);
  const out = by([4, 31.6], [45, 30.8], [95, 30.2], [130, 29.4], [181.5, 27.9]), thick = by([4, 9], [45, 8.3], [95, 7], [181.5, 6.2]);
  for (const x of [-533.4, 533.4]) {
    feet(w, x, 13.5, 16, 32.5, 4.6);
    const hi = by([57, 15.6], [130, 14]), lo = by([4, 17], [40, 16.4]);
    w.portal(st, x, { y0: 4, y1: 181.5, out, thick, open: [{ y0: 57, y1: 142, half: hi, arch: 14 }, { y0: 4.2, y1: 50, half: lo, arch: 15 }] }, 8);
    // The corner posts of the two legs and the beams between them, both faces.
    for (const f of [-1, 1]) {
      for (const s of [-1, 1]) for (const [half, top] of [[out, 181.5], [(y: number) => (y > 52 ? hi(y) : lo(y)), 181.5], [(y: number) => (out(y) + (y > 52 ? hi(y) : lo(y))) / 2, 181.5]] as [(y: number) => number, number][]) {
        const ys = [4, 45, 95, 130, top];
        w.chain(st, ys.map((y): P3 => [x + f * thick(y), y, s * half(y)]), 1.3);
      }
      for (const y of [51, 56, 145, 151, 163, 175, 181]) w.bar(y < 60 ? dark : st, [x + f * thick(y), y, -out(y)], [x + f * thick(y), y, out(y)], 1.1, 1.4);
      for (let y = 14; y < 142; y += 12) for (const s of [-1, 1]) w.bar(st, [x + f * thick(y), y, s * out(y)], [x + f * thick(y), y, s * (y > 52 ? hi(y) : lo(y))], 0.8);
    }
    w.box(st, x - 6.6, x + 6.6, 181.4, 182.3, -28.2, 28.2, true);
  }
  w.cables({ half: 533.4, top: 178, low: 81.7, end: [727, 66], end2: [716, 77], slack: 3, at: [-18, -15.2, 15.2, 18], r: 0.46, step: 18.3 });
  w.box(w.mat('concrete'), 730, 790, -2, 53, -24, 24, true);
  w.piers(805, w.to, 30, 13, -2.4);
  return w.done();
};

/** Verrazzano-Narrows (1964): main span 4,260 ft, towers 693 ft, two decks, four cables. */
const verrazzano: Builder = () => {
  const w = new Work('vnb', 0x8c999d), st = w.steel();
  w.slab(w.from, w.to, -13.4, 13.4);
  w.slab(-1150, 1200, -13.4, 13.4, -7.3, 1.3);
  for (const o of [-14.8, 14.8]) w.truss(-1040, 1040, o, () => -8.6, () => -1.2, 15.1);
  for (const x of [-649.2, 649.2]) {
    feet(w, x, 11.4, 14, 30, 9.6, 'concrete');
    w.portal(st, x, {
      y0: 9.5, y1: 211, out: by([9.5, 27], [40, 24.2], [80, 23.4], [140, 22.8], [211, 21.6]), thick: by([9.5, 8], [40, 6.5], [140, 5.9], [211, 4.6]),
      open: [{ y0: 54, y1: 175.5, half: by([54, 14.9], [163, 13.4]), arch: 12.5 }, { y0: 9.7, y1: 44, half: by([9.5, 16.2], [44, 15.2]), arch: 13 }],
    });
  }
  w.cables({ half: 649.2, top: 207.5, low: 84.7, end: [1024, 51], slack: 14, at: [-17.2, -13.9, 13.9, 17.2], r: 0.46, step: 15.1 });
  for (const s of [-1, 1]) anchorage(w, s * 1035, [44, 34], 21, 9.5, 8);
  w.piers(w.from, -1090, 32, 10, -2.2); w.piers(1090, w.to, 32, 10, -9.6);
  return w.done();
};

/** Bronx-Whitestone (1939): main span 2,300 ft, towers 377 ft, slender, a deck on two girders 11 ft deep, stays from the towers' tops. */
const whitestone: Builder = () => {
  const w = new Work('whitestone', 0x8295a0), st = w.steel();
  w.slab(w.from, w.to, -13.4, 13.4, 0, 0.9);
  for (const o of [-11.3, 11.3]) for (const s0 of [-590]) { const n = w.stops(s0, 590, 40); for (let i = 1; i < n.length; i++) w.bar(st, w.p(n[i - 1], o, -1.9), w.p(n[i], o, -1.9), 0.5, 3.4); }
  for (const x of [-350.5, 350.5]) {
    feet(w, x, 5.4, 8.5, 19, 7.4);
    w.portal(st, x, { y0: 7, y1: 115.4, out: by([7, 16.4], [42, 15.6], [115.4, 14.8]), thick: by([7, 3], [115.4, 1.9]), open: [{ y0: 36.5, y1: 105, half: by([36, 11.9], [96, 11]), arch: 10 }, { y0: 7.2, y1: 33.5, half: () => 12.2, arch: 0 }] });
    for (const o of [-11.9, 11.9]) for (const d of [-95, 95]) w.bar(st, [x, 110, o], w.p(x + d, o, 0.5), 0.2);
  }
  w.cables({ half: 350.5, top: 113.4, low: 50.4, end: [560, 38], slack: 7, at: [-11.4, 11.4], r: 0.28, step: 15.2 });
  for (const s of [-1, 1]) anchorage(w, s * 588, [36, 18], 15, 4, 12);
  w.piers(w.from + 60, -640, 41, 8, -2); w.piers(640, w.to, 41, 8, -2);
  return w.done();
};

/** Throgs Neck (1961): main span 1,800 ft, towers 360 ft, heavier than the Whitestone's, trusses along the deck. */
const throgs: Builder = () => {
  const w = new Work('throgs', 0xa4aaa8), st = w.steel();
  w.slab(w.from, w.to, -13.6, 13.6);
  for (const o of [-14.2, 14.2]) w.truss(-440, 440, o, () => -6.2, () => -0.8, 13.7);
  for (const x of [-274.3, 274.3]) {
    feet(w, x, 5.6, 12, 25.5, 6.9);
    w.portal(st, x, { y0: 6.8, y1: 109.4, out: by([7, 19.7], [72, 19], [109.4, 17.8]), thick: by([7, 3.3], [60, 2.9], [109.4, 2.7]), open: [{ y0: 39.5, y1: 101, half: by([40, 14.9], [93, 13.6]), arch: 8 }, { y0: 7, y1: 35.5, half: () => 15, arch: 7 }] });
  }
  w.cables({ half: 274.3, top: 107.4, low: 54.8, end: [456, 43.6], slack: 9, at: [-14.2, 14.2], r: 0.3, step: 13.7 });
  for (const s of [-1, 1]) anchorage(w, s * 455, [37, 27], 18, 2.4, 10);
  w.piers(w.from, -505, 44, 9, -2.2); w.piers(505, w.to, 44, 9, -2.2);
  return w.done();
};

/** Robert F. Kennedy (Triborough, 1936), the span over Hell Gate: 1,380 ft, towers 315 ft with their caps. The walks run high, beside the cables. */
const rfk: Builder = () => {
  const w = new Work('rfk', 0x93a1a7), st = w.steel();
  w.slab(w.from, w.to, -14.4, 14.4);
  for (const s of [-1, 1]) { const [a, b] = [s * 15.4, s * 18.2].sort((p, q) => p - q); w.slab(-470, 470, a, b, 3.5, 0.4); w.truss(-405, 405, s * 15, () => -3.4, () => 3.1, 12.2); }
  for (const x of [-210.3, 210.3]) {
    feet(w, x, 9, 13, 20.5, 10);
    w.portal(st, x, { y0: 9.8, y1: 96.4, out: by([10, 18.4], [45, 17.4], [96.4, 16.3]), thick: by([10, 3.6], [62, 1.9], [96.4, 1.7]), open: [{ y0: 61.4, y1: 91, half: () => 13.9, arch: 5 }, { y0: 37, y1: 57.5, half: () => 14.2, arch: 5 }, { y0: 10, y1: 33.5, half: () => 14.3, arch: 0 }] });
    for (const o of [-15.2, 15.2]) { w.block(st, x, o, 96.4, [2.4, 1.6], 101, [1.6, 1.2]); w.block(st, x, o, 101, [1.1, 0.8], 105.5, [0.4, 0.4]); }
  }
  w.cables({ half: 210.3, top: 97, low: 57.2, end: [412, 39.5], slack: 6, at: [-15.2, 15.2], r: 0.27, step: 12.2, foot: 3 });
  for (const s of [-1, 1]) anchorage(w, s * 440, [35, 31], 20, 2, 4);
  w.piers(w.from, -490, 30, 10.5, -2.2); w.piers(490, w.to, 30, 10.5, -2.2);
  return w.done();
};

/** Manhattan (1909): main span 1,480 ft, towers 336 ft of four slim columns, four cables, deep trusses, two levels. */
const manhattan: Builder = () => {
  const w = new Work('manhattan', 0x869dac), st = w.steel(), cols = [-15.1, -5.5, 5.5, 15.1];
  w.slab(w.from, w.to, -14.6, -5.9, 0, 0.8); w.slab(w.from, w.to, 5.9, 14.6, 0, 0.8);
  w.slab(w.from, w.to, -18.6, 18.6, -6.2, 0.9);
  for (const o of cols) w.truss(-440, 440, o * 0.98, () => -7, () => 0.9, 11, { chord: 0.7, web: 0.4 });
  for (const x of [-224, 224]) {
    w.block(w.mat('granite'), x, 0, -8, [11, 22], 8.5, [9.6, 20.5]);
    for (const o of cols) {
      const hz = Math.abs(o) > 10 ? 1.7 : 1.5;
      w.block(st, x, o, 8.4, [4.4, hz + 0.7], 97.5, [2.2, hz]);
      // The cap: a cornice, a small pyramid, a ball.
      w.block(st, x, o, 97.5, [3.1, 2.3], 99.2, [3.1, 2.3]); w.block(st, x, o, 99.2, [1.9, 1.7], 101.2, [0.4, 0.4]);
      w.add(st, new THREE.SphereGeometry(0.7, 8, 6).translate(x, 101.6, o));
    }
    // The arches that join them at the top, and the struts.
    const arch = new THREE.Shape([new THREE.Vector2(-16.8, 81), new THREE.Vector2(16.8, 81), new THREE.Vector2(16.8, 96.5), new THREE.Vector2(-16.8, 96.5)]);
    for (const [a, h] of [[-10.3, 3.1], [0, 3.9], [10.3, 3.1]]) { const p = new THREE.Path(); p.moveTo(a - h, 81.2); p.lineTo(a - h, 90); p.absarc(a, 90, h, Math.PI, 0, true); p.lineTo(a + h, 81.2); p.closePath(); arch.holes.push(p); }
    w.add(st, new THREE.ExtrudeGeometry(arch, { depth: 3, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -1.5).rotateY(Math.PI / 2).translate(x, 0, 0));
    for (const y of [37.5, 63]) w.box(st, x - 1.4, x + 1.4, y - 1.2, y + 1.2, -16, 16);
    for (const [a, b] of [[-15.1, -5.5], [5.5, 15.1], [-5.5, 5.5]]) { w.bar(st, [x, 10, a], [x, 36, b], 1); w.bar(st, [x, 10, b], [x, 36, a], 1); }
  }
  w.cables({ half: 224, top: 97.8, low: 52.5, end: [441, 41.8], slack: 9, at: [-14.8, -5.6, 5.6, 14.8], r: 0.27, step: 7.3 });
  for (const s of [-1, 1]) anchorage(w, s * 470, [36, 34], 20, 8, 4, 'granite');
  w.piers(w.from, -512, 24, 12, -7.6, w.steel(0.85), [1.3, 1.6]); w.piers(512, w.to, 24, 12, -7.6, w.steel(0.85), [1.3, 1.6]);
  return w.done();
};

/** Williamsburg (1903): main span 1,600 ft, towers 335 ft of braced steel; the side spans stand on posts, their cables carry nothing. */
const williamsburg: Builder = () => {
  const w = new Work('williamsburg', 0x84888a), st = w.steel(), dark = w.steel(0.85);
  w.slab(w.from, w.to, -17.8, 17.8, 0, 1.1);
  for (const s of [-1, 1]) { const [a, b] = [s * 4.4, s * 8.8].sort((p, q) => p - q); w.slab(-572, 445, a, b, 4.9, 0.4); }
  for (const o of [-10.4, 10.4]) w.truss(-430, 430, o, () => -1, () => 11.4, 12.2);
  w.across(-430, 430, 12.2, -10.4, 10.4, () => 11.4);
  for (const x of [-244, 244]) {
    w.box(w.mat('granite'), x - 11, x + 11, -8, 6.5, -24, 24, true);
    const mid = by([6, 19.8], [44, 17.6], [73, 14.4], [102, 13.6]);
    for (const s of [-1, 1]) w.cage(st, x, (y) => s * mid(y), 6.5, 101, by([6, 9], [44, 6.4], [70, 4.9], [101, 4.9]), by([6, 2.3], [101, 1.7]), 10.5, { post: 1.1, web: 0.5 });
    for (const f of [-1, 1]) for (const [a, b] of [[8, 30], [58, 74], [86, 100]]) {
      const X = (y: number) => x + f * by([6, 9], [44, 6.4], [70, 4.9], [101, 4.9])(y);
      for (const y of [a, b]) w.bar(st, [X(y), y, -mid(y)], [X(y), y, mid(y)], 1);
      const n = b - a > 18 ? 1 : 2; for (let i = 0; i < n; i++) { const p = (y: number, t: number): P3 => [X(y), y, mid(y) * t], l = -1 + (2 * i) / n, r = -1 + (2 * (i + 1)) / n; w.bar(st, p(a, l), p(b, r), 0.6); w.bar(st, p(b, l), p(a, r), 0.6); }
    }
    for (const s of [-1, 1]) w.box(st, x - 6, x + 6, 101, 102.4, s * 13.6 - 2.4, s * 13.6 + 2.4);
  }
  w.cables({ half: 244, top: 101, low: 51.5, end: [426, 23], slack: 0, at: [-11.4, -9.3, 9.3, 11.4], r: 0.24, step: 6.1, hung: false });
  for (const s of [-1, 1]) { anchorage(w, s * 443, [23, 22], 22, 6, 2, 'granite'); for (const o of [-10.4, 10.4]) w.cage(dark, s * 335, () => o, -2, w.deck(s * 335) - 1.4, () => 3, () => 2, 9); }
  w.piers(w.from, -475, 24, 12, -1.6, dark, [1.3, 1.6]); w.piers(475, w.to, 24, 12, -1.6, dark, [1.3, 1.6]);
  return w.done();
};

/** Brooklyn (1883): main span 1,595.5 ft, granite towers 272 ft over the water with two pointed arches, cables and stays. */
const brooklyn: Builder = () => {
  const w = new Work('brooklyn', 0x8b7f70), stone = w.mat('granite'), H = 243.2, T = 84;
  w.slab(w.from, w.to, -13, 13, 0, 1.2); w.slab(-560, 530, -2.4, 2.4, 3.1, 0.3, w.mat('ties'));
  for (const o of [-13.3, -2.6, 2.6, 13.3]) w.truss(-500, 500, o, () => -0.8, () => 4.3, 10, { chord: 0.45, web: 0.28 });
  for (const x of [-H, H]) {
    const road = w.deck(x), foot = road - 2.5;
    w.block(stone, x, 0, -8, [10.5, 23.5], 9, [9.5, 21.8]); w.block(stone, x, 0, 9, [8.7, 20.8], foot, [7.8, 20.2]);
    // From the roadway up: two arches 33 feet wide, their tips 117 feet over it.
    const face = new THREE.Shape([new THREE.Vector2(-20.2, foot), new THREE.Vector2(20.2, foot), new THREE.Vector2(20.2, T - 3), new THREE.Vector2(-20.2, T - 3)]), r = 5.15, spring = road + 24.5, tip = road + 35.6;
    for (const z of [-8.3, 8.3]) { const h = new THREE.Path(); h.moveTo(z - r, foot + 0.01); h.lineTo(z - r, spring); h.quadraticCurveTo(z - r + 0.6, tip - 4.5, z, tip); h.quadraticCurveTo(z + r - 0.6, tip - 4.5, z + r, spring); h.lineTo(z + r, foot + 0.01); h.closePath(); face.holes.push(h); }
    w.add(stone, new THREE.ExtrudeGeometry(face, { depth: 13.2, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, -6.6).rotateY(Math.PI / 2).translate(x, 0, 0));
    for (const [a, b] of [[-20.2, -13.5], [-3.1, 3.1], [13.5, 20.2]]) w.solid(x - 7, x + 7, a, b, foot, T);
    w.solid(x - 7, x + 7, -20.2, 20.2, tip, T);
    for (const z of [-17, 0, 17]) for (const f of [-1, 1]) w.box(stone, x + f * 6.9 - 0.8, x + f * 6.9 + 0.8, foot, T - 8, z - 1.8, z + 1.8);
    w.box(stone, x - 7.6, x + 7.6, T - 8.7, T - 7.3, -20.8, 20.8); w.box(stone, x - 8.4, x + 8.4, T - 3.1, T - 1.6, -21.6, 21.6); w.box(stone, x - 7.4, x + 7.4, T - 1.6, T, -20.4, 20.4);
  }
  const at = [-13.4, -1.9, 1.9, 13.4], y = w.cables({ half: H, top: 80.8, low: 45.2, end: [526, 28.5], slack: 8, at, r: 0.2, step: 4.6 });
  // The stays that make it look like a web.
  for (const x of [-H, H]) for (const o of at) for (const f of [-1, 1]) for (let k = 1; k <= 14; k++) { const s = x + f * k * 9; if (y(s) > w.deck(s) + 2) w.line(0x5a5650, [x, T - 5.5, o], w.p(s, o, 0.4)); }
  for (const s of [-1, 1]) anchorage(w, s * 521, [24, 22], 18, 1.6, 4, 'granite');
  w.piers(w.from, -550, 21, 9, -1.4, stone, [3, 5]); w.piers(550, w.to, 21, 9, -1.4, stone, [3, 5]);
  return w.done();
};

// ------------------------------------------------------------------ arches

/** Hell Gate (1916): a steel arch of 1,017 ft between two granite towers, the tracks hung through it 145 ft up; viaducts on both sides. */
const hellgate: Builder = () => {
  const w = new Work('hellgate', 0x96584b), st = w.steel(), stone = w.mat('granite'), ties = w.mat('ties');
  w.slab(-154, 154, -14.6, 14.6, 0, 1.8, ties);
  w.slab(w.from, -178, -9.8, 9.8, 0, 2.6, ties, w.mat('concrete')); w.slab(178, w.to, -9.8, 9.8, 0, 2.6, ties, w.mat('concrete'));
  const hi = both([0, 92.4], [20, 91.8], [40, 89.4], [60, 85.6], [80, 80.2], [100, 73.3], [120, 65], [140, 58.4], [155, 56]), lo = (x: number) => 79 - 70 * (x / 154) ** 2, N = 24;
  for (const o of [-9.6, 9.6]) {
    w.truss(-154, 154, o, (s) => lo(s) - w.deck(s), (s) => hi(s) - w.deck(s), 308 / N, { chord: 2, web: 1 });
    // The hangers, and near the towers the posts, between the lower chord and the tracks.
    for (let i = 1; i < N; i++) { const x = -154 + (308 * i) / N, d = w.deck(x); if (Math.abs(lo(x) - d) > 3) w.bar(st, [x, lo(x), o], [x, d - 1, o], 0.7); }
  }
  for (let i = 0; i <= N; i++) { const x = -154 + (308 * i) / N, d = w.deck(x); w.bar(st, [x, hi(x), -9.6], [x, hi(x), 9.6], 0.8); if (lo(x) > d + 7 || lo(x) < d - 5) w.bar(st, [x, lo(x), -9.6], [x, lo(x), 9.6], 0.8); w.bar(st, [x, d - 1.6, -14.4], [x, d - 1.6, 14.4], 0.9, 2.2); }
  for (const x of [-166, 166]) {
    w.portal(stone, x, { y0: -3, y1: 69, out: by([-3, 21], [11, 20.6], [19, 18.4], [69, 16.9]), thick: by([-3, 15], [11, 13], [19, 11.6], [69, 11]), open: [{ y0: 42.5, y1: 61.5, half: () => 10.2, arch: 9 }] });
    w.box(stone, x - 11.6, x + 11.6, 67.5, 69.4, -17.6, 17.6); w.box(stone, x - 7, x + 7, 69, 73, -9, 9);
    for (const f of [-1, 1]) for (const s of [-1, 1]) w.box(stone, x + f * 9.8 - 1.4, x + f * 9.8 + 1.4, 69, 73, s * 15.6 - 1.4, s * 15.6 + 1.4);
  }
  // Girders of 80 to 87 feet on piers of concrete.
  w.piers(w.from, -190, 25.5, 6, -3, w.mat('concrete'), [3.2, 4]); w.piers(190, w.to, 25.5, 6, -3, w.mat('concrete'), [3.2, 4]);
  return w.done();
};

/** Bayonne (1931): a steel arch of 1,675 ft, its roadway raised in 2017 to 2019 to 215 ft over the Kill Van Kull. */
const bayonne: Builder = () => {
  const w = new Work('bayonne', 0x67747d), st = w.steel(), A = 255, con = w.mat('concrete');
  w.slab(-265, 265, -10.2, 10.2, 0, 2); w.slab(w.from, -265, -12.4, 12.4, 0, 3, undefined, con); w.slab(265, w.to, -12.4, 12.4, 0, 3, undefined, con);
  const hi = (x: number) => 100.5 - 71.6 * (x / 253) ** 2, lo = (x: number) => 87.5 - 82 * (x / 253) ** 2, N = 40;
  for (const o of [-11.2, 11.2]) {
    w.truss(-A, A, o, (s) => lo(s) - w.deck(s), (s) => hi(s) - w.deck(s), (2 * A) / N, { chord: 1.5, web: 0.75 });
    for (let i = 1; i < N; i++) { const x = -A + (2 * A * i) / N, d = w.deck(x) - 1; if (lo(x) > d + 2) w.bar(st, [x, lo(x), o], [x, d, o], 0.35); else if (hi(x) < d - 2) w.bar(st, [x, hi(x), o], [x, d, o], 0.9); }
  }
  for (let i = 0; i <= N; i++) { const x = -A + (2 * A * i) / N, d = w.deck(x); if (hi(x) > d + 7 || hi(x) < d - 3) w.bar(st, [x, hi(x), -11.2], [x, hi(x), 11.2], 0.7); if (lo(x) > d + 7 || lo(x) < d - 3) w.bar(st, [x, lo(x), -11.2], [x, lo(x), 11.2], 0.7); w.bar(st, [x, d - 1.6, -11.2], [x, d - 1.6, 11.2], 0.8, 1.6); }
  for (const x of [-262, 262]) { feet(w, x, 12, 6, 16, 5, 'concrete'); w.portal(con, x + Math.sign(x) * 8, { y0: 4, y1: w.deck(x) - 3, out: () => 11, thick: () => 2, open: [{ y0: 4.2, y1: w.deck(x) - 7, half: () => 6.5, arch: 0 }] }); }
  w.piers(w.from, -310, 41, 6.5, -3.2, con, [2.8, 3.6]); w.piers(310, w.to, 41, 6.5, -3.2, con, [2.8, 3.6]);
  return w.done();
};

/** An arch under the roadway: ribs side by side, posts up to the deck. */
function ribs(w: Work, m: THREE.Material, mid: number, half: number, at: number[], y: (d: number) => number, size: [number, number], post: number, under: number, thin = 0.6) {
  for (const o of at) {
    const n = 28; w.chain(m, Array.from({ length: n + 1 }, (_, i): P3 => { const d = -half + (2 * half * i) / n; return [mid + d, y(d), o]; }), size[0], size[1]);
    const k = Math.round((2 * half) / post); for (let i = 0; i <= k; i++) { const d = -half + (2 * half * i) / k, top = w.deck(mid + d) - under; if (top - y(d) > size[1] / 2 + 0.5) w.bar(m, [mid + d, y(d), o], [mid + d, top, o], thin); }
  }
  const n = Math.round((2 * half) / (post * 2)); for (let i = 0; i <= n; i++) { const d = -half + (2 * half * i) / n; w.bar(m, [mid + d, y(d), at[0]], [mid + d, y(d), at[at.length - 1]], thin); }
}

/** Henry Hudson (1936): an arch of 841 ft over the Spuyten Duyvil, two roadways one over the other. */
const hudson: Builder = () => {
  const w = new Work('hudson', 0x7a9bab), st = w.steel(), con = w.mat('concrete');
  w.slab(w.from, w.to, -8.7, 8.7, 0, 0.9); w.slab(-255, 255, -7.6, 7.6, -5.9, 1);
  ribs(w, st, 0, 128, [-7, 7], (d) => 45.5 - 0.00233 * d * d, [1.1, 3.9], 17.1, 6.6, 0.9);
  for (const o of [-8, 8]) for (let x = -255; x <= 255.1; x += 17) w.bar(st, w.p(x, o, -6.6), w.p(x, o, -0.8), 0.6);
  for (const s of [-1, 1]) { w.block(con, s * 133, 0, -3, [8, 11.5], 11, [5, 10]); for (const o of [-7, 7]) w.cage(st, s * 134.5, () => o, 11, w.deck(s * 134.5) - 6.9, () => 2.4, () => 1.2, 9, { post: 0.7, web: 0.35 }); }
  w.piers(-255, -152, 17, 7, -7, st, [0.9, 1]); w.piers(152, 255, 17, 7, -7, st, [0.9, 1]); w.piers(w.from, -272, 17, 7, -1, st, [0.9, 1]);
  return w.done();
};

/** A wall of masonry with round arches: from `x0` to `x1`, each opening given by its first and last meter. */
function arcade(w: Work, x0: number, x1: number, z: number, open: [number, number][], under: number) {
  const top = (x: number) => w.deck(x) - under, sh = new THREE.Shape([new THREE.Vector2(x0, -3), new THREE.Vector2(x1, -3), new THREE.Vector2(x1, top(x1)), new THREE.Vector2(x0, top(x0))]);
  for (const [a, b] of open) { const r = (b - a) / 2, c = (a + b) / 2, spring = top(c) - 1.6 - r, h = new THREE.Path(); h.moveTo(a, -2.9); h.lineTo(a, spring); h.absarc(c, spring, r, Math.PI, 0, true); h.lineTo(b, -2.9); h.closePath(); sh.holes.push(h); }
  w.add(w.mat('granite'), new THREE.ExtrudeGeometry(sh, { depth: 2 * z, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, -z));
  const edges = [x0, ...open.flat(), x1]; for (let i = 0; i < edges.length; i += 2) w.solid(edges[i], edges[i + 1], -z, z, -3, top(edges[i]));
}

/** High Bridge (1848): the aqueduct on stone arches of 80 and 50 ft, and the steel arch of 450 ft that took the place of five of them in 1928. */
const high: Builder = () => {
  const w = new Work('high', 0xa9aeae), walk = w.mat('concrete');
  w.slab(w.from, w.to, -4, 4, 0, 1, walk, w.mat('granite'));
  ribs(w, w.steel(), 0, 67.5, [-3.6, 3.6], (d) => 31.6 - 21 * (d / 67.5) ** 2, [0.9, 2.4], 5.6, 1, 0.45);
  arcade(w, w.from, -67.5, 3.4, [[-99.4, -75]], 0.8);
  const small: [number, number][] = Array.from({ length: 7 }, (_, i) => [105 + i * 20.4, 120.2 + i * 20.4]);
  arcade(w, 67.5, w.to, 3.4, [[74.6, 99], ...small], 0.8);
  return w.done();
};

/** Washington Bridge (1889): two steel arches of 510 ft side by side, six ribs each, on piers of granite. */
const washington: Builder = () => {
  const w = new Work('washington', 0xaaa9a1);
  w.slab(w.from, w.to, -13, 13, 0, 1.2);
  for (const mid of [0, 167.6]) ribs(w, w.steel(), mid, 77.7, [-11.4, -6.8, -2.3, 2.3, 6.8, 11.4], (d) => 43 - 28.5 * (d / 77.7) ** 2, [0.6, 3.9], 9.1, 1.3, 0.4);
  for (const x of [-83.8, 83.8, 251.4]) w.block(w.mat('granite'), x, 0, -4, [7, 15.5], w.deck(x) - 1.2, [5.6, 14]);
  arcade(w, 257, w.to, 13, [[262, 280], [285, 303], [308, 322]], 1.2); arcade(w, w.from, -89.4, 13, [[-150, -132], [-124, -106]], 1.2);
  return w.done();
};

/** Alexander Hamilton (1963): a steel arch of 555 ft beside it, four ribs. */
const hamilton: Builder = () => {
  const w = new Work('hamilton', 0x8b9e95), con = w.mat('concrete');
  w.slab(w.from, w.to, -21, 21, 0, 1.6);
  ribs(w, w.steel(), 0, 84, [-17.5, -6, 6, 17.5], (d) => 32.2 - 0.0031 * d * d, [1.1, 3.2], 12, 1.7, 0.7);
  for (const x of [-88, 88]) { w.block(con, x, 0, -4, [6, 22], 9, [4, 21]); for (const o of [-17.5, -6, 6, 17.5]) w.bar(con, [x, 8, o], [x, w.deck(x) - 1.7, o], 2.4, 3); }
  w.piers(125, w.to, 38, 15, -1.8, con);
  return w.done();
};

// ------------------------------------------------------------------ hung from pylons

/** A roadway hung from two legs: stays from the legs' upper part down to its edges, on both sides as far as they reach. */
function stays(w: Work, m: THREE.Material, x: number, legs: [number, number][], reach: [number, number], n: number, y0: number, y1: number, r = 0.22) {
  for (const [o, edge] of legs) reach.forEach((d) => { for (let i = 1; i <= n; i++) { const s = x + (d * (i + 0.4)) / (n + 0.4); w.bar(m, [x, y0 + ((y1 - y0) * i) / n, o], w.p(s, edge, 0.2), r); } });
}

/** Goethals (2018): two roadways side by side, main span 900 ft, pylons 272 ft, their legs leaning out. */
const goethals: Builder = () => {
  const w = new Work('goethals', 0xd9dad7), con = w.mat('concrete');
  for (const c of [-17, 17]) {
    w.slab(w.from, w.to, c - 9.5, c + 9.5, 0, 2, undefined, con);
    for (const x of [-137.1, 137.1]) {
      w.box(con, x - 7, x + 7, -8, 3.2, c - 14, c + 14, true);
      for (const s of [-1, 1]) w.block(con, x, c + s * 9.8, 3, [2.6, 1.6], 45, [2.3, 1.5]);
      for (const s of [-1, 1]) { w.bar(con, [x, 44.6, c + s * 10.4], [x, 83.6, c + s * 13], 2.6, 3.6); w.solid(x - 2, x + 2, c + s * 11.7 - 1.5, c + s * 11.7 + 1.5, 45, 83.6); }
      w.box(con, x - 1.8, x + 1.8, 38.6, 41, c - 10, c + 10);
      stays(w, w.steel(), x, [[c - 12.6, c - 9.6], [c + 12.6, c + 9.6]], [-128, 128], 9, 62, 81.5);
    }
    w.piers(w.from, -245, 45, 5, -2.2, con, [2.2, 2.8], c); w.piers(245, w.to, 45, 5, -2.2, con, [2.2, 2.8], c);
  }
  return w.done();
};

/** Kosciuszko (2017 and 2019): two bridges side by side, each hung from one pair of legs 287 ft high, main span 624 ft. */
const kosciuszko: Builder = () => {
  const w = new Work('kosciuszko', 0xa7603f), con = w.mat('concrete');
  // [where its legs stand, its edges, how far the stays reach]
  for (const [x, a, b, reach] of [[45, -27.4, 1.4, [-190, 105]], [-75, 4.4, 33.4, [-115, 190]]] as [number, number, number, [number, number]][]) {
    const mid = (a + b) / 2;
    w.slab(w.from, w.to, a, b, 0, 2.6, undefined, con);
    for (const o of [a - 1.6, b + 1.6]) w.block(con, x, o, -3, [3, 1.7], 87.5, [2.1, 1.4]);
    w.box(con, x - 1.6, x + 1.6, w.deck(x) - 5.4, w.deck(x) - 2.8, a - 1.6, b + 1.6);
    stays(w, w.steel(), x, [[a - 1.6, a - 0.2], [b + 1.6, b + 0.2]], reach, 14, 48, 85);
    for (const e of [x + reach[0], x + reach[1]]) w.piers(e - 1, e + 1, 3, 9, -2.8, con, [2.6, 3], mid);
    w.piers(w.from, x + reach[0] - 40, 40, 9, -2.8, con, [2.2, 2.8], mid); w.piers(x + reach[1] + 40, w.to, 40, 9, -2.8, con, [2.2, 2.8], mid);
  }
  return w.done();
};

// ------------------------------------------------------------------ trusses

/** Queensboro (1909): a cantilever truss of steel with spans of 1,182, 630 and 984 ft on four piers, their tops 350 ft up; two levels. */
const queensboro: Builder = () => {
  const w = new Work('queensboro', 0x9b9285), st = w.steel(), stone = w.mat('granite'), xs = [-426.5, -66.5, 126, 426.5], ends = [-569, 566];
  w.slab(w.from, w.to, -9, 9, 0, 0.9); w.slab(w.from, w.to, -14.6, 14.6, -6.3, 1);
  const hi = by([-569, 6], [-547, 8.1], [-527, 11], [-507, 14.1], [-487, 18.8], [-467, 25.4], [-447, 34.1], [-430, 47], [-423, 47], [-407, 39], [-387, 30.3], [-367, 23.4], [-347, 19.2], [-327, 15.9], [-307, 13.2], [-287, 10.8], [-267, 8.4], [-247, 6.9], [-227, 7.5], [-207, 9.5], [-187, 12.3], [-167, 14.5], [-147, 17.7], [-127, 21.7], [-107, 27.1], [-87, 34.9], [-70, 47], [-63, 47],
    [-47, 38.6], [-27, 31.2], [-7, 28.6], [73, 28.6], [93, 31.2], [113, 39.6], [123, 47], [130, 47], [153, 33.2], [173, 23.8], [193, 18], [213, 13.8], [233, 11.1], [253, 8.6], [273, 6.9], [293, 7.5], [313, 10], [333, 12.2], [353, 15.5], [373, 20.5], [393, 28], [413, 39], [423, 47], [430, 47], [453, 33.1], [473, 23.9], [493, 17.7], [513, 13.7], [533, 10.1], [566, 6]);
  // (Each piece ends on a pier, so that the peaks are where they belong.)
  const cut = [ends[0], ...xs, ends[1]];
  for (let i = 1; i < cut.length; i++) {
    for (const o of [-9.7, 9.7]) w.truss(cut[i - 1], cut[i], o, () => -7.6, hi, 15, { chord: 1.1, web: 0.6 });
    w.across(cut[i - 1] + 15, cut[i] - 15, 15, -9.7, 9.7, (s) => Math.max(5.6, hi(s)), 0.6);
  }
  for (const x of xs) {
    const d = w.deck(x), y1 = d - 8.6;
    w.portal(stone, x, { y0: -4, y1, out: by([-4, 18], [42, 14.8]), thick: by([-4, 7.5], [42, 5.2]), open: [{ y0: -3.8, y1: y1 - 7, half: () => 6.4, arch: 6.4 }] });
    for (const o of [-9.7, 9.7]) { w.block(st, x, o, y1, [2, 1.4], d + 48, [1.6, 1.2]); w.block(st, x, o, d + 48, [2.2, 1.7], d + 50, [2.2, 1.7]); w.block(st, x, o, d + 50, [1.5, 1.2], d + 56, [0.3, 0.3]); w.bar(st, [x, d + 55, o], [x, 110.8, o], 0.35); }
  }
  w.piers(w.from, -580, 22, 9, -7.4, stone, [2.4, 3]); w.piers(580, w.to, 22, 9, -7.4, st, [1.2, 1.4]);
  return w.done();
};

/** Outerbridge Crossing (1928): a cantilever truss of steel, main span 750 ft, on tall piers of concrete with an arch in each. */
const outerbridge: Builder = () => {
  const w = new Work('outerbridge', 0x93a29f), con = w.mat('concrete');
  w.slab(w.from, w.to, -9.6, 9.6, 0, 1.6);
  const hi = both([0, 14.6], [39, 14.6], [59, 16.1], [79, 20.1], [99, 26.3], [111, 32.8], [117, 32.8], [139, 25.2], [159, 20], [179, 16.7], [199, 15.3], [219, 14.7], [306, 14.6], [318, 0]), cut = [-318, -114.3, 114.3, 318];
  for (let i = 1; i < cut.length; i++) { for (const o of [-7.9, 7.9]) w.truss(cut[i - 1], cut[i], o, () => -1, hi, 14.6, { chord: 0.8, web: 0.45 }); w.across(cut[i - 1] + 14.6, cut[i] - 14.6, 14.6, -7.9, 7.9, hi); }
  for (const x of [-318, -227, -114.3, 114.3, 227, 318]) { const y1 = w.deck(x) - 2; w.portal(con, x, { y0: -4, y1, out: by([-4, 11.6], [45, 9.2]), thick: by([-4, 3.6], [45, 2.2]), open: [{ y0: 3, y1: y1 - 5, half: () => 5.6, arch: 5.6 }] }); }
  w.piers(w.from, -372, 54, 6.5, -1.8, con, [2.4, 3.2]); w.piers(372, w.to, 54, 6.5, -1.8, con, [2.4, 3.2]);
  return w.done();
};

/** The housing over the wheels of a lift tower: round over the top, across the whole tower. */
function hood(w: Work, m: THREE.Material, x: number, y: number, r: number, z: number, mid = 0) {
  w.add(m, new THREE.CylinderGeometry(r, r, 2 * z, 14, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).translate(x, y, mid));
  w.solid(x - r, x + r, mid - z, mid + z, y, y + r);
}

/** Marine Parkway-Gil Hodges (1937): a lift span of 540 ft between two fixed ones, towers with rounded tops. */
const marine: Builder = () => {
  const w = new Work('marine', 0x5f7371), tower = w.steel(1.35);
  w.slab(w.from, w.to, -9.6, 9.6, 0, 1.5);
  const side = both([90, 11.6], [100, 11.8], [120, 14.1], [140, 15.9], [160, 16.9], [180, 17.4], [200, 17], [220, 15.9], [240, 14.1], [257, 11.4], [270, 0]);
  for (const o of [-8.7, 8.7]) { w.truss(-81, 81, o, () => -1.4, both([0, 17.4], [20, 16.9], [40, 15.8], [60, 14.2], [81, 11.8]), 11.6); w.truss(-270, -98, o, () => -1.4, side, 12.2); w.truss(98, 270, o, () => -1.4, side, 12.2); }
  w.across(-81, 81, 11.6, -8.7, 8.7, both([0, 17.4], [40, 15.8], [81, 11.8])); for (const s of [-1, 1]) w.across(s < 0 ? -258 : 98, s < 0 ? -98 : 258, 12.2, -8.7, 8.7, side);
  for (const x of [-90, 90]) { w.box(w.mat('concrete'), x - 9, x + 9, -8, 4, -13, 13, true); w.cage(tower, x, () => 0, 4, 61, by([4, 7.6], [40, 7], [61, 5.4]), () => 8.9, 9.5, { post: 1.3, web: 0.6 }); hood(w, tower, x, 61, 7, 9.4); }
  for (const x of [-270, 270]) w.box(w.mat('concrete'), x - 2.5, x + 2.5, -8, w.deck(x) - 1.6, -10, 10, true);
  w.piers(w.from + 20, -296, 28, 6.5, -1.8); w.piers(296, w.to - 20, 28, 6.5, -1.8);
  return w.done();
};

/** Cross Bay (1970): concrete, 55 ft over the channel. */
const crossbay: Builder = () => {
  const w = new Work('crossbay', 0xb8b5ad), con = w.mat('concrete');
  w.slab(w.from, w.to, -15.5, 14.5, 0, 2.2, undefined, con);
  w.piers(-300, 37, 42, 9.5, -2.4, con); w.piers(121, w.to - 40, 42, 9.5, -2.4, con);
  return w.done();
};

/** Robert F. Kennedy (1936), the lift span over the Harlem River: 310 ft between towers 210 ft high. */
const rfklift: Builder = () => {
  const w = new Work('rfklift', 0x9ba6a8), st = w.steel();
  w.slab(w.from, w.to, -13.6, 13.6, 0, 1.5);
  const mid = both([0, 13.8], [20, 13.2], [30, 12.3], [40, 11.6], [46, 11]), left = by([-131, 0], [-126, 7.6], [-110, 8.6], [-80, 9.5], [-58, 9.8]), right = by([58, 9.3], [70, 8.7], [92, 7], [98, 0]);
  for (const o of [-12.6, 12.6]) { w.truss(-46, 46, o, () => -1.4, mid, 7.7); w.truss(-131, -58, o, () => -1.4, left, 9); w.truss(58, 98, o, () => -1.4, right, 9); }
  w.across(-46, 46, 7.7, -12.6, 12.6, mid); w.across(-122, -58, 9, -12.6, 12.6, left); w.across(58, 92, 9, -12.6, 12.6, right);
  for (const x of [-52, 52]) {
    feet(w, x, 5.2, 12.5, 20, 16);
    w.portal(st, x, { y0: 15.8, y1: 63.3, out: () => 18.2, thick: () => 4, open: [{ y0: 16, y1: 51.5, half: () => 12.2, arch: 8 }] });
    for (const y of [25, 57, 60]) w.box(w.steel(0.9), x - 4.4, x + 4.4, y, y + 0.9, -18.5, 18.5);
    for (const s of [-1, 1]) w.box(st, x - 4, x + 4, 63.2, 66.8, s * 8.7 - 4.4, s * 8.7 + 4.4, true);
  }
  w.piers(w.from, -140, 20, 10.5, -1.8);
  return w.done();
};

/** Four posts and the wheels on top: the towers of the plainer lift bridges. */
function liftTowers(w: Work, m: THREE.Material, at: number, hx: (y: number) => number, hz: number, y0: number, y1: number, top: number, round: boolean, foot = hz + 2) {
  for (const x of [-at, at]) {
    w.box(w.mat('concrete'), x - hx(y0) - 1.5, x + hx(y0) + 1.5, -8, y0, -foot, foot, true);
    w.cage(m, x, () => 0, y0, y1, hx, () => hz, 8, { post: 1, web: 0.4 });
    if (round) hood(w, m, x, y1, top - y1, hz + 0.3); else w.box(m, x - hx(y1) - 0.5, x + hx(y1) + 0.5, y1, top, -hz - 0.5, hz + 0.5, true);
  }
}

/** Park Avenue (1954): the railroad's lift bridge of 340 ft over the Harlem River, four tracks. */
const parkave: Builder = () => {
  const w = new Work('parkave', 0x6c7777), hi = both([0, 15.7], [20, 15], [30, 14.2], [40, 13], [52, 11.2]);
  w.slab(w.from, w.to, -11.6, 11.6, 0, 2, w.mat('ties'));
  for (const o of [-11.8, 0, 11.8]) w.truss(-52, 52, o, () => -1.6, hi, 13); w.across(-52, 52, 13, -11.8, 11.8, hi);
  liftTowers(w, w.steel(), 60.8, () => 6.6, 11.8, 2.2, 63, 67.2, false);
  w.piers(w.from, -80, 18, 9, -2.2, w.steel(0.85), [1.3, 1.6]); w.piers(80, w.to, 18, 9, -2.2, w.steel(0.85), [1.3, 1.6]);
  return w.done();
};

/** Broadway (1962): a lift span of 304 ft, the subway over the street. */
const broadway: Builder = () => {
  const w = new Work('broadway', 0x8d9896);
  w.slab(w.from, w.to, -6.6, 6.6, 0, 0.9, w.mat('ties')); w.slab(w.from, w.to, -15, 15, -5.4, 1.2);
  for (const o of [-12.4, 12.4]) w.truss(-46.3, 46.3, o, () => -6.4, () => 7.4, 11.6); w.across(-46.3, 46.3, 11.6, -12.4, 12.4, () => 7.4); w.across(-90, 90, 11.6, -12.4, 12.4, () => -0.9);
  liftTowers(w, w.steel(), 53, by([3, 8], [24, 7], [47, 5.4], [62.5, 5.2]), 12.2, 3, 62.8, 68.3, true, 15);
  return w.done();
};

/** Roosevelt Island (1955): a red lift span of 418 ft. */
const roosevelt: Builder = () => {
  const w = new Work('roosevelt', 0x9f4238), hi = both([0, 15], [20, 14.6], [40, 13.6], [50, 12.7], [63, 11]);
  w.slab(w.from, w.to, -8, 7, 0, 1.4);
  for (const o of [-6.4, 6.4]) w.truss(-63, 63, o, () => -1.4, hi, 10.5); w.across(-63, 63, 10.5, -6.4, 6.4, hi);
  liftTowers(w, w.steel(), 69, () => 4.6, 6.6, 9.5, 47, 52, true);
  w.piers(95, w.to, 24, 4.5, -1.6);
  return w.done();
};

/** Wards Island (1951): a lift bridge for walkers, 312 ft. */
const wards: Builder = () => {
  const w = new Work('wards', 0x4b8f88), st = w.steel();
  w.slab(w.from, w.to, -1.9, 1.9, 0, 1.8, w.mat('concrete'), st);
  for (const x of [-50, 50]) { w.box(w.mat('concrete'), x - 4, x + 4, -8, 3.4, -9, 9, true); w.portal(st, x, { y0: 3.3, y1: 57.2, out: () => 4.9, thick: () => 1.9, open: [{ y0: 3.5, y1: 53, half: () => 3.3, arch: 0 }] }); }
  w.piers(w.from + 4, -80, 40, 1.4, -2, w.mat('concrete'), [1.6, 1.4]); w.piers(82, 130, 45, 1.4, -2, w.mat('concrete'), [1.6, 1.4]);
  return w.done();
};

/** Arthur Kill (1959): the railroad's lift bridge of 558 ft, the longest there is. Drawn with its span down, so that the tracks go across (it mostly waits at the top). */
const kill: Builder = () => {
  const w = new Work('kill', 0x5b6361), hi = both([0, 21], [20, 20.4], [35, 19.3], [50, 17.9], [65, 16], [84, 12.8]);
  w.slab(w.from, w.to, -5, 5, 0, 2, w.mat('ties'));
  for (const o of [-5.4, 5.4]) w.truss(-84, 84, o, () => -1.6, hi, 12); w.across(-84, 84, 12, -5.4, 5.4, hi);
  liftTowers(w, w.steel(), 91.5, () => 5.4, 5.5, 3, 58, 65.2, false, 12);
  w.piers(w.from, -112, 24, 3.5, -2.2); w.piers(112, w.to, 24, 3.5, -2.2);
  return w.done();
};

/** A bridge that turns: a truss, highest over the round pier it turns on. `o`: how far out its two trusses stand, `mid`: their middle. */
function swing(w: Work, half: number, o: number, mid: number, hi: (s: number) => number, pier: number, step: number) {
  for (const s of [-1, 1]) w.truss(-half, half, mid + s * o, () => -1.2, hi, step, { chord: 0.6, web: 0.4 });
  w.across(-half + step, half - step, step, mid - o, mid + o, hi, 0.4);
  w.add(w.mat('granite'), new THREE.CylinderGeometry(pier, pier + 1, 8 + w.deck(0) - 5, 20).translate(0, (w.deck(0) - 5 - 8) / 2, mid)); w.solid(-pier, pier, mid - pier, mid + pier, -8, w.deck(0) - 5);
  w.add(w.steel(0.85), new THREE.CylinderGeometry(pier * 0.7, pier * 0.7, 3.6, 16).translate(0, w.deck(0) - 3.4, mid));
}

/** Spuyten Duyvil (1900): the railroad's swing bridge, low over the water, three fixed spans beside it. */
const spuyten: Builder = () => {
  const w = new Work('spuyten', 0x73776f), st = w.steel();
  w.slab(w.from, w.to, -4, 4, 0, 1, w.mat('ties'));
  swing(w, 44, 4.7, 0, both([0, 13.5], [4, 13.4], [13, 9.8], [33, 9.8], [44, 0]), 5.5, 8.8);
  for (const [a, b] of [[-79, -47], [47, 78], [80, 111]]) for (const o of [-4.7, 4.7]) w.truss(a, b, o, () => -0.8, by([a, 0], [a + 8, 9.7], [b - 8, 9.7], [b, 0]), 5.2, { chord: 0.55, web: 0.35 }, st);
  for (const x of [-79, -46, 46, 79]) w.box(w.mat('granite'), x - 2, x + 2, -8, 1.8, -5.5, 5.5, true);
  return w.done();
};
/** The swing bridges of the Harlem River: Willis Avenue (2010, 304 ft), Third Avenue (2004, 300 ft), Madison Avenue (1910, 300 ft), 145th Street (2006, 300 ft), Macombs Dam (1895, 408 ft), University Heights (1908, 264 ft). */
const willis: Builder = () => { const w = new Work('willis', 0xa8b0b0); w.slab(w.from, w.to, -12.6, 11, 0, 1.3); swing(w, 53, 11.5, -0.7, both([0, 14.1], [8, 13.4], [24, 10.8], [40, 7.9], [48, 6.6], [53, 0]), 11, 8.8); w.piers(w.from + 15, -56, 30, 8.5, -1.6); w.piers(56, w.to, 30, 8.5, -1.6); return w.done(); };
const thirdave: Builder = () => { const w = new Work('thirdave', 0x9ea7a6); w.slab(w.from, w.to, -14, 14, 0, 1.3); swing(w, 54, 10.6, 0, both([0, 11.9], [5, 11.2], [13, 9.4], [20, 7.7], [35, 7.2], [50, 6.8], [54, 0]), 11, 9); w.piers(w.from + 40, -57, 26, 10, -1.6); w.piers(57, w.to, 26, 10, -1.6); return w.done(); };
const madison: Builder = () => { const w = new Work('madison', 0x9aa39c); w.slab(w.from, w.to, -13.5, 13.5, 0, 1.3); swing(w, 46, 9.3, 0.8, both([0, 12.6], [5, 12.3], [14, 10.2], [26, 7.9], [39, 6.8], [46, 0]), 10.5, 7.7); w.piers(w.from, -49, 24, 9, -1.6); w.piers(49, w.to, 24, 9, -1.6); return w.done(); };
const b145: Builder = () => { const w = new Work('b145', 0xa0a49a); w.slab(w.from, w.to, -14, 14.6, 0, 1.3); swing(w, 46.5, 8.6, 0.6, both([0, 14.4], [4, 14.3], [20, 12], [38, 8.9], [46.5, 0]), 10.5, 7.7); w.piers(w.from + 8, -49, 24, 9, -1.6); w.piers(49, w.to, 24, 9, -1.6); return w.done(); };
const macombs: Builder = () => {
  const w = new Work('macombs', 0xb3a993), camel = by([127, 0], [131, 7.1], [139, 8.9], [147, 10.4], [157, 11.1], [167, 10.4], [177, 8.8], [183, 6.8], [187, 0]);
  w.slab(w.from, w.to, -11, 11, 0, 1.3);
  swing(w, 60, 7.4, 0, both([0, 17.7], [4, 17.7], [8, 14.9], [16, 11.9], [28, 9.1], [42, 7.1], [55, 6.3], [60, 0]), 10, 7.5);
  for (const o of [-7.4, 7.4]) w.truss(127, 187, o, () => -1.2, camel, 7.5, { chord: 0.6, web: 0.4 }); w.across(134.5, 179.5, 7.5, -7.4, 7.4, camel, 0.4);
  w.piers(w.from, -63, 28, 7.5, -1.6, w.mat('granite')); w.piers(63, 127, 32, 7.5, -1.6, w.mat('granite')); w.piers(187, w.to, 28, 7.5, -1.6, w.steel(0.85), [1.2, 1.4]);
  return w.done();
};
const uheights: Builder = () => { const w = new Work('uheights', 0x7f8d83); w.slab(w.from, w.to, -11.4, 9, 0, 1.2); swing(w, 42, 8.1, -1.1, both([0, 14.1], [4, 13.9], [9, 11.6], [18, 8.9], [32, 7], [42, 0]), 8, 7); w.piers(w.from, -45, 24, 7, -1.5); w.piers(45, w.to - 20, 24, 7, -1.5); return w.done(); };

/** Pulaski (1954): a drawbridge of four leaves over Newtown Creek, 177 ft between its piers. */
const pulaski: Builder = () => {
  const w = new Work('pulaski', 0x9c4f42), con = w.mat('concrete');
  w.slab(w.from, w.to, -14.6, 11.6, 0, 1.8);
  for (const x of [-32, 32]) { w.box(con, x - 6, x + 6, -8, w.deck(x) - 2, -15, 12, true); for (const o of [-16.4, 13.4]) w.box(w.mat('granite'), x - 2.5, x + 2.5, -8, w.deck(x) + 4.6, o - 1.8, o + 1.8, true); }
  w.piers(w.from + 60, -52, 26, 9.5, -2); w.piers(52, w.to, 26, 9.5, -2);
  return w.done();
};

export const BRIDGE_BUILDERS: Record<string, Builder> = {
  gwb, vnb: verrazzano, whitestone, throgs, rfk, hellgate, bayonne, goethals, kosciuszko, outerbridge, marine, crossbay, hudson, high, washington, hamilton,
  queensboro, manhattan, williamsburg, brooklyn, rfklift, parkave, broadway, roosevelt, wards, kill, spuyten, willis, thirdave, madison, b145, macombs, uheights, pulaski,
};
