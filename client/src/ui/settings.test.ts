// Settings: every choice there is can be made in it, and each page says it in few words.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8'), settings = read('./settings.ts'), prefs = read('../prefs.ts');

test('nothing that is kept for you is without its place in Settings', () => {
  const kept = [...prefs.slice(prefs.indexOf('export interface Prefs {'), prefs.indexOf('const STORE')).matchAll(/^ {2}(\w+):/gm)].map((m) => m[1]);
  assert.ok(kept.length >= 15, String(kept));
  // (The quality of the picture is set as the page loads: by a function of its own.)
  // (Notifications ask the browser first: by one of its own as well.)
  const own: Record<string, RegExp> = { quality: /applyQuality\(/, notify: /setNotify\(/ };
  for (const key of kept) assert.match(settings, own[key] ?? new RegExp(`setPref\\('${key}'`), key);
  assert.match(settings, /lookLabels\.on = !lookLabels\.on/);
  // Each switch and each list on a page does something, and nothing that does something is missing on them.
  const made = (kind: string) => new Set([...settings.matchAll(new RegExp(`(?<!\\.)\\b${kind}\\('([\\w-]+)'`, 'g'))].map((m) => m[1])), known = (table: string) => new Set([...new RegExp(`const ${table}: .*? = \\{\\n([\\s\\S]*?)\\n\\};`).exec(settings)![1].matchAll(/^ {2}'?([\w-]+)'?:/gm)].map((m) => m[1]));
  assert.deepEqual([...made('toggle')].sort(), [...known('SWITCHES'), 'notify'].sort());
  assert.deepEqual([...made('pick')].sort(), [...known('PICKS')].sort());
});

test('what comes first is what you would look for, and the keys of the game are further down', () => {
  const tabs = [...settings.slice(settings.indexOf('const TABS'), settings.indexOf('interface SettingsSource')).matchAll(/\['(\w+)', (?:DEMO \? '[^']+' : )?'([^']+)'\]/g)].map((m) => m[2]);
  assert.deepEqual(tabs, ['General', 'City', 'Connections', 'Controls', 'Team', 'About']);
  assert.match(settings, /openSettings\(tab: Tab = 'general'\)/);
});

test('a line under a setting is one short line', () => {
  const lines = [...settings.matchAll(/(?:toggle|pick|row)\('[^']+', (?:'[^']*', )?'((?:[^'\\]|\\.)*)'/g)].map((m) => m[1]).filter((x) => / /.test(x));
  assert.ok(lines.length > 6, String(lines));
  for (const line of lines) assert.ok(line.length <= 75, `${line.length}: ${line}`);
  assert.doesNotMatch(settings, /—/);
});

test('a saved choice from before the start screen starts over, unless it was the street', async () => {
  const kept = new Map<string, string>();
  Object.assign(globalThis, { window: globalThis, location: { search: '', href: 'http://localhost/' }, history: { replaceState() {} } });
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem() {} } });
  const opens = async (saved: object | null, n: number) => { kept.clear(); if (saved) kept.set('ow.prefs', JSON.stringify(saved)); const m = await import(`../prefs.ts?${n}`) as typeof import('../prefs.ts'); return m; };
  assert.deepEqual([(await opens(null, 1)).prefs.startView, (await opens({ startView: 'map', tiers: 2, looks: 3, sound: 1 }, 2)).prefs.startView, (await opens({ startView: 'street', tiers: 2, looks: 3, sound: 1 }, 3)).prefs.startView], ['start', 'start', 'street']);
  // Chosen since, it is kept.
  const m = await opens(null, 4);
  m.setPref('startView', 'map');
  const saved = JSON.parse(kept.get('ow.prefs')!) as object;
  assert.equal((await opens(saved, 5)).prefs.startView, 'map');
});
