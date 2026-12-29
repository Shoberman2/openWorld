// Four agents that write each session to a file that only grows, one line of JSON for each thing that happened:
//   Factory Droid   ~/.factory/sessions/<folder>/<id>.jsonl, and <id>.settings.json with its model (droid 1.41.0)
//   Qwen Code       ~/.qwen/projects/<folder>/chats/<id>.jsonl, and <id>.title.json (qwen-code 0.31.0)
//   Kimi Code       ~/.kimi-code/sessions/<folder>/<id>/state.json and agents/main/wire.jsonl (kimi-code 2.11.0)
//   Kiro            ~/.kiro/sessions/<folder>/sess_<id>/session.json and messages.jsonl (its editor 1.7.76 and its command 3.14.0)
// Read-only. How a session stands is what the last lines say, so a file is read from its end and only when it has changed.
import { closeSync, fstatSync, openSync, readdirSync, readFileSync, readSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { toolStep } from '../shared/steps.ts';
import { bornAt, isStill, runs, runsNowhere } from './agent-processes.ts';
import { cached, endsWhole, lookAt as stamp, READ } from './last-lines.ts';
import { isTime, SILENT, STOPPED, type Reader, type Said, type SeenSession, type Words } from './session-types.ts';

const ID = /^[\w-]{8,64}$/;
const gone = (e: unknown) => ['ENOENT', 'ENOTDIR'].includes((e as NodeJS.ErrnoException).code ?? '');
/** What is in a folder: nothing when there is none. One that is there and cannot be read is not an empty one. */
const inside = (dir: string) => { try { return readdirSync(dir, { withFileTypes: true }); } catch (e) { if (gone(e)) return []; throw e; } };
const foldersIn = (dir: string) => inside(dir).filter((d) => d.isDirectory() && !d.name.startsWith('.')).map((d) => d.name);
/** A folder that an environment variable names. These apps take "~" there too. */
const named = (value: string | undefined) => (value?.trim() ? value.trim().replace(/^~(?=$|[\\/])/, homedir()) : '');

/** A small file of JSON, or null when there is none, it is too large, or it is being written. */
const jsonIn = cached((file): any => { try { return statSync(file).size < 4_000_000 ? JSON.parse(readFileSync(file, 'utf8')) : null; } catch { return null; } });

/** The same of a file without which it is not known what a session is. One that is there and cannot be read fails: it is not one that is not there. */
const neededIn = (file: string): any => { const said = jsonIn(file); if (!said && stamp(file)) throw new Error('This file is being written, or is not as it is known'); return said; };

/** So much of the end of a file is looked at for how its session stands. */
const MOST = 2_000_000;
/** The lines of a file from the last one back, each read as JSON, as far as somebody asks and at most `most` bytes. Half a line is none. */
function* back(file: string, most = MOST): Generator<any> {
  const fd = openSync(file, READ);
  try {
    // `rest`: the pieces of a line whose start has not been reached yet, the last one first.
    let at = fstatSync(fd).size, rest: Buffer[] = [];
    const stop = Math.max(0, at - most);
    const read = (line: Buffer) => { try { return line.length ? [JSON.parse(line.toString('utf8'))] : []; } catch { return []; } };
    while (at > stop) {
      const piece = Buffer.alloc(Math.min(131_072, at - stop));
      at -= piece.length;
      readSync(fd, piece, 0, piece.length, at);
      let end = piece.length;
      for (let cut = piece.lastIndexOf(10); cut >= 0; cut = cut ? piece.lastIndexOf(10, cut - 1) : -1) {
        yield* read(Buffer.concat([piece.subarray(cut + 1, end), ...rest.reverse()]));
        rest = []; end = cut;
      }
      rest.push(piece.subarray(0, end));
    }
    if (!stop) yield* read(Buffer.concat(rest.reverse()));
  } finally { closeSync(fd); }
}
/** The first line of a file, where Droid says what the session is, and Qwen Code (as in every line) where it works. */
const firstLine = cached((file): any => {
  const fd = openSync(file, READ);
  try {
    const start = Buffer.alloc(65_536), text = start.subarray(0, readSync(fd, start, 0, start.length, 0)), end = text.indexOf(10);
    try { return JSON.parse(text.subarray(0, end < 0 ? text.length : end).toString('utf8')); } catch { return null; }
  } finally { closeSync(fd); }
});

type Status = SeenSession['status'];
/** What one line says. `status`: how the session stood then. `worded`: that is over by an answer in words, and nothing else. `stopped`: you ended it. `doing`: the step it began. `began`: nothing before this line counts for how it stands now. */
interface Says { status?: Status; worded?: true; stopped?: boolean; doing?: string; began?: boolean }
/** `unended`, `cut`, `shut`: as in session-types.ts. */
export interface State { status: Status; doing?: string; unended?: true; cut?: true; shut?: true }
/** `guess`: that it goes on is only taken from how much there is without a word of it. */
type Read = State & { guess?: true };
/**
 * How the session stands by its last lines. null: nothing in the whole file says it. The latest line that says it counts. While a turn
 * goes on, the lines before that are looked at for its step, and (`whole`) for a question that is still open behind it.
 * Where what was read does not reach the beginning and says nothing of it, the turn goes on (as with `cut` in `growing`). When the last
 * line is only half there, it is not known what comes after what the others say.
 */
const stateBy = (makeSays: () => (line: any) => Says | undefined, whole = false) => cached((file): Read | null => {
  const says = makeSays(), over = (status: Status, { worded, stopped }: Says): State => ({ status, ...(status === 'idle' && (worded || !endsWhole(file)) ? { unended: true } : {}), ...(status === 'idle' && stopped ? { cut: true } : {}) });
  let status: Status | undefined, doing: string | undefined;
  for (const line of back(file)) {
    const said = line && typeof line === 'object' ? says(line) : undefined;
    if (!said) continue;
    status ??= said.status;
    if (status !== 'running') { if (status) return over(status, said); continue; }
    if (said.status === 'waiting') return { status: 'waiting' };
    doing ??= said.doing;
    if (said.began || (doing && !whole)) break;
  }
  if (!status && (stamp(file)?.size ?? 0) > MOST) return { status: 'running', guess: true };
  return status ? { status, ...(doing ? { doing } : {}) } : null;
});
/** Over, and nothing in its files says so: its turn went on, or it asked you something. */
const CUT: State = { status: 'idle', unended: true, cut: true };
/** Nothing that is known here says how it stands, as in a file of a later version, or what does is further back than was read. */
const UNKNOWN: State = { status: 'idle', unended: true };
/**
 * How it stands now. A turn that has shown nothing for a while was cut off, and in an app that is gone (`isGone`) none goes on and nobody waits for
 * you. A question stays open for as long as that is not known (null): it can be hours until you answer it.
 */
export function settle<S extends State>(read: (S & { guess?: true }) | null, updatedAt: number, isGone: boolean | null): State {
  if (!read) return UNKNOWN;
  const { guess, ...state } = read, lost = guess ? UNKNOWN : CUT;
  if (state.status !== 'running' && state.status !== 'waiting') return state;
  return isGone ? { ...lost, shut: true } : state.status === 'running' && updatedAt <= Date.now() - SILENT ? lost : state;
}
/** A turn that has written nothing for this long may be one whose app is gone. (Longer than what `runsNowhere` says can be old.) */
const QUIET = 15_000;
/**
 * Whether the app of these sessions is gone, for apps that do not say which program has a session: when nothing of it runs at all. null: something does, or that
 * cannot be told. It is only looked up when one of them is at work or waits, and has been quiet for a moment.
 */
export async function goneApp(word: RegExp, all: { state: State | null; at: number }[]): Promise<(at: number) => true | null> {
  const nowhere = all.some(({ state, at }) => (state?.status === 'running' || state?.status === 'waiting') && Date.now() - at > QUIET) && await runsNowhere(word);
  return (at) => (nowhere && Date.now() - at > QUIET ? true : null);
}
/** A process that an app wrote down in a file of its own: its number, and when that was written. */
interface Mark { pid: unknown; at: number }
const markIn = (file: string): Mark => ({ pid: jsonIn(file)?.pid, at: stamp(file)?.at ?? 0 });
const bornOf = (marks: Mark[]) => bornAt(marks.flatMap(({ pid }) => (runs(pid as number) ? [pid as number] : [])));

const textOf = (content: unknown): string => (typeof content === 'string' ? content : !Array.isArray(content) ? ''
  : content.filter((c) => typeof c?.text === 'string' && (!c.type || c.type === 'text') && !c.thought).map((c) => c.text).join('\n')).trim();
/** What an app puts in front of the model in your name is not something you said. */
const yours = (text: string) => (/^<(?:system-reminder|turn-context|system_reminder)\b/.test(text) ? '' : text);
const moment = (at: unknown) => { const ms = typeof at === 'number' ? at : Date.parse(String(at ?? '')); return isTime(ms) && ms > 0 ? new Date(ms).toISOString() : null; };
function lastSaid(file: string, limit: number, read: (line: any) => Said | undefined): Said[] {
  const said: Said[] = [];
  if (limit > 0 && stamp(file)) for (const line of back(file, 16_000_000)) { const one = line && typeof line === 'object' ? read(line) : undefined; if (one?.text && said.push(one) >= limit) break; }
  return said.reverse();
}
/** The newest first, and no more than a list has use for. */
const newest = (found: SeenSession[]) => found.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 40);
/** The sessions of an app, and the ids of those that are there and could not be read this time. */
export type ReadEach = (after: number) => Promise<{ found: SeenSession[]; broken: string[] }>;
/** Reads each session on its own. One that cannot be read now leaves the others, and is named. */
function each<T extends { id: string }>(all: T[], read: (one: T) => SeenSession | null): Awaited<ReturnType<ReadEach>> {
  const found: SeenSession[] = [], broken: string[] = [];
  for (const one of all) try { const s = read(one); if (s) found.push(s); } catch { broken.push(one.id); }
  return { found: newest(found), broken };
}
/** Only the ones that could be read. When there are some and none could, that is an error. */
const foundBy = (read: ReadEach): Reader => async (after) => { const { found, broken } = await read(after); if (broken.length && !found.length) throw new Error('None of these sessions could be read'); return found; };
/** What a file says of its session, or null where it cannot be read. (Whoever tells of that session finds that out too, and says so.) */
const stateOr = (state: () => Read | null) => { try { return state(); } catch { return null; } };

