// What can be done with a conversation of the Antigravity CLI from outside, with what its documentation gives for that
// (antigravity.google/docs/cli/headless): `agy --conversation <id> -p` says something in one, `agy -p` begins one. Such a turn
// cannot ask you anything: what would need your approval is not done. Conversations of the app and the IDE are theirs to go on
// with. There is no documented way to stop a turn that something else began: only one that was begun here is stopped.
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { closeSync, existsSync, fstatSync, mkdtempSync, openSync, readSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { goesOn } from './control-together.ts';
import { openNow } from './local-sessions-antigravity.ts';
import type { Control, Done, Off, SeenSession } from './session-types.ts';
import { commandLine } from './windows.ts';

const no = (say: string): Done => ({ ok: false, say });

/** `over`: it has ended, whichever way. */
export interface Begun { id: string | null; code: number | null; said: string; stop: () => boolean; over: Promise<void> }
/**
 * Runs a command that works on by itself, also when OpenWorld is closed, and waits until it says that it began: `idIn` finds
 * the id of its session in a line of what it prints. Or until it ends, or for `ms`. What it prints holds what is said in the
 * session, so it goes to a file that has no name any more, and is not kept.
 */
export function begin(bin: string, args: string[], dir: string, idIn: (line: any) => unknown, ms = 45_000): Promise<Begun> {
  return new Promise((resolve, reject) => {
    const line = commandLine(bin, args), own = mkdtempSync(join(tmpdir(), 'openworld-')), out = openSync(join(own, 'said'), 'wx+', 0o600);
    const away = () => { try { rmSync(own, { recursive: true, force: true }); return true; } catch { return false; } };
    // (Windows keeps the name of a file that is open: there it goes when the command has ended.)
    const gone = away();
    const child = spawn(line.bin, line.args, { cwd: dir, detached: true, windowsHide: true, stdio: ['ignore', out, out] });
    let code: number | null = null, ended = false, wait: NodeJS.Timeout;
    const until = Date.now() + ms, said = () => { const text = Buffer.alloc(Math.min(fstatSync(out).size, 200_000)); return text.toString('utf8', 0, readSync(out, text, 0, text.length, 0)); };
    const stop = () => { if (ended || !child.pid) return false; try { process.kill(process.platform === 'win32' ? child.pid : -child.pid, 'SIGINT'); return true; } catch { return false; } };
    const over = new Promise<void>((end) => { child.once('exit', () => end()); });
    const done = (id: string | null) => { clearInterval(wait); const text = said(); closeSync(out); child.unref(); resolve({ id, code, said: text, stop, over }); };
    child.once('error', (e) => { ended = true; clearInterval(wait); closeSync(out); away(); reject(e); });
    child.once('exit', (c) => { ended = true; code = c ?? 1; if (!gone) away(); });
    wait = setInterval(() => {
      const id = said().split('\n').flatMap((text) => { try { const found = idIn(JSON.parse(text)); return typeof found === 'string' && found ? [found] : []; } catch { return []; } })[0];
      // (One that has failed at once can have said its id before.)
      if (ended || id || Date.now() > until) done(id ?? null);
    }, 150);
  });
}

const PLAIN = ['--output-format', 'stream-json'];
const idIn = (line: any) => line?.conversation_id ?? line?.init?.conversation_id;
/** The turns that were begun here and still go on. */
export const ours = new Map<string, () => boolean>();
/** Keeps the way to stop a turn until it ends. (Another turn of that session can have begun by then, and that one stays.) */
export function keep(turns: Map<string, () => boolean>, id: string, { stop, over }: Begun) {
  turns.set(id, stop);
  void over.then(() => { if (turns.get(id) === stop) turns.delete(id); });
}
/** The id of the session that a request begins, for an app that takes one: the same request has the same id. */
export const idFor = (once?: string) => (once ? createHash('sha256').update(`openworld ${once}`).digest('hex').replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12}).*$/, '$1-$2-4$3-8$4-$5') : randomUUID());
/** What cannot be sent as it is. */
export const unfit = (text: string) => (!text.trim() ? 'There is nothing to say yet.' : text.length > 100_000 ? 'That is too long to send this way.' : null);

/** `known`: the conversation that it goes on with. */
async function turn(args: string[], dir: string, text: string, off: Off, known?: string): Promise<Done & { id?: string }> {
  if (!existsSync(dir)) return no('The folder it works in is not there any more.');
  const over = off();
  if (over) return no(over);
  let begun: Begun;
  try { begun = await begin('agy', [...args, ...PLAIN, `--print=${text}`], dir, idIn); } catch { return no('The Antigravity CLI (agy) is not installed here, or cannot be started.'); }
  if (begun.code) return no(/log ?in|sign ?in|authenticat/i.test(begun.said) ? 'The Antigravity CLI is not signed in. Open a terminal, type agy, and sign in.' : 'The Antigravity CLI ended with a problem and did not do it.');
  const id = begun.id ?? known;
  if (begun.code === null && id) keep(ours, id, begun);
  if (!begun.id) return { ...no('The Antigravity CLI did not say that it began. Look at the conversation before you send it again.'), unsure: true };
  return { ok: true, say: 'The Antigravity CLI is at work on it. What needs your approval is left out.', id: begun.id };
}

export const antigravityControl: Control = {
  async send(session: SeenSession, text: string, _once, off = goesOn) {
    const wrong = unfit(text);
    if (wrong) return no(wrong);
    if (session.label !== 'Antigravity CLI') return no(`This conversation is in ${session.label === 'Antigravity' ? 'the Antigravity app' : 'the Antigravity IDE'}. Go on with it there.`);
    if (session.status === 'waiting') return no('It is waiting for your approval. Answer that in its own terminal first.');
    if (session.status !== 'idle' && session.status !== 'failed') return no('It is still at work. Send it when it is finished.');
    // Two processes in one conversation would write over each other.
    const open = await openNow(session.id);
    if (open) return no('It is open in a terminal now. Say it there, or close it first.');
    if (open === null) return no('The Antigravity CLI does not say whether this conversation is open somewhere, so nothing was sent.');
    const { id, ...done } = await turn(['--conversation', session.id], session.dir, text, off, session.id);
    return done.ok && id !== session.id ? { ok: true, say: 'The Antigravity CLI went on with it in a new conversation.' } : done;
  },
  async stop(session: SeenSession, off = goesOn) {
    const over = off();
    if (over) return no(over);
    if (ours.get(session.id)?.()) { ours.delete(session.id); return { ok: true, say: 'It was told to stop.' }; }
    return no('Only a turn that was sent from here can be stopped from here. Stop this one where it runs.');
  },
  async start(dir: string, text: string, _once, off = goesOn) { const wrong = unfit(text); return wrong ? no(wrong) : turn([], dir, text, off); },
};
