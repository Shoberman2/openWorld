// The public city, client side: famous open-source projects fill the world until you connect your own
// GitHub (or when you switch them on in Settings). You can walk in and read; where your own building would
// show your sessions or decisions, it says that you are only visiting.
import type { Repo } from '../../shared/types.ts';
import { api, track } from './api.ts';
import { esc } from './interact.ts';
import { openPanel } from './ui/panel.ts';
import { openSettings } from './ui/settings.ts';
import { DEMO, getOpenWorld } from './demo.ts';
import './ui/visiting.css';

export const VISITING = DEMO
  ? "This is a public project you're visiting. Run OpenWorld on your computer to see your own repos here."
  : "This is a public project you're visiting. Connect GitHub to see your own.";
const CONNECT = DEMO ? 'Get OpenWorld' : 'Connect GitHub';

/** The showcase projects for this session: none when it's off, the server is old or GitHub is slow. */
export const loadShowcase = () => api.showcase().catch(() => ({ on: false, connected: false, repos: [] as Repo[] }));

/** What a showcase building is called on its door, the map and the directory. */
export const visitWord = (r: Repo) => `Public project · ${r.fullName}`;

/** Open Settings on the GitHub section, and count it for the showcase experiment. */
export function connectGitHub(from: string) {
  track('showcase_connect_clicked', { from });
  if (DEMO) getOpenWorld(); else openSettings('agents');
}

/** A row that says whose project it is, in a showcase building. */
export function visitingStrip(from: string) {
  const el = document.createElement('div');
  el.className = 'visiting-strip';
  el.innerHTML = `<span class="vs-label">Visiting</span><span class="vs-text">${esc(VISITING)}</span>
    <button class="btn primary" type="button">${CONNECT}</button>`;
  el.querySelector('button')!.addEventListener('click', () => connectGitHub(from));
  return el;
}

/** Shown where your own buildings have something of yours: the kiosk in the Agent Lab, the boardroom. */
export function openVisitingPanel(repo: Repo, what: string, from: string) {
  const panel = openPanel({ title: what, subtitle: esc(visitWord(repo)), avatar: repo.name.slice(0, 1).toUpperCase(), color: repo.brandColor });
  panel.body.innerHTML = `<div class="visiting-note">
      <p><b>${esc(VISITING)}</b></p>
      <p>${esc(repo.name)} belongs to the people who build it, so there is nothing of yours in it. Reception has an overview, and each desk shows a recent change.</p>
      <p>In your own buildings this is where ${esc(what === 'The boardroom' ? 'your past board decisions are' : 'you see which agents are at work, and go back to their sessions')}.</p>
      <button class="btn primary" type="button">${CONNECT}</button>
    </div>`;
  panel.body.querySelector('button')!.addEventListener('click', () => connectGitHub(from));
  return panel;
}
