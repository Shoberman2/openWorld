import { signInWithGitHub } from '../githubLogin.ts';
import { REPO_URL } from '../demo.ts';
import type { CityId, GeoPlace, Me, Repo } from '../../../shared/types.ts';
import { api, track } from '../api.ts';
import { esc } from '../interact.ts';
import { CITY_CHOICES, choiceFor, type CityChoice } from './cities.ts';
import type { TileReq, TileRes } from '../ui/tilemap.worker.ts';
import { armResume, loadPostcard, loadSession, sessionAgo } from '../session.ts';
import { openSettings } from '../ui/settings.ts';
import './landing.css';

const WORLD_KEY = 'openworld.place';
const store = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

/** Where the player last started, if that was in one of the three cities (the Default City the first time). */
function lastStart(): GeoPlace {
  try {
    const saved = localStorage.getItem(WORLD_KEY);
    if (saved && saved !== 'classic') {
      const place = JSON.parse(saved) as GeoPlace;
      if (choiceFor(place)) return place;
    }
  } catch { /* fall through */ }
  return CITY_CHOICES[0].place;
}
/** The city a start belongs to, by name: "New York City" for Times Square. */
const cityOf = (p: GeoPlace) => choiceFor(p)?.name ?? p.name;

const ICON = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
};
const icon = (k: keyof typeof ICON) => `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k]}</svg>`;

const STEPS = [
  ['Your work becomes a place', 'Every repo is a real building. CI, pull requests and issues show up on it live.'],
  ['Every agent lives here', 'Claude, Codex, Gemini, Grok or any model through OpenCode take tasks at the desks, on your own keys. Work from Copilot and other agents shows up in the building it changed.'],
  ['Step in and steer', 'Hand off a task, answer a question, review the diff and ship, from the lobby or the chat bar.'],
];

