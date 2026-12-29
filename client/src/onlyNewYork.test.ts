// OpenWorld is New York City and nothing else. This fails when another city comes back: a file about one, a word on the screen, or a
// setting that chooses one.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (/^(?:node_modules|dist|app|speech|models|\..*)$/.test(f.name) ? [] : f.isDirectory() ? walk(join(dir, f.name)) : [join(dir, f.name)]));
const all = ['client', 'server', 'shared', 'desktop', 'scripts', 'docs'].flatMap((dir) => walk(join(ROOT, dir))).map((f) => relative(ROOT, f).replaceAll('\\', '/'));
/** What people read and what runs, without the tests: those say which places are not in the city. */
const files = [...all.filter((f) => /\.(?:ts|css|html|mjs|cjs|json|md)$/.test(f) && !/\.test\.ts$/.test(f)), 'README.md', 'CONTRIBUTING.md', 'SECURITY.md', 'package.json'];

test('there is no file about another city, nor about the rest of the world', () => {
  assert.ok(files.length > 200, `${files.length}`);
  const other = all.filter((f) => /(?:^|\/)(?:apac|eu|east|west|asia|europe)-[^/]*$|\/earth\/cities\/|defaultCity|(?:^|\/)(?:globe|worldmap|openSea|minimap)\.|\/start\/(?:default|sf|tokyo|miami|boston)/i.test(f));
  assert.deepEqual(other, []);
});

test('no text, setting or line of code is about another city', () => {
  const PLACES = /\b(?:Default City|San Francisco|Miami|Boston|Chicago|Los Angeles|Tokyo|Shibuya|Kyoto|Osaka|Seoul|Hong Kong|Singapore|Sydney|Dubai|London|Paris|Berlin|(?<!New )Amsterdam(?! Ave)|Rome|Barcelona|Lisbon|Golden Gate|Eiffel|Big Ben|Colosseum|Burj)\b/;
  const RULES = /\b(?:countryCode|driveLeft|CityId|CITY_CHOICES|DEFAULT_CITY)\b|[Aa]nywhere on Earth|[Ww]hole Earth|[Ww]orld map\b/;
  const found = files.flatMap((f) => readFileSync(join(ROOT, f), 'utf8').split('\n').flatMap((line, i) => (PLACES.test(line) || RULES.test(line) ? [`${f}:${i + 1}: ${line.trim().slice(0, 120)}`] : [])));
  // (What the numbers of an earlier version were measured on is still said once.)
  assert.deepEqual(found.filter((l) => !/^docs\/experiments\.md:\d+: Exploration hypothesis/.test(l)), []);
});

test('every module is used by something', () => {
  // From the page, the commands, and what builds it all: through every file they name.
  const commands = [...readFileSync(join(ROOT, 'package.json'), 'utf8').matchAll(/[\w/-]+\.(?:ts|mjs)/g)].map(([f]) => f);
  const left = ['client/index.html', 'client/vite.config.ts', 'server/sessions.ts', ...commands, ...all.filter((f) => /^(?:scripts|desktop)\/.*\.(?:mjs|cjs|ts)$/.test(f))], seen = new Set<string>();
  while (left.length) {
    const f = left.pop()!;
    if (seen.has(f) || !existsSync(join(ROOT, f))) continue;
    seen.add(f);
    for (const [, to] of readFileSync(join(ROOT, f), 'utf8').matchAll(/['"`]\/?([^'"`\s]+\.(?:ts|mjs|cjs|css))['"`]/g)) for (const base of [join(ROOT, f, '..'), ROOT]) left.push(relative(ROOT, join(base, to)).replaceAll('\\', '/'));
  }
  // (What is called a fixture is for tests.)
  assert.deepEqual(all.filter((f) => /^(?:client\/src|server|shared)\/.*\.(?:ts|css)$/.test(f) && !/(?:\.test|\.d|fixture)\.ts$/.test(f) && !seen.has(f)), []);
});
