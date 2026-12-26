import { signInWithGitHub } from '../githubLogin.ts';
import { showDownloads } from '../download.ts';
import { DEMO, REPO_URL } from '../demo.ts';
import type { CityId, GeoPlace, Me, Repo } from '../../../shared/types.ts';
import { api, track } from '../api.ts';
import { esc } from '../esc.ts';
import { fetched } from '../fetched.ts';
import { Later } from './later.ts';
import { CITY_CHOICES, choiceFor, type CityChoice } from './cities.ts';
import type { TileReq, TileRes } from '../ui/tilemap.worker.ts';
import { armResume, clearPostcard, loadSession, sessionAgo } from '../session.ts';
import { onPrefs, prefs } from '../prefs.ts';
import './landing.css';

const WORLD_KEY = 'openworld.place';
const store = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

/** Where the player last started, if that was in one of the four cities (the Default City the first time). */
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
/** Asked from inside a city: start again in another one, straight past this page. */
const JUMP_KEY = 'openworld.jump';
export function jumpToCity(to: GeoPlace) {
  store(WORLD_KEY, JSON.stringify(to));
  try { sessionStorage.setItem(JUMP_KEY, JSON.stringify(to)); } catch { /* private mode: the landing opens on that city instead */ }
  location.reload();
}
function takeJump(): GeoPlace | null {
  try {
    const raw = sessionStorage.getItem(JUMP_KEY);
    sessionStorage.removeItem(JUMP_KEY);
    const to = raw ? (JSON.parse(raw) as GeoPlace) : null;
    return to && Number.isFinite(to.lat) && Number.isFinite(to.lon) ? to : null;
  } catch { return null; }
}
/** The city a start belongs to, by name: "New York City" for Times Square. */
const cityOf = (p: GeoPlace) => choiceFor(p)?.name ?? p.name;

const DEMO_URL = 'https://openworld-phi.vercel.app';
const DOWNLOAD_URL = `${REPO_URL}/releases/latest`;
// Settings come with the game's code, which is fetched after this page is up. What was asked for when
// its code could not be fetched is kept over the reload that tries again.
type LaterId = 'settings' | 'agents';
const LATER_KEY = 'openworld.open';
const doc = (path: string) => `${REPO_URL}/blob/main/${path}`;
const guide = (anchor: string) => `${REPO_URL}#${anchor}`;

/** One idea each: a statement, a line or two, then a picture of the app doing it. */
const SAYS: { id?: string; title: string; body: string; said?: string[]; img: string; tall?: number; alt: string }[] = [
  {
    id: 'lp-how', title: 'Every Agent Has A Desk',
    body: 'Work in SSHCode, Claude Code, Codex or Grok Build as you do now, and someone shows up in the city for each session. A speech bubble says which step it is on. A yellow one needs you, in the app it came from.',
    img: 'agents', alt: 'The city from above. Each working agent has a comic speech bubble with its project and current step, and one in yellow is asking for input.',
  },
  {
    title: 'Back To The Work In A Click',
    body: 'Pick an agent, its bubble or the Chairman to see who is working. Then open the thread in SSHCode or Codex, or copy its ID for your terminal.',
    img: 'chairman', alt: 'The Chairman at a wooden desk in a candlelit boardroom lined with books.',
  },
  {
    title: 'Say It And The City Does It',
    body: 'Press Speak and talk. Your voice is turned into words on your computer.',
    said: ['Make it night.', 'Let it snow.', 'Go to Storefront.', 'Visit the Chairman.'],
    img: 'voice', alt: 'A lit office on a street at night with snow falling, after asking for night and snow aloud.',
  },
  {
    title: 'See Which Model Is Working',
    body: 'Each agent wears the colors and the mark of the model it runs on. You choose the model in your own app, and OpenWorld needs no AI key.',
    img: 'models', tall: 874, alt: 'Five agents side by side on a street, each in the colors and mark of the model it runs on.',
  },
];

