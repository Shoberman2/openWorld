// Keep the direct links on a published build even while the next version is being packaged.
import { REPO_URL } from './demo.ts';

export const RELEASE = '1.0.16';
export const installer = (arch: 'arm64' | 'x64') =>
  `${REPO_URL}/releases/download/v${RELEASE}/OpenWorld-${RELEASE}-mac-${arch}.dmg`;
export const sourceZip = `${REPO_URL}/archive/refs/tags/v${RELEASE}.zip`;

/** Shared by the public landing page, sample chats and demo Settings. */
export function showDownloads() {
  const sheet = document.createElement('dialog');
  sheet.className = 'ow-download';
  sheet.dataset.theme = document.getElementById('title')?.dataset.theme ?? 'light';
  sheet.setAttribute('aria-labelledby', 'ow-download-title');
  sheet.innerHTML = `
    <form method="dialog"><button autofocus>Close</button></form>
    <h2 id="ow-download-title">OpenWorld For Mac</h2>
    <p>Version ${RELEASE} · macOS 13 or later</p>
    <p>Check About This Mac in the Apple menu to find your chip.</p>
    <div class="ow-installers">
      <a href="${installer('arm64')}">Download for Apple silicon</a>
      <a href="${installer('x64')}">Download for Intel</a>
    </div>
    <p>Open the DMG and drag OpenWorld into Applications. Connect your projects and models in the app.</p>
    <div class="ow-sources">
      <a href="${REPO_URL}/releases/latest" target="_blank" rel="noopener">GitHub releases</a>
      <a href="${sourceZip}">Source code (ZIP)</a>
    </div>`;
  sheet.addEventListener('close', () => sheet.remove(), { once: true });
  sheet.addEventListener('click', (event) => {
    if (event.target !== sheet) return;
    const r = sheet.getBoundingClientRect();
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) sheet.close();
  });
  sheet.addEventListener('keydown', (e) => e.stopPropagation());
  document.body.append(sheet);
  sheet.showModal();
}
