import { test } from 'node:test';
import assert from 'node:assert/strict';
import { along, boats, CHANNEL, FERRY, lengthOf } from './harbor-routes.ts';

const MIN = 60_000, m = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => Math.hypot((a.lat - b.lat) * 111_195, (a.lon - b.lon) * 111_195 * Math.cos(40.67 * Math.PI / 180));

test('a ferry leaves Whitehall and St. George every half hour and is across in 25 minutes', () => {
  assert.ok(Math.abs(lengthOf(FERRY) - 8300) < 500, 'the crossing is a little over five miles');
  const at = (min: number) => boats(min * MIN).filter((b) => b.kind === 'ferry'), manhattan = { lat: FERRY[0][0], lon: FERRY[0][1] }, island = { lat: FERRY.at(-1)![0], lon: FERRY.at(-1)![1] };
  for (const min of [0, 30, 60]) { const [a, b] = at(min + 0.01); assert.ok(Math.min(m(a, manhattan), m(b, manhattan)) < 5 && Math.min(m(a, island), m(b, island)) < 5, `one at each end at ${min}`); }
  for (const min of [26, 29, 56]) for (const b of at(min)) { assert.equal(b.moving, false); assert.ok(Math.min(m(b, manhattan), m(b, island)) < 5); }
});

test('nothing on the water jumps, and all of it looks the way it goes', () => {
  for (let min = 0; min < 180; min += 0.5) {
    const a = boats(min * MIN), b = boats((min + 1 / 60) * MIN);
    if (a.length !== b.length) continue;
    a.forEach((s, i) => {
      const e = b[i], d = m(s, e); assert.ok(d < 9, `${s.kind} at ${min}: ${d.toFixed(1)} m in a second`);
      if (d < 3) return;
      const go = Math.atan2((e.lon - s.lon) * Math.cos(40.67 * Math.PI / 180), -(e.lat - s.lat)); assert.ok(Math.abs(Math.atan2(Math.sin(go - s.heading), Math.cos(go - s.heading))) < 0.75, `${s.kind} at ${min}`);
    });
  }
});

test('a ship keeps to its right', () => {
  const mid = along(CHANNEL, 15_000), right = along(CHANNEL, 15_000, 45);
  assert.ok(Math.abs(m(mid, right) - 45) < 1); assert.ok(right.lon > mid.lon, 'coming in, to the east of the middle of the Narrows');
});
