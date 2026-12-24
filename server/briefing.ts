import { join } from 'node:path';
import type { Express } from 'express';
import { headline } from '../shared/briefing.ts';
import type { AgentInfo, Briefing } from '../shared/types.ts';
import { PATHS, readJson, writeJson, logEvent } from './config.ts';
import { listAgents } from './agents.ts';
import { getPulse } from './pulse.ts';

// The briefing: what happened while you were away, shown on the apartment desk. Plain facts from the saved agent runs
// and the pulse; no LLM. Both leave out what is hidden when they are asked, so it is put together again for each answer.

const FILE = join(PATHS.home, 'briefing.json');
const DAY = 86400_000;

function lastSeen(): string | null {
  return readJson<{ seenAt?: string }>(FILE, {}).seenAt ?? null;
}

const endedSince = (a: AgentInfo, since: number) => !!a.endedAt && new Date(a.endedAt).getTime() >= since;

export function buildBriefing(sinceParam?: string): Briefing {
  const now = Date.now();
  const sinceIso = sinceParam && !isNaN(Date.parse(sinceParam)) ? new Date(sinceParam).toISOString() : lastSeen() ?? new Date(now - DAY).toISOString();
  const since = new Date(sinceIso).getTime();
  const agents = listAgents();
  const pulse = getPulse();
  const b: Omit<Briefing, 'headline'> = {
    since: sinceIso,
    finished: agents.filter((a) => (a.status === 'done' || a.status === 'error') && endedSince(a, since)),
    needsInput: agents.filter((a) => a.status === 'needs_input'),
    failingCi: pulse.filter((p) => p.ci === 'failing').map((p) => ({ repo: p.repo, since: p.ciSince })),
    newPrs: pulse
      .flatMap((p) => p.openPrs.map((pr) => ({ ...pr, repo: p.repo })))
      .filter((pr) => new Date(pr.createdAt).getTime() >= since)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  };
  return { ...b, headline: headline(b) };
}

export function registerBriefing(app: Express) {
  app.get('/api/briefing', (req, res) => {
    res.json(buildBriefing(typeof req.query.since === 'string' ? req.query.since : undefined));
  });
  app.post('/api/briefing/seen', (_req, res) => {
    writeJson(FILE, { seenAt: new Date().toISOString() });
    logEvent('briefing_seen');
    res.json({ ok: true });
  });
}
