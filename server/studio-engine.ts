// The line to Operations, the program on this computer that runs the businesses. Nothing else in here speaks to it, and nothing
// else sees its key. That is read from its owner's private file for one request at a time, goes to 127.0.0.1 and nowhere else, and
// only after what listens there has said that it is Operations. It is in no log, no error, no answer and no file of ours.
import { closeSync, constants as FS, fstatSync, lstatSync, openSync, readFileSync, type Stats } from 'node:fs';
import { request, type ClientRequest } from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { READ } from './last-lines.ts';

export interface Address { home: string; port: number }
export function studioAddress(env: NodeJS.ProcessEnv = process.env): Address {
  const port = Number(env.OPENWORLD_STUDIO_PORT);
  return { home: env.OPENWORLD_STUDIO_HOME || join(homedir(), '.local-operations'), port: Number.isInteger(port) && port > 0 && port < 65_536 ? port : 4477 };
}

// ---------- the key ----------

const keyFile = (home: string) => join(home, 'engine', 'app-key');
/** Only its owner may have it and read it: the rule of the Mac app and of Operations itself. (Windows cannot say that of a file, and Operations is not there.) */
const isPrivate = (facts: Stats) => facts.isFile() && facts.uid === process.getuid?.() && !(facts.mode & 0o077) && facts.size > 0 && facts.size < 4096;
/** Whether there is a key that may be used. It is not opened for that. */
export const hasKey = (home: string): boolean => { try { return isPrivate(lstatSync(keyFile(home))); } catch { return false; } };
function keyIn(home: string): string | null {
  let fd: number | null = null;
  try {
    fd = openSync(keyFile(home), READ | (FS.O_NOFOLLOW ?? 0));
    const key = isPrivate(fstatSync(fd)) ? readFileSync(fd, 'utf8').trim() : '';
    return /^[\x21-\x7e]+$/.test(key) ? key : null;
  } catch { return null; } finally { if (fd !== null) closeSync(fd); }
}

// ---------- one question, one answer ----------

/** How long it may take, in milliseconds: to say who it is, to tell something, and to do something. */
export const WAIT = { health: 2500, read: 6000, act: 20_000 };
/** No answer is larger than this. The whole picture of a full day has a fiftieth of it. */
const MOST = 8_000_000;
/**
 * `off`: there is no key here, so nobody was asked. `away`: nobody is there, or not anybody that is known, and nothing was done.
 * `late`: it was asked, and no whole answer came, or something went wrong there, so nobody can say what became of it. `no`: it said no, in its own words.
 */
export type Answer = { ok: true; body: Record<string, unknown> } | { ok: false; why: 'off' | 'away' | 'late' | 'no'; say: string; /** What it answered: 404 for a path that it does not know, and so on. Not there when no answer came. */ status?: number };
export const SAY = {
  off: 'Operations is not on this computer.', away: 'Operations is not answering right now.',
  late: 'Operations did not say whether that went through. Look there before you try again.', no: 'Operations could not do that.',
};
const not = (why: 'off' | 'away' | 'late' | 'no', say = SAY[why], status?: number): Answer => ({ ok: false, why, say, ...(status ? { status } : {}) });

/** What says that it never got there: whatever was asked, nobody heard it. */
const UNHEARD = new Set(['ECONNREFUSED', 'EHOSTUNREACH', 'ENETUNREACH', 'EADDRNOTAVAIL', 'EMFILE', 'ENFILE']);
/**
 * One exchange with 127.0.0.1. Node's own client goes where it is told and no further, so no redirect is followed, and an agent
 * of its own (`agent: false`) goes through no proxy that somebody has set for this computer.
 */
