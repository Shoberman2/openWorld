// The bot in the corner, on this computer: what it can see (every session the city has, by the title it has in its own app),
// and what it can do with one (the control of that app, session-apps.ts). What it says and when it asks first is in
// shared/botMind.ts, and the AI app it thinks with in bot-brain.ts. The talk is kept in ~/.openworld/bot.json, for you alone.
import { chmodSync, existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Express, NextFunction, Request, Response } from 'express';
import { BOT_MAX, oneLine, type BotLine, type Done } from '../shared/bot.ts';
import { cleanTitle } from '../shared/botPlain.ts';
import { makeBot, PATIENCE, reaches, type Bot, type How, type Ops, type OpsLook, type Store, type Think, type World } from '../shared/botMind.ts';
import type { Thread } from '../shared/botRules.ts';
import { nameKey } from '../shared/names.ts';
import { appName, holderOf, projectLabel, standing, stepWords, wasCut, workKey } from '../shared/work.ts';
import { localideWork } from './activity-feed.ts';
import { AGENT_CLIS } from './agent-clis.ts';
import { standBy, think as ask } from './bot-brain.ts';
import { canType, typeInto, type Look } from './bring-back.ts';
import { HOME, logEvent } from './config.ts';
import { hostControl } from './control-localide.ts';
import { loopback } from './guard.ts';
import { chairName, ownFolders } from './local-projects.ts';
import { reportedWords } from './local-sessions-reported.ts';
import { freshSessions, isUnsure, localSessions, PRESSED, projectsOf, standsNow, withLocalSessions, type Found } from './local-sessions.ts';
import { onPath } from './on-path.ts';
import { SESSION_APPS } from './session-apps.ts';
import { DAY, type Control, type Off, type SeenSession } from './session-types.ts';
import { HOSTS, hostThreads, hostWords, inStore, NO_PROJECT, type Host } from './localide-words.ts';
import { isCard } from './studio-city.ts';
import { studioNow } from './studio.ts';

const no = (say: string): Done => ({ ok: false, say });
const keyOf = (s: Pick<Found, 'app' | 'id'>) => `session ${s.app}:${s.id}`;
/** "thread <id>" is one of Local IDE's. */
const inLocalIde = (key: string) => (key.startsWith('thread ') ? key.slice('thread '.length) : null);

// ---------- what it sees ----------

/** Every thread and session of the city, under the title it has in its own app. */
async function threads(): Promise<Thread[]> {
  const [{ activity }, all_, t3, ops] = await Promise.all([localideWork(), localSessions(), hostThreads('t3code', Date.now() - DAY).catch(() => []), studioNow()]);
  // (What Operations says itself is not also taken from the files it writes for OpenWorld.)
  const found = ops.feed.state === 'on' ? all_.filter((s) => !isCard(s)) : all_;
  const feed = withLocalSessions(activity, found), projects = new Map(feed.projects.map((p) => [p.id, p.name])), all = new Map<string, Thread>();
  const known = new Map(found.map((s) => [keyOf(s), s])), titles = new Map(t3.map((t) => [`session t3code:${t.id}`, t.title]));
  // What is going on comes first, so it is what a thread stands by. (The page has the same list: client/src/work/items.ts.)
  for (const run of [...feed.active, ...feed.recent]) {
    const key = workKey(run), s = known.get(key);
    if (all.has(key)) continue;
    all.set(key, { key, title: titles.get(key) ?? (s ? (cleanTitle(s.title) && s.title) : run.title), app: appName(run.provider), inside: holderOf(run), project: projectLabel(projects.get(run.projectId) ?? ''), dir: s?.dir ?? null, ...(s?.place?.seat?.tty && SESSION_APPS[s.app]?.typed ? { typed: true } : {}),
      standing: standing(run), ...(wasCut(run) ? { cut: true } : {}), step: stepWords(run), model: run.model, at: Date.parse(run.finishedAt ?? '') || (s?.updatedAt ?? 0) || Date.parse(run.startedAt ?? '') || 0 });
  }
  return [...all.values()];
}

