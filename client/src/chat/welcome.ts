// The Chairman's tour at the first launch: he opens the chat himself, shows you around in a few short messages
// (one at a time, each answered with a tap), and ends by asking what you would like to call him. Nothing here
// reaches a model: the words are his script, so the tour works before any model is connected.
//
// The tour owns one element that the chat window puts in its message list. It is drawn again only when a step
// changes, so the name being typed survives whatever else the window redraws.

const TITLE = 'Chairman';
/** The longest name kept (the server holds the same limit). */
export const NAME_MAX = 24;

interface Stop {
  /** What he says: one paragraph each. */
  says: string[];
  /** What you can answer. `name` goes straight to the last stop (the tour is passed up, the question is not). */
  answers: { label: string; go: 'next' | 'name' }[];
}

/** What is told depends on the place: a phone has no keys to press. `called`: the name he already has, if any. */
function stops(keys: { speak: string; map: string; walk: string } | null, called: string): Stop[] {
  return [
    {
      says: [
        `Welcome to OpenWorld. I am ${called || `the ${TITLE}`}, and this city is your work. Every project on your computer is a building here, and every chat is an agent at work inside one.`,
        'Shall I show you around? It takes a minute.',
      ],
      answers: [{ label: 'Show me around', go: 'next' }, { label: 'I will find my way', go: 'name' }],
    },
    {
      says: [
        `Start with me. Write in the bar at the bottom of the screen${keys ? `, or press ${keys.speak} and say it aloud` : ''}. I know what every agent in the city is doing, so ask me about any of it.`,
        'For work inside one project, press the plus beside Projects and pick its folder. Every chat there gets its own agent: you choose the model, how hard it thinks and what it may touch.',
      ],
      answers: [{ label: 'Got it', go: 'next' }],
    },
    {
      says: [
        keys
          ? 'This window is the chat page. Full screen, at the top, gives it the whole screen, with every chat listed down the left. Usage, at the bottom left, shows how much of each plan you have left.'
          : 'This is the chat page. Chats, at the top, lists every project and chat, and under them how much of each plan you have left.',
        'In the box, type / for commands and @ to point at a file. Search, above the list, finds anything said in any chat.',
      ],
      answers: [{ label: 'Next', go: 'next' }],
    },
    {
      says: [
        `The city is the map of it all. Pick a building to see who is inside${keys ? `, press ${keys.walk} to walk its streets, and press ${keys.map} for the map of the whole world` : ', and open the map for the whole world'}.`,
        'The city button, at the top left, moves everything to New York, San Francisco, Tokyo or anywhere you search for. The sky follows the real weather there.',
      ],
      answers: [{ label: 'Next', go: 'next' }],
    },
    {
      says: ['One last thing. What would you like to call me?'],
      answers: [],
    },
  ];
}

export interface TourHooks {
  /** His face, as the chat list draws it. */
  face(): HTMLElement;
  /** The keys to name, or null where there are none to press (a phone). */
  keys(): { speak: string; map: string; walk: string } | null;
  /** The name he has now ('' when he was never given one). */
  name(): string;
  /** A step was taken: the window scrolls to it. */
  moved(): void;
  /** He has his answer. `name`: '' keeps "Chairman". `toured`: every stop was seen. */
  named(name: string, toured: boolean): void;
}

export interface Tour {
  /** What the window puts in its message list. */
  readonly el: HTMLElement;
  /** The last question is answered: the tour is over and the box you type in comes back. */
  readonly done: boolean;
  /** Only his name is asked (he is being renamed). */
  readonly naming: boolean;
  /** The cursor is in the box for his name. */
  readonly typing: boolean;
  /** Put the cursor in the box for his name, or on the first answer when there is no box yet. */
  focus(): void;
}

