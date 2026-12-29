// Which building each project gets, in a made-up town with real walls and streets.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { Repo } from '../../../shared/types.ts';
import { outOfView, TURN } from './downtown.ts';
import type { NEdge } from './net.ts';
import type { HostFp } from './sites.ts';

// (Enough of a page to read the settings from. Nothing is drawn here.)
const page = { dataset: {}, style: {}, addEventListener() {} };
Object.assign(globalThis, {
  location: { search: '', href: 'http://localhost/' }, window: globalThis, addEventListener() {}, localStorage: { getItem: () => null, setItem() {} }, matchMedia: () => ({ matches: false, addEventListener() {} }),
  document: { documentElement: page, body: page, addEventListener() {}, getElementById: () => page, createElement: () => ({ ...page, getContext: () => ({}) }) },
});
const { chooseEarthSites } = await import('./sites.ts');

const STEP = 44, HALF = 880;
/** Houses of 22 by 22 meters on a grid, a street between every two rows, their heights all mixed up. */
function town() {
  const fps: HostFp[] = [], edges: NEdge[] = [];
  let n = 7, key = 0;
  for (let z = -HALF; z <= HALF; z += STEP) {
    edges.push({ pts: [-HALF - 40, z + STEP / 2, HALF + 40, z + STEP / 2], width: 8, drive: true } as unknown as NEdge);
    for (let x = -HALF; x <= HALF; x += STEP) {
      n = (n * 1103515245 + 12345) % 2147483648;
      const h = 6 + n % 90;
      fps.push({ key: ++key, chunk: 'c', ring: [x - 11, z - 11, x - 11, z + 11, x + 11, z + 11, x + 11, z - 11], area: 484, cx: x, cz: z, base: 0, top: h, h, glass: false, color: 0 });
    }
  }
  const solid = (x: number, z: number) => fps.some((f) => Math.abs(x - f.cx) < 11 && Math.abs(z - f.cz) < 11);
  return { fps, edges, solid };
}
const repo = (name: string, more: Partial<Repo> = {}) => ({ name, tier: 'tower', score: 1, prs: 0, commits: 0, isPrivate: true, brandColor: '#123456', ...more }) as unknown as Repo;

test('the businesses have the same buildings every day, whatever else is worked on, and nobody else stands between them', () => {
  const { fps, edges, solid } = town();
  const day = (busy: number) => {
    const list = [...Array.from({ length: 18 }, (_, i) => repo(`Business ${i}`, { rank: i })), ...Array.from({ length: busy }, (_, i) => repo(`Busy ${i}`, { rank: 2 * TURN + i })), ...Array.from({ length: 30 }, (_, i) => repo(`Idle ${i}`, { score: i }))];
    const { sites, leftovers } = chooseEarthSites(list, fps, edges, solid, () => false, () => 0, 900);
    assert.deepEqual([sites.length, leftovers.length, new Set(sites.map((s) => s.fp.key)).size], [48 + busy, 0, 48 + busy]);
    return new Map(sites.map((s) => [s.repo.name, s]));
  };
  const first = day(0);
  for (const busy of [1, 3, 6]) {
    const then = day(busy);
    for (let i = 0; i < 18; i++) assert.equal(then.get(`Business ${i}`)!.fp.key, first.get(`Business ${i}`)!.fp.key, `Business ${i} with ${busy} more`);
  }
  for (const [name, s] of first) assert.equal(outOfView({ cx: s.fp.cx, cz: s.fp.cz, top: s.fp.top }), name.startsWith('Idle'), name);
});

test('the headquarters picks first, whoever else there is, and is higher than the houses around it', () => {
  const { fps, edges, solid } = town(), hq = repo('HQ', { rank: 0, tier: 'small', chatProject: 'general' } as Partial<Repo>);
  const of = (count: number) => { const { sites } = chooseEarthSites([hq, ...Array.from({ length: count }, (_, i) => repo(`Business ${i}`, { rank: i + 1 }))], fps, edges, solid, () => false, () => 0, 900); assert.equal(sites.length, count + 1); return sites.find((s) => s.repo === hq)!; };
  const alone = of(0);
  assert.ok(alone.fp.h >= 60, `${alone.fp.h}`);
  for (const count of [6, 20]) assert.equal(of(count).fp.key, alone.fp.key);
});
