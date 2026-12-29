import assert from 'node:assert/strict';
import test from 'node:test';

const load = async (saved: object, turn: number) => {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => JSON.stringify(saved), setItem() {} } });
  return await import(`./keymap.ts?${turn}`) as typeof import('./keymap.ts');
};

test('0 and Home reset the view, + and - zoom, and no two actions share a key', async () => {
  const { ACTIONS, keymap } = await load({}, 1);
  assert.deepEqual(['Digit0', 'Home', 'Equal', 'NumpadAdd', 'Minus', 'NumpadSubtract', 'KeyV', 'KeyM'].map((k) => keymap.translate(k)), ['Digit0', 'Digit0', 'Equal', 'Equal', 'Minus', 'Minus', 'KeyV', 'KeyM']);
  const all = ACTIONS.flatMap((a) => a.defaults.filter(Boolean));
  assert.equal(new Set(all).size, all.length);
});

test('+ and - zoom wherever they are on a keyboard', async () => {
  const { keymap } = await load({}, 3), way = (code: string, key: string) => keymap.zooms({ code, key });
  // America, a number pad, Germany, Sweden and France.
  assert.deepEqual([way('Equal', '='), way('Equal', '+'), way('Minus', '-'), way('NumpadAdd', '+'), way('NumpadSubtract', '-')], [1, 1, -1, 1, -1]);
  assert.deepEqual([way('BracketRight', '+'), way('Slash', '-'), way('Minus', '+'), way('Minus', 'ß'), way('Digit6', '-')], [1, -1, 1, -1, -1]);
  assert.deepEqual([way('KeyW', 'w'), way('Slash', '/'), way('Digit0', '0')], [0, 0, 0]);
  // Keys that were chosen in Settings are the ones that count, for zooming and for anything else.
  const chosen = (await load({ 'zoom-in': ['KeyP', null], wave: ['Slash', null] }, 4)).keymap;
  assert.deepEqual([chosen.zooms({ code: 'KeyP', key: 'p' }), chosen.zooms({ code: 'BracketRight', key: '+' }), chosen.zooms({ code: 'Slash', key: '-' }), chosen.zooms({ code: 'Minus', key: '-' })], [1, 0, 0, -1]);
});

test('a key you had already put on something else stays there', async () => {
  const { keymap } = await load({ wave: ['Digit0', null], jump: ['Space', 'Minus'] }, 2);
  assert.equal(keymap.translate('Digit0'), 'KeyG');
  assert.equal(keymap.translate('Minus'), 'Space');
  assert.equal(keymap.translate('Home'), 'Digit0');
  assert.equal(keymap.label('reset-view'), 'Home');
});
