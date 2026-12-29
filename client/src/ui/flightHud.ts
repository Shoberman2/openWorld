// The flight readout (bottom center, over the mode bar) and the autopilot chip (top center), styled
// after the game this follows: big speed, Mach, altitude, climb rate, throttle, and what's burning.
import { formatDistance } from './hud.ts';

export interface FlightFrame {
  /** What's flying: hide the readout for anything else. */
  kind: 'shuttle' | 'plane' | 'wingsuit' | 'rockets' | null;
  speed: number; // m/s
  altitude: number; // m above sea level
  climb: number; // m/s
  throttle: number | null; // 0..1
  burst: boolean;
  burning: boolean;
  g?: number;
  autopilot: { scale: number; limited: boolean; name: string; distance: number; eta: number } | null;
}

const CSS = `
.ow-flight{position:fixed;left:50%;bottom:calc(86px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);display:flex;align-items:center;gap:14px;
  padding:9px 16px;border:1px solid var(--so-line);border-radius:12px;background:var(--so-panel);box-shadow:var(--so-lift-2);color:var(--so-ink);font:500 14px/1.25 var(--so-sans);pointer-events:none;z-index:6;white-space:nowrap}
.ow-flight.hidden,.ow-apchip.hidden{display:none}
.ow-flight .spd{font:600 26px/1 var(--so-sans);font-variant-numeric:tabular-nums;letter-spacing:-.025em}
.ow-flight .unit{font-size:13px;font-weight:400;letter-spacing:0;color:var(--so-ink-3);margin-left:4px}
.ow-flight .col{display:flex;flex-direction:column;gap:2px;font-variant-numeric:tabular-nums}
.ow-flight .col small{color:var(--so-ink-3);font-size:13px;font-weight:400}
.ow-flight .thr{width:84px;height:5px;margin:6px 0;border-radius:3px;background:var(--so-track);overflow:hidden}
.ow-flight .thr i{display:block;height:100%;background:var(--so-btn)}
.ow-flight .tag{color:var(--so-ink-2);font-size:14px}
.ow-flight .tag+.tag::before{display:none}
.ow-flight .tag.hot{color:var(--so-warn)}
.ow-apchip{position:fixed;left:50%;top:calc(64px + env(safe-area-inset-top,0px));transform:translateX(-50%);padding:8px 16px;border:1px solid var(--so-line);border-radius:10px;
  background:var(--so-panel);box-shadow:var(--so-lift-2);color:var(--so-ink);text-align:center;font:500 14px/1.35 var(--so-sans);pointer-events:none;z-index:6}
.ow-apchip b{font-weight:600}.ow-apchip small{display:block;font-weight:400;font-size:13px;color:var(--so-ink-3)}
`;

export function installFlightHud() {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const el = document.createElement('div');
  el.className = 'ow-flight hidden';
  const chip = document.createElement('div');
  chip.className = 'ow-apchip hidden';
  document.body.append(el, chip);
  let last = '', lastChip = '';
  return {
    update(f: FlightFrame) {
      let html = '';
      if (f.kind) {
        const spd = `${Math.round(f.speed * 2.23694)}<span class="unit">mph</span>`;
        const alt = `${Math.round(f.altitude * 3.28084).toLocaleString()} ft`;
        const climb = `${f.climb >= 0 ? '↑' : '↓'}${Math.abs(Math.round(f.climb * 196.85)).toLocaleString()} ft/min`;
        const mach = f.kind === 'shuttle' || f.speed > 150 ? `<div class="col"><span>M ${(f.speed / 340).toFixed(2)}</span><small>Mach</small></div>` : '';
        const thr = f.throttle != null ? `<div class="col"><div class="thr"><i style="width:${Math.round(f.throttle * 100)}%"></i></div><small>Throttle ${Math.round(f.throttle * 100)}%</small></div>` : '';
        const g = f.g != null ? `<div class="col"><span>${f.g.toFixed(1)} g</span><small>Load</small></div>` : '';
        const label = f.kind === 'wingsuit' ? (f.burning ? 'Wingsuit · Thrusters' : 'Wingsuit') : f.kind === 'shuttle' ? 'Rocket' : f.kind === 'rockets' ? 'Thrusters' : 'Prop';
        const tag = `<span class="tag ${f.kind === 'shuttle' ? 'rocket' : ''}">${label}</span>${f.burst ? '<span class="tag hot">Burst</span>' : ''}`;
        html = `<div class="spd">${spd}</div>${mach}<div class="col"><span>${alt}</span><small>${climb}</small></div>${thr}${g}${tag}`;
      }
      if (html !== last) { el.innerHTML = html; el.classList.toggle('hidden', !html); last = html; }
      let c = '';
      if (f.autopilot) {
        const a = f.autopilot, m = Math.max(0, Math.round(a.eta));
        const eta = m >= 90 ? `${Math.round(m / 60)} min` : `${m} s`;
        c = `Autopilot · <b>${Math.round(a.scale)}×</b>${a.limited ? ' (streaming)' : ''} → ${escapeHtml(a.name)}<small>${formatDistance(a.distance)} · about ${eta} · any flying key takes over</small>`;
      }
      if (c !== lastChip) { chip.innerHTML = c; chip.classList.toggle('hidden', !c); lastChip = c; }
    },
    setVisible(on: boolean) { if (!on) { el.classList.add('hidden'); chip.classList.add('hidden'); last = lastChip = '__'; } },
  };
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
