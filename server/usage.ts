import { execFile, spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, symlink } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { promisify } from 'node:util';
import type { Express } from 'express';
import type { ProviderUsage, UsageReport, UsageWindow } from '../shared/types.ts';

const CACHE_MS = 5 * 60_000;
const TIMEOUT_MS = 8_000;
const HOUR = 60;
const WEEK = 7 * 24 * HOUR;
const MONTH = 30 * 24 * HOUR;
const runFile = promisify(execFile);
const GROK_BILLING_URL = 'https://cli-chat-proxy.grok.com/v1/billing?format=credits';

type Usage = Pick<ProviderUsage, 'plan' | 'windows' | 'note'>;
type Probe = (bin: string, signal: AbortSignal) => Promise<Usage>;

function fields(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {};
}

function iso(value: unknown): string | undefined {
  const millis = typeof value === 'string' ? Date.parse(value) : value;
  return typeof millis === 'number' && Number.isFinite(millis) && Math.abs(millis) <= 8.64e15
    ? new Date(millis).toISOString()
    : undefined;
}

function addWindow(windows: UsageWindow[], label: string, percent: unknown, windowMins?: number, resetsAt?: string) {
  if (typeof percent !== 'number' || !Number.isFinite(percent)) return;
  windows.push({
    label,
    usedPercent: Math.round(Math.min(100, Math.max(0, percent))),
    ...(windowMins === undefined ? {} : { windowMins }),
    ...(resetsAt === undefined ? {} : { resetsAt }),
  });
}

function unavailable(note = 'Not available'): Usage {
  return { windows: [], note };
}

function usage(windows: UsageWindow[], plan?: string): Usage {
  return windows.length ? { windows, ...(plan ? { plan } : {}) } : unavailable();
}

export function parseCodexUsage(payload: unknown): Usage {
  const result = fields(payload);
  const snapshot = fields(fields(result.rateLimitsByLimitId).codex ?? result.rateLimits);
  const planType = typeof snapshot.planType === 'string' ? snapshot.planType : '';
  const plan = planType.replace(/(^|[_-])([a-z])/gi, (_, separator: string, letter: string) =>
    (separator ? ' ' : '') + letter.toUpperCase());
  const primaryMins = planType === 'free' || planType === 'go' ? MONTH : 5 * HOUR;
  const windows: UsageWindow[] = [];
  for (const [value, fallback] of [[snapshot.primary, primaryMins], [snapshot.secondary, WEEK]] as const) {
    const window = fields(value);
    const mins = window.windowDurationMins;
    const windowMins = typeof mins === 'number' && Number.isSafeInteger(mins) && mins > 0 ? mins : fallback;
    const reset = window.resetsAt;
    const resetsAt = typeof reset === 'number' && reset > 0 ? iso(reset * 1000) : undefined;
    const label = windowMins >= 28 * 24 * HOUR ? 'Month'
      : windowMins === WEEK ? 'Week'
      : windowMins % HOUR === 0 ? `${windowMins / HOUR} hours` : `${windowMins} min`;
    addWindow(windows, label, window.usedPercent, windowMins, resetsAt);
  }
  return usage(windows, plan);
}

export function parseClaudeUsage(payload: unknown, subscriptionType?: unknown): Usage {
  const result = fields(payload);
  if (result.rate_limits_available !== true) return unavailable();
  const limits = fields(result.rate_limits);
  const windows: UsageWindow[] = [];
  for (const [key, label, minutes] of [['five_hour', '5 hours', 5 * HOUR], ['seven_day', 'Week', WEEK]] as const) {
    const window = fields(limits[key]);
    addWindow(windows, label, window.utilization, minutes, iso(window.resets_at));
  }
  if (Array.isArray(limits.model_scoped)) {
    for (const value of limits.model_scoped) {
      const window = fields(value);
      const name = typeof window.display_name === 'string' ? window.display_name.trim() : '';
      if (name) addWindow(windows, `${name} week`, window.utilization, WEEK, iso(window.resets_at));
    }
  }
  return usage(windows, typeof subscriptionType === 'string' ? subscriptionType.trim() : undefined);
}

export function parseGrokUsage(payload: unknown): Usage {
  const config = fields(fields(payload).config);
  const period = fields(config.currentPeriod);
  const resetsAt = iso(period.end);
  const start = iso(period.start);
  const actualMins = start && resetsAt ? Math.round((Date.parse(resetsAt) - Date.parse(start)) / 60_000) : 0;
  const windows: UsageWindow[] = [];
  const [label, minutes] = period.type === 'USAGE_PERIOD_TYPE_WEEKLY' ? ['Week', WEEK] as const
    : period.type === 'USAGE_PERIOD_TYPE_MONTHLY' ? ['Month', actualMins > 0 ? actualMins : MONTH] as const
    : ['Usage', undefined] as const;
  addWindow(windows, label, config.creditUsagePercent, minutes, resetsAt);
  return usage(windows);
}

