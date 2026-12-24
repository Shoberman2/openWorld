// The first line of the briefing, made of what is in it and nothing else. The server writes it, and the page writes it again
// when it leaves something out: what may not be shown now, or an agent that went on in the meantime.
import type { Briefing } from './types.ts';

const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

/** "overnight", "this morning", "since yesterday"… for the headline. */
function span(since: Date, now = new Date()) {
  const hours = (now.getTime() - since.getTime()) / 3600_000;
  if (hours < 1) return 'in the last hour';
  if (hours < 14 && now.getHours() >= 5 && now.getHours() < 12 && since.getHours() >= 17) return 'overnight';
  if (hours < 24) return since.toDateString() === now.toDateString() ? 'today' : `in the last ${Math.round(hours)} hours`;
  if (hours < 48) return 'since yesterday';
  return `in the last ${Math.round(hours / 24)} days`;
}

export function headline(b: Omit<Briefing, 'headline'>, now = new Date()): string {
  const when = span(new Date(b.since), now);
  const parts: string[] = [];
  if (b.finished.length) parts.push(`${plural(b.finished.length, 'run')} finished ${when}`);
  const waiting: string[] = [];
  if (b.needsInput.length) waiting.push(`${plural(b.needsInput.length, 'agent')} ${b.needsInput.length === 1 ? 'has a question' : 'have questions'}`);
  if (b.failingCi.length) waiting.push(`CI is red on ${b.failingCi.length > 2 ? `${b.failingCi.length} projects` : b.failingCi.map((f) => f.repo).join(' and ')}`);
  if (b.newPrs.length) waiting.push(`${plural(b.newPrs.length, 'new PR')} opened`);
  if (!parts.length && !waiting.length) {
    return 'All quiet. Nothing is waiting on you.';
  }
  const text = [...parts, ...waiting].join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1).replace(/, ([^,]*)$/, ', and $1') + '.';
}
