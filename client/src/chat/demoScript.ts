// What the chats on the public web demo say. No model can answer on a public web page, so the page plays
// a few scripted chats instead: an agent wakes up, walks to its building, reads and edits a sample project
// and reports, the way a real one does in the app. Nothing here is a real model's answer, and the page says
// so on every reply (demoBackend.ts marks them "scripted"). Only rules and words live here; nothing is drawn.
import type { ChatAccess, ChatFolder, ChatMode, ChatModelOption, ChatModelSetting, ChatProject } from '../../../shared/types.ts';

// Everything below is written out as plain values (no calls at the top of the file), so a build that never
// reads it, the app's, drops the whole file.
const LOW = { id: 'low', label: 'Low' }, MEDIUM = { id: 'medium', label: 'Medium' }, HIGH = { id: 'high', label: 'High' };
const CLAUDE_EFFORT: ChatModelSetting = { id: 'effort', label: 'Effort', choices: [LOW, MEDIUM, HIGH, { id: 'xhigh', label: 'Extra high' }, { id: 'max', label: 'Max' }] };
const CODEX_EFFORT: ChatModelSetting = { id: 'effort', label: 'Effort', choices: [LOW, MEDIUM, HIGH], fallback: 'medium' };
const GROK_EFFORT: ChatModelSetting = { id: 'effort', label: 'Effort', choices: [LOW, MEDIUM, HIGH] };
const FAST: ChatModelSetting = { id: 'fast', label: 'Fast', note: 'Answers sooner on the priority tier, and uses more of your plan.' };

/** The models the demo offers: the families the app can run, so each sample agent wears its own look in the city. */
export const DEMO_MODELS: ChatModelOption[] = [
  { id: 'claude:sonnet', engine: 'claude', model: 'sonnet', label: 'Sonnet', group: 'Claude', agent: true, settings: [CLAUDE_EFFORT] },
  { id: 'claude:opus', engine: 'claude', model: 'opus', label: 'Opus', group: 'Claude', agent: true, settings: [CLAUDE_EFFORT] },
  { id: 'codex:', engine: 'codex', model: '', label: 'Codex', group: 'ChatGPT', agent: true, settings: [CODEX_EFFORT, FAST] },
  { id: 'grok:', engine: 'grok', model: '', label: 'Grok', group: 'Grok', agent: true, settings: [GROK_EFFORT] },
  { id: 'gemini-cli:', engine: 'gemini-cli', model: '', label: 'Gemini', group: 'Gemini', agent: true, settings: [] },
];

/** The sample projects the demo starts with. Their folders are pretend: there is no computer behind this page. */
export const DEMO_PROJECTS: ChatProject[] = [
  { id: 'harbor', name: 'Harbor App', dir: '/Users/you/code/harbor-app' },
  { id: 'launch', name: 'Launch Site', dir: '/Users/you/code/launch-site' },
];
/** The folders "on this computer" that can be added as projects: the two above, and two more to try adding one. */
export const DEMO_FOLDERS: Pick<ChatFolder, 'dir' | 'name'>[] = [
  { dir: '/Users/you/code/harbor-app', name: 'harbor-app' },
  { dir: '/Users/you/code/launch-site', name: 'launch-site' },
  { dir: '/Users/you/code/field-notes', name: 'field-notes' },
  { dir: '/Users/you/code/tide-api', name: 'tide-api' },
];
/** What typing @ in a project's chat offers. */
export const DEMO_FILES: Record<string, string[]> = {
  harbor: ['README.md', 'package.json', 'src/app.ts', 'src/signup/form.ts', 'src/signup/dates.ts', 'src/signup/dates.test.ts', 'src/api/client.ts', 'src/ui/button.ts', 'reports/bookings.py', 'reports/test_bookings.py'],
  launch: ['README.md', 'index.html', 'pricing.html', 'styles/site.css', 'scripts/waitlist.js', 'scripts/waitlist.test.js', 'docs/launch-checklist.md'],
};