/** Asked for real, answered from the README. */
const QUESTIONS: [string, string, string?][] = [
  ['Is it free?', 'Yes. OpenWorld HQ is open source under the MIT license. It runs no AI itself, so there is nothing to pay for here. Your own AI apps cost what they already do.'],
  ['Do I need GitHub?', 'No. The city starts out filled with famous open-source projects you can walk into. In the installed app, you can connect GitHub to bring your repositories, pull requests, issues and CI into the city.'],
  ['Can I chat with agents or give them work here?', 'No. OpenWorld only shows work. You start it, answer it and stop it in your own app or terminal, and OpenWorld takes you back there.'],
  ['Can I follow my own agents in the download?', 'Not yet. The 1.0.18 downloads for Mac and Windows are an older version without Activity. Run the current source to see your sessions and go back to them.', guide('quick-start')],
  ['Where do my sessions and keys go?', 'They stay on your computer. The city shows a project, an app and a step, never what was said. OpenWorld uses no AI key: one that an earlier version saved stays in its settings file until you remove it. Your GitHub token only talks to GitHub. The web demo counts page views, the sample agents you follow and the download links you press, without knowing who you are, and the app on your computer sends none of this.'],
  ['What does the microphone hear?', 'Speech is turned into words on your computer. A command changes the city and goes nowhere else.'],
  ['Does it run on Windows or Linux?', 'Download the 1.0.18 desktop app for Windows x64 or Mac. On Linux or Windows with WSL, or for the current version, run OpenWorld from source.', guide('quick-start')],
  ['What is the web demo missing?', 'Your own agents. A web page cannot see your computer, so the agents and their projects are samples. You can follow them, explore the city and change the weather by voice. On a phone you can follow agents on the city map and tap a building to go in, but walking the streets needs a keyboard. The current source shows your real sessions.', guide('quick-start')],
];

const FOOT: [string, [string, string][]][] = [
  ['Product', [['Download app', DOWNLOAD_URL], ['Web demo', DEMO_URL], ['Releases', `${REPO_URL}/releases`]]],
  ['Guides', [['Quick start', guide('quick-start')], ['See your agents', guide('see-your-agents')], ['Talk to the city', guide('talk-to-the-city')], ['Controls', guide('controls')], ['Make it yours', doc('docs/make-it-yours.md')]]],
  ['Project', [['GitHub', REPO_URL], ['Issues', `${REPO_URL}/issues`], ['Contributing', doc('CONTRIBUTING.md')], ['Security', doc('SECURITY.md')]]],
  ['Legal', [['License', doc('LICENSE')], ['Third-party notices', doc('NOTICE')], ['Credits', guide('credits')]]],
];

