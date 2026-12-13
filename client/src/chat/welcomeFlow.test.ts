import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ChatFolder, ChatModelOption, ChatProject } from '../../../shared/types.ts';
import { LAST, STEPS, addedSays, after, closing, folderChoices, foundSays, listed, modelChoices, resumeFrom, says, shortPath, tidyName, type Facts } from './welcomeFlow.ts';

const model = (engine: string, name: string, group: string): ChatModelOption => ({ id: `${engine}:${name}`, engine, model: name, label: name, group, agent: engine, settings: [] }) as unknown as ChatModelOption;
const MODELS = [model('claude', 'sonnet', 'Claude'), model('claude', 'opus', 'Claude'), model('codex', 'luna', 'ChatGPT'), model('grok', 'four', 'Grok')];
const project = (id: string, dir: string | null): ChatProject => ({ id, name: id, dir });
const folder = (name: string, isAdded = false): ChatFolder => ({ dir: `/Users/sam/code/${name}`, name, added: isAdded });
const facts = (over: Partial<Facts> = {}): Facts => ({
  keys: { speak: 'H', map: 'M', walk: 'V' }, called: '', models: MODELS, defaultModel: 'claude:sonnet', setupHint: null, projects: [], alerts: { can: true, on: false }, ...over,
});

test('the setup is five steps, ending with his name', () => {
  assert.deepEqual([...STEPS], ['hello', 'models', 'project', 'alerts', 'name']);
  assert.equal(STEPS[LAST], 'name');
});

test('a name is kept as one short line of plain words', () => {
  assert.equal(tidyName('  Atlas \n the  Great '), 'Atlas the Great');
  assert.equal(tidyName('<b>"At`las"</b>'), 'b At las /b');
  assert.equal(tidyName('x'.repeat(60)).length, 24);
  assert.equal(tidyName(' \t '), '');
});

test('names are listed the way they are said', () => {
  assert.equal(listed([]), '');
  assert.equal(listed(['Claude']), 'Claude');
  assert.equal(listed(['Claude', 'ChatGPT']), 'Claude and ChatGPT');
  assert.equal(listed(['Claude', 'ChatGPT', 'Grok']), 'Claude, ChatGPT and Grok');
});

test('one model is offered for each company, the one in use first', () => {
  assert.deepEqual(modelChoices(MODELS, 'claude:sonnet').map((c) => c.id), ['claude:sonnet', 'codex:luna', 'grok:four']);
  // The model in use stands for its company, and its company comes first.
  assert.deepEqual(modelChoices(MODELS, 'claude:opus').map((c) => c.id), ['claude:opus', 'codex:luna', 'grok:four']);
  assert.deepEqual(modelChoices(MODELS, 'grok:four').map((c) => c.group), ['Grok', 'Claude', 'ChatGPT']);
  // A model that is gone changes nothing.
  assert.deepEqual(modelChoices(MODELS, 'gone:model').map((c) => c.group), ['Claude', 'ChatGPT', 'Grok']);
  assert.deepEqual(modelChoices([], null), []);
  const many = ['A', 'B', 'C', 'D', 'E', 'F'].map((g) => model(g.toLowerCase(), 'm', g));
  assert.equal(modelChoices(many, null).length, 4);
});

test('folders that are projects already are not offered again', () => {
  const found = [folder('harbor'), folder('launch', true), folder('atlas'), folder('notes'), folder('kiln')];
  const have = [project('general', null), project('atlas', '/Users/sam/code/atlas')];
  const first = folderChoices(found, have, 2);
  assert.deepEqual(first.rows.map((f) => f.name), ['harbor', 'notes']);
  assert.equal(first.more, 1);
  const all = folderChoices(found, have, 10);
  assert.deepEqual(all.rows.map((f) => f.name), ['harbor', 'notes', 'kiln']);
  assert.equal(all.more, 0);
  assert.deepEqual(folderChoices([], have, 4), { rows: [], more: 0 });
});

test('a path is short enough for one line', () => {
  assert.equal(shortPath('/Users/sam/code/harbor'), '~/code/harbor');
  assert.equal(shortPath('/home/sam/harbor'), '~/harbor');
  assert.equal(shortPath('/Users/sam/a/b/c/d/harbor'), '~/…/d/harbor');
  assert.equal(shortPath('/srv/harbor', '/srv'), '~/harbor');
  assert.equal(shortPath('C:\\Users\\Sam Smith\\work\\Harbor App'), '~/work/Harbor App');
  assert.equal(shortPath('D:\\code\\harbor'), 'D:/code/harbor');
  assert.equal(shortPath('/opt/harbor'), '/opt/harbor');
});

test('a setup that was left goes on from the same step', () => {
  assert.deepEqual(resumeFrom(null), { at: 0, answered: [], passed: false });
  assert.deepEqual(resumeFrom({ at: 2, answered: ['Set me up', 'Claude'], passed: false }), { at: 2, answered: ['Set me up', 'Claude'], passed: false });
  // More answers than steps passed: the extra ones are dropped.
  assert.deepEqual(resumeFrom({ at: 1, answered: ['Set me up', 'Claude', 'x'], passed: false }), { at: 1, answered: ['Set me up'], passed: false });
  // Fewer: the missing ones are blank, and the step is kept.
  assert.deepEqual(resumeFrom({ at: 3, answered: ['Set me up'], passed: false }), { at: 3, answered: ['Set me up', '', ''], passed: false });
  // Passed up: only his name is left, wherever the number points.
  assert.deepEqual(resumeFrom({ at: 2, answered: ['I will find my way'], passed: true }), { at: LAST, answered: ['I will find my way'], passed: true });
});

