// OpenWorld only shows work. The real server, on a home folder that an earlier version left full of chats, agent runs,
// schedules and keys: nothing in it changes by starting, using or stopping the server, nothing private in it is given
// out, no way is left to start, answer, stop or delegate anything, and no AI app is asked to work. (Its name is from
// the versions that had chats, and .github/workflows/windows.yml runs it by that name.)
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';
import { WebSocket } from 'ws';
import { newCode, newId, roomKey } from './team/protocol.ts';
import { startRelay } from './team/relay.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SECRET = /hunter2/;
const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

/** Every route that did something to work, or showed what was said in it, in the version before. */
const GONE: [string, string][] = [
  ['GET', '/api/agents/ab12cd/log'], ['GET', '/api/agents/ab12cd/diff'], ['POST', '/api/agents'], ['POST', '/api/agents/ab12cd/answer'], ['POST', '/api/agents/ab12cd/stop'], ['POST', '/api/agents/ab12cd/review'], ['POST', '/api/agents/ab12cd/pr'],
  ['POST', '/api/talk'], ['POST', '/api/boardroom'],
  ['GET', '/api/chat'], ['GET', '/api/chat/search?q=hunter2'], ['GET', '/api/chat/threads/t1'], ['GET', '/api/chat/projects/shop/files'], ['POST', '/api/chat/threads'], ['PATCH', '/api/chat/threads/t1'], ['DELETE', '/api/chat/threads/t1'],
  ['POST', '/api/chat/threads/t1/messages'], ['POST', '/api/chat/threads/t1/stop'], ['DELETE', '/api/chat/threads/t1/queue/q1'], ['PUT', '/api/chat/instructions'],
  ['GET', '/api/city/inbox'], ['GET', '/api/city/control'], ['GET', '/api/city/thread?id=t1'], ['GET', '/api/city/threads'], ['GET', '/api/city/request?id=t1'], ['POST', '/api/city/control'],
  ['GET', '/api/office/thread'], ['POST', '/api/office/message'], ['POST', '/api/office/read'], ['GET', '/api/masters'], ['GET', '/api/masters/Calendar'], ['POST', '/api/masters/Calendar/message'], ['POST', '/api/masters/Calendar/read'],
  ['GET', '/api/schedules'], ['POST', '/api/schedules'], ['PATCH', '/api/schedules/s1'], ['DELETE', '/api/schedules/s1'], ['POST', '/api/schedules/s1/run'],
  ['POST', '/api/projects/Calendar/issues'], ['POST', '/api/projects/Calendar/issues/1/agent'], ['POST', '/api/projects/Calendar/issues/1/close'], ['POST', '/api/projects/Calendar/issues/1/comment'],
  ['POST', '/api/projects/Calendar/prs/1/merge'], ['POST', '/api/projects/Calendar/prs/1/close'], ['POST', '/api/projects/Calendar/prs/1/comment'], ['POST', '/api/projects/Calendar/ci/rerun'],
  ['POST', '/api/providers/claude/key'], ['POST', '/api/providers/default'], ['POST', '/api/providers/chat'], ['POST', '/api/providers/compat'], ['POST', '/api/providers/compat/test'],
  ['GET', '/api/team/chat'], ['POST', '/api/team/chat'],
  ['GET', '/api/studio/work/t1'], ['POST', '/api/studio/answer'], ['POST', '/api/studio/again'],
];

const freePort = () => new Promise<number>((ok, no) => { const s = createServer(); s.once('error', no); s.listen(0, '127.0.0.1', () => { const { port } = s.address() as { port: number }; s.close(() => ok(port)); }); });