/** Every project whose folder is known: the ones you added, then those of Local IDE and T3 Code, then the ones that sessions work in. */
async function projects(): Promise<{ name: string; dir: string }[]> {
  const of = (app: Host) => inStore(app, (db) => db.prepare('SELECT title AS name, workspace_root AS dir FROM projection_projects WHERE deleted_at IS NULL AND title <> ?').all(NO_PROJECT) as { name: string; dir: string }[]).catch(() => null);
  const [ssh, t3, found] = await Promise.all([of('localide'), of('t3code'), localSessions()]), projectOf = projectsOf(found);
  const all = new Map<string, { name: string; dir: string }>();
  for (const { name, dir } of [...ownFolders(), ...ssh ?? [], ...t3 ?? [], ...found.map((s) => { const { root, name } = projectOf(s); return { name: name === 'Open Work' ? '' : name, dir: root }; })]) {
    const label = projectLabel(name);
    if (name && dir && !all.has(nameKey(label)) && existsSync(dir)) all.set(nameKey(label), { name: label, dir });
  }
  return [...all.values()];
}

/** The session behind a key, looked up again now. */
async function now(key: string): Promise<{ s: Found; control?: Control } | string> {
  const { found, unsure } = await freshSessions(PRESSED), s = found.find((one) => keyOf(one) === key);
  // (One that could not be looked up is not said to be closed.)
  if (isUnsure(unsure, key.replace(/^session /, ''))) return `${s ? appName(s.label) : 'That session'} could not be read just now, so nothing was done. Try again.`;
  if (!s) return 'That session was closed.';
  return { s, control: SESSION_APPS[s.app]?.control };
}

// ---------- what it does ----------

/** When something was last typed into a session. An app takes a moment to say that it began: until then the next words would land in the middle of that. */
const typedAt = new Map<string, number>();
const SETTLES = 8000;
const justTyped = (key: string) => { const now = Date.now(); for (const [k, at] of typedAt) if (now - at > 60_000) typedAt.delete(k); typedAt.set(key, now); };

/**
 * Tells a session something. Most apps have a way for that. Some have none for a session that is open in a terminal: there
 * it is typed, as you would, and only when its app says that its last turn ended well and that this window has it. Anything else
 * that is on the screen could be a question, and Enter an answer to it: Grok Build offers you a larger plan there when you have
 * reached a limit.
 */
