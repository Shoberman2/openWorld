// The Pulitzer Fountain and the Sherman Monument as measured: plan from the city's aerial photographs, heights from
// photographs with a fitted camera, sizes of the figures from the parks department's record of its monuments.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { GeoFrame } from '../frame.ts';
import { LANDMARKS } from './catalog.ts';
import { BASINS, FOOT, FOUNTAIN, MONUMENT, SQUARE_STUDIO, pulitzer, shermanMonument } from './grand-army-plaza.ts';
import { GROUP } from './plaza-figures.ts';
import { PLAZA } from './plaza-facts.ts';
import { cut, measure } from './plaza-fixture.ts';

const about = (a: number, b: number, e: number, what: string) => assert.ok(Math.abs(a - b) <= e, `${what}: ${a.toFixed(2)} instead of ${b}`);
const made = Object.fromEntries(Object.entries(SQUARE_STUDIO).map(([k, f]) => [k, f()]));
for (const g of Object.values(made)) g.position.set(0, 0, 0);
const part = (g: THREE.Object3D, name: RegExp) => { const o = new THREE.Group(); g.traverse((m) => { if ((m as THREE.Mesh).isMesh && name.test(m.name)) o.add(m.clone()); }); return o; };
const top = (g: THREE.Object3D, name: RegExp) => new THREE.Box3().setFromObject(part(g, name));

/** How far each stands from the middle of the hotel: towards Fifth Avenue, and along it towards 58th Street. */
const FROM = { pulitzer: [86.92, 6.2], sherman: [85.8, -91.75] };
test('both stand where the city has them, turned like the hotel', () => {
  const f = new GeoFrame(PLAZA.lat, PLAZA.lon), b = (PLAZA.bearing * Math.PI) / 180;
  for (const id of ['pulitzer', 'sherman'] as const) {
    const l = LANDMARKS.find((q) => q.id === id)!, p = f.toLocal(l.lat, l.lon); assert.equal(l.bearing, PLAZA.bearing); assert.deepEqual(l.exact, FOOT[id]); assert.ok(!l.zone, 'takes no building of the map');
    about(p.x * Math.cos(b) + p.z * Math.sin(b), FROM[id][0], 0.2, `${id} from the hotel towards Fifth Avenue`); about(-p.x * Math.sin(b) + p.z * Math.cos(b), FROM[id][1], 0.2, `${id} along it`);
    // The parks department's own points, which are good to a few meters.
    const [lat, lon] = id === 'sherman' ? [40.7647972, -73.9730716] : [40.7640312, -73.9736178], q = f.toLocal(lat, lon); assert.ok(Math.hypot(q.x - p.x, q.z - p.z) < 3, id);
  }
});

test('the fountain: 72 feet wide, three stepped basins, two rings of twelve sides, the bowl, Pomona on top', () => {
  const xs = BASINS.outer.filter((_, i) => i % 2 === 0); about(Math.max(...xs) - Math.min(...xs), 21.95, 0.2, 'width of the lowest basin (72 feet)');
  assert.deepEqual([...FOUNTAIN.rims].sort((a, b) => a - b), FOUNTAIN.rims); assert.equal(FOUNTAIN.rims.length, 3);
  const g = made.fountain;
  // From the north, on the axis: every wall further back than the one below it.
  const steps = [0.4, 0.8, 1.22, 1.7, 2.7].map((y) => cut(part(g, /stone/), y)('z', -1, 0.35)!.at); assert.deepEqual([...steps].sort((a, b) => a - b), steps);
  about(steps[3], -FOUNTAIN.across[0], 0.12, 'lower ring'); about(steps[4], -FOUNTAIN.across[1], 0.12, 'upper ring');
  // Twelve sides: the wall is nearest in the middle of each and furthest at its corners.
  const c = cut(part(g, /stone/), 2.0);
  about(c('x', 1, 0, 8)!.at, FOUNTAIN.across[0], 0.12, 'side towards Fifth Avenue'); about(c('x', 1, 1.2, 8)!.at, FOUNTAIN.across[0], 0.12, 'the same side, 1.2 m on'); assert.ok(c('x', 1, 2.6, 8)!.at < FOUNTAIN.across[0] - 0.5, 'and the next one turns away'); assert.equal(FOUNTAIN.sides, 12);
  const p = top(g, /bronze/); about(p.max.y, FOUNTAIN.top, 0.15, 'the top of the figure'); about(p.max.y - p.min.y, 2.36, 0.15, 'the figure (7 feet 9)'); about(p.min.y, FOUNTAIN.drum, 0.1, 'the foot of the figure');
});

