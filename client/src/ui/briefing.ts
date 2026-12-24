// The briefing: what happened while you were away. One source of data for two places: the apartment
// desk (a monitor you can read across the room, and a panel when you sit down) and a gentle once-a-day
// prompt. It is for reading: an agent that waits is answered in its own app.
import type { AgentInfo, Briefing } from '../../../shared/types.ts';
import { briefing as briefingApi, onLive, track } from '../api.ts';
import { esc } from '../interact.ts';
import { openPanel, workToast } from './panel.ts';
import { appName, STANDING } from '../../../shared/work.ts';
import { headline } from '../../../shared/briefing.ts';
import type { WorkItem } from '../work/items.ts';
import { projects } from '../work/projects.ts';
import { mayShow } from '../work/publicRepos.ts';
import './briefing.css';
import { keymap } from '../keymap.ts';

export interface BriefingHooks {
  /** Walk/fly to a repo's building. */
  travelTo(repo: string): void;
  /** Show a saved run in Activity, with the way back to it. */
  openAgent(id: string): void;
  goHome?(): void;
}

let current: Briefing | null = null;
let loading: Promise<Briefing> | null = null;
/** Counts how often what may be in it changed: one that was asked for before that is not shown. */
let turn = 0;
const listeners = new Set<(b: Briefing | null) => void>();
/** The saved runs as the rest of the page knows them by now: whether one still waits, all that wait, and who is told what an answer says of that (and has them read again where it differs). */
export interface BriefingRuns { waits(a: AgentInfo): boolean; waiting(): AgentInfo[]; heard(told: AgentInfo[]): void }
let runs: BriefingRuns = { waits: () => true, waiting: () => [], heard() {} };
/** Who waits, by an answer and by the page: the same agents as everywhere else. */
function whoWaits(told: AgentInfo[]): AgentInfo[] {
  const left = told.filter(runs.waits), more = runs.waiting().filter((a) => !told.some((x) => x.id === a.id));
  return left.length === told.length && !more.length ? told : [...left, ...more].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

/** What of it may be shown, and is still so. Its first line is made again of what is left: hidden, it is never taken from the answer, which can name what is not in the lists. */
function fit(b: Briefing): Briefing {
  const { hidden } = projects, left = { since: b.since, finished: hidden ? [] : b.finished, needsInput: hidden ? [] : whoWaits(b.needsInput), failingCi: b.failingCi.filter((f) => mayShow(f.repo)), newPrs: b.newPrs.filter((p) => mayShow(p.repo)) };
  return hidden || left.needsInput !== b.needsInput ? { ...left, headline: headline(left) } : b;
}
function show(b: Briefing) {
  current = b;
  for (const fn of listeners) fn(b);
}
/** The page learned something of the sessions, or of the saved runs. An agent that went on leaves the briefing that is on show, one that asks again comes into it, and no other is asked for. */
export function settleBriefing(known = runs) {
  runs = known;
  if (!current || projects.hidden) return;
  const now = fit(current);
  if (now !== current) show(now);
}

export function currentBriefing() { return current; }

/** Whoever asked while it could not be read: they get the first one that can. */
let later: { all: Promise<void>; go(): void } | null = null;
projects.on(() => {
  if (projects.hidden && projects.unsure) return;
  later?.go();
  later = null;
});
function wait(): Promise<Briefing> {
  if (!later) { let go = () => {}; later = { all: new Promise<void>((ok) => { go = ok; }), go }; }
  return later.all.then(loadBriefing);
}

export function loadBriefing(): Promise<Briefing> {
  // Nobody can say what is hidden (cut off from the server's news, though it may well answer this): it is not asked for.
  if (projects.hidden && projects.unsure) return wait();
  if (loading) return loading;
  const at = turn, asked = briefingApi.get().then((sent): Briefing | Promise<Briefing> => {
    if (at !== turn) return loadBriefing();
    const b = fit(sent);
    show(b);
    // One that went on, as far as is known here, may have asked again since, and one that waits may have been answered.
    if (!projects.hidden) runs.heard(sent.needsInput);
    return b;
  }).finally(() => { if (loading === asked) loading = null; });
  return loading = asked;
}
/** Private projects were hidden or shown again, or nobody can say. What was read before goes from every place that shows it, now, and it is asked for once more as soon as it may be. */
export function renewBriefing() {
  turn++;
  current = loading = null;
  for (const fn of listeners) fn(null);
  if (!(projects.hidden && projects.unsure)) void loadBriefing().catch(() => {});
}

/** Called with fresh data whenever the briefing reloads, and with none when what was read may not be shown any more. */
export function onBriefing(fn: (b: Briefing | null) => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// Anything that changes the briefing reloads it.
let reloadTimer = 0;
onLive((msg) => {
  if (msg.type !== 'pulse:update') return;
  clearTimeout(reloadTimer);
  reloadTimer = window.setTimeout(() => void loadBriefing().catch(() => {}), 1500);
});

export function markBriefingSeen() {
  briefingApi.seen().catch(() => {});
}

/** How many things are waiting on you. */
export const waiting = (b: Briefing) => b.needsInput.length + b.failingCi.length;

function ago(iso: string) {
  const m = (Date.now() - new Date(iso).getTime()) / 60_000;
  if (m < 1) return 'just now';
  if (m < 60) return `${Math.round(m)}m ago`;
  if (m < 60 * 24) return `${Math.round(m / 60)}h ago`;
  return `${Math.round(m / 1440)}d ago`;
}

function when(iso: string) {
  const d = new Date(iso), now = new Date();
  const t = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return `today ${t}`;
  return `${d.toLocaleDateString([], { weekday: 'short' })} ${t}`;
}

function runRow(a: AgentInfo, action: string) {
  return `<li class="bf-row${a.status === 'needs_input' ? ' bf-q' : ''}">
    <span class="bf-dot ${a.status}"></span>
    <div><b>${esc(a.name)} · ${esc(a.repo)}</b><small>${esc(appName(a.provider))} · ${a.status === 'needs_input' ? 'Needs you' : a.status === 'error' ? 'Hit a problem' : 'Finished'}</small>
      <em>${ago(a.endedAt ?? a.startedAt)}</em></div>
    <button class="bf-btn${action === 'Go to it' ? '' : ' ghost'}" data-agent="${esc(a.id)}">${action}</button>
  </li>`;
}

/** The briefing as HTML, for the desk panel. */
export function briefingHtml(b: Briefing) {
  let html = `<p class="bf-headline">${esc(b.headline)}</p><p class="bf-since">Since ${esc(when(b.since))}</p>`;
  if (b.needsInput.length) html += `<h5 class="bf-h">Waiting for you</h5><ul class="bf-list">${b.needsInput.map((a) => runRow(a, 'Go to it')).join('')}</ul>`;
  if (b.failingCi.length) {
    html += `<h5 class="bf-h">CI is red</h5><ul class="bf-list">${b.failingCi.map((f) => `<li class="bf-row">
      <span class="bf-dot error"></span><div><b>${esc(f.repo)}</b><small>Failing${f.since ? ` since ${esc(ago(f.since))}` : ''}</small></div>
      <button class="bf-btn ghost" data-go="${esc(f.repo)}">Go</button></li>`).join('')}</ul>`;
  }
  if (b.finished.length) html += `<h5 class="bf-h">Finished</h5><ul class="bf-list">${b.finished.slice(0, 8).map((a) => runRow(a, 'Details')).join('')}</ul>`;
  if (b.newPrs.length) {
    html += `<h5 class="bf-h">New pull requests</h5><ul class="bf-list">${b.newPrs.slice(0, 8).map((p) => `<li class="bf-row">
      <span class="bf-dot pr"></span><div><b>${esc(p.repo)} #${p.number}</b><small>${esc(p.title)}</small><em>${esc(p.author)}${p.isAgent ? ' (agent)' : ''} · ${ago(p.createdAt)}</em></div>
      <a class="bf-btn ghost" href="${esc(p.url)}" target="_blank" rel="noopener">Open ↗</a></li>`).join('')}</ul>`;
  }
  return html;
}

/** Wire up the buttons briefingHtml() draws. */
export function bindBriefing(el: HTMLElement, hooks: BriefingHooks, after?: () => void) {
  el.querySelectorAll<HTMLElement>('[data-go]').forEach((b) => b.addEventListener('click', () => { after?.(); hooks.travelTo(b.dataset.go!); }));
  el.querySelectorAll<HTMLElement>('[data-agent]').forEach((b) => b.addEventListener('click', () => { after?.(); hooks.openAgent(b.dataset.agent!); }));
}

/** The desk panel: sit down at the apartment desk and read it properly. Marks the briefing seen on close. */
export function openBriefingPanel(hooks: BriefingHooks, from: 'desk' | 'prompt' = 'desk') {
  const panel = openPanel({ title: 'Morning briefing', subtitle: 'What happened while you were away', avatar: '☀', color: '#e8a33d', wide: true });
  panel.el.classList.add('briefing-panel');
  track('briefing_opened', { from });
  const draw = (b: Briefing | null) => {
    if (!b) { panel.body.innerHTML = '<p class="bf-since">Reading the overnight reports…</p>'; return; }
    panel.body.innerHTML = `<div class="bf">${briefingHtml(b)}</div>`;
    bindBriefing(panel.body, hooks, () => panel.close());
  };
  draw(current);
  const off = onBriefing(draw);
  loadBriefing().catch((e) => { panel.body.innerHTML = `<p class="bf-empty">Couldn't load the briefing: ${esc((e as Error).message)}</p>`; });
  panel.footer.innerHTML = `<button class="bf-btn ghost" data-close>Done</button>`;
  panel.footer.querySelector('[data-close]')!.addEventListener('click', () => panel.close());
  panel.onClose(() => { off(); markBriefingSeen(); });
  return panel;
}

const anything = (b: Briefing) => !!b.finished.length || !!waiting(b) || !!b.newPrs.length;
const DAY_KEY = 'ow.briefing.promptedDay';
/**
 * Once a day, when something happened, a gentle nudge: open the briefing here, or go home and read it
 * at the desk. Never on an empty briefing.
 */
export async function maybePromptBriefing(hooks: BriefingHooks) {
  const today = new Date().toDateString();
  try { if (localStorage.getItem(DAY_KEY) === today) return; } catch { /* storage off: prompt every session */ }
  const b = await loadBriefing().catch(() => null);
  if (!b || !anything(b)) return;
  try { localStorage.setItem(DAY_KEY, today); } catch { /* ignore */ }
  const el = workToast(`<b>Your briefing</b> · <span class="bf-toast-line">${esc(b.headline)}</span>
    <span class="bf-toast-actions"><button class="bf-btn" data-open>Read it</button>${hooks.goHome ? '<button class="bf-btn ghost" data-home>At home</button>' : ''}</span>`, 14000);
  el.classList.add('bf-toast');
  // While it is there it says what is so.
  const off = onBriefing((now) => {
    if (el.isConnected && now && anything(now)) { const line = el.querySelector('.bf-toast-line'); if (line) line.textContent = now.headline; return; }
    el.remove();
    off();
  });
  el.querySelector('[data-open]')?.addEventListener('click', () => { el.remove(); openBriefingPanel(hooks, 'prompt'); });
  el.querySelector('[data-home]')?.addEventListener('click', () => { el.remove(); hooks.goHome?.(); });
}

// ------------------------------------------------------------------ desk monitor

/** Draw the briefing onto the apartment desk monitor's canvas (1024×600). */
export function drawBriefingMonitor(x: CanvasRenderingContext2D, b: Briefing | null, clock: string, fallback: WorkItem[]) {
  const W = 1024, H = 600, F = '-apple-system, system-ui, sans-serif';
  const bg = x.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#16202b'); bg.addColorStop(1, '#0d1218');
  x.fillStyle = bg; x.fillRect(0, 0, W, H);
  x.fillStyle = '#e8a33d'; x.font = `600 22px ${F}`; x.fillText('MORNING BRIEFING', 40, 52);
  x.fillStyle = '#8a95a3'; x.font = `22px ${F}`; x.textAlign = 'right'; x.fillText(clock, W - 40, 52); x.textAlign = 'left';
  /** Word-wrap into at most maxLines lines; the last one gets an ellipsis if it runs over. */
  const wrap = (text: string, px: number, y: number, maxW: number, lh: number, maxLines: number) => {
    const words = text.split(/\s+/);
    const lines: string[] = [];
    let line = '';
    for (let i = 0; i < words.length; i++) {
      const t = line ? `${line} ${words[i]}` : words[i];
      if (x.measureText(t).width <= maxW || !line) { line = t; continue; }
      lines.push(line);
      line = words[i];
      if (lines.length === maxLines - 1) { line = words.slice(i).join(' '); break; }
    }
    if (line) {
      let last = line;
      while (x.measureText(last).width > maxW && last.length > 4) last = last.slice(0, -2);
      lines.push(last === line ? line : last + '…');
    }
    for (const l of lines) { x.fillText(l, px, y); y += lh; }
    return y;
  };
  if (!b) {
    x.fillStyle = '#e8e3da'; x.font = `600 34px ${F}`; x.fillText('Your agents', 40, 110);
    x.fillStyle = '#9aa5b3'; x.font = `24px ${F}`;
    fallback.slice(0, 6).forEach((a, i) => x.fillText(`${a.project} · ${a.app} · ${a.step || STANDING[a.standing]}`, 40, 160 + i * 40));
    return;
  }
  x.fillStyle = '#f2ede4'; x.font = `600 36px ${F}`;
  let y = wrap(b.headline, 40, 108, W - 80, 44, 2) + 6;
  const cols: { title: string; color: string; rows: string[] }[] = [
    { title: `Need you · ${b.needsInput.length}`, color: '#ffb347', rows: b.needsInput.map((a) => `${a.repo} · ${appName(a.provider)}`) },
    { title: `New pull requests · ${b.newPrs.length}`, color: '#3ddc97', rows: b.newPrs.map((p) => `${p.repo} #${p.number}`) },
    b.failingCi.length ? { title: `CI red · ${b.failingCi.length}`, color: '#ff6b6b', rows: b.failingCi.map((f) => f.repo) }
      : { title: `Finished · ${b.finished.length}`, color: '#7fb2ff', rows: b.finished.map((a) => `${a.repo} · ${appName(a.provider)}`) },
  ];
  const cw = (W - 80 - 40) / 3;
  cols.forEach((c, i) => {
    const cx = 40 + i * (cw + 20);
    x.fillStyle = 'rgba(255,255,255,0.05)';
    x.beginPath(); x.roundRect(cx, y, cw, 300, 14); x.fill();
    x.fillStyle = c.color; x.font = `600 22px ${F}`; x.fillText(c.title, cx + 18, y + 38);
    x.fillStyle = '#c9d1db'; x.font = `20px ${F}`;
    if (!c.rows.length) { x.fillStyle = '#6b7685'; x.fillText('Nothing', cx + 18, y + 78); }
    c.rows.slice(0, 5).forEach((r, j) => {
      let t = r;
      while (x.measureText(t).width > cw - 36 && t.length > 4) t = t.slice(0, -2);
      x.fillText(t === r ? t : t + '…', cx + 18, y + 78 + j * 42);
    });
  });
  y += 330;
  x.font = `22px ${F}`;
  x.fillStyle = '#e8a33d'; x.textAlign = 'right'; x.fillText(`Press ${keymap.label('interact')} at the desk to read it`, W - 40, Math.min(y + 10, H - 30)); x.textAlign = 'left';
}