export function installLanding(opts: { onStart: (where: CityId | GeoPlace) => void; onInbox?: () => void }) {
  const root = document.getElementById('title')!;
  root.classList.add('landing');
  let me: Me | null = null;
  let cards: { stop(): void } | null = null;

  root.innerHTML = `
  <nav class="lp-nav">
    <a class="lp-brand" href="#lp-top"><span class="lp-mark">OW</span><span>OpenWorld HQ</span></a>
    <a class="lp-navlink" href="#lp-places">Cities</a>
    <a class="lp-navlink lp-navset" href="#" id="lp-nav-settings">${icon('gear')}<span>Settings</span></a>
    ${opts.onInbox ? '<a class="lp-navlink lp-navset" href="#" id="lp-inbox"><span>Agent control</span></a>' : ''}
    <div id="gh-status" class="lp-gh">Connecting to GitHub…</div>
  </nav>

  <header class="lp-hero" id="lp-top">
    <picture class="lp-hero-img">
      <source media="(max-width: 700px)" srcset="/landing/hero-sm.webp">
      <img src="/landing/hero.webp" alt="The OpenWorld site engineer in a hard hat in an HQ lobby, beside a shelf of pull-request parcels and the reception desk" fetchpriority="high">
    </picture>
    <div class="lp-hero-copy">
      <p class="lp-eyebrow">An interactive virtual workspace</p>
      <h1>Walk into your work.</h1>
      <p class="lp-lede">A living world where your work and your AI agents actually live. Your repos are real buildings, with Claude, Codex and every other agent working inside. Watch the work happen, hand off tasks and ship without leaving.</p>
      <div class="lp-cta">
        <button id="lp-resume" class="lp-play hidden" disabled><span class="lp-two"><span>Continue where you left off</span><small id="lp-resume-sub"></small></span>${icon('arrow')}</button>
        <button id="play" class="lp-play" disabled><span id="play-label">Enter New York</span>${icon('arrow')}</button>
        <a class="lp-ghost" href="#lp-places">Choose a city</a>
      </div>
      <div id="gh-login" class="lp-ghlogin hidden">
        <button id="gh-login-btn" class="lp-ghost" type="button">Sign in with GitHub</button>
        <p id="gh-login-code" class="lp-repos" aria-live="polite"></p>
      </div>
      <form id="token-form" class="lp-token hidden">
        <input id="token-input" type="password" placeholder="Paste a GitHub token (repo scope)" autocomplete="off" />
        <button type="submit">Connect</button>
      </form>
      <p id="lp-repos" class="lp-repos"></p>
      <p id="lp-showcase" class="lp-repos lp-showcase hidden"></p>
      <div id="lp-setup" class="lp-setup hidden" aria-label="Set up">
        <b>Set up in two steps</b>
        <ol>
          <li id="lp-setup-gh"><span class="lp-tick"></span><span><b>Connect GitHub</b><small>Run <code>gh auth login</code>, or paste a token above.</small></span></li>
          <li id="lp-setup-agent"><span class="lp-tick"></span><span><b>Add an agent</b><small>Claude Code, Codex, Gemini, Grok or OpenCode, with your own login or API key.</small></span><button type="button" id="lp-setup-open">Add agent</button></li>
        </ol>
      </div>
    </div>
  </header>

  <ol class="lp-steps">${STEPS.map(([t, b], i) => `
    <li><span class="lp-n">${i + 1}</span><div><b>${esc(t)}</b><p>${esc(b)}</p></div></li>`).join('')}
  </ol>

  <section class="lp-section" id="lp-places">
    <div class="lp-head">
      <div><h2>Choose Your City</h2><p>Three places to work from. Your projects become its buildings, and your agents live and work there.</p></div>
    </div>
    <div class="lp-cities" id="lp-cities">${CITY_CHOICES.map((c) => `
      <button type="button" class="lp-city" data-city="${c.id}">
        <canvas width="8" height="6" aria-hidden="true"></canvas>
        <span class="lp-city-meta"><b>${esc(c.name)}</b><span>${esc(c.line)}</span></span>
        <span class="lp-city-go">Start here</span>
      </button>`).join('')}
    </div>
  </section>

  <footer class="lp-foot">
    <p>Runs on your machine. Your GitHub token only talks to GitHub.</p>
    <p class="lp-attr">Map data © OpenStreetMap contributors, © OpenMapTiles · Terrain © Mapterhorn, Copernicus · Imagery Sentinel-2 cloudless 2016 by EOX (CC BY 4.0) · Weather Open-Meteo</p>
  </footer>`;

  const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

  // In-page links scroll the landing (it is its own scroll container), not the window.
  root.querySelectorAll<HTMLAnchorElement>('a[href^="#lp-"]').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault();
    document.querySelector(a.getAttribute('href')!)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }));
  $('lp-nav-settings').addEventListener('click', (e) => { e.preventDefault(); openSettings(); });
  $('lp-setup-open').addEventListener('click', () => {
    // Re-check when Settings closes, so the card ticks off the step right away.
    openSettings('agents').onClose(() => void connect());
  });
  const nav = root.querySelector('.lp-nav')!;
  root.addEventListener('scroll', () => nav.classList.toggle('solid', root.scrollTop > 24), { passive: true });

  // No GitHub yet is fine: the world works without it, and your repos move in once you connect.
  const go = (where: CityId | GeoPlace) => {
    if (typeof where !== 'string') store(WORLD_KEY, JSON.stringify(where));
    cards?.stop();
    cards = null;
    opts.onStart(where);
  };

  // ---- hero
  document.getElementById('lp-inbox')?.addEventListener('click', (event) => { event.preventDefault(); opts.onInbox?.(); });
  const first = lastStart();
  $('play-label').textContent = `Enter ${cityOf(first)}`;
  $('play').addEventListener('click', () => go(first));
  // A link into a project (?repo=…) skips the title screen: straight into the world, then the building.
  if (new URLSearchParams(location.search).get('repo')) setTimeout(() => go(first), 0);
  // A saved session: continuing is the main button; the start place becomes "Start fresh".
  const saved = loadSession();
  if (saved) {
    $('lp-resume').classList.remove('hidden');
    $('lp-resume-sub').textContent = `${saved.label} · ${sessionAgo(saved)}`;
    $('play').classList.replace('lp-play', 'lp-ghost');
    $('play-label').textContent = `Start fresh in ${cityOf(first)}`;
    root.querySelector('.lp-cta > a.lp-ghost')!.remove();
    $('lp-resume').addEventListener('click', () => { if (me?.connected) armResume(saved); go(saved.start); });
  }
  // Once you've played, the hero is your own world: the last frame you saw. New visitors get the standard one.
  const card = loadPostcard();
  if (card) {
    const pic = root.querySelector('.lp-hero-img')!;
    pic.querySelector('source')?.remove();
    const img = pic.querySelector('img')!;
    img.src = card.data;
    img.alt = saved ? `Your world, where you left off: ${saved.label}` : 'Your world, the last time you were here';
    pic.classList.add('own');
  }

  // ---- the three cities
  // A city you have started in before keeps the exact spot you chose there: your buildings stand around it.
  const placeOf = (c: CityChoice) => (choiceFor(first)?.id === c.id ? first : c.place);
  const current = choiceFor(saved?.start && typeof saved.start !== 'string' ? saved.start : first)?.id;
  root.querySelectorAll<HTMLButtonElement>('.lp-city').forEach((b) => {
    const c = CITY_CHOICES.find((x) => x.id === b.dataset.city)!;
    if (c.id === current) { b.classList.add('on'); b.querySelector('.lp-city-go')!.textContent = saved ? 'Start fresh here' : 'Start here'; }
    b.addEventListener('click', () => go(placeOf(c)));
  });
  cards = paintCityMaps(root);

  // ---- GitHub
  const connect = async () => {
    const status = $('gh-status'), form = $('token-form'), play = $('play') as HTMLButtonElement;
    try { me = await api.me(); } catch {
      status.innerHTML = '<span class="dot bad"></span>Server not running';
      $('lp-repos').innerHTML = 'Start the local server with <code>npm start</code>, then reload.';
      return;
    }
    play.disabled = false;
    ($('lp-resume') as HTMLButtonElement).disabled = false;
    if (me.demo) {
      // The website: nothing to connect here. Say what the city holds and how to get your own.
      status.innerHTML = '<span class="dot"></span>Web demo';
      form.classList.add('hidden');
      $('lp-setup').classList.add('hidden');
      $('lp-repos').innerHTML = `Your own repos become buildings when you run OpenWorld on your computer: <a href="${REPO_URL}" target="_blank" rel="noopener">get it on GitHub</a>.`;
      api.showcase().then(({ repos }) => {
        if (!repos.length) return;
        const [a, b, c] = repos.map((r) => r.name);
        $('lp-showcase').innerHTML = `<b>Walk into famous open-source projects.</b> The city is home to ${repos.length} of them (${[a, b, c].filter(Boolean).map(esc).join(', ')} and more): talk to reception and the people at the desks about their latest work.`;
        $('lp-showcase').classList.remove('hidden');
      }).catch(() => {});
      return;
    }
    if (me.connected) {
      status.innerHTML = `${me.avatarUrl ? `<img src="${esc(me.avatarUrl)}" alt="">` : '<span class="dot"></span>'}<b>${esc(me.login ?? '')}</b>`;
      form.classList.add('hidden');
      api.repos().then((repos: Repo[]) => {
        const top = [...repos].sort((a, b) => b.score - a.score)[0];
        $('lp-repos').innerHTML = `${repos.length} repos ready to move in${top ? ` · <b>${esc(top.name)}</b> gets the tallest tower` : ''}`;
      }).catch(() => { /* the hero is fine without it */ });
    } else {
      status.innerHTML = '<span class="dot bad"></span>Not connected';
      $('lp-repos').innerHTML = 'Connect GitHub: run <code>gh auth login</code> in a terminal, or paste a token.';
      form.classList.remove('hidden');
    }
    // New here: a two-step card until GitHub is connected and at least one coding agent is ready.
    const setup = $('lp-setup');
    setup.classList.toggle('hidden', !!(me.connected && me.agentsReady));
    $('lp-setup-gh').classList.toggle('done', me.connected);
    $('lp-setup-agent').classList.toggle('done', !!me.agentsReady);
    if (!me.connected) $('lp-repos').innerHTML = ''; // the setup card says how
    // No GitHub: say what the city holds meanwhile (asking also gets the logos ready before you enter).
    $('lp-showcase').classList.add('hidden');
    if (!me.connected) api.showcase().then(({ repos }) => {
      if (!repos.length || me?.connected) return;
      const [a, b, c] = repos.map((r) => r.name);
      $('lp-showcase').innerHTML = `<b>No GitHub needed to look around.</b> The city is filled with ${repos.length} famous open-source projects (${[a, b, c].filter(Boolean).map(esc).join(', ')} and more) you can walk into, until you connect your own.`;
      $('lp-showcase').classList.remove('hidden');
    }).catch(() => { /* an older server: the hero is fine without it */ });
    // Sign in with GitHub (device flow), where this copy has it set up.
    const login = $('gh-login'), loginBtn = $('gh-login-btn') as HTMLButtonElement, loginCode = $('gh-login-code');
    login.classList.toggle('hidden', !!me.connected || !me.githubLogin);
    if (!me.connected && me.githubLogin) $('lp-setup-gh').querySelector('small')!.innerHTML = 'Sign in above, run <code>gh auth login</code>, or paste a token.';
    loginBtn.onclick = async () => {
      loginBtn.disabled = true;
      loginBtn.textContent = 'Waiting for GitHub';
      try {
        me = await signInWithGitHub('landing', ({ code, url }) => {
          loginCode.innerHTML = `Enter <b class="lp-code">${esc(code)}</b> on GitHub (it's copied). <a href="${esc(url)}" target="_blank" rel="noopener">Open GitHub</a>`;
        });
        loginCode.textContent = '';
        connect();
      } catch (err) {
        loginCode.textContent = (err as Error).message;
      } finally {
        loginBtn.disabled = false;
        loginBtn.textContent = 'Sign in with GitHub';
      }
    };
    form.onsubmit = async (e) => {
      e.preventDefault();
      const token = ($('token-input') as HTMLInputElement).value.trim();
      if (!token) return;
      try { me = await api.saveToken(token); track('github_connected', { from: 'landing' }); } catch (err) { $('lp-repos').textContent = String((err as Error).message); return; }
      connect();
    };
  };
  connect();
}

