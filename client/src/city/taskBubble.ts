import { closedStep } from '../../../shared/steps.ts';
import { projectLabel } from '../../../shared/work.ts';

/** How a speech bubble is drawn: said, or called out because the agent needs you. */
export type Mood = 'work' | 'done' | 'ask' | 'error';
/** Everything a bubble may be made of. There is no room in it for a title, a message or a command. */
export interface Speaker {
  /** Who it is in the city ("sshcode:<resident>", "openworld:<agent>"). */
  id: string;
  /** The app at work, by its own name (shared/work.ts). */
  app: string;
  /** The step it is on: told as one of a fixed set (shared/steps.ts). */
  doing?: string | null;
  /** Where it is in the city, said while its step is not known ("Driving to work"), in the city's own words. */
  at?: string;
  mood: Mood;
  /** Its bot: whose model it runs on, and the color of it. */
  kind: string;
  color: string;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const clip = (text: string, max: number) => text.length > max ? text.slice(0, max - 1).replace(/\s+\S*$/, '') + '…' : text;

/** One short sentence: the step, said by whoever is on it. */
export function taskBubble(who: Pick<Speaker, 'mood' | 'doing' | 'at'>) {
  if (who.mood !== 'work') return { done: 'I’m done. Come and see.', ask: 'I need your input.', error: 'I hit a problem.' }[who.mood];
  // What they are working on comes before where they are. A step that says no more than "working" is no news.
  const known = closedStep(who.doing), step = known && !/^Working( on it)?$/.test(known) ? known : who.at ?? (known || 'Working');
  return `I’m ${step[0].toLowerCase()}${step.slice(1)}.`;
}

/** An agent's speech bubble: which project, what it is doing, and the app it runs in. */
export function speech(who: Speaker, project: string, others = 0): string {
  return `<i class="bot-chip" data-agent="${esc(who.id)}" data-kind="${esc(who.kind)}" style="--bot:${esc(who.color)}"></i><b>${esc(clip(projectLabel(project), 26))}</b>${others ? `<em>+${others}</em>` : ''}`
    + `<span class="task-copy">${esc(taskBubble(who))}</span><small>${esc(who.app)}</small>`;
}
/** The outline of a shout, drawn to its size: a comic burst, one spike about every 22 pixels. */
export function burst(w: number, h: number): string {
  const deep = 12, points: string[] = [], corners = [[deep, deep], [w - deep, deep], [w - deep, h - deep], [deep, h - deep]];
  corners.forEach(([x, y], side) => {
    const [nx, ny] = corners[(side + 1) % 4], long = Math.hypot(nx - x, ny - y), n = Math.max(2, Math.round(long / 22)), ux = (nx - x) / long, uy = (ny - y) / long;
    for (let i = 0; i < n; i++) {
      const at = (long * i) / n, out = [10, 7, 9.5, 8][(i + side) % 4];
      // The corner itself, or a valley, then the spike after it.
      points.push(`${(x + ux * at).toFixed(1)} ${(y + uy * at).toFixed(1)}`, `${(x + ux * (at + long / n / 2) + uy * out).toFixed(1)} ${(y + uy * (at + long / n / 2) - ux * out).toFixed(1)}`);
    }
  });
  return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"><path d="M${points.join('L')}Z" fill="#ffe27a" stroke="#1a1a18" stroke-width="2.5" stroke-linejoin="round"/></svg>`)}")`;
}
/** The classes that go with it. */
export const bubbleClass = (mood: Mood) => `task-bubble${mood === 'ask' || mood === 'error' ? ` shout ${mood}` : ''}`;
