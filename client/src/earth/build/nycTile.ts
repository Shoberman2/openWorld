// Reads one file of the city's buildings (public/nyc, made by tools/nyc from New York's own records): a head with the counts and the
// words, then streams of small numbers, gzipped. Places are in steps of the tile (32768 to a side, about 6 cm), heights in steps of 5 cm.

export const STEPS = 32768, RISE = 0.05;

/** A building as it stands: heights in meters above its ground, places in meters from the tile's corner (x east, z south). */
export interface NycBuilding {
  bin: number;
  /** Columns: x, z. */
  at: Float32Array;
  heights: Float32Array;
  /** Walls: from column, to column (its outside on the right hand of a, b seen from above with north up), bottom, top (as heights), 1 where another building stands against it below. */
  walls: Int32Array;
  roofs: { h: number; ring: Int32Array }[];
  /** Undersides: of what juts out over the street or a gate. */
  under: { h: number; ring: Int32Array }[];
  /** Faces that lean: corners as column, height. */
  tilted: Int32Array[];
  /** Its outlines on the ground, largest first. */
  outlines: number[][];
  kind: string;
  wall: number;
  /** Meters: a floor, the street level (0: none), a window bay. */
  floor: number; street: number; bay: number;
  /** What the street level holds (GROUND_KIND). */
  ground: number;
  system: number; light: boolean; tank: boolean; pitched: boolean; alone: boolean;
  /** Known to everybody: nobody else moves in. */
  famous: boolean;
  /** Not finished when the aerial photo was taken (2024): its roof is not in the picture. */
  late?: boolean;
  /** Machines on its roofs: middle, half its length as a step, depth (meters). */
  machines: { x: number; z: number; ux: number; uz: number; deep: number }[];
  year: number; floors: number;
  /** Its main roof. */
  h: number;
  address: string; name: string;
}

