// The Speak button at the foot of Activity. The button says what pressing it does (Speak, Stop); the line under it says
// what the microphone is doing.
import type { Voice } from './index.ts';

/** `status` gets the words for that line (null when the microphone is off). */
export function speakButton(voice: Voice, status: (words: string | null) => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'oww-quiet oww-hear';
  let told: string | null | undefined;
  voice.on((s) => {
    const idle = s.phase === 'idle';
    const word = idle ? 'Speak' : 'Stop';
    if (b.textContent !== word) b.textContent = word;
    b.dataset.s = s.phase;
    b.style.setProperty('--lvl', s.level.toFixed(2));
    b.setAttribute('aria-pressed', String(!idle));
    const hint = idle ? 'Say what the city should do'
      : s.phase === 'listening' ? (s.keeping ? 'The microphone is on. Press to turn it off' : 'Listening. Press when you are done, or just pause')
      : 'Press to cancel';
    if (b.title !== hint) { b.title = hint; b.setAttribute('aria-label', hint); }
    const now = idle ? null
      : s.phase === 'starting' ? 'Starting'
      : s.phase === 'listening' ? 'Listening'
      : s.loading !== null ? `Loading ${Math.round(s.loading * 100)}%`
      : 'Thinking';
    if (now !== told) { told = now; status(now); }
  });
  b.addEventListener('click', (ev) => { ev.stopPropagation(); voice.toggle(); });
  return b;
}
