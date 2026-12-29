// What OpenWorld's bot can do in Local IDE and in T3 Code (the app it is made from): say something in a thread, stop what runs in
// it, begin a new one. It asks the app's own server on this computer, as the app's own window does. The app's own command gives
// a grant for that, for 15 minutes at most: it is kept in memory only, and taken back when OpenWorld stops.
// Proven with Local IDE 0.6.3 and T3 Code 0.1.6, which both speak version 2 of their protocol, as Local IDE 0.4.2 did.
import { execFile, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { WebSocket } from 'ws';
import { goesOn, together } from './control-together.ts';
import type { Control, Done, Off, SeenSession } from './session-types.ts';
import { readLocalIdeEnvironment } from './localide.ts';
import { ASKS, HOSTS, inStore, LAST_RUN, LISTED, NO_PROJECT, type Host } from './localide-words.ts';

const PROTOCOL = 2;
const COMMAND = { localide: { home: '.localide', command: 'localide', set: 'OPENWORLD_LOCALIDE_CLI' }, t3code: { home: '.t3', command: 't3', set: 'OPENWORLD_T3CODE_CLI' } };
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
const yes = (say: string): Done => ({ ok: true, say }), no = (say: string): Done => ({ ok: false, say }), unknown = (say: string): Done => ({ ok: false, say, unsure: true });

interface Grant { token: string; sessionId: string; expiresAt: string }
/** How a request went. `unsure`: it was sent, and no answer came. `off`: it was never sent, and why. */
type Answer = { how: 'done'; value: unknown } | { how: 'refused' | 'unsure' } | { how: 'off'; say: string };

/** The folder that holds everything of the app. */
const baseOf = (app: Host) => dirname(dirname(HOSTS[app].store()));
/** The app's own command with these words after it, as spawn and execFile take it. */
function command(app: Host, words: string[]) {
  const { home, command: name, set } = COMMAND[app], windows = process.platform === 'win32', file = windows ? `${name}.cmd` : name;
  const path = process.env[set] || [baseOf(app), join(homedir(), home)].map((base) => join(base, 'bin', file)).find((at) => existsSync(at)) || file;
  // OpenWorld may itself be started from a thread of one of these apps. What that says of its own app would lead this command to it.
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(?:T3CODE_|VITE_|ELECTRON_|NODE_OPTIONS$)/.test(key)));
  // (Windows runs a .cmd file only through its shell, which takes one line.)
  return windows ? { file: [path, ...words].map((word) => `"${word}"`).join(' '), words: [], options: { env, shell: true, windowsHide: true } } : { file: path, words, options: { env } };
}

