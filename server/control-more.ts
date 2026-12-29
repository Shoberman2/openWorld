// What can be done from outside with the sessions of the other terminal agents (local-sessions-more.ts), each with what its
// makers give for that and only where nothing is approved that its own window would have asked you:
//   Goose, Kimi Code   `goose acp` and `kimi acp`, the protocol that editors drive them with (agentclientprotocol.com). What
//                      needs your approval is asked of whoever drives it, and here the answer is always no. (`kimi -p` approves
//                      everything by itself, says docs/en/reference/kimi-command.md, so that one is never used.)
//   Qwen Code          `qwen -p` (docs/users/features/headless.md). A tool that needs your approval is not even offered then.
//   Cline              `cline --auto-approve false` begins one (its --help), and refuses what needs an approval. A question of
//                      its model is one of those: it would get the first choice (askQuestionInTerminal in its approval.ts), but not
//                      before somebody approves it, and nobody can (3.0.77, tried). So it stays unanswered. `cline --acp` has no
//                      questions, but takes only a sign-in with an account and another model than yours. It has no way to go on
//                      with a session without its window.
//   Droid, Crush       nothing: `droid exec` and `crush run` approve by themselves what their windows ask you.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { agentsRunning, bornAt, isStill, runs } from './agent-processes.ts';
import { run } from './config.ts';
import { begin, idFor, keep, unfit, type Begun } from './control-antigravity.ts';
import { together } from './control-together.ts';
import { clineSessions, clineWords, gooseSessions, gooseWords, kimiSessions, kimiWords, qwenSessions, qwenWords } from './local-sessions-more.ts';
import { drivenHere as mine } from './local-sessions-more-files.ts';
import type { Control, Done, Off, Reader, SeenSession, Words } from './session-types.ts';
import { commandLine } from './windows.ts';

type Began = Done & { id?: string };
const no = (say: string): Done => ({ ok: false, say }), unsure = (say: string): Done => ({ ok: false, say, unsure: true });
const pause = (ms: number) => new Promise<void>((done) => { setTimeout(done, ms); });
const real = (dir: string) => { try { return realpathSync(dir); } catch { return dir; } };
const UNSEEN = 'It cannot be seen whether this session is open somewhere, so nothing was sent.';
const GONE = 'The folder it works in is not there any more.', NOT_OURS = 'Only what was begun from here can be stopped from here. Stop this one where it runs.';

/** The orders that are being carried out, and how the ones went that were. */
const going = together<Began>(), done = new Map<string, Began>();
/** One order is given once, also when it comes twice at the same time: then it is only called off when neither wants it any more. One that came to nothing can be given again. */
function single(app: string, once: string | undefined, off: Off, act: (off: Off) => Promise<Began>): Promise<Began> {
  if (!once) return act(off);
  const key = `${app} ${once}`, before = done.get(key);
  return before ? Promise.resolve(before) : going(key, off, async (all) => {
    const how = await act(all);
    if (how.ok || how.unsure) done.set(key, how);
    if (done.size > 200) done.delete(done.keys().next().value!);
    return how;
  });
}

type Times = (string | null)[];
/** When you said these words in a session, each time. null: it cannot be read now. */
const timesSaid = (words: Words, id: string, text: string): Promise<Times | null> => words(id, 40).then((all) => all.filter((w) => w.from === 'you' && w.text.trim() === text.trim()).map((w) => w.at), () => null);
/** Whether these words are in a session once more than `before` anything was sent. The same ones can have been said a moment ago. (An app's clock can count in seconds.) */
async function has(words: Words, id: string, text: string, since: number, before: Times | null): Promise<boolean> {
  const old = [...before ?? []], now = before && await timesSaid(words, id, text);
  return !!now?.some((at) => { const was = old.indexOf(at); if (was >= 0) old.splice(was, 1); return was < 0 && Date.parse(at ?? '') >= since - 1000; });
}