// ---------- Factory Droid ----------

const droidRoot = () => join(named(process.env.FACTORY_SESSIONS_HOME) || named(process.env.FACTORY_HOME_OVERRIDE) || homedir(), '.factory', 'sessions');
/** Why a turn ended, where that was a problem. Anything else (completed, cancelled, a word of a later version) is just over. */
const DROID_FAILED = /^(?:model_|structured_output_|error|overloaded$|empty_response$|prompt_rejected$|no_approver)|_failed$/;
const droidState = stateBy(() => {
  const answered = new Set<string>();
  return ({ type, reason, message: m }) => {
    if (type === 'agent_turn_outcome') return { status: DROID_FAILED.test(String(reason)) ? 'failed' : 'idle', stopped: STOPPED.test(String(reason)) };
    if (type !== 'message' || !m || m.visibility === 'user_only' || m.visibility === 'llm_only') return;
    const parts: any[] = Array.isArray(m.content) ? m.content : [];
    if (m.role === 'user') {
      const results = parts.filter((p) => p?.type === 'tool_result');
      for (const p of results) answered.add(p.tool_use_id);
      return { status: 'running', began: !results.length };
    }
    const calls = parts.filter((p) => p?.type === 'tool_use'), open = calls.find((p) => p.name === 'AskUser' && !answered.has(p.id)), last = calls.at(-1);
    // (An answer with no step in it is the end of a turn, also in a version that does not write down that it ended.)
    return open ? { status: 'waiting' } : last ? { status: 'running', doing: toolStep(DROID_TOOLS[last.name] ?? String(last.name), last.input ?? {}) } : { status: 'idle', worded: true };
  };
});
/** Its names for what shared/steps.ts knows by another. */
const DROID_TOOLS: Record<string, string> = { Execute: 'Bash', Create: 'Write', FetchUrl: 'WebFetch' };

