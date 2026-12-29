// The Plaza Hotel as it was measured and counted: the model has to keep to it. Windows, dormers and heights come from the
// drawings and straight photographs of its three fronts, planes and roofs from the city's survey and laser scan (see plaza-facts.ts).
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { WORLD, mercX, mercY, tileXY } from '../frame.ts';
import { buildChunk } from '../build/chunk.ts';
import { encodeTile } from '../build/fixture.ts';
import { decodeTile } from '../mvt.ts';
import { LANDMARKS } from './catalog.ts';
import { plaza, plazaNear } from './plaza.ts';
import { plazaFar } from './plaza-far.ts';
import { lampCount } from './plaza-look.ts';
import { DORMERS, EAST_BAYS, GABLE, LOGGIA, NORTH, PLATFORMS, PLAZA, PORCH, PORTICO, ROOF, SMALL_GABLES, SOUTH, TURRET, WING, rowOf, sill, up } from './plaza-facts.ts';
import { cut as cutAt, measure, runs } from './plaza-fixture.ts';
import { landmarkZones } from './zones.ts';

const near = plazaNear(), far = plazaFar(), GLASS = /glass/;
/** Cut at a height of the drawings. */
const cut = (o: typeof near, y: number) => cutAt(o, up(y));
const about = (a: number, b: number, e: number, what: string) => assert.ok(Math.abs(a - b) <= e, `${what}: ${a.toFixed(2)} instead of ${b}`);

test('the walls stand in the planes of the city survey, and step back where the building does', () => {
  const c = cut(near, 30);
  about(c('x', 1, 14.5)!.at, 42.45, 0.05, 'Fifth Avenue, pavilion'); about(c('x', 1, 2.2)!.at, 40.85, 0.05, 'Fifth Avenue, middle');
  about(c('z', -1, 33.5)!.at, -30.7, 0.05, 'park side, pavilion'); about(c('z', -1, 3)!.at, -30.4, 0.05, 'park side, middle');
  about(c('z', 1, 33)!.at, 30.5, 0.05, '58th Street, pavilion'); about(c('z', 1, -13)!.at, 29.5, 0.05, '58th Street, annex');
  about(c('x', -1, 20)!.at, -44.1, 0.05, 'west end of the ten-story wing'); about(cut(near, 40)('x', -1, 20)!.at, -39.15, 0.05, 'west end of the annex above it'); assert.ok(WING.roof < 40);
});

test('every floor of brick has its windows: 16 on Fifth Avenue, 24 on the park, 30 on 58th Street', () => {
  // (Two floors in the middle and one just below the cornice; the round corner turrets are left out.)
  for (const floor of [5, 8, 10]) {
    const c = cut(near, sill(floor) + 1.3), on = (axis: 'x' | 'z', side: 1 | -1, spans: [number, number][]) => spans.map(([a, b]) => runs(c, axis, side, a, b, GLASS));
    assert.deepEqual(on('x', 1, [[-25.8, -10.7], [-10.3, 9.8], [10.5, 25.2]]), [4, 8, 4], `Fifth Avenue, floor ${floor}`);
    // Four and two slits; five pairs, a single one and a slit; five and a slit.
    assert.deepEqual(on('z', -1, [[19.6, 37.2], [-12.6, 19], [-32.7, -13.2]]), [6, 12, 6], `Central Park South, floor ${floor}`);
    // Four and two slits; single, pair, single; the annex's ten pairs.
    assert.deepEqual(on('z', 1, [[19.2, 37.3], [5.5, 18.7], [-39, 5.1]]), [6, 4, 20], `58th Street, floor ${floor}`);
  }
  assert.equal(EAST_BAYS.length, 4); assert.equal(NORTH.pairs.length, 5); assert.equal(SOUTH.annex.length, 10);
});

test('five arches open the loggia under the eaves, and each corner turret has windows all the way up', () => {
  const c = cut(near, 62); let open = 0, was = false;
  for (let z = -10.2; z <= 9.7; z += 0.05) { const s = c('x', 1, z), deep = !!s && s.at < 40.85 - 0.5; if (deep && !was) open++; was = deep; }
  assert.equal(open, 5); assert.equal(LOGGIA.at.length, 5);
  for (const z of [TURRET.north, TURRET.south]) for (const floor of [5, 9, 12, 15]) { const [a, b] = rowOf(floor); assert.ok(runs(cut(near, (a + b) / 2), 'x', 1, z - 2.4, z + 2.4, GLASS) >= 1, `turret at ${z}, floor ${floor}`); }
});

