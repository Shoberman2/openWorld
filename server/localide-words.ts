// The threads of Local IDE and of T3 Code (the app it is made from) for OpenWorld's bot: how it finds one by its title, and
// what was said in it last. Both keep them in a store of the same kind, opened read-only. Titles and words are private:
// they are for the bot that you ask, never for the page. Read from Local IDE 0.6.3 and T3 Code 0.1.6; 0.4.2 had the same tables.
import type { DatabaseSync } from 'node:sqlite';
import { homedir } from 'node:os';
import { t3ThreadUrl } from '../shared/work.ts';
import { inStoreAt } from './app-stores.ts';
import { SILENT, type Reader, type SeenSession, type Words } from './session-types.ts';
import { cutOff, hostOf, readLocalIdeEnvironment, sameFile, localideStore, localideThreadUrl, stepsIn, t3Store } from './localide.ts';

export type Host = 'localide' | 't3code';
export const HOSTS = {
  localide: { name: 'Local IDE', store: localideStore, link: localideThreadUrl },
  t3code: { name: 'T3 Code', store: t3Store, link: t3ThreadUrl },
};

/** What `read` finds in the store of an app: it only reads, and can be called twice (app-stores.ts). null when the app was never here. It throws when the store cannot be read. */
export async function inStore<T>(app: Host, read: (db: DatabaseSync) => T): Promise<T | null> {
  const path = HOSTS[app].store();
  // One store is one app's. Somebody who pointed OPENWORLD_LOCALIDE_DB at T3 Code's has it as Local IDE's already.
  if (app === 't3code' && sameFile(path, localideStore())) return null;
  return inStoreAt(path, read);
}

/** Left out of the line before its turn: it says nothing of the thread (the rule of both apps, as in localide.ts). */
const BEGAN = "l.status <> 'queued' AND NOT (l.status = 'cancelled' AND json_extract(l.payload_json, '$.startedAt') IS NULL)";
/** The run a thread stands by: its last one that began. */
export const LAST_RUN = `(SELECT l.run_id FROM orchestration_v2_projection_runs l WHERE l.thread_id = t.thread_id AND ${BEGAN} ORDER BY l.ordinal DESC LIMIT 1)`;
/** What the thread `t`, standing by the run `r`, asks you: the kind of its open request, the newest one. An older run's is out of date. */
export const ASKS = `(SELECT q.kind FROM orchestration_v2_projection_runtime_requests q WHERE q.thread_id = t.thread_id AND q.status = 'pending' AND q.resolved_at IS NULL
  AND q.created_at >= coalesce(r.requested_at, '') ORDER BY q.created_at DESC LIMIT 1)`;
/** The threads you see in the app's own list: no helpers, side chats or steps of a workflow. */
export const LISTED = `t.archived_at IS NULL AND t.deleted_at IS NULL AND coalesce(json_extract(t.payload_json, '$.lineage.relationshipToParent'), '') <> 'subagent'
  AND coalesce(json_extract(t.payload_json, '$.lineage.sideChat'), 0) = 0 AND coalesce(json_extract(t.payload_json, '$.lineage.workflowStep'), 0) = 0`;
/** Where both apps keep the threads that are in no project. */
export const NO_PROJECT = 'No project';

interface Row {
  id: string; title: string; project: string | null; root: string | null; worktree: string | null; model: string | null; createdAt: string; changedAt: string;
  run: string | null; status: string | null; askedAt: string | null; endedAt: string | null; lastAt: string | null; queued: number; asks: string | null;
}