/** Why nothing can be said to a session now, or ''. It is looked up in the app's own files, not taken from a list that is seconds old. */
async function busy(name: string, cli: string, read: Reader, { id, dir, updatedAt }: SeenSession, elsewhere: (id: string) => Promise<string> | string): Promise<string> {
  let now: SeenSession | undefined;
  try { now = (await read(Math.min(updatedAt, Date.now()) - 60_000)).find((s) => s.id === id); } catch { return `${name} could not be read just now, so nothing was sent.`; }
  if (!now) return `${name} does not have this session any more.`;
  if (now.status === 'waiting') return `${name} waits for your answer in it. Give that in its own window first.`;
  if (now.status === 'running' || now.status === 'queued') return `${name} is at work on it. Send it when it is finished.`;
  if (process.platform === 'win32' || process.env.OPENWORLD_TERMINALS === '0') return UNSEEN;
  // (It does not say which session a window has.)
  try { if ((await agentsRunning(true)).agents.some((p) => p.cli.id === cli && (real(p.dir) === real(dir) || p.ids.includes(id)))) return `${name} is open in this folder, maybe with this session. Say it there, or close it first.`; }
  catch { return UNSEEN; }
  return elsewhere(id);
}
/** For an app that leaves its number in a file beside each session it has open: whether one that is still there has it. (One that crashed leaves its file behind. Where it cannot be told, it is still there.) */
async function heldBy(name: string, files: () => string[]): Promise<string> {
  try {
    const marks = files().map((file) => ({ pid: JSON.parse(readFileSync(file, 'utf8'))?.pid, at: statSync(file).mtimeMs })).filter(({ pid }) => runs(pid) && !mine.has(pid)), born = await bornAt(marks.map(({ pid }) => pid), true);
    return marks.some(({ pid, at }) => isStill(pid, at, born, Date.now())) ? `This session is open in another ${name}. Say it there, or close it first.` : '';
  } catch { return UNSEEN; }
}
const list = (dir: string) => (existsSync(dir) ? readdirSync(dir) : []);

// ---------- Goose and Kimi Code, by the protocol of editors ----------

