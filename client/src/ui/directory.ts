import type { Repo } from '../../../shared/types.ts';
import type { Site } from '../place.ts';
import { openPanel } from './panel.ts';
import { esc } from '../interact.ts';
import { icon } from '../design/icons.ts';
import { markHtml } from '../city/marks.ts';

const TIER_LABEL = { landmark: 'Skyscraper', tower: 'Tower', midrise: 'Mid-rise', small: 'Storefront' } as const;

/** Tab: every project HQ in the city — set a waypoint or fast-travel to its door. */
export function openDirectory(sites: Site[], agentsByRepo: Map<string, number>, cityName: string, actions: { /** What it is called, as on its sign. */ name(s: Site): string; waypoint(s: Site): void; travel(s: Site): void; activity?(s: Site): (() => void) | undefined; home?: { address: string; waypoint(): void; travel(): void } }) {
  const panel = openPanel({ title: 'City Directory', subtitle: `${sites.length} building${sites.length === 1 ? '' : 's'} in ${esc(cityName)}` });
  panel.footer.innerHTML = `<input type="text" placeholder="Search projects…" />`;
  const input = panel.footer.querySelector('input')!;
  const render = () => {
    const q = input.value.toLowerCase();
    panel.body.innerHTML = '';
    const home = actions.home;
    if (home && (!q || `home ${home.address}`.toLowerCase().includes(q))) {
      const row = document.createElement('div');
      row.className = 'list-item';
      row.innerHTML = `
        <div class="list-line"><i class="pmark" style="--pc:#047857">${icon('house', 14)}</i><b>Home</b><span class="tag">Apartment</span></div>
        <small>${esc(home.address)} · your place, looking over Central Park</small>
        <div class="list-acts">
          <button class="btn" data-a="wp">Set waypoint</button>
          <button class="btn primary" data-a="go">Fast travel</button>
        </div>`;
      row.querySelector('[data-a=wp]')!.addEventListener('click', () => { home.waypoint(); panel.close(); });
      row.querySelector('[data-a=go]')!.addEventListener('click', () => { home.travel(); panel.close(); });
      panel.body.appendChild(row);
    }
    for (const s of sites) {
      const r: Repo = s.repo, name = actions.name(s);
      if (q && !`${name} ${r.name} ${r.description} ${r.language}`.toLowerCase().includes(q)) continue;
      const n = agentsByRepo.get(r.name) ?? 0;
      const activity = actions.activity?.(s), many = (count: number, one: string) => (count ? `${count} ${one}${count === 1 ? '' : 's'}` : '');
      const about = [r.description || r.language, r.localideProject || r.business || r.chatProject ? '' : r.showcase ? `Public project · ${r.fullName}` : [many(r.commits, 'commit'), many(r.prs, 'PR')].filter(Boolean).join(' · ')].filter(Boolean).join(' · ');
      const row = document.createElement('div');
      row.className = 'list-item';
      row.innerHTML = `
        <div class="list-line">${markHtml(r)}<b>${esc(name)}</b>
          ${n ? `<span class="tag agent">${n} working</span>` : ''}<span class="tag">${TIER_LABEL[r.tier]}</span></div>
        ${about ? `<small>${esc(about)}</small>` : ''}
        <div class="list-acts">
          <button class="btn" data-a="wp">Set waypoint</button>
          <button class="btn primary" data-a="go">Fast travel</button>
          ${activity ? '<button class="btn" data-a="activity">Who is working</button>' : ''}
        </div>`;
      row.querySelector('[data-a=activity]')?.addEventListener('click', () => { panel.close(); activity?.(); });
      row.querySelector('[data-a=wp]')!.addEventListener('click', () => { actions.waypoint(s); panel.close(); });
      row.querySelector('[data-a=go]')!.addEventListener('click', () => { actions.travel(s); panel.close(); });
      panel.body.appendChild(row);
    }
  };
  input.addEventListener('input', render);
  render();
  setTimeout(() => input.focus(), 50);
  return panel;
}
