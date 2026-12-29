// What is painted dot by dot (see painter.ts). Nothing of the page is needed for it, and it comes out the same every time.
import { crowns } from './earth/crowns.ts';
import { cloudNoise } from './post/cloudNoise.ts';
import { paint, type Painted, type SurfaceName } from './rooms/paint.ts';

const WORKS = { crowns, clouds: cloudNoise };
export type Work = SurfaceName | keyof typeof WORKS;
export type Made<K extends Work> = K extends keyof typeof WORKS ? ReturnType<(typeof WORKS)[K]> : Painted;
export const make = <K extends Work>(what: K) => (what in WORKS ? WORKS[what as keyof typeof WORKS]() : paint(what as SurfaceName)) as Made<K>;
/** Every array in there, to be handed over instead of copied. */
export function buffers(x: unknown, all = new Set<ArrayBuffer>()): Set<ArrayBuffer> {
  if (ArrayBuffer.isView(x)) all.add(x.buffer as ArrayBuffer);
  else if (Array.isArray(x)) { if (typeof x[0] === 'object') for (const v of x) buffers(v, all); }
  else if (x && Object.getPrototypeOf(x) === Object.prototype) for (const v of Object.values(x)) buffers(v, all);
  return all;
}
