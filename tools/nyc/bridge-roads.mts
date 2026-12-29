// The map's own roads, walks and tracks on New York's great bridges, for the test that none of them leaves its deck
// (client/src/earth/landmarks/bridge-roads.test.ts). Run from the repository's root after the map or the table of bridges changed:
//   node --import tsx tools/nyc/bridge-roads.mts        reads client/public/nyc/map, writes client/src/earth/landmarks/bridge-roads.json
// Kept: every line the map calls a bridge that runs the way of a great bridge, inside its width, for most of its length between the ends.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { BRIDGES, type Bridge } from '../../client/src/earth/build/nyc-bridges.ts';
import { WORLD, mercX, mercY } from '../../client/src/earth/frame.ts';
import { clipLine, decodeTile, type Layers } from '../../client/src/earth/mvt.ts';

const ROOT = join(import.meta.dirname, '..', '..', 'client'), Z = 2 ** 14, s = WORLD / Z, E = 4096;
/** One line on one tile: [tile x, tile y, class, layer, points in the tile's own units (4096 to a side)]. */
type Line = [number, number, string, number, number[]];
const read = (tx: number, ty: number): Layers | null => { const f = join(ROOT, 'public/nyc/map/v/14', `${tx}/${ty}.gz`); return existsSync(f) ? decodeTile(new Uint8Array(gunzipSync(readFileSync(f))).buffer) : null; };
const out: Record<string, Line[]> = {};
for (const [id, b] of Object.entries(BRIDGES as Record<string, Bridge>)) {
  const a = (b.bearing * Math.PI) / 180, r = 1 / Math.cos((b.lat * Math.PI) / 180), X = mercX(b.lon), Y = mercY(b.lat), tiles = new Set<string>(), lines: Line[] = [];
  const at = (t: number, o: number) => [(X + (Math.sin(a) * t + Math.cos(a) * o) * r + WORLD / 2) / s, (WORLD / 2 - Y - (Math.cos(a) * t - Math.sin(a) * o) * r) / s];
  for (let i = 1; i < b.way.length; i++) for (let f = 0; f <= 1; f += 0.02) for (const d of [-b.w, b.w]) { const [p, q] = [b.way[i - 1], b.way[i]]; tiles.add(at(p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f + d).map(Math.floor).join('/')); }
  /** How far beside the way a point is (m), or null past its ends, and which way it runs there. */
  const beside = (u: number, v: number) => {
    const mx = (u * s - WORLD / 2 - X) / r, my = (WORLD / 2 - v * s - Y) / r, t = Math.sin(a) * mx + Math.cos(a) * my, o = Math.cos(a) * mx - Math.sin(a) * my;
    let best = Infinity, c: [number, number, number] | null = null;
    for (let i = 1; i < b.way.length; i++) {
      const [p, q] = [b.way[i - 1], b.way[i]], ex = q[0] - p[0], ez = q[1] - p[1], l = Math.hypot(ex, ez), f = ((t - p[0]) * ex + (o - p[1]) * ez) / l / l, g = Math.max(0, Math.min(1, f)), d = Math.hypot(t - p[0] - ex * g, o - p[1] - ez * g);
      if (d < best) { best = d; c = (i === 1 && f < 0) || (i === b.way.length - 1 && f > 1) ? null : [d, Math.sin(a) * (ex / l) + Math.cos(a) * (ez / l), -Math.cos(a) * (ex / l) + Math.sin(a) * (ez / l)]; }
    }
    return c;
  };
  for (const key of tiles) {
    const [tx, ty] = key.split('/').map(Number);
    for (const f of read(tx, ty)?.lines.transportation ?? []) {
      if (f.props.brunnel !== 'bridge') continue;
      for (const line of f.lines) for (const c of clipLine(line, E)) {
        let all = 0, on = 0;
        for (let q = 2; q < c.length; q += 2) {
          const ex = c[q] - c[q - 2], ez = c[q + 1] - c[q - 1], l = Math.hypot(ex, ez), n = Math.ceil(l / 10);
          for (let i = 0; i < n; i++) { const w = beside(tx + (c[q - 2] + (ex * (i + 0.5)) / n) / E, ty + (c[q - 1] + (ez * (i + 0.5)) / n) / E); if (!w) continue; all += l / n; if (w[0] <= b.w && Math.abs(ex * w[1] + ez * w[2]) > l * 0.85) on += l / n; }
        }
        if (on > 40 && on > all * 0.5) lines.push([tx, ty, String(f.props.class), Number(f.props.layer ?? 0), c.map((v) => Math.round(v))]);
      }
    }
  }
  out[id] = lines;
}
const file = join(ROOT, 'src/earth/landmarks/bridge-roads.json');
writeFileSync(file, `{\n${Object.entries(out).map(([id, l]) => `"${id}": [\n${l.map((x) => JSON.stringify(x)).join(',\n')}\n]`).join(',\n')}\n}\n`);
console.log(Object.entries(out).map(([id, l]) => `${id} ${l.length}`).join(', '));
