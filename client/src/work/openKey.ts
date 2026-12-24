/**
 * The key that opens Activity does only that. Opening moves the keyboard to the first answer in there, and the browser
 * would go on to press it with the same key. A button or link that was reached with the keyboard keeps its own Enter.
 */
export function openWithKey(e: Pick<KeyboardEvent, 'target' | 'preventDefault'> | undefined, open: () => void) {
  const on = e?.target as { matches?(what: string): boolean } | null | undefined;
  if (on?.matches?.(':is(button, a[href], summary, select, [role="button"], [role="radio"], [role="tab"], [role="menuitem"]):focus-visible')) return;
  e?.preventDefault();
  open();
}
/** Still held down after it opened, it presses nothing either. */
export const stillHeld = (e: Pick<KeyboardEvent, 'key' | 'repeat'>) => e.repeat && e.key === 'Enter';
