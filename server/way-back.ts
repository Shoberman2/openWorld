// What the buttons on an agent's page do on this computer: bring the window of its session to the front, go on with one that is
// closed, or copy the command for that. Each is asked for with the key of a session, which is looked up again first: the
// page can be older than what goes on. Nothing else can be opened, run or copied through here.
import type { Express, Request, Response, NextFunction } from 'express';
import type { Done } from '../shared/bot.ts';
import { say } from './bring-back.ts';
import { loopback } from './guard.ts';
import { freshSessions, isUnsure, PRESSED } from './local-sessions.ts';
import { commandFor, goOn, show, type Kept } from './session-ways.ts';

/** `text`: what the page is to copy itself, where this computer has no command for it. */
type Did = Done & { text?: string };
const no = (words: string): Did => ({ ok: false, say: words }), HIDDEN = 'Private projects are hidden.';

/** The commands that put what they are given on the clipboard: of a Mac, of Windows, and of the two ways Linux draws its windows. */
const CLIPBOARD: [string, string[]][] = process.platform === 'darwin' ? [['/usr/bin/pbcopy', []]] : process.platform === 'win32' ? [['clip.exe', []]]
  // (These go on running to hand it out. Cut off from what they print, nobody waits for that.)
  : ['wl-copy', 'xclip -selection clipboard', 'xsel --clipboard --input'].slice(process.env.WAYLAND_DISPLAY ? 0 : 1).map((line) => ['/bin/sh', ['-c', `${line} >/dev/null 2>&1`]]);
/** Hidden meanwhile, it is not put there any more either. */
export async function copyCommand(s: Kept, hidden: () => boolean = () => false, ways = CLIPBOARD): Promise<Did> {
  const command = commandFor(s);
  if (!command) return no('This session has no command that takes it up again.');
  for (const [bin, args] of ways) {
    if (hidden()) return no(HIDDEN);
    if ((await say(bin, args, command)).ok) return { ok: true, say: 'Copied. Paste it in a terminal.' };
  }
  return { ok: true, say: '', text: command };
}

/** A session goes on in one new window, and not in two: asked for again while that opens, or just after, it is the same one. */
const SETTLES = 15_000;
const opened = new Map<string, { until: number; did: Promise<Did> }>();
export function goOnOnce(key: string, open: () => Promise<Did>, now: () => number = Date.now): Promise<Did> {
  for (const [k, { until }] of opened) if (now() >= until) opened.delete(k);
  const before = opened.get(key);
  if (before) return before.did;
  const did = open(), mine = { until: Infinity, did };
  opened.set(key, mine);
  // (Not opened: it can be tried again at once.)
  void did.then(({ ok }) => { if (ok) mine.until = now() + SETTLES; else opened.delete(key); }, () => opened.delete(key));
  return did;
}

const DOES: Record<string, (s: Kept, key: string, hidden: () => boolean) => Promise<Did>> = { show: (s) => show(s), again: (s, key) => goOnOnce(key, () => goOn(s)), copy: (s, _key, hidden) => copyCommand(s, hidden) };
export function registerWayBack(app: Express, hidden: () => boolean, does = DOES) {
  app.post('/api/work/:what', (req: Request, res: Response, next: NextFunction) => {
    const what = Object.hasOwn(does, String(req.params.what)) ? does[String(req.params.what)] : null, key = String(req.body?.key ?? '');
    if (!what) return next();
    if (!loopback(req.socket.remoteAddress)) return res.status(403).json({ error: 'Do this on the computer that runs OpenWorld.' });
    const answer = async (): Promise<Did> => {
      if (hidden()) return no(HIDDEN);
      const { found, unsure } = await freshSessions(PRESSED), s = found.find((one) => `session ${one.app}:${one.id}` === key);
      // (One that could not be looked up is not said to be closed.)
      if (!hidden() && isUnsure(unsure, key.replace(/^session /, ''))) return no('OpenWorld could not check this session. Try again.');
      if (!s || hidden()) return no('That session was closed or is hidden now.');
      // It can take a while (macOS may ask you first), and what it says can name a folder or a session.
      const did = await what(s, key, hidden);
      return hidden() ? no(HIDDEN) : did;
    };
    answer().then((did) => res.json(did), next);
  });
}
