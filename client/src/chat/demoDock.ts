// The chat bar on the public web demo. No model is connected to a web page, so nothing can answer there:
// the bar opens a short note on what the chat does in the app, with the download.
import './dock.css';
import { REPO_URL } from '../demo.ts';
import { onPrefs, prefs } from '../prefs.ts';

export function installDemoDock(hooks: { freeCursor(): void; /** The Speak button (voice/button.ts). */ speak?(status: (words: string | null) => void): HTMLElement }) {
  const root = document.createElement('div');
  root.className = 'ow-chat';
  root.innerHTML = `
    <div class="owc-bar owc-bar-demo"><button type="button" class="owc-bar-main" aria-expanded="false"><span class="owc-bar-text">Ask anything</span></button></div>
    <section class="owc-panel owc-demo" hidden aria-label="Chat">
      <header class="owc-head"><h2>Chat</h2><button type="button" class="owc-link" data-act="close">Close</button></header>
      <div class="owc-body">
        <div class="owc-empty">
          <h3>Chat With Your Own Models</h3>
          <p>This page is a preview of the city. In the OpenWorld app, this bar talks to Claude Code, Codex, Grok or any model you connect, and they work in these buildings while you watch.</p>
          <div class="owc-get">
            <a class="owc-send" href="${REPO_URL}/releases/latest" target="_blank" rel="noopener">Download for Mac</a>
            <a class="owc-link" href="${REPO_URL}" target="_blank" rel="noopener">View on GitHub</a>
          </div>
        </div>
      </div>
    </section>`;
  document.body.append(root);
  document.body.classList.add('has-chat');
  const bar = root.querySelector<HTMLElement>('.owc-bar')!;
  const main = bar.querySelector<HTMLButtonElement>('.owc-bar-main')!;
  const words = main.querySelector<HTMLElement>('.owc-bar-text')!, ASK = words.textContent;
  if (hooks.speak) bar.append(hooks.speak((now) => { words.textContent = now ?? ASK; root.classList.toggle('hearing', !!now); }));
  const panel = root.querySelector<HTMLElement>('.owc-panel')!;

  const theme = () => { root.dataset.theme = prefs.chatTheme === 'dark' ? 'dark' : 'light'; };
  theme();
  onPrefs(theme);

  const setOpen = (on: boolean) => {
    root.classList.toggle('open', on);
    document.body.classList.toggle('chat-open', on);
    // Its neighbors in that corner step aside, as they do for the app's chat window (dock.css).
    document.body.classList.toggle('chat-docked', on);
    bar.hidden = on;
    main.setAttribute('aria-expanded', String(on));
    panel.hidden = !on;
    if (on) { hooks.freeCursor(); panel.querySelector<HTMLElement>('.owc-send')?.focus({ preventScroll: true }); }
  };
  main.addEventListener('click', () => setOpen(true));
  root.addEventListener('click', (ev) => { if ((ev.target as HTMLElement).closest('[data-act="close"]')) setOpen(false); });
  root.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); setOpen(false); } });
  // The wheel belongs to the note while the cursor is over it (the world zooms otherwise).
  root.addEventListener('wheel', (ev) => ev.stopPropagation(), { passive: true });
}