/** The way to the server of one app. */
function linkTo(app: Host) {
  const { name, store } = HOSTS[app], waiting = new Map<string, (answer: Answer) => void>();
  let grant: Grant | null = null, socket: WebSocket | null = null, round = 0;
  const opening = together<WebSocket>();
  const fresh = () => !!grant && Date.parse(grant.expiresAt) > Date.now() + 10_000;

  async function address() {
    const off = new Error(`${name} is not running. Open it and ask again.`);
    let port: unknown;
    try { ({ port } = JSON.parse(readFileSync(join(dirname(store()), 'server-runtime.json'), 'utf8')) as { port?: unknown }); } catch { throw off; }
    if (!Number.isInteger(port) || Number(port) < 1 || Number(port) > 65_535) throw off;
    const server = await fetch(`http://127.0.0.1:${port}/.well-known/t3/environment`, { redirect: 'error', signal: AbortSignal.timeout(4000) })
      .then((answer) => (answer.ok ? answer.json() : null)).catch(() => null) as { environmentId?: unknown; orchestrationProtocolVersion?: unknown } | null;
    if (!server) throw off;
    // Another app can have the port that this one had before it was closed.
    if (!server.environmentId || server.environmentId !== readLocalIdeEnvironment(store())) throw off;
    if (server.orchestrationProtocolVersion !== PROTOCOL) throw new Error(`This version of ${name} works in a way that OpenWorld does not know yet, so nothing was done. Do it in ${name}.`);
    return `ws://127.0.0.1:${port}/ws?orchestrationProtocol=${PROTOCOL}`;
  }

  /** The command is the whole app starting without its window. On a busy computer it takes 15 seconds. */
  const issue = () => new Promise<Grant>((done, failed) => {
    const { file, words, options } = command(app, ['auth', 'session', 'issue', '--base-dir', baseOf(app), '--ttl', '15m', '--scope', 'orchestration:read', '--scope', 'orchestration:operate', '--label', 'OpenWorld', '--json']);
    execFile(file, words, { ...options, encoding: 'utf8', timeout: 45_000, maxBuffer: 64_000 }, (error, out) => {
      try {
        const given = JSON.parse(String(out)) as Grant;
        if (error || typeof given.token !== 'string' || typeof given.sessionId !== 'string' || !(Date.parse(given.expiresAt) > Date.now())) throw error;
        done(given);
      } catch { failed(new Error(`OpenWorld got no access to ${name}, so nothing was done. Do it in ${name}.`)); }
    });
  });
  /** In a process of its own, which goes on when OpenWorld is gone: it takes as long as `issue`, and nobody waits that long for a window to close. */
  function takeBack({ sessionId, expiresAt }: Grant) {
    if (Date.parse(expiresAt) <= Date.now()) return;
    const { file, words, options } = command(app, ['auth', 'session', 'revoke', '--base-dir', baseOf(app), sessionId]);
    spawn(file, words, { ...options, detached: true, stdio: 'ignore' }).on('error', () => { /* It ends by itself, 15 minutes after it was given. */ }).unref();
  }

  async function open(off: Off) {
    const mine = round, url = await address(), unless = () => { const say = off(); if (say) throw new Error(say); };
    unless();
    if (!fresh()) {
      const given = await issue();
      if (mine !== round) { takeBack(given); throw new Error('OpenWorld is closing, so nothing was done.'); }
      grant = given;
      // (A grant that nobody needs any more stays in memory for the next time, and ends like every other.)
      unless();
    }
    const next = new WebSocket(url, { headers: { Authorization: `Bearer ${grant!.token}` }, handshakeTimeout: 5000, maxPayload: 32_000_000 });
    next.on('message', (raw) => {
      let said: { _tag?: string; requestId?: string; exit?: { _tag?: string; value?: unknown } };
      try { said = JSON.parse(String(raw)); } catch { return; }
      if (said?._tag === 'Exit' && said.requestId) waiting.get(said.requestId)?.(said.exit?._tag === 'Success' ? { how: 'done', value: said.exit.value } : { how: 'refused' });
    });
    next.on('close', () => { if (socket === next) { socket = null; for (const answer of [...waiting.values()]) answer({ how: 'unsure' }); } });
    await new Promise<void>((done, failed) => {
      next.once('open', done);
      next.on('error', (error) => {
        // A grant that was taken back in the app's own settings is of no more use.
        if (/\b40[13]\b/.test(error.message)) grant = null;
        failed(new Error(`OpenWorld could not reach ${name}, so nothing was done. Check that it is running and ask again.`));
      });
    });
    if (mine !== round) { next.terminate(); throw new Error('OpenWorld is closing, so nothing was done.'); }
    return (socket = next);
  }

  async function connected(off: Off) {
    if (socket?.readyState === WebSocket.OPEN && !waiting.size && !fresh()) { socket.terminate(); socket = null; }
    return socket?.readyState === WebSocket.OPEN ? socket : await opening('', off, open);
  }

  return {
    /** Gets to the server, or says why not. */
    reach: (off: Off) => connected(off).then(() => null, (error: Error) => error.message),
    async call(tag: string, payload: Record<string, unknown>, off: Off): Promise<Answer> {
      let to: WebSocket;
      try { to = await connected(off); } catch (error) { return { how: 'off', say: (error as Error).message }; }
      const over = off();
      if (over) return { how: 'off', say: over };
      return new Promise((done) => {
        const id = randomUUID(), timer = setTimeout(() => answer({ how: 'unsure' }), 20_000);
        const answer = (how: Answer) => { clearTimeout(timer); waiting.delete(id); done(how); };
        waiting.set(id, answer);
        to.send(JSON.stringify({ _tag: 'Request', id, tag, payload, headers: [] }), (error) => { if (error) answer({ how: 'unsure' }); });
      });
    },
    /** Lets go of the server and gives the grant back. It is done at once, so it can be the last thing before the process ends. */
    close() {
      round++;
      socket?.terminate();
      if (grant) takeBack(grant);
      grant = null;
    },
  };
}
const links: Record<Host, ReturnType<typeof linkTo>> = { localide: linkTo('localide'), t3code: linkTo('t3code') };
/** Gives back every grant. It is called by itself when the process ends (not when it is killed: then the grant ends after its 15 minutes). */
export function closeHosts() { for (const link of Object.values(links)) link.close(); }
process.once('exit', closeHosts);

