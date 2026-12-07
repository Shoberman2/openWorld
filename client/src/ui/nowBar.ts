// The bar in the top left corner of the city: what time it is there, what the weather is doing, and the way into
// Settings. The time and the weather are buttons: each opens a short list to change it. What is picked is kept.
import './nowBar.css';
import type { DayNight } from '../engine.ts';
import { onPrefs, prefs, setPref } from '../prefs.ts';

export interface NowBarHooks {
  dayNight: DayNight;
  /** Fahrenheit and miles where the place uses them. */
  imperial(): boolean;
  openSettings(): void;
  track?(name: string, props: Record<string, string | number>): void;
}
export interface NowBar {
  el: HTMLElement;
  /** Call every frame; the words are only redrawn when they change. */
  update(): void;
  /** Set the time of day by name ('morning', 'midday', 'evening', 'night') or follow the real clock ('real'). */
  setTime(id: string): boolean;
  /** Set the weather by name ('live', 'clear', 'rain', …). */
  setWeather(id: string): boolean;
}

const TIMES = [
  { id: 'real', label: 'Follow my clock', note: 'The real time where you are' },
  { id: 'morning', label: 'Morning', hour: 8 },
  { id: 'midday', label: 'Midday', hour: 12.5 },
  { id: 'evening', label: 'Evening', hour: 18.25 },
  { id: 'night', label: 'Night', hour: 22 },
] as const;
const WEATHERS = [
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
  el.innerHTML = `
    <div class="own-bar" role="toolbar" aria-label="City time, weather and settings">
      <button type="button" class="own-btn own-time" data-menu="time" aria-haspopup="menu" aria-expanded="false" title="Change the time of day"></button>
      <button type="button" class="own-btn own-wx" data-menu="weather" aria-haspopup="menu" aria-expanded="false" title="Change the weather"></button>
      <button type="button" class="own-btn own-set" data-act="settings" title="Open Settings">Settings</button>
    </div>
    <div class="own-menu" role="menu" hidden></div>`;
  document.body.appendChild(el);
  const timeBtn = el.querySelector<HTMLButtonElement>('.own-time')!, wxBtn = el.querySelector<HTMLButtonElement>('.own-wx')!;
  const menu = el.querySelector<HTMLElement>('.own-menu')!;
  let open: 'time' | 'weather' | null = null;
  const theme = () => { el.dataset.theme = prefs.chatTheme; };
  theme();
  onPrefs(theme);

  // What was picked last time.
  if (prefs.weather !== 'live') dayNight.setWeather(prefs.weather);
  let held = prefs.clock === 'real' ? realHour() : NaN;
  if (prefs.clock === 'real') dayNight.hour = held;

  const weatherNow = (): WeatherId => (dayNight.weather.mode === 'live' ? 'live' : dayNight.weather.kind);
  const timeNow = () => (prefs.clock === 'real' ? 'real' : partOf(dayNight.hour));
  const setTime = (id: string) => {
    const pick = TIMES.find((t) => t.id === id);
    if (!pick) return false;
    if (pick.id === 'real') { setPref('clock', 'real'); held = dayNight.hour = realHour(); }
    else { setPref('clock', 'city'); held = NaN; dayNight.hour = pick.hour; }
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
    const rows = open === 'time' ? TIMES : WEATHERS, cur = open === 'time' ? timeNow() : weatherNow();
    menu.hidden = false;
    menu.dataset.for = open;
    menu.innerHTML = `<p class="own-title">${open === 'time' ? 'Time of day' : 'Weather'}</p>` + rows.map((r) =>
      `<button type="button" class="own-row" role="menuitemradio" aria-checked="${r.id === cur}" data-pick="${r.id}"><span>${r.label}${'note' in r ? `<small>${r.note}</small>` : ''}</span><i></i></button>`).join('');
  };
  const show = (which: typeof open) => {
    open = which;
    timeBtn.setAttribute('aria-expanded', String(open === 'time'));
    wxBtn.setAttribute('aria-expanded', String(open === 'weather'));
    draw();
  };
  el.addEventListener('click', (ev) => {
    const hit = (ev.target as HTMLElement).closest<HTMLElement>('[data-menu], [data-act], [data-pick]');
    if (!hit) return;
    ev.stopPropagation();
    if (hit.dataset.act === 'settings') { show(null); hit.blur(); h.openSettings(); return; }
    if (hit.dataset.menu) { show(open === hit.dataset.menu ? null : (hit.dataset.menu as 'time' | 'weather')); return; }
    if (open === 'time') setTime(hit.dataset.pick!); else setWeather(hit.dataset.pick!);
    lastTime = lastWx = '';
    api.update();
    draw();
  });
  // A click on the bar is the bar's: it never reaches the city under it.
  for (const type of ['pointerdown', 'mousedown', 'dblclick', 'wheel'] as const) el.addEventListener(type, (ev) => ev.stopPropagation());
  document.addEventListener('pointerdown', (ev) => { if (open && !el.contains(ev.target as Node)) show(null); });
  document.addEventListener('keydown', (ev) => { if (open && ev.key === 'Escape') { show(null); ev.stopPropagation(); } }, true);

  let lastTime = '', lastWx = '', seen = weatherNow();
  const api: NowBar = {
    el, setTime, setWeather,
    update() {
      if (prefs.clock === 'real') {
        // The clock was moved by hand somewhere else (a key, Settings): the city keeps its own time again.
        if (Math.abs(dayNight.hour - held) > 0.02 && Math.abs(dayNight.hour - held) < 23.9) { setPref('clock', 'city'); held = NaN; if (open === 'time') draw(); }
        else held = dayNight.hour = realHour();
      }
      const time = dayNight.label();
      if (time !== lastTime) { lastTime = time; timeBtn.textContent = time; }
      const wx = dayNight.weather.summary(h.imperial(), dayNight.hour).split(' · ').slice(0, 2).join(' · ');
      if (wx !== lastWx) { lastWx = wx; wxBtn.textContent = wx; }
      // Changed from Settings: remember it all the same.
      const now = weatherNow();
      if (now !== seen) { seen = now; if (prefs.weather !== now) setPref('weather', now); if (open === 'weather') draw(); }
    },
  };
  api.update();
  return api;
}
