import assert from 'node:assert/strict';
import { test } from 'node:test';
import { goneOnWhite } from './logo.ts';

type Dot = [number, number, number, number];
const NOTHING: Dot = [0, 0, 0, 0], WHITE: Dot = [255, 255, 255, 255], BLACK: Dot = [0, 0, 0, 255], YELLOW: Dot = [255, 224, 0, 255], CYAN: Dot = [97, 218, 251, 255];
/** A picture of 48 by 48 dots, told dot by dot. */
const picture = (dot: (x: number, y: number) => Dot, n = 48) => Array.from({ length: n * n }, (_, i) => dot(i % n, Math.floor(i / n))).flat();
/** A thin sign in the middle: 2 dots wide and 24 high. */
const thin = (x: number, y: number) => (x === 23 || x === 24) && y >= 12 && y < 36;
const lines = (x: number, y: number) => x % 8 === 0 || y % 8 === 0;
/** Round corners, a fifth of its side. */
const cut = (x: number, y: number) => { const far = (v: number) => Math.max(0, 9.5 - v, v - 37.5); return Math.hypot(far(x), far(y)) > 9.6; };

test('a logo of white lines on nothing would not be seen on a white sign', () => {
  assert.equal(goneOnWhite(picture((x, y) => (lines(x, y) ? WHITE : NOTHING))), true);
  // (Its edges are drawn half see-through, and a dark dot or two make it no logo that one could read.)
  assert.equal(goneOnWhite(picture((x, y) => (x < 2 && y < 2 ? BLACK : lines(x, y) ? WHITE : (x + y) % 5 ? NOTHING : [255, 255, 255, 120]))), true);
  assert.equal(goneOnWhite(picture((x, y) => (cut(x, y) || thin(x, y) ? NOTHING : WHITE))), true, 'nor would a thin sign that is cut out of a white block');
  assert.equal(goneOnWhite(picture((x, y) => (Math.min(x, y, 47 - x, 47 - y) < 2 ? NOTHING : WHITE))), true, 'nor a plain white block: its shape is all there is to see');
  // (Corners of a seventh of its side, as an icon of an app has them.)
  assert.equal(goneOnWhite(picture((x, y) => (Math.hypot(Math.max(0, 6.5 - x, x - 40.5), Math.max(0, 6.5 - y, y - 40.5)) > 7 ? NOTHING : WHITE))), true, 'the same with round corners');
});

test('every other one stays on the light sign: dark, in color, or with a ground of its own', () => {
  for (const [what, logo] of Object.entries({
    'black on nothing': picture((x, y) => (lines(x, y) ? BLACK : NOTHING)), 'yellow on nothing': picture((x) => (x < 24 ? YELLOW : NOTHING)),
    'black on white': picture((x, y) => (lines(x, y) ? BLACK : WHITE)), 'color on white': picture((x, y) => (Math.hypot(x - 24, y - 24) < 14 ? CYAN : WHITE)),
    'one thin word on white': picture((x, y) => (thin(x, y) && y < 30 ? BLACK : WHITE)), 'the same with round corners': picture((x, y) => (cut(x, y) ? NOTHING : thin(x, y) && y < 30 ? BLACK : WHITE)),
  })) assert.equal(goneOnWhite(logo), false, what);
  // White all over: on no ground is there anything to see.
  assert.equal(goneOnWhite(picture(() => WHITE)), false);
  // One that may not be looked into, and one with nothing in it.
  assert.equal(goneOnWhite([]), false); assert.equal(goneOnWhite(picture(() => NOTHING)), false);
});
