// Run only in a disposable Windows CI profile, against the installed executable.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

assert.equal(process.env.GITHUB_ACTIONS, 'true');
const watchdog = setTimeout(() => { console.error('Windows smoke timeout'); process.exit(1); }, 240000);
watchdog.unref();
const home = mkdtempSync(join(tmpdir(), 'OpenWorld smoke '));
// Exercise real discovery and npm command resolution.
// This CLI fixture has no network access requirements or real credentials, and is only ever asked for its version.
const tools = join(home, 'fixture tools');
const fixture = join(tools, 'node_modules', 'local-fixture');
mkdirSync(fixture, { recursive: true });
writeFileSync(join(tools, 'codex.cmd'), String.raw`@"%_prog%" "%dp0%\node_modules\local-fixture\agent.cjs" %*`);
writeFileSync(join(home, 'auth.json'), '{}');
writeFileSync(join(fixture, 'agent.cjs'), `
  if (process.argv.includes('--version')) { console.log('codex 1.0.0'); process.exit(0); }
  require('node:fs').writeFileSync(process.env.OPENWORLD_HOME + '/asked.txt', process.argv.slice(2).join(' '));
  process.exit(2);
`);
// What an earlier version saved: an agent run that asked something, a chat and a schedule that is overdue.
const text = 'Private smoke text';
const session = '8a02819a-4187-49d2-bd92-b18cdad839c7';
const records = {
  'agents.json': [{
    id: 'smoke1', repo: 'Calendar', name: 'Agent Nova', status: 'needs_input', provider: 'codex', sessionId: session,
    startedAt: new Date(Date.now() - 3600000).toISOString(), endedAt: null, task: text, question: text, filesChanged: [],
  }],
  'schedules.json': [{ id: 's1', repo: 'Calendar', task: text, cadence: 'daily', hour: 3, enabled: true, nextRunAt: '2026-01-01T00:00:00.000Z', createdAt: '2026-01-01T00:00:00.000Z' }],
  'chat/threads/t1.json': { id: 't1', projectId: 'general', title: text, status: 'idle', queue: [], messages: [{ id: 'm1', role: 'user', parts: [{ t: 'text', text }] }] },
};
mkdirSync(join(home, 'chat', 'threads'), { recursive: true });
for (const [name, data] of Object.entries(records)) writeFileSync(join(home, name), JSON.stringify(data));
function untouched() {
  for (const [name, data] of Object.entries(records)) assert.equal(readFileSync(join(home, name), 'utf8'), JSON.stringify(data), name);
  assert.throws(() => readFileSync(join(home, 'asked.txt')), { code: 'ENOENT' }, 'the CLI was asked to work');
}
const base = 'http://127.0.0.1:4317';
async function until(label, fn) {
  console.log('Checking', label);
  for (let i = 0; i < 90; i++) {
    const result = await fn();
    if (result) return result;
    await wait(1000);
  }
  throw Error('Timed out waiting for ' + label);
}
async function api(path, body) {
  const res = await fetch(base + '/api' + path, body && {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  if (!res.ok) throw Error(path + ' ' + await res.text());
  return res.json();
}

let project;
/** The saved run is there to go back to, and nothing that was said in it is given out. */
async function saved() {
  const runs = await api('/agents');
  assert.deepEqual(runs.map(r => [r.id, r.status, r.provider, r.sessionId]), [['smoke1', 'needs_input', 'codex', session]]);
  assert.ok(!JSON.stringify([runs, await api('/briefing')]).includes(text));
  const chat = await fetch(base + '/api/chat/threads', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId: 'general', text }) });
  assert.equal(chat.status, 404);
}
for (const pass of [1, 2]) {
  const proc = spawn(process.argv[2], ['--remote-debugging-port=9229', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], {
    stdio: 'inherit', env: { ...process.env, OPENWORLD_HOME: home, CODEX_HOME: home, PATH: tools + ';' + process.env.PATH },
  });
  const exited = new Promise(resolve => proc.once('exit', resolve));
  console.log('Started installed process', proc.pid);
  let socket;
  try {
    const page = await until('installed renderer', async () => {
      const pages = await fetch('http://127.0.0.1:9229/json/list').then(r => r.json()).catch(() => []);
      return pages.find(p => p.type === 'page' && p.url.startsWith('http://localhost:4317/'));
    });
    socket = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((ok, fail) => { socket.onopen = ok; socket.onerror = fail; });
    let seq = 0;
    function call(method, params) {
      const id = ++seq;
      return new Promise((ok, fail) => {
        socket.onmessage = ({ data }) => {
          const msg = JSON.parse(data);
          if (msg.id !== id) return;
          if (msg.error || msg.result.exceptionDetails) fail(Error(data));
          else ok(msg.result);
        };
        socket.send(JSON.stringify({ id, method, params }));
      });
    }
    const evaluate = expression => call('Runtime.evaluate', { expression, returnByValue: true }).then(r => r.result.value);
    const shot = async name => {
      const { data } = await call('Page.captureScreenshot', { format: 'jpeg', quality: 85 });
      writeFileSync('desktop/release/' + name + '.jpg', Buffer.from(data, 'base64'));
    };
    console.log('Installed app launched', pass);
    if (pass === 1) {
      const create = async parent => {
        const dir = join(home, parent, 'Same Name');
        mkdirSync(dir, { recursive: true });
        return api('/local/projects', { dir: `"${dir}"` });
      };
      const first = await create('Client A');
      project = await create('Client B');
      assert.notEqual(first.id, project.id);
      const codex = (await api('/providers')).providers.find(p => p.id === 'codex');
      assert.deepEqual([codex.installed, codex.version, codex.signedIn], [true, '1.0.0', true]);
      await saved();
      console.log('Two distinct projects, app found, saved run listed');
      // The hosted runner renders WebGL on its CPU.
      await call('Emulation.setDeviceMetricsOverride', { width: 960, height: 640, deviceScaleFactor: 1, mobile: false });
      await until('city entry', () => evaluate('!!document.querySelector("#play:enabled") || window.__ow?.overlook?.active'));
      await evaluate('document.querySelector("#play:enabled")?.click()');
      await wait(2500);
      console.log(await evaluate('JSON.stringify([location.href, !!window.__ow, !!window.__ow?.overlook?.active, document.body.innerText.slice(0, 260)])'));
      await until('city', () => evaluate('window.__ow?.overlook?.active && !!window.__ow.work'));
      await wait(2400);
      await until('local building', () => evaluate(`window.__ow.offices.site(${JSON.stringify(project.id)})?.repo.name === ${JSON.stringify(project.name)}`));
      console.log('Verified building', project.name);
      await shot('city');
      await until('saved run in city', () => evaluate(`window.__ow.items().some(r => r.native === 'smoke1' && r.project === 'Calendar' && r.standing === 'ask')`));
      await evaluate("window.__ow.work.show('projects')");
      await until('project list', () => evaluate(`window.__ow.work.at === 'projects' && window.__ow.work.el.innerText.includes(${JSON.stringify(project.name)})`));
      assert.ok(await evaluate(`!document.body.innerText.includes(${JSON.stringify(text)}) && !JSON.stringify(window.__ow.items()).includes(${JSON.stringify(text)})`));
      await shot('projects');
      console.log('Opened city and projects, saved question remains private');
    } else {
      const { projects } = await api('/local/projects');
      const again = projects.find(p => p.id === project.id);
      assert.deepEqual([projects.length, again?.name, again?.dir], [3, project.name, project.dir]);
      await saved();
      console.log('Projects and saved run restored after restart');
    }
    untouched();
    socket.send(JSON.stringify({ id: ++seq, method: 'Page.close' }));
    assert.equal(await Promise.race([exited, wait(15000, "timeout", { ref: false })]), 0);
  } finally {
    socket?.close();
    if (proc.exitCode === null) proc.kill();
  }
}
