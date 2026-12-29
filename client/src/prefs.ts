// Player preferences from Settings, remembered per browser. Import this first in main.ts: the
// quality choice has to land in the URL (?q=low) before the engine and world modules read it.

export interface Prefs {
  /** The coordinates / weather / address card, top left. Off by default; it lives in Settings. */
  showLocation: boolean;
  /**
   * Graphics tier. 'auto' lets the game pick (Ultra on a capable desktop GPU, otherwise High);
   * the others are written into the URL as ?q= (low: lower resolution, smaller streaming radius).
   */
  quality: 'auto' | 'ultra' | 'high' | 'low';
  /** 0..1, applied by the sound engine. */
  volume: number;
  /** Sound is off until it is turned on in Settings (the only place it can be): `muted` starts true. */
  muted: boolean;
  /** The panels open white; dark is a choice. (Named after the chat that was once here, so that what you picked stays.) */
  chatTheme: 'light' | 'dark';
  /**
   * How the world is drawn. 'toy' is a bright model city, sharp where you look and soft around it; 'smooth'
   * is the realistic, full-resolution picture; 'animated' draws the same city like an animated film (ink
   * lines, flat bright color); 'pixel' draws it in chunky pixels.
   */
  look: 'toy' | 'smooth' | 'animated' | 'pixel';
  /** What OpenWorld opens on: the start screen, the map of the whole city with your projects, or the street where you stand. (The web demo has a page of its own first.) */
  startView: 'start' | 'map' | 'street';
  /** A desktop notification when an agent finishes or needs you while OpenWorld is in the background. Off until asked for. */
  notify: boolean;
  /** Follow work, the city's clock (a day in 24 minutes, starting from the time at the place), or the real time on your computer. */
  clock: 'work' | 'city' | 'real';
  taskBubbles: boolean;
  tourAgents: boolean;
  mapAngle: 'auto' | 'skyline' | 'overhead';
  keepWeather: boolean;
  /** The weather picked in the bar in the top left corner. 'live' follows the real weather at the place. */
  weather: 'live' | 'clear' | 'cloudy' | 'rain' | 'snow' | 'storm' | 'fog' | 'dust';
  /** Voice: what was done, and the operator's answer to what you asked aloud, are read aloud. */
  voiceReplies: boolean;
  /** Voice: the microphone stays on after it was pressed, until it is pressed again. Off: one sentence per press. */
  voiceKeep: boolean;
}

const STORE = 'ow.prefs';
const DEFAULTS: Prefs = { showLocation: false, quality: 'auto', volume: 0.8, muted: true, chatTheme: 'light', look: 'smooth', startView: 'start', notify: false, clock: 'work', taskBubbles: true, tourAgents: true, mapAngle: 'auto', keepWeather: false, weather: 'live', voiceReplies: true, voiceKeep: false };
const listeners = new Set<(p: Prefs) => void>();

function load(): Prefs {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE) || '{}');
    // Before Ultra existed every saved prefs said 'high' (the old default): that means "let the game pick".
    if (raw.quality === 'high' && !raw.tiers) raw.quality = 'auto';
    // The toy city became the look a city opens in: a look saved before that (every save wrote the default
    // of its day down) starts over from it once. A look picked since is kept.
    if (raw.looks !== 3) delete raw.look;
    // Sound became something you turn on (in Settings): a save from before that starts over silent, once.
    // Turned on since, it stays on.
    if (raw.sound !== 1) delete raw.muted;
    // The start screen came: "the map" from before that is what every save wrote down, and starts over once. "The street" had been picked, and stays.
    if (raw.starts !== 1 && raw.startView === 'map') delete raw.startView;
    return { ...DEFAULTS, ...raw };
  } catch { return { ...DEFAULTS }; }
}

export const prefs: Prefs = load();

export function setPref<K extends keyof Prefs>(key: K, value: Prefs[K]) {
  prefs[key] = value;
  try { localStorage.setItem(STORE, JSON.stringify({ ...prefs, tiers: 2, looks: 3, sound: 1, starts: 1 })); } catch { /* private mode */ }
  listeners.forEach((f) => f(prefs));
}

export function onPrefs(fn: (p: Prefs) => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Effective output level for the sound engine (0 while sound is off). */
export function soundLevel() {
  return prefs.muted ? 0 : prefs.volume;
}

// An explicit ?q= in the URL wins; otherwise the saved choice is written into it before anything reads it.
const url = new URL(location.href);
if (!url.searchParams.has('q') && prefs.quality !== 'auto') {
  url.searchParams.set('q', prefs.quality);
  history.replaceState(history.state, '', url);
}

/** Switch quality: the renderer and streaming radius are set up at load, so the page has to load again (`load`). */
export function applyQuality(q: Prefs['quality'], load: (go: () => void) => void) {
  setPref('quality', q);
  const u = new URL(location.href);
  if (q === 'auto') u.searchParams.delete('q');
  else u.searchParams.set('q', q);
  load(() => location.replace(u));
}