/** Its command and its app, by their names and the folder of its own. */
const DROID = /\bdroid\b|\.factory\b|\bFactory\.app\b/i;
export const droidRead: ReadEach = async (after) => {
  const root = droidRoot();
  const files = foldersIn(root).flatMap((dir) => inside(join(root, dir)).filter((f) => f.isFile() && f.name.endsWith('.jsonl')).map((f) => ({ id: f.name.slice(0, -6), file: join(root, dir, f.name) })))
    .flatMap(({ id, file }) => { const s = ID.test(id) ? stamp(file) : null; return s && s.at > after ? [{ id, file, at: s.at }] : []; });
  const isGone = await goneApp(DROID, files.map(({ file, at }) => ({ state: stateOr(() => droidState(file)), at })));
  return each(files, ({ id, file, at }) => {
    const s = firstLine(file);
    if (!s) throw new Error('Its first line is being written');
    // (One that another session called is a helper of it. And a file by another name is a copy.)
    if (s?.type !== 'session_start' || s.id !== id || !isAbsolute(s.cwd ?? '') || s.callingSessionId) return null;
    const settings = jsonIn(file.replace(/\.jsonl$/, '.settings.json')), state = settle(droidState(file), at, isGone(at));
    if (settings?.archivedAt) return null;
    return { id: s.id, dir: s.cwd, label: 'Droid', title: String(s.title || 'Droid session'), model: typeof settings?.model === 'string' ? settings.model : null,
      ...state, startedAt: new Date(birth(file, at)).toISOString(), updatedAt: at, href: null };
  });
};
/** When a file was made. Some disks do not say. */
const birth = (file: string, otherwise: number) => { try { return statSync(file).birthtimeMs || otherwise; } catch { return otherwise; } };
export const droidSessions = foundBy(droidRead);
export const droidWords: Words = async (id, limit) => {
  const root = droidRoot(), file = ID.test(id) ? foldersIn(root).map((dir) => join(root, dir, `${id}.jsonl`)).find((f) => stamp(f)) : undefined;
  return file ? lastSaid(file, limit, ({ type, timestamp, message: m }) => {
    if (type !== 'message' || !m || m.visibility === 'user_only' || m.visibility === 'llm_only') return;
    return { from: m.role === 'user' ? 'you' : 'agent', text: m.role === 'user' ? yours(textOf(m.content)) : textOf(m.content), at: moment(timestamp) };
  }) : [];
};

