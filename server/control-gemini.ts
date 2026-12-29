// What can be done with a session of Gemini CLI from outside, with what its documentation gives for that (docs/cli/headless.md,
// docs/cli/session-management.md): `gemini --resume <id> -p` says something in one, `gemini -p` begins one. Such a turn cannot ask
// you anything: a tool that needs your approval is not used. Only a turn that was begun here can be stopped.
import { existsSync } from 'node:fs';
import { run } from './config.ts';
import { begin, idFor, keep, unfit, type Begun } from './control-antigravity.ts';
import { goesOn } from './control-together.ts';
import { geminiWords, openIn } from './local-sessions-gemini.ts';
import type { Control, Done, Off, SeenSession } from './session-types.ts';

const no = (say: string): Done => ({ ok: false, say });
const from = (minor: number, version: string) => { const [a, b] = (/(\d+)\.(\d+)\.\d+/.exec(version)?.slice(1) ?? [0, 0]).map(Number); return a > 0 || b >= minor; };
/** Whether this version saves its sessions and takes the id of one. */
export const takesId = (version: string) => from(20, version);
/** Whether it takes an id for a new session too. It says no when there is one with that id already. */
const takesNew = (version: string) => from(56, version);

/** The turns that were begun here and still go on. */
export const ours = new Map<string, () => boolean>();
/** `known`: the session that it goes on with. `once`: the request that begins a new one. */
async function turn(args: string[], dir: string, text: string, off: Off, known?: string, once?: string): Promise<Done & { id?: string }> {
  if (!existsSync(dir)) return no('The folder it works in is not there any more.');
  const version = await run('gemini', ['--version'], { timeoutMs: 20_000 }).catch(() => null);
  if (version === null) return no('Gemini CLI is not installed here, or cannot be started.');
  if (!takesId(version)) return no('This version of Gemini CLI is too old for that. Update it, then try again.');
  const over = off();
  if (over) return no(over);
  const own = once && takesNew(version) ? idFor(once) : undefined;
  let begun: Begun;
  try { begun = await begin('gemini', [...args, ...(own ? [`--session-id=${own}`] : []), '--output-format', 'stream-json', `--prompt=${text}`], dir, (line) => (line?.type === 'init' ? line.session_id : null)); } catch { return no('Gemini CLI cannot be started.'); }
  if (begun.code) {
    if (own && /already exists/i.test(begun.said)) {
      return (await geminiWords(own, 1).catch(() => [])).length ? { ok: true, say: 'Gemini CLI began with that already.', id: own }
        : { ...no('Gemini CLI has a session for that already and does not show that it began. Look at it before you ask again.'), unsure: true, id: own };
    }
    return no(/auth|GEMINI_API_KEY|sign ?in|log ?in/i.test(begun.said) ? 'Gemini CLI is not signed in. Open a terminal, type gemini, and sign in.'
      : /trust/i.test(begun.said) ? 'Gemini CLI does not trust this folder yet. Open it there once and say that it may work in it.' : 'Gemini CLI ended with a problem and did not do it.');
  }
  const id = begun.id ?? known ?? own;
  if (begun.code === null && id) keep(ours, id, begun);
  if (!begun.id) return { ...no('Gemini CLI did not say that it began. Look at the session before you send it again.'), unsure: true, ...(own ? { id: own } : {}) };
  return { ok: true, say: 'Gemini CLI is at work on it. A tool that needs your approval is not used.', id: begun.id };
}

export const geminiControl: Control = {
  async send(session: SeenSession, text: string, _once, off = goesOn) {
    const wrong = unfit(text);
    if (wrong) return no(wrong);
    if (session.status === 'waiting') return no('It is waiting for your answer. Give that in its own terminal first.');
    if (session.status !== 'idle' && session.status !== 'failed') return no('It is still at work. Send it when it is finished.');
    const open = await openIn(session.dir);
    if (open) return no('Gemini CLI is open in this folder, maybe with this session. Say it there, or close it first.');
    if (open === null) return no('It cannot be seen whether this session is open somewhere, so nothing was sent.');
    const { id: _, ...done } = await turn(['--resume', session.id], session.dir, text, off, session.id);
    return done;
  },
  async stop(session: SeenSession, off = goesOn) {
    const over = off();
    if (over) return no(over);
    if (ours.get(session.id)?.()) { ours.delete(session.id); return { ok: true, say: 'It was told to stop.' }; }
    return no('Only a turn that was sent from here can be stopped from here. Stop this one where it runs.');
  },
  async start(dir: string, text: string, once?: string, off = goesOn) { const wrong = unfit(text); return wrong ? no(wrong) : turn([], dir, text, off, undefined, once); },
};
