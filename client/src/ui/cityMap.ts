/// <reference types="vite/client" />
// The map screen (M): all five boroughs on a full-screen map. Pick any spot and drop in, set a waypoint or fly there on
// autopilot; look for an address, a neighborhood or one of your buildings; flip between the street map and satellite.
// It goes as far out as New York is wide, and what lies outside the city limits is veiled: there is nothing to go to there.
// Your HQs and Home are clickable: click one and you teleport straight inside. The Teleport button
// (bottom left) opens it in teleport mode, framed on your buildings with a list beside the map.
import type { TileMap } from './tilemap.ts';
import type { MapMarker } from './earthMinimap.ts';
import { setOverlayOpen } from './panel.ts';
import { haversine } from '../earth/frame.ts';
import { ATTRIBUTION, formatDistance } from './hud.ts';
import { keymap } from '../keymap.ts';
import { CITY_BOX, CITY_LIMITS, besides, inNewYork } from '../../../shared/nyc.ts';
import { GLASS, PAD, TILTED, between, pinched, wheelPixels } from '../city/mapView.ts';
import { trackpad, zoomWords } from '../city/hands.ts';
import './hud.css';
import './cityMap.css';

export interface CityMapOpts {
  map: TileMap;
  here: () => { lat: number; lon: number; heading: number };
  markers: () => MapMarker[];
  places: { name: string; sub?: string; lat: number; lon: number }[];
  search: (q: string) => Promise<{ name: string; label: string; lat: number; lon: number }[]>;
  onDrop: (lat: number, lon: number, name: string) => void;
  onNavigate: (lat: number, lon: number, name: string) => void;
  /** Fly there on autopilot (the shuttle, unless you're already in an aircraft). */
  onAutopilot?: (lat: number, lon: number, name: string) => void;
  settings?: { label: string; value: () => string; next: () => void }[];
  onClose?: () => void;
  /** Starting zoom (default 15). */
  zoom?: number;
  /** Opened from the Teleport button: frame your buildings and list them beside the map. */
  teleport?: boolean;
  /** Move the whole city (your buildings and agents) to a picked spot. */
  onMoveCity?: (lat: number, lon: number, name: string) => void;
  /** Open with the cursor in the search box. */
  search0?: boolean;
}

let current: { close(): void } | null = null;
export function cityMapOpen() { return !!current; }
/** Its lists of places name your buildings, and are made when it opens: it goes when those may not be seen any more. */
export function closeCityMap() { current?.close(); }

