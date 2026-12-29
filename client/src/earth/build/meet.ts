/** A road as the builder holds it while it works: points in meters (x, z pairs) with one key per point. */
export interface MeetRoad {
  pts: number[];
  keys: string[];
  /** 0 on the ground; a raised bridge carries its own number, and only roads on the same one meet. */
  deck: number;
  /** The map's own level of a road on the ground (a covered road under a street is -1). Roads on different levels pass each other; one can still end on the other. */
  layer?: number;
  /** Cars drive on it, so it can meet other roads. */
  join: boolean;
}

const CELL = 48; // meters per grid cell
const REACH = 1.5; // a road's end may stop this short of the road it joins
const SNAP = 0.75; // a meeting this close to a point the road already has uses that point
const SHALLOW = 0.26; // sine of 15 degrees: flatter pairs run side by side, they do not cross
const EPS = 0.01;

interface Add { q: number; s: number; x: number; z: number; key: string }

/**
 * Streets that cross, or end on one another, without a shared point in the map data still meet on
 * the ground: map tiles drop the points along a straight street, so the corner is simply not there.
 * This gives each such place one shared point, which makes it a junction like any other (cars wait
 * their turn there instead of driving through each other). Returns how many junctions it made.
 */
export function meetRoads(roads: MeetRoad[], size: number, keyAt: (x: number, z: number) => string): number {
  // Every segment of a drivable road, filed under the grid cells it passes.
  const segR: number[] = [], segQ: number[] = [], grid = new Map<number, number[]>();
  roads.forEach((r, i) => {
    if (!r.join) return;
    for (let q = 0; q < r.keys.length - 1; q++) {
      const ax = r.pts[q * 2], az = r.pts[q * 2 + 1], bx = r.pts[q * 2 + 2], bz = r.pts[q * 2 + 3];
      const id = segR.push(i) - 1;
      segQ.push(q);
      const x1 = Math.floor((Math.max(ax, bx) + REACH) / CELL), z1 = Math.floor((Math.max(az, bz) + REACH) / CELL);
      for (let gx = Math.floor((Math.min(ax, bx) - REACH) / CELL); gx <= x1; gx++)
        for (let gz = Math.floor((Math.min(az, bz) - REACH) / CELL); gz <= z1; gz++) {
          const k = gx * 8192 + gz, list = grid.get(k);
          if (list) list.push(id); else grid.set(k, [id]);
        }
    }
  });

  const adds = new Map<number, Add[]>(), met = new Set<string>();
  const add = (road: number, q: number, s: number, x: number, z: number, key: string) => {
    const list = adds.get(road);
    if (list) list.push({ q, s, x, z, key }); else adds.set(road, [{ q, s, x, z, key }]);
    met.add(key);
  };
  // Two points that turn out to be one place: every road's `from` becomes `to`, at `to`'s spot.
  const alias = new Map<string, string>(), spot = new Map<string, [number, number]>();
  const root = (k: string) => { for (let a = alias.get(k); a !== undefined; a = alias.get(k)) k = a; return k; };
  const weld = (from: string, to: string, x: number, z: number) => {
    const f = root(from), t = root(to);
    if (f === t) return;
    alias.set(f, t);
    if (!spot.has(t)) spot.set(t, [x, z]);
    met.add(t);
  };

  const onEdge = (x: number, z: number) => x < 0.05 || z < 0.05 || x > size - 0.05 || z > size - 0.05;
  const meet = (a: number, b: number) => {
    const A = roads[segR[a]], B = roads[segR[b]], qa = segQ[a], qb = segQ[b];
    const ka0 = A.keys[qa], ka1 = A.keys[qa + 1], kb0 = B.keys[qb], kb1 = B.keys[qb + 1];
    if (ka0 === kb0 || ka0 === kb1 || ka1 === kb0 || ka1 === kb1) return; // they already meet here
    const ax = A.pts[qa * 2], az = A.pts[qa * 2 + 1], adx = A.pts[qa * 2 + 2] - ax, adz = A.pts[qa * 2 + 3] - az, la = Math.hypot(adx, adz);
    const bx = B.pts[qb * 2], bz = B.pts[qb * 2 + 1], bdx = B.pts[qb * 2 + 2] - bx, bdz = B.pts[qb * 2 + 3] - bz, lb = Math.hypot(bdx, bdz);
    if (la < 0.05 || lb < 0.05) return;
    const d = adx * bdz - adz * bdx;
    if (Math.abs(d) < SHALLOW * la * lb) return;
    // Where the two lines cross, as meters along each segment.
    const wx = bx - ax, wz = bz - az;
    const sa = ((wx * bdz - wz * bdx) / d) * la, sb = ((wx * adz - wz * adx) / d) * lb;
    // Only a road's own end may fall short of the other road; anywhere else its next segment covers it.
    if (sa < (qa === 0 ? -REACH : -EPS) || sa > la + (qa === A.keys.length - 2 ? REACH : EPS)) return;
    if (sb < (qb === 0 ? -REACH : -EPS) || sb > lb + (qb === B.keys.length - 2 ? REACH : EPS)) return;
    const va = sa < SNAP ? qa : sa > la - SNAP ? qa + 1 : -1;
    const vb = sb < SNAP ? qb : sb > lb - SNAP ? qb + 1 : -1;
    // One passes under the other: only a road that ends here joins the two.
    if ((A.layer ?? 0) !== (B.layer ?? 0) && va !== 0 && va !== A.keys.length - 1 && vb !== 0 && vb !== B.keys.length - 1) return;
    const px = ax + (adx * sa) / la, pz = az + (adz * sa) / la;
    if (px < 0 || pz < 0 || px > size || pz > size) return;
    if (va >= 0 && vb >= 0) {
      // A point on the tile's edge is shared with the next tile: it stays as it is, and the other one moves to it.
      const ea = onEdge(A.pts[va * 2], A.pts[va * 2 + 1]), eb = onEdge(B.pts[vb * 2], B.pts[vb * 2 + 1]);
      if (ea && eb) return;
      if (eb) weld(A.keys[va], B.keys[vb], B.pts[vb * 2], B.pts[vb * 2 + 1]);
      else weld(B.keys[vb], A.keys[va], A.pts[va * 2], A.pts[va * 2 + 1]);
    }
    else if (va >= 0) add(segR[b], qb, sb, A.pts[va * 2], A.pts[va * 2 + 1], A.keys[va]);
    else if (vb >= 0) add(segR[a], qa, sa, B.pts[vb * 2], B.pts[vb * 2 + 1], B.keys[vb]);
    else {
      const key = keyAt(px, pz);
      add(segR[a], qa, sa, px, pz, key);
      add(segR[b], qb, sb, px, pz, key);
    }
  };

  const seen = new Set<number>(), total = segR.length;
  const box = (id: number, axis: 0 | 1, hi: boolean) => {
    const r = roads[segR[id]], q = segQ[id] * 2 + axis, u = r.pts[q], v = r.pts[q + 2];
    return hi ? Math.max(u, v) + REACH : Math.min(u, v) - REACH;
  };
  for (const list of grid.values()) {
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j];
      if (segR[a] === segR[b] || roads[segR[a]].deck !== roads[segR[b]].deck) continue;
      if (box(a, 0, true) < box(b, 0, false) || box(b, 0, true) < box(a, 0, false)) continue;
      if (box(a, 1, true) < box(b, 1, false) || box(b, 1, true) < box(a, 1, false)) continue;
      const pair = a * total + b;
      if (seen.has(pair)) continue;
      seen.add(pair);
      meet(a, b);
    }
  }

  // Put the new points into their roads, in order along each one.
  for (const [i, list] of adds) {
    const r = roads[i], pts: number[] = [], keys: string[] = [];
    list.sort((u, v) => u.q - v.q || u.s - v.s);
    let at = 0;
    for (let q = 0; q < r.keys.length; q++) {
      pts.push(r.pts[q * 2], r.pts[q * 2 + 1]);
      keys.push(r.keys[q]);
      let lastS = -Infinity;
      for (; at < list.length && list[at].q === q; at++) {
        const m = list[at];
        // Two meetings at one spot on this road are one junction.
        if (m.s - lastS < SNAP) { weld(m.key, keys[keys.length - 1], pts[pts.length - 2], pts[pts.length - 1]); continue; }
        pts.push(m.x, m.z);
        keys.push(m.key);
        lastS = m.s;
      }
    }
    r.pts = pts;
    r.keys = keys;
  }

  // Points that were welded: every road that used one (footpaths too) moves to the shared point.
  if (alias.size) for (const r of roads) {
    let changed = false;
    for (let q = 0; q < r.keys.length; q++) {
      const k = root(r.keys[q]);
      if (k === r.keys[q]) continue;
      const p = spot.get(k)!;
      r.keys[q] = k;
      r.pts[q * 2] = p[0];
      r.pts[q * 2 + 1] = p[1];
      changed = true;
    }
    if (!changed) continue;
    for (let q = r.keys.length - 1; q > 0; q--) if (r.keys[q] === r.keys[q - 1]) { r.keys.splice(q, 1); r.pts.splice(q * 2, 2); }
  }
  return met.size;
}
