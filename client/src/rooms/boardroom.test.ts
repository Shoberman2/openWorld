// The control room: the operator at his round desk and everyone else at the long table, the same ways out and the same
// words as ever, and a board that shows what it is given and nothing once that is taken away. The real room, without a browser.
import assert from 'node:assert/strict';
import * as nodeModule from 'node:module';
import test from 'node:test';
import * as THREE from 'three';
import type { RoomOccupant } from './index.ts';
import type { BoardBusiness } from './studioBoard.ts';

const hooks = (nodeModule as unknown as { registerHooks?: (h: object) => void }).registerHooks;
const words: string[] = [];
const g = new Proxy({} as Record<PropertyKey, unknown>, { set: (t, k, v) => { t[k] = v; return true; }, get: (t, k) => (k in t ? t[k] : k === 'canvas' ? { width: 3680, height: 940 } : k === 'fillText' ? (s: string) => { words.push(s); } : k === 'measureText' ? (s: string) => ({ width: String(s).length * 8 }) : () => ({ addColorStop() {} })) });
const drawn = () => words.splice(0);

test('the control room', { skip: hooks ? false : 'this Node cannot stand in for the page' }, async (t) => {
  Object.assign(globalThis, { window: globalThis, document: { createElement: () => ({ width: 0, height: 0, getContext: () => g }), documentElement: {} }, Image: class {}, getComputedStyle: () => ({ getPropertyValue: () => '' }), devicePixelRatio: 1, matchMedia: () => ({ matches: false, addEventListener() {} }), addEventListener() {}, location: { search: '', href: 'http://localhost/', pathname: '/', host: 'localhost' } });
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => null, setItem() {}, removeItem() {} } });
  hooks!({ resolve: (name: string, at: object, next: (name: string, at: object) => unknown) => {
    const stub = /\.css$/.test(name) ? ''
      // (The city outside its windows takes a graphics card.)
      : /\/cityView\.ts$/.test(name) ? 'export class FloorViews { show() { return false; } dispose() {} }' : /\/reflect\.ts$/.test(name) ? 'export const reflectOut = () => "";' : null;
    return stub === null ? next(name, at) : { url: `data:text/javascript,${encodeURIComponent(stub)}`, format: 'module', shortCircuit: true };
  } });
  const { buildBoardroom } = await import('./boardroom.ts'), { setPref } = await import('../prefs.ts');
  const chief: RoomOccupant & { thinking?: boolean } = { id: 'master', name: 'The operator', seed: 11, action() {}, task: 'Nobody is at work', accent: 1, resting: true, label: 'Talk', lead: true };
  const worker = (i: number): RoomOccupant => ({ id: `w${i}`, name: `Worker ${i}`, seed: i, action() {}, task: 'Fix the date picker', accent: 2 });
  let people: RoomOccupant[] = [chief], businesses: BoardBusiness[] = [{ name: 'Bakery', state: 'running', words: '2 working' }];
  const room = buildBoardroom({ people: () => people, businesses: () => businesses, night: () => 0 });
  const player = { position: room.spawn.clone(), vel: new THREE.Vector3(), mode: 'walk' as never }, wait = (s: number) => { for (let i = 0; i < s * 20; i++) room.update(0.05, player); };
  const bot = (id: string) => { const at = room.occupantSpots!().find((s) => s.id === id)!.position; return room.scene.children.filter((c) => c.name === 'bot').sort((a, b) => a.position.distanceTo(at) - b.position.distanceTo(at))[0]; };

  await t.test('the way out and the words at the door are what they were', () => {
    const [door] = room.interactions();
    assert.deepEqual([door.id, door.label, door.sub], ['boardroom:door', 'Go outside', 'Back to the street']);
    let left: unknown[] = [];
    room.onExit = (...how: unknown[]) => { left = how; };
    door.action();
    assert.deepEqual(left, ['door', 0]);
    assert.ok(room.spawn.distanceTo(door.position) < door.radius, 'you come in at the door');
  });

  await t.test('he is alone at first, at the round desk, and you can talk to him from before it', () => {
    const him = room.interactions().find((i) => i.id === 'room-agent:master')!;
    assert.deepEqual([him.label, him.sub], ['Talk', 'Nobody is at work']);
    // How it all stands is what it is now, also while you are in here, and at once when private projects are hidden.
    chief.task = '2 need you, 3 working'; wait(.6); assert.equal(him.sub, '2 need you, 3 working');
    chief.task = 'Nobody is at work'; room.redraw!(); assert.equal(him.sub, 'Nobody is at work');
    const visit = buildBoardroom({ people: () => people, arrive: 'desk' }), there = visit.interactions().find((i) => i.id === 'room-agent:master')!;
    assert.ok(visit.spawn.distanceTo(there.position) < there.radius, 'a visit puts you within reach of him');
    visit.dispose();
  });

  await t.test('nobody is put into a wall, a table or a chair', () => {
    for (const arrive of ['door', 'desk'] as const) {
      const r = buildBoardroom({ people: () => people, arrive }), at = r.spawn.clone();
      r.world.colliders.resolve(at, 0.35);
      assert.ok(at.distanceTo(r.spawn) < 0.01, arrive);
      assert.equal(r.world.colliders.topBelow(r.spawn.x, r.spawn.z, 0.1), -Infinity);
      r.dispose();
    }
  });

  await t.test('whoever else works here sits at the long table, up to six of them, each at a place of their own', () => {
    people = [chief, ...Array.from({ length: 9 }, (_, i) => worker(i + 1))];
    wait(1);
    const spots = room.occupantSpots!();
    assert.deepEqual(spots.map((s) => s.id), ['master', 'w1', 'w2', 'w3', 'w4', 'w5', 'w6']);
    spots.forEach((a, i) => spots.slice(i + 1).forEach((b) => assert.ok(a.position.distanceTo(b.position) > 1, `${a.id} and ${b.id}`)));
    assert.equal(room.interactions().find((i) => i.id === 'room-agent:w1')!.label, 'See this work');
    assert.ok(bot('master').scale.x > bot('w1').scale.x, 'whose room it is, is a little larger');
    people = [chief];
    wait(1);
    assert.equal(room.scene.children.filter((c) => c.name === 'bot').length, 1, 'and they leave');
  });

  await t.test('the board shows what it is given, asks again when told to, and is empty when there is nothing', () => {
    assert.ok(drawn().includes('Bakery'));
    businesses = [{ name: 'Calendar', state: 'needs_you', words: '1 needs you' }];
    wait(2);
    assert.deepEqual(drawn(), [], 'it does not ask by itself');
    room.redraw!();
    assert.deepEqual(drawn().filter((w) => w !== 'Operations'), ['1 needs you', 'Calendar']);
    businesses = [];
    room.redraw!();
    assert.deepEqual(drawn(), [], 'not a word: only the mark');
    const without = buildBoardroom({ people: () => people });
    assert.deepEqual(drawn(), []);
    without.dispose();
  });

  await t.test('it turns to evening with the city, and goes without a trace', () => {
    let night = 0;
    const r = buildBoardroom({ people: () => people, night: () => night }), lamps = () => r.scene.children.filter((c) => (c as THREE.PointLight).isPointLight && c.visible).length;
    r.update(0.6, player);
    assert.equal(lamps(), 0);
    night = 1;
    r.update(0.6, player);
    assert.ok(lamps() > 2);
    r.dispose();
  });

  await t.test('the board follows the colors of the page while you are in here, and no longer', () => {
    businesses = [{ name: 'Bakery', state: 'failed', words: 'Failed' }];
    drawn();
    setPref('chatTheme', 'dark');
    assert.equal(drawn().filter((w) => w === 'Bakery').length, 1);
    room.dispose();
    setPref('chatTheme', 'light');
    assert.deepEqual(drawn(), []);
  });
});
