// The end of files that only grow, and what is remembered of them.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { cached, endsWhole, FAR, growing, linesBack, remembered } from './last-lines.ts';

const file = (ctx: TestContext) => { const dir = mkdtempSync(join(tmpdir(), 'openworld-lines-')); ctx.after(() => rmSync(dir, { recursive: true, force: true })); return join(dir, 'log.jsonl'); };
/** The last of these words in a file, and "far" when it is not in the part that is read. */
const last = () => growing<string>((lines, known, cut) => { for (const line of lines) if (/^(?:on|off)$/.test(line)) return line; return cut ? 'far' : known; });

test('no more than the last part of a file is read, however long it is and whatever is in there', (ctx) => {
  const at = file(ctx); writeFileSync(at, 'off\n'); truncateSync(at, FAR + 1_000_000); appendFileSync(at, '\nend');
  const read = [...linesBack(at)]; assert.deepEqual([read.length, read[0]], [2, 'end']); assert.ok(read[1].length < FAR);
  const look = last(); assert.equal(look(at), 'far');
  // After that only what is added is read, and a gap that is too long is no answer either.
  appendFileSync(at, '\non\n'); assert.equal(look(at), 'on'); appendFileSync(at, 'x\n'); assert.equal(look(at), 'on');
  truncateSync(at, statSync(at).size + FAR + 1000); assert.equal(look(at), 'far');
});

test('what was read before counts only while the file still has it', (ctx) => {
  const at = file(ctx), look = last(), long = 'x'.repeat(3000);
  writeFileSync(at, `on\n${long}\n`); assert.equal(look(at), 'on');
  appendFileSync(at, `${long}\n`); assert.equal(look(at), 'on');
  // Written over in its place, and longer: the word is before the place where it ended the last time.
  writeFileSync(at, `off\n${'y'.repeat(9000)}\n`); assert.equal(look(at), 'off');
});

test('a pipe under the name of a file holds nobody up', { skip: process.platform === 'win32' && 'there are none in folders there', timeout: 5000 }, (ctx) => {
  const at = file(ctx); assert.equal(spawnSync('mkfifo', [at]).status, 0);
  assert.deepEqual([...linesBack(at)], ['']);
});

test('every reader opens the files of an app like that', () => {
  const here = import.meta.dirname, files = readdirSync(here).filter((f) => /^(?:local-sessions.*|last-lines|app-stores|localide.*)\.ts$/.test(f) && !f.endsWith('.test.ts'));
  const opens = files.flatMap((f) => [...readFileSync(join(here, f), 'utf8').matchAll(/openSync\((.*)/g)].map(([, how]) => ({ f, how }))); assert.ok(opens.length > 8);
  assert.deepEqual(opens.filter(({ how }) => !/\bREAD\b/.test(how)), []);
});

test('what nobody asked for in ten minutes is forgotten, and nothing else, by a clock that only goes on', (ctx) => {
  let now = 0; ctx.mock.method(performance, 'now', () => now);
  const known = remembered<number>(); for (let i = 0; i < 1000; i++) known.set(`${i}`, i);
  assert.equal(known.values().length, 1000);
  now = 400_000; assert.equal(known.get('7'), 7); now = 700_000; known.set('new', 1);
  assert.deepEqual(known.values(), [7, 1]); known.delete('7'); assert.equal(known.get('7'), undefined);
  // Also when no new one came since then: asking for it does not bring it back.
  now = 1_299_000; assert.equal(known.get('new'), 1); now += 600_000; assert.deepEqual([known.values(), known.get('new'), known.values()], [[], undefined, []]);
});

test('many files that stay as they are are each read once', (ctx) => {
  const at = file(ctx); let reads = 0; const read = cached((_: string) => ++reads), names = Array.from({ length: 700 }, (_, i) => `${at}${i}`);
  for (const name of names) writeFileSync(name, 'x');
  for (let i = 0; i < 3; i++) for (const name of names) read(name);
  assert.equal(reads, 700);
});

test('a file ends whole when its last line can be read, and one that is not there has nothing half in it', (ctx) => {
  const at = file(ctx), is = (text: string) => { writeFileSync(at, text); return endsWhole(at); };
  assert.equal(endsWhole(at), true);
  assert.deepEqual(['', '{"a":1}\n', '{"a":1}\n{"b":2}', '{"a":1}\n{"b":', '{"a":1}\n{', '{"a":1}\n{"b":"é'].map(is), [true, true, true, false, false, false]);
  // A line break after half a line does not make it a whole one. (Two of them are only an empty line.)
  assert.deepEqual(['{"a":1}\n{"b":\n', 'half\n', '{"a":1}\n\n'].map(is), [false, false, true]);
});
