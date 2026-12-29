import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CITY_LIMITS } from '../../../shared/nyc.ts';
import { GeoFrame } from './frame.ts';

test('the world never moves under the map: from any end of the city, all of it is nearer than where it would re-center', () => {
  const most = Number(/const REBASE_M = ([\d_]+);/.exec(readFileSync(new URL('./index.ts', import.meta.url), 'utf8'))![1].replaceAll('_', ''));
  for (const [lon, lat] of CITY_LIMITS) { const frame = new GeoFrame(lat, lon); for (const [x, y] of CITY_LIMITS) { const p = frame.toLocal(y, x); assert.ok(Math.hypot(p.x, p.z) < most); } }
});
