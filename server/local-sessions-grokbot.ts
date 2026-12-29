// Grok Bot: its bots think and work in the cloud, and nothing of that is on this computer. But what one of them does here (a
// command, a file, a click) goes through a helper of its app, and that writes down every two seconds how much of it is going on
// (Grok Bot 1.14.0: ~/.grokbot/local-exec-daemon.json). So there is one agent for all of them, while one is at work on this
// computer. Which bot it is, what it does, and whether it waits for your permission is not in there.
import { readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { runs } from './agent-processes.ts';
import type { Reader, Words } from './session-types.ts';

const store = () => join(process.env.SAND_DATA_ROOT || join(homedir(), '.grokbot'), 'local-exec-daemon.json');
/** A helper that has written nothing for this long is gone. */
const SILENT = 20_000;
/** A bot thinks between two steps, so this long after one it is still at it. */
const THINKS = 45_000;
/** Many steps take less than a second. While somebody asks for the list, this looks more often than that. */
const LOOKS = 500, ASKED = 30_000;

/** How much goes on now. null: the helper is gone. It fails when there is one and it cannot be read, or does not say how much. */
function goingOn(now: number): number | null {
  const { pid, inflightCount } = JSON.parse(readFileSync(store(), 'utf8')) as { pid?: unknown; inflightCount?: unknown };
  if (!(Number.isInteger(pid) && (pid as number) > 1 && now - statSync(store()).mtimeMs < SILENT && runs(pid as number))) return null;
  if (typeof inflightCount !== 'number' || !(inflightCount >= 0)) throw new Error('The helper of Grok Bot does not say how much goes on');
  return inflightCount;
}

/** `clock`: the one that files go by. `going`: one that only goes on, for how long ago something was seen here. */
export function grokbotReader(clock: () => number = Date.now, going: () => number = () => performance.now()): Reader {
  /** The last time one of them was seen at work, by both clocks, and since when. */
  let turn: { began: number; at: number; seen: number } | null = null, timer: NodeJS.Timeout | null = null, asked = 0;
  function look(): number | null {
    const now = clock(), seen = going(), count = goingOn(now);
    if (count) turn = { began: turn && seen - turn.seen < THINKS ? turn.began : now, at: now, seen };
    return count;
  }
  return async (after) => {
    if (!statSync(store(), { throwIfNoEntry: false })) return [];
    asked = going();
    timer ??= setInterval(() => {
      try { look(); } catch { /* It is being written, or the app was taken away. */ }
      if (going() - asked > ASKED) { clearInterval(timer!); timer = null; }
    }, LOOKS).unref();
    const count = look();
    if (!turn || turn.at < after) return [];
    return [{ id: 'this-computer', dir: homedir(), label: 'Grok Bot', title: 'Grok Bot on this computer', model: null, ...(count !== null && going() - turn.seen < THINKS ? { status: 'running' } : { status: 'idle', unended: true }), startedAt: new Date(turn.began).toISOString(), updatedAt: turn.at }];
  };
}
export const grokbotSessions = grokbotReader();
/** What is said to a bot is kept by its maker. */
export const grokbotWords: Words = async () => [];
