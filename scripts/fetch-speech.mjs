// Downloads the speech recognizer OpenWorld runs on your own computer: Transformers.js (Apache 2.0) and the
// ONNX Runtime build it needs (MIT), both as published on npm. They are not in this repository because one of
// them is a 27 MB binary. Runs after `npm install`; run it again with `npm run speech`.
// The app serves these files itself and never loads speech code from another site at run time: this page can
// start your agents, so what runs in it is pinned here, by checksum.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const NPM = 'https://cdn.jsdelivr.net/npm/';
const FILES = {
  // The build that carries its own copy of the runtime's JavaScript: it imports nothing by name.
  'transformers.min.js': {
    from: `${NPM}@huggingface/transformers@4.3.2/dist/transformers.min.js`,
    sha: '8b5a3171f8876bab2b1820a7d65eb87628e3d30bb5ea85b9dd398e76eb34decb',
  },
  'ort-wasm-simd-threaded.asyncify.mjs': {
    from: `${NPM}onnxruntime-web@1.31.0-dev.20260914-8d85527a0/dist/ort-wasm-simd-threaded.asyncify.mjs`,
    sha: '0966b6105cd936744498aa60df7a22cbd47af3374dbc64a9ab561c08a71e3611',
  },
  'ort-wasm-simd-threaded.asyncify.wasm': {
    from: `${NPM}onnxruntime-web@1.31.0-dev.20260914-8d85527a0/dist/ort-wasm-simd-threaded.asyncify.wasm`,
    sha: '49871f5a4409519797e127440868a6d1923339d9185907f301a5b2a1d90af082',
  },
};
// Vite copies public into dist in a checkout. The npm package ships only dist,
// so check and repair the exact files the packaged server will serve.
const client = join(dirname(fileURLToPath(import.meta.url)), '..', 'client');
const packaged = !existsSync(join(client, 'index.html')) && existsSync(join(client, 'dist', 'index.html'));
const dir = join(client, packaged ? 'dist' : 'public', 'speech');
const sha = (buf) => createHash('sha256').update(buf).digest('hex');

mkdirSync(dir, { recursive: true });
for (const [name, { from, sha: want }] of Object.entries(FILES)) {
  const file = join(dir, name);
  if (existsSync(file) && sha(readFileSync(file)) === want) continue;
  // A copy that is not the pinned one is not served, whether or not a good one can be fetched now.
  rmSync(file, { force: true });
  try {
    const res = await fetch(from);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (sha(buf) !== want) throw new Error('checksum mismatch');
    writeFileSync(file, buf);
    console.log(`speech: fetched ${name}`);
  } catch (e) {
    // Never fail `npm install` over this: without these files the Speak button says voice is not in this build.
    console.warn(`speech: couldn't fetch ${name} (${e.message}). Run \`npm run speech\` when you're online.`);
  }
}
