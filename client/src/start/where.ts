// Where in New York you start, kept in this browser, and the ways past the first page: straight to another part of the city, or
// back into this one when the page has loaded itself again.
import { CITY_PLACES, START_PLACE, besides, cityPlaceAt, inNewYork, placeInCity, sameSpot } from '../../../shared/nyc.ts';
import type { GeoPlace } from '../../../shared/types.ts';

const HOME = 'openworld.place', HERE = 'openworld.here', JUMP = 'openworld.jump', INSIDE = 'openworld.inside';
/** What is only for this window. `take`: and only until it is read. (In a private window there may be no room for it: then a start is a start.) */
const own = {
  put(key: string, value: string) { try { sessionStorage.setItem(key, value); } catch { /* It starts as any other time. */ } },
  get(key: string) { try { return sessionStorage.getItem(key); } catch { return null; } },
  take(key: string) { const kept = own.get(key); try { sessionStorage.removeItem(key); } catch { /* Nothing was kept. */ } return kept; },
};

const read = (kept: string | null): GeoPlace => { try { return placeInCity(JSON.parse(kept ?? 'null')); } catch { return START_PLACE; } };
/** Where you start. (An earlier version may have kept a city somewhere else in the world, or one that was made up: from then on it is where a first visit begins.) */
export const home = (): GeoPlace => {
  try {
    const kept = localStorage.getItem(HOME), at = read(kept);
    if (kept && kept !== JSON.stringify(at)) localStorage.setItem(HOME, JSON.stringify(at));
    return at;
  } catch { return START_PLACE; }
};
/** From now on it is there, and this window is too. */
export const settle = (at: GeoPlace) => { try { localStorage.setItem(HOME, JSON.stringify(at)); } catch { /* A private window forgets it. */ } own.put(HERE, JSON.stringify(at)); };
/** Where this window is, or on its way to. (You can have moved in another window since.) */
export const thisPlace = (): GeoPlace => { const kept = own.get(HERE); return kept ? read(kept) : home(); };
/** The visit to go on with: the one there is, when that began here. (Somebody who picked another place is in none of it yet, also when that one has not opened so far.) */
export const visitIn = <V extends { start: GeoPlace }>(visit: V | null, at: GeoPlace): V | null => (visit && sameSpot(visit.start, at) ? visit : null);

export interface Choice { name: string; short: string; place: GeoPlace; here: boolean }
/** The places to start in, and before them an address of your own when that is where you are. */
export const choices = (at = home()): Choice[] => [
  ...(cityPlaceAt(at) ? [] : [{ name: at.name, short: besides(at), place: at, here: true }]),
  ...CITY_PLACES.map((c) => ({ name: c.place.name, short: c.short, place: c.place, here: sameSpot(c.place, at) })),
];
/** Those with these words in them: every word that was typed begins one of theirs. The ones that are called so come first. */
export function matching(all: readonly Choice[], typed: string): Choice[] {
  const words = (text: string) => text.toLowerCase().normalize('NFD').replace(/[^a-z0-9 ]+/g, ' ').split(' ').filter(Boolean), asked = words(typed);
  const said = (text: string) => { const has = words(text); return asked.every((w) => has.some((h) => h.startsWith(w))); };
  return all.filter((c) => said(`${c.name} ${c.short} ${c.place.label}`)).sort((a, b) => Number(said(b.name)) - Number(said(a.name)));
}

/** The picture of New York that is there until the city itself is drawn, as a stylesheet names it. */
export const pictureOf = (night: boolean) => `url("/start/nyc${night ? '-night' : ''}.webp")`;

/** Asked from inside of the city, or on the start screen: open somewhere else in it, straight past the first page. */
export function jumpTo(to: GeoPlace) {
  settle(to);
  own.put(JUMP, JSON.stringify({ to }));
  location.reload();
}
export function takeJump(): GeoPlace | null {
  try {
    const { to } = JSON.parse(own.take(JUMP) ?? '{}') as { to?: GeoPlace };
    return to && inNewYork(to) ? placeInCity(to) : null;
  } catch { return null; }
}

let arrived = false;
/** You have arrived in the city, and where you are is kept from here on: loading the page again leads back there, not to the start screen. */
export const goneIn = () => { arrived = true; own.put(INSIDE, 'in'); };
/** Load the page again and open right where this one is: for a setting that the city is built with, or another try. */
export function comeBack(load = () => location.reload()) { own.put(INSIDE, 'back'); load(); }
/** Another try, when something stopped: back to where you are, or, before you were anywhere, `sameWay` once more. (What is kept is the last visit then, and not this one.) */
export const tryAgain = (sameWay: () => void) => () => { if (arrived) comeBack(); else sameWay(); };
/** Something that the city is built with was changed: the page loads again, and is where it was. */
export const rebuild = (load = () => location.reload()) => { if (document.body.classList.contains('at-start')) load(); else comeBack(load); };
/** Is this page one that comes back? (Then it is one that is loaded again as well, should somebody do that before you have arrived.) */
export function takeBack(again = (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type === 'reload') {
  const was = own.take(INSIDE), back = was === 'back' || was === 'in' && again;
  if (back) own.put(INSIDE, 'in');
  return back;
}
