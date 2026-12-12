// Settings: every control (click a key, press a new one), display and sound, and the live location
// readout that used to sit top left. Opens from the gear button, the Settings key, or the landing page.
import { ACTIONS, RESERVED, keyName, keymap, type ActionGroup } from '../keymap.ts';
import { prefs, setPref, onPrefs, applyQuality } from '../prefs.ts';
import { ATTRIBUTION, lookLabels, type HudLocation } from './hud.ts';
import { openPanel, panelOpen, toast, type Panel } from './panel.ts';
import { showDownloads } from '../download.ts';
import { DEMO } from '../demo.ts';
import { canNotify, setNotify } from '../background.ts';
import { esc } from '../interact.ts';
import { theChairs } from '../chat/chairName.ts';
import { agentsTab } from './agentKeys.ts';
import { teamTab } from '../team/settingsTab.ts';
import { Ear } from '../voice/ear.ts';
import './settings.css';
import { WEATHERS } from './nowBar.ts';

type Tab = 'controls' | 'agents' | 'team' | 'display' | 'location';

/** Live data the in-game Settings can show; the landing page has none. */
interface SettingsSource { location: () => HudLocation | null }
let source: SettingsSource | null = null;
let current: Panel | null = null;

const GROUPS: ActionGroup[] = ['Moving', 'Flying', 'World', 'Vehicles'];

// The location card is a Settings choice; the old city HUD's chips follow it too.
const applyLocationPref = () => document.body.classList.toggle('show-location', prefs.showLocation);
applyLocationPref();
onPrefs(applyLocationPref);

/** In-game: live location data. Settings open from the chat panel or the Settings key. */
export function installSettings(src: SettingsSource) {
  source = src;
}

export function toggleSettings(tab?: Tab) {
  if (current) current.close();
  else if (!panelOpen()) openSettings(tab);
}

