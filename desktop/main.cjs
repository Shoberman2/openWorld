// OpenWorld as a desktop app. It starts the OpenWorld server on this computer (the one `npx openworld`
// runs) and shows the city in a window of its own.
// On a Mac, closing the window leaves OpenWorld running: an agent that needs you still raises a notification, and the
// Dock icon counts them. Quitting stops the server. The sessions it shows run in their own apps and go on.
const { app, BrowserWindow, Menu, dialog, session, shell, systemPreferences, utilityProcess } = require('electron');
const { execFile } = require('node:child_process');
const { createWriteStream, mkdirSync } = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

/** The port `npx openworld` uses too. Keeping it means the same address, so the same saved settings. */
const PORT = 4317;
const REPO = 'https://github.com/Shoberman2/openWorld';
const STAGED = app.isPackaged ? path.join(process.resourcesPath, 'openworld') : path.join(__dirname, 'app');
const mac = process.platform === 'darwin';

let win = null;
/** The server this app started (null when it joined one that was already running). */
let server = null;
let origin = '';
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

/** What answers on a port: 'openworld', 'other' (something else holds it) or 'free'. */
function probe(port) {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/', headers: { host: `localhost:${port}` }, timeout: 2500 }, (res) => {
      let body = '';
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
    env: { ...env, PORT: String(port), NODE_ENV: 'production' },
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
// One existing SSHCode thread, and nothing after its id: SSHCode reads a prompt from "?…", and
// sshcode://new starts a thread. Ids hold ":", encoded once more for every id they were made from.
const threadLink = /^sshcode:\/\/threads\/[\w-][\w.-]{5,127}\/[\w-](?:[\w.-]|%(?:25)*3A){0,999}$/;
// One task of the Codex app by its whole id. Only followed when an app on this computer takes such links.
const codexLink = /^codex:\/\/threads\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

function setBadge(title) {
  if (!mac || !app.dock) return;
  // The page title starts with "(2)" while two agents need you (client/src/background.ts).
  const waiting = /^\((\d+)\)/.exec(title);
  app.dock.setBadge(waiting ? waiting[1] : '');
}

function createWindow() {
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
      void shell.openExternal(url).catch(() => {});
      return;
    }
    if (ours(page.getURL()) && codexLink.test(url)) {
      if (app.getApplicationNameForProtocol(url)) void shell.openExternal(url).catch(() => {});
      return;
    }
    if (outside(url)) void shell.openExternal(url);
  });
  void win.loadURL(origin);
}

function showWindow() {
  if (!origin) return;
  if (!win) { createWindow(); return; }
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

/** The server went away while the app is open. */
function serverGone(child, code) {
  if (quitting || server !== child) return;
  server = null;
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

async function main() {
  if (process.platform === 'win32') app.setAppUserModelId('io.github.shoberman2.openworld');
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

  let port = PORT;
  const holder = await probe(PORT);
  // An OpenWorld already running here (say from `npx openworld`) is the one to show: two servers would fight over the same data.
  if (holder !== 'openworld') {
    const env = serverEnv(await shellEnv());
    if (holder === 'other') port = await freePort();
    try {
      server = await boot(port, env);
    } catch (e) {
      if (port !== PORT) throw e;
      port = await freePort();
      server = await boot(port, env);
    }
    const child = server;
    child.once('exit', (code) => serverGone(child, code));
  }
  origin = `http://localhost:${port}`;
  // The city may ask for notifications, the pointer, full screen and (for Speak) the microphone; nothing else gets to ask.
  session.defaultSession.setPermissionRequestHandler((contents, permission, done, details) => {
    const mine = ours(contents.getURL());
    // The microphone is the Mac's to give: it asks the person once, in its own dialog, the first time Speak is pressed.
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