/** A home folder as an earlier version left it. */
function oldHome(root: string) {
  const home = join(root, 'ow'), put = (path: string, data: unknown) => { const file = join(home, path); mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data)); };
  const run = (id: string, more: object) => ({ id, repo: 'Calendar', task: 'hunter2 task', name: 'Agent Nova', status: 'done', branch: `agent/${id}`, startedAt: ago(1), endedAt: ago(1), summary: 'hunter2 summary', question: null, provider: 'claude', sessionId: `session-${id}`, filesChanged: ['hunter2.ts'], prUrl: null, review: 'pending', messages: [{ role: 'agent', text: 'hunter2 said', ts: ago(1) }], ...more });
  put('agents.json', [run('ab12cd', { status: 'needs_input', question: 'hunter2 question?', endedAt: null }), run('ef34ab', { status: 'running', endedAt: null, provider: 'codex' }), run('aa11bb', { from: { hunter2: 1 } })]);
  mkdirSync(join(home, 'workspaces', 'Calendar-agents', 'ab12cd'), { recursive: true });
  // Due long ago: the version that ran these started it as soon as it was up.
  put('schedules.json', [{ id: 's1', repo: 'Calendar', task: 'hunter2 task', cadence: 'daily', hour: 3, enabled: true, lastRunAt: null, lastAgentId: null, nextRunAt: ago(2), createdAt: ago(9) }]);
  put('office.json', [{ id: 'm1', from: 'me', text: 'hunter2 message', channel: 'message', ts: ago(1), read: false }]);
  put('masters.json', { Calendar: [{ id: 'm1', repo: 'Calendar', from: 'master', text: 'hunter2 message', ts: ago(1), read: false }] });
  put('boardroom/Calendar.json', [{ id: 'd1', repo: 'Calendar', question: 'Ship it?', messages: [], resolution: null, createdAt: ago(9) }]);
  put('chat/threads/t1.json', { id: 't1', projectId: 'shop', title: 'hunter2 title', status: 'running', queue: [{ id: 'q1', text: 'hunter2 next' }], messages: [{ role: 'user', parts: [{ t: 'text', text: 'hunter2 message' }] }] });
  put('chat/projects.json', [{ id: 'shop', name: 'Shop', dir: join(home, 'workspaces'), instructions: 'hunter2 rule', finishedAt: ago(3) }]);
  put('chat/settings.json', { chairName: 'Atlas', welcomed: true, instructions: 'hunter2 rule', model: 'claude:sonnet' });
  put('briefing.json', { seenAt: ago(3) });
  put('events.jsonl', '{"ts":"2026-12-01T00:00:00.000Z","name":"agent_started","props":{}}\n');
  return { home, put };
}

/** Every file in the folder with what is in it. The log of what is used, and the caches, are written as ever. */
function files(home: string) {
  const out = new Map<string, string>();
  for (const f of (readdirSync(home, { recursive: true }) as string[]).sort()) if (!/^(cache|events\.jsonl)|\.new$/.test(f) && statSync(join(home, f)).isFile()) out.set(f, readFileSync(join(home, f), 'utf8'));
  return out;
}

