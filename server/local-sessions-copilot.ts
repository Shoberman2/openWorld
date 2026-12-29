// GitHub Copilot's sessions on this computer, from the files its two apps keep. Only read.
//   ~/.copilot/session-state/<id>/     the Copilot CLI, in a terminal or run by VS Code: workspace.yaml (its folder and name),
//                                      events.jsonl (what happened, by the schema that comes with it: 1.0.129) and
//                                      inuse.<pid>.lock while a process has it open
//   <VS Code>/User/workspaceStorage/<workspace>/chatSessions/<id>.jsonl    the chats and agents of Copilot in VS Code: the
//                                      whole chat, then a line for every change (objectMutationLog.ts, 1.111 to 1.151)
// Sessions of Claude and Codex that VS Code shows are not in here. They are in ~/.claude and ~/.codex, like all others of theirs.
import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { toolStep } from '../shared/steps.ts';
import { bornAt, isStill, runs } from './agent-processes.ts';
import { readStore, sqliteHere } from './app-stores.ts';
import { cached, endsWhole, linesBack, READ } from './last-lines.ts';
import { SILENT, type Reader, type Said, type SeenSession, type Words } from './session-types.ts';

const ID = /^[\w-]{8,64}$/;
const missing = (e: unknown) => ['ENOENT', 'ENOTDIR'].includes((e as NodeJS.ErrnoException).code ?? '');
/** What is in a folder. One that is there and cannot be read is not an empty one. */
const listOrFail = (dir: string) => { try { return readdirSync(dir); } catch (e) { if (missing(e)) return []; throw e; } };
const touched = (file: string) => { try { return statSync(file).mtimeMs; } catch (e) { if (missing(e)) return 0; throw e; } };
const parse = (line: string) => { try { return JSON.parse(line); } catch { return null; } };
const iso = (...times: unknown[]) => new Date(times.map((at) => (typeof at === 'number' ? at : Date.parse(String(at)))).find((at) => at > 0 && at < 8e15) ?? 0).toISOString();

/** Every one that can be read. One broken session does not hide the others, but when none can be read, that is not "none". */
function readEach<F, T>(from: F[], read: (one: F) => T[]): T[] {
  let failed: unknown;
  const found = from.flatMap((one) => { try { return read(one); } catch (e) { if (!missing(e)) failed ??= e; return []; } });
  if (failed && !found.length) throw failed;
  return found;
}

// ---------- the Copilot CLI ----------

const cliStore = () => join(process.env.COPILOT_HOME || join(homedir(), '.copilot'), 'session-state');

