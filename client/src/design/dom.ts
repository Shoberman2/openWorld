// The few lines every part of the page needs to make an element.
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}
export function button(label: string, run: (e: MouseEvent) => void, cls = 'oww-quiet'): HTMLButtonElement {
  const b = el('button', cls, label);
  b.type = 'button';
  b.addEventListener('click', run);
  return b;
}
/** The keyboard is on nothing that takes Escape for itself: on the page, or on the operator's face, where it is left when his window is closed. */
export const adrift = (e: KeyboardEvent) => e.target === document.body || !!(e.target as Element | null)?.closest?.('.ow-face');
/** One press is one press: a key that is held down does nothing more, and neither does the second half of a double click (also when the first half was on what lay there before). */
export function once<T extends HTMLElement>(b: T): T {
  b.addEventListener('keydown', (e) => { if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault(); });
  b.addEventListener('click', (e) => { if (e.detail > 1) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  return b;
}

/** Some boxes close around what is written in them: one whose words wrap would stay as wide as it may be, with nothing beside them. (All are read before one is changed.) */
export function snug(boxes: readonly HTMLElement[]) {
  if (!boxes.length || typeof document.createRange !== 'function') return;
  const range = document.createRange(), wide = boxes.map((box) => {
    // (What is drawn larger or smaller for a moment, as a whole, is measured as it is without that.)
    const css = getComputedStyle(box), scale = box.getBoundingClientRect().width / box.offsetWidth || 1;
    const lines = [...box.children].map((part) => { range.selectNodeContents(part); return range.getBoundingClientRect().width / scale; });
    return Math.ceil(Math.max(0, ...lines) + 1 + parseFloat(css.paddingLeft) + parseFloat(css.paddingRight));
  });
  boxes.forEach((box, i) => { box.style.width = `${wide[i]}px`; });
}