function exchange(port: number, path: string, wait: number, { key, body, most = MOST }: { key?: string; body?: string; most?: number } = {}): Promise<{ status: number; text: string }> {
  return new Promise((done, fail) => {
    const req = request({ host: '127.0.0.1', port, path, agent: false, method: body === undefined ? 'GET' : 'POST', headers: {
      accept: 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}), ...(body === undefined ? {} : { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) }) } });
    const timer = setTimeout(() => req.destroy(new Error('late')), wait), wrong = (e: Error) => { clearTimeout(timer); fail(e); };
    req.on('error', wrong);
    req.on('response', (res) => {
      const parts: Buffer[] = [];
      let size = 0;
      res.on('data', (part: Buffer) => { if ((size += part.length) > most) req.destroy(new Error('large')); else parts.push(part); });
      res.on('end', () => { clearTimeout(timer); done({ status: res.statusCode ?? 0, text: Buffer.concat(parts).toString('utf8') }); });
      res.on('error', wrong);
      // (Cut off in the middle: that is no answer.)
      res.on('close', () => { if (!res.complete) wrong(new Error('cut')); });
    });
    req.end(body);
  });
}
const objectIn = (text: string): Record<string, unknown> | null => { try { const it: unknown = JSON.parse(text); return it && typeof it === 'object' && !Array.isArray(it) ? it as Record<string, unknown> : null; } catch { return null; } };
/** Whether what listens there says that it is Operations. Asked before every single use of the key: another program can have the port by now. */
async function isStudio(port: number): Promise<boolean> {
  try { const { status, text } = await exchange(port, '/health', WAIT.health, { most: 10_000 }); return status === 200 && objectIn(text)?.name === (process.env.OPENWORLD_STUDIO_SERVICE || 'local-operations'); } catch { return false; }
}

/**
 * Asks Operations something, or with a `body` tells it to do something. Asked once: whoever asks again has to know that it is safe.
 * `still`: whether it may still go out. That is asked in the last moment, for it can have been stopped or hidden since.
 */
export async function ask({ home, port }: Address, path: string, body?: object, wait = body ? WAIT.act : WAIT.read, still: () => boolean = () => true): Promise<Answer> {
  if (!hasKey(home)) return not('off');
  if (!await isStudio(port)) return not('away');
  if (!still()) return not('off', 'That was left.');
  const key = keyIn(home);
  if (!key) return not('off');
  let got: { status: number; text: string };
  try { got = await exchange(port, path, wait, { key, body: body && JSON.stringify(body) }); }
  catch (e) { return not(UNHEARD.has((e as NodeJS.ErrnoException).code ?? '') ? 'away' : 'late'); }
  // (Whatever comes back is passed on without the key, should it ever be in there.)
  const said = objectIn(got.text.replaceAll(key, ''));
  if (got.status === 200) return said ? { ok: true, body: said } : not('late');
  // It does not take this key, or it is somebody who sends you elsewhere.
  if (got.status === 401 || got.status < 400) return not('away');
  // Something broke there. It can have happened before that, or not.
  if (got.status >= 500) return not('late', 'Something broke in Operations. Look there before you try again.', got.status);
  return not('no', typeof said?.error === 'string' && said.error.trim() ? said.error : undefined, got.status);
}

// ---------- live ----------

/** Operations says every fifteen seconds that it is still there. After so long without a word it is not. */
const QUIET = 45_000;
/** Calls `heard` each time something changed there, for as long as the line holds, and once `over` when it does not. Gives back what hangs up, without a word. */
export function listen({ home, port }: Address, heard: () => void, over: () => void, quiet = QUIET): () => void {
  let req: ClientRequest | null = null, ended = false, timer: NodeJS.Timeout | undefined;
  const hangUp = () => { ended = true; clearTimeout(timer); req?.destroy(); }, end = () => { if (ended) return; hangUp(); over(); };
  const alive = () => { clearTimeout(timer); if (!ended) (timer = setTimeout(end, quiet)).unref(); };
  alive();
  void (async () => {
    // (Whoever calls has what hangs up before it can be over.)
    await null;
    const key = hasKey(home) && await isStudio(port) ? keyIn(home) : null;
    if (ended || !key) return end();
    req = request({ host: '127.0.0.1', port, path: '/api/events', agent: false, headers: { accept: 'text/event-stream', authorization: `Bearer ${key}` } });
    req.on('error', end);
    req.on('response', (res) => {
      // (Whoever hung up meanwhile is not told of what comes of that.)
      res.on('error', end); res.on('close', end);
      if (res.statusCode !== 200 || !/^text\/event-stream\b/.test(res.headers['content-type'] ?? '')) return end();
      let rest = '';
      res.setEncoding('utf8');
      res.on('data', (part: string) => {
        alive();
        const lines = (rest + part).split('\n');
        // What changed is read anew, so of a line only its beginning counts, and no more of one that never ends is kept.
        rest = lines.pop()!.slice(0, 16);
        if (lines.some((line) => line.startsWith('data:'))) heard();
      });
    });
    req.end();
  })();
  return hangUp;
}
