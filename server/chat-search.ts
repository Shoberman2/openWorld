import { lstat, readdir, realpath } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { ChatSearchHit, ChatThread } from '../shared/types.ts';

type ProjectFile = { path: string; mtimeMs: number };

export function rankProjectFiles(files: readonly ProjectFile[], query: string): string[] {
  const needle = query.toLowerCase();
  const rank = (path: string) => {
    const name = basename(path).toLowerCase();
    if (name.startsWith(needle)) return 0;
    if (name.includes(needle)) return 1;
    if (path.toLowerCase().includes(needle)) return 2;
    return 3;
  };
  return files.map((file) => ({ file, rank: rank(file.path) }))
    .filter((entry) => entry.rank < 3)
    .sort((a, b) => a.rank - b.rank || b.file.mtimeMs - a.file.mtimeMs || a.file.path.localeCompare(b.file.path))
    .slice(0, 20)
    .map(({ file }) => file.path);
}

const skipped = new Set(['node_modules', 'dist', 'build', 'target', 'venv', '__pycache__', 'Pods', 'DerivedData']);
const cache = new Map<string, { dir: string; expires: number; listing: Promise<ProjectFile[]> }>();

function walkProject(dir: string): Promise<ProjectFile[]> {
  const started = performance.now();
  const files: ProjectFile[] = [];
  let visited = 0;
  const withinBudget = () => visited < 8000 && performance.now() - started < 1500;

  async function visit(root: string, folder: string, depth: number) {
    const absolute = join(root, folder);
    // Check each directory again before opening it, including all its parents within the project.
    if (await realpath(absolute).catch(() => null) !== absolute || !withinBudget()) return;
    const entries = await readdir(absolute, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (!withinBudget()) break;
      if (entry.isSymbolicLink()) continue;
      const path = folder ? `${folder}/${entry.name}` : entry.name;
      if (entry.isDirectory() && depth < 6 && !entry.name.startsWith('.') && !skipped.has(entry.name)) {
        await visit(root, path, depth + 1);
      } else if (entry.isFile()) {
        visited++;
        const stats = await lstat(join(root, path)).catch(() => null);
        if (stats?.isFile() && performance.now() - started < 1500) files.push({ path, mtimeMs: stats.mtimeMs });
      }
    }
  }

  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(files.slice()), 1500);
    void (async () => {
      if (!(await lstat(dir).catch(() => null))?.isDirectory() || !withinBudget()) return;
      const root = await realpath(dir).catch(() => null);
      if (root && withinBudget()) await visit(root, '', 0);
    })().finally(() => {
      clearTimeout(timer);
      resolve(files);
    });
  });
}

export async function projectFiles(id: string, dir: string | null, query: string): Promise<string[]> {
  if (!dir) return [];
  const now = Date.now();
  for (const [key, entry] of cache) if (entry.expires <= now) cache.delete(key);
  let entry = cache.get(id);
  if (entry?.dir !== dir) {
    const fresh = { dir, expires: Infinity, listing: walkProject(dir) };
    cache.set(id, fresh);
    entry = fresh;
    void fresh.listing.then(() => { fresh.expires = Date.now() + 30_000; });
  }
  return rankProjectFiles(await entry.listing, query);
}

type SearchThread = Pick<ChatThread, 'id' | 'title' | 'updatedAt' | 'messages'>;

function snippetAround(text: string, index: number, length: number): string {
  const width = 140;
  const start = Math.max(0, Math.min(index - Math.max(0, Math.floor((width - length) / 2)), text.length - width));
  return text.slice(start, start + width).trim();
}

export function searchChats(threads: Iterable<SearchThread>, query: string): ChatSearchHit[] {
  const needle = query.trim();
  if (needle.length < 2) return [];
  const pattern = new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'iu');
  const list = [...threads];
  const hits: ChatSearchHit[] = list.filter((thread) => pattern.test(thread.title))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 30)
    .map(({ id, title }) => ({ threadId: id, title }));

  // Messages are appended in time order. Keep one cursor per thread so the scan budget covers the newest messages.
  const pending = list.filter((thread) => thread.messages.length)
    .map((thread) => ({ thread, index: thread.messages.length - 1 }));
  const time = ({ thread, index }: typeof pending[number]) => thread.messages[index].ts;
  pending.sort((a, b) => time(a) - time(b));
  for (let scanned = 0; scanned < 4000 && hits.length < 30 && pending.length; scanned++) {
    const cursor = pending.pop()!;
    const { thread } = cursor;
    const message = thread.messages[cursor.index--];
    for (const part of message.parts) {
      if (part.t !== 'text') continue;
      const match = pattern.exec(part.text);
      if (!match) continue;
      // Replace whitespace individually to preserve the match offset in the one-line snippet.
      const text = part.text.replace(/\s/g, ' ');
      hits.push({
        threadId: thread.id, title: thread.title, messageId: message.id, role: message.role,
        snippet: snippetAround(text, match.index, match[0].length),
      });
      break;
    }
    if (cursor.index < 0) continue;
    let lo = 0, hi = pending.length;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (time(pending[mid]) <= time(cursor)) lo = mid + 1;
      else hi = mid;
    }
    pending.splice(lo, 0, cursor);
  }
  return hits;
}
