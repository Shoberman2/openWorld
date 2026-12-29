// Install the same New York data in source, desktop and web builds. Never
// merge a partial download into a local survey or overwrite a user's tiles.
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdtempSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { execFileSync } from 'node:child_process';
import { cityMissing } from './city-files.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const url = 'https://github.com/Shoberman2/openWorld/releases/download/nyc-1.1.5/OpenWorld-NYC-1.1.5.tar.gz';
const expected = '2000d0b911fe3efcccf7453e317004d3f7ae715882ca17542f15865e993d637f';
const dest = join(root, 'client/public/nyc');
if (!cityMissing(root) || process.env.OPENWORLD_WITHOUT_CITY === '1') process.exit(0);
if (existsSync(dest)) throw Error('Incomplete local city. Preserve your files and complete the survey before building.');
const stage = mkdtempSync(join(root, '.city-'));
try {
  const file = join(stage, 'city.tar.gz');
  if (!process.argv[2]) {
    const response = await fetch(url, { signal: AbortSignal.timeout(240_000) });
    if (!response.ok) throw Error('City download failed (HTTP ' + response.status + ')');
    await pipeline(response.body, createWriteStream(file));
  }
  const archive = process.argv[2] || file;
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(archive)) hash.update(chunk);
  if (hash.digest('hex') !== expected) throw Error('Unexpected city data. Archive was not extracted.');
  const city = join(stage, 'client/public/nyc');
  mkdirSync(city, { recursive: true });
  execFileSync('tar', ['-xzf', archive, '-C', city]);
  const missing = cityMissing(stage);
  if (missing) throw Error(missing);
  renameSync(city, dest);
  console.log('Installed New York City data for OpenWorld 1.1.5.');
} finally {
  rmSync(stage, { recursive: true, force: true });
}
