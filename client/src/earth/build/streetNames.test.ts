import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LineFeature } from '../mvt.ts';
import { streetNames } from './streetNames.ts';

const line = (name: string, cls: string, pts: number[]): LineFeature => ({ id: 1, props: { name, class: cls }, lines: [pts] });
/** One tile unit is one meter here. */
const finder = (...lines: LineFeature[]) => streetNames(lines, 1);

test('a street finds its name on either side of every grid line', () => {
  for (const at of [28, 29.9, 30, 30.1, 59.8, 60.2]) {
    const name = finder(line('Elm Street', 'minor', [0, at, 300, at]));
    for (const off of [-8, -3, 0, 3, 8]) for (const x of [1, 29.95, 30.05, 200]) assert.equal(name(x, at + off, 1, 0, 'minor'), 'Elm Street', `${at} ${off} ${x}`);
    assert.equal(name(100, at + 9.5, 1, 0, 'minor'), null);
  }
});

test('a crossing street, a footpath and a ferry do not give a street their name', () => {
  const name = finder(line('Cross Street', 'minor', [100, 0, 100, 300]), line('Green Walk', 'path', [0, 53, 300, 53]), line('Harbor Ferry', 'ferry', [0, 50, 300, 50]));
  assert.equal(name(100, 50, 1, 0, 'minor'), null);
});

test('its own kind of road names a street, not the tunnel under it or the ramp beside it', () => {
  const tunnel = line('Ring Motorway', 'motorway', [0, 50, 300, 50]);
  const street = finder(tunnel, line('Mountain Avenue', 'primary', [0, 54, 300, 54]));
  assert.equal(street(100, 50, 1, 0, 'primary'), 'Mountain Avenue');
  assert.equal(street(100, 50, 1, 0, 'motorway'), 'Ring Motorway');
  assert.equal(finder(tunnel)(100, 50, 1, 0, 'minor'), null);
  // A ramp named by a line of another kind, lying right on it, keeps that name; a street alongside does not name it.
  assert.equal(finder(line('Terminal Ramp', 'secondary', [0, 50, 300, 50]))(100, 50.2, 1, 0, 'motorway'), 'Terminal Ramp');
  assert.equal(finder(line('9th Avenue', 'secondary', [0, 50, 300, 50]))(100, 56, 1, 0, 'motorway'), null);
});

test('where a street changes class partway, the name carries on', () => {
  assert.equal(finder(line('Long Road', 'secondary', [0, 50, 300, 50]))(100, 51, 1, 0, 'tertiary'), 'Long Road');
});
