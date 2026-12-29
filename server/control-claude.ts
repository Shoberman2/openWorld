// What can be done with a Claude Code session from outside, by Claude Code's own commands and tools only (2.1.358):
//   closed, or a background one that is through     claude --resume <id> --bg    goes on with it in the background, under the same id
//   open anywhere (a terminal, the desktop app)     its own SendMessage tool     what Claude Code's sessions send each other
//   a new one                                       claude --bg
//   stop a background one                           claude stop <short id>
// The turn of a session that is open in a window cannot be stopped from outside: that takes the Esc key there.
import { spawn } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { bornAt, isStill, runs } from './agent-processes.ts';
import { HOME } from './config.ts';
import { goesOn } from './control-together.ts';
import { claudeFile, claudeHas, claudeJob, claudeNow, type OpenClaude } from './local-sessions-claude.ts';
import type { Control, Done, Off } from './session-types.ts';
import { commandLine } from './windows.ts';

/** What one Claude Code tells the programs it starts. With these a session of yours would pass for a helper of the one OpenWorld was started from. */
const OF_ANOTHER = ['CLAUDECODE', 'CLAUDE_PID', 'CLAUDE_EFFORT', 'CLAUDE_AGENT_SDK_VERSION', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CODE_EXECPATH', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_CHILD_SESSION', 'CLAUDE_CODE_CHILD_NOTES_DIR', 'CLAUDE_CODE_SESSION_ATTENDED', 'CLAUDE_CODE_MESSAGING_SOCKET', 'CLAUDE_CODE_MESSAGING_TOKEN'];
/** Longer than this does not fit on every system's command line. */
const LONGEST = 20_000;
const no = (say: string): Done => ({ ok: false, say }), unsure = (say: string): Done => ({ ok: false, say, unsure: true });
const LOST = 'Claude Code has not said that it has your message. Look at the session before you send it again.', CLOSING = 'Claude Code is still closing that session, so nothing was sent. Say it again in a moment.';
const isFolder = (dir: string) => { try { return isAbsolute(dir) && statSync(dir).isDirectory(); } catch { return false; } };

/** `never`: it could not be started. */
interface Ran { code: number | null; out: string; never?: true }
/** Runs `claude`. `talk` gets each line it writes and can answer: true when that was all. Never throws. */
function claude(args: string[], cwd: string, timeoutMs: number, talk?: { first: string; line(line: string, answer: (line: string) => void): boolean }): Promise<Ran> {
  return new Promise((done) => {
    let line: { bin: string; args: string[] };
    try { line = commandLine('claude', args); } catch { return done({ code: null, out: 'ENOENT', never: true }); }
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !OF_ANOTHER.includes(name)));
    const child = spawn(line.bin, line.args, { cwd, env, windowsHide: true, stdio: [talk ? 'pipe' : 'ignore', 'pipe', 'pipe'] });
    let out = '', rest = '';
    const late = setTimeout(() => { child.kill(); done({ code: null, out }); }, timeoutMs);
    child.on('error', (e) => { clearTimeout(late); done({ code: null, out: `${out}${(e as NodeJS.ErrnoException).code ?? ''}`, never: true }); });
    child.on('close', (code) => { clearTimeout(late); done({ code, out }); });
    child.stderr!.setEncoding('utf8').on('data', (said: string) => { out = (out + said).slice(-200_000); });
    child.stdout!.setEncoding('utf8').on('data', (said: string) => {
      out = (out + said).slice(-200_000);
      if (!talk) return;
      const lines = (rest + said).split('\n');
      rest = lines.pop()!;
      for (const one of lines) if (talk.line(one, (answer) => { child.stdin!.write(`${answer}\n`); })) child.stdin!.end();
    });
    child.stdin?.on('error', () => { /* It ended before it had read all of it: how it went is in what it said. */ });
    if (talk) child.stdin!.write(`${talk.first}\n`);
  });
}

/** Why a command did not do it, in a sentence of ours: its own words can name a folder. */
function why({ code, out, never }: Ran): string {
  if (/ENOENT/.test(out) && code == null) return 'Claude Code is not installed here, or OpenWorld cannot find it.';
  if (/not trusted/i.test(out)) return 'Claude Code has not been allowed to work in this folder yet. Run claude there once, say that you trust it, and try again.';
  if (/not logged in|\/login\b/i.test(out)) return 'Claude Code is not signed in. Run claude in a terminal and sign in.';
  if (/unknown option/i.test(out)) return 'This version of Claude Code cannot do that. Update it with claude update.';
  return never ? 'Claude Code could not be started.' : code == null ? 'Claude Code did not answer in time.' : 'Claude Code did not take it.';
}
const shortIn = (out: string, before: string) => new RegExp(`${before} ([0-9a-f]{8})\\b`).exec(out)?.[1];