test('eaves, gables, roof and tips are as high as measured', () => {
  const b = measure(near).box;
  // The gable's stone ends there: something a little below, nothing of the gable a little above.
  assert.ok(cut(near, GABLE.tip - 0.6)('x', 1, GABLE.at)!.at > 41); assert.ok((cut(near, GABLE.tip + 3)('x', 1, GABLE.at)?.at ?? 0) < 41);
  assert.equal(PLATFORMS.length, 5);
  // By the laser scan, over the sidewalk of Fifth Avenue: the crested flat tops, the gutters of the long roofs, the terrace on 58th Street.
  const over = (x: number, z: number) => new THREE.Raycaster(new THREE.Vector3(x, 120, z), new THREE.Vector3(0, -1, 0)).intersectObject(near, true)[0]?.point.y ?? 0;
  for (const [x, z, y, what] of [[27, -22.6, 85.7, 'northeast platform'], [27, 22.4, 85.7, 'southeast platform'], [-21, -23.4, 85.7, 'northwest platform'], [3, -25.4, 79.3, 'gutter over the park'], [-20, 20.2, 81.7, 'terrace on 58th Street'], [-41.5, 20, 35.5, 'ten-story wing']] as const) about(over(x, z), y, 0.35, what);
  about(up(SMALL_GABLES.tip), 76.76, 0.05, 'copper gables'); about(up(ROOF.southGutter), 80.55, 0.05, 'gutter on 58th Street');
  about(b.max.y, 99.5, 1, 'flagpoles'); assert.ok(b.min.y <= -2.9, 'the walls reach three meters into the ground');
  about(b.max.z, 33.4, 1, 'towards 58th Street'); about(b.min.z, -35.6, 1, 'towards the park');
});

test('the doors: six columns and five bays on Fifth Avenue, six pillars and three openings on the park', () => {
  const c = cut(near, 6.4), pillars = (axis: 'x' | 'z', side: 1 | -1, u0: number, u1: number, front: number, what = /stone/) => { let n = 0, was = false; for (let u = u0; u <= u1; u += 0.05) { const s = c(axis, side, u), is = !!s && Math.abs(s.at) > front && what.test(s.name); if (is && !was) n++; was = is; } return n; };
  assert.equal(PORTICO.columns, 6); assert.equal(pillars('x', 1, -11.6, 11.1, 44.45), 6);
  assert.equal(PORCH.pillars.length, 6); assert.equal(pillars('z', -1, -4, 15.2, 31.45, /stone|trim/), 6);
});

test('the dormers: every one of the drawings, row by row', () => {
  const row = (y: number, axis: 'x' | 'z', side: 1 | -1, a: number, b: number) => runs(cut(near, y), axis, side, a, b, GLASS);
  // Fifth Avenue, between the gables: eleven under curved caps; the copper ones in the wall.
  assert.equal(row(73.8, 'x', 1, -11, 10.6), 11); assert.equal(row(67, 'x', 1, -9.8, 9.4), 5);
  // The park: thirteen, then six big and seven small, then six and four; six in the wall and five little stone ones.
  assert.equal(row(73.8, 'z', -1, -14.6, 21), 13); assert.equal(row(70.6, 'z', -1, -14.6, 21), 13); assert.equal(row(67.2, 'z', -1, -11.5, 19), 10); assert.equal(row(63, 'z', -1, -11.5, 19), 11);
  // 58th Street west of the pavilion: six tall stone dormers of paired windows, the great one, four low ones in pairs, two single.
  assert.equal(row(67, 'z', 1, -38.8, 18.4), 12 + 2 + 8 + 2); assert.equal(row(70.4, 'z', 1, -38.8, 9), 12 + 2 + 4); assert.equal(row(74, 'z', 1, -38.8, 21), 12 + 4 + 4 + 2);
  assert.deepEqual([DORMERS.south.tall.length, DORMERS.south.low.length, DORMERS.south.single.length], [6, 4, 2]);
});

test('light enough: near by 12 draws and 200,000 triangles at most, from afar 8 and 10,800, and of the same size', () => {
  const n = measure(near), f = measure(far);
  assert.ok(n.meshes <= 12 && n.triangles <= 200_000, `${n.meshes} draws, ${n.triangles} triangles`); assert.ok(f.meshes <= 8 && f.triangles <= 10_800, `${f.meshes} draws, ${f.triangles} triangles`);
  for (const k of ['x', 'y', 'z'] as const) { about(f.box.max[k], n.box.max[k], 0.6, `far copy, most ${k}`); about(f.box.min[k], n.box.min[k], 0.6, `far copy, least ${k}`); }
});

