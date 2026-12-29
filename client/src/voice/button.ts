// The microphone in the box where you write to the operator. Its name says what pressing it does; the words beside it say
// what it is doing.
import { icon } from '../design/icons.ts';
import type { Voice } from './index.ts';

/** `status` gets those words (null when the microphone is off). */
export function speakButton(voice: Voice, status: (words: string | null) => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'so-icon-btn oww-hear';
  b.innerHTML = icon('mic', 18);
  let told: string | null | undefined;
  voice.on((s) => {
    const idle = s.phase === 'idle';
    b.dataset.s = s.phase;
    b.style.setProperty('--lvl', s.level.toFixed(2));
    b.setAttribute('aria-pressed', String(!idle));
    const name = idle ? 'Speak' : s.phase === 'listening' ? 'Stop listening' : 'Cancel';
    if (b.title !== name) { b.title = name; b.setAttribute('aria-label', name); }
    const now = idle ? null
      : s.phase === 'starting' ? 'Starting'
      : s.phase === 'listening' ? (s.keeping ? 'Listening until you turn it off' : 'Listening')
      : s.loading !== null ? `Loading ${Math.round(s.loading * 100)}%`
      : 'Thinking';
    if (now !== told) { told = now; status(now); }
  });
  b.addEventListener('click', (ev) => { ev.stopPropagation(); voice.toggle(); });
  return b;
}
