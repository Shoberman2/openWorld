import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inRing } from '../build/geo.ts';
import { BY_ID, LANDMARKS, NAMED } from './catalog.ts';
import { MEASURED, facesOf } from './measured.ts';

/**
 * Middle (latitude, longitude), turn of the walls (degrees clockwise) and highest point above the ground on record (m), written down here
 * from the city's 3-D survey of 2014, so that neither the catalog nor measured.json can move without this test saying so.
 */
const SURVEY: Record<string, [number, number, number, number]> = {
  esb: [40.748486, -73.985762, 28.96, 440.4], chrysler: [40.751623, -73.975346, 29.09, 317.4], gct: [40.752727, -73.977239, 29.21, 47.2], nypl: [40.753193, -73.982221, 29.02, 38.1],
  stpat: [40.758503, -73.97613, 28.53, 99.9], citigroup: [40.758359, -73.969966, 28.8, 279.6], hearst: [40.766565, -73.983614, 29.11, 182.6], owtc: [40.712937, -74.013004, 29.49, 546.3],
  woolworth: [40.712462, -74.008338, 31.1, 242.6], guggenheim: [40.783011, -73.958887, 28.75, 41.1], liberty: [40.689232, -74.044534, 57.13, 89.4],
};
/** From the city's outlines of today and its aerial photo of 2022: middle, turn, height (from documents: 432 Park Avenue and 56 Leonard by their floors, the arch 77 feet). */
const SEEN: Record<string, [number, number, number, number]> = {
  park270: [40.755979, -73.975967, 29, 423], w57: [40.7647, -73.9774, 29, 435], hy30: [40.753547, -74.000925, 29, 387.1], hy10: [40.752696, -74.001546, 29, 268],
  park432: [40.761534, -73.971665, 29, 425.5], vessel: [40.753807, -74.002161, 29, 46], oculus: [40.711538, -74.011425, 38.28, 52], leonard56: [40.717638, -74.006296, 29, 250], washarch: [40.731238, -73.997098, 32.84, 23.5],
  apple5th: [40.763845, -73.972962, 29, 10], rink: [40.758653, -73.97842, 29, 10], unisphere: [40.746408, -73.845069, 0, 42.7], wonderwheel: [40.57405, -73.979128, 5, 45.7], jump: [40.572964, -73.984417, 0, 76.2], cyclone: [40.5745956, -73.977704, 4.906, 26.4],
  // Monuments: middles, turns and heights from the laser survey of 2014 (the stadium's roof, of 2016, from photographs against the bowl's surveyed rim).
  poolnorth: [40.7121394, -74.0131757, 29.06, 1.1], poolsouth: [40.7110295, -74.0130803, 29.06, 1.1], bkarch: [40.6729897, -73.9699029, -8.87, 30.8], prisonship: [40.6917894, -73.9755317, 43, 44.2],
  haupt: [40.8639378, -73.8819426, -32.6, 26.6], nyspavilion: [40.7435305, -73.8443652, -24.3, 31.4], nystowers: [40.7439466, -73.8449647, 0, 68.9], asheroof: [40.7498901, -73.8470478, -23.5, 52.4],
  stjohn: [40.8038, -73.9619, 29, 53.5], riverside: [40.8119116, -73.9631324, 29, 119.6], domino: [40.7144285, -73.9673203, 19.4, 80], armory: [40.8684105, -73.8981574, 30.4, 41.9], penn2: [40.7499806, -73.9921901, 28.9, 131.5], bergdorf: [40.7634824, -73.9740635, 29, 47.7], solow: [40.7638292, -73.9749457, 29, 204.5],
  bkmuseum: [40.6713, -73.9637, 15.3, 32.3], littleisland: [40.742005, -74.01061, 0, 21], pepsi: [40.747475, -73.957695, 20.6, 21.5], citycenter: [40.763838, -73.979477, 29, 52.6], twa: [40.6459, -73.7776, 0, 16.3], halloffame: [40.858816, -73.914177, 0, 9], intrepid: [40.764734, -74.000829, 115.6, 53], willets: [40.758331, -73.843295, -21, 31.3], silvercup: [40.751338, -73.943696, 30.6, 43.5], gantries: [40.744784, -73.95875, 13.9, 16.9], redlight: [40.850255, -73.946963, 29, 12.25], bethesda: [40.774316, -73.970833, 29, 8.5], fourfreedoms: [40.74976, -73.96135, 0, 3.7], revson: [40.772315, -73.983395, 29, 4.4], navycranes: [40.7009, -73.9708, 0, 48.1],
  snugharbor: [40.6444031, -74.1020966, 16.2, 18.8], channel: [40.758438, -73.977915, 29, 2],
};
const meters = (a: { lat: number; lon: number }, b: [number, number, ...unknown[]]) => Math.hypot((a.lat - b[0]) * 111132, (a.lon - b[1]) * 111320 * Math.cos((b[0] * Math.PI) / 180));

