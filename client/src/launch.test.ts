import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const src = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(src, '..', 'index.html'), 'utf8');
const file = (path: string) => join(src, '..', 'public', path);

test('the first page does not wait for the 3D engine', () => {
  const entry = /<script type="module" src="\/src\/([^"]+)"/.exec(html)?.[1];
  assert.equal(entry, 'boot.ts');
  // Everything the first script needs before it can run: its own imports, and theirs. (`import()` waits, `import type` is not there at run time.)
  const seen = new Set<string>(), packages = new Set<string>();
  const read = (path: string) => {
    if (seen.has(path)) return;
    seen.add(path);
    for (const [, from] of readFileSync(path, 'utf8').matchAll(/^(?:import|export)\s+(?!type\b)(?:[^'";]*?\sfrom\s+)?'([^']+)'/gm)) {
      if (!from.startsWith('.')) packages.add(from);
      else if (from.endsWith('.ts')) read(join(dirname(path), from));
    }
  };
  read(join(src, entry!));
  assert.ok(seen.size > 5, 'the imports were followed');
  assert.deepEqual([...packages], ['@vercel/analytics']);
  assert.ok(!seen.has(join(src, 'main.ts')));
});

test('a shared link has a card, and its picture is there in the size it says', () => {
  const meta = (name: string) => new RegExp(`<meta (?:property|name)="${name}" content="([^"]+)"`).exec(html)?.[1] ?? '';
  for (const name of ['description', 'og:title', 'og:description', 'og:url', 'og:image:alt']) assert.ok(meta(name), name);
  assert.equal(meta('twitter:card'), 'summary_large_image');
  const image = new URL(meta('og:image'));
  assert.equal(image.origin, new URL(meta('og:url')).origin);
  const jpeg = readFileSync(file(image.pathname));
  // The size is in the frame header of a JPEG (its SOF marker).
  let at = 2;
  while (jpeg[at + 1] < 0xc0 || jpeg[at + 1] > 0xc2) at += 2 + jpeg.readUInt16BE(at + 2);
  assert.deepEqual([jpeg.readUInt16BE(at + 7), jpeg.readUInt16BE(at + 5)], [Number(meta('og:image:width')), Number(meta('og:image:height'))]);
  for (const [, path] of html.matchAll(/(?:href|srcset)="(\/[^"/][^"]*)"/g)) if (!path.startsWith('/src/')) assert.ok(existsSync(file(path)), path);
});

test('a start is counted once, before anything that can stop it', () => {
  const files = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'));
  assert.deepEqual(files.filter((f) => readFileSync(join(src, f), 'utf8').includes("track('session_start'")), ['boot.ts']);
  const boot = readFileSync(join(src, 'boot.ts'), 'utf8'), start = boot.slice(boot.indexOf('onStart:'));
  const at = (what: string) => { const i = start.indexOf(what); assert.ok(i > 0, what); return i; };
  assert.ok(at('if (started) return') < at("track('session_start'"));
  assert.ok(at("track('session_start'") < at('if (!canDraw())'));
  assert.ok(at("track('session_start'") < at('loadGame()'));
  // Vercel Analytics is a path of its own: on every page, before the first page is even drawn.
  assert.ok(boot.indexOf('\ninject();') > 0 && boot.indexOf('\ninject();') < boot.indexOf('installLanding(first)') && boot.indexOf('\ninject();') < boot.indexOf('installStart(first)'));
});

test('the page has something to say before, and without, its script', () => {
  const title = /<section id="title"[^>]*>([\s\S]*?)<\/section>/.exec(html)![1];
  assert.match(title, /<h1>OpenWorld HQ<\/h1>/);
  assert.match(title, /<a href="">Reload<\/a>/);
  assert.match(title, /<a href="https:\/\/github\.com\/Shoberman2\/openWorld">/);
  assert.match(title, /<noscript>/);
  // The listener has to be there before the script whose failure it hears.
  assert.ok(html.indexOf("addEventListener('error'") < html.indexOf('<script type="module"'));
});
