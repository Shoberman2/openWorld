import { test } from 'node:test';
import assert from 'node:assert/strict';
import { subject } from './subject.ts';

test('a short request is its own subject', () => {
  assert.equal(subject('Plan the week'), 'Plan the week');
  assert.equal(subject('fix the date bug in the signup form.'), 'Fix the date bug in the signup form');
});

test('the polite lead-in is dropped', () => {
  assert.equal(subject('Hey, can you please review the push notification code?'), 'Review the push notification code');
  assert.equal(subject('I want you to draft the pricing page copy'), 'Draft the pricing page copy');
  assert.equal(subject('slow 900 Add retries to the loader'), 'Add retries to the loader');
});

test('only the first sentence of the first line', () => {
  assert.equal(subject('Compare three ways to price the Pro plan. Then pick one.\nMore detail here'), 'Compare three ways to price the Pro plan');
  assert.equal(subject('\n\n  Write the launch checklist  \nsecond line'), 'Write the launch checklist');
});

test('a long request is cut at a word, with an ellipsis', () => {
  const s = subject('Build the onboarding screens for the mobile app with three steps and a skip button on each of them');
  assert.ok(s.length <= 47, s);
  assert.ok(s.endsWith('…'), s);
  assert.ok(!/\s…$/.test(s), s);
  assert.equal(s, 'Build the onboarding screens for the mobile…');
});

test('nothing to go on is a new chat', () => {
  assert.equal(subject(''), 'New chat');
  assert.equal(subject('   \n  '), 'New chat');
});
