// The first-launch setup, as plain facts and rules: which questions there are, what each one says, which folders
// it offers, and how a setup that was left half way is picked up again. Nothing here touches the page
// (setup.ts draws it), so all of it can be tested.
import type { ChatFolder, ChatProject, TourProgress } from '../../../shared/types.ts';

export const TITLE = 'Operator';
/** The longest name kept (the server holds the same limit). */
export const NAME_MAX = 24;

/**
 * Four steps, one question each: set it up now, which project first, whether to hear when an agent needs you, and what
 * the operator is called. The second place asked which tool takes new tasks, in earlier versions. It is kept empty: how
 * far a setup got is saved as a number, and one from then goes on at the right question.
 */
export const STEPS = ['hello', null, 'project', 'alerts', 'name'] as const;
export type StepId = Exclude<(typeof STEPS)[number], null>;
export const LAST = STEPS.length - 1;
/** The step at this place, or the one after an empty place. */
export const stepFrom = (at: number) => (STEPS[at] === null ? at + 1 : at);

/** The keys the setup names, or null where there are none to press (a phone). */
export type TourKeys = { activity: string; map: string; walk: string } | null;

/** A name as it will be kept: one short line of plain words. */
export function tidyName(said: string) {
  return said.replace(/[\u0000-\u001f\u007f<>`"\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX).trim();
}

/** "Claude", "Claude and ChatGPT", "Claude, ChatGPT and Grok". */
export function listed(names: string[]) {
  if (names.length < 2) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** The folders offered: ones that are not projects yet, most recently worked in first, a few at a time. */
export function folderChoices(folders: readonly ChatFolder[], projects: readonly ChatProject[], shown: number): { rows: ChatFolder[]; more: number } {
  const have = new Set(projects.map((p) => p.dir).filter(Boolean));
  const rest = folders.filter((f) => !f.added && !have.has(f.dir));
  const rows = rest.slice(0, Math.max(0, shown));
  return { rows, more: rest.length - rows.length };
}

/** A folder's path, short enough for one line: the home folder is "~", and a long middle is left out. */
export function shortPath(dir: string, home?: string | null) {
  if (/^[a-z]:\\/i.test(dir)) {
    dir = dir.replaceAll('\\', '/').replace(/^[a-z]:\/Users\/[^/]+/i, '~');
    home = home?.replaceAll('\\', '/');
  }
  let path = home && (dir === home || dir.startsWith(`${home}/`)) ? `~${dir.slice(home.length)}` : dir.replace(/^\/(?:Users|home)\/[^/]+/, '~');
  const parts = path.split('/');
  if (parts.length > 4) path = [parts[0], '…', ...parts.slice(-2)].join('/');
  return path;
}

/**
 * Where a setup that was left goes on. What was saved is only trusted as far as it makes sense: a step that does
 * not exist, or answers that do not fit, start it over.
 */
export function resumeFrom(saved: TourProgress | null | undefined): TourProgress {
  const fresh: TourProgress = { at: 0, answered: [], passed: false };
  if (!saved || !Number.isInteger(saved.at) || saved.at < 1 || saved.at > LAST || !Array.isArray(saved.answered)) return fresh;
  const answered = saved.answered.slice(0, saved.at).map((a) => (typeof a === 'string' ? a : ''));
  while (answered.length < saved.at) answered.push('');
  // The first step is always answered before any other is reached.
  if (!answered[0]) return fresh;
  // Passed up, the only step left is the name.
  if (saved.passed) return { at: LAST, answered: [answered[0]], passed: true };
  const at = stepFrom(saved.at);
  while (answered.length < at) answered.push('');
  return { at, answered, passed: false };
}

export interface Facts {
  keys: TourKeys;
  /** The name the operator already has ('' when there never was one). */
  called: string;
  /** The projects that have a folder. */
  projects: readonly ChatProject[];
  /** Whether news can be announced at all here, and whether that is on already. */
  alerts: { can: boolean; on: boolean };
}

/** What a step says: one short paragraph, then the question. */
export function says(step: StepId, f: Facts, passed = false): string[] {
  const { keys } = f;
  switch (step) {
    case 'hello':
      return ['Your coding agents keep working where you start them: in Claude Code, Codex, Cursor, Local IDE or a terminal. This city shows who is doing what, and takes you back to each one.', 'Set it up now? It takes a minute.'];
    case 'project': {
      const names = f.projects.map((p) => p.name);
      const have = names.length ? ` ${listed(names.slice(0, 3))}${names.length > 3 ? ' and others' : ''} ${names.length === 1 ? 'has' : 'have'} one already.` : '';
      return [`Every project folder gets a building.${have}`, `Look for ${names.length ? 'more ' : ''}project folders on this computer? It may ask you to allow it.`];
    }
    case 'alerts':
      if (!f.alerts.can) return ['An agent that needs you is marked in yellow on the map.'];
      if (f.alerts.on) return ['You get a notification when an agent finishes or needs you.'];
      return ['An agent that needs you is marked in yellow on the map.', 'Send a notification too, when OpenWorld is in the background?'];
    case 'name':
      return [
        `The operator is the round face in the corner. Ask who needs you there, or have an agent told something.${passed || !keys ? '' : ` Press ${keys.activity} to talk, ${keys.walk} for the street and ${keys.map} for the world.`}`,
        'What should the operator be called?',
      ];
  }
}

/** The name of each step, over its words. */
export const HEADS: Record<StepId, string> = { hello: 'Welcome to OpenWorld', project: 'Your Projects', alerts: 'When An Agent Needs You', name: 'Name The Operator' };

/** What is said once a step is answered, over the next one. */
export const after = {
  projects: (added: readonly string[]) => (added.length ? `${listed([...added])} ${added.length === 1 ? 'is' : 'are'} in the city.` : 'Settings has Project folders whenever you want to add one.'),
  alertsOn: 'Notifications are on.',
  alertsOff: 'Settings can turn notifications on later.',
  alertsRefused: 'This computer blocked notifications. Allow them first, then turn them on in Settings.',
} as const;

/** The folders that were looked for are back. `left`: how many of them are not projects yet. */
export function foundSays(left: number, total: number) {
  if (!total) return 'No project folders were found in your home folder. Choose one yourself, or leave it for later.';
  if (!left) return 'Every project folder that was found is in the city already.';
  return left === 1 ? 'One folder looks like a project. Pick it to give it a building.' : `${left} folders look like projects. Pick one to give it a building.`;
}

/** A folder became a project. `left`: how many more there are to pick from. */
export function addedSays(name: string, left: number) {
  return `${name} has a building now.${left ? ' Pick another, or go on.' : ''}`;
}
