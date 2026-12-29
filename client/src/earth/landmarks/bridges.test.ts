// The great bridges against their documents (Wikipedia, which cites the Port Authority, MTA Bridges and Tunnels and NYC DOT), and against
// the table their roads run by: the model, the map's roads and the map's tracks have to be in the same place.
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import * as THREE from 'three';
import { BRIDGES, RAMPS, realDecks, type Bridge, type BridgeId } from '../build/nyc-bridges.ts';
import { buildTile } from '../build/fixture.ts';
import { Buf } from '../build/geo.ts';
import { buildRails } from '../build/rails.ts';
import { GeoFrame, tileXY } from '../frame.ts';
import type { Layers } from '../mvt.ts';
import { BRIDGE_LANDMARKS } from './bridge-catalog.ts';
import type { Built } from './kit.ts';

const paint: unknown = new Proxy({}, { get: (_, k) => (k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => paint), set: () => true });
Object.assign(globalThis, { document: { createElement: () => ({ getContext: () => paint, style: {} }) } });
const made = new Map<BridgeId, Built>();
before(async () => { const { BRIDGE_BUILDERS } = await import('./bridges.ts'); for (const id of Object.keys(BRIDGES)) made.set(id as BridgeId, BRIDGE_BUILDERS[id]()); });

const FT = 0.3048;
/** Mean high water over the zero of the heights (NAVD 88), at the Battery. */
const HIGH = 0.7;
/** Feet: main span between the towers (between the feet of an arch), top of the towers over mean high water, clear height under the main span. */
const PAPER: Partial<Record<BridgeId, { span?: number; top?: number; clear?: number }>> = {
  gwb: { span: 3500, top: 604, clear: 212 }, vnb: { span: 4260, top: 693, clear: 228 }, whitestone: { span: 2300, top: 377, clear: 134.8 }, throgs: { span: 1800, top: 360, clear: 142 }, rfk: { span: 1380, clear: 143 },
  // (Manhattan: Wikipedia says 1,480 ft, NYC DOT 1,470; the survey has 1,471.)
  brooklyn: { span: 1595.5, top: 272, clear: 127 }, manhattan: { span: 1470, top: 336, clear: 135 }, williamsburg: { span: 1600, clear: 135 }, goethals: { span: 900, top: 272, clear: 140 }, outerbridge: { span: 750 },
  hellgate: { span: 1017, clear: 135 }, bayonne: { span: 1675, clear: 215 }, hudson: { span: 841, clear: 143 }, washington: { span: 510, clear: 134 }, hamilton: { span: 555, clear: 103 }, high: { span: 450 },
  kosciuszko: { top: 287, clear: 90 }, marine: { clear: 55 }, crossbay: { clear: 55 }, kill: { top: 215, clear: 31 }, parkave: { clear: 25 }, broadway: { clear: 25 },
};
type P = [number, number, number];
const points = (b: Built) => { const out: P[] = []; b.group.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; const p = m.geometry.getAttribute('position'); for (let i = 0; i < p.count; i++) out.push([p.getX(i), p.getY(i), p.getZ(i)]); }); return out; };

test('towers and spans are as in the documents', () => {
  for (const [id, d] of Object.entries(PAPER) as [BridgeId, { span?: number; top?: number; clear?: number }][]) {
    const all = points(made.get(id)!), top = Math.max(...all.map((p) => p[1]));
    if (d.top) assert.ok(Math.abs(top - d.top * FT - HIGH) < 2.6, `${id}: the towers end at ${top.toFixed(1)} m, on paper ${(d.top * FT + HIGH).toFixed(1)}`);
    if (d.span) {
      // Between the middles of what reaches highest (towers); for the arches between their lowest points over the water.
      const arch = ['hellgate', 'bayonne', 'hudson', 'washington', 'hamilton', 'high'].includes(id);
      const mids = [-1, 1].map((s) => { const side = all.filter((p) => p[0] * s > 40 && (arch ? Math.abs(p[0]) < (d.span! * FT) / 2 + 4 : true)); if (arch) return Math.max(...side.map((p) => Math.abs(p[0]))); const hi = side.filter((p) => p[1] > top - 2.5); return (Math.min(...hi.map((p) => Math.abs(p[0]))) + Math.max(...hi.map((p) => Math.abs(p[0])))) / 2; });
      assert.ok(Math.abs(mids[0] + mids[1] - d.span * FT) < (arch ? 9 : 3), `${id}: ${(mids[0] + mids[1]).toFixed(1)} m between the towers, on paper ${(d.span * FT).toFixed(1)}`);
    }
    if (d.clear) {
      const x0 = id === 'kosciuszko' ? -20 : 0, under = Math.min(...all.filter((p) => Math.abs(p[0] - x0) < 16 && p[1] > 6).map((p) => p[1]));
      assert.ok(Math.abs(under - d.clear * FT - HIGH) < 3.1, `${id}: ${under.toFixed(1)} m free under the middle, on paper ${(d.clear * FT + HIGH).toFixed(1)}`);
    }
  }
});

