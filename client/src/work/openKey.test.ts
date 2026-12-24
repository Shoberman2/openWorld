import assert from 'node:assert/strict';
import test from 'node:test';
import { openWithKey, stillHeld } from './openKey.ts';

test('the key that opens Activity presses nothing in it, and leaves other controls their own', () => {
  const press = (reached: boolean | null) => {
    const did: string[] = [], target = reached === null ? null : { matches: () => reached };
    openWithKey({ target: target as never, preventDefault: () => { did.push('prevented'); } }, () => { did.push('opened'); });
    return did;
  };
  assert.deepEqual(press(null), ['prevented', 'opened']);
  assert.deepEqual(press(false), ['prevented', 'opened']);
  // On a button somebody tabbed to, Enter is that button's.
  assert.deepEqual(press(true), []);
  // From a VR controller there is no key.
  let opened = 0;
  openWithKey(undefined, () => { opened++; });
  assert.equal(opened, 1);
  assert.deepEqual([['Enter', true], ['Enter', false], [' ', true], ['Tab', true]].map(([key, repeat]) => stillHeld({ key, repeat } as never)), [true, false, false, false]);
});

test('a key handler gets the key it is for, and the game itself stops only Tab', async () => {
  const on = new Map<string, (e: unknown) => void>(), target = { addEventListener: (k: string, fn: (e: unknown) => void) => { if (!on.has(k)) on.set(k, fn); } };
  Object.assign(globalThis, { window: target, document: target, localStorage: { getItem: () => null, setItem() {} }, Element: class {}, HTMLElement: class {} });
  const { Input } = await import('../input.ts');
  const input = new Input(target as never), got: unknown[] = [];
  input.onPress('Enter', (e) => { got.push(e); });
  let prevented = 0;
  const key = (code: string, repeat = false) => ({ code, key: code, repeat, target: null, preventDefault() { prevented++; } });
  const enter = key('Enter');
  on.get('keydown')!(enter);
  on.get('keydown')!(key('Enter', true));
  on.get('keydown')!(key('Space'));
  assert.deepEqual([got, prevented], [[enter], 0]);
});
