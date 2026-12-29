// The other OpenWorld that may be open on this Mac. There can be more than one copy of the app on it (an older one that was never thrown away),
// but only one can be open: they all keep their settings in the same folder, and serve the city at the same address. The one that was
// opened first used to win, however old it was: you opened the new one and got the window of the old one. Now you are asked.
// (On Windows, installing OpenWorld takes the place of the one before, so there is one.)
const { execFile } = require('node:child_process');
const { readFileSync, readlinkSync } = require('node:fs');
const path = require('node:path');

const ID = 'io.github.shoberman2.openworld';
const wait = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
/** What a command says. Nothing, when it cannot be run or takes too long. */
const said = (file, args) => new Promise((ok) => { execFile(file, args, { encoding: 'utf8', timeout: 4000 }, (_error, out) => ok(String(out || '').trim())); });

function alive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

/** Whether version `a` came before version `b`. A copy that cannot say its version is from before they could. */
function older(a, b) {
  const [x, y] = [a, b].map((v) => String(v || '0').split('.').map((n) => Number.parseInt(n, 10) || 0));
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) < (y[i] ?? 0);
  return false;
}

/** The program that has the folder with the app's data: a link in there says so, "this-computer-1234". */
function holderOf(folder) {
  try {
    const pid = Number(/-(\d+)$/.exec(readlinkSync(path.join(folder, 'SingletonLock')))?.[1]);
    return pid > 1 && pid !== process.pid && alive(pid) ? pid : null;
  } catch { return null; }
}

/** The programs that serve something at a port of this computer. (There can be two: one for each kind of address.) */
async function serversAt(port) {
  return (await said('/usr/sbin/lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'])).split('\n').map(Number).filter((pid) => pid > 1 && pid !== process.pid);
}

/** Whether a program is the server of OpenWorld as it is started in a terminal (`npm start`, `node bin/openworld.js`): it runs in the folder of its source. */
async function inTerminal(pid) {
  const of = String(pid), [program, command, places] = await Promise.all([said('/bin/ps', ['-p', of, '-o', 'comm=']), said('/bin/ps', ['-p', of, '-o', 'command=']), said('/usr/sbin/lsof', ['-a', '-p', of, '-d', 'cwd', '-Fn'])]);
  if (path.basename(program) !== 'node' || !/\bserver[\\/]index\.(?:ts|mjs|js)\b/.test(command)) return false;
  try { return JSON.parse(readFileSync(path.join(/^n(\/.*)$/m.exec(places)[1], 'package.json'), 'utf8')).name === 'openworld-hq'; } catch { return false; }
}

/** The OpenWorld app that a program is a part of: its main program, where it is, and its version. Null when it is part of none. */
async function appOf(pid) {
  const bundleOf = async (of) => { const program = await said('/bin/ps', ['-p', String(of), '-o', 'comm=']), at = program.indexOf('.app/Contents/'); return at > 0 ? program.slice(0, at + 4) : null; };
  const bundle = await bundleOf(pid);
  if (!bundle) return null;
  let version;
  try {
    const plist = readFileSync(path.join(bundle, 'Contents', 'Info.plist'), 'utf8'), value = (key) => new RegExp(`<key>${key}</key>\\s*<string>([^<]*)</string>`).exec(plist)?.[1];
    if (value('CFBundleIdentifier') !== ID) return null;
    version = value('CFBundleShortVersionString') ?? '';
  } catch { return null; }
  // Its window and its server are programs of their own. The one they all came from is the app.
  for (let up = 0; up < 4; up++) {
    const parent = Number(await said('/bin/ps', ['-p', String(pid), '-o', 'ppid=']));
    if (!(parent > 1) || (await bundleOf(parent)) !== bundle) break;
    pid = parent;
  }
  return { pid, bundle, version };
}

/**
 * The older OpenWorld that is in the way of this one, or null. One of the same version (or a newer one) is not: then its window
 * comes to the front, as with every app that is opened twice. `serving`: the version of the OpenWorld that answers at the port, '' when
 * it does not say, and null when none does. Without a `pid` there is none that could be asked to quit: what holds the port only passes it on, say to
 * another computer or into a container. That is some other program, and none of those is ever ended.
 */
async function olderCopy({ folder, port, version, serving }) {
  const held = holderOf(folder), app = held && await appOf(held);
  if (app) return older(app.version, version) ? app : null;
  if (serving === null || !older(serving, version)) return null;
  for (const pid of await serversAt(port)) {
    const its = await appOf(pid);
    if (its) return its;
    // (Started in a terminal it is no app: then it is the server itself that is ended.)
    if (await inTerminal(pid)) return { pid, bundle: null, version: serving };
  }
  return { pid: null, bundle: null, version: serving };
}

/** Asks it to quit, as the Dock would, and waits until it is gone: on a busy computer that can take a while. False when it stays. */
async function quit(pid, most = 40_000) {
  try { process.kill(pid, 'SIGTERM'); } catch { return !alive(pid); }
  for (const end = Date.now() + most; Date.now() < end; await wait(100)) if (!alive(pid)) return true;
  return !alive(pid);
}

module.exports = { older, holderOf, appOf, olderCopy, quit };
