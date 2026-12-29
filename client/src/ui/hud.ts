/// <reference types="vite/client" />
// The streaming-world HUD: compass strip, location card (off unless chosen in Settings), navigation
// card, mode bar and map attributions. Pure DOM in #hud; update() is cheap enough to call every frame.
// The control list lives in Settings now, not on screen.
import { bearing, haversine } from '../earth/frame.ts';
import { prefs, onPrefs } from '../prefs.ts';
import { keymap } from '../keymap.ts';
import { tell } from '../esc.ts';
import './hud.css';

export interface HudFrame {
  lat: number; lon: number;
  altitude: number; // meters above sea level
  agl: number; // meters above ground
  heading: number; // compass degrees
  pitch: number; // degrees, + = looking up
  speed: number; // m/s
  localTime: string;
  place: string;
  sub?: string;
  mode: 'walk' | 'fly' | 'indoors';
  waypoint: { lat: number; lon: number; name: string } | null;
  /** The weather in a line. */
  weather: string;
  /** Optional extra status, e.g. "on road", "on roof". */
  surface?: string;
  /** The building in the middle of the view ("Chrysler Building · 405 Lexington Ave"). */
  looking?: { title: string; sub: string } | null;
}

/** The look-at label can be switched off (map Settings); remembered per browser. */
export const lookLabels = {
  get on() { try { return localStorage.getItem('ow.lookLabels') !== '0'; } catch { return true; } },
  set on(v: boolean) { try { localStorage.setItem('ow.lookLabels', v ? '1' : '0'); } catch { /* private mode */ } },
};

export interface Hud {
  update(f: HudFrame): void;
  setMode(id: string): void;
  setVisible(on: boolean): void;
  /** The Teleport button (bottom left) was pressed: open the map in teleport mode. */
  onTeleport: (() => void) | null;
  /** Latest location lines (kept current even while the card is hidden), for Settings. */
  location: HudLocation;
  el: HTMLElement;
  /** What it says of a place may name one that is gone from the city: it goes now, and is written again at the next turn. */
  forget(): void;
}

export interface HudLocation { coord: string; alt: string; hdg: string; weather: string; place: string; time: string }

const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const PX_PER_DEG = 3.2;
const STRIP_W = 460;

export const ATTRIBUTION = 'Buildings, streets, trees and aerial photo: City of New York (NYC Open Data) · Terrain © Mapterhorn, Copernicus · Imagery: Sentinel-2 cloudless 2016 (EOX) · © OpenMapTiles, © OpenStreetMap contributors';

function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function formatDistance(m: number) {
  const ft = m * 3.28084;
  if (ft < 1000) return `${Math.round(ft / 10) * 10} ft`;
  const mi = m / 1609.344;
  return mi < 10 ? `${mi.toFixed(1)} mi` : `${Math.round(mi).toLocaleString()} mi`;
}

