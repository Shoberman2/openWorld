// Settings, as Operations has them: one sheet at the side, over the city or the start screen, and what you would look for
// first comes first. Then the city, what is linked to it, every key (click one, press a new one), your team, and what this is.
import { ACTIONS, RESERVED, keyName, keymap, type ActionGroup } from '../keymap.ts';
import { prefs, setPref, onPrefs, applyQuality } from '../prefs.ts';
import { ATTRIBUTION, lookLabels, type HudLocation } from './hud.ts';
import { openPanel, panelOpen, toast, type Panel } from './panel.ts';
import { showDownloads } from '../download.ts';
import { planUsage } from './planUsage.ts';
import { DEMO, REPO_URL } from '../demo.ts';
import { canNotify, setNotify } from '../background.ts';
import { esc } from '../interact.ts';
import { agentsTab } from './agentKeys.ts';
import { teamTab } from '../team/settingsTab.ts';
import { Ear } from '../voice/ear.ts';
import { zoomWords } from '../city/hands.ts';
import { rebuild } from '../start/where.ts';
import './settings.css';
import { WEATHERS } from './nowBar.ts';

export type Tab = 'general' | 'city' | 'agents' | 'controls' | 'team' | 'about';
const TABS: [Tab, string][] = [['general', 'General'], ['city', 'City'], ['agents', DEMO ? 'Get the app' : 'Connections'], ['controls', 'Controls'], ['team', 'Team'], ['about', 'About']];

/** What there is only in the city, and not on the first page: where you are, your project folders, and the setup once more. */
interface SettingsSource { location: () => HudLocation | null; folders(): void; setup(): void }
let source: SettingsSource | null = null;
/** (While the start screen is up the city is only behind it, and so would be whatever opens there.) */
const inTheCity = () => !!source && !document.body.classList.contains('at-start');
let current: Panel | null = null;

// The location card is a Settings choice; the old city HUD's chips follow it too.
const applyLocationPref = () => document.body.classList.toggle('show-location', prefs.showLocation);
applyLocationPref();
onPrefs(applyLocationPref);

/** In-game: live location data. */
export function installSettings(src: SettingsSource) {
  source = src;
}

export function toggleSettings(tab?: Tab) {
  if (current) current.close();
  else if (!panelOpen()) openSettings(tab);
}

