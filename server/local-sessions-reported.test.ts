// A program of your own tells OpenWorld of its jobs: the script that writes it down, what is taken of it, and how it is told on.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = realpathSync(mkdtempSync(join(tmpdir(), 'ow-told-'))), before = { ...process.env };
after(() => { for (const key of Object.keys(process.env)) if (!(key in before)) delete process.env[key]; Object.assign(process.env, before); rmSync(root, { recursive: true, force: true }); });
const dir = (...p: string[]) => { const d = join(root, ...p); mkdirSync(d, { recursive: true }); return d; };
Object.assign(process.env, { HOME: root, USERPROFILE: root, PATH: dir('bin'), OPENWORLD_HOME: dir('ow'), OPENWORLD_TERMINALS: '0', OPENWORLD_LOCALIDE_DB: join(root, 'none', 'statev2.sqlite'), OPENWORLD_T3CODE_DB: join(root, 'none', 't3.sqlite'), CLAUDE_CONFIG_DIR: dir('claude'), CODEX_HOME: dir('codex'), GROK_HOME: dir('grok') });
const { readReports, reportedWords, reportFile } = await import('./local-sessions-reported.ts'), { freshSessions, withLocalSessions } = await import('./local-sessions.ts'), { cityActivity } = await import('./activity-feed.ts');
const { appName, sourceOf, standing } = await import('../shared/work.ts');
const tell = (...args: string[]) => execFileSync(process.execPath, [fileURLToPath(new URL('../bin/report-session.mjs', import.meta.url)), ...args], { env: { ...process.env, PATH: before.PATH }, input: '', encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
const files = () => readdirSync(join(root, 'ow', 'sessions')).map((f) => join(root, 'ow', 'sessions', f));
beforeEach(() => rmSync(join(root, 'ow', 'sessions'), { recursive: true, force: true }));

test('a job is told by the name of its program, its title, how it stands and a link; its reason is for the bot', async () => {
  const shop = dir('work', 'shop'), job = ['--id', 'job-0007', '--dir', shop];
  tell('other', 'working', ...job, '--name', 'Nightly Build', '--title', 'Build the site', '--link', 'http://localhost:8080/jobs/7?tab=log');
  tell('other', 'failed', ...job, '--note', 'The disk is\nfull');
  const { found, unsure } = await freshSessions(), feed = cityActivity(withLocalSessions(null, found)), [run] = [...feed.active, ...feed.recent];
  assert.deepEqual([unsure, found.length, found[0].title, found[0].status], [[], 1, 'Build the site', 'failed']);
  assert.deepEqual([appName(run.provider), standing(run), run.sessionId], ['Nightly Build', 'error', 'other:job-0007']);
  assert.deepEqual(sourceOf(run), { open: { label: 'Open in Nightly Build', href: 'http://localhost:8080/jobs/7?tab=log' }, where: 'Go back to Nightly Build to continue.' });
  assert.equal(run.title, 'Build the site'); assert.doesNotMatch(JSON.stringify(feed), /disk/);
  assert.deepEqual(reportedWords('job-0007').map((s) => s.text), ['The disk is full']);
  assert.deepEqual(reportedWords('job-0008'), []);
  // Begun again: what it is called stays, and why it failed the last time does not.
  tell('other', 'working', ...job);
  const [again] = readReports().found;
  assert.deepEqual([again.state, again.name, again.title, again.note], ['working', 'Nightly Build', 'Build the site', '']);
  // Said of it by its number alone: it is still where it was, and not in the folder of whoever says so.
  tell('other', 'failed', '--id', 'job-0007');
  assert.deepEqual(readReports().found.map((r) => [r.state, r.dir, r.title]), [['failed', shop, 'Build the site']]);
  tell('other', 'closed', ...job);
  assert.deepEqual(files(), []);
});

test('a link leads to this computer or nowhere, and a name is a name', async () => {
  const say = (id: string, more: object) => { const at = new Date().toISOString(); tell('other', 'working', '--id', id, '--dir', root); const file = files().find((f) => readFileSync(f, 'utf8').includes(id))!; writeFileSync(file, JSON.stringify({ v: 1, app: 'other', id, dir: root, state: 'working', at, since: at, ...more })); };
  const links = ['https://example.com/x', 'http://localhost.example.com:80/', 'http://localhost:80@example.com/', 'javascript:alert(1)', 'http://localhost/x', 'http://127.0.0.1:8080/"><b>', 'file:///etc/hosts'];
  links.forEach((link, i) => say(`link-000${i}`, { link }));
  assert.deepEqual(readReports().found.map((r) => r.link), links.map(() => null));
  say('name-0001', { name: '<img src=x>' }); say('name-0002', { name: 'told:x' }); say('name-0003', { name: 'x'.repeat(40) }); say('name-0004', { name: 'Büro & Co.' });
  assert.deepEqual(readReports().found.filter((r) => r.id.startsWith('name')).sort((a, b) => a.id.localeCompare(b.id)).map((r) => r.name), [null, null, null, 'Büro & Co.']);
  // Only a program of your own has these. A field that nobody knows makes it a file of something else.
  say('more-0001', { app: 'gemini', name: 'Mine' }); say('more-0002', { password: 'x' });
  assert.deepEqual(readReports().found.filter((r) => r.id.startsWith('more')), []);
});

test('a file that is being written is named and not left out in silence, and of very many the newest count', () => {
  const at = dir('ow', 'sessions'), name = (n: number) => `job-${String(n).padStart(8, '0')}`, put = (n: number, minutes: number, text = JSON.stringify({ v: 1, app: 'other', id: name(n), dir: root, state: 'idle', at: new Date().toISOString() })) => { const file = join(at, reportFile('other', name(n))); writeFileSync(file, text); const then = Date.now() / 1000 - minutes * 60; utimesSync(file, then, then); };
  put(1, 0); put(2, 0, '{"v":1,"app":"oth'); assert.deepEqual([readReports().found.map((r) => r.id), readReports().broken], [[name(1)], [reportFile('other', name(2))]]);
  rmSync(at, { recursive: true }); dir('ow', 'sessions'); for (let n = 0; n < 520; n++) put(n, n);
  const { found } = readReports(); assert.equal(found.length, 500); assert.deepEqual(found.map((r) => Number(r.id.slice(4))).sort((a, b) => a - b), Array.from({ length: 500 }, (_, n) => n));
});