/** Whether a command was cut off, or ended well and did not say what it did: then it may have done it. */
const unclear = ({ code, never }: Ran) => code === 0 || (code === null && !never);

/** The whole id of a background session, by its short one. When that cannot be read now, what was done is done all the same. */
const idOf = (short: string) => { try { return claudeJob(short); } catch { return undefined; } };

/** The programs of the sessions that were put to rest from here, and when they were told to: for as long as they are not known to have ended. */
const closing = new Map<string, { pids: Set<number>; told: number }>();
/** What Claude Code writes down of a background session that is over. */
const OVER = /^(?:done|failed|stopped)$/;
/**
 * In milliseconds. `ends`: so long somebody waits for the end of a session. `shows`: one that had only just begun has written down by then which program it is. `unseen`: so long one that never
 * did, and is not written down as over, is taken for one that is still at it. (Shorter in a test.)
 */
export const PACE = { ends: 5000, shows: 2000, unseen: 30_000 };
/** Whether the program of a session that was put to rest is still there. (By now another one can have its number. That one began later, and is not in the way.) */
async function isClosing(id: string): Promise<boolean> {
  const one = closing.get(id);
  if (!one) return false;
  const left = [...one.pids].filter(runs), born = left.length ? await bornAt(left, true) : null, isOver = async () => OVER.test((await claudeNow(id).catch(() => null))?.job?.state ?? '');
  const still = one.pids.size ? left.some((pid) => isStill(pid, one.told, born!)) : Date.now() - one.told < PACE.unseen && !await isOver();
  if (!still) closing.delete(id);
  return still;
}
/**
 * Puts a session to rest. `claude stop` comes back up to a second before its program has ended, and gone on with in that time Claude Code would make a copy of it.
 * `ended`: it is gone. `known`: its whole id, where that is known.
 */
async function rest(known: string | undefined, short: string, dir: string, open?: OpenClaude): Promise<Ran & { ended: boolean }> {
  const ran = await claude(['stop', short], dir, 15_000), told = Date.now(), pids = new Set(open?.pids ?? (open?.pid ? [open.pid] : []));
  if (ran.code !== 0) return { ...ran, ended: false };
  for (let id = known; ; await new Promise((r) => setTimeout(r, 100))) {
    id ??= idOf(short);
    const now = id ? await claudeNow(id).catch(() => null) : null, past = Date.now() - told;
    if (now?.open?.job === short) for (const pid of now.open.pids ?? (now.open.pid ? [now.open.pid] : [])) pids.add(pid);
    // (One that had only just begun says that it was stopped a moment before it writes down which program it is. So that alone is not believed at once.)
    const ended = pids.size ? ![...pids].some(runs) : past > PACE.shows && !!now?.job && OVER.test(now.job.state);
    if (id && !ended) closing.set(id, { pids, told });
    if (id && ended) closing.delete(id);
    if (ended || past > PACE.ends) return { ...ran, ended };
  }
}
/** Puts a copy to rest that nobody asked for. It was given your words, so it only counts as stopped when its program is gone, or when Claude Code has written down that it ended. */
async function putToRest(copy: string, dir: string): Promise<boolean> {
  const how = () => { const id = idOf(copy); return id ? claudeNow(id).catch(() => null) : null; };
  for (let i = 0; i < 2; i++) {
    const { code, ended } = await rest(idOf(copy), copy, dir, (await how())?.open);
    if (code === 0) return ended;
    const now = await how();
    if (now?.job && !now.open && OVER.test(now.job.state)) return true;
  }
  return false;
}
/**
 * Goes on with a session in the background. Claude Code makes a copy when the session turns out to be open, and gives your
 * words to that. It is not what was asked, so the copy is stopped. But it can have done all of it by then: it is never said
 * that nothing was sent, and the copy stays in the list, where you can look at it.
 */
async function resume(id: string, dir: string, text: string, off: Off): Promise<Done> {
  if (await isClosing(id)) return no(CLOSING);
  const over = off();
  if (over) return no(over);
  const ran = await claude(['--resume', id, '--bg', '--', text], dir, 30_000);
  const copy = shortIn(ran.out, 'started a (?:restricted )?copy as');
  if (copy) {
    const rests = await putToRest(copy, dir);
    return unsure(`It was opened somewhere else just now, so Claude Code gave your message to a copy of it. ${rests ? 'That copy is stopped now, and may have done some of it or all of it. Type claude agents in a terminal to look at it' : 'That copy may still be at work on it. Type claude agents in a terminal and stop it'} before you send this again.`);
  }
  return !ran.code && shortIn(ran.out, 'backgrounded ·') ? { ok: true, say: 'Sent. It goes on in the background, in the same session.' } : unclear(ran) ? unsure(LOST) : no(why(ran));
}

