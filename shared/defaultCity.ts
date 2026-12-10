/**
 * Where the made-up Default City sits: open sea southwest of Bermuda, in the exact middle of one
 * zoom-14 map tile (5097, 6696), so the whole island is drawn by a single tile. The server makes its
 * streets and ground (server/defaultCity.ts); the client only needs to know where to start.
 */
export const DEFAULT_CITY = { name: 'Default City', lat: 31.194007509998837, lon: -67.994384765625 } as const;
/** The one zoom-14 map tile the whole island is drawn in. */
export const DEFAULT_CITY_TILE = { z: 14, x: 5097, y: 6696 } as const;
/** How far the island reaches from its central plaza, east-west (x) and north-south (z), in meters: the city's edge. */
export const DEFAULT_CITY_EDGE = { x: 1040, z: 830 } as const;
/** Is this start the Default City? (Any spot on or just off the island.) */
export const isDefaultCity = (p: { lat: number; lon: number }) => Math.abs(p.lat - DEFAULT_CITY.lat) < 0.05 && Math.abs(p.lon - DEFAULT_CITY.lon) < 0.05;
