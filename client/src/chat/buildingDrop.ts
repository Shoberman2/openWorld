import type { ChatMessage, ChatProject } from '../../../shared/types.ts';

export type Roof = { id: string; x: number; y: number };
export type CityTargets = {
  hold(on: boolean): void;
  roofs(): Roof[];
  at(x: number, y: number): string | null;
};
export type TaskSource = { thread?: string; sample?: string };
export const available = (p: ChatProject) => p.id !== 'general' && !p.finishedAt && !p.missing;
export function lastRequest(messages: ChatMessage[]) {
  const msg = [...messages].reverse().find(m => m.role === 'user');
  return msg?.parts.map(p => p.t === 'text' ? p.text : '').filter(Boolean).join('\n\n').trim() ?? '';
}

// Only internal rows participate. No text or chat data is written to the system drag clipboard.
export function buildingDrop(root: HTMLElement, targets: CityTargets, projects: () => ChatProject[],
  launch: (source: TaskSource, destination?: string) => void) {
  let drag: { pointer: number; x: number; y: number; source: TaskSource; overlay?: HTMLElement } | null = null;
  let ignoreClick = false;
  const grip = (row: HTMLElement, source: TaskSource) => {
    row.classList.add('owc-draggable');
    const handle = document.createElement('span');
    handle.className = 'owc-grip';
    handle.title = 'Drag onto a project building or click to choose a project';
    handle.setAttribute('aria-hidden', 'true');
    row.prepend(handle);
    if (source.thread) row.dataset.dropThread = source.thread;
    if (source.sample) row.dataset.dropSample = source.sample;
    row.setAttribute('aria-keyshortcuts', 'Alt+Enter');
  };
  const nodeFor = (ev: Event) => (ev.target as Element).closest<HTMLElement>('.owc-draggable');
  const sourceFor = (n: HTMLElement) => ({ thread: n.dataset.dropThread, sample: n.dataset.dropSample });
  const reset = () => {
    if (!drag) return;
    if (root.hasPointerCapture(drag.pointer)) root.releasePointerCapture(drag.pointer);
    if (drag.overlay) targets.hold(false);
    drag.overlay?.remove();
    root.classList.remove('placing');
    drag = null;
  };
  const cancel = () => { if (drag?.overlay) ignoreClick = true; reset(); };
  const city = () => document.body.classList.contains('overlooking-city');
  root.addEventListener('pointerdown', ev => {
    ignoreClick = false;
    const row = nodeFor(ev);
    if (drag || !row || !city() || !ev.isPrimary || ev.button !== 0) return;
    if (ev.pointerType === 'touch' && !(ev.target as Element).closest('.owc-grip')) return;
    drag = { pointer: ev.pointerId, x: ev.clientX, y: ev.clientY, source: sourceFor(row) };
  });
  function point(x: number, y: number) {
    const layer = drag?.overlay;
    if (!layer || !city()) return;
    const allowed = new Map(projects().filter(available).map(p => [p.id, p]));
    const tags = [...layer.querySelectorAll<HTMLElement>('[data-roof]')];
    const tag = tags.find(n => {
      const r = n.getBoundingClientRect();
      return r.left <= x && x <= r.right && r.top <= y && y <= r.bottom;
    });
    const id = tag?.dataset.roof ?? targets.at(x, y);
    const selected = id && allowed.get(id);
    for (const n of tags) n.classList.toggle('chosen', n.dataset.roof === id);
    const caption = layer.querySelector('strong')!;
    caption.textContent = selected ? 'Start in ' + selected.name : 'Drop on a project building';
    return selected || undefined;
  }
  window.addEventListener('pointermove', ev => {
    if (!drag || ev.pointerId !== drag.pointer) return;
    if (!drag.overlay) {
      if (Math.hypot(ev.clientX - drag.x, ev.clientY - drag.y) < 7) return;
      if (!root.isConnected || !ev.buttons) { reset(); return; }
      root.setPointerCapture(ev.pointerId);
      targets.hold(true);
      root.classList.add('placing');
      const layer = drag.overlay = document.createElement('div');
      layer.className = 'owc-drop-layer';
      layer.append(document.createElement('strong'));
      root.append(layer);
      const allowed = new Map(projects().filter(available).map(p => [p.id, p]));
      for (const { id, x, y } of targets.roofs()) {
        const p = allowed.get(id);
        if (!p || x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
        const tag = document.createElement('span');
        tag.dataset.roof = id;
        tag.textContent = p.name;
        tag.style.left = Math.max(86, Math.min(innerWidth - 86, x)) + 'px';
        tag.style.top = Math.max(54, y) + 'px';
        layer.append(tag);
      }
    }
    point(ev.clientX, ev.clientY);
  });
  window.addEventListener('pointerup', ev => {
    if (!drag || ev.pointerId !== drag.pointer) return;
    const { overlay, source } = drag;
    const p = point(ev.clientX, ev.clientY);
    reset();
    if (!overlay) return;
    ignoreClick = true;
    if (p) launch(source, p.id);
  });
  window.addEventListener('pointercancel', ev => { if (ev.pointerId === drag?.pointer) cancel(); });
  root.addEventListener('lostpointercapture', ev => { if (ev.target === root && ev.pointerId === drag?.pointer) cancel(); });
  window.addEventListener('blur', cancel);
  window.addEventListener('resize', cancel);
  window.addEventListener('keydown', ev => {
    if (ev.key === 'Escape' && drag?.overlay) { ev.stopPropagation(); cancel(); }
  }, true);
  root.addEventListener('click', ev => {
    if (ignoreClick && ev.detail) { ignoreClick = false; ev.stopImmediatePropagation(); return; }
    const row = nodeFor(ev);
    if (!row || !(ev.target as Element).closest('.owc-grip')) return;
    ev.stopImmediatePropagation();
    launch(sourceFor(row));
  }, true);
  root.addEventListener('keydown', ev => {
    const row = nodeFor(ev);
    if (row && ev.key === 'Enter' && ev.altKey) {
      ev.stopPropagation(); ev.preventDefault(); launch(sourceFor(row));
    }
  }, true);
  return grip;
}
