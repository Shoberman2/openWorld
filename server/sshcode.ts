import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { commandStep, toolStep } from '../shared/steps.ts';
import { isThreadId } from '../shared/work.ts';
import type { SshcodeActivity, SshcodeRun, SshcodeWaiting } from '../shared/types.ts';
import { HOME } from './config.ts';

const day = 86_400_000;
export const sshcodeStore = () => process.env.OPENWORLD_SSHCODE_DB
  || join(process.env.T3CODE_HOME || join(homedir(), '.sshcode'), 'userdata', 'statev2.sqlite');
const residentKey = (id: string) => createHash('sha256').update(id).digest('hex').slice(0, 16);

export function readSshcodeEnvironment(path = sshcodeStore()) {
  try {
    const id = readFileSync(join(dirname(path), 'environment-id'), 'utf8').trim();
    return /^[A-Za-z0-9._-]{6,128}$/.test(id) ? id : null;
  } catch { return null; }
}

/** Null for an id that no link can lead to. */
export function sshcodeThreadUrl(environment: string | null, thread: string) {
  return environment && isThreadId(thread) ? `sshcode://threads/${encodeURIComponent(environment)}/${encodeURIComponent(thread)}` : null;
}

export async function openSshcodeStore(path = sshcodeStore()) {
  if (!existsSync(path)) return null;
  // Local OpenWorld can still start on Node versions where SQLite needs an experimental flag.
  const sqlite = await import('node:sqlite').catch(() => null);
  if (!sqlite) return null;
  const db = new sqlite.DatabaseSync(path, { readOnly: true, allowExtension: false });
  db.exec('PRAGMA busy_timeout = 200;');
  return db;
}
const activeStatuses = new Set(['preparing', 'queued', 'starting', 'running', 'waiting', 'pending']);
const providerNames: Record<string, string> = {
  codex: 'Codex', claudeAgent: 'Claude Code', claude: 'Claude Code', grok: 'Grok', cursor: 'Cursor',
  opencode: 'OpenCode', openCode: 'OpenCode', gemini: 'Gemini', antigravity: 'Antigravity',
};
const projectNames: Record<string, string> = {
  utern: 'UTern', leed: 'Leed Media', sparktechstudio: 'SparkTech Studios', 'ungoverned-news': 'Ungoverned News',
  validate: 'Validate-s', openstudy: 'openStudy', ballotwatch: 'BallotWatch',
};

interface Thread {
  id: string;
  title: string;
  projectId: string;
  checkout: string | null;
  parentId: string | null;
}
interface Run extends Omit<SshcodeRun, 'projectId' | 'residentId' | 'threadId'> {
  threadId: string;
  startedAt: string;
  childId?: string | null;
}
const runColumns = `
  r.run_id AS id, r.thread_id AS threadId, t.title,
  coalesce(r.provider_instance_id, r.provider) AS provider,
  json_extract(r.payload_json, '$.modelSelection.model') AS model,
  r.requested_at AS startedAt, r.completed_at AS finishedAt, r.status
`;
const liveRuns = `
  SELECT ${runColumns}, EXISTS (
    SELECT 1 FROM orchestration_v2_projection_runtime_requests q
    WHERE q.thread_id = t.thread_id AND q.status = 'pending'
      AND q.resolved_at IS NULL AND q.created_at >= r.requested_at
  ) AS needsInput
  FROM orchestration_v2_projection_runs r
  JOIN orchestration_v2_projection_threads t ON t.thread_id = r.thread_id
  WHERE r.status IN ('queued', 'preparing', 'starting', 'running', 'waiting')
    AND r.completed_at IS NULL
    AND r.ordinal = (SELECT max(ordinal) FROM orchestration_v2_projection_runs WHERE thread_id = t.thread_id)
`;

