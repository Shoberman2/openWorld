import type { Off } from './session-types.ts';

/**
 * Does a thing once for everybody who asks for it while it is under way: they all get the one answer. It is called off only
 * when none of them wants it any more, so that a stop of the first does not take it from the second.
 */
export function together<T>() {
  const going = new Map<string, { done: Promise<T>; offs: Off[] }>();
  return (key: string, off: Off, act: (off: Off) => Promise<T>): Promise<T> => {
    const same = going.get(key);
    if (same) { same.offs.push(off); return same.done; }
    const offs = [off], done = act(() => (offs.every((one) => one()) ? offs[0]() : '')).finally(() => { going.delete(key); });
    going.set(key, { done, offs });
    return done;
  };
}
/** Nobody has called it off. */
export const goesOn: Off = () => '';