async function unpacked(r: Response): Promise<ArrayBuffer> {
  const b = await r.arrayBuffer(), head = new Uint8Array(b, 0, Math.min(2, b.byteLength));
  // (A server may have unpacked it already.)
  if (head[0] !== 0x1f || head[1] !== 0x8b) return b;
  return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

let list: Promise<Set<string>> | null = null;
/** Which tiles the city has anything on: "4825/6156" its buildings, "4825/6156w" its streets. */
const known = () => (list ??= fetch('/nyc/tiles.json', { signal: AbortSignal.timeout(20_000) }).then(async (r) => {
  // (A copy of the code without the city's data: everything comes from the map then.)
  if (r.status === 404 || r.status === 204 || r.headers.get('content-type')?.includes('html')) return new Set<string>();
  if (!r.ok) throw Error('City tiles ' + r.status);
  return new Set((await r.json()) as string[]);
}).catch((e) => { list = null; throw e; }));

/** One of the two files of a tile (nyc: buildings, way: streets, trees and what stands there), or null where the city has none. */
export async function nycTile(tx: number, ty: number, kind: 'nyc' | 'way' = 'nyc'): Promise<ArrayBuffer | null> {
  for (let attempt = 0; ; attempt++) {
    try {
      if (!(await known()).has(`${tx}/${ty}${kind === 'way' ? 'w' : ''}`)) return null;
      const r = await fetch(`/nyc/${tx}/${ty}.${kind}`, { signal: AbortSignal.timeout(20_000) });
      if (!r.ok) throw Error('City tile ' + r.status);
      return await unpacked(r);
    } catch (error) {
      if (attempt) throw error;
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  }
}

/** The head of a file, and its streams. `next` gives the next number of a stream, `run` some that were kept as steps from one to the next. */
export function streams<H>(bytes: ArrayBuffer) {
  const u8 = new Uint8Array(bytes), n = new DataView(bytes).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(u8.subarray(4, 4 + n))) as H & { v: number; streams: [string, number, number, number][] };
  if (head.v !== 1) throw Error('City tile of another version');
  const S: Record<string, Int32Array | Uint8Array> = {};
  let o = 4 + n;
  for (const [name, length, count, type] of head.streams) {
    if (type === 0) S[name] = u8.subarray(o, o + length);
    else {
      const out = new Int32Array(count);
      for (let i = 0, p = o; i < count; i++) {
        let v = 0, s = 0, b = 0;
        do { b = u8[p++]; v |= (b & 127) << s; s += 7; } while (b > 127);
        out[i] = type === 2 ? (v >>> 1) ^ -(v & 1) : v;
      }
      S[name] = out;
    }
    o += length;
  }
  // Where each stream has been read to.
  const at: Record<string, number> = {};
  const next = (s: string) => { const i = at[s] ?? 0; at[s] = i + 1; return S[s]![i]; };
  const run = (s: string, count: number) => { const out = new Int32Array(count); let v = 0; for (let i = 0; i < count; i++) out[i] = v += next(s); return out; };
  return { head, S, next, run };
}

/** The buildings of a tile, and what of it lies outside the city (rings). `size`: the tile's side in meters. */
export function readNyc(bytes: ArrayBuffer, size: number): { buildings: NycBuilding[]; outside: number[][] } {
  const { head, S, next, run } = streams<{ n: number; kinds: string[]; strings: string[]; outside?: number[][] }>(bytes);
  const k = size / STEPS, all: NycBuilding[] = [];
  const faces = (s: 'r' | 'u') => Array.from({ length: next('n' + s) }, () => ({ h: next(s + 'h'), ring: run(s + 'c', next(s + 'n')) }));
  let bin = 0;
  for (let i = 0; i < head.n; i++) {
    bin += S.bin[i];
    const x0 = S.x[i], z0 = S.y[i], nc = S.ncol[i], cx = run('cx', nc), cz = run('cy', nc), place = new Float32Array(nc * 2);
    for (let q = 0; q < nc; q++) { place[q * 2] = (x0 + cx[q]) * k; place[q * 2 + 1] = (z0 + cz[q]) * k; }
    const hs = run('h', S.nh[i]), heights = new Float32Array(hs.length);
    for (let q = 0; q < hs.length; q++) heights[q] = hs[q] * RISE;
    const nw = S.nw[i], walls = new Int32Array(nw * 5);
    let end = 0, low = 0, high = 0;
    for (let q = 0; q < nw; q++) {
      const a = end + next('wa'), b = a + next('wb');
      low += next('wl'); high += next('wh');
      walls.set([a, b, low, high, next('wf')], q * 5);
      end = b;
    }
    const roofs = faces('r'), under = faces('u');
    const tilted = S.nt[i] ? Array.from({ length: S.nt[i] }, () => { const c = next('tn'), t = new Int32Array(c * 2); let q = 0, v = 0; for (let j = 0; j < c; j++) { t[j * 2] = q += next('tc'); t[j * 2 + 1] = v += next('th'); } return t; }) : [];
    const outlines = Array.from({ length: S.no[i] }, () => { const r = run('oc', next('on')), ring: number[] = []; for (const c of r) ring.push(place[c * 2], place[c * 2 + 1]); return ring; });
    const machines = Array.from({ length: S.nm?.[i] ?? 0 }, () => ({ x: (x0 + next('mx')) * k, z: (z0 + next('my')) * k, ux: next('mu') * k, uz: next('mv') * k, deep: next('md') * k }));
    const bits = S.bits[i];
    all.push({
      bin, at: place, heights, walls, roofs, under, tilted, outlines, kind: head.kinds[S.kind[i]], wall: (S.wr[i] << 16) | (S.wg[i] << 8) | S.wb8[i],
      floor: S.fl[i] * 0.025, street: S.gr[i] * 0.05, bay: S.bay[i] * 0.025, ground: S.street[i] & 7, ...(S.street[i] & 128 && { late: true }), famous: !!(bits & 128), machines,
      system: bits & 3, light: !!(bits & 4), tank: !!(bits & 8), pitched: !!(bits & 16), alone: !!(bits & 64), year: 1600 + S.year[i], floors: S.floors[i], h: S.mainh[i] * RISE,
      address: head.strings[S.addr[i]], name: head.strings[S.name[i]],
    });
  }
  return { buildings: all, outside: (head.outside ?? []).map((r) => r.map((v) => v * k)) };
}
