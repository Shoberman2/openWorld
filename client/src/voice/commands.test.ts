import assert from 'node:assert/strict';
import test from 'node:test';
import { forCity, isNothing, nameOf, understand, type Intent, type Known } from './commands.ts';

const known: Known = {
  projects: ['General', 'Storefront', 'Mobile App', 'Data Pipeline', 'openWorld'],
  agents: [{ id: 'a1', title: 'Storefront Codex' }, { id: 'b2', title: 'Mobile App Claude Code' }],
};
const means = (said: string) => understand(said, known).intent;

test('the sky, the view and the windows are commands', () => {
  const cases: [string, Intent][] = [
    ['Make it night.', { do: 'time', to: 'night' }],
    ['night', { do: 'time', to: 'night' }],
    ['Set the time to sunset', { do: 'time', to: 'evening' }],
    ['Can you make it morning please?', { do: 'time', to: 'morning' }],
    ['Use the real time', { do: 'time', to: 'real' }],
    ['Let it snow!', { do: 'weather', to: 'snow' }],
    ['Make it rain', { do: 'weather', to: 'rain' }],
    ['thunderstorm', { do: 'weather', to: 'storm' }],
    ['Stop the rain', { do: 'weather', to: 'clear' }],
    ['Back to the real weather', { do: 'weather', to: 'live' }],
    ['Show me the map', { do: 'view', to: 'map' }],
    ['Zoom out', { do: 'view', to: 'map' }],
    ['Street view', { do: 'view', to: 'street' }],
    ['Straight view', { do: 'view', to: 'street' }],
    ['Take me to the street', { do: 'view', to: 'street' }],
    ['Open the map of New York', { do: 'open', what: 'map' }],
    ['Show me New York', { do: 'open', what: 'map' }],
    ['Go home', { do: 'home' }],
    ['Open settings', { do: 'open', what: 'settings' }],
    ['Show my inbox', { do: 'open', what: 'activity' }],
    ['Show activity', { do: 'open', what: 'activity' }],
    ['Open the chat', { do: 'open', what: 'activity' }],
    ['Show the agents', { do: 'open', what: 'agents' }],
    ['Close that', { do: 'close' }],
    ['Pixel mode', { do: 'look', to: 'pixel' }],
    ['Switch to the realistic look', { do: 'look', to: 'smooth' }],
    ['Dark mode', { do: 'theme', to: 'dark' }],
    ['Mute', { do: 'sound', to: 'mute' }],
    ['Turn it up', { do: 'sound', to: 'up' }],
    ['Fly the plane', { do: 'ride', to: 'plane' }],
    ['Get off', { do: 'ride', to: 'foot' }],
    ['Get out', { do: 'outside' }],
    ['Stop talking', { do: 'quiet' }],
    ['Stop listening', { do: 'deaf' }],
    ['What can I say?', { do: 'help' }],
  ];
  for (const [said, intent] of cases) assert.deepEqual(means(said), intent, said);
});

test('the operator and the projects are found by name', () => {
  // (Also by what they were called in earlier versions.)
  for (const said of ['Visit the operator', 'Visit Operations', 'Take me to the control room', 'Go to headquarters', "Show me the operator's desk", 'Visit the Chairman', 'Take me to the boardroom']) assert.deepEqual(means(said), { do: 'chairman' }, said);
  assert.deepEqual(means('Go outside'), { do: 'outside' });
  assert.deepEqual(means('Go to Storefront'), { do: 'go', project: 'Storefront', inside: false });
  assert.deepEqual(means('Take me to the store front building'), { do: 'go', project: 'Storefront', inside: false });
  assert.deepEqual(means('Show me the pipeline'), { do: 'go', project: 'Data Pipeline', inside: false });
  assert.deepEqual(means('Enter mobile app'), { do: 'go', project: 'Mobile App', inside: true });
  assert.deepEqual(means('Go to open world'), { do: 'go', project: 'openWorld', inside: false });
  assert.deepEqual(means('Watch storefront codex'), { do: 'watch', agent: 'a1' });
  assert.deepEqual(means('Follow mobile app claude code'), { do: 'watch', agent: 'b2' });
});

test('words for an agent only say whose work they are about', () => {
  assert.deepEqual(means('Ask Storefront to fix the checkout page'), { do: 'ask', project: 'Storefront' });
  assert.deepEqual(means('In data pipeline, rerun the failed import'), { do: 'ask', project: 'Data Pipeline' });
  for (const who of ['the operator', 'Operations', 'the Chairman']) assert.deepEqual(means(`Ask ${who} what everyone is doing`), { do: 'ask', project: null }, who);
});

