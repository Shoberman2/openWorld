// Only a unique address may redirect a message automatically. The finder
// also contains child chats and fuzzy matches intended for manual selection.
interface Candidate { label: string; target: { kind: string }; inset?: boolean }

export function barAddress<T extends Candidate>(value: string, choices: (name: string) => T[]) {
  const match = /^\s*@(\S+)(?:\s([\s\S]*))?$/.exec(value);
  if (!match) return null;
  const [, name, message = ''] = match;
  const query = name.toLowerCase();
  const matches = choices(name).filter(c => !c.inset);
  const named = matches.filter(c => c.target.kind !== 'thread');
  const pool = named.length ? named : matches;
  const exact = pool.filter(c => c.label.toLowerCase() === query || (c.target.kind === 'chair' && query === 'chairman'));
  const candidates = exact.length ? exact : pool.filter(c =>
    c.label.toLowerCase().startsWith(query) || (c.target.kind === 'chair' && 'chairman'.startsWith(query)));
  return { name, message, pick: candidates.length === 1 ? candidates[0] : null };
}
