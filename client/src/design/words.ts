// Times and numbers in the words Operations uses for them.
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const time = (d: Date) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

/** "4:10 PM", "tomorrow 9:00 AM", "Tue 4:10 PM", "Dec 20". '' for no time. */
export function at(iso: string | null | undefined, now = new Date()): string {
  if (!iso) return '';
  const d = new Date(iso), gap = Math.abs(+now - +d);
  if (Number.isNaN(+d)) return '';
  if (d.toDateString() === now.toDateString()) return time(d);
  if (d.toDateString() === new Date(+now + DAY).toDateString()) return `tomorrow ${time(d)}`;
  if (gap < 6 * DAY) return `${d.toLocaleDateString('en-US', { weekday: 'short' })} ${time(d)}`;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
}
/** "just now", "4 min ago", "3 h ago", "Tue 4:10 PM", "Dec 20". */
export function ago(iso: string | null | undefined, now = new Date()): string {
  if (!iso) return '';
  const gap = +now - +new Date(iso);
  if (Number.isNaN(gap)) return '';
  if (gap < 0) return at(iso, now);
  if (gap < MIN) return 'just now';
  if (gap < HOUR) return `${Math.floor(gap / MIN)} min ago`;
  if (gap < 12 * HOUR) return `${Math.floor(gap / HOUR)} h ago`;
  return at(iso, now);
}
/** How long something has been going: "24 min", "2 h 5 min", "3 days". */
export function spent(from: string | null | undefined, to: string | null | undefined = null, now = Date.now()): string {
  if (!from) return '';
  const min = Math.max(0, Math.floor(((to ? +new Date(to) : now) - +new Date(from)) / MIN));
  if (Number.isNaN(min)) return '';
  if (min < 1) return 'just started';
  if (min < 60) return `${min} min`;
  if (min < 24 * 60) return `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`;
  const days = Math.floor(min / 1440);
  return `${days} day${days === 1 ? '' : 's'}`;
}
export const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