test('everything else is not a command', () => {
  for (const said of [
    'Make it rain confetti when the deploy passes',
    'What is everyone working on right now?',
    'Go to the store and buy milk',
    'Ask Jordan to send the invoice',
    'Night shifts are killing the team',
    'Show me how the pipeline handles retries',
    'Show me everything',
    "Tell the chairmanship committee we're ready",
  ]) assert.equal(means(said), null, said);
  const heard = understand('Chairman, what is everyone working on?', known);
  assert.equal(heard.intent, null);
  assert.equal(heard.addressed, true);
  assert.equal(heard.text, 'What is everyone working on?');
  for (const who of ['Operator', 'Operations', 'Chairman']) {
    const told = understand(`Hey ${who}, make it night`, known);
    assert.deepEqual(told.intent, { do: 'time', to: 'night' });
    assert.equal(told.addressed, true);
  }
});

test('a word is not lost because it is also what the operator is called', () => {
  const told = (said: string, projects = known.projects) => understand(said, { ...known, projects });
  assert.deepEqual([told('Operator precedence is wrong').text, told('Operator precedence is wrong').addressed], ['Operator precedence is wrong', true]);
  assert.equal(told('Operator, precedence is wrong').text, 'Precedence is wrong');
  assert.equal(told('Hey operator what is going on').text, 'What is going on');
  assert.deepEqual(told('Operator make it night').intent, { do: 'time', to: 'night' });
  // A project with that very name is meant by it, and "the operator" is not.
  const with_ = [...known.projects, 'operator'];
  assert.deepEqual([told('Go to Operator', with_).intent, told('Ask Operator to fix the tests', with_).intent, told('Enter operator', with_).intent], [{ do: 'go', project: 'operator', inside: false }, { do: 'ask', project: 'operator' }, { do: 'go', project: 'operator', inside: true }]);
  assert.deepEqual([told('Go to the operator', with_).intent, told('Ask the operator to fix the tests', with_).intent, told('Go to headquarters', with_).intent], [{ do: 'chairman' }, { do: 'ask', project: null }, { do: 'chairman' }]);
});

test('the operator answers to the name it was given', () => {
  const named = { ...known, chair: 'Atlas' };
  const heard = understand('Atlas, what is everyone working on?', named);
  assert.equal(heard.addressed, true);
  assert.equal(heard.text, 'What is everyone working on?');
  assert.deepEqual(understand('Hey Atlas, make it night', named).intent, { do: 'time', to: 'night' });
  assert.deepEqual(understand('Ask Atlas to check the build', named).intent, { do: 'ask', project: null });
  assert.deepEqual(understand('Visit Atlas', named).intent, { do: 'chairman' });
  // The title still works, and the name means nothing in the middle of a sentence or without one given.
  assert.equal(understand('Chairman, hello there', named).addressed, true);
  assert.equal(understand('The atlas is on the shelf', named).addressed, false);
  assert.equal(understand('Atlas, hello there', known).addressed, false);
});

test('in the talk the city takes what is about itself, and the operator what is about the work', () => {
  const city = (said: string) => { const { intent } = understand(said, known); return !!intent && forCity(intent, said); };
  for (const said of ['Show the residents', 'Open settings', 'Open the directory', 'Go to Storefront', 'Make it night', 'Street view']) assert.equal(city(said), true, said);
  for (const said of ['Show the agents', 'List my agents', 'Open Storefront', 'Show me Storefront', 'What is new?']) assert.equal(city(said), false, said);
});

test('silence and stock phrases are nothing', () => {
  for (const said of ['', ' ', 'you', 'Thank you.', '[BLANK_AUDIO]', '(music)', 'Thanks for watching!']) assert.equal(isNothing(said), true, said);
  for (const said of ['night', 'Go home', 'Stop']) assert.equal(isNothing(said), false, said);
});

test('a name must be clear to be picked', () => {
  assert.equal(nameOf('app', ['Mobile App', 'Web App'], (n) => n), null);
  assert.equal(nameOf('mobile', ['Mobile App', 'Web App'], (n) => n), 'Mobile App');
  assert.equal(nameOf('storefrount', ['Storefront'], (n) => n), 'Storefront');
  assert.equal(nameOf('x', ['Storefront'], (n) => n), null);
  // Two agents have the word: neither is picked, however short one of them is.
  assert.equal(nameOf('checkout', ['Rewrite Checkout', 'Checkout Regression Investigation'], (n) => n), null);
});
