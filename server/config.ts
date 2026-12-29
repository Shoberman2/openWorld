import { mkdirSync, readFileSync, writeFileSync, existsSync, appendFileSync, chmodSync, readdirSync, readlinkSync, realpathSync, renameSync, rmSync, statSync } from 'node:fs';
import { commandLine } from './windows.ts';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { execFile } from 'node:child_process';

export const HOME = process.env.OPENWORLD_HOME || join(homedir(), '.openworld');
export const PATHS = {
  home: HOME,
  config: join(HOME, 'config.json'),
  cache: join(HOME, 'cache'),
  logos: join(HOME, 'cache', 'logos'),
  workspaces: join(HOME, 'workspaces'),
  boardroom: join(HOME, 'boardroom'),
  events: join(HOME, 'events.jsonl'),
  agents: join(HOME, 'agents.json'),
};

// Private to you: it holds what earlier versions saved (agent runs, chats) and, in config.json, keys.
// (A command that only looks leaves nothing behind: sessions-env.ts.)
if (process.env.OPENWORLD_ONLY_LOOKS !== '1') {
  mkdirSync(PATHS.home, { recursive: true, mode: 0o700 });
  for (const dir of [PATHS.cache, PATHS.logos, PATHS.workspaces, PATHS.boardroom]) mkdirSync(dir, { recursive: true });
  clearLeft(PATHS.home, (name) => /\.(json|unread)\.\d+\.new$/.test(name));
  // (A config.json that is a link is saved beside what it leads to, whatever that is called.)
  try { const at = realpathSync(PATHS.config), name = basename(at); clearLeft(dirname(at), (one) => one.startsWith(`${name}.`) && /^\d+\.new$/.test(one.slice(name.length + 1))); } catch { /* There is none yet. */ }
}
/** Takes away what is left of a file when the program was stopped while it saved it (`writeWhole`). Whatever is in the way of that is no reason not to start. */
function clearLeft(dir: string, ours: (name: string) => boolean) {
  let names: string[] = [];
  try { names = readdirSync(dir); } catch { /* It may not be listed. */ }
  for (const name of names) if (ours(name)) try { const left = join(dir, name); if (Date.now() - statSync(left).mtimeMs > 60_000) rmSync(left); } catch { /* It is gone already. */ }
}

export interface Config {
  token?: string;
  /** The user's own API keys, by vendor. Only ever read on the server. */
  keys?: { anthropic?: string; openai?: string; gemini?: string; xai?: string };
  defaultProvider?: 'claude' | 'codex' | 'gemini' | 'grok' | 'opencode';
  chat?: { provider?: 'anthropic' | 'claude-cli' | 'codex-cli' | 'openai' | 'gemini' | 'xai' | 'grok-cli' | 'compat'; model?: string };
  /** Leave private repos out of the world (for streaming and recording). */
  hidePrivate?: boolean;
  /** Show famous open-source projects next to your own repos (they always show when GitHub isn't connected). */
  showShowcase?: boolean;
  /** Any OpenAI-compatible chat endpoint (OpenRouter, Ollama, LM Studio, Groq…). The key is optional for local servers. */
  compat?: { preset?: string; baseUrl: string; key?: string; model: string };
  /** Teammates: the relay to connect to and the team code (a secret), who you are there, and what you share. */
  team?: {
    relay?: string; code?: string; uid?: string; name?: string;
    /** This computer runs the relay, on `port`. */
    host?: boolean; port?: number;
    shareLocation?: boolean; shareWork?: boolean; sharePrivate?: boolean;
  };
}

export function readConfig(): Config {
  try {
    return JSON.parse(readFileSync(PATHS.config, 'utf8'));
  } catch {
    return {};
  }
}

/**
 * Writes a file so that it is always whole, the old one or the new one: also when the program is stopped in the middle of it, or somebody
 * reads it right then. It goes where a link leads to, and stays as private as it was (`mode`: as private as this). `safe`: also when the power
 * goes. (The disk has to have it first, which can take a moment.)
 */
export function writeWhole(path: string, text: string, { mode, safe = false }: { mode?: number; safe?: boolean } = {}) {
  let at = path;
  try { at = realpathSync(path); mode ??= statSync(at).mode & 0o777; } catch {
    // A new one: where the link leads to, or right here.
    try { at = resolve(realpathSync(dirname(path)), readlinkSync(path)); } catch { /* It is no link. */ }
  }
  const next = `${at}.${process.pid}.new`, bits = mode === undefined ? {} : { mode };
  try {
    writeFileSync(next, text, { ...bits, flush: safe });
    if (mode !== undefined) chmodSync(next, mode);
    renameSync(next, at);
  } catch (e) {
    try { rmSync(next, { force: true }); } catch { /* It could not even be made. */ }
    // Only where nothing can be put in its place (another program has it open, or the folder is not ours) it is written over. Else the old one stays.
    if (!['EPERM', 'EACCES', 'EBUSY', 'ENAMETOOLONG'].includes((e as NodeJS.ErrnoException).code ?? '')) throw e;
    // (Private first, and then what is private.)
    const close = () => { if (mode !== undefined) chmodSync(at, mode); };
    try { close(); } catch { /* It is not there yet, or not ours. */ }
    writeFileSync(at, text, bits);
    close();
  }
}
/** It holds tokens and keys: only for you, and never gone. */
const OURS = { mode: 0o600, safe: true };

export function writeConfig(patch: Partial<Config>) {
  let now: Config = {}, text = '';
  try { text = readFileSync(PATHS.config, 'utf8'); } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; }
  if (text.trim()) try { now = JSON.parse(text); } catch {
    // Somebody made a mistake in it by hand. Written over, all that is in it would be gone: so it is kept beside it.
    const beside = `${PATHS.config}.${new Date().toISOString().slice(0, 19).replaceAll(':', '-')}.unread`;
    writeWhole(beside, text, OURS);
    console.warn(`${PATHS.config} has a mistake in it, so it was not used. What was in it is in ${beside}`);
  }
  writeWhole(PATHS.config, JSON.stringify({ ...now, ...patch }, null, 2), OURS);
}

export function readJson<T>(path: string, fallback: T): T {
  try {
    return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : fallback;
  } catch {
    return fallback;
  }
}

export function writeJson(path: string, data: unknown) {
  writeWhole(path, JSON.stringify(data, null, 2));
}

export function logEvent(name: string, props: Record<string, unknown> = {}) {
  appendFileSync(PATHS.events, JSON.stringify({ ts: new Date().toISOString(), name, props }) + '\n');
}

/** Run a command and resolve with stdout (rejects with stderr on non-zero exit). */
export function run(
  cmd: string,
  args: string[],
  opts: { cwd?: string; timeoutMs?: number; input?: string } = {},
): Promise<string> {
  return new Promise((resolve, reject) => {
    const line = commandLine(cmd, args);
    const child = execFile(
      line.bin,
      line.args,
      { windowsHide: true, cwd: opts.cwd, timeout: opts.timeoutMs ?? 60_000, maxBuffer: 64 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) reject(new Error((stderr || err.message).toString().trim()));
        else resolve(stdout.toString());
      },
    );
    if (opts.input != null) {
      child.stdin?.end(opts.input);
    }
  });
}

let claudeAvailable: boolean | null = null;
export async function hasClaude(): Promise<boolean> {
  if (claudeAvailable != null) return claudeAvailable;
  try {
    await run('claude', ['--version'], { timeoutMs: 15_000 });
    claudeAvailable = true;
  } catch {
    claudeAvailable = false;
  }
  return claudeAvailable;
}
