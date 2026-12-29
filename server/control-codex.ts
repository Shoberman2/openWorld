// Say something in a Codex session, stop it, or begin one, only in the ways Codex has for that:
//   its shared server on this computer (`codex app-server daemon`), which terminal sessions run in since 0.180. It answers
//   on a socket in ~/.codex/app-server-control, in the protocol that `codex app-server generate-ts` writes down;
//   `codex queue`, which leaves a message for a session that another program has open: that one takes it up by itself.
// The desktop app and the editors run a server of their own that nobody else can reach, so what is open there can be written
// to and not stopped. A question that Codex asks is never answered from here.
import { existsSync, statSync } from 'node:fs';
import { connect } from 'node:net';
import { isAbsolute, join } from 'node:path';
import { WebSocket } from 'ws';
import { run } from './config.ts';
import { goesOn, together } from './control-together.ts';
import { codexHome, codexNow } from './local-sessions-codex.ts';
import type { Control, Done, Off, SeenSession } from './session-types.ts';

const yes = (say: string): Done => ({ ok: true, say }), no = (say: string): Done => ({ ok: false, say });
const WAITS = 'This session waits for an answer from you. Give it that first, where it is open.';
const GONE = 'That Codex session is not there any more.';
/** It was handed over, and no answer came: Codex may have it all the same. */
const unsure = (say: string): Done => ({ ok: false, say, unsure: true }), LOST = 'Codex has not said that it has your message. Look at the session before you send it again.';
const isLost = (e: unknown) => !!(e as { lost?: true })?.lost;
/** Goes no further when it was called off. It is asked directly before anything that Codex would do. */
const unless = (off: Off) => { const say = off(); if (say) throw Object.assign(new Error(say), { off: true }); };
// (What went wrong with the command can have your message in it, so only how it begins counts.)
const failed = (e: unknown): Done => no((e as { off?: true })?.off ? (e as Error).message : /^(?:spawn \S+ ENOENT|Could not find codex)/.test(String((e as Error)?.message)) ? 'The codex command is not on this computer.' : 'Codex did not take it. Open the session to see why.');
/** How long `codex queue` gets. */
const QUEUES = 20_000;

interface Server { ask<T = any>(method: string, params: object): Promise<T>; close(): void }

/** Codex's shared server, if it is running. (Node cannot open this kind of socket on Windows.) */
async function sharedServer(): Promise<Server | null> {
  const socket = join(codexHome(), 'app-server-control', 'app-server-control.sock');
  if (process.platform === 'win32' || !existsSync(socket)) return null;
  const ws = new WebSocket('ws://localhost/', { createConnection: () => connect(socket), perMessageDeflate: false, handshakeTimeout: 3000 });
  // The file can be left over from a server that is gone.
  if (!await new Promise<boolean>((done) => { ws.once('open', () => done(true)); ws.on('error', () => done(false)); })) return null;
  const waiting = new Map<number, (answer: { result?: any; error?: { message?: string }; lost?: true }) => void>();
  let asked = 0;
  // What Codex tells or asks by itself has a method. It is meant for whoever has the session open.
  ws.on('message', (data) => { try { const m = JSON.parse(String(data)); if (!m.method) waiting.get(m.id)?.(m); } catch { /* Not for us. */ } });
  ws.on('close', () => { for (const answer of waiting.values()) answer({ error: { message: 'Codex closed the connection' }, lost: true }); });
  const server: Server = {
    ask: (method, params) => new Promise((done, fail) => {
      if (ws.readyState !== WebSocket.OPEN) return fail(new Error('Codex closed the connection'));
      const id = ++asked, late = setTimeout(() => waiting.get(id)?.({ error: { message: 'Codex did not answer in time' }, lost: true }), 10_000);
      waiting.set(id, ({ result, error, lost }) => { clearTimeout(late); waiting.delete(id); if (error) fail(Object.assign(new Error(error.message || 'Codex said no'), { lost })); else done(result); });
      ws.send(JSON.stringify({ method, id, params }));
    }),
    close: () => ws.close(),
  };
  try {
    await server.ask('initialize', { clientInfo: { name: 'openworld', title: 'OpenWorld', version: '1' }, capabilities: { experimentalApi: true } });
    ws.send(JSON.stringify({ method: 'initialized' }));
    return server;
  } catch (e) { server.close(); throw e; }
}
/** The same, started if it is not running, as a terminal session of Codex does it. */
async function startedServer(off: Off): Promise<Server | null> {
  const there = await sharedServer();
  if (there || process.platform === 'win32') return there;
  unless(off);
  await run('codex', ['app-server', 'daemon', 'start'], { timeoutMs: 90_000 });
  return sharedServer();
}

