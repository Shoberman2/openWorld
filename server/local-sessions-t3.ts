// T3 Code's threads on this computer, from the store it keeps them in: ~/.t3/userdata/statev2.sqlite, opened read-only.
// Its public source says what is in there (github.com/pingdotgg/t3code, 0.1.0 to 0.1.17). It is no promised interface: a
// version that keeps them another way is one that could not be read, and then only T3 Code's threads are missing. Versions
// before 0.1.0 had another store (state.sqlite), which is not read. A thread's title is not asked for.
import { homedir } from 'node:os';
import { appName, isThreadId, t3ThreadUrl } from '../shared/work.ts';
import { inStoreAt } from './app-stores.ts';
import { cutOff, hostOf, readLocalIdeEnvironment, sameFile, localideSessionIds, localideStore, stepsIn, t3Store } from './localide.ts';

const DAY = 86_400_000;
/** The states of a run that is not over (OrchestrationV2RunStatus). */
const LIVE = "('queued', 'preparing', 'starting', 'running', 'waiting')";
/**
 * One that was cancelled before it began, by T3 Code's own rule (latestExecutedRun). It says nothing of the runs in front of
 * it, where one that began says that they are over. "cancelled" alone does not tell the two apart: startedAt does. Where a
 * store has no startedAt it is not known, and what is open in front of it counts, as for an Local IDE thread (localide.ts).
 */
const NEVER_BEGAN = "(l.status = 'cancelled' AND json_extract(l.payload_json, '$.startedAt') IS NULL)";

export interface T3Thread {
  id: string;
  /** The run that it stands by. */
  run: string;
  /** The one that is in line behind that. Local IDE's own list goes by it. */
  inLine?: string;
  /** Opens it in T3 Code's desktop app. null when no link can. */
  href: string | null;
  /** The app the agent in it runs on, by one of our own names. */
  provider: string;
  model: string | null;
  /** The folder of its project. A worktree can be named after what was asked, so that is not looked at. */
  dir: string;
  status: 'running' | 'waiting' | 'queued' | 'idle' | 'failed';
  /** As in session-types.ts: both when the run was cut off and its own word is still that it goes on, and only the second when it says that it was stopped. */
  unended?: true;
  cut?: true;
  doing?: string;
  startedAt: string;
  updatedAt: number;
}
interface Row { id: string; run: string; project: string; dir: string; status: string; startedAt: string; finishedAt: string | null; lastAt: string | null; asks: number; provider: string; model: string | null; began: string | null }
/** Which of its runs a thread stands by: one that is at work or waits for you, then one that is in line, then one that is over. */
const FIRST: Record<T3Thread['status'], number> = { running: 0, waiting: 0, queued: 1, idle: 2, failed: 2 };

/**
 * The threads that are at work, wait for you, are in line or ended today. Each has its latest run that is in line, its latest
 * that is not, and its latest that is neither in line nor was cancelled there, and stands by the one that comes first (FIRST). One that was
 * cancelled in the line counts only where nothing else of today is there: it says nothing of how the run before it ended. What T3 Code leaves out of its own list (helpers, side chats, steps of a workflow) is left out here.
 * `silent`: a run that has shown nothing for this long was cut off. T3 Code only finds that out when it is started again.
 * Where it says itself since when it runs, or that it is gone, that is known at once. One that waits for you does so for as long
 * as T3 Code really runs. (Where that is not known it is half an hour as well: `cutOff`.)
 */
