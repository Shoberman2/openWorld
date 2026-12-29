// How much of each plan is used (Settings, Connections): read when you ask for it, and again every few minutes while it is shown.
import type { UsageReport } from '../../../shared/types.ts';
import { button, el } from '../design/dom.ts';

const FRESH = 5 * 60_000;
const until = (iso?: string) => { const left = iso ? Date.parse(iso) - Date.now() : 0, hours = left / 3_600_000; return left <= 0 ? '' : hours < 1 ? `resets in ${Math.max(1, Math.round(left / 60_000))} min` : hours < 36 ? `resets in ${Math.round(hours)} h` : `resets in ${Math.round(hours / 24)} days`; };

export function planUsage(): { el: HTMLElement; stop(): void } {
  const root = el('section', 'st-group'), head = el('div', 'st-head'), body = el('div'), ask = button('Show', () => { shown = true; void load(true); }, 'st-btn');
  let usage: UsageReport | null = null, at = 0, busy = false, bad = false, shown = false;
  async function load(fresh = false) {
    if (busy || (!fresh && usage && Date.now() - at < FRESH)) return;
    busy = true;
    draw();
    try {
      const res = await fetch(`/api/usage${fresh && usage ? '?refresh=1' : ''}`);
      if (!res.ok) throw new Error();
      usage = await res.json() as UsageReport;
      at = Date.now();
      bad = false;
    } catch { bad = true; }
    busy = false;
    draw();
  }
  function draw() {
    ask.textContent = busy ? 'Checking' : shown ? 'Refresh' : 'Show';
    // (Not switched off meanwhile: whoever pressed it with the keyboard would be sent back to the top of the page.)
    ask.setAttribute('aria-busy', String(busy));
    body.replaceChildren();
    if (!shown) { body.append(el('p', 'st-note', 'How much of your Claude and Codex plans is used.')); return; }
    if (bad && !busy) body.append(el('p', 'st-note', 'Plan usage could not be read just now.'));
    if (!usage?.providers.length) { if (busy) body.append(el('span', 'st-wait')); else if (!bad) body.append(el('p', 'st-note', 'Sign in to Claude or Codex to see your plan usage.')); return; }
    for (const p of usage.providers) {
      const plan = el('div', 'st-plan');
      plan.append(el('b', '', [p.name, p.plan].filter(Boolean).join(' · ')));
      if (!p.windows.length) plan.append(el('p', 'st-note', p.note && p.note !== 'Not available' ? p.note : 'This plan does not report its usage.'));
      for (const w of p.windows) {
        const used = Math.max(0, Math.min(100, w.usedPercent)), line = el('p', used >= 80 ? 'st-meter high' : 'st-meter'), bar = el('i');
        bar.style.setProperty('--used', `${used}%`);
        bar.setAttribute('role', 'meter');
        bar.setAttribute('aria-label', `${p.name} ${w.label}`);
        for (const [name, value] of [['min', 0], ['max', 100], ['now', used]] as const) bar.setAttribute(`aria-value${name}`, String(value));
        line.append(el('span', '', [w.label, until(w.resetsAt)].filter(Boolean).join(' · ')), el('span', '', `${w.usedPercent}% used`), bar);
        plan.append(line);
      }
      body.append(plan);
    }
  }
  head.append(el('h4', '', 'Plan Usage'), ask);
  root.append(head, body);
  draw();
  const timer = setInterval(() => { if (shown && !document.hidden) void load(); }, 60_000);
  return { el: root, stop: () => clearInterval(timer) };
}
