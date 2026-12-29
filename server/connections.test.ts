import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import express from 'express';
import type { Connections } from '../shared/types.ts';

const root = realpathSync(mkdtempSync(join(tmpdir(), 'ow-links-'))), before = { ...process.env };
after(() => { for (const key of Object.keys(process.env)) if (!(key in before)) delete process.env[key]; Object.assign(process.env, before); rmSync(root, { recursive: true, force: true }); });
const dir = (...p: string[]) => { const d = join(root, ...p); mkdirSync(d, { recursive: true }); return d; };
Object.assign(process.env, { HOME: root, USERPROFILE: root, PATH: dir('bin'), OPENWORLD_HOME: dir('ow'), OPENWORLD_TERMINALS: '0', OPENWORLD_LOCALIDE_DB: join(root, 'none', 'statev2.sqlite'), OPENWORLD_T3CODE_DB: join(root, 'none', 't3.sqlite'),
  CLAUDE_CONFIG_DIR: dir('claude'), CODEX_HOME: dir('codex'), GROK_HOME: dir('grok') });
const ago = (seconds: number) => new Date(Date.now() - seconds * 1000).toISOString();
function session(n: number, ...events: object[]) {
  const id = `01a2a6bc-83cc-7961-9296-f148c9ab10d${n}`, cwd = dir('work', 'hunter2-shop'), at = dir('grok', 'sessions', encodeURIComponent(cwd), id), rows = (all: object[]) => all.map((r) => `${JSON.stringify(r)}\n`).join('');
  writeFileSync(join(at, 'summary.json'), JSON.stringify({ info: { id, cwd }, generated_title: 'hunter2 title', created_at: ago(600) }));
  writeFileSync(join(at, 'events.jsonl'), rows([{ ts: ago(90), type: 'turn_started' }, ...events]));
  writeFileSync(join(at, 'chat_history.jsonl'), rows([{ type: 'assistant', content: 'hunter2' }]));
}
session(1, { ts: ago(20), type: 'turn_ended', outcome: 'completed' });
session(2, { ts: ago(40), type: 'permission_requested', tool_name: 'run_terminal_command' });
session(3);

const { registerConnections } = await import('./connections.ts'), { appsHere } = await import('./session-seats.ts');
let hidden = false, from: string | null = null;
const app = express();
registerConnections(app, () => hidden);
const server = app.listen(0, '127.0.0.1');
await new Promise((ok) => server.once('listening', ok));
after(() => new Promise((ok) => { server.closeAllConnections(); server.close(ok); }));
server.on('connection', (socket) => { if (from) Object.defineProperty(socket, 'remoteAddress', { value: from }); });
const ask = async () => { const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/connections`, { headers: { connection: 'close' } }); return { status: res.status, text: await res.text() }; };

test('every app that is here is named, with how many of its sessions are in the city, and nothing of a session', { skip: process.platform === 'win32' }, async () => {
  // Goose can be typed here, and nothing was done in it.
  writeFileSync(join(dir('bin'), 'goose'), '#!/bin/sh\n'); chmodSync(join(root, 'bin', 'goose'), 0o755);
  const { text } = await ask(), said = JSON.parse(text) as Connections;
  // (Which apps with a window are installed depends on the computer this runs on.)
  const windows = appsHere();
  assert.deepEqual({ ...said, apps: said.apps.filter((a) => !windows.includes(a.name)) }, { apps: [{ name: 'Grok Build', sessions: 3, working: 1, asks: 1 }, { name: 'Goose', sessions: 0, working: 0, asks: 0 }], bot: null, hidden: false });
  assert.doesNotMatch(text, /hunter2/);
});

test('an app with a window of its own is named when it is installed', { skip: process.platform !== 'darwin' }, async () => {
  dir('Applications', 'Zed.app'); dir('Applications', 'Grok Bot.app');
  const { apps } = JSON.parse((await ask()).text) as Connections;
  assert.deepEqual(['Zed', 'Grok Bot'].map((name) => apps.find((a) => a.name === name)), ['Zed', 'Grok Bot'].map((name) => ({ name, sessions: 0, working: 0, asks: 0 })));
  assert.ok(!apps.some((a) => /VS Code|Copilot/.test(a.name)), 'that VS Code is here says nothing of what is in it');
  rmSync(join(root, 'Applications'), { recursive: true });
});

test('an app that is here and cannot be read is said to be so', { skip: process.platform === 'win32' }, async () => {
  // A store that is no store.
  writeFileSync(join(root, 'codex', 'state_9.sqlite'), 'hunter2'.repeat(200));
  const { text } = await ask();
  assert.deepEqual((JSON.parse(text) as Connections).apps.find((a) => a.name === 'Codex'), { name: 'Codex', sessions: 0, working: 0, asks: 0, unread: true });
  rmSync(join(root, 'codex', 'state_9.sqlite'));
});

test('the same of Antigravity, whose hook goes on telling of its sessions', { skip: process.platform === 'win32' }, async () => {
  writeFileSync(join(dir('.gemini', 'antigravity-cli'), 'conversation_summaries.db'), 'hunter2'.repeat(200));
  const { text } = await ask(), { apps } = JSON.parse(text) as Connections;
  assert.deepEqual(apps.filter((a) => a.unread).map((a) => a.name), ['Antigravity CLI'], text);
  rmSync(join(root, '.gemini'), { recursive: true });
});

test('nothing is said while private projects are hidden, or to another device', async () => {
  hidden = true;
  assert.deepEqual(JSON.parse((await ask()).text), { apps: [], bot: null, hidden: true });
  hidden = false; from = '192.168.1.9';
  const { status, text } = await ask();
  assert.deepEqual([status, /Grok/.test(text)], [403, false]);
  from = null;
});

test('an app that has sessions of which none can be read is said to be so on the first look, and odd ones take nobody with them', { skip: process.platform === 'win32' }, async () => {
  const { DatabaseSync } = await import('node:sqlite'), store = join(root, 'codex', 'state_9.sqlite'), db = new DatabaseSync(store), id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
  db.exec('CREATE TABLE threads (id TEXT, cwd TEXT, source TEXT, rollout_path TEXT, updated_at_ms INTEGER, created_at_ms INTEGER)');
  const add = (key: string, cwd: string | null, file: string, at: number | string = Date.now()) => db.prepare('INSERT INTO threads VALUES (?, ?, ?, ?, ?, ?)').run(key, cwd, 'cli', file, at, at), there = join(dir('codex', 'sessions'), 'x.jsonl'); writeFileSync(there, '');
  const codex = async () => (JSON.parse((await ask()).text) as Connections).apps.find((a) => a.name === 'Codex'), unread = { name: 'Codex', sessions: 0, working: 0, asks: 0, unread: true };
  add(id(1), dir('work'), join(root, 'codex', 'sessions', 'gone.jsonl')); assert.deepEqual(await codex(), unread);
  // A row with no folder, with one that is no full path, and with a time that is none.
  db.exec('DELETE FROM threads'); add(id(2), null, there); add(id(3), 'work', there); add(id(4), dir('work'), there, 9e15); assert.deepEqual(await codex(), unread);
  add(id(5), dir('work'), there);
  const said = JSON.parse((await ask()).text) as Connections; assert.deepEqual(said.apps.find((a) => a.name === 'Codex'), { name: 'Codex', sessions: 1, working: 0, asks: 0 }); assert.equal(said.apps.find((a) => a.name === 'Grok Build')?.sessions, 3);
  db.close(); rmSync(store);
});