export function openSettings(tab: Tab = 'controls') {
  const panel = openPanel({ title: 'Settings', subtitle: 'Controls, agents, display and sound', avatar: '⚙', color: '#d7dde8', wide: true });
  current = panel;
  panel.el.classList.add('settings-panel');
  document.body.classList.add('settings-open');
  const tabs: [Tab, string][] = [['controls', 'Controls'], ['agents', DEMO ? 'Get the app' : 'Agents & keys'], ['team', 'Team'], ['display', 'Display & sound'], ['location', 'Location']];
  panel.body.innerHTML = `
    <div class="st-tabs" role="tablist">${tabs.map(([id, label]) => `<button role="tab" data-tab="${id}">${label}</button>`).join('')}</div>
    <div class="st-page"></div>`;
  const page = panel.body.querySelector<HTMLElement>('.st-page')!;
  let cleanup: (() => void) | null = null;

  const show = (t: Tab) => {
    cleanup?.();
    cleanup = null;
    panel.body.querySelectorAll<HTMLElement>('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === t)));
    if (t === 'controls') cleanup = controls(page);
    else if (t === 'agents') {
      if (DEMO) {
        page.innerHTML = '<div class="st-intro"><p>The demo uses scripted chats and sample projects. Download OpenWorld to work with your own models and repositories.</p><button type="button" class="st-btn" aria-haspopup="dialog">Download for Mac</button></div>';
        page.querySelector('button')!.addEventListener('click', showDownloads);
      } else cleanup = agentsTab(page);
    }
    else if (t === 'team') cleanup = teamTab(page);
    else if (t === 'display') cleanup = display(page);
    else cleanup = location(page);
    panel.body.scrollTop = 0;
  };
  panel.body.querySelectorAll<HTMLElement>('[data-tab]').forEach((b) => b.addEventListener('click', () => show(b.dataset.tab as Tab)));
  panel.onClose(() => { cleanup?.(); current = null; document.body.classList.remove('settings-open'); });
  show(source || tab !== 'location' ? tab : 'controls');
  return panel;
}

/** In the game, which tier Auto picked for this computer (the engine stamps it on the page). */
function autoNote() {
  const t = document.documentElement.dataset.quality;
  if (prefs.quality !== 'auto' || !t) return '';
  return `Auto is using <b>${t === 'ultra' ? 'Ultra' : t === 'low' ? 'Performance' : 'High'}</b> on this computer. `;
}

// ---------- Controls ----------

function controls(page: HTMLElement) {
  let capture: { id: string; slot: 0 | 1 } | null = null;
  let note = '';

  const render = () => {
    page.innerHTML = `
      <div class="st-intro">
        <p>Click a key to change it, then press the new one. <b>Esc</b> cancels, <b>Backspace</b> clears. If the key was already in use, the two actions swap.</p>
        <button class="st-btn" data-reset-all>Reset all to defaults</button>
      </div>
      ${note ? `<div class="st-note">${note}</div>` : ''}
      ${GROUPS.map((g) => `
        <section class="st-group">
          <h4>${g}</h4>
          ${ACTIONS.filter((a) => a.group === g).map((a) => {
            const keys = keymap.keys(a.id);
            const slot = (i: 0 | 1) => {
              const k = keymap.slots(a.id)[i];
              const on = capture?.id === a.id && capture.slot === i;
              return `<button class="st-key${on ? ' capturing' : ''}${k ? '' : ' empty'}" data-bind="${a.id}" data-slot="${i}" title="${on ? 'Press a key' : 'Click to change'}">${on ? 'Press a key…' : k ? esc(keyName(k)) : i === 0 ? 'Unbound' : '+'}</button>`;
            };
            return `
            <div class="st-row${keys.length ? '' : ' unbound'}">
              <div class="st-act"><b>${esc(a.label)}</b>${a.hint ? `<span>${esc(a.hint)}</span>` : ''}</div>
              <div class="st-keys">${slot(0)}${slot(1)}<button class="st-undo" data-reset="${a.id}" title="Back to ${esc(a.defaults.filter(Boolean).map((k) => keyName(k!)).join(' / '))}" ${keymap.isDefault(a.id) ? 'hidden' : ''}>↺</button></div>
            </div>`;
          }).join('')}
        </section>`).join('')}
      <section class="st-group">
        <h4>Always</h4>
        <div class="st-row fixed"><div class="st-act"><b>Look around</b><span>Click the game, then move the mouse · wheel zooms the camera</span></div><div class="st-keys"><span class="st-key fixed">Mouse</span></div></div>
        <div class="st-row fixed"><div class="st-act"><b>Close · release the mouse</b></div><div class="st-keys"><span class="st-key fixed">Esc</span></div></div>
        <div class="st-row fixed"><div class="st-act"><b>Photo mode menu</b><span>Choose and change settings in photo mode</span></div><div class="st-keys"><span class="st-key fixed">↑ ↓ ← →</span></div></div>
      </section>`;
  };

  const onClick = (e: MouseEvent) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-bind],[data-reset],[data-reset-all]');
    if (!t) return;
    if (t.dataset.bind) {
      const next = { id: t.dataset.bind, slot: Number(t.dataset.slot) as 0 | 1 };
      capture = capture && capture.id === next.id && capture.slot === next.slot ? null : next;
      note = '';
    } else if (t.dataset.reset) {
      keymap.reset(t.dataset.reset);
      note = `<b>${esc(keymap.action(t.dataset.reset)!.label)}</b> is back to ${esc(keymap.label(t.dataset.reset))}.`;
      capture = null;
    } else {
      keymap.reset();
      note = 'Every key is back to its default.';
      capture = null;
    }
    render();
  };

  // Capture phase on window, ahead of the game, the phone and Esc-closes-the-panel.
  const onKey = (e: KeyboardEvent) => {
    if (!capture) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat) return;
    const a = keymap.action(capture.id)!;
    if (e.code === 'Escape') { capture = null; render(); return; }
    if (e.code === 'Backspace' || e.code === 'Delete') {
      keymap.bind(a.id, capture.slot, null);
      note = `Cleared a key from <b>${esc(a.label)}</b>.`;
      capture = null;
      render();
      return;
    }
    if (RESERVED.has(e.code) || !e.code) { note = `<b>${esc(keyName(e.code || e.key))}</b> can't be used: the browser keeps it.`; render(); return; }
    const from = keymap.bind(a.id, capture.slot, e.code);
    note = from
      ? `<b>${esc(keyName(e.code))}</b> moved from <b>${esc(from.label)}</b> to <b>${esc(a.label)}</b>; ${esc(from.label)} is now ${esc(keymap.label(from.id))}.`
      : `<b>${esc(a.label)}</b> is now <b>${esc(keyName(e.code))}</b>.`;
    capture = null;
    render();
  };

  page.addEventListener('click', onClick);
  window.addEventListener('keydown', onKey, true);
  render();
  return () => { page.removeEventListener('click', onClick); window.removeEventListener('keydown', onKey, true); };
}