export async function t3Threads(silent: number, now = Date.now(), path = t3Store()): Promise<T3Thread[]> {
  // One store is one app's. Somebody who pointed OPENWORLD_LOCALIDE_DB here has it as Local IDE's already.
  if (sameFile(path, localideStore())) return [];
  const environment = readLocalIdeEnvironment(path), host = await hostOf(path);
  return await inStoreAt(path, (db) => {
    const rows = db.prepare(`
      SELECT t.thread_id AS id, r.run_id AS run, p.title AS project, p.workspace_root AS dir, r.status, r.requested_at AS startedAt, r.completed_at AS finishedAt,
        CASE WHEN r.completed_at IS NULL THEN (SELECT max(i.updated_at) FROM orchestration_v2_projection_turn_items i WHERE i.run_id = r.run_id) END AS lastAt,
        EXISTS (SELECT 1 FROM orchestration_v2_projection_runtime_requests q WHERE q.thread_id = t.thread_id AND q.status = 'pending'
          AND q.resolved_at IS NULL AND q.created_at >= r.requested_at) AS asks,
        coalesce(n.driver, r.provider_instance_id, r.provider) AS provider, json_extract(r.payload_json, '$.modelSelection.model') AS model, json_extract(r.payload_json, '$.startedAt') AS began
      FROM orchestration_v2_projection_runs r
      JOIN orchestration_v2_projection_threads t ON t.thread_id = r.thread_id
      JOIN projection_projects p ON p.project_id = t.project_id
      LEFT JOIN orchestration_v2_projection_provider_threads n ON n.provider_thread_id = r.provider_thread_id
      WHERE (r.completed_at >= ? OR (r.completed_at IS NULL AND r.status IN ${LIVE}))
        AND t.archived_at IS NULL AND t.deleted_at IS NULL AND p.deleted_at IS NULL
        AND coalesce(json_extract(t.payload_json, '$.lineage.relationshipToParent'), '') <> 'subagent'
        AND coalesce(json_extract(t.payload_json, '$.lineage.sideChat'), 0) = 0 AND coalesce(json_extract(t.payload_json, '$.lineage.workflowStep'), 0) = 0
        AND r.run_id IN (
          (SELECT l.run_id FROM orchestration_v2_projection_runs l WHERE l.thread_id = t.thread_id AND (l.status = 'queued') = (r.status = 'queued') ORDER BY l.ordinal DESC LIMIT 1),
          (SELECT l.run_id FROM orchestration_v2_projection_runs l WHERE l.thread_id = t.thread_id AND l.status <> 'queued' AND NOT ${NEVER_BEGAN} ORDER BY l.ordinal DESC LIMIT 1))
      ORDER BY coalesce(r.completed_at, lastAt, r.requested_at) DESC`).all(new Date(now - DAY).toISOString()) as unknown as Row[];
    const stepOf = stepsIn(db), endOf = cutOff(db, host, now);
    const threads = new Map<string, T3Thread>(), queued = new Map(rows.flatMap((r) => (r.status === 'queued' && !r.finishedAt ? [[r.id, r.run] as const] : [])));
    const today = rows.map((r) => ({ ...r, never: r.status === 'cancelled' && r.began == null, updatedAt: Math.max(...[r.startedAt, r.finishedAt, r.lastAt].map((at) => Date.parse(at ?? '') || 0)) })).filter((r) => isThreadId(r.id) && r.updatedAt >= now - DAY);
    const begun = new Set(today.flatMap((r) => (r.never || r.status === 'queued' ? [] : [r.id])));
    for (const { never, updatedAt, ...r } of today) {
      if (never && begun.has(r.id)) continue;
      // (A question that is open is one of the run before it: one that is in line has asked nothing.)
      const status: T3Thread['status'] | 'cut' = r.finishedAt ? (r.status === 'failed' ? 'failed' : 'idle') : r.status === 'queued' ? 'queued' : endOf({ id: r.run, threadId: r.id, startedAt: r.startedAt, status: r.status, waits: !!r.asks || r.status === 'waiting' }) ? 'cut' : r.asks || r.status === 'waiting' ? 'waiting' : updatedAt > now - silent ? 'running' : 'cut', how = status === 'cut' ? 'idle' : status;
      const other = threads.get(r.id), stopped = !!r.finishedAt && !never && /^(?:cancelled|interrupted)$/.test(r.status), ends = status === 'cut' ? { unended: true as const, cut: true as const } : stopped ? { cut: true as const } : {};
      if (other && FIRST[other.status] <= FIRST[how]) continue;
      threads.set(r.id, { id: r.id, run: r.run, ...(queued.has(r.id) && queued.get(r.id) !== r.run ? { inLine: queued.get(r.id) } : {}), href: t3ThreadUrl(environment, r.id), provider: appName(r.provider ?? ''), model: r.model,
        // "No project" is where T3 Code keeps the threads that are in none.
        dir: r.project === 'No project' || !r.dir ? homedir() : r.dir, status: how, ...ends, doing: status === 'running' ? stepOf(r.run) : undefined, startedAt: r.startedAt, updatedAt });
    }
    return [...threads.values()].slice(0, 40);
  }) ?? [];
}

/** The same for T3 Code as for Local IDE: what the others call the sessions that it runs. */
export const t3SessionIds = (): Promise<string[]> => localideSessionIds(t3Store());
