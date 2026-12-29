// The first page of the website (the web demo). On your own computer OpenWorld opens on the start screen: start/index.ts.
import { showDownloads } from '../download.ts';
import { REPO_URL } from '../demo.ts';
import { CITY_PLACES, START_PLACE } from '../../../shared/nyc.ts';
import type { GeoPlace } from '../../../shared/types.ts';
import { api } from '../api.ts';
import { esc } from '../esc.ts';
import { fetched } from '../fetched.ts';
import { Later } from './later.ts';
import type { TileReq, TileRes } from '../ui/tilemap.worker.ts';
import { clearPostcard } from '../session.ts';
import { settle, takeJump } from '../start/where.ts';
import { onPrefs, prefs } from '../prefs.ts';
import './landing.css';

const DEMO_URL = 'https://openworld-phi.vercel.app';
const DOWNLOAD_URL = `${REPO_URL}/releases/latest`;
// Settings come with the game's code, which is fetched after this page is up. What was asked for when
// its code could not be fetched is kept over the reload that tries again.
type LaterId = 'settings';
const LATER_KEY = 'openworld.open';
const doc = (path: string) => `${REPO_URL}/blob/main/${path}`;
const guide = (anchor: string) => `${REPO_URL}#${anchor}`;

/** One idea each: a statement, a line or two, then a picture of the app doing it. */
const SAYS: { id?: string; title: string; body: string; said?: string[]; img: string; tall?: number; alt: string }[] = [
  {
    id: 'lp-how', title: 'Every Agent Has A Desk',
    body: 'Start Claude Code, Codex, Cursor or another coding agent as you always do, and someone shows up in the city for it. The card over a building says what is being done there, and when it needs you.',
    img: 'agents', alt: 'The city from above. A card over each building with somebody at work says which project it is and what is being done there. The one of Field Notes says that it needs you.',
  },
  {
    title: 'Look Inside Your Projects',
    body: 'Press a building and it opens up over the city, one floor for each team. You see who sits where and what each of them is on.',
    img: 'floors', alt: 'A building opened up over the city, floor by floor. The floors with somebody at a desk are lit, and each of them says what it is on.',
  },
  {
    title: 'One Operator For All Of Them',
    body: 'Press the face in the corner. Ask who needs you, or have it tell an agent something. It never approves anything for you.',
    img: 'bot', alt: 'The city at night with the operator open in the corner. It was asked who needs you, and shows the agent that waits for an answer.',
  },
  {
    title: 'The Way Back To Your Work',
    body: 'Pick an agent, or ask the operator for it. One button takes you to the session, in its own app or in the terminal window it runs in.',
    img: 'way', alt: 'A sample agent drives through Midtown. Its card shows the project, the task and the app where it is working.',
  },
  {
    title: 'Say It And The City Does It',
    body: 'Press the microphone and talk. Your voice is turned into words on your computer.',
    said: ['Make it night.', 'Let it snow.', 'Go to Harbor App.', 'Visit the operator.'],
    img: 'room', alt: 'The control room, after asking to visit the operator: a black robot with a headset waves from a round desk, and a board on the wall lists every project.',
  },
  {
    title: 'A Character For Every AI',
    body: 'Claude is a small sun of clay, ChatGPT a woven ring, Gemini a star of many colors, Grok a black planet. You choose the model in your own app, and OpenWorld needs no AI key.',
    img: 'models', tall: 873, alt: 'Six characters side by side on a street: a sun of clay, a woven ring around a dark glass, a star of many colors with a small twin, a black planet in its ring, a llama, and an old computer with a prompt for a face.',
  },
];