async function send(t: Thread, text: string, { once }: How, off: Off): Promise<Done> {
  const thread = inLocalIde(t.key);
  if (thread) return hostControl('localide').send!({ id: thread } as SeenSession, text, once, off);
  const it = await now(t.key), over = off();
  if (over || typeof it === 'string') return no(over || it as string);
  const { s, control } = it, seat = s.place?.seat, at = seat?.host?.name ?? 'its terminal', app = appName(s.label), has = SESSION_APPS[s.app]?.typed;
  if (s.status === 'waiting') return no(`It waits for your answer in ${at}. Open it: I do not answer that for you.`);
  if (s.nameless) return no(`${app} does not say whether it waits for you, so I do not type into it. Open it and say it there.`);
  if (!seat?.pid || !seat.tty || !has) return control?.send ? control.send(s, text, once, off) : no(`Nothing can be sent to ${app} from here. Open it and say it there.`);
  const last = typedAt.get(t.key) ?? 0;
  if (s.status === 'failed') return no(`It hit a problem. Look at it in ${at} first: there may be a question on its screen.`);
  if (s.status !== 'idle' || (Date.now() - last < SETTLES && s.updatedAt < last + 1000)) return no(`It is still working. I can type it into ${at} when it is done, so ask me again then.`);
  if (s.unended) return no(`${app} does not say that it is done, and there may be a question on its screen. Look at it in ${at}.`);
  if (!s.place!.sure || !canType(seat.host)) return no(`It is open in ${at}, and I cannot type into that window. Open it and say it there.`);
  /** Its app is asked how it stands and whether it is open in that window, right before anything is typed, and again before Enter. */
  const look: Look = async () => {
    if (off()) return 'other';
    const [stands, open] = await Promise.all([standsNow(s.app, s.id), has(s, seat.pid)]);
    return off() || !open || !stands || stands.unended ? 'other' : stands.status === 'idle' || stands.status === 'running' ? stands.status : stands.status === 'waiting' ? 'asks' : 'other';
  };
  const before = typedAt.get(t.key), line = oneLine(text), nothing = (say: string) => { if (before) typedAt.set(t.key, before); else typedAt.delete(t.key); return no(say); }, unsure = (say: string): Done => ({ ok: false, unsure: true, say });
  justTyped(t.key);
  switch (await typeInto({ ...seat, app: s.app }, text, look, off)) {
    // (A line break would have sent what is before it.)
    case 'sent': return { ok: true, ...(line === text.trim() ? { say: `Typed into ${at}.` } : { say: `Typed into ${at}, as one line.`, text: line }) };
    case 'not': return nothing(off() || `Something changed in ${at} just now, so nothing was typed. Look there.`);
    case 'nowhere': return nothing(off() || `I cannot see the line to write on in ${at}, and something may be asked there. So I typed nothing. Look there.`);
    case 'taken': return nothing(off() || `Something is written in ${at} already, or asked there. So I typed nothing. Look there.`);
    case 'long': return nothing(`That is too long for ${at}: I can only type about 1,000 characters into it, all at once. So I typed nothing. Write it there yourself, or say it in fewer words.`);
    // (Terminal puts an Enter behind all that is typed into it.)
    case 'held': return unsure(seat.host!.name === 'Terminal' ? `The words are in ${at}, with the Enter that it puts behind them${off() ? '.' : ', and something else began there meanwhile. Look there.'}`
      : off() ? `The words are in ${at}, and I did not press Enter.` : `The words are in ${at}, but something else began there meanwhile, so I did not press Enter. Look there.`);
    case 'begun': return unsure(off() ? `Only the beginning of your words is in ${at}, and I did not press Enter.` : `Something changed in ${at} while I typed, so only the beginning of your words is there, and I did not press Enter. Look there.`);
    case 'beside': return unsure(`Something else is written in ${at}, so your words stand beside it and I did not press Enter. Look there.`);
    case 'left': return unsure(`The words are in ${at}. I cannot see what else is written there, so I left Enter to you.`);
    case 'partly': return unsure(off() ? `The words are in ${at}, and I did not press Enter.` : `I see only the end of your words in ${at}, so I did not press Enter. Look there, and press it when all of them are there.`);
    case 'unseen': return unsure(`I typed into ${at} and do not see your words on the line to write on, so I stopped and did not press Enter. Some of them may be there. Look there.`);
    // (A second try would write them twice.)
    case 'typed': return unsure(`The words are in ${at}, but Enter did not get through. Look there before you send it again.`);
    case 'unknown': return unsure(`I cannot see in ${at} whether the words got through. Look there before you send it again.`);
    case 'denied': return nothing(`macOS does not let OpenWorld type into ${at}. Allow it in System Settings, under Privacy & Security, Automation.`);
    case 'gone': return nothing(`That window of ${at} is not there any more.`);
    default: return nothing(`I cannot type into that window of ${at}. Open it and say it there.`);
  }
}
async function stop(t: Thread, off: Off): Promise<Done> {
  const thread = inLocalIde(t.key);
  if (thread) return hostControl('localide').stop!({ id: thread } as SeenSession, off);
  const it = await now(t.key), over = off();
  if (over || typeof it === 'string') return no(over || it as string);
  return it.control?.stop ? it.control.stop(it.s, off) : no(`${appName(it.s.label)} cannot be stopped from here. Open it and stop it there.`);
}
async function words(t: Thread, limit: number) {
  const thread = inLocalIde(t.key), [, app = '', id = ''] = /^session ([\w-]+):(.+)$/.exec(t.key) ?? [];
  return thread ? hostWords('localide')(thread, limit) : app === 'other' ? reportedWords(id) : SESSION_APPS[app]?.words(id, limit) ?? [];
}

