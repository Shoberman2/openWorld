// For tests: a made-up map tile, encoded as the real ones are and built without a network. The ground is flat
// (no terrain tile answers) and the tile is far from every landmark.
import Pbf from 'pbf';
import type { Props } from '../mvt.ts';
import { buildChunk } from './chunk.ts';
import type { ChunkJob, ChunkOut } from './types.ts';

/** One feature: `line` or `area` in tile units (0..4096), y pointing south. Areas are given clockwise on the map. */
export interface Drawn { layer: string; props: Props; id?: number; line?: number[]; area?: number[]; more?: number[][] }

const zig = (n: number) => (n << 1) ^ (n >> 31);

export function encodeTile(features: Drawn[]): ArrayBuffer {
  const pbf = new Pbf();
  for (const name of new Set(features.map((f) => f.layer))) {
    pbf.writeMessage(3, (_: null, layer: Pbf) => {
      layer.writeVarintField(15, 2);
      layer.writeStringField(1, name);
      const keys: string[] = [], values: Props[string][] = [];
      const at = <T>(list: T[], v: T) => { const i = list.indexOf(v); return i < 0 ? list.push(v) - 1 : i; };
      features.forEach((f, n) => {
        if (f.layer !== name) return;
        const tags = Object.entries(f.props).flatMap(([k, v]) => [at(keys, k), at(values, v)]);
        const geometry: number[] = [];
        let x = 0, y = 0;
        for (const part of [f.line ?? f.area!, ...(f.more ?? [])]) {
          part.forEach((_v, i) => {
            if (i % 2) return;
            if (i === 0) geometry.push(9); else if (i === 2) geometry.push(((part.length / 2 - 1) << 3) | 2);
            geometry.push(zig(part[i] - x), zig(part[i + 1] - y));
            x = part[i]; y = part[i + 1];
          });
          if (f.area) geometry.push(15);
        }
        layer.writeMessage(2, (_f: null, out: Pbf) => {
          out.writeVarintField(1, f.id ?? n + 1);
          out.writePackedVarint(2, tags);
          out.writeVarintField(3, f.area ? 3 : 2);
          out.writePackedVarint(4, geometry);
        }, null);
      });
      for (const k of keys) layer.writeStringField(3, k);
      for (const v of values) layer.writeMessage(4, (_v: null, out: Pbf) => {
        if (typeof v === 'string') out.writeStringField(1, v);
        else if (typeof v === 'boolean') out.writeBooleanField(7, v);
        else if (Number.isInteger(v)) out.writeSVarintField(6, v);
        else out.writeDoubleField(3, v);
      }, null);
      layer.writeVarintField(5, 4096);
    }, null);
  }
  const u = pbf.finish();
  return u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;
}

/** Where the made-up tiles are: in the south of Brooklyn, about 1,900 m to a side. */
export const TILE = { tx: 4829, ty: 6167 };

export async function buildTile(tile: Drawn[] | ArrayBuffer, job: Partial<ChunkJob> = {}): Promise<ChunkOut> {
  const data = Array.isArray(tile) ? encodeTile(tile) : tile, real = globalThis.fetch;
  globalThis.fetch = (async (url: string) => (String(url).includes('/v/') ? new Response(data.slice(0)) : new Response(null, { status: 204 }))) as typeof fetch;
  try {
    return (await buildChunk({ id: 1, z: 14, ...TILE, lod: 0, k: Math.cos((40.59 * Math.PI) / 180), e0: 0, ...job })).out;
  } finally { globalThis.fetch = real; }
}