// ---------- Qwen Code ----------

const qwenHome = () => named(process.env.QWEN_HOME) || join(homedir(), '.qwen');
const qwenRoot = () => join(named(process.env.QWEN_RUNTIME_DIR) || qwenHome(), 'projects');
/** Lines in your name that begin nothing: what was noted beside the conversation. */
const QWEN_ASIDE = new Set(['notification', 'goal_runtime', 'realtime_message', 'agent_mention', 'agent_message', 'mid_turn_user_message']);
const qwenState = stateBy(() => {
  const answered = new Set<string>();
  return ({ type, subtype, message, systemPayload, toolCallResult }) => {
    const parts: any[] = Array.isArray(message?.parts) ? message.parts : [];
    if (type === 'system') return subtype === 'turn_result' ? { status: systemPayload?.state === 'error' ? 'failed' : 'idle', stopped: STOPPED.test(String(systemPayload?.state)) } : undefined;
    if (type === 'tool_result') {
      for (const p of parts) if (p?.functionResponse) answered.add(p.functionResponse.id);
      // (You said no to a step: the turn stops there.)
      return toolCallResult?.status === 'cancelled' ? { status: 'idle', stopped: true } : { status: 'running' };
    }
    if (type === 'user') return QWEN_ASIDE.has(subtype) ? undefined : { status: 'running', began: true };
    if (type !== 'assistant') return;
    const calls = parts.filter((p) => p?.functionCall).map((p) => p.functionCall), call = calls.at(-1);
    if (!call) return { status: 'idle', worded: true };
    if (calls.some((c) => /^(?:ask_user_question|wait_for_user_input)$/.test(c.name) && !answered.has(c.id))) return { status: 'waiting' };
    return { status: 'running', doing: toolStep(QWEN_TOOLS[call.name] ?? String(call.name), { ...call.args, path: call.args?.file_path ?? call.args?.absolute_path }) };
  };
});
const QWEN_TOOLS: Record<string, string> = { grep_search: 'Grep', list_directory: 'LS' };
/** The Qwen Code that had this session open. It leaves its number beside the session for others to see; not every way to start it does. */
const qwenMark = (file: string) => markIn(file.replace(/\.jsonl$/, '.runtime.json'));
const qwenGone = ({ pid, at }: Mark, born: Map<number, number>, last: number) => (Number.isInteger(pid) ? !isStill(pid as number, at, born, last) : null);
/** The latest line that says where it works and with which model. */
const qwenPlace = cached((file) => {
  let dir = '', model: string | null = null;
  for (const line of back(file, 1_000_000)) {
    if (!dir && typeof line?.cwd === 'string') dir = line.cwd;
    if (line?.type === 'assistant' && typeof line.model === 'string') { model = line.model; break; }
  }
  // (The last line can be longer than what was read.)
  if (!dir) { const first = firstLine(file)?.cwd; dir = typeof first === 'string' ? first : ''; }
  return { dir, model };
});
const qwenChats = () => { const root = qwenRoot(); return foldersIn(root).map((dir) => join(root, dir, 'chats')); };