type At = 'elsewhere' | 'free' | 'busy' | 'waits';
/** How a thread stands in that server. Asking does not open it. */
async function standsAt(server: Server, threadId: string): Promise<At> {
  const { status } = (await server.ask<{ thread: { status: { type: string; activeFlags?: string[] } } }>('thread/read', { threadId })).thread;
  return status.type === 'notLoaded' ? 'elsewhere' : status.type !== 'active' ? 'free' : status.activeFlags?.length ? 'waits' : 'busy';
}
const said = (text: string) => [{ type: 'text', text, text_elements: [] }];

/** What was handed over with an id of its caller, and the thread it went to. The same id again is the same request. */
const handed = new Map<string, string>();
const note = (once: string | undefined, threadId: string) => { if (once) handed.set(once, threadId); if (handed.size > 200) handed.delete(handed.keys().next().value!); };
const nameOf = (once: string | undefined) => (once ? `openworld-${once}` : undefined);
/**
 * Whether a thread has a message already, by the id it came with: in line, or as what one of its last turns began with. Codex
 * keeps that id and takes a second message with it all the same (0.180.0), so it is looked up here. null: it did not say.
 */
async function has(server: Server, threadId: string, name: string): Promise<boolean | null> {
  const last = <T>(method: string, limit: number) => server.ask<{ data: T[] }>(method, { threadId, limit }).then((r) => r.data, (e) => (isLost(e) ? null : []));
  // (One after the other: a message goes from the line into a turn.)
  const line = await last<{ clientUserMessageId?: string }>('thread/queue/list', 50);
  if (line?.some((one) => one.clientUserMessageId === name)) return true;
  const turns = await last<{ items?: { clientId?: string | null }[] }>('thread/turns/list', 10);
  return turns?.some((turn) => turn.items?.some((item) => item.clientId === name)) || (line && turns ? false : null);
}
/** The requests that are under way. Asked twice at the same time, both get the one answer. */
const going = together<Done & { id?: string }>();
const single = (once: string | undefined, off: Off, act: (off: Off) => Promise<Done & { id?: string }>) => (once ? going(once, off, act) : act(off));

const send = (session: SeenSession, text: string, once?: string, calledOff: Off = goesOn): Promise<Done> => single(once, calledOff, async (off) => {
  const words = text.trim(), threadId = session.id;
  if (!words) return no('There is nothing in that message.');
  let server: Server | null = null, out = false;
  /** From here on Codex may have it, whatever is heard of it. */
  const hand = (give: () => Promise<unknown>) => { unless(off); out = true; note(once, threadId); return give(); };
  try {
    const now = await codexNow(threadId);
    if (!now) return no(GONE);
    if (now.status === 'waiting') return no(WAITS);
    // One that nobody has open is opened in the shared server, as `codex resume` would.
    server = now.open ? await sharedServer() : await startedServer(off);
    const name = nameOf(once), there = server && name ? await has(server, threadId, name) : false;
    if (there) return yes('Codex has that message already.');
    if (there === null && handed.has(once!)) return unsure(LOST);
    let at: At = server ? await standsAt(server, threadId) : 'elsewhere';
    if (server && at === 'elsewhere') {
      unless(off);
      // It says no when another program has it open, and only then is it left there. (A lock file alone can be a leftover.)
      const opened = await server.ask('thread/resume', { threadId, excludeTurns: true }).then(() => true, (e: Error) => { if (/active writer|live local writer/i.test(e.message)) return false; throw e; });
      if (opened) at = await standsAt(server, threadId);
    }
    if (at === 'waits') return no(WAITS);
    const to = server;
    if (to && at === 'busy') {
      await hand(() => to.ask('thread/queue/add', { threadId, clientUserMessageId: name ?? crypto.randomUUID(), input: said(words) }));
      return yes('It is in line. Codex begins with it when it is done with what it is doing.');
    }
    if (to && at === 'free') {
      await hand(() => to.ask('turn/start', { threadId, clientUserMessageId: name, input: said(words) }));
      return yes('Codex has it and is at work.');
    }
    // After a stop Codex leaves everything in line until somebody writes in the session itself.
    if (now.stopped) return no(`Its last turn was stopped, and after that Codex takes no message from outside. Write to it in ${session.label}.`);
    // (It takes no id for a message. One that was cut off in the middle may have left it in line.)
    const began = Date.now();
    await hand(() => run('codex', ['queue', `--thread=${threadId}`, `--message=${words}`], { timeoutMs: QUEUES })).catch((e) => { throw Object.assign(e, { lost: Date.now() - began >= QUEUES }); });
    return yes(now.status === 'running' ? 'It is in line. Codex begins with it when it is done with what it is doing.' : 'It is in line. Codex begins with it within about ten seconds.');
  } catch (e) {
    if (isLost(e)) return out ? unsure(LOST) : no('Codex did not answer, so nothing was sent. Try again.');
    if (out && once) handed.delete(once);
    return failed(e);
  } finally { server?.close(); }
});