/** A name as it will be kept: one short line of plain words. */
export function tidyName(said: string) {
  return said.replace(/[\u0000-\u001f\u007f<>`"\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX).trim();
}

/** `only`: 'name' asks the last question alone (he is being renamed). */
export function startTour(hooks: TourHooks, only: 'all' | 'name' = 'all'): Tour {
  const root = document.createElement('div');
  root.className = 'owc-tour';
  const had = hooks.name();
  const script = stops(hooks.keys(), had);
  const last = script.length - 1;
  let at = only === 'name' ? last : 0;
  /** What was answered at each stop passed (the words on the button). */
  const answered: string[] = [];
  let toured = only !== 'name';
  let name: string | null = null;
  let field: HTMLInputElement | null = null;

  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  };

  function says(lines: string[], first: boolean, fresh: boolean) {
    const art = el('article', `owc-msg bot owc-tour-says${fresh ? ' fresh' : ''}`);
    if (first) {
      const who = el('div', 'owc-who owc-tour-who');
      who.append(hooks.face(), el('b', '', (name ?? had) || TITLE));
      art.append(who);
    }
    const box = el('div', 'owc-parts');
    const text = el('div', 'owc-text md');
    for (const line of lines) text.append(el('p', '', line));
    box.append(text);
    art.append(box);
    return art;
  }

  function mine(text: string) {
    const art = el('article', 'owc-msg user');
    art.append(el('div', 'owc-bubble', text));
    return art;
  }

  function draw() {
    field = null;
    root.replaceChildren();
    // Passed up: the stops in between were never said, so they are not shown.
    const shown = only === 'name' ? [last] : toured ? script.slice(0, at + 1).map((_, i) => i) : [0, last];
    for (const i of shown) {
      root.append(says(only === 'name' ? ['What would you like to call me?'] : script[i].says, i === shown[0], i === at && name == null && i !== shown[0]));
      if (answered[i]) root.append(mine(answered[i]));
    }
    if (name != null) {
      const called = name || TITLE;
      root.append(says([`${called} it is. I am at my desk in the General building whenever you need me. Ask me anything.`], false, true));
      return;
    }
    const stop = script[at];
    if (at < last) {
      const row = el('div', 'owc-tour-answers');
      for (const a of stop.answers) {
        const b = el('button', 'owc-starter', a.label);
        b.type = 'button';
        b.dataset.go = a.go;
        row.append(b);
      }
      root.append(row);
      return;
    }
    // The last stop: a name, typed, or the one he has.
    const form = el('form', 'owc-tour-name');
    field = el('input', '');
    field.type = 'text';
    field.maxLength = NAME_MAX;
    field.placeholder = 'A name';
    field.autocomplete = 'off';
    field.spellcheck = false;
    field.setAttribute('aria-label', 'A name for the Chairman');
    const save = el('button', '', 'Save name');
    save.type = 'submit';
    save.disabled = true;
    field.addEventListener('input', () => { save.disabled = !tidyName(field?.value ?? ''); });
    form.append(field, save);
    const quick = el('div', 'owc-tour-answers');
    const keep = el('button', 'owc-starter', `Keep ${had || TITLE}`);
    keep.type = 'button';
    keep.dataset.go = 'keep';
    quick.append(keep);
    if (had) {
      const back = el('button', 'owc-starter', `Go back to ${TITLE}`);
      back.type = 'button';
      back.dataset.go = 'title';
      quick.append(back);
    }
    root.append(form, quick);
  }

  function finish(given: string, said = given) {
    name = given;
    answered[last] = said;
    draw();
    hooks.named(given, toured);
    hooks.moved();
  }

  root.addEventListener('click', (e) => {
    const hit = (e.target as HTMLElement).closest<HTMLElement>('[data-go]');
    if (!hit || name != null) return;
    if (hit.dataset.go === 'keep') { finish(had, hit.textContent ?? ''); return; }
    if (hit.dataset.go === 'title') { finish('', hit.textContent ?? ''); return; }
    answered[at] = hit.textContent ?? '';
    if (hit.dataset.go === 'name') toured = false;
    at = hit.dataset.go === 'name' ? last : Math.min(last, at + 1);
    draw();
    hooks.moved();
    if (at === last) field?.focus({ preventScroll: true });
    else root.querySelector<HTMLElement>('.owc-tour-answers button')?.focus({ preventScroll: true });
  });
  // What is typed here is a name, not a key for the city or a shortcut of the window.
  root.addEventListener('keydown', (e) => { if (e.target === field && e.key !== 'Escape') e.stopPropagation(); });
  // Return in the box saves the name.
  root.addEventListener('submit', (e) => {
    e.preventDefault();
    const given = tidyName(field?.value ?? '');
    if (given && name == null) finish(given.toLowerCase() === TITLE.toLowerCase() ? '' : given, given);
  });

  draw();
  return {
    el: root,
    get done() { return name != null; },
    naming: only === 'name',
    get typing() { return !!field && document.activeElement === field; },
    focus() { (field ?? root.querySelector<HTMLElement>('.owc-tour-answers button'))?.focus({ preventScroll: true }); },
  };
}