export const qwenRead: ReadEach = async (after) => {
  const files = qwenChats().flatMap((dir) => inside(dir).filter((f) => f.isFile() && f.name.endsWith('.jsonl')).map((f) => ({ id: f.name.slice(0, -6), file: join(dir, f.name) })))
    .flatMap(({ id, file }) => { const s = ID.test(id) ? stamp(file) : null; return s && s.at > after ? [{ id, file, at: s.at }] : []; });
  const born = await bornOf(files.map(({ file }) => qwenMark(file)));
  return each(files, ({ id, file, at }) => {
    const { dir, model } = qwenPlace(file), title = jsonIn(file.replace(/\.jsonl$/, '.title.json'))?.displayName;
    if (!isAbsolute(dir)) return null;
    return { id, dir, label: 'Qwen Code', title: String(title || 'Qwen Code session'), model,
      ...settle(qwenState(file), at, qwenGone(qwenMark(file), born, at)), startedAt: new Date(birth(file, at)).toISOString(), updatedAt: at, href: null };
  });
};
export const qwenSessions = foundBy(qwenRead);
export const qwenWords: Words = async (id, limit) => {
  const file = ID.test(id) ? qwenChats().map((dir) => join(dir, `${id}.jsonl`)).find((f) => stamp(f)) : undefined;
  return file ? lastSaid(file, limit, ({ type, subtype, timestamp, message }) => (type === 'assistant' || (type === 'user' && !subtype)
    ? { from: type === 'user' ? 'you' : 'agent', text: type === 'user' ? yours(textOf(message?.parts)) : textOf(message?.parts), at: moment(timestamp) } : undefined)) : [];
};

// ---------- Kimi Code ----------

const kimiRoot = () => join(process.env.KIMI_CODE_HOME || join(homedir(), '.kimi-code'), 'sessions');
const kimiState = stateBy(() => {
  const answered = new Set<string>();
  return ({ type, reason, target, id, kind, event }) => {
    if (type === 'turn.ended') return { status: reason === 'failed' ? 'failed' : 'idle', stopped: STOPPED.test(String(reason)) };
    if (type === 'turn.cancel') return target === 'queued' ? undefined : { status: 'idle', stopped: true };
    if (type === 'turn.prompt') return { status: 'running', began: true };
    if (type === 'interaction.resolved') { answered.add(id); return { status: 'running' }; }
    if (type === 'interaction.request') return { status: kind !== 'user_tool' && !answered.has(id) ? 'waiting' : 'running' };
    if (type !== 'context.append_loop_event') return;
    // A step begins when everything the one before it asked for is there.
    if (event?.type === 'step.begin') return { status: 'running', doing: 'Thinking it over', began: true };
    if (event?.type === 'content.part') return { status: 'running', doing: event.part?.type === 'text' ? 'Writing an answer' : 'Thinking it over' };
    if (event?.type === 'tool.call') return { status: 'running', doing: toolStep(KIMI_TOOLS[event.name] ?? String(event.name), event.args && typeof event.args === 'object' ? event.args : {}) };
    return { status: 'running' };
  };
}, true);
const KIMI_TOOLS: Record<string, string> = { FetchURL: 'WebFetch', AgentSwarm: 'Agent' };
/** The session's own file. A later build may keep it one folder deeper: Kimi Code itself looks in both places. */
const kimiMeta = (at: string) => neededIn(join(at, 'state.json')) ?? neededIn(join(at, 'session-meta', 'state.json'));
/** The programs that OpenWorld itself drives (control-more.ts). No window has those. */
export const drivenHere = new Set<number>();
/**
 * The Kimi Codes that have a session open. Each one leaves a file there with its number once its first questions are answered (whether
 * you trust the folder), and takes it away when it ends. (An earlier version has no such folder: then it is not known.)
 */
