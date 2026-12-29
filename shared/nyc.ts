// New York City: the only place there is. Its page and its server both ask here what is in the city, where a visit begins, and which
// places there are to pick from.
import type { GeoPlace } from './types.ts';

interface Spot { lat: number; lon: number }

/** A box around the five boroughs (degrees). */
export const CITY_BOX = { south: 40.49, north: 40.92, west: -74.27, east: -73.68 } as const;

/**
 * The city limits, against the clock from Tottenville, as longitude and latitude: the outline of OpenStreetMap, to about 50 meters. It runs through
 * the middle of the Hudson and the Kill Van Kull and a little way out to sea. (Liberty and Ellis Island are the city's as well: around them it is
 * drawn a little wider over the water, so that the way there does not leave the city.)
 */
export const CITY_LIMITS: readonly (readonly [number, number])[] = [
  [-74.2588, 40.4989], [-74.2530, 40.4900], [-74.1600, 40.4900], [-73.9779, 40.5191], [-73.9021, 40.4921], [-73.8935, 40.5050], [-73.8595, 40.5127], [-73.8126, 40.5300], [-73.7836, 40.5364], [-73.7572, 40.5312],
  [-73.7565, 40.5862], [-73.7487, 40.5923], [-73.7376, 40.5935], [-73.7381, 40.6026], [-73.7437, 40.6076], [-73.7455, 40.6119], [-73.7552, 40.6102], [-73.7665, 40.6149], [-73.7671, 40.6240], [-73.7637, 40.6280],
  [-73.7455, 40.6350], [-73.7433, 40.6380], [-73.7412, 40.6376], [-73.7425, 40.6350], [-73.7394, 40.6353], [-73.7427, 40.6407], [-73.7411, 40.6473], [-73.7350, 40.6498], [-73.7248, 40.6523], [-73.7283, 40.6631],
  [-73.7284, 40.6660], [-73.7256, 40.6797], [-73.7273, 40.7111], [-73.7303, 40.7222], [-73.7176, 40.7262], [-73.7080, 40.7278], [-73.7002, 40.7393], [-73.7016, 40.7525], [-73.7503, 40.7825], [-73.7797, 40.8121],
  [-73.7804, 40.8264], [-73.7584, 40.8453], [-73.7484, 40.8718], [-73.8232, 40.8912], [-73.8224, 40.8895], [-73.8243, 40.8891], [-73.8339, 40.8929], [-73.8391, 40.8957], [-73.8392, 40.8993], [-73.8414, 40.9042],
  [-73.8448, 40.9042], [-73.8501, 40.9075], [-73.8533, 40.9074], [-73.8511, 40.9101], [-73.8545, 40.9088], [-73.8568, 40.9060], [-73.8575, 40.9026], [-73.8596, 40.9026], [-73.8593, 40.9005], [-73.9183, 40.9176],
  [-73.9298, 40.8887], [-73.9528, 40.8511], [-73.9636, 40.8266], [-74.0140, 40.7576], [-74.0236, 40.7181], [-74.0262, 40.7015], [-74.0405, 40.7010], [-74.0447, 40.6988], [-74.0490, 40.6915], [-74.0490, 40.6870],
  [-74.0440, 40.6790], [-74.0558, 40.6515], [-74.0870, 40.6515], [-74.0934, 40.6481], [-74.1098, 40.6481], [-74.1260, 40.6422], [-74.1329, 40.6437], [-74.1431, 40.6420], [-74.1817, 40.6465], [-74.1914, 40.6420],
  [-74.1982, 40.6348], [-74.2024, 40.6316], [-74.2023, 40.6288], [-74.2039, 40.6244], [-74.2024, 40.6168], [-74.2048, 40.6061], [-74.1996, 40.6004], [-74.1996, 40.5978], [-74.2072, 40.5879], [-74.2101, 40.5737],
  [-74.2146, 40.5605], [-74.2180, 40.5571], [-74.2314, 40.5592], [-74.2475, 40.5494], [-74.2503, 40.5423], [-74.2460, 40.5210], [-74.2541, 40.5157], [-74.2581, 40.5087],
];

