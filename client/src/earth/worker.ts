// Chunk worker: map tiles in, mesh arrays out (off the main thread so streaming never stutters).
import { buildChunk } from './build/chunk.ts';
import { buildFar, type FarJob } from './build/far.ts';
import type { ChunkJob } from './build/types.ts';
import { demFor } from './dem.ts';

type Msg =
  | { type: 'chunk'; job: ChunkJob }
  | { type: 'far'; job: FarJob }
  | { type: 'elev'; id: number; mx: number; my: number }
  | { type: 'air'; id: number; tx: number; ty: number; side: number };

/** The aerial photo of a zoom-14 tile, put together from smaller ones. Those that do not come stay empty (see-through). */
async function air(tx: number, ty: number, side: number): Promise<ImageBitmap | null> {
  const per = side / 256, z = 14 + Math.log2(per), g = new OffscreenCanvas(side, side).getContext('2d')!;
  let got = 0;
  await Promise.all(Array.from({ length: per * per }, async (_, i) => {
    const x = i % per, y = Math.floor(i / per);
    try {
      const r = await fetch(`/api/tiles/air/${z}/${tx * per + x}/${ty * per + y}`, { signal: AbortSignal.timeout(40_000) });
      if (r.status !== 200) return;
      const p = await createImageBitmap(await r.blob());
      g.drawImage(p, x * 256, y * 256); p.close(); got++;
    } catch { /* its roofs stay as they are */ }
  }));
  return got ? createImageBitmap(g.canvas) : null;
}

const post = (m: unknown, t: Transferable[] = []) => (self as unknown as Worker).postMessage(m, t);

self.onmessage = async (e: MessageEvent<Msg>) => {
  const m = e.data;
  try {
    if (m.type === 'chunk') {
      const { out, transfer } = await buildChunk(m.job);
      post({ type: 'chunk', out }, transfer);
    } else if (m.type === 'far') {
      const { out, transfer } = await buildFar(m.job);
      post({ type: 'far', out }, transfer);
    } else if (m.type === 'elev') {
      const dem = await demFor(13, m.mx - 50, m.my - 50, m.mx + 50, m.my + 50, 1.4);
      post({ type: 'elev', id: m.id, h: dem.at(m.mx, m.my) });
    } else if (m.type === 'air') {
      const picture = await air(m.tx, m.ty, m.side);
      post({ type: 'air', id: m.id, picture }, picture ? [picture] : []);
    }
  } catch (err) {
    const id = m.type === 'elev' || m.type === 'air' ? m.id : m.job.id;
    post({ type: 'error', id, error: String((err as Error)?.stack || err) });
  }
};
