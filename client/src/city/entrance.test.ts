// The front door of a project: the name over it is on its board as a whole, and its lobby comes and goes with the building.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';

/** How wide a letter is, for its size. */
let wide = 0.6;
let painted: { ch: string; from: number; to: number }[] = [];
const pen = () => ({
  font: '',
  measureText(t: string) { return { width: t.length * wide * parseFloat(this.font.split(' ')[1]) }; },
  fillText(ch: string, x: number) { painted.push({ ch, from: x, to: x + this.measureText(ch).width }); },
  createLinearGradient: () => ({ addColorStop() {} }),
});
const page = { dataset: {}, style: {}, addEventListener() {} };
Object.assign(globalThis, {
  location: { search: '', href: 'http://localhost/' }, window: globalThis, addEventListener() {}, localStorage: { getItem: () => null, setItem() {} },
  document: { documentElement: page, body: page, addEventListener() {}, createElement: () => { const g = pen(); return { ...page, width: 0, height: 0, getContext: () => g }; } },
});
const { buildEntrance, forgetEntrance, lettering, updateEntrances } = await import('./entrance.ts');

/** Paints one, and says how wide its board is and where the letters are on it. */
const paint = (sign: ReturnType<typeof lettering>, which: 'metal' | 'halo') => { painted = []; const board = (sign[which].image as HTMLCanvasElement).width; return { board, letters: painted }; };

test('a name is in the middle of a board that is as wide as it needs, and no letter of it is cut off', async () => {
  for (const name of ['Go', 'OpenWorld', 'A Project With A Rather Long Name', 'x'.repeat(55)]) for (const late of [0.6, 0.63, 0.7, 0.5]) {
    wide = 0.6;
    const sign = lettering(name);
    // (The letters that it is painted in are others than those that it was measured in.)
    wide = late;
    for (const which of ['metal', 'halo'] as const) {
      const { board, letters } = paint(sign, which), left = letters[0].from, right = board - letters.at(-1)!.to;
      assert.equal(letters.map((l) => l.ch).join(''), name.toUpperCase());
      assert.ok(left > 0 && right > 0, `${name.slice(0, 20)}, ${late}: ${Math.round(left)} and ${Math.round(right)} beside it`);
      assert.ok(Math.abs(left - right) < 1, 'in the middle');
      assert.equal(board / 2048, sign.share);
      if (late === 0.6 && board < 2048) assert.ok(left >= 72 && left < 150, 'with room for its shine, and not much more');
    }
    await null;
  }
});

test('when its building is taken out of the city the lobby goes with it, and it is there again when that comes back', () => {
  const scene = new THREE.Scene(), city = new THREE.Group(), you = new THREE.Vector3(0, 0, 10);
  const building = (name: string, x: number) => {
    const group = new THREE.Group();
    group.add(buildEntrance({ door: new THREE.Vector3(x, 0, 0), out: new THREE.Vector3(0, 0, 1), wallLen: 20, maxH: 30, tier: 'tower', name, brand: '#6b7a8f', logo: new THREE.Texture(), seed: 7 }));
    city.add(group);
    return group;
  };
  scene.add(city);
  const a = building('One', 0); building('Two', 60);
  /** The walls of all lobbies are drawn as one: where they stand. */
  const walls = () => {
    for (let t = 0; t < 1; t += 0.05) updateEntrances(0.05, you);
    const all = city.children.filter((o) => o.name === 'entrances-shared'), box = new THREE.Box3().setFromObject(all[0]);
    assert.equal(all.length, 1);
    return [box.min.x < 10, box.max.x > 50];
  };
  assert.deepEqual(walls(), [true, true]);
  a.removeFromParent();
  assert.deepEqual(walls(), [false, true]);
  assert.ok(!a.children.some((o) => o.name === 'entrances-shared'), 'and is not built for nobody');
  city.add(a);
  assert.deepEqual(walls(), [true, true]);
  // One that is gone for good is forgotten.
  forgetEntrance(a);
  assert.deepEqual(walls(), [false, true]);
  // And as long as nothing comes or goes, nothing is built anew.
  const shared = city.children.find((o) => o.name === 'entrances-shared');
  walls();
  assert.equal(city.children.find((o) => o.name === 'entrances-shared'), shared);
});
