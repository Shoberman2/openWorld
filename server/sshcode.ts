import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import type { CityControlCatalog, CityQuestion, CityTranscriptEntry, SshcodeActivity, SshcodeInboxItem, SshcodeRun } from '../shared/types.ts';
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

export function sshcodeThreadUrl(environment: string | null, thread: string) {
  return environment ? `sshcode://threads/${encodeURIComponent(environment)}/${encodeURIComponent(thread)}` : null;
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
    const pending = db.prepare(`
      SELECT q.runtime_request_id AS id, q.thread_id AS threadId, q.kind, q.created_at AS createdAt,
        json_extract(i.payload_json, '$.questions') AS questions, json_extract(i.payload_json, '$.prompt') AS prompt,
        json_extract(i.payload_json, '$.options') AS options
      FROM orchestration_v2_projection_runtime_requests q
      LEFT JOIN orchestration_v2_projection_turn_items i ON i.thread_id = q.thread_id AND i.node_id = q.node_id
        AND i.type IN ('user_input_request','approval_request') AND i.status = 'waiting'
        AND json_extract(i.payload_json, '$.requestId') = q.runtime_request_id
      WHERE q.status = 'pending' AND q.resolved_at IS NULL AND q.kind IN ('user_input','command','file_change','file_read','mcp-elicitation')
      ORDER BY q.created_at DESC LIMIT 100
    `).all() as unknown as { id: string; threadId: string; kind: string; createdAt: string; questions: string | null; prompt: string | null; options: string | null }[];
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
    const childThreads = new Set(children.map((run) => run.childId).filter(Boolean));
    const publicRun = (run: Run, status = run.status): SshcodeRun | null => {
      const thread = threadMap.get(run.threadId);
      if (!thread) return null;
      const identity = run.childId ?? ('childId' in run ? run.id : run.threadId);
      const residentId = residentKey(identity);
      const childRun = run.childId ? live.find((child) => child.threadId === run.childId) : null;
      const targetThread = run.childId && threadMap.has(run.childId) ? run.childId : run.threadId;
      const parent = 'childId' in run ? run.threadId : thread.parentId;
      return { id: run.id, residentId, projectId: projectFor(thread), title: run.title, provider: providerNames[run.provider] ?? run.provider ?? 'Agent',
        model: run.model, status, finishedAt: run.finishedAt, startedAt: run.startedAt, threadId: targetThread,
        href: sshcodeThreadUrl(environment, targetThread), parentResidentId: parent ? residentKey(parent) : undefined,
        controlRunId: !run.finishedAt ? ('childId' in run ? childRun?.id : run.id) : undefined };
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
    const inbox: SshcodeInboxItem[] = pending.flatMap((item) => {
      const thread = threadMap.get(item.threadId);
      if (!thread) return [];
      let questions: CityQuestion[] = [];
      if (item.questions) {
        try {
          const raw = JSON.parse(item.questions) as { id: string; question: string; options?: { label: string }[]; allowCustomAnswer?: boolean }[];
          if (raw.length <= 12 && raw.every((q) => q.question.length <= 4000)) {
            questions = raw.map((q) => ({ id: q.id, text: q.question, choices: q.options?.map((o) => o.label) ?? [], freeText: q.allowCustomAnswer !== false }));
          }
        } catch { /* The original thread still has the request if this older schema cannot display it. */ }
      }
      const kind = item.kind === 'user_input' || item.kind === 'mcp-elicitation' ? 'question' : 'approval';
      const decisions: SshcodeInboxItem['decisions'] = [];
      if (kind === 'approval' && item.prompt && item.prompt.length <= 12_000) {
        try {
          const options = item.options ? JSON.parse(item.options) as { decision: string; warning?: string }[] : null;
          for (const decision of ['accept', 'decline'] as const) {
            if (!options || options.some((option) => option.decision === decision && !option.warning)) decisions.push(decision);
          }
        } catch { /* Reviews with provider-specific choices remain available in SSHCode. */ }
      }
      return [{ id: item.id, threadId: item.threadId, projectId: projectFor(thread), title: thread.title,
        kind, questions, decisions, prompt: item.prompt?.slice(0, 12_000),
        createdAt: item.createdAt, href: sshcodeThreadUrl(environment, item.threadId) }];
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


export async function sshcodeCatalog(): Promise<CityControlCatalog> {
  const db = await openSshcodeStore();
  if (!db) return { projects: [], models: [] };
  try {
    const projects = db.prepare('SELECT project_id AS id, title AS name FROM projection_projects WHERE deleted_at IS NULL ORDER BY title').all() as CityControlCatalog['projects'];
    const models = db.prepare(`
      SELECT coalesce(r.provider_instance_id, r.provider) AS instanceId,
        json_extract(r.payload_json, '$.modelSelection.model') AS model
      FROM orchestration_v2_projection_runs r
      WHERE json_extract(r.payload_json, '$.modelSelection.model') IS NOT NULL
      GROUP BY 1, 2 ORDER BY max(r.requested_at) DESC LIMIT 36
    `).all() as CityControlCatalog['models'];
    return { projects, models };
  } finally { db.close(); }
}

export async function searchSshcodeThreads(query: string): Promise<SshcodeRun[]> {
  const db = await openSshcodeStore();
  if (!db) return [];
  try {
    const rows = db.prepare(`
      SELECT t.thread_id AS id, t.title, t.default_provider AS provider, p.title AS project
      FROM orchestration_v2_projection_threads t
      LEFT JOIN projection_projects p ON p.project_id = t.project_id AND p.deleted_at IS NULL
      WHERE t.archived_at IS NULL AND t.deleted_at IS NULL
        AND (instr(lower(t.title), lower(?)) > 0 OR instr(lower(p.title), lower(?)) > 0)
      ORDER BY t.updated_at DESC, t.thread_id LIMIT 31
    `).all(query, query) as unknown as { id: string; title: string; provider: string; project: string | null }[];
    const environment = readSshcodeEnvironment();
    return rows.map(({ id, title, provider, project }) => ({
      id, title, provider: providerNames[provider] ?? provider, threadId: id, href: sshcodeThreadUrl(environment, id),
      projectId: project?.toLowerCase() ?? '', residentId: residentKey(id), model: null, status: '', finishedAt: null,
    }));
  } finally { db.close(); }
}

export async function sshcodeTranscript(threadId: string): Promise<CityTranscriptEntry[]> {
  const db = await openSshcodeStore();
  if (!db) return [];
  try {
    return (db.prepare(`
      SELECT CASE WHEN type = 'user_message' THEN 'user' ELSE 'assistant' END AS role,
        substr(json_extract(payload_json, '$.text'), 1, 3500) AS text
      FROM orchestration_v2_projection_turn_items
      WHERE thread_id = ? AND type IN ('user_message', 'assistant_message')
        AND json_extract(payload_json, '$.text') IS NOT NULL
      ORDER BY ordinal DESC LIMIT 16
    `).all(threadId) as unknown as CityTranscriptEntry[]).reverse();
  } finally { db.close(); }
}
