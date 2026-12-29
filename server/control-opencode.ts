// What can be done with OpenCode's sessions from here: say something in one, stop its turn, begin a new one. All of it goes
// through the background server that OpenCode's terminal and its desktop app share, by its own command (`opencode api`), so
// a message arrives in the session as it is open there, and OpenWorld never sees that server's password. (`opencode run
// --session` would do it too, but it says no to every permission the session asks for meanwhile.) That takes OpenCode 2.
import { createHash } from 'node:crypto';
import { statSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { goesOn } from './control-together.ts';
import { api, leftOpen, opencode, opencodeSessions, serverAt, tellOnly, treeAtWork } from './local-sessions-opencode.ts';
import { DAY, SILENT, type Control, type Done, type SeenSession } from './session-types.ts';

const ID = /^ses_\w{8,60}$/;
/** A request goes along with the command, and Windows takes no longer one. */
const LONGEST = 30_000;
/** A server that has to start first takes a while. */
const STARTS = 45_000;
const no = (say: string): Done => ({ ok: false, say });
const OWN = 'This session runs in an OpenCode of its own, which cannot be reached from here.';
/** What came back, when OpenCode said no. Nothing else of an error is told: it can have the whole request in it. */
const refusal = (e: unknown) => /^HTTP (\d{3})\b/m.exec(e instanceof Error ? e.message : '')?.[1];

/** Whether its server can be asked: null when it can, else why not. It runs already (`up`), or the next request starts it, as every command of OpenCode does. `mine`: the session it is for. */
async function reach(mine = ''): Promise<{ up: boolean; why: Done | null }> {
  if (await serverAt().catch(() => null)) return { up: true, why: null };
  const version = await opencode(['--version']).catch(() => null), major = Number(/(\d+)\.\d+\.\d+/.exec(version ?? '')?.[1] ?? 0);
  const cannot = (say: string) => ({ up: false, why: no(say) });
  if (version === null) return cannot('OpenCode does not answer on this computer. Check that the command opencode works in a terminal.');
  if (major < 2) return cannot('This version of OpenCode can only be used in its own window. From version 2 it works from here too.');
  // Without it every command has a server of its own that ends with it, and a turn would be cut off at once.
  if ((await opencode(['service', 'get', 'disabled']).catch(() => '')).trim() === 'true') {
    return cannot('The background server of OpenCode is turned off, and nothing can be sent without it. To turn it on, type: opencode service unset disabled');
  }
  const others = (await leftOpen()).filter((id) => id !== mine).length;
  if (others) {
    return cannot(`OpenCode is not running, and as soon as it starts it goes on with ${others === 1 ? 'another session that was' : `${others} other sessions that were`} in the middle of something. Open OpenCode yourself first, then try again.`);
  }
  return { up: false, why: null };
}

/** Whether any of these asks for a permission or an answer. */
async function asks(ids: string[]): Promise<boolean> {
  for (const id of ids) if ((await Promise.all(['permission', 'form'].map((what) => api('get', `/api/session/${id}/${what}`)))).some((r) => r.data.length)) return true;
  return false;
}
/** An id for a session or a message of a request. OpenCode takes one of each with the same id, so asked again it is not done twice (2.6.7: "retries are safe"). */
const named = (kind: 'ses' | 'msg', ...of: string[]) => ({ id: `${kind}_${createHash('sha256').update(JSON.stringify(['openworld', ...of])).digest('hex').slice(0, 32)}` });
const tooLong = (text: string) => JSON.stringify({ text }).length > LONGEST;
/** Hands the message over. It is taken when this comes back, and the answer comes later. */
async function say(id: string, text: string, once?: string): Promise<Done | null> {
  try { await api('post', `/api/session/${id}/prompt`, { ...(once ? named('msg', id, once) : {}), text }, STARTS); return null; }
  catch (e) {
    const code = refusal(e);
    return code ? no(`OpenCode did not take the message (it answered ${code}).`) : { ...no('OpenCode did not answer, so the message may or may not have arrived. Look in OpenCode before you send it again.'), unsure: true };
  }
}

async function send(session: SeenSession, text: string, once?: string, off = goesOn): Promise<Done> {
  if (!ID.test(session.id)) return no('This session is of an older OpenCode, which cannot be written to from here.');
  if (!text.trim()) return no('There is nothing to send.');
  if (tooLong(text)) return no('This message is too long to send from here. Paste it in OpenCode.');
  const { up, why } = await reach(session.id);
  if (why) return why;
  if (!up && (session.status === 'running' || session.status === 'waiting')) return no(`${OWN} Write to it there.`);
  const over = off();
  if (over) return no(over);
  try {
    // (The first request is on its own: it can be the one that starts the server.)
    const { data: now } = await api('get', `/api/session/${session.id}`, undefined, STARTS), tree = await treeAtWork(session.id);
    const [{ data: active }, waits] = await Promise.all([api('get', '/api/session/active'), asks(tree)]);
    if (waits) return no('This session waits for your answer in OpenCode. Give it there first, then send this.');
    // At work by the store, and not in this server: another one has it. (One that is long silent was cut off, and goes on with this.)
    if (up && !Object.hasOwn(active, session.id) && now.time.busy > (now.time.idle ?? -1) && Math.max(now.time.busy, now.time.updated) > Date.now() - SILENT) return no(`${OWN} Write to it there.`);
    const late = off();
    if (late) return no(late);
    const failed = await say(session.id, text, once);
    return failed ?? { ok: true, say: Object.hasOwn(active, session.id) ? 'Sent. OpenCode reads it before its next step.' : `Sent to OpenCode, and it is at work on it.${up ? '' : ' Its background server was started for this.'}` };
  } catch (e) {
    return no(refusal(e) === '404' ? 'OpenCode does not have this session any more. Nothing was sent.' : 'OpenCode did not answer. Nothing was sent.');
  }
}

/** Whether something is still going on in a session, by the store. A turn that was stopped is written down as over a moment later. */
async function stillAtWork(id: string): Promise<boolean> {
  for (let i = 0; ; i++) {
    const now = (await opencodeSessions(Date.now() - DAY)).find((s) => s.id === id)?.status;
    if (now !== 'running' && now !== 'waiting') return false;
    if (i === 8) return true;
    await new Promise((done) => setTimeout(done, 250));
  }
}
async function stop(session: SeenSession, off = goesOn): Promise<Done> {
  const works = session.status === 'running' || session.status === 'waiting';
  if (!ID.test(session.id)) return no('This session is of an older OpenCode, which cannot be stopped from here. Press Esc twice in its window.');
  // A server that is not there has nothing to stop, and starting one would go on with what was cut off.
  if (!await serverAt().catch(() => null)) return no(works ? `${OWN} Stop it there.` : 'It is not at work.');
  try {
    // Its helpers are sessions too, and one can be at work while the session that sent it is not. Each says for itself whether it was stopped.
    const tree = await treeAtWork(session.id), over = off();
    if (over) return no(over);
    const [own, ...helpers] = await Promise.all(tree.map(async (id) => {
      try { return (await tellOnly(`/api/session/${id}/interrupt`))?.interrupted ? 'stopped' : 'not at work'; }
      catch (e) { return (e as Error).message === 'only on a Mac' ? 'elsewhere' : refusal(e) === '404' ? 'gone' : 'silent'; }
    }));
    if (own === 'elsewhere') return no('OpenCode can only be stopped from here on a Mac. Stop it in its own window.');
    const silent = helpers.includes('silent');
    if (own === 'stopped') return { ok: true, say: `Stopped. The session is still there.${silent ? ' A helper of it did not answer and may still be at work. Look in OpenCode.' : ''}` };
    if (own === 'silent' || silent) return no('OpenCode did not answer, so it may still be at work. Look in OpenCode.');
    if (helpers.includes('stopped')) return await stillAtWork(session.id) ? no('Only a helper of it was stopped. The session itself is still at work. Stop it in OpenCode.') : { ok: true, say: 'Its helper was stopped. The session itself was not at work.' };
    return no(own === 'gone' ? 'OpenCode does not have this session any more.' : works ? `${OWN} Stop it there.` : 'It is not at work.');
  } catch { return no('OpenCode did not answer, so it may still be at work. Look in OpenCode.'); }
}

/** Takes back a session that was made for a message which is not to be sent any more. One that was there before `asked` (OpenCode gives the same one for the same request) can have the message, so it stays. */
const takeBack = async (id: string, made: unknown, asked: number) => Number(made) >= asked && ID.test(id) && opencode(['api', 'delete', `/api/session/${id}`]).then(() => true, () => false);

async function start(dir: string, text: string, once?: string, off = goesOn): Promise<Done & { id?: string }> {
  const there = isAbsolute(dir) && statSync(dir, { throwIfNoEntry: false })?.isDirectory();
  if (!there) return no('This folder is not there.');
  if (!text.trim()) return no('There is nothing to begin with.');
  if (tooLong(text)) return no('This message is too long to send from here. Paste it in OpenCode.');
  const { up, why } = await reach();
  if (why) return why;
  const over = off(), asked = Date.now();
  if (over) return no(over);
  let id: string, made: unknown;
  try { const { data } = await api('post', '/api/session', { ...(once ? named('ses', once) : {}), location: { directory: dir } }, STARTS); id = String(data.id); made = data.time?.created; } catch { return no('OpenCode did not begin a session.'); }
  const late = off();
  if (late) return no(await takeBack(id, made, asked) ? late : `${late} The session that was begun for it is still in OpenCode.`);
  const failed = await say(id, text, once);
  return failed ? { ...failed, id } : { ok: true, id, say: `OpenCode began a new session.${up ? '' : ' Its background server was started for this.'}` };
}

export const opencodeControl: Control = { send, stop, start };