/**
 * Hands a message to a session that is open, through the tool Claude Code's sessions have for that. The tool only works inside
 * Claude Code, so a session with nothing but that tool is started for it (the small model, a few seconds, not kept). It is
 * given neither the words nor a say in them: Claude Code asks here before the tool runs, and the address and the words go in then.
 */
async function handOver(id: string, inbox: string, text: string, off: Off): Promise<Done> {
  const args = ['-p', '--safe-mode', '--no-session-persistence', '--strict-mcp-config', '--model', 'haiku', '--tools', 'SendMessage', '--settings', '{"permissions":{"ask":["SendMessage"]}}',
    '--permission-mode', 'manual', '--permission-prompt-tool', 'stdio', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose'];
  const to = `uds:${inbox}`, first = JSON.stringify({ type: 'user', message: { role: 'user', content: `Use the SendMessage tool once, with to ${JSON.stringify(to)} and message "hello". Then say done.` } });
  // How it went, by the first answer of the tool: the second time it was not let.
  let asked = 0, over = off(), went: 'given' | 'refused' | 'unclear' | null = null, message = '';
  if (over) return no(over);
  mkdirSync(HOME, { recursive: true });
  const ran = await claude(args, HOME, 45_000, { first, line: (line, answer) => {
    let o: any;
    try { o = JSON.parse(line); } catch { return false; }
    if (o?.type === 'control_request' && o.request?.subtype === 'can_use_tool') {
      // (It took seconds to get here. This is the last moment before the session has it.)
      if (!asked) over = off();
      const yes = !over && o.request.tool_name === 'SendMessage' && !asked++;
      answer(JSON.stringify({ type: 'control_response', response: { subtype: 'success', request_id: o.request_id, response: yes
        ? { behavior: 'allow', updatedInput: { ...o.request.input, to, recipient: to, message: text, content: text, summary: 'A message passed on by OpenWorld' } }
        : { behavior: 'deny', message: over ? 'It is not to be sent any more.' : 'Once is enough.' } } }));
    }
    // What the tool answered. Only after it was asked for here: else those were not your words.
    if (o?.type === 'user' && asked) for (const block of Array.isArray(o.message?.content) ? o.message.content : []) if (block?.type === 'tool_result' && !went) {
      const said = typeof block.content === 'string' ? block.content : (block.content ?? []).map((b: { text?: string }) => b?.text ?? '').join('');
      went = block.is_error ? 'refused' : 'unclear';
      try { const answer = JSON.parse(said); if (typeof answer.success === 'boolean') went = answer.success ? 'given' : 'refused'; message = String(answer.msg_id ?? ''); } catch { /* Not an answer as it is known: then it is not known to have arrived. */ }
    }
    return !!over || o?.type === 'result';
  } });
  if (over) return no(over);
  if (went !== 'given') return went === 'refused' ? no('Claude Code could not hand it to that session. Type it there.') : asked ? unsure(LOST) : no(why(ran));
  // It reads its inbox between two steps, or asks you first when its settings say so.
  for (let i = 0; /^[\w-]{8,64}$/.test(message) && i < 15; i++) {
    // (Its first message is what makes the file.)
    let has = false;
    try { const file = claudeFile(id); has = !!file && claudeHas(file, message); } catch { /* It cannot be read just now. It was handed over all the same. */ }
    if (has) return { ok: true, say: 'Sent. The session has it, as a message from another session of yours.' };
    await new Promise((r) => setTimeout(r, 200));
  }
  return { ok: true, say: 'Handed over. The session reads it after the step it is on, or asks you there first.' };
}

/**
 * How a session is now. A background one that was just begun, or woken, is not open yet for a second or three. Gone on with in
 * that time, Claude Code makes a copy of it, and that would get the message: so this waits until it is open. null: it is not yet.
 */
async function settled(id: string) {
  for (let i = 0; i < 25; i++) {
    const now = await claudeNow(id);
    if (now.open || now.status !== 'running') return now;
    await new Promise((r) => setTimeout(r, 400));
  }
  return null;
}
/** One thing at a time in one session: two messages at once could end up in a copy. */
const busy = new Set<string>();
async function alone(id: string, act: () => Promise<Done>): Promise<Done> {
  if (busy.has(id)) return no('Something is being sent to this session already. Try again in a moment.');
  busy.add(id);
  try { return await act(); } catch { return no('Claude Code\'s sessions could not be read just now, so nothing was done.'); } finally { busy.delete(id); }
}

/** What was typed, or why it cannot be sent. */
const checked = (words: string): { text: string; wrong?: string } => {
  const text = words.trim();
  return { text, wrong: !text ? 'There is nothing to send.' : text.length > LONGEST ? 'That is too long to send from here. Type it in the session itself.' : text.includes('\0') ? 'That has a character in it that cannot be sent.' : undefined };
};

export const claudeControl: Control = {
  send: (session, words, _once, off = goesOn) => alone(session.id, async () => {
    const { text, wrong } = checked(words);
    if (wrong) return no(wrong);
    // The list can be some seconds old: what counts is how it is now.
    const now = await settled(session.id), over = off();
    if (over) return no(over);
    if (!now) return no('It is only just beginning. Try again in a moment.');
    const { open, job, file, dir, entrypoint, status } = now;
    if (open) {
      if (open.status === 'waiting' && status === 'waiting') return no('It waits for an answer from you. Give it there first.');
      // In the background and through with its turn: put to rest and woken with your words, as if you had typed them. Not while something it started still runs,
      // and not while it is about to begin: it is "idle" then too, and the message it was begun with would be lost.
      if (open.job && open.job !== 'unknown' && open.status === 'idle' && job?.tempo !== 'active' && !job?.busyWith && isFolder(dir)) {
        const stopped = await rest(session.id, open.job, dir, open);
        if (stopped.code !== 0) return no(why(stopped));
        const late = off();
        if (late) return no(`${late} ${stopped.ended ? 'The session had been closed for your message by then. You can go on with it as before.' : 'Claude Code had been told to close the session for your message by then, and is still at it. You can go on with it once it is closed.'}`);
        return stopped.ended ? resume(session.id, dir, text, off) : no(CLOSING);
      }
      return open.inbox && !/["\r\n]/.test(open.inbox) ? handOver(session.id, open.inbox, text, off) : no('This session takes no messages from outside. Type it there.');
    }
    if (!file) return no('This session is not on this computer any more.');
    // The app that has it would not know that it went on somewhere else.
    if (/^claude-desktop/.test(entrypoint)) return no('It is closed. Open it in the Claude desktop app to go on with it.');
    if (/^sdk-(?:ts|py)$/.test(entrypoint)) return no('Another app ran this session and has closed it. Go on with it there.');
    if (!isFolder(dir)) return no('The folder it worked in is gone, so it cannot go on.');
    return resume(session.id, dir, text, off);
  }),

  stop: (session, off = goesOn) => alone(session.id, async () => {
    const { open, job, dir, status } = await claudeNow(session.id), short = open?.job ?? job?.short, over = off();
    if (over) return no(over);
    if (!open && status !== 'running') return no('It is not at work.');
    if (!short || short === 'unknown') return no('Only a background session can be stopped from here. Press Esc in the session itself.');
    if (open && open.status !== 'busy' && open.status !== 'waiting' && job?.tempo !== 'active' && !job?.busyWith) return no('It is not at work.');
    const ran = await rest(session.id, short, isFolder(dir) ? dir : HOME, open);
    return ran.code === 0 ? { ok: true, say: ran.ended ? 'Stopped. What was said is kept, and you can go on with it.' : 'Claude Code was told to stop it, and is still closing it.' } : no(why(ran));
  }),

  start: async (dir, words, _once, off = goesOn) => {
    const { text, wrong } = checked(words), over = off();
    if (wrong || over) return no(wrong || over);
    if (!isFolder(dir)) return no('That folder is not there.');
    const ran = await claude(['--bg', '--', text], dir, 30_000), short = shortIn(ran.out, 'backgrounded ·');
    if (ran.code || !short) return unclear(ran) ? unsure('Claude Code has not said that it began. Type claude agents in a terminal to look before you ask again.') : no(why(ran));
    const id = await fullId(short);
    return { ok: true, say: 'Started. It works in the background.', ...(id ? { id } : {}) };
  },
};
/** The whole id of a session that was just started. It is written down a moment after the short one is said. */
async function fullId(short: string): Promise<string | undefined> {
  for (let i = 0; i < 10; i++) {
    const id = idOf(short);
    if (id) return id;
    await new Promise((r) => setTimeout(r, 100));
  }
  return undefined;
}
