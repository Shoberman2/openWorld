import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import WebSocket from 'ws';
import type { Express, Request, Response } from 'express';
import { hidingPrivate } from './github.ts';
import { loopback } from './guard.ts';
import { openSshcodeStore, readSshcodeActivity, readSshcodeEnvironment, sshcodeCatalog, sshcodeStore, sshcodeThreadUrl, sshcodeTranscript, searchSshcodeThreads } from './sshcode.ts';

const exec = promisify(execFile);
type Credentials = { token: string; sessionId: string; expiresAt: string };
type WireResult = { _tag: string; requestId?: string; exit?: { _tag: string; value?: unknown } };
type Pending = { resolve(value: unknown): void; reject(error: Error): void; timer: ReturnType<typeof setTimeout> };

function cliLocation() {
  const installed = join(homedir(), '.sshcode', 'bin', 'sshcode');
  return process.env.OPENWORLD_SSHCODE_CLI || (existsSync(installed) ? installed : 'sshcode');
}

function stateDir() { return dirname(sshcodeStore()); }
function baseDir() { return dirname(stateDir()); }

async function serverAddress() {
  const state = JSON.parse(readFileSync(join(stateDir(), 'server-runtime.json'), 'utf8')) as { port?: number };
  if (!Number.isInteger(state.port) || state.port! < 1 || state.port! > 65535) throw new Error('SSHCode is offline. Start SSHCode and try again.');
  const origin = `http://127.0.0.1:${state.port}`;
  const response = await fetch(`${origin}/.well-known/t3/environment`, { redirect: 'error', signal: AbortSignal.timeout(2500) });
  if (!response.ok) throw new Error('SSHCode is offline. Start SSHCode and try again.');
  const descriptor = await response.json() as { environmentId: string; orchestrationProtocolVersion: number };
  if (descriptor.environmentId !== readSshcodeEnvironment() || !Number.isInteger(descriptor.orchestrationProtocolVersion)) {
    throw new Error('The running SSHCode server does not match this city’s workspace.');
  }
  return `ws://127.0.0.1:${state.port}/ws?orchestrationProtocol=${descriptor.orchestrationProtocolVersion}`;
}

export class SshcodeControl {
  private grants: Credentials | null = null;
  private socket: WebSocket | null = null;
  private connecting: Promise<WebSocket> | null = null;
  private pending = new Map<string, Pending>();

  private async getSocket() {
    if (this.socket?.readyState === WebSocket.OPEN) {
      if (this.pending.size || (this.grants && Date.parse(this.grants.expiresAt) > Date.now() + 10_000)) return this.socket;
      this.socket.terminate();
      this.socket = null;
    }
    this.connecting ??= this.connect().finally(() => { this.connecting = null; });
    return this.connecting;
  }

  private async connect() {
    const url = await serverAddress();
    if (!this.grants || Date.parse(this.grants.expiresAt) <= Date.now() + 10_000) {
      this.grants = null;
      try {
        const result = await exec(cliLocation(), ['auth', 'session', 'issue', '--base-dir', baseDir(), '--ttl', '15m',
          '--scope', 'orchestration:read', '--scope', 'orchestration:operate', '--label', 'OpenWorld City', '--json'],
        { timeout: 6000, maxBuffer: 24_000 });
        const grant = JSON.parse(result.stdout) as Credentials;
        if (typeof grant.token !== 'string' || !grant.sessionId || !Number.isFinite(Date.parse(grant.expiresAt))) throw new Error();
        this.grants = grant;
      } catch {
        throw new Error('OpenWorld could not get local SSHCode access. Open the original thread to continue.');
      }
    }
    const socket = new WebSocket(url, { headers: { Authorization: `Bearer ${this.grants.token}` }, handshakeTimeout: 4500, maxPayload: 8_000_000 });
    socket.on('message', (raw) => {
      try {
        const result = JSON.parse(raw.toString()) as WireResult;
        if (result._tag !== 'Exit' || !result.requestId) return;
        const pending = this.pending.get(result.requestId);
        if (!pending) return;
        this.pending.delete(result.requestId);
        clearTimeout(pending.timer);
        if (result.exit?._tag === 'Success') pending.resolve(result.exit.value);
        else pending.reject(new Error('SSHCode rejected the request. Check the thread for details.'));
      } catch { /* Ignore unrelated transport messages. */ }
    });
    socket.on('close', () => {
      if (this.socket !== socket) return;
      this.socket = null;
      for (const request of this.pending.values()) {
        clearTimeout(request.timer);
        request.reject(new Error('SSHCode disconnected before confirming the action. Check the thread before retrying.'));
      }
      this.pending.clear();
    });
    socket.on('error', () => {});
    await new Promise<void>((resolve, reject) => {
      socket.once('open', resolve);
      socket.once('error', () => {
        this.grants = null;
        reject(new Error('OpenWorld could not connect to SSHCode. Check that SSHCode is running.'));
      });
    });
    this.socket = socket;
    return socket;
  }

