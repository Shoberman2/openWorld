// OpenWorld as a desktop app. It starts the OpenWorld server on this computer (the one `npx openworld`
// runs) and shows the city in a window of its own.
// On a Mac, closing the window leaves OpenWorld running: an agent that needs you still raises a notification, and the
// Dock icon counts them. Quitting stops the server. The sessions it shows run in their own apps and go on.
const { app, BrowserWindow, Menu, dialog, nativeTheme, session, shell, systemPreferences, utilityProcess } = require('electron');
const { execFile } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { createWriteStream, mkdirSync } = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { older, olderCopy, quit } = require('./copies.cjs');

/** The port `npx openworld` uses too. Keeping it means the same address, so the same saved settings. */
const PORT = 4317;
const REPO = 'https://github.com/Shoberman2/openWorld';
const STAGED = app.isPackaged ? path.join(process.resourcesPath, 'openworld') : path.join(__dirname, 'app');
const mac = process.platform === 'darwin';
/**
 * What tells the server that a page is this window and not one in some browser: only from here is something said to Operations, or
 * a page of it opened signed in. It is made anew each time, goes to the server this app starts, and with what its own window asks of it.
 */
const WINDOW_KEY = randomBytes(32).toString('base64url');

let win = null;
/** The server this app started (null when it joined one that was already running). */
let server = null;
let origin = '';
/** Its port and its environment, for as long as the app is open. */
let port = PORT;
let env = null;
/** An older OpenWorld is at the usual port that cannot be quit from here, and you said to open this one beside it: at another port. */
let beside = false;
/** When it was started again by itself. */
let startedAgain = [];
/** Whether the page in the window has ended, when that happened, and what waits to load it again. */
let pageGone = false;
let pageEnded = [];
let pageTimer = null;
let quitting = false;
let log = null;
const lastLines = [];

function note(text) {
  log?.write(text);
  for (const line of text.split('\n')) if (line.trim()) lastLines.push(line);
  if (lastLines.length > 40) lastLines.splice(0, lastLines.length - 40);
}

/**
 * The environment of a terminal. An app opened from the Dock or Finder gets a bare PATH, without claude,
 * codex, grok, gh or git, and none of the variables set in the shell's profile.
 */
function shellEnv() {
  if (process.platform === 'win32') return Promise.resolve({});
  const shellBin = process.env.SHELL || (mac ? '/bin/zsh' : '/bin/bash');
  const mark = '__OPENWORLD_ENV__';
  return new Promise((resolve) => {
    const child = execFile(shellBin, ['-ilc', `printf '%s' ${mark}; /usr/bin/env -0; printf '%s' ${mark}`], {
      encoding: 'utf8',
      timeout: 6000,
      maxBuffer: 4 * 1024 * 1024,
      env: { ...process.env, DISABLE_AUTO_UPDATE: 'true' },
    }, (_err, stdout) => {
      const parts = String(stdout || '').split(mark);
      const env = {};
      if (parts.length >= 3) {
        for (const pair of parts[1].split('\0')) {
          const i = pair.indexOf('=');
          if (i > 0) env[pair.slice(0, i)] = pair.slice(i + 1);
        }
      }
      resolve(env);
    });
    child.stdin?.end();
  });
}

function serverEnv(fromShell) {
  const env = { ...process.env, ...fromShell };
  for (const key of ['_', 'SHLVL', 'PWD', 'OLDPWD', 'ELECTRON_RUN_AS_NODE']) delete env[key];
  const home = os.homedir();
  const windows = process.platform === 'win32';
  if (windows) {
    for (const key of Object.keys(env)) if (key.toUpperCase() === 'PATH') delete env[key];
  }
  const usual = windows ? [
    path.join(home, '.local', 'bin'), path.join(home, '.bun', 'bin'),
    path.join(process.env.APPDATA || path.join(home, 'AppData', 'Roaming'), 'npm'),
  ] : [
    '/opt/homebrew/bin', '/usr/local/bin', path.join(home, '.local', 'bin'), path.join(home, '.bun', 'bin'),
    path.join(home, '.npm-global', 'bin'), path.join(home, '.cargo', 'bin'), '/usr/bin', '/bin', '/usr/sbin', '/sbin',
  ];
  const seen = new Set();
  env.PATH = [...String(fromShell.PATH || '').split(path.delimiter), ...String(process.env.PATH || '').split(path.delimiter), ...usual]
    .filter((dir) => dir && !seen.has(dir) && seen.add(dir))
    .join(path.delimiter);
  return env;
}

