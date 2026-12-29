// Which AI apps are on this computer, and the keys that earlier versions saved for them. Nothing uses those keys any more:
// a saved one is shown by its last 4 characters and can be removed, nothing else. (What the bot asks an app is in
// bot-brain.ts, and it goes by what that app is signed in to.)
// Keys are in ~/.openworld/config.json (mode 0600) or the usual env vars, and never go to the browser.
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { Express, Request } from 'express';
import type { AgentProviderId, CompatStatus, ProviderStatus, ProvidersState } from '../../shared/types.ts';
import { readConfig, run, writeConfig, logEvent, type Config } from '../config.ts';
import { loopback } from '../guard.ts';
import { grokHome } from './grok.ts';

type KeySlot = keyof NonNullable<Config['keys']>;
interface App {
  id: AgentProviderId;
  label: string;
  vendor: string;
  bin: string;
  /** null for an app with no vendor key of its own. */
  keySlot: KeySlot | null;
  signedIn(): boolean;
}

const inHome = (...path: string[]) => existsSync(join(homedir(), ...path));
export const APPS: App[] = [
  { id: 'claude', label: 'Claude Code', vendor: 'Anthropic', bin: 'claude', keySlot: 'anthropic',
    // Claude Code keeps its login in ~/.claude.json (oauthAccount) once you've signed in.
    signedIn: () => { try { return readFileSync(join(homedir(), '.claude.json'), 'utf8').includes('"oauthAccount"'); } catch { return false; } } },
  { id: 'codex', label: 'Codex', vendor: 'OpenAI', bin: 'codex', keySlot: 'openai', signedIn: () => existsSync(join(process.env.CODEX_HOME || join(homedir(), '.codex'), 'auth.json')) },
  { id: 'gemini', label: 'Gemini CLI', vendor: 'Google', bin: 'gemini', keySlot: 'gemini', signedIn: () => inHome('.gemini', 'oauth_creds.json') || inHome('.gemini', 'google_accounts.json') },
  { id: 'grok', label: 'Grok Build', vendor: 'xAI', bin: 'grok', keySlot: 'xai', signedIn: () => existsSync(join(grokHome(), 'auth.json')) },
  { id: 'opencode', label: 'OpenCode', vendor: 'Any model', bin: 'opencode', keySlot: null, signedIn: () => existsSync(join(process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share'), 'opencode', 'auth.json')) },
];
export const appById = (id: string) => APPS.find((a) => a.id === id) ?? null;

const ENV_KEYS: Record<KeySlot, string[]> = {
  anthropic: ['ANTHROPIC_API_KEY'],
  openai: ['OPENAI_API_KEY', 'CODEX_API_KEY'],
  gemini: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
  xai: ['XAI_API_KEY'],
};
/** Whether there is a key, and its end. Of a short one (a local server takes anything) the end would be most of it. */
const tell = (key: unknown) => ({ set: !!key, last4: typeof key === 'string' && key.length >= 12 ? key.slice(-4) : null });
/** The key for a vendor, and the saved one by itself: the environment wins, and what is saved can be removed all the same. */
function keyOf(slot: KeySlot | null): Pick<ProviderStatus, 'key' | 'saved'> {
  const env = slot && ENV_KEYS[slot].map((name) => process.env[name]).find(Boolean), kept = slot && readConfig().keys?.[slot];
  return { key: { ...tell(env || kept), fromEnv: !!env }, saved: tell(kept) };
}

/** `<bin> --version`, or null when it isn't on PATH. */
const versionOf = (bin: string) => run(bin, ['--version'], { timeoutMs: 15_000 }).then((out) => out.match(/\d+(\.\d+)+/)?.[0] ?? 'installed', () => null);

// Asking for a version runs the app's command: what it said is kept for a minute.
let detected: { at: number; out: Promise<Map<AgentProviderId, string | null>> } | null = null;
export async function providerStatuses(): Promise<ProviderStatus[]> {
  if (!detected || Date.now() - detected.at > 60_000) detected = { at: Date.now(), out: Promise.all(APPS.map(async (a) => [a.id, await versionOf(a.bin)] as const)).then((all) => new Map(all)) };
  const versions = await detected.out;
  return APPS.map((a) => {
    const version = versions.get(a.id) ?? null;
    return { id: a.id, label: a.label, vendor: a.vendor, installed: !!version, version, signedIn: !!version && a.signedIn(), ...keyOf(a.keySlot) };
  });
}

/** Which server an address is of, and nothing else of it: a name and password, a path and what follows can each have a secret in them. */
function address(url: unknown): string {
  try { const { protocol, origin } = new URL(String(url)); return /^https?:$/.test(protocol) ? origin : ''; } catch { return ''; }
}
/** The server for "any other model": the one in the environment, and the one an earlier version saved. */
function compatStatus(): Pick<ProvidersState, 'compat' | 'savedCompat'> {
  const env = process.env.OPENWORLD_LLM_BASE_URL, saved = readConfig().compat;
  const inEnv: CompatStatus | null = env ? { preset: null, baseUrl: address(env), model: process.env.OPENWORLD_LLM_MODEL || '', key: tell(process.env.OPENWORLD_LLM_API_KEY), fromEnv: true } : null;
  // (Half of one is something saved too.)
  const kept: CompatStatus | null = saved && (saved.baseUrl || saved.key) ? { preset: saved.preset ?? null, baseUrl: address(saved.baseUrl), model: saved.model ?? '', key: tell(saved.key), fromEnv: false } : null;
  return { compat: inEnv ?? kept, savedCompat: kept };
}

export async function providersState(req: Request): Promise<ProvidersState> {
  const providers = await providerStatuses(), here = providers.filter((p) => p.installed).map((p) => p.id), chosen = readConfig().defaultProvider;
  return { providers, defaultProvider: chosen && here.includes(chosen) ? chosen : here[0] ?? null, ...compatStatus(), canEdit: loopback(req.socket.remoteAddress) };
}

// ---------- Routes ----------

export function registerProviders(app: Express, h: (fn: (req: Request, res: any) => Promise<unknown>) => any) {
  const localOnly = (req: Request) => {
    if (!loopback(req.socket.remoteAddress)) throw Object.assign(new Error('Keys can only be removed on the computer running OpenWorld'), { status: 403 });
  };

  app.get('/api/providers', h(async (req) => providersState(req)));

  app.delete('/api/providers/compat', h(async (req) => {
    localOnly(req);
    const cfg = readConfig();
    writeConfig({ compat: undefined, ...(cfg.chat?.provider === 'compat' ? { chat: undefined } : {}) });
    logEvent('provider_compat_removed', {});
    return providersState(req);
  }));

  app.delete('/api/providers/:id/key', h(async (req) => {
    localOnly(req);
    const a = appById(String(req.params.id));
    if (!a) throw Object.assign(new Error('That app is not one of these'), { status: 404 });
    if (!a.keySlot) return providersState(req);
    const keys = { ...readConfig().keys };
    delete keys[a.keySlot];
    writeConfig({ keys });
    logEvent('provider_key_removed', { provider: a.id });
    return providersState(req);
  }));
}
