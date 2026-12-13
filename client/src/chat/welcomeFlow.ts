// The Chairman's first-launch setup, as plain facts and rules: which steps there are, what he says at each, which
// models and folders he offers, and how a setup that was left half way is picked up again. Nothing here touches
// the page (welcome.ts draws it), so all of it can be tested.
import type { ChatFolder, ChatModelOption, ChatProject, TourProgress } from '../../../shared/types.ts';

export const TITLE = 'Chairman';
/** The longest name kept (the server holds the same limit). */
export const NAME_MAX = 24;

/**
 * Five steps, one question each: shall I set you up, who answers, which project first, shall I tell you when a
 * reply lands, and what to call him. Each one also tells one part of how the place works.
 */
export const STEPS = ['hello', 'models', 'project', 'alerts', 'name'] as const;
export type StepId = (typeof STEPS)[number];
export const LAST = STEPS.length - 1;

/** The keys he names, or null where there are none to press (a phone). */
export type TourKeys = { speak: string; map: string; walk: string } | null;

/** A name as it will be kept: one short line of plain words. */
export function tidyName(said: string) {
  return said.replace(/[\u0000-\u001f\u007f<>`"\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX).trim();
}

/** "Claude", "Claude and ChatGPT", "Claude, ChatGPT and Grok". */
export function listed(names: string[]) {
  if (names.length < 2) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

export interface ModelChoice { id: string; group: string; label: string }
/**
 * Who can answer: one choice for each company whose model is connected (its first model, the one that company's
 * own tool puts first), the default's company first. Four at most: the rest are under the box, as always.
 */
export function modelChoices(models: readonly ChatModelOption[], defaultModel: string | null): ModelChoice[] {
  const byGroup = new Map<string, ModelChoice>();
  const first = models.find((m) => m.id === defaultModel);
  for (const m of first ? [first, ...models] : models) if (!byGroup.has(m.group)) byGroup.set(m.group, { id: m.id, group: m.group, label: m.label });
  return [...byGroup.values()].slice(0, 4);
}

/** The folders he offers: ones that are not projects yet, most recently worked in first, a few at a time. */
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
  // Passed up, the only step left is his name.
  if (saved.passed) return { at: LAST, answered: [answered[0]], passed: true };
  return { at: saved.at, answered, passed: false };
}

export interface Facts {
  keys: TourKeys;
  /** The name he already has ('' when he was never given one). */
  called: string;
  models: readonly ChatModelOption[];
  defaultModel: string | null;
  /** What the server says to do when no model is connected. */
  setupHint: string | null;
  /** The projects that have a folder. */
  projects: readonly ChatProject[];
  /** Whether replies can be announced at all here, and whether that is on already. */
  alerts: { can: boolean; on: boolean };
}

/** What he says when a step begins: one short paragraph of how the place works, then the question. */
export function says(step: StepId, f: Facts, passed = false): string[] {
  const { keys } = f;
  switch (step) {
    case 'hello':
      return [
        `Welcome to OpenWorld. I am ${f.called || `the ${TITLE}`}, and this city is your work. Every project on your computer is a building here, and every chat is an agent at work inside one.`,
        'Shall I set you up? It takes a minute.',
      ];
    case 'models': {
      const start = `Start with me. Write in the bar at the bottom of the screen${keys ? `, or press ${keys.speak} and say it aloud` : ''}. I know what every agent in the city is doing, so ask me about any of it.`;
      const choices = modelChoices(f.models, f.defaultModel);
      if (!choices.length) return [start, f.setupHint || 'No model is connected yet. OpenWorld works through the tools you are already signed in to on this computer, such as Claude Code, Codex and Grok, or with an API key.'];
      if (choices.length === 1) return [start, `${choices[0].group} is connected, so ${choices[0].label} answers when you write to me. Under the box you can change the model, how hard it thinks and what it may touch.`];
      return [start, `I can work with ${listed(choices.map((c) => c.group))}, all connected on this computer already. Who should answer when you write to me?`];
    }
    case 'project': {
      const names = f.projects.map((p) => p.name);
      const have = names.length ? ` ${listed(names.slice(0, 3))}${names.length > 3 ? ' and others' : ''} ${names.length === 1 ? 'has a building' : 'have buildings'} here already.` : '';
      return [
        `Now your work. A project is a folder on this computer, and it gets a building of its own. Every chat in it is an agent at work in that folder.${have}`,
        names.length ? 'Shall I look for more of your project folders? Your computer may ask you to allow it.' : 'Shall I look for your project folders? Your computer may ask you to allow it.',
      ];
    }
    case 'alerts': {
      const page = keys
        ? 'This window is the chat page. Full screen, at the top, gives it the whole screen, with every chat listed down the left and your plan usage at the bottom left. In the box, type / for commands and @ to point at a file. Search, above the list, finds anything said in any chat.'
        : 'This is the chat page. Chats, at the top, lists every project and chat, and under them how much of each plan you have left. In the box, type / for commands and @ to point at a file.';
      if (!f.alerts.can) return [page, 'Agents keep working while you do something else. A reply that lands while you are away waits for you at the top of the list.'];
      if (f.alerts.on) return [page, 'Agents keep working while you do something else, and I tell you when one has replied.'];
      return [page, 'Agents keep working while you do something else. Shall I tell you when one has replied?'];
    }
    case 'name':
      if (passed) return ['Then just one thing. What would you like to call me?'];
      return [
        `The city is the map of it all. Pick a building to see who is inside${keys ? `, press ${keys.walk} to walk its streets, and press ${keys.map} for the map of the whole world` : ', and open the map for the whole world'}. The city button, at the top left, moves everything to New York, San Francisco, Tokyo or anywhere you search for, and the sky follows the real weather there.`,
        'One last thing. What would you like to call me?',
      ];
  }
}

/** What he says once a step is answered, as the first words of the next one. */
export const after = {
  model: (label: string) => `${label} answers from now on. The model, how hard it thinks and what it may touch can be changed under the box, in every chat.`,
  noModel: 'Then I will be ready as soon as one is connected. Settings has the list of what can be.',
  projects: (added: readonly string[]) =>
    added.length ? `${listed([...added])} ${added.length === 1 ? 'is' : 'are'} in the city. The plus beside Projects adds more whenever you like.` : 'The plus beside Projects adds one whenever you like.',
  alertsOn: 'You will hear from me.',
  alertsOff: 'Then a reply waits for you at the top of the list. Settings can turn this on later.',
  alertsRefused: 'Your computer said no to notifications, so a reply waits for you at the top of the list. Settings can turn this on once they are allowed.',
} as const;

/** What he says when the folders he looked for are back. `left`: how many of them are not projects yet. */
export function foundSays(left: number, total: number) {
  if (!total) return 'I found no project folders in your home folder. Choose one yourself, or leave it for later.';
  if (!left) return 'Every project folder I found is in the city already.';
  return left === 1 ? 'I found one folder that looks like a project. Pick it and it gets a building.' : `I found ${left} folders that look like projects. Pick one and it gets a building.`;
}

/** What he says when a folder became a project. `left`: how many more he has to offer. */
export function addedSays(name: string, left: number) {
  return `${name} has a building now.${left ? ' Pick another, or go on.' : ''}`;
}

/** His last words: the name he was given (or kept), and the one thing to do next. */
export function closing(called: string, hasModel: boolean) {
  const head = `${called || TITLE} it is.`;
  if (!hasModel) return `${head} I am at my desk in the General building. Connect a model and I can answer you.`;
  return `${head} I am at my desk in the General building whenever you need me. Ask me anything.`;
}
