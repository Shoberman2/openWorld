// The city's own files (client/public/nyc) are not kept in git: tools/nyc makes them. Without them OpenWorld runs, but draws the city from
// OpenStreetMap, far less exactly, and has no map without a network. A build that others get must not lack them without anybody noticing.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** What is missing of them, in a sentence, or null. */
export function cityMissing(root) {
  const nyc = join(root, 'client', 'public', 'nyc'), list = join(nyc, 'tiles.json');
  let tiles = [];
  try { tiles = JSON.parse(readFileSync(list, 'utf8')); } catch { return 'client/public/nyc has no city files.'; }
  const gone = tiles.filter((t) => !existsSync(join(nyc, t.endsWith('w') ? `${t.slice(0, -1)}.way` : `${t}.nyc`)));
  if (tiles.length < 600 || gone.length) return `client/public/nyc has ${tiles.length - gone.length} of some 600 city files.`;
  return existsSync(join(nyc, 'map', 'v', '14')) ? null : 'client/public/nyc/map is missing (node tools/nyc/map.mjs).';
}

/** Ends a build that would go out without the city. OPENWORLD_WITHOUT_CITY=1 builds it all the same. */
export function needCity(root) {
  const missing = cityMissing(root);
  if (!missing) return;
  if (process.env.OPENWORLD_WITHOUT_CITY === '1') { console.warn(`Building without the exact city: ${missing}`); return; }
  console.error(`${missing}\nSee tools/nyc/README.md, or set OPENWORLD_WITHOUT_CITY=1 to build with the city of OpenStreetMap.`);
  process.exit(1);
}
