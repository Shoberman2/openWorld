import { esc } from '../interact.ts';
import { loading } from '../loading.ts';

export interface Panel {
  el: HTMLDivElement;
  body: HTMLDivElement;
  footer: HTMLDivElement;
  close(): void;
  onClose(fn: () => void): void;
}

let active: Panel | null = null;
let setInputEnabled: (on: boolean) => void = () => {};

/** Called once by main.ts so panels can pause game input while open. */
export function bindPanelInput(fn: (on: boolean) => void) { setInputEnabled = fn; }
export function panelOpen() { return !!active || overlayOpen; }

let overlayOpen = false;
/** A full-screen-ish overlay (the phone) that, like a panel, pauses game input while open. */
export function setOverlayOpen(on: boolean) {
  overlayOpen = on;
  if (on) active?.close();
  setInputEnabled(!on);
}
export function closePanel() { active?.close(); }

window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && active) { e.preventDefault(); active.close(); }
});

export function openPanel(opts: { title: string; subtitle?: string; avatar?: string; color?: string; avatarImg?: string; wide?: boolean }): Panel {
  active?.close();
  const root = document.getElementById('panel-root')!;
  const el = document.createElement('div');
  el.className = `panel${opts.wide ? ' wide' : ''}`;
  // A mark only where it says whose this is: a project's letter, a face.
  const avatar = opts.avatarImg
    ? `<div class="avatar" style="background:#fff center/cover no-repeat url('${opts.avatarImg}')"></div>`
    : opts.avatar ? `<div class="avatar" style="background:${opts.color ?? 'var(--accent)'}">${esc(opts.avatar)}</div>` : '';
  el.innerHTML = `
    <div class="panel-header">${avatar}
      <div><h3>${esc(opts.title)}</h3>${opts.subtitle ? `<p>${opts.subtitle}</p>` : ''}</div>
      <button class="close" type="button" title="Close (Esc)" aria-label="Close"></button>
    </div>
    <div class="panel-body"></div>
    <div class="panel-footer"></div>`;
  root.appendChild(el);
  const closers: Array<() => void> = [];
  const panel: Panel = {
    el,
    body: el.querySelector('.panel-body')!,
    footer: el.querySelector('.panel-footer')!,
    close() {
      if (active !== panel) return;
      active = null;
      el.remove();
      closers.forEach((f) => f());
      setInputEnabled(true);
    },
    onClose(fn) { closers.push(fn); },
  };
  el.querySelector('.close')!.addEventListener('click', () => panel.close());
  active = panel;
  setInputEnabled(false);
  return panel;
}

/** A message about work on this computer. It goes as soon as private projects are hidden (dropWorkToasts). */
export function workToast(html: string, ms?: number) {
  const el = toast(html, ms);
  el.dataset.work = '';
  return el;
}
export function dropWorkToasts() { for (const el of document.querySelectorAll('#toasts [data-work]')) el.remove(); }

export function toast(html: string, ms = 5000) {
  const root = document.getElementById('toasts')!;
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = html;
  root.appendChild(el);
  // Its time starts when it can be seen: not while the loading screen covers it.
  loading.afterwards(() => setTimeout(() => el.remove(), ms));
  return el;
}
