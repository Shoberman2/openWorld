// Every road, walk and track the map has on a great bridge, along its whole length against that bridge's deck: built as the city builds
// them, from the map's own lines (bridge-roads.json, made by tools/nyc/bridge-roads.mts).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buildTile, type Drawn } from '../build/fixture.ts';
import { Buf } from '../build/geo.ts';
import { BRIDGES, realDecks, type Bridge, type BridgeId } from '../build/nyc-bridges.ts';
import { buildRails } from '../build/rails.ts';
import { GeoFrame, WORLD, mercX, mercY } from '../frame.ts';

type Line = [number, number, string, number, number[]];
const LINES: Record<string, Line[]> = JSON.parse(readFileSync(new URL('./bridge-roads.json', import.meta.url), 'utf8'));
const f = new GeoFrame(40.7645, -73.9738), k = f.k, size = (WORLD / 2 ** 14) * k, RAIL = new Set(['rail', 'transit']);

/** The height of a bridge's roadway at a spot of a tile, how far beside its middle that is and how far from the bridge's nearer end; null past the ends. */
function deckAt(b: Bridge, tx: number, ty: number, x: number, z: number) {
  const s = WORLD / 2 ** 14, r = 1 / Math.cos((b.lat * Math.PI) / 180), a = (b.bearing * Math.PI) / 180, mx = (tx * s - WORLD / 2 + x / k - mercX(b.lon)) / r, my = (WORLD / 2 - ty * s - z / k - mercY(b.lat)) / r, t = Math.sin(a) * mx + Math.cos(a) * my, o = Math.cos(a) * mx - Math.sin(a) * my;
  let best = Infinity, got: { y: number; aside: number; left: number } | null = null, sum = 0;
  const long = b.way.slice(1).reduce((l, q, i) => l + Math.hypot(q[0] - b.way[i][0], q[1] - b.way[i][1]), 0);
  for (let i = 1; i < b.way.length; i++) {
    const [p, q] = [b.way[i - 1], b.way[i]], ex = q[0] - p[0], ez = q[1] - p[1], l = Math.hypot(ex, ez), v = ((t - p[0]) * ex + (o - p[1]) * ez) / l / l, g = Math.max(0, Math.min(1, v)), d = Math.hypot(t - p[0] - ex * g, o - p[1] - ez * g);
    if (d < best) { best = d; got = (i === 1 && v < 0) || (i === b.way.length - 1 && v > 1) ? null : { y: p[2] + (q[2] - p[2]) * g, aside: d, left: Math.min(sum + g * l, long - sum - g * l) }; }
    sum += l;
  }
  return got;
}

test('no road, walk or track leaves the deck of its bridge anywhere between the ends', async () => {
  assert.deepEqual(Object.keys(LINES).sort(), Object.keys(BRIDGES).sort());
  const tiles = new Map<string, { id: BridgeId; line: Line }[]>(), wrong: string[] = [], met = new Map<string, number>();
  for (const [id, lines] of Object.entries(LINES)) for (const line of lines) { const key = `${line[0]}/${line[1]}`; tiles.set(key, [...(tiles.get(key) ?? []), { id: id as BridgeId, line }]); }
  for (const [key, all] of tiles) {
    const [tx, ty] = key.split('/').map(Number), drawn = all.map(({ line: [, , cls, layer, pts] }): Drawn => ({ layer: 'transportation', props: { class: cls, layer, brunnel: 'bridge' }, line: pts }));
    const roads = drawn.filter((d) => !RAIL.has(String(d.props.class))), rails = drawn.filter((d) => RAIL.has(String(d.props.class)));
    const buf = new Buf(), decks = realDecks({ z: 14, tx, ty, lod: 0, k, e0: 0 } as never), layers = { lines: { transportation: rails.map((d) => ({ id: 0, props: d.props, lines: [d.line!] })) }, polys: {}, points: {}, extent: 4096 } as never;
    const built = [...(roads.length ? (await buildTile(roads, { tx, ty, k })).edges : []), ...buildRails({ layers, E: 4096, S: size / 4096, size, lod: 0, hAt: () => 0, wet: () => true, buf: () => buf, stations: [], decks })];
    for (const e of built) for (let q = 0; q < e.ys.length; q++) for (const id of new Set(all.map((a) => a.id))) {
      const b: Bridge = BRIDGES[id], at = deckAt(b, tx, ty, e.pts[q * 2], e.pts[q * 2 + 1]);
      // (Near its ends a bridge's levels come together, and beside it a ramp may already be on its way down.)
      if (!at || at.aside > b.w - 1 || at.left < 60) continue;
      met.set(id, (met.get(id) ?? 0) + 1);
      const off = Math.min(...[0, ...Object.values(b.levels ?? {}), b.foot ?? 0].flatMap((l) => [l, l + (b.foot ?? 0)]).map((l) => Math.abs(e.ys[q] - at.y - l)));
      if (off > 0.6) wrong.push(`${id}: ${off.toFixed(1)} m off, ${at.left.toFixed(0)} m from its end, ${at.aside.toFixed(0)} m beside its middle`);
    }
  }
  assert.deepEqual([...new Set(wrong)].slice(0, 12), []);
  for (const id of Object.keys(BRIDGES)) assert.ok((met.get(id) ?? 0) > 5, `${id}: only ${met.get(id) ?? 0} points looked at`);
});
