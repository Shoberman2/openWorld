// What the public web demo counts beside its page views: the sample agent that was followed and the download that was
// pressed. The game you run yourself sends neither. The same is done in both here, on the real download sheet and the
// real city map, with an ear where Vercel's script would listen.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { PerspectiveCamera, Vector3 } from 'three';
import { tsImport } from 'tsx/esm/api';
import { SAMPLES } from './work/demoFeed.ts';

const here = dirname(fileURLToPath(import.meta.url)), read = (...path: string[]) => readFileSync(join(here, ...path), 'utf8');
const counted = (name: string, data: object) => ['event', { name, data }];
const hooks = (nodeModule as unknown as { registerHooks?: (h: object) => void }).registerHooks;
const skip = hooks ? false : 'this Node cannot stand in for the page';
// The map brings its style sheets, which only a browser reads.
hooks?.({ resolve: (name: string, at: object, next: (name: string, at: object) => unknown) => (/\.css$/.test(name) ? { url: 'data:text/javascript,', format: 'module', shortCircuit: true } : next(name, at)) });

/** As much of an element as the sheet and the map need: what it holds, the parts of its HTML that are asked for, and who hears what happens to it. */
class El {
  dataset: Record<string, string> = {}; style = {}; children: El[] = []; innerHTML = ''; title = ''; href = ''; hidden = false;
  classList = { add() {}, remove() {}, toggle() {} };
  private inside: El | null = null; private parts = new Map<string, El>(); private hears: [string, (e: object) => void][] = [];
  constructor(readonly tag = '') {}
  append(...more: El[]) { for (const el of more) el.inside = this; this.children.push(...more); }
  replaceChildren(...more: El[]) { this.children = []; this.append(...more); }
  querySelector(what: string) { const part = this.parts.get(what) ?? new El(); part.inside = this; this.parts.set(what, part); return part; }
  querySelectorAll() { return []; }
  closest(what: string): El | null {
    const [is] = what.split(', ').map((x) => /^(\w+)(?:\[data-(\w+)\])?$/.exec(x)!).filter(([, tag, data]) => tag === this.tag && (!data || data in this.dataset));
    return is ? this : this.inside?.closest(what) ?? null;
  }
  addEventListener(type: string, hear: (e: object) => void) { this.hears.push([type, hear]); }
  /** It happens to this one, and so to everything it is in. */
  fire(type: string, how = {}) { for (let el: El | null = this; el; el = el.inside) for (const [heard, hear] of el.hears) if (heard === type) hear({ type, target: this, preventDefault() {}, ...how }); }
  getBoundingClientRect() { return { left: 0, top: 0, width: 1280, height: 800 }; }
  setAttribute() {} setPointerCapture() {} showModal() {} focus() {}
}

/** A visit to one of the two: what was sent in it, and `during` something that was done. */
async function visit(where: 'web demo' | 'own copy') {
  const sent: unknown[] = [], body = new El(), hud = new El(), canvas = new El('canvas'), tags: object[] = [];
  Object.assign(globalThis, {
    __OW_DEMO__: where === 'web demo',
    window: { va: (...said: unknown[]) => sent.push(JSON.parse(JSON.stringify(said))), addEventListener() {}, innerWidth: 1280, innerHeight: 800 },
    document: { createElement: (tag: string) => new El(tag), getElementById: (id: string) => (id === 'hud' ? hud : null), querySelectorAll: () => tags, body },
    fetch: async (url: unknown) => { sent.push(url); return new Response(); },
    location: { href: 'http://localhost/' }, matchMedia: () => ({ matches: false }), HTMLButtonElement: El, CSS: { escape: (x: string) => x },
  });
  // The map's line of help was seen before: nothing waits for it to go.
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => (key === 'ow.map.hint' ? '4' : null) } });
  const during = (what: () => void) => { const before = sent.length; what(); return sent.slice(before); };
  return {
    sent, during,
    /** The links in the download sheet, and the words around them. (Loaded anew for each visit: a page settles only once, when it starts, which of the two it is.) */
    async sheet() {
      const { showDownloads } = await tsImport('./download.ts', import.meta.url) as typeof import('./download.ts');
      showDownloads();
      const sheet = body.children.at(-1)!, words = new El('p');
      const links = [...sheet.innerHTML.matchAll(/<a [^>]*?href="([^"]+)"/g)].map(([, href]) => Object.assign(new El('a'), { href }));
      sheet.append(words, ...links);
      return { links, words };
    },
    /** The city map with the sample agents out on the street, and each way to pick one there. */
    async map() {
      const { CityOverlook } = await tsImport('./city/overlook.ts', import.meta.url) as typeof import('./city/overlook.ts');
      const agents = SAMPLES.map(({ id, provider, project }, i) => ({ id: `sshcode:${id}`, name: provider, title: provider, phase: 'Walking to work', position: new Vector3(i * 30, 0, 0), site: { repo: { name: project } } }));
      const map = new CityOverlook(new PerspectiveCamera(62), canvas as never, { free() {}, consumeMouse() {}, axes: () => ({ x: 0, y: 0 }) } as never,
        { groundY: () => 0, colliders: { topBelow: () => 0, resolve() {} } } as never,
        { start: 1, end: 9, events: agents.map((agent, i) => ({ id: i, at: 5, name: agent.name, residentId: agent.id, label: agent.phase, project: agent.id })), sample: () => agents } as never,
        { sites: () => [] } as never);
      const [residents] = hud.children, timeline = residents.querySelector('.city-view-history');
      const pass = (seconds = .4) => map.update(seconds, () => agents as never);
      const open = () => { map.close(); map.open(new Vector3()); map.showResidents(); pass(); };
      open();
      /** Pick one, and be sure that the map went with it. */
      const pick = (way: (agent: string) => void) => (id: string) => during(() => { way(`sshcode:${id}`); pass(); assert.equal(map.selected, `sshcode:${id}`); });
      return {
        map, open, pass, autoCamera: () => residents.querySelector('[data-director]').fire('click'),
        inTheList: pick((agent) => residents.querySelector('.city-view-list').children.find((row) => row.dataset.resident === agent)!.fire('click')),
        inTheTimeline: pick((agent) => { timeline.querySelector('.city-view-events').children.find((row) => row.title === agent)!.fire('click'); pass(); timeline.querySelector('[data-live]').fire('click'); }),
        onTheMap: pick((agent) => {
          const at = { pointerId: 1, button: 0, clientX: 640, clientY: 310 };
          tags.splice(0, 1, { dataset: { agent }, parentElement: { style: {}, getBoundingClientRect: () => ({ left: 600, right: 680, top: 300, bottom: 320 }) } });
          canvas.fire('pointerdown', at);
          canvas.fire('pointerup', at);
        }),
        fromActivity: pick((agent) => map.watch(agent)),
      };
    },
  };
}

