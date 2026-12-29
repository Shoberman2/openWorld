// The start screen: what it says, where in New York you start, and which ways lead past it.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

const kept = new Map<string, string>(), here = new Map<string, string>(), body = new Set<string>();
const store = (m: Map<string, string>) => ({ getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } });
let loads = 0;
Object.assign(globalThis, { window: globalThis, location: { search: '', href: 'http://localhost/', reload: () => { loads++; } }, history: { replaceState() {} }, document: { body: { classList: { contains: (c: string) => body.has(c) } } } });
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: store(kept) });
Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: store(here) });
const { CITY_PLACES, START_PLACE, inNewYork, sameSpot } = await import('../../../shared/nyc.ts'), { goingOn, linked } = await import('./lobby.ts');
const { choices, comeBack, goneIn, home, jumpTo, matching, pictureOf, rebuild, settle, takeBack, takeJump, thisPlace, tryAgain, visitIn } = await import('./where.ts'), { loadSession, saveSession, shutRooms } = await import('../session.ts');
/** An address of your own, a place that an earlier version could be in, and two of the list. */
const corner = { name: '350 Bedford Avenue', label: '350 Bedford Avenue, Williamsburg, Brooklyn', lat: 40.7125, lon: -73.9626, kind: 'house' }, lisbon = { name: 'Lisbon', label: 'Lisbon, Portugal', lat: 38.7167, lon: -9.1333, countryCode: 'pt', kind: 'city' };
const harlem = CITY_PLACES.find((c) => c.id === 'harlem')!.place, times = CITY_PLACES.find((c) => c.id === 'times-square')!.place;
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('it says what is going on in one or two sentences', () => {
  const say = (working: number, needs: number, hidden = false) => goingOn({ working, needs, studio: true, hidden });
  assert.equal(say(3, 2, true), 'Private work is hidden.');
  assert.deepEqual([say(0, 0), say(1, 0), say(6, 2), say(0, 1), say(0, 12)],
    ['Nobody is working right now.', '1 agent is working.', '6 agents are working. 2 things need you.', '1 thing needs you.', '12 things need you.']);
});

test('what is linked is one line, however much there is', () => {
  assert.deepEqual([linked([]), linked(['Operations']), linked(['Codex', 'Claude Code']), linked(['a', 'b', 'c', 'd']), linked(['a', 'b', 'c', 'd', 'e']), linked(['a', 'a'])],
    ['', 'Operations is connected', 'Codex and Claude Code are connected', 'a, b, c and d are connected', 'a, b, c and 2 more are connected', 'a is connected']);
});

test('you start in front of the Plaza Hotel, in a place everybody knows, or at an address of your own that comes before them', () => {
  assert.deepEqual([home(), home().name, choices().length, choices()[0]], [START_PLACE, 'Grand Army Plaza', CITY_PLACES.length, { name: 'Grand Army Plaza', short: 'The Plaza Hotel, by Central Park', place: START_PLACE, here: true }]);
  settle(harlem);
  assert.deepEqual([home(), choices().filter((c) => c.here).map((c) => c.name), choices().length], [harlem, ['Harlem'], CITY_PLACES.length]);
  settle(corner);
  assert.deepEqual([home(), choices()[0], choices().length], [corner, { name: '350 Bedford Avenue', short: 'Williamsburg, Brooklyn', place: corner, here: true }, CITY_PLACES.length + 1]);
  assert.equal(choices().filter((c) => c.here).length, 1);
  for (const c of CITY_PLACES) assert.ok(inNewYork(c.place) && c.short.length < 40 && c.place.label.startsWith(`${c.place.name}, `), c.short);
  // An earlier visit is in this place when it began on the same spot, whatever else was written down of it.
  assert.deepEqual([sameSpot({ ...corner, name: 'Bedford' } as never, corner), sameSpot(harlem, corner)], [true, false]);
});

test('typing goes through the places everybody knows, by the beginnings of their words', () => {
  settle(START_PLACE);
  const found = (typed: string) => matching(choices(), typed).map((c) => c.name);
  assert.equal(found('').length, CITY_PLACES.length);
  assert.deepEqual([found('har'), found('harl'), found('  WASHINGTON sq'), found('dumbo'), found('ferry staten'), found('brook heights')], [['Harlem', 'Lower Manhattan'], ['Harlem'], ['Greenwich Village'], ['DUMBO'], ['St. George'], ['Brooklyn Heights']]);
  assert.deepEqual([found('arlem'), found('Lisbon'), found('Default City')], [[], [], []]);
});

