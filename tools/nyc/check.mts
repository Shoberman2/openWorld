// Buildings whose height is known, and old houses that once came out as towers: reads the packed tiles as the app does, and complains.
// node --import tsx tools/nyc/check.mts   (from the repository's root, after the tiles were made; ends with 1 if one is off)
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { readNyc } from '../../client/src/earth/build/nycTile.ts';

/** Number on the city's list, tile, meters from the sidewalk to the highest roof (without antennas), what it is. */
const KNOWN: [number, string, number, string][] = [
  [1088469, '4823_6160', 541, 'One World Trade Center'],
  [1090180, '4825_6156', 472, 'Central Park Tower'],
  [1015862, '4824_6157', 443, 'Empire State Building with its antenna'],
  [1090825, '4825_6157', 427, 'One Vanderbilt'],
  [1087268, '4824_6157', 366, 'Bank of America Tower'],
  [1088797, '4823_6160', 329, '3 World Trade Center'],
  [1090777, '4825_6157', 320, '53 West 53rd Street'],
  [1036156, '4825_6157', 319, 'Chrysler Building'],
  [3000370, '4824_6161', 315, 'The Brooklyn Tower'],
  [1090122, '4824_6157', 314, 'The Spiral'],
  [1088565, '4825_6156', 306, 'One57'],
  [1091887, '4825_6157', 305, '520 Fifth Avenue'],
  [1088795, '4823_6160', 298, '4 World Trade Center'],
  [1090274, '4824_6157', 299, '50 Hudson Yards'],
  [1090184, '4825_6156', 290, '220 Central Park South'],
  [1090832, '4823_6160', 278, '125 Greenwich Street'],
  [1036474, '4825_6157', 279, 'Citigroup Center'],
  [1087485, '4823_6160', 265, '8 Spruce Street'],
  [1036505, '4825_6157', 262, '425 Park Avenue'],
  [1091939, '4824_6158', 262, '262 Fifth Avenue'],
  [1089771, '4824_6160', 258, 'One Manhattan Square'],
  [4624423, '4826_6157', 251, 'The Orchard'],
  [1088646, '4823_6159', 250, '56 Leonard Street'],
  [1001021, '4823_6160', 248, '28 Liberty Street'],
  [1085630, '4825_6157', 246, 'MetLife Building'],
  [1090562, '4823_6160', 244, '130 William Street'],
  [1087167, '4823_6160', 241, 'Woolworth Building'],
  [1028168, '4825_6156', 236, '50 West 66th Street'],
  [4005166, '4826_6157', 233, 'Skyline Tower'],
  [3426510, '4825_6158', 134, 'Eagle + West, the tower that gets wider'],
  [3428862, '4825_6158', 105, 'Eagle + West, the tower that gets narrower'],
  [1080846, '4825_6156', 27, 'Art Students League, beside Central Park Tower'],
  [1001637, '4823_6159', 21, '62 Reade Street'],
  [1035346, '4825_6157', 73, '1 East 42nd Street'],
  [1074135, '4826_6154', 18, '29 West 115th Street'],
  [4619673, '4833_6160', 10, '86-17 Kingston Place'],
  [3000089, '4824_6160', 9, '59 Adams Street, under the Manhattan Bridge'],
  [1090506, '4825_6157', 16, '405 East 59th Street, under the Queensboro Bridge'],
];

let off = 0;
const tiles = new Map<string, ReturnType<typeof readNyc>['buildings']>();
for (const [bin, tile, meters, name] of KNOWN) {
  if (!tiles.has(tile)) {
    const [x, y] = tile.split('_').map(Number), lat = Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / 2 ** 14)));
    const g = gunzipSync(readFileSync(new URL(`../../client/public/nyc/${x}/${y}.nyc`, import.meta.url)));
    tiles.set(tile, readNyc(g.buffer.slice(g.byteOffset, g.byteOffset + g.byteLength), (40075016.686 * Math.cos(lat)) / 2 ** 14).buildings);
  }
  const top = Math.max(-1, ...tiles.get(tile)!.filter((b) => b.bin === bin).flatMap((b) => [...b.heights]));
  const wrong = Math.abs(top - meters) > Math.max(4, meters * 0.06);
  if (wrong) { off++; console.log(`${name} (${bin}): ${top.toFixed(0)} m, should be ${meters}`); }
}
console.log(`${KNOWN.length - off} of ${KNOWN.length} buildings are as high as they should be`);
process.exit(off ? 1 : 0);