const kimiOpen = (marks: Mark[] | null, born: Map<number, number>, last: number) => marks?.filter(({ pid, at }) => !Number.isInteger(pid) || isStill(pid as number, at, born, last));
const kimiMarks = (at: string): Mark[] | null => { try { return readdirSync(join(at, 'presence')).filter((f) => f.endsWith('.json')).map((f) => markIn(join(at, 'presence', f))); } catch { return null; } };
/** The sessions that these processes have open now, as Kimi Code itself says. */
export async function kimiIn(pids: number[]): Promise<string[]> {
  const all = kimiFolders().map(({ id, at }) => ({ id, marks: (kimiMarks(at) ?? []).filter(({ pid }) => pids.includes(pid as number) && !drivenHere.has(pid as number)) })), born = await bornOf(all.flatMap(({ marks }) => marks));
  return all.filter(({ marks }) => marks.some(({ pid, at }) => isStill(pid as number, at, born))).map(({ id }) => id);
}
const kimiLog = (at: string) => join(at, 'agents', 'main', 'wire.jsonl');
const kimiFolders = () => { const root = kimiRoot(); return foldersIn(root).flatMap((dir) => foldersIn(join(root, dir)).filter((id) => ID.test(id)).map((id) => ({ id, at: join(root, dir, id) }))); };

export const kimiRead: ReadEach = async (after) => {
  const used = kimiFolders().flatMap(({ id, at }) => { const s = stamp(kimiLog(at)); return s && s.at > after ? [{ id, at, last: s.at }] : []; });
  const born = await bornOf(used.flatMap(({ at }) => kimiMarks(at) ?? []));
  return each(used, ({ id, at, last }) => {
    const s = kimiMeta(at);
    // (A session that another one started is a helper of it.)
    if (!s || !isAbsolute(s.cwd ?? '') || s.archived || s.custom?.child_session_kind === 'child') return null;
    const open = kimiOpen(kimiMarks(at), born, last), pids = (open ?? []).flatMap(({ pid }) => (Number.isInteger(pid) && !drivenHere.has(pid as number) ? [pid as number] : []));
    return { id, dir: s.cwd, label: 'Kimi Code', title: String(s.title || 'Kimi Code session'), model: kimiModel(kimiLog(at)),
      ...settle(kimiState(kimiLog(at)), last, open ? !open.length : null), startedAt: moment(s.createdAt) ?? new Date(last).toISOString(), updatedAt: last, href: null, ...(pids.length ? { pid: pids[0], pids } : {}) };
  });
};
/** The model of its last turn. It is only written down when one ends. */
const kimiModel = cached((file): string | null => { for (const line of back(file, 1_000_000)) if (typeof line?.replyModel?.model === 'string') return line.replyModel.model; return null; });
export const kimiSessions = foundBy(kimiRead);
export const kimiWords: Words = async (id, limit) => {
  const found = ID.test(id) ? kimiFolders().find((s) => s.id === id) : undefined;
  return found ? lastSaid(kimiLog(found.at), limit, ({ type, time, message, event }) => {
    if (type === 'context.append_message' && message?.role === 'user' && (message.origin?.kind ?? 'user') === 'user') return { from: 'you', text: yours(textOf(message.content)), at: moment(time) };
    if (type === 'context.append_loop_event' && event?.type === 'content.part' && event.part?.type === 'text') return { from: 'agent', text: String(event.part.text ?? '').trim(), at: moment(time) };
  }) : [];
};

// ---------- Kiro ----------

