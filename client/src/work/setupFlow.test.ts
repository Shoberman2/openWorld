import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ChatFolder, ChatProject } from '../../../shared/types.ts';
import { HEADS, LAST, STEPS, addedSays, after, folderChoices, foundSays, listed, resumeFrom, says, shortPath, stepFrom, tidyName, type Facts, type StepId } from './setupFlow.ts';

/** The questions, without the place that is kept empty. */
const ASKED = STEPS.filter((s): s is StepId => s !== null);
const project = (id: string, dir: string | null): ChatProject => ({ id, name: id, dir });
const folder = (name: string, isAdded = false): ChatFolder => ({ dir: `/Users/sam/code/${name}`, name, added: isAdded });
const facts = (over: Partial<Facts> = {}): Facts => ({
  keys: { activity: 'Enter', map: 'M', walk: 'V' }, called: '', projects: [], alerts: { can: true, on: false }, ...over,
});

test('the setup is four steps, ending with his name, and no tool or model is asked about', () => {
  assert.deepEqual(ASKED, ['hello', 'project', 'alerts', 'name']);
  // The others are where earlier versions had them: how far a setup got is saved as a number.
  assert.deepEqual([...STEPS], ['hello', null, 'project', 'alerts', 'name']);
  assert.deepEqual([0, 1, 2, 3, 4].map(stepFrom), [0, 2, 2, 3, 4]);
  assert.doesNotMatch(ASKED.flatMap((s) => [HEADS[s], ...says(s, facts())]).join(' '), /model|new tasks|sign in|API key/i);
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
  assert.deepEqual(resumeFrom({ at: 2, answered: ['Set me up', 'Claude', 'x'], passed: false }), { at: 2, answered: ['Set me up', 'Claude'], passed: false });
  // Left at the question about tools, in an earlier version: it goes on at the one after it.
  assert.deepEqual(resumeFrom({ at: 1, answered: ['Set me up'], passed: false }), { at: 2, answered: ['Set me up', ''], passed: false });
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

test('a phone is told of no keys', () => {
  assert.match(says('name', facts())[0], /Press Enter for activity, V for the street and M for the world/);
  assert.doesNotMatch(ASKED.flatMap((s) => says(s, facts({ keys: null }))).join(' '), /press /i);
});

test('the projects that are here already are named', () => {
  assert.match(says('project', facts())[1], /^Look for project folders/);
  const some = says('project', facts({ projects: [project('harbor', '/a'), project('launch', '/b')] }));
  assert.match(some[0], /harbor and launch have one already/);
  assert.match(some[1], /^Look for more/);
  assert.match(says('project', facts({ projects: ['a', 'b', 'c', 'd'].map((n) => project(n, `/${n}`)) }))[0], /a, b and c and others have/);
});

test('alerts are asked about only where they can be turned on', () => {
  assert.match(says('alerts', facts())[1], /\?$/);
  assert.doesNotMatch(says('alerts', facts({ alerts: { can: true, on: true } })).join(' '), /\?/);
  assert.doesNotMatch(says('alerts', facts({ alerts: { can: false, on: false } })).join(' '), /\?/);
});

test('what is said after an answer', () => {
  assert.match(after.projects([]), /whenever you want/);
  assert.equal(after.projects(['harbor', 'launch']), 'harbor and launch are in the city.');
  assert.match(foundSays(0, 0), /^No project folders/);
  assert.match(foundSays(0, 3), /in the city already/);
  assert.match(foundSays(5, 6), /5 folders/);
  assert.equal(addedSays('harbor', 0), 'harbor has a building now.');
});

test('nothing he says breaks the house style', () => {
  const all = [
    ...ASKED.flatMap((s) => [HEADS[s], ...says(s, facts()), ...says(s, facts({ keys: null, alerts: { can: false, on: false } }))]),
    after.projects([]), after.projects(['a']), after.alertsOn, after.alertsOff, after.alertsRefused,
    foundSays(0, 0), foundSays(0, 1), foundSays(1, 1), foundSays(3, 3), addedSays('a', 1),
  ];
  for (const line of all) {
    assert.doesNotMatch(line, /[—–]/, line);
    assert.doesNotMatch(line, /\bStep \d|^\d+[.)]/, line);
    assert.doesNotMatch(line, /\p{Extended_Pictographic}/u, line);
    assert.doesNotMatch(line, /\bchat|\breply|\bconversation|ask me/i, line);
    assert.ok(line.trim() === line && line.length > 0, line);
  }
});
