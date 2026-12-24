// The public web demo (the website): the same game, built with OPENWORLD_DEMO_BUILD=1. There is no
// GitHub, no agents and no live socket there, so the places that would connect yours point to getting
// OpenWorld instead. Always false in the game you run yourself.
declare const __OW_DEMO__: boolean;
export const DEMO = typeof __OW_DEMO__ !== 'undefined' && __OW_DEMO__;
export const REPO_URL = 'https://github.com/Shoberman2/openWorld';
/** How to run the current source: the only build with Activity until new installers are out (download.ts says so too). */
export const QUICK_START = `${REPO_URL}#quick-start`;
export const WINDOWS_RELEASE = '1.0.18';
/** Open the latest installers (from the demo, where Settings can't connect anything). */
export const getOpenWorld = () => window.open(/Windows/.test(navigator.userAgent) ? `${REPO_URL}/releases/tag/windows-v${WINDOWS_RELEASE}` : `${REPO_URL}/releases/latest`, '_blank', 'noopener');
