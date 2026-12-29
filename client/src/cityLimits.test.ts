// As far as New York City goes: on foot, and with the autopilot from any part of it to any other.
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { Vector3 } from 'three';
import { CITY_PLACES, inNewYork } from '../../shared/nyc.ts';
import { holdInCity, nearestInCity, wayInCity } from './cityLimits.ts';
import { GeoFrame, haversine } from './earth/frame.ts';

// The engine looks at the page when it loads; this is all of one it needs here.
const page = { dataset: {}, style: {}, getContext: () => null, addEventListener() {}, append() {} };
Object.assign(globalThis, {
  location: { search: '', href: 'http://localhost/' }, window: globalThis, addEventListener() {}, localStorage: { getItem: () => null, setItem() {} },
  document: { documentElement: page, body: page, createElement: () => page, createElementNS: () => page, addEventListener() {}, querySelector: () => null, getElementById: () => null },
});
let Autopilot: typeof import('./autopilot.ts').Autopilot, Plane: typeof import('./vehicles/index.ts').Plane, Shuttle: typeof import('./vehicles/index.ts').Shuttle;
before(async () => { ({ Autopilot } = await import('./autopilot.ts')); ({ Plane, Shuttle } = await import('./vehicles/index.ts')); });

test('the map from above goes to every part of the city, and no farther', () => {
  const frame = new GeoFrame(40.7646, -73.9733), hold = nearestInCity(frame);
  for (const { place: at } of CITY_PLACES) { const p = frame.toLocal(at.lat, at.lon), q = hold(p.x, p.z); assert.deepEqual(q, { x: p.x, z: p.z }, at.name); }
  const out = frame.toLocal(40.735, -74.17), back = hold(out.x, out.z);
  assert.ok(inNewYork(frame.toGeo(back.x, back.z)) && Math.hypot(back.x - out.x, back.z - out.z) > 5000, 'Newark is across the river');
});

test('whoever walks out of the city goes on along its limits', () => {
  // Out into the Hudson at the end of 42nd Street, at a run to the northwest.
  const frame = new GeoFrame(40.7646, -73.9733), a = frame.toLocal(40.7625, -74.0055), who = { position: new Vector3(a.x, 3, a.z), vel: new Vector3(-6, 0, -6), vehicleObj: null };
  let held = 0;
  for (let i = 0; i < 60 * 240; i++) {
    who.vel.set(-6, 0, -6);
    who.position.addScaledVector(who.vel, 1 / 60);
    if (holdInCity(who, frame)) { held++; assert.ok(who.vel.length() < 6 * Math.SQRT2 + 1e-9); }
    assert.ok(inNewYork(frame.toGeo(who.position.x, who.position.z)));
  }
  const end = frame.toGeo(who.position.x, who.position.z);
  assert.ok(held > 300 && who.position.y === 3 && end.lat > 40.768, JSON.stringify([held, end]));
  // Inside nothing is touched.
  const b = frame.toLocal(40.75, -73.98), calm = { position: new Vector3(b.x, 0, b.z), vel: new Vector3(3, 0, 1), vehicleObj: { pos: new Vector3(b.x, 0, b.z) } };
  assert.ok(!holdInCity(calm, frame) && calm.vel.x === 3 && calm.position.x === b.x);
});

test('the way between the Rockaways and the east of Queens turns where the land next door reaches into the city, and others are straight', () => {
  const south = { lat: 40.605, lon: -73.747 }, north = { lat: 40.765, lon: -73.732 }, line = (stops: { lat: number; lon: number }[]) => stops.slice(1).flatMap((b, i) => Array.from({ length: 100 }, (_, k) => ({ lat: stops[i].lat + ((b.lat - stops[i].lat) * k) / 100, lon: stops[i].lon + ((b.lon - stops[i].lon) * k) / 100 })));
  assert.ok(line([south, north]).some((at) => !inNewYork(at)));
  for (const [a, b] of [[south, north], [north, south]]) {
    const way = wayInCity(a, b), long = [a, ...way, b].reduce((sum, at, i, all) => sum + (i ? haversine(all[i - 1], at) : 0), 0);
    assert.ok(way.length > 0 && way.length < 6 && line([a, ...way, b]).every(inNewYork), JSON.stringify(way));
    assert.ok(long < haversine(a, b) * 1.4, `${long} m`);
  }
  // (To Staten Island it can pass the tip of New Jersey.)
  for (const a of CITY_PLACES) for (const b of CITY_PLACES) assert.ok(wayInCity(a.place, b.place).length <= Number([a.id, b.id].includes('st-george')), `${a.id} to ${b.id}`);
});

test('the autopilot arrives from any part of the city in any other, and leaves it nowhere on the way', () => {
  const known = CITY_PLACES.filter((c) => ['plaza', 'lower-manhattan', 'dumbo', 'yankee-stadium', 'st-george'].includes(c.id)).map((c) => c.place);
  const ends = [...known, { name: 'Tottenville', lat: 40.5075, lon: -74.243 }, { name: 'Breezy Point', lat: 40.5562, lon: -73.926 }, { name: 'Far Rockaway', lat: 40.605, lon: -73.747 }, { name: 'City Island', lat: 40.847, lon: -73.786 }, { name: 'Riverdale', lat: 40.905, lon: -73.91 }, { name: 'Little Neck', lat: 40.765, lon: -73.732 }];
  for (const make of [() => new Plane(), () => new Shuttle()]) for (const from of ends) for (const to of ends) {
    if (from === to) continue;
    const frame = new GeoFrame(from.lat, from.lon), craft = make(), player = { position: new Vector3(0, 300, 0), vel: new Vector3(), vehicleObj: craft, autopilot: null as ((v: object, dt: number) => boolean) | null };
    let there = false, off = '';
    craft.pos.set(0, 300, 0); craft.speed = 50; craft.grounded = false;
    const pilot = new Autopilot({
      earth: { frame, heightAt: () => 0, stats: () => ({ far: 0, queued: 0 }) } as never, player: player as never, input: { down: () => false } as never, dayNight: { timelapse() {} } as never,
      onArrive: () => { there = true; }, onCancel: (why) => { off = why; },
    });
    assert.ok(pilot.engage(to));
    let s = 0;
    for (; s < 180 && !there && !off; s += 1 / 20) {
      player.autopilot!(craft, 1 / 20);
      player.position.copy(craft.pos);
      holdInCity(player, frame);
      assert.ok(inNewYork(frame.toGeo(craft.pos.x, craft.pos.z)), `${from.name} to ${to.name}`);
    }
    assert.ok(there && !off, `${from.name} to ${to.name} by ${craft instanceof Shuttle ? 'shuttle' : 'plane'}: ${off || `${Math.round(haversine(frame.toGeo(craft.pos.x, craft.pos.z), to))} m short`}`);
  }
});
