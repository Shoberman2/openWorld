import assert from 'node:assert/strict';
import test from 'node:test';
import { isNothing, nameOf, understand, type Intent, type Known } from './commands.ts';

const known: Known = {
  projects: ['General', 'Storefront', 'Mobile App', 'Data Pipeline', 'openWorld'],
  chats: [{ id: 'a1', title: 'Fix the checkout bug' }, { id: 'b2', title: 'Draft the weekly update' }],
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
    ['Open the world map', { do: 'open', what: 'world' }],
    ['Go home', { do: 'home' }],
    ['Open settings', { do: 'open', what: 'settings' }],
    ['Show my inbox', { do: 'open', what: 'inbox' }],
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

test('the Chairman and the projects are found by name', () => {
  assert.deepEqual(means('Visit the Chairman'), { do: 'chairman' });
  assert.deepEqual(means('Take me to the boardroom'), { do: 'chairman' });
  assert.deepEqual(means('Go outside'), { do: 'outside' });
  assert.deepEqual(means('Go to Storefront'), { do: 'go', project: 'Storefront', inside: false });
  assert.deepEqual(means('Take me to the store front building'), { do: 'go', project: 'Storefront', inside: false });
  assert.deepEqual(means('Show me the pipeline'), { do: 'go', project: 'Data Pipeline', inside: false });
  assert.deepEqual(means('Enter mobile app'), { do: 'go', project: 'Mobile App', inside: true });
  assert.deepEqual(means('Go to open world'), { do: 'go', project: 'openWorld', inside: false });
  assert.deepEqual(means('Watch the checkout bug'), { do: 'watch', chat: 'a1' });
  assert.deepEqual(means('Follow draft the weekly update'), { do: 'watch', chat: 'b2' });
});

test('work for a project starts a chat there, in your words', () => {
  assert.deepEqual(means('Ask Storefront to fix the checkout page'), { do: 'ask', project: 'Storefront', text: 'Fix the checkout page' });
  assert.deepEqual(means('In data pipeline, rerun the failed import'), { do: 'ask', project: 'Data Pipeline', text: 'Rerun the failed import' });
  assert.deepEqual(means('Ask the Chairman what everyone is doing'), { do: 'ask', project: null, text: 'What everyone is doing' });
});

test('everything else is not a command, and keeps its words for the Chairman', () => {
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
  const told = understand('Hey Chairman, make it night', known);
  assert.deepEqual(told.intent, { do: 'time', to: 'night' });
  assert.equal(told.addressed, true);
});

test('the Chairman answers to the name he was given', () => {
  const named = { ...known, chair: 'Atlas' };
  const heard = understand('Atlas, what is everyone working on?', named);
  assert.equal(heard.addressed, true);
  assert.equal(heard.text, 'What is everyone working on?');
  assert.deepEqual(understand('Hey Atlas, make it night', named).intent, { do: 'time', to: 'night' });
  assert.deepEqual(understand('Ask Atlas to check the build', named).intent, { do: 'ask', project: null, text: 'Check the build' });
  assert.deepEqual(understand('Visit Atlas', named).intent, { do: 'chairman' });
  // His title still works, and the name means nothing in the middle of a sentence or without one given.
  assert.equal(understand('Chairman, hello there', named).addressed, true);
  assert.equal(understand('The atlas is on the shelf', named).addressed, false);
  assert.equal(understand('Atlas, hello there', known).addressed, false);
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
  // Two chats have the word: neither is picked, however short one of them is.
  assert.equal(nameOf('checkout', ['Rewrite Checkout', 'Checkout Regression Investigation'], (n) => n), null);
});