// ---------- Display & sound ----------

function display(page: HTMLElement) {
  const render = () => {
    page.innerHTML = `
      <section class="st-group">
        <h4>On screen</h4>
        ${toggle('loc', 'Location panel', 'Coordinates, altitude, heading, weather and address in the top-left corner. Always in Settings › Location.', prefs.showLocation)}
        ${toggle('look', 'Building names', 'Name and address of the building in the middle of the view.', lookLabels.on)}
        <div class="st-row">
          <div class="st-act"><b>Chat color</b><span>The chat in the top-right corner opens white. Dark suits a night in the city.</span></div>
          <div class="st-seg" role="radiogroup" aria-label="Chat color">
            <button data-chat="light" role="radio" aria-checked="${prefs.chatTheme === 'light'}">Light</button>
            <button data-chat="dark" role="radio" aria-checked="${prefs.chatTheme === 'dark'}">Dark</button>
          </div>
        </div>
        ${DEMO || !canNotify() ? '' : toggle('notify', 'Reply notifications', 'A desktop notification when a reply lands while OpenWorld is in the background. The tab always shows who is working and what is waiting.', prefs.notify)}
      </section>
      <section class="st-group">
        <h4>City Activity</h4>
        <label class="st-row"><span class="st-act"><b>Map angle</b><span>Choose the skyline, a view from above or the usual angle for each city.</span></span>
          <select data-angle>${[['auto','City default'],['skyline','Skyline'],['overhead','Overhead']].map(([id,label]) => `<option value="${id}" ${prefs.mapAngle === id ? 'selected' : ''}>${label}</option>`).join('')}</select>
        </label>
        ${toggle('tour-agents', 'Follow agents when idle', 'Visit agents automatically when you leave the city map open.', prefs.tourAgents)}
        <label class="st-row"><span class="st-act"><b>Time of day</b><span>Agent activity brings daylight as work picks up. The city settles into dusk when agents rest.</span></span>
          <select data-clock>${[['work','Agent activity'],['real','My clock'],['city','24-minute day']].map(([id,label]) => `<option value="${id}" ${prefs.clock === id ? 'selected' : ''}>${label}</option>`).join('')}</select>
        </label>
        <label class="st-row"><span class="st-act"><b>Weather</b><span>Live follows the location on the map. Pick a condition to override it.</span></span>
          <select data-weather>${WEATHERS.map(w => `<option value="${w.id}" ${prefs.weather === w.id ? 'selected' : ''}>${w.label}</option>`).join('')}</select>
        </label>
        ${toggle('keep-weather', 'Keep weather across cities', 'Carry your chosen conditions to the next city.', prefs.keepWeather)}
        ${toggle('bubbles', 'Agent updates', 'Show a short task bubble above each working agent on the city map.', prefs.taskBubbles)}
      </section>
      <section class="st-group">
        <h4>Graphics</h4>
        <div class="st-row">
          <div class="st-act"><b>Look</b><span>Toy is a bright model city, sharp where you look and soft around it. Realistic is the full picture. Animated draws the same city like an animated film, with ink lines and flat, bright color. Pixel draws it in chunky pixels. Switches right away.</span></div>
          <div class="st-seg" role="radiogroup" aria-label="Look">
            <button data-style="toy" role="radio" aria-checked="${prefs.look === 'toy'}">Toy</button>
            <button data-style="smooth" role="radio" aria-checked="${prefs.look === 'smooth'}">Realistic</button>
            <button data-style="animated" role="radio" aria-checked="${prefs.look === 'animated'}">Animated</button>
            <button data-style="pixel" role="radio" aria-checked="${prefs.look === 'pixel'}">Pixel</button>
          </div>
        </div>
        <div class="st-row">
          <div class="st-act"><b>A city opens on</b><span>The map shows the whole city from above with every project and who is working. The street puts you where you stand. Press ${keymap.label('city-view')} to switch at any time.</span></div>
          <div class="st-seg" role="radiogroup" aria-label="A city opens on">
            <button data-start="map" role="radio" aria-checked="${prefs.startView === 'map'}">The map</button>
            <button data-start="street" role="radio" aria-checked="${prefs.startView === 'street'}">The street</button>
          </div>
        </div>
        <div class="st-row">
          <div class="st-act"><b>Quality</b><span>Ultra renders up to 4K with sharper shadows, finer ambient occlusion, extra antialiasing and more of the city in detail, and lowers the resolution by itself if frames run long. Performance renders less and streams a smaller area: for older laptops and VR. ${autoNote()}Changing it reloads; you'll be right back.</span></div>
          <div class="st-seg" role="radiogroup">
            <button data-q="auto" aria-checked="${prefs.quality === 'auto'}">Auto</button>
            <button data-q="ultra" aria-checked="${prefs.quality === 'ultra'}">Ultra</button>
            <button data-q="high" aria-checked="${prefs.quality === 'high'}">High</button>
            <button data-q="low" aria-checked="${prefs.quality === 'low'}">Performance</button>
          </div>
        </div>
      </section>
      <section class="st-group">
        <h4>Sound</h4>
        ${toggle('sound', 'Sound', 'Wind, traffic, the city, the chime when an agent needs you, and spoken replies. Off until you turn it on here.', !prefs.muted)}
        <div class="st-row">
          <div class="st-act"><b>Volume</b><span>How loud it is once sound is on.</span></div>
          <div class="st-vol"><input type="range" min="0" max="100" step="1" value="${Math.round(prefs.volume * 100)}" aria-label="Volume"><output>${Math.round(prefs.volume * 100)}%</output></div>
        </div>
      </section>
      ${Ear.supported() ? `<section class="st-group">
        <h4>Voice</h4>
        <div class="st-row">
          <div class="st-act"><b>Speak</b><span>Press Speak in the chat bar${keymap.keys('speak')[0] ? `, or ${keymap.label('speak')},` : ''} and say what you want: "Show the map", "Make it night", "Let it snow", "Go to" a project by name${DEMO ? '' : ', "Visit the Chairman". Anything else goes to the Chairman'}. Your voice is turned into words on this computer and is never sent anywhere. The first time, it downloads a speech model.</span></div>
        </div>
        ${toggle('voice-replies', 'Spoken replies', DEMO ? 'What was done is said aloud, when Sound is on.' : `What was done, and ${esc(theChairs())} answer to what you asked aloud, are read to you, when Sound is on.`, prefs.voiceReplies)}
        ${toggle('voice-keep', 'Keep listening', DEMO ? 'The microphone stays on after you press Speak, until you press it again or say "Stop listening".' : 'The microphone stays on after you press Speak, until you press it again or say "Stop listening". To ask the Chairman while it is on, start with his name: "Chairman, what is everyone working on?"', prefs.voiceKeep)}
      </section>` : ''}`;
  };
  const onClick = (e: MouseEvent) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-toggle],[data-q],[data-style],[data-start],[data-chat]');
    if (!t) return;
    if (t.dataset.q) { if (t.dataset.q !== prefs.quality) applyQuality(t.dataset.q as typeof prefs.quality); return; }
    if (t.dataset.style) { setPref('look', t.dataset.style === 'pixel' ? 'pixel' : t.dataset.style === 'animated' ? 'animated' : t.dataset.style === 'smooth' ? 'smooth' : 'toy'); render(); return; }
    if (t.dataset.start) { setPref('startView', t.dataset.start === 'street' ? 'street' : 'map'); render(); return; }
    if (t.dataset.chat) { setPref('chatTheme', t.dataset.chat === 'dark' ? 'dark' : 'light'); render(); return; }
    const id = t.dataset.toggle;
    if (id === 'loc') setPref('showLocation', !prefs.showLocation);
    else if (id === 'tour-agents') setPref('tourAgents', !prefs.tourAgents);
    else if (id === 'bubbles') setPref('taskBubbles', !prefs.taskBubbles);
    else if (id === 'keep-weather') setPref('keepWeather', !prefs.keepWeather);
    else if (id === 'look') lookLabels.on = !lookLabels.on;
    else if (id === 'sound') setPref('muted', !prefs.muted);
    else if (id === 'voice-replies') setPref('voiceReplies', !prefs.voiceReplies);
    else if (id === 'voice-keep') setPref('voiceKeep', !prefs.voiceKeep);
    else if (id === 'notify') {
      const on = !prefs.notify;
      void setNotify(on).then((problem) => {
        if (problem) toast(esc(problem), 9000);
        else if (on) toast('You will get a notification when a reply lands while OpenWorld is in the background.');
        render();
      });
      return;
    }
    render();
  };
  const onInput = (e: Event) => {
    const r = e.target as HTMLInputElement;
    if (r.matches('[data-angle]')) { setPref('mapAngle', r.value as typeof prefs.mapAngle); return; }
    if (r.matches('[data-clock]')) { setPref('clock', r.value as typeof prefs.clock); return; }
    if (r.matches('[data-weather]')) { setPref('weather', r.value as typeof prefs.weather); return; }
    if (r.type !== 'range') return;
    setPref('volume', Number(r.value) / 100);
    r.nextElementSibling!.textContent = `${r.value}%`;
  };
  page.addEventListener('click', onClick);
  page.addEventListener('input', onInput);
  render();
  return () => { page.removeEventListener('click', onClick); page.removeEventListener('input', onInput); };
}

