import type { BoardDecision, Repo } from '../../../shared/types.ts';
import { esc } from '../interact.ts';
import { decidedOn } from '../interiorArt.ts';
import { openPanel } from './panel.ts';

export const BOARD = [
  { id: 'chair', name: 'Avery', role: 'Chair', color: '#ffcc33' },
  { id: 'cto', name: 'Ravi', role: 'CTO', color: '#4fd1ff' },
  { id: 'product', name: 'Maya', role: 'Head of Product', color: '#a78bfa' },
  { id: 'design', name: 'Jun', role: 'Design Lead', color: '#ff7eb6' },
  { id: 'growth', name: 'Sofia', role: 'Growth & Revenue', color: '#3ddc97' },
] as const;

/** What the board decided in earlier versions, and when, for reading. What it was asked, and what was said, is not shown. */
export function openBoardroomPanel(repo: Repo, decisions: BoardDecision[], hidden = false) {
  const panel = openPanel({ title: 'Boardroom', subtitle: hidden ? esc(repo.name) : `${esc(repo.name)} · ${decisions.length} past decision${decisions.length === 1 ? '' : 's'}`, avatar: '⚖', color: '#ffcc33', wide: true });
  panel.el.classList.add('boardroom-panel');
  function home() {
    panel.footer.innerHTML = '';
    panel.body.innerHTML = `
      <div class="board-members">${BOARD.map((m) => `<span class="member" style="--c:${m.color}"><b>${m.name}</b> ${m.role}</span>`).join('')}</div>
      ${decisions.length ? `<div class="section-title">Past decisions</div>${[...decisions].reverse().map((d) => `
        <button class="list-item" data-id="${esc(d.id)}">${esc(d.resolution.slice(0, 140))}${d.resolution.length > 140 ? '…' : ''}<small>${esc(decidedOn(d))}</small></button>`).join('')}`
        : `<p class="muted">${hidden ? 'Past decisions are hidden while private projects are hidden.' : 'No decisions were saved for this project.'}</p>`}`;
    panel.body.querySelectorAll<HTMLButtonElement>('.list-item').forEach((b) => b.addEventListener('click', () => {
      const d = decisions.find((x) => x.id === b.dataset.id);
      if (d) showDecision(d);
    }));
  }
  function showDecision(d: BoardDecision) {
    panel.body.innerHTML = `<div class="resolution"><div class="section-title">Resolution · ${esc(decidedOn(d))}</div>${esc(d.resolution)}</div>`;
    panel.footer.innerHTML = '<button class="btn">← Back</button>';
    panel.footer.querySelector('button')!.addEventListener('click', home);
  }
  home();
  return panel;
}
