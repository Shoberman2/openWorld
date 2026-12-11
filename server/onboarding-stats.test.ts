import assert from 'node:assert/strict';
import { test } from 'node:test';
import { onboardingStats } from './onboarding-stats.ts';

const ev = (step: string, did: string, more: Record<string, unknown> = {}) => JSON.stringify({ ts: '2026-12-10T12:00:00Z', name: 'onboarding', props: { step, did, first: true, session: 's', ...more } });

test('nothing logged is all zeros', () => {
  const s = onboardingStats([]);
  assert.equal(s.begun, 0);
  assert.equal(s.finishShare, 0);
  assert.equal(s.projectShare, 0);
});

test('a setup gone through, one passed up, and one left half way', () => {
  const lines = [
    // Gone through, with two projects.
    ev('hello', 'shown'), ev('hello', 'setup'), ev('models', 'shown'), ev('models', 'picked', { n: 3 }), ev('project', 'shown'), ev('project', 'find'), ev('project', 'found', { n: 5 }),
    ev('project', 'add_failed'), ev('project', 'added'), ev('project', 'added'), ev('project', 'enough', { n: 2 }), ev('alerts', 'shown'), ev('alerts', 'on'), ev('name', 'shown'), ev('name', 'named'),
    // Passed up: his name is asked, and that is not a setup finished.
    ev('hello', 'shown'), ev('hello', 'passed'), ev('name', 'shown'), ev('name', 'kept'),
    // Left at the models question with none connected, after going on without one.
    ev('hello', 'shown'), ev('hello', 'setup'), ev('models', 'shown'), ev('models', 'recheck'), ev('models', 'later'), ev('project', 'shown'), ev('project', 'find_failed'),
  ];
  const s = onboardingStats(lines);
  assert.equal(s.begun, 3);
  assert.equal(s.finished, 1);
  assert.equal(s.passedUp, 1);
  assert.equal(s.finishShare, 0.333);
  assert.deepEqual(s.reached, { hello: 3, models: 2, project: 2, alerts: 1, name: 2 });
  assert.equal(s.modelChosen, 1);
  assert.equal(s.noModel, 1);
  assert.equal(s.projectsAdded, 2);
  assert.equal(s.projectShare, 0.333);
  assert.equal(s.alertsOn, 1);
  assert.equal(s.lookFailed, 1);
  assert.equal(s.addFailed, 1);
});

test('test browsers, the setup taken again from the menu, other events and bad lines are left out', () => {
  const lines = [
    ev('hello', 'shown', { automated: true }), ev('name', 'named', { automated: true }),
    ev('hello', 'shown', { first: false }), ev('name', 'named', { first: false }),
    JSON.stringify({ name: 'chat_tour', props: { done: true } }), 'not json', ev('elsewhere', 'shown'),
    ev('hello', 'shown'), ev('alerts', 'refused'),
  ];
  const s = onboardingStats(lines);
  assert.equal(s.begun, 1);
  assert.equal(s.finished, 0);
  assert.equal(s.alertsRefused, 1);
});
