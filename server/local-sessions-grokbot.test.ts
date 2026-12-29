// Grok Bot's bots are in the cloud. One is seen while its app's helper does something for it on this computer.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, beforeEach, test } from 'node:test';
import { sourceOf } from '../shared/work.ts';
import { cityActivity } from './activity-feed.ts';
import { grokbotReader } from './local-sessions-grokbot.ts';
import { withLocalSessions } from './local-sessions.ts';

const root = mkdtempSync(join(tmpdir(), 'ow-grokbot-')), file = join(root, 'local-exec-daemon.json'), before = process.env.SAND_DATA_ROOT;
process.env.SAND_DATA_ROOT = root;
after(() => { if (before === undefined) delete process.env.SAND_DATA_ROOT; else process.env.SAND_DATA_ROOT = before; rmSync(root, { recursive: true, force: true }); });
let now = Date.now();
beforeEach(() => { now = Date.now(); rmSync(file, { force: true }); });
/** The helper writes: this much is going on. (Its key and its number are in the file too, and stay there.) */
const writes = (inflightCount: number, pid = process.pid) => { writeFileSync(file, JSON.stringify({ pid, startedAt: now - 5000, servingAt: now, inflightCount, filesKeyId: 'hunter2', generation: 4 })); utimesSync(file, now / 1000, now / 1000); };
const DAY = 86_400_000;

test('a bot is in the city from its first step on this computer, also while it thinks between two of them, and is finished after that', async () => {
  const read = grokbotReader(() => now, () => now), how = async () => (await read(now - DAY)).map((s) => [s.status, now - s.updatedAt, now - Date.parse(s.startedAt)]);
  assert.deepEqual(await how(), [], 'the app was never here');
  writes(0);
  assert.deepEqual(await how(), [], 'nothing was done here yet');
  writes(2);
  assert.deepEqual(await how(), [['running', 0, 0]]);
  now += 30_000; writes(0);
  assert.deepEqual(await how(), [['running', 30_000, 30_000]]);
  writes(1);
  assert.deepEqual(await how(), [['running', 0, 30_000]]);
  now += 46_000; writes(0);
  assert.deepEqual(await how(), [['idle', 46_000, 76_000]]);
  // Another time is another turn.
  now += 60_000; writes(1);
  assert.deepEqual(await how(), [['running', 0, 0]]);
  assert.deepEqual(await read(now + 1), [], 'before the day that is asked for');
});

test('a helper that is gone, or has not written for a while, does nothing any more', async () => {
  const read = grokbotReader(() => now, () => now), status = async () => (await read(now - DAY)).map((s) => s.status);
  writes(1);
  assert.deepEqual(await status(), ['running']);
  now += 25_000;
  assert.deepEqual(await status(), ['idle'], 'the last thing it wrote is old');
  writes(1, spawnSync(process.execPath, ['-e', '']).pid!);
  assert.deepEqual(await status(), ['idle'], 'there is no such program');
  // One that cannot be read is not one that does nothing.
  writeFileSync(file, '{"pid":');
  await assert.rejects(read(now - DAY));
  // Nor is one that does not say how much goes on, as a later version may not.
  writeFileSync(file, JSON.stringify({ pid: process.pid, busy: 2 })); utimesSync(file, now / 1000, now / 1000);
  await assert.rejects(read(now - DAY), /does not say/);
});

test('what a short step leaves is seen between two looks at the list', async () => {
  const read = grokbotReader();
  now = Date.now(); writes(0);
  assert.deepEqual(await read(now - DAY), []);
  writes(1);
  await new Promise((r) => setTimeout(r, 1100));
  now = Date.now(); writes(0);
  assert.deepEqual((await read(now - DAY)).map((s) => s.status), ['running']);
});

test('the page hears its name and how it stands, and is led to the app', async () => {
  const read = grokbotReader(() => now, () => now);
  writes(1);
  const [s] = await read(now - DAY), feed = cityActivity(withLocalSessions(null, [{ ...s, app: 'grokbot', place: { seat: { pid: 0, tty: null, host: { name: 'Grok Bot', kind: 'app', app: '/Applications/Grok Bot.app' }, dir: s.dir }, sure: false } }]));
  assert.deepEqual([s.dir, feed.active.length, feed.active[0].provider, feed.projects.map((p) => p.name)], [homedir(), 1, 'Grok Bot', ['Open Work']]);
  // (Only on a Mac can its window be brought to the front.)
  assert.deepEqual(sourceOf(feed.active[0]), { ...(process.platform === 'darwin' ? { show: 'Grok Bot' } : {}), where: 'Go back to Grok Bot to continue.' });
  assert.doesNotMatch(JSON.stringify([s, feed]), /hunter2/);
  assert.match(readFileSync(file, 'utf8'), /hunter2/, 'and the file is as it was');
});
