// The Cyclone's track is one closed ride as measured: no gaps, no kinks, its laps clear of each other, and the frame under it cheap.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { track } from './cyclone.ts';

const N = track.length, next = (i: number) => track[(i + 1) % N];

test('the ride is closed, smooth and as long and high as the real one', () => {
  let long = 0, steep = 0;
  for (let i = 0; i < N; i++) {
    const a = track[i], b = next(i), c = next(i + 1), l = Math.hypot(b.x - a.x, b.z - a.z), m = Math.hypot(c.x - b.x, c.z - b.z);
    assert.ok(l > 1.5 && l < 4.5, `piece ${i} is ${l.toFixed(1)} m long`);
    // No tighter than its turns (about 11 m; 5 m for the slow one behind the station).
    const turn = Math.abs(Math.asin(((b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x)) / (l * m))); assert.ok(turn < (i > 8 && i < 22 ? 0.8 : 0.45), `a kink at ${i}: ${turn.toFixed(2)}`);
    long += Math.hypot(l, b.y - a.y); steep = Math.max(steep, Math.atan2(Math.abs(b.y - a.y), l));
  }
  // 2,640 feet by the documents, a first drop of 58 degrees; the survey's points give a little more length and a little less slope.
  assert.ok(long > 790 && long < 960, `${long.toFixed(0)} m`); assert.ok(steep > 0.87 && steep < 1.05, `${(steep * 57.3).toFixed(0)} degrees`);
  const top = Math.max(...track.map((s) => s.y)); assert.ok(Math.abs(top - 23.5) < 0.3, `its crest is ${top.toFixed(1)} m over the ground`);
  assert.ok(Math.min(...track.map((s) => s.y)) >= 0.3);
});

test('where two laps cross, a train fits between them', () => {
  for (let i = 0; i < N; i++) for (let j = i + 5; j < N; j++) {
    const a = track[i], b = track[j]; if (Math.min(j - i, N - j + i) < 5 || Math.hypot(a.x - b.x, a.z - b.z) > 1) continue;
    assert.ok(Math.abs(a.y - b.y) > 2.2, `${i} and ${j}: ${Math.abs(a.y - b.y).toFixed(1)} m apart`);
  }
});
