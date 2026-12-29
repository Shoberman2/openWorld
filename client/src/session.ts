// Where you left off: position, heading, which building (and floor) you were in and the time of
// day. Saved to localStorage every few seconds and when the tab closes; the
// start screen offers "Continue where you left off". Agent threads already persist on the server.
import { inNewYork, placeInCity } from '../../shared/nyc.ts';
import type { GeoPlace } from '../../shared/types.ts';
import { prefs } from './prefs.ts';

const KEY = 'openworld.session';
/** Older than this, a saved session isn't offered any more. */
const MAX_AGE = 21 * 86400_000;

export interface SavedSession {
  v: 1;
  /** What the world was started with: your HQs are placed around it, so resume starts the same way. */
  start: GeoPlace;
  /** Where you were (inside a building, its door). */
  lat: number;
  lon: number;
  /** Height above the ground; > a few meters means you were flying. */
  agl: number;
  facing: number;
  inside: { kind: 'hq'; repo: string; floor: number } | { kind: 'home' } | null;
  hour: number;
  /** For the start screen: "Inside my-app HQ, floor 2" / "Times Square, New York". */
  label: string;
  /** You were down in the street or in a room, not on the map: there is a spot to go back to. */
  street?: boolean;
  savedAt: number;
}

/** The last visit, while there is one to go back to. (One of an earlier version can have been somewhere else in the world: there is no way back there.) */
export function loadSession(): SavedSession | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as SavedSession | null;
    if (!s || s.v !== 1 || !inNewYork(s.start) || !inNewYork(s) || Date.now() - s.savedAt > MAX_AGE) return null;
    return { ...s, start: placeInCity(s.start) };
  } catch {
    return null;
  }
}

const keep = (s: SavedSession) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode: no resume */ } };
/** Before the door of a project instead of in it, and under the name of the place it began in. */
const outOf = <S extends Pick<SavedSession, 'inside' | 'label' | 'start'>>(s: S): S => (s.inside?.kind === 'hq' ? { ...s, inside: null, label: s.start.name } : s);
let shut = false;
export function saveSession(s: Omit<SavedSession, 'v' | 'savedAt'>) { keep({ ...(shut ? outOf(s) : s), v: 1, savedAt: Date.now() }); }
/** Private work was just hidden: from here on the rooms of a project are none to go back to, and are not named. */
export function shutRooms() { shut = true; const s = loadSession(); if (s) keep(outOf(s)); }

/** Will the city be in the dark? By the clock on the wall if it follows that, else as it was when you were there last. */
export function darkNow(now = new Date().getHours()) {
  const hour = prefs.clock === 'real' ? now : loadSession()?.hour ?? 12;
  return hour >= 18 || hour < 6;
}

export function clearSession() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}

// The start screen arms a resume right before it starts the game, or when you ask for it; the game takes it once loaded.
let armed: SavedSession | null = null;
export function armResume(s: SavedSession) { armed = s; }
export function takeResume() { const s = armed; armed = null; return s; }

export function sessionAgo(s: SavedSession) {
  const m = (Date.now() - s.savedAt) / 60_000;
  if (m < 2) return 'just now';
  if (m < 60) return `${Math.round(m)} min ago`;
  if (m < 60 * 24) return `${Math.round(m / 60)} h ago`;
  const d = Math.round(m / 1440);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

/** The landing page used to keep a snapshot of the last frame you saw as its picture. It no longer does: clear the stored one. */
export function clearPostcard() {
  try { localStorage.removeItem('openworld.postcard'); } catch { /* private mode: nothing was stored */ }
}
