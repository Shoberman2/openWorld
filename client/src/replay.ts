// "Replay history": the building of one of your own GitHub repos goes up over its real history (history.ts) while the film
// camera (cinema.ts) goes around it. It is asked for in a building that is opened up. You are brought to its door, its history
// is read meanwhile, and it plays. Escape ends it at any moment, and so does hiding private projects, unless the repo is known
// to be public. At the end the camera, the mouse and the time of day are as they were.
import type { Repo, RepoHistory } from '../../shared/types.ts';
import { api, track } from './api.ts';
import { Cinema, filmTarget, makeShot, type FilmPart, type FilmWorld } from './cinema.ts';
import { DEMO } from './demo.ts';
import type { DayNight, Engine } from './engine.ts';
import { esc, why } from './esc.ts';
import { HistoryReplay, replaySeconds, type ReplayDeps } from './history.ts';
import type { Input } from './input.ts';
import type { Site } from './place.ts';
import { toast, workToast } from './ui/panel.ts';
import { projects } from './work/projects.ts';
import { mayShow } from './work/publicRepos.ts';
import './ui/replay.css';

export interface ReplayCity extends ReplayDeps {
  engine: Engine;
  input: Input;
  dayNight: DayNight;
  /** The buildings that are in the city now. */
  sites: () => Site[];
  world: FilmWorld;
  film: ReplayDeps['film'] & { parts(repo: string): FilmPart[] };
  /** To the doorstep of a building, out of the room or the map you are in. */
  travelTo: (s: Site) => Promise<void>;
  /** You are in the street of your own city, and nothing is open over it. */
  free: () => boolean;
}

/**
 * Whether the history of a building can be replayed: it is that of one of your own GitHub repos, and that may be shown now.
 * (The web demo has no GitHub to ask.)
 */
export const mayReplay = (repo: Repo) => !DEMO && !repo.showcase && !repo.localideProject && !repo.chatProject && !repo.business && mayShow(repo.name);

/** The detailed city streams in around you once you are there: how long it has for that. */
const SETTLE = 1200;

export function installReplay(d: ReplayCity) {
  const cinema = new Cinema(d.engine.camera), chip = document.createElement('div');
  chip.className = 'ow-replay-chip ow-cine';
  chip.hidden = true;
  document.body.append(chip);
  /** The one that was asked for, until it is over. `note`: what is said until it plays. */
  let on: { repo: Repo; note: HTMLElement } | null = null;

  /** Ends it, wherever it is: on the way there, while GitHub is asked, or playing. */
  function stop() {
    on?.note.remove();
    on = null;
    cinema.stop();
  }

  async function play(from: Site) {
    const { repo } = from;
    if (cinema.active || !mayReplay(repo)) return;
    // One that is still on its way gives way.
    stop();
    const mine = on = { repo, note: toast('Getting its history from GitHub. <b>Esc</b> to stop.', 60_000) };
    const go = async () => { await d.travelTo(from); await new Promise((ok) => { setTimeout(ok, SETTLE); }); };
    try {
      const [history] = await Promise.all([api.history(repo.name), go()]);
      // Ended meanwhile, and there may be another one by now: this one says and does nothing more.
      if (on !== mine) return;
      // (The building can have been put up anew.)
      const site = d.sites().find((s) => s.repo.name === repo.name);
      if (!site || !d.free()) throw new Error('you have to be at the building, with nothing else open.');
      mine.note.remove();
      await film(site, history);
    } catch (e) {
      if (on !== mine) return;
      // What went wrong can have a private name in it.
      if (projects.hidden) toast("Couldn't replay the history."); else workToast(`Couldn't replay the history: ${esc(why(e))}`);
    }
    if (on === mine) stop();
  }

  async function film(site: Site, history: RepoHistory) {
    const { input, dayNight } = d, { hour, speed } = dayNight, { allowPointerLock } = input, parts = d.film.parts(site.repo.name);
    const shot = makeShot(filmTarget(site, parts), d.world, d.engine.camera.aspect, replaySeconds(history));
    const show = new HistoryReplay(d, site, parts, history, shot.duration);
    const count = (time: number) => { const text = `Replaying · ${Math.max(0, Math.ceil(shot.duration - time))}s · Esc to stop`; if (chip.textContent !== text) chip.textContent = text; };
    count(0);
    chip.hidden = false;
    document.body.classList.add('cinema-mode');
    // (A click on the picture would catch the mouse, and the first Escape would only let go of that.)
    input.free();
    input.allowPointerLock = false;
    cinema.onFrame = (time, dt) => { show.update(time, dt); count(time); };
    track('history_replayed', {});
    await cinema.play(shot);

    // ---- give everything back (the camera is back already) ----
    cinema.onFrame = null;
    show.dispose();
    dayNight.hour = hour; dayNight.speed = speed;
    document.body.classList.remove('cinema-mode');
    chip.hidden = true;
    input.allowPointerLock = allowPointerLock;
    input.consumeMouse();
  }

  // While it plays the keyboard belongs to it: Escape ends it, everything else waits. Before that it is only asked for Escape,
  // and not while somebody writes.
  window.addEventListener('keydown', (e) => {
    const escape = e.code === 'Escape';
    if (cinema.active ? e.metaKey || e.ctrlKey : !on || !escape || /^(INPUT|TEXTAREA)$/.test((e.target as HTMLElement | null)?.tagName ?? '')) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (escape) stop();
  }, true);

  // Hidden meanwhile, here or in another window. (Every message on the screen goes then, so this one comes right after that.)
  projects.on(() => {
    if (!on || mayShow(on.repo.name)) return;
    stop();
    queueMicrotask(() => toast('That project is hidden now, so its history is not replayed.'));
  });

  return {
    /** It plays: the game loop calls `update` instead of moving the player's camera. */
    get busy() { return cinema.active; },
    update: (dt: number) => cinema.update(dt),
    /** Goes to a building and replays its history. */
    play,
  };
}