/** The apps that something new can begin in, by name. */
function starts(): Map<string, NonNullable<Control['start']>> {
  const all = new Map<string, NonNullable<Control['start']>>();
  for (const app of ['localide', 't3code'] as const) if (existsSync(join(dirname(HOSTS[app].store()), 'server-runtime.json'))) all.set(HOSTS[app].name, hostControl(app).start!);
  for (const { cli, control } of Object.values(SESSION_APPS)) { const of = AGENT_CLIS.find((c) => c.id === cli); if (of && control?.start && onPath(of.bins[0])) all.set(of.name, control.start); }
  return all;
}

/** Looking a session up takes a moment. Meanwhile it can have been stopped, or private projects hidden: then nothing is done with it. */
const offOf = (hidden: () => boolean, { signal }: How): Off => () => (hidden() ? 'Private projects are hidden now.' : signal.aborted ? 'Stopped.' : '');
const world = (hidden: () => boolean): World => ({
  visible: () => !hidden(),
  name: () => chairName() || 'the operator',
  threads, words, projects,
  send: (t, text, how) => send(t, text, how, offOf(hidden, how)),
  stop: (t, how) => stop(t, offOf(hidden, how)),
  async starters() {
    const used = new Map<string, number>();
    for (const t of await threads()) used.set(t.inside || t.app, (used.get(t.inside || t.app) ?? 0) + 1);
    return [...starts().keys()].sort((a, b) => (used.get(b) ?? 0) - (used.get(a) ?? 0));
  },
  async start(app, { dir }, text, how) { return await starts().get(app)?.(dir, text, how.once, offOf(hidden, how)) ?? no(`Nothing new can be started in ${app} from here.`); },
});

// ---------- the talk ----------

const FILE = join(HOME, 'bot.json');
const store: Store = {
  load() {
    try {
      const { lines, seen } = JSON.parse(readFileSync(FILE, 'utf8')) as { lines?: BotLine[]; seen?: unknown[] };
      return { lines: Array.isArray(lines) ? lines.filter((l) => typeof l?.id === 'string' && typeof l.text === 'string' && typeof l.at === 'string') : [], seen: Array.isArray(seen) ? seen.filter((id) => typeof id === 'string') : [] };
    } catch { return { lines: [] }; }
  },
  // (Written beside it and put in its place, so that there is never half a talk. When that fails it can still be asked things, and does nothing.)
  save(lines, seen) { try { writeFileSync(`${FILE}.new`, JSON.stringify({ v: 1, lines, seen }), { mode: 0o600 }); chmodSync(`${FILE}.new`, 0o600); renameSync(`${FILE}.new`, FILE); return true; } catch (e) { console.warn('The talk with the operator could not be kept:', (e as NodeJS.ErrnoException).code ?? 'unknown'); return false; } },
  // (A full disk takes no file, and still lets go of one.)
  drop() { try { rmSync(FILE, { force: true }); return true; } catch { return false; } },
};
const think: Think = async (question) => { const { answer, brain } = await ask<Awaited<ReturnType<Think>>['answer']>(question); return { answer, by: brain.label }; };

/** The number a page gives a message, so that nothing is done twice when it has to send that again. (And that of the line whose answer was picked.) */
const numbered = (id: unknown) => (typeof id === 'string' && /^[\w-]{8,64}$/.test(id) ? id : undefined);
/** An answer can take a while. This often the page hears that somebody is still there. */
const ALIVE = 10_000;

/**
 * `changed`: the talk is not what it was, for other windows that show it. `ops`: Operations for this message, to look at or to pass it on
 * to (studio.ts). Gives back what to call when private projects are hidden.
 */