export function openCityMap(opts: CityMapOpts): { close(): void } {
  current?.close();
  const map = opts.map;
  const prevStyle = map.style;
  const here0 = opts.here();
  let lat = here0.lat, lon = here0.lon, zoom = opts.zoom ?? 15;
  /** As near as all of these still fit, in so much of what the bar above and the card below leave free. */
  const takeIn = (of: { lat: number; lon: number }[], share: number, most: number) => {
    const la0 = Math.min(...of.map((q) => q.lat)), la1 = Math.max(...of.map((q) => q.lat)), lo0 = Math.min(...of.map((q) => q.lon)), lo1 = Math.max(...of.map((q) => q.lon));
    const mid = { lat: (la0 + la1) / 2, lon: (lo0 + lo1) / 2 }, top = 80, foot = Math.min(card.offsetHeight + 24, window.innerHeight / 3);
    // Web Mercator: 256 px tiles.
    const spanX = Math.max(1e-7, (lo1 - lo0) / 360), spanY = Math.max(1e-7, (la1 - la0) / 360 / Math.cos((mid.lat * Math.PI) / 180));
    zoom = clampZ(Math.min(most, Math.log2(Math.min((window.innerWidth * share) / 256 / spanX, ((window.innerHeight - top - foot) * share) / 256 / spanY))));
    ({ lat, lon } = map.unproject(0, (foot - top) / 2, mid.lat, mid.lon, zoom));
    stay();
  };
  let tab: 'map' | 'places' | 'settings' = 'map';
  let selected: { lat: number; lon: number; name: string; outside: boolean } | null = null;
  const dpr = Math.min(2, window.devicePixelRatio || 1);

  const el = document.createElement('div');
  el.className = 'ow-wmap';
  el.tabIndex = -1;
  el.innerHTML = `
    <canvas></canvas>
    <div class="ow-wm-bar">
      <form><input type="text" placeholder="Search New York" aria-label="Search New York" autocomplete="off" /></form>
      <button type="button" data-tab="places" aria-expanded="false">Places</button><button type="button" data-tab="settings" aria-expanded="false">Settings</button>
      <div class="ow-wm-style" role="group" aria-label="Map or satellite"><button type="button" data-style="map" aria-pressed="true">Map</button><button type="button" data-style="satellite" aria-pressed="false">Satellite</button></div>
      <button type="button" class="ow-wm-x" title="Close the map (${keymap.label('map')} or Esc)">Close</button>
    </div>
    <div class="ow-wm-results"></div>
    <div class="ow-wm-sheet hidden"></div>
    <div class="ow-wm-card"></div>
    <div class="ow-wm-tp hidden"><h5>Teleport inside</h5><p>Click one of your buildings on the map, or pick it here.</p><input class="ow-wm-tp-q" type="text" placeholder="Find a building" autocomplete="off" /><div class="ow-wm-tp-list"></div></div>
    <div class="ow-wm-tip hidden"><b></b><span>Click to teleport inside</span></div>`;
  document.body.appendChild(el);
  const cv = el.querySelector('canvas')!;
  const g = cv.getContext('2d')!;
  const card = el.querySelector<HTMLDivElement>('.ow-wm-card')!;
  const sheet = el.querySelector<HTMLDivElement>('.ow-wm-sheet')!;
  const results = el.querySelector<HTMLDivElement>('.ow-wm-results')!;
  const input = el.querySelector<HTMLInputElement>('input')!;
  const styleEl = el.querySelector<HTMLDivElement>('.ow-wm-style')!;
  const tpEl = el.querySelector<HTMLDivElement>('.ow-wm-tp')!;
  const tip = el.querySelector<HTMLDivElement>('.ow-wm-tip')!;
  // Teleport markers as drawn last frame, in CSS pixels, for hover and click.
  let hits: { x: number; y: number; m: MapMarker }[] = [];
  const hitAt = (x: number, y: number) => {
    let best: { x: number; y: number; m: MapMarker } | null = null, bd = 16;
    for (const h of hits) { const d = Math.hypot(h.x - x, h.y - y); if (d < bd) { bd = d; best = h; } }
    return best;
  };
  const teleport = (m: MapMarker) => { api.close(); m.teleport!(); };
  setOverlayOpen(true);

  const resize = () => {
    cv.width = Math.round(window.innerWidth * dpr);
    cv.height = Math.round(window.innerHeight * dpr);
    dirty = true;
  };
  let dirty = true;
  window.addEventListener('resize', resize);
  resize();

  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
  const fmtCoord = (la: number, lo: number) => `${Math.abs(la).toFixed(5)}° ${la >= 0 ? 'N' : 'S'}, ${Math.abs(lo).toFixed(5)}° ${lo >= 0 ? 'E' : 'W'}`;

  const renderCard = () => {
    const h = opts.here();
    if (selected?.outside) {
      card.innerHTML = `
        <div><h4>Outside New York City</h4><p>You can go anywhere in the five boroughs.</p></div>
        <div class="ow-wm-acts"><button type="button" data-a="back" title="Bring the map back to where you stand">Back to you</button></div>`;
    } else if (selected) {
      const d = haversine(h, selected);
      card.innerHTML = `
        <div><h4>${esc(selected.name)}</h4><p>${fmtCoord(selected.lat, selected.lon)} · ${formatDistance(d)} from you</p></div>
        <div class="ow-wm-acts">
          <button type="button" class="main" data-a="drop" title="Stand on this spot">Drop here</button>
          <button type="button" data-a="nav" title="Mark it, and follow the marker there">Navigate here</button>
          ${opts.onAutopilot ? '<button type="button" data-a="auto" title="Fly there by itself">Autopilot</button>' : ''}
          ${opts.onMoveCity ? '<button type="button" data-a="move" title="Your buildings and agents move to this spot">Move everything here</button>' : ''}
          <button type="button" data-a="back" title="Bring the map back to where you stand">Back to you</button>
        </div>
        ${help()}`;
    } else {
      card.innerHTML = `
        <div><h4>You are here</h4><p>${fmtCoord(h.lat, h.lon)}</p></div>
        <div class="ow-wm-acts"><button type="button" data-a="back" title="Bring the map back to where you stand">Back to you</button></div>
        ${help()}`;
    }
  };
  /** How the map works, in one line and in the words of the hand that is on it, and where its credits went. */
  const help = () => `<p class="ow-wm-help">Drag to move, <span>${zoomWords().toLowerCase()}</span>, click a spot to pick it or one of your buildings to go inside. <button type="button" data-a="credits">Map credits</button></p>`;
  card.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest('button')?.dataset.a;
    if (!a) return;
    if (a === 'back') { const h = opts.here(); selected = null; renderCard(); go(h, Math.max(zoom, 15)); return; }
    if (a === 'credits') { setTab('settings'); sheet.querySelector('.ow-wm-credits')?.scrollIntoView({ block: 'end' }); return; }
    if (!selected) return;
    const s = selected;
    if (a === 'move') { api.close(); opts.onMoveCity?.(s.lat, s.lon, s.name); }
    if (a === 'drop') { api.close(); opts.onDrop(s.lat, s.lon, s.name); }
    if (a === 'nav') { api.close(); opts.onNavigate(s.lat, s.lon, s.name); }
    if (a === 'auto') { api.close(); opts.onAutopilot?.(s.lat, s.lon, s.name); }
  });

  const select = (la: number, lo: number, name?: string) => {
    selected = { lat: la, lon: lo, name: name ?? map.nearestName(la, lo, zoom) ?? 'Dropped pin', outside: !inNewYork({ lat: la, lon: lo }) };
    renderCard();
    dirty = true;
  };
  const flyTo = (la: number, lo: number, z: number, name?: string) => {
    go({ lat: la, lon: lo }, z);
    select(la, lo, name);
    setTab('map');
  };

  // ---- tabs ----
  const renderSheet = () => {
    if (tab === 'places') {
      // Teammates get their own list; `mk` holds projects first, then teammates, so the buttons' indexes line up.
      const all = opts.markers().filter((m) => m.label);
      const mk = [...all.filter((m) => m.group !== 'team'), ...all.filter((m) => m.group === 'team')];
      const nProjects = all.filter((m) => m.group !== 'team').length;
      const mates = mk.slice(nProjects).filter((m) => m.teleport);
      const { places } = opts;
      const h = opts.here();
      sheet.innerHTML = `${mates.length ? `<h5>Teammates</h5>${mates.map((m) => `<div class="ow-wm-row"><span class="dot" style="background:${esc(m.color)}"></span><div><b>${esc(m.label!)}</b><small>${esc(m.sub ?? '')} · ${formatDistance(haversine(h, m))} away</small></div><button type="button" data-t="${mk.indexOf(m)}" title="Teleport to them">Teleport</button><button type="button" data-m="${mk.indexOf(m)}">Show</button></div>`).join('')}` : ''}${nProjects ? `<h5>Your projects</h5>${mk.slice(0, nProjects).map((m, i) => `<div class="ow-wm-row"><span class="dot" style="background:${esc(m.color)}"></span><div><b>${esc(m.label!)}</b><small>${formatDistance(haversine(h, m))} away</small></div>${m.teleport ? `<button type="button" data-t="${i}" title="Teleport straight inside">Teleport inside</button>` : ''}<button type="button" data-m="${i}">Show</button></div>`).join('')}` : ''}
        <h5>Around New York</h5>${places.map((p, i) => `<div class="ow-wm-row"><div><b>${esc(p.name)}</b><small>${esc(p.sub ?? '')}</small></div><button type="button" data-p="${i}" title="Show it on the map">Show</button></div>`).join('')}`;
      sheet.querySelectorAll<HTMLButtonElement>('button[data-t]').forEach((b) => b.addEventListener('click', () => teleport(mk[Number(b.dataset.t)])));
      sheet.querySelectorAll<HTMLButtonElement>('button[data-m]').forEach((b) => b.addEventListener('click', () => { const m = mk[Number(b.dataset.m)]; flyTo(m.lat, m.lon, 17, m.label); }));
      sheet.querySelectorAll<HTMLButtonElement>('button[data-p]').forEach((b) => b.addEventListener('click', () => { const p = places[Number(b.dataset.p)]; flyTo(p.lat, p.lon, 15, p.name); }));
    } else if (tab === 'settings') {
      const set = opts.settings ?? [];
      const at = sheet.scrollTop;
      sheet.innerHTML = `<h5>Settings</h5>${set.length ? set.map((s, i) => `<button type="button" class="ow-wm-row set" data-s="${i}"><div><b>${esc(s.label)}</b></div><span class="val">${esc(s.value())}</span></button>`).join('') : '<div class="ow-wm-row"><div><b>Nothing to change yet</b></div></div>'}
        <h5>Map credits</h5><p class="ow-wm-credits">${ATTRIBUTION} · Weather: Open-Meteo</p>`;
      sheet.querySelectorAll<HTMLButtonElement>('[data-s]').forEach((r) => r.addEventListener('click', () => { set[Number(r.dataset.s)].next(); renderSheet(); }));
      sheet.scrollTop = at;
    }
  };
  const setTab = (t: typeof tab) => {
    tab = t;
    el.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => { b.classList.toggle('on', b.dataset.tab === t); b.setAttribute('aria-expanded', String(b.dataset.tab === t)); });
    sheet.classList.toggle('hidden', t === 'map');
    if (t !== 'map') { sheet.scrollTop = 0; renderSheet(); }
  };
  // A list's button opens it, and closes it again: the bare map is what is left.
  el.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => b.addEventListener('click', () => setTab(tab === b.dataset.tab ? 'map' : (b.dataset.tab as typeof tab))));
  const showStyle = () => styleEl.querySelectorAll<HTMLButtonElement>('[data-style]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.style === map.style)));
  styleEl.addEventListener('click', (e) => {
    const to = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-style]')?.dataset.style;
    if (to !== 'map' && to !== 'satellite') return;
    map.style = to;
    showStyle();
    dirty = true;
  });
  showStyle();
  el.querySelector('.ow-wm-x')!.addEventListener('click', () => api.close());

  // ---- search ----
  el.querySelector('form')!.addEventListener('submit', async (e) => {
    e.preventDefault();
    const q = input.value.trim();
    if (!q) return;
    results.innerHTML = '<div>Searching…</div>';
    if (tab !== 'map') setTab('map');
    try {
      const hits = await opts.search(q);
      results.innerHTML = hits.length ? '' : '<div>No places found.</div>';
      for (const h of hits) {
        const b = document.createElement('button');
        b.innerHTML = `${esc(h.name)}<small>${esc(besides(h))}</small>`;
        b.addEventListener('click', () => { results.innerHTML = ''; input.blur(); flyTo(h.lat, h.lon, 15, h.name); });
        results.appendChild(b);
      }
    } catch {
      results.innerHTML = '<div>The search did not answer. Try again.</div>';
    }
  });

  // ---- pan / zoom / pick ----
  type Spot = { lat: number; lon: number };
  /** The box around the city in pixels at a zoom, from the middle of the map. */
  const boxAt = (z: number) => { const a = map.project(CITY_BOX.north, CITY_BOX.west, lat, lon, z), b = map.project(CITY_BOX.south, CITY_BOX.east, lat, lon, z); return { x0: a.x, y0: a.y, x1: b.x, y1: b.y }; };
  /** As far out as there is anything to see: the whole city fits the window, with a little around it. */
  const least = () => { const b = boxAt(0); return Math.log2(Math.min(window.innerWidth / (b.x1 - b.x0), window.innerHeight / (b.y1 - b.y0))) - .15; };
  const clampZ = (z: number) => Math.max(least(), Math.min(18, z));
  /** The middle of the map stays over the city, and from farthest out over the middle of it. */
  function stay() {
    const b = boxAt(zoom), near = Math.max(0, Math.min(1, (zoom - least()) / 2));
    const hold = (lo: number, hi: number, seen: number) => { const middle = (lo + hi) / 2, room = Math.max(0, (hi - lo) / 2 - seen * (1 - near)); return Math.max(middle - room, Math.min(middle + room, 0)); };
    const x = hold(b.x0, b.x1, window.innerWidth / 2), y = hold(b.y0, b.y1, window.innerHeight / 2);
    if (x || y) ({ lat, lon } = map.unproject(x, y, lat, lon, zoom));
  }
  /** Show another middle, at this zoom or another one. */
  function go(to: Spot, z = zoom) { zoom = clampZ(z); lat = to.lat; lon = to.lon; stay(); dirty = true; }
  /** What the hand holds on to: a place, the spot of the window it was brought to, and the map as it was then. */
  let held: { at: Spot; x: number; y: number; lat: number; lon: number; zoom: number } | null = null;
  /** Bring what is under one spot of the window to another one, at this zoom. (Where the edge of the city held the map back, the hand still has what it took hold of: out and back in over one spot ends where it began.) */
  const carry = (x0: number, y0: number, x1: number, y1: number, z = zoom) => {
    const w = window.innerWidth / 2, h = window.innerHeight / 2;
    const same = held && held.lat === lat && held.lon === lon && held.zoom === zoom && Math.hypot(held.x - x0, held.y - y0) < (z === zoom ? .01 : 1.5);
    const at = same ? held!.at : map.unproject(x0 - w, y0 - h, lat, lon, zoom);
    zoom = z;
    const p = map.project(at.lat, at.lon, lat, lon, zoom);
    go(map.unproject(p.x - (x1 - w), p.y - (y1 - h), lat, lon, zoom));
    held = { at, x: x1, y: y1, lat, lon, zoom };
  };
  /** Zoom, and what is under the spot stays there. */
  const zoomTo = (z: number, x: number, y: number) => carry(x, y, x, y, clampZ(z));
  /** Two fingers are `by` times as far apart: one to one down to a whole town in the window, and more with every bit of height from there. */
  const pinch = (by: number, x: number, y: number, haste: number) => { const high = TILTED * 2 ** (13.5 - zoom); zoomTo(zoom - Math.log2(pinched(high, by, haste) / high), x, y); };
  /** Move the map by so many pixels, up to a spot of the window: what was under the hand stays under it. */
  const slide = (dx: number, dy: number, x: number, y: number) => {
    // (Not with what it held before: by the edge of the city the map stays, and goes back as soon as the hand does.)
    held = null;
    carry(x - dx, y - dy, x, y);
  };
  const fingers = new Map<number, { x: number; y: number }>();
  /** The one finger or the mouse that may still turn out to be a click. */
  let press: { x: number; y: number; moved: boolean } | null = null;
  cv.addEventListener('pointerdown', (e) => {
    cv.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    press = fingers.size === 1 ? { x: e.clientX, y: e.clientY, moved: false } : null;
    results.innerHTML = '';
  });
  cv.addEventListener('pointermove', (e) => {
    const last = fingers.get(e.pointerId);
    if (!last) {
      const h = hitAt(e.clientX, e.clientY);
      cv.classList.toggle('pick', !!h);
      tip.classList.toggle('hidden', !h);
      if (h) {
        tip.querySelector('b')!.textContent = h.m.label ?? 'Building';
        tip.querySelector('span')!.textContent = h.m.group === 'team' ? 'Click to teleport to them' : 'Click to teleport inside';
        tip.style.left = `${h.x}px`; tip.style.top = `${h.y}px`;
      }
      return;
    }
    if (press && !press.moved && Math.hypot(e.clientX - press.x, e.clientY - press.y) <= 4) return;
    if (press) press.moved = true;
    cv.classList.add('drag');
    const was = fingers.size > 1 ? between(fingers.values()) : null, dx = e.clientX - last.x, dy = e.clientY - last.y;
    last.x = e.clientX; last.y = e.clientY;
    if (!was) { slide(dx, dy, e.clientX, e.clientY); return; }
    // What was between two fingers stays between them, however they go.
    const now = between(fingers.values());
    pinch(now.apart / was.apart, was.x, was.y, GLASS);
    slide(now.x - was.x, now.y - was.y, now.x, now.y);
  });
  const lift = (e: PointerEvent) => {
    if (!fingers.delete(e.pointerId)) return;
    const click = press && !press.moved && e.type === 'pointerup';
    // (One of two fingers went up: the other moves the map on from where it is, and picks nothing when it goes up too.)
    press = null;
    if (!fingers.size) cv.classList.remove('drag');
    if (!click) return;
    const h = hitAt(e.clientX, e.clientY);
    if (h) { teleport(h.m); return; }
    const p = map.unproject(e.clientX - window.innerWidth / 2, e.clientY - window.innerHeight / 2, lat, lon, zoom);
    select(p.lat, p.lon);
  };
  cv.addEventListener('pointerup', lift);
  cv.addEventListener('pointercancel', lift);
  cv.addEventListener('pointerleave', () => { tip.classList.add('hidden'); cv.classList.remove('pick'); });
  const pad = trackpad({
    on: () => true,
    // (Safari tells a pinch on the glass as well. There the pointers above are what is read.)
    pinch: (by, x, y) => { tip.classList.add('hidden'); if (!fingers.size) pinch(by, x, y, PAD); },
    move: (dx, dy) => { tip.classList.add('hidden'); slide(dx, dy, window.innerWidth / 2, window.innerHeight / 2); },
    wheel: (e) => { tip.classList.add('hidden'); zoomTo(zoom - wheelPixels(e) * 0.0022, e.clientX, e.clientY); },
    other: () => { const how = card.querySelector('.ow-wm-help span'); if (how) how.textContent = zoomWords().toLowerCase(); },
  });
  pad.feel(cv);
  // Over the bar and the lists a pinch is still the map's, or it would zoom the page. They scroll by themselves.
  pad.feel(el, true);

  // ---- keys: M / Esc close (capture phase, so the game's own M handler doesn't reopen it) ----
  const onKey = (e: KeyboardEvent) => {
    const typing = document.activeElement === input || document.activeElement === tpEl.querySelector('input');
    if (e.code === 'Escape') {
      e.preventDefault(); e.stopImmediatePropagation();
      if (typing) { (document.activeElement as HTMLElement).blur(); results.innerHTML = ''; } else if (tab !== 'map') setTab('map'); else api.close();
      return;
    }
    if (typing) return;
    const way = e.metaKey || e.ctrlKey || e.altKey ? 0 : keymap.zooms(e);
    // (On another keyboard this can be the 6 or the 1, and that is a key of the street.)
    if (way) { e.preventDefault(); e.stopImmediatePropagation(); go({ lat, lon }, zoom + way); return; }
    const code = e.code.startsWith('Arrow') ? e.code : keymap.translate(e.code);
    if (code === 'KeyM') { e.preventDefault(); e.stopImmediatePropagation(); api.close(); return; }
    const step = 120, pan = (dx: number, dy: number) => go(map.unproject(dx, dy, lat, lon, zoom));
    if (code === 'KeyW' || code === 'ArrowUp') pan(0, -step);
    if (code === 'KeyS' || code === 'ArrowDown') pan(0, step);
    if (code === 'KeyA' || code === 'ArrowLeft') pan(-step, 0);
    if (code === 'KeyD' || code === 'ArrowRight') pan(step, 0);
  };
  window.addEventListener('keydown', onKey, true);

  // ---- draw loop ----
  let raf = 0, pending = false, lastHere = '';
  let lastLive = '';
  const frame = () => {
    raf = requestAnimationFrame(frame);
    // Markers that move (teammates) redraw the map when they do.
    const lk = opts.markers().map((m) => (m.live ? `${m.lat.toFixed(5)},${m.lon.toFixed(5)};` : '')).join('');
    if (lk !== lastLive) { lastLive = lk; dirty = true; }
    const h = opts.here();
    const hk = `${h.lat.toFixed(6)},${h.lon.toFixed(6)},${Math.round(h.heading)}`;
    if (hk !== lastHere) { lastHere = hk; dirty = true; }
    if (!dirty && !pending) return;
    dirty = false;
    const W = cv.width, H = cv.height, cx = W / 2, cy = H / 2;
    pending = !map.draw(g, lat, lon, zoom, cx, cy, 0, dpr);
    const toScreen = (la: number, lo: number) => { const p = map.project(la, lo, lat, lon, zoom); return { x: cx + p.x * dpr, y: cy + p.y * dpr }; };
    // What is not New York is there, but behind a veil.
    g.beginPath();
    g.rect(0, 0, W, H);
    CITY_LIMITS.forEach(([lo, la], i) => { const p = toScreen(la, lo); if (i) g.lineTo(p.x, p.y); else g.moveTo(p.x, p.y); });
    g.closePath();
    g.fillStyle = map.style === 'satellite' ? 'rgba(12, 16, 22, .5)' : 'rgba(255, 255, 255, .55)';
    g.fill('evenodd');

    // The projects, as on the small map: the ones that matter now with their mark and their name, the others only a small tile until you
    // are near. Names where they fit (the ones that matter first, never overlapping).
    const placed: { x0: number; x1: number; y0: number; y1: number }[] = [];
    hits = [];
    const ms = opts.markers().slice().sort((a, b) => Number(b.group === 'team') - Number(a.group === 'team') || Number(!!b.big) - Number(!!a.big));
    g.font = `700 ${12 * dpr}px Geist, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'bottom';
    const named: { m: MapMarker; p: { x: number; y: number } }[] = [];
    for (const m of [...ms].reverse()) {
      const p = toScreen(m.lat, m.lon), near = zoom >= 16.5;
      if (p.x < -20 || p.y < -20 || p.x > W + 20 || p.y > H + 20) continue;
      if (m.mark) {
        const full = m.big || m.busy || near, half = (full ? 10 : 4) * dpr;
        if (m.teleport) hits.push({ x: p.x / dpr, y: p.y / dpr, m });
        g.beginPath(); g.roundRect(p.x - half, p.y - half, half * 2, half * 2, (full ? 6 : 2.5) * dpr);
        g.fillStyle = m.color; g.fill();
        g.lineWidth = (full ? 2 : 1.25) * dpr; g.strokeStyle = '#fff'; g.stroke();
        if (full) {
          g.font = `600 ${9 * dpr}px Geist, sans-serif`; g.textBaseline = 'middle';
          g.fillStyle = '#fff'; g.fillText(m.mark, p.x, p.y + .5 * dpr);
          placed.push({ x0: p.x - half, x1: p.x + half, y0: p.y - half, y1: p.y + half });
          if (m.label && (near || zoom >= 12.5)) named.unshift({ m, p });
        }
        continue;
      }
      if (m.teleport) {
        // Clickable: a bigger pin with a dark ring, and always named once the city is in view.
        hits.push({ x: p.x / dpr, y: p.y / dpr, m });
        g.beginPath(); g.arc(p.x, p.y, 11 * dpr, 0, Math.PI * 2);
        g.fillStyle = 'rgba(43,38,34,.85)'; g.fill();
      }
      g.beginPath(); g.arc(p.x, p.y, (m.teleport ? 7.5 : m.big ? 7 : 5) * dpr, 0, Math.PI * 2);
      g.fillStyle = m.color; g.fill();
      g.lineWidth = 2 * dpr; g.strokeStyle = '#fff'; g.stroke();
      if (m.label && !(m.group === 'team' && m.teleport) && (m.big || zoom >= 16 || (m.teleport && zoom >= 12.5))) named.unshift({ m, p });
    }
    // Names after every dot, so a later dot never paints over an earlier name: above its own, or below or beside it where that is taken.
    g.font = `700 ${12 * dpr}px Geist, sans-serif`; g.textBaseline = 'middle';
    for (const { m, p } of named) {
      const w = g.measureText(m.label!).width / 2 + 3 * dpr, away = 21 * dpr, side = w + 12 * dpr;
      const at = ([[0, -away], [0, away], [side, 0], [-side, 0]] as const).map(([dx, dy]) => ({ x: p.x + dx, y: p.y + dy }))
        .find((c) => !placed.some((q) => c.x - w < q.x1 && q.x0 < c.x + w && c.y - 9 * dpr < q.y1 && q.y0 < c.y + 9 * dpr));
      if (!at) continue;
      placed.push({ x0: at.x - w, x1: at.x + w, y0: at.y - 9 * dpr, y1: at.y + 9 * dpr });
      g.lineWidth = 3 * dpr; g.strokeStyle = 'rgba(255,255,255,.9)'; g.strokeText(m.label!, at.x, at.y);
      g.fillStyle = '#2b2622'; g.fillText(m.label!, at.x, at.y);
    }
    // Teammates on top of everything else: a bigger dot in their suit color with their initial and name.
    for (const m of ms) {
      if (m.group !== 'team' || !m.teleport) continue;
      const p = toScreen(m.lat, m.lon);
      if (p.x < -20 || p.y < -20 || p.x > W + 20 || p.y > H + 20) continue;
      g.beginPath(); g.arc(p.x, p.y, 13 * dpr, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill();
      g.beginPath(); g.arc(p.x, p.y, 10.5 * dpr, 0, Math.PI * 2); g.fillStyle = m.color; g.fill();
      g.font = `700 ${11 * dpr}px Geist, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = '#fff'; g.fillText([...(m.label ?? '?')][0]?.toUpperCase() ?? '?', p.x, p.y + 0.5 * dpr);
      g.font = `700 ${12 * dpr}px Geist, sans-serif`; g.textBaseline = 'bottom';
      const tw = g.measureText(m.label ?? '').width / 2 + 6 * dpr;
      g.fillStyle = '#2b2622'; g.beginPath(); g.roundRect(p.x - tw, p.y - 35 * dpr, tw * 2, 18 * dpr, 6 * dpr); g.fill();
      g.fillStyle = '#fff'; g.fillText(m.label ?? '', p.x, p.y - 19 * dpr);
    }
    // Selected spot.
    if (selected) {
      const p = toScreen(selected.lat, selected.lon);
      g.save();
      g.translate(p.x, p.y);
      g.beginPath();
      g.moveTo(0, 0); g.bezierCurveTo(-3 * dpr, -9 * dpr, -11 * dpr, -12 * dpr, -11 * dpr, -21 * dpr);
      g.arc(0, -21 * dpr, 11 * dpr, Math.PI, 0); g.bezierCurveTo(11 * dpr, -12 * dpr, 3 * dpr, -9 * dpr, 0, 0);
      g.fillStyle = '#ff5a1f'; g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 6 * dpr; g.fill();
      g.shadowBlur = 0; g.beginPath(); g.arc(0, -21 * dpr, 4 * dpr, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill();
      g.restore();
    }
    // You.
    const me = toScreen(h.lat, h.lon);
    g.save();
    g.translate(me.x, me.y);
    g.beginPath(); g.arc(0, 0, 14 * dpr, 0, Math.PI * 2); g.fillStyle = 'rgba(31,124,242,.18)'; g.fill();
    g.rotate((h.heading * Math.PI) / 180);
    g.beginPath(); g.moveTo(0, -10 * dpr); g.lineTo(7.5 * dpr, 8 * dpr); g.lineTo(0, 4 * dpr); g.lineTo(-7.5 * dpr, 8 * dpr); g.closePath();
    g.fillStyle = '#1f7cf2'; g.fill(); g.lineWidth = 2 * dpr; g.strokeStyle = '#fff'; g.stroke();
    g.restore();
  };
  renderCard();
  // It opens on the middle of your city, when that is where you are.
  if (!opts.teleport && opts.zoom === undefined) {
    const middle = opts.markers().filter((m) => m.mark && m.big && haversine(here0, m) < 4000);
    if (middle.length > 1) takeIn([...middle, here0], .86, 16.4);
  }
  // Teleport mode: frame your buildings (and you) and list them beside the map.
  if (opts.teleport) {
    const tps = opts.markers().filter((m) => m.teleport);
    const near = tps.filter((m) => haversine(here0, m) < 15000);
    if (near.length) takeIn([...near, here0], .8, 17);
    const list = tpEl.querySelector<HTMLDivElement>('.ow-wm-tp-list')!;
    list.innerHTML = tps.map((m, i) => `<button data-i="${i}"><span class="dot" style="background:${esc(m.color)}"></span><span><b>${esc(m.label ?? 'Building')}</b><small>${esc(m.sub ?? `${formatDistance(haversine(here0, m))} away`)}</small></span></button>`).join('');
    const tq = tpEl.querySelector<HTMLInputElement>('.ow-wm-tp-q')!;
    tq.classList.toggle('hidden', tps.length < 8);
    tq.addEventListener('input', () => {
      const q = tq.value.trim().toLowerCase();
      list.querySelectorAll<HTMLButtonElement>('button[data-i]').forEach((b) => b.classList.toggle('hidden', !!q && !(tps[Number(b.dataset.i)].label ?? '').toLowerCase().includes(q)));
    });
    tq.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const b = list.querySelector<HTMLButtonElement>('button[data-i]:not(.hidden)'); b?.click(); } });
    list.querySelectorAll<HTMLButtonElement>('button[data-i]').forEach((b) => {
      const m = tps[Number(b.dataset.i)];
      b.addEventListener('click', () => teleport(m));
      b.addEventListener('mouseenter', () => go(m, Math.max(zoom, 16)));
    });
    tpEl.classList.toggle('hidden', !tps.length);
  }
  raf = requestAnimationFrame(frame);
  if (opts.search0) input.focus();

  const api = {
    close() {
      if (current !== api) return;
      current = null;
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', resize);
      map.style = prevStyle;
      el.remove();
      setOverlayOpen(false);
      opts.onClose?.();
    },
  };
  current = api;
  return api;
}