/** What answers on a port: 'openworld' (and which version, where it says so), 'other' (something else holds it) or 'free'. */
function probe(port, version = () => {}) {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/', headers: { host: `localhost:${port}` }, timeout: 2500 }, (res) => {
      let body = '';
      version(String(res.headers['x-openworld'] ?? ''));
      res.setEncoding('utf8');
      res.on('data', (chunk) => { if (body.length < 4096) body += chunk; });
      res.on('end', () => resolve(/<title>OpenWorld/.test(body) ? 'openworld' : 'other'));
      res.on('error', () => resolve('other'));
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', (e) => resolve(e.code === 'ECONNREFUSED' ? 'free' : 'other'));
  });
}

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

/** Start the server on a port and wait until it serves the city. */
function boot(port, env) {
  const child = utilityProcess.fork(path.join(STAGED, 'server', 'index.mjs'), [], {
    env: { ...env, PORT: String(port), NODE_ENV: 'production', OPENWORLD_WINDOW_KEY: WINDOW_KEY },
    cwd: os.homedir(),
    stdio: 'pipe',
    serviceName: 'OpenWorld server',
  });
  child.stdout?.on('data', (chunk) => note(String(chunk)));
  child.stderr?.on('data', (chunk) => note(String(chunk)));
  return new Promise((resolve, reject) => {
    const started = Date.now();
    let settled = false;
    const settle = (err) => {
      if (settled) return;
      settled = true;
      clearInterval(timer);
      child.off('exit', early);
      if (err) { child.kill(); reject(err); } else resolve(child);
    };
    const early = (code) => settle(new Error(`The OpenWorld server stopped while starting (code ${code}).`));
    child.once('exit', early);
    const timer = setInterval(async () => {
      if ((await probe(port)) === 'openworld') settle();
      else if (Date.now() - started > 45_000) settle(new Error('The OpenWorld server did not answer in time.'));
    }, 200);
  });
}