function readAssignments(): Map<string, string> {
  try {
    const value: unknown = JSON.parse(readFileSync(join(HOME, 'sshcode-projects.json'), 'utf8'));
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

/** Everything read for the city, for this server. The city gets cityActivity (activity-feed.ts). */
export async function readSshcodeActivity(
  path = sshcodeStore(),
  now = Date.now(),
  assignments = readAssignments(),
): Promise<SshcodeActivity | null> {
  const db = await openSshcodeStore(path);
  if (!db) return null;
  const environment = readSshcodeEnvironment(path);
  try {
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
    const live = db.prepare(liveRuns).all() as unknown as (Run & { needsInput: number })[];
    const cutoff = new Date(now - day).toISOString();
    const completed = db.prepare(`
      SELECT ${runColumns}
      FROM orchestration_v2_projection_runs r
      JOIN orchestration_v2_projection_threads t ON t.thread_id = r.thread_id
      WHERE r.completed_at >= ? AND t.archived_at IS NULL AND t.deleted_at IS NULL
      ORDER BY r.completed_at DESC LIMIT 160
    `).all(cutoff) as unknown as Run[];
    const children = db.prepare(`
      SELECT subagent_id AS id, thread_id AS threadId, child_thread_id AS childId,
        coalesce(provider_instance_id, provider) AS provider,
        coalesce(json_extract(payload_json, '$.title'), 'Subagent') AS title,
        coalesce(json_extract(payload_json, '$.model'), json_extract(payload_json, '$.modelSelection.model')) AS model,
        started_at AS startedAt, completed_at AS finishedAt, status
      FROM orchestration_v2_projection_subagents
      WHERE completed_at >= ? OR status IN ('queued','preparing','starting','running','waiting','pending')
    `).all(cutoff) as unknown as Run[];
    // Who waits, and for which kind of answer. What was asked is not read: it is answered in SSHCode.
    const pending = db.prepare(`
      SELECT runtime_request_id AS id, thread_id AS threadId, kind
      FROM orchestration_v2_projection_runtime_requests
      WHERE status = 'pending' AND resolved_at IS NULL AND kind IN ('user_input','command','file_change','file_read','mcp-elicitation')
      ORDER BY created_at DESC LIMIT 100
    `).all() as unknown as { id: string; threadId: string; kind: string }[];
    db.exec('COMMIT');

    const projects = new Map<string, string>();
    const addProject = (name: string) => {
      const id = name.toLowerCase();
      if (!projects.has(id)) projects.set(id, name);
      return id;
    };
    for (const project of projectRows) if (project.name !== 'No project') addProject(project.name);
    // The city can route newly seen work to an existing place until it finds the project a building.
    addProject('Open Work');
    const assigned = new Map<string, string>();
    const projectFor = (thread: Thread) => {
      const owner = (thread.parentId && threadMap.get(thread.parentId)) || thread;
      const known = assigned.get(owner.id);
      if (known) return known;
      const workspace = registered.get(owner.projectId);
      const checkout = workspace?.name === 'No project' ? findScratchCheckout(owner.checkout, workspace.root) : null;
      const name = (workspace && workspace.name !== 'No project' ? workspace.name : null)
        || assignments.get(owner.id)
        || (checkout ? projectNames[checkout.toLowerCase()] ?? basename(checkout).replaceAll('-', ' ') : 'Open Work');
      const id = addProject(name);
      assigned.set(owner.id, id);
      return id;
    };
    // The latest step of each agent at work, in the run it is on. Only its kind (or the file's name) leaves this function.
    const stepOf = (() => {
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
    })();
    const childThreads = new Set(children.map((run) => run.childId).filter(Boolean));
    const publicRun = (run: Run, status = run.status): SshcodeRun | null => {
      const thread = threadMap.get(run.threadId);
      if (!thread) return null;
      const identity = run.childId ?? ('childId' in run ? run.id : run.threadId);
      const residentId = residentKey(identity);
      const childRun = run.childId ? live.find((child) => child.threadId === run.childId) : null;
      const targetThread = run.childId && threadMap.has(run.childId) ? run.childId : run.threadId;
      const parent = 'childId' in run ? run.threadId : thread.parentId;
      const liveRun = run.finishedAt ? undefined : 'childId' in run ? childRun?.id : run.id;
      return { id: run.id, residentId, projectId: projectFor(thread), title: run.title, doing: liveRun && stepOf(liveRun), provider: providerNames[run.provider] ?? run.provider ?? 'Agent',
        model: run.model, status, finishedAt: run.finishedAt, startedAt: run.startedAt, threadId: targetThread,
        href: sshcodeThreadUrl(environment, targetThread), parentResidentId: parent ? residentKey(parent) : undefined };
    };
    const active: SshcodeRun[] = [], recent: SshcodeRun[] = [];
    for (const run of live) {
      if (childThreads.has(run.threadId)) continue;
      const entry = publicRun(run, run.needsInput ? 'waiting' : run.status);
      if (entry) active.push(entry);
    }
    for (const run of completed) {
      if (childThreads.has(run.threadId)) continue;
      const entry = publicRun(run);
      if (entry) recent.push(entry);
    }
    for (const run of children) {
      const entry = publicRun(run, run.status === 'pending' ? 'waiting' : run.status);
      if (!entry) continue;
      if (run.finishedAt) recent.push(entry);
      else if (activeStatuses.has(run.status)) active.push(entry);
    }
    const inbox: SshcodeWaiting[] = pending.flatMap(({ id, threadId, kind }) => {
      const thread = threadMap.get(threadId);
      return thread ? [{ id, threadId, projectId: projectFor(thread), kind: kind === 'user_input' || kind === 'mcp-elicitation' ? 'question' : 'approval' }] : [];
    });
    return {
      inbox, projects: Array.from(projects, ([id, name]) => ({ id, name })),
      active,
      recent: recent.sort((a, b) => (b.finishedAt ?? '').localeCompare(a.finishedAt ?? '')).slice(0, 160),
    };
  } finally {
    db.close();
  }
}

/** What Claude Code, Codex and the others call the sessions that SSHCode runs. */
export async function sshcodeSessionIds(): Promise<string[]> {
  const db = await openSshcodeStore();
  if (!db) return [];
  try {
    return (db.prepare("SELECT json_extract(payload_json, '$.nativeThreadRef.nativeId') AS id FROM orchestration_v2_projection_provider_threads").all() as { id: string | null }[])
      .flatMap(({ id }) => id ? [id] : []);
  } finally { db.close(); }
}