test('a place that an earlier version kept somewhere else in the world becomes the first one, without a word', () => {
  const old = { name: 'Default City', label: 'Default City', lat: 31, lon: -68, kind: 'city' };
  for (const was of [lisbon, old, { ...harlem, lat: 40.744, lon: -74.0324, name: 'Hoboken' }, 'nyc', 'classic', 7, null, [], {}, { name: 'x', lat: '40.76', lon: null }]) {
    kept.clear(); here.clear();
    const text = JSON.stringify(was);
    kept.set('openworld.place', text);
    assert.equal(home(), START_PLACE, text);
    assert.deepEqual(JSON.parse(kept.get('openworld.place')!), START_PLACE, 'and from now on it is kept');
    here.set('openworld.here', text); assert.equal(thisPlace(), START_PLACE, text);
    here.set('openworld.jump', JSON.stringify({ to: was })); assert.equal(takeJump(), null, text);
  }
  kept.set('openworld.place', 'not json'); assert.equal(home(), START_PLACE);
  // One in the city that an earlier version kept is still there. (What it knew of its country is not needed any more.)
  kept.set('openworld.place', JSON.stringify({ ...corner, countryCode: 'us' })); assert.deepEqual(home(), corner);
  // Nor is there a way back into a visit that was somewhere else.
  const visit = { v: 1, start: corner, lat: 40.7125, lon: -73.9626, agl: 0, facing: 0, inside: null, hour: 11, label: 'Bedford Avenue', savedAt: Date.now() };
  const left = (more: object) => { kept.set('openworld.session', JSON.stringify({ ...visit, ...more })); return loadSession(); };
  assert.deepEqual(left({})?.start, corner);
  for (const more of [{ start: lisbon }, { start: 'nyc' }, { start: old, lat: 31, lon: -68 }, { lat: 38.7, lon: -9.1 }, { lat: undefined, lon: undefined, x: 4, z: 9 }]) assert.equal(left(more), null, JSON.stringify(more));
  kept.clear(); here.clear();
});

test('another place is another page, which opens straight in it, once', () => {
  loads = 0;
  jumpTo(times);
  assert.deepEqual([loads, home().name, takeJump(), takeJump()], [1, 'Times Square', times, null]);
  for (const kept of ['{"to":{"lat":"x"}}', '{"lat":1,"lon":2}', '{}', 'null', 'not json']) { here.set('openworld.jump', kept); assert.equal(takeJump(), null, kept); }
  jumpTo(corner); assert.deepEqual([takeJump(), JSON.parse(kept.get('openworld.place')!)], [corner, corner]);
});

test('a visit is gone on with where it began, and not once another place was picked', () => {
  const visit = { start: START_PLACE, label: 'Fifth Avenue' };
  settle(START_PLACE); assert.equal(visitIn(visit, thisPlace()), visit); assert.equal(visitIn(null, thisPlace()), null);
  // Another one was picked from inside. The page is loaded again before that has opened: it is still that one that opens, and where you start.
  here.set('openworld.inside', 'in'); jumpTo(times); assert.deepEqual([takeJump()?.name, takeBack(true)], ['Times Square', true]);
  assert.deepEqual([takeJump(), takeBack(true), thisPlace().name, visitIn(visit, thisPlace()), home().name], [null, true, 'Times Square', null, 'Times Square']); here.clear();
});

test('each window is in a place of its own, whatever was picked in another one since', () => {
  const visit = { start: harlem }, other = new Map<string, string>(), swap = () => { const mine = [...here]; here.clear(); for (const [k, v] of other) here.set(k, v); other.clear(); for (const [k, v] of mine) other.set(k, v); };
  settle(harlem); here.set('openworld.inside', 'in');
  swap(); jumpTo(times); assert.deepEqual([thisPlace().name, home().name], ['Times Square', 'Times Square']);
  // The first one is loaded again: it is where it was, and you start where you said last.
  swap(); assert.deepEqual([takeBack(true), thisPlace().name, visitIn(visit, thisPlace()), home().name], [true, 'Harlem', visit, 'Times Square']);
  // A new window opens where you start.
  here.clear(); assert.equal(thisPlace().name, 'Times Square'); here.set('openworld.here', 'not json'); assert.equal(thisPlace().name, 'Grand Army Plaza'); here.clear();
});

