// Work pulse: live state of each repo (CI, PRs, issues, commits, releases), drawn onto its building.
// GitHub is polled in the background; the last good pulse is kept on disk so a restart is instant.
import { join } from 'node:path';
import type { Express, Request, Response } from 'express';
import type { AgentInfo, RepoPulse, ServerMsg } from '../shared/types.ts';
import { PATHS, readJson, writeJson } from './config.ts';
import { isHiddenRepo, listRepos, repoPulses, type RawPulse } from './github.ts';
import { listAgents } from './agents.ts';

const FILE = join(PATHS.home, 'pulse.json');
const REFRESH_MS = 2 * 60_000;
const STALE_DAYS = 30;

let broadcast: (msg: ServerMsg) => void = () => {};

/** The part of a pulse that, when it changes, is worth telling the clients about. */
const sig = (p: RepoPulse) => JSON.stringify({ ...p, updatedAt: '' });

function withAgents(p: Omit<RepoPulse, 'activeAgents' | 'needsYou' | 'updatedAt'>, agents: AgentInfo[]): RepoPulse {
  const mine = agents.filter((a) => a.repo.toLowerCase() === p.repo.toLowerCase());
  const waiting = mine.filter((a) => a.status === 'needs_input').length;
  return {
    ...p,
    stale: Date.now() - Date.parse(p.pushedAt) > STALE_DAYS * 86_400_000,
    activeAgents: waiting,
    needsYou: waiting + p.openPrs.filter((pr) => pr.isAgent).length,
    updatedAt: new Date().toISOString(),
  };
}

// The last good pulse of every repo. While private repos are hidden theirs stay in here, and in the file, and are not given out.
const pulses = new Map<string, RepoPulse>(readJson<RepoPulse[]>(FILE, []).map((p) => [p.repo, p]));

function put(next: RepoPulse) {
  const prev = pulses.get(next.repo);
  pulses.set(next.repo, next);
  if (!prev || sig(prev) !== sig(next)) {
    // It was asked for a while ago, and may have been hidden since.
    if (!isHiddenRepo(next.repo)) broadcast({ type: 'pulse:update', pulse: next });
    return true;
  }
  return false;
}

function save() {
  writeJson(FILE, [...pulses.values()]);
}

let refreshing: Promise<void> | null = null;
export function refreshPulse(): Promise<void> {
  refreshing ??= (async () => {
    try {
      const repos = await listRepos();
      const raw: Map<string, RawPulse> = await repoPulses(repos);
      const agents = listAgents();
      for (const r of repos) {
        const p = raw.get(r.name);
        if (p) put(withAgents({ repo: r.name, stale: false, ...p }, agents));
      }
      save();
    } catch (e: any) {
      console.warn('pulse refresh failed:', e.message); // keep the last good pulse
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

/** What may be shown at this moment, with the agents counted as they are now. */
export function getPulse(): RepoPulse[] {
  const agents = listAgents();
  return [...pulses.values()].filter((p) => !isHiddenRepo(p.repo)).map((p) => ({ ...withAgents(p, agents), updatedAt: p.updatedAt }));
}

export function registerPulse(app: Express, bc: (msg: ServerMsg) => void) {
  broadcast = bc;
  app.get('/api/pulse', (_req: Request, res: Response) => { res.json(getPulse()); });
  app.get('/api/pulse/:repo', (req: Request, res: Response) => {
    const name = String(req.params.repo), all = getPulse(), p = all.find((x) => x.repo === name) ?? all.find((x) => x.repo.toLowerCase() === name.toLowerCase());
    if (!p) res.status(404).json({ error: 'No pulse for that repo yet' });
    else res.json(p);
  });
  // First refresh shortly after start (the repo list warms up first), then every couple of minutes.
  setTimeout(() => void refreshPulse(), 3_000);
  setInterval(() => void refreshPulse(), REFRESH_MS).unref();
}