/** What a run is called while it goes on, and once it is over (it has the time of its end then, too). */
const GOES_ON = "'preparing', 'starting', 'running', 'waiting'", IS_OVER = "'completed', 'cancelled', 'interrupted', 'failed', 'rolled_back'";
/** How a thread stands now. null when it is not in the app. */
const threadNow = (app: Host, id: string) => inStore(app, (db) => {
  const row = db.prepare(`
    SELECT CASE WHEN r.completed_at IS NULL AND r.status IN (${GOES_ON}) THEN r.run_id END AS live, r.ordinal AS place, ${ASKS} AS asks,
      (SELECT count(*) FROM orchestration_v2_projection_runs q WHERE q.thread_id = t.thread_id AND q.status = 'queued' AND q.completed_at IS NULL) AS queued,
      (SELECT e.run_id FROM orchestration_v2_projection_runs e WHERE e.thread_id = t.thread_id AND e.completed_at IS NOT NULL ORDER BY e.completed_at DESC, e.ordinal DESC LIMIT 1) AS over
    FROM orchestration_v2_projection_threads t LEFT JOIN orchestration_v2_projection_runs r ON r.run_id = ${LAST_RUN}
    WHERE t.thread_id = ? AND t.archived_at IS NULL AND t.deleted_at IS NULL`).get(id) as { live: string | null; place: number | null; asks: string | null; queued: number; over: string | null } | undefined;
  return row ? { ...row, asks: row.asks && (/^(?:user_input|mcp-elicitation)$/.test(row.asks) ? 'answer' : 'approval') } : null;
});
type Now = NonNullable<Awaited<ReturnType<typeof threadNow>>>;
/** Whether a turn has ended: it says so itself, or one that came after it is going on. A turn that is not there, or whose thread is not, says nothing. */
const hasEnded = (app: Host, thread: string, { live, place }: Now) => inStore(app, (db) => !!db.prepare(`SELECT 1 FROM orchestration_v2_projection_runs WHERE thread_id = ?1
  AND ((run_id = ?2 AND (completed_at IS NOT NULL OR status IN (${IS_OVER}))) OR (ordinal > ?3 AND completed_at IS NULL AND status IN (${GOES_ON})))`).get(thread, live, place));
/** Whether the app has written down that the agent did not answer when it was told to stop this turn. (Local IDE 0.6.3 never does.) */
const unanswered = (app: Host, thread: string, run: string) => inStore(app, (db) => !!db.prepare(`SELECT 1 FROM orchestration_v2_projection_turn_items
  WHERE thread_id = ? AND run_id = ? AND type = 'run_interrupt_request' AND json_extract(payload_json, '$.unresponsiveAt') IS NOT NULL`).get(thread, run));
/** How long a turn gets to end after it was told to. */
const ENDS = 13_000;
/** Whether the app has this message, and what became of it ("over": the turn that had it has ended). null when it does not have it. */
const landed = (app: Host, message: string) => inStore(app, (db) => {
  const row = db.prepare(`SELECT r.status, r.completed_at IS NOT NULL OR r.status IN (${IS_OVER}) AS over, json_extract(r.payload_json, '$.userMessageId') AS first FROM orchestration_v2_projection_messages m
    LEFT JOIN orchestration_v2_projection_runs r ON r.run_id = m.run_id WHERE m.message_id = ?`).get(message) as { status: string | null; over: number | null; first: string | null } | undefined;
  return row ? (row.over ? 'over' : row.status === 'queued' ? 'in line' : row.first && row.first !== message ? 'joined' : 'begins') : null;
});

