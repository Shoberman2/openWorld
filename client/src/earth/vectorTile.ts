import { decodeTile, type Layers } from './mvt.ts';

// 204 means a genuinely empty tile. A network or decoder error must not turn
// a neighborhood into a permanently blank (but successfully loaded) tile.
export async function vectorTile(url: string): Promise<Layers> {
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(15_000) });
      if (r.status === 204) return { extent: 4096, buffer: 0, polys: {}, lines: {}, points: {} };
      if (!r.ok) throw Error('Map tile ' + r.status);
      return decodeTile(await r.arrayBuffer());
    } catch (error) {
      if (attempt) throw error;
      await new Promise(resolve => setTimeout(resolve, 300));
    }
  }
}
