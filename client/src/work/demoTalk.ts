// The bot of the web demo. A web page cannot see anyone's computer and has no AI behind it, so it is the same bot on the
// sample agents, with the plain rules only. It says that they are samples, and does nothing it cannot do.
import type { BotLine } from '../../../shared/bot.ts';
import { makeBot } from '../../../shared/botMind.ts';
import type { Thread } from '../../../shared/botRules.ts';
import { chairName } from './chairName.ts';
import { sampleOf, SAMPLES } from './demoFeed.ts';
import type { WorkItem } from './items.ts';

const SAMPLE = 'This is a sample agent, so nothing goes out. In the desktop app, this reaches the real one.';
const HELP = 'These are sample agents. Ask me who needs you, what is going on, or what one of them said last. I know the city too: the map, the time of day, the weather. On your own computer I also open a thread, pass a message to it, stop it or start a new one.';
const NO_AI = 'I do not understand that one here. In the desktop app, an AI app that you are signed in to helps me with it. Here you can ask me who needs you or what one of the sample agents said last.';
const thread = (x: WorkItem): Thread => ({ key: x.key, title: sampleOf(x.id)?.title ?? '', app: x.app, inside: x.inside, project: x.project, dir: null, standing: x.standing, ...(x.cut ? { cut: true } : {}), step: x.step, model: null, at: Date.parse(x.at ?? '') || 0 });

export function demoTalk(items: () => WorkItem[]) {
  let kept: BotLine[] = [];
  return makeBot({
    visible: () => true, name: chairName, sample: { help: HELP, ai: NO_AI },
    threads: async () => items().map(thread),
    words: async (t) => [{ from: 'agent', at: null, text: SAMPLES.find((s) => s.title === t.title)?.says ?? 'I am on it.' }],
    send: async () => ({ ok: false, say: SAMPLE }), stop: async () => ({ ok: false, say: SAMPLE }), start: async () => ({ ok: false, say: SAMPLE }),
    projects: async () => [...new Set(SAMPLES.map((s) => s.project))].map((name) => ({ name, dir: name })), starters: async () => ['Claude Code', 'Codex'],
  }, null, { load: () => ({ lines: kept }), save: (lines) => { kept = lines; } });
}
