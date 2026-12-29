import { ringArea, type Poly, type PolyFeature, type Props } from '../mvt.ts';
import { inRing } from './geo.ts';
import { boxOf, type Box } from './seam.ts';

function metres(v: unknown) {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v !== 'string') return null;
  const m = /^([0-9]+(?:\.[0-9]+)?)\s*(m|ft|')?$/i.exec(v.trim());
  return m ? Number(m[1]) * (m[2] && m[2].toLowerCase() !== 'm' ? .3048 : 1) : null;
}

export function dimensions(p: Props) {
  const bottom = metres(p.render_min_height) ?? metres(p.min_height) ?? (metres(p['building:min_level']) ?? 0) * 3;
  const minH = Math.max(0, bottom);
  const render = metres(p.render_height);
  const mapped = render && render > 0 ? render : metres(p.height);
  const levels = metres(p['building:levels']) ?? metres(p.levels);
  const height = mapped || (levels && levels * 3);
  return { minH, height: Math.max(minH + .5, height || 8) };
}

export function supported(ring: number[], holes: number[][], x: number, z: number, w: number, d: number) {
  for (const dx of [-w / 2, 0, w / 2]) for (const dz of [-d / 2, 0, d / 2]) {
    if (!inRing(ring, x + dx, z + dz) || holes.some(h => inRing(h, x + dx, z + dz))) return false;
  }
  return true;
}

/** Points well inside a ring's outline: its corners drawn in a little, and a few across it. */
function probes(ring: number[], b: Box) {
  const out: number[] = [], mx = (b[0] + b[2]) / 2, my = (b[1] + b[3]) / 2;
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
    const x = b[0] + ((b[2] - b[0]) * (i + 0.5)) / 6, y = b[1] + ((b[3] - b[1]) * (j + 0.5)) / 6;
    if (inRing(ring, x, y)) out.push(x, y);
  }
  for (let q = 0; q < ring.length; q += 2) {
    const x = ring[q] + (mx - ring[q]) * 0.04, y = ring[q + 1] + (my - ring[q + 1]) * 0.04;
    if (inRing(ring, x, y)) out.push(x, y);
  }
  return out;
}

/**
 * Outlines the map draws inside another building that is at least as tall and starts no higher: from outside they
 * cannot be seen, except as two roofs at one height flickering through each other. Of two that are the same, the
 * one with a color of its own is drawn.
 */
export function coveredOutlines(features: PolyFeature[], cell = 256): Set<Poly> {
  interface Item { poly: Poly; box: Box; area: number; bottom: number; height: number; colour: boolean; n: number }
  const items: Item[] = [], grid = new Map<string, Item[]>(), covered = new Set<Poly>();
  const cells = (b: Box, fn: (k: string) => void) => {
    for (let i = Math.floor(b[0] / cell); i <= Math.floor(b[2] / cell); i++) for (let j = Math.floor(b[1] / cell); j <= Math.floor(b[3] / cell); j++) fn(`${i},${j}`);
  };
  for (const f of features) {
    if (hidden3d(f.props)) continue;
    const { minH, height } = dimensions(f.props), colour = !!(f.props.colour ?? f.props['building:colour'] ?? f.props.color);
    for (const poly of f.polys) {
      const it: Item = { poly, box: boxOf(poly[0]), area: Math.abs(ringArea(poly[0])), bottom: minH, height, colour, n: items.length };
      items.push(it);
      cells(it.box, (k) => { const l = grid.get(k); if (l) l.push(it); else grid.set(k, [it]); });
    }
  }
  const over = (a: Item, b: Item) => (a.area > b.area * 1.001 ? true : b.area > a.area * 1.001 ? false : a.colour !== b.colour ? a.colour : a.n < b.n);
  for (const b of items) {
    let pts: number[] | null = null;
    for (const a of grid.get(`${Math.floor(b.box[0] / cell)},${Math.floor(b.box[1] / cell)}`) ?? []) {
      if (a === b || a.height < b.height || a.bottom > b.bottom || !over(a, b)) continue;
      if (a.box[0] > b.box[0] + 1 || a.box[1] > b.box[1] + 1 || a.box[2] < b.box[2] - 1 || a.box[3] < b.box[3] - 1) continue;
      pts ??= probes(b.poly[0], b.box);
      let all = pts.length > 0;
      for (let q = 0; q < pts.length && all; q += 2) all = inRing(a.poly[0], pts[q], pts[q + 1]) && !a.poly.some((h, i) => i > 0 && inRing(h, pts![q], pts![q + 1]));
      if (all) { covered.add(b.poly); break; }
    }
  }
  return covered;
}

/** The outline of a building the map also has in parts: the parts are drawn instead. */
export const hidden3d = (p: Props) => [true, 1, 'true', '1'].includes(p.hide_3d as never);