/** The threads that were used since `after` or are not done, the last one used first. */
async function threads(app: Host, after: number) {
  const store = HOSTS[app].store(), host = await hostOf(store);
  return await inStore(app, (db) => {
    const rows = db.prepare(`
      SELECT t.thread_id AS id, t.title, p.title AS project, p.workspace_root AS root, json_extract(t.payload_json, '$.worktreePath') AS worktree,
        coalesce(json_extract(r.payload_json, '$.modelSelection.model'), json_extract(t.payload_json, '$.modelSelection.model')) AS model, t.created_at AS createdAt, t.updated_at AS changedAt,
        r.run_id AS run, r.status, r.requested_at AS askedAt, r.completed_at AS endedAt,
        CASE WHEN r.completed_at IS NULL THEN (SELECT i.updated_at FROM orchestration_v2_projection_turn_items i WHERE i.run_id = r.run_id ORDER BY i.ordinal DESC LIMIT 1) END AS lastAt,
        EXISTS (SELECT 1 FROM orchestration_v2_projection_runs q WHERE q.thread_id = t.thread_id AND q.status = 'queued' AND q.completed_at IS NULL) AS queued, ${ASKS} AS asks
      FROM orchestration_v2_projection_threads t
      LEFT JOIN projection_projects p ON p.project_id = t.project_id
      LEFT JOIN orchestration_v2_projection_runs r ON r.run_id = ${LAST_RUN}
      WHERE ${LISTED} AND p.deleted_at IS NULL`).all() as unknown as Row[];
    const environment = readLocalIdeEnvironment(store), stepOf = stepsIn(db), now = Date.now(), endOf = cutOff(db, host, now);
    return rows.flatMap((row) => {
      const worked = Math.max(...[row.askedAt, row.lastAt].map((at) => Date.parse(at ?? '') || 0));
      const updatedAt = Math.max(worked, ...[row.createdAt, row.changedAt, row.endedAt].map((at) => Date.parse(at ?? '') || 0));
      // (Nor is one open, or a question in it, that nobody is at work on any more.)
      const left = !!row.run && !row.endedAt && !!endOf({ id: row.run, threadId: row.id, startedAt: row.askedAt ?? row.createdAt, status: row.status ?? '', waits: !!row.asks || row.status === 'waiting' });
      const open = !!row.run && !row.endedAt && !left, asks = !!row.asks && !left;
      // (A run can be "waiting" in the store with nothing asked: its turn is over and the app is still putting its files away.)
      const status: SeenSession['status'] = asks ? 'waiting' : open && worked > now - SILENT ? 'running' : row.queued ? 'queued' : row.status === 'failed' ? 'failed' : 'idle';
      if (updatedAt < after && !open && !row.queued && !asks) return [];
      const session: SeenSession = {
        id: row.id, dir: row.worktree || (row.project !== NO_PROJECT && row.root) || homedir(), label: HOSTS[app].name, title: row.title, model: row.model, status,
        ...(status === 'running' ? { doing: stepOf(row.run!) } : {}), startedAt: row.askedAt ?? row.createdAt, updatedAt, href: HOSTS[app].link(environment, row.id),
      };
      return [{ session, project: row.project && row.project !== NO_PROJECT ? row.project : '' }];
    }).sort((a, b) => b.session.updatedAt - a.session.updatedAt);
  }) ?? [];
}

/** The threads of an app, by what the bot needs to pick the one you mean. `project` is '' for a thread in none. */
export async function hostThreads(app: Host, after: number): Promise<{ id: string; title: string; project: string; status: string }[]> {
  return (await threads(app, after)).map(({ session: { id, title, status }, project }) => ({ id, title, project, status }));
}
/** The same threads as sessions, which is what `hostControl` takes. */
export const hostSessions = (app: Host): Reader => async (after) => (await threads(app, after)).map(({ session }) => session);

/** Longer than this, a message is cut: the bot needs what it says, not a pasted file. */
const LONGEST = 4000;
/** What you and the agent said last. What another agent or the app itself wrote into the thread is neither, and left out. */
export const hostWords = (app: Host): Words => async (id, limit) => (await inStore(app, (db) => (db.prepare(`
  SELECT type, substr(json_extract(payload_json, '$.text'), 1, ${LONGEST + 1}) AS text, coalesce(json_extract(payload_json, '$.startedAt'), updated_at) AS at
  FROM orchestration_v2_projection_turn_items
  WHERE thread_id = ? AND (type = 'assistant_message' OR (type = 'user_message' AND coalesce(json_extract(payload_json, '$.createdBy'), 'user') = 'user'))
    AND trim(coalesce(json_extract(payload_json, '$.text'), '')) <> ''
  ORDER BY ordinal DESC LIMIT ?`).all(id, Math.max(0, Math.floor(limit))) as { type: string; text: string; at: string | null }[])
  .reverse().map(({ type, text, at }) => ({ from: type === 'user_message' ? 'you' as const : 'agent' as const, text: text.length > LONGEST ? `${text.slice(0, LONGEST)}…` : text, at })))) ?? [];
