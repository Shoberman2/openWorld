// OpenWorld is made to stay open while you work on something else. While it is not the window in front,
// the tab's title says what is going on (replies waiting, then who is at work) and a reply that lands can
// raise a desktop notification (a choice, in Settings). main.ts also draws the city at a lower frame rate then.
import { prefs, setPref } from './prefs.ts';

const TITLE = document.title;

/** OpenWorld is open but is not what you are looking at: another tab is in front, or another window has the keyboard. */
export function away() {
  return document.hidden || !document.hasFocus();
}

/** What the tab says: replies waiting first, then how many are at work. Nothing going on: the plain name. */
export function setTabTitle(working: number, replies: number, from: string | null) {
  const parts: string[] = [];
  if (replies) parts.push(replies === 1 && from ? `${from} replied` : `${replies} new replies`);
  if (working) parts.push(`${working} working`);
  const next = parts.length ? `${replies ? `(${replies}) ` : ''}${parts.join(' · ')} · OpenWorld` : TITLE;
  if (document.title !== next) document.title = next;
}

export const canNotify = () => typeof Notification !== 'undefined';

/**
 * Turn desktop notifications on or off. Turning them on asks the browser once (it must come from a click).
 * Resolves with a sentence to show when the browser said no, else null.
 */
export async function setNotify(on: boolean): Promise<string | null> {
  if (!on) { setPref('notify', false); return null; }
  if (!canNotify()) return 'This browser has no desktop notifications.';
  const answer = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
  if (answer !== 'granted') {
    setPref('notify', false);
    return 'Notifications are blocked for this page. Allow them in the browser\'s settings for this site, then turn this on again.';
  }
  setPref('notify', true);
  return null;
}

/** A desktop notification, only while OpenWorld is in the background. Clicking it brings the window forward. */
export function notify(title: string, body: string, tag: string, onOpen: () => void) {
  if (!prefs.notify || !away() || !canNotify() || Notification.permission !== 'granted') return false;
  try {
    const note = new Notification(title, { body, tag });
    note.onclick = () => { window.focus(); note.close(); onOpen(); };
    return true;
  } catch {
    // Some browsers only allow notifications from a service worker: the tab title still says it.
    return false;
  }
}