/** Asked for real, answered from the README. */
const QUESTIONS: [string, string, string?][] = [
  ['Is it free?', 'Yes. OpenWorld HQ is open source under the MIT license and has no AI of its own to pay for. When the operator has to think, it asks the AI app you are signed in to, and that counts toward your plan there.'],
  ['Do I need GitHub?', 'No. The city starts out filled with famous open-source projects you can walk into. In the installed app, you can connect GitHub to bring your repositories, pull requests, issues and CI into the city.'],
  ['Which agents does it find?', 'Claude Code, Codex, T3 Code, Cursor, GitHub Copilot, Gemini CLI, Antigravity, Grok Build, OpenCode, Zed, Cline, Goose, Kiro, Droid, Qwen Code, Crush and Kimi Code, and about 30 others while they run in a terminal. A Grok Bot shows up while it does something on your computer. Chats on a website or in the cloud are not on your computer, so they cannot be found.'],
  ['Can I give agents work from here?', 'Yes, through the operator in the desktop app. It passes on what you say, starts something new or stops a thread, by the commands each app has for that. A few apps, such as Zed and the Cursor app, have none: there it takes you to the thread. An approval or a question is always yours to answer, in the app it came from.'],
  ['Can I follow my own agents in the download?', 'Yes. OpenWorld for Mac and Windows shows your local sessions. Pick an agent to see what it is doing or return to its original app.', guide('quick-start')],
  ['Where do my sessions and keys go?', 'They stay on your computer. The city shows a project, an app, a step and a short title of the work, never what was said. Only when the operator has to think, the AI app you are signed in to gets your message, the titles of your threads and, if it has to read one, its last messages. OpenWorld uses no AI key: one that an earlier version saved stays in its settings file until you remove it. Your GitHub token only talks to GitHub.'],
  ['What does the microphone hear?', 'Speech is turned into words on your computer. A command for the city goes nowhere else. Anything else you say goes to the operator, as if you had typed it.'],
  ['Does it run on Windows or Linux?', 'Download OpenWorld for Windows x64 or Mac. On Linux or Windows with WSL, run OpenWorld from source.', guide('quick-start')],
  ['What is the web demo missing?', 'Your own agents. A web page cannot see your computer, so the agents and their projects are samples. You can follow them, explore the city and change the weather by voice. On a phone you can follow agents on the city map and tap a building to go in, but walking the streets needs a keyboard. The desktop app shows your real sessions.', guide('quick-start')],
];

const FOOT: [string, [string, string][]][] = [
  ['Product', [['Download app', DOWNLOAD_URL], ['Web demo', DEMO_URL], ['Releases', `${REPO_URL}/releases`]]],
  ['Guides', [['Quick start', guide('quick-start')], ['See your agents', guide('see-your-agents')], ['Talk to the city', guide('talk-to-the-city')], ['Controls', guide('controls')], ['Make it yours', doc('docs/make-it-yours.md')]]],
  ['Project', [['GitHub', REPO_URL], ['Issues', `${REPO_URL}/issues`], ['Contributing', doc('CONTRIBUTING.md')], ['Security', doc('SECURITY.md')]]],
  ['Legal', [['License', doc('LICENSE')], ['Third-party notices', doc('NOTICE')], ['Credits', guide('credits')]]],
];

/** The places there are cards for. */
const PLACES = ['plaza', 'times-square', 'lower-manhattan', 'harlem', 'dumbo', 'astoria'].map((id) => CITY_PLACES.find((c) => c.id === id)!);
/** How near the map on a card is. */
const CARD_ZOOM = 16;