test('every bridge of the table is a landmark at its place, as high as its model', () => {
  assert.deepEqual(BRIDGE_LANDMARKS.map((l) => l.model.slice(7)).sort(), Object.keys(BRIDGES).sort());
  for (const l of BRIDGE_LANDMARKS) {
    const b: Bridge = BRIDGES[l.model.slice(7) as BridgeId], box = new THREE.Box3().setFromObject(made.get(l.model.slice(7) as BridgeId)!.group);
    assert.deepEqual([l.lat, l.lon, l.bearing], [b.lat, b.lon, b.bearing]);
    assert.ok(Math.abs(box.max.y - l.height) < 1.2, `${l.id}: ${box.max.y.toFixed(1)}, not ${l.height}`);
    // Its model reaches as far as its roadway.
    const xs = b.way.map((p) => p[0]); assert.ok(box.min.x < Math.min(...xs) + 1 && box.max.x > Math.max(...xs) - 1, l.id);
    for (let i = 1; i < b.way.length; i++) {
      const [p, q] = [b.way[i - 1], b.way[i]], l0 = Math.hypot(q[0] - p[0], q[1] - p[1]);
      assert.ok(l0 > 1 && Math.abs(q[2] - p[2]) / l0 < 0.13, `${l.id}: from ${p} to ${q}`);
    }
  }
});

test('the model, a road of the map and a track lie on each other', () => {
  const frame = new GeoFrame(40.7644, -73.9745);
  for (const l of BRIDGE_LANDMARKS) {
    const id = l.model.slice(7) as BridgeId, b: Bridge = BRIDGES[id], t = tileXY(b.lat, b.lon, 14), tx = Math.floor(t.x), ty = Math.floor(t.y), r = frame.tileRect(14, tx, ty);
    // Two spots of the main span as landmarks/index.ts puts the model into the city.
    const c = frame.toLocal(b.lat, b.lon), rot = Math.PI / 2 - (b.bearing * Math.PI) / 180, long = frame.k / Math.cos((b.lat * Math.PI) / 180);
    const world = (x: number, z: number) => [c.x + (x * Math.cos(rot) + z * Math.sin(rot)) * long - r.x0, c.z + (-x * Math.sin(rot) + z * Math.cos(rot)) * long - r.z0];
    const e0 = 21, pts = [-25, -8, 8, 25].flatMap((x) => world(x, 0)), on = realDecks({ z: 14, tx, ty, lod: 0, k: frame.k, e0 } as never).of(pts, 9);
    assert.ok(on, id);
    const slab = points(made.get(id)!).filter((p) => Math.abs(p[2]) < b.w + 4);
    for (const x of [-25, 8, 25]) {
      const o = on!(...(world(x, 0) as [number, number]));
      assert.equal(o.loose, 0, id);
      // Something of the model lies right under the road there: its own roadway between the two nearest edges.
      const i = b.way.findIndex((p, q) => q < b.way.length - 1 && p[0] <= x && b.way[q + 1][0] >= x), [p, q] = [b.way[i], b.way[i + 1]], y = p[2] + ((q[2] - p[2]) * (x - p[0])) / (q[0] - p[0]);
      assert.ok(Math.abs(o.y + e0 - y) < 0.05, `${id}: the road at ${(o.y + e0).toFixed(2)}, the deck at ${y.toFixed(2)}`);
      assert.ok(slab.some((v) => Math.abs(v[0] - x) < 62 && Math.abs(v[1] - y + 0.12) < 0.9), `${id}: no deck at ${y.toFixed(1)}`);
    }
  }
});

test('a street across a bridge or under it stays where the map has it', () => {
  const b = BRIDGES.gwb, k = Math.cos((b.lat * Math.PI) / 180), t = tileXY(b.lat, b.lon, 14), job = { z: 14, tx: Math.floor(t.x), ty: Math.floor(t.y), lod: 0, k, e0: 0 } as never, d = realDecks(job), f = new GeoFrame(b.lat, b.lon), r = f.tileRect(14, Math.floor(t.x), Math.floor(t.y)), a = (b.bearing * Math.PI) / 180;
  const at = (x: number, z: number) => [Math.sin(a) * x + Math.cos(a) * z - r.x0, -Math.cos(a) * x + Math.sin(a) * z - r.z0];
  assert.equal(d.of([...at(100, -60), ...at(100, 60)], 1), null, 'across');
  assert.equal(d.of([...at(0, 80), ...at(200, 80)], 1), null, 'beside');
  const [up, low] = [2, 1].map((layer) => d.of([...at(-100, 6), ...at(100, 6)], layer)!(...(at(0, 6) as [number, number])).y);
  assert.ok(Math.abs(up - low - 9) < 1e-6 && up > 76, `${up} and ${low}`);
  // Past its end a road leaves the bridge's height only slowly.
  const past = d.of([...at(960, 0), ...at(1079.2, 0)], 2)!(...(at(1079.2, 0) as [number, number])); assert.ok(Math.abs(past.loose - 5) < 0.1);
});