export function openSettings(tab: Tab = 'general') {
  const from = document.activeElement as HTMLElement | null, panel = openPanel({ title: 'Settings', wide: true });
  current = panel;
  panel.el.classList.add('settings-panel');
  panel.el.setAttribute('role', 'dialog');
  panel.el.setAttribute('aria-label', 'Settings');
  // Beside the sheet is the way out as well.
  const room = document.getElementById('panel-root')!, beside = (e: Event) => { if (e.target === room) panel.close(); };
  room.addEventListener('click', beside);
  // Before anything in here can go wrong: closing it always gives the page back.
  let cleanup: (() => void) | null = null;
  panel.onClose(() => {
    cleanup?.();
    current = null;
    room.removeEventListener('click', beside);
    document.body.classList.remove('settings-open');
    // The keyboard goes back to where it came from.
    if (from && from !== document.body && from.isConnected) from.focus({ preventScroll: true });
  });
  document.body.classList.add('settings-open');
  panel.body.innerHTML = `
    <div class="st-tabs" role="tablist" aria-label="Settings">${TABS.map(([id, label]) => `<button type="button" role="tab" data-tab="${id}" data-name="${label}">${label}</button>`).join('')}</div>
    <div class="st-page" role="tabpanel"></div>`;
  const page = panel.body.querySelector<HTMLElement>('.st-page')!, tabs = [...panel.body.querySelectorAll<HTMLButtonElement>('[data-tab]')];

  const show = (t: Tab) => {
    cleanup?.();
    cleanup = null;
    for (const b of tabs) { const on = b.dataset.tab === t; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; if (on) b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
    page.setAttribute('aria-label', TABS.find(([id]) => id === t)![1]);
    if (t === 'agents' && DEMO) {
      page.innerHTML = '<div class="st-intro"><p>The agents and projects in this demo are samples. Use the desktop app to follow your own sessions and talk to the operator.</p><button type="button" class="st-btn" aria-haspopup="dialog">Download app</button></div>';
      page.querySelector('button')!.addEventListener('click', showDownloads);
    } else cleanup = { general, city, agents, controls, team: teamTab, about }[t](page);
    panel.body.scrollTop = 0;
  };
  /** What OpenWorld is connected to, and under it how much of your plans is used. */
  const agents = (el: HTMLElement) => {
    const part = document.createElement('div'), usage = planUsage(), leave = agentsTab(part, inTheCity() ? () => { panel.close(); source!.folders(); } : undefined);
    el.replaceChildren(part, usage.el);
    return () => { leave(); usage.stop(); };
  };
  for (const b of tabs) b.addEventListener('click', () => show(b.dataset.tab as Tab));
  panel.body.querySelector('.st-tabs')!.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[(e as KeyboardEvent).key], i = tabs.indexOf(document.activeElement as HTMLButtonElement);
    if (!step || i < 0) return;
    e.preventDefault(); e.stopPropagation();
    const next = tabs[(i + step + tabs.length) % tabs.length];
    show(next.dataset.tab as Tab); next.focus();
  });
  // A row is its switch, or its list of choices, from end to end. (Not where words were marked to copy them.)
  panel.body.addEventListener('click', (e) => {
    const at = e.target as HTMLElement, line = at.closest('.st-row');
    if (!line || at.closest('button, a, input, select, summary') || String(getSelection() ?? '')) return;
    const one = line.querySelector<HTMLElement>('.st-switch:not(:disabled)');
    if (one) { one.click(); return; }
    try { line.querySelector('select')?.showPicker(); } catch { /* An older browser: the list itself opens it. */ }
  });
  show(tab);
  // (The sheet has the keyboard, and not the first word in it: nothing is outlined before a key was used.)
  panel.el.tabIndex = -1;
  panel.el.focus({ preventScroll: true });
  return panel;
}

// ---------- What the pages are made of ----------

/** One row: what it is, a few words where they are needed, and the control at its end. */
const row = (label: string, sub: string, control: string, as = 'div') => `<${as} class="st-row"><span class="st-act"><b>${esc(label)}</b>${sub && `<span>${sub}</span>`}</span>${control}</${as}>`;
const toggle = (id: string, label: string, sub: string, on: boolean) => row(label, esc(sub), `<button type="button" class="st-switch" role="switch" aria-checked="${on}" data-toggle="${id}" aria-label="${esc(label)}"><i></i></button>`);
const pick = (id: string, label: string, sub: string, now: string, options: readonly (readonly [string, string])[]) => row(label, sub, `<select data-pick="${id}">${options.map(([value, name]) => `<option value="${value}"${value === now ? ' selected' : ''}>${esc(name)}</option>`).join('')}</select>`, 'label');
const group = (title: string, rows: string[], after = '') => `<section class="st-group">${title && `<h4>${title}</h4>`}<div class="st-list">${rows.join('')}</div>${after}</section>`;
const fine = (text: string) => `<p class="st-fine">${text}</p>`;

