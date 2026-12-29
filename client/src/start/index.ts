// What OpenWorld opens with on your own computer: a start screen over the city, which is loaded behind it meanwhile. First a
// picture is there, then the city itself, and going in is one glide of its camera (city/overlook.ts). Straight past it leads
// a link into a project, a place that was picked inside of the city, a page that loaded itself again, and the choice in
// Settings to open on the city. With `?page` in the address nothing is loaded before you go in: the way back when a city does
// not open. (The website has a page of its own: landing/.)
import type { GeoPlace, Me } from '../../../shared/types.ts';
import { besides, sameSpot } from '../../../shared/nyc.ts';
import { api, providers } from '../api.ts';
import '../design/theme.ts';
import { icon } from '../design/icons.ts';
import { operatorSvg } from '../design/operator.ts';
import { esc } from '../esc.ts';
import { searchPlaces } from '../earth/search.ts';
import { fetched } from '../fetched.ts';
import { Later } from '../landing/later.ts';
import { loading } from '../loading.ts';
import { prefs } from '../prefs.ts';
import { armResume, clearPostcard, darkNow, loadSession, sessionAgo } from '../session.ts';
import { goingOn, linked, type Begun, type Front, type Lobby, type Way } from './lobby.ts';
import { choices, comeBack, home, jumpTo, matching, pictureOf, settle, takeBack, takeJump, thisPlace, visitIn, type Choice } from './where.ts';
import './start.css';

