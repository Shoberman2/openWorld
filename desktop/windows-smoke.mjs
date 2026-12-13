// Run only in a disposable Windows CI profile, against the installed executable.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

assert.equal(process.env.GITHUB_ACTIONS, 'true');
const watchdog = setTimeout(() => { console.error('Windows smoke timeout'); process.exit(1); }, 240000);
watchdog.unref();
const home = mkdtempSync(join(tmpdir(), 'OpenWorld smoke '));
// Exercise real discovery, npm command resolution, stdin, streamed output and cwd.
// This CLI fixture has no network access requirements or real credentials.
const tools = join(home, 'fixture tools');
const fixture = join(tools, 'node_modules', 'local-fixture');
mkdirSync(fixture, { recursive: true });
writeFileSync(join(tools, 'codex.cmd'), String.raw`@"%_prog%" "%dp0%\node_modules\local-fixture\agent.cjs" %*`);
writeFileSync(join(home, 'auth.json'), '{}');
writeFileSync(join(home, 'models_cache.json'), JSON.stringify({ models: [{ slug: 'gpt-test' }] }));
writeFileSync(join(fixture, 'agent.cjs'), `
  if (process.argv.includes('--version')) { console.log('codex 1.0.0'); process.exit(0); }
  let input = '';
  process.stdin.on('data', data => { input += data; });
  process.stdin.on('end', () => {
    if (!input.includes('Check my project')) process.exit(2);
    const item = { type: 'agent_message', text: 'Fixture working in ' + process.cwd() };
    console.log(JSON.stringify({ type: 'item.completed', item }));
    console.log(JSON.stringify({ type: 'turn.completed' }));
  });
`);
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
  const res = await fetch(base + '/api/chat' + path, body && {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  if (!res.ok) throw Error(path + ' ' + await res.text());
  return res.json();
}

let thread, project;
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
        return api('/projects', { dir: `"${dir}"` });
      };
      const first = await create('Client A');
      project = await create('Client B');
      assert.notEqual(first.id, project.id);
      thread = await api('/threads', { projectId: project.id, model: 'codex:gpt-test', text: 'Check my project' });
      await until('agent reply', async () => {
        const t = await api('/threads/' + thread.id);
        assert.notEqual(t.status, 'error', JSON.stringify(t.messages));
        return t.status === 'idle';
      });
      console.log('Two distinct projects, scripted turn complete');
      // The hosted runner renders WebGL on its CPU.
      await call('Emulation.setDeviceMetricsOverride', { width: 960, height: 640, deviceScaleFactor: 1, mobile: false });
      await until('city entry', () => evaluate('!!document.querySelector("#play:enabled") || window.__ow?.overlook?.active'));
      await evaluate('document.querySelector("#play:enabled")?.click()');
      await wait(2500);
      console.log(await evaluate('JSON.stringify([location.href, !!window.__ow, !!window.__ow?.overlook?.active, document.body.innerText.slice(0, 260)])'));
      await until('city', () => evaluate('window.__ow?.overlook?.active && !!document.querySelector("[data-act=launch]")'));
      await wait(2400);
      assert.equal(await evaluate(`window.__ow.chatCity.site(${JSON.stringify(project.id)})?.repo.name`), project.name);
      console.log('Verified building', project.name);
      await shot('city');
      console.log('City rendered');
      await evaluate('document.querySelector("[data-act=launch]").click()');
      await wait(1200);
      console.log(await evaluate('document.body.innerText.slice(0, 300)'));
      await shot('chats');
      console.log('Opened city and chats');
    } else {
      const saved = await api('/threads/' + thread.id);
      assert.equal(saved.projectId, project.id);
      assert.equal(saved.model, 'codex:gpt-test');
      assert.ok(saved.messages.some(m => m.role === 'assistant' && m.parts.some(p => p.t === 'text' && p.text.includes(project.dir))), JSON.stringify(saved.messages));
      console.log('Project, model and messages restored after restart');
    }
    socket.send(JSON.stringify({ id: ++seq, method: 'Page.close' }));
    assert.equal(await Promise.race([exited, wait(15000, "timeout", { ref: false })]), 0);
  } finally {
    socket?.close();
    if (proc.exitCode === null) proc.kill();
  }
}
