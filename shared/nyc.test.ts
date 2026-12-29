// What is in New York City and what is not: the one rule the page and the server go by.
import assert from 'node:assert/strict';
import test from 'node:test';
import { CITY_BOX, CITY_LIMITS, CITY_PLACES, START_PLACE, cityPlaceAt, heldInNewYork, inNewYork, placeInCity } from './nyc.ts';

const INSIDE: [string, number, number][] = [
  ['Grand Army Plaza', 40.7646, -73.9733], ['the Battery', 40.7033, -74.017], ['Inwood', 40.8677, -73.9212], ['Roosevelt Island', 40.7616, -73.9508], ['Governors Island', 40.6895, -74.0168],
  ['Liberty Island', 40.6892, -74.0445], ['Ellis Island', 40.6995, -74.0396], ['Red Hook', 40.6734, -74.0083], ['Coney Island', 40.5749, -73.9786], ['Floyd Bennett Field', 40.5915, -73.891],
  ['JFK', 40.6413, -73.7781], ['LaGuardia', 40.7769, -73.874], ['Flushing', 40.7596, -73.83], ['Bayside', 40.7686, -73.7694], ['Far Rockaway', 40.605, -73.7551], ['Breezy Point', 40.5562, -73.926],
  ['Co-op City', 40.874, -73.8294], ['Riverdale', 40.9005, -73.9063], ['City Island', 40.8468, -73.7875], ['St. George', 40.6437, -74.0736], ['Tottenville', 40.5083, -74.2433], ['the middle of the East River', 40.7055, -73.9945],
];
const OUTSIDE: [string, number, number][] = [
  ['Hoboken', 40.744, -74.0324], ['Jersey City', 40.7178, -74.0431], ['Liberty State Park', 40.7032, -74.0557], ['Bayonne', 40.6687, -74.1143], ['Newark Airport', 40.6895, -74.1745], ['Weehawken', 40.7695, -74.0205], ['Fort Lee', 40.8509, -73.9701],
  ['Yonkers', 40.9312, -73.8988], ['Mount Vernon', 40.9126, -73.8371], ['New Rochelle', 40.9115, -73.7824], ['Great Neck', 40.8007, -73.7285], ['Valley Stream', 40.6643, -73.7085], ['Perth Amboy', 40.5068, -74.2654],
  ['Philadelphia', 39.9526, -75.1652], ['London', 51.5072, -0.1276], ['the made-up island of an earlier version', 31, -68], ['nowhere', 0, 0],
];

test('the five boroughs and the islands in the harbor are in the city, and what lies across the rivers is not', () => {
  for (const [name, lat, lon] of INSIDE) assert.ok(inNewYork({ lat, lon }), name);
  for (const [name, lat, lon] of OUTSIDE) assert.ok(!inNewYork({ lat, lon }), name);
  // No spot at all is outside.
  for (const at of [null, undefined, {}, { lat: 40.76 }, { lat: NaN, lon: -73.97 }, { lat: '40.76', lon: '-73.97' }]) assert.ok(!inNewYork(at as never), JSON.stringify(at));
  for (const [lon, lat] of CITY_LIMITS) assert.ok(lat >= CITY_BOX.south && lat <= CITY_BOX.north && lon >= CITY_BOX.west && lon <= CITY_BOX.east);
});

test('whoever is past the limits is brought back to the nearest spot in the city', () => {
  const meters = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => Math.hypot((a.lat - b.lat) * 111_200, (a.lon - b.lon) * 111_200 * Math.cos((a.lat * Math.PI) / 180));
  for (const [name, lat, lon] of INSIDE) assert.deepEqual(heldInNewYork({ lat, lon }), { lat, lon }, name);
  for (const [name, lat, lon] of OUTSIDE) assert.ok(inNewYork(heldInNewYork({ lat, lon })), name);
  // From Hoboken that is the middle of the Hudson, some 700 meters away.
  const from = { lat: 40.744, lon: -74.0275 }, to = heldInNewYork(from);
  assert.ok(meters(from, to) < 1200 && Math.abs(to.lat - from.lat) < .005, JSON.stringify(to));
  // All around the limits: from a few meters outside it is never far.
  for (let i = 0; i < CITY_LIMITS.length; i++) for (let k = 0; k < 20; k++) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const [ax, ay] = CITY_LIMITS[i], [bx, by] = CITY_LIMITS[(i + 1) % CITY_LIMITS.length], at = { lat: ay + ((by - ay) * k) / 20 + dy * 2e-4, lon: ax + ((bx - ax) * k) / 20 + dx * 2e-4 }, held = heldInNewYork(at);
    assert.ok(inNewYork(held) && meters(at, held) < 80, `${JSON.stringify(at)} to ${JSON.stringify(held)}`);
  }
});

test('every place to start in is a spot in the city of its own, and the first one looks at the Plaza Hotel', () => {
  assert.ok(CITY_PLACES.length >= 12 && CITY_PLACES[0].place === START_PLACE);
  for (const c of CITY_PLACES) assert.ok(inNewYork(c.place) && cityPlaceAt(c.place) === c && c.short && c.place.label.startsWith(c.place.name), c.id);
  for (const by of [(c: (typeof CITY_PLACES)[number]) => c.id, (c: (typeof CITY_PLACES)[number]) => c.place.name]) assert.equal(new Set(CITY_PLACES.map(by)).size, CITY_PLACES.length);
  // All five boroughs have one.
  for (const borough of ['Manhattan', 'Brooklyn', 'Queens', 'Bronx', 'Staten Island']) assert.ok(CITY_PLACES.some((c) => c.place.label.endsWith(borough)), borough);
  // To the west of the square, over Fifth Avenue's sidewalk.
  const { lat, lon, look } = START_PLACE;
  assert.ok(look && look.lon < lon && Math.abs(look.lat - lat) < 1e-3 && inNewYork(look));
});

test('a place that was kept is that place when it is in the city, and else the first one', () => {
  const own = { name: '350 Bedford Avenue', label: 'Williamsburg, Brooklyn', lat: 40.7125, lon: -73.9626, kind: 'house' };
  assert.deepEqual(placeInCity(own), own);
  assert.deepEqual(placeInCity({ ...own, countryCode: 'us', label: '' }), { ...own, label: own.name });
  assert.equal(placeInCity({ ...CITY_PLACES[2].place, countryCode: 'us' }), CITY_PLACES[2].place);
  for (const [name, lat, lon] of OUTSIDE) assert.equal(placeInCity({ name, label: name, lat, lon }), START_PLACE, name);
  for (const kept of [null, undefined, 'nyc', 'default', 7, [], {}, { name: 'x' }, { ...own, name: '' }, { ...own, lat: '40.7' }]) assert.equal(placeInCity(kept), START_PLACE, JSON.stringify(kept));
});
