const SAME = new Set(['FDR', 'MLK', 'JFK', 'NYC', 'II', 'III', 'IV']);
const ordinal = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;

/** An address as the city's records have it ("35 EAST 72 STREET"), as one writes it: "35 East 72nd Street". */
export function readable(address: string): string {
  const words = address.trim().split(/\s+/);
  return words.map((w, i) => {
    const next = words.slice(i + 1).find((x) => !/^(NORTH|SOUTH|EAST|WEST)$/.test(x)) ?? '';
    // A number with a street after it is the street's name, unless it is the house's.
    if (i && /^\d+$/.test(w) && /^(STREET|AVENUE|ROAD|DRIVE|PLACE|LANE|COURT|TERRACE|ST|AVE)$/.test(next)) return ordinal(Number(w));
    if (SAME.has(w) || !/[A-Z]{2}/.test(w) || /\d/.test(w)) return w;
    return w.toLowerCase().replace(/(^|[-'(/])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase()).replace(/^Mc([a-z])/, (_, a: string) => 'Mc' + a.toUpperCase());
  }).join(' ');
}
