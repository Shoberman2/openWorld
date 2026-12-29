// The monuments: what the survey has in their place is not drawn a second time, their neighbors stay, and no tree of the parks department's
// list grows out of them. This looks into the city's tiles (made by tools/nyc, not part of the repository); without them it has nothing to ask.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { WORLD } from '../frame.ts';
import { readNyc } from '../build/nycTile.ts';
import { prepared } from '../build/famous.ts';
import { tankOn } from '../build/nyc.ts';
import { readWays } from '../build/nycWays.ts';
import { BY_ID } from './catalog.ts';
import { MONUMENTS } from './monument-catalog.ts';
import { landmarkZones } from './zones.ts';

/** Which buildings of the survey (BIN) each takes the place of, and which beside it stay. */
const PLACE: Record<string, { gone: number[]; stay?: number[]; /** Gone from the next tile to the north. */ north?: number[] }> = {
  poolnorth: { gone: [] }, poolsouth: { gone: [] }, bkarch: { gone: [3000000] }, prisonship: { gone: [] }, haupt: { gone: [2113012] },
  nyspavilion: { gone: [4464054], stay: [4464056] }, nystowers: { gone: [4541449], stay: [4464056] }, asheroof: { gone: [], stay: [4458807] },
  stjohn: { gone: [], stay: [1082706] }, riverside: { gone: [1081792], stay: [1081791, 1081793, 1059836] },
  domino: { gone: [3335796], stay: [3425051] }, armory: { gone: [2098784] }, penn2: { gone: [1083026], stay: [1082908] }, bergdorf: { gone: [1081141, 1081142], stay: [1035074, 1035053] }, solow: { gone: [1035071], stay: [1035072, 1035073] },
  littleisland: { gone: [] }, pepsi: { gone: [] }, citycenter: { gone: [], north: [1023391], stay: [1076176, 1023383, 1023384] }, twa: { gone: [4542276] }, halloffame: { gone: [], stay: [2096464, 2100243] }, intrepid: { gone: [1027183], stay: [1089013, 1089014] }, willets: { gone: [4624999], stay: [4437236, 4437235, 4536844, 4045066] }, silvercup: { gone: [], stay: [4005075] }, gantries: { gone: [4542916] }, redlight: { gone: [] }, bethesda: { gone: [] }, fourfreedoms: { gone: [] }, revson: { gone: [] }, navycranes: { gone: [] },
  bkmuseum: { gone: [], stay: [3029667] }, snugharbor: { gone: [5113027, 5113028, 5113029, 5113030, 5113031], stay: [5113032, 5113033, 5146247] },
};
/** How far around the middle of each no tree may stand (m): the ones that stood in a monument by the records. */
const CLEAR: Record<string, number> = { bkarch: 8, prisonship: 8, nyspavilion: 30, nystowers: 12 };

const N = 2 ** 14;
function tile(lat: number, lon: number) {
  const s = Math.sin((lat * Math.PI) / 180), X = ((lon + 180) / 360) * N, Y = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * N, tx = Math.floor(X), ty = Math.floor(Y);
  const k = 1 / Math.cosh(Math.PI * (1 - (2 * (ty + 0.5)) / N)), size = (WORLD / N) * k, read = (kind: string) => { const f = new URL(`../../../public/nyc/${tx}/${ty}.${kind}`, import.meta.url); if (!existsSync(f)) return null; const g = gunzipSync(readFileSync(f)); return g.buffer.slice(g.byteOffset, g.byteOffset + g.byteLength) as ArrayBuffer; };
  return { job: { id: 0, lod: 0 as const, z: 14, tx, ty, k, e0: 0 }, x: (X - tx) * size, z: (Y - ty) * size, size, read };
}

test('every monument is in this table, and in the catalog once', () => {
  assert.deepEqual(MONUMENTS.map((m) => m.id).sort(), Object.keys(PLACE).sort());
  for (const m of MONUMENTS) assert.equal(BY_ID.get(m.id), m);
});

test('the survey\'s own building is gone where a monument stands, and its neighbors are not', (t) => {
  let seen = 0;
  for (const m of MONUMENTS) {
    const { gone, stay = [], north } = PLACE[m.id];
    // (As nyc.ts asks: the middle of its corners.)
    const claimed = (lat: number) => {
      const at = tile(lat, m.lon), raw = at.read('nyc'); if (!raw) return null; const zones = landmarkZones(at.job), all = readNyc(raw, at.size).buildings;
      const bins = all.filter((b) => { const r = b.outlines[0], n = r.length / 2; let x = 0, z = 0; for (let i = 0; i < n; i++) { x += r[i * 2] / n; z += r[i * 2 + 1] / n; } return zones.claim(x, z, Math.max(...b.heights)) === m.id; }).map((b) => b.bin);
      return { all, bins: [...new Set(bins)].sort() };
    };
    const here = claimed(m.lat); if (!here) continue; seen++; const { all } = here;
    assert.deepEqual(here.bins, [...gone].sort(), m.id);
    if (north) assert.deepEqual(claimed(m.lat + 0.0004)?.bins ?? north, north, m.id);
    for (const bin of stay) assert.ok(all.some((b) => b.bin === bin), `${m.id}: ${bin} is not in the tile`);
  }
  if (!seen) t.skip('no tiles here');
});

test('no tree stands in a monument', (t) => {
  let seen = 0;
  for (const [id, r] of Object.entries(CLEAR)) {
    const m = BY_ID.get(id)!, at = tile(m.lat, m.lon), raw = at.read('way'); if (!raw) continue; seen++;
    const w = readWays(raw, at.size); for (const q of [...w.trees, ...w.crowns]) assert.ok(Math.hypot(q.x - at.x, q.z - at.z) > r, `${id}: a tree ${Math.hypot(q.x - at.x, q.z - at.z).toFixed(1)} m from its middle`);
  }
  if (!seen) t.skip('no tiles here');
});

test('churches and the courthouse of the Bronx have no wooden tank on the roof, other old houses keep theirs', () => {
  const b = { bin: 1, tank: true, year: 1927, kind: 'loft' };
  assert.ok(tankOn(b, 40)); assert.ok(!tankOn({ ...b, kind: 'church' }, 40)); assert.ok(!tankOn({ ...b, bin: 2002869, kind: 'limestone' }, 40)); assert.ok(!tankOn({ ...b, year: 1990 }, 40));
});

test('the museum gives up its solid porch, and nothing else of it moves', (t) => {
  const m = BY_ID.get('bkmuseum')!, at = tile(m.lat, m.lon), raw = at.read('nyc'); if (!raw) return t.skip('no tiles here');
  const b = readNyc(raw, at.size).buildings.find((x) => x.bin === 3029667)!, c = prepared(b), a = (m.bearing * Math.PI) / 180, out = (p: ArrayLike<number>, i: number) => (p[i] - at.x) * Math.sin(a) - (p[i + 1] - at.z) * Math.cos(a), side = (p: ArrayLike<number>, i: number) => (p[i] - at.x) * Math.cos(a) + (p[i + 1] - at.z) * Math.sin(a);
  let moved = 0; for (let i = 0; i < b.at.length; i += 2) { assert.ok(out(c.at, i) < 2.3); if (Math.abs(out(b.at, i) - out(c.at, i)) > 0.01) { moved++; assert.ok(side(b.at, i) > -15 && side(b.at, i) < 13.6, 'only the porch'); } }
  assert.ok(moved > 3); assert.equal(prepared({ ...b, bin: 1 }).at, b.at);
});
