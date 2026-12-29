import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { decodeTile, type Layers } from '../mvt.ts';
import { Buf } from './geo.ts';
import { GeoFrame, WORLD, tileXY } from '../frame.ts';
import { railHeights, railPieces } from './nyc-rails.ts';
import { buildRails, gentle, type RailCtx } from './rails.ts';

const E = 4096, size = 1024, S = size / E;
const line = (pts: number[], props: Record<string, string | number>) => ({ props, lines: [pts.map((v) => v / S)] });
function build(lines: ReturnType<typeof line>[], stations: number[][][] = [], lod: 0 | 1 = 0, more: Partial<RailCtx> = {}) {
  const b = new Buf(), layers = { lines: { transportation: lines }, polys: {}, points: {} } as unknown as Layers;
  const tracks = buildRails({ layers, E, S, size, lod, hAt: () => 5, wet: () => false, buf: () => b, stations, ...more });
  return { pos: b.pos.read(), nrm: b.nrm.read(), idx: b.idx.read(), tracks };
}
const UP = { class: 'transit', subclass: 'subway', brunnel: 'bridge', layer: 1 };

test('an elevated track stands over the street on columns that reach the ground', () => {
  const { pos, tracks } = build([line([100, 500, 500, 500], UP)]);
  assert.equal(tracks.length, 1);
  assert.ok(tracks[0].ys.every((y) => y > 5 + 7 && y < 5 + 9));
  let low = Infinity; for (let i = 1; i < pos.length; i += 3) low = Math.min(low, pos[i]);
  assert.ok(low < 5, 'the columns stand in the ground');
});

test('faces look the way their normals say', () => {
  const { pos, nrm, idx } = build([line([100, 500, 300, 560], UP)], [[[120, 508, 170, 508, 170, 514, 120, 514]]]);
  assert.ok(idx.length > 300);
  for (let i = 0; i < idx.length; i += 3) {
    const [p, q, r] = [0, 1, 2].map((k) => { const v = idx[i + k] * 3; return [pos[v], pos[v + 1], pos[v + 2]]; }), n = idx[i] * 3;
    const u = q.map((v, k) => v - p[k]), w = r.map((v, k) => v - p[k]), c = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    assert.ok(c[0] * nrm[n] + c[1] * nrm[n + 1] + c[2] * nrm[n + 2] >= -1e-4, `triangle ${i / 3}`);
  }
});

test('tracks side by side share their columns', () => {
  const one = build([line([100, 500, 700, 500], UP)], [], 1).idx.length, two = build([line([100, 500, 700, 500], UP), line([100, 504, 700, 504], UP)], [], 1).idx.length;
  const deck = build([line([100, 500, 700, 500], { ...UP, layer: 1 })], [], 1).tracks[0].pts.length / 2 - 1;
  // The second track brings its deck (4 faces a piece) and no posts.
  assert.ok(two - one <= deck * 4 * 6 + 12, `${two - one} more for ${deck} pieces`);
});

test('a track comes down where it goes on along the ground', () => {
  const { tracks } = build([line([100, 500, 500, 500], UP), line([500, 500, 800, 500], { class: 'transit', subclass: 'subway' })]);
  assert.equal(tracks.length, 1);
  const ys = tracks[0].ys;
  assert.ok(ys.at(-1)! < 5 + 1, 'at the ground at its end'); assert.ok(ys[0] > 5 + 7, 'up at the other');
});

test('tunnels and other things stay away', () => {
  assert.equal(build([line([100, 500, 500, 500], { ...UP, brunnel: 'tunnel' }), line([100, 600, 500, 600], { class: 'primary', brunnel: 'bridge' })]).idx.length, 0);
});

