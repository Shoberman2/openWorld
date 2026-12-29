// Fetches New York's map (streets, water, names) and its hills to ship with the app, so that the city is there without a network and at
// once: every tile that touches the five boroughs, and the aerial photo around Grand Army Plaza, where a first visit begins.
//   node tools/nyc/map.mjs            into client/public/nyc/map (some 80 MB)
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { gzipSync } from 'node:zlib';

const OUT = process.argv[2] ?? join(import.meta.dirname, '..', '..', 'client', 'public', 'nyc', 'map'), UA = 'OpenWorldHQ/0.1 (local open-world game)';
const BOX = { south: 40.49, north: 40.92, west: -74.27, east: -73.68 }, FAR = { south: 40.4, north: 41.0, west: -74.4, east: -73.55 }, START = { lat: 40.7645, lon: -73.9745 };
const at = (lat, lon, z) => { const n = 2 ** z, s = Math.sin((lat * Math.PI) / 180); return [Math.floor(((lon + 180) / 360) * n), Math.floor((0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n)]; };
const tiles = (z, box) => { const [x0, y0] = at(box.north, box.west, z), [x1, y1] = at(box.south, box.east, z), out = []; for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) out.push([z, x, y]); return out; };
const around = (z, km) => tiles(z, { south: START.lat - km / 111, north: START.lat + km / 111, west: START.lon - km / 84, east: START.lon + km / 84 });

// The city's own tiles, and those right beside them (its surroundings are there to look at: they come over the network).
const city = new Set(JSON.parse(readFileSync(join(import.meta.dirname, '..', '..', 'client', 'public', 'nyc', 'tiles.json'), 'utf8')).filter((t) => !t.endsWith('w')));
const ours = ([z, x, y]) => { const k = 2 ** (14 - z); if (z < 12) return true; for (let i = -1; i <= k; i++) for (let j = -1; j <= k; j++) if (city.has(`${x * k + i}/${y * k + j}`)) return true; return false; };

const planet = (await (await fetch('https://tiles.openfreemap.org/planet', { headers: { 'User-Agent': UA } })).json()).tiles[0];
const jobs = [
  ...[10, 11, 12, 13, 14].flatMap((z) => tiles(z, BOX)).filter(ours).map((t) => ['v', t, planet.replace('{z}', t[0]).replace('{x}', t[1]).replace('{y}', t[2])]),
  ...[10, 11, 12, 13].flatMap((z) => tiles(z, BOX)).filter(ours).map((t) => ['dem', t, `https://tiles.mapterhorn.com/${t.join('/')}.webp`]),
  // (The picture of the far view: from the whole earth in one piece down to the boroughs.)
  ...[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].flatMap((z) => tiles(z, FAR)).map((t) => ['sat', t, `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/${t[0]}/${t[2]}/${t[1]}.jpg`]),
  ...[...around(15, 5), ...around(16, 1.6), ...around(17, 1.6)].map((t) => ['air', t, `https://tiles.arcgis.com/tiles/yG5s3afENB5iO9fj/arcgis/rest/services/NYC_Orthos_2016/MapServer/tile/${t[0]}/${t[2]}/${t[1]}`]),
];
let done = 0, bytes = 0, none = 0;
const one = async ([kind, [z, x, y], url]) => {
  const file = join(OUT, kind, String(z), String(x), `${y}${kind === 'v' ? '.gz' : ''}`);
  if (existsSync(file)) { bytes += statSync(file).size; return; }
  for (let go = 0; ; go++) try {
    const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30_000) });
    if (res.status === 404 || res.status === 204) { none++; return; }
    if (!res.ok) throw new Error(`${res.status} ${url}`);
    let body = Buffer.from(await res.arrayBuffer());
    if (kind === 'v') body = gzipSync(body, { level: 9 });
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(`${file}.new`, body); renameSync(`${file}.new`, file);
    bytes += body.length; return;
  } catch (e) { if (go > 4) throw e; await new Promise((r) => setTimeout(r, 1000 * 2 ** go)); }
};
await Promise.all(Array.from({ length: 6 }, async () => { for (let j; (j = jobs.shift());) { await one(j); if (++done % 200 === 0) console.log(done, 'done,', jobs.length, 'to go,', Math.round(bytes / 1e6), 'MB'); } }));
console.log(done, 'tiles,', none, 'of them empty,', Math.round(bytes / 1e6), 'MB in', OUT, readdirSync(OUT).join(' '));