test('on the anchorages of the Triborough the road stays up, a street beside them does not', () => {
  const b = BRIDGES.rfk, k = Math.cos((b.lat * Math.PI) / 180), f = new GeoFrame(b.lat, b.lon), t = tileXY(b.lat, b.lon, 14), r = f.tileRect(14, Math.floor(t.x), Math.floor(t.y)), d = realDecks({ z: 14, tx: Math.floor(t.x), ty: Math.floor(t.y), lod: 0, k, e0: 0 } as never), a = (b.bearing * Math.PI) / 180;
  const at = (x: number, z: number) => [Math.sin(a) * x + Math.cos(a) * z - r.x0, -Math.cos(a) * x + Math.sin(a) * z - r.z0];
  assert.ok(d.solid([...at(-470, 6), ...at(-416, 6)])); assert.ok(!d.solid([...at(-470, 40), ...at(-416, 40)])); assert.ok(!d.solid([...at(-380, 6), ...at(-300, 6)]));
});

test('where a bridge ends its road goes on down a ramp, and only the part on the ramp is cut out of the street', () => {
  for (const r of RAMPS) {
    const b: Bridge = BRIDGES[r.of], [t, o, y] = r.way[0], e = [b.way[0], b.way[b.way.length - 1]].find((p) => Math.hypot(p[0] - t, p[1] - o) < 0.2);
    assert.ok(e, `${r.of}: its ramp begins at ${t}, ${o}`);
    assert.ok([0, ...Object.values(b.levels ?? {})].some((l) => Math.abs(e[2] + l - y) < 0.11), `${r.of}: from ${e[2]} to ${y}`);
    for (let i = 1; i < r.way.length; i++) { const [p, q] = [r.way[i - 1], r.way[i]], l = Math.hypot(q[0] - p[0], q[1] - p[1]); assert.ok(l > 4 && Math.abs(q[2] - p[2]) / l < 0.14, `${r.of}: from ${p} to ${q}`); }
    // A street that runs down its middle and 60 m on.
    const k = Math.cos((b.lat * Math.PI) / 180), f = new GeoFrame(b.lat, b.lon), a = (b.bearing * Math.PI) / 180, at = (x: number, z: number) => [Math.sin(a) * x + Math.cos(a) * z, -Math.cos(a) * x + Math.sin(a) * z];
    const [n, m] = [r.way[r.way.length - 1], r.way[r.way.length - 2]], l = Math.hypot(n[0] - m[0], n[1] - m[1]), mid = at(n[0], n[1]), g = f.toGeo(mid[0], mid[1]), c = tileXY(g.lat, g.lon, 14), tx = Math.floor(c.x), ty = Math.floor(c.y), box = f.tileRect(14, tx, ty);
    const street = [...r.way.map((p) => at(p[0], p[1])), at(n[0] + ((n[0] - m[0]) / l) * 60, n[1] + ((n[1] - m[1]) / l) * 60)].flatMap(([x, z]) => [x - box.x0, z - box.z0]);
    const cut = realDecks({ z: 14, tx, ty, lod: 0, k, e0: 0 } as never).ramps(street, r.foot);
    assert.deepEqual(cut.map((p) => !!p.y), [true, false], r.of);
    assert.ok(Math.abs(cut[0].y!(street[0], street[1]).y - y) < 0.01 && cut[0].y!(street[0], street[1]).loose < 1, r.of);
    assert.deepEqual(cut[0].pts.slice(-2), cut[1].pts.slice(0, 2));
  }
});