test('a home folder of an earlier version is shown and left alone', { timeout: 180_000 }, async (ctx) => {
  const root = mkdtempSync(join(tmpdir(), 'ow-viewer-')), { home, put } = oldHome(root), code = newCode(), uid = newId(), live: ChildProcess[] = [];
  const seen: unknown[] = [];
  const relay = await startRelay({ port: 0, host: '127.0.0.1', codes: () => [code] });
  ctx.after(async () => { for (const p of live) if (p.exitCode === null) p.kill('SIGKILL'); await relay.close(); rmSync(root, { recursive: true, force: true, maxRetries: 5 }); });
  put('config.json', { keys: { anthropic: 'sk-ant-hunter2-1234' }, defaultProvider: 'codex', chat: { provider: 'compat', model: 'hunter2' }, compat: { baseUrl: 'http://127.0.0.1:9/v1', key: 'hunter2-5678', model: 'local' }, later: { kept: true },
    team: { relay: `ws://127.0.0.1:${relay.port}`, code, uid, name: 'Sam' } });
  const oldChat = [{ id: 'c1', from: uid, name: 'Sam', text: 'hunter2 message', ts: 1, mine: true }];
  put('team.json', { key: roomKey(code).slice(0, 16), members: [], chat: oldChat, later: 'kept' });

  // The AI apps are stand-ins that write down how they were called, and nothing outside this computer is reached.
  const calls = join(root, 'calls.txt'), bin = join(root, 'bin'), net = join(root, 'net.mjs');
  mkdirSync(bin);
  if (process.platform !== 'win32') for (const app of ['claude', 'codex', 'gemini', 'grok', 'opencode', 'gh', 'git', 'localide']) { writeFileSync(join(bin, app), `#!/bin/sh\necho "${app} $*" >> '${calls}'\necho '1.0.0'\n`); chmodSync(join(bin, app), 0o755); }
  writeFileSync(net, `import { appendFileSync } from 'node:fs';\nglobalThis.fetch = async (url) => { appendFileSync(${JSON.stringify(calls)}, 'fetch ' + url + '\\n'); throw new Error('no network'); };\n`);
  const port = await freePort(), base = `http://127.0.0.1:${port}`;
  const start = async () => {
    const env: NodeJS.ProcessEnv = { ...process.env, HOME: root, USERPROFILE: root, OPENWORLD_HOME: home, OPENWORLD_NO_GITHUB: '1', OPENWORLD_LOCAL_SESSIONS: '0', OPENWORLD_LOCALIDE_DB: join(root, 'none.sqlite'), PORT: String(port), PATH: `${bin}${delimiter}${process.env.PATH}` };
    for (const key of ['OPENWORLD_HTTPS', 'OPENWORLD_PUBLIC_ONLY', 'OPENWORLD_FAKE_CHAT', 'NODE_TEST_CONTEXT', 'ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'OPENWORLD_LLM_BASE_URL']) delete env[key];
    const proc = spawn(process.execPath, ['--import', 'tsx', '--import', pathToFileURL(net).href, join(ROOT, 'server', 'index.ts')], { cwd: ROOT, env, stdio: 'ignore' });
    live.push(proc);
    for (let i = 0; ; i++) {
      if (await fetch(`${base}/api/agents`).then((r) => r.ok, () => false)) return proc;
      assert.ok(proc.exitCode === null && i < 600, 'the server did not start');
      await wait(100);
    }
  };
  const stop = async (proc: ChildProcess) => { const gone = new Promise((ok) => proc.once('exit', ok)); proc.kill(); await gone; };
  const ask = async (method: string, path: string, body?: unknown) => {
    const res = await fetch(base + path, { method, ...(method === 'GET' ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) }) }), text = await res.text();
    return { status: res.status, text, json: () => JSON.parse(text) };
  };
  /** Saved files as they were, but for the team's list of who was there, which is saved in the file that also holds its old messages. */
  const before = files(home);
  const same = (when: string) => {
    const now = files(home);
    assert.deepEqual([...now.keys()].filter((f) => f !== 'pulse.json'), [...before.keys()], when);
    for (const [f, was] of before) if (f !== 'team.json') assert.equal(now.get(f), was, `${f} ${when}`);
    const team = JSON.parse(now.get('team.json')!);
    assert.deepEqual([team.chat, team.later], [oldChat, 'kept'], when);
    return team;
  };

  let proc = await start();
  await ctx.test('what it shows of old work is who, where and how it ended', async () => {
    const agents = (await ask('GET', '/api/agents')).json() as Record<string, unknown>[];
    assert.deepEqual(agents.map((a) => [a.id, a.status]).sort(), [['aa11bb', 'done'], ['ab12cd', 'needs_input'], ['ef34ab', 'stopped']]);
    for (const a of agents) assert.deepEqual(Object.keys(a).sort(), ['endedAt', 'folder', 'id', 'name', 'openAt', 'provider', 'repo', 'sessionId', 'startedAt', 'status']);
    assert.deepEqual(agents.map((a) => a.folder).filter(Boolean), ['workspaces/Calendar-agents/ab12cd']);
    const briefing = (await ask('GET', '/api/briefing')).json();
    assert.deepEqual(briefing.needsInput.map((a: { id: string }) => a.id), ['ab12cd']);
    const places = (await ask('GET', '/api/local/projects')).json();
    assert.deepEqual([places.chairName, places.welcomed, places.projects.map((p: { id: string }) => p.id)], ['Atlas', true, ['general', 'shop']]);
    assert.ok(places.projects[1].finishedAt, 'one that was finished still says so');
    const apps = (await ask('GET', '/api/providers')).json();
    assert.deepEqual([apps.defaultProvider, apps.compat.key.last4, apps.providers[0].key.last4], [process.platform === 'win32' ? apps.defaultProvider : 'codex', '5678', '1234']);
    for (const path of ['/api/agents', '/api/briefing', '/api/local/projects', '/api/providers', '/api/me', '/api/team', '/api/pulse', '/api/repos', '/api/stats', '/api/localide/activity?fresh=1', '/api/repos/Calendar']) {
      const { text } = await ask('GET', path);
      assert.doesNotMatch(text, SECRET, path);
    }
  });

  await ctx.test('nothing that acted on work is there any more', async () => {
    const body = { repo: 'Calendar', text: 'hunter2', task: 'hunter2', question: 'hunter2', action: 'approve', projectId: 'shop', model: 'claude:sonnet', key: 'hunter2', provider: 'claude', finished: true, instructions: 'x', baseUrl: base, name: 'x', cadence: 'daily', hour: 1 };
    for (const [method, path] of GONE) {
      const res = await ask(method, path, body);
      assert.equal(res.status, 404, `${method} ${path}`);
      assert.doesNotMatch(res.text, SECRET, path);
    }
    // The one thing that can be changed about a project is its label, by itself.
    const edit = await ask('PATCH', '/api/local/projects/shop', body);
    assert.equal(edit.status, 400);
    assert.doesNotMatch(edit.text, SECRET);
    same('after every old route');
  });

  await ctx.test('marking a project finished or reopening it changes that label and nothing else', async () => {
    const was = before.get(join('chat', 'projects.json'))!, [shop] = JSON.parse(was), runs = async () => (await ask('GET', '/api/agents')).text.replace(/"openAt":"[^"]+"/g, ''), agents = await runs(), called = () => (existsSync(calls) ? readFileSync(calls, 'utf8').split('\n').filter((l) => !/--version|^fetch /.test(l)).join('\n') : ''), quiet = called();
    const open = await ask('PATCH', '/api/local/projects/shop', { finished: false });
    assert.deepEqual([open.status, Object.keys(open.json()).sort(), open.json().finishedAt], [200, ['dir', 'id', 'missing', 'name'], undefined]);
    const { finishedAt, ...rest } = shop;
    assert.deepEqual(JSON.parse(readFileSync(join(home, 'chat', 'projects.json'), 'utf8')), [rest]);
    const done = await ask('PATCH', '/api/local/projects/shop', { finished: true });
    assert.ok(Date.parse(done.json().finishedAt) > Date.parse(finishedAt));
    assert.doesNotMatch(open.text + done.text, SECRET);
    // Its chats, runs and folders are as they were, and no app was asked anything.
    assert.deepEqual([await runs(), called()], [agents, quiet]);
    const now = readFileSync(join(home, 'chat', 'projects.json'), 'utf8');
    assert.deepEqual(JSON.parse(now), [{ ...rest, finishedAt: done.json().finishedAt }]);
    before.set(join('chat', 'projects.json'), now);
    same('after both labels');
  });

  await ctx.test('the live socket takes a robot’s place and nothing else', async (t) => {
    const work = async () => [(await ask('GET', '/api/agents')).text.replace(/"openAt":"[^"]+"/g, ''), existsSync(calls) ? readFileSync(calls, 'utf8').split('\n').filter((l) => !/--version|^fetch /.test(l)).join('\n') : ''], was = await work();
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`), got: string[] = [];
    t.after(() => ws.terminate());
    // Listening before it is open: the server's first word comes right behind that.
    ws.on('message', (data) => got.push(String(data)));
    await new Promise((ok, no) => { ws.once('open', ok); ws.once('error', no); });
    for (const type of ['agent:start', 'agent:answer', 'agent:stop', 'chat:send', 'team:chat', 'office:message', 'schedule:run', 'boardroom']) ws.send(JSON.stringify({ type, id: 'ab12cd', repo: 'Calendar', text: 'hunter2', message: { text: 'hunter2' }, task: 'hunter2' }));
    await wait(400);
    assert.doesNotMatch(got.join(), SECRET);
    assert.deepEqual(got.map((m) => JSON.parse(m)).filter((m) => !/^(team|pulse|chat:projects)/.test(m.type)), [], got.join());
    // No agent heard of it, and no app was asked anything.
    assert.deepEqual(await work(), was);
    ws.close();
    same('after the socket');
  });

  await ctx.test('a teammate is seen, cannot write, and the old messages stay', async () => {
    const mate = new WebSocket(`ws://127.0.0.1:${relay.port}`), id = newId();
    await new Promise((ok, no) => { mate.once('open', ok); mate.once('error', no); });
    mate.on('message', (data) => seen.push(JSON.parse(String(data))));
    mate.send(JSON.stringify({ t: 'hello', v: 1, code, id, name: 'Robin' }));
    for (let i = 0; i < 80 && !(await ask('GET', '/api/team')).json().members.some((m: { name: string }) => m.name === 'Robin'); i++) await wait(100);
    mate.send(JSON.stringify({ t: 'chat', text: 'hunter2 from Robin' }));
    mate.send(JSON.stringify({ t: 'info', i: { name: 'Robin', idle: false, loc: false, veh: 'foot', work: { repo: { full: 'a/b', priv: false }, agents: [{ name: 'Agent Nova', task: 'hunter2 task', status: 'running' }], n: 1 } } }));
    // The list of who was there is saved a moment later.
    let team: { members: { name: string }[] } = same('with a teammate');
    for (let i = 0; i < 60 && !team.members.length; i++) { await wait(100); team = same('with a teammate'); }
    assert.deepEqual(team.members.map((m) => m.name), ['Robin']);
    // (What Robin works on comes a moment after Robin.)
    let state = (await ask('GET', '/api/team')).text;
    for (let i = 0; i < 80 && !/Agent Nova/.test(state); i++) { await wait(100); state = (await ask('GET', '/api/team')).text; }
    assert.match(state, /Agent Nova/);
    assert.doesNotMatch(state, SECRET);
    assert.ok(seen.length > 0);
    assert.doesNotMatch(JSON.stringify(seen), SECRET);
    assert.ok(!seen.some((m) => (m as { t: string }).t === 'chat'));
    mate.close();
  });

  await ctx.test('stopping and starting it changes nothing, and no AI app was put to work', async () => {
    await stop(proc);
    same('after stopping');
    proc = await start();
    // Long enough for anything that was due at the start.
    await wait(1500);
    same('after starting again');
    const made = existsSync(calls) ? readFileSync(calls, 'utf8').split('\n').filter(Boolean) : [];
    for (const call of made) assert.match(call, /^(?:(?:claude|codex|gemini|grok|opencode) --version|fetch https:\/\/(?:api|raw)\.github(?:usercontent)?\.com\/.*)$/, made.join('\n'));
    // The first event is from before; what was logged since says nothing of agents, chats or schedules.
    const events = readFileSync(join(home, 'events.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l).name);
    assert.equal(events[0], 'agent_started');
    assert.deepEqual(events.slice(1).filter((n) => /^(agent|chat|office|master|schedule|boardroom|project|provider)_/.test(n)), ['chat_project_reopened', 'chat_project_finished']);
  });

  await ctx.test('leaving the team keeps what was said in it, and removing a saved key removes only that', async () => {
    assert.equal((await ask('POST', '/api/team/leave')).json().configured, false);
    assert.deepEqual(JSON.parse(readFileSync(join(home, 'team.json'), 'utf8')), { chat: oldChat, later: 'kept' });
    assert.equal((await ask('DELETE', '/api/providers/claude/key')).json().providers[0].key.set, false);
    const config = JSON.parse(readFileSync(join(home, 'config.json'), 'utf8'));
    assert.deepEqual([config.keys, config.compat.key, config.defaultProvider, config.chat.provider, config.later], [{}, 'hunter2-5678', 'codex', 'compat', { kept: true }]);
    await stop(proc);
  });
});

test('every way to change something is on this list, and work is reached only through the bot and the buttons on an agent’s page', () => {
  const list: string[] = [];
  for (const f of (readdirSync(join(ROOT, 'server'), { recursive: true }) as string[]).filter((x) => x.endsWith('.ts') && !x.endsWith('.test.ts') && !x.endsWith('demo.ts'))) {
    for (const [, method, path] of readFileSync(join(ROOT, 'server', f), 'utf8').matchAll(/\bapp\.(post|put|patch|delete|all)\(\s*['"`]([^'"`]+)/g)) list.push(`${method} ${path}`);
  }
  assert.deepEqual(list.sort(), [
    // The bot: it forgets the talk, is told something, hears whether it may, and stops what it is at. Only from this computer: bot.test.ts.
    'delete /api/bot',
    'delete /api/local/projects/:id', 'delete /api/providers/:id/key', 'delete /api/providers/compat',
    // Only its label: see chat-privacy.test.ts.
    'patch /api/local/projects/:id',
    'post /api/bot', 'post /api/bot/answer', 'post /api/bot/press', 'post /api/bot/stop',
    'post /api/briefing/seen',
    'post /api/events', 'post /api/github/login', 'post /api/github/login/poll', 'post /api/local/projects', 'post /api/photos',
    'post /api/settings/hide-private', 'post /api/settings/showcase',
    // Brings a page of Operations up, signed in, and does nothing in it. Only from OpenWorld's own window: studio.test.ts.
    'post /api/studio/open',
    'post /api/team/emote', 'post /api/team/host', 'post /api/team/join', 'post /api/team/leave', 'post /api/team/ping', 'post /api/team/settings', 'post /api/token',
    // Brings the window of a session to the front, goes on with a closed one, or copies the command for that: way-back.test.ts.
    'post /api/work/:what',
    'put /api/local/chair',
  ]);
});
