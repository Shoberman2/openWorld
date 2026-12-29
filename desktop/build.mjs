// Stages what the desktop app carries, in desktop/app:
//   client/dist       the built city (the same build `npm start` serves)
//   server/index.mjs  the OpenWorld server as one file, so the app needs no node_modules
//   server/sessions.mjs  the command that prints the sessions once (server/sessions.ts)
// The character rig is left out: Adobe's terms don't allow passing the raw file on, and the
// city loads it from the three.js examples when it is not on disk (see client/src/characters.ts).
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { needCity } from '../scripts/city-files.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const out = join(here, 'app');

needCity(root);
const built = spawnSync('npm', ['run', 'build'], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
if (built.status !== 0) process.exit(built.status ?? 1);

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'server'), { recursive: true });

for (const name of ['index', 'sessions']) await build({
  entryPoints: [join(root, 'server', `${name}.ts`)],
  outfile: join(out, 'server', `${name}.mjs`),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  legalComments: 'none',
  // Optional speedups of `ws`: it falls back to its own code when they are not installed.
  external: ['bufferutil', 'utf-8-validate'],
  // express and friends are CommonJS: give them the require, __filename and __dirname they expect.
  banner: {
    js: [
      "import { createRequire as __owRequire } from 'node:module';",
      "import { fileURLToPath as __owFile } from 'node:url';",
      "import { dirname as __owDir } from 'node:path';",
      'const require = __owRequire(import.meta.url);',
      'const __filename = __owFile(import.meta.url);',
      'const __dirname = __owDir(__filename);',
    ].join('\n'),
  },
});

cpSync(join(root, 'client', 'dist'), join(out, 'client', 'dist'), {
  recursive: true,
  filter: (src) => !/[\\/]models[\\/][^\\/]+\.glb$/.test(src),
});
for (const name of ['LICENSE', 'NOTICE']) {
  if (existsSync(join(root, name))) cpSync(join(root, name), join(out, name));
}
console.log('desktop: staged the city and the server in desktop/app');
