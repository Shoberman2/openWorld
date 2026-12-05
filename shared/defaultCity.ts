/**
 * Where the made-up Default City sits: open sea southwest of Bermuda, in the exact middle of one
 * zoom-14 map tile (5097, 6696), so the whole island is drawn by a single tile. The server makes its
 * streets and ground (server/defaultCity.ts); the client only needs to know where to start.
 */
export const DEFAULT_CITY = { name: 'Default City', lat: 31.194007509998837, lon: -67.994384765625 } as const;
