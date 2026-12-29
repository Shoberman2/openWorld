// Where the big ships of New York are at a time of day: the Staten Island Ferry between Whitehall and St. George, every half hour from
// both ends, and container ships through the Narrows and the Kill Van Kull to Port Newark and Port Elizabeth. (Drawn by harbor.ts.)
type Route = readonly (readonly [number, number])[];
export const FERRY: Route = [[40.7002, -74.0134], [40.6965, -74.0185], [40.6925, -74.0245], [40.686, -74.0305], [40.675, -74.0385], [40.662, -74.0505], [40.652, -74.0635], [40.6462, -74.0705], [40.6448, -74.0716]];
/** Ambrose Channel, the Narrows, the Upper Bay, the Kill Van Kull, Newark Bay. */
export const CHANNEL: Route = [[40.46, -73.84], [40.505, -73.94], [40.54, -74.012], [40.575, -74.036], [40.6065, -74.0452], [40.63, -74.0525], [40.645, -74.0625], [40.6515, -74.076], [40.6509, -74.087], [40.6482, -74.094], [40.6474, -74.1], [40.6483, -74.106], [40.6475, -74.112], [40.6447, -74.118], [40.643, -74.124], [40.6428, -74.13], [40.6432, -74.136], [40.6424, -74.142], [40.6442, -74.1474], [40.65, -74.1497], [40.656, -74.148], [40.66, -74.1432], [40.664, -74.1392], [40.668, -74.1353], [40.676, -74.131]];

const R = 6_371_000, RAD = Math.PI / 180;
const apart = (a: readonly [number, number], b: readonly [number, number]) => Math.hypot((b[0] - a[0]) * RAD * R, (b[1] - a[1]) * RAD * R * Math.cos(a[0] * RAD));
export const lengthOf = (r: Route) => r.reduce((s, p, i) => (i ? s + apart(r[i - 1], p) : 0), 0);
/** The place `d` meters along a route, and which way it goes there (0: south, as the models look; a quarter turn: east). It keeps `right` meters to its right. */
export function along(r: Route, d: number, right = 0) {
  let i = 1, left = Math.max(0, d);
  for (; i < r.length - 1 && left > apart(r[i - 1], r[i]); i++) left -= apart(r[i - 1], r[i]);
  const a = r[i - 1], b = r[i], f = Math.min(1, left / apart(a, b)), way = (p: readonly [number, number], q: readonly [number, number]) => Math.atan2((q[1] - p[1]) * Math.cos(p[0] * RAD), -(q[0] - p[0]));
  // It turns over the last and the first stretch at a corner, not at once.
  const here = way(a, b), next = f > 0.5 ? (i + 1 < r.length ? way(b, r[i + 1]) : here) : i > 1 ? way(r[i - 2], a) : here, by = Math.atan2(Math.sin(next - here), Math.cos(next - here)), heading = here + by * Math.max(0, Math.abs(f - 0.5) - 0.25) * 2;
  const north = -Math.cos(here + Math.PI / 2 * -1) * right, east = Math.sin(here - Math.PI / 2) * right;
  return { lat: a[0] + (b[0] - a[0]) * f + north / R / RAD, lon: a[1] + (b[1] - a[1]) * f + east / R / RAD / Math.cos(a[0] * RAD), heading };
}

export interface Boat { kind: 'ferry' | 'cargo'; lat: number; lon: number; heading: number; moving: boolean }
const CROSSING = 25, BERTH = 5, HOUR = 60, back = (r: Route): Route => [...r].reverse();
const FERRY_BACK = back(FERRY), OUTBOUND = back(CHANNEL);
/** The boats at a time (ms). A ferry crosses in 25 minutes and lies in its slip for 5. A cargo ship comes in and one goes out every three hours. */
export function boats(now: number): Boat[] {
  const min = now / 60_000, out: Boat[] = [];
  for (const start of [0, 30]) {
    const t = (min + start) % HOUR, home = t >= CROSSING + BERTH, f = Math.min(1, (home ? t - CROSSING - BERTH : t) / CROSSING), r = home ? FERRY_BACK : FERRY;
    // (Slow out of the slip and into it.)
    const s = f < 0.08 ? (f * f) / 0.16 : f > 0.92 ? 0.92 - ((1 - f) ** 2) / 0.16 : f - 0.04;
    out.push({ kind: 'ferry', ...along(r, s / 0.92 * lengthOf(r), 60 * Math.min(1, f * 8, (1 - f) * 8)), moving: f < 1 });
  }
  for (const [r, start] of [[CHANNEL, 0], [OUTBOUND, 85]] as const) {
    const t = ((min + start) % 180) * 60, d = t * 5.1;
    if (d < lengthOf(r)) out.push({ kind: 'cargo', ...along(r, d, 45), moving: true });
  }
  return out;
}
