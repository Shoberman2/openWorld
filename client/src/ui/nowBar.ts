// The bar in the top left corner of the city: where in New York this is, what time it is, what the weather is doing,
// and the way into Settings. The place, the time and the weather are buttons: each opens a short list to change it.
// Each new place starts on live weather unless the user keeps a manual setting.
import './nowBar.css';
import { WorkClock } from '../workClock.ts';
import type { DayNight } from '../engine.ts';
import { onPrefs, prefs, setPref } from '../prefs.ts';
import { esc } from '../esc.ts';
import { choices } from '../start/where.ts';
import type { GeoPlace } from '../../../shared/types.ts';

export interface NowBarHooks {
  dayNight: DayNight;
  working(): number;
  openSettings(): void;
  track?(name: string, props: Record<string, string | number>): void;
  /** Where the city was started. */
  home: GeoPlace;
  /** Move everything to another part of it. */
  pickPlace(to: GeoPlace): void;
  /** An address: the map, with the cursor in its search box. */
  anywhere(): void;
  /** Where else there is to go from here: the apps of Operations, or the download on the web. Last on the menu of places. */
  /** `held`: pressed with the keyboard. */
  links?(): { label: string; open(held: boolean): void }[];
  /** The whole city from above: whether that is the view now, and the way back up to it from the street. */
  cityMap?: { on(): boolean; open(): void };
}
export interface NowBar {
  el: HTMLElement;
  /** Call every frame; the words are only redrawn when they change. */
  update(dt?: number): void;
  /** The city is about to be seen: where the light follows the work, it starts in the light of now. */
  dawn(): void;
  /** Only the way back up to the city map: in a room, where the clock and the weather wait. */
  wayUp(): void;
  /** What there is to go to is not what it was: a menu that is open is made anew. */
  renew(): void;
  /** Set the time of day by name ('morning', 'midday', 'evening', 'night') or follow the real clock ('real'). */
  setTime(id: string): boolean;
  /** Set the weather by name ('live', 'clear', 'rain', …). */
  setWeather(id: string): boolean;
}

const TIMES = [
  { id: 'work', label: 'Follow agent activity', note: 'Daylight while busy, dusk at rest' },
  { id: 'real', label: 'Follow my clock', note: 'The real time where you are' },
  { id: 'morning', label: 'Morning', hour: 8 },
  { id: 'midday', label: 'Midday', hour: 12.5 },
  { id: 'evening', label: 'Evening', hour: 18.25 },
  { id: 'night', label: 'Night', hour: 22 },
] as const;
export const WEATHERS = [
  { id: 'live', label: 'Live', note: 'The real weather here' },
  { id: 'clear', label: 'Clear' },
  { id: 'cloudy', label: 'Cloudy' },
  { id: 'rain', label: 'Rain' },
  { id: 'storm', label: 'Storm' },
  { id: 'snow', label: 'Snow' },
  { id: 'fog', label: 'Fog' },
  { id: 'dust', label: 'Dust' },
] as const;
type WeatherId = typeof WEATHERS[number]['id'];

const realHour = () => { const d = new Date(); return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600; };
/** The part of the day an hour falls in. */
const partOf = (hour: number) => (hour >= 5 && hour < 11 ? 'morning' : hour >= 11 && hour < 16.5 ? 'midday' : hour >= 16.5 && hour < 20.5 ? 'evening' : 'night');

