// What the public web demo counts beside its page views: the sample agent that was followed and the download that was
// pressed. The game you run yourself sends neither. The same is done in both here, with an ear where Vercel's script
// would listen.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { tsImport } from 'tsx/esm/api';

const here = dirname(fileURLToPath(import.meta.url)), read = (...path: string[]) => readFileSync(join(here, ...path), 'utf8');
const counted = (name: string, data: object) => ['event', { name, data }];

/** The page with its download sheet open. `press` says what was sent for that. */
async function visit(where: 'web demo' | 'own copy') {
  type Hear = (e: { target: unknown }) => void;
  const sent: unknown[] = [], hears: Hear[] = [];
  const sheet = { dataset: {}, innerHTML: '', setAttribute() {}, showModal() {}, addEventListener(type: string, hear: Hear) { if (type === 'click') hears.push(hear); } };
  Object.assign(globalThis, {
    __OW_DEMO__: where === 'web demo',
    window: { va: (...said: unknown[]) => sent.push(JSON.parse(JSON.stringify(said))) },
    document: { createElement: () => sheet, getElementById: () => null, body: { append() {} } },
    fetch: async (url: unknown) => { sent.push(url); return new Response(); },
  });
  // Loaded anew for each visit: a page settles only once, when it starts, which of the two it is.
  const { showDownloads } = await tsImport('./download.ts', import.meta.url) as typeof import('./download.ts');
  const { countDemo } = await tsImport('./demo.ts', import.meta.url) as typeof import('./demo.ts');
  showDownloads();
  const links = [...sheet.innerHTML.matchAll(/<a [^>]*?href="([^"]+)"/g)].map(([, href]) => { const link = { href, closest: (what: string) => (what === 'a' ? link : null) }; return link; });
  const press = (target: unknown) => { const before = sent.length; for (const hear of hears) hear({ target }); return sent.slice(before); };
  return { sent, links, press, countDemo };
}

test('the web demo counts a download that is pressed, by its kind', async () => {
  const { links, press } = await visit('web demo');
  assert.deepEqual(links.map((link) => [link.href.split('/').at(-1)!.replace(/\d+\.\d+\.\d+/, 'N'), ...press(link)]), [
    ['OpenWorld-N-mac-arm64.dmg', counted('demo_get', { what: 'mac-arm64' })],
    ['OpenWorld-N-mac-x64.dmg', counted('demo_get', { what: 'mac-x64' })],
    ['OpenWorld-N-windows-x64-setup.exe', counted('demo_get', { what: 'windows' })],
    ['openWorld#quick-start', counted('demo_get', { what: 'source' })],
    ['latest', counted('demo_get', { what: 'source' })],
    ['vN.zip', counted('demo_get', { what: 'source' })],
    ['windows-vN.zip', counted('demo_get', { what: 'source' })],
  ]);
  assert.deepEqual(press({ closest: () => null }), [], 'Close, and the words between the links');
});

test('the web demo counts a sample agent that is followed, by its id', async () => {
  const { sent, countDemo } = await visit('web demo');
  countDemo('demo_sample', { id: 'fix' });
  assert.deepEqual(sent, [counted('demo_sample', { id: 'fix' })]);
  // The button, the panel and the voice all lead through followWork. On the map it is a click on the agent itself.
  const main = read('main.ts'), ways = [/async function followWork\([\s\S]*?\n {2}\}/, /picked: \(id\) => \{[\s\S]*?\n {4}\},/].map((way) => way.exec(main)![0]);
  for (const way of ways) assert.match(way, /const sample = DEMO \? sampleOf\((?:item\.)?id\) : null;\s+if \(sample\)[\s\S]*?\scountDemo\('demo_sample', \{ id: sample\.id \}\);/);
});

test('the game you run yourself sends neither, and nothing else is counted anywhere', async () => {
  const { sent, links, press, countDemo } = await visit('own copy');
  assert.equal(links.length, 7);
  links.forEach(press);
  countDemo('demo_sample', { id: 'fix' });
  assert.deepEqual(sent, []);
  const sources = (readdirSync(here, { recursive: true }) as string[]).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts')).map((f) => ({ f: f.replaceAll('\\', '/'), text: read(f) }));
  const all = (what: RegExp) => sources.flatMap(({ f, text }) => [...text.matchAll(what)].map((m) => `${f} ${m[1]}`)).sort();
  assert.deepEqual(all(/import (.+) from '@vercel\/analytics/g), ['boot.ts { inject }', 'demo.ts { track }']);
  assert.deepEqual(all(/\bcountDemo\(('\w+')/g), ["download.ts 'demo_get'", "main.ts 'demo_sample'", "main.ts 'demo_sample'"]);
});

test('the front page says what the web demo counts', () => {
  assert.match(read('landing', 'index.ts'), /The web demo counts page views, the sample agents you follow and the download links you press, [^.']*the app on your computer sends none of this\./);
});
