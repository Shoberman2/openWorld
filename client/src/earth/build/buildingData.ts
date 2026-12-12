import type { Props } from '../mvt.ts';
import { inRing } from './geo.ts';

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
  return { minH, height: Math.max(minH + .5, height || 8), estimated: !height };
}

export function supported(ring: number[], holes: number[][], x: number, z: number, w: number, d: number) {
  for (const dx of [-w / 2, 0, w / 2]) for (const dz of [-d / 2, 0, d / 2]) {
    if (!inRing(ring, x + dx, z + dz) || holes.some(h => inRing(h, x + dx, z + dz))) return false;
  }
  return true;
}
