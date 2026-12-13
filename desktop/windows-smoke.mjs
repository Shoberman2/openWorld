// Run only in a disposable Windows CI profile, against the installed executable.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

assert.equal(process.env.GITHUB_ACTIONS, 'true');
const home = mkdtempSync(join(tmpdir(), 'OpenWorld smoke '));
const base = 'http://127.0.0.1:4317';
async function until(label, fn) {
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
    stdio: 'inherit', env: { ...process.env, OPENWORLD_HOME: home, OPENWORLD_FAKE_CHAT: '1' },
  });
  const exited = new Promise(resolve => proc.once('exit', resolve));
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
        return api('/projects', { dir });
      };
      const first = await create('Client A');
      project = await create('Client B');
      assert.notEqual(first.id, project.id);
      thread = await api('/threads', { projectId: project.id, model: 'codex:gpt-test', text: 'Check my project' });
      await until('scripted reply', async () => (await api('/threads/' + thread.id)).status === 'idle');
      console.log('Two distinct projects, scripted turn complete');
      await until('city entry', () => evaluate('!!document.querySelector("#play:enabled") || window.__ow?.overlook?.active'));
      await evaluate('document.querySelector("#play:enabled")?.click()');
      await until('city', () => evaluate('window.__ow?.overlook?.active && !!document.querySelector("[data-act=launch]")'));
      await wait(2400);
      await shot('city');
      await evaluate('document.querySelector("[data-act=launch]").click()');
      await wait(1200);
      await shot('chats');
      console.log('Opened city and chats');
    } else {
      const saved = await api('/threads/' + thread.id);
      assert.equal(saved.projectId, project.id);
      assert.equal(saved.model, 'codex:gpt-test');
      assert.ok(saved.messages.some(m => m.role === 'assistant'));
      console.log('Project, model and messages restored after restart');
    }
    socket.send(JSON.stringify({ id: ++seq, method: 'Page.close' }));
    assert.equal(await Promise.race([exited, wait(15000, "timeout", { ref: false })]), 0);
  } finally {
    socket?.close();
    if (proc.exitCode === null) proc.kill();
  }
}
