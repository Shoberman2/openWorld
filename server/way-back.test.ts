// What the buttons on an agent's page give out when private projects are hidden while they are at it. (The routes themselves, with real
// answers, are in bot.test.ts.) Nothing here opens a window or touches the clipboard: what would do that is a stand-in.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import express from 'express';
import type { Kept } from './session-ways.ts';

const root = realpathSync(mkdtempSync(join(tmpdir(), 'ow-way-'))), before = { ...process.env };
after(() => { for (const key of Object.keys(process.env)) if (!(key in before)) delete process.env[key]; Object.assign(process.env, before); rmSync(root, { recursive: true, force: true }); });
const dir = (...p: string[]) => { const d = join(root, ...p); mkdirSync(d, { recursive: true }); return d; };
Object.assign(process.env, { HOME: root, USERPROFILE: root, PATH: dir('bin'), OPENWORLD_HOME: dir('ow'), OPENWORLD_TERMINALS: '0', OPENWORLD_LOCALIDE_DB: join(root, 'none', 'statev2.sqlite'), OPENWORLD_T3CODE_DB: join(root, 'none', 't3.sqlite'),
  CLAUDE_CONFIG_DIR: dir('claude'), CODEX_HOME: dir('codex'), GROK_HOME: dir('grok') });
const id = '01a2a6bc-83cc-7961-9296-f148c9ab10d1', shop = dir('work', 'shop'), at = dir('grok', 'sessions', encodeURIComponent(shop), id), ago = (seconds: number) => new Date(Date.now() - seconds * 1000).toISOString();
writeFileSync(join(at, 'summary.json'), JSON.stringify({ info: { id, cwd: shop }, generated_title: 'x', created_at: ago(600) }));
writeFileSync(join(at, 'events.jsonl'), `${JSON.stringify({ ts: ago(90), type: 'turn_started' })}\n${JSON.stringify({ ts: ago(20), type: 'turn_ended', outcome: 'completed' })}\n`);
writeFileSync(join(at, 'chat_history.jsonl'), `${JSON.stringify({ type: 'user', content: [{ type: 'text', text: '<user_query>\nx\n</user_query>' }] })}\n`);
const { copyCommand, registerWayBack } = await import('./way-back.ts');

test('hidden while it is being done, what came of it is not given out', async () => {
  let hidden = false, hides = false; const secret = `cd ${shop} && grok --resume ${id}`, app = express();
  const does = async () => { await new Promise((done) => setTimeout(done, 20)); hidden = hides; return { ok: true, say: `It is in ${shop}`, text: secret }; };
  app.use(express.json()); registerWayBack(app, () => hidden, { copy: does, show: does, again: does });
  const server = app.listen(0, '127.0.0.1'); await new Promise((up) => server.once('listening', up));
  const press = async (what: string) => (await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/work/${what}`, { method: 'POST', headers: { connection: 'close', 'content-type': 'application/json' }, body: JSON.stringify({ key: `session grok:${id}` }) })).json();
  try {
    assert.deepEqual(await press('copy'), { ok: true, say: `It is in ${shop}`, text: secret });
    hides = true;
    for (const what of ['copy', 'show', 'again']) { hidden = false; assert.deepEqual(await press(what), { ok: false, say: 'Private projects are hidden.' }, what); }
  } finally { server.closeAllConnections(); server.close(); }
});

test('hidden between two ways to the clipboard, the second one does not get the command', { skip: process.platform === 'win32' }, async () => {
  let hidden = false; const s: Kept = { app: 'claude', id, dir: shop, label: 'Claude Code', title: 'x', model: null, status: 'idle', startedAt: '', updatedAt: 0 }, file = join(root, 'clipboard');
  const way = (then: string): [string, string[]] => ['/bin/sh', ['-c', then]], ways = [way('exit 1'), way(`/bin/cat > '${file}'`)];
  assert.deepEqual(await copyCommand(s, () => hidden || !(hidden = true), ways), { ok: false, say: 'Private projects are hidden.' }); assert.equal(existsSync(file), false);
  assert.deepEqual(await copyCommand(s, () => false, ways), { ok: true, say: 'Copied. Paste it in a terminal.' }); assert.match(readFileSync(file, 'utf8'), /^cd .* && claude --resume /);
});