test('a page that is loaded again from inside of the city leads back there, and any other opens on the start screen', () => {
  loads = 0;
  assert.equal(takeBack(true), false, 'nobody was in yet');
  // Something stopped it before that: the same way once more. What is kept is an earlier visit then, maybe in another place.
  let same = 0; const again = tryAgain(() => { same++; });
  again(); assert.deepEqual([same, loads, takeBack(false)], [1, 0, false]);
  goneIn();
  assert.deepEqual([takeBack(true), takeBack(true), takeBack(true)], [true, true, true], 'loaded again by hand, however often, also before you have arrived again');
  assert.deepEqual([takeBack(false), takeBack(true)], [false, false], 'opened anew');
  // Once you were in, another try leads back to where you are.
  again(); assert.deepEqual([same, loads, takeBack(false)], [1, 1, true]); here.clear(); loads = 0;
  // Something the city is built with was changed in Settings: where that was changed is where you are.
  let went = 0;
  comeBack(() => { went++; });
  assert.deepEqual([went, takeBack(false)], [1, true]);
  rebuild(); assert.deepEqual([loads, takeBack(false)], [1, true]); here.clear();
  body.add('at-start');
  rebuild(); assert.deepEqual([loads, takeBack(false)], [2, false]);
  body.clear();
});

test('once private work is hidden, no room of a project is gone back to, and none is named', () => {
  const start = START_PLACE, visit = { start, lat: 40.7652, lon: -73.9721, agl: 0, facing: 1, inside: { kind: 'hq' as const, repo: 'harbor', floor: 1 }, hour: 11, label: 'Inside Harbor HQ, floor 2', street: true };
  saveSession(visit); const then = loadSession()!; assert.deepEqual([then.inside?.kind, then.label], ['hq', 'Inside Harbor HQ, floor 2']);
  const real = Date.now; Date.now = () => then.savedAt + 5000;
  try {
    shutRooms(); const now = loadSession()!; assert.deepEqual(now, { ...then, inside: null, label: 'Grand Army Plaza' }, 'and it is as long ago as it was');
    // The page is still in there when it is left a moment later.
    saveSession(visit); assert.deepEqual([loadSession()!.inside, loadSession()!.label, loadSession()!.savedAt - then.savedAt], [null, 'Grand Army Plaza', 5000]); assert.doesNotMatch([...kept.values()].join(), /Harbor/i);
    saveSession({ ...visit, inside: null, label: 'Harbor Street, Queens' }); assert.equal(loadSession()!.label, 'Harbor Street, Queens');
    saveSession({ ...visit, inside: { kind: 'home' }, label: 'Home' }); assert.equal(loadSession()!.inside?.kind, 'home');
  } finally { Date.now = real; }
});

test('New York has its picture, by day and by night', () => {
  const files = [pictureOf(false), pictureOf(true)].map((url) => /^url\("(.+)"\)$/.exec(url)![1]);
  assert.deepEqual(files, ['/start/nyc.webp', '/start/nyc-night.webp']);
  for (const file of files) assert.ok(existsSync(new URL(`../../public${file}`, import.meta.url)), file);
});

test('on your own computer the start screen comes first, and the website keeps its page', () => {
  const boot = read('../boot.ts'), landing = read('../landing/index.ts'), start = read('./index.ts');
  assert.match(boot, /\nif \(DEMO\) installLanding\(first\); else installStart\(first\);\n/);
  // Nothing of the website is on it, and what only your own computer has is not on the website.
  assert.doesNotMatch(start, /How it works|Questions|Download|Watch Your AI/);
  assert.doesNotMatch(landing, /gh-status|token-form|lp-setup|lp-resume|signInWithGitHub/);
  // The words of its controls.
  for (const words of ['Enter the city', 'Continue where you left off', 'Where to', 'Settings', 'Where To?', 'Search', 'Back']) assert.ok(start.includes(words), words);
});