/** Kiro's own folder. KIRO_HOME is the folder itself, and one that is no full path is not used (as in Kiro). The command's earlier engine (sessions/cli) keeps them another way, which is not read. */
const kiroRoot = () => { const own = process.env.KIRO_HOME?.trim() ?? ''; return join(isAbsolute(own) ? own : join(homedir(), '.kiro'), 'sessions'); };
const KIRO_TOOLS: Record<string, string> = { execute_bash: 'Bash', execute_pwsh: 'Bash', run_command: 'Bash', read_files: 'Read', read_code: 'Read', read_multiple_files: 'Read',
  fs_write: 'Write', fs_append: 'Write', str_replace: 'Edit', edit_code: 'Edit', file_search: 'Glob', grep_search: 'Grep', list_directory: 'LS', invoke_sub_agent: 'Agent', delegate: 'Agent', remote_web_search: 'WebSearch' };
/** Its tools have a name in two ways of writing: readFile and read_file. */
const kiroTool = (name: string) => { const plain = name.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`); return KIRO_TOOLS[plain] ?? plain; };
const kiroState = stateBy(() => {
  const answered = new Set<string>();
  return ({ payload: p }) => {
    // (What a helper of the agent does is written down here too.)
    if (!p || typeof p !== 'object' || p.subExecutionId) return;
    if (p.type === 'turn_end') return { status: /^(?:error|refusal)$/i.test(p.stopReason) ? 'failed' : 'idle', stopped: STOPPED.test(String(p.stopReason)) };
    if (p.type === 'turn_start') return { status: 'running', began: true };
    if (p.type === 'interaction_resolved') { answered.add(p.toolCallId); return { status: 'running' }; }
    if (p.type === 'pending_interaction') return { status: answered.has(p.toolCallId) ? 'running' : 'waiting' };
    if (p.type === 'tool_call') return { status: 'running', doing: toolStep(kiroTool(String(p.toolName)), { ...p.args, path: p.args?.path ?? p.filePath }) };
    if (p.type === 'assistant') return { status: 'running', doing: p.operationType === 'Reasoning' ? 'Thinking it over' : 'Writing an answer' };
    if (p.type === 'tool_result') return { status: 'running' };
  };
}, true);
const kiroFolders = () => {
  const root = kiroRoot();
  return foldersIn(root).flatMap((dir) => foldersIn(join(root, dir)).filter((id) => id.startsWith('sess_') && ID.test(id)).map((id) => ({ id, at: join(root, dir, id) })));
};

/** Its editor and its command. */
const KIRO = /\bkiro/i;
export const kiroRead: ReadEach = async (after) => {
  const used = kiroFolders().flatMap(({ id, at }) => { const file = join(at, 'messages.jsonl'), s = stamp(file); return s && s.at > after ? [{ id, at, file, last: s.at }] : []; });
  const isGone = await goneApp(KIRO, used.map(({ file, last }) => ({ state: stateOr(() => kiroState(file)), at: last })));
  return each(used, ({ id, at, file, last }) => {
    const s = neededIn(join(at, 'session.json')), dir = Array.isArray(s?.workspacePaths) ? s.workspacePaths[0] : '';
    // (A helper has a session of its own, and one that runs at Kiro's is only copied here.)
    if (typeof dir !== 'string' || !isAbsolute(dir) || s.createdReason === 'subagent' || s.executionTarget?.kind === 'cloud-sandbox') return null;
    return { id, dir, label: 'Kiro', title: String(s.title || 'Kiro session'), model: typeof s.modelId === 'string' ? s.modelId : null,
      ...settle(kiroState(file), last, isGone(last)), startedAt: moment(s.createdAt) ?? new Date(last).toISOString(), updatedAt: last, href: null };
  });
};
export const kiroSessions = foundBy(kiroRead);
export const kiroWords: Words = async (id, limit) => {
  const found = ID.test(id) ? kiroFolders().find((s) => s.id === id) : undefined;
  return found ? lastSaid(join(found.at, 'messages.jsonl'), limit, ({ timestamp, payload: p }) => {
    if (typeof p?.content !== 'string' || p.subExecutionId) return;
    const notYours = p.source === 'hook' || p._meta?.kiro?.syntheticUserMessageReason || /^\s*\[notification\//.test(p.content);
    if (p.type === 'user') return { from: 'you', text: notYours ? '' : yours(p.content.trim()), at: moment(timestamp) };
    if (p.type === 'assistant' && (p.operationType ?? 'Say') === 'Say') return { from: 'agent', text: p.content.trim(), at: moment(timestamp) };
  }) : [];
};
