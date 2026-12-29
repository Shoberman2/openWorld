/** Worked out already. With a hundred projects and dozens of sessions, the same few names are asked for many thousand times. */
const keys = new Map<string, string>();
/** A name whatever its capitals, spaces and dashes, in any alphabet: how a folder, a project and a building with one name are matched. */
export function nameKey(name: string) {
  let key = keys.get(name);
  if (key === undefined) {
    if (keys.size > 5000) keys.clear();
    keys.set(name, key = name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '') || name);
  }
  return key;
}