test('the hotel takes over its own part of the block, and leaves its neighbor standing', () => {
  const l = LANDMARKS.find((q) => q.id === 'plaza')!; assert.deepEqual([l.lat, l.lon, l.bearing], [PLAZA.lat, PLAZA.lon, PLAZA.bearing]);
  const z = 14, t = tileXY(l.lat, l.lon, z), tx = Math.floor(t.x), ty = Math.floor(t.y), k = Math.cos((l.lat * Math.PI) / 180), s = WORLD / 2 ** z, b = (l.bearing * Math.PI) / 180;
  const zones = landmarkZones({ z, tx, ty, k } as Parameters<typeof landmarkZones>[0]), x0 = (mercX(l.lon) - tx * s + WORLD / 2) * k, z0 = (WORLD / 2 - ty * s - mercY(l.lat)) * k;
  const who = (x: number, y: number) => zones.claim(x0 + x * Math.cos(b) - y * Math.sin(b), z0 + x * Math.sin(b) + y * Math.cos(b), 70);
  // Middles of the outlines the maps have: the hotel in one piece, its old part, the annex. And of the houses around it.
  for (const [x, y] of [[4, 2], [18, 0], [-14, 20], [30, 26], [-28, -20]]) assert.equal(who(x, y), 'plaza', `${x}, ${y}`);
  for (const [x, y] of [[-37, -18], [-62, 0], [0, 60], [0, -60], [87, 8]]) assert.notEqual(who(x, y), 'plaza', `${x}, ${y}`);
});

test('nothing crosses the open court', () => {
  let n = 0; near.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; const P = m.geometry.attributes.position, I = m.geometry.index!; for (let i = 0; i < I.count; i += 3) { const a = [0, 1, 2].map((j) => I.getX(i + j)), mid = (f: (k: number) => number) => (f(a[0]) + f(a[1]) + f(a[2])) / 3, x = mid((k) => P.getX(k)), y = mid((k) => P.getY(k)), z = mid((k) => P.getZ(k)); if (x > -22 && x < 20.5 && z > -6 && z < 8.8 && y > 24) n++; } });
  assert.equal(n, 0);
});

test('every lamp of the street front gives light at night', () => {
  // Eight lanterns on Fifth Avenue, eleven on the park side, three on 58th Street, one on either round corner; eight candelabra; four canopies.
  assert.equal(lampCount(), 8 + 11 + 3 + 2 + 8 + 4);
});

test('nobody walks through its walls', () => {
  const b = plaza(), hit = (x: number, z: number, y: number) => b.solids.some((s) => y >= s.y0 && y <= s.y1 && s.ring[0] <= x && s.ring[2] >= x && s.ring[1] <= z && s.ring[5] >= z);
  for (const [x, z] of [[40, 0], [30, 25], [-20, -20], [-30, 20], [44, 0]]) assert.ok(hit(x, z, 1.5), `${x}, ${z}`);
  assert.ok(!hit(56, 0, 1.5) && !hit(0, -40, 1.5) && !hit(-20, 0, 40), 'the sidewalks and the air over the court are free');
});

test('no tree grows out of its walls', async (t) => {
  // (The canopy seen from the air reaches over the edge of the roof; its trees stand on the sidewalk or not at all.)
  const s = WORLD / 2 ** 14, tx = Math.floor((mercX(PLAZA.lon) + WORLD / 2) / s), ty = Math.floor((WORLD / 2 - mercY(PLAZA.lat)) / s), k = Math.cos((PLAZA.lat * Math.PI) / 180), b = (PLAZA.bearing * Math.PI) / 180;
  const read = (kind: string) => { const f = new URL(`../../../public/nyc/${tx}/${ty}.${kind}`, import.meta.url); if (!existsSync(f)) return null; const g = gunzipSync(readFileSync(f)); return g.buffer.slice(g.byteOffset, g.byteOffset + g.byteLength) as ArrayBuffer; };
  const nyc = read('nyc'), ways = read('way'); if (!nyc || !ways) { t.skip('no tiles here'); return; }
  const { out } = await buildChunk({ id: 1, z: 14, tx, ty, lod: 0, k, e0: 0 }, { layers: decodeTile(encodeTile([])), nyc, ways, dem: { at: () => 20 } });
  const px = (mercX(PLAZA.lon) + WORLD / 2 - tx * s) * k, pz = (WORLD / 2 - ty * s - mercY(PLAZA.lat)) * k, l = out.parks.trees; let near = 0;
  for (let q = 0; q < l.length; q += 7) { const e = l[q] - px, z = l[q + 2] - pz, x = e * Math.cos(b) + z * Math.sin(b), d = -e * Math.sin(b) + z * Math.cos(b); if (Math.hypot(x, d) < 150) near++; assert.ok(!(x > -32 && x < 42 && d > -30 && d < -10) && !(x > 21 && x < 42 && Math.abs(d) < 29) && !(x > -43 && x < 21 && d > 10 && d < 29), `a tree at ${x.toFixed(0)}, ${d.toFixed(0)}`); }
  assert.ok(near > 20, `${near} trees around it`);
});
