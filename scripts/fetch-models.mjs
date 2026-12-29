// Downloads the character rig the people inside are animated with (Xbot from the three.js examples).
// It is a Mixamo character: free to use in a game, but Adobe's terms don't allow redistributing the
// raw file, so it isn't in this repository (or under its MIT license). Runs after `npm install`;
// run it again with `npm run models`. Checksums pin the exact files.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r186/examples/models/gltf/';
const MODELS = {
  'Xbot.glb': '002f8d269de68e5dce3d25195caf390d1aa359bbfaae3fcf4c8dc78ec36c3ba5',
};
// Vite copies public into dist in a checkout. The npm package ships only dist,
// so check and repair the exact files the packaged server will serve.
const client = join(dirname(fileURLToPath(import.meta.url)), '..', 'client');
const packaged = !existsSync(join(client, 'index.html')) && existsSync(join(client, 'dist', 'index.html'));
const dir = join(client, packaged ? 'dist' : 'public', 'models');
const sha = (buf) => createHash('sha256').update(buf).digest('hex');

mkdirSync(dir, { recursive: true });
let failed = false;
for (const [name, want] of Object.entries(MODELS)) {
  const file = join(dir, name);
  if (existsSync(file) && sha(readFileSync(file)) === want) continue;
  try {
    const res = await fetch(BASE + name);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (sha(buf) !== want) throw new Error('checksum mismatch');
    writeFileSync(file, buf);
    console.log(`models: fetched ${name}`);
  } catch (e) {
    failed = true;
    console.warn(`models: couldn't fetch ${name} (${e.message}). Run \`npm run models\` when you're online.`);
  }
}
// Never fail `npm install` over this; the city falls back to loading the rig from the same CDN.
if (failed) process.exitCode = 0;
