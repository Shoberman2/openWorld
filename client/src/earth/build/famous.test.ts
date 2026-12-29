// The best-known buildings: every wall and roof their parts are fitted to is really there, the parts sit on the building, and they stay few.
// This looks into the city's tiles (made by tools/nyc, not part of the repository); without them it has nothing to ask.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { WORLD } from '../frame.ts';
import { FAMOUS, prepared } from './famous.ts';
import { Site } from './famousParts.ts';
import { Buf } from './geo.ts';
import { pieces } from './nyc.ts';
import { readNyc, type NycBuilding } from './nycTile.ts';

/** Where to look for each of them. */
const AT: Record<number, [number, number]> = {
  3029667: [40.6713, -73.9637], 1016741: [40.7413, -73.9874], 1016880: [40.7428, -73.9856], 1001394: [40.7129, -74.0035], 1036185: [40.7544, -73.9758],
  1001677: [40.7136, -74.0028], 1040751: [40.7644, -73.9726], 1040809: [40.7652, -73.9719], 1001018: [40.7069, -74.0097], 1076203: [40.7622, -73.9869],
  1087186: [40.7561, -73.9901], 1085682: [40.75596, -73.98573], 1001007: [40.70644, -74.00768], 1076844: [40.7575, -73.9854],
  1035404: [40.7555, -73.9768], 1029873: [40.77797, -73.98156], 1017181: [40.749, -73.98138],
  3337842: [40.6675, -73.9622],
  1082908: [40.750516, -73.993463], 1022581: [40.756212, -73.986554], 1000057: [40.7107, -74.0157], 1000058: [40.7127, -74.0155], 1000059: [40.7134, -74.0155], 1000060: [40.7146, -74.0150],
  1041797: [40.7744, -73.9632], 1063557: [40.84648, -73.937865], 3117845: [40.6462, -73.9573], 1024660: [40.7560, -73.9880],
  1001064: [40.7100, -74.0143], 1080745: [40.7527, -73.9840], 1084771: [40.7565, -73.9735], 1001025: [40.7075, -74.0108], 3059183: [40.6855, -73.9774],
  1028714: [40.7781, -73.9750], 1082668: [40.7344, -73.9991], 5000063: [40.6425, -74.0763], 1085964: [40.6992, -74.0395], 3000256: [40.6928, -73.9903],
  1057391: [40.8134, -73.9630], 1001020: [40.7072, -74.0103], 1078981: [40.7069, -74.0113], 1000042: [40.7043, -74.0138], 1085748: [40.7143, -74.0018],
  1084472: [40.8083, -73.9619], 1084820: [40.7517, -73.9950], 1079146: [40.7135, -74.0056], 1000827: [40.7061, -74.0094], 1081022: [40.7728, -73.9842],
  1081023: [40.7728, -73.9831], 1028831: [40.7719, -73.9836], 1041153: [40.7683, -73.9696], 3029665: [40.6725, -73.9682], 3059185: [40.6864, -73.9777],
  1028816: [40.7792, -73.9742], 1003778: [40.7148, -73.9935], 1090953: [40.7726, -73.9405], 1085630: [40.7533, -73.9767], 1083861: [40.7597, -73.9792],
  1058654: [40.8099, -73.9501], 1001028: [40.7081, -74.0122], 1008997: [40.7318, -73.9914], 1034531: [40.7608, -73.9761], 1036488: [40.7596, -73.9705],
  1081682: [40.7451, -73.9753], 3250346: [40.6971, -73.9867], 1035769: [40.7614, -73.9733], 1074157: [40.7925, -73.9519], 1081864: [40.8333, -73.9464],
  2114490: [40.8296, -73.9262], 3395901: [40.6582, -73.9950], 5037281: [40.5761, -74.1412], 4542152: [40.6425, -73.7813], 1090245: [40.7102, -74.0132],
  3346104: [40.7035, -73.9902], 2100243: [40.8588, -73.9137],
  1083810: [40.7794, -73.9632], 1083846: [40.7808, -73.9727],
  3398156: [40.6826, -73.9754],
  1085792: [40.7013, -74.0131], 5163514: [40.6055, -74.0540],
  1031141: [40.7825, -73.9719], 1001249: [40.7112, -74.0081], 1013561: [40.7528, -73.9935],
  1024706: [40.7572, -73.9866],
  1084189: [40.8345, -73.9386], 1041666: [40.7734, -73.9638],
  1000811: [40.7056, -74.0131], 1046786: [40.7789, -73.9589],
  4437649: [40.7197, -73.8499],
  5042188: [40.6150, -74.0630], 5087656: [40.5030, -74.2533],
  1001231: [40.7113, -74.0092], 1023449: [40.7651, -73.9799], 1018103: [40.7413, -73.9840],
};
const N = 2 ** 14, tiles = new Map<string, NycBuilding[] | null>();
function tileAt(lat: number, lon: number) {
  const s = Math.sin((lat * Math.PI) / 180), tx = Math.floor(((lon + 180) / 360) * N), ty = Math.floor((0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * N), key = `${tx}/${ty}`;
  if (!tiles.has(key)) {
    const f = new URL(`../../../public/nyc/${key}.nyc`, import.meta.url), size = (WORLD / N) / Math.cosh(Math.PI * (1 - (2 * (ty + 0.5)) / N));
    if (!existsSync(f)) tiles.set(key, null); else { const g = gunzipSync(readFileSync(f)); tiles.set(key, readNyc(g.buffer.slice(g.byteOffset, g.byteOffset + g.byteLength) as ArrayBuffer, size).buildings); }
  }
  return tiles.get(key);
}

test('every famous building has a place to look for it', () => assert.deepEqual(Object.keys(AT).map(Number).sort(), [...FAMOUS.keys()].sort()));

test('their parts find the walls and roofs they belong to, stay on the building, and are few', (t) => {
  let seen = 0; const wrong: string[] = [];
  for (const [bin, look] of FAMOUS) {
    const all = tileAt(...AT[bin]); if (!all) continue;
    const own = all.filter((b) => b.bin === bin).sort((a, b) => b.at.length - a.at.length); if (!own.length) { wrong.push(`${bin}: not in its tile`); continue; } seen++;
    // (Some stand in the records as several buildings of one number: each part belongs to one of them.)
    const tries = own.map((raw) => {
      const b = prepared(raw), w = new Buf(), s = new Site(b, pieces(b), w, 0, b.h); look.top?.(s); const far = w.idx.read().length / 3; look.front?.(s);
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (let i = 0; i < raw.at.length; i += 2) { x0 = Math.min(x0, raw.at[i]); x1 = Math.max(x1, raw.at[i]); z0 = Math.min(z0, raw.at[i + 1]); z1 = Math.max(z1, raw.at[i + 1]); }
      const p = w.pos.read(); let out = 0; for (let i = 0; i < p.length; i += 3) { assert.ok(Number.isFinite(p[i] + p[i + 1] + p[i + 2]), `${bin}`); out = Math.max(out, x0 - p[i], p[i] - x1, z0 - p[i + 2], p[i + 2] - z1); }
      return { missing: s.missing, far, all: w.idx.read().length / 3, out };
    });
    const none = tries[0].missing.filter((m) => tries.every((q) => q.missing.includes(m))); if (process.env.SAY) console.log(bin, tries[0].all, 'triangles', tries[0].far, 'from afar');
    if (none.length) wrong.push(`${bin}: ${none.join(', ')}`);
    if (tries.some((q) => q.all > 6000 || q.far > 1500)) wrong.push(`${bin}: ${Math.max(...tries.map((q) => q.all))} triangles, ${Math.max(...tries.map((q) => q.far))} from afar`);
    if (tries.some((q) => q.out > (bin === 3398156 ? 26 : 12))) wrong.push(`${bin}: ${Math.max(...tries.map((q) => q.out)).toFixed(1)} m beside the building`);
  }
  if (!seen) return t.skip('no tiles here');
  assert.deepEqual(wrong, []);
});