/** Is this spot in New York City? The one answer to that, for the page and the server: where you can start, be found, go and stay. */
export function inNewYork(at: Partial<Spot> | null | undefined): boolean {
  const x = at?.lon, y = at?.lat;
  if (typeof x !== 'number' || typeof y !== 'number' || !(y >= CITY_BOX.south && y <= CITY_BOX.north && x >= CITY_BOX.west && x <= CITY_BOX.east)) return false;
  let inside = false;
  for (let i = 0, j = CITY_LIMITS.length - 1; i < CITY_LIMITS.length; j = i++) {
    const [ax, ay] = CITY_LIMITS[i], [bx, by] = CITY_LIMITS[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

/** The same spot, or for one past the city limits the nearest one that is just inside of them. */
export function heldInNewYork(at: Spot): Spot {
  if (inNewYork(at)) return { lat: at.lat, lon: at.lon };
  // (In meters, about: a degree of longitude is shorter here than one of latitude.)
  const k = Math.cos((at.lat * Math.PI) / 180);
  let best = { lat: CITY_LIMITS[0][1], lon: CITY_LIMITS[0][0] }, least = Infinity, out = { x: 0, y: 1 };
  for (let i = 0, j = CITY_LIMITS.length - 1; i < CITY_LIMITS.length; j = i++) {
    const ax = CITY_LIMITS[j][0] * k, ay = CITY_LIMITS[j][1], ex = CITY_LIMITS[i][0] * k - ax, ey = CITY_LIMITS[i][1] - ay, long = ex * ex + ey * ey;
    const t = Math.max(0, Math.min(1, ((at.lon * k - ax) * ex + (at.lat - ay) * ey) / long)), x = ax + ex * t, y = ay + ey * t, far = Math.hypot(at.lon * k - x, at.lat - y);
    if (far < least) { least = far; best = { lat: y, lon: x / k }; out = { x: ex / Math.sqrt(long), y: ey / Math.sqrt(long) }; }
  }
  // A step of some two meters in from there: beside the line on one of its sides, or, at a corner, whichever way leads in.
  const ways = [[-out.y, out.x], [out.y, -out.x], ...Array.from({ length: 24 }, (_, i) => [Math.cos((i * Math.PI) / 12), Math.sin((i * Math.PI) / 12)])];
  for (const step of [2e-5, 1e-4, 5e-4]) for (const [x, y] of ways) {
    const inner = { lat: best.lat + y * step, lon: best.lon + (x * step) / k };
    if (inNewYork(inner)) return inner;
  }
  return { lat: START_PLACE.lat, lon: START_PLACE.lon };
}

const place = (name: string, borough: string, lat: number, lon: number, kind = 'neighbourhood'): GeoPlace => ({ name, label: `${name}, ${borough}`, lat, lon, kind });

/** Where a first visit begins: at Fifth Avenue and 59th Street, looking at the Plaza Hotel. */
export const START_PLACE: GeoPlace = { ...place('Grand Army Plaza', 'Manhattan', 40.7646, -73.9733, 'square'), look: { lat: 40.764467, lon: -73.974483 } };

export interface CityPlace {
  id: string;
  /** What it is known for, in a few words. */
  short: string;
  place: GeoPlace;
}
/** Places to begin in and to go to, without looking for an address. Downtown to uptown would be a list of streets: these are the ones people know. */
export const CITY_PLACES: readonly CityPlace[] = [
  { id: 'plaza', short: 'The Plaza Hotel, by Central Park', place: START_PLACE },
  { id: 'midtown', short: 'Fifth Avenue and the Public Library', place: place('Midtown', 'Manhattan', 40.754, -73.9807) },
  { id: 'times-square', short: 'The big screens on Broadway', place: place('Times Square', 'Manhattan', 40.758, -73.9855, 'square') },
  { id: 'central-park', short: 'The park at West 72nd Street', place: place('Central Park', 'Manhattan', 40.7762, -73.976, 'park') },
  { id: 'village', short: 'Brownstones around Washington Square', place: place('Greenwich Village', 'Manhattan', 40.7308, -73.9973) },
  { id: 'soho', short: 'Cast-iron fronts and cobblestones', place: place('SoHo', 'Manhattan', 40.7243, -73.999) },
  { id: 'lower-manhattan', short: 'Wall Street and the harbor', place: place('Lower Manhattan', 'Manhattan', 40.7069, -74.0113) },
  { id: 'harlem', short: '125th Street', place: place('Harlem', 'Manhattan', 40.809, -73.9483) },
  { id: 'brooklyn-heights', short: 'Row houses above the East River', place: place('Brooklyn Heights', 'Brooklyn', 40.6943, -73.9932) },
  { id: 'dumbo', short: 'Between the two bridges', place: place('DUMBO', 'Brooklyn', 40.7033, -73.9896) },
  { id: 'williamsburg', short: 'Bedford Avenue', place: place('Williamsburg', 'Brooklyn', 40.7173, -73.9569) },
  { id: 'astoria', short: 'Queens, under the elevated train', place: place('Astoria', 'Queens', 40.7668, -73.9216) },
  { id: 'yankee-stadium', short: '161st Street in the Bronx', place: place('Yankee Stadium', 'Bronx', 40.8279, -73.9257, 'stadium') },
  { id: 'st-george', short: 'The ferry on Staten Island', place: place('St. George', 'Staten Island', 40.6424, -74.0767) },
];

/** What is said of a place under its name: the neighborhood and the borough. */
export const besides = ({ name, label }: Pick<GeoPlace, 'name' | 'label'>) => (label.startsWith(`${name}, `) ? label.slice(name.length + 2) : !label || label === name ? 'New York' : label);

/** The same spot, whatever else is written down of it. */
export const sameSpot = (a: Spot, b: Spot) => Math.abs(a.lat - b.lat) < 1e-5 && Math.abs(a.lon - b.lon) < 1e-5;
/** Which of these places a spot is, or null for an address of your own. */
export const cityPlaceAt = (at: Spot) => CITY_PLACES.find((c) => sameSpot(c.place, at)) ?? null;

/**
 * A place in the city, from whatever was kept of one. Where there is none (nothing was kept, it is broken, or it is a place somewhere else in
 * the world, or the made-up city, of an earlier version) it is where a first visit begins.
 */
export function placeInCity(kept: unknown): GeoPlace {
  const p = kept as Partial<GeoPlace> | null;
  if (!p || typeof p !== 'object' || typeof p.name !== 'string' || !p.name || !inNewYork(p)) return START_PLACE;
  const known = cityPlaceAt(p as Spot);
  return known && known.place.name === p.name ? known.place : { name: p.name, label: typeof p.label === 'string' && p.label ? p.label : p.name, lat: p.lat!, lon: p.lon!, kind: typeof p.kind === 'string' ? p.kind : 'place' };
}
