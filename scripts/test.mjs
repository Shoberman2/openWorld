// Runs every *.test.ts in server, shared and client. Tests get an empty home folder, so they can never read this
// computer's real chats, keys or settings, and pass the same way on any computer.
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
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(OPENWORLD_|GITHUB_TOKEN$|GH_TOKEN$|.*_API_KEY$)/.test(name)));
const { status } = spawnSync(process.execPath, ['--import', 'tsx', '--test', '--test-concurrency=4', ...process.argv.slice(2), ...files], {
  stdio: 'inherit',
  env: { ...env, HOME: home, USERPROFILE: home },
});
rmSync(home, { recursive: true, force: true });
process.exit(status ?? 1);
