import assert from 'node:assert/strict';
import { test } from 'node:test';
import { barAddress } from './address.ts';

const orchard = { label: 'Orchard', target: { kind: 'project' } };
const harbor = { label: 'Harbor App', target: { kind: 'project' } };
const chat = { label: 'Orchard data', target: { kind: 'thread' }, inset: true };
const chair = { label: 'Mira', target: { kind: 'chair' } };
const choices = () => [chair, orchard, chat, harbor];

test('a pasted address and a typed space resolve to the same project', () => {
  assert.equal(barAddress('@Orchard ', choices)?.pick, orchard);
  assert.deepEqual(barAddress('  @orchard one-shot\nsecond line', choices), { name: 'orchard', message: 'one-shot\nsecond line', pick: orchard });
  assert.equal(barAddress('@harbor Fix harbor', choices)?.pick, harbor);
  assert.equal(barAddress('@Chairman hello', choices)?.pick, chair);
  assert.equal(barAddress('@mira hello', choices)?.pick, chair);
  assert.equal(barAddress('ask @orchard', choices), null);
});
test('unresolved and duplicate addresses keep the draft for an explicit selection', () => {
  for (const name of ['unknown', 'rchard', 'or']) {
    const result = barAddress('@' + name + ' keep me', () => [...choices(), { ...orchard, label: 'Orbit' }]);
    assert.equal(result?.pick, null);
    assert.equal(result?.message, 'keep me');
  }
  assert.equal(barAddress('@orchard hello', () => [orchard, { ...orchard, target: { kind: 'folder' } }])?.pick, null);
  assert.equal(barAddress('@orchard hello', () => [orchard, { ...orchard, label: 'Orchard API' }])?.pick, orchard);
});