test('a measured track lies at its height, over every gap in the measuring, and its platforms with it', () => {
  // Rises from 20 to 24 m along its 400 m; nobody measured the middle.
  const heights = (x: number) => (x > 250 && x < 350 ? null : 20 + (x - 100) / 100), ring = [120, 508, 480, 508, 480, 514, 120, 514];
  const { tracks, pos } = build([line([100, 500, 500, 500], UP)], [[ring]], 0, { heights });
  tracks[0].ys.forEach((y, i) => assert.ok(Math.abs(y - 20 - (tracks[0].pts[i * 2] - 100) / 100) < 0.02, `${y}`));
  const top = (x0: number, x1: number) => { let y = -Infinity; for (let i = 0; i < pos.length; i += 3) if (pos[i] > x0 && pos[i] < x1 && pos[i + 2] > 507) y = Math.max(y, pos[i + 1]); return y; };
  assert.ok(Math.abs(top(119, 121) - 20.2 - 4.6) < 0.15 && Math.abs(top(479, 481) - 23.8 - 4.6) < 0.15, 'the roof rises with the track');
});

test('where two tracks lie over each other each level has its platform, and only the upper one a roof', () => {
  const ring = [[120, 503, 180, 503, 180, 508, 120, 508]], heights = (_x: number, _z: number, layer: number) => (layer === 3 ? 21 : 14);
  const { pos } = build([line([100, 500, 200, 500], { ...UP, layer: 3 }), line([100, 500.5, 200, 500.5], { ...UP, layer: 2 })], [ring], 1, { heights }), ys = new Set<number>();
  for (let i = 0; i < pos.length; i += 3) if (pos[i + 2] > 507.9) ys.add(Math.round(pos[i + 1] * 10) / 10);
  assert.deepEqual([...ys].sort((a, b) => a - b), [14.5, 15.1, 21.5, 22.1, 25.3, 25.6]);
});

test('the measured heights: known stations, the same on both sides of every tile edge', () => {
  const f = new GeoFrame(40.7645, -73.9738), size4 = f.tileRect(14, 4824, 6157).size, at = (lat: number, lon: number, layer: number) => { const t = tileXY(lat, lon, 14), tx = Math.floor(t.x), ty = Math.floor(t.y); return railHeights({ z: 14, tx, ty, k: f.k, e0: 0 })((t.x - tx) * size4, (t.y - ty) * size4, layer); };
  // Meters over the sea. Smith-9th Streets: 87.5 ft over the canal's bank (2.3 m), the highest station there is; 125th Street: the arch over Broadway.
  assert.ok(Math.abs(at(40.67358, -73.99596, 4)! - 2.3 - 26.7) < 1.2, `${at(40.67358, -73.99596, 4)}`);
  assert.ok(Math.abs(at(40.815581, -73.958372, 2)! - 24.3) < 0.5);
  // Queensboro Plaza has two levels, West 8th Street too.
  for (const [lat, lon] of [[40.750582, -73.940202], [40.576034, -73.975939]]) assert.ok(at(lat, lon, 3)! - at(lat, lon, 2)! > 3.5, `${lat}: ${at(lat, lon, 3)} over ${at(lat, lon, 2)}`);
  assert.equal(at(40.7822, -73.9654, 2), null, 'no railway in Central Park');
  let edges = 0;
  for (let tx = 4822; tx < 4832; tx++) for (let ty = 6150; ty < 6168; ty++) {
    const west = railHeights({ z: 14, tx, ty, k: f.k, e0: 3 }), east = railHeights({ z: 14, tx: tx + 1, ty, k: f.k, e0: 3 });
    for (let z = 0; z < size4; z += 3) for (const layer of [1, 2, 3]) { const a = west(size4, z, layer), b = east(0, z, layer); if (a === null && b === null) continue; edges++; assert.ok(a !== null && b !== null && Math.abs(a - b) < 0.02, `${tx}/${ty} at ${z}: ${a} and ${b}`); }
  }
  assert.ok(edges > 300);
});

