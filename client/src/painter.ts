/*
 * Some of the city is worked out dot by dot: the wood and the stone of the front doors, the crowns of the trees, the
 * noise that clouds are made of. That takes half a second, several on a busy computer, and the page would stand still
 * for it. So another thread begins with it in the first moment, while the page still asks which projects there are.
 */
import { make, type Made, type Work } from './works.ts';

const begun = new Map<Work, Promise<unknown>>();
/** Begins with these, one after another: first what is needed first. (What is on its way is not begun again.) */
export function paintAhead(...all: Work[]) {
  const list = all.filter((what) => !begun.has(what));
  if (!list.length) return;
  const done = new Map<Work, (made: unknown) => void>();
  for (const what of list) begun.set(what, new Promise((ok) => { done.set(what, ok); }));
  // (Where that does not work out, whoever needs one paints it.)
  const give = () => { for (const ok of done.values()) ok(null); };
  try {
    const worker = new Worker(new URL('./painter.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ what: Work; made: unknown }>) => done.get(e.data.what)?.(e.data.made);
    worker.onerror = give;
    worker.postMessage(list);
  } catch { give(); }
}
/** One of them, for the one who needs it: it is handed over once. */
export async function painted<K extends Work>(what: K): Promise<Made<K>> {
  const made = await begun.get(what);
  begun.delete(what);
  return (made ?? make(what)) as Made<K>;
}