  async call(tag: string, payload: Record<string, unknown>) {
    const socket = await this.getSocket();
    const id = randomUUID();
    return new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('SSHCode took too long to confirm the action. Check the thread before retrying.'));
      }, 12_000);
      this.pending.set(id, { resolve, reject, timer });
      socket.send(JSON.stringify({ _tag: 'Request', id, tag, payload, headers: [] }), (error) => {
        if (!error || !this.pending.delete(id)) return;
        clearTimeout(timer);
        reject(new Error('OpenWorld could not send the action to SSHCode.'));
      });
    });
  }

  async close() {
    this.socket?.terminate();
    const grant = this.grants;
    this.grants = null;
    if (!grant) return;
    await exec(cliLocation(), ['auth', 'session', 'revoke', '--base-dir', baseDir(), grant.sessionId],
      { timeout: 3500, maxBuffer: 12_000 }).catch(() => {});
  }
}

async function checkedThread(threadId: string) {
  const db = await openSshcodeStore();
  if (!db) return false;
  try {
    return !!db.prepare('SELECT 1 FROM orchestration_v2_projection_threads WHERE thread_id = ? AND deleted_at IS NULL AND archived_at IS NULL').get(threadId);
  } finally { db.close(); }
}

export function registerCityControl(app: Express, client = new SshcodeControl()) {
  const available = (req: Request, res: Response) => {
    res.set('Cache-Control', 'no-store');
    if (loopback(req.socket.remoteAddress) && !hidingPrivate()) return true;
    res.status(403).json({ error: 'SSHCode controls are available locally with private projects visible.' });
    return false;
  };
  const token = (value: unknown) => typeof value === 'string' && value.length <= 1000 && value.length > 0 ? value : '';
  app.get('/api/city/control', async (req, res) => {
    if (available(req, res)) res.json(await sshcodeCatalog());
  });
  app.get('/api/city/threads', async (req, res) => {
    if (!available(req, res)) return;
    const query = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 160) : '';
    const results = query ? await searchSshcodeThreads(query) : [];
    res.json({ entries: results.slice(0, 30), hasMore: results.length > 30 });
  });
  app.get('/api/city/transcript', async (req, res) => {
    if (!available(req, res)) return;
    const threadId = token(req.query.threadId);
    if (!threadId || !await checkedThread(threadId)) { res.status(404).json({ error: 'That thread is unavailable.' }); return; }
    res.json({ entries: await sshcodeTranscript(threadId) });
  });
  app.post('/api/city/control', async (req, res) => {
    if (!available(req, res)) return;
    const origin = req.get('origin');
    const devProxy = process.env.NODE_ENV !== 'production' && (origin === 'http://localhost:5317' || origin === 'http://127.0.0.1:5317');
    if (origin && origin !== `${req.protocol}://${req.get('host')}` && !devProxy) {
      res.status(403).json({ error: 'Open the city directly to control agents.' }); return;
    }
    if (!req.is('application/json')) { res.status(415).json({ error: 'Send a JSON city action.' }); return; }
    const args = req.body as Record<string, unknown> | null;
    if (!args) { res.status(400).json({ error: 'Choose a city action.' }); return; }
    const commandId = randomUUID();
    const threadId = token(args.threadId);
    const action = args.action;
    const text = typeof args.text === 'string' ? args.text.trim().slice(0, 16_000) : '';
    try {
      if (action === 'launch') {
        const catalog = await sshcodeCatalog();
        const projectId = token(args.projectId);
        const model = catalog.models.find((m) => m.instanceId === args.instanceId && m.model === args.model);
        if (!catalog.projects.some((p) => p.id === projectId) || !model || !text) {
          res.status(400).json({ error: 'Choose a project, a recent model, and a task.' }); return;
        }
        const workspace = args.workspace === 'worktree' ? { type: 'worktree', baseRef: 'HEAD' } : { type: 'root' };
        const result = await client.call('orchestration.launchThread', {
          commandId, projectId, title: text.split('\n')[0].slice(0, 90),
          modelSelection: model, runtimeMode: 'approval-required', interactionMode: 'default',
          workspaceStrategy: workspace, initialMessage: { text, attachments: [] },
        }) as { threadId: string };
        res.json({ threadId: result.threadId, href: sshcodeThreadUrl(readSshcodeEnvironment(), result.threadId) });
        return;
      }
      if (!threadId || !await checkedThread(threadId)) { res.status(404).json({ error: 'That thread is unavailable.' }); return; }
      const base = { commandId, threadId };
      let command: Record<string, unknown>;
      if (action === 'send' && text) {
        command = { ...base, type: 'message.dispatch', messageId: randomUUID(), text, attachments: [],
          deliveryIntent: 'auto', dispatchMode: { type: 'start_immediately' } };
      } else if (action === 'stop') {
        const runId = token(args.runId);
        const activity = await readSshcodeActivity();
        if (!activity?.active.some((r) => r.threadId === threadId && r.controlRunId === runId)) {
          res.status(409).json({ error: 'That run is no longer active.' }); return;
        }
        command = { ...base, type: 'run.interrupt', runId, keepHelpers: true };
      } else if (action === 'delegate' && text) {
        const catalog = await sshcodeCatalog();
        const model = catalog.models.find((m) => m.instanceId === args.instanceId && m.model === args.model);
        if (!model) { res.status(400).json({ error: 'Choose a recent model for the subagent.' }); return; }
        const result = await client.call('orchestration.startSubagent', { ...base, task: text, modelSelection: model }) as { childThreadId: string };
        res.json({ threadId: result.childThreadId, href: sshcodeThreadUrl(readSshcodeEnvironment(), result.childThreadId) });
        return;
      } else if (action === 'approval' && (args.decision === 'accept' || args.decision === 'decline')) {
        const requestId = token(args.requestId);
        const activity = await readSshcodeActivity();
        const item = activity?.inbox.find((i) => i.id === requestId && i.threadId === threadId && i.kind === 'approval');
        if (!item?.decisions?.includes(args.decision)) { res.status(409).json({ error: 'Review this approval in its SSHCode thread.' }); return; }
        command = { ...base, type: 'runtime-request.respond', requestId, decision: args.decision };
      } else if (action === 'answer') {
        const requestId = token(args.requestId);
        const activity = await readSshcodeActivity();
        const item = activity?.inbox.find((i) => i.id === requestId && i.threadId === threadId && i.kind === 'question');
        if (!item?.questions.length || !args.answers || typeof args.answers !== 'object' || Array.isArray(args.answers)) {
          res.status(409).json({ error: 'This question needs to be answered in its SSHCode thread.' }); return;
        }
        const values = args.answers as Record<string, unknown>;
        const answers = Object.fromEntries(item.questions.map((q) => {
          const value = values[q.id];
          return [q.id, typeof value === 'string' ? value.trim().slice(0, 4000) : ''];
        }));
        if (item.questions.some((q) => !answers[q.id] || (!q.freeText && q.choices.length && !q.choices.includes(answers[q.id])))) {
          res.status(400).json({ error: 'Fill in each answer using the available choices.' }); return;
        }
        command = { ...base, type: 'runtime-request.respond', requestId, answers };
      } else {
        res.status(400).json({ error: 'Choose a supported action.' }); return;
      }
      await client.call('orchestration.dispatchCommand', command);
      res.json({ threadId });
    } catch (error) {
      res.status(502).json({ error: error instanceof Error ? error.message : 'The SSHCode action failed.' });
    }
  });
  return client;
}
