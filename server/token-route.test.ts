// A GitHub token, like every other setting that can change an account or a key, is taken from this computer only. The
// real server over https, as a headset reaches it: asked at this computer's network address, it sees another address
// than loopback. GitHub is played here.
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { request } from 'node:https';
import { createServer } from 'node:net';
import { networkInterfaces, tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const freePort = () => new Promise<number>((ok, no) => { const s = createServer(); s.once('error', no); s.listen(0, () => { const { port } = s.address() as { port: number }; s.close(() => ok(port)); }); });
const lan = Object.values(networkInterfaces()).flat().find((a) => a?.family === 'IPv4' && !a.internal)?.address;
const openssl = (process.env.PATH ?? '').split(delimiter).map((dir) => join(dir, 'openssl')).find((file) => existsSync(file));
const skip = !lan ? 'no network address' : !openssl ? 'no openssl' : false;

test('a GitHub token is saved from this computer, and from no other device', { skip, timeout: 60_000 }, async (ctx) => {
  const root = mkdtempSync(join(tmpdir(), 'ow-token-')), home = join(root, 'ow'), bin = join(root, 'bin'), asked = join(root, 'asked');
  let proc: ChildProcess | null = null;
  ctx.after(() => { if (proc?.exitCode === null) proc.kill('SIGKILL'); rmSync(root, { recursive: true, force: true, maxRetries: 5 }); });
  mkdirSync(home);
  // The certificate needs openssl. No other program of this computer is found.
  mkdirSync(bin);
  symlinkSync(openssl!, join(bin, 'openssl'));
  const saved = { keys: { anthropic: 'kept' }, compat: { baseUrl: 'http://kept', model: 'kept' } };
  writeFileSync(join(home, 'config.json'), JSON.stringify(saved));
  writeFileSync(join(root, 'github.mjs'), `import { appendFileSync } from 'node:fs';
globalThis.fetch = async (url, init) => {
  appendFileSync(${JSON.stringify(asked)}, JSON.stringify(init?.headers ?? {}) + '\\n');
  return new URL(url).pathname === '/user' ? Response.json({ login: 'sam', name: 'Sam', avatar_url: null }) : new Response('', { status: 404 });
};`);
  const [port, httpsPort] = [await freePort(), await freePort()];
  const env: NodeJS.ProcessEnv = { PATH: bin, HOME: root, USERPROFILE: root, OPENWORLD_HOME: home, OPENWORLD_LOCAL_SESSIONS: '0', OPENWORLD_LOCALIDE_DB: join(root, 'none.sqlite'), OPENWORLD_GITHUB_CLIENT_ID: 'played', OPENWORLD_HTTPS: '1', PORT: String(port), HTTPS_PORT: String(httpsPort) };
  proc = spawn(process.execPath, ['--import', 'tsx', '--import', pathToFileURL(join(root, 'github.mjs')).href, join(ROOT, 'server', 'index.ts')], { cwd: ROOT, env, stdio: 'ignore' });
  for (let i = 0; !(await fetch(`http://127.0.0.1:${port}/api/me`).then((r) => r.ok, () => false)); i++) { assert.ok(proc.exitCode === null && i < 300, 'the server did not start'); await wait(100); }

  const config = () => JSON.parse(readFileSync(join(home, 'config.json'), 'utf8'));
  const cookie = `ow_key=${readFileSync(join(home, 'certs', 'access-key'), 'utf8').trim()}`;
  /** As a paired headset: over the network, with the access key it was given. */
  const headset = (method: string, path: string, body?: unknown) => new Promise<{ status: number; error?: string; canConnect?: boolean }>((ok, no) => {
    const req = request({ host: lan, port: httpsPort, path, method, rejectUnauthorized: false, headers: { cookie, 'content-type': 'application/json', origin: `https://${lan}:${httpsPort}` } }, (res) => {
      let text = '';
      res.on('data', (d) => { text += d; });
      res.on('end', () => ok({ status: res.statusCode!, ...(text ? JSON.parse(text) : {}) }));
    });
    req.once('error', no);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });

  const me = await headset('GET', '/api/me');
  assert.deepEqual([me.status, me.canConnect], [200, false], 'a paired headset is let in, and the page there does not offer to connect GitHub');
  assert.equal((await (await fetch(`http://127.0.0.1:${port}/api/me`)).json() as { canConnect: boolean }).canConnect, true);
  const before = existsSync(asked) ? readFileSync(asked, 'utf8') : '';
  // Refused before the token is looked at, or sent anywhere.
  for (const body of [{ token: 'ghp_hunter2' }, {}]) assert.deepEqual(await headset('POST', '/api/token', body), { status: 403, error: 'Connect GitHub on the computer running OpenWorld' });
  assert.equal(existsSync(asked) ? readFileSync(asked, 'utf8') : '', before);
  assert.deepEqual(config(), saved);

  // The rest of what holds an account, a key or a setting is refused too.
  for (const [method, path] of [
    ['POST', '/api/github/login'], ['POST', '/api/github/login/poll'], ['DELETE', '/api/providers/claude/key'], ['DELETE', '/api/providers/compat'],
    ['POST', '/api/settings/hide-private'], ['POST', '/api/settings/showcase'], ['POST', '/api/team/host'], ['POST', '/api/team/join'],
    ['POST', '/api/team/leave'], ['POST', '/api/team/settings'], ['PUT', '/api/local/chair'], ['POST', '/api/local/projects'],
  ]) {
    const { status, error } = await headset(method, path, method === 'DELETE' ? undefined : {});
    assert.deepEqual([path, status, /on the computer running OpenWorld/.test(error ?? '')], [path, 403, true]);
  }
  // And so is what looks into your work, or acts on it: the operator, Operations, your sessions and folders.
  for (const [method, path] of [
    ['GET', '/api/bot'], ['POST', '/api/bot'], ['POST', '/api/bot/answer'], ['POST', '/api/bot/press'], ['POST', '/api/bot/stop'], ['DELETE', '/api/bot'],
    ['GET', '/api/studio'], ['POST', '/api/studio/open'], ['POST', '/api/work/show'], ['POST', '/api/work/again'], ['POST', '/api/work/copy'],
    ['GET', '/api/connections'], ['GET', '/api/local/folders'], ['DELETE', '/api/local/projects/one'], ['PATCH', '/api/local/projects/one'],
  ]) {
    const { status, error } = await headset(method, path, method === 'GET' || method === 'DELETE' ? undefined : {});
    assert.deepEqual([method, path, status, /on the computer (that runs|running) OpenWorld/.test(error ?? '')], [method, path, 403, true]);
  }
  assert.deepEqual(config(), saved);

  // On this computer it works as before.
  const here = await fetch(`http://127.0.0.1:${port}/api/token`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: 'ghp_mine' }) });
  assert.deepEqual([here.status, (await here.json() as { login: string }).login, config().token], [200, 'sam', 'ghp_mine']);
});