/** Every choice that is kept with the preferences, by the name its control has. */
const SWITCHES: Record<string, () => void> = {
  loc: () => setPref('showLocation', !prefs.showLocation),
  'tour-agents': () => setPref('tourAgents', !prefs.tourAgents),
  bubbles: () => setPref('taskBubbles', !prefs.taskBubbles),
  'keep-weather': () => setPref('keepWeather', !prefs.keepWeather),
  look: () => { lookLabels.on = !lookLabels.on; },
  sound: () => setPref('muted', !prefs.muted),
  'voice-replies': () => setPref('voiceReplies', !prefs.voiceReplies),
  'voice-keep': () => setPref('voiceKeep', !prefs.voiceKeep),
};
const PICKS: Record<string, (to: string) => void> = {
  start: (to) => setPref('startView', to as typeof prefs.startView),
  angle: (to) => setPref('mapAngle', to as typeof prefs.mapAngle),
  clock: (to) => setPref('clock', to as typeof prefs.clock),
  weather: (to) => setPref('weather', to as typeof prefs.weather),
  // (What it draws with is set up when the page loads.)
  quality: (to) => applyQuality(to as typeof prefs.quality, rebuild),
};
/** A page of rows: drawn again whenever something on it was changed. */
function choices(page: HTMLElement, draw: () => string) {
  const render = () => {
    const had = page.contains(document.activeElement) ? document.activeElement as HTMLElement : null, key = had && ['toggle', 'chat', 'style', 'pick'].find((k) => had.dataset[k]);
    page.innerHTML = draw();
    if (key) page.querySelector<HTMLElement>(`[data-${key}="${CSS.escape(had!.dataset[key]!)}"]`)?.focus({ preventScroll: true });
  };
  const onClick = (e: MouseEvent) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-toggle],[data-style],[data-chat],[data-setup]');
    if (!t) return;
    if ('setup' in t.dataset) { current?.close(); source?.setup(); return; }
    if (t.dataset.style) setPref('look', t.dataset.style as typeof prefs.look);
    else if (t.dataset.chat) setPref('chatTheme', t.dataset.chat === 'dark' ? 'dark' : 'light');
    else if (t.dataset.toggle === 'notify') {
      const on = !prefs.notify;
      void setNotify(on).then((problem) => {
        if (problem) toast(esc(problem), 9000);
        if (page.contains(t)) render();
      });
      return;
    } else SWITCHES[t.dataset.toggle!]?.();
    render();
  };
  const onInput = (e: Event) => {
    const r = e.target as HTMLInputElement;
    if (r.dataset.pick) { PICKS[r.dataset.pick]?.(r.value); render(); return; }
    if (r.type !== 'range') return;
    setPref('volume', Number(r.value) / 100);
    r.nextElementSibling!.textContent = `${r.value}%`;
  };
  page.addEventListener('click', onClick);
  page.addEventListener('input', onInput);
  render();
  return () => { page.removeEventListener('click', onClick); page.removeEventListener('input', onInput); };
}

// ---------- General ----------

const general = (page: HTMLElement) => choices(page, () => {
  const speak = keymap.keys('speak')[0], volume = Math.round(prefs.volume * 100);
  return group('', [
    row('Look', '', `<span class="st-seg" role="radiogroup" aria-label="Look">${(['light', 'dark'] as const).map((t) => `<button type="button" data-chat="${t}" role="radio" aria-checked="${prefs.chatTheme === t}">${t === 'light' ? 'Light' : 'Dark'}</button>`).join('')}</span>`),
    pick('start', DEMO ? 'A city opens on' : 'OpenWorld opens on', '', DEMO && prefs.startView === 'start' ? 'map' : prefs.startView, [...(DEMO ? [] : [['start', 'Start screen'] as const]), ['map', DEMO ? 'The map' : 'The city'], ['street', 'The street']]),
    ...(DEMO || !canNotify() ? [] : [toggle('notify', 'Notifications', 'When an agent finishes or needs you.', prefs.notify)]),
    ...(DEMO || !inTheCity() ? [] : [row('Setup', 'The operator’s name, your folders and notifications.', '<button type="button" class="st-btn" data-setup>Start again</button>')]),
  ]) + group('Sound And Voice', [
    toggle('sound', 'Sound', 'The city, and a chime when an agent needs you.', !prefs.muted),
    ...(prefs.muted ? [] : [
      row('Volume', '', `<span class="st-vol"><input type="range" min="0" max="100" step="1" value="${volume}" aria-label="Volume"><output>${volume}%</output></span>`),
      ...(Ear.supported() ? [toggle('voice-replies', 'Read answers aloud', '', prefs.voiceReplies)] : []),
    ]),
    ...(!Ear.supported() ? [] : [row('Talk to the city', 'Press the microphone and say “Show the map” or “Make it night”.', speak ? `<kbd class="st-key fixed">${esc(keyName(speak))}</kbd>` : ''),
    toggle('voice-keep', 'Keep listening', 'Until you press the microphone again.', prefs.voiceKeep)]),
  ], Ear.supported() ? fine('Your voice becomes words on this computer and is never sent anywhere. The first time, it downloads a speech model.') : '');
});