/** The project of the app that has exactly this folder, as its root or as a worktree of it, and how the app is told to work there. A folder inside a project is not it: the thread would work in the whole project. */
const placeOf = (app: Host, dir: string) => inStore(app, (db) => {
  const real = (path: string) => { try { return realpathSync(path); } catch { return path; } }, folder = real(dir);
  // A folder that a thread of the app works in, next to the project it belongs to. (In Local IDE every thread without a project has one.)
  const own = db.prepare(`SELECT t.project_id AS project, json_extract(t.payload_json, '$.worktreePath') AS path FROM orchestration_v2_projection_threads t JOIN projection_projects p ON p.project_id = t.project_id
    WHERE json_extract(t.payload_json, '$.worktreePath') IN (?, ?) AND ${LISTED} AND p.deleted_at IS NULL ORDER BY t.updated_at DESC LIMIT 1`).get(dir, folder) as { project: string; path: string } | undefined;
  const project = own?.project ?? (db.prepare('SELECT project_id AS id, workspace_root AS root FROM projection_projects WHERE deleted_at IS NULL AND title <> ?').all(NO_PROJECT) as { id: string; root: string }[])
    .find(({ root }) => root && real(root) === folder)?.id;
  if (!project) return null;
  // The model as you had it there last, with its effort and the like. A helper's was not your choice.
  const { model } = db.prepare(`SELECT coalesce(
    (SELECT json_extract(r.payload_json, '$.modelSelection') FROM orchestration_v2_projection_runs r JOIN orchestration_v2_projection_threads t ON t.thread_id = r.thread_id
      WHERE t.project_id = ?1 AND ${LISTED.replace('t.archived_at IS NULL AND ', '')} AND json_extract(r.payload_json, '$.modelSelection.model') IS NOT NULL ORDER BY r.requested_at DESC LIMIT 1),
    (SELECT json_extract(t.payload_json, '$.modelSelection') FROM orchestration_v2_projection_threads t WHERE t.project_id = ?1 AND ${LISTED} ORDER BY t.updated_at DESC LIMIT 1),
    (SELECT default_model_selection_json FROM projection_projects WHERE project_id = ?1)) AS model`).get(project) as { model: string | null };
  return { project, model: model && JSON.parse(model) as object, work: own ? { type: 'existing_worktree', worktreePath: own.path } : { type: 'root' } };
});

/** The thread that began with this message, if the app has it. */
const begunWith = (app: Host, message: string) => inStore(app, (db) => (db.prepare('SELECT thread_id AS id FROM orchestration_v2_projection_messages WHERE message_id = ?').get(message) as { id: string } | undefined)?.id);

/** What was sent and never answered, with the name it was sent under and when. Asked again, it goes under the same name, and the app takes it once. */
const unsure = new Map<string, { name: string; at: number }>();
/** For so long the same words in the same project are the start that got no answer. After that they are a new one. */
const SAME_START = 10 * 60_000;
/** The threads that are being started. T3 Code takes a start once, but refuses the same one while it is still at it. */
const starting = together<Done & { id?: string }>();
const remember = (key: string, name: string) => { unsure.set(key, { name, at: Date.now() }); if (unsure.size > 50) unsure.delete(unsure.keys().next().value!); };
const hash = (...parts: (string | null)[]) => createHash('sha256').update(JSON.stringify(parts)).digest('hex');

