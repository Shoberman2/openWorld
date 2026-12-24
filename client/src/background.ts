// OpenWorld is made to stay open while you work on something else. While it is not the window in front,
// the tab's title says what is going on (who needs you, then who is at work), and an agent that finishes or stops to ask can
// raise a desktop notification (a choice, in Settings). main.ts also draws the city at a lower frame rate then.
import { prefs, setPref } from './prefs.ts';

const TITLE = document.title;

/** OpenWorld is open but is not what you are looking at: another tab is in front, or another window has the keyboard. */
export function away() {
  return document.hidden || !document.hasFocus();
}

/** What the tab says: how many need you first, then how many are at work. Nothing going on: the plain name. */
export function setTabTitle(working: number, waiting: number) {
  const parts: string[] = [];
  if (waiting) parts.push(waiting === 1 ? '1 needs you' : `${waiting} need you`);
  if (working) parts.push(`${working} working`);
  const next = parts.length ? `${waiting ? `(${waiting}) ` : ''}${parts.join(' · ')} · OpenWorld` : TITLE;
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

const notes = new Set<Notification>();
/** Take back what was raised: private projects are hidden now, and a notification names one. */
export function closeNotes() { for (const note of notes) note.close(); notes.clear(); }

/** A desktop notification, only while OpenWorld is in the background. Clicking it brings the window forward. */
export function notify(title: string, body: string, tag: string, onOpen: () => void) {
  if (!prefs.notify || !away() || !canNotify() || Notification.permission !== 'granted') return false;
  try {
    const note = new Notification(title, { body, tag });
    notes.add(note);
    note.onclose = () => { notes.delete(note); };
    note.onclick = () => { window.focus(); note.close(); onOpen(); };
    return true;
  } catch {
    // Some browsers only allow notifications from a service worker: the tab title still says it.
    return false;
  }
}
