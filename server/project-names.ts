// What a project of yours is called when its folder has another name, and which repository it is on GitHub when that has yet another one.
// Written by hand, in ~/.openworld/project-names.json:
//   { "harbor": "Harbor App", "travel": { "name": "Travel Site", "repo": "travel-web" } }
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { nameKey } from '../shared/names.ts';
import { HOME } from './config.ts';

export interface Called { name?: string; repo?: string }
/** What it said last. (One with a mistake in it is not read again before it is another one.) */
let kept: { file: string; stamp: string; names: Map<string, Called> } | null = null;
/** Which one could not be read, so that it is said once. */
let shut = '';
/** No list of names is larger than this (bytes). */
const MOST = 1e6;
/** It cannot be read right now. That says nothing about what is in it: until then it is what it was, and the next look tries again. */
function asBefore(file: string, stamp: string, e: unknown): Map<string, Called> {
  if (shut !== stamp) console.warn(`${file} cannot be read (${(e as NodeJS.ErrnoException).code})`);
  shut = stamp;
  return kept?.file === file ? kept.names : new Map();
}
const word = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim().slice(0, 70) : undefined);

/** By the name of the folder or of the project, whatever its capitals, spaces and dashes. Empty without that file, and where it cannot be read. */
export function projectNames(file = join(HOME, 'project-names.json')): ReadonlyMap<string, Called> {
  let stamp: string, size: number;
  try { const is = statSync(file); size = is.size; stamp = `${file} ${is.mtimeMs} ${size}`; }
  catch (e) { return /^(?:ENOENT|ENOTDIR)$/.test((e as NodeJS.ErrnoException).code ?? '') ? new Map() : asBefore(file, file, e); }
  if (kept?.stamp === stamp) return kept.names;
  const names = new Map<string, Called>();
  let text = '';
  try { if (size <= MOST) text = readFileSync(file, 'utf8'); } catch (e) { return asBefore(file, stamp, e); }
  kept = { file, stamp, names };
  try {
    if (size > MOST) throw new Error('it is too large');
    const value: unknown = JSON.parse(text.replace(/^\uFEFF/, ''));
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('it is no list of names');
    for (const [key, is] of Object.entries(value)) {
      const of: Record<string, unknown> = is && typeof is === 'object' ? { ...is } : { name: is }, name = word(of.name), repo = word(of.repo);
      if (name || repo) names.set(nameKey(key), { ...(name ? { name } : {}), ...(repo ? { repo } : {}) });
    }
  } catch (e) { console.warn(`${file} is not used: ${e instanceof SyntaxError ? 'it is no JSON' : (e as Error).message}`); }
  // (From then on the project has that name, and its repository is looked up by it.)
  for (const { name, repo } of [...names.values()]) if (name && repo && !names.has(nameKey(name))) names.set(nameKey(name), { repo });
  return names;
}
/** A project by its folder: what it is called there, or the name of the folder with spaces in it. */
export const calledAs = (folder: string) => projectNames().get(nameKey(folder))?.name ?? folder.replaceAll('-', ' ');