test('progress that makes no sense starts the setup over', () => {
  const fresh = { at: 0, answered: [], passed: false };
  for (const bad of [
    { at: 0, answered: [], passed: false },
    { at: 9, answered: ['a'], passed: false },
    { at: -1, answered: ['a'], passed: false },
    { at: 1.5, answered: ['a'], passed: false },
    { at: 2, answered: ['', 'Claude'], passed: false },
    { at: 2, answered: 'nope' as unknown as string[], passed: false },
    { at: 2, answered: [5 as unknown as string, 'x'], passed: false },
  ]) assert.deepEqual(resumeFrom(bad), fresh);
});

test('who answers is asked by what is connected', () => {
  const none = says('models', facts({ models: [], defaultModel: null, setupHint: 'No model is connected yet. Do this.' }));
  assert.equal(none[1], 'No model is connected yet. Do this.');
  assert.match(says('models', facts({ models: [], defaultModel: null }))[1], /No model is connected yet/);
  const one = says('models', facts({ models: MODELS.slice(0, 2) }));
  assert.match(one[1], /^Claude is connected, so sonnet answers/);
  const many = says('models', facts());
  assert.match(many[1], /Claude, ChatGPT and Grok/);
  assert.match(many[1], /Who should answer/);
});

test('a phone is told of no keys', () => {
  const keyed = STEPS.flatMap((s) => says(s, facts())).join(' ');
  assert.match(keyed, /press H and say it aloud/);
  assert.match(keyed, /press V to walk/);
  assert.match(keyed, /press M for the map/);
  assert.match(keyed, /Full screen/);
  const phone = STEPS.flatMap((s) => says(s, facts({ keys: null }))).join(' ');
  assert.doesNotMatch(phone, /press /);
  assert.doesNotMatch(phone, /Full screen/);
});

test('the projects that are here already are named', () => {
  assert.match(says('project', facts())[1], /^Shall I look for your project folders/);
  const some = says('project', facts({ projects: [project('harbor', '/a'), project('launch', '/b')] }));
  assert.match(some[0], /harbor and launch have buildings here already/);
  assert.match(some[1], /look for more/);
  assert.match(says('project', facts({ projects: [project('harbor', '/a')] }))[0], /harbor has a building here already/);
  const lots = says('project', facts({ projects: ['a', 'b', 'c', 'd'].map((n) => project(n, `/${n}`)) }));
  assert.match(lots[0], /a, b and c and others have buildings/);
});

test('alerts are asked about only where they can be turned on', () => {
  assert.match(says('alerts', facts())[1], /Shall I tell you when one has replied\?$/);
  assert.doesNotMatch(says('alerts', facts({ alerts: { can: true, on: true } }))[1], /\?/);
  assert.doesNotMatch(says('alerts', facts({ alerts: { can: false, on: false } }))[1], /\?/);
});

test('he speaks of himself by the name he has', () => {
  assert.match(says('hello', facts())[0], /I am the Chairman,/);
  assert.match(says('hello', facts({ called: 'Atlas' }))[0], /I am Atlas,/);
  assert.deepEqual(says('name', facts(), true), ['Then just one thing. What would you like to call me?']);
  assert.equal(says('name', facts()).length, 2);
});

test('what he says after an answer', () => {
  assert.match(after.model('Sonnet'), /^Sonnet answers from now on/);
  assert.match(after.projects([]), /adds one whenever/);
  assert.match(after.projects(['harbor']), /^harbor is in the city/);
  assert.match(after.projects(['harbor', 'launch']), /^harbor and launch are in the city/);
  assert.match(foundSays(0, 0), /found no project folders/);
  assert.match(foundSays(0, 3), /in the city already/);
  assert.match(foundSays(1, 3), /one folder/);
  assert.match(foundSays(5, 6), /5 folders/);
  assert.equal(addedSays('harbor', 0), 'harbor has a building now.');
  assert.match(addedSays('harbor', 2), /Pick another, or go on\.$/);
  assert.match(closing('Atlas', true), /^Atlas it is\..*Ask me anything\.$/);
  assert.match(closing('', true), /^Chairman it is\./);
  assert.match(closing('Atlas', false), /Connect a model/);
});

test('nothing he says breaks the house style', () => {
  const all = [
    ...STEPS.flatMap((s) => [...says(s, facts()), ...says(s, facts({ keys: null, models: [], defaultModel: null, alerts: { can: false, on: false } }))]),
    ...says('name', facts(), true), after.model('X'), after.noModel, after.projects([]), after.projects(['a']), after.alertsOn, after.alertsOff, after.alertsRefused,
    foundSays(0, 0), foundSays(0, 1), foundSays(1, 1), foundSays(3, 3), addedSays('a', 1), closing('A', true), closing('A', false),
  ];
  for (const line of all) {
    assert.doesNotMatch(line, /[—–]/, line);
    assert.doesNotMatch(line, /\bStep \d|^\d+[.)]/, line);
    assert.doesNotMatch(line, /\p{Extended_Pictographic}/u, line);
    assert.ok(line.trim() === line && line.length > 0, line);
  }
});
