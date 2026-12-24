import type { Repo, Worker } from '../../../shared/types.ts';
import { track } from '../api.ts';
import { esc } from '../interact.ts';
import { openPanel } from './panel.ts';
import { visitingStrip } from '../showcase.ts';

function ago(iso: string) {
  const d = (Date.now() - new Date(iso).getTime()) / 86400000;
  if (d < 1) return 'today';
  if (d < 2) return 'yesterday';
  if (d < 30) return `${Math.floor(d)} days ago`;
  if (d < 365) return `${Math.floor(d / 30)} mo ago`;
  return `${Math.floor(d / 365)} yr ago`;
}

/** What someone at a desk did (a past PR or commit) or, with target 'reception', what this project is. */
export function openWorkerPanel(repo: Repo, target: Worker | 'reception', onClose: () => void = () => {}) {
  const isRec = target === 'reception';
  const w = isRec ? null : target;
  const who = isRec ? 'Reception' : w!.isAgent ? (w!.agentName ?? w!.author) : w!.author;
  const subtitle = isRec
    ? repo.showcase
      // Someone else's project, and its numbers are only known once GitHub has answered.
      ? [esc(repo.fullName), 'public project', repo.stars ? `${repo.stars.toLocaleString('en-US')} stars` : '', repo.commits ? `${repo.commits.toLocaleString('en-US')} commits` : ''].filter(Boolean).join(' · ')
      : `${esc(repo.fullName)} · ${repo.commits} commits · ${repo.prs} PRs`
    : [
        `<span class="tag ${w!.state === 'committed' ? '' : w!.state}">${w!.kind === 'pr' ? `PR #${w!.number}` : `commit ${esc(w!.sha?.slice(0, 7) ?? '')}`} · ${w!.state}</span>`,
        w!.isAgent ? `<span class="tag agent">🤖 ${esc(w!.agentName ?? 'AI agent')}</span>` : '',
        // Without a token GitHub's list of a public project's PRs has no line counts: leave them out rather than show zeros.
        ...(repo.showcase && !w!.additions && !w!.deletions && !w!.changedFiles ? [] : [
        `<span class="tag">+${w!.additions} −${w!.deletions}</span>`,
        `<span class="tag">${w!.changedFiles} files</span>`,
        ]),
        `<span class="tag">${ago(w!.date)}</span>`,
      ].join('');
  const panel = openPanel({
    title: isRec ? `${repo.name} — Front desk` : w!.title,
    subtitle,
    avatar: isRec ? '🛎' : w!.isAgent ? '🤖' : who.slice(0, 1).toUpperCase(),
    color: isRec ? repo.brandColor : w!.isAgent ? '#3ddc97' : '#ffcc33',
  });

  if (w) {
    const meta = document.createElement('div');
    meta.className = 'worker-meta';
    meta.innerHTML = `
      <div class="who-line">${esc(w.author)}${w.isAgent && w.agentName && w.agentName !== w.author ? ` <small>with ${esc(w.agentName)}</small>` : ''}
        · <a href="${esc(w.url)}" target="_blank" rel="noopener">View on GitHub ↗</a></div>
      ${w.files.length ? `<details><summary>Changed files (${w.files.length})</summary><ul class="files">${w.files.map((f) => `<li>${esc(f)}</li>`).join('')}</ul></details>` : ''}`;
    panel.body.appendChild(meta);
  }

  const say = (words: string) => {
    const line = document.createElement('p');
    line.className = 'worker-says';
    line.textContent = words;
    panel.body.appendChild(line);
  };
  if (isRec) { if (repo.description) say(repo.description); }
  else if (w!.body && w!.body !== w!.title) say(w!.body.trim().slice(0, 1200));

  if (repo.showcase) panel.body.prepend(visitingStrip(isRec ? 'reception' : 'desk'));

  panel.onClose(onClose);
  track('desk_talk', { repo: repo.name, worker: isRec ? 'reception' : w!.id, isAgent: !!w?.isAgent });
  return panel;
}
