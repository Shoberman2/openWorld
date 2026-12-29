// Places in New York City: geocoding with Nominatim (OpenStreetMap). Map data itself streams as tiles (tiles.ts).
import { CITY_BOX, inNewYork } from '../shared/nyc.ts';
import type { GeoPlace } from '../shared/types.ts';

const UA = 'OpenWorldHQ/0.1 (local open-world game; https://github.com/)';

// ---------- geocoding ----------

let lastNominatim = 0;
async function nominatim(path: string) {
  // Nominatim usage policy: at most one request per second, with a real User-Agent.
  const wait = lastNominatim + 1100 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastNominatim = Date.now();
  const res = await fetch(`https://nominatim.openstreetmap.org/${path}`, { headers: { 'User-Agent': UA, 'Accept-Language': 'en' } });
  if (!res.ok) throw new Error(`Place search failed (${res.status})`);
  return res.json();
}

interface NominatimHit {
  lat: string; lon: string; name: string; display_name: string; type: string; category?: string;
  address?: Record<string, string>; boundingbox?: string[];
}

const BOROUGHS = new Map([['Manhattan', 'Manhattan'], ['Brooklyn', 'Brooklyn'], ['Queens', 'Queens'], ['The Bronx', 'Bronx'], ['Bronx', 'Bronx'], ['Staten Island', 'Staten Island']]);

/** "Empire State Building, Koreatown, Manhattan": what it is called, the neighborhood and the borough. */
function toPlace(h: NominatimHit): GeoPlace {
  const a = h.address ?? {};
  const borough = [a.borough, a.suburb, a.city_district].map((x) => BOROUGHS.get(x ?? '')).find(Boolean) ?? 'New York';
  // (The map also has the numbers of the community boards there: nobody calls a neighborhood that.)
  const hood = [a.neighbourhood, a.quarter].find((x) => x && !/Community Board/i.test(x)) ?? '';
  const name = h.name || [a.house_number, a.road].filter(Boolean).join(' ') || h.display_name.split(',')[0];
  return { name, label: [...new Set([name, hood, borough].filter(Boolean))].join(', '), lat: Number(h.lat), lon: Number(h.lon), kind: h.type || h.category || 'place' };
}

const searchCache = new Map<string, GeoPlace[]>();
/** Addresses, buildings and neighborhoods in New York City. The search is asked to stay in a box around it, and what it finds is looked at once more: that box has a part of New Jersey in it. */
export async function searchPlaces(q: string): Promise<GeoPlace[]> {
  const key = q.trim().toLowerCase();
  if (!key) return [];
  const hit = searchCache.get(key);
  if (hit) return hit;
  const { west, north, east, south } = CITY_BOX;
  const raw = (await nominatim(`search?q=${encodeURIComponent(q)}&format=jsonv2&limit=16&addressdetails=1&viewbox=${west},${north},${east},${south}&bounded=1`)) as NominatimHit[];
  const out: GeoPlace[] = [];
  for (const p of raw.map(toPlace)) {
    // (A neighborhood, its station and its exits are separate answers with the same name, and one tower is that of each radio station on it: the best one of each stays.)
    if (inNewYork(p) && !out.some((o) => Math.abs(o.lat - p.lat) < 5e-4 && Math.abs(o.lon - p.lon) < 5e-4 || o.label === p.label && Math.abs(o.lat - p.lat) < .03 && Math.abs(o.lon - p.lon) < .03)) out.push(p);
  }
  searchCache.set(key, out.slice(0, 6));
  return out.slice(0, 6);
}

/** What is at a spot in the city. Null where there is nothing, and outside of the city. */
export async function reverse(lat: number, lon: number): Promise<GeoPlace | null> {
  if (!inNewYork({ lat, lon })) return null;
  try {
    const h = (await nominatim(`reverse?lat=${lat}&lon=${lon}&format=jsonv2&zoom=16&addressdetails=1`)) as NominatimHit;
    return h && h.lat ? { ...toPlace(h), lat, lon } : null;
  } catch {
    return null;
  }
}