export function installNowBar(h: NowBarHooks): NowBar {
  const { dayNight } = h;
  const el = document.createElement('div');
  el.className = 'ow-now';
  // The way back up stands apart and first: from the street or a room it is the one thing everybody looks for.
  el.innerHTML = `
    ${h.cityMap ? '<button type="button" class="own-up" data-act="city-map" title="Back up to the whole city from above" hidden>Back to map<kbd>Esc</kbd></button>' : ''}
    <div class="own-rest"><div class="own-bar" role="toolbar" aria-label="City time, weather and settings">
      <button type="button" class="own-btn own-city" data-menu="city" aria-haspopup="menu" aria-expanded="false" title="Places, time and weather"></button>
      <button type="button" class="own-btn own-time" data-menu="time" aria-haspopup="menu" aria-expanded="false" title="Change the time of day"></button>
      <button type="button" class="own-btn own-wx" data-menu="weather" aria-haspopup="menu" aria-expanded="false" title="Change the weather"></button>
      <button type="button" class="own-btn own-set" data-act="settings" title="Settings" aria-label="Settings">
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round">
          <path d="M10 2h4l.7 2.5 1.7.8 2.4-1.1 2.8 2.9-1.1 2.3.7 1.7 2.3.9v3.5l-2.5.8-.8 1.7 1 2.3-2.8 2.8-2.4-1-1.6.7-.8 2.5h-4l-.8-2.5-1.6-.7-2.4 1-2.8-2.8 1-2.3-.8-1.7-2.5-.8V12l2.5-.9.8-1.7-1.1-2.3 2.8-2.9 2.4 1.1 1.7-.8Z" transform="translate(2 .4) scale(.85)"/>
          <circle cx="12" cy="12" r="3.5"/>
        </svg>
      </button>
    </div>
    <div class="own-menu" role="menu" hidden></div></div>`;
  document.body.appendChild(el);
  const timeBtn = el.querySelector<HTMLButtonElement>('.own-time')!, wxBtn = el.querySelector<HTMLButtonElement>('.own-wx')!;
  const cityBtn = el.querySelector<HTMLButtonElement>('.own-city')!, upBtn = el.querySelector<HTMLButtonElement>('.own-up');
  const menu = el.querySelector<HTMLElement>('.own-menu')!;
  let open: 'city' | 'time' | 'weather' | null = null;
  cityBtn.textContent = h.home.name;
  const places = choices(h.home);
  const theme = () => { el.dataset.theme = prefs.chatTheme; };
  theme();
  onPrefs(theme);

  // What was picked last time.
  if (prefs.weather !== 'live') dayNight.setWeather(prefs.weather);
  const work = new WorkClock();
  let count = 0, nextSample = 0;


  const weatherNow = (): WeatherId => (dayNight.weather.mode === 'live' ? 'live' : dayNight.weather.kind);
  let weatherPref = prefs.weather;
  onPrefs(() => {
    if (weatherPref === prefs.weather) return;
    weatherPref = prefs.weather;
    if (weatherNow() !== weatherPref) dayNight.setWeather(weatherPref);
  });
  const timeNow = () => (prefs.clock === 'city' ? partOf(dayNight.hour) : prefs.clock);
  const setTime = (id: string) => {
    const pick = TIMES.find((t) => t.id === id);
    if (!pick) return false;
    if ('hour' in pick) { setPref('clock', 'city'); dayNight.hour = pick.hour; }
    else setPref('clock', pick.id);
    h.track?.('time_set', { to: pick.id });
    return true;
  };
  const setWeather = (id: string) => {
    const pick = WEATHERS.find((w) => w.id === id);
    if (!pick) return false;
    dayNight.setWeather(pick.id);
    setPref('weather', pick.id);
    h.track?.('weather_set', { to: pick.id });
    return true;
  };

  const draw = () => {
    if (!open) { menu.hidden = true; return; }
    if (open === 'city') {
      menu.hidden = false;
      menu.dataset.for = open;
      const links = h.links?.() ?? [];
      menu.innerHTML = '<p class="own-title">Go to</p>' + places.map((c, i) =>
        `<button type="button" class="own-row" role="menuitemradio" aria-checked="${c.here}" data-place="${i}"><span>${esc(c.name)}</span><i></i></button>`).join('')
        + '<button type="button" class="own-row" role="menuitem" data-act="anywhere"><span>An address<small>Search New York</small></span></button>'
        + (links.length ? '<div class="own-gap" role="separator"></div>' : '') + links.map((l, i) => `<button type="button" class="own-row" role="menuitem" data-link="${i}"><span>${l.label}</span></button>`).join('');
      return;
    }
    const rows = open === 'time' ? TIMES : WEATHERS, cur = open === 'time' ? timeNow() : weatherNow();
    menu.hidden = false;
    menu.dataset.for = open;
    menu.innerHTML = `<p class="own-title">${open === 'time' ? 'Time of day' : 'Weather'}</p>` + rows.map((r) =>
      `<button type="button" class="own-row" role="menuitemradio" aria-checked="${r.id === cur}" data-pick="${r.id}"><span>${r.label}${'note' in r ? `<small>${r.note}</small>` : ''}</span><i></i></button>`).join('');
  };
  const show = (which: typeof open) => {
    el.classList.toggle('expanded', !!which);
    open = which;
    timeBtn.setAttribute('aria-expanded', String(open === 'time'));
    wxBtn.setAttribute('aria-expanded', String(open === 'weather'));
    cityBtn.setAttribute('aria-expanded', String(open === 'city'));
    draw();
  };
  el.addEventListener('click', (ev) => {
    const hit = (ev.target as HTMLElement).closest<HTMLElement>('[data-menu], [data-act], [data-pick], [data-place], [data-link]');
    if (!hit) return;
    ev.stopPropagation();
    if (hit.dataset.act === 'settings') { show(null); hit.blur(); h.openSettings(); return; }
    if (hit.dataset.act === 'city-map') { show(null); hit.blur(); h.cityMap?.open(); return; }
    if (hit.dataset.act === 'anywhere') { show(null); h.anywhere(); return; }
    if (hit.dataset.link) { const to = h.links?.()[Number(hit.dataset.link)]; show(null); to?.open(!(ev as MouseEvent).detail); return; }
    if (hit.dataset.place) {
      // Where you are: nothing to do. Somewhere else: say so at once, the move takes a few seconds.
      const to = places[Number(hit.dataset.place)];
      show(null);
      if (!to.here) { cityBtn.textContent = 'Moving…'; h.pickPlace(to.place); }
      return;
    }
    if (hit.dataset.menu) { show(open === hit.dataset.menu ? null : (hit.dataset.menu as 'city' | 'time' | 'weather')); return; }
    if (open === 'time') setTime(hit.dataset.pick!); else setWeather(hit.dataset.pick!);
    lastTime = lastWx = '';
    api.update();
    draw();
  });
  // A click on the bar is the bar's: it never reaches the city under it.
  for (const type of ['pointerdown', 'mousedown', 'dblclick', 'wheel'] as const) el.addEventListener(type, (ev) => ev.stopPropagation());
  document.addEventListener('pointerdown', (ev) => { if (open && !el.contains(ev.target as Node)) show(null); });
  document.addEventListener('keydown', (ev) => { if (open && ev.key === 'Escape') { show(null); ev.stopPropagation(); } }, true);

  let lastTime = '', lastWx = '', seen = weatherNow(), lastUp: boolean | null = null, live = false;
  const api: NowBar = {
    el, setTime, setWeather,
    renew() { api.wayUp(); if (open) draw(); },
    // On the street, and in a room, the way back up to the city map is a button here; from above there is nothing to go up to.
    wayUp() { if (upBtn && h.cityMap && live) { const up = !h.cityMap.on(); if (up !== lastUp) { lastUp = up; upBtn.hidden = !up; } } },
    dawn() { if (prefs.clock === 'work' && !dayNight.timelapsing) dayNight.hour = work.open(h.working(), performance.now() / 1000); },
    update(dt = 0) {
      dayNight.drivenClock = prefs.clock !== 'city';
      if (!dayNight.timelapsing && prefs.clock === 'real') dayNight.hour = realHour();
      if (dt && !dayNight.timelapsing && prefs.clock === 'work') {
        const now = performance.now() / 1000;
        if (now >= nextSample) { count = h.working(); nextSample = now + .4; }
        dayNight.hour = work.update(dayNight.hour, count, now, dt);
      }
      api.wayUp();
      const time = dayNight.label();
      if (time !== lastTime) { lastTime = time; timeBtn.textContent = time; timeBtn.title = prefs.clock === 'work' ? 'Following agent activity' : prefs.clock === 'real' ? 'Following your clock' : 'City time'; }
      const wx = dayNight.weather.summary(dayNight.hour).split(' · ').slice(0, 2).join(' · ');
      if (wx !== lastWx) { lastWx = wx; wxBtn.textContent = wx; wxBtn.title = dayNight.weather.mode === 'live' ? dayNight.weather.liveLabel : 'Weather picked by hand. Click to go back to the real weather.'; }
      // Changed from Settings: remember it all the same.
      const now = weatherNow();
      if (now !== seen) { seen = now; if (prefs.weather !== now) setPref('weather', now); if (open === 'weather') draw(); }
    },
  };
  api.update();
  // The city view is made after this bar: it is first asked about on the next frame.
  live = true;
  return api;
}
