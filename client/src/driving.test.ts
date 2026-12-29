import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bend, blink, cruise, follow, press, slowFor, stopping, turnBy, type Pedals } from './driving.ts';

const car = (speed = 0): Pedals => ({ speed, accel: 0, brake: false });
for (const dt of [1 / 60, 1 / 30, 1 / 20]) {
  test(`a car pulls away and comes to a stand at the line without a jolt (${Math.round(1 / dt)} frames a second)`, () => {
    const c = car();
    let s = 0, hardest = 0, lit = 0, dark = 0, last = 0, jolt = 0;
    for (let t = 0; t < 40; t += dt) {
      const left = 220 - s;
      press(c, Math.min(cruise(c.speed, 12, 3), slowFor(c.speed, left)), dt);
      s += c.speed * dt;
      hardest = Math.min(hardest, c.accel);
      if (t > 1) jolt = Math.max(jolt, Math.abs(c.accel - last) / dt);
      last = c.accel;
      if (c.speed > 1 && c.accel < -1.2) { assert.ok(c.brake, 'it brakes with its lamps lit'); lit++; }
      if (c.accel > 0.2) { assert.ok(!c.brake, 'and pulls away with them dark'); dark++; }
    }
    assert.ok(s > 219 && s < 220.15, `stood at ${s.toFixed(2)}`);
    assert.equal(c.speed, 0);
    assert.ok(c.brake, 'held at the line, its brake lamps stay lit');
    assert.ok(hardest > -3.8 && lit > 0 && dark > 0, `braked at ${hardest.toFixed(1)}`);
    assert.ok(jolt < 11, `${jolt.toFixed(1)} m/s³`);
  });

  test(`a car behind another keeps its distance, through a hard stop and off again (${Math.round(1 / dt)} frames a second)`, () => {
    const a = car(11), b = car(11);
    let sa = 30, sb = 0, least = Infinity;
    for (let t = 0; t < 45; t += dt) {
      const stopNow = t > 8 && t < 20;
      press(a, stopNow ? -7 : cruise(a.speed, 11, 3), dt);
      press(b, Math.min(cruise(b.speed, 13, 3), follow(b.speed, sa - sb - 4.7, a.speed, 3)), dt);
      sa += a.speed * dt; sb += b.speed * dt;
      least = Math.min(least, sa - sb - 4.7);
      if (t > 18 && t < 19) assert.ok(b.speed < 0.1 && sa - sb - 4.7 < 3.2, 'it closes up to the standing car');
    }
    assert.ok(least > 1, `came within ${least.toFixed(2)} m`);
    assert.ok(b.speed > 9);
  });
}

test('the room to stop is what stopping takes', () => {
  assert.ok(stopping(0) === 0 && stopping(12) > stopping(8) && stopping(12) < 40);
  assert.ok(slowFor(12, stopping(12) + 15) > 0 && slowFor(12, stopping(12) - 4) < -2);
});

test('a corner is one smooth line from lane to lane, shorter on the inside and slower when tight', () => {
  // Driving north (-z) on the right, 1.65 m right of the middle: a right turn goes east, a left one west.
  const from = { x: 1.65, z: 8, tx: 0, tz: -1 };
  const right = new Bend(8, 8, from, { x: 8, z: 1.65, tx: 1, tz: 0 }), left = new Bend(8, 8, from, { x: -8, z: -1.65, tx: -1, tz: 0 });
  const on = new Bend(8, 8, from, { x: 1.65, z: -8, tx: 0, tz: -1 });
  assert.ok(right.angle < -1.5 && left.angle > 1.5 && Math.abs(on.angle) < 1e-9);
  assert.ok(right.length < 11 && left.length > 14 && Math.abs(on.length - 16) < 1e-6);
  assert.ok(right.speed < left.speed && left.speed < 9 && on.speed === Infinity);
  assert.ok(right.pace > 1.4 && Math.abs(on.pace - 1) < 1e-6);
  for (const b of [right, left, on]) {
    const p = { x: 0, z: 0, tx: 0, tz: 0 };
    let was = { ...b.spot(-8, p) };
    assert.ok(Math.hypot(was.x - from.x, was.z - from.z) < 1e-6);
    for (let s = -8; s <= 8; s += 0.25) {
      b.spot(s, p);
      assert.ok(Math.hypot(p.x - was.x, p.z - was.z) < 0.27, 'no leap');
      assert.ok(Math.abs(turnBy(Math.atan2(was.tx, was.tz), Math.atan2(p.tx, p.tz))) < 0.3, 'no kink');
      was = { ...p };
    }
  }
  // Right round at the end of a road, and two lanes that start at the same spot: still a line, never NaN.
  const back = new Bend(5, 5, from, { x: -1.65, z: 8, tx: 0, tz: 1 }), none = new Bend(0, 0, from, from), p = { x: 0, z: 0, tx: 0, tz: 0 };
  for (const b of [back, none]) for (let s = -5; s <= 5; s += 0.5) { b.spot(s, p); assert.ok(Number.isFinite(p.x + p.z + p.tx + p.tz + b.pace + b.angle) && b.speed > 3); }
  assert.ok(back.spot(0, p).z < 8 - 1, 'it swings out ahead and round');
});

test('an indicator blinks about ninety times a minute', () => {
  let on = 0, turns = 0, was = false;
  for (let i = 0; i < 6000; i++) { const lit = blink(i / 100, 3); on += +lit; if (lit && !was) turns++; was = lit; }
  assert.ok(turns >= 89 && turns <= 91 && on > 3000 && on < 3600);
});
