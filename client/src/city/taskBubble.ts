import { closedStep } from '../../../shared/steps.ts';
import { projectLabel, STANDING } from '../../../shared/work.ts';

/** How the one who speaks is doing. Who needs you, or hit a problem, says so in the color of that. */
export type Mood = 'work' | 'queued' | 'done' | 'ask' | 'error';
/** Everything a bubble may be made of. There is no room in it for the title of a session, a message or a command. */
export interface Speaker {
  /** The app at work, by its own name (shared/work.ts). */
  app: string;
  /** The step it is on: told as one of a fixed set (shared/steps.ts). */
  doing?: string | null;
  /** What Operations calls the work: words that are written for people, without a path, an id or a customer in them. */
  about?: string;
  /** Where it is in the city, said while its step is not known ("Driving to work"), in the city's own words. */
  at?: string;
  mood: Mood;
  /** Its bot: whose model it runs on. */
  kind: string;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const clip = (text: string, max: number) => text.length > max ? text.slice(0, max - 1).replace(/\s+\S*$/, '') + '…' : text;

/** One short sentence: the step, said by whoever is on it. */
export function taskBubble(who: Pick<Speaker, 'mood' | 'doing' | 'at' | 'about'>) {
  // (A question of Operations is asked as it is there.)
  if (who.about && who.mood !== 'done' && who.mood !== 'queued') return clip(who.about, 60);
  if (who.mood !== 'work') return { queued: 'I’m queued.', done: 'I’m done. Come and see.', ask: 'I need your input.', error: 'I hit a problem.' }[who.mood];
  // What they are working on comes before where they are. A step that says no more than "working" is no news.
  const known = closedStep(who.doing), step = known && !/^Working( on it)?$/.test(known) ? known : who.at ?? (known || 'Working');
  return `I’m ${step[0].toLowerCase()}${step.slice(1)}.`;
}

/** An agent's speech bubble: which project, what it is doing, and the app it runs in (or, under a question of Operations, that it is one). */
export function speech(who: Speaker, project: string): string {
  return `<span class="wl-who"><i class="bot-chip" data-kind="${esc(who.kind)}"></i><b>${esc(clip(projectLabel(project), 26))}</b></span>`
    + `<span class="task-copy">${esc(taskBubble(who))}</span><small>${who.about && who.mood === 'ask' ? STANDING.ask : esc(who.app)}</small>`;
}
/** Where somebody is, in the city's own words. One who is in line is at the desk, but not at work there. */
export const whereabouts = (r: { phase: string; says?: Mood | null }) => (r.phase === 'At work' && r.says === 'queued' ? STANDING.queued : r.phase);
/** The classes that go with it. */
export const bubbleClass = (mood: Mood) => `task-bubble${mood === 'ask' || mood === 'error' ? ` ${mood}` : ''}`;
