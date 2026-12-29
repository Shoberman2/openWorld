// A trackpad on a map, and the wheel of a mouse. The city from above (overlook.ts) and the map screen (ui/cityMap.ts) take both from
// here, so that a hand does the same on either. Browsers send all of it as `wheel` events; whose they are is told in mapView.ts.
// Safari has a pinch in events of its own. (Fingers on the glass are pointers: each map reads those along with the mouse.)
import { STROKE, strokeOf, type Stroke } from './mapView.ts';

interface UnderHand {
  /** Is the map there to be moved? */
  on(): boolean;
  /** Two fingers begin to pinch: what the map was still doing by itself ends here. */
  hold?(): void;
  /** Two fingers are `by` times as far apart as they were a moment ago, around this spot of the window. */
  pinch(by: number, x: number, y: number): void;
  /** Two fingers went on by so many pixels, and `far` in all since they began. (What goes with them is the middle of the view: the pointer only rests somewhere.) */
  move(dx: number, dy: number, far: number): void;
  /** A mouse turned its wheel. */
  wheel(event: WheelEvent): void;
  /** Another hand, or one that is better known now: `zoomWords` says something else. */
  other(): void;
}

const KEPT = 'ow.map.hand';
/** What the hand on a map did last to zoom: it turned a wheel, or it pinched. Kept for the next visit. */
let way: 'mouse' | 'pinch' | '' = (() => { try { const kept = localStorage.getItem(KEPT); return kept === 'mouse' || kept === 'pinch' ? kept : ''; } catch { return ''; } })();
/** Beside a Mac there may be a mouse without a wheel (a Magic Mouse). It cannot pinch, moves the map like two fingers, and zooms with Command held. */
const MAC = /^Mac/.test(navigator.platform) && navigator.maxTouchPoints === 0;
/** How to zoom, for whoever is here. */
export const zoomWords = () => (way === 'mouse' ? 'Scroll to zoom' : way === 'pinch' || !MAC ? 'Pinch to zoom' : 'Pinch or ⌘ scroll to zoom');

export function trackpad(map: UnderHand) {
  let last: Stroke | null = null, x = 0, y = 0, over = false, spread = 1, told = way;
  const seen = (hand: Stroke['hand']) => {
    // (Two fingers that move say nothing of how they zoom, but they are no wheel.)
    const now = hand !== 'fingers' ? hand : way === 'mouse' ? '' : way;
    if (way !== now) {
      way = now;
      try { if (now) localStorage.setItem(KEPT, now); else localStorage.removeItem(KEPT); } catch { /* private mode */ }
    }
    // (Each map for itself: it may have been on the other one that the hand changed.)
    if (told !== now) { told = now; map.other(); }
  };
  // A page that was zoomed by a pinch beside the map gets the next pinch too, or there would be no way out of it.
  const zoomedPage = () => (window.visualViewport?.scale ?? 1) > 1.01;

  const wheel = (e: WheelEvent) => {
    if (!map.on() || (e.ctrlKey && zoomedPage())) return;
    e.preventDefault();
    const before = last, now = last = strokeOf(e, before, window.devicePixelRatio || 1), begins = !before || now.at - before.at >= STROKE;
    if (begins) { x = y = 0; over = false; }
    if (!e.metaKey) seen(now.hand);
    if (now.hand === 'mouse') { map.wheel(e); return; }
    if (now.hand === 'pinch') {
      if (begins || before.hand !== 'pinch') map.hold?.();
      map.pinch(Math.exp(-e.deltaY / 100), e.clientX, e.clientY); // (Chromium writes a pinch down as -100 times its logarithm.)
      return;
    }
    x += e.deltaX; y += e.deltaY;
    if (!over) map.move(-e.deltaX, -e.deltaY, Math.hypot(x, y));
  };
  const gesture = (event: Event) => {
    if (!map.on() || zoomedPage()) return;
    event.preventDefault();
    const { scale, clientX, clientY } = event as Event & { scale: number; clientX: number; clientY: number };
    if (event.type === 'gesturestart') map.hold?.();
    else if (scale > 0) { seen('pinch'); map.pinch(scale / spread, clientX, clientY); }
    spread = scale > 0 ? scale : 1;
  };

  return {
    /** Take what is felt over an element. `pinches`: only those, for it scrolls by itself. */
    feel(el: HTMLElement, pinches = false) {
      el.addEventListener('wheel', (e) => { if (!e.defaultPrevented && (e.ctrlKey || !pinches)) wheel(e); }, { passive: false });
      for (const type of ['gesturestart', 'gesturechange']) el.addEventListener(type, (e) => { if (!e.defaultPrevented) gesture(e); }, { passive: false });
    },
    /** The map went somewhere by itself: a flick that is still running out does not take it on from there. */
    rest() { over = true; },
  };
}
