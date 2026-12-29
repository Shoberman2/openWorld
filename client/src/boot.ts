// The page's first script: the first page, and nothing of the game, so the first picture is up at once. That is the start
// screen on your own computer (start/), and the page of the website in the web demo (landing/). The game (main.ts and the
// 3D engine) is fetched as soon as the page itself has loaded, ready for when the city is opened.
// Settings first: a saved quality choice must reach the URL before the engine reads it.
import './prefs.ts';
import './design/theme.ts';
import { inject } from '@vercel/analytics';
import type { GeoPlace } from '../../shared/types.ts';
import { DEMO } from './demo.ts';
import { track } from './api.ts';
import { fetched } from './fetched.ts';
import { installLanding } from './landing/index.ts';
import { loading } from './loading.ts';
import { installStart } from './start/index.ts';
import type { Begun } from './start/lobby.ts';
import { jumpTo, tryAgain } from './start/where.ts';

inject();

let game: Promise<typeof import('./main.ts')> | null = null;
const loadGame = () => (game ??= fetched(() => import('./main.ts')).catch((e) => { game = null; throw e; }));

/** Can this browser draw the city at all? Some in-app browsers and locked-down computers have no WebGL 2. */
function canDraw() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch { return false; }
}

/** Signs, maps and doors are painted once, with whatever letters are there by then: the page's own come first. Never for long. */
const letters = () => Promise.race([Promise.all(['600 16px Geist', '500 16px "Geist Mono"'].map((f) => document.fonts.load(f))).catch(() => {}), new Promise((done) => setTimeout(done, 1500))]);

let started = false;
const first = {
  /** `lobby`: the start screen is up, and the city is loaded behind it. */
  onStart: (where: GeoPlace, { lobby, again = () => location.reload() }: Begun = {}) => {
    // One world per page: a second start (a double click, a script) would run two game loops on one canvas.
    if (started) return;
    started = true;
    // Every try is counted, here and nowhere else: also one that finds no WebGL, or whose game code never arrives. (Behind the start screen it is one once somebody wants to go in.)
    let counted = false;
    const count = () => { if (!counted) { counted = true; track('session_start', { city: 'world', place: where.label || where.name }); } };
    if (lobby) lobby.wanted(count); else count();
    // A reload is the clean way to try again. The demo goes straight back to the place that was picked.
    loading.show(where, DEMO ? () => jumpTo(where) : tryAgain(again), !!lobby);
    if (!lobby) document.getElementById('title')!.classList.add('hidden');
    if (!canDraw()) { count(); loading.noWebGL(); return; }
    loading.say('Getting the city ready…');
    Promise.all([loadGame(), letters()]).then(([m]) => m.start(where, lobby)).catch((e) => {
      console.error(e);
      count();
      loading.fail('Something stopped it from loading. Check your connection and try again.', /fetch|import|load/i.test(String(e)) ? '' : String((e as Error)?.message ?? ''));
    });
  },
};
if (DEMO) installLanding(first); else installStart(first);
// (Earlier versions kept a built piece of a made-up city in this browser. Nothing reads it any more.)
try { indexedDB.deleteDatabase('openworld-tiles'); } catch { /* A private window has none. */ }

const early = () => { loadGame().catch(() => { /* Asked for again when the city is opened, which says so if it fails. */ }); };
if (document.readyState === 'complete') early(); else window.addEventListener('load', early, { once: true });
