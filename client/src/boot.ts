// The page's first script: the landing page, and nothing of the game, so the first picture is up at once. The game
// (main.ts and the 3D engine) is fetched as soon as the page itself has loaded, ready for when the city is opened.
// Settings first: a saved quality choice must reach the URL before the engine reads it.
import './prefs.ts';
import { inject } from '@vercel/analytics';
import { DEMO } from './demo.ts';
import { track } from './api.ts';
import { fetched } from './fetched.ts';
import { installLanding, jumpToCity } from './landing/index.ts';
import { loading } from './loading.ts';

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

let started = false;
installLanding({
  onStart: (where) => {
    // One world per page: a second start (a double click, a script) would run two game loops on one canvas.
    if (started) return;
    started = true;
    // Every try is counted, here and nowhere else: also one that finds no WebGL, or whose game code never arrives.
    track('session_start', typeof where !== 'string' ? { city: 'world', place: where.label || where.name } : { city: where });
    // A reload is the clean way to try again. The demo goes straight back to the city that was picked.
    const again = () => { if (DEMO && typeof where !== 'string') jumpToCity(where); else location.reload(); };
    loading.show(typeof where === 'string' ? 'your city' : where.name, again);
    document.getElementById('title')!.classList.add('hidden');
    if (!canDraw()) { loading.noWebGL(); return; }
    loading.say('Getting the city ready…');
    loadGame().then((m) => m.start(where)).catch((e) => {
      console.error(e);
      loading.fail('Something stopped it from loading. Check your connection and try again.', /fetch|import|load/i.test(String(e)) ? '' : String((e as Error)?.message ?? ''));
    });
  },
});

const early = () => { loadGame().catch(() => { /* Asked for again when the city is opened, which says so if it fails. */ }); };
if (document.readyState === 'complete') early(); else window.addEventListener('load', early, { once: true });
