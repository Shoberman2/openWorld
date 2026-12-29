// Looking up a place in New York by its name or address, and the name of a spot. The server asks the map service (server/geo.ts), and
// only ever answers with places in the city.
import type { GeoPlace } from '../../../shared/types.ts';

export async function searchPlaces(q: string): Promise<GeoPlace[]> {
  const res = await fetch(`/api/geo/search?q=${encodeURIComponent(q)}`);
  if (!res.ok) throw new Error(`The search did not answer (${res.status})`);
  // Nominatim returns a square, its stations and its entrances as separate hits with the same name and
  // label ("Times Square" six times): keep the best-ranked one of each within a few kilometers.
  const out: GeoPlace[] = [];
  for (const p of (await res.json()) as GeoPlace[]) {
    const same = out.some((o) => o.name === p.name && o.label === p.label && Math.abs(o.lat - p.lat) < 0.03 && Math.abs(o.lon - p.lon) < 0.03);
    if (!same) out.push(p);
  }
  return out;
}

export async function reverseGeo(lat: number, lon: number): Promise<GeoPlace | null> {
  try {
    const res = await fetch(`/api/geo/reverse?lat=${lat}&lon=${lon}`);
    return res.ok ? await res.json() : null;
  } catch { return null; }
}
