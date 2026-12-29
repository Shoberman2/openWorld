// Grok Build's sessions (1.0.116). Each has a folder of its own, ~/.grok/sessions/<its folder>/<id>, with
//   summary.json         its title, the folder it works in and its model
//   events.jsonl         when a turn began and how it ended, and when Grok asked for leave and got it
//   chat_history.jsonl   what was said and done, written when each piece of it is complete
// and ~/.grok/active_sessions.json says which of them are open in a window (control-grok.ts). Only read.
import { closeSync, fstatSync, openSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { toolStep } from '../shared/steps.ts';
import { grokRunIsOver, grokWindows, type GrokWindow } from './control-grok.ts';
import { bornAt, isStill } from './agent-processes.ts';
import { cached, endsWhole, growing, linesBack, READ } from './last-lines.ts';
import { grokHome } from './providers/grok.ts';
import { SILENT, STOPPED, type Said, type SeenSession, type Words } from './session-types.ts';

export type GrokSession = SeenSession & {
  /** The process of the window it is open in. */
  pid?: number;
};

const gone = (e: unknown) => ['ENOENT', 'ENOTDIR'].includes((e as NodeJS.ErrnoException).code ?? '');
/** What is in a folder. One that is there and cannot be read is not an empty one: that fails. */
const list = (dir: string) => { try { return readdirSync(dir); } catch (e) { if (gone(e)) return []; throw e; } };
/** When a file was last written: 0 when there is none. One that is there and cannot be opened is not missing: that fails. */
const readable = (file: string) => {
  try { const fd = openSync(file, READ); try { return fstatSync(fd).mtimeMs; } finally { closeSync(fd); } }
  catch (e) { if (gone(e)) return 0; throw e; }
};
const parsed = (line: string): any => { try { return line ? JSON.parse(line) : null; } catch { return null; } };

/** `guess`: that it goes on is only taken from how much there is without a word of it. */
interface Turn { on: boolean; failed: boolean; stopped?: boolean; guess?: true; at: number }
/**
 * The last turn: whether it goes on, and how it ended. A turn can write many megabytes, so the line that says that is looked
 * for from the end back, and after that only what was added is read. Where it is not in the last part of a very long file (`cut`),
 * the turn goes on and began before that.
 */
const turnIn = growing<Turn>((lines, known, cut) => {
  for (const line of lines) {
    // (Only a whole line counts: half of the one that ends a turn does not end it yet.)
    const said = /"turn_(?:started|ended)"/.test(line.slice(0, 400)) ? parsed(line) : null;
    if (said?.type === 'turn_started' || said?.type === 'turn_ended') return { on: said.type === 'turn_started', failed: said.outcome === 'error', stopped: STOPPED.test(said.outcome ?? ''), at: Date.parse(said.ts) || 0 };
  }
  return cut ? { on: true, failed: false, guess: true, at: 0 } : known;
});

/** Tools with which Grok asks you something itself. */
const QUESTIONS = new Set(['ask_user_question', 'exit_plan_mode']);
/**
 * Since when the turn that is going on waits for you: for leave that nobody has given yet, or an answer. 0 when it does not.
 * From the last line back, what was settled comes before what it settled.
 */
const asksSince = cached((events) => {
  let left = 1_000_000, settled = 0;
  const over = new Map<string, number>();
  for (const line of linesBack(events, 0, true)) {
    if ((left -= line.length) < 0) break;
    if (!/"(?:permission_(?:requested|resolved)|tool_(?:started|completed)|turn_started)"/.test(line.slice(0, 200))) continue;
    const { type, tool_name: tool, ts } = parsed(line) ?? {};
    if (type === 'turn_started') break;
    if (type === 'permission_resolved') settled++;
    if (type === 'permission_requested' && !settled--) return Date.parse(ts) || 0;
    if (type === 'tool_completed') over.set(tool, (over.get(tool) ?? 0) + 1);
    if (type === 'tool_started') { const n = over.get(tool) ?? 0; if (n) over.set(tool, n - 1); else if (QUESTIONS.has(tool)) return Date.parse(ts) || 0; }
  }
  return 0;
});
/** In its auto-review mode Grok gives itself leave after a look at it. That takes seconds, and it is not waiting for you. */
const REVIEWS = 8000;

/** The latest step of the turn that is going on, told by its kind. */
const stepIn = cached((history): string | undefined => {
  let left = 2_000_000, last = true;
  for (const line of linesBack(history, 0, true)) {
    const o = parsed(line);
    // The line at the end is still being written: what is going on is in there.
    if (last && line && !o) return undefined;
    last = false;
    // Something you said began this turn: what is before it is over.
    if (o?.type === 'user' && !o.synthetic_reason) return undefined;
    if (o?.type === 'assistant') {
      const call = o.tool_calls?.at(-1);
      return call ? toolStep(String(call.name), parsed(call.arguments) ?? {}) : 'Writing an answer';
    }
    if ((left -= line.length) < 0) break;
  }
  return undefined;
});

/** Whether something was asked in it, as the conversation says it. */
const wasAsked = cached((history): boolean => { for (const line of linesBack(history, 0, true)) { const o = parsed(line); if (o?.type === 'user' && !o.synthetic_reason) return true; } return false; });

/** Whether the window that Grok wrote down is still that one. (A window that crashed leaves its row, and the number can be another program's since.) */
const isOpen = (w: GrokWindow, born: Map<number, number>, last?: number) => isStill(w.pid, w.began ?? (Date.parse(w.openedAt ?? '') || Date.now()), born, last);
/** The sessions that these processes have open now, as Grok itself says. */
export async function grokIn(pids: number[]): Promise<string[]> {
  const windows = grokWindows().filter((w) => pids.includes(w.pid)), born = await bornAt(windows.map((w) => w.pid));
  return windows.filter((w) => isOpen(w, born)).map((w) => w.id);
}

/** The sessions each folder had when it was last read, to name them when it cannot be. */
const folders = new Map<string, string[]>();
/** `broken`: sessions that are there, or were, and could not be read this time (their file is being written, say). */
export async function grokSessions(after: number): Promise<{ found: GrokSession[]; broken: string[] }> {
  const root = join(grokHome(), 'sessions'), broken: string[] = [], there = list(root), now = Date.now();
  for (const dir of folders.keys()) if (!there.includes(dir)) folders.delete(dir);
  let windows = new Map<string, GrokWindow>();
  try { windows = new Map(grokWindows().map((w) => [w.id, w])); } catch { /* It is being written: then it is not known which are open. */ }
  const born = await bornAt([...windows.values()].map((w) => w.pid));
  /** The process of its window. */
  const pidOf = (id: string, last: number) => { const w = windows.get(id); return w && isOpen(w, born, last) ? w.pid : undefined; };
  const found = there.flatMap((dir) => {
    let ids: string[];
    try { folders.set(dir, ids = list(join(root, dir))); } catch { broken.push(...folders.get(dir) ?? []); return []; }
    return ids.flatMap((id): GrokSession[] => {
      const at = join(root, dir, id), history = join(at, 'chat_history.jsonl'), events = join(at, 'events.jsonl');
      try {
        const said = readable(history), updatedAt = Math.max(said, readable(events)), pid = pidOf(id, updatedAt);
        if (!said || updatedAt < after) return [];
        const s = JSON.parse(readFileSync(join(at, 'summary.json'), 'utf8'));
        // (A folder that was copied has the summary of another one. What is said and done here goes by the name of the folder.)
        if (s.info.id !== id) return [];
        const turn = turnIn(events), asks = turn?.on ? asksSince(events) : 0;
        // While it waits nothing is written, however long that takes. Then it counts that its window is still there.
        const ours = !!turn?.on && grokRunIsOver(id, events), on = !!turn?.on && !ours && (updatedAt > now - SILENT || (!!asks && !!pid));
        // (A run of OpenWorld's that ended is over, whatever its file says. And a version that writes down no turns does not say how it stands.)
        // (Half a last line: what it says is not known.)
        const lost = !on && !ours && !!turn?.on, cut = (lost && !turn!.guess) || (!on && !turn?.on && !!turn?.stopped), unended = lost || (!on && !ours && ((!turn && wasAsked(history)) || !endsWhole(events) || !endsWhole(history)));
        const status = !on ? (turn?.failed ? 'failed' : 'idle') : asks && now - asks > REVIEWS ? 'waiting' : 'running';
        // The turn is written down in one file and the conversation in another. Until that has something from this turn, it ends with the last one.
        const doing = status === 'running' && turn!.at <= said ? stepIn(history) : undefined;
        return [{ id, dir: String(s.info.cwd), label: 'Grok Build', title: s.generated_title || s.session_summary || 'Grok session', model: s.current_model_id ?? null,
          status, ...(unended ? { unended } : {}), ...(cut ? { cut } : {}), ...(doing ? { doing } : {}), startedAt: s.created_at, updatedAt, ...(pid ? { pid } : {}) }];
      } catch { broken.push(id); return []; }
    });
  });
  return { found, broken };
}

/** The last things that were said in one. What Grok or a rule added to a message by itself is not in there. */
export const grokWords: Words = async (id, limit) => {
  if (!/^[\w-]{8,64}$/.test(id)) return [];
  const root = join(grokHome(), 'sessions'), file = list(root).map((dir) => join(root, dir, id, 'chat_history.jsonl')).find((f) => readable(f)), said: Said[] = [];
  let left = 8_000_000;
  if (file) for (const line of linesBack(file)) {
    if (said.length >= limit || (left -= line.length) < 0) break;
    const o = parsed(line);
    if ((o?.type !== 'user' && o?.type !== 'assistant') || o.synthetic_reason) continue;
    const all = typeof o.content === 'string' ? o.content : Array.isArray(o.content) ? o.content.flatMap((c: { text?: unknown }) => (typeof c?.text === 'string' ? [c.text] : [])).join('\n') : '';
    const text = (o.type === 'user' ? /<user_query>([\s\S]*?)<\/user_query>/.exec(all)?.[1] ?? all : all).trim();
    if (text) said.push({ from: o.type === 'user' ? 'you' : 'agent', text, at: null });
  }
  return said.reverse();
};
