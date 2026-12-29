// What can be done with Cursor's agents from outside. The app offers nothing for it: its links open an agent, and none of them
// says something in one. The command does: `cursor-agent -p --resume <id>` is its documented way to go on with a chat without a
// screen (read in version 2026.12.23). So only a chat of the command can be answered, and only while no terminal has it open:
// two of them in one chat would each write their own end of it. The command has no way to stop a turn that runs elsewhere.
import { spawn, type ChildProcess } from 'node:child_process';
import { closeSync, existsSync, mkdtempSync, openSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { goesOn } from './control-together.ts';
import { chatFolder, chatIsOpen, cursorWords } from './local-sessions-cursor.ts';
import type { Control, Done } from './session-types.ts';
import { commandLine } from './windows.ts';

/** How long to wait for a sign that the chat has the message: the command writes it into its transcript with the first step of its answer. */
const TAKES = 20_000;
const flat = (text = '') => text.replace(/\s+/g, ' ').trim();
/** How often you said these words in a chat, as its own files have it. null: they cannot be read now. */
const timesSaid = (id: string, words: string) => cursorWords(id, 100_000).then((all) => all.filter((one) => one.from === 'you' && flat(one.text) === flat(words)).length, () => null);
/** The chats that a message from here is being answered in. */
const busy = new Set<string>();
const no = (say: string): Done => ({ ok: false, say });
const pause = (ms: number) => new Promise((done) => { setTimeout(done, ms); });

/** What the command said when it gave up, in a sentence that says what to do. Its own words can hold a folder, so they stay here. */
function whyNot(said: string): string {
  if (/Authentication required|not logged in/i.test(said)) return 'Cursor CLI is not signed in. Open a terminal, type cursor-agent login, and sign in.';
  if (/Workspace Trust Required/i.test(said)) return 'Cursor CLI does not trust this folder yet. Open a terminal in it, type cursor-agent, and choose to trust it.';
  if (/still running/i.test(said)) return 'This chat is still open in a terminal. Go on with it there.';
  return 'Cursor CLI could not go on with this chat. Open it in a terminal to see why.';
}

export const cursorControl: Control = {
  async send(session, text, _once, off = goesOn) {
    const folder = chatFolder(session.id, session.dir), words = text.trim();
    if (!words) return no('There is nothing to send.');
    if (session.label !== 'Cursor CLI' || !/^\w[\w-]{7,63}$/.test(session.id)) return no('Cursor takes no messages from outside for the agents of its app. Open it in Cursor.');
    if (session.status !== 'idle' && session.status !== 'failed') return no(session.status === 'waiting' ? 'This chat waits for your answer in its terminal. Give it there.' : 'Cursor CLI is still at work in this chat.');
    // (With an id it does not know in this folder, the command would begin an empty chat.)
    if (!existsSync(join(folder, 'store.db')) || !existsSync(session.dir)) return no('This chat is no longer where Cursor CLI kept it.');
    if (busy.has(session.id) || chatIsOpen(folder)) return no('This chat is still open in a terminal. Go on with it there.');
    let line: ReturnType<typeof commandLine>;
    try { line = commandLine('cursor-agent', ['-p', '--resume', session.id]); } catch { return no('Cursor CLI is not installed on this computer, or not on its PATH.'); }
    // What it complains about goes to a file of ours: the turn goes on when nobody reads it any more.
    const own = mkdtempSync(join(tmpdir(), 'openworld-cursor-')), errors = join(own, 'errors'), out = openSync(errors, 'wx', 0o600);
    busy.add(session.id);
    // (Counted before it begins. You can have said the same words before, and an answer changes the chat too: only one more of them is this message.)
    const before = await timesSaid(session.id, words), over = off();
    const taken = async () => { const now = await timesSaid(session.id, words); return before !== null && now !== null && now > before; };
    return new Promise<Done>((done) => {
      let late: NodeJS.Timeout | undefined, look: NodeJS.Timeout | undefined;
      const end = (answer: Done) => { clearTimeout(late); clearInterval(look); try { rmSync(own, { recursive: true, force: true }); } catch { /* Windows keeps a file that is still written to. */ } done(answer); };
      if (over) { busy.delete(session.id); closeSync(out); return end(no(over)); }
      // The message goes in by its standard input: other programs can read a command line.
      let child: ChildProcess;
      try { child = spawn(line.bin, line.args, { cwd: session.dir, detached: true, windowsHide: true, stdio: ['pipe', 'ignore', out] }); }
      catch { busy.delete(session.id); return end(no('Cursor CLI could not be started.')); } finally { closeSync(out); }
      child.on('error', (e) => { busy.delete(session.id); end(no((e as NodeJS.ErrnoException).code === 'ENOENT' ? 'Cursor CLI is not installed on this computer, or not on its PATH.' : 'Cursor CLI could not be started.')); });
      child.on('exit', (code) => {
        clearInterval(look);
        let said = '';
        try { said = readFileSync(errors, 'utf8').slice(-20_000); } catch { /* It was under way already: nobody asks any more. */ }
        // That it ended well does not say that the chat has the message. (Its transcript can be there a moment later.)
        const inChat = async () => { let has = await taken(); for (let i = 0; code === 0 && !has && i < 10; i++) { await pause(200); has = await taken(); } return has; };
        void inChat().then((has) => {
          busy.delete(session.id);
          end(code === 0 ? has ? { ok: true, say: 'Cursor CLI has answered.' } : { ok: false, say: 'Cursor CLI ended, and your message is not in the chat. Look at the chat before you send it again.', unsure: true }
            : no(has ? 'Cursor CLI has your message, but hit a problem with it. Open the chat in a terminal to see why.' : whyNot(said)));
        });
      });
      child.stdin!.on('error', () => { /* It gave up before it read the message. */ });
      child.stdin!.end(words);
      child.unref();
      look = setInterval(() => { void taken().then((has) => { if (has) end({ ok: true, say: 'Cursor CLI has your message and is at work on it.' }); }); }, 500);
      late = setTimeout(() => end({ ok: false, say: 'Cursor CLI has not said that it began. Look at the chat before you send it again.', unsure: true }), TAKES);
    });
  },
};
