// The face in the corner: the operator, and nothing around him. Press it and the talk with him opens in its place.
import '../design/theme.ts';
import { operatorSvg } from '../design/operator.ts';

export interface Face { readonly el: HTMLButtonElement; set(open: boolean, busy: boolean): void }
export function installFace(press: () => void, name: () => string): Face {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'ow-face';
  el.innerHTML = operatorSvg(34);
  el.addEventListener('click', press);
  // Pressing it is not a click on the city under it.
  for (const type of ['pointerdown', 'mousedown', 'touchstart', 'wheel', 'dblclick'] as const) el.addEventListener(type, (e) => e.stopPropagation(), { passive: true });
  document.body.append(el);
  const face: Face = {
    el,
    set(open, busy) {
      const label = open ? 'Close' : `Ask ${name()}`;
      if (el.getAttribute('aria-label') !== label) { el.setAttribute('aria-label', label); el.title = label; }
      el.setAttribute('aria-expanded', String(open));
      if (busy) el.dataset.busy = ''; else delete el.dataset.busy;
    },
  };
  face.set(false, false);
  return face;
}
