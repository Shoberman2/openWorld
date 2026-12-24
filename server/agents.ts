// The runs that Agent Lab started in earlier versions, as far as they can be shown: which project, which app, how it
// ended, and what it takes to go back to it in a terminal. OpenWorld starts, answers and stops nothing. agents.json is
// only read, and never written: what is in it (the task, the question, the summary, the files) stays in it.
import { createHash } from 'node:crypto';
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { AgentInfo, AgentProviderId, AgentStatus } from '../shared/types.ts';
import { PATHS, readJson } from './config.ts';
import { hidingPrivate } from './github.ts';
import { seenAtWork } from './local-sessions.ts';
import { sinceQuestion } from './session-turns.ts';

const PROVIDERS: AgentProviderId[] = ['claude', 'codex', 'gemini', 'grok', 'opencode'];
/** A question nobody answered in this long is not said to be waiting any more: nothing here can put it away. */
const WAITS = 7 * 86_400_000;
/** An app may still be writing its session down when its run is saved. */
const SETTLES = 10_000;

const time = (v: unknown) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null);
const match = (v: unknown, is: RegExp) => (typeof v === 'string' && is.test(v) ? v : null);

/** The saved runs, by all that is saved of each, whose session was seen at work after that. One that changes is another one. */
const goneOn = new Set<string>();
const mark = (saved: unknown) => createHash('sha256').update(JSON.stringify(saved)).digest('hex');

/**
 * One saved run in the few fields that are for showing. They are named one by one, so nothing else of it gets out.
 * `savedAt`: when the file they are all in was last written, which any of them can have been the reason for. `since`: what
 * its own session tells of the time after its question. The question is only compared here, and does not get out either.
 * `atWork`: when its session was last seen at work, 0 when it is not at work now.
 */
export function savedRun(saved: unknown, now = Date.now(), savedAt = now, since: typeof sinceQuestion = () => ({ answered: null, at: 0 }), atWork: typeof seenAtWork = () => 0): AgentInfo | null {
  const s = (saved && typeof saved === 'object' ? saved : {}) as Record<string, unknown>;
  const id = match(s.id, /^[\w-]{1,40}$/), repo = match(s.repo, /^[\w.-]{1,100}$/), startedAt = time(s.startedAt);
  if (!id || !repo || !startedAt) return null;
  // Whatever was at work ended with the version that ran it.
  // The oldest runs do not say which app they were. They were all Claude Code.
  const provider = PROVIDERS.find((p) => p === s.provider) ?? 'claude', sessionId = match(s.sessionId, /^\w[\w-]{7,63}$/);
  // One that waited, and was gone on with in its own app, waits there, if at all. The session says so by what came after the
  // question; where that is not to be seen, by something said in it after everything here was saved, or by being seen at
  // work after that, once. Else it still waits. While it is at work it does not wait, whatever else is known.
  const wentOn = () => {
    if (!sessionId) return false;
    const { answered, at } = since(provider, sessionId, startedAt, s.question), seen = atWork(provider, sessionId);
    if (seen > savedAt + SETTLES) { if (goneOn.size > 2000) goneOn.clear(); goneOn.add(mark(saved)); return true; }
    return answered ?? (at > savedAt + SETTLES || goneOn.has(mark(saved)));
  };
  const waits = () => now - Date.parse(startedAt) < WAITS && !wentOn();
  const status: AgentStatus = s.status === 'done' || s.status === 'error' ? s.status : s.status === 'needs_input' && waits() ? 'needs_input' : 'stopped';
  const folder = /^\.+$/.test(repo) ? '' : `workspaces/${repo}-agents/${id}`;
  return {
    id, repo, status, startedAt, endedAt: status === 'needs_input' ? null : time(s.endedAt),
    openAt: status === 'needs_input' ? new Date(now).toISOString() : null,
    name: match(s.name, /^Agent [A-Z][a-z]{1,20}$/) ?? 'Agent',
    provider, sessionId,
    folder: folder && existsSync(join(PATHS.home, folder)) ? folder : null,
  };
}

/** None while private repos are hidden, those on public ones as well: it is all history of this computer. */
export function listAgents(repo?: string): AgentInfo[] {
  if (hidingPrivate()) return [];
  const saved = readJson<unknown>(PATHS.agents, []), savedAt = statSync(PATHS.agents, { throwIfNoEntry: false })?.mtimeMs;
  return (Array.isArray(saved) ? saved : []).flatMap((s) => savedRun(s, Date.now(), savedAt, sinceQuestion, seenAtWork) ?? [])
    .filter((a) => !repo || a.repo.toLowerCase() === repo.toLowerCase())
    .sort((x, y) => y.startedAt.localeCompare(x.startedAt));
}
