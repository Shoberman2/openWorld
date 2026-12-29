import assert from 'node:assert/strict';
import { test } from 'node:test';

// Only the few things of a browser that Input asks for. The mouse is let go the way a browser does it: the event comes, whoever wished it.
class Spot extends EventTarget { classList = { toggle() {} }; requestPointerLock() { doc.pointerLockElement = this; doc.dispatchEvent(new Event('pointerlockchange')); } }
const doc = Object.assign(new EventTarget(), { pointerLockElement: null as unknown, front: true, body: new Spot(), hasFocus() { return doc.front; }, exitPointerLock() { doc.pointerLockElement = null; doc.dispatchEvent(new Event('pointerlockchange')); } });
Object.assign(globalThis, { document: doc, window: Object.assign(new EventTarget(), {}), localStorage: { getItem: () => null, setItem() {} } });
const key = (type: string, code: string) => { (globalThis as unknown as { window: EventTarget }).window.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { code, key: code, repeat: false })); };

test('Escape that takes the mouse from the street is heard, and nothing else that lets go of it is', async () => {
  const { Input } = await import('./input.ts');
  const canvas = new Spot(), input = new Input(canvas as unknown as HTMLCanvasElement);
  let heard = 0;
  input.onEscape = () => { heard++; };
  const hold = () => { input.lock(); assert.equal(input.locked, true); };
  hold(); doc.exitPointerLock();
  assert.equal(heard, 1, 'the browser let go for Escape');
  hold(); input.free();
  hold(); input.setEnabled(false); input.setEnabled(true);
  hold(); key('keydown', 'AltLeft'); assert.equal(input.locked, false); key('keyup', 'AltLeft');
  assert.equal(heard, 1, 'for the map, a panel or Alt we let go ourselves');
  input.free(); hold(); doc.front = false; doc.exitPointerLock(); doc.front = true;
  assert.equal(heard, 1, 'another window came to the front');
  hold(); doc.exitPointerLock();
  assert.equal(heard, 2, 'and Escape is heard again after all of that');
});
