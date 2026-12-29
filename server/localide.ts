import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { commandStep, toolStep } from '../shared/steps.ts';
import { isThreadId, projectLabel } from '../shared/work.ts';
import type { LocalIdeActivity, LocalIdeProject, LocalIdeRun, LocalIdeWaiting } from '../shared/types.ts';
import { bornAt, isStill, runs } from './agent-processes.ts';
import { inStoreAt, storeStamp } from './app-stores.ts';
import { HOME } from './config.ts';
import { calledAs } from './project-names.ts';
import { homeOf, isCopyOf } from './home-of.ts';
import { SILENT } from './session-types.ts';

const day = 86_400_000;
const storeIn = (home: string) => join(home, 'userdata', 'statev2.sqlite');
/** Whether two paths are one file, also through a link. */
export const sameFile = (...paths: [string, string]) => { const [a, b] = paths.map((p) => { try { return realpathSync(p); } catch { return resolve(p); } }); return a === b; };
/** T3 Code's own store (local-sessions-t3.ts). Local IDE keeps one of the same kind, in a folder of its own. */
export const t3Store = () => process.env.OPENWORLD_T3CODE_DB || storeIn(join(homedir(), '.t3'));
/** Both apps go by T3CODE_HOME. Where it names the folder that T3 Code has its store in, that is not Local IDE's. */
export const localideStore = () => {
  if (process.env.OPENWORLD_LOCALIDE_DB) return process.env.OPENWORLD_LOCALIDE_DB;
  const set = process.env.T3CODE_HOME && storeIn(process.env.T3CODE_HOME);
  return set && !sameFile(set, t3Store()) ? set : storeIn(join(homedir(), '.localide'));
};
export const residentKey = (id: string) => createHash('sha256').update(id).digest('hex').slice(0, 16);

/** Where a project or a run is on this computer. That is kept beside them and not in them, so nothing that is made of them for a page can have it. */
const places = new WeakMap<object, string[]>();
export const notePlace = (it: LocalIdeProject | LocalIdeRun, ...dirs: (string | null | undefined)[]) => { places.set(it, dirs.filter((dir): dir is string => !!dir)); };
export const foldersOf = (it: LocalIdeProject | LocalIdeRun): string[] => places.get(it) ?? [];
/** The business of Operations that a folder is or belongs to (studio-city.ts). `part`: its own folder, where that is only a part of the repository around it, or all that is known of a copy. `folders`: those of all of them. */
export type BusinessAt = { (dir: string): { id: string; part: string | null } | null; folders?: string[] };
/** The business a project is. (Local IDE can have two of one name in two folders. When those are two businesses, it is neither.) */
export function businessIn(project: LocalIdeProject, businessAt: BusinessAt): string | undefined {
  const ids = new Set(foldersOf(project).flatMap((dir) => businessAt(dir)?.id ?? []));
  return ids.size === 1 ? [...ids][0] : undefined;
}
/** Whether a name is a place on this computer: "/work/shop", "C:\\work", "~/shop". (Not "clients/alpha/demo": somebody wrote that as the name of a project, and it keeps it.) */
export const isPath = (name: string) => /^(?:[\\/]|~[^\\/]*[\\/]|\.{1,2}[\\/]|[a-z]:[\\/]|file:)/i.test(name);

export function readLocalIdeEnvironment(path = localideStore()) {
  try {
    const id = readFileSync(join(dirname(path), 'environment-id'), 'utf8').trim();
    return /^[A-Za-z0-9._-]{6,128}$/.test(id) ? id : null;
  } catch { return null; }
}

/** Null for an id that no link can lead to. */
export function localideThreadUrl(environment: string | null, thread: string) {
  return environment && isThreadId(thread) ? `localide://threads/${encodeURIComponent(environment)}/${encodeURIComponent(thread)}` : null;
}

/** The program that works for a store: since when it runs, that it is gone, or null where that is not known. */
export type StoreHost = { since: number } | 'gone' | null;
/**
 * The same as the program says it itself, in a file beside its store. The number in there is only believed of a program that was
 * there when it was written: a crash leaves the file behind, and after a restart of the computer the number is somebody else's.
 * null: there is no such file (it takes that away when it is closed, and earlier versions had none), or this computer does not say when a program began.
 */
