/** Text made safe to put in HTML. On its own so the first page can use it without loading the 3D engine. */
export function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
/** Words for a line that is told what it says many times a second. Only other ones are written: the same again would be laid out again too. */
export const tell = (el: Element, text: string) => { if (el.textContent !== text) el.textContent = text; };

/** What to say about something that did not work. A server that is not there has no words of its own, and those of the browser ("Failed to fetch", "Load failed", "NetworkError ...") are not for reading. */
export const why = (e: unknown) => { const { name = '', message = '' } = (e ?? {}) as Partial<Error>; return name === 'TimeoutError' || name === 'TypeError' && /fetch|load failed|network/i.test(message) ? 'OpenWorld did not answer. Try again.' : message; };
