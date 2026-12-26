// Keep the direct links on a published build even while the next version is being packaged.
import { countDemo, QUICK_START, REPO_URL, WINDOWS_RELEASE } from './demo.ts';

export const RELEASE = '1.0.18';
export const installer = (arch: 'arm64' | 'x64') =>
  `${REPO_URL}/releases/download/v${RELEASE}/OpenWorld-${RELEASE}-mac-${arch}.dmg`;
export const windowsInstaller = `${REPO_URL}/releases/download/windows-v${WINDOWS_RELEASE}/OpenWorld-${WINDOWS_RELEASE}-windows-x64-setup.exe`;
/** What the web demo counts a pressed link as. The other links lead to the source, its ZIPs and the releases page. */
const INSTALLERS = { [installer('arm64')]: 'mac-arm64', [installer('x64')]: 'mac-x64', [windowsInstaller]: 'windows' } as const;
export const sourceZip = `${REPO_URL}/archive/refs/tags/v${RELEASE}.zip`;

/** Shared by the public landing page, the sample activity and demo Settings. */
export function showDownloads() {
  const sheet = document.createElement('dialog');
  sheet.className = 'ow-download';
  sheet.dataset.theme = document.getElementById('title')?.dataset.theme ?? 'light';
  sheet.setAttribute('aria-labelledby', 'ow-download-title');
  const windows = `<a href="${windowsInstaller}">Windows · Intel or AMD (x64)</a>`;
  const mac = `<a href="${installer('arm64')}">Mac · Apple silicon</a>
      <a href="${installer('x64')}">Mac · Intel</a>`;
  sheet.innerHTML = `
    <form method="dialog"><button autofocus>Close</button></form>
    <h2 id="ow-download-title">Download OpenWorld</h2>
    <p>Choose your computer.</p>
    <div class="ow-installers">
      ${/Windows/.test(navigator.userAgent) ? windows + mac : mac + windows}
    </div>
    <p><strong>Windows · ${WINDOWS_RELEASE}</strong> · Run the setup file. This build is unsigned, so Windows may warn about the publisher.</p>
    <p><strong>macOS 13 or later · ${RELEASE}</strong> · Check About This Mac for your chip. Open the DMG and drag OpenWorld into Applications. This build is not notarized by Apple.</p>
    <p><strong>No Activity in ${RELEASE}</strong> · These installers and their source ZIPs are an older version. To see your sessions and go back to them, <a href="${QUICK_START}" target="_blank" rel="noopener">run the current source</a>.</p>
    <div class="ow-sources">
      <a href="${REPO_URL}/releases/latest" target="_blank" rel="noopener">GitHub releases</a>
      <a href="${sourceZip}">Mac ${RELEASE} source (ZIP)</a>
      <a href="${REPO_URL}/archive/refs/tags/windows-v${WINDOWS_RELEASE}.zip">Windows ${WINDOWS_RELEASE} source (ZIP)</a>
    </div>`;
  sheet.addEventListener('close', () => sheet.remove(), { once: true });
  sheet.addEventListener('click', (event) => {
    const link = (event.target as HTMLElement).closest('a');
    if (link) countDemo('demo_get', { what: INSTALLERS[link.href] ?? 'source' });
    if (event.target !== sheet) return;
    const r = sheet.getBoundingClientRect();
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) sheet.close();
  });
  sheet.addEventListener('keydown', (e) => e.stopPropagation());
  document.body.append(sheet);
  sheet.showModal();
}