// ---------- City ----------

const STYLES = [['smooth', 'Realistic'], ['toy', 'Toy'], ['animated', 'Animated'], ['pixel', 'Pixel']] as const;
/** In the city, what Automatic picked for this computer (the engine stamps it on the page). */
function autoNote() {
  const t = document.documentElement.dataset.quality;
  return prefs.quality === 'auto' && t ? `Automatic is ${t === 'ultra' ? 'Ultra' : t === 'low' ? 'Performance' : 'High'} on this computer.` : '';
}
const city = (page: HTMLElement) => choices(page, () => `
  <section class="st-group"><h4>Style</h4>
    <div class="st-tiles" role="radiogroup" aria-label="Style">${STYLES.map(([id, label]) => `<button type="button" data-style="${id}" role="radio" aria-checked="${prefs.look === id}"><img src="/start/look-${id}.webp" width="330" height="216" alt=""><span>${label}</span></button>`).join('')}</div>
  </section>
  ${group('Day And Weather', [
    pick('clock', 'Time of day', prefs.clock === 'work' ? 'Day while agents work, dusk when they rest.' : '', prefs.clock, [['work', 'Follows the work'], ['real', 'My clock'], ['city', 'A day in 24 minutes']]),
    pick('weather', 'Weather', '', prefs.weather, WEATHERS.map((w) => [w.id, w.id === 'live' ? 'Real weather' : w.label] as const)),
    toggle('keep-weather', 'Same weather everywhere', '', prefs.keepWeather),
  ])}
  ${group('On The Map', [
    pick('angle', 'Angle', '', prefs.mapAngle, [['auto', 'Usual'], ['skyline', 'Low'], ['overhead', 'From above']]),
    toggle('bubbles', 'What agents are doing', 'On the cards over the buildings, and in speech bubbles.', prefs.taskBubbles),
    toggle('tour-agents', 'Visit agents by itself', 'When you leave the city alone for a while.', prefs.tourAgents),
  ])}
  ${group('On The Street', [
    toggle('look', 'Building names', 'Of the one you look at.', lookLabels.on),
    toggle('loc', 'Where I am', 'Address, height and direction, in the corner.', prefs.showLocation),
  ])}
  ${group('Graphics', [
    pick('quality', 'Quality', autoNote(), prefs.quality, [['auto', 'Automatic'], ['ultra', 'Ultra'], ['high', 'High'], ['low', 'Performance']]),
  ], fine('Ultra is the sharpest. Performance suits an older computer. The city loads again when you change it.'))}`);

// ---------- Controls ----------

const GROUPS: [ActionGroup, string][] = [['World', 'City'], ['Moving', 'On Foot'], ['Vehicles', 'Vehicles'], ['Flying', 'In The Air']];
/** One that is always the same. */
const still = (label: string, how: string) => row(label, '', `<span class="st-how">${how}</span>`);

