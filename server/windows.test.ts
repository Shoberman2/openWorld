import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { commandLine } from './windows.ts';

test('Windows resolves npm agents without shell expansion or project-local executables', { skip: process.platform !== 'win32' }, async ctx => {
  const dir = mkdtempSync(join(tmpdir(), 'OpenWorld tools '));
  const old = process.env.PATH;
  const home = process.env.OPENWORLD_HOME;
  process.env.OPENWORLD_HOME = dir;
  process.env.PATH = [dir, dirname(process.execPath)].join(';');
  ctx.after(() => {
    process.env.PATH = old;
    if (home === undefined) delete process.env.OPENWORLD_HOME;
    else process.env.OPENWORLD_HOME = home;
    rmSync(dir, { recursive: true, force: true });
  });
  const script = join(dir, 'node_modules', '@fixture', 'agent', 'bin.js');
  mkdirSync(dirname(script), { recursive: true });
  writeFileSync(script, 'console.log(JSON.stringify(process.argv.slice(2)))');
  writeFileSync(join(dir, 'probe.cmd'), String.raw`@"%_prog%" "%dp0%\node_modules\@fixture\agent\bin.js" %*`);
  const args = ['with spaces', 'a"& echo %PATH% | hello ^ (x)', '日本語'];
  const { run } = await import('./config.ts');
  assert.deepEqual(JSON.parse(await run('probe', args)), args);
  assert.equal(commandLine('node', []).bin.toLowerCase(), process.execPath.toLowerCase());
  assert.throws(() => commandLine('missing-agent', []), /PATH/);
});