test('the monument: steps, pedestal, and the gilded group in the sizes on record', () => {
  const g = made.sherman, M = MONUMENT, gold = top(g, /gold/), steps = cut(part(g, /stone/), 0.1);
  about(steps('x', 1, 0, 6)!.at - steps('x', -1, 0, 6)!.at, 9.35, 0.1, "steps across (30'8\")"); about(steps('z', 1, 0, 8)!.at - steps('z', -1, 0, 8)!.at, 12.95, 0.1, "steps along (42'6\")");
  about(gold.max.y, M.top, 0.12, 'the rider\'s head'); about(gold.max.y - M.bench, 7.42, 0.2, "all of it above the bench (24'4\")"); about(gold.max.y - M.band, 4.72, 0.2, "rider and horse above the gilt band (15'6\")"); about(M.band - M.bench, 2.69, 0.05, "the pedestal between them (8'10\")");
  // Victory walks ahead of the horse, on its left side; the group looks towards 58th Street.
  assert.ok(GROUP.victory.z > GROUP.horse.z + 1.5 && GROUP.victory.x > GROUP.horse.x); assert.ok(gold.max.z > 2.2 && gold.min.z < -2.2);
  // Nothing hovers: the hooves that stand and her foot touch the rock.
  for (const [x, z] of [[GROUP.horse.x + 0.17 * GROUP.horse.s, GROUP.horse.z + 0.14 * GROUP.horse.s], [GROUP.horse.x - 0.18 * GROUP.horse.s, GROUP.horse.z - 1.3 * GROUP.horse.s], [GROUP.victory.x + 0.07 * GROUP.victory.s, GROUP.victory.z + 0.12 * GROUP.victory.s]]) {
    const low = (n: RegExp, most: boolean) => { let y = most ? -9 : 99; part(g, n).traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > M.band && Math.hypot(p.getX(i) - x, p.getZ(i) - z) < 0.16) y = most ? Math.max(y, p.getY(i)) : Math.min(y, p.getY(i)); }); return y; };
    assert.ok(low(/gold/, false) <= low(/stone/, true) + 0.03, `the foot at ${x.toFixed(2)}, ${z.toFixed(2)}: ${low(/gold/, false).toFixed(2)} over ${low(/stone/, true).toFixed(2)}`);
  }
});

test('light enough: near by 60,000 triangles in 8 draws at most for each half, from afar 8,000', () => {
  for (const n of ['fountain', 'sherman']) { const a = measure(made[n]), b = measure(made[`${n}Far`]); assert.ok(a.triangles <= 60_000 && a.meshes <= 8, `${n}: ${a.triangles}, ${a.meshes}`); assert.ok(b.triangles <= 8000 && b.meshes <= 8, `${n} from afar: ${b.triangles}, ${b.meshes}`); about(b.box.max.y, a.box.max.y, 0.25, `${n}: height of the far copy`); }
});

test('it lies just on top of the city\'s paving, and goes on at that level over its gaps and over the bed dug for the water', () => {
  // A square that rises to the north. The map has paths on it, 0.24 m up, on the land as it was; the ground one can ask for has a bed dug into it for the fountain's water, with slanting sides.
  const slope = (z: number) => -z * 0.02, bed = (x: number, z: number) => Math.max(0, Math.min(1, (14 - Math.abs(x)) / 4, (z + 24) / 4, (15 - z) / 4));
  for (const [make, name] of [[pulitzer, 'pulitzer'], [shermanMonument, 'sherman']] as const) for (const detailed of [true, false]) {
    const deep = (x: number, z: number) => (name === 'pulitzer' ? -2.4 * bed(x, z) : 0), foot = slope(FOOT[name][1]);
    const b = make(); b.settle!((x, z) => slope(z) + deep(x, z) - foot, () => (detailed ? 0.24 : 0));
    const half = b.group.children[0] as THREE.LOD, eye = new THREE.PerspectiveCamera(); eye.position.set(0, 5, 60); eye.updateMatrixWorld(true); half.updateMatrixWorld(true);
    for (let i = 0; i < 4000 && !half.children.some((c) => c.visible && c.children.some((m) => /slab$/.test(m.name) && !/far/.test(m.name))); i++) half.update(eye);
    half.updateMatrixWorld(true); let n = 0; const p = new THREE.Vector3();
    half.traverseVisible((o) => { const m = o as THREE.Mesh; if (!m.isMesh || !/-(ground|cobble|slab)$/.test(m.name)) return; const a = m.geometry.attributes.position; for (let i = 0; i < a.count; i++) { p.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld); const over = p.y - (slope(p.z) - foot); n++; assert.ok(over > 0.245 && over < 0.4, `${name}: ${over.toFixed(2)} above the ground at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`); } });
    assert.ok(n > 100, `${name}: ${n} corners looked at`);
    // And somebody can stand on it there.
    const at = (x: number, z: number) => Math.max(...b.solids.filter((s) => s.ring.length === 8 && s.ring[0] <= x && s.ring[2] >= x && s.ring[1] <= z && s.ring[5] >= z).map((s) => s.y1)); const [x, z] = name === 'pulitzer' ? [2, -28] : [5, 20];
    about(at(x, z), slope(z) - foot + 0.24, 0.08, `${name}: the floor`);
  }
});
