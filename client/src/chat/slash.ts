export function matchSlash(text: string, cursor: number): { query: string } | null {
  if (cursor < 0 || cursor > text.length) return null;
  const before = text.slice(0, cursor);
  if (before[0] !== '/' || /[^a-z]/i.test(before.slice(1))) return null;
  return { query: before.slice(1).toLowerCase() };
}

export function rankCommands<T extends { name: string; description: string }>(query: string, commands: readonly T[]): T[] {
  const needle = query.toLowerCase();
  if (!needle) return [...commands];
  const rank = ({ name, description }: T) => {
    const key = name.toLowerCase();
    if (key === needle) return 0;
    if (key.startsWith(needle)) return 1;
    if (key.includes(needle)) return 2;
    if (description.toLowerCase().includes(needle)) return 3;
    return 4;
  };
  return commands.map((command) => ({ command, rank: rank(command) }))
    .filter((entry) => entry.rank < 4)
    .sort((a, b) => a.rank - b.rank)
    .map((entry) => entry.command);
}
