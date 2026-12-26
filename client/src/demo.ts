// The public web demo (the website): the same game, built with OPENWORLD_DEMO_BUILD=1. There is no
// GitHub, no agents and no live socket there, so the places that would connect yours point to getting
// OpenWorld instead. Always false in the game you run yourself.
import { track } from '@vercel/analytics';

declare const __OW_DEMO__: boolean;
export const DEMO = typeof __OW_DEMO__ !== 'undefined' && __OW_DEMO__;
export const REPO_URL = 'https://github.com/Shoberman2/openWorld';
/** How to run the current source: the only build with Activity until new installers are out (download.ts says so too). */
export const QUICK_START = `${REPO_URL}#quick-start`;
export const WINDOWS_RELEASE = '1.0.18';
/** Open the latest installers (from the demo, where Settings can't connect anything). */
export const getOpenWorld = () => window.open(/Windows/.test(navigator.userAgent) ? `${REPO_URL}/releases/tag/windows-v${WINDOWS_RELEASE}` : `${REPO_URL}/releases/latest`, '_blank', 'noopener');

interface Clicks { demo_sample: { id: string }; demo_get: { what: 'mac-arm64' | 'mac-x64' | 'windows' | 'source' } }
/**
 * The web demo counts two clicks in Vercel Web Analytics, beside its page views: which sample agent was followed, and
 * which link in the download sheet was pressed (docs/experiments.md, "Web demo hypothesis"). They say nothing more about
 * the visitor than a page view does, and the game you run yourself sends neither.
 */
export function countDemo<Click extends keyof Clicks>(click: Click, which: Clicks[Click]) {
  if (DEMO) track(click, which);
}
