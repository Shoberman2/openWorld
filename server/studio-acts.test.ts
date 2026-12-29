// What Operations says that every AI tool did, as the city takes it. Made-up businesses.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NO_STUDIO, type StudioBusiness } from '../shared/studio.ts';
import type { LocalIdeRun } from '../shared/types.ts';
import { actsOf } from './studio-acts.ts';
import { withStudio } from './studio-city.ts';

const act = (id: string, kind: string, more: object = {}) => ({ id, tool: 'code', model: null, where: 'GitHub', kind, project: 'bakery', also: [], sure: 'folder', by: 'agent', title: `About ${id}`, state: 'done', started_at: '2026-12-24T09:00:00Z', ended_at: '2026-12-24T10:00:00Z', minutes: 1, parent: null, agents: 0, runs: 1, link: null, ...more });
const known = new Set(['bakery', 'travel']);

test('a chat says which business it is for, and what no session shows is there once', () => {
  const { whose, more } = actsOf({ acts: [
    act('thread:1', 'chat', { title: 'hunter2' }), act('codex:2', 'agent', { project: 'travel' }), act('claude:3', 'chat', { project: null }), act('claude:4', 'chat', { project: 'nobody' }), act('task:t_1', 'check'),
    act('git:bakery:1', 'change', { title: 'Show the prices and 3 more changes', link: 'https://github.com/sam/bakery/commits' }), act('vercel:9', 'release', { title: 'A new version of Bakery went live', where: 'Vercel', link: 'https://bakery.example' }), act('vercel:8', 'release', { title: 'A new version of Bakery went live', where: 'Vercel' }),
    act('bot:Bakery Growth:1', 'message', { where: 'Grok', title: '3 messages through the newsletter bot' }) ] }, known);
  assert.deepEqual([...whose], [['thread:1', 'bakery'], ['codex:2', 'travel']]);
  assert.deepEqual(more.map((w) => [w.title, w.team, w.by, w.who, w.state, w.link]), [['Show the prices and 3 more changes', 'engineering', 'code', 'GitHub', 'done', 'https://github.com/sam/bakery/commits'], ['A new version of Bakery went live', 'engineering', 'code', 'Vercel', 'done', 'https://bakery.example/'], ['3 messages through the newsletter bot', 'marketing', 'agent', 'Grok', 'done', undefined]]);
  for (const w of more) assert.match(w.id, /^act-[0-9a-f]{16}$/);
  // (The words of a chat are that chat's own: the city has those from its app, by the rules for them.)
  assert.doesNotMatch(JSON.stringify([...whose, more]), /hunter2/);
});

test('what it says in a way that nobody knows is left out, and no link leads anywhere else', () => {
  for (const odd of [{}, { acts: 'none' }, { acts: [null, 7, {}, act('x', 'dance'), act('y', 'change', { state: 'dreaming' }), act('z', 'change', { title: ' ' }), act('w', 'constructor')] }]) assert.deepEqual([actsOf(odd, known).whose.size, actsOf(odd, known).more], [0, []]);
  for (const link of ['http://bakery.example', 'javascript:alert(1)', 'https://sam:hunter2@bakery.example', 'file:///etc', 7, `https://x.example/${'a'.repeat(600)}`]) assert.equal(actsOf({ acts: [act('y', 'change', { link })] }, known).more[0].link, undefined);
});

test('such a chat is in the building of its business, unless its folder is in one, and nobody walks about for a saved change', () => {
  const run = (id: string, projectId: string, more: Partial<LocalIdeRun> = {}): LocalIdeRun => ({ id, residentId: id, projectId, title: '', provider: 'Codex', model: null, status: 'running', finishedAt: null, ...more });
  const businesses = [{ id: 'bakery', name: 'Bakery' }, { id: 'travel', name: 'Travel' }] as StudioBusiness[], { whose, more } = actsOf({ acts: [act('thread-1', 'chat'), act('codex:2', 'chat', { project: 'travel' }), act('thread-3', 'chat', { project: 'travel' }), act('git:1', 'change', { state: 'failed', ended_at: new Date().toISOString() })] }, known);
  const activity = { projects: [{ id: 'none', name: 'Open Work' }, { id: 'shop', name: 'Shop' }], inbox: [], active: [run('a', 'none', { threadId: 'thread-1' }), run('b', 'none', { sessionId: 'codex:2' }), run('c', 'none', { threadId: 'thread-9' })], recent: [run('d', 'none', { threadId: 'thread-3', status: 'completed', finishedAt: '2026-12-24T10:00:00Z' })] };
  const city = withStudio(activity, { feed: { ...NO_STUDIO, state: 'on', businesses, work: more }, places: [], port: 4477, whose }, () => null), nameOf = (r: LocalIdeRun) => city.projects.find((p) => p.id === r.projectId)?.business;
  assert.deepEqual([...city.active, ...city.recent].map((r) => [r.id, nameOf(r)]), [['a', 'bakery'], ['b', 'travel'], ['c', undefined], ['d', 'travel']]);
});
