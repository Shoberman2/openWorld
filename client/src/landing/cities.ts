// The four places a city can start: a made-up island that needs no map, and three real downtowns.
import type { GeoPlace } from '../../../shared/types.ts';
import { DEFAULT_CITY } from '../../../shared/defaultCity.ts';

export interface CityChoice {
  id: 'default' | 'nyc' | 'sf' | 'tokyo';
  name: string;
  line: string;
  place: GeoPlace;
  /** Map zoom of the card's picture. */
  zoom: number;
  /** The part of the real city the map view keeps to (degrees). Without one, the map keeps to the blocks around the start. */
  district?: { south: number; north: number; west: number; east: number };
}

export const CITY_CHOICES: CityChoice[] = [
  {
    id: 'default', name: 'Default City', zoom: 15,
    line: 'An island city made for watching your agents work: towers, parks and streets you can see into. It loads in seconds and needs no map download.',
    place: { name: DEFAULT_CITY.name, label: DEFAULT_CITY.name, lat: DEFAULT_CITY.lat, lon: DEFAULT_CITY.lon, countryCode: 'us', kind: 'city' },
  },
  {
    id: 'nyc', name: 'New York City', zoom: 16,
    line: 'Midtown Manhattan from the real map, starting in Times Square.',
    place: { name: 'Times Square', label: 'Times Square, New York, United States', lat: 40.758, lon: -73.9855, countryCode: 'us', kind: 'square' },
    // Manhattan from the Battery to the top of Central Park (110th Street), from the Hudson's piers to the East River.
    district: { south: 40.6985, north: 40.806, west: -74.025, east: -73.9415 },
  },
  {
    id: 'sf', name: 'San Francisco', zoom: 16,
    line: 'The Financial District from the real map, with the hills and the bay.',
    place: { name: 'Financial District', label: 'Financial District, San Francisco, United States', lat: 37.7936, lon: -122.3989, countryCode: 'us', kind: 'quarter' },
  },
  {
    id: 'tokyo', name: 'Tokyo', zoom: 16,
    line: 'Shibuya from the real map, starting at the scramble crossing under its big screens.',
    place: { name: 'Shibuya Crossing', label: 'Shibuya Crossing, Tokyo, Japan', lat: 35.6595, lon: 139.7005, countryCode: 'jp', kind: 'square' },
  },
];

/** Which of the four a place belongs to: anywhere within about 30 km of one counts as that city. */
export function choiceFor(p: { lat: number; lon: number } | null | undefined): CityChoice | null {
  if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lon)) return null;
  for (const c of CITY_CHOICES) {
    const dLat = (p.lat - c.place.lat) * 111, dLon = (p.lon - c.place.lon) * 111 * Math.cos((c.place.lat * Math.PI) / 180);
    if (Math.hypot(dLat, dLon) < 30) return c;
  }
  return null;
}
