// The AI app that was picked for new tasks in an earlier version. Nothing is started with it any more: the Chairman
// goes on wearing its colors.
import type { ProvidersState } from '../../../shared/types.ts';

const KEY = 'ow.agent';
let state: ProvidersState | null = null;
/** What the server says about the apps here, whenever Settings has read it. */
export function noteProviders(next: ProvidersState) { state = next; }

/** The one picked in this browser, else the one saved on this computer. */
export function pickedAgent(): string | null {
  let saved: string | null = null;
  try { saved = localStorage.getItem(KEY); } catch { /* storage blocked */ }
  return saved && /^(claude|codex|gemini|grok|opencode)$/.test(saved) ? saved : state?.defaultProvider ?? null;
}
