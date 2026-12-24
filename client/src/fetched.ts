// Code that is fetched when it is asked for. A script that failed can be asked for again, but the page's loader asks for
// a stylesheet only once: after one has failed, whatever needs it would open without its looks. From then on this
// refuses, and the way on is a fresh page (every caller offers one).
let bare: Error | null = null;
globalThis.addEventListener?.('vite:preloadError', (e) => {
  const why = (e as Event & { payload?: Error }).payload;
  if (/CSS/.test(why?.message ?? '')) bare = why!;
});

export async function fetched<T>(load: () => Promise<T>): Promise<T> {
  if (bare) throw bare;
  const got = await load();
  if (bare) throw bare;
  return got;
}
