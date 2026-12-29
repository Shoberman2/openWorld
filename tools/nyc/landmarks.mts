// After step 3: the measured shapes that the hand-built landmarks stand on, taken out of the finished tiles into the code, turned to each
// landmark's own axes (x its east, z its south) around its own middle, in centimeters:
//   node --import tsx tools/nyc/landmarks.mts            writes client/src/earth/landmarks/measured.json
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { R, WORLD, mercX, mercY } from '../../client/src/earth/frame.ts';
import { readNyc, type NycBuilding } from '../../client/src/earth/build/nycTile.ts';

const at = new URL('../../client/', import.meta.url), S = WORLD / 2 ** 14;
/** Building numbers (BIN) as the city gives them, and a place inside the building's tile. `up`: a second body of the same number that the survey keeps by itself stands this high (m). `turn`: where scaffolds hide it. */
export const FROM: { id: string; bin: number; lat: number; lon: number; up?: number; turn?: number }[] = [
  { id: 'esb', bin: 1015862, lat: 40.748486, lon: -73.985762 }, { id: 'chrysler', bin: 1036156, lat: 40.751623, lon: -73.975346 },
  { id: 'gct', bin: 1035381, lat: 40.752727, lon: -73.977239 }, { id: 'nypl', bin: 1034194, lat: 40.753193, lon: -73.982221 },
  { id: 'stpat', bin: 1081150, lat: 40.758503, lon: -73.97613 }, { id: 'citigroup', bin: 1036474, lat: 40.758359, lon: -73.969966 },
  { id: 'hearst', bin: 1025451, lat: 40.766565, lon: -73.983614 }, { id: 'owtc', bin: 1088469, lat: 40.712935, lon: -74.01312 },
  { id: 'woolworth', bin: 1087167, lat: 40.712462, lon: -74.008338 }, { id: 'guggenheim', bin: 1046946, lat: 40.783011, lon: -73.958887 },
  { id: 'liberty', bin: 1000002, lat: 40.689232, lon: -74.044534, up: 42.7 },
  { id: 'park432', bin: 1088817, lat: 40.761534, lon: -73.971665, turn: 29 },
];

/** The turn of most of its walls (degrees clockwise, 0 to 90). */
function turnOf(b: NycBuilding) {
  const L: [number, number][] = [];
  for (let i = 0; i < b.walls.length; i += 5) {
    const [p, q] = [b.walls[i] * 2, b.walls[i + 1] * 2], dx = b.at[q] - b.at[p], dz = b.at[q + 1] - b.at[p + 1], len = Math.hypot(dx, dz);
    if (len > 3) L.push([(((Math.atan2(dz, dx) * 180) / Math.PI) % 90 + 90) % 90, len]);
  }
  let best = 0, most = -1;
  const off = (a: number, c: number) => ((a - c + 135) % 90) - 45;
  for (let c = 0; c < 90; c += 0.5) { const s = L.reduce((n, [a, l]) => n + (Math.abs(off(a, c)) < 0.75 ? l : 0), 0); if (s > most) { most = s; best = c; } }
  let s = 0, w = 0;
  for (const [a, l] of L) if (Math.abs(off(a, best)) < 1) { s += off(a, best) * l; w += l; }
  return best + s / w;
}

const out: Record<string, unknown> = {}, cm = (v: number) => Math.round(v * 100);
for (const f of FROM) {
  const tx = Math.floor((mercX(f.lon) + WORLD / 2) / S), ty = Math.floor((WORLD / 2 - mercY(f.lat)) / S);
  const lat = (Math.atan(Math.sinh(mercY(f.lat) / R)) * 180) / Math.PI, size = S * Math.cos((lat * Math.PI) / 180);
  const g = gunzipSync(readFileSync(new URL(`public/nyc/${tx}/${ty}.nyc`, at)));
  const all = readNyc(g.buffer.slice(g.byteOffset, g.byteOffset + g.byteLength) as ArrayBuffer, size).buildings.filter((b) => b.bin === f.bin);
  if (!all.length) throw Error(`${f.id}: not in its tile`);
  // The one with an outline on the ground comes first: it gives the middle and the turn.
  all.sort((a, b) => b.walls.length - a.walls.length);
  const turn = f.turn ?? turnOf(all[0]), r = (turn * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  const X: number[] = [], Z: number[] = [];
  for (let i = 0; i < all[0].at.length; i += 2) { X.push(all[0].at[i] * c + all[0].at[i + 1] * s); Z.push(-all[0].at[i] * s + all[0].at[i + 1] * c); }
  const mx = (Math.min(...X) + Math.max(...X)) / 2, mz = (Math.min(...Z) + Math.max(...Z)) / 2, gx = mx * c - mz * s, gz = mx * s + mz * c;
  const lon1 = ((tx + gx / size) / 2 ** 14) * 360 - 180, lat1 = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (ty + gz / size)) / 2 ** 14))) * 180) / Math.PI;
  const put = (x: number, z: number) => [cm(x * c + z * s - mx), cm(-x * s + z * c - mz)];
  out[f.id] = {
    bin: f.bin, lat: +lat1.toFixed(6), lon: +lon1.toFixed(6), turn: +turn.toFixed(2),
    bodies: all.map((b, k) => ({
      ...(k && f.up && { up: f.up }), at: Array.from({ length: b.at.length / 2 }, (_, i) => put(b.at[i * 2], b.at[i * 2 + 1])).flat(), heights: [...b.heights].map(cm), walls: [...b.walls],
      roofs: b.roofs.map((q) => [q.h, ...q.ring]), under: b.under.map((q) => [q.h, ...q.ring]), tilted: b.tilted.map((t) => [...t]),
      outlines: b.outlines.map((o) => Array.from({ length: o.length / 2 }, (_, i) => put(o[i * 2], o[i * 2 + 1])).flat()),
      kind: b.kind, wall: b.wall, floor: b.floor, street: b.street, bay: b.bay, ground: b.ground, system: b.system, light: b.light, year: b.year, floors: b.floors, h: +b.h.toFixed(2),
    })),
  };
  console.log(f.id, 'middle', lat1.toFixed(6), lon1.toFixed(6), 'turn', turn.toFixed(2), 'size', (Math.max(...X) - Math.min(...X)).toFixed(1), (Math.max(...Z) - Math.min(...Z)).toFixed(1), all.map((b) => `${b.kind} ${b.wall.toString(16)} walls ${b.walls.length / 5} roofs ${b.roofs.length} leaning ${b.tilted.length} top ${Math.max(...b.heights).toFixed(1)} low ${Math.min(...b.heights).toFixed(1)} main ${b.h.toFixed(1)} street ${b.street.toFixed(1)}`).join(' | '));
}
const text = JSON.stringify(out).replace(/("(?:esb|chrysler|gct|nypl|stpat|citigroup|hearst|owtc|woolworth|guggenheim|liberty|park432)":)/g, '\n$1');
writeFileSync(new URL('src/earth/landmarks/measured.json', at), text + '\n');
console.log(Math.round(text.length / 1024), 'KB');