test('every landmark stands where it was measured, turned and as high as measured', () => {
  for (const [id, m] of Object.entries({ ...SURVEY, ...SEEN })) {
    const l = BY_ID.get(id)!;
    assert.ok(l, id);
    assert.ok(meters(l, m) < 0.3, `${id} is ${meters(l, m).toFixed(1)} m off`);
    assert.ok(Math.abs(l.bearing - m[2]) < 0.1, `${id} is turned ${l.bearing}, measured ${m[2]}`);
    assert.ok(Math.abs(l.height - m[3]) <= 2, `${id} is ${l.height} m high, measured ${m[3]}`);
    assert.ok(l.exact || l.road, `${id} has to stay at its place whatever the map says`);
  }
  // Nobody comes in without a measurement (the Plaza Hotel, its square and the bridges have tests of their own).
  assert.deepEqual(LANDMARKS.filter((l) => !l.road).map((l) => l.id).filter((id) => !SURVEY[id] && !SEEN[id] && !['plaza', 'pulitzer', 'sherman'].includes(id)), []);
});

test('the shapes they are built from are the survey: middle, turn and height', () => {
  for (const [id, m] of Object.entries(SURVEY)) {
    const s = MEASURED[id];
    assert.ok(meters(s, m) < 0.3 && Math.abs(s.turn - m[2]) < 0.05, `${id}: ${s.lat}, ${s.lon}, ${s.turn}`);
    const faces = s.bodies.flatMap(facesOf);
    assert.ok(Math.abs(Math.max(...faces.map((f) => f.hi)) - m[3]) < 0.1, `${id}: ${Math.max(...faces.map((f) => f.hi))}`);
    // Its middle is the middle of what stands on the ground.
    const x = faces.filter((f) => f.what === 'wall').flatMap((f) => f.pts.map((p) => p[0]));
    assert.ok(Math.abs(Math.min(...x) + Math.max(...x)) < (id === 'liberty' ? 3 : 1), id);
  }
});

test('walls look outward: the building is behind them, not in front', () => {
  for (const [id, s] of Object.entries(MEASURED)) {
    // (A statue has no outline. The museum's and the station's courts are part of theirs.)
    const b = s.bodies[0], out = b.outlines.map((r) => r.map((v) => v / 100));
    let right = 0, wrong = 0;
    for (const f of facesOf(b)) {
      if (f.what !== 'wall' || f.lo > 1) continue;
      const there = (d: number) => out.some((r) => inRing(r, f.x + f.n[0] * d, f.z + f.n[2] * d)), front = there(0.4), back = there(-0.4);
      if (back && !front) right++; else if (front && !back) wrong++;
    }
    assert.ok(right > 3 * wrong, `${id}: ${right} right, ${wrong} wrong`);
  }
});

test('buildings that stand as surveyed have their name, and no hand-built twin', () => {
  const hand = new Set(LANDMARKS.map((l) => l.name));
  for (const n of Object.values(NAMED)) assert.ok(!hand.has(n.name), n.name);
  for (const s of Object.values(MEASURED)) assert.ok(!NAMED[s.bin], String(s.bin));
});