type Send = (message: object) => void;

async function readCli(
  bin: string,
  args: string[],
  setup: (scratch: string) => Promise<NodeJS.ProcessEnv>,
  signal: AbortSignal,
  start: (send: Send) => void,
  read: (message: Record<string, unknown>, send: Send) => Usage | undefined,
): Promise<Usage> {
  // Even prompt-free CLI sessions can write bookkeeping. Keep their login read-only.
  if (process.platform !== 'darwin') return unavailable();
  // Local IDE can set TMPDIR inside the protected home.
  const scratch = await mkdtemp(join('/private/tmp', 'openworld-usage-'));
  try {
    const env = await setup(scratch);
    signal.throwIfAborted();
    const profile = '(version 1) (allow default) (deny file-write*) '
      + '(allow file-write* (subpath (param "SCRATCH")) (literal "/dev/null")) '
      + '(deny file-write* (literal (param "AUTH_FILE")))';
    const sandboxArgs = ['-D', `SCRATCH=${scratch}`, '-D', `AUTH_FILE=${join(scratch, 'auth.json')}`];
    return await new Promise<Usage>((resolve) => {
      const child = spawn('/usr/bin/sandbox-exec', [...sandboxArgs, '-p', profile, bin, ...args], {
        cwd: scratch, env: { ...process.env, TMPDIR: scratch, ...env },
        stdio: ['pipe', 'pipe', 'ignore'], detached: true,
      });
      const lines = createInterface({ input: child.stdout });
      let result = unavailable();
      let stopping = false;
      const stop = () => {
        if (stopping) return;
        stopping = true;
        lines.close();
        // Kill the process group so a helper launched by the CLI cannot outlive the check.
        if (child.pid) {
          try { process.kill(-child.pid, 'SIGKILL'); } catch { /* Already exited. */ }
        }
      };
      const send: Send = (message) => {
        if (!stopping) child.stdin.write(JSON.stringify(message) + '\n');
      };
      child.on('error', stop);
      child.stdin.on('error', stop);
      child.on('exit', stop);
      child.on('close', () => {
        signal.removeEventListener('abort', stop);
        resolve(result);
      });
      signal.addEventListener('abort', stop, { once: true });
      lines.on('line', (line) => {
        if (stopping) return;
        let message: unknown;
        try { message = JSON.parse(line); } catch { return; }
        const parsed = read(fields(message), send);
        if (parsed) {
          result = parsed;
          stop();
        }
      });
      start(send);
    });
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

const readCodex: Probe = (bin, signal) => readCli(bin,
  ['app-server'],
  async (scratch) => {
    // Load only the CLI's saved login. The sandbox protects both the link and its target.
    const home = process.env.CODEX_HOME || join(homedir(), '.codex');
    await symlink(resolve(home, 'auth.json'), join(scratch, 'auth.json'));
    return { CODEX_HOME: scratch, CODEX_SQLITE_HOME: scratch };
  },
  signal,
  (send) => send({ id: 1, method: 'initialize', params: { clientInfo: { name: 'openworld', version: '1.0.0' } } }),
  (message, send) => {
    if (message.id === 1) {
      if (!message.result) return unavailable();
      send({ method: 'initialized' });
      send({ id: 2, method: 'account/read', params: { refreshToken: false } });
    }
    if (message.id === 2) {
      if (message.error) return unavailable();
      const account = fields(fields(message.result).account);
      if (account.type !== 'chatgpt') return unavailable('Sign in to Codex to see usage');
      send({ id: 3, method: 'account/rateLimits/read' });
    }
    if (message.id === 3) return parseCodexUsage(message.result);
  },
);

const readClaude: Probe = (bin, signal) => {
  let plan: unknown;
  const request = (send: Send, id: string, args: object) => send({ type: 'control_request', request_id: id, request: args });
  return readCli(bin,
    [
      '-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--no-session-persistence',
      '--setting-sources', '', '--settings', '{"disableAllHooks":true}', '--strict-mcp-config',
    ],
    async () => ({
      CLAUDE_CODE_ENTRYPOINT: 'sdk-ts', DISABLE_AUTOUPDATER: '1', ENABLE_CLAUDEAI_MCP_SERVERS: 'false',
      CLAUDE_CODE_AUTO_CONNECT_IDE: '0', CLAUDE_CODE_IDE_SKIP_AUTO_INSTALL: '1',
    }),
    signal,
    (send) => request(send, 'init', { subtype: 'initialize' }),
    (message, send) => {
      if (message.type !== 'control_response') return;
      const response = fields(message.response);
      const result = fields(response.response);
      if (response.request_id === 'init') {
        if (response.subtype !== 'success') return unavailable();
        plan = fields(result.account).subscriptionType;
        request(send, 'usage', { subtype: 'get_usage', skip_behaviors: true });
      }
      if (response.request_id === 'usage') return parseClaudeUsage(result, plan);
    },
  );
};

async function readOptional(path: string, signal: AbortSignal): Promise<string> {
  try {
    return await readFile(path, { encoding: 'utf8', signal });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return '';
    throw error;
  }
}

const readGrok: Probe = async (_bin, signal) => {
  const env = process.env;
  // Alternate deployments can select a different account or endpoint.
  if ([
    'XAI_API_KEY', 'GROK_OIDC_ISSUER', 'GROK_OIDC_CLIENT_ID', 'GROK_OAUTH2_ISSUER', 'GROK_OAUTH2_CLIENT_ID',
    'GROK_OAUTH2_PRINCIPAL_TYPE', 'GROK_OAUTH2_PRINCIPAL_ID', 'GROK_AUTH_PROVIDER_COMMAND', 'GROK_LOCAL_AUTH',
    'GROK_CLI_CHAT_PROXY_BASE_URL', 'GROK_MODELS_BASE_URL', 'GROK_CONFIG', 'GROK_CONFIG_PATH',
  ].some((name) => env[name]?.trim())) return unavailable();
  const home = env.GROK_HOME?.trim() || join(homedir(), '.grok');
  const configs = await Promise.all([
    join(home, 'config.toml'), join(home, 'managed_config.toml'), join(home, 'requirements.toml'),
    '/etc/grok/managed_config.toml', '/etc/grok/requirements.toml',
  ].map((path) => readOptional(path, signal)));
  if (configs.some((config) => /^\s*(?:\[\[?\s*)?["']?(?:auth|grok_com_config|endpoints)["']?\s*[.\]=]/m.test(config))) {
    return unavailable();
  }
  const contents = env.GROK_AUTH?.trim() || await readOptional(join(home, 'auth.json'), signal);
  const credentials = fields(JSON.parse(contents || '{}'));
  const credential = fields(credentials['https://auth.x.ai::b1a00492-073a-47ea-816f-4c329264a828'] ?? credentials['https://accounts.x.ai/sign-in']);
  const token = credential.auth_mode !== 'api_key' && typeof credential.key === 'string' && credential.key.trim();
  if (!token) return unavailable('Sign in to Grok to see usage');
  const response = await fetch(GROK_BILLING_URL, {
    headers: { authorization: `Bearer ${token}` }, redirect: 'error', signal,
  });
  if (!response.ok) {
    await response.body?.cancel();
    return unavailable(response.status === 401 ? 'Sign in to Grok to see usage' : undefined);
  }
  return parseGrokUsage(await response.json());
};

async function checkProvider(provider: ProviderUsage['provider'], name: string, probe: Probe): Promise<ProviderUsage | undefined> {
  const entry = { provider, name, checkedAt: new Date().toISOString() };
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  try {
    const { appById } = await import('./providers/index.ts');
    const cli = appById(provider);
    if (!cli) return;
    // Use the app's own command and the same PATH version probe with a cancellable deadline.
    try {
      await runFile(cli.bin, ['--version'], { signal, killSignal: 'SIGKILL' });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw error;
    }
    return { ...entry, ...await probe(cli.bin, signal) };
  } catch {
    return { ...entry, ...unavailable() };
  }
}

function fakeUsage(): UsageReport {
  const now = Date.now();
  const makeProvider = (
    provider: 'claude' | 'codex', name: string, plan: string, session: number, weekly: number,
  ): ProviderUsage => ({
    provider, name, plan, checkedAt: new Date(now).toISOString(),
    windows: [
      { label: '5 hours', usedPercent: session, windowMins: 5 * HOUR, resetsAt: new Date(now + 3 * 3_600_000).toISOString() },
      { label: 'Week', usedPercent: weekly, windowMins: WEEK, resetsAt: new Date(now + 3 * 86_400_000).toISOString() },
    ],
  });
  return { providers: [makeProvider('claude', 'Claude', 'Max', 34, 61), makeProvider('codex', 'Codex', 'Pro', 12, 40)] };
}

export function registerUsage(app: Express) {
  let cache: { report: UsageReport; expiresAt: number } | undefined;
  let inFlight: Promise<UsageReport> | undefined;

  app.get('/api/usage', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (process.env.OPENWORLD_FAKE_CHAT === '1') {
      res.json(fakeUsage());
      return;
    }
    if (!inFlight && req.query.refresh !== '1' && cache && Date.now() < cache.expiresAt) {
      res.json(cache.report);
      return;
    }
    inFlight ??= Promise.all([
      checkProvider('claude', 'Claude', readClaude),
      checkProvider('codex', 'Codex', readCodex),
      checkProvider('grok', 'Grok', readGrok),
    ]).then((results) => {
      const report = { providers: results.filter((provider) => provider !== undefined) };
      cache = { report, expiresAt: Date.now() + CACHE_MS };
      return report;
    }).finally(() => { inFlight = undefined; });
    res.json(await inFlight);
  });
}