/** One chat a visitor can ask with a tap. `to`: the Chairman, or the project the new chat starts in. `shows`: what it is there to show, in a few words. */
export interface DemoSample { id: string; ask: string; shows: string; to: 'chair' | string; model: string; mode: ChatMode }
export const SAMPLES: DemoSample[] = [
  { id: 'fix', ask: 'Fix the date bug in the signup form', shows: 'TypeScript · Harbor App · Fix a date that shifts across time zones', to: 'harbor', model: 'claude:sonnet', mode: 'work' },
  { id: 'waitlist', ask: 'Prevent duplicate waitlist signups', shows: 'JavaScript · Launch Site · Handle a double click on Submit', to: 'launch', model: 'codex:', mode: 'work' },
  { id: 'bookings', ask: 'Count unique bookings in the daily report', shows: 'Python · Harbor App · Check the count against a sample export', to: 'harbor', model: 'gemini-cli:', mode: 'work' },
  { id: 'plan', ask: 'Plan the launch checklist', shows: 'Plan mode in Launch Site: the steps, with nothing changed', to: 'launch', model: 'codex:', mode: 'plan' },
  { id: 'price', ask: 'Compare three ways to price the Pro plan', shows: 'Talk with no project, answered by another model', to: 'general', model: 'grok:', mode: 'work' },
  { id: 'status', ask: 'What is everyone working on?', shows: 'The Chairman is briefed on every chat', to: 'chair', model: 'claude:sonnet', mode: 'work' },
  { id: 'tools', ask: 'What can this chat do?', shows: 'Commands, files, search and usage', to: 'chair', model: 'claude:sonnet', mode: 'work' },
];

/**
 * One beat of a scripted reply. `note`: what the agent is doing, with nothing to show for it yet ("Thinking").
 * `tool`: a step that stays in the reply (a file read or edited, a command run). `say`: words, streamed.
 */
export type Step = { note: string; ms: number } | { tool: string; ms: number } | { say: string };
/** `id`: which script it is (one that changes files runs once per chat). `planned`: it laid out a plan and changed nothing. */
export interface Script { id: string; steps: Step[]; planned?: boolean }

/** Another chat, as the Chairman is briefed on it. */
export interface Other { agent: string; title: string; project: string; status: 'running' | 'idle' | 'error'; doing: string | null }
/** A message and where it was said. `model`: who answers, as shown ("Claude Sonnet"). `planned`: the last reply in this chat was a plan. `done`: the scripts this chat has already run. */
export interface Asked {
  text: string; chair: boolean; projectId: string; projectName: string; hasFolder: boolean; access?: ChatAccess; mode: ChatMode; model: string;
  planned: boolean; done: string[]; others: Other[];
}

const think = (ms = 900): Step => ({ note: 'Thinking', ms });
const read = (file: string, ms = 1500): Step => ({ tool: `Reading ${file}`, ms });
const edit = (file: string, ms = 2100): Step => ({ tool: `Editing ${file}`, ms });