test('a street that leaves a bridge comes down to the ground without a step, on its ramp or on one of its own', async () => {
  const b = BRIDGES.queensboro, k = Math.cos((b.lat * Math.PI) / 180), f = new GeoFrame(b.lat, b.lon), a = (b.bearing * Math.PI) / 180, at = (x: number, z: number) => [Math.sin(a) * x + Math.cos(a) * z, -Math.cos(a) * x + Math.sin(a) * z];
  const end = at(-691, 4), g = f.toGeo(end[0], end[1]), t = tileXY(g.lat, g.lon, 14), tx = Math.floor(t.x), ty = Math.floor(t.y), r = f.tileRect(14, tx, ty), S = r.size / 4096;
  const line = (...p: [number, number][]) => p.flatMap(([x, z]) => { const [X, Z] = at(x, z); return [Math.round((X - r.x0) / S), Math.round((Z - r.z0) / S)]; });
  const road = (l: number[], more = {}) => ({ layer: 'transportation', props: { class: 'primary', ...more }, line: l });
  // The bridge, its road on down the ramp, and a street that turns off right at the bridge's end. (The made-up ground lies at the sea, 19 m under the end of the ramp, so all of it is steeper than there.)
  const o = await buildTile([road(line([-560, 4], [-691, 4]), { brunnel: 'bridge', layer: 2 }), road(line([-691, 4], [-1100, 4])), road(line([-691, 4], [-720, -300]))], { tx, ty, k });
  const nodes = new Map<string, number[]>();
  for (const e of o.edges) {
    for (const [key, y] of [[e.a, e.ys[0]], [e.b, e.ys[e.ys.length - 1]]] as [string, number][]) nodes.set(key, [...(nodes.get(key) ?? []), y]);
    for (let i = 1; i < e.ys.length; i++) assert.ok(Math.abs(e.ys[i] - e.ys[i - 1]) / Math.hypot(e.pts[i * 2] - e.pts[i * 2 - 2], e.pts[i * 2 + 1] - e.pts[i * 2 - 1]) < 0.22, `${e.ys[i - 1]} to ${e.ys[i]}`);
  }
  for (const [key, ys] of nodes) assert.ok(Math.max(...ys) - Math.min(...ys) < 0.06, `${key}: ${ys}`);
  const all = [...nodes.values()].flat(); assert.ok(Math.max(...all) > 25); assert.ok(all.filter((y) => Math.abs(y - 0.1) < 0.01).length >= 2, `${all}`);
});

test('the subway crosses the Manhattan Bridge on its lower level, and puts no posts into the river', () => {
  const b = BRIDGES.manhattan, k = Math.cos((b.lat * Math.PI) / 180), t = tileXY(b.lat, b.lon, 14), tx = Math.floor(t.x), ty = Math.floor(t.y), f = new GeoFrame(b.lat, b.lon), r = f.tileRect(14, tx, ty), a = (b.bearing * Math.PI) / 180, E = 4096, S = r.size / E;
  const at = (x: number, z: number) => [(Math.sin(a) * x + Math.cos(a) * z - r.x0) / S, (-Math.cos(a) * x + Math.sin(a) * z - r.z0) / S], buf = new Buf();
  const layers = { lines: { transportation: [{ props: { class: 'transit', subclass: 'subway', brunnel: 'bridge', layer: 2 }, lines: [[...at(-200, 9), ...at(200, 9)]] }] }, polys: {}, points: {} } as unknown as Layers;
  const [track] = buildRails({ layers, E, S, size: r.size, lod: 0, hAt: () => -2, wet: () => true, buf: () => buf, stations: [], decks: realDecks({ z: 14, tx, ty, lod: 0, k, e0: 0 } as never) });
  assert.ok(track.ys.every((y) => y > 41 && y < 45), `${Math.min(...track.ys)}..${Math.max(...track.ys)}`);
  const pos = buf.pos.read(); let low = Infinity; for (let i = 1; i < pos.length; i += 3) low = Math.min(low, pos[i]);
  assert.ok(low > 39, `down to ${low}`);
});

test('bars, blocks and roadways are seen from outside', async () => {
  const { Work } = await import('./bridge-parts.ts'), m = new THREE.MeshBasicMaterial();
  // The volume its faces enclose is positive when all of them look outward (open ends are at the origin's height or closed by hand).
  const out = (build: (w: InstanceType<typeof Work>) => void, inside: THREE.Vector3) => {
    const w = new Work('gwb', 0x888888); build(w);
    const mesh = w.done().group.children[0] as THREE.Mesh, p = mesh.geometry.getAttribute('position'), n = mesh.geometry.getAttribute('normal');
    for (let i = 0; i < p.count; i += 3) { const c = new THREE.Vector3(); for (let k = 0; k < 3; k++) c.add(new THREE.Vector3().fromBufferAttribute(p, i + k)); c.divideScalar(3).sub(inside); assert.ok(c.dot(new THREE.Vector3().fromBufferAttribute(n, i)) > 0, `face ${i / 3}`); }
  };
  const ends: [number, number, number][] = [[10, 0, 0], [0, 10, 0], [0, 0, 10], [7, 5, 3], [-7, 5, 3], [4, -9, -2], [-3, -8, 6]];
  for (const e of ends) out((w) => w.bar(m, [0, 0, 0], e, 1, 2), new THREE.Vector3(...e).multiplyScalar(0.5));
  out((w) => w.block(m, 5, 3, 0, [4, 3], 10, [2, 1]), new THREE.Vector3(5, 5, 3));
});