export function installStart(opts: { onStart: (where: GeoPlace, how?: Begun) => void }) {
  const root = document.getElementById('title')!, query = new URLSearchParams(location.search), saved = loadSession();
  /** The street or the room you were in. The map has no spot to go back to. */
  const left = saved?.street ? saved : null;
  clearPostcard();
  const go = (where: GeoPlace, how?: Begun) => { settle(where); opts.onStart(where, how); };

  // ---- straight past it
  const jump = takeJump(), back = takeBack(), stands = back ? thisPlace() : home(), there = query.get('repo') ? null : visitIn(back ? left : prefs.startView === 'street' ? saved : null, stands);
  if (jump || back || query.get('repo') || query.get('view') || !query.has('page') && prefs.startView !== 'start') {
    root.classList.add('jumping');
    setTimeout(() => {
      // (Once more is the same page again, and only the picked place has to be said once more.)
      if (jump) { go(jump, { again: () => jumpTo(jump) }); return; }
      if (there) armResume(there);
      // (Who comes back is where they were, and that changes nothing for the next time.)
      (back ? opts.onStart : go)(there?.start ?? stands);
    }, 0);
    return;
  }

  // ---- the menu
  const at = home();
  let me: Me | null = null, city: (() => Front) | null = null, enter: (() => void) | null = null, chosen: Way | null = null, begun = false, up = true;
  let tick: ReturnType<typeof setInterval> | undefined;
  document.body.classList.add('at-start');
  root.className = 'screen so ows';
  root.setAttribute('aria-label', 'OpenWorld');
  const row = (go: string, label: string, side = '', small = '') => `<li><button type="button" data-go="${go}"><span class="ows-label">${esc(label)}${small && `<small>${esc(small)}</small>`}</span><span class="ows-side">${esc(side)}</span></button></li>`;
  root.innerHTML = `
    <div class="ows-picture on" aria-hidden="true"></div><div class="ows-shade" aria-hidden="true"></div>
    <div class="ows-body">
      <div class="ows-menu">
        ${operatorSvg(60)}
        <h1>OpenWorld</h1>
        <p class="ows-now" role="status">Getting the city ready</p>
        <button type="button" class="ows-go" id="play">Enter the city</button>
        <ul>${left ? row('resume', 'Continue where you left off', '', ' ') : ''}${row('places', 'Where to', at.name)}${row('settings', 'Settings')}</ul>
      </div>
      <div class="ows-menu ows-places" hidden>
        <h2 id="ows-where">Where To?</h2>
        <form role="search"><input type="search" name="where" maxlength="120" autocomplete="off" enterkeyhint="search" placeholder="Address or place" aria-label="Find a place in New York"><button type="submit">Search</button></form>
        <p class="ows-found" role="status"></p>
        <ul aria-labelledby="ows-where"></ul>
        <button type="button" class="ows-back" data-go="menu">Back</button>
      </div>
      <p class="ows-foot"></p>
    </div>`;
  const $ = <T extends HTMLElement = HTMLElement>(what: string) => root.querySelector<T>(what)!;
  const [menu, places] = root.querySelectorAll<HTMLElement>('.ows-menu'), now = $('.ows-now'), foot = $('.ows-foot'), main = $<HTMLButtonElement>('.ows-go');
  const button = (go: string) => root.querySelector<HTMLButtonElement>(`[data-go="${go}"]`), side = (go: string, text: string) => { const el = button(go)?.querySelector('.ows-side'); if (el && el.textContent !== text) el.textContent = text; };
  /** (On a phone a new line begins with a sentence.) */
  const say = (text: string) => { if (now.textContent !== text) now.innerHTML = text.split(/(?<=\.) /).map((x) => `<span>${esc(x)}</span>`).join(' '); };
  /** The picture of New York behind the words, until the city itself is there. */
  const picture = $('.ows-picture');
  picture.style.backgroundImage = pictureOf(darkNow());

  /** Where you were. A project's building is only named once the city is there, which knows at any time whether private work is hidden. */
  const was = (hidden: boolean) => { if (left) button('resume')!.querySelector('small')!.textContent = `${hidden && left.inside?.kind === 'hq' ? 'Inside a project' : left.label} · ${sessionAgo(left)}`; };
  let hid = true;
  was(hid);
  const draw = () => {
    if (!city) return;
    const view = city();
    say(goingOn(view));
    // (What is linked goes at once, and is asked for anew.)
    if (view.hidden !== hid) { hid = view.hidden; was(hid); foot.textContent = ''; void tellLinks(); }
  };
  /** What is linked: asked once the city is there, so that it does not wait for this. */
  const tellLinks = async () => {
    const all = await providers.connections().catch(() => null);
    if (!all || !up) return;
    foot.textContent = all.hidden || city?.().hidden ? '' : linked([...(city?.().studio ? ['Operations'] : []), ...all.apps.map((a) => a.name), ...(me?.connected ? ['GitHub'] : [])]) || 'Start Claude Code, Codex or another coding app, and its agents show up here.';
  };

  // ---- the way in
  const lobby: Lobby = {
    ready: (view) => new Promise((go) => {
      city = view;
      enter = go;
      if (chosen) { leave(); return; }
      picture.classList.remove('on');
      draw();
      tick = setInterval(draw, 1000);
      if (hid) void tellLinks();
    }),
    wanted: (run) => { if (chosen) run(); else asked = run; },
  };
  let asked = () => { /* Nobody waits for that. */ };
  /** Loaded behind the menu, or right away: where that was picked. Once more it is there as well, straight in when you had asked for that. */
  const load = (place: GeoPlace) => { begun = true; go(place, { lobby, again: () => { if (!chosen) location.reload(); else if (chosen === 'resume') comeBack(); else jumpTo(place); } }); };
  const begin = () => { if (!begun) load(at); };
  function leave() {
    if (!up || !chosen) return;
    up = false;
    clearInterval(tick);
    later.cancel();
    document.body.classList.remove('at-start');
    document.body.classList.add('just-in');
    root.classList.add('leaving');
    root.inert = true;
    setTimeout(() => { root.classList.add('hidden'); root.replaceChildren(); document.body.classList.remove('just-in'); }, 1100);
    enter?.();
  }
  /** Before the city is ready its steps come to the front, over the same picture. */
  const wait = (start: () => void) => { root.classList.add('waited'); start(); loading.front(); };
  const press = (way: Way) => {
    if (!up) return;
    if (way === 'resume' && left) {
      // (That began somewhere else: another page.)
      if (!sameSpot(left.start, at)) { settle(left.start); comeBack(); return; }
      armResume(left);
    }
    chosen = way;
    asked();
    if (city) leave(); else wait(begin);
  };

  // ---- Settings come with the game's code, which is fetched after this page is up
  const later = new Later<'settings'>({
    busy: (busy) => { root.toggleAttribute('aria-busy', busy); side('settings', busy ? 'Opening' : ''); },
    failed: (_, why) => {
      console.error(why);
      // It may have stopped halfway: what is there of it goes, it would cover the way on. (And a script that failed once may not be asked for again by this page.)
      document.querySelector<HTMLButtonElement>('#panel-root .panel .close')?.click();
      say('Settings did not open. Reload the page and try again.');
    },
  });
  const settings = () => later.open('settings', async () => {
    const m = await fetched(() => import('../ui/settings.ts'));
    return () => { m.openSettings().onClose(() => { if (up) button('settings')?.focus(); }); };
  });

  // ---- Where to: the places everybody knows, and any address in the city. Typing goes through the list. The map service is asked
  // when you search, and not with every letter: that is what it asks for (its usage policy).
  const find = $<HTMLInputElement>('.ows-places input'), found = $('.ows-found'), list = $('.ows-places ul'), all = choices(at);
  let shown: Choice[] = [], asking = 0;
  const offer = (some: Choice[], text = '') => {
    shown = some;
    found.textContent = text;
    list.innerHTML = some.map((c, i) => `<li><button type="button" data-place="${i}"${c.here ? ' aria-current="true"' : ''}><span class="ows-label">${esc(c.name)}<small>${esc(c.short)}</small></span>${c.here ? icon('check', 20) : ''}</button></li>`).join('');
    list.scrollTop = 0;
  };
  const typed = () => { asking++; const some = matching(all, find.value); offer(some, some.length ? '' : 'Search all of New York for it.'); };
  const search = async () => {
    const q = find.value.trim(), id = ++asking;
    if (!q) return;
    const known = matching(all, q);
    offer(known, 'Searching');
    try {
      const more = (await searchPlaces(q)).filter((p) => !known.some((k) => k.name === p.name || sameSpot(k.place, p)));
      if (id !== asking) return;
      offer([...known, ...more.map((p) => ({ name: p.name, short: besides(p), place: p, here: false }))], known.length || more.length ? '' : 'Nothing found in New York City.');
    } catch { if (id === asking) offer(known, 'The search did not answer. Try again.'); }
  };
  find.addEventListener('input', typed);
  $('.ows-places form').addEventListener('submit', (e) => { e.preventDefault(); void search(); });
  const showPlaces = (on: boolean) => {
    menu.hidden = on;
    places.hidden = !on;
    root.classList.toggle('choosing', on);
    if (!on) { button('places')!.focus(); return; }
    find.value = '';
    typed();
    // (On a phone the keyboard would cover the list.)
    if (matchMedia('(pointer: coarse)').matches) (list.querySelector<HTMLElement>('[aria-current]') ?? find).focus(); else find.focus();
  };
  /** (Another place is another page: one world lives on each.) */
  const pick = (c: Choice) => { if (c.here) press('city'); else if (begun) jumpTo(c.place); else { chosen = 'city'; wait(() => load(c.place)); } };
  main.addEventListener('click', () => press('city'));
  root.addEventListener('click', (e) => {
    const place = (e.target as HTMLElement).closest<HTMLElement>('[data-place]')?.dataset.place;
    if (place) { pick(shown[Number(place)]); return; }
    const what = (e.target as HTMLElement).closest<HTMLElement>('[data-go]')?.dataset.go;
    if (what === 'resume') press(what);
    else if (what === 'places' || what === 'menu') showPlaces(what === 'places');
    else if (what === 'settings') void settings();
  });
  // The keys: up and down the menu, and none of them for the city behind it. (Settings, and what the loading screen has to say, have the keyboard while they are open.)
  window.addEventListener('keydown', (e) => {
    if (!up || document.body.classList.contains('settings-open') || (document.getElementById('loading') as HTMLDialogElement).open) return;
    e.stopImmediatePropagation();
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const all = [...root.querySelectorAll<HTMLElement>('button, input')].filter((b) => b.checkVisibility()), i = all.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); all[i < 0 ? 0 : (i + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length].focus(); }
    else if (e.key === 'Enter' && i < 0) { e.preventDefault(); all[0].click(); }
    else if (e.key === 'Escape' && !places.hidden) { e.preventDefault(); showPlaces(false); }
  }, true);
  // (Two fingers here are not for the size of the page: they are how you move in the city, a moment later.)
  root.addEventListener('wheel', (e) => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });

  main.focus();
  api.me().then((m) => {
    me = m;
  }, () => { if (up && !city) say('OpenWorld does not answer. Start it again, then reload this page.'); });
  if (!query.has('page')) setTimeout(begin, 0); else say('The city loads when you go in.');
}