export async function hostOf(path = localideStore()): Promise<StoreHost> {
  try {
    const file = join(dirname(path), 'server-runtime.json'), { pid, startedAt } = JSON.parse(readFileSync(file, 'utf8')) as { pid?: unknown; startedAt?: unknown };
    if (!Number.isInteger(pid) || (pid as number) < 2) return null;
    const since = Date.parse(String(startedAt)) || 0, born = await bornAt([pid as number]);
    if (!runs(pid as number)) return 'gone';
    return !born.has(pid as number) ? null : isStill(pid as number, since || statSync(file).mtimeMs, born) ? { since } : 'gone';
  } catch { return null; }
}
/**
 * When the last thing happened in a run that nobody is at work on any more, or null. A program that ends without a word leaves
 * its runs as they were, and finds that out only when it is started again, or not at all. In one that really runs, what waits
 * for an answer stays as the app itself shows it, for as long as that takes, and so does what is in line. (It is started again
 * in a moment when it is updated.) Where it is not known whether it runs, a run is over half an hour after the last thing in it, also one that waits.
 */
export function cutOff(db: DatabaseSync, host: StoreHost, now: number): (run: { id: string; threadId: string; startedAt: string; status: string; waits: boolean }) => string | null {
  const ask = (sql: string) => { try { return db.prepare(sql); } catch { return null; } };
  const wrote = ask('SELECT max(updated_at) AS at FROM orchestration_v2_projection_turn_items WHERE run_id = ?'), asked = ask("SELECT max(created_at) AS at FROM orchestration_v2_projection_runtime_requests WHERE thread_id = ? AND status = 'pending'");
  return ({ id, threadId, startedAt, status, waits }) => {
    if (status === 'queued' || host && host !== 'gone' && (waits || now - host.since < 300_000 || Date.parse(startedAt) >= host.since)) return null;
    const at = [startedAt, ...[wrote?.get(id), waits ? asked?.get(threadId) : null].map((row) => (row as { at: string | null } | null | undefined)?.at ?? '')].reduce((a, b) => (Date.parse(b) > Date.parse(a) ? b : a)), when = Date.parse(at) || 0;
    return (!host ? now - when > SILENT : host === 'gone' ? now - when > 120_000 : when < host.since) ? at : null;
  };
}
const activeStatuses = new Set(['preparing', 'queued', 'starting', 'running', 'waiting', 'pending']);
const providerNames: Record<string, string> = {
  codex: 'Codex', claudeAgent: 'Claude Code', claude: 'Claude Code', grok: 'Grok', cursor: 'Cursor',
  opencode: 'OpenCode', openCode: 'OpenCode', gemini: 'Gemini', antigravity: 'Antigravity',
};

interface Thread {
  id: string;
  title: string;
  projectId: string;
  checkout: string | null;
  parentId: string | null;
}
interface Run extends Omit<LocalIdeRun, 'projectId' | 'residentId' | 'threadId'> {
  threadId: string;
  startedAt: string;
  childId?: string | null;
}
/** A run of a thread: its place there, and whether it was cancelled before it began. */
interface Placed extends Run { ordinal: number; neverBegan: number }
/**
 * A request that was taken out of the line: cancelled, with no startedAt in its payload (T3 Code's rule too). It says nothing
 * of the runs in front of it, where one that began says that they are over. Where a store has no startedAt at all it is not
 * known, and what is open in front of it counts.
 */
const neverBegan = (run: string) => `(${run}.status = 'cancelled' AND json_extract(${run}.payload_json, '$.startedAt') IS NULL)`;
const runColumns = `
  r.run_id AS id, r.thread_id AS threadId, t.title,
  coalesce(r.provider_instance_id, r.provider) AS provider,
  json_extract(r.payload_json, '$.modelSelection.model') AS model,
  r.requested_at AS startedAt, r.completed_at AS finishedAt, r.status,
  r.ordinal, ${neverBegan('r')} AS neverBegan
`;
/**
 * How each thread stands: by its newest run, or, when that one is in line, by the run at work or waiting for you in front
 * of it. A later run that began says that the ones before it are over, whatever they were left as. One that was cancelled
 * before it began is passed over. `newestId` is what the thread's entry goes by, whichever run it stands by.
 */
const liveRuns = `
  SELECT ${runColumns}, n.run_id AS newestId, EXISTS (
    SELECT 1 FROM orchestration_v2_projection_runtime_requests q
    WHERE q.thread_id = t.thread_id AND q.status = 'pending'
      AND q.resolved_at IS NULL AND q.created_at >= r.requested_at
  ) AS needsInput
  FROM orchestration_v2_projection_runs n
  JOIN orchestration_v2_projection_threads t ON t.thread_id = n.thread_id
  JOIN orchestration_v2_projection_runs r ON r.run_id = coalesce((
    SELECT a.run_id FROM orchestration_v2_projection_runs a
    WHERE n.status = 'queued' AND a.thread_id = n.thread_id AND a.completed_at IS NULL
      AND a.status IN ('preparing', 'starting', 'running', 'waiting')
      AND NOT EXISTS (SELECT 1 FROM orchestration_v2_projection_runs l
        WHERE l.thread_id = a.thread_id AND l.ordinal > a.ordinal AND l.status <> 'queued' AND NOT ${neverBegan('l')})
  ), n.run_id)
  WHERE n.status IN ('queued', 'preparing', 'starting', 'running', 'waiting')
    AND n.completed_at IS NULL
    AND n.ordinal = (SELECT max(l.ordinal) FROM orchestration_v2_projection_runs l WHERE l.thread_id = t.thread_id AND NOT ${neverBegan('l')})
`;

