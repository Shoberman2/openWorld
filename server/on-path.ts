// Whether a command can be typed on this computer.
import { existsSync } from 'node:fs';
import { delimiter, join } from 'node:path';

const seen = new Map<string, { at: number; is: boolean }>();
/** Looked up once a minute. */
export function onPath(bin: string): boolean {
  const old = seen.get(bin);
  if (old && Date.now() - old.at < 60_000) return old.is;
  const ends = process.platform === 'win32' ? ['.exe', '.cmd', '.bat'] : [''], is = (process.env.PATH ?? '').split(delimiter).some((dir) => dir && ends.some((end) => existsSync(join(dir, bin + end))));
  seen.set(bin, { at: Date.now(), is });
  return is;
}
