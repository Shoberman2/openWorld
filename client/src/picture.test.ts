// A picture is painted when the graphics card asks for it, once for all that is asked in one go, and not kept after that.
import assert from 'node:assert/strict';
import test from 'node:test';
import { pictureOf } from './picture.ts';

test('painted when it is asked for, let go of after that, and painted again when it is asked for again', async () => {
  const made: { width: number; height: number }[] = [], paint = () => { const c = { width: 1200, height: 256 }; made.push(c); return c as HTMLCanvasElement; };
  const t = pictureOf(paint), copy = t.clone();
  assert.equal(made.length, 0, 'nobody asked yet');
  assert.ok(t.version > 0, 'the card is told that there is something to ask for');
  const c = t.image as HTMLCanvasElement;
  assert.equal(t.image, c); assert.equal(copy.image, c, 'one for all that share it');
  assert.deepEqual([made.length, c.width, c.height], [1, 1200, 256]);
  await null;
  assert.deepEqual([c.width, c.height], [0, 0], 'its memory is given back');
  assert.notEqual(copy.image, c);
  assert.equal(made.length, 2);
});