function controls(page: HTMLElement) {
  let capture: { id: string; slot: 0 | 1 } | null = null;
  let note = '';

  const render = () => {
    page.innerHTML = `
      ${group('Mouse And Trackpad', [
        still('Move the city', 'Drag'),
        still('Zoom', zoomWords().replace(/ to zoom$/, '')),
        still('Turn the city', 'Shift and drag'),
        still('Look around on the street', 'Click, then move'),
      ])}
      ${GROUPS.map(([g, title], i) => `
        <section class="st-group">
          <div class="st-head"><h4>${title}</h4>${i || ACTIONS.every((a) => keymap.isDefault(a.id)) ? '' : '<button type="button" class="st-btn" data-reset-all>Reset keys</button>'}</div>
          ${i ? '' : `<p class="st-note" role="status">${note || (capture ? 'Press the new key. Esc cancels, Backspace clears.' : 'Click a key to change it.')}</p>`}
          <div class="st-list">${ACTIONS.filter((a) => a.group === g).map((a) => {
            const keys = keymap.keys(a.id);
            const slot = (i: 0 | 1) => {
              const k = keymap.slots(a.id)[i];
              const on = capture?.id === a.id && capture.slot === i;
              return `<button type="button" class="st-key${on ? ' capturing' : ''}${k ? '' : ' empty'}" data-bind="${a.id}" data-slot="${i}" title="${on ? 'Press a key' : k ? 'Click to change' : 'Add a key'}"${k || on ? '' : ` aria-label="Add a key for ${esc(a.label)}"`}>${on ? 'Press a key' : k ? esc(keyName(k)) : '+'}</button>`;
            };
            return `
            <div class="st-row${keys.length ? '' : ' unbound'}">
              <div class="st-act"><b>${esc(a.label)}</b>${a.hint ? `<span>${esc(a.hint)}</span>` : ''}</div>
              <div class="st-keys">${keymap.isDefault(a.id) ? '' : `<button type="button" class="st-btn ghost" data-reset="${a.id}" title="Back to ${esc(a.defaults.filter(Boolean).map((k) => keyName(k!)).join(' / '))}">Reset</button>`}${slot(0)}${slot(1)}</div>
            </div>`;
          }).join('')}${g === 'World' ? still('Close, or back up to the map', 'Esc') + still('Let go of the mouse while you hold it', 'Alt') + still('Choose in photo mode', '↑ ↓ ← →') : ''}</div>
        </section>`).join('')}`;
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

// ---------- About ----------

/** Whose map this is. */
const CREDITS = `<p class="st-credits"><b>Map credits</b> ${esc(ATTRIBUTION)} · Weather: Open-Meteo</p>`;

function about(page: HTMLElement) {
  /** (The card in the corner of the street says it shorter.) */
  const loc = () => {
    const l = source?.location();
    return l ? { ...l, alt: l.alt.replace(/^Alt /, '').replace(/ · AGL (.+)$/, ', $1 above the ground'), hdg: l.hdg.replace(/^Hdg /, '').split(' · ')[0] } : null;
  };
  let version = '', gone = false;
  const render = () => {
    const l = loc(), here = l?.coord ? l : null;
    page.innerHTML = group('', [
      row('Guide', 'On GitHub, with everything OpenWorld can do.', `<a class="st-btn" href="${REPO_URL}#readme" target="_blank" rel="noopener">Open</a>`),
      ...(version ? [row('Version', '', `<span class="st-how">${esc(version)}</span>`)] : []),
    ]) + (here ? group('Where You Are', [
      row(here.place, esc(here.time), ''),
      ...([['Coordinates', 'coord'], ['Height', 'alt'], ['Direction', 'hdg'], ['Weather', 'weather']] as const).map(([label, f]) => row(label, '', `<span class="st-how" data-f="${f}">${esc(here[f])}</span>`)),
    ]) : '') + CREDITS;
  };
  // Refresh the numbers in place twice a second (their text, not the whole page).
  const timer = window.setInterval(() => {
    const l = loc();
    if (!l) return;
    for (const f of ['coord', 'alt', 'hdg', 'weather'] as const) { const el = page.querySelector(`[data-f="${f}"]`); if (el && el.textContent !== l[f]) el.textContent = l[f]; }
  }, 500);
  render();
  // (Every answer of OpenWorld's own server says which one it is.)
  void fetch('/api/me', { method: 'HEAD' }).then((res) => { version = res.headers.get('x-openworld') ?? ''; if (!gone) render(); }, () => { /* It is not there: then nothing is said of it. */ });
  return () => { gone = true; clearInterval(timer); };
}
