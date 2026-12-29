// What the start screen and the city behind it say to each other. The city is loaded while the menu is there already.

/** How you go in: to the whole city, or back to the street or the room you were in. */
export type Way = 'city' | 'resume';
/** What the start screen says of the city. */
export interface Front {
  /** How many agents are at work, and how many things wait for you. */
  working: number;
  needs: number;
  /** Operations is on this computer. */
  studio: boolean;
  /** Private work is hidden, also when that was only just asked for, in another window. */
  hidden: boolean;
}
export interface Lobby {
  /** The city is drawn behind the menu: from now on `view` is asked what there is to say of it. Settles when you go in. */
  ready(view: () => Front): Promise<void>;
  /** Called once somebody wants to go in, also before the city is ready. */
  wanted(run: () => void): void;
}
/** How a visit begins. `again`: the same way once more, when something stopped it before you were in. */
export interface Begun { lobby?: Lobby; again?: () => void }

/** What is going on, in one or two short sentences: "6 agents are working. 2 things need you." */
export function goingOn({ working, needs, hidden }: Front): string {
  if (hidden) return 'Private work is hidden.';
  const at = working ? `${working} agent${working > 1 ? 's are' : ' is'} working.` : '', waits = needs ? `${needs} thing${needs > 1 ? 's need' : ' needs'} you.` : '';
  return [at, waits].filter(Boolean).join(' ') || 'Nobody is working right now.';
}

/** The apps that are linked, in one line: the first three by name. '' for none. */
export function linked(names: string[]): string {
  const all = [...new Set(names)], shown = all.length > 4 ? all.slice(0, 3) : all, rest = all.length - shown.length;
  if (!all.length) return '';
  const list = [...shown, ...(rest ? [`${rest} more`] : [])];
  return `${list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0]} ${all.length > 1 ? 'are' : 'is'} connected`;
}