export function registerBot(app: Express, hidden: () => boolean, changed: () => void = () => { /* Nobody listens. */ }, patience = PATIENCE, ops: (req: Request, place?: unknown) => Ops | OpsLook | null = () => null) {
  let made: Bot | null = null, soon: NodeJS.Timeout | null = null;
  // (Several changes at once are told once.)
  const bot = () => (made ??= makeBot(world(hidden), think, store, Date.now, () => { soon ??= setTimeout(() => { soon = null; changed(); }, 60); }, patience));
  type Act = (req: Request, res: Response) => Promise<unknown>;
  /** Only this computer talks to it. */
  const own = (act: Act) => (req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!loopback(req.socket.remoteAddress)) { res.status(403).json({ error: 'Talk to the operator on the computer that runs OpenWorld.' }); return; }
    act(req, res).then((out) => { if (out !== undefined && !res.headersSent) res.json(out); }, next);
  };
  app.get('/api/bot', own(async (req) => {
    // Somebody opened the talk: the AI app gets ready to think, for two minutes. (Not when the page only looks what changed.)
    if (!hidden() && req.query.open === '1') void standBy().catch(() => { /* It starts when it is asked, then. */ });
    return bot().state();
  }));
  app.post('/api/bot', own(async (req, res) => {
    const text = String(req.body?.text ?? '');
    if (!text.trim() || text.length > BOT_MAX) return res.status(400).json({ error: text ? 'That is too long. Say it in fewer words.' : 'There is nothing to say yet.' });
    res.setHeader('Content-Type', 'application/x-ndjson');
    res.flushHeaders();
    let by = 'rules', did = 0, failed = 0;
    const write = (line: string) => { if (!res.writableEnded && !res.destroyed) res.write(`${line}\n`); }, alive = setInterval(() => write(''), ALIVE);
    try {
      // (When the page is closed meanwhile, it goes on: what came of it is in the talk when that is opened again.)
      const mine = await bot().say(text, (news) => {
        if ('reply' in news) { by = news.reply.line.by ?? by; for (const d of news.reply.line.did ?? []) { did++; if (!d.ok) failed++; } }
        write(JSON.stringify(news));
      }, numbered(req.body?.id), numbered(req.body?.of), req.body?.after === '' ? '' : numbered(req.body?.after), ops(req, req.body?.place) ?? undefined, req.body?.beyond === true);
      // How often it helps, and never what was said. (Not again for an answer that is only told once more.)
      if (mine) logEvent('bot_answered', { by, did, failed });
    } finally { clearInterval(alive); res.end(); }
    return undefined;
  }));
  app.post('/api/bot/answer', own(async (req, res) => {
    const reply = await bot().answer(String(req.body?.id ?? ''), req.body?.yes === true);
    if (reply === 'busy') return res.status(409).json({ error: 'One moment, I am still on your last message.' });
    return reply ?? res.status(404).json({ error: 'That question is too old. Ask again.' });
  }));
  /** A button that Operations offered in the talk. */
  app.post('/api/bot/press', own(async (req, res) => {
    const there = ops(req);
    if (!reaches(there)) return res.status(403).json({ error: 'Operations cannot be reached from here right now.' });
    const reply = await bot().press(String(req.body?.id ?? ''), Number(req.body?.n), there);
    if (reply === 'busy') return res.status(409).json({ error: 'One moment, I am still on your last message.' });
    return reply ?? res.status(404).json({ error: 'That button has ended. Ask again.' });
  }));
  /** `ok`: it was at work on that. Without a number: on whatever it is at. `hold`: what is about to go out waits for a yes instead. */
  app.post('/api/bot/stop', own(async (req) => ({ ok: bot().cancel(numbered(req.body?.id), req.body?.hold === true) })));
  app.delete('/api/bot', own(async (_req, res) => (bot().clear() ? { ok: true } : res.status(500).json({ error: 'The talk is gone here, but not from the disk: OpenWorld cannot write there. After a restart it could be back.' }))));
  return { hide: () => made?.hide() };
}