const outside = (url) => /^(https?|mailto):/i.test(url);
const ours = (url) => url === origin || url.startsWith(`${origin}/`);
// One existing Local IDE thread, and nothing after its id: Local IDE reads a prompt from "?…", and
// localide://new starts a thread. Ids hold ":", encoded once more for every id they were made from.
const threadLink = /^localide:\/\/threads\/[\w-][\w.-]{5,127}\/[\w-](?:[\w.-]|%(?:25)*3A){0,999}$/;
// The same of T3 Code, whose links are made alike. This one and those below are only followed when an app on this computer takes them.
const t3Link = /^t3code:\/\/threads\/[\w-][\w.-]{5,127}\/[\w-](?:[\w.-]|%(?:25)*3A){0,999}$/;
// One task of the Codex app by its whole id.
const codexLink = /^codex:\/\/threads\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
// One session of the Claude app, one agent of Cursor, one session of OpenCode or Goose, one conversation of the Antigravity IDE. Other links
// of these apps can begin something, or bring a prompt or a server along: none of those is followed. (The page has the same rules: shared/work.ts.)
const claudeLink = /^claude:\/\/code\/continue\?session=local_[A-Za-z0-9-]{8,64}$/;
const cursorLink = /^cursor:\/\/anysphere\.cursor-deeplink\/agent\?id=[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const opencodeLink = /^opencode:\/\/session\/ses_\w[\w-]{0,59}$/;
const antigravityLink = /^antigravity-ide:\/\/google\.google-antigravity\/open-conversation\?cascadeId=[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const gooseLink = /^goose:\/\/resume\/\w[\w-]{7,63}$/;
const sessionLinks = [t3Link, codexLink, claudeLink, cursorLink, opencodeLink, antigravityLink, gooseLink];

function setBadge(title) {
  if (!mac || !app.dock) return;
  // The page title starts with "(2)" while two agents need you (client/src/background.ts).
  const waiting = /^\((\d+)\)/.exec(title);
  app.dock.setBadge(waiting ? waiting[1] : '');
}

function createWindow() {
  nativeTheme.themeSource = 'light';
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 720,
    minHeight: 520,
    title: 'OpenWorld',
    backgroundColor: '#ffffff',
    show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.once('ready-to-show', () => win?.show());
  win.on('page-title-updated', (_e, title) => setBadge(title));
  // The bar over the page is white or dark as the page is (client/src/design/theme.ts), whatever the computer is set to.
  win.webContents.on('did-change-theme-color', (_e, color) => { nativeTheme.themeSource = /^#[01]/.test(color ?? '') ? 'dark' : 'light'; });
  win.on('close', (e) => {
    if (!mac || quitting) return;
    // Put the window away and keep working.
    e.preventDefault();
    if (win.isFullScreen()) {
      win.once('leave-full-screen', () => win?.hide());
      win.setFullScreen(false);
    } else win.hide();
  });
  win.on('closed', () => { win = null; });

  const page = win.webContents;
  // The page can end while the app goes on: the computer was short of memory, or a program that clears up ended it. Its window would stay
  // empty. So it is loaded again: at once while you see it, else in a minute, and also from the third time within ten minutes on.
  page.on('render-process-gone', (_e, { reason }) => {
    if (quitting || reason === 'clean-exit') return;
    const now = Date.now();
    pageGone = true;
    pageEnded = [...pageEnded.filter((at) => now - at < 600_000), now];
    note(`\nThe page ended (${reason}) and is loaded again.\n`);
    pageIn(win?.isVisible() && pageEnded.length < 3 ? 300 : 60_000);
  });
  page.on('did-start-loading', () => { pageGone = false; });
  // Its server can be away at that moment, when both ended together. (-3: another page was asked for meanwhile.)
  page.on('did-fail-load', (_e, code, _text, _url, whole) => {
    if (!whole || code === -3 || quitting) return;
    pageGone = true;
    pageIn(win?.isVisible() ? 2000 : 60_000);
  });
  // (You look at it again, whichever way you came: nobody waits for that minute then.)
  for (const look of ['show', 'restore', 'focus']) win.on(look, pageAgain);
  // Links leave for the browser; the window only ever shows OpenWorld.
  page.setWindowOpenHandler(({ url }) => {
    // GitHub sign-in opens an empty tab first, then sends it to github.com once it has the code.
    if (url === 'about:blank') {
      return { action: 'allow', overrideBrowserWindowOptions: { show: false, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true } } };
    }
    if (outside(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  page.on('did-create-window', (tab) => {
    const closeTab = () => { if (!tab.isDestroyed()) tab.close(); };
    tab.webContents.on('will-navigate', (e, url) => {
      e.preventDefault();
      if (outside(url)) void shell.openExternal(url);
      closeTab();
    });
    setTimeout(closeTab, 120_000);
  });
  page.on('will-navigate', (e, url) => {
    if (ours(url)) return;
    e.preventDefault();
    if (ours(page.getURL()) && threadLink.test(url)) {
      // Only translate an already validated thread. The page cannot choose the local app.
      const scheme = process.env.OPENWORLD_LOCALIDE_SCHEME || 'localide';
      if (!/^[a-z][a-z0-9-]{2,31}$/.test(scheme) || /^(file|data|javascript|https?|shell|mailto|vbscript|blob|about)$/.test(scheme)) return;
      const target = scheme + url.slice('localide'.length);
      if (app.getApplicationNameForProtocol(target)) void shell.openExternal(target).catch(() => {});
      return;
    }
    if (ours(page.getURL()) && sessionLinks.some((rule) => rule.test(url))) {
      if (app.getApplicationNameForProtocol(url)) void shell.openExternal(url).catch(() => {});
      return;
    }
    if (outside(url)) void shell.openExternal(url);
  });
  void win.loadURL(origin);
}

/** So long until it is loaded again. There is one such wait at a time: each look at the empty window tries at once, and what fails then would begin another one beside it. */
function pageIn(ms) {
  clearTimeout(pageTimer);
  pageTimer = setTimeout(pageAgain, ms);
}

/** The page that ended is loaded once more. It is where it was then (client/src/start/where.ts). */
function pageAgain() {
  if (!pageGone || quitting || !win) return;
  pageGone = false;
  win.webContents.reload();
}

function showWindow() {
  if (!origin) return;
  if (!win) { createWindow(); return; }
  pageAgain();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function setMenu() {
  const template = [
    ...(mac ? [{ role: 'appMenu' }] : []),
    { role: 'fileMenu' },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        { role: 'reload' }, { role: 'forceReload' }, { role: 'toggleDevTools' }, { type: 'separator' },
        { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    { role: 'windowMenu' },
    { role: 'help', submenu: [{ label: 'OpenWorld on GitHub', click: () => { void shell.openExternal(REPO); } }] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/** This one is the server of the app now. */
function keep(child) {
  server = child;
  child.once('exit', (code) => { void serverGone(child, code); });
}

/**
 * The server went away while the app is open: a program that clears up ended it, or the computer was short of memory. It is started
 * again at the same address, and the page goes on where it was. The third time within ten minutes, or when it does not start, you are asked.
 */
async function serverGone(child, code) {
  if (quitting || server !== child) return;
  server = null;
  const now = Date.now();
  startedAgain = startedAgain.filter((at) => now - at < 600_000);
  if (startedAgain.length < 2) {
    startedAgain.push(now);
    note(`\nThe server ended with code ${code} and is started again.\n`);
    try {
      const next = await boot(port, env);
      if (quitting) next.kill(); else keep(next);
      return;
    } catch { /* You are asked. */ }
    // (Unless another OpenWorld has taken its place, say from `npx openworld`, which is shown now, or you are leaving.)
    if ((await probe(port)) === 'openworld' || quitting) return;
  }
  const pick = dialog.showMessageBoxSync({
    type: 'error',
    message: 'The OpenWorld Server Stopped',
    detail: [`It ended with code ${code}.`, ...lastLines.slice(-8)].join('\n'),
    buttons: ['Start again', 'Quit'],
    defaultId: 0,
  });
  if (pick === 0) app.relaunch();
  app.exit(pick === 0 ? 0 : 1);
}

/** An older OpenWorld that is still open makes room for this one, when you say so. False when this one is not to be opened. */
async function roomForThis() {
  let serving = '';
  const there = async () => (await probe(PORT, (version) => { serving = version; })) === 'openworld';
  const look = async () => { if (!(await there())) serving = null; return olderCopy({ folder: app.getPath('userData'), port: PORT, version: app.getVersion(), serving }); };
  const old = await look();
  if (!old) return true;
  await app.whenReady();
  const where = old.bundle ? path.dirname(old.bundle).replace(os.homedir(), '~') : 'a terminal', theirs = old.version ? `Version ${old.version}` : 'An older version', mine = `This is version ${app.getVersion()}.`;
  const pick = dialog.showMessageBoxSync({
    type: 'question',
    message: 'An Older OpenWorld Is Open',
    // (Up to 1.0.18 it had agents of its own, and ends them when it ends.)
    detail: old.pid ? `${theirs} is still running, from ${where}. Only one can be open at a time.\n\n${mine} Your sessions in other apps go on either way.${older(old.version, '1.0.19') ? ' Agents that the old one started itself stop with it.' : ''}`
      : `${theirs} answers at the address of this app. It cannot be quit from here, because another program holds that address: a tunnel or a container, say.\n\n${mine} It can open beside the old one. If both run on this Mac they share their settings, and what one saves the other can overwrite.`,
    buttons: [old.pid ? 'Quit the old one' : 'Open beside it', 'Cancel'],
    defaultId: 0,
    cancelId: 1,
  });
  if (pick !== 0) return false;
  if (!old.pid) return beside = true;
  // (It can have ended while you read that, and its number can be that of another program by now.)
  if ((await look())?.pid !== old.pid) return roomForThis();
  if (await quit(old.pid)) {
    // (Its server can take a moment longer. And one from a terminal, which that app only showed, is asked about by itself.)
    for (let i = 0; i < 20 && await there(); i++) await new Promise((ok) => { setTimeout(ok, 150); });
    return roomForThis();
  }
  dialog.showErrorBox('The Old One Did Not Quit', `${old.bundle ? 'Quit it from the Dock' : 'End it in its terminal'}, then open OpenWorld again.`);
  return false;
}

async function main() {
  if (process.platform === 'win32') app.setAppUserModelId('io.github.shoberman2.openworld');
  // (Before anything else: to ask for the lock brings the window of the one that has it to the front.)
  if (mac && !(await roomForThis())) { app.quit(); return; }
  if (!app.requestSingleInstanceLock()) { app.quit(); return; }
  app.on('second-instance', showWindow);
  app.on('activate', showWindow);
  app.on('window-all-closed', () => { if (!mac) app.quit(); });
  app.on('before-quit', (e) => {
    quitting = true;
    if (!server) return;
    // Let the server close before the app goes.
    e.preventDefault();
    const child = server;
    server = null;
    const leave = () => app.quit();
    const timer = setTimeout(leave, 4000);
    child.once('exit', () => { clearTimeout(timer); leave(); });
    if (process.platform === 'win32') child.postMessage('shutdown');
    else child.kill();
  });

  await app.whenReady();
  setMenu();
  try {
    mkdirSync(app.getPath('logs'), { recursive: true });
    log = createWriteStream(path.join(app.getPath('logs'), 'server.log'));
  } catch { /* no log file: the last lines are still kept for the error message */ }

  const holder = beside ? 'other' : await probe(PORT);
  // An OpenWorld already running here (say from `npx openworld`) is the one to show: two servers would fight over the same data.
  if (holder !== 'openworld') {
    env = serverEnv(await shellEnv());
    if (holder === 'other') port = await freePort();
    try {
      keep(await boot(port, env));
    } catch (e) {
      if (port !== PORT) throw e;
      port = await freePort();
      keep(await boot(port, env));
    }
  }
  origin = `http://localhost:${port}`;
  // (Only to the server of this app: one that was running already does not know the key, and is not told it.)
  session.defaultSession.webRequest.onBeforeSendHeaders({ urls: [`${origin}/api/*`] }, (request, go) => {
    const own = server && win && !win.isDestroyed() && request.webContentsId === win.webContents.id;
    go({ requestHeaders: own ? { ...request.requestHeaders, 'X-OpenWorld-Window': WINDOW_KEY } : request.requestHeaders });
  });
  // The city may ask for notifications, the pointer, full screen and (to be spoken to) the microphone; nothing else gets to ask.
  session.defaultSession.setPermissionRequestHandler((contents, permission, done, details) => {
    const mine = ours(contents.getURL());
    // The microphone is the Mac's to give: it asks the person once, in its own dialog, the first time it is pressed in the city.
    if (mine && permission === 'media' && process.platform === 'darwin' && (details?.mediaTypes ?? []).includes('audio')) {
      systemPreferences.askForMediaAccess('microphone').then((ok) => done(ok), () => done(false));
      return;
    }
    done(mine);
  });
  createWindow();
}

main().catch((e) => {
  dialog.showErrorBox('OpenWorld Could Not Start', [e instanceof Error ? e.message : String(e), '', ...lastLines.slice(-12)].join('\n'));
  app.exit(1);
});