function toggle(id: string, label: string, sub: string, on: boolean) {
  return `
    <div class="st-row">
      <div class="st-act"><b>${esc(label)}</b><span>${esc(sub)}</span></div>
      <button class="st-switch" role="switch" aria-checked="${on}" data-toggle="${id}" aria-label="${esc(label)}"><i></i></button>
    </div>`;
}

// ---------- Location ----------

/** Whose map this is. It is also on the title screen. */
const CREDITS = `<p class="st-credits"><b>Map credits</b> ${esc(ATTRIBUTION)} · Weather: Open-Meteo</p>`;

function location(page: HTMLElement) {
  const loc = () => source?.location() ?? null;
  const render = () => {
    const l = loc();
    page.innerHTML = l && l.coord ? `
      <div class="st-loc">
        <div class="st-loc-place">${esc(l.place)}</div>
        <div class="st-loc-time">${esc(l.time)}</div>
        <dl>
          <dt>Coordinates</dt><dd data-f="coord">${esc(l.coord)}</dd>
          <dt>Altitude</dt><dd data-f="alt">${esc(l.alt)}</dd>
          <dt>Heading</dt><dd data-f="hdg">${esc(l.hdg)}</dd>
          <dt>Weather</dt><dd data-f="weather">${esc(l.weather)}</dd>
        </dl>
      </div>
      ${toggle('loc', 'Show this on screen', 'Keep the location panel in the top-left corner, under the time and the weather, while you play.', prefs.showLocation)}${CREDITS}`
      : `<div class="st-empty">Your location shows here once you're in the world.</div>${CREDITS}`;
  };
  // Refresh the numbers in place twice a second (the panel's text, not the whole page).
  const timer = window.setInterval(() => {
    const l = loc();
    if (!l) return;
    for (const f of ['coord', 'alt', 'hdg', 'weather'] as const) { const el = page.querySelector(`[data-f="${f}"]`); if (el) el.textContent = l[f]; }
    const p = page.querySelector('.st-loc-place'), t = page.querySelector('.st-loc-time');
    if (p) p.textContent = l.place;
    if (t) t.textContent = l.time;
  }, 500);
  const onClick = (e: MouseEvent) => {
    if ((e.target as HTMLElement).closest('[data-toggle="loc"]')) { setPref('showLocation', !prefs.showLocation); render(); }
  };
  page.addEventListener('click', onClick);
  render();
  return () => { clearInterval(timer); page.removeEventListener('click', onClick); };
}