function readAssignments(): Map<string, string> {
  try {
    const value: unknown = JSON.parse(readFileSync(join(HOME, 'localide-projects.json'), 'utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value)) return new Map();
    return new Map(Object.entries(value).flatMap(([id, name]) => typeof name === 'string' && name.trim()
      ? [[id, name.trim().slice(0, 70)] as const] : []));
  } catch {
    return new Map();
  }
}

function findScratchCheckout(path: string | null, scratch: string) {
  if (!path || dirname(path) !== scratch) return null;
  try {
    const projects = readdirSync(path, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.') && existsSync(join(path, entry.name, '.git')));
    if (projects.length === 1) return projects[0].name;
  } catch { /* The scratch checkout may have been moved or deleted. */ }
  return null;
}

/** The latest step of each agent at work, in the run it is on. Only its kind (or the file's name) leaves this function. */
export function stepsIn(db: DatabaseSync): (runId: string) => string | undefined {
  try {
    const last = db.prepare(`SELECT type, json_extract(payload_json, '$.toolName') AS tool, json_extract(payload_json, '$.fileName') AS file,
      CASE WHEN type IN ('command_execution', 'dynamic_tool') THEN json_extract(payload_json, '$.input') END AS input
      FROM orchestration_v2_projection_turn_items WHERE run_id = ? ORDER BY ordinal DESC LIMIT 1`);
    return (runId: string): string | undefined => {
      const step = last.get(runId) as { type: string; tool: string | null; file: string | null; input: string | null } | undefined;
      if (step?.type === 'command_execution') return commandStep(step.input ?? '');
      if (step?.type === 'file_change') return toolStep('Edit', { file_path: step.file });
      if (step?.type === 'dynamic_tool') { try { return toolStep(step.tool ?? '', JSON.parse(step.input ?? '{}') ?? {}); } catch { return toolStep(step.tool ?? ''); } }
      return step ? ({ web_search: 'Searching the web', file_search: 'Looking through the files', subagent: 'Briefing a helper', assistant_message: 'Writing an answer' } as Record<string, string>)[step.type] ?? 'Thinking it over' : undefined;
    };
  } catch { return () => undefined; }
}

/** Everything read for the city, for this server. The city gets cityActivity (activity-feed.ts). */
export async function readLocalIdeActivity(
  path = localideStore(),
  now = Date.now(),
  assignments = readAssignments(),
): Promise<LocalIdeActivity | null> {
  const environment = readLocalIdeEnvironment(path), host = await hostOf(path);
  return inStoreAt(path, (db) => {
    db.exec('BEGIN;');
    const projectRows = db.prepare('SELECT project_id AS id, title AS name, workspace_root AS root FROM projection_projects WHERE deleted_at IS NULL').all() as { id: string; name: string; root: string }[];
    const registered = new Map(projectRows.map((p) => [p.id, p]));
    const threads = db.prepare(`
      SELECT thread_id AS id, title, project_id AS projectId,
        json_extract(payload_json, '$.worktreePath') AS checkout,
        CASE WHEN json_extract(payload_json, '$.lineage.relationshipToParent') = 'subagent'
          THEN json_extract(payload_json, '$.lineage.parentThreadId') END AS parentId
      FROM orchestration_v2_projection_threads WHERE archived_at IS NULL AND deleted_at IS NULL
    `).all() as unknown as Thread[];
    const threadMap = new Map(threads.map((thread) => [thread.id, thread]));
    const live = db.prepare(liveRuns).all() as unknown as (Placed & { needsInput: number; newestId: string })[];
    const cutoff = new Date(now - day).toISOString();
    const completed = db.prepare(`
      SELECT ${runColumns}
      FROM orchestration_v2_projection_runs r
      JOIN orchestration_v2_projection_threads t ON t.thread_id = r.thread_id
      WHERE r.completed_at >= ? AND t.archived_at IS NULL AND t.deleted_at IS NULL
      ORDER BY r.completed_at DESC LIMIT 160
    `).all(cutoff) as unknown as Placed[];
    const children = db.prepare(`
      SELECT subagent_id AS id, thread_id AS threadId, child_thread_id AS childId,
        coalesce(provider_instance_id, provider) AS provider,
        coalesce(json_extract(payload_json, '$.title'), 'Subagent') AS title,
        coalesce(json_extract(payload_json, '$.model'), json_extract(payload_json, '$.modelSelection.model')) AS model,
        started_at AS startedAt, completed_at AS finishedAt, status
      FROM orchestration_v2_projection_subagents
      WHERE completed_at >= ? OR status IN ('queued','preparing','starting','running','waiting','pending')
    `).all(cutoff) as unknown as Run[];
    // Who waits, and for which kind of answer. What was asked is not read: it is answered in Local IDE.
    const pending = db.prepare(`
      SELECT runtime_request_id AS id, thread_id AS threadId, kind
      FROM orchestration_v2_projection_runtime_requests
      WHERE status = 'pending' AND resolved_at IS NULL AND kind IN ('user_input','command','file_change','file_read','mcp-elicitation')
      ORDER BY created_at DESC LIMIT 100
    `).all() as unknown as { id: string; threadId: string; kind: string }[];
    db.exec('COMMIT');

    const projects = new Map<string, string>(), roots = new Map<string, Set<string>>();
    const addRoot = (id: string, root: string | null) => { if (root) roots.set(id, (roots.get(id) ?? new Set()).add(root)); };
    const addProject = (name: string) => {
      // One that is called by where it is: the page hears nothing of that, in its name or in its id. (An office is found by both, so every other one keeps its own.)
      const path = isPath(name), id = path ? `path:${residentKey(name)}` : name.toLowerCase();
      if (!projects.has(id)) {
        const label = path ? projectLabel(name) : name, same = [...projects.values()].filter((other) => path && other.replace(/ \d+$/, '') === label).length;
        projects.set(id, same ? `${label} ${same + 1}` : label);
      }
      return id;
    };
    for (const project of projectRows) if (project.name !== 'No project') addRoot(addProject(project.name), project.root);
    const placed = new Set(roots.keys());
    // The city can route newly seen work to an existing place until it finds the project a building.
    addProject('Open Work');
    const assigned = new Map<string, string>();
    /** The project of a thread that has none: what the copy it made for itself is a copy of, called as Local IDE calls that. `at`: the folder of that copy. Null when nobody knows it. */
    const copied = (path: string | null, scratch: string): { name: string; at: string } | null => {
      const home = path ? homeOf(path) : null, checkout = home?.passing ? null : findScratchCheckout(path, scratch);
      if (checkout) return { name: calledAs(checkout), at: join(path!, checkout) };
      const of = home?.passing ? [...new Set(projectRows.filter((p) => p.name !== 'No project' && isCopyOf(home, p.root)).map((p) => p.name))] : [];
      const name = home?.passing === 'copy' ? basename(home.root) : home?.passing && home.repo ? basename(home.repo) : '';
      return of.length === 1 ? { name: of[0], at: path! } : name ? { name: calledAs(name), at: path! } : null;
    };
    const projectFor = (thread: Thread) => {
      const owner = (thread.parentId && threadMap.get(thread.parentId)) || thread;
      const known = assigned.get(owner.id);
      if (known) return known;
      const workspace = registered.get(owner.projectId);
      const copy = workspace?.name === 'No project' ? copied(owner.checkout, workspace.root) : null;
      const name = (workspace && workspace.name !== 'No project' ? workspace.name : null)
        || assignments.get(owner.id)
        || (copy?.name ?? 'Open Work');
      const id = addProject(name);
      // (One that has a folder of its own is there, whatever else is worked on under its name.)
      if (copy && !placed.has(id)) addRoot(id, copy.at);
      assigned.set(owner.id, id);
      return id;
    };
    const stepOf = stepsIn(db);
    const childThreads = new Set(children.map((run) => run.childId).filter(Boolean));
    const publicRun = (run: Run, status = run.status): LocalIdeRun | null => {
      const thread = threadMap.get(run.threadId);
      if (!thread) return null;
      const identity = run.childId ?? ('childId' in run ? run.id : run.threadId);
      const residentId = residentKey(identity);
      const childRun = run.childId ? live.find((child) => child.threadId === run.childId) : null;
      const targetThread = run.childId && threadMap.has(run.childId) ? run.childId : run.threadId;
      const parent = 'childId' in run ? run.threadId : thread.parentId;
      // (One in line has taken no step.)
      const liveRun = run.finishedAt ? undefined : 'childId' in run ? childRun?.id : run.status === 'queued' ? undefined : run.id;
      return { id: run.id, residentId, projectId: projectFor(thread), title: run.title, doing: liveRun && stepOf(liveRun), provider: providerNames[run.provider] ?? run.provider ?? 'Agent',
        model: run.model, status, finishedAt: run.finishedAt, startedAt: run.startedAt, threadId: targetThread,
        href: localideThreadUrl(environment, targetThread), parentResidentId: parent ? residentKey(parent) : undefined };
    };
    const active: LocalIdeRun[] = [], recent: LocalIdeRun[] = [], endOf = cutOff(db, host, now), ended = new Set<string>();
    for (const run of live) {
      if (childThreads.has(run.threadId)) continue;
      const over = endOf({ ...run, waits: !!run.needsInput || run.status === 'waiting' }), entry = publicRun(over ? { ...run, finishedAt: over } : run, over ? 'interrupted' : run.needsInput ? 'waiting' : run.status);
      if (over) ended.add(run.threadId);
      if (entry) (over ? recent : active).push({ ...entry, id: run.newestId });
    }
    const stands = new Map(live.map((run) => [run.threadId, run.ordinal]));
    for (const run of completed) {
      if (childThreads.has(run.threadId)) continue;
      // Taken out of the line behind what the thread stands by, it is no end of that thread: it would be told as "Finished".
      if (run.neverBegan && run.ordinal > (stands.get(run.threadId) ?? Infinity)) continue;
      const entry = publicRun(run);
      if (entry) recent.push(entry);
    }
    for (const run of children) {
      // (A helper in line is part of the work of the thread that asked it, and is told as before: as about to begin.)
      // (With the thread that asked it cut off, it is over as well.)
      const over = !run.finishedAt && ended.has(run.threadId) ? recent.find((r) => r.threadId === run.threadId)?.finishedAt ?? null : null;
      const entry = over ? publicRun({ ...run, finishedAt: over }, 'interrupted') : publicRun(run, run.status === 'pending' ? 'waiting' : run.status === 'queued' ? 'starting' : run.status);
      if (!entry) continue;
      if (over) { recent.push(entry); continue; }
      if (run.finishedAt) recent.push(entry);
      else if (activeStatuses.has(run.status)) active.push(entry);
    }
    // (What a thread asked that is cut off cannot be answered any more.)
    const inbox: LocalIdeWaiting[] = pending.filter((q) => !ended.has(q.threadId)).flatMap(({ id, threadId, kind }) => {
      const thread = threadMap.get(threadId);
      return thread ? [{ id, threadId, projectId: projectFor(thread), kind: kind === 'user_input' || kind === 'mcp-elicitation' ? 'question' : 'approval' }] : [];
    });
    for (const run of [...active, ...recent]) { const thread = threadMap.get(run.threadId!), home = registered.get(thread?.projectId ?? ''); notePlace(run, thread?.checkout || (home?.name === 'No project' ? null : home?.root)); }
    return {
      inbox, projects: Array.from(projects, ([id, name]) => { const project = { id, name }; notePlace(project, ...roots.get(id) ?? []); return project; }),
      active,
      recent: recent.filter((r) => (r.finishedAt ?? '') >= cutoff).sort((a, b) => (b.finishedAt ?? '').localeCompare(a.finishedAt ?? '')).slice(0, 160),
    };
  });
}

/** What each store said last of these, and how it looked from outside just before that. */
const idsIn = new Map<string, { stamp: string; ids: string[] }>();
/** What Claude Code, Codex and the others call the sessions that Local IDE runs, or the app whose store this is, so that none is shown twice. While that cannot be read, it is what it was. (The whole list is read for it, so that is only done when the store was written since.) */
export async function localideSessionIds(path = localideStore()): Promise<string[]> {
  const stamp = storeStamp(path), old = idsIn.get(path);
  if (stamp && old?.stamp === stamp) return old.ids;
  try { const ids = await readSessionIds(path); if (ids) idsIn.set(path, { stamp, ids }); } catch { /* It is locked, or being written. */ }
  return idsIn.get(path)?.ids ?? [];
}
/** null: there is no store now. It can be on its way to another place, or its app is being updated. */
async function readSessionIds(path: string): Promise<string[] | null> {
  return inStoreAt(path, (db) => (db.prepare("SELECT json_extract(payload_json, '$.nativeThreadRef.nativeId') AS id FROM orchestration_v2_projection_provider_threads").all() as { id: unknown }[])
    .flatMap(({ id }) => (typeof id === 'string' && id ? [id] : [])));
}
