// Street names. The map draws them as lines of their own, apart from the roads, so each street takes the name of
// the line that runs along it.
import { str, type LineFeature } from '../mvt.ts';

/** Meters per grid cell, how far from its street a name's line may run, and how much farther away one of another kind of road counts. */
const G = 30, NEAR = 9, OTHER = 4.5;
/** Names of footpaths, ferries and the like are not a street's. */
const STREETS = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service', 'busway']);

/** Finds the name of a street of class `cls` at a point (meters) where it runs along (dx, dz). S: meters per tile unit. */
export function streetNames(lines: LineFeature[], S: number) {
  const segs = new Map<string, number[]>(), names: string[] = [], classes: string[] = [];
  for (const f of lines) {
    const name = str(f.props.name_en) || str(f.props.name), cls = str(f.props.class);
    if (!name || !STREETS.has(cls)) continue;
    const id = names.push(name) - 1;
    classes.push(cls);
    for (const l of f.lines) for (let q = 0; q + 3 < l.length; q += 2) {
      const ax = l[q] * S, az = l[q + 1] * S, bx = l[q + 2] * S, bz = l[q + 3] * S;
      // Filed under every cell it can name a street in, so a street near a cell's edge finds it too.
      for (let gx = Math.floor((Math.min(ax, bx) - NEAR) / G); gx <= Math.floor((Math.max(ax, bx) + NEAR) / G); gx++)
        for (let gz = Math.floor((Math.min(az, bz) - NEAR) / G); gz <= Math.floor((Math.max(az, bz) + NEAR) / G); gz++) {
          const k = `${gx},${gz}`, s = segs.get(k);
          if (s) s.push(ax, az, bx, bz, id); else segs.set(k, [ax, az, bx, bz, id]);
        }
    }
  }
  return (x: number, z: number, dx: number, dz: number, cls: string): string | null => {
    let best = -1, bd = Infinity;
    const s = segs.get(`${Math.floor(x / G)},${Math.floor(z / G)}`);
    for (let q = 0; s && q < s.length; q += 5) {
      const own = classes[s[q + 4]] === cls;
      // A motorway in a tunnel under a street, or on stilts over it, does not name the street.
      if (!own && classes[s[q + 4]] === 'motorway') continue;
      const ex = s[q + 2] - s[q], ez = s[q + 3] - s[q + 1], l2 = ex * ex + ez * ez;
      if (l2 < 0.01 || Math.abs((ex * dx + ez * dz) / Math.sqrt(l2)) < 0.85) continue; // must run the same way
      const t = Math.max(0, Math.min(1, ((x - s[q]) * ex + (z - s[q + 1]) * ez) / l2));
      const d = Math.hypot(x - s[q] - ex * t, z - s[q + 1] - ez * t);
      // Nor the street the motorway, unless the name lies on the very line (a ramp).
      if (!own && cls === 'motorway' && d > 1) continue;
      // The nearest, and one of this kind of road before another that is hardly nearer.
      if (d < NEAR && d + (own ? 0 : OTHER) < bd) { bd = d + (own ? 0 : OTHER); best = s[q + 4]; }
    }
    return best < 0 ? null : names[best];
  };
}