/** The request in a few words, for a reply that names it. */
const topic = (text: string) => {
  const line = (text.split('\n').find((l) => l.trim()) ?? '').replace(/\s+/g, ' ').replace(/[*_`]/g, '').trim();
  return line.length > 60 ? `${line.slice(0, 57).replace(/\s+\S*$/, '')}...` : line;
};

/** Where every other chat stands, as the Chairman tells it. */
export function standing(others: Other[]): string {
  if (!others.length) return 'Nobody has been asked for anything yet, so the city is quiet.';
  const lines = others.slice(0, 6).map((o) => {
    if (o.status === 'running') return `- **${o.agent}** in ${o.project} is working on *${o.title}*${o.doing && o.doing !== 'Thinking' ? ` (${o.doing.toLowerCase()})` : ''}.`;
    if (o.status === 'error') return `- **${o.agent}** in ${o.project} hit a problem with *${o.title}*.`;
    return `- **${o.agent}** in ${o.project} has answered *${o.title}*.`;
  });
  const more = others.length > 6 ? `\n\nAnd ${others.length - 6} more in the list.` : '';
  return `Here is where things stand:\n\n${lines.join('\n')}${more}`;
}

const SCRIPTED = 'I can only follow a script on this page';

function chairScript(a: Asked, said: string): Script {
  if (/every(one|body)|working on|going on|happening|status|who is|whos|what is up|whats up|report/.test(said)) {
    const quiet = !a.others.length;
    return { id: 'status', steps: [think(1100), { say: `${standing(a.others)}\n\n${quiet
      ? 'Ask a project for something, such as **Fix the date bug in the signup form**, then ask me again while it works.'
      : 'The buildings with someone at work are lit on the map, and a chat\'s menu has **Watch in the city**.'}` }] };
  }
  if (/what can|help|feature|show me|look around|tour|how do|how does/.test(said)) {
    return { id: 'tools', steps: [think(1000), { say: [
      'Here is what the chat does:',
      '',
      '- Type `/` in the box for commands: `/full` puts the chat over the whole screen, `/plan` plans first, `/model` picks the model, `/search` looks through every chat and `/usage` checks your plans.',
      '- Type `@` in a project\'s chat to point at one of its files.',
      '- Under the box you choose the model and how hard it thinks, whether the agent does the work or only plans it, and what it may touch.',
      '- Send while an agent is busy and your message waits its turn. Stop ends a reply.',
      '- The list holds every project with its chats, a search box, and how much of each plan is used.',
      '- A chat\'s menu has **Watch in the city**, which takes you to its agent.',
      '',
      'The window drags anywhere and sizes from its corner. Put it away and the small bar still talks to me.',
    ].join('\n') }] };
  }
  return { id: 'chair', steps: [think(1000), { say: `${SCRIPTED}, so I cannot answer that for real. In the app I answer with your own model.\n\n${standing(a.others)}\n\nAsk **What can this chat do?** for a look around.` }] };
}

/** What the page knows about its two sample projects. */
const aboutOf = (id: string): { reads: string[]; about: string; find: string } | undefined => ({
  harbor: {
    reads: ['README.md', 'package.json'],
    about: [
      'Harbor App is one of this preview\'s sample projects: a small web app where people sign up and book a berth at a marina.',
      '',
      '- `src/signup` holds the signup form and its dates.',
      '- `src/api` talks to the server.',
      '- `src/ui` holds the buttons and fields.',
      '',
      'It is written in TypeScript and tested with `npm test`.',
    ].join('\n'),
    find: 'One thing worth fixing: `src/signup/dates.ts` reads a birthday as UTC, so anyone west of Greenwich is saved a day early.\n\nSay **Fix the date bug in the signup form** and I will fix it.',
  },
  launch: {
    reads: ['README.md', 'index.html'],
    about: [
      'Launch Site is one of this preview\'s sample projects: the website for a product launch.',
      '',
      '- `index.html` is the landing page.',
      '- `pricing.html` lists the plans.',
      '- `scripts/waitlist.js` collects emails.',
      '- `docs/launch-checklist.md` is the list for launch day.',
    ].join('\n'),
    find: 'One thing worth fixing: the Pro price on `pricing.html` is still a placeholder.\n\nSay **Plan the launch checklist** in Plan mode and I will lay out what is left before launch day.',
  },
} as Record<string, { reads: string[]; about: string; find: string }>)[id];

function projectScript(a: Asked, said: string): Script {
  const fresh = (id: string) => !a.done.includes(id);
  const go = /^(go|go ahead|do it|do that|yes|yep|ok|okay|start|ship it|sounds good|please do)\b/.test(said);
  // A plan is on the table: Work mode carries it out, Plan mode still changes nothing.
  if (a.planned && go) {
    if (a.mode === 'plan') return { id: 'still-plan', planned: true, steps: [think(700), { say: 'This chat is still in Plan mode, so I change nothing. Under the box, switch Plan to Work, then say go.' }] };
    if (a.projectId === 'launch' && fresh('go-launch')) {
      if (a.access === 'read') return { id: 'read-launch', planned: true, steps: [think(800),
        { say: 'This chat has read-only access. The plan is ready and no files changed. Choose Can edit and say go to try the changes.' }] };
      return { id: 'go-launch', steps: [think(800), edit('pricing.html'), edit('scripts/waitlist.js'), edit('index.html'), { say: [
        'Done, the three steps before launch day:',
        '',
        '- `pricing.html` shows the Pro price.',
        '- The waitlist form posts to the live list.',
        '- `index.html` has a title and a share image.',
        '',
        'The steps for the day itself are yours.',
      ].join('\n') }] };
    }
  }
  if (a.mode === 'plan') {
    if (a.projectId === 'launch' && /launch|checklist/.test(said) && fresh('plan-launch')) {
      return { id: 'plan-launch', planned: true, steps: [think(), read('README.md'), read('docs/launch-checklist.md', 1700), read('pricing.html'), { say: [
        'Here is the plan for launch day. Nothing has been changed.',
        '',
        '**Before**',
        '- Finish the pricing page: the Pro price in `pricing.html` is still a placeholder.',
        '- Point the waitlist form in `scripts/waitlist.js` at the live list.',
        '- Give `index.html` a title and a share image.',
        '',
        '**On the day**',
        '- Publish the site, then send the waitlist email.',
        '- Watch the sign-ups for the first hour.',
        '',
        '**After**',
        '- Reply to everyone who wrote in.',
        '',
        'Under the box, switch Plan to Work and say go, and I will do the three steps under Before.',
      ].join('\n') }] };
    }
    return { id: 'plan', planned: true, steps: [think(), ...(a.hasFolder ? [read('README.md')] : []), { say: [
      `Here is how I would go about **${topic(a.text)}**. Nothing has been changed.`,
      '',
      '- Read how it works today.',
      '- Make the change in the smallest place that fixes it.',
      '- Run the tests and show you what changed.',
      '',
      `${SCRIPTED}, so this plan is the same for anything you ask. In the app, ${a.model} reads ${a.hasFolder ? `${a.projectName}'s folder` : 'what you give it'} and plans the real work.`,
    ].join('\n') }] };
  }
  if (a.projectId === 'launch' && /duplicate waitlist|waitlist signups/.test(said) && fresh('waitlist')) {
    const inspect = [think(), read('index.html'), read('scripts/waitlist.js')];
    if (a.access === 'read') return { id: 'read-waitlist', steps: [...inspect,
      { say: 'Two clicks can send two requests. I would disable Submit until the first request finishes. This chat is read-only, so no files changed.' }] };
    return { id: 'waitlist', steps: [...inspect,
      { say: 'The form accepts a second click while the first request is still running.' },
      edit('scripts/waitlist.js'), edit('scripts/waitlist.test.js'), { tool: 'Running node --test scripts/waitlist.test.js', ms: 2500 },
      { say: 'The JavaScript handler now checks `if (submitting) return` before sending a request. It resets the flag in `finally`.\n\nBoth tests passed. A double click sends one request, and you can try again after an error.' },
    ] };
  }
  if (a.projectId === 'harbor' && /unique bookings|daily report/.test(said) && fresh('bookings')) {
    const inspect = [think(), read('reports/bookings.py'), read('reports/test_bookings.py')];
    if (a.access === 'read') return { id: 'read-bookings', steps: [...inspect,
      { say: 'The report counts rows. A repeated booking ID adds an extra booking. This chat is read-only, so no files changed.' }] };
    return { id: 'bookings', steps: [...inspect,
      { say: 'Today’s sample export lists booking A12 twice and B07 once. The report counts three bookings.' },
      edit('reports/bookings.py'), edit('reports/test_bookings.py'), { tool: 'Running python -m unittest reports.test_bookings', ms: 2500 },
      { say: 'The Python report now counts distinct IDs with `len(set(booking_ids))`.\n\nThe new test passed. The same three rows give **2 bookings**.' },
    ] };
  }
  if (a.projectId === 'harbor' && /date|sign ?up|birthday|bug/.test(said) && fresh('fix')) {
    const diagnosis = [think(), read('src/signup/form.ts', 1700), read('src/signup/dates.ts', 1600)];
    if (a.access === 'read') return { id: 'read-fix', steps: [...diagnosis,
      { say: 'The form converts a birthday to a timestamp, so the date can shift by a day. I’d keep it as a calendar date and add a test for Honolulu. This chat has read-only access, so no files changed.' }] };
    return { id: 'fix', steps: [
      ...diagnosis,
      { say: 'Found it. The form sends a birthday as midnight local time and `parseDate` reads it as UTC, so west of Greenwich it lands on the day before.' },
      edit('src/signup/dates.ts', 2400), edit('src/signup/dates.test.ts', 2000), { tool: 'Running npm test', ms: 3400 },
      { say: [
        'Fixed.',
        '',
        '- `src/signup/dates.ts` now reads the birthday as a calendar day, with no time zone.',
        '- A new test signs up from Honolulu late in the evening.',
        '',
        'The tests pass. Nothing is committed yet.',
      ].join('\n') },
    ] };
  }
  if (/pric/.test(said) && fresh('price')) {
    return { id: 'price', steps: [think(1600), { say: [
      'Three ways to price a Pro plan, side by side:',
      '',
      '| | Flat | Per seat | By usage |',
      '|---|---|---|---|',
      '| Easy to explain | Yes | Yes | No |',
      '| Grows with the customer | No | Yes | Yes |',
      '| The bill is predictable | Yes | Mostly | No |',
      '| Fits a team of one | Yes | Yes | Yes |',
      '',
      'For a small team product I would start flat: one price, nothing to count, and you learn fast whether people pay at all. Move to per seat once teams start sharing an account.',
    ].join('\n') }] };
  }
  const known = aboutOf(a.projectId);
  if (/explain|what is this|tell me about|describe/.test(said) && fresh('about')) {
    if (known) return { id: 'about', steps: [think(), ...known.reads.map((f) => read(f)), { say: known.about }] };
    if (!a.hasFolder) return { id: 'about', steps: [think(), { say: 'There is no folder behind this chat, so there is no project to explain. General is for talk: ask me to compare, draft or think something through.' }] };
    return { id: 'about', steps: [think(), read('README.md'), { say: `${a.projectName} is one of this preview's sample folders, so there is nothing real in it to read. In the app I would read your own folder and tell you what it does and how it is laid out.` }] };
  }
  if (/worth fixing|find one|find something|improve|review/.test(said) && known && fresh('find')) {
    return { id: 'find', steps: [think(), ...(a.projectId === 'harbor' ? [read('src/signup/form.ts'), read('src/signup/dates.ts')] : [read('pricing.html')]), { say: known.find }] };
  }
  if (/what can you|help me with|help with/.test(said)) {
    return { id: 'help', steps: [think(), { say: [
      a.hasFolder
        ? `In ${a.projectName} I work like any coding agent: I read the code, edit files, run commands and tell you what I did, at a desk you can watch in the city.`
        : 'In General there is no folder, so I only talk: compare, draft, explain, think something through.',
      '',
      'Under the box you choose the model, whether I do the work or only plan it, and what I may touch.',
      '',
      `${SCRIPTED}. The sample chats in the list each show a whole reply.`,
    ].join('\n') }] };
  }
  return { id: 'other', steps: [think(), ...(a.hasFolder ? [read('README.md')] : []), { say: [
    `${SCRIPTED}, so I have not really worked on **${topic(a.text)}**.`,
    '',
    `In the app, ${a.model} would ${a.hasFolder ? `read ${a.projectName}'s folder, do the work and report back here` : 'answer this for real'}, and you could watch me at my desk while I did.`,
    '',
    'The sample chats in the list each show a whole reply.',
  ].join('\n') }] };
}

/** What the page answers, and how: the steps of the reply, in order. */
export function scriptFor(a: Asked): Script {
  const said = a.text.toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ').trim();
  return a.chair ? chairScript(a, said) : projectScript(a, said);
}

/** The sample whose words these are, when they are one's (typed by hand counts too). */
export const sampleAsked = (text: string) => SAMPLES.find((s) => s.ask.toLowerCase() === text.trim().toLowerCase()) ?? null;
