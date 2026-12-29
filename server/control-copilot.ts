// What can be done with the sessions of the Copilot CLI from outside, by what `copilot --help` offers (1.0.129): go on with
// one that no Copilot has open (--resume=<id>) and begin one with an id of our own (--session-id=<uuid>). The message goes in
// through its standard input, so it is in no list of processes. Nobody can be asked in such a run: what a session needs your
// permission for is refused, and it is never given more than that here.
// A session that is open in a terminal or in VS Code belongs to that window. Copilot refuses a second one itself, too.
import { spawn, type ChildProcess } from 'node:child_process';
import { statSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { idFor } from './control-antigravity.ts';
import { goesOn } from './control-together.ts';
import { copilotNow, copilotWords } from './local-sessions-copilot.ts';
import type { Control, Done, Off } from './session-types.ts';
import { commandLine } from './windows.ts';

/** The runs that began here and are not over: the only ones that can be stopped from here. */
const runs = new Map<string, ChildProcess>();
/** How long to wait for a session to take a message, and for one to stop. */
const TAKES = 20_000, STOPS = 8000;
const no = (say: string): Done => ({ ok: false, say }), unsure = (say: string): Done => ({ ok: false, say, unsure: true });
const pause = (ms: number) => new Promise((done) => { setTimeout(done, ms); });
const flat = (text: string) => text.replace(/\s+/g, ' ').trim();
const isFolder = (dir: string) => { try { return isAbsolute(dir) && statSync(dir).isDirectory(); } catch { return false; } };

/** Why it did not work, in our own words: what Copilot prints can have folders and names in it. */
function reason(printed: string, code?: string): Done {
  if (code === 'ENOENT' || /Could not find copilot/.test(printed)) return no('The Copilot CLI is not installed on this computer.');
  if (/SessionInUseError|in use by another/i.test(printed)) return no('This session is open in another Copilot window now. Go on with it there.');
  if (/No session, task, or name matched/i.test(printed)) return no('Copilot does not have this session any more.');
  if (/No authentication information|\/login\b|not (?:logged|signed) in/i.test(printed)) return no('Copilot is not signed in on this computer. Open a terminal, type copilot, then /login.');
  return no(REFUSED);
}
const REFUSED = 'Copilot did not take the message.';

/** Run it with a message, and say how that went once the session has it. The run itself goes on, also when OpenWorld is closed. */
function hand(id: string, args: string[], dir: string, text: string, off: Off): Promise<Done> {
  return new Promise((resolve) => {
    let child: ChildProcess, printed = '';
    // (Looked at before anything runs: a run is never without somebody who knows it.)
    try { copilotNow(id); } catch { return resolve(no('This session cannot be read right now, so nothing was sent.')); }
    const over = off();
    if (over) return resolve(no(over));
    try {
      const line = commandLine('copilot', [...args, '--silent', '--no-color']);
      child = spawn(line.bin, line.args, { cwd: dir, stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true, detached: true });
    } catch (e) { return resolve(reason(String((e as Error).message))); }
    runs.set(id, child);
    const began = Date.now();
    const end = (done: Done) => { clearInterval(look); resolve(done); };
    const taken = { ok: true, say: 'Copilot has your message and is working on it. It cannot ask you anything from here, so it leaves out what it needs your permission for.' };
    /** How the session stands, once it shows the message: these words, said since this run began. null: it does not show it. (That its file is newer says only that somebody opened it, and a turn that goes on can be another one.) */
    const shows = async (last: number) => {
      try { return (await copilotWords(id, last)).some((one) => one.from === 'you' && flat(one.text) === flat(text) && Date.parse(one.at ?? '') >= began) ? copilotNow(id)?.seen ?? null : null; } catch { return null; }
    };
    const look = setInterval(async () => {
      if ((await shows(20))?.status === 'running') end(taken);
      else if (Date.now() - began > TAKES) end(unsure('Copilot was started with your message and has not said that it began. Look at the session before you send it again.'));
    }, 250);
    child.stderr?.on('data', (some) => { if (printed.length < 4000) printed += some; });
    child.stdin?.on('error', () => { /* It ended before it read the message. Its own end says why. */ });
    child.on('error', (e: NodeJS.ErrnoException) => { if (runs.get(id) === child) runs.delete(id); end(reason(e.message, e.code)); });
    // (Not "close": something it started can hold on to its output for long after it.)
    child.on('exit', () => { if (runs.get(id) === child) runs.delete(id); });
    child.on('close', async (code) => {
      clearInterval(look);
      let seen = await shows(200);
      // That it ended well does not say that the session has the message, or an answer to it. (Its file can be written a moment later.)
      for (let i = 0; code === 0 && (!seen || seen.status === 'running') && i < 10; i++) { await pause(200); seen = await shows(200); }
      const why = reason(printed);
      if (!seen) return end(code === 0 ? unsure('Copilot ended, and the session does not show your message. Look at the session before you send it again.') : why);
      if (seen.status === 'failed') return end(no('Copilot has your message, but hit a problem with it.'));
      if (child.killed) return end({ ok: true, say: 'It was stopped.' });
      if (code === 0 && seen.status === 'idle' && !seen.unended) return end({ ok: true, say: 'Copilot has answered your message.' });
      end(code === 0 || why.say === REFUSED ? unsure('Copilot stopped before it was through. Look at the session before you send it again.') : why);
    });
    child.stdin?.end(text);
    child.unref();
  });
}

export const copilotControl: Control = {
  async send({ id }, text, _once, off = goesOn) {
    // How it stands now, not when it was listed.
    const message = text.trim();
    let now: ReturnType<typeof copilotNow>;
    if (!message) return no('There is no message to send.');
    try { now = copilotNow(id); } catch { return no('This session cannot be read right now, so nothing was sent.'); }
    if (!now) return no('Copilot does not have this session any more.');
    if (now.editor) return no('This session is in VS Code. Open it there to go on with it.');
    if (runs.has(id)) return no('It is still working on your last message.');
    if (now.open) return no(now.seen.status === 'waiting' ? 'It waits for your answer in the terminal it is open in. Answer it there.' : 'This session is open in a terminal. Go on with it there.');
    if (!isFolder(now.seen.dir)) return no('The folder this session worked in is gone.');
    return hand(id, [`--resume=${id}`], now.seen.dir, message, off);
  },
  async stop({ id }, off = goesOn) {
    const child = runs.get(id);
    if (!child) {
      try { return no(copilotNow(id)?.open ? 'This session is open in its own window. Press Esc there to stop it.' : 'This session is not working on anything.'); }
      catch { return no('This session cannot be read right now, so nothing was stopped.'); }
    }
    const over = off();
    if (over) return no(over);
    return new Promise((resolve) => {
      const late = setTimeout(() => resolve(no('Copilot was asked to stop, but is still busy.')), STOPS);
      child.once('exit', () => { clearTimeout(late); resolve({ ok: true, say: 'Stopped. The session is still there.' }); });
      child.kill('SIGTERM');
    });
  },
  async start(dir: string, text: string, once?: string, off = goesOn) {
    const message = text.trim(), id = idFor(once);
    if (!message) return no('There is nothing to begin with.');
    if (!isFolder(dir)) return no('That folder is not there.');
    // (What Copilot does with an id that it has already is not promised, so that is looked at here.)
    if (once) {
      try { if ((await copilotWords(id, 1)).length) return { ok: true, say: 'Copilot began with that already.', id }; } catch { return no('Copilot\'s sessions cannot be read right now, so nothing was begun.'); }
      if (runs.has(id)) return { ...unsure('Copilot was started with that and has not said that it began. Wait a moment, then look at the session.'), id };
    }
    const done = await hand(id, [`--session-id=${id}`], dir, message, off);
    return done.ok || done.unsure ? { ...done, id } : done;
  },
};
