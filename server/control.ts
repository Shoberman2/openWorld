// One pull request or issue of a repo in more detail, for reading. Nothing here writes to GitHub.
import type { Express, Request, Response } from 'express';
import { forShown, prDetail, issueDetail } from './github.ts';

type Handler = (req: Request) => Promise<unknown>;
const h = (fn: Handler) => async (req: Request, res: Response) => {
  try {
    res.json(await fn(req));
  } catch (e: any) {
    res.status(e.status && e.status >= 400 && e.status < 600 ? e.status : 500).json({ error: e.message || String(e) });
  }
};

const num = (req: Request) => {
  const n = Number(req.params.n);
  if (!Number.isInteger(n) || n <= 0) throw Object.assign(new Error('Bad number'), { status: 400 });
  return n;
};

export function registerControl(app: Express) {
  app.get('/api/projects/:repo/prs/:n', h((req) => forShown(String(req.params.repo), async (repo) => prDetail(repo, num(req)))));
  app.get('/api/projects/:repo/issues/:n', h((req) => forShown(String(req.params.repo), async (repo) => issueDetail(repo, num(req)))));
}