async function stop(session: SeenSession, off = goesOn): Promise<Done> {
  const threadId = session.id, there = no(`Only ${session.label} can stop this one. Stop it there.`), over = yes('Nothing was going on in it any more.');
  let server: Server | null = null;
  try {
    server = await sharedServer();
    const at = server ? await standsAt(server, threadId) : 'elsewhere';
    if (!server || at === 'elsewhere') { const now = await codexNow(threadId); return !now ? no(GONE) : /running|waiting/.test(now.status) ? there : over; }
    if (at === 'free') return over;
    const turn = (await server.ask<{ data: { id: string; status: string }[] }>('thread/turns/list', { threadId, limit: 1 })).data[0];
    if (turn?.status !== 'inProgress') return over;
    unless(off);
    await server.ask('turn/interrupt', { threadId, turnId: turn.id });
    for (let i = 0; i < 15; i++) {
      if (await standsAt(server, threadId) === 'free') {
        const line = await server.ask<{ data: unknown[] }>('thread/queue/list', { threadId, limit: 1 }).catch(() => ({ data: [] }));
        return yes(line.data.length ? 'It has stopped. What was in line there waits until somebody writes to it again.' : 'It has stopped.');
      }
      await new Promise((done) => setTimeout(done, 200));
    }
    return no('Codex was asked to stop it and has not done so yet.');
  } catch (e) { return failed(e); } finally { server?.close(); }
}

const start = (dir: string, text: string, once?: string, calledOff: Off = goesOn): Promise<Done & { id?: string }> => single(once, calledOff, async (off) => {
  const words = text.trim();
  if (!words) return no('There is nothing in that message.');
  if (!isAbsolute(dir) || !statSync(dir, { throwIfNoEntry: false })?.isDirectory()) return no('That folder is not there.');
  const name = nameOf(once), NOT_YET = 'Codex has not said that it began. Look at your Codex sessions before you ask again.';
  let server: Server | null = null, id = once && handed.get(once);
  try {
    server = await startedServer(off);
    if (!server) return no('A Codex session cannot be started from here on this computer.');
    // Asked before: the session is there, and maybe the words too.
    const there = id && name ? await has(server, id, name) : false;
    if (there) return { ...yes('Codex began with that already.'), id };
    if (there === null) return { ...unsure(NOT_YET), id };
    // Model, sandbox and approvals are those you set for Codex. In a folder you never trusted it asks before every command.
    unless(off);
    const made = !id;
    id ??= (await server.ask<{ thread: { id: string } }>('thread/start', { cwd: dir, threadSource: 'user' })).thread.id;
    note(once, id);
    const over = off();
    if (over) {
      // (Only one that was made just now is surely empty.)
      if (!made || !await server.ask('thread/delete', { threadId: id }).then(() => true, () => false)) return no(`${over} A new session without a message in it was left in Codex.`);
      if (once) handed.delete(once);
      return no(over);
    }
    await server.ask('turn/start', { threadId: id, clientUserMessageId: name, input: said(words) });
    return { ...yes('A new Codex session is at work in that folder.'), id };
  } catch (e) {
    // (Without an id there is no session yet that could be at work.)
    if (isLost(e)) return id ? { ...unsure(NOT_YET), id } : no('Codex did not answer, so nothing was begun. Try again.');
    if (once && !(e as { off?: true })?.off) handed.delete(once);
    return failed(e);
  } finally { server?.close(); }
});

export const codexControl: Control = { send, stop, start };
