// What an earlier version saved for its AI is told apart from what is in the environment, and can be removed from this
// computer either way. The environment is never changed.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import express from 'express';
import type { ProvidersState } from '../shared/types.ts';

test('a saved key or server can be removed also while the environment has one', async (ctx) => {
  const home = mkdtempSync(join(tmpdir(), 'ow-keys-')), before = { ...process.env }, file = join(home, 'config.json');
  // (No PATH: no AI app is looked at.)
  Object.assign(process.env, { HOME: home, USERPROFILE: home, OPENWORLD_HOME: home, PATH: join(home, 'none') });
  for (const name of ['ANTHROPIC_API_KEY', 'CLAUDE_API_KEY', 'OPENAI_API_KEY', 'CODEX_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_API_KEY', 'XAI_API_KEY', 'OPENWORLD_LLM_BASE_URL', 'OPENWORLD_LLM_API_KEY', 'OPENWORLD_LLM_MODEL']) delete process.env[name];
  mkdirSync(home, { recursive: true });
  const config = { githubToken: 'gh-hunter2-token', keys: { anthropic: 'sk-hunter2-saved-1234', openai: 'sk-hunter2-other-4321', gemini: 'short' }, compat: { preset: 'custom', baseUrl: 'https://sam:hunter2@saved.example:8443/hunter2-path/v1?key=hunter2#hunter2', model: 'mine', key: 'cf-hunter2-saved-5678' }, chat: { provider: 'compat' }, later: { kept: true } };
  writeFileSync(file, JSON.stringify(config));
  const { registerProviders } = await import('./providers/index.ts'), app = express();
  registerProviders(app, (fn) => (req: express.Request, res: express.Response) => { fn(req, res).then((out) => res.json(out), (e) => res.status(e.status ?? 500).json({ error: e.message })); });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((ok) => { server.once('listening', ok); });
  ctx.after(() => { server.close(); server.closeAllConnections(); process.env = before; rmSync(home, { recursive: true, force: true }); });
  const ask = async (method: string, path = ''): Promise<ProvidersState> => {
    const text = await (await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/providers${path}`, { method })).text();
    assert.doesNotMatch(text, /hunter2/);
    return JSON.parse(text);
  };
  const claude = (s: ProvidersState) => { const { key, saved } = s.providers.find((p) => p.id === 'claude')!; return { key, saved }; };
  const disk = () => JSON.parse(readFileSync(file, 'utf8')), none = { set: false, last4: null };
  const events = () => { try { return readFileSync(join(home, 'events.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l).name); } catch { return []; } };
  const keptServer = { preset: 'custom', baseUrl: 'https://saved.example:8443', model: 'mine', key: { set: true, last4: '5678' }, fromEnv: false };

  // Saved alone.
  let now = await ask('GET');
  assert.deepEqual(claude(now), { key: { set: true, last4: '1234', fromEnv: false }, saved: { set: true, last4: '1234' } });
  assert.deepEqual([now.compat, now.savedCompat], [keptServer, keptServer]);
  // Of a short one its end is most of it.
  assert.deepEqual(now.providers.find((p) => p.id === 'gemini')!.saved, { set: true, last4: null });
  // The environment has one of each too.
  const env = { ANTHROPIC_API_KEY: 'sk-hunter2-env-9999', OPENWORLD_LLM_BASE_URL: 'https://hunter2@env.example/hunter2-env/v2', OPENWORLD_LLM_API_KEY: 'cf-hunter2-env-8888', OPENWORLD_LLM_MODEL: 'theirs' };
  Object.assign(process.env, env);
  const inEnv = { preset: null, baseUrl: 'https://env.example', model: 'theirs', key: { set: true, last4: '8888' }, fromEnv: true };
  now = await ask('GET');
  assert.deepEqual(claude(now), { key: { set: true, last4: '9999', fromEnv: true }, saved: { set: true, last4: '1234' } });
  assert.deepEqual([now.compat, now.savedCompat], [inEnv, keptServer]);
  assert.deepEqual([disk(), events()], [config, []], 'looking changes nothing');
  // Removed: from the file alone, and only that one.
  now = await ask('DELETE', '/claude/key');
  assert.deepEqual(claude(now), { key: { set: true, last4: '9999', fromEnv: true }, saved: none });
  const { anthropic: _gone, ...keys } = config.keys;
  assert.deepEqual(disk(), { ...config, keys });
  now = await ask('DELETE', '/compat');
  assert.deepEqual([now.compat, now.savedCompat], [inEnv, null]);
  const { compat: _server, chat: _chat, ...rest } = config;
  assert.deepEqual(disk(), { ...rest, keys });
  for (const [name, value] of Object.entries(env)) assert.equal(process.env[name], value, name);
  assert.deepEqual(events(), ['provider_key_removed', 'provider_compat_removed']);
  // An address that is not one of a web server is not told at all, only that there is one.
  for (const odd of ['ftp://hunter2.example/x', 'data:text/plain,hunter2', 'hunter2', 'blob:https://hunter2.example/x']) {
    process.env.OPENWORLD_LLM_BASE_URL = odd;
    const { compat } = await ask('GET');
    assert.deepEqual([compat?.baseUrl, compat?.fromEnv], ['', true], odd);
  }
  // Without the environment there is nothing left of either.
  for (const name of Object.keys(env)) delete process.env[name];
  now = await ask('GET');
  assert.deepEqual([claude(now), now.compat, now.savedCompat], [{ key: { ...none, fromEnv: false }, saved: none }, null, null]);
});