/** How long an app has for its start, for taking a message, and for ending a turn. */
const STARTS = 45_000, TAKES = 30_000, STOPS = 10_000;
/** A turn that nothing is heard of in this many looks, one every ten minutes, never ends: six hours. (Looks and no clock: a computer that slept all night has not listened.) */
const LOOKS = 36, LOOK = 10 * 60_000;
interface Talk {
  ask(method: string, params: object, ms?: number): Promise<any>;
  tell(method: string, params: object): void;
  /** What it does in a session, one word for each piece of news. '': it wrote something, whatever that is. */
  heard: (kind: string) => void;
  /** Closes the line, and ends an agent that does not end by itself then. Whether it is gone. */
  end(): Promise<boolean>;
}
/** Starts the agent and talks with it. It ends when this end of the line is closed, so also when OpenWorld is. (Detached: it has no terminal, and is not taken for a window in the one that OpenWorld runs in.) */
function talkTo(bin: string, dir: string): Talk {
  const line = commandLine(bin, ['acp']), child = spawn(line.bin, line.args, { cwd: dir, detached: true, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
  if (child.pid) mine.add(child.pid);
  const open = new Map<number, { yes: (v: any) => void; no: (e: Error) => void }>();
  let n = 0, rest = '';
  const write = (o: object) => { if (child.stdin.writable) child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...o })}\n`); };
  const over = (why: string) => { for (const { no } of open.values()) no(new Error(why)); open.clear(); };
  const isGone = () => child.exitCode !== null || child.signalCode !== null;
  const goneIn = (ms: number) => new Promise<boolean>((tell) => { if (isGone()) return tell(true); const late = setTimeout(() => tell(false), ms); late.unref(); child.once('exit', () => { clearTimeout(late); tell(true); }); });
  const talk: Talk = {
    heard: () => {},
    ask: (method, params, ms) => new Promise((yes, no) => {
      const id = ++n, late = ms ? setTimeout(() => { open.delete(id); no(new Error('late')); }, ms) : undefined;
      open.set(id, { yes: (v) => { clearTimeout(late); yes(v); }, no: (e) => { clearTimeout(late); no(e); } });
      if (isGone()) over('gone'); else write({ id, method, params });
    }),
    tell: (method, params) => write({ method, params }),
    async end() {
      child.stdin.end();
      if (await goneIn(8000)) return true;
      child.kill();
      if (await goneIn(2000)) return true;
      // Nobody here drives it any more. From now on it is one that has the session open, like any other.
      mine.delete(child.pid!);
      return false;
    },
  };
  const take = (m: any) => {
    if (m?.method && m.id !== undefined) {
      // It asks something. A tool is refused as you would refuse it once. Whatever else it asks is not known here.
      const refuse = m.params?.options?.find?.((o: any) => o?.kind === 'reject_once')?.optionId;
      write(m.method === 'session/request_permission' ? { id: m.id, result: { outcome: refuse ? { outcome: 'selected', optionId: refuse } : { outcome: 'cancelled' } } } : { id: m.id, error: { code: -32601, message: 'Method not found' } });
    } else if (m?.method === 'session/update') talk.heard(String(m.params?.update?.sessionUpdate));
    else if (m?.id !== undefined) { const it = open.get(m.id); open.delete(m.id); if (m.error) it?.no(new Error(String(m.error.message ?? ''))); else it?.yes(m.result); }
  };
  child.stdout.setEncoding('utf8').on('data', (some: string) => {
    talk.heard('');
    const lines = (rest + some).split('\n');
    rest = lines.pop()!;
    for (const text of lines) { let m: unknown; try { m = JSON.parse(text); } catch { continue; /* Not one of its messages. */ } take(m); }
  });
  child.stdin.on('error', () => { /* It is gone: "exit" tells. */ });
  child.on('error', () => over('missing'));
  child.on('exit', () => { mine.delete(child.pid!); over('gone'); });
  return talk;
}

interface Driven {
  name: string; cli: string; bin: string; read: Reader; words: Words;
  /** Why a session that no terminal has is open all the same, or ''. */
  elsewhere(id: string): Promise<string> | string;
  /** Sets what is to be set in a session that is there already, before anything is said in it. Why nothing can be said in it, or ''. */
  before?(talk: Talk, id: string, loaded: any): Promise<string>;
}
/** The turns that go on: how each is stopped, when it is over, and whether it was told to stop from here. */
interface Turn { talk: Talk; over: Promise<void>; stopped: boolean }
const turns = new Map<string, Turn>();
const forget = (key: string, turn: Turn) => { if (turns.get(key) === turn) turns.delete(key); };
/** The sessions that something is being handed to. */
const handing = new Set<string>();
/** What shows that the model is at work on a message. */
const AT_WORK = /^(?:agent_message_chunk|agent_thought_chunk|tool_call|plan)$/;
/** The ends of a turn (its stopReason) that say that the session has the message. "cancelled" and "refusal" do not, and one that is not known here says nothing. */
const HAS_IT = /^(?:end_turn|max_tokens|max_turn_requests)$/;

/** Says something in a session, or in a new one, and answers when the session has it. The turn goes on after that. */
async function hand(a: Driven, dir: string, text: string, off: Off, session?: SeenSession): Promise<Began> {
  if (!existsSync(dir)) return no(GONE);
  const key = (id: string) => `${a.cli} ${id}`;
  let talk: Talk;
  try { talk = talkTo(a.bin, dir); } catch { return no(`${a.name} is not installed here, or cannot be started.`); }
  let id = session?.id, given = 0, taken = false;
  try {
    const { agentCapabilities: can } = await talk.ask('initialize', { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false }, clientInfo: { name: 'openworld', version: '1' } }, STARTS);
    if (off()) return no(off());
    if (session && !can?.loadSession) return no(`This version of ${a.name} cannot go on with a session from here. Update it, then try again.`);
    const place = { cwd: dir, mcpServers: [] }, there = await talk.ask(session ? 'session/load' : 'session/new', session ? { sessionId: id, ...place } : place, STARTS);
    id ??= String(there.sessionId);
    // Its start took seconds. Somebody can have opened the session meanwhile, or called this off.
    const wrong = session ? await busy(a.name, a.cli, a.read, session, a.elsewhere) : '', before = await timesSaid(a.words, id, text), called = off();
    if (called || wrong) {
      if (!session && can?.sessionCapabilities?.delete) await talk.ask('session/delete', { sessionId: id }, 5000).catch(() => { /* An empty session stays, then. */ });
      return no(called || wrong);
    }
    if (session && a.before) { const why = await a.before(talk, id, there) || off(); if (why) return no(why); }
    const line = talk, mine = id, arrived = () => has(a.words, mine, text, given, before);
    let ended = '', failed = false, silent = 0;
    line.heard = (kind) => { silent = 0; if (AT_WORK.test(kind)) taken = true; };
    given = Date.now();
    const over = line.ask('session/prompt', { sessionId: mine, prompt: [{ type: 'text', text }] }).then((r) => { ended = String(r?.stopReason ?? 'unknown'); }, () => { ended = 'error'; failed = true; })
      .then(() => { clearInterval(looks); forget(key(mine), turn); void line.end(); });
    const turn: Turn = { talk: line, over, stopped: false };
    turns.set(key(mine), turn);
    // Its answer stays open for as long as the turn goes on, and one that hangs would keep its program for ever. Nobody waits for it any more, so nothing is said.
    const looks = setInterval(() => { if (++silent < LOOKS) return; clearInterval(looks); forget(key(mine), turn); void line.end(); }, LOOK);
    looks.unref();
    for (const until = given + TAKES; Date.now() < until && !taken && !ended;) { await Promise.race([over, pause(300)]); if (!taken && await arrived()) taken = true; }
    // How it ended counts for more than what was heard before that.
    if (turn.stopped && (failed || ended === 'cancelled')) return { ok: true, say: 'It was stopped.', id };
    if (ended === 'cancelled') return { ...no('It was stopped.'), id };
    if (ended === 'refusal') return { ...no(`${a.name} refused your message. It is not part of the session.`), id };
    if (failed) return (taken || await arrived()) ? { ...no(`${a.name} has your message, but hit a problem with it. Look at the session.`), id } : { ...unsure(`${a.name} ended with a problem. Look at the session before you send it again.`), id };
    if (taken || HAS_IT.test(ended)) return { ok: true, say: `${a.name} is at work on it. What needs your approval is left out, and it stops when OpenWorld is closed.`, id };
    return { ...unsure(`${a.name} has not said that it began. Look at the session before you send it again.`), id };
  } catch (e) {
    const why = (e as Error).message;
    return no(why === 'missing' ? `${a.name} is not installed here, or cannot be started.` : /auth|log ?in|sign ?in|api key/i.test(why) ? `${a.name} is not signed in. Open it in a terminal and sign in.`
      : why === 'late' ? `${a.name} did not answer in time, so nothing was sent.` : `${a.name} did not take it up, so nothing was sent.`);
  } finally { if (!given) void talk.end(); }
}
const driven = (a: Driven): Control => ({
  send: (session, text, once, calledOff = () => '') => single(a.cli, once, calledOff, async (off) => {
    const key = `${a.cli} ${session.id}`, wrong = unfit(text) || (handing.has(key) || turns.has(key) ? `${a.name} is at work on it. Send it when it is finished.` : '');
    if (wrong) return no(wrong);
    handing.add(key);
    try {
      const why = await busy(a.name, a.cli, a.read, session, a.elsewhere) || off();
      if (why) return no(why);
      const { id: _, ...done } = await hand(a, session.dir, text, off, session);
      return done;
    } finally { handing.delete(key); }
  }),
  async stop({ id }, off = () => '') {
    const key = `${a.cli} ${id}`, turn = turns.get(key);
    if (!turn || off()) return no(off() || NOT_OURS);
    turn.stopped = true;
    turn.talk.tell('session/cancel', { sessionId: id });
    // One that does not listen is ended, and its turn is not kept: it would be in the way of everything that comes after it.
    const over = await Promise.race([turn.over.then(() => true), pause(STOPS).then(() => false)]) || await turn.talk.end();
    forget(key, turn);
    return over ? { ok: true, say: 'Stopped. The session is still there.' } : unsure(`${a.name} was told to stop and does not answer. It may still be at work, so look at the session.`);
  },
  start: (dir, text, once, calledOff = () => '') => single(a.cli, once, calledOff, async (off) => { const wrong = unfit(text) || off(); return wrong ? no(wrong) : hand(a, dir, text, off); }),
});

/** Its modes, the one that asks least first. */
const GOOSE_MODES = ['auto', 'smart_approve', 'approve', 'chat'];
/**
 * The value of GOOSE_MODE in a settings file (YAML). undefined: it is not in there. '': the word is there, but not as one plain line at the top, so what
 * it says is not known here (an anchor, a key inside another, a value over several lines, the same key twice).
 */
export function modeIn(yaml: string): string | undefined {
  // (A comment says nothing.)
  const lines = yaml.split(/\r?\n/).map((line) => line.replace(/(?:^|\s)#.*$/, '').trimEnd()).filter(Boolean), at = lines.flatMap((line, i) => (/\bGOOSE_MODE\b/.test(line) ? [i] : []));
  if (!at.length) return undefined;
  const said = /^(["']?)GOOSE_MODE\1[ \t]*:[ \t]+(["']?)(\w+)\2$/.exec(lines[at[0]])?.[3];
  return at.length > 1 || /^\s/.test(lines[at[0] + 1] ?? '') ? '' : said ?? '';
}
/** The mode of Goose's own settings: what a window would take, whatever the session had before. '': they are there and cannot be read. (crates/goose/src/config/paths.rs) */
function gooseMode(): string {
  const root = process.env.GOOSE_PATH_ROOT ?? '', xdg = process.env.XDG_CONFIG_HOME ?? '';
  const dir = isAbsolute(root) ? join(root, 'config') : process.platform === 'win32' ? join(process.env.APPDATA || join(homedir(), 'AppData', 'Roaming'), 'Block', 'goose', 'config') : join(isAbsolute(xdg) ? xdg : join(homedir(), '.config'), 'goose');
  const file = join(dir, 'config.yaml');
  let said: string | undefined = process.env.GOOSE_MODE || undefined;
  if (!said && existsSync(file)) try { said = modeIn(readFileSync(file, 'utf8')); } catch { return ''; }
  // (Told nothing, it is the first one.)
  return (said ?? GOOSE_MODES[0]).toLowerCase();
}
export const gooseControl = driven({
  name: 'Goose', cli: 'goose', bin: 'goose', read: gooseSessions, words: gooseWords,
  /** Its desktop app and editors have it open without a terminal, and it does not say with which session. */
  async elsewhere() {
    try {
      const others = (await run('ps', ['-axo', 'pid=,ppid=,command='], { timeoutMs: 5000 })).split('\n').map((row) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(row) ?? [])
        .some(([, pid, up, command = '']) => /(?:^|[\s/])(?:goosed(?:\s|$)|goose (?:acp|serve|web)(?:\s|$))/.test(command) && !mine.has(+pid) && !mine.has(+up));
      return others ? 'Goose is open in its app or an editor, maybe with this session. Say it there, or close it first.' : '';
    } catch { return UNSEEN; }
  },
  /**
   * A session that began when nothing was asked keeps that here, also when Goose has been told since to ask. A window goes by what it was
   * told. So the stricter of the two is set, and never one that asks less than the session does: told something that is not known here, it
   * is to ask at least for everything. A mode of the session that is not known here can be stricter than any but the last one.
   */
  async before(talk, id, loaded) {
    const its = GOOSE_MODES.indexOf(loaded?.modes?.currentModeId), told = GOOSE_MODES.indexOf(gooseMode()), least = told < 0 ? GOOSE_MODES.indexOf('approve') : told;
    if (its < 0 && least < GOOSE_MODES.length - 1) return 'Goose has a setting for what it may do that OpenWorld does not know, so nothing was sent. Say it in Goose itself.';
    if (least > its) await talk.ask('session/set_mode', { sessionId: id, modeId: GOOSE_MODES[least] }, 5000);
    return '';
  },
});
export const kimiControl = driven({
  name: 'Kimi Code', cli: 'kimi', bin: 'kimi', read: kimiSessions, words: kimiWords,
  /** Each Kimi Code that has a session open leaves its number there. It would take a second one all the same. */
  elsewhere(id) {
    const root = join(process.env.KIMI_CODE_HOME || join(homedir(), '.kimi-code'), 'sessions');
    return heldBy('Kimi Code', () => list(root).map((dir) => join(root, dir, id, 'presence')).flatMap((at) => list(at).filter((f) => f.endsWith('.json')).map((f) => join(at, f))));
  },
});

// ---------- Qwen Code and Cline, one run without a window ----------

/** The turns that were begun here in this way and still go on. */
export const ours = new Map<string, () => boolean>();
const stopOurs = (app: string): NonNullable<Control['stop']> => async ({ id }, off = () => '') => {
  if (off()) return no(off());
  if (!ours.get(`${app} ${id}`)?.()) return no(NOT_OURS);
  // (It can take a moment. Until it has ended it is still ours.)
  for (const until = Date.now() + STOPS; Date.now() < until;) { if (!ours.has(`${app} ${id}`)) return { ok: true, say: 'Stopped. The session is still there.' }; await pause(150); }
  return no('It was asked to stop and has not ended yet.');
};
const LEFT_OUT = 'What needs your approval is left out.';

const qwenChats = () => join((process.env.QWEN_RUNTIME_DIR || process.env.QWEN_HOME || join(homedir(), '.qwen')).replace(/^~(?=$|[\\/])/, homedir()), 'projects');
const qwenHeld = (id: string) => heldBy('Qwen Code', () => list(qwenChats()).map((dir) => join(qwenChats(), dir, 'chats', `${id}.runtime.json`)).filter((file) => existsSync(file)));
/** `known`: the session that it goes on with. Else `id` is what the new one is to be called: Qwen Code makes no second one of that name. */
async function qwenTurn(dir: string, text: string, id: string, known: boolean, off: Off): Promise<Began> {
  const since = Date.now(), before = await timesSaid(qwenWords, id, text), arrived = () => has(qwenWords, id, text, since, before);
  let begun: Begun;
  if (off()) return no(off());
  try { begun = await begin('qwen', [`--${known ? 'resume' : 'session-id'}=${id}`, '--output-format', 'stream-json', `--prompt=${text}`], dir, (line) => (line?.type === 'system' && line.subtype === 'init' ? line.session_id : null)); }
  catch { return no('Qwen Code is not installed here, or cannot be started.'); }
  if (begun.code === null) keep(ours, `qwen ${id}`, begun);
  let there = await arrived(), ended = begun.code !== null;
  void begun.over.then(() => { ended = true; });
  for (const until = Date.now() + 15_000; !there && Date.now() < until;) { const last = ended; await pause(200); there = await arrived(); if (last) break; }
  if (there) return begun.code ? { ...no('Qwen Code has your message, but hit a problem with it. Look at the session.'), id } : { ok: true, say: `Qwen Code is at work on it. ${LEFT_OUT}`, id };
  if (!known && /already (?:exists|in use)/i.test(begun.said)) return (await qwenWords(id, 1).catch(() => [])).length ? { ok: true, say: 'Qwen Code began with that already.', id } : { ...unsure('Qwen Code has a session for that already. Look at it before you ask again.'), id };
  if (begun.code) return no(/auth|api.?key|sign ?in|log ?in/i.test(begun.said) ? 'Qwen Code is not signed in. Open a terminal, type qwen, and sign in.' : 'Qwen Code ended with a problem and did not do it.');
  return { ...unsure('Qwen Code has not said that it began. Look at the session before you send it again.'), id };
}
export const qwenControl: Control = {
  send: (session, text, once, calledOff = () => '') => single('qwen', once, calledOff, async (off) => {
    const key = `qwen ${session.id}`, wrong = unfit(text) || (handing.has(key) || ours.has(key) ? 'Qwen Code is at work on it. Send it when it is finished.' : existsSync(session.dir) ? '' : GONE);
    if (wrong) return no(wrong);
    handing.add(key);
    try {
      const why = await busy('Qwen Code', 'qwen', qwenSessions, session, qwenHeld) || off();
      if (why) return no(why);
      const { id: _, ...done } = await qwenTurn(session.dir, text, session.id, true, off);
      return done;
    } finally { handing.delete(key); }
  }),
  stop: stopOurs('qwen'),
  start: (dir, text, once, calledOff = () => '') => single('qwen', once, calledOff, async (off) => { const wrong = unfit(text) || off() || (existsSync(dir) ? '' : GONE); return wrong ? no(wrong) : qwenTurn(dir, text, idFor(once), false, off); }),
};

const plain = (text: string) => text.replace(/\s+/g, ' ').trim();
export const clineControl: Control = {
  async send() { return no('Cline has no way to go on with a session without its window. Open it and say it there.'); },
  stop: stopOurs('cline'),
  start: (dir, text, once, calledOff = () => '') => single('cline', once, calledOff, async (off) => {
    const wrong = unfit(text) || off() || (existsSync(dir) ? '' : GONE), since = Date.now();
    if (wrong) return no(wrong);
    const here = async () => (await clineSessions(since - 1000)).filter((s) => real(s.dir) === real(dir) && Date.parse(s.startedAt) >= since - 1000);
    let begun: Begun, old: Set<string>;
    // (Without that, one that somebody else just began could be taken for this one.)
    try { old = new Set((await here()).map((s) => s.id)); } catch { return no('Cline could not be read just now, so nothing was sent.'); }
    if (off()) return no(off());
    // (It takes one word alone for a command of its own.)
    try { begun = await begin('cline', ['--json', '--auto-approve', 'false', '--', /\s/.test(text) ? text : `${text} `], dir, (line) => (line?.hookEventName === 'agent_start' ? 'begun' : null)); } catch { return no('Cline is not installed here, or cannot be started.'); }
    // It does not say what the session is called: it is the new one in this folder that has the words.
    for (let ended = false; ; ended = begun.code !== null) {
      // (Its words are only written down with the answer. Until then they are its title, or the start of one that is long.)
      for (const { id, title } of await here().catch(() => [])) if (!old.has(id) && (plain(title) === plain(text) || (title.length > 99 && plain(text).startsWith(plain(title))) || await has(clineWords, id, text, since, []))) {
        if (begun.code === null) keep(ours, `cline ${id}`, begun);
        return begun.code ? { ...no('Cline has your message, but hit a problem with it. Look at the session.'), id } : { ok: true, say: `Cline is at work on it. ${LEFT_OUT} It cannot ask you anything from here either.`, id };
      }
      if (ended || Date.now() > since + 60_000) break;
      await pause(250);
    }
    return begun.code ? no(/trust/i.test(begun.said) ? 'Cline does not trust this folder yet. Open it there once and say that it may work in it.' : /auth|api.?key|sign ?in|log ?in/i.test(begun.said) ? 'Cline is not signed in. Open a terminal, type cline, and sign in.' : 'Cline ended with a problem and did not do it.')
      : unsure('Cline was started and does not show the session yet. Look there before you ask again.');
  }),
};

// ---------- the ones that nothing is sent to ----------

const closed = (say: string): Control => ({ async send() { return no(say); } });
export const droidControl = closed('Droid does small changes without asking when it has no window, so nothing is sent from here. Open the session and say it there.');
export const crushControl = closed('Crush approves every tool by itself when it has no window, so nothing is sent from here. Open the session and say it there.');