test('the web demo counts a download that is pressed, by its kind', async () => {
  const { during, sheet } = await visit('web demo'), { links, words } = await sheet();
  assert.deepEqual(links.map((link) => [link.href.split('/').at(-1)!.replace(/\d+\.\d+\.\d+/, 'N'), ...during(() => link.fire('click'))]), [
    ['OpenWorld-N-mac-arm64.dmg', counted('demo_get', { what: 'mac-arm64' })],
    ['OpenWorld-N-mac-x64.dmg', counted('demo_get', { what: 'mac-x64' })],
    ['OpenWorld-N-windows-x64-setup.exe', counted('demo_get', { what: 'windows' })],
    ['openWorld#quick-start', counted('demo_get', { what: 'source' })],
    ['latest', counted('demo_get', { what: 'source' })],
    ['vN.zip', counted('demo_get', { what: 'source' })],
    ['windows-vN.zip', counted('demo_get', { what: 'source' })],
  ]);
  assert.deepEqual(during(() => words.fire('click')), [], 'the words between the links');
});

test('the web demo counts a sample agent that is followed, by its id, wherever it was picked', { skip }, async () => {
  const { inTheList, inTheTimeline, onTheMap, fromActivity } = await (await visit('web demo')).map();
  assert.deepEqual({ list: inTheList('waitlist'), timeline: inTheTimeline('plan'), map: onTheMap('bookings'), activity: fromActivity('price') }, {
    list: [counted('demo_sample', { id: 'waitlist' })], timeline: [counted('demo_sample', { id: 'plan' })],
    map: [counted('demo_sample', { id: 'bookings' })], activity: [counted('demo_sample', { id: 'price' })],
  });
  // The button, Activity and the voice say so at once: where the map cannot go along, you are taken to the building.
  assert.match(read('main.ts'), /async function followWork\(item: WorkItem\) \{\s+(?:\/\/[^\n]*\s+)*countFollow\(item\.id\);/);
});

test('a visit that follows one agent, however often, and downloads is one followed agent and one download', { skip }, async () => {
  const { sent, sheet, map: city } = await visit('web demo'), { inTheList, onTheMap, fromActivity } = await city(), { links } = await sheet();
  for (const pick of [inTheList, fromActivity, onTheMap]) pick('waitlist');
  links[0].fire('click');
  assert.deepEqual(sent, [counted('demo_sample', { id: 'waitlist' }), counted('demo_get', { what: 'mac-arm64' })]);
});

test('an agent that the camera goes to by itself is not one that somebody followed', { skip }, async () => {
  const { sent, map: city } = await visit('web demo'), { map, open, pass, autoCamera, onTheMap } = await city();
  pass(13);
  assert.deepEqual([map.selected, map.touring, sent], ['sshcode:fix', true, []], 'left alone');
  open();
  autoCamera();
  pass();
  assert.deepEqual([map.selected, map.touring, sent], ['sshcode:fix', false, []], 'Auto camera');
  assert.deepEqual(onTheMap('fix'), [counted('demo_sample', { id: 'fix' })], 'until somebody does');
});

test('the game you run yourself sends neither, and nothing else is counted anywhere', { skip }, async () => {
  const { during, sheet, map: city } = await visit('own copy'), { links } = await sheet(), { inTheList, inTheTimeline, onTheMap, fromActivity } = await city();
  assert.equal(links.length, 7);
  assert.deepEqual(during(() => links.forEach((link) => link.fire('click'))), []);
  assert.deepEqual([inTheList('waitlist'), onTheMap('bookings'), inTheTimeline('plan'), fromActivity('price')], [[], [], [], []]);
  const sources = (readdirSync(here, { recursive: true }) as string[]).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts')).map((f) => ({ f: f.replaceAll('\\', '/'), text: read(f) }));
  const all = (what: RegExp) => sources.flatMap(({ f, text }) => [...text.matchAll(what)].map((m) => `${f} ${m[1]}`)).sort();
  assert.deepEqual(all(/import (.+) from '@vercel\/analytics/g), ['boot.ts { inject }', 'demo.ts { track }']);
  assert.deepEqual(all(/\bcountDemo\(('\w+')/g), ["download.ts 'demo_get'", "work/demoFeed.ts 'demo_sample'"]);
});

test('the front page says what the web demo counts', () => {
  assert.match(read('landing', 'index.ts'), /The web demo counts page views, the sample agents you follow and the download links you press, [^.']*the app on your computer sends none of this\./);
});