/**
 * Each card's picture is the city's own map, drawn by the game's map painter at a third of the card's size and
 * shown with hard pixels, like the world itself. The Default City's map comes from the same place as the real ones.
 */
function paintCityMaps(root: HTMLElement) {
  let worker: Worker | null = null;
  let seq = 0;
  const waiting = new Map<number, (bitmap: ImageBitmap | null) => void>();
  const stop = () => { worker?.terminate(); worker = null; waiting.clear(); };
  try {
    worker = new Worker(new URL('../ui/tilemap.worker.ts', import.meta.url), { type: 'module' });
  } catch { return { stop }; }
  worker.onmessage = (e: MessageEvent<TileRes>) => { waiting.get(e.data.id)?.(e.data.bitmap); waiting.delete(e.data.id); };
  const tile = (sz: number, x: number, y: number, px: number) => new Promise<ImageBitmap | null>((done) => {
    const id = ++seq;
    waiting.set(id, done);
    worker?.postMessage({ id, sz, x, y, dz: Math.min(sz, 14), px } satisfies TileReq);
  });
  root.querySelectorAll<HTMLButtonElement>('.lp-city').forEach((card) => {
    const choice = CITY_CHOICES.find((c) => c.id === card.dataset.city)!;
    const canvas = card.querySelector('canvas')!;
    // One picture pixel for every three on the card.
    const w = Math.max(96, Math.round((canvas.clientWidth || 360) / 3)), h = Math.round(w * 0.62);
    canvas.width = w; canvas.height = h;
    const g = canvas.getContext('2d')!;
    g.fillStyle = '#a6d3f2';
    g.fillRect(0, 0, w, h);
    const z = choice.zoom, n = 2 ** z, px = Math.ceil(w / 2.2);
    const lat = (choice.place.lat * Math.PI) / 180;
    const fx = ((choice.place.lon + 180) / 360) * n, fy = ((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2) * n;
    // The tiles under the card, with the place in its middle.
    const x0 = fx - w / 2 / px, y0 = fy - h / 2 / px;
    for (let ty = Math.floor(y0); ty <= Math.floor(y0 + h / px); ty++) for (let tx = Math.floor(x0); tx <= Math.floor(x0 + w / px); tx++) {
      void tile(z, tx, ty, px).then((bitmap) => {
        if (!bitmap) return;
        g.drawImage(bitmap, Math.round((tx - x0) * px), Math.round((ty - y0) * px));
        bitmap.close();
        canvas.classList.add('ready');
      });
    }
  });
  return { stop };
}
