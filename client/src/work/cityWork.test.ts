// The lists that main.ts shows, asked the way it asks for them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { AgentInfo, LocalIdeActivity, LocalIdeRun } from '../../../shared/types.ts';
import { cityWork } from './cityWork.ts';

const S = '8a02819a-4187-49d2-bd92-b18cdad839c7';
const session = (over: Partial<LocalIdeRun> = {}): LocalIdeRun => ({ id: 'r1', residentId: 'who', projectId: 'p1', title: '', provider: 'Codex', sessionId: `codex:${S}`, model: null, status: 'completed', startedAt: '2026-12-22T07:00:00.000Z', finishedAt: '2026-12-22T07:10:00.000Z', ...over });
const saved = (over: Partial<AgentInfo> = {}): AgentInfo => ({ id: 'run7', repo: 'Shop', name: 'Agent Nova', status: 'needs_input', startedAt: '2026-12-22T07:00:00.000Z', endedAt: null, openAt: '2026-12-22T10:00:00.000Z', provider: 'codex', sessionId: S, folder: null, ...over });
function city(active: LocalIdeRun[], recent: LocalIdeRun[], runs: AgentInfo[]) {
  const o = { hidden: false, feed: { projects: [{ id: 'p1', name: 'Shop' }], active, recent, inbox: [] } as LocalIdeActivity | null };
  return { o, ...cityWork({ feed: () => o.feed, saved: () => runs, hidden: () => o.hidden, buildingOf: () => 'Shop' }) };
}

test('a saved question whose session is listed as finished is one agent that needs you, wherever it is asked for', () => {
  const nine = saved({ id: 'run9', sessionId: null }), c = city([], [session()], [saved(), nine]);
  for (const items of [c.itemsIn(), c.itemsIn('Shop')]) assert.deepEqual(items.map((x) => [x.id, x.standing, x.native]).sort(), [['localide:who', 'ask', undefined], ['openworld:run9', 'ask', 'run9']]);
  assert.deepEqual([c.attention(), c.workingNow(), c.waitingRuns().length], [2, 0, 2]);
  // Its session stands for it in the city, waiting, and it is nobody of its own there.
  assert.deepEqual([c.savedRuns().map((a) => a.id), c.asks(session()), c.agentOf(saved()), c.agentOf(nine)], [['run9'], true, 'localide:who', 'openworld:run9']);
  // The line in the briefing has the id of the saved run. It opens that one session.
  assert.deepEqual([c.pick('openworld:run7'), c.pick('localide:who'), c.findWork({ id: 'localide:who' })].map((x) => [x?.id, x?.standing, x?.source.id]), Array(3).fill(['localide:who', 'ask', S]));
  assert.equal(c.pick('openworld:run9')?.id, 'openworld:run9');
  assert.equal(c.pick('openworld:other'), undefined);
});

test('one that was gone on with, or that ended, is as its session is', () => {
  for (const [c, standing] of [[city([session({ status: 'running', finishedAt: null })], [], [saved()]), 'work'], [city([], [session()], [saved({ status: 'stopped', openAt: null })]), 'done']] as const) {
    assert.deepEqual([c.itemsIn().map((x) => [x.id, x.standing]), c.attention(), c.asks(session()), c.savedRuns()], [[['localide:who', standing]], 0, false, []]);
    assert.equal(c.pick('openworld:run7')?.id, 'localide:who');
  }
  // Waiting in its own app: once, not once more for the saved run.
  assert.equal(city([session({ status: 'waiting', finishedAt: null })], [], [saved()]).attention(), 1);
});

test('several questions that only start the next work of a business need you once, as in Operations', () => {
  const ask = (n: number, starts: boolean) => session({ id: `q${n}`, residentId: `q${n}`, sessionId: undefined, status: 'waiting', finishedAt: null, studio: { id: `a_${n}`, team: 'sales', title: `Question ${n}?`, by: 'you', ...(starts ? { starts: true as const } : {}) } });
  assert.equal(city([ask(1, true), ask(2, true), ask(3, true), ask(4, false)], [], [saved({ sessionId: null })]).attention(), 3);
  assert.deepEqual([city([ask(1, true)], [], []).attention(), city([], [], []).attention()], [1, 0]);
});

test('one in line is counted as that, and neither as working nor as needing you', () => {
  const now = (n: number, status: string) => session({ id: `r${n}`, residentId: `who${n}`, sessionId: `t3code:${S.slice(0, -1)}${n}`, status, finishedAt: null });
  const c = city([now(1, 'queued'), now(2, 'running'), now(3, 'waiting'), now(4, 'queued')], [], []);
  assert.deepEqual([c.queuedNow(), c.queuedNow('Shop'), c.queuedNow('Other'), c.workingNow(), c.attention()], [2, 2, 0, 1, 1]);
  assert.deepEqual([c.pick('localide:who1')?.standing, c.asks(now(1, 'queued'))], ['queued', false]);
  c.o.feed = null;
  assert.deepEqual([c.queuedNow(), c.workingNow()], [0, 0]);
});

test('a run that the briefing says waits does so unless its session is at work or it is known to have gone on', () => {
  const now = (over: Partial<LocalIdeRun>) => session({ finishedAt: null, ...over }), waits = (active: LocalIdeRun[], recent: LocalIdeRun[], runs: AgentInfo[]) => city(active, recent, runs).waits(saved());
  assert.equal(waits([now({ status: 'running' })], [], [saved()]), false);
  // Known by its app and session, and not by its place in the list or another app's id.
  assert.equal(waits([now({ status: 'running', sessionId: `claude:${S}` })], [], [saved()]), true);
  assert.deepEqual([waits([], [session()], [saved()]), waits([], [], [saved()]), waits([], [], [])], [true, true, true]);
  assert.equal(waits([], [session()], [saved({ status: 'stopped', openAt: null })]), false);
  // It waits in its own app: somebody has to go there, whatever is known of the saved run.
  assert.equal(waits([now({ status: 'waiting' })], [], [saved({ status: 'stopped', openAt: null })]), true);
});

test('hidden: no saved run is counted, listed or found, and none changes what a session is', () => {
  const c = city([], [], [saved(), saved({ id: 'run9', sessionId: null })]);
  c.o.hidden = true;
  c.o.feed = null;
  assert.deepEqual([c.itemsIn(), c.savedRuns(), c.waitingRuns(), c.attention(), c.pick('openworld:run9'), c.findWork({ id: 'openworld:run9' })], [[], [], [], 0, undefined, undefined]);
  c.o.feed = { projects: [], active: [], recent: [session()], inbox: [] };
  assert.deepEqual(c.itemsIn().map((x) => x.standing), ['done']);
});

test('main.ts makes no list of its own out of part of them', () => {
  const main = readFileSync(new URL('../main.ts', import.meta.url), 'utf8');
  assert.match(main, /= cityWork\(\{ feed: \(\) => activity, saved: \(\) => ctx\.agents\.values\(\), hidden: \(\) => projects\.hidden,/);
  // What a briefing says of them is held against them, and each look at the sessions can settle what is open, news or none.
  assert.match(main, /heard: \(told: AgentInfo\[\]\) => saved\.heard\(told, \(\) => activity, savedChanged\) \};/);
  assert.match(main, /\} else saved\.catchUp\(\(\) => activity, savedChanged\);\n\s*return true;/);
  assert.deepEqual([...main.matchAll(/import (.*) from '\.\/work\/items\.ts'/g)].map((m) => m[1]), ['type { WorkItem }']);
});
