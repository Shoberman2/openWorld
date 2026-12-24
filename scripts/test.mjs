// Runs every *.test.ts in server, shared and client/src. Tests get an empty home folder and only the settings a program
// needs to start, so they can never read this computer's real chats, keys or settings, and pass the same way everywhere.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const files = ['server', 'shared', 'client/src'].flatMap((folder) =>
  readdirSync(folder, { recursive: true }).filter((name) => name.endsWith('.test.ts')).map((name) => join(folder, name))).sort();
if (!files.length) {
  console.error('No tests found.');
  process.exit(1);
}

const home = mkdtempSync(join(tmpdir(), 'openworld-test-'));
// A list of what to keep, because names that point at real data (T3CODE_HOME, CODEX_HOME, a token) keep being added.
const keep = /^(PATH|PATHEXT|SYSTEMROOT|WINDIR|COMSPEC|TMPDIR|TMP|TEMP|LANG|LC_.*|TZ|TERM|CI|FORCE_COLOR|NO_COLOR)$/i;
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => keep.test(name)));
const { status } = spawnSync(process.execPath, ['--import', 'tsx', '--test', '--test-concurrency=4', ...process.argv.slice(2), ...files], {
  stdio: 'inherit',
  env: { ...env, HOME: home, USERPROFILE: home },
});
rmSync(home, { recursive: true, force: true });
process.exit(status ?? 1);