/** What the bot can do in this app. Every answer is a sentence for you. */
export function hostControl(app: Host): Control {
  const { name } = HOSTS[app], { call, reach } = links[app];
  const cannotRead = `OpenWorld could not read ${name}'s threads just now, so nothing was done. Try again.`;
  const safely = <A extends unknown[], T extends Done>(act: (...args: A) => Promise<T | Done>) => (...args: A): Promise<T | Done> => act(...args).catch(() => no(cannotRead));
  /** The thread as it stands when the app can be told something, or why it cannot. Getting there can take 15 seconds, and meanwhile it may have begun to wait for you. */
  const meet = async (id: string, wrong: (now: Now) => string | false, off: Off): Promise<Now | string> => {
    const look = async () => { const now = await threadNow(app, id); return now ? wrong(now) || now : `That thread is not in ${name} any more.`; };
    const first = await look();
    return typeof first === 'string' ? first : off() || (await reach(off) ?? await look());
  };
  return {
    send: safely<[SeenSession, string, string?, Off?], Done>(async ({ id }, text, once, off = goesOn) => {
      const words = text.trim();
      if (!words) return no('There is nothing to send.');
      const now = await meet(id, ({ asks }) => !!asks && `That thread waits for your ${asks} in ${name}, so nothing was sent. Give it there first.`, off);
      if (typeof now === 'string') return no(now);
      // The same words are the same message until a turn has ended in the thread. After that, "Continue" is said once more. (A request with an id of its own is the same one for ever.)
      // One that got no answer keeps its name until the turn that has it is over. (Not until any turn is: it can wait in line behind that one, and would be said twice.)
      const key = hash(app, id, words), kept = unsure.get(key)?.name, before = kept && await landed(app, kept) !== 'over' ? kept : undefined, message = before ?? `openworld-${once ? hash('once', id, once) : hash(id, words, now.over)}`;
      if (await landed(app, message)) { unsure.delete(key); return yes(`${name} has that message already.`); }
      remember(key, message);
      // As the app's own window sends it. "auto": a turn that can take a message while it runs gets it, else it waits in line.
      const answer = await call('orchestration.dispatchCommand', { type: 'message.dispatch', commandId: message, messageId: message, threadId: id, text: words, attachments: [],
        createdBy: 'user', creationSource: 'web', deliveryIntent: 'auto', dispatchMode: { type: 'start_immediately' } }, off);
      if (answer.how === 'off') { if (!before) unsure.delete(key); return no(answer.say); }
      if (answer.how === 'refused') { unsure.delete(key); return no(`${name} did not take the message. Open the thread there to see why.`); }
      const became = await landed(app, message).catch(() => null);
      if (answer.how === 'unsure' && !became) return unknown(`${name} did not say whether it has the message. Look in the thread before you send it again.`);
      unsure.delete(key);
      return yes(became === 'in line' ? `${name} has your message. It waits in line until the turn that is running ends.` : became === 'joined' ? `${name} gave your message to the turn that is running.`
        : became ? `${name} has your message, and the agent starts on it.` : `${name} has your message.`);
    }),
    stop: safely<[SeenSession, Off?], Done>(async ({ id }, off = goesOn) => {
      const now = await meet(id, ({ live, queued }) => !live && `Nothing is running in that thread.${queued ? ` What waits in line there can be taken out in ${name}.` : ''}`, off);
      if (typeof now === 'string') return no(now);
      // Local IDE has a word for "only this turn, not its helpers and not the line behind it". T3 Code does just that when its own Stop's word (holdQueue) is left out.
      const answer = await call('orchestration.dispatchCommand', { type: 'run.interrupt', commandId: randomUUID(), threadId: id, runId: now.live, ...(app === 'localide' ? { keepHelpers: true } : {}) }, off);
      if (answer.how === 'off') return no(answer.say);
      // Both give the agent ten seconds to answer. Then Local IDE ends the turn itself, and T3 Code writes down that there was no answer: its own Stop goes no further
      // either, and its Force stop, which ends the agent's processes, is for you to press.
      for (const until = Date.now() + (answer.how === 'refused' ? 0 : ENDS); ;) {
        if (await hasEnded(app, id, now).catch(() => false)) return yes(now.queued ? 'It is stopped. The next message in line goes on.' : 'It is stopped.');
        if (await unanswered(app, id, now.live!).catch(() => false)) return no(`${name} told the agent to stop, and the agent does not answer. Open the thread in ${name} and press Force stop.`);
        if (Date.now() > until) break;
        await pause(200);
      }
      return answer.how === 'refused' ? no(`${name} did not stop it. Open the thread there to see why.`) : unknown(`${name} was told to stop it and has not said that it ended. Look at the thread there.`);
    }),
    start: safely<[string, string, string?, Off?], Done & { id?: string }>(async (dir, text, once, calledOff = goesOn) => {
      const words = text.trim(), place = existsSync(dir) ? await placeOf(app, dir) : null;
      if (!words) return no('There is nothing to begin with.');
      if (!place) return no(existsSync(dir) ? `${name} has no project for that folder yet. Choose Add project in ${name}, pick that folder, and ask again.` : 'That folder is not on this computer.');
      if (!place.model) return no(`No model was used in that project yet. Begin the first thread in ${name} yourself, and pick one there.`);
      const key = hash(app, 'start', place.project, JSON.stringify(place.work), words);
      return starting(key, calledOff, async (off) => {
        const kept = unsure.get(key), before = kept && kept.at > Date.now() - SAME_START ? kept.name : undefined, message = before ?? `openworld-${once ? hash('once', 'start', once) : randomUUID()}`, began = once ? await begunWith(app, message) : null;
        if (began) { unsure.delete(key); return { ...yes(`${name} began a thread on that already.`), id: began }; }
        remember(key, message);
        const answer = await call('orchestration.launchThread', { commandId: message, creationSource: 'web', projectId: place.project, title: words.split('\n')[0].trim().slice(0, 90), modelSelection: place.model,
          // Its normal mode, which asks before it changes anything. Left out of a thread, T3 Code gives full access.
          runtimeMode: 'approval-required', interactionMode: 'default', workspaceStrategy: place.work, initialMessage: { messageId: message, text: words, attachments: [] } }, off);
        if (answer.how === 'off') { if (!before) unsure.delete(key); return no(answer.say); }
        const id = await begunWith(app, message).catch(() => null)
          ?? (answer.how === 'done' ? (answer.value as { threadId?: string } | null)?.threadId : null);
        if (!id && (answer.how === 'unsure' || before)) return unknown(`${name} did not say whether it began. Look there before you ask again.`);
        unsure.delete(key);
        return id ? { ...yes(`${name} began a new thread on it. It asks you there before it changes anything.`), id } : no(`${name} did not begin it. Try it there to see why.`);
      });
    }),
  };
}