export function installLanding(opts: { onStart: (where: GeoPlace) => void }) {
  const root = document.getElementById('title')!;
  root.classList.add('landing');
  const theme = () => { root.dataset.theme = prefs.chatTheme === 'dark' ? 'dark' : 'light'; };
  theme();
  onPrefs(theme);
  let cards: { stop(): void } | null = null;

  root.innerHTML = `
  <nav class="lp-nav" aria-label="Main">
    <a class="lp-brand" href="#lp-top">OpenWorld HQ</a>
    <div class="lp-links" id="lp-links">
      <a href="#lp-how">How it works</a>
      <a href="#lp-places">Places</a>
      <a href="#lp-faq">Questions</a>
      <a href="#" id="lp-nav-settings">Settings</a>
    </div>
    <button type="button" class="lp-pill lp-solid lp-sm" id="lp-nav-go" disabled></button>
    <button type="button" class="lp-pill lp-ghost lp-sm lp-menu" id="lp-menu" aria-expanded="false" aria-controls="lp-links">Menu</button>
  </nav>

  <p id="lp-notice" class="lp-notice hidden" role="alert"><span></span><button type="button" class="lp-pill lp-solid lp-sm">Try again</button></p>

  <header class="lp-hero" id="lp-top">
    <picture class="lp-hero-img">
      <source media="(max-width: 700px)" srcset="/landing/city-sm.webp">
      <img src="/landing/city.webp" alt="Midtown Manhattan from above at midday: the headquarters, with the face of the operator on its roof, stands among the buildings of the projects" fetchpriority="high">
    </picture>
    <div class="lp-hero-copy">
      <h1>Watch Your AI Team Work</h1>
      <p class="lp-lede">Follow sample agents to work in a 3D New York.</p>
      <div class="lp-cta">
        <button type="button" id="play" class="lp-pill lp-solid" disabled><span id="play-label">See a demo</span></button>
        <button class="lp-pill lp-ghost" id="lp-download" type="button" aria-haspopup="dialog">Download app</button>
      </div>
    </div>
  </header>

  <section class="lp-status" aria-label="Demo projects"><p id="lp-showcase" class="lp-repos lp-showcase hidden"></p></section>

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
    <div class="lp-say"><h2>Start Anywhere In New York</h2><p>From the Plaza to the last stop in Queens. Your projects move into its real buildings, and your agents live and work there.</p></div>
    <div class="lp-spots" id="lp-spots">${PLACES.map((c) => `
      <button type="button" class="lp-spot" data-place="${c.id}">
        <canvas width="8" height="6" aria-hidden="true"></canvas>
        <span class="lp-spot-meta"><b>${esc(c.place.name)}</b><span>${esc(c.short)}</span></span>
        <span class="lp-spot-go">Start here</span>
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
    <img src="/landing/night.webp" alt="" loading="lazy" decoding="async">
    <h2>Open The City And Leave It On</h2>
    <p>It keeps working while you do.</p>
    <div class="lp-cta"><button type="button" class="lp-pill lp-solid" id="lp-band-go" disabled></button></div>
  </section>

  <footer class="lp-foot">
    <div class="lp-cols">${FOOT.map(([head, links]) => `
      <div><h3>${head}</h3>${links.map(([label, url]) => `<a href="${url}" target="_blank" rel="noopener">${label}</a>`).join('')}</div>`).join('')}
    </div>
    <p class="lp-attr">Map data © OpenStreetMap contributors, © OpenMapTiles · Terrain © Mapterhorn, Copernicus · Imagery Sentinel-2 cloudless 2016 by EOX (CC BY 4.0) · Weather Open-Meteo. The marks of AI companies beside the agents are trademarks of their owners and only say which model is working.</p>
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
  $('lp-download').addEventListener('click', showDownloads);
  root.querySelector<HTMLAnchorElement>(`.lp-foot a[href="${DOWNLOAD_URL}"]`)?.addEventListener('click', (event) => {
    event.preventDefault();
    showDownloads();
  });
  root.addEventListener('scroll', () => nav.classList.toggle('solid', root.scrollTop > 24), { passive: true });

  const go = (where: GeoPlace) => {
    settle(where);
    cards?.stop();
    cards = null;
    later.cancel();
    opts.onStart(where);
  };

  $('play').addEventListener('click', () => go(START_PLACE));
  // Straight past this page: a link into a project (?repo=…), and the place that was picked inside of the city.
  const jump = takeJump();
  if (jump || new URLSearchParams(location.search).get('repo')) {
    root.classList.add('jumping');
    setTimeout(() => go(jump ?? START_PLACE), 0);
    clearPostcard();
    return;
  }
  // The bar at the top and the band at the bottom repeat the main button, in the same words.
  for (const id of ['lp-nav-go', 'lp-band-go']) {
    $(id).textContent = 'See a demo';
    $(id).addEventListener('click', () => go(START_PLACE));
  }
  clearPostcard();

  // ---- the places
  root.querySelectorAll<HTMLButtonElement>('.lp-spot').forEach((b) => {
    b.addEventListener('click', () => go(PLACES.find((x) => x.id === b.dataset.place)!.place));
  });
  cards = paintCityMaps(root);

  // Asked for before a reload that tried again.
  let kept: string | null = null;
  try { kept = sessionStorage.getItem(LATER_KEY); sessionStorage.removeItem(LATER_KEY); } catch { /* private mode */ }
  if (kept && Object.hasOwn(LATER, kept)) { const what = kept as LaterId; setTimeout(() => void openLater(what), 0); }

  for (const id of ['play', 'lp-nav-go', 'lp-band-go']) $<HTMLButtonElement>(id).disabled = false;
  api.showcase().then(({ repos }) => {
    if (!repos.length) return;
    const names = repos.slice(0, 3).map((repo) => esc(repo.name)).join(', ');
    $('lp-showcase').innerHTML = `<b>Explore ${repos.length} open-source projects.</b> Visit ${names} and more in the demo city.`;
    $('lp-showcase').classList.remove('hidden');
  }).catch(() => {});
}

/**
 * Each card's picture is the map of that part of the city, drawn by the game's map painter at a third of the card's size
 * and shown with hard pixels, like the world itself.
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
  root.querySelectorAll<HTMLButtonElement>('.lp-spot').forEach((card) => {
    const { place } = PLACES.find((c) => c.id === card.dataset.place)!;
    const canvas = card.querySelector('canvas')!;
    // One picture pixel for every three on the card.
    const w = Math.max(96, Math.round((canvas.clientWidth || 360) / 3)), h = Math.round(w * 0.62);
    canvas.width = w; canvas.height = h;
    const g = canvas.getContext('2d')!;
    g.fillStyle = '#a6d3f2';
    g.fillRect(0, 0, w, h);
    const z = CARD_ZOOM, n = 2 ** z, px = Math.ceil(w / 2.2);
    const lat = (place.lat * Math.PI) / 180;
    const fx = ((place.lon + 180) / 360) * n, fy = ((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2) * n;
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
