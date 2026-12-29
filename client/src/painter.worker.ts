// The painter's own thread (see painter.ts): paints what it is asked for, hands it over and is gone.
import { buffers, make, type Work } from './works.ts';

self.onmessage = (e: MessageEvent<Work[]>) => {
  for (const what of e.data) {
    const made = make(what);
    (self as unknown as Worker).postMessage({ what, made }, [...buffers(made)]);
  }
  self.close();
};
