import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { CITY_LIMITS } from '../shared/nyc.ts';
import { inSight, shipped } from './tiles.ts';

test('the map that came with the app is read first, whatever is missing in it is asked for', () => {
  const dir = mkdtempSync(join(tmpdir(), 'openworld-map-'));
  try {
    mkdirSync(join(dir, 'v', '14', '4825'), { recursive: true }); mkdirSync(join(dir, 'dem', '13', '2412'), { recursive: true });
    writeFileSync(join(dir, 'v', '14', '4825', '6156.gz'), gzipSync(Buffer.from('streets')));
    writeFileSync(join(dir, 'dem', '13', '2412', '3078'), Buffer.from('hills'));
    assert.equal(shipped('v', 14, 4825, 6156, dir)?.toString(), 'streets');
    assert.equal(shipped('dem', 13, 2412, 3078, dir)?.toString(), 'hills');
    assert.equal(shipped('v', 14, 4825, 6157, dir), null);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the map is of New York and what one sees from there', () => {
  const at = (lat: number, lon: number, z: number) => { const n = 2 ** z, s = Math.sin((lat * Math.PI) / 180); return [z, Math.floor(((lon + 180) / 360) * n), Math.floor((0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n)] as const; };
  for (const z of [0, 5, 8, 11, 14, 17]) for (const [lon, lat] of CITY_LIMITS) assert.ok(inSight(...at(lat, lon, z)));
  // As far as one sees from a plane over the city: some 400 km.
  for (const [lat, lon] of [[44.3, -74], [37.2, -74], [40.7, -78.6], [40.7, -69.3]]) assert.ok(inSight(...at(lat, lon, 11)));
  for (const [lat, lon] of [[51.5, -0.1], [37.77, -122.42], [35.68, 139.69], [25.76, -80.19]]) assert.ok(!inSight(...at(lat, lon, 11)));
});