test('no track climbs steeper than any line of the city does, and its ends stay where they are', () => {
  const cum = [...Array(41)].map((_, i) => i * 10), rough = cum.map((s, i) => 10 + s * 0.02 + (i === 17 ? 9 : i === 30 ? -6 : 0)), ys = rough.slice(); gentle(ys, cum, 0.06);
  for (let i = 1; i < ys.length; i++) assert.ok(Math.abs(ys[i] - ys[i - 1]) <= 0.6 + 1e-9, `${i}: ${ys[i - 1]} to ${ys[i]}`);
  assert.ok(Math.abs(ys[0] - rough[0]) < 1e-9 && Math.abs(ys[40] - rough[40]) < 1e-9);
  const good = cum.map((s) => 10 + Math.sin(s / 60) * 2), same = good.slice(); gentle(same, cum, 0.06); assert.ok(same.every((y, i) => Math.abs(y - good[i]) < 1e-9), 'a line that keeps to it stays as measured');
});

test('the measured lines climb no more than 6%', () => {
  const unit = (2 * Math.PI * 6378137) / 2 ** 26 * Math.cos((40.72 * Math.PI) / 180); let n = 0;
  for (const p of railPieces()) { const l = Math.hypot(p[3] - p[0], p[4] - p[1]) * unit; n++; assert.ok(Math.abs(p[5] - p[2]) < l * 0.06 + 0.06, `${p.map((v) => v.toFixed(1))}: ${Math.abs(p[5] - p[2]).toFixed(2)} m in ${l.toFixed(1)} m`); }
  assert.ok(n > 4000);
});

// (This looks into the map's tiles, made by tools/nyc and not part of the repository; without them it has nothing to ask.)
test('every elevated track of the city as it is drawn: none jumps, and all meet where they are joined', (t) => {
  const NYC = new URL('../../../public/nyc/', import.meta.url), list = new URL('tiles.json', NYC); if (!existsSync(list)) return t.skip('no tiles here');
  let n = 0, steep = 0, apart = 0; const joints = new Map<string, number[]>();
  for (const at of new Set((JSON.parse(readFileSync(list, 'utf8')) as string[]).map((v) => v.replace(/w$/, '')))) {
    const f = new URL(`map/v/14/${at}.gz`, NYC); if (!existsSync(f)) continue;
    const g = gunzipSync(readFileSync(f)), layers = decodeTile(g.buffer.slice(g.byteOffset, g.byteOffset + g.byteLength) as ArrayBuffer), [tx, ty] = at.split('/').map(Number), k = 1 / Math.cosh(Math.PI * (1 - (2 * (ty + 0.5)) / 2 ** 14)), side = (WORLD / 2 ** 14) * k;
    if (!(layers.lines.transportation ?? []).some((q) => /^(rail|transit)$/.test(String(q.props.class)) && q.props.brunnel === 'bridge')) continue;
    const b = new Buf(), job = { id: 1, lod: 0 as const, z: 14, tx, ty, k, e0: 0 };
    for (const r of buildRails({ layers, E: 4096, S: side / 4096, size: side, lod: 0, hAt: () => 0, wet: () => true, buf: () => b, stations: [], heights: railHeights(job) })) {
      for (let i = 0; i + 3 < r.pts.length; i += 2) { const l = Math.hypot(r.pts[i + 2] - r.pts[i], r.pts[i + 3] - r.pts[i + 1]), up = Math.abs(r.ys[i / 2 + 1] - r.ys[i / 2]); if (l < 0.5) continue; n++; if (up > l * 0.061) steep++; assert.ok(up < l * 0.12, `${at}: ${up.toFixed(1)} m in ${l.toFixed(1)} m`); }
      for (const i of [0, r.ys.length - 1]) { const key = `${Math.round((tx + r.pts[i * 2] / side) * 2048)},${Math.round((ty + r.pts[i * 2 + 1] / side) * 2048)}`, l = joints.get(key); if (l) l.push(r.ys[i]); else joints.set(key, [r.ys[i]]); }
    }
  }
  for (const l of joints.values()) if (Math.max(...l) - Math.min(...l) > 0.3) apart++;
  if (!n) return t.skip('no map here');
  assert.ok(steep <= n / 5000, `${steep} of ${n} pieces climb more than 6%`); assert.equal(apart, 0);
});
