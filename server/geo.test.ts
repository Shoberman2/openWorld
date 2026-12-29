// The place search stays in New York: what it asks the map service, and what it lets through of the answer.
import assert from 'node:assert/strict';
import test from 'node:test';
import { CITY_BOX } from '../shared/nyc.ts';
import { reverse, searchPlaces } from './geo.ts';

const asked: { url: URL; headers: Record<string, string> }[] = [];
let answer: unknown = [];
globalThis.fetch = (async (url: string, init: { headers: Record<string, string> }) => { asked.push({ url: new URL(url), headers: init.headers }); return new Response(JSON.stringify(answer)); }) as never;
const hit = (name: string, lat: number, lon: number, address: Record<string, string> = {}, type = 'attraction') => ({ lat: String(lat), lon: String(lon), name, display_name: `${name}, somewhere`, type, address });

test('it asks for places in a box around the city, and drops those that are across the river', async () => {
  answer = [
    hit('Liberty Bakery', 40.7178, -74.0431, { city: 'Jersey City' }), hit('Liberty Bakery', 40.7101, -74.0077, { neighbourhood: 'Tribeca', suburb: 'Manhattan', city: 'New York' }),
    hit('Liberty Bakery', 51.5, -.12), hit('Liberty Bakery', 40.71012, -74.00771, { neighbourhood: 'Tribeca', suburb: 'Manhattan' }), hit('', 40.6943, -73.9932, { house_number: '12', road: 'Example Street', quarter: 'Brooklyn Community Board 2', suburb: 'Brooklyn' }, 'house'),
  ];
  const found = await searchPlaces(' Liberty Bakery ');
  assert.deepEqual(found, [
    { name: 'Liberty Bakery', label: 'Liberty Bakery, Tribeca, Manhattan', lat: 40.7101, lon: -74.0077, kind: 'attraction' },
    { name: '12 Example Street', label: '12 Example Street, Brooklyn', lat: 40.6943, lon: -73.9932, kind: 'house' },
  ]);
  const { searchParams: q, hostname } = asked[0].url;
  assert.deepEqual([hostname, q.get('q')?.trim(), q.get('bounded'), q.get('viewbox')], ['nominatim.openstreetmap.org', 'Liberty Bakery', '1', [CITY_BOX.west, CITY_BOX.north, CITY_BOX.east, CITY_BOX.south].join()]);
  // Nothing goes there but what was typed and what kind of answer is wanted.
  assert.deepEqual([...q.keys()].sort(), ['addressdetails', 'bounded', 'format', 'limit', 'q', 'viewbox']);
  assert.deepEqual(Object.keys(asked[0].headers).sort(), ['Accept-Language', 'User-Agent']);
  // The same again is not asked again, and nothing is not asked at all.
  assert.deepEqual([await searchPlaces('liberty bakery'), await searchPlaces('  '), asked.length], [found, [], 1]);
});

test('there are six answers at the most', async () => {
  answer = Array.from({ length: 16 }, (_, i) => hit(`Cafe ${i}`, 40.7 + i * .005, -73.95));
  assert.equal((await searchPlaces('cafe')).length, 6);
});

test('what is at a spot is only asked for in the city', async () => {
  const before = asked.length;
  for (const [lat, lon] of [[40.744, -74.0324], [51.5, -.12], [31, -68], [NaN, NaN]]) assert.equal(await reverse(lat, lon), null);
  assert.equal(asked.length, before);
  answer = hit('The Plaza', 40.76449, -73.97448, { neighbourhood: 'Midtown', suburb: 'Manhattan' }, 'hotel');
  assert.deepEqual(await reverse(40.7645, -73.9745), { name: 'The Plaza', label: 'The Plaza, Midtown, Manhattan', lat: 40.7645, lon: -73.9745, kind: 'hotel' });
});