/** The values at the top of a small YAML file, as text: plain, in quotes, or over several lines. */
export function yamlValues(text: string): Record<string, string> {
  const of: Record<string, string> = {};
  for (const [, key, first, more] of text.matchAll(/^(\w+):[ \t]*(.*)((?:\r?\n(?:[ \t]+.*|(?=\r?\n)))*)/gm)) {
    const lines = [/^[|>][+-]?\d?$/.test(first.trim()) ? '' : first, ...more.split('\n')].map((line) => line.trim()), value = lines.filter(Boolean).join(' ');
    of[key] = /^'.*'$/.test(value) ? value.slice(1, -1).replaceAll("''", "'") : /^".*"$/.test(value) ? String(parse(value) ?? value.slice(1, -1)) : value;
  }
  return of;
}
const workspaceIn = cached((file) => yamlValues(readFileSync(file, 'utf8')));
const holdersIn = cached((dir) => listOrFail(dir).flatMap((f) => { const pid = /^inuse\.([1-9]\d*)\.lock$/.exec(f)?.[1]; return pid ? [Number(pid)] : []; }));
/** Whether one of those still has it open. (One that crashed leaves its file behind, and its number can be another program's since.) `last`: when the session was last written. */
const isOpen = (at: string, last: number) => holdersIn(at).some((pid) => holds(at, pid, last));
const holds = (at: string, pid: number, last?: number) => isStill(pid, touched(join(at, `inuse.${pid}.lock`)), undefined, last);
/** The sessions that these processes have open now, as their locks say. */
export async function copilotIn(pids: number[]): Promise<string[]> {
  await bornAt(pids.filter(runs));
  return listOrFail(cliStore()).filter((id) => ID.test(id) && holdersIn(join(cliStore(), id)).some((pid) => pids.includes(pid) && holds(join(cliStore(), id), pid)));
}
/** One that goes on from another by itself, after that one was closed: a helper, which nobody opened. */
const isHelper = cached((file) => {
  const fd = openSync(file, READ), head = Buffer.alloc(16_384);
  try { return /^[^\n]*"detachedFromSpawningParentSessionId":"/.test(head.toString('utf8', 0, readSync(fd, head, 0, head.length, 0))); } finally { closeSync(fd); }
});

/** What Copilot calls its tools, where shared/steps.ts knows them by another name. */
const TOOLS: Record<string, string> = { create: 'write', report_intent: 'update_plan', update_todo: 'update_plan', read_agent: 'agent', write_agent: 'agent', list_agents: 'agent' };
function copilotStep(tool: unknown, input: unknown): string {
  const name = String(tool), given = input && typeof input === 'object' ? input as Record<string, unknown> : {};
  // (Its "command" is what to do with the file, not one for a terminal.)
  if (name === 'str_replace_editor') return toolStep(given.command === 'view' ? 'view' : 'edit', { path: given.path });
  return toolStep(/^(?:read|write|stop|list)_(?:bash|powershell)$/.test(name) ? 'bash' : TOOLS[name] ?? name, given);
}

/** The tools that are a question to you. (The question itself is not written down, only that its tool began.) */
const QUESTIONS = new Set(['ask_user', 'exit_plan_mode']);
const TELLING = new Set(['session.start', 'session.resume', 'session.shutdown', 'session.error', 'abort', 'user.message', 'assistant.turn_start', 'assistant.message', 'assistant.turn_end',
  'tool.execution_start', 'tool.execution_complete', 'permission.requested', 'permission.completed']);
/** Whether a message is one that you typed, and not one that a skill, another agent or Copilot itself put in. */
const isYours = (of: any) => String(of.source ?? 'user').toLowerCase() === 'user' && !of.agentAuthored && !of.isAutopilotContinuation;
/** The kind of an event comes first in its line, so most lines need no more reading than that. */
const eventIn = (line: string, wanted: Set<string>) => { const kind = /^\{"type":"([\w.]+)"/.exec(line)?.[1]; return !line || (kind && !wanted.has(kind)) ? null : parse(line); };

/** `told`: something in there says how it stands, or that nothing was asked yet, and everything was read that can say something else. `stopped`: it was ended in the middle, by you or because it was closed. `guess`: that it goes on is only taken from how much there is. */
interface Stand { going: boolean; asks: boolean; failed: boolean; told: boolean; stopped: boolean; guess?: true; doing?: string; model: string | null }
/**
 * How the last turn stands, from the end back to the last thing the agent said or was asked. One thing you ask takes as many
 * turns as the agent has steps: a turn that ended goes on in the next one when it had a tool to call. What a helper did
 * has its `agentId`: it is no step of this session, but when it needs your permission, the session waits for you. Helpers go on
 * by themselves, so what they ask can be older than the last thing the agent said, whose own turn can be over. That is looked for back to
 * the last thing you said, or to where the session was closed, opened or stopped: nobody can answer what was asked before that.
 * Where that is further back than is read, it is not known what is open (`told`).
 */
const standIn = cached((file): Stand => {
  const stand: Stand = { going: false, asks: false, failed: false, told: false, stopped: false, model: null }, answered = new Set<unknown>();
  let over = false, closed = false, ended = false, later = false, known = false, whole = false, left = 4_000_000;
  for (const line of linesBack(file, 0, true)) {
    if ((left -= line.length) < 0) { if (!known) { stand.going = !over && !ended; stand.guess = true; } break; }
    // (What a tool gave back can be long. Its number comes first.)
    const done = /^\{"type":"tool\.execution_complete","data":\{[^{}]{0,200}?"toolCallId":"([^"]+)"/.exec(line)?.[1];
    if (done && known) { answered.add(done); continue; }
    const event = eventIn(line, TELLING), of = event?.data ?? {}, kind = event?.type;
    if (kind === 'permission.completed') answered.add(of.requestId);
    if (kind === 'tool.execution_complete') answered.add(of.toolCallId);
    if (!closed && kind === 'permission.requested' && !of.resolvedByHook && !answered.has(of.requestId)) stand.asks = true;
    if (!closed && kind === 'tool.execution_start' && QUESTIONS.has(of.toolName) && !answered.has(of.toolCallId)) stand.asks = true;
    if (!event || event.agentId) continue;
    const reset = /^(?:session\.(?:start|resume|shutdown)|abort)$/.test(kind);
    const begins = reset || (kind === 'user.message' && isYours(of));
    whole ||= begins;
    if (known) { if (begins || stand.asks) break; continue; }
    stand.model ??= typeof of.model === 'string' ? of.model : null;
    // Closed, or opened again: what was going on before that is over.
    if (reset) { over = closed = true; stand.failed ||= of.shutdownType === 'error'; stand.stopped ||= kind === 'abort'; }
    if (kind === 'session.error' && !later) over = stand.failed = true;
    if (kind === 'assistant.turn_end') ended = true;
    if (kind.startsWith('tool.')) later = true;
    if (kind === 'tool.execution_start') stand.doing ??= copilotStep(of.toolName, of.arguments);
    if (kind === 'assistant.message') {
      const call = of.toolRequests?.at?.(-1);
      stand.doing ??= call ? copilotStep(call.name, call.arguments) : 'Writing an answer';
      stand.going = !over && (!ended || !!call); stand.stopped ||= over && !stand.failed && (!ended || !!call); known = stand.told = true;
    }
    if (kind === 'assistant.turn_start' || kind === 'user.message') { stand.doing ??= 'Thinking it over'; stand.going = !over && !ended; stand.stopped ||= over && !stand.failed && !ended; known = stand.told = true; }
    // (After an end like that nothing is open any more. And with an open question it is known how it stands.)
    if (known && (begins || closed || stand.asks)) break;
  }
  stand.told = (stand.told || over) && whole;
  return stand;
});

/** One session of the CLI as it is now. null: it is not there, or nothing says where it works. */
export function copilotNow(id: string): { open: boolean; editor: boolean; events: string; seen: SeenSession } | null {
  const at = join(cliStore(), id), events = join(at, 'events.jsonl');
  if (!ID.test(id)) return null;
  const holders = holdersIn(at), written = touched(events), about = join(at, 'workspace.yaml'), named = touched(about);
  if (!named) return null;
  const { cwd = '', name, created_at, client_name, last_client_name = client_name } = workspaceIn(about);
  if (!isAbsolute(cwd) || (written && isHelper(events))) return null;
  const stand: Stand = written ? standIn(events) : { going: false, asks: false, failed: false, told: true, stopped: false, model: null }, updatedAt = written || named, open = isOpen(at, updatedAt);
  // The process that had it open was killed: its lock is still there, and its turn never ended. Without any lock (a version that has none), what counts is when it last wrote.
  const here = open || (!holders.length && updatedAt > Date.now() - SILENT), going = stand.going && here;
  const status = stand.asks && here ? 'waiting' as const : going && updatedAt > Date.now() - SILENT ? 'running' as const : stand.failed ? 'failed' as const : 'idle' as const;
  const editor = last_client_name === 'vscode', lost = status === 'idle' && (stand.going || stand.asks), cut = (lost && !stand.guess) || (status === 'idle' && stand.stopped), unended = lost || (status === 'idle' && (!stand.told || !endsWhole(events)));
  return { open, editor, events, seen: { id, dir: cwd, label: editor ? 'Copilot' : 'Copilot CLI', title: name || 'Copilot session', model: stand.model, status, ...(unended ? { unended } : {}), ...(cut ? { cut } : {}), doing: status === 'running' ? stand.doing : undefined,
    startedAt: iso(created_at, named), updatedAt, href: editor ? cliLink(id, cwd) : null } };
}
async function cliSessions(after: number): Promise<SeenSession[]> {
  const ids = listOrFail(cliStore()).filter((id) => ID.test(id));
  await bornAt(ids.flatMap((id) => { try { return holdersIn(join(cliStore(), id)).filter(runs); } catch { return []; /* It is told of below. */ } }));
  return readEach(ids, (id) => {
    const at = join(cliStore(), id), written = touched(join(at, 'events.jsonl'));
    if (written <= after && !isOpen(at, written)) return [];
    const now = copilotNow(id);
    return now ? [now.seen] : [];
  });
}

// ---------- Copilot in VS Code ----------

/** The VS Codes that differ only by name: the folder of each, and what its own links start with (nameShort and urlProtocol in its product.json). */
const EDITORS = [['Code', 'vscode'], ['Code - Insiders', 'vscode-insiders'], ['VSCodium', 'vscodium'], ['VSCodium - Insiders', 'vscodium-insiders']];
const appData = () => process.env.VSCODE_APPDATA || (process.platform === 'darwin' ? join(homedir(), 'Library', 'Application Support') : process.platform === 'win32' ? process.env.APPDATA || join(homedir(), 'AppData', 'Roaming')
  : process.env.XDG_CONFIG_HOME || join(homedir(), '.config'));

/**
 * Opens one session in the window of its folder, which VS Code opens first (after asking you, unless you told it not to):
 * handleProtocolUrl in its app.ts takes the "session" out of a link to a folder and hands it to that window. 1.111 and up.
 */
const editorLink = (scheme: string, folder: string, session: string) => `${scheme}://file${pathToFileURL(folder).pathname}?session=${encodeURIComponent(session)}`;
/**
 * A session of the CLI that VS Code ran. Its agent host keeps something of each of its own, and those have an address of their
 * own. The others are of its Copilot extension, which has no address for them from 1.150 on: where there is an agent host, it is
 * not known whether theirs still works, so there is no link. Nor is there one with two VS Codes: a session does not say which.
 */
function cliLink(id: string, dir: string): string | null {
  const [one, two] = EDITORS.filter(([name]) => existsSync(join(appData(), name, 'User'))), hosted = one && join(appData(), one[0], 'agentSessionData');
  if (!one || two) return null;
  return existsSync(join(hosted, id, 'session.db')) ? editorLink(one[1], dir, `agent-host-copilotcli:/${id}`) : existsSync(hosted) ? null : editorLink(one[1], dir, `copilotcli:/${id}`);
}

/** What a workspace is of: a folder, or a file that names several. null when it does not say, or is on another computer. */
const placeIn = cached((file): string | null => { const { folder, workspace } = existsSync(file) ? parse(readFileSync(file, 'utf8')) ?? {} : {}; return localPath(folder ?? workspace); });
const localPath = (uri: unknown) => { try { return typeof uri === 'string' && uri.startsWith('file:') ? fileURLToPath(uri) : null; } catch { return null; } };

/** ResponseModelState in VS Code: 0 at it, 1 done, 2 stopped, 3 failed, 4 waits for you. */
interface ChatEnd { state?: number; failed: boolean; stopped: boolean; at?: number; model: string | null }
/** The last thing that was asked in a chat and how it went, from the end back to the line it was added in. null: nothing was asked yet. */
const chatEnd = cached((file): ChatEnd | null => {
  const end: ChatEnd = { failed: false, stopped: false, model: null };
  let last: number | undefined, left = 8_000_000, result: any;
  const done = () => { end.failed = end.state === 3 || (end.state === 1 && !!result?.errorDetails && result.errorDetails.code !== 'canceled'); end.stopped = end.state === 2 || (end.state === 1 && result?.errorDetails?.code === 'canceled'); return end; };
  for (const line of linesBack(file, 0, true)) {
    // What a change is of comes first in its line, and nearly all are pieces of an answer.
    const of = /^\{"kind":[1-3],"k":(\[[^\]]*\])/.exec(line)?.[1];
    if ((left -= line.length) < 0) break;
    if (!line || (of && !/^\["requests"(?:,\d+,"(?:modelState|result)")?\]$/.test(of))) continue;
    const change = parse(line), [, n, field] = change?.k ?? [];
    if (!change) continue;
    if (field) {
      if ((last ??= n) !== n) continue;
      if (field === 'modelState') { end.state ??= change.v?.value; end.at ??= change.v?.completedAt; } else result ??= change.v;
      continue;
    }
    // Asked again, or the whole chat. (A chat that is kept in the older way is one line without a "kind".)
    const all = change.k ? change.v : (change.v ?? change).requests, asked = all?.at?.(-1);
    if (!asked) { if (change.kind === 2 && change.i !== 0) return done(); return last === undefined ? null : done(); }
    end.state ??= asked.modelState?.value; end.at ??= asked.modelState?.completedAt ?? asked.timestamp; end.model = typeof asked.modelId === 'string' ? asked.modelId.replace(/^.*\//, '') : null; result ??= asked.result;
    return done();
  }
  return done();
});

type Listed = Record<string, { title?: string; timing?: { created?: number }; workingDirectory?: string }>;
/** VS Code's own list of the chats of a workspace, for their titles. While it cannot be read, they have none. */
let listed: ((file: string) => Listed) | null = null;
const listedIn = (file: string): Listed => { try { return listed!(file); } catch { return {}; } };

/** The folders with chats in them. `place` is null for a window that had no folder open: no link leads back into one. */
function chatFolders(user: string): { chats: string; place: () => string | null; list?: string }[] {
  const workspaces = join(user, 'workspaceStorage');
  return [...listOrFail(workspaces).map((of) => ({ chats: join(workspaces, of, 'chatSessions'), place: () => placeIn(join(workspaces, of, 'workspace.json')), list: join(workspaces, of, 'state.vscdb') })),
    { chats: join(user, 'globalStorage', 'emptyWindowChatSessions'), place: () => null }];
}
async function editorSessions(after: number): Promise<SeenSession[]> {
  const found = new Map<string, SeenSession>();
  for (const [name, scheme] of EDITORS) {
    const home = join(appData(), name);
    // VS Code writes its process there while it is open. A chat that was at work when it closed is not any more.
    const lock = join(home, 'code.lock'), holder = (() => { try { return { pid: Number(readFileSync(lock, 'utf8')), at: statSync(lock).mtimeMs }; } catch { return null; } })();
    if (holder && runs(holder.pid)) await bornAt([holder.pid]);
    const isOpen = (last: number) => !!holder && isStill(holder.pid, holder.at, undefined, last);
    const chats = readEach(chatFolders(join(home, 'User')), (folder) => listOrFail(folder.chats).flatMap((f) => {
      const [, id, kind] = /^([\w-]{8,64})\.(jsonl?)$/.exec(f) ?? [], file = join(folder.chats, f), written = id ? touched(file) : 0;
      // (Kept in both ways, the newer one counts.)
      return written > after && !(kind === 'json' && existsSync(`${file}l`)) ? [{ id, file, written, folder }] : [];
    }));
    if (chats.length && !listed) {
      const sqlite = await sqliteHere();
      listed = sqlite ? cached((file) => readStore(sqlite, file, (db) => parse((db.prepare("SELECT CAST(value AS TEXT) AS value FROM ItemTable WHERE key = 'chat.ChatSessionStore.index'").get() as { value?: string } | undefined)?.value ?? '')?.entries ?? {})) : () => ({});
    }
    for (const session of readEach(chats, ({ id, file, written, folder }) => {
      const end = chatEnd(file);
      if (!end) return [];
      const about = folder.list ? listedIn(folder.list)[id] : undefined, place = folder.place(), several = !!place && /\.code-workspace$|[\\/]workspace\.json$/.test(place);
      const status = end.state === 4 && isOpen(written) ? 'waiting' as const : end.state === 0 && written > Date.now() - SILENT && isOpen(written) ? 'running' as const : end.failed ? 'failed' as const : 'idle' as const;
      // (1 and 2 are the words for one that is over. It was at it, or waited, when that VS Code was closed or went silent.)
      const left = status === 'idle' && (end.state === 0 || end.state === 4), cut = left || (status === 'idle' && end.stopped), unended = left || (status === 'idle' && ((end.state !== 1 && end.state !== 2) || !endsWhole(file)));
      return [{ id, dir: localPath(about?.workingDirectory) ?? (place && several ? place.startsWith(home) ? homedir() : dirname(place) : place) ?? homedir(), label: 'Copilot', title: about?.title || 'Copilot chat', model: end.model, status, ...(unended ? { unended } : {}), ...(cut ? { cut } : {}),
        startedAt: iso(about?.timing?.created, statSync(file).birthtimeMs, written), updatedAt: status === 'idle' || status === 'failed' ? Math.min(end.at ?? written, written) : written,
        href: place ? editorLink(scheme, place, `vscode-chat-session://local/${Buffer.from(id).toString('base64url')}`) : null }];
    })) {
      // A window that was given another folder takes a copy of its chats along.
      if (session.updatedAt > after && !(found.get(session.id)?.updatedAt! >= session.updatedAt)) found.set(session.id, session);
    }
  }
  return [...found.values()];
}

/** Every session of Copilot that is open now or was used since. */
export const copilotSessions: Reader = async (after) => [...await cliSessions(after), ...await editorSessions(after)];

// ---------- what was said ----------

const SAID = new Set(['user.message', 'assistant.message', 'session.journal_link']);
/** The messages of a session of the CLI. A long one begins with what it needs of its earlier file (`checkpoint`), and names that file. */
function cliWords(file: string, limit: number, files = 0): Said[] {
  const said: Said[] = [];
  let before = '';
  for (const line of linesBack(file, 0, true)) {
    if (said.length >= limit) break;
    const event = eventIn(line, SAID), of = event?.data ?? {}, you = event?.type === 'user.message';
    if (event?.type === 'session.journal_link') before = String(of.previousFile ?? '');
    if (!event || event.agentId || event.checkpoint || typeof of.content !== 'string' || !of.content.trim()) continue;
    // What a skill or another agent put in is not something you said.
    if (you && !isYours(of)) continue;
    said.unshift({ from: you ? 'you' : 'agent', text: of.content.trim(), at: event.timestamp ?? null });
  }
  const earlier = join(dirname(file), before);
  return before && basename(before) === before && said.length < limit && files < 20 && existsSync(earlier) ? [...cliWords(earlier, limit - said.length, files + 1), ...said] : said;
}

/** A whole chat of VS Code, put together from its lines the way VS Code does it. */
export function chatFrom(text: string): any {
  let chat: any;
  for (const line of text.split('\n')) {
    const change = line && parse(line);
    if (!change || change.k?.includes('__proto__')) continue;
    if (!change.k) { chat = change.v ?? change; continue; }
    const path = [...change.k], field = path.pop(), at = path.reduce((of: any, key: string | number) => of?.[key], chat);
    if (!at || typeof at !== 'object') continue;
    if (change.kind !== 2) { at[field] = change.v; continue; }
    const list = Array.isArray(at[field]) ? at[field] : at[field] = [];
    if (change.i !== undefined) list.length = Math.min(list.length, change.i);
    list.push(...change.v ?? []);
  }
  return chat;
}
/** What the agent wrote, without its thinking and the tools it used. */
const written = (part: any) => (typeof part === 'string' ? part : part?.kind === undefined ? part?.value : part.kind === 'markdownContent' ? part.content?.value : '');
function chatWords(file: string, limit: number): Said[] {
  return (chatFrom(readFileSync(file, 'utf8'))?.requests ?? []).slice(-limit).flatMap((asked: any) => {
    const answer = (Array.isArray(asked?.response) ? asked.response : []).map(written).filter((text: unknown) => typeof text === 'string').join('').trim(), at = asked?.timestamp ? iso(asked.timestamp) : null;
    const ended = asked?.modelState?.completedAt;
    return [...(asked?.message?.text ? [{ from: 'you' as const, text: String(asked.message.text), at }] : []), ...(answer ? [{ from: 'agent' as const, text: answer, at: ended ? iso(ended) : at }] : [])];
  }).slice(-limit);
}

export const copilotWords: Words = async (id, limit) => {
  if (!ID.test(id) || limit < 1) return [];
  const events = join(cliStore(), id, 'events.jsonl');
  if (existsSync(events)) return cliWords(events, limit);
  const files = EDITORS.flatMap(([name]) => chatFolders(join(appData(), name, 'User'))).flatMap(({ chats }) => [join(chats, `${id}.jsonl`), join(chats, `${id}.json`)]).map((file) => ({ file, at: touched(file) }));
  const { file, at } = files.reduce((a, b) => (b.at > a.at ? b : a), { file: '', at: 0 });
  return at ? chatWords(file, limit) : [];
};
