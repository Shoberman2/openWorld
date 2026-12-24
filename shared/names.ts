/** A name whatever its capitals, spaces and dashes, in any alphabet: how a folder, a project and a building with one name are matched. */
export const nameKey = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '') || name;