export function installHud(): Hud {
  const root = document.getElementById('hud') ?? document.body;
  root.classList.add('ow-earth-hud');
  const el = document.createElement('div');
  el.className = 'ow-hud';

  // Compass strip.
  const ticks: string[] = [];
  for (let d = -360; d <= 720; d += 5) {
    const deg = ((d % 360) + 360) % 360;
    const x = (d + 360) * PX_PER_DEG;
    if (deg % 45 === 0) ticks.push(`<span class="ow-cdir${deg === 0 ? ' n' : ''}" style="left:${x}px">${DIRS[deg / 45]}</span>`);
    else ticks.push(`<i class="ow-tick${deg % 15 === 0 ? ' mid' : ''}" style="left:${x}px"></i>`);
  }
  el.innerHTML = `
    <div class="ow-cwrap" style="width:${STRIP_W}px">
      <div class="ow-compass">
        <div class="ow-cstrip">${ticks.join('')}</div>
        <div class="ow-cpin hidden"><b></b></div>
        <div class="ow-cnotch"></div>
      </div>
      <div class="ow-cdeg">0°</div>
      <div class="ow-cdist hidden"></div>
    </div>
    <div class="ow-info">
      <div class="ow-i-coord"></div>
      <div class="ow-i-alt"></div>
      <div class="ow-i-hdg"></div>
      <div class="ow-i-wx"></div>
      <div class="ow-i-sep"></div>
      <div class="ow-i-place"></div>
      <div class="ow-i-time"></div>
    </div>
    <div class="ow-look"><b></b><span></span></div>
    <div class="ow-nav hidden">
      <div class="ow-nav-arrow">↑</div>
      <div class="ow-nav-text"><b></b><span></span><small><i></i><em></em></small></div>
    </div>
    <button class="ow-tp-btn" type="button" title="Teleport: open the map and click one of your buildings to go straight inside">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z"/><path d="M12 6v6M9.5 9.5 12 12l2.5-2.5"/></svg>
      <span>Teleport</span><kbd class="ow-tp-key">M</kbd>
    </button>`;
  root.appendChild(el);

  const q = <T extends HTMLElement = HTMLElement>(s: string) => el.querySelector(s) as T;
  const strip = q('.ow-cstrip'), deg = q('.ow-cdeg'), pin = q('.ow-cpin'), cdist = q('.ow-cdist');
  const coord = q('.ow-i-coord'), alt = q('.ow-i-alt'), hdg = q('.ow-i-hdg'), wx = q('.ow-i-wx'), place = q('.ow-i-place'), time = q('.ow-i-time');
  const nav = q('.ow-nav'), navArrow = q('.ow-nav-arrow');
  const navDist = q('.ow-nav-text b'), navDir = q('.ow-nav-text span'), navName = q('.ow-nav-text em');
  const info = q('.ow-info');
  const showInfo = () => info.classList.toggle('hidden', !prefs.showLocation);
  showInfo();
  onPrefs(showInfo);
  const location: HudLocation = { coord: '', alt: '', hdg: '', weather: '', place: '', time: '' };
  const look = q('.ow-look'), lookTitle = q('.ow-look b'), lookSub = q('.ow-look span');
  let lookKey = '';
  // Teleport (bottom left): opens the map framed on your buildings; click one to go inside.
  const tpBtn = q<HTMLButtonElement>('.ow-tp-btn'), tpKey = q('.ow-tp-key');
  const showKey = () => { tpKey.textContent = keymap.label('map'); };
  showKey();
  keymap.onChange(showKey);
  tpBtn.addEventListener('click', (e) => { e.stopPropagation(); tpBtn.blur(); api.onTeleport?.(); });
  // No mode bar along the bottom any more: vehicles, the map and the camera are on their keys (see Settings).
  const setMode = (_id: string) => {};

  let slow = 0;
  const api: Hud = {
    onTeleport: null,
    el,
    setMode,
    location,
    setVisible(on) { el.classList.toggle('hidden', !on); root.classList.toggle('ow-earth-hud', on); },
    update(f) {
      const h = ((f.heading % 360) + 360) % 360;
      strip.style.transform = `translateX(${STRIP_W / 2 - (h + 360) * PX_PER_DEG}px)`;
      tell(deg, `${Math.round(h) % 360}°`);

      if (f.waypoint) {
        const here = { lat: f.lat, lon: f.lon };
        const dist = haversine(here, f.waypoint);
        const b = bearing(here, f.waypoint);
        let rel = b - h;
        rel = ((rel + 540) % 360) - 180;
        const half = STRIP_W / 2 / PX_PER_DEG - 6;
        const x = STRIP_W / 2 + Math.max(-half, Math.min(half, rel)) * PX_PER_DEG;
        pin.classList.remove('hidden');
        pin.style.left = `${x}px`;
        pin.classList.toggle('edge', Math.abs(rel) > half);
        cdist.classList.remove('hidden');
        cdist.style.left = `${x}px`;
        tell(cdist, formatDistance(dist));
        nav.classList.remove('hidden');
        navArrow.style.transform = `rotate(${rel}deg)`;
        tell(navDist, formatDistance(dist));
        const a = Math.abs(rel);
        tell(navDir, dist < 25 ? 'You have arrived' : a < 20 ? 'Straight ahead' : a > 150 ? 'Behind you' : rel < 0 ? (a < 60 ? 'Bear left' : 'To your left') : (a < 60 ? 'Bear right' : 'To your right'));
        tell(navName, f.waypoint.name);
      } else {
        pin.classList.add('hidden');
        cdist.classList.add('hidden');
        nav.classList.add('hidden');
      }

      tpBtn.classList.toggle('indoors', f.mode === 'indoors');
      const lk = lookLabels.on && f.mode !== 'indoors' ? f.looking ?? null : null;
      const key = lk ? lk.title + '|' + lk.sub : '';
      if (key !== lookKey) {
        lookKey = key;
        if (lk) { lookTitle.textContent = lk.title; lookSub.textContent = lk.sub; }
        look.classList.toggle('on', !!lk);
      }
      // Text lines don't need 60 Hz.
      slow -= 1;
      if (slow > 0) return;
      slow = 6;
      const ns = f.lat >= 0 ? 'N' : 'S', ew = f.lon >= 0 ? 'E' : 'W';
      location.coord = `${Math.abs(f.lat).toFixed(5)}° ${ns}, ${Math.abs(f.lon).toFixed(5)}° ${ew}`;
      const len = (m: number) => `${Math.round(m * 3.28084).toLocaleString()} ft`;
      location.alt = `Alt ${len(f.altitude)} · AGL ${len(Math.max(0, f.agl))}${f.surface ? ` · ${f.surface}` : ''}`;
      const spd = `${Math.round(f.speed * 2.23694)} mph`;
      location.hdg = `Hdg ${String(Math.round(h) % 360).padStart(3, '0')}° · Pitch ${Math.round(f.pitch)}° · ${spd}`;
      location.weather = f.weather;
      location.place = f.sub ? `${f.place} · ${f.sub}` : f.place;
      location.time = f.localTime;
      if (!prefs.showLocation) return;
      tell(coord, location.coord);
      tell(alt, location.alt);
      tell(hdg, location.hdg);
      tell(wx, location.weather);
      tell(place, location.place);
      tell(time, location.time);
    },
    forget() {
      for (const line of [place, navName, lookTitle, lookSub]) line.textContent = '';
      location.place = lookKey = '';
      nav.classList.add('hidden');
      look.classList.remove('on');
      slow = 0;
    },
  };
  return api;
}