export function installLanding(opts: { onStart: (where: CityId | GeoPlace) => void }) {
  const root = document.getElementById('title')!;
  root.classList.add('landing');
  const theme = () => { root.dataset.theme = prefs.chatTheme === 'dark' ? 'dark' : 'light'; };
  theme();
  onPrefs(theme);
  let me: Me | null = null;
  let cards: { stop(): void } | null = null;

  root.innerHTML = `
  <nav class="lp-nav" aria-label="Main">
    <a class="lp-brand" href="#lp-top">OpenWorld HQ</a>
    <div class="lp-links" id="lp-links">
      <a href="#lp-how">How it works</a>
      <a href="#lp-places">Cities</a>
      <a href="#lp-faq">Questions</a>
      <a href="#" id="lp-nav-settings">Settings</a>
    </div>
    ${DEMO ? '' : '<div id="gh-status" class="lp-gh">Connecting to GitHub…</div>'}
    <button type="button" class="lp-pill lp-solid lp-sm" id="lp-nav-go" disabled></button>
    <button type="button" class="lp-pill lp-ghost lp-sm lp-menu" id="lp-menu" aria-expanded="false" aria-controls="lp-links">Menu</button>
  </nav>

  <p id="lp-notice" class="lp-notice hidden" role="alert"><span></span><button type="button" class="lp-pill lp-solid lp-sm">Try again</button></p>

  <header class="lp-hero" id="lp-top">
    <picture class="lp-hero-img">
      <source media="(max-width: 700px)" srcset="/landing/city-sm.webp">
      <img src="/landing/city.webp" alt="Default City from above at midday: towers downtown with parks and streets between them, and agents on their way to work" fetchpriority="high">
    </picture>
    <div class="lp-hero-copy">
      <h1>Watch Your AI Team Work</h1>
      <p class="lp-lede">${DEMO ? 'Follow sample agents to work in a 3D city.' : 'See which agent is working and which one needs you, in a city you can leave on your screen.'}</p>
      <div class="lp-cta">
        ${DEMO ? '' : '<button type="button" id="lp-resume" class="lp-pill lp-solid hidden" disabled>Continue where you left off</button>'}
        <button type="button" id="play" class="lp-pill lp-solid" disabled><span id="play-label">${DEMO ? 'See a demo' : 'Enter Default City'}</span></button>
        ${DEMO
          ? `<button class="lp-pill lp-ghost" id="lp-download" type="button" aria-haspopup="dialog">Download app</button>`
          : '<a class="lp-pill lp-ghost" id="lp-choose" href="#lp-places">Choose a city</a>'}
      </div>
      ${DEMO ? '' : '<p id="lp-resume-sub" class="lp-fine"></p>'}
    </div>
  </header>

  ${DEMO ? '<section class="lp-status" aria-label="Demo projects"><p id="lp-showcase" class="lp-repos lp-showcase hidden"></p></section>' : `<section class="lp-status" id="lp-status" aria-label="Your setup">
    <div id="gh-login" class="lp-ghlogin hidden">
      <button id="gh-login-btn" class="lp-pill lp-ghost" type="button">Sign in with GitHub</button>
      <p id="gh-login-code" class="lp-repos" aria-live="polite"></p>
    </div>
    <form id="token-form" class="lp-token hidden">
      <input id="token-input" type="password" placeholder="Paste a GitHub token (repo scope)" autocomplete="off" aria-label="GitHub token" />
      <button type="submit">Connect</button>
    </form>
    <p id="lp-repos" class="lp-repos"></p>
    <p id="lp-showcase" class="lp-repos lp-showcase hidden"></p>
    <div id="lp-setup" class="lp-setup hidden" aria-label="Set up">
      <b>Finish setting up</b>
      <ul>
        <li id="lp-setup-gh"><span class="lp-tick"></span><span><b>Connect GitHub</b><small>Run <code>gh auth login</code>, or paste a token above.</small></span></li>
        <li id="lp-setup-agent"><span class="lp-tick"></span><span><b>Work in your own app</b><small>SSHCode, Claude Code, Codex or Grok Build. Its sessions show up here by themselves.</small></span><button type="button" id="lp-setup-open" class="lp-pill lp-ghost lp-sm">See apps</button></li>
      </ul>
    </div>
  </section>`}

  ${SAYS.map((x) => `
  <section class="lp-section"${x.id ? ` id="${x.id}"` : ''}>
    <div class="lp-say">
      <h2>${esc(x.title)}</h2>
      <p>${esc(x.body)}</p>
      ${x.said ? `<p class="lp-said">${x.said.map((w) => `<span>${esc(w)}</span>`).join('')}</p>` : ''}
    </div>
    <div class="lp-frame"><img src="/landing/${x.img}.webp" width="2000" height="${x.tall ?? 1250}" alt="${esc(x.alt)}" loading="lazy" decoding="async"></div>
  </section>`).join('')}

  <section class="lp-section" id="lp-places">
    <div class="lp-say"><h2>Choose Your City</h2><p>Four places to work from. Your projects become its buildings, and your agents live and work there.</p></div>
    <div class="lp-cities" id="lp-cities">${CITY_CHOICES.map((c) => `
      <button type="button" class="lp-city" data-city="${c.id}">
        <canvas width="8" height="6" aria-hidden="true"></canvas>
        <span class="lp-city-meta"><b>${esc(c.name)}</b><span>${esc(c.line)}</span></span>
        <span class="lp-city-go">Start here</span>
      </button>`).join('')}
    </div>
  </section>

  <section class="lp-section" id="lp-faq">
    <div class="lp-say"><h2>Questions</h2></div>
    <div class="lp-faq">${QUESTIONS.map(([q, a, href]) => `
      <details><summary>${esc(q)}</summary><p>${esc(a)}${href ? ` <a href="${esc(href)}">Quick start guide</a>` : ''}</p></details>`).join('')}
    </div>
    <script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: QUESTIONS.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }).replace(/</g, '\\u003c')}</script>
  </section>

  <section class="lp-band">
    <img src="/landing/boardroom.webp" alt="" loading="lazy" decoding="async">
    <h2>Open The City And Leave It On</h2>
    <p>It keeps working while you do.</p>
    <div class="lp-cta"><button type="button" class="lp-pill lp-solid" id="lp-band-go" disabled></button></div>
  </section>

  <footer class="lp-foot">
    <div class="lp-cols">${FOOT.map(([head, links]) => `
      <div><h3>${head}</h3>${links.map(([label, url]) => `<a href="${url}" target="_blank" rel="noopener">${label}</a>`).join('')}</div>`).join('')}
    </div>
    <p class="lp-attr">Map data © OpenStreetMap contributors, © OpenMapTiles · Terrain © Mapterhorn, Copernicus · Imagery Sentinel-2 cloudless 2016 by EOX (CC BY 4.0) · Weather Open-Meteo. The marks of AI companies drawn on the agents are trademarks of their owners and only say which model is working.</p>
    <p class="lp-legal"><b>OpenWorld HQ</b>© 2026 OpenWorld contributors</p>
  </footer>`;

  const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

  // In-page links scroll the landing (it is its own scroll container), not the window.
  root.querySelectorAll<HTMLAnchorElement>('a[href^="#lp-"]').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault();
    document.querySelector(a.getAttribute('href')!)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  }));
  const notice = $('lp-notice');
  const LATER: Record<LaterId, { name: string; load: () => Promise<() => void> }> = {
    settings: { name: 'Settings', load: async () => { const m = await fetched(() => import('../ui/settings.ts')); return () => { m.openSettings(); }; } },
    // Re-check when Settings closes, so the card ticks off the step right away.
    agents: { name: 'Settings', load: async () => { const m = await fetched(() => import('../ui/settings.ts')); return () => { m.openSettings('agents').onClose(() => void connect()); }; } },
  };
  // Nothing opens over a city that has been started, either: that cancels what is still on its way.
  const later = new Later<LaterId>({
    busy: (busy) => {
      if (!busy) { root.removeAttribute('aria-busy'); return; }
      notice.classList.add('hidden');
      root.setAttribute('aria-busy', 'true');
    },
    failed: (what, why) => {
      console.error(why);
      // It may have stopped halfway: what is there of it goes, it would cover the way on.
      document.querySelector<HTMLButtonElement>('#panel-root .panel .close')?.click();
      // A script or stylesheet that failed once may not be asked for again by this page: a fresh page does.
      notice.querySelector('span')!.textContent = `${LATER[what].name} did not open. Check your connection.`;
      notice.classList.remove('hidden');
      const again = notice.querySelector<HTMLButtonElement>('button')!;
      again.onclick = () => { try { sessionStorage.setItem(LATER_KEY, what); } catch { /* private mode: it only reloads */ } location.reload(); };
      again.focus();
    },
  });
  const openLater = (what: LaterId) => later.open(what, LATER[what].load);
  $('lp-nav-settings').addEventListener('click', (e) => { e.preventDefault(); void openLater('settings'); });
  // On a phone the links live in a sheet under the bar: it closes on a link, on Escape and on the button.
  const nav = root.querySelector<HTMLElement>('.lp-nav')!;
  const menu = $<HTMLButtonElement>('lp-menu');
  const setMenu = (open: boolean) => {
    nav.classList.toggle('open', open);
    menu.setAttribute('aria-expanded', String(open));
    menu.textContent = open ? 'Close' : 'Menu';
  };
  menu.addEventListener('click', () => setMenu(!nav.classList.contains('open')));
  $('lp-links').addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('a')) setMenu(false); });
  root.addEventListener('keydown', (e) => { if (e.key === 'Escape' && nav.classList.contains('open')) { setMenu(false); menu.focus(); } });
  if (DEMO) {
    $('lp-download').addEventListener('click', showDownloads);
    root.querySelector<HTMLAnchorElement>(`.lp-foot a[href="${DOWNLOAD_URL}"]`)?.addEventListener('click', (event) => {
      event.preventDefault();
      showDownloads();
    });
  } else $('lp-setup-open').addEventListener('click', () => { void openLater('agents'); });
  root.addEventListener('scroll', () => nav.classList.toggle('solid', root.scrollTop > 24), { passive: true });

  // No GitHub yet is fine: the world works without it, and your repos move in once you connect.
  const go = (where: CityId | GeoPlace) => {
    if (typeof where !== 'string') store(WORLD_KEY, JSON.stringify(where));
    cards?.stop();
    cards = null;
    later.cancel();
    opts.onStart(where);
  };

  // ---- hero
  const first = DEMO ? CITY_CHOICES[0].place : lastStart();
  if (!DEMO) $('play-label').textContent = `Enter ${cityOf(first)}`;
  $('play').addEventListener('click', () => go(first));
  // A link into a project (?repo=…) skips the title screen: straight into the world, then the building.
  if (new URLSearchParams(location.search).get('repo')) setTimeout(() => go(first), 0);
  // Sent here by the city switcher: no title screen, straight into the city that was picked.
  const jump = takeJump();
  if (jump) { root.classList.add('jumping'); setTimeout(() => go(jump), 0); }
  // A saved session: continuing is the main button; the start place becomes "Start fresh".
  const saved = DEMO ? null : loadSession();
  /** Where that was. A project's building is only named once it is known that private projects are not hidden. */
  const whereLeft = (named: boolean) => { if (saved) $('lp-resume-sub').textContent = `${named || saved.inside?.kind !== 'hq' ? saved.label : 'Inside a project HQ'} · ${sessionAgo(saved)}`; };
  const resume = () => { if (!saved) return; armResume(saved); go(saved.start); };
  if (saved) {
    root.classList.add('resume');
    $('lp-resume').classList.remove('hidden');
    whereLeft(false);
    $('play').classList.replace('lp-solid', 'lp-ghost');
    $('play-label').textContent = `Start fresh in ${cityOf(first)}`;
    root.querySelector('.lp-hero .lp-cta > a')!.remove();
    $('lp-resume').addEventListener('click', resume);
  }
  // The bar at the top and the band at the bottom repeat the main button, in the same words.
  for (const id of ['lp-nav-go', 'lp-band-go']) {
    $(id).textContent = DEMO ? 'See a demo' : saved ? 'Continue where you left off' : `Enter ${cityOf(first)}`;
    $(id).addEventListener('click', saved ? resume : () => go(first));
  }
  clearPostcard();

  // ---- the four cities
  // A city you have started in before keeps the exact spot you chose there: your buildings stand around it.
  const placeOf = (c: CityChoice) => (choiceFor(first)?.id === c.id ? first : c.place);
  const current = choiceFor(saved?.start && typeof saved.start !== 'string' ? saved.start : first)?.id;
  root.querySelectorAll<HTMLButtonElement>('.lp-city').forEach((b) => {
    const c = CITY_CHOICES.find((x) => x.id === b.dataset.city)!;
    if (c.id === current) { b.classList.add('on'); b.querySelector('.lp-city-go')!.textContent = saved ? 'Start fresh here' : 'Start here'; }
    b.addEventListener('click', () => go(placeOf(c)));
  });
  cards = paintCityMaps(root);

  // Asked for before a reload that tried again.
  let kept: string | null = null;
  try { kept = sessionStorage.getItem(LATER_KEY); sessionStorage.removeItem(LATER_KEY); } catch { /* private mode */ }
  if (!jump && kept && Object.hasOwn(LATER, kept)) { const what = kept as LaterId; setTimeout(() => void openLater(what), 0); }

  // The public build never asks about a GitHub session, even when an old browser save exists.
  if (DEMO) {
    for (const id of ['play', 'lp-nav-go', 'lp-band-go']) $<HTMLButtonElement>(id).disabled = false;
    api.showcase().then(({ repos }) => {
      if (!repos.length) return;
      const names = repos.slice(0, 3).map((repo) => esc(repo.name)).join(', ');
      $('lp-showcase').innerHTML = `<b>Explore ${repos.length} open-source projects.</b> Visit ${names} and more in the demo city.`;
      $('lp-showcase').classList.remove('hidden');
    }).catch(() => {});
    return;
  }

  // ---- GitHub
  const connect = async () => {
    const status = $('gh-status'), form = $('token-form');
    try { me = await api.me(); } catch {
      status.innerHTML = '<span class="dot bad"></span>Server not running';
      $('lp-repos').innerHTML = 'Start the local server with <code>npm start</code>, then reload.';
      return;
    }
    for (const id of ['play', 'lp-resume', 'lp-nav-go', 'lp-band-go']) $<HTMLButtonElement>(id).disabled = false;
    whereLeft(!me.hidePrivate);
    if (me.demo) {
      // The website: nothing to connect here. Say what the city holds and how to get your own.
      status.innerHTML = '<span class="dot"></span>Web demo';
      form.classList.add('hidden');
      $('lp-setup').classList.add('hidden');
      $('lp-repos').innerHTML = `Your own repos become buildings when you run OpenWorld on your computer: <a href="${REPO_URL}" target="_blank" rel="noopener">get it on GitHub</a>.`;
      api.showcase().then(({ repos }) => {
        if (!repos.length) return;
        const [a, b, c] = repos.map((r) => r.name);
        $('lp-showcase').innerHTML = `<b>Walk into famous open-source projects.</b> The city is home to ${repos.length} of them (${[a, b, c].filter(Boolean).map(esc).join(', ')} and more): stop at reception or a desk to read about their latest work.`;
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
      form.classList.toggle('hidden', me.canConnect === false);
    }
    // New here: a two-step card until GitHub is connected and there is an AI app on this computer.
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
    login.classList.toggle('hidden', !!me.connected || !me.githubLogin || me.canConnect === false);
    if (me.canConnect === false) $('lp-setup-gh').querySelector('small')!.textContent = 'Do this on the computer running OpenWorld.';
    else if (!me.connected && me.githubLogin) $('lp-setup-gh').querySelector('small')!.innerHTML = 'Sign in above, run <code>gh auth login</code>, or paste a token.';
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
