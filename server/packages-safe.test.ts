import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';

const SAFE = [8, 23, 4];
const json = (name: string) => JSON.parse(readFileSync(new URL(`../${name}`, import.meta.url), 'utf8'));
const safe = (version: string) => {
  const parts = version.replace(/^\D*/, '').split('.').map(Number), at = SAFE.findIndex((n, i) => n !== parts[i]);
  return at < 0 || parts[at] > SAFE[at];
};

// ws before 8.23.4 lets one connection freeze or crash the server: GHSA-25qv-j4h4-x525, GHSA-8862-65x6-997w, GHSA-w7p6-25gg-jppr, GHSA-rx28-c24h-x234.
test('no list of packages lets in a ws with a known hole', () => {
  const lock = json('package-lock.json').packages;
  const listed = Object.entries<{ version: string }>(lock).filter(([path]) => path.endsWith('node_modules/ws')).map(([, p]) => p.version);
  assert.ok(listed.length);
  // Who installs OpenWorld from npm gets no lock file, so the oldest version that package.json accepts counts too.
  for (const version of [...listed, json('package.json').dependencies.ws, lock[''].dependencies.ws]) assert.ok(safe(version), version);
});

test('a message that comes in very many tiny pieces does not hold up the server', () => {
  const { Receiver } = createRequire(import.meta.url)('ws'), size = 200_000, receiver = new Receiver({ isServer: false });
  let got = 0;
  receiver.on('message', (data: Buffer) => { got = data.length; });
  const head = Buffer.alloc(10);
  head[0] = 0x82; head[1] = 127; head.writeUInt32BE(size, 6);
  receiver.write(head);
  for (let i = 1; i < size; i++) receiver.write(Buffer.from('a'));
  // The last piece puts the message together: over 2 seconds in ws 8.23.0, a few milliseconds since 8.23.4.
  const start = performance.now();
  receiver.write(Buffer.from('a'));
  const took = performance.now() - start;
  assert.equal(got, size);
  assert.ok(took < 500, `${Math.round(took)} ms`);
});
