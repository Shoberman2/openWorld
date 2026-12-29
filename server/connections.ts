// What Settings says of the agents on this computer: every app OpenWorld found, how many of its sessions are in the city, and
// the AI app the bot thinks with. Names and numbers only: nothing of a session itself.
import { existsSync } from 'node:fs';
import type { Express, NextFunction, Request, Response } from 'express';
import type { Connection, Connections } from '../shared/types.ts';
import { appName, holderOf, standing, workKey } from '../shared/work.ts';
import { localideWork } from './activity-feed.ts';
import { AGENT_CLIS } from './agent-clis.ts';
import { brains } from './bot-brain.ts';
import { loopback } from './guard.ts';
import { freshSessions, withLocalSessions } from './local-sessions.ts';
import { onPath } from './on-path.ts';
import { SESSION_APPS } from './session-apps.ts';
import { appsHere } from './session-seats.ts';
import { HOSTS } from './localide-words.ts';

/** The name an app goes by where it has no session to say so. */
const nameOf = (app: string) => AGENT_CLIS.find((c) => c.id === SESSION_APPS[app]?.cli)?.name ?? (app === 't3code' ? HOSTS.t3code.name : appName(app));

async function found(): Promise<Connection[]> {
  const [{ found, unread }, { activity, missed }] = await Promise.all([freshSessions(), localideWork()]);
  const all = new Map<string, Connection>(), row = (name: string) => { const old = all.get(name) ?? { name, sessions: 0, working: 0, asks: 0 }; all.set(name, old); return old; };
  // On this computer, also when nothing was done in it today.
  for (const { cli } of Object.values(SESSION_APPS)) { const of = AGENT_CLIS.find((c) => c.id === cli); if (of && onPath(of.bins[0])) row(of.name); }
  for (const { name, store } of Object.values(HOSTS)) if (existsSync(store())) row(name);
  for (const name of appsHere()) row(name);
  const feed = withLocalSessions(activity, found), told = new Set<string>();
  // What is going on comes first, so it is what a session stands by.
  for (const run of [...feed.active, ...feed.recent]) {
    const key = workKey(run), how = standing(run);
    if (told.has(key)) continue;
    told.add(key);
    const app = row(holderOf(run) || appName(run.provider));
    app.sessions++;
    if (how === 'work') app.working++; else if (how === 'ask') app.asks++;
  }
  for (const app of unread) row(nameOf(app)).unread = true;
  if (missed) row(HOSTS.localide.name).unread = true;
  return [...all.values()].sort((a, b) => b.sessions - a.sessions || a.name.localeCompare(b.name));
}

export function registerConnections(app: Express, hidden: () => boolean) {
  app.get('/api/connections', (req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!loopback(req.socket.remoteAddress)) return res.status(403).json({ error: 'Look at this on the computer that runs OpenWorld.' });
    const answer = async (): Promise<Connections> => {
      const [apps, [bot]] = await Promise.all([hidden() ? [] : found(), brains()]);
      return { apps: hidden() ? [] : apps, bot: bot?.label ?? null, hidden: hidden() };
    };
    answer().then((all) => res.json(all), next);
  });
}
